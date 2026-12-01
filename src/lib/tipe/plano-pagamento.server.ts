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
  return String(data);
}
