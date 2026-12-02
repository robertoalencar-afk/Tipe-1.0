import { describe, expect, it } from "vitest";
import { PASSOS_GUIA, chaveGuia, passosPara } from "./guia-gestao";

describe("guia da Lebre na Gestão", () => {
  it("dono vê todos os passos, começando pelo Início e terminando no Como funciona", () => {
    const todos = passosPara(PASSOS_GUIA.map((p) => p.k));
    expect(todos[0]!.k).toBe("inicio");
    expect(todos.at(-1)!.k).toBe("comofunciona");
    expect(todos).toHaveLength(PASSOS_GUIA.length);
  });
  it("garçom só vê as telas dele", () => {
    const g = passosPara(["salao", "pdv", "comofunciona", "identidade"]).map((p) => p.k);
    expect(g).toEqual(["identidade", "salao", "pdv", "comofunciona"]);
    expect(g).not.toContain("equipe");
  });
  it("marca o que já está feito", () => {
    const cardapio = PASSOS_GUIA.find((p) => p.k === "cardapio")!;
    expect(cardapio.feito!({ temLogo: false, pratos: 3, mesas: 0, pessoas: 1 })).toBe(true);
    expect(cardapio.feito!({ temLogo: false, pratos: 0, mesas: 0, pessoas: 1 })).toBe(false);
  });
  it("lembra por restaurante e pessoa", () => {
    expect(chaveGuia("bistro", "Ana@X.com")).toBe("tipe:guia-gestao:bistro:ana@x.com");
  });
});
