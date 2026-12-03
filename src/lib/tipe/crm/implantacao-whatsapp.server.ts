// Implantação pela Lebre no WhatsApp: início (pagamento confirmado), lembretes (agendador) e
// atendimento das mensagens do cliente. Regras e textos em implantacao-whatsapp.ts.
import {
  BOTOES,
  MODELOS_IMPLANTACAO,
  deveLembrar,
  foneWhatsapp,
  intencao,
  janelaAberta,
  lerSuporte,
  parametrosBoasVindas,
  parametrosConcluida,
  parametrosLembrete,
  pendentes,
  promptSuporte,
  textoBoasVindas,
  textoConcluida,
  textoHumano,
  textoLembrete,
  textoLogin,
  textoProximoPasso,
  type Contexto,
  type EstadoImplantacao,
  type PassoImplantacao,
} from "./implantacao-whatsapp";
import { pedeOptout, retornoEquipe } from "./lebre-whatsapp";
import type { WaInterativo } from "./whatsapp";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cliente Supabase sem tipos gerados para estas tabelas
type Db = { from: (t: string) => any };

export type Implantacao = {
  restaurant_id: string;
  conversation_id: string | null;
  phone: string;
  contato: string | null;
  email: string | null;
  status: "ativa" | "concluida" | "pausada";
  boas_vindas_at: string | null;
  tentativas: number;
  lembretes: number;
  ultimo_lembrete_at: string | null;
  pendentes: string[];
  updated_at?: string;
};

type ConversaWa = {
  id: string;
  phone: string;
  name?: string | null;
  lead_id?: string | null;
  last_inbound_at?: string | null;
  optout?: boolean;
  lebre_ativa?: boolean;
};

type Mensagem =
  | { tipo: "texto"; texto: string }
  | { tipo: "botoes"; texto: string; botoes: { id: string; titulo: string }[] }
  | { tipo: "modelo"; nome: string; params: string[]; texto: string };

export const modelosAprovados = () => process.env["WHATSAPP_IMPLANTACAO_MODELOS"] === "aprovados";

/** Envia pela Cloud API e registra na conversa da Central, como as demais mensagens da Lebre. */
async function enviar(db: Db, conv: ConversaWa, m: Mensagem) {
  const token = process.env["WHATSAPP_TOKEN"];
  const phoneNumberId = process.env["WHATSAPP_PHONE_NUMBER_ID"];
  if (!token || !phoneNumberId)
    return { ok: false as const, error: "WhatsApp sem credenciais de envio" };
  const wa = await import("./whatsapp");
  const cfg = { token, phoneNumberId };
  const r =
    m.tipo === "texto"
      ? await wa.sendText(cfg, conv.phone, m.texto)
      : m.tipo === "botoes"
        ? await wa.sendInteractive(cfg, conv.phone, {
            type: "button",
            body: { text: m.texto.slice(0, 1024) },
            action: {
              buttons: m.botoes.map((b) => ({
                type: "reply",
                reply: { id: b.id, title: b.titulo },
              })),
            },
          })
        : await wa.sendTemplate(cfg, conv.phone, m.nome, m.params);
  await db.from("wa_messages").insert({
    conversation_id: conv.id,
    wa_message_id: r.ok ? r.id || null : null,
    direction: "out",
    body: m.texto,
    status: r.ok ? "sent" : "failed",
    error: r.ok ? null : r.error,
    autor: "lebre",
    at: new Date().toISOString(),
  });
  if (conv.lead_id)
    await db.from("crm_activities").insert({
      lead_id: conv.lead_id,
      kind: "whatsapp",
      title: r.ok
        ? "Lebre (implantação) enviou WhatsApp"
        : "Falha ao enviar WhatsApp da implantação",
      body: m.texto.slice(0, 2000),
    });
  return r;
}

/** Corpo do modelo com as variáveis preenchidas, para a conversa na Central mostrar o que saiu. */
const preencher = (corpo: string, params: string[]) =>
  corpo.replace(/\{\{(\d+)\}\}/g, (_, n) => params[Number(n) - 1] ?? "");

/** Situação real do restaurante no banco (o mesmo que o guia da Gestão confere). */
export async function estadoDoRestaurante(db: Db, rid: string): Promise<EstadoImplantacao> {
  const conta = async (tabela: string, extra?: [string, unknown]) => {
    let q = db
      .from(tabela)
      .select("restaurant_id", { count: "exact", head: true })
      .eq("restaurant_id", rid);
    if (extra) q = q.eq(extra[0], extra[1]);
    const { count } = await q;
    return Number(count ?? 0);
  };
  const [{ data: r }, pratos, mesas, pessoas, recebimento] = await Promise.all([
    db.from("restaurants").select("logo_url").eq("id", rid).maybeSingle(),
    conta("pdv_menu_items"),
    conta("restaurant_tables", ["active", true]),
    conta("staff_members"),
    conta("restaurant_payout_accounts"),
  ]);
  return {
    temLogo: Boolean(r?.logo_url),
    pratos,
    mesas,
    pessoas,
    temRecebimento: recebimento > 0,
  };
}

async function contexto(db: Db, imp: Implantacao): Promise<Contexto> {
  const { data: r } = await db
    .from("restaurants")
    .select("name")
    .eq("id", imp.restaurant_id)
    .maybeSingle();
  return { nome: imp.contato, restaurante: String(r?.name ?? "seu restaurante"), email: imp.email };
}

async function conversa(db: Db, id: string | null): Promise<ConversaWa | null> {
  if (!id) return null;
  const { data } = await db
    .from("wa_conversations")
    .select("id, phone, name, lead_id, last_inbound_at, optout, lebre_ativa")
    .eq("id", id)
    .maybeSingle();
  return (data as ConversaWa | null) ?? null;
}

/** Boas-vindas: botões se a janela de 24 h estiver aberta; senão, o modelo aprovado. */
async function enviarBoasVindas(db: Db, imp: Implantacao, conv: ConversaWa, agora: Date) {
  const c = await contexto(db, imp);
  let r: { ok: boolean; error?: string };
  if (janelaAberta(conv.last_inbound_at, agora))
    r = await enviar(db, conv, {
      tipo: "botoes",
      texto: textoBoasVindas(c),
      botoes: [BOTOES.comecar, BOTOES.login, BOTOES.humano],
    });
  else if (modelosAprovados()) {
    const params = parametrosBoasVindas(c);
    r = await enviar(db, conv, {
      tipo: "modelo",
      nome: MODELOS_IMPLANTACAO.boasVindas.nome,
      params,
      texto: preencher(MODELOS_IMPLANTACAO.boasVindas.corpo, params),
    });
  } else r = { ok: false, error: "Aguardando a Meta aprovar os modelos da implantação" };
  await db
    .from("wa_implantacoes")
    .update(
      r.ok
        ? { boas_vindas_at: agora.toISOString(), ultimo_erro: null }
        : { tentativas: imp.tentativas + 1, ultimo_erro: String(r.error ?? "Falha").slice(0, 300) },
    )
    .eq("restaurant_id", imp.restaurant_id);
  return r.ok;
}

/** Dono do restaurante: nome e e-mail da equipe (sem consultar o Auth). */
async function dono(db: Db, rid: string) {
  const { data: papel } = await db
    .from("user_roles")
    .select("user_id")
    .eq("restaurant_id", rid)
    .eq("role", "owner")
    .limit(1)
    .maybeSingle();
  if (!papel?.user_id) return null;
  const { data: s } = await db
    .from("staff_members")
    .select("display_name, email")
    .eq("restaurant_id", rid)
    .eq("user_id", papel.user_id)
    .maybeSingle();
  return s ? { nome: String(s.display_name ?? ""), email: String(s.email ?? "") } : null;
}

/**
 * Começa a implantação de um restaurante que acabou de pagar. Idempotente: se já existe, não
 * faz nada. Prefere a conversa em que a pessoa se cadastrou pelo WhatsApp; senão, o WhatsApp
 * informado no cadastro do site.
 */
export async function iniciarImplantacao(db: Db, rid: string, agora = new Date()) {
  const { data: ja } = await db
    .from("wa_implantacoes")
    .select("restaurant_id")
    .eq("restaurant_id", rid)
    .maybeSingle();
  if (ja) return { ok: true as const, nova: false };
  const { data: r } = await db
    .from("restaurants")
    .select("id, name, phone")
    .eq("id", rid)
    .maybeSingle();
  if (!r) return { ok: false as const, motivo: "Restaurante não encontrado" };
  const d = await dono(db, rid);

  let conv: ConversaWa | null = null;
  if (d?.email) {
    const { data } = await db
      .from("wa_conversations")
      .select("id, phone, name, lead_id, last_inbound_at, optout, lebre_ativa")
      .eq("cadastro->>email", d.email.toLowerCase())
      .order("last_message_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    conv = (data as ConversaWa | null) ?? null;
  }
  const fone = foneWhatsapp(r.phone);
  if (!conv && fone) {
    const { data } = await db
      .from("wa_conversations")
      .select("id, phone, name, lead_id, last_inbound_at, optout, lebre_ativa")
      .like("phone", `%${fone.slice(-8)}`)
      .limit(1)
      .maybeSingle();
    conv = (data as ConversaWa | null) ?? null;
  }
  if (!conv && fone) {
    const { data } = await db
      .from("wa_conversations")
      .insert({ phone: fone, name: d?.nome || null })
      .select("id, phone, name, lead_id, last_inbound_at, optout, lebre_ativa")
      .single();
    conv = (data as ConversaWa | null) ?? null;
  }
  if (!conv) return { ok: false as const, motivo: "Cadastro sem WhatsApp" };
  if (conv.optout) return { ok: false as const, motivo: "Pediu para não receber mensagens" };

  const imp: Implantacao = {
    restaurant_id: rid,
    conversation_id: conv.id,
    phone: conv.phone,
    contato: d?.nome || conv.name || null,
    email: d?.email || null,
    status: "ativa",
    boas_vindas_at: null,
    tentativas: 0,
    lembretes: 0,
    ultimo_lembrete_at: null,
    pendentes: [],
  };
  const { error } = await db.from("wa_implantacoes").insert(imp);
  // Outra chamada (webhook e tela ao mesmo tempo) já começou: ela envia as boas-vindas.
  if (error) return { ok: true as const, nova: false };
  await db
    .from("wa_conversations")
    .update({ etapa: "cliente", lebre_ativa: true, temperatura: "quente" })
    .eq("id", conv.id);
  if (conv.lead_id)
    await db.from("crm_activities").insert({
      lead_id: conv.lead_id,
      kind: "whatsapp",
      title: "Plano pago: Lebre começou a implantação pelo WhatsApp",
      body: `${r.name}`,
    });
  const enviada = await enviarBoasVindas(db, imp, conv, agora);
  return { ok: true as const, nova: true, enviada };
}

/** Agendador (a cada 5 min): boas-vindas pendentes, lembretes e conclusão. */
export async function processarImplantacoes(db: Db, agora = new Date()) {
  const { data } = await db
    .from("wa_implantacoes")
    .select("*")
    .eq("status", "ativa")
    .order("created_at", { ascending: true })
    .limit(100);
  const res = { boasVindas: 0, lembretes: 0, concluidas: 0 };
  for (const imp of (data ?? []) as Implantacao[]) {
    try {
      const conv = await conversa(db, imp.conversation_id);
      if (!conv || conv.optout) {
        await db
          .from("wa_implantacoes")
          .update({ status: "pausada" })
          .eq("restaurant_id", imp.restaurant_id);
        continue;
      }
      if (!imp.boas_vindas_at) {
        // Tenta de novo de hora em hora, no máximo 72 vezes (3 dias).
        const ultima = imp.updated_at ? Date.parse(imp.updated_at) : 0;
        if (imp.tentativas < 72 && agora.getTime() - ultima > 55 * 60e3)
          if (await enviarBoasVindas(db, imp, conv, agora)) res.boasVindas++;
        continue;
      }
      const p = pendentes(await estadoDoRestaurante(db, imp.restaurant_id));
      if (p.join() !== (imp.pendentes ?? []).join())
        await db
          .from("wa_implantacoes")
          .update({ pendentes: p })
          .eq("restaurant_id", imp.restaurant_id);
      if (!p.length) {
        await concluir(db, imp, conv, agora);
        res.concluidas++;
        continue;
      }
      if (
        deveLembrar({
          boasVindasAt: imp.boas_vindas_at,
          lembretes: imp.lembretes,
          ultimoContatoAt: conv.last_inbound_at ?? null,
          pendentes: p.length,
          agora,
        })
      ) {
        if (await lembrar(db, imp, conv, p, agora)) res.lembretes++;
      }
    } catch (e) {
      console.error("[implantacao]", imp.restaurant_id, (e as Error).message);
    }
  }
  return res;
}

async function lembrar(
  db: Db,
  imp: Implantacao,
  conv: ConversaWa,
  p: PassoImplantacao[],
  agora: Date,
) {
  const c = await contexto(db, imp);
  let r: { ok: boolean };
  if (janelaAberta(conv.last_inbound_at, agora))
    r = await enviar(db, conv, {
      tipo: "botoes",
      texto: textoLembrete(c, p),
      botoes: [BOTOES.comecar, BOTOES.humano],
    });
  else if (modelosAprovados()) {
    const params = parametrosLembrete(c, p);
    r = await enviar(db, conv, {
      tipo: "modelo",
      nome: MODELOS_IMPLANTACAO.lembrete.nome,
      params,
      texto: preencher(MODELOS_IMPLANTACAO.lembrete.corpo, params),
    });
  } else return false;
  // Conta o lembrete mesmo se a Meta recusar, para não insistir no mesmo dia.
  await db
    .from("wa_implantacoes")
    .update({ lembretes: imp.lembretes + 1, ultimo_lembrete_at: agora.toISOString() })
    .eq("restaurant_id", imp.restaurant_id);
  return r.ok;
}

async function concluir(db: Db, imp: Implantacao, conv: ConversaWa, agora: Date) {
  await db
    .from("wa_implantacoes")
    .update({ status: "concluida", concluida_at: agora.toISOString(), pendentes: [] })
    .eq("restaurant_id", imp.restaurant_id);
  const c = await contexto(db, imp);
  if (janelaAberta(conv.last_inbound_at, agora))
    await enviar(db, conv, { tipo: "texto", texto: textoConcluida(c) });
  else if (modelosAprovados()) {
    const params = parametrosConcluida(c);
    await enviar(db, conv, {
      tipo: "modelo",
      nome: MODELOS_IMPLANTACAO.concluida.nome,
      params,
      texto: preencher(MODELOS_IMPLANTACAO.concluida.corpo, params),
    });
  }
  if (conv.lead_id)
    await db.from("crm_activities").insert({
      lead_id: conv.lead_id,
      kind: "whatsapp",
      title: "Implantação concluída",
      body: `${c.restaurante}: cardápio, mesas, recebimentos, equipe e logomarca prontos.`,
    });
}

/**
 * Atende a mensagem de um cliente em implantação (ou já implantado). Devolve false se a conversa
 * não é de cliente, para o atendimento comercial seguir normalmente.
 */
export async function atenderImplantacao(
  db: Db,
  conv: ConversaWa,
  texto: string,
  agora = new Date(),
  interativo?: WaInterativo,
): Promise<boolean> {
  const { data } = await db
    .from("wa_implantacoes")
    .select("*")
    .eq("conversation_id", conv.id)
    .limit(1)
    .maybeSingle();
  const imp = data as Implantacao | null;
  if (!imp) return false;
  // "Cancelar" de quem é cliente costuma ser sobre o plano: vai para a equipe, não vira opt-out.
  const cancelarPlano = /^\s*cancelar[!.\s]*$/i.test(texto);
  if (!cancelarPlano && pedeOptout(texto)) {
    await db
      .from("wa_implantacoes")
      .update({ status: "pausada" })
      .eq("restaurant_id", imp.restaurant_id);
    return false; // o atendimento comum registra o opt-out e confirma
  }

  const { data: cfg } = await db
    .from("wa_settings")
    .select("lebre_ativa")
    .eq("id", true)
    .maybeSingle();
  if (cfg?.lebre_ativa === false || conv.lebre_ativa === false) {
    // Alguém da equipe assumiu (ou a Lebre está desligada): só avisa a Central.
    await db
      .from("wa_conversations")
      .update({ precisa_humano: true, motivo_humano: "Cliente em implantação escreveu" })
      .eq("id", conv.id);
    return true;
  }

  const c = await contexto(db, imp);
  const p = pendentes(await estadoDoRestaurante(db, imp.restaurant_id));
  const quer = intencao(texto, interativo?.tipo === "botao" ? interativo.id : undefined);
  let resposta: string;
  let humano = false;
  let motivo: string | undefined;

  if (quer === "humano" || cancelarPlano) {
    humano = true;
    motivo = cancelarPlano
      ? "Implantação: cliente escreveu cancelar"
      : "Implantação: pediu para falar com a equipe";
    resposta = textoHumano(c, retornoEquipe(agora));
  } else if (quer === "login") {
    resposta = textoLogin(c);
  } else if (quer === "comecar" || quer === "pronto") {
    resposta = (quer === "pronto" && p.length ? "Boa! " : "") + textoProximoPasso(c, p);
  } else {
    const { publicFacts } = await import("../lebre-fatos");
    const { askAI, AIUnavailable } = await import("../ai.server");
    try {
      const bruto = await askAI({
        system: promptSuporte({ fatos: publicFacts, c, p, quando: retornoEquipe(agora) }),
        question: `Conversa até agora:\n${await historico(db, conv.id)}\n\nResponda à última mensagem do cliente.`,
        maxTokens: 600,
        tarefa: "esperta",
        esperaMaxMs: 12_000,
      });
      const d = lerSuporte(bruto);
      resposta = d.resposta;
      humano = d.humano;
      motivo = d.motivo
        ? `Implantação: ${d.motivo}`
        : d.humano
          ? "Implantação: a Lebre pediu ajuda"
          : undefined;
      if (!resposta) resposta = textoHumano(c, retornoEquipe(agora));
    } catch (e) {
      if (!(e instanceof AIUnavailable)) console.error("[implantacao]", (e as Error).message);
      humano = true;
      motivo = "Implantação: Lebre indisponível no momento";
      resposta = textoHumano(c, retornoEquipe(agora));
    }
  }

  await enviar(db, conv, { tipo: "texto", texto: resposta });
  await db
    .from("wa_conversations")
    .update({
      etapa: "cliente",
      last_message_at: agora.toISOString(),
      ...(humano
        ? {
            precisa_humano: true,
            motivo_humano: motivo ?? null,
            status: "open",
            lebre_ativa: false,
          }
        : { unread: 0, status: "waiting" }),
    })
    .eq("id", conv.id);
  if (humano && conv.lead_id)
    await db.from("crm_tasks").insert({
      lead_id: conv.lead_id,
      title: `Implantação (${c.restaurante}): responder no WhatsApp`,
      due_at: agora.toISOString(),
    });
  return true;
}

async function historico(db: Db, convId: string) {
  const { data } = await db
    .from("wa_messages")
    .select("direction, body, autor")
    .eq("conversation_id", convId)
    .order("at", { ascending: false })
    .limit(12);
  return ((data ?? []) as { direction: string; body: string; autor: string | null }[])
    .reverse()
    .map(
      (m) =>
        `${m.direction === "in" ? "Cliente" : m.autor === "equipe" ? "Equipe Tipe" : "Lebre"}: ${String(m.body).slice(0, 1000)}`,
    )
    .join("\n");
}
