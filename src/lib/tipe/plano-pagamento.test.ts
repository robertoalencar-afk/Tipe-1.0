import { describe, expect, it } from "vitest";
import { cobrancaDoPlano, modoDaChave, situacaoDoPedido } from "./plano-pagamento";

describe("cobrancaDoPlano", () => {
  it("soma mensalidade e implantação na primeira contratação", () =>
    expect(cobrancaDoPlano({ monthly: 79, setup: 200, setupPaid: false })).toEqual({
      monthlyCents: 7900,
      setupCents: 20000,
      months: 1,
      amountCents: 27900,
    }));
  it("não cobra a implantação de novo", () =>
    expect(cobrancaDoPlano({ monthly: 119, setup: 200, setupPaid: true }).amountCents).toBe(11900));
  it("plano sem implantação cobra só a mensalidade", () =>
    expect(cobrancaDoPlano({ monthly: 179, setup: 0, setupPaid: false }).amountCents).toBe(17900));
  it("recusa plano sem preço", () =>
    expect(() => cobrancaDoPlano({ monthly: NaN, setup: 0, setupPaid: false })).toThrow());
  it("recusa período fora do limite", () =>
    expect(() =>
      cobrancaDoPlano({ monthly: 79, setup: 0, setupPaid: false, months: 13 }),
    ).toThrow());
});

describe("situacaoDoPedido", () => {
  it("pago usa o valor efetivamente pago", () =>
    expect(
      situacaoDoPedido({
        status: "paid",
        charges: [{ status: "paid", amount: 27900, paid_amount: 27900 }],
      }),
    ).toEqual({ paid: true, failed: false, paidCents: 27900 }));
  it("Pix aguardando não é pago nem falha", () =>
    expect(situacaoDoPedido({ status: "pending", charges: [{ status: "pending" }] })).toEqual({
      paid: false,
      failed: false,
      paidCents: 0,
    }));
  it("cancelado é falha", () =>
    expect(situacaoDoPedido({ status: "canceled", charges: [] }).failed).toBe(true));
});

describe("modoDaChave", () => {
  it("separa chave de teste e de produção", () => {
    expect(modoDaChave("sk_test_abc")).toBe("test");
    expect(modoDaChave("sk_abc")).toBe("live");
    expect(modoDaChave(undefined)).toBeNull();
  });
});
