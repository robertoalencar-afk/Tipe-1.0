// Rota da Lebre: a tecnologia própria da Tipe que escolhe o modelo de IA certo para cada pergunta.
// Mesma ideia de um roteador multi-provedor (como o OmniRoute), escrita do zero para rodar dentro
// do Worker, sem servidor extra: classifica a tarefa, monta a fila de modelos grátis, pula quem
// está fora do ar (disjuntor) e dá a cada tentativa um tempo limite. Funções puras e testáveis.

export type Tarefa = "rapida" | "esperta" | "visao";
export type Provedor =
  | "cloudflare"
  | "groq"
  | "gemini"
  | "mistral"
  | "nvidia"
  | "openrouter"
  | "claude";
export type Candidato = { provedor: Provedor; modelo: string; timeoutMs: number };

/** Provedores cujo plano grátis pode usar o que é enviado para treinar modelos ou ter revisão humana
 * (Gemini grátis, Mistral grátis, modelos :free do OpenRouter, teste da NVIDIA). Pela LGPD, só recebem
 * pedidos SEM dado pessoal: cardápio, traduções, textos de marketing. Conversas com cliente
 * (WhatsApp, Central, painel, mesa) nunca vão para eles. */
export const SO_CONTEUDO_PUBLICO: ReadonlySet<Provedor> = new Set([
  "gemini",
  "mistral",
  "nvidia",
  "openrouter",
]);

const env = (k: string) => (typeof process !== "undefined" ? process.env[k] : undefined);

/** Modelos de cada provedor. Todos têm cota grátis; trocar por env sem mexer no código. */
export const MODELOS = {
  cloudflare: () => env("CLOUDFLARE_AI_MODEL") || "@cf/meta/llama-4-scout-17b-16e-instruct",
  groqRapido: () => env("GROQ_FAST_MODEL") || "llama-3.1-8b-instant",
  groqEsperto: () => env("GROQ_SMART_MODEL") || "llama-3.3-70b-versatile",
  groqVisao: () =>
    env("GROQ_VISION_MODEL") || env("GROQ_MODEL") || "meta-llama/llama-4-scout-17b-16e-instruct",
  /** Modelos extras do Groq, separados por vírgula: cada um tem cota diária própria. */
  groqExtras: () =>
    (env("GROQ_EXTRA_MODELS") ?? "openai/gpt-oss-120b,openai/gpt-oss-20b")
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean),
  geminiRapido: () => env("GEMINI_FAST_MODEL") || "gemini-flash-lite-latest",
  geminiEsperto: () => env("GEMINI_MODEL") || "gemini-flash-latest",
  mistral: () => env("MISTRAL_MODEL") || "mistral-small-latest",
  nvidia: () => env("NVIDIA_MODEL") || "meta/llama-3.3-70b-instruct",
  openrouter: () => env("OPENROUTER_MODEL") || "meta-llama/llama-3.3-70b-instruct:free",
  claude: () => "claude",
};

/** Decide o tipo de tarefa: imagem pede visão; pergunta curta com resposta curta vai no modelo rápido. */
export function classificarTarefa(opts: {
  hasImage: boolean;
  question: string;
  maxTokens: number;
  tarefa?: Tarefa | undefined;
}): Tarefa {
  if (opts.hasImage) return "visao";
  if (opts.tarefa) return opts.tarefa;
  return opts.maxTokens <= 300 && opts.question.length <= 400 ? "rapida" : "esperta";
}

/** Fila de modelos para a tarefa, do melhor para o reserva. Cada modelo do Groq tem cota própria,
 * então trocar de modelo no mesmo provedor também é fallback de verdade. Com `publico`, o pedido não
 * tem dado pessoal e pode usar também os provedores grátis que treinam com os dados. */
export function rotaPara(tarefa: Tarefa, opts: { publico?: boolean } = {}): Candidato[] {
  const c = (provedor: Provedor, modelo: string, timeoutMs: number): Candidato => ({
    provedor,
    modelo,
    timeoutMs,
  });
  const extras = (ms: number) => MODELOS.groqExtras().map((m) => c("groq", m, ms));
  let fila: Candidato[];
  if (tarefa === "visao")
    fila = [
      c("cloudflare", MODELOS.cloudflare(), 30_000),
      c("groq", MODELOS.groqVisao(), 30_000),
      c("gemini", MODELOS.geminiEsperto(), 30_000),
      c("gemini", MODELOS.geminiRapido(), 30_000),
      c("claude", MODELOS.claude(), 40_000),
    ];
  else if (tarefa === "rapida")
    fila = [
      c("groq", MODELOS.groqRapido(), 8_000),
      c("cloudflare", MODELOS.cloudflare(), 12_000),
      ...extras(12_000),
      c("groq", MODELOS.groqVisao(), 12_000),
      c("gemini", MODELOS.geminiRapido(), 12_000),
      c("mistral", MODELOS.mistral(), 15_000),
      c("nvidia", MODELOS.nvidia(), 15_000),
      c("openrouter", MODELOS.openrouter(), 15_000),
      c("claude", MODELOS.claude(), 25_000),
    ];
  else
    fila = [
      c("cloudflare", MODELOS.cloudflare(), 25_000),
      c("groq", MODELOS.groqEsperto(), 25_000),
      ...extras(25_000),
      c("groq", MODELOS.groqVisao(), 25_000),
      c("gemini", MODELOS.geminiEsperto(), 25_000),
      c("mistral", MODELOS.mistral(), 30_000),
      c("nvidia", MODELOS.nvidia(), 30_000),
      c("openrouter", MODELOS.openrouter(), 30_000),
      c("groq", MODELOS.groqRapido(), 15_000),
      c("claude", MODELOS.claude(), 40_000),
    ];
  return opts.publico ? fila : fila.filter((x) => !SO_CONTEUDO_PUBLICO.has(x.provedor));
}

/** Disjuntor por modelo: quem falhou descansa um pouco e a fila segue para o próximo, sem esperar. */
export class Disjuntor {
  private aberto = new Map<string, number>();
  private falhas = new Map<string, number>();
  constructor(private agora: () => number = Date.now) {}

  private chave(c: Candidato) {
    return `${c.provedor}:${c.modelo}`;
  }

  disponivel(c: Candidato): boolean {
    const ate = this.aberto.get(this.chave(c));
    return !ate || ate <= this.agora();
  }

  /** Limite de uso (429) respeita o Retry-After (até 10 min). Erro comum abre por 20 s, 60 s, 120 s... */
  falhou(c: Candidato, status?: number, retryAfterS?: number): void {
    const k = this.chave(c);
    const n = (this.falhas.get(k) ?? 0) + 1;
    this.falhas.set(k, n);
    const ms =
      status === 429
        ? Math.min(Math.max(retryAfterS ?? 60, 5), 600) * 1000
        : Math.min(20_000 * 2 ** (n - 1), 300_000);
    this.aberto.set(k, this.agora() + ms);
  }

  funcionou(c: Candidato): void {
    const k = this.chave(c);
    this.falhas.delete(k);
    this.aberto.delete(k);
  }

  limpar(): void {
    this.aberto.clear();
    this.falhas.clear();
  }

  /** Menor espera (ms) até algum candidato da fila voltar; 0 se algum já está livre. */
  proximaVolta(fila: Candidato[]): number {
    const t = this.agora();
    let menor = Infinity;
    for (const c of fila) {
      const ate = this.aberto.get(this.chave(c)) ?? 0;
      menor = Math.min(menor, Math.max(0, ate - t));
    }
    return Number.isFinite(menor) ? menor : 0;
  }

  estado(): Array<{ modelo: string; descansaAte: number }> {
    const t = this.agora();
    return [...this.aberto]
      .filter(([, ate]) => ate > t)
      .map(([modelo, descansaAte]) => ({ modelo, descansaAte }));
  }
}

/** Um disjuntor por isolate do Worker: vale para todas as perguntas que caem nele. */
export const disjuntor = new Disjuntor();

/** Lê o Retry-After (segundos ou data HTTP). */
export function lerRetryAfter(valor: string | null, agora = Date.now()): number | undefined {
  if (!valor) return undefined;
  const s = Number(valor);
  if (Number.isFinite(s)) return s;
  const d = Date.parse(valor);
  return Number.isFinite(d) ? Math.max(0, Math.round((d - agora) / 1000)) : undefined;
}

/** Memória curta de respostas: a mesma pergunta com o mesmo contexto (ex.: "tem opção sem glúten?" no
 * mesmo cardápio) é respondida sem gastar cota. A chave inclui o prompt de sistema inteiro, então um
 * restaurante nunca recebe a resposta de outro. Vale por isolate do Worker. */
export class CacheRespostas<T> {
  private mapa = new Map<string, { valor: T; ate: number }>();
  constructor(
    private max = 500,
    private ttlMs = 15 * 60_000,
    private agora: () => number = Date.now,
  ) {}

  get(k: string): T | undefined {
    const e = this.mapa.get(k);
    if (!e) return undefined;
    if (e.ate <= this.agora()) {
      this.mapa.delete(k);
      return undefined;
    }
    this.mapa.delete(k);
    this.mapa.set(k, e); // mais recente vai para o fim (LRU)
    return e.valor;
  }

  set(k: string, valor: T): void {
    this.mapa.delete(k);
    this.mapa.set(k, { valor, ate: this.agora() + this.ttlMs });
    while (this.mapa.size > this.max) this.mapa.delete(this.mapa.keys().next().value as string);
  }

  limpar(): void {
    this.mapa.clear();
  }

  get tamanho(): number {
    return this.mapa.size;
  }
}

/** Hash curto (FNV-1a 64 bits em hex) para chave de cache; não guarda o texto da conversa na chave. */
export function hashTexto(...partes: string[]): string {
  let h = 0xcbf29ce484222325n;
  const p = 0x100000001b3n;
  for (const parte of partes) {
    for (let i = 0; i < parte.length; i++) {
      h ^= BigInt(parte.charCodeAt(i));
      h = (h * p) & 0xffffffffffffffffn;
    }
    h ^= 0xffn;
    h = (h * p) & 0xffffffffffffffffn;
  }
  return h.toString(16);
}
