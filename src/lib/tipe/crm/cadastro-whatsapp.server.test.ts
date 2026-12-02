/* eslint-disable @typescript-eslint/no-explicit-any -- banco falso e corpos da Graph API nos testes */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const enviados: { tipo: "texto" | "interativo"; corpo: any }[] = [];
vi.mock("./whatsapp", () => ({
  sendText: vi.fn(async (_c: unknown, _to: string, body: string) => {
    enviados.push({ tipo: "texto", corpo: body });
    return { ok: true, id: `wamid.${enviados.length}` };
  }),
  sendInteractive: vi.fn(async (_c: unknown, _to: string, i: unknown) => {
    enviados.push({ tipo: "interativo", corpo: i });
    return { ok: true, id: `wamid.${enviados.length}` };
  }),
}));
vi.mock("../ai.server", () => ({
  AIUnavailable: class extends Error {},
  askAI: vi.fn(async () => {
    throw new Error("IA não deveria ser chamada");
  }),
}));

import { atenderComLebre, type Conversa } from "./lebre-whatsapp.server";
import { BOTAO_CERTO, BOTAO_CORRIGIR } from "./cadastro-whatsapp";

type Op = { tabela: string; op: string; valor?: any };
function bancoFalso(dados: Record<string, unknown> = {}) {
  const ops: Op[] = [];
  const db = {
    from(tabela: string) {
      const reg: Op = { tabela, op: "select" };
      const q: Record<string, unknown> = {};
      const passo = (op?: string) => (valor?: unknown) => {
        if (op) {
          reg.op = op;
          reg.valor = valor;
          ops.push(reg);
        }
        return q;
      };
      Object.assign(q, {
        select: passo(),
        eq: passo(),
        or: passo(),
        order: passo(),
        limit: passo(),
        insert: passo("insert"),
        update: passo("update"),
        upsert: passo("upsert"),
        single: async () => ({ data: dados[`${tabela}:single`] ?? null }),
        maybeSingle: async () => ({ data: dados[tabela] ?? null }),
        then: (ok: (v: unknown) => void) => ok({ data: dados[tabela] ?? [], error: null }),
      });
      return q;
    },
  };
  return { db, ops };
}

const TOKEN = "a".repeat(32);
const agora = new Date();
const conv = (extra: Partial<Conversa> = {}): Conversa => ({
  id: "c1",
  phone: "5585999990000",
  name: null,
  lead_id: null,
  lebre_ativa: true,
  ficha: {},
  etapa: "novo",
  lebre_respostas: 0,
  primeira_resposta_at: null,
  ...extra,
});
const BRASILAPI = {
  razao_social: "BISTRO DO MAR LTDA",
  nome_fantasia: "BISTRO DO MAR",
  logradouro: "RUA DO MAR",
  numero: "10",
  bairro: "MEIRELES",
  municipio: "FORTALEZA",
  uf: "CE",
  cep: "60165000",
  descricao_situacao_cadastral: "ATIVA",
};
const respostas = {
  cnpj: "11222333000181",
  nome: "Ana Lima",
  email: "ana@bistro.com",
  mesas: "12",
  endereco: "",
};

beforeEach(() => {
  enviados.length = 0;
  process.env["WHATSAPP_TOKEN"] = "t";
  process.env["WHATSAPP_PHONE_NUMBER_ID"] = "p";
  process.env["WHATSAPP_FLOW_CADASTRO_ID"] = "999";
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(BRASILAPI), { status: 200 })),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("cadastro pelo WhatsApp", () => {
  it("pedido de adesão abre o formulário com um token novo", async () => {
    const { db, ops } = bancoFalso({ wa_settings: { lebre_ativa: true } });
    await atenderComLebre(db, conv(), "Quero contratar a Tipe", agora);
    expect(enviados).toHaveLength(1);
    const i = enviados[0]!.corpo;
    expect(i.type).toBe("flow");
    expect(i.action.parameters.flow_id).toBe("999");
    const salvo = ops.find(
      (o) => o.tabela === "wa_conversations" && o.valor?.cadastro_token,
    )!.valor;
    expect(i.action.parameters.flow_token).toBe(salvo.cadastro_token);
    expect(salvo.cadastro_token).toMatch(/^[0-9a-f]{32}$/);
  });

  it("sem Flow publicado manda o link do /cadastro", async () => {
    delete process.env["WHATSAPP_FLOW_CADASTRO_ID"];
    const { db } = bancoFalso({ wa_settings: { lebre_ativa: true } });
    await atenderComLebre(db, conv(), "como faço para aderir?", agora);
    expect(enviados[0]).toMatchObject({ tipo: "texto" });
    expect(enviados[0]!.corpo).toContain("tipe.digital/cadastro");
  });

  it("resposta do formulário: busca o CNPJ, cria o lead e pergunta com botões", async () => {
    const { db, ops } = bancoFalso({
      wa_settings: { lebre_ativa: true },
      "restaurant_leads:single": { id: "lead1" },
    });
    const c = conv({
      cadastro_token: TOKEN,
      cadastro: { status: "formulario", criadoEm: agora.toISOString() } as never,
    });
    await atenderComLebre(db, c, "[Formulário de cadastro enviado]", agora, {
      tipo: "formulario",
      token: TOKEN,
      dados: respostas,
    });
    expect(fetch).toHaveBeenCalledWith(
      "https://brasilapi.com.br/api/cnpj/v1/11222333000181",
      expect.anything(),
    );
    const lead = ops.find((o) => o.tabela === "restaurant_leads" && o.op === "insert")!.valor;
    expect(lead).toMatchObject({
      restaurant_name: "Bistro do Mar",
      contact_name: "Ana Lima",
      email: "ana@bistro.com",
      tables_range: "12",
      city: "Fortaleza",
    });
    const pergunta = enviados.find((e) => e.tipo === "interativo")!.corpo;
    expect(pergunta.type).toBe("button");
    expect(pergunta.body.text).toContain("*Endereço:* Rua do Mar, 10");
    expect(c.cadastro).toMatchObject({
      status: "confirmar",
      plano: "profissional",
      empresa: { razao: "Bistro do Mar Ltda" },
    });
  });

  it("token de outro formulário não é aceito", async () => {
    const { db, ops } = bancoFalso({ wa_settings: { lebre_ativa: true } });
    const c = conv({
      cadastro_token: TOKEN,
      cadastro: { status: "formulario", criadoEm: agora.toISOString() } as never,
    });
    await atenderComLebre(db, c, "x", agora, {
      tipo: "formulario",
      token: "b".repeat(32),
      dados: respostas,
    });
    expect(ops.some((o) => o.tabela === "restaurant_leads")).toBe(false);
    expect(enviados[0]!.corpo.body.text).toMatch(/expirou/);
  });

  it("CNPJ inexistente na Receita reabre o formulário preenchido", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 404 })),
    );
    const { db } = bancoFalso({ wa_settings: { lebre_ativa: true } });
    const c = conv({
      cadastro_token: TOKEN,
      cadastro: { status: "formulario", criadoEm: agora.toISOString() } as never,
    });
    await atenderComLebre(db, c, "x", agora, {
      tipo: "formulario",
      token: TOKEN,
      dados: respostas,
    });
    const f = enviados[0]!.corpo;
    expect(f.type).toBe("flow");
    expect(f.body.text).toMatch(/Não encontrei esse CNPJ/);
    expect(f.action.parameters.flow_action_payload.data).toMatchObject({
      nome: "Ana Lima",
      mesas: "12",
    });
  });

  it("Está certo: manda o link do /cadastro e cria a tarefa no CRM", async () => {
    const { db, ops } = bancoFalso({ wa_settings: { lebre_ativa: true } });
    const cad = {
      cnpj: "11222333000181",
      nome: "Ana Lima",
      email: "ana@bistro.com",
      mesas: 12,
      plano: "profissional",
      status: "confirmar",
      criadoEm: agora.toISOString(),
    };
    await atenderComLebre(
      db,
      conv({ lead_id: "lead1", cadastro_token: TOKEN, cadastro: cad as never }),
      "Está certo ✅",
      agora,
      { tipo: "botao", id: BOTAO_CERTO, titulo: "Está certo ✅" },
    );
    expect(enviados[0]!.corpo).toContain(`https://tipe.digital/cadastro?wa=${TOKEN}`);
    expect(ops.some((o) => o.tabela === "crm_tasks" && o.op === "insert")).toBe(true);
    expect(
      ops.some(
        (o) => o.tabela === "wa_conversations" && o.valor?.cadastro?.status === "confirmado",
      ),
    ).toBe(true);
  });

  it("Preciso corrigir: reabre preenchido e mostra o campo de endereço", async () => {
    const { db } = bancoFalso({ wa_settings: { lebre_ativa: true } });
    const cad = {
      cnpj: "11222333000181",
      nome: "Ana Lima",
      email: "ana@bistro.com",
      mesas: 12,
      plano: "profissional",
      status: "confirmar",
      criadoEm: agora.toISOString(),
    };
    await atenderComLebre(
      db,
      conv({ cadastro_token: TOKEN, cadastro: cad as never }),
      "Preciso corrigir ❌",
      agora,
      { tipo: "botao", id: BOTAO_CORRIGIR, titulo: "Preciso corrigir ❌" },
    );
    const f = enviados[0]!.corpo;
    expect(f.action.parameters.flow_token).toBe(TOKEN);
    expect(f.action.parameters.flow_action_payload.data).toEqual({
      cnpj: "11222333000181",
      nome: "Ana Lima",
      email: "ana@bistro.com",
      mesas: "12",
      corrigir: true,
    });
  });

  it("com a Lebre pausada, pedido de adesão fica para a equipe", async () => {
    const { db } = bancoFalso({ wa_settings: { lebre_ativa: true } });
    await atenderComLebre(db, conv({ lebre_ativa: false }), "Quero contratar a Tipe", agora);
    expect(enviados).toHaveLength(0);
  });
});
