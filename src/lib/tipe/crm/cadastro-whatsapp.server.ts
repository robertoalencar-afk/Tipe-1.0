// Cadastro do restaurante pelo WhatsApp: rede e banco. As regras estão em cadastro-whatsapp.ts.
import {
  BOTAO_CERTO,
  BOTAO_CORRIGIR,
  ERRO_CAMPO,
  TEXTO_ABRIR,
  TEXTO_CORRIGIR,
  cadastroValido,
  enderecoCompleto,
  lerEmpresa,
  lerRespostas,
  linkCadastro,
  mensagemConfirmacao,
  mensagemFormulario,
  nomeRestaurante,
  novoToken,
  pedeCadastro,
  planoDasMesas,
  textoConfirmacao,
  textoLink,
  type Cadastro,
  type Empresa,
  type Respostas,
} from "./cadastro-whatsapp";
import type { WaInterativo } from "./whatsapp";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cliente do Supabase sem tipos das tabelas wa_*
type Db = { from: (t: string) => any };
export type ConversaCadastro = {
  id: string;
  phone: string;
  name: string | null;
  lead_id: string | null;
  cadastro?: Cadastro | null;
  cadastro_token?: string | null;
};
/** O que o atendimento da Lebre empresta: envio de texto registrado e criação do lead. */
export type Ajudantes = {
  enviarTexto: (texto: string) => Promise<{ ok: boolean }>;
  aoPreencher: (c: Cadastro) => Promise<void>;
};

/** Busca a empresa pelo CNPJ na BrasilAPI (grátis, dados públicos da Receita). */
export async function consultarCnpj(
  cnpj: string,
  fetcher: typeof fetch = fetch,
): Promise<
  { achou: true; empresa: Empresa } | { achou: false; motivo: "nao_existe" | "indisponivel" }
> {
  try {
    const res = await fetcher(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
      headers: { Accept: "application/json", "User-Agent": "Tipe/1.0" },
      signal: AbortSignal.timeout(6000),
    });
    if (res.status === 404 || res.status === 400) return { achou: false, motivo: "nao_existe" };
    if (!res.ok) return { achou: false, motivo: "indisponivel" };
    const empresa = lerEmpresa((await res.json()) as Record<string, unknown>);
    return empresa ? { achou: true, empresa } : { achou: false, motivo: "indisponivel" };
  } catch {
    return { achou: false, motivo: "indisponivel" };
  }
}

function credenciais() {
  const token = process.env["WHATSAPP_TOKEN"];
  const phoneNumberId = process.env["WHATSAPP_PHONE_NUMBER_ID"];
  return token && phoneNumberId ? { token, phoneNumberId } : null;
}

async function enviarInterativo(
  db: Db,
  conv: ConversaCadastro,
  interactive: Record<string, unknown>,
  resumo: string,
) {
  const cfg = credenciais();
  if (!cfg) return { ok: false as const };
  const { sendInteractive } = await import("./whatsapp");
  const r = await sendInteractive(cfg, conv.phone, interactive);
  await db.from("wa_messages").insert({
    conversation_id: conv.id,
    wa_message_id: r.ok ? r.id || null : null,
    direction: "out",
    body: resumo,
    status: r.ok ? "sent" : "failed",
    error: r.ok ? null : r.error,
    autor: "lebre",
    at: new Date().toISOString(),
  });
  return r;
}

async function salvar(db: Db, conv: ConversaCadastro, cadastro: Cadastro | null, token?: string) {
  conv.cadastro = cadastro;
  if (token) conv.cadastro_token = token;
  await db
    .from("wa_conversations")
    .update({ cadastro, ...(token ? { cadastro_token: token } : {}) })
    .eq("id", conv.id);
}

/** Abre o formulário. Sem Flow publicado, manda o link do /cadastro (o cadastro nunca trava). */
export async function enviarFormulario(
  db: Db,
  conv: ConversaCadastro,
  ajuda: Ajudantes,
  o: {
    texto?: string | undefined;
    inicial?: Partial<Respostas> | undefined;
    corrigir?: boolean;
  } = {},
) {
  const flowId = process.env["WHATSAPP_FLOW_CADASTRO_ID"];
  if (!flowId) {
    await ajuda.enviarTexto(
      "Perfeito! O cadastro leva menos de 2 minutos por aqui: https://tipe.digital/cadastro\nSe preferir, me chama que eu te ajudo em cada passo.",
    );
    return;
  }
  // Reaproveita o token enquanto vale: o link final e o formulário continuam do mesmo cadastro.
  const token =
    conv.cadastro_token && cadastroValido(conv.cadastro) ? conv.cadastro_token : novoToken();
  if (token !== conv.cadastro_token)
    await salvar(
      db,
      conv,
      { status: "formulario", criadoEm: new Date().toISOString() } as Cadastro,
      token,
    );
  await enviarInterativo(
    db,
    conv,
    mensagemFormulario({
      flowId,
      token,
      texto: o.texto ?? TEXTO_ABRIR,
      inicial: o.inicial,
      corrigir: o.corrigir,
      rascunho: process.env["WHATSAPP_FLOW_CADASTRO_MODO"] === "draft",
    }),
    `${o.texto ?? TEXTO_ABRIR}\n[Formulário de cadastro: Preencher cadastro]`,
  );
}

async function receberFormulario(
  db: Db,
  conv: ConversaCadastro,
  ajuda: Ajudantes,
  token: string,
  dados: Record<string, unknown>,
) {
  if (!token || token !== conv.cadastro_token || !cadastroValido(conv.cadastro)) {
    await enviarFormulario(db, conv, ajuda, {
      texto: "Esse formulário expirou. Toque abaixo para preencher de novo, é rapidinho.",
    });
    return;
  }
  const lido = lerRespostas(dados);
  if (!lido.ok) {
    const parcial: Partial<Respostas> = {
      cnpj: typeof dados["cnpj"] === "string" ? dados["cnpj"].replace(/\D/g, "").slice(0, 14) : "",
      nome: typeof dados["nome"] === "string" ? dados["nome"].slice(0, 80) : "",
      email: typeof dados["email"] === "string" ? dados["email"].slice(0, 120) : "",
    };
    await enviarFormulario(db, conv, ajuda, { texto: ERRO_CAMPO[lido.erro], inicial: parcial });
    return;
  }
  const r = lido.respostas;
  const busca = await consultarCnpj(r.cnpj);
  if (!busca.achou && busca.motivo === "nao_existe") {
    await enviarFormulario(db, conv, ajuda, { texto: ERRO_CAMPO["naoEncontrado"], inicial: r });
    return;
  }
  const cadastro: Cadastro = {
    ...r,
    plano: planoDasMesas(r.mesas),
    ...(busca.achou ? { empresa: busca.empresa } : {}),
    status: "confirmar",
    criadoEm: conv.cadastro?.criadoEm ?? new Date().toISOString(),
  };
  await salvar(db, conv, cadastro);
  await ajuda.aoPreencher(cadastro);
  await enviarInterativo(
    db,
    conv,
    mensagemConfirmacao(textoConfirmacao(cadastro)),
    `${textoConfirmacao(cadastro)}\n[Botões: Está certo ✅ | Preciso corrigir ❌]`,
  );
}

async function confirmar(db: Db, conv: ConversaCadastro, ajuda: Ajudantes) {
  const c = conv.cadastro!;
  const link = linkCadastro(conv.cadastro_token!);
  await salvar(db, conv, { ...c, status: "confirmado" });
  await ajuda.enviarTexto(textoLink(c, link));
  if (conv.lead_id) {
    await db.from("crm_activities").insert({
      lead_id: conv.lead_id,
      kind: "whatsapp",
      title: "Cadastro confirmado pelo WhatsApp",
      body: `${nomeRestaurante(c)} confirmou os dados (${c.mesas} mesas, plano ${c.plano}) e recebeu o link para aderir.`,
    });
    await db.from("crm_tasks").insert({
      lead_id: conv.lead_id,
      title: `Acompanhar adesão de ${nomeRestaurante(c)} (cadastro pelo WhatsApp)`,
      due_at: new Date(Date.now() + 24 * 3600_000).toISOString(),
    });
  }
}

/**
 * Trata o cadastro antes da Lebre conversar. Devolve true quando a mensagem já foi atendida.
 * Respostas de botão/formulário são tratadas mesmo com a Lebre pausada (são do próprio cadastro).
 */
export async function tratarCadastro(
  db: Db,
  conv: ConversaCadastro,
  texto: string,
  interativo: WaInterativo | undefined,
  ajuda: Ajudantes,
  lebreLigada: boolean,
): Promise<boolean> {
  if (interativo?.tipo === "formulario") {
    await receberFormulario(db, conv, ajuda, interativo.token, interativo.dados);
    return true;
  }
  if (
    interativo?.tipo === "botao" &&
    (interativo.id === BOTAO_CERTO || interativo.id === BOTAO_CORRIGIR)
  ) {
    const c = conv.cadastro;
    if (!c || !conv.cadastro_token || !cadastroValido(c) || c.status === "formulario") {
      await enviarFormulario(db, conv, ajuda);
      return true;
    }
    if (interativo.id === BOTAO_CERTO) {
      if (c.status === "confirmado")
        await ajuda.enviarTexto(textoLink(c, linkCadastro(conv.cadastro_token)));
      else await confirmar(db, conv, ajuda);
      return true;
    }
    await enviarFormulario(db, conv, ajuda, {
      texto: TEXTO_CORRIGIR,
      inicial: c,
      corrigir: true,
    });
    return true;
  }
  if (lebreLigada && pedeCadastro(texto)) {
    await enviarFormulario(db, conv, ajuda);
    return true;
  }
  return false;
}

/** Dados do cadastro para preencher o /cadastro a partir do link do WhatsApp. */
export async function lerPreenchimento(db: Db, token: string) {
  const { data } = await db
    .from("wa_conversations")
    .select("phone, cadastro")
    .eq("cadastro_token", token)
    .maybeSingle();
  const c = data?.cadastro as Cadastro | null | undefined;
  if (!data || !c || c.status === "formulario" || !cadastroValido(c)) return null;
  return {
    restaurante: nomeRestaurante(c),
    responsavel: c.nome,
    email: c.email,
    cnpj: c.cnpj,
    endereco: enderecoCompleto(c),
    telefone: `+${String(data.phone)}`,
    mesas: c.mesas,
    plano: c.plano,
  };
}
