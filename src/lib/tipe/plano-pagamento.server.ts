// Confirmação do pagamento do plano: sempre a partir do pedido reconsultado na API do Pagar.me.
type Rpc = { rpc: (f: string, a: unknown) => PromiseLike<{ data: unknown; error: unknown }> };

/** Reconsulta o pedido no Pagar.me e aplica no banco. Usado pelo webhook e pela tela. */
export async function conferirPedidoDoPlano(orderId: string) {
  const { pagarme } = await import("./pagarme.server");
  const { situacaoDoPedido } = await import("./plano-pagamento");
  const order = await pagarme<import("./pagarme.server").PagarmeOrder>(`/orders/${orderId}`);
  const s = situacaoDoPedido(order);
  if (!s.paid && !s.failed) return "pending";
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as unknown as Rpc).rpc("settle_plan_payment", {
    p_order_id: orderId,
    p_paid: s.paid,
    p_paid_cents: s.paidCents,
  });
  if (error) throw new Error("Não foi possível registrar o pagamento");
  if (data === "paid") await comecarImplantacao(supabaseAdmin, orderId);
  return String(data);
}

/** Pagamento confirmado: a Lebre começa a implantação pelo WhatsApp. Nunca derruba a confirmação. */
async function comecarImplantacao(db: unknown, orderId: string) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mesmo tipo solto de lebre-whatsapp.server
    const banco = db as { from: (t: string) => any };
    const { data: p } = await banco
      .from("plan_payments")
      .select("restaurant_id")
      .eq("provider_order_id", orderId)
      .maybeSingle();
    if (!p?.restaurant_id) return;
    const { iniciarImplantacao } = await import("./crm/implantacao-whatsapp.server");
    const r = await iniciarImplantacao(banco, p.restaurant_id);
    if (!r.ok) console.warn("[implantacao] não começou:", r.motivo);
  } catch (e) {
    console.error("[implantacao] início", (e as Error).message);
  }
}
