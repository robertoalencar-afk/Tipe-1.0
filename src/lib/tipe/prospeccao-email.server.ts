/**
 * Prospecção por e-mail, lado servidor: elegíveis, limite diário, envio de um e-mail
 * e o lote diário automático (chamado pelo agendador tipe-cron, sem tela).
 *
 * O lote automático segue as mesmas regras do lote aprovado na Central: só quem tem
 * e-mail público, não está em crm_optout, não respondeu e já venceu o passo; limite
 * diário PROSPECCAO_EMAIL_LIMITE_DIA (padrão 30). Desliga com PROSPECCAO_EMAIL_AUTO=0.
 */
import {
  LIMITE_DIA_PADRAO,
  REMETENTE_PADRAO,
  aposEmail,
  linkSair,
  loteEmail,
  montarEmail,
  tokenSair,
} from "./prospeccao-email";

export type Db = { from: (t: string) => any };

export const limiteDia = () => {
  const n = Number(process.env["PROSPECCAO_EMAIL_LIMITE_DIA"]);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 200) : LIMITE_DIA_PADRAO;
};
export const segredo = () => {
  const s = process.env["TIPE_ENCRYPTION_KEY"] ?? process.env["CRON_SECRET"];
  if (!s) throw new Error("Envio não configurado: falta TIPE_ENCRYPTION_KEY.");
  return s;
};
export const inicioDoDiaFortaleza = () => {
  const agora = new Date();
  const local = new Date(agora.getTime() - 3 * 3600e3);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() + 3 * 3600e3).toISOString();
};

export async function remetente(db: Db) {
  const { data: cx } = await db
    .from("mail_mailboxes")
    .select("address,label,signature,active")
    .eq("address", REMETENTE_PADRAO)
    .maybeSingle();
  const { nomeRemetente } = await import("./mail");
  const nome = cx ? nomeRemetente(cx) : "Roberto Alencar | Tipe";
  return {
    endereco: REMETENTE_PADRAO,
    nomeDe: nome,
    nomeCorpo: nome.replace(/\s*\|\s*Tipe$/i, ""),
  };
}

export async function enviadosHoje(db: Db) {
  const { count } = await db
    .from("email_log")
    .select("id", { count: "exact", head: true })
    .eq("template", "prospeccao")
    .gte("created_at", inicioDoDiaFortaleza())
    .neq("status", "failed");
  return count ?? 0;
}

export async function candidatos(db: Db) {
  const { data, error } = await db
    .from("crm_prospects")
    .select("id,name,email,status,score,email_step,email_next_at,neighborhood,category")
    .not("email", "is", null)
    .in("status", ["novo", "em_contato"])
    .lt("email_step", 3)
    .limit(5000);
  if (error) throw new Error(error.message);
  const { data: bloq } = await db.from("crm_optout").select("value").eq("kind", "email");
  const fora = new Set(((bloq ?? []) as { value: string }[]).map((b) => b.value));
  return ((data ?? []) as any[]).filter((p) => !fora.has(String(p.email).toLowerCase()));
}

export async function enviarUm(i: {
  db: Db;
  apiKey: string;
  para: string;
  prospect: { id: string; name: string };
  passo: number;
  actor: string;
  teste?: boolean;
  inReplyTo?: string | null;
}) {
  const r = await remetente(i.db);
  const token = await tokenSair(i.prospect.id, segredo());
  const sair = linkSair(i.prospect.id, token);
  const m = montarEmail({
    passo: i.passo,
    prospect: i.prospect,
    remetente: r.nomeCorpo,
    linkSair: sair,
  });
  const assunto = i.teste ? `[Teste] ${m.assunto}` : m.assunto;
  const messageId = `<${crypto.randomUUID()}@tipe.digital>`;
  const headers: Record<string, string> = {
    "Message-ID": messageId,
    "List-Unsubscribe": `<${sair}>, <mailto:${r.endereco}?subject=SAIR>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
  if (i.inReplyTo) {
    headers["In-Reply-To"] = i.inReplyTo;
    headers["References"] = i.inReplyTo;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${i.apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `prospeccao-${i.prospect.id}-${i.passo}${i.teste ? `-teste-${Date.now()}` : ""}`,
    },
    body: JSON.stringify({
      from: `${r.nomeDe.replace(/[<>"]/g, "")} <${r.endereco}>`,
      to: [i.para],
      reply_to: r.endereco,
      subject: assunto,
      text: m.texto,
      html: m.html,
      headers,
      tags: [{ name: "template", value: "prospeccao" }],
    }),
  });
  const j = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  const ok = res.ok;
  if (!i.teste) {
    await i.db
      .from("email_log")
      .insert({
        template: "prospeccao",
        to_email: i.para,
        subject: assunto,
        resend_id: j.id ?? null,
        status: ok ? "sent" : "failed",
        error: ok ? null : String(j.message ?? res.status).slice(0, 200),
        prospect_id: i.prospect.id,
        message_id: messageId,
      });
    if (ok) {
      const { chaveConversa, resumo } = await import("./mail");
      await i.db.from("mail_messages").insert({
        mailbox: r.endereco,
        direction: "out",
        folder: "sent",
        message_id: messageId,
        in_reply_to: i.inReplyTo ?? null,
        thread_key: chaveConversa({
          messageId: i.inReplyTo ?? messageId,
          assunto,
          contato: i.para,
        }),
        from_addr: r.endereco,
        from_name: r.nomeDe,
        to_addrs: [{ email: i.para }],
        cc_addrs: [],
        subject: assunto,
        text_body: m.texto,
        snippet: resumo(m.texto),
        is_read: true,
        resend_id: j.id ?? null,
        at: new Date().toISOString(),
      });
    }
  }
  if (!ok)
    throw new Error(j.message ? `Resend recusou: ${j.message}` : `Resend recusou (${res.status})`);
  return { assunto };
}


/** Próximo passo de cada elegível, com o Message-ID do primeiro e-mail para seguir na mesma conversa. */
export async function enviarLote(db: Db, apiKey: string, lote: any[], actor: string | null) {
  const resultado = { enviados: 0, falhas: [] as string[] };
  for (const p of lote) {
    const passo = p.email_step + 1;
    let inReplyTo: string | null = null;
    if (passo > 1) {
      const { data: ant } = await db
        .from("email_log")
        .select("message_id")
        .eq("prospect_id", p.id)
        .eq("template", "prospeccao")
        .eq("status", "sent")
        .order("created_at")
        .limit(1)
        .maybeSingle();
      inReplyTo = ant?.message_id ?? null;
    }
    try {
      await enviarUm({
        db,
        apiKey,
        para: String(p.email).toLowerCase(),
        prospect: p,
        passo,
        actor: actor ?? "",
        inReplyTo,
      });
      await db
        .from("crm_prospects")
        .update({
          ...aposEmail(passo, new Date()),
          ...(actor ? { assigned_to: actor } : {}),
          ...(p.status === "novo" ? { status: "em_contato" } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq("id", p.id);
      resultado.enviados++;
    } catch (e) {
      resultado.falhas.push(`${p.name}: ${(e as Error).message}`);
    }
    await new Promise((ok) => setTimeout(ok, 600)); // ritmo humano, abaixo do limite do Resend
  }
  return resultado;
}

/** Lote diário automático (dias úteis, de manhã). Idempotente no dia: respeita o que já saiu hoje. */
export async function loteDiarioAutomatico(db: Db) {
  if (process.env["PROSPECCAO_EMAIL_AUTO"] === "0") return { desligado: true, enviados: 0, falhas: [] as string[] };
  const apiKey = process.env["RESEND_API_KEY"];
  if (!apiKey) throw new Error("falta RESEND_API_KEY");
  const vaga = limiteDia() - (await enviadosHoje(db));
  if (vaga <= 0) return { desligado: false, enviados: 0, falhas: [] as string[] };
  const lote = loteEmail(await candidatos(db), new Date(), vaga);
  return { desligado: false, ...(await enviarLote(db, apiKey, lote, null)) };
}

/**
 * Resposta por e-mail de um restaurante em prospecção: sai da sequência (ninguém recebe
 * lembrete depois de responder) e vai para o topo da fila. "SAIR" vira opt-out.
 */
export async function prospectRespondeuEmail(db: Db, email: string, texto: string) {
  const de = email.trim().toLowerCase();
  const { data: ps } = await db
    .from("crm_prospects")
    .select("id,status,lead_id")
    .ilike("email", de)
    .gt("email_step", 0)
    .in("status", ["novo", "em_contato", "respondeu"])
    .limit(5);
  if (!ps?.length) return 0;
  const agora = new Date().toISOString();
  const sair = /^\s*(sair|parar|descadastrar|remover)\b/i.test(texto.replace(/^>.*$/gm, ""));
  if (sair) await db.from("crm_optout").upsert({ value: de, kind: "email", reason: "Respondeu SAIR" });
  for (const p of ps as { id: string }[]) {
    await db
      .from("crm_prospects")
      .update(
        sair
          ? { status: "opt_out", discard_reason: "Respondeu SAIR", email_next_at: null, next_touch_at: null, updated_at: agora }
          : { status: "respondeu", email_next_at: null, next_touch_at: agora, updated_at: agora },
      )
      .eq("id", p.id);
  }
  return ps.length;
}
