// Regras puras da contratação do plano com pagamento na hora (Pix ou carteira).
// O servidor é quem calcula o valor; o navegador só mostra o que recebe daqui.
import type { PagarmeOrder } from "./pagarme.server";

export type MetodoPlano = "pix" | "google_pay" | "apple_pay";

export type CobrancaPlano = {
  monthlyCents: number;
  setupCents: number;
  months: number;
  amountCents: number;
};

const centavos = (v: number) => Math.round(v * 100);

/**
 * Valor de hoje: mensalidade adiantada + implantação, que só é cobrada uma vez
 * por restaurante (setupPaid) e não existe nos planos que a isentam.
 */
export function cobrancaDoPlano(opts: {
  monthly: number;
  setup: number;
  setupPaid: boolean;
  months?: number;
}): CobrancaPlano {
  const months = opts.months ?? 1;
  if (!Number.isFinite(opts.monthly) || opts.monthly <= 0)
    throw new Error("Plano sem preço publicado");
  if (!Number.isInteger(months) || months < 1 || months > 12) throw new Error("Período inválido");
  const monthlyCents = centavos(opts.monthly);
  const setupCents = opts.setupPaid || !(opts.setup > 0) ? 0 : centavos(opts.setup);
  return { monthlyCents, setupCents, months, amountCents: monthlyCents * months + setupCents };
}

/** O que o pedido reconsultado no Pagar.me diz sobre o pagamento do plano. */
export function situacaoDoPedido(order: Pick<PagarmeOrder, "status" | "amount" | "charges">): {
  paid: boolean;
  failed: boolean;
  paidCents: number;
} {
  const charge = order.charges?.[0];
  const paid = order.status === "paid" || charge?.status === "paid";
  const failed =
    !paid &&
    (["failed", "canceled"].includes(order.status) ||
      ["failed", "canceled"].includes(charge?.status ?? ""));
  const paidCents = paid ? Number(charge?.paid_amount ?? charge?.amount ?? order.amount ?? 0) : 0;
  return { paid, failed, paidCents };
}

/** Chave de teste do Pagar.me (sk_test_...) usa o ambiente de teste do Google Pay. */
export function modoDaChave(secret: string | undefined): "test" | "live" | null {
  if (!secret) return null;
  return secret.startsWith("sk_test_") ? "test" : "live";
}

export const ROTULO_METODO: Record<MetodoPlano, string> = {
  pix: "Pix",
  google_pay: "Google Pay",
  apple_pay: "Apple Pay",
};
