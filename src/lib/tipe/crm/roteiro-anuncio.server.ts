// Roteiro do anúncio no WhatsApp comercial: envia as saídas de roteiro-anuncio.ts (texto,
// botões e o vídeo do app), grava cada mensagem na Central e atualiza a ficha da conversa.
// Chamado por atenderComLebre depois do cadastro e antes da IA. Só responde dentro da janela
// de 24 h que o próprio cliente abriu.
import {
  VIDEO_DEMO,
  avancarRoteiro,
  iniciarRoteiro,
  veioDoAnuncio,
  type Passo,
  type Roteiro,
  type Saida,
} from "./roteiro-anuncio";
import { mesclarFicha, type Ficha } from "./lebre-whatsapp";
import type { WaAnuncio, WaInterativo } from "./whatsapp";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cliente Supabase sem tipos gerados
type Db = { from: (t: string) => any };
export type ConversaRoteiro = {
  id: string;
  phone: string;
  lead_id: string | null;
  origem?: string | null;
  ficha?: Ficha | null;
  roteiro?: Roteiro | null;
  primeira_resposta_at?: string | null;
};

/** Esta mensagem entra no roteiro do anúncio? (conversa nova vinda do anúncio, ou roteiro em curso) */
export function usaRoteiro(conv: ConversaRoteiro, texto: string, anuncio?: WaAnuncio) {
  if (conv.roteiro) return true;
  if (anuncio?.tipo === "ad") return true;
  return !conv.primeira_resposta_at && (conv.origem === "anuncio" || veioDoAnuncio(texto));
}

async function enviarSaida(db: Db, conv: ConversaRoteiro, s: Saida) {
  const token = process.env["WHATSAPP_TOKEN"];
  const phoneNumberId = process.env["WHATSAPP_PHONE_NUMBER_ID"];
  if (!token || !phoneNumberId)
    return { ok: false as const, error: "WhatsApp sem credenciais de envio" };
  const cfg = { token, phoneNumberId };
  const wa = await import("./whatsapp");
  let r: Awaited<ReturnType<typeof wa.sendText>>;
  let resumo: string;
  if (s.tipo === "texto") {
    resumo = s.texto;
    r = await wa.sendText(cfg, conv.phone, s.texto);
  } else if (s.tipo === "botoes") {
    resumo = `${s.texto}\n[Botões: ${s.botoes.map((b) => b.titulo).join(" · ")}]`;
    r = await wa.sendInteractive(cfg, conv.phone, {
      type: "button",
      body: { text: s.texto.slice(0, 1024) },
      action: {
        buttons: s.botoes
          .slice(0, 3)
          .map((b) => ({ type: "reply", reply: { id: b.id, title: b.titulo.slice(0, 20) } })),
      },
    });
  } else {
    const link = process.env["WHATSAPP_VIDEO_DEMO_URL"] || VIDEO_DEMO;
    resumo = `[Vídeo do app] ${s.legenda}`;
    r = await wa.sendVideo(cfg, conv.phone, link, s.legenda);
  }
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

export type ResultadoRoteiro =
  | { atendido: true; ficha: Ficha; humano?: string | undefined; enviados: number }
  | { atendido: false; roteiro: Roteiro | null };

/**
 * Atende pelo roteiro. Devolve atendido=false quando a mensagem não é do roteiro ou quando
 * nenhuma resposta pronta serve (a Lebre responde com contextoRoteiro).
 */
export async function atenderRoteiroAnuncio(
  db: Db,
  conv: ConversaRoteiro,
  texto: string,
  agora: Date,
  interativo?: WaInterativo,
  anuncio?: WaAnuncio,
): Promise<ResultadoRoteiro> {
  if (!usaRoteiro(conv, texto, anuncio)) return { atendido: false, roteiro: null };
  const botao = interativo?.tipo === "botao" ? interativo.id : undefined;
  const dadosAnuncio =
    anuncio?.tipo === "ad" ? { id: anuncio.id, titulo: anuncio.titulo } : undefined;
  const passo: Passo = conv.roteiro
    ? avancarRoteiro(conv.roteiro, texto, botao)
    : iniciarRoteiro(texto, agora, dadosAnuncio);

  conv.roteiro = passo.roteiro;
  conv.origem = conv.origem && conv.origem !== "site" ? conv.origem : "anuncio";
  if (passo.soltar) {
    await db
      .from("wa_conversations")
      .update({ roteiro: passo.roteiro, origem: conv.origem })
      .eq("id", conv.id);
    return { atendido: false, roteiro: passo.roteiro };
  }

  let enviados = 0;
  for (const s of passo.saidas) {
    const r = await enviarSaida(db, conv, s);
    if (!r.ok) break;
    enviados++;
  }
  const ficha = mesclarFicha((conv.ficha as Ficha) ?? {}, passo.ficha ?? {});
  conv.ficha = ficha;
  if (conv.lead_id && passo.roteiro.passo !== "mesas")
    await db.from("crm_activities").insert({
      lead_id: conv.lead_id,
      kind: "whatsapp",
      title: `Roteiro do anúncio: ${passo.roteiro.passo}`,
      body: passo.saidas
        .map((s) => (s.tipo === "video" ? "[vídeo do app]" : s.texto))
        .join("\n\n")
        .slice(0, 2000),
    });
  return { atendido: true, ficha, humano: passo.humano, enviados };
}
