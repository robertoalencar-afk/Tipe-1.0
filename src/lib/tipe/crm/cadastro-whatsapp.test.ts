import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BOTAO_CERTO,
  FLOW_CADASTRO,
  enderecoCompleto,
  lerEmpresa,
  lerRespostas,
  mensagemConfirmacao,
  mensagemFormulario,
  pedeCadastro,
  planoDasMesas,
  textoConfirmacao,
  type Cadastro,
} from "./cadastro-whatsapp";
import { parseWebhook } from "./whatsapp";

const BRASILAPI = {
  razao_social: "BISTRO DO MAR LTDA",
  nome_fantasia: "BISTRO DO MAR",
  descricao_tipo_de_logradouro: "RUA",
  logradouro: "DOUTOR MANOEL RODRIGUES MONTEIRO",
  numero: "3430",
  complemento: "CASA 4",
  bairro: "PRAIA DO FUTURO I",
  municipio: "FORTALEZA",
  uf: "CE",
  cep: "60182332",
  descricao_situacao_cadastral: "ATIVA",
};

describe("pedido de cadastro", () => {
  it.each([
    "Quero contratar a Tipe",
    "como faço para aderir?",
    "Bora fechar, quero assinar",
    "como eu me cadastro?",
    "quero fazer a adesão",
  ])("reconhece %s", (t) => expect(pedeCadastro(t)).toBe(true));
  it.each(["quanto custa?", "quero saber mais", "tenho 20 mesas", "oi"])("ignora %s", (t) =>
    expect(pedeCadastro(t)).toBe(false),
  );
});

describe("respostas do formulário", () => {
  it("aceita e normaliza", () => {
    const r = lerRespostas({
      cnpj: "11.222.333/0001-81",
      nome: "  Ana  Lima ",
      email: "Ana@Bistro.com",
      mesas: "12",
    });
    expect(r).toEqual({
      ok: true,
      respostas: { cnpj: "11222333000181", nome: "Ana Lima", email: "ana@bistro.com", mesas: 12 },
    });
  });
  it("recusa CNPJ com dígito errado, e-mail ruim e mesas fora da faixa", () => {
    const base = { cnpj: "11222333000181", nome: "Ana", email: "a@b.co", mesas: "8" };
    expect(lerRespostas({ ...base, cnpj: "11222333000180" })).toEqual({ ok: false, erro: "cnpj" });
    expect(lerRespostas({ ...base, email: "ana@" })).toEqual({ ok: false, erro: "email" });
    expect(lerRespostas({ ...base, mesas: "0" })).toEqual({ ok: false, erro: "mesas" });
    expect(lerRespostas({ ...base, mesas: "900" })).toEqual({ ok: false, erro: "mesas" });
  });
  it("plano sai das mesas, como no /cadastro", () => {
    expect(planoDasMesas(8)).toBe("essencial");
    expect(planoDasMesas(15)).toBe("profissional");
    expect(planoDasMesas(40)).toBe("premium");
    expect(planoDasMesas(120)).toBe("premium");
  });
});

describe("dados do CNPJ e confirmação", () => {
  const empresa = lerEmpresa(BRASILAPI)!;
  it("lê a BrasilAPI em formato legível", () => {
    expect(empresa).toEqual({
      razao: "Bistro do Mar Ltda",
      fantasia: "Bistro do Mar",
      endereco: "Rua Doutor Manoel Rodrigues Monteiro, 3430, Casa 4",
      bairro: "Praia do Futuro I",
      cidade: "Fortaleza",
      uf: "CE",
      cep: "60182332",
      ativa: true,
    });
    expect(lerEmpresa({})).toBeNull();
  });
  const c: Cadastro = {
    cnpj: "11222333000181",
    nome: "Ana Lima",
    email: "ana@bistro.com",
    mesas: 12,
    plano: "profissional",
    empresa,
    status: "confirmar",
    criadoEm: "2026-12-02T12:00:00Z",
  };
  it("texto no estilo do print, com plano e preço", () => {
    const t = textoConfirmacao(c);
    expect(t).toContain("*Restaurante:* Bistro do Mar");
    expect(t).toContain("*CNPJ:* 11.222.333/0001-81");
    expect(t).toContain("*Cidade-UF:* Fortaleza - CE");
    expect(t).toContain("*CEP:* 60182-332");
    expect(t).toContain("*Mesas:* 12 (plano Profissional, R$ 119/mês)");
    expect(enderecoCompleto(c)).toBe(
      "Rua Doutor Manoel Rodrigues Monteiro, 3430, Casa 4, Praia do Futuro I, Fortaleza - CE, CEP 60182-332",
    );
    expect(enderecoCompleto({ ...c, endereco: "Av. Beira Mar, 100" })).toBe("Av. Beira Mar, 100");
  });
  it("botões com títulos dentro do limite de 20 caracteres", () => {
    const m = mensagemConfirmacao("x");
    expect(m.action.buttons.map((b) => b.reply.id)[0]).toBe(BOTAO_CERTO);
    for (const b of m.action.buttons) expect([...b.reply.title].length).toBeLessThanOrEqual(20);
  });
});

describe("formulário (WhatsApp Flow)", () => {
  it("o JSON publicado em docs é o mesmo do código", () => {
    const doc = JSON.parse(readFileSync("docs/whatsapp/flow-cadastro.json", "utf8"));
    expect(doc).toEqual(FLOW_CADASTRO);
  });
  it("cada campo enviado no complete existe no formulário e nos dados iniciais", () => {
    const tela = FLOW_CADASTRO.screens[0];
    const campos = tela.layout.children
      .filter((c) => c.type === "TextInput")
      .map((c) => (c as { name: string }).name);
    const footer = tela.layout.children.find((c) => c.type === "Footer")!;
    expect(Object.keys(footer["on-click-action"].payload).sort()).toEqual([...campos].sort());
    const m = mensagemFormulario({
      flowId: "123",
      token: "t".repeat(32),
      texto: "oi",
      inicial: { mesas: 9 },
    });
    expect(Object.keys(m.action.parameters.flow_action_payload.data).sort()).toEqual(
      Object.keys(tela.data).sort(),
    );
    expect(m.action.parameters.flow_action_payload.data.mesas).toBe("9");
    expect(m.action.parameters).not.toHaveProperty("mode");
  });
});

describe("webhook com respostas interativas", () => {
  const corpo = (interactive: Record<string, unknown>) => ({
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: "1" },
              messages: [
                {
                  from: "5585",
                  id: "wamid.1",
                  timestamp: "1764676800",
                  type: "interactive",
                  interactive,
                },
              ],
            },
          },
        ],
      },
    ],
  });
  it("botão de resposta", () => {
    const [e] = parseWebhook(
      corpo({ type: "button_reply", button_reply: { id: BOTAO_CERTO, title: "Está certo ✅" } }),
    );
    expect(e).toMatchObject({
      kind: "message",
      text: "Está certo ✅",
      interativo: { tipo: "botao", id: BOTAO_CERTO },
    });
  });
  it("resposta do Flow separa o token dos dados", () => {
    const [e] = parseWebhook(
      corpo({
        type: "nfm_reply",
        nfm_reply: {
          name: "flow",
          body: "Sent",
          response_json: JSON.stringify({ flow_token: "abc", cnpj: "1", nome: "Ana" }),
        },
      }),
    );
    expect(e).toMatchObject({
      text: "[Formulário de cadastro enviado]",
      interativo: { tipo: "formulario", token: "abc", dados: { cnpj: "1", nome: "Ana" } },
    });
  });
  it("JSON quebrado vira mensagem comum", () => {
    const [e] = parseWebhook(corpo({ type: "nfm_reply", nfm_reply: { response_json: "{" } }));
    expect(e).toMatchObject({ text: "[interactive]" });
    expect(e).not.toHaveProperty("interativo");
  });
});
