// Atendimento da Lebre no WhatsApp comercial. Chamado pelo webhook depois que a
// mensagem do cliente foi gravada. Só responde dentro da janela de 24 h que o próprio
// cliente acabou de abrir; nunca inicia conversa e nunca responde quem pediu para sair.
import {
  OPTOUT_RESPOSTA,
  etapa,
  extrairFatos,
  historicoTexto,
  lerDecisao,
  mesclarFicha,
  origemPelaMensagem,
  pedeHumano,
  pedeOptout,
  promptComercial,
  respostaHumano,
  temperatura,
  type Etapa,
  type Ficha,
  type Turno,
} from "./lebre-whatsapp";
import { nomeRestaurante, type Cadastro } from "./cadastro-whatsapp";
import type { WaAnuncio, WaInterativo } from "./whatsapp";
import type { Roteiro } from "./roteiro-anuncio";

type Db = { from: (t: string) => any };
export type Conversa = {
  id: string;
  phone: string;
  name: string | null;
  lead_id: string | null;
  prospect_id?: string | null;
  lebre_ativa?: boolean;
  optout?: boolean;
  ficha?: Ficha | null;
  etapa?: Etapa;
  lebre_respostas?: number;
  primeira_resposta_at?: string | null;
  origem?: string | null;
  cadastro?: Cadastro | null;
  cadastro_token?: string | null;
  roteiro?: Roteiro | null;
};

const ultimos8 = (fone: string) => fone.replace(/\D/g, "").slice(-8);

/** Liga a conversa nova a um restaurante da Prospecção pelo telefone e marca que ele respondeu. */
export async function vincularProspect(db: Db, conv: Conversa) {
  if (conv.prospect_id) return;
  const fim = ultimos8(conv.phone);
  if (fim.length < 8) return;
  const { data: p } = await db
    .from("crm_prospects")
    .select("id, status, lead_id")
    .or(`whatsapp.like.%${fim},phone.like.%${fim}`)
    .limit(1)
    .maybeSingle();
  if (!p) return;
  await db
    .from("wa_conversations")
    .update({
      prospect_id: p.id,
      origem: "prospeccao",
      ...(p.lead_id && !conv.lead_id ? { lead_id: p.lead_id } : {}),
    })
    .eq("id", conv.id);
  if (p.status === "novo" || p.status === "em_contato")
    await db
      .from("crm_prospects")
      .update({ status: "respondeu", updated_at: new Date().toISOString() })
      .eq("id", p.id);
  conv.prospect_id = p.id;
  if (p.lead_id && !conv.lead_id) conv.lead_id = p.lead_id;
}

async function enviar(db: Db, conv: Conversa, texto: string) {
  const token = process.env["WHATSAPP_TOKEN"];
  const phoneNumberId = process.env["WHATSAPP_PHONE_NUMBER_ID"];
  if (!token || !phoneNumberId)
    return { ok: false as const, error: "WhatsApp sem credenciais de envio" };
  const { sendText } = await import("./whatsapp");
  const r = await sendText({ token, phoneNumberId }, conv.phone, texto);
  const agora = new Date().toISOString();
  await db.from("wa_messages").insert({
    conversation_id: conv.id,
    wa_message_id: r.ok ? r.id || null : null,
    direction: "out",
    body: texto,
    status: r.ok ? "sent" : "failed",
    error: r.ok ? null : r.error,
    autor: "lebre",
    at: agora,
  });
  if (conv.lead_id)
    await db
      .from("crm_activities")
      .insert({
        lead_id: conv.lead_id,
        kind: "whatsapp",
        title: r.ok ? "Lebre respondeu no WhatsApp" : "Falha ao enviar WhatsApp",
        body: texto.slice(0, 2000),
      });
  return r;
}

/**
 * Cria o lead no CRM assim que a conversa tem restaurante + (nome, e-mail ou demonstração).
 * O telefone do WhatsApp já é o contato: e-mail é opcional (antes uma demo pedida sem e-mail
 * ficava fora do funil, sem oportunidade nem tarefa).
 */
export function leadPronto(f: Ficha) {
  return Boolean(f.restaurante && (f.nome || f.email || f.demo));
}

async function criarLeadSePronto(db: Db, conv: Conversa, f: Ficha, forcar = false) {
  // Anúncio: o lead nasce quando a pessoa termina o diagnóstico, mesmo sem nome do restaurante.
  if (conv.lead_id || (!leadPronto(f) && !forcar)) return;
  const notas = [
    conv.origem === "anuncio"
      ? "Lead do anúncio no WhatsApp, diagnóstico feito pela Lebre."
      : "Lead do WhatsApp comercial, qualificado pela Lebre.",
    f.dor ? `Dor principal: ${f.dor}` : "",
    f.interesse ? `Interesse: ${f.interesse}` : "",
    f.demo ? `Demonstração pedida para: ${f.demo}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const { data: lead } = await db
    .from("restaurant_leads")
    .insert({
      restaurant_name:
        f.restaurante ?? (conv.name ? `Restaurante de ${conv.name}` : "Restaurante (anúncio no WhatsApp)"),
      contact_name: f.nome ?? conv.name ?? "Contato do WhatsApp",
      email: f.email ?? null,
      phone: `+${conv.phone}`,
      city: f.cidade ?? null,
      neighborhood: f.bairro ?? null,
      pdv_system: f.pdv ?? null,
      tables_range: f.mesas ? String(f.mesas) : null,
      message: f.dor ?? null,
      discovery_source: "whatsapp",
      origin_page: "whatsapp/comercial",
      utm_source: "whatsapp",
      utm_medium: conv.origem ?? "direto",
      marketing_opt_in: false,
      notes: notas,
    })
    .select("id")
    .single();
  if (!lead) return;
  conv.lead_id = lead.id;
  await db.from("wa_conversations").update({ lead_id: lead.id }).eq("id", conv.id);
  if (conv.prospect_id)
    await db
      .from("crm_prospects")
      .update({
        status: "convertido",
        lead_id: lead.id,
        next_touch_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", conv.prospect_id);
}

/** O formulário de cadastro do WhatsApp alimenta a mesma ficha e o mesmo lead do CRM. */
async function cadastroNaFicha(db: Db, conv: Conversa, c: Cadastro) {
  const ficha = mesclarFicha((conv.ficha as Ficha) ?? {}, {
    nome: c.nome,
    email: c.email,
    restaurante: nomeRestaurante(c),
    mesas: c.mesas,
    cidade: c.empresa?.cidade,
    bairro: c.empresa?.bairro,
    interesse: `Aderir à Tipe (plano ${c.plano})`,
  });
  conv.ficha = ficha;
  await criarLeadSePronto(db, conv, ficha);
  await db
    .from("wa_conversations")
    .update({
      ficha,
      temperatura: "quente",
      etapa: etapa(ficha, conv.etapa ?? "novo"),
      ...(conv.name ? {} : { name: c.nome }),
    })
    .eq("id", conv.id);
  if (conv.lead_id)
    await db.from("crm_activities").insert({
      lead_id: conv.lead_id,
      kind: "whatsapp",
      title: "Formulário de cadastro preenchido no WhatsApp",
      body: [
        `CNPJ ${c.cnpj}${c.empresa ? ` (${c.empresa.razao})` : ""}`,
        `${c.mesas} mesas, plano ${c.plano}`,
        `Responsável: ${c.nome} <${c.email}>`,
      ].join("\n"),
    });
}

/** Atende uma mensagem que acabou de chegar. Erros aqui nunca impedem o webhook de confirmar. */
export async function atenderComLebre(
  db: Db,
  conv: Conversa,
  texto: string,
  agora = new Date(),
  interativo?: WaInterativo,
  anuncio?: WaAnuncio,
) {
  if (conv.optout) return;
  // Cliente que já pagou o plano: a Lebre atende como suporte de implantação.
  const { atenderImplantacao } = await import("./implantacao-whatsapp.server");
  if (await atenderImplantacao(db, conv, texto, agora, interativo)) return;
  const ficha0: Ficha = (conv.ficha as Ficha) ?? {};

  if (pedeOptout(texto)) {
    await db
      .from("crm_optout")
      .upsert(
        { value: conv.phone, kind: "phone", reason: "Pediu para sair pelo WhatsApp" },
        { onConflict: "value" },
      );
    await db
      .from("wa_conversations")
      .update({
        optout: true,
        lebre_ativa: false,
        precisa_humano: false,
        status: "resolved",
        etapa: "perdido",
      })
      .eq("id", conv.id);
    if (conv.prospect_id)
      await db
        .from("crm_prospects")
        .update({ status: "opt_out", next_touch_at: null, updated_at: agora.toISOString() })
        .eq("id", conv.prospect_id);
    await enviar(db, conv, OPTOUT_RESPOSTA);
    return;
  }

  const { data: cfg } = await db
    .from("wa_settings")
    .select("lebre_ativa, limite_por_conversa")
    .eq("id", true)
    .maybeSingle();
  const ligada = cfg?.lebre_ativa ?? true;
  const limite = cfg?.limite_por_conversa ?? 30;

  // Cadastro pelo formulário do WhatsApp: botões e respostas do Flow, ou pedido para aderir.
  const { tratarCadastro } = await import("./cadastro-whatsapp.server");
  const atendido = await tratarCadastro(
    db,
    conv,
    texto,
    interativo,
    {
      enviarTexto: (t) => enviar(db, conv, t),
      aoPreencher: (c) => cadastroNaFicha(db, conv, c),
    },
    ligada && conv.lebre_ativa !== false,
  );
  if (atendido) {
    await db
      .from("wa_conversations")
      .update({
        ...(ligada && conv.lebre_ativa !== false ? { unread: 0, status: "waiting" } : {}),
        last_message_at: new Date().toISOString(),
        ...(conv.primeira_resposta_at ? {} : { primeira_resposta_at: agora.toISOString() }),
      })
      .eq("id", conv.id);
    return;
  }
  if (!ligada || conv.lebre_ativa === false) {
    await db.from("wa_conversations").update({ precisa_humano: true }).eq("id", conv.id);
    return;
  }
  if ((conv.lebre_respostas ?? 0) >= limite) {
    await db
      .from("wa_conversations")
      .update({
        precisa_humano: true,
        motivo_humano: "Conversa longa: vale uma pessoa assumir",
        lebre_ativa: false,
      })
      .eq("id", conv.id);
    return;
  }

  const origem = conv.origem ?? origemPelaMensagem(texto);
  if (origem && !conv.origem) conv.origem = origem;
  const fatosMensagem = extrairFatos(texto);
  let ficha = mesclarFicha(ficha0, fatosMensagem);
  let resposta: string;
  let humano = false;
  let motivo: string | undefined;

  // Anúncio clique para o WhatsApp: diagnóstico, vídeo, preço e adesão com respostas prontas.
  let contextoExtra: string | undefined;
  if (!pedeHumano(texto)) {
    const { atenderRoteiroAnuncio } = await import("./roteiro-anuncio.server");
    const rt = await atenderRoteiroAnuncio(db, conv, texto, agora, interativo, anuncio);
    if (rt.atendido) {
      const f = rt.ficha;
      const passo = conv.roteiro?.passo;
      await criarLeadSePronto(db, conv, f, passo !== "mesas" && passo !== "espera" && passo !== "dor");
      await db
        .from("wa_conversations")
        .update({
          roteiro: conv.roteiro,
          origem: conv.origem ?? "anuncio",
          ficha: f,
          temperatura: conv.roteiro?.viuPreco ? "quente" : temperatura(f),
          etapa: etapa(f, conv.etapa ?? "novo"),
          lebre_respostas: (conv.lebre_respostas ?? 0) + (rt.enviados ? 1 : 0),
          ...(conv.primeira_resposta_at || !rt.enviados ? {} : { primeira_resposta_at: agora.toISOString() }),
          ...(rt.humano
            ? { precisa_humano: true, motivo_humano: rt.humano, status: "open", lebre_ativa: false }
            : { unread: 0, status: "waiting" }),
          last_message_at: agora.toISOString(),
        })
        .eq("id", conv.id);
      if (rt.humano && conv.lead_id)
        await db.from("crm_tasks").insert({ lead_id: conv.lead_id, title: rt.humano, due_at: agora.toISOString() });
      return;
    }
    if (rt.roteiro) {
      const { contextoRoteiro } = await import("./roteiro-anuncio");
      contextoExtra = contextoRoteiro(rt.roteiro);
    }
  }

  if (pedeHumano(texto)) {
    humano = true;
    motivo = "Pediu para falar com uma pessoa";
    resposta = respostaHumano(ficha, agora);
  } else if (
    fatosMensagem.pdv &&
    fatosMensagem.pdv !== ficha0.pdv &&
    ficha0.nome &&
    ficha0.restaurante &&
    ficha0.dor &&
    /pagamento|pagar|conta|caixa|fila/i.test(ficha0.dor)
  ) {
    const primeiroNome = ficha0.nome.split(" ")[0];
    resposta = `Certo, ${primeiroNome}! Então o ${ficha.restaurante} usa o ${fatosMensagem.pdv} como sistema de PDV. Com o Tipe Pay, o cliente pode pagar a conta pelo celular, sem precisar esperar o garçom trazer a conta ou enfrentar a fila do caixa. Quer saber mais sobre como funciona?`;
  } else if (
    !conv.primeira_resposta_at &&
    !ficha.nome &&
    !ficha.restaurante &&
    !ficha.mesas &&
    !ficha.email &&
    !ficha.pdv &&
    /\b(vim pelo site|quero saber mais sobre a tipe|quero conhecer a tipe|quero saber como funciona)\b/i.test(texto)
  ) {
    // A entrada genérica do site recebe uma abertura fixa, curta e com uma pergunta só.
    resposta =
      "Oi! Eu sou a Lebre, da Tipe. Sou assistente virtual e vou te ajudar por aqui. Como posso te chamar?";
  } else {
    const { data: hist } = await db
      .from("wa_messages")
      .select("direction, body, autor, at")
      .eq("conversation_id", conv.id)
      .order("at", { ascending: false })
      .limit(14);
    const turnos: Turno[] = (
      (hist ?? []) as { direction: string; body: string; autor: string | null }[]
    )
      .reverse()
      .map((m) => ({
        autor: m.direction === "in" ? "cliente" : m.autor === "equipe" ? "equipe" : "lebre",
        texto: m.body,
      }));
    const { publicFacts } = await import("../lebre-fatos");
    const { askAI, AIUnavailable } = await import("../ai.server");
    try {
      const bruto = await askAI({
        system: promptComercial({
          fatos: publicFacts,
          ficha,
          agora,
          primeira: !conv.primeira_resposta_at,
          extra: contextoExtra,
        }),
        question: `Conversa até agora:\n${historicoTexto(turnos)}\n\nResponda à última mensagem do cliente.`,
        maxTokens: 700,
        tarefa: "esperta",
        esperaMaxMs: 12_000,
      });
      const d = lerDecisao(bruto, ficha);
      resposta = d.resposta;
      ficha = d.ficha;
      humano = d.humano;
      motivo = d.motivo ?? (d.humano ? "A Lebre pediu ajuda da equipe" : undefined);
    } catch (e) {
      if (!(e instanceof AIUnavailable)) console.error("[lebre-whatsapp]", (e as Error).message);
      humano = true;
      motivo = "Lebre indisponível no momento";
      resposta = respostaHumano(ficha, agora);
    }
  }
  if (!resposta.trim()) return;
  // Última barreira: nunca envia a ficha/decisão interna como texto ao cliente.
  if (/^\s*\{\s*"(?:resposta|ficha|humano)"\s*:/i.test(resposta)) {
    humano = true;
    motivo = "Resposta automática em formato inválido";
    resposta =
      "Desculpa, tive um problema para preparar minha resposta. Vou chamar alguém da equipe para continuar com você.";
  }

  const novaEtapa = etapa(ficha, conv.etapa ?? "novo");
  const demoNova = Boolean(ficha.demo && ficha.demo !== ficha0.demo);
  if (demoNova && !humano) {
    humano = true;
    motivo = `Confirmar demonstração: ${ficha.demo}`;
  }

  const r = await enviar(db, conv, resposta);
  await criarLeadSePronto(db, conv, ficha);
  if (demoNova && conv.lead_id) {
    await db
      .from("crm_activities")
      .insert({
        lead_id: conv.lead_id,
        kind: "whatsapp",
        title: "Demonstração pedida pelo WhatsApp",
        body: `Horário pedido: ${ficha.demo}`,
      });
    await db
      .from("crm_tasks")
      .insert({
        lead_id: conv.lead_id,
        title: `Confirmar demonstração (${ficha.restaurante ?? ficha.nome ?? "WhatsApp"}): ${ficha.demo}`,
        due_at: agora.toISOString(),
      });
  }
  await db
    .from("wa_conversations")
    .update({
      ficha,
      temperatura: temperatura(ficha),
      etapa: novaEtapa,
      origem: conv.origem ?? null,
      ...(conv.roteiro ? { roteiro: conv.roteiro } : {}),
      lebre_respostas: (conv.lebre_respostas ?? 0) + (r.ok ? 1 : 0),
      ...(conv.primeira_resposta_at || !r.ok ? {} : { primeira_resposta_at: agora.toISOString() }),
      ...(ficha.nome && !conv.name ? { name: ficha.nome } : {}),
      ...(humano
        ? {
            precisa_humano: true,
            motivo_humano: motivo ?? null,
            status: "open",
            lebre_ativa: false,
          }
        : { unread: 0, status: "waiting" }),
      last_message_at: agora.toISOString(),
    })
    .eq("id", conv.id);
}
