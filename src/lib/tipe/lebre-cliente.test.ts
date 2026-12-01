import { describe, expect, it } from "vitest";
import {
  cardapioTexto,
  limparResposta,
  perguntaComHistorico,
  pratoCitado,
  pratosNaResposta,
  promptCliente,
  respostaRapida,
  type ContextoCliente,
} from "./lebre-cliente";

const ctx: ContextoCliente = {
  restaurante: "Bistrô Teste",
  onde: "mesa",
  itens: [
    {
      code: "A1",
      nome: "Moqueca de Peixe",
      preco: 89.9,
      categoria: "Pratos",
      descricao: "Com pirão",
      alergenicos: ["peixe"],
      dietas: ["gluten_free"],
    },
    { code: "A2", nome: "Moqueca", preco: 70, categoria: "Pratos" },
    { code: "B1", nome: "Suco de Caju", preco: 12, categoria: "Bebidas", indicacaoLebre: true },
  ],
};

describe("Lebre do cliente", () => {
  it("cardápio em texto traz preço, dietas, alergênicos e indicação", () => {
    const t = cardapioTexto(ctx.itens);
    expect(t).toContain("[A1] Moqueca de Peixe (Pratos) R$");
    expect(t).toContain("dietas: Sem glúten");
    expect(t).toContain("alergênicos: peixe");
    expect(t).toContain("indicação da casa");
  });

  it("prompt proíbe inventar e manda confirmar alergia; idioma do cliente", () => {
    const p = promptCliente(ctx, "en");
    expect(p).toContain("Responda em English");
    expect(p).toMatch(/Nunca invente/);
    expect(p).toMatch(/confirmar com o garçom/);
    expect(promptCliente({ ...ctx, onde: "fila" }, "pt")).toMatch(/fila de espera/);
  });

  it("responde sem IA: garçom, pagamento e preço do prato citado (o nome mais longo vence)", () => {
    expect(respostaRapida("como chamar o garçom?", ctx, "pt")).toMatch(/Chamar garçom/);
    expect(respostaRapida("how do I pay?", ctx, "en")).toMatch(/Pix/);
    expect(respostaRapida("quanto custa a moqueca de peixe?", ctx, "pt")).toBe(
      "Moqueca de Peixe: R$\u00a089,90.",
    );
    expect(respostaRapida("quanto custa a moqueca?", ctx, "pt")).toMatch(/R\$\s70,00/);
    expect(respostaRapida("o que vocês recomendam?", ctx, "pt")).toBeNull();
    // Na fila não existe "Chamar garçom" da conta.
    expect(respostaRapida("chamar garçom", { ...ctx, onde: "fila" }, "pt")).toBeNull();
  });

  it("acha os pratos citados na resposta, sem duplicar o nome contido em outro", () => {
    expect(pratosNaResposta("Peça a Moqueca de Peixe com um Suco de Caju.", ctx.itens)).toEqual([
      "A1",
      "B1",
    ]);
    expect(pratoCitado("tem moqueca?", ctx.itens)?.code).toBe("A2");
  });

  it("histórico curto e limpeza da resposta", () => {
    expect(perguntaComHistorico("e esse?", [])).toBe("e esse?");
    const h = perguntaComHistorico("e o preço?", [
      { de: "cliente", texto: "1" },
      { de: "lebre", texto: "2" },
      { de: "cliente", texto: "3" },
      { de: "lebre", texto: "4" },
      { de: "cliente", texto: "5" },
    ]);
    expect(h).not.toContain("Cliente: 1");
    expect(h).toContain("Lebre: 4");
    expect(limparResposta("Peça a Moqueca [A2] — é ótima")).toBe("Peça a Moqueca, é ótima");
  });
});
