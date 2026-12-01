// Server-only: IA da Lebre, sem custo por padrão, guiada pela Rota da Lebre (lebre-rota.ts).
// A rota escolhe a fila de modelos pela tarefa (rápida, esperta ou visão): Cloudflare Workers AI
// (cota grátis diária, com teto para nunca gerar cobrança), vários modelos do Groq (cada um com
// cota própria), OpenRouter grátis se houver chave, e Claude só se LEBRE_CLAUDE_FALLBACK=true.
// Modelo que falha descansa no disjuntor. Se ninguém responder, lança AIUnavailable.
// Lê CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AI_TOKEN, GROQ_API_KEY e as chaves grátis opcionais
// GEMINI_API_KEY, MISTRAL_API_KEY, NVIDIA_API_KEY, OPENROUTER_API_KEY. Nunca importe no cliente.
// Para aguentar muitos clientes ao mesmo tempo: respostas iguais saem da memória curta, perguntas
// idênticas simultâneas viram uma chamada só, e quando todos os modelos estão no limite a pergunta
// espera alguns segundos na fila pelo primeiro que voltar, em vez de falhar na hora.

export type AIFile = { name: string; mediaType: string; dataUrl: string };

export class AIUnavailable extends Error {}

type ContentPart =
  { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
type ChatMessage = { role: "system" | "user"; content: string | ContentPart[] };

import {
  CacheRespostas,
  classificarTarefa,
  disjuntor,
  hashTexto,
  lerRetryAfter,
  rotaPara,
  type Candidato,
  type Provedor,
  type Tarefa,
} from "./lebre-rota";

/** Teto diário de chamadas ao Workers AI. No plano Workers Paid, passar da cota grátis
 * (10 mil neurons por dia) é cobrado; ~150 perguntas da Lebre ficam dentro dela. */
export function cloudflareDailyLimit(): number {
  const n = Number(process.env["CLOUDFLARE_AI_DAILY_LIMIT"] ?? "150");
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 150;
}

/** Binding do Workers AI ("ai" no wrangler.jsonc). Não precisa de token: o Worker já tem acesso. */
export type AIBinding = {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
  toMarkdown?(files: Array<{ name: string; blob: Blob }>): Promise<Array<{ data?: string }>>;
};

/** O Nitro guarda o env do Worker em globalThis.__env__ a cada requisição. */
export function aiBinding(): AIBinding | null {
  const env = (globalThis as { __env__?: { AI?: AIBinding } }).__env__;
  return env?.AI && typeof env.AI.run === "function" ? env.AI : null;
}

function cloudflareCreds() {
  const accountId = process.env["CLOUDFLARE_ACCOUNT_ID"];
  const token = process.env["CLOUDFLARE_AI_TOKEN"];
  return accountId && token ? { accountId, token } : null;
}

/** Consome 1 chamada do teto diário de um provedor. Sem banco disponível, nega (prefere não cobrar). */
export async function consumeProviderQuota(
  provider: "cloudflare",
  limit: number,
): Promise<boolean> {
  if (limit <= 0) return false;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.rpc(
      "ai_provider_consume" as never,
      { p_provider: provider, p_limit: limit } as never,
    );
    if (error) {
      console.error("ai_quota", error.message);
      return false;
    }
    return data === true;
  } catch (error) {
    console.error("ai_quota", error);
    return false;
  }
}

/** Transforma PDFs em texto com o conversor da Cloudflare (sem custo para PDF). */
async function pdfToText(file: AIFile): Promise<string | null> {
  const base64 = file.dataUrl.slice(`data:${file.mediaType};base64,`.length);
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const binding = aiBinding();
  if (binding?.toMarkdown) {
    try {
      const [doc] = await binding.toMarkdown([
        { name: file.name, blob: new Blob([bytes], { type: "application/pdf" }) },
      ]);
      const text = doc?.data?.trim();
      return text ? text.slice(0, 12_000) : null;
    } catch (error) {
      console.error("ai pdf", error);
      return null;
    }
  }
  const creds = cloudflareCreds();
  if (!creds) return null;
  const form = new FormData();
  form.append(
    "files",
    new Blob([bytes], { type: "application/pdf" }),
    file.name.endsWith(".pdf") ? file.name : `${file.name}.pdf`,
  );
  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${creds.accountId}/ai/tomarkdown`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${creds.token}` },
        body: form,
      },
    );
    if (!response.ok) {
      console.error("ai pdf", response.status, (await response.text()).slice(0, 200));
      return null;
    }
    const body = (await response.json()) as { result?: Array<{ data?: string }> };
    const text = body.result?.[0]?.data?.trim();
    return text ? text.slice(0, 12_000) : null;
  } catch (error) {
    console.error("ai pdf", error);
    return null;
  }
}

async function buildMessages(
  system: string,
  question: string,
  files: AIFile[],
): Promise<{ messages: ChatMessage[]; hasImage: boolean }> {
  const parts: ContentPart[] = [];
  const extra: string[] = [];
  for (const file of files) {
    if (!file.dataUrl.startsWith(`data:${file.mediaType};base64,`))
      throw new Error("Anexo inválido.");
    if (file.mediaType === "application/pdf") {
      const text = await pdfToText(file);
      extra.push(
        text
          ? `Conteúdo do PDF "${file.name}":\n${text}`
          : `O PDF "${file.name}" não pôde ser lido. Diga isso ao usuário.`,
      );
    } else {
      parts.push({ type: "image_url", image_url: { url: file.dataUrl } });
    }
  }
  const text = [...extra, question].join("\n\n");
  const hasImage = parts.length > 0;
  const content: ChatMessage["content"] = hasImage ? [...parts, { type: "text", text }] : text;
  return {
    messages: [
      { role: "system", content: system },
      { role: "user", content },
    ],
    hasImage,
  };
}

class ProviderFailed extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly retryAfterS?: number,
  ) {
    super(message);
  }
}

/** Falhas que não são culpa do modelo: não abrem o disjuntor. */
const SEM_CULPA = new Set(["sem credenciais", "desligado", "teto diário atingido"]);

async function chatCompletion(
  url: string,
  token: string,
  model: string,
  messages: ChatMessage[],
  maxTokens: number,
  timeoutMs: number,
  extraHeaders: Record<string, string> = {},
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...extraHeaders,
      },
      body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature: 0.3 }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new ProviderFailed(`rede: ${String(error)}`);
  }
  if (!response.ok)
    throw new ProviderFailed(
      `${response.status} ${(await response.text()).slice(0, 200)}`,
      response.status,
      lerRetryAfter(response.headers.get("retry-after")),
    );
  const body = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const text = body.choices?.[0]?.message?.content?.trim();
  if (!text) throw new ProviderFailed("resposta vazia");
  return text;
}

/** Texto da resposta do binding: { response } nos modelos @cf, ou choices no formato OpenAI. */
function bindingText(out: unknown): string | undefined {
  const o = out as {
    response?: unknown;
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  if (typeof o?.response === "string") return o.response.trim();
  if (o?.response && typeof o.response === "object") return JSON.stringify(o.response);
  return o?.choices?.[0]?.message?.content?.trim() ?? undefined;
}

function comTempo<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<T>((_, rej) => {
      t = setTimeout(() => rej(new ProviderFailed("tempo esgotado")), ms);
    }),
  ]).finally(() => clearTimeout(t));
}

async function askCloudflare(
  messages: ChatMessage[],
  maxTokens: number,
  c: Candidato,
): Promise<string> {
  const binding = aiBinding();
  const creds = cloudflareCreds();
  if (!binding && !creds) throw new ProviderFailed("sem credenciais");
  if (!(await consumeProviderQuota("cloudflare", cloudflareDailyLimit())))
    throw new ProviderFailed("teto diário atingido");
  if (binding) {
    let out: unknown;
    try {
      out = await comTempo(
        binding.run(c.modelo, { messages, max_tokens: maxTokens, temperature: 0.3 }),
        c.timeoutMs,
      );
    } catch (error) {
      if (error instanceof ProviderFailed) throw error;
      throw new ProviderFailed(`binding: ${String(error)}`);
    }
    const text = bindingText(out);
    if (!text) throw new ProviderFailed("resposta vazia");
    return text;
  }
  return chatCompletion(
    `https://api.cloudflare.com/client/v4/accounts/${creds!.accountId}/ai/v1/chat/completions`,
    creds!.token,
    c.modelo,
    messages,
    maxTokens,
    c.timeoutMs,
  );
}

/** Provedores no formato OpenAI (chat/completions): endereço e variável da chave. */
const COMPATIVEIS: Partial<
  Record<Provedor, { url: string; chave: string; headers?: Record<string, string> }>
> = {
  groq: { url: "https://api.groq.com/openai/v1/chat/completions", chave: "GROQ_API_KEY" },
  gemini: {
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    chave: "GEMINI_API_KEY",
  },
  mistral: { url: "https://api.mistral.ai/v1/chat/completions", chave: "MISTRAL_API_KEY" },
  nvidia: {
    url: "https://integrate.api.nvidia.com/v1/chat/completions",
    chave: "NVIDIA_API_KEY",
  },
  openrouter: {
    url: "https://openrouter.ai/api/v1/chat/completions",
    chave: "OPENROUTER_API_KEY",
    headers: { "X-Title": "Tipe" },
  },
};

async function askCompativel(
  messages: ChatMessage[],
  maxTokens: number,
  c: Candidato,
): Promise<string> {
  const p = COMPATIVEIS[c.provedor];
  const key = p ? process.env[p.chave] : undefined;
  if (!p || !key) throw new ProviderFailed("sem credenciais");
  // OpenRouter só com modelo grátis: nunca gera cobrança.
  if (c.provedor === "openrouter" && !c.modelo.endsWith(":free"))
    throw new ProviderFailed("desligado");
  return chatCompletion(p.url, key, c.modelo, messages, maxTokens, c.timeoutMs, p.headers);
}

async function askClaudeFallback(opts: {
  system: string;
  question: string;
  files: AIFile[];
  maxTokens: number;
}): Promise<string> {
  if (process.env["LEBRE_CLAUDE_FALLBACK"] !== "true") throw new ProviderFailed("desligado");
  const { askClaude, ClaudeUnavailable } = await import("./claude.server");
  try {
    return await askClaude({
      system: opts.system,
      question: opts.question,
      files: opts.files,
      maxTokens: opts.maxTokens,
    });
  } catch (error) {
    if (error instanceof ClaudeUnavailable) throw new ProviderFailed("sem credenciais");
    throw error;
  }
}

export type RespostaIA = {
  texto: string;
  provedor: string;
  modelo: string;
  tarefa: Tarefa;
  ms: number;
  cache?: boolean;
};

export type PerguntaIA = {
  system: string;
  question: string;
  files?: AIFile[] | undefined;
  maxTokens?: number;
  tarefa?: Tarefa;
  /** true só quando o pedido NÃO tem dado pessoal (cardápio, traduções, marketing). Libera os
   * provedores grátis que podem treinar com os dados (Gemini, Mistral, NVIDIA, OpenRouter). */
  publico?: boolean;
  /** Quanto a pergunta pode esperar na fila quando todos os modelos estão no limite (ms).
   * Conversa na tela: poucos segundos. WhatsApp e tarefas de fundo: mais. */
  esperaMaxMs?: number;
};

const cacheRespostas = new CacheRespostas<RespostaIA>();
const emAndamento = new Map<string, Promise<RespostaIA>>();

/** Só para testes. */
export function limparMemoriaIA() {
  cacheRespostas.limpar();
  emAndamento.clear();
}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Pergunta à IA pela Rota da Lebre e conta quem respondeu. */
export async function askAIDetalhado(opts: PerguntaIA): Promise<RespostaIA> {
  const files = opts.files ?? [];
  const maxTokens = opts.maxTokens ?? 800;
  // Com anexo não há memória: cada foto/PDF é diferente.
  if (files.length) return perguntar(opts, files, maxTokens);
  const chave = hashTexto(
    opts.system,
    opts.question,
    String(maxTokens),
    opts.tarefa ?? "",
    opts.publico ? "p" : "",
  );
  const pronta = cacheRespostas.get(chave);
  if (pronta) return { ...pronta, ms: 0, cache: true };
  const andando = emAndamento.get(chave);
  if (andando) return andando;
  const p = perguntar(opts, files, maxTokens)
    .then((r) => {
      cacheRespostas.set(chave, r);
      return r;
    })
    .finally(() => emAndamento.delete(chave));
  emAndamento.set(chave, p);
  return p;
}

async function perguntar(
  opts: PerguntaIA,
  files: AIFile[],
  maxTokens: number,
): Promise<RespostaIA> {
  const inicio = Date.now();
  const { messages, hasImage } = await buildMessages(opts.system, opts.question, files);
  const tarefa = classificarTarefa({
    hasImage,
    question: opts.question,
    maxTokens,
    tarefa: opts.tarefa,
  });
  const fila = rotaPara(tarefa, { publico: opts.publico === true });
  const esperaMax = Math.max(0, opts.esperaMaxMs ?? 6_000);
  const fora = new Set<string>(); // sem chave, desligado ou teto: não adianta tentar de novo
  const tentados = new Set<string>();
  let dailyLimitReached = false;

  const tentar = async (c: Candidato): Promise<string> =>
    c.provedor === "cloudflare"
      ? askCloudflare(messages, maxTokens, c)
      : c.provedor === "claude"
        ? askClaudeFallback({ system: opts.system, question: opts.question, files, maxTokens })
        : askCompativel(messages, maxTokens, c);

  // 1ª volta: só quem está descansado. Se todos estiverem no limite, espera o primeiro que voltar
  // (até esperaMax) e dá mais uma volta. Por último, tenta até quem está descansando.
  for (let volta = 0; volta < 3; volta++) {
    const tentadosNaVolta = new Set<string>();
    const candidatos = fila.filter((c) => {
      const k = `${c.provedor}:${c.modelo}`;
      if (fora.has(k) || tentadosNaVolta.has(k)) return false;
      tentadosNaVolta.add(k);
      return volta === 2 ? !tentados.has(k) : disjuntor.disponivel(c);
    });
    for (const c of candidatos) {
      const k = `${c.provedor}:${c.modelo}`;
      tentados.add(k);
      try {
        const texto = await tentar(c);
        disjuntor.funcionou(c);
        return { texto, provedor: c.provedor, modelo: c.modelo, tarefa, ms: Date.now() - inicio };
      } catch (error) {
        if (!(error instanceof ProviderFailed)) throw error;
        if (error.message === "teto diário atingido") dailyLimitReached = true;
        if (SEM_CULPA.has(error.message)) fora.add(k);
        else {
          disjuntor.falhou(c, error.status, error.retryAfterS);
          console.warn("ai rota", tarefa, k, error.message);
        }
      }
    }
    if (volta === 0) {
      const vivos = fila.filter((c) => !fora.has(`${c.provedor}:${c.modelo}`));
      if (!vivos.length) break;
      const espera = disjuntor.proximaVolta(vivos);
      const resta = esperaMax - (Date.now() - inicio);
      if (espera > resta) {
        volta = 1; // pula a espera e vai direto para a última tentativa
        continue;
      }
      if (espera > 0) await dormir(espera + 50);
    }
  }
  throw new AIUnavailable(
    dailyLimitReached
      ? "A cota gratuita diária da Lebre foi atingida e não há outro provedor disponível. Tente após a renovação diária ou preencha os dados manualmente."
      : "A Lebre está temporariamente indisponível. Tente novamente em instantes ou preencha os dados manualmente.",
  );
}

/** Faz uma pergunta à IA e devolve só o texto. */
export async function askAI(opts: PerguntaIA): Promise<string> {
  return (await askAIDetalhado(opts)).texto;
}
