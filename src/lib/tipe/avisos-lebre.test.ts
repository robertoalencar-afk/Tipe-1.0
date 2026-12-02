import { describe, expect, it } from "vitest";
import { escolherAvisos, pedidoApagarAviso, semDispensados, solucaoDoAviso } from "./avisos-lebre";

const email = {
  id: "email:1",
  texto: "E-mail com falha de entrega (prospeccao) (contato@cangaceiro.com.br)",
  onde: "E-mail",
};
const wa = { id: "wa:2", texto: "WhatsApp sem resposta: Bar do Zé", onde: "WhatsApp" };

describe("pedido de apagar aviso", () => {
  it("entende os jeitos comuns de pedir", () => {
    for (const p of [
      "apague essa notificação",
      "remove o aviso",
      "pode limpar as pendências",
      "ignora esse alerta",
      "Exclua a notificação do cangaceiro",
    ])
      expect(pedidoApagarAviso(p), p).toBe(true);
  });
  it("não confunde com outras perguntas", () => {
    for (const p of [
      "quais leads estão sem resposta?",
      "escreva um e-mail para o cangaceiro",
      "o que é essa notificação?",
    ])
      expect(pedidoApagarAviso(p), p).toBe(false);
  });
});

describe("qual aviso apagar", () => {
  it("um aviso só: é ele", () => {
    expect(escolherAvisos("apague essa notificação", [email]).alvos).toEqual([email]);
  });
  it("cita o e-mail ou o nome: escolhe o certo", () => {
    expect(escolherAvisos("apague o aviso do cangaceiro", [email, wa]).alvos).toEqual([email]);
    expect(escolherAvisos("remove o alerta do bar do zé", [email, wa]).alvos).toEqual([wa]);
  });
  it("todas: apaga todos", () => {
    expect(escolherAvisos("apague todas as notificações", [email, wa]).alvos).toHaveLength(2);
  });
  it("sem pista e com vários: pergunta qual", () => {
    expect(escolherAvisos("apague essa notificação", [email, wa])).toEqual({
      alvos: [],
      ambiguo: true,
    });
  });
});

describe("solução e dispensados", () => {
  it("cada tipo tem um caminho", () => {
    expect(solucaoDoAviso("email:1")).toMatch(/endereço/);
    expect(solucaoDoAviso("wa:1")).toMatch(/WhatsApp/);
  });
  it("aviso apagado some, e volta se o fato for mais novo", () => {
    const itens = [
      { id: "wa:2", em: "2026-12-02T10:00:00Z" },
      { id: "email:1", em: "2026-12-01T10:00:00Z" },
    ];
    const d = [
      { aviso_id: "email:1", dispensado_em: "2026-12-02T09:00:00Z" },
      { aviso_id: "wa:2", dispensado_em: "2026-12-02T09:00:00Z" },
    ];
    expect(semDispensados(itens, d).map((x) => x.id)).toEqual(["wa:2"]);
  });
});
