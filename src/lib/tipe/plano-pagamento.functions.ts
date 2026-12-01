// Contratação do plano com pagamento na hora, pelo Pagar.me da TIPE.
// Pix e Google Pay geram um pedido avulso (mensalidade adiantada + implantação).
// A conta só é ativada por settle_plan_payment depois que o pedido é
// reconsultado na API do Pagar.me (webhook ou consulta de status).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Slug = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9-]+$/);
const Plano = z.enum(["essencial", "profissional", "premium"]);
const Key = z
  .string()
  .min(8)
  .max(80)
  .regex(/^[A-Za-z0-9_-]+$/);

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tipos das tabelas novas chegam por types.ts depois da migração
type Admin = { from: (t: string) => any; rpc: (f: string, a: unknown) => any };

async function admin(): Promise<Admin> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Admin;
}

/** Restaurante do slug, só para o dono. */
async function restauranteDoDono(userId: string, slug: string) {
  const db = await admin();
  const { data: r } = await db
    .from("restaurants")
    .select("id, name, cnpj, phone, slug")
    .eq("slug", slug)
    .maybeSingle();
  if (!r) throw new Error("Restaurante não encontrado");
  const { data: ok } = await db.rpc("has_restaurant_role", {
    _user_id: userId,
    _restaurant_id: r.id,
    _roles: ["owner"],
  });
  if (!ok) throw new Error("Somente o dono pode contratar o plano");
  return r as { id: string; name: string; cnpj: string | null; phone: string | null; slug: string };
}

async function precoDoPlano(db: Admin, plan: string, founderPrice: boolean) {
  const { data: c } = await db
    .from("plan_catalog")
    .select("name, founder_price, full_price, setup_price, max_tables")
    .eq("id", plan)
    .maybeSingle();
  if (!c) throw new Error("Plano não encontrado");
  return {
    name: c.name as string,
    maxTables: c.max_tables as number,
    monthly: Number(founderPrice ? c.founder_price : c.full_price),
    setup: Number(c.setup_price ?? 0),
  };
}

function telefone(phone: string | null) {
  const d = (phone ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length < 10 || d.length > 11) return undefined;
  return { mobile_phone: { country_code: "55", area_code: d.slice(0, 2), number: d.slice(2) } };
}

/** Resumo para a tela de contratação: preço calculado no servidor e meios disponíveis. */
export const getPlanCheckout = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug: Slug, plan: Plano.optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const r = await restauranteDoDono(context.userId, data.slug);
    const db = await admin();
    const { data: s } = await db
      .from("restaurant_subscriptions")
      .select(
        "plan, status, exempt, founder_price, setup_paid_at, current_period_end, provider_subscription_id",
      )
      .eq("restaurant_id", r.id)
      .maybeSingle();
    if (!s) throw new Error("Assinatura não encontrada");
    const plan = data.plan ?? (s.plan === "personalizado" ? "essencial" : s.plan);
    const p = await precoDoPlano(db, plan, !!s.founder_price);
    const { cobrancaDoPlano, modoDaChave } = await import("./plano-pagamento");
    const c = cobrancaDoPlano({ monthly: p.monthly, setup: p.setup, setupPaid: !!s.setup_paid_at });
    const { pagarmeEnabled } = await import("./pagarme.server");
    const { googlePayConfig } = await import("./carteiras");
    const live = pagarmeEnabled();
    const { data: pend } = await db
      .from("plan_payments")
      .select("id, method, amount_cents, pix_code, pix_qr_url, expires_at, status")
      .eq("restaurant_id", r.id)
      .eq("status", "pending")
      .eq("method", "pix")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return {
      restaurant: r.name,
      plan,
      planName: p.name,
      maxTables: p.maxTables,
      ...c,
      status: s.status as string,
      exempt: !!s.exempt,
      hasCard: !!s.provider_subscription_id,
      paidUntil: s.current_period_end as string | null,
      live,
      googlePay: live
        ? googlePayConfig({
            accountId: process.env["PAGARME_TIPE_ACCOUNT_ID"],
            keyMode: modoDaChave(process.env["PAGARME_SECRET_KEY"]),
            merchantId: process.env["GOOGLE_PAY_MERCHANT_ID"],
            merchantName: "Tipe",
          })
        : null,
      pendingPix:
        pend && pend.amount_cents === c.amountCents
          ? {
              id: pend.id as string,
              pixCode: pend.pix_code as string | null,
              pixQrUrl: pend.pix_qr_url as string | null,
              expiresAt: pend.expires_at as string,
            }
          : null,
    };
  });

/** Gera o Pix (ou cobra a carteira) do plano escolhido. Nunca marca como pago aqui. */
export const startPlanPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        slug: Slug,
        plan: Plano,
        method: z.enum(["pix", "google_pay", "apple_pay"]),
        idempotencyKey: Key,
        walletToken: z.string().min(16).max(20000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { pagarmeEnabled, pagarme, PagarmeError } = await import("./pagarme.server");
    if (!pagarmeEnabled())
      return {
        ok: false as const,
        message:
          "O pagamento on-line do plano ainda não foi ligado. Fale com a equipe Tipe pelo WhatsApp para ativar sua conta.",
      };
    if (data.method === "apple_pay")
      return {
        ok: false as const,
        message: "O Apple Pay não abriu neste aparelho. Use Pix: a conta é liberada assim que o Pix cair.",
      };
    const r = await restauranteDoDono(context.userId, data.slug);
    const { rateLimit, logSecurityEvent } = await import("./security.server");
    if (!(await rateLimit(`plano-pag:${r.id}`, 8, 600)))
      throw new Error("Muitas tentativas. Aguarde alguns minutos e tente de novo.");
    const db = await admin();

    // Mesma tentativa (reenvio por queda de conexão): devolve o que já existe.
    const { data: ja } = await db
      .from("plan_payments")
      .select("id, restaurant_id, status, pix_code, pix_qr_url, expires_at, amount_cents")
      .eq("idempotency_key", data.idempotencyKey)
      .maybeSingle();
    if (ja) {
      if (ja.restaurant_id !== r.id) throw new Error("Tentativa inválida");
      return {
        ok: true as const,
        id: ja.id as string,
        status: ja.status as string,
        amountCents: ja.amount_cents as number,
        pixCode: ja.pix_code as string | null,
        pixQrUrl: ja.pix_qr_url as string | null,
        expiresAt: ja.expires_at as string | null,
      };
    }

    const { data: s } = await db
      .from("restaurant_subscriptions")
      .select("plan, status, exempt, founder_price, setup_paid_at, provider_subscription_id")
      .eq("restaurant_id", r.id)
      .maybeSingle();
    if (!s) throw new Error("Assinatura não encontrada");
    if (s.exempt)
      return { ok: false as const, message: "Esta conta é isenta e não precisa pagar o plano." };
    if (s.plan === "personalizado")
      return {
        ok: false as const,
        message: "Seu plano tem condições próprias. Fale com a equipe Tipe.",
      };
    if (s.provider_subscription_id && ["active", "past_due"].includes(s.status))
      return {
        ok: false as const,
        message: "Sua mensalidade já é cobrada no cartão. Gerencie pelo painel, em Assinatura.",
      };
    if (!r.cnpj) throw new Error("Cadastre o CNPJ do restaurante para pagar o plano");

    const p = await precoDoPlano(db, data.plan, !!s.founder_price);
    const { cobrancaDoPlano } = await import("./plano-pagamento");
    const c = cobrancaDoPlano({ monthly: p.monthly, setup: p.setup, setupPaid: !!s.setup_paid_at });

    let carteira: Record<string, unknown> | undefined;
    if (data.method === "google_pay") {
      const conta = process.env["PAGARME_TIPE_ACCOUNT_ID"];
      if (!data.walletToken || !conta)
        return {
          ok: false as const,
          message: "Google Pay ainda não está ativo para o plano. Use Pix.",
        };
      const { payloadCarteira } = await import("./carteiras");
      carteira = payloadCarteira("google_pay", data.walletToken, conta);
    }

    const expira = new Date(Date.now() + 30 * 60_000);
    const { data: row, error } = await db
      .from("plan_payments")
      .insert({
        restaurant_id: r.id,
        plan: data.plan,
        method: data.method,
        months: c.months,
        monthly_cents: c.monthlyCents,
        setup_cents: c.setupCents,
        amount_cents: c.amountCents,
        idempotency_key: data.idempotencyKey,
        created_by: context.userId,
        expires_at: data.method === "pix" ? expira.toISOString() : null,
      })
      .select("id")
      .single();
    if (error || !row) throw new Error("Não foi possível iniciar o pagamento");
    const id = row.id as string;

    const { data: u } = await (
      await import("@/integrations/supabase/client.server")
    ).supabaseAdmin.auth.admin.getUserById(context.userId);
    const items = [
      {
        amount: c.monthlyCents * c.months,
        description: `Tipe ${p.name} · mensalidade`,
        quantity: 1,
        code: `plano-${data.plan}`,
      },
    ];
    if (c.setupCents > 0)
      items.push({
        amount: c.setupCents,
        description: "Tipe · implantação",
        quantity: 1,
        code: "implantacao",
      });
    const payment =
      data.method === "pix"
        ? {
            payment_method: "pix",
            pix: { expires_in: 1800, additional_information: [{ name: "Plano", value: p.name }] },
          }
        : {
            payment_method: "credit_card",
            credit_card: { installments: 1, statement_descriptor: "TIPE", payload: carteira },
          };

    let order: import("./pagarme.server").PagarmeOrder;
    try {
      order = await pagarme("/orders", {
        method: "POST",
        idempotencyKey: `plano_${data.idempotencyKey}`,
        body: {
          code: id,
          customer: {
            name: r.name,
            email: u.user?.email,
            document: r.cnpj,
            type: "company",
            ...(telefone(r.phone) ? { phones: telefone(r.phone) } : {}),
          },
          items,
          payments: [payment],
          metadata: { kind: "plan", plan_payment_id: id, restaurant_id: r.id, plan: data.plan },
        },
      });
    } catch (e) {
      await db
        .from("plan_payments")
        .update({
          status: "failed",
          detail: `criação recusada${e instanceof PagarmeError ? ` (${e.status})` : ""}`,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
      await logSecurityEvent({
        action: "plan_payment_failed",
        resource: `plano:${id}`,
        restaurantId: r.id,
        actorId: context.userId,
        result: "error",
      });
      return {
        ok: false as const,
        message:
          data.method === "pix"
            ? "Não foi possível gerar o Pix agora. Tente de novo em instantes."
            : "A carteira recusou o pagamento. Tente outro cartão ou use Pix.",
      };
    }

    const tx = order.charges?.[0]?.last_transaction;
    await db
      .from("plan_payments")
      .update({
        provider_order_id: order.id,
        pix_code: tx?.qr_code ?? null,
        pix_qr_url: tx?.qr_code_url ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);
    await logSecurityEvent({
      action: "plan_payment_started",
      resource: `plano:${id}`,
      restaurantId: r.id,
      actorId: context.userId,
      detail: `${data.method} ${c.amountCents}`,
    });

    // Carteira costuma aprovar na hora: confirma pela API, nunca pela resposta do navegador.
    const { conferirPedidoDoPlano } = await import("./plano-pagamento.server");
    let status = "pending";
    if (data.method !== "pix")
      status = await conferirPedidoDoPlano(order.id).catch(() => "pending");
    if (status === "failed")
      return {
        ok: false as const,
        message: "A carteira recusou o pagamento. Tente outro cartão ou use Pix.",
      };
    return {
      ok: true as const,
      id,
      status,
      amountCents: c.amountCents,
      pixCode: tx?.qr_code ?? null,
      pixQrUrl: tx?.qr_code_url ?? null,
      expiresAt: data.method === "pix" ? expira.toISOString() : null,
    };
  });

/** Acompanha o pagamento enquanto o dono espera o Pix cair. */
export const getPlanPaymentStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ slug: Slug, id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const r = await restauranteDoDono(context.userId, data.slug);
    const db = await admin();
    const { data: p } = await db
      .from("plan_payments")
      .select("id, status, provider_order_id, created_at, expires_at")
      .eq("id", data.id)
      .eq("restaurant_id", r.id)
      .maybeSingle();
    if (!p) throw new Error("Pagamento não encontrado");
    let status = p.status as string;
    // Pendente há mais de 20 s: reconsulta o Pagar.me (no máximo 4× por minuto), para não depender só do webhook.
    if (
      status === "pending" &&
      p.provider_order_id &&
      Date.now() - Date.parse(p.created_at) > 20_000
    ) {
      const { rateLimit } = await import("./security.server");
      const { conferirPedidoDoPlano } = await import("./plano-pagamento.server");
      if (await rateLimit(`plano-status:${p.id}`, 4, 60))
        status = await conferirPedidoDoPlano(p.provider_order_id).catch(() => status);
    }
    if (status === "pending" && p.expires_at && Date.parse(p.expires_at) < Date.now() - 5 * 60_000)
      status = "expired";
    return { status: status as "pending" | "paid" | "failed" | "expired" | "review" };
  });
