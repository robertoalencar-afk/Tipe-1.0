/**
 * Prospecção por e-mail: prévia do lote, e-mail de teste e envio do lote aprovado.
 *
 * Só o fundador (2FA) envia pela tela; a equipe comercial vê a prévia. Nos dias úteis o
 * agendador também manda o lote do dia (prospeccao-email.server.ts, aprovado pelo Roberto
 * em 01/12/2026; desliga com PROSPECCAO_EMAIL_AUTO=0). Todo lote respeita o limite diário (PROSPECCAO_EMAIL_LIMITE_DIA, padrão 30)
 * e pula quem está em crm_optout. Envia pelo Resend como roberto@, guarda em Enviados da
 * Central (respostas caem na mesma conversa) e em email_log (status pelo webhook).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { linkSair, loteEmail, montarEmail } from "./prospeccao-email";

type Ctx = { supabase: any; userId: string; claims?: any };
type Db = { from: (t: string) => any };
async function acesso(ctx: Ctx) {
  const { acessoCentral } = await import("./founder-guard");
  const a = await acessoCentral(
    ctx,
    "comercial",
    "Somente a equipe comercial da Tipe, com verificação em duas etapas",
  );
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const S = await import("./prospeccao-email.server");
  return { a, db: supabaseAdmin as unknown as Db, S };
}
export const getLoteEmail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { a, db, S } = await acesso(context);
    const lista = await S.candidatos(db);
    const hoje = await S.enviadosHoje(db);
    const limite = S.limiteDia();
    const lote = loteEmail(lista, new Date(), limite - hoje);
    const r = await S.remetente(db);
    const exemplo = lote[0] ??
      lista[0] ?? { id: "00000000-0000-0000-0000-000000000000", name: "Restaurante Exemplo" };
    const previa = montarEmail({
      passo: Math.min(3, (exemplo.email_step ?? 0) + 1),
      prospect: exemplo,
      remetente: r.nomeCorpo,
      linkSair: linkSair(exemplo.id, "exemplo"),
    });
    const { data: ultimos } = await db
      .from("email_log")
      .select("to_email,subject,status,created_at,prospect_id")
      .eq("template", "prospeccao")
      .order("created_at", { ascending: false })
      .limit(50);
    return {
      podeEnviar: a.papel === "founder",
      remetente: `${r.nomeDe} <${r.endereco}>`,
      limite,
      enviadosHoje: hoje,
      comEmail: lista.length,
      lote: lote.map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        score: p.score,
        passo: p.email_step + 1,
        bairro: p.neighborhood,
      })),
      previa,
      ultimos: ultimos ?? [],
    };
  });

/** Manda o e-mail 1 para o próprio fundador, com um restaurante de exemplo, para conferir caixa de entrada e visual. */
export const enviarEmailTeste = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z
      .object({
        para: z.string().trim().toLowerCase().email().max(120),
        passo: z.number().int().min(1).max(3).default(1),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { a, db, S } = await acesso(context);
    if (a.papel !== "founder") throw new Error("Só o fundador envia e-mails de prospecção.");
    const apiKey = process.env["RESEND_API_KEY"];
    if (!apiKey) throw new Error("Envio não configurado: falta RESEND_API_KEY.");
    const { data: p } = await db
      .from("crm_prospects")
      .select("id,name")
      .not("email", "is", null)
      .order("score", { ascending: false })
      .limit(1)
      .maybeSingle();
    const exemplo = p ?? {
      id: "00000000-0000-0000-0000-000000000000",
      name: "Restaurante Exemplo",
    };
    return S.enviarUm({
      db,
      apiKey,
      para: data.para,
      prospect: exemplo,
      passo: data.passo,
      actor: context.userId,
      teste: true,
    });
  });

/** Envia o lote aprovado na tela. Recalcula elegibilidade e limite no servidor; nunca confia na lista do navegador. */
export const enviarLoteEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ ids: z.array(z.string().uuid()).min(1).max(200) }).parse(v))
  .handler(async ({ data, context }) => {
    const { a, db, S } = await acesso(context);
    if (a.papel !== "founder") throw new Error("Só o fundador envia e-mails de prospecção.");
    const apiKey = process.env["RESEND_API_KEY"];
    if (!apiKey) throw new Error("Envio não configurado: falta RESEND_API_KEY.");
    const pedidos = new Set(data.ids);
    const vaga = S.limiteDia() - (await S.enviadosHoje(db));
    if (vaga <= 0) throw new Error("Limite diário de e-mails atingido. Continue amanhã.");
    const lote = loteEmail(
      (await S.candidatos(db)).filter((p) => pedidos.has(p.id)),
      new Date(),
      vaga,
    );
    const r = await S.enviarLote(db, apiKey, lote, context.userId);
    const resultado = { ...r, pulados: data.ids.length - lote.length };
    return resultado;
  });
