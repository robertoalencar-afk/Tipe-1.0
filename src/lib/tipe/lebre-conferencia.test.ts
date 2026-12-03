import { describe, expect, it } from "vitest";
import {
  conferirResposta,
  numerosDe,
  numerosSemFonte,
  perguntaDireta,
  respostaDosDados,
  type ResultadoConsulta,
} from "./lebre-conferencia";
import { respostaSalao } from "./lebre-regras";

const implantacao: ResultadoConsulta = {
  k: "implantacao",
  titulo: "1 cliente em implantação",
  linhas: [
    "Cantina do Teste (/cantina-do-teste, cadastrado em 02/12/2026): falta o dono concluir a configuração inicial (escolha do PDV) no primeiro acesso; checklist da Central ainda não começou",
  ],
  vazio: false,
  onde: "Restaurantes › Implantações",
};

describe("caso real 02/12/2026: 'Quais clientes estão em implantação?'", () => {
  it("é pergunta direta: responde com os dados, sem IA", () => {
    expect(perguntaDireta("Quais clientes estão em implantação?")).toBe(true);
  });

  it("a resposta dos dados traz o cliente e onde conferir", () => {
    const r = respostaDosDados([implantacao]);
    expect(r).toContain("1 cliente em implantação");
    expect(r).toContain("Cantina do Teste");
    expect(r).toContain("Restaurantes › Implantações");
    expect(r).not.toMatch(/nenhum/i);
  });

  it("a resposta errada da IA ('Nenhum... 0/0 etapas') é derrubada", () => {
    const errada =
      'Nenhum. O checklist de implantação do cliente "Restaurante aguardando implantação" está zerado: 0/0 etapas.';
    const c = conferirResposta(errada, implantacao.linhas.join("\n"), [implantacao]);
    expect(c.ok).toBe(false);
  });

  it("aceita resposta da IA que bate com os dados", () => {
    const certa = "Há 1 cliente em implantação: Cantina do Teste, cadastrado em 02/12/2026.";
    expect(conferirResposta(certa, implantacao.linhas.join("\n"), [implantacao]).ok).toBe(true);
  });

  it("'nenhum' vale quando a consulta realmente veio vazia", () => {
    const vazio: ResultadoConsulta = {
      k: "implantacao",
      titulo: "0 clientes em implantação",
      linhas: ["Nenhum restaurante em implantação."],
      vazio: true,
    };
    expect(
      conferirResposta("Nenhum cliente em implantação agora.", vazio.linhas[0]!, [vazio]).ok,
    ).toBe(true);
  });
});

describe("perguntas comuns da Central", () => {
  const diretas = [
    "Quais clientes estão em implantação?",
    "Quantos restaurantes estão em implantação?",
    "quais leads estão sem resposta",
    "Tem algum erro de integração?",
    "Quantas conversas de WhatsApp?",
    "Qual o MRR?",
    "implantações",
    "Quais restaurantes precisam de atenção hoje?",
  ];
  it.each(diretas)("'%s' é respondida direto do banco", (p) => {
    expect(perguntaDireta(p)).toBe(true);
  });

  const comIA = [
    "Faça um resumo executivo da semana",
    "Escreva um e-mail para o lead sem resposta",
    "Por que o restaurante ainda não ativou?",
    "O que é esse aviso no botão?",
    "Como eu resolvo as pendências?",
  ];
  it.each(comIA)("'%s' vai para a IA (e é conferida)", (p) => {
    expect(perguntaDireta(p)).toBe(false);
  });

  it("derruba número inventado no resumo", () => {
    const fonte = "MRR de assinaturas ativas: R$ 0,00.\nVolume processado nas mesas: R$ 1.250,00";
    const rec: ResultadoConsulta = {
      k: "receita",
      titulo: "Receita",
      linhas: fonte.split("\n"),
      vazio: false,
    };
    expect(conferirResposta("O MRR é R$ 0,00 e o volume foi R$ 1.250,00.", fonte, [rec]).ok).toBe(
      true,
    );
    expect(conferirResposta("O MRR é R$ 4.700,00.", fonte, [rec]).ok).toBe(false);
  });
});

describe("números", () => {
  it("normaliza formato brasileiro", () => {
    expect(numerosDe("R$ 1.234,56 e 32,90 e 123.45")).toEqual(["1234.56", "32.9", "123.45"]);
  });
  it("lista de mesas e datas", () => {
    expect(numerosDe("mesas 1,2,3 em 02.12.2026")).toEqual(["1", "2", "3", "2", "12", "2026"]);
  });
  it("aponta só o que não está na fonte", () => {
    expect(
      numerosSemFonte(
        "Mesas 4 e 9 com conta, R$ 88,50",
        "Mesas com conta aberta (2): 4, 9. Valor R$ 88.50",
      ),
    ).toEqual([]);
    expect(numerosSemFonte("Mesa 12 está aberta", "Mesas com conta aberta (2): 4, 9")).toEqual([
      "12",
    ]);
  });
});

describe("perguntas comuns da Gestão (respondidas sem IA)", () => {
  const salao = {
    mesas: [
      { number: "1", active: true },
      { number: "2", active: true },
      { number: "3", active: false },
    ],
    mesasComConta: ["2"],
    mesasAguardando: ["2"],
    pendentes: 1,
    valorAberto: 88.5,
    garcons: [
      { name: "Ana", active: true, comAcesso: true },
      { name: "Bruno", active: true, comAcesso: false },
    ],
  };
  const casos: [string, RegExp][] = [
    ["Quais mesas estão abertas?", /mesa com conta aberta é a 2/i],
    ["Quanto tem em aberto?", /88,50/],
    ["Tem pagamento aguardando confirmação?", /1 pagamento presencial aguardando/],
    ["Quantas mesas temos?", /2 mesas ativas/],
    ["Quais garçons estão na equipe?", /Ana.*Bruno/],
  ];
  it.each(casos)("'%s'", (p, esperado) => {
    expect(respostaSalao(p, salao)).toMatch(esperado);
  });
});
