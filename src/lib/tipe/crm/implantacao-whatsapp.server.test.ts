import { beforeEach, describe, expect, it, vi } from "vitest";

const enviados: { tipo: string; to: string; corpo: unknown }[] = [];
let respostaModelo = "";
vi.mock("./whatsapp", () => ({
  sendText: vi.fn(async (_c: unknown, to: string, body: string) => {
    enviados.push({ tipo: "texto", to, corpo: body });
    return { ok: true, id: `wamid.${enviados.length}` };
  }),
  sendInteractive: vi.fn(async (_c: unknown, to: string, i: unknown) => {
    enviados.push({ tipo: "botoes", to, corpo: i });
    return { ok: true, id: `wamid.${enviados.length}` };
  }),
  sendTemplate: vi.fn(async (_c: unknown, to: string, nome: string, params: string[]) => {
    enviados.push({ tipo: "modelo", to, corpo: { nome, params } });
    return { ok: true, id: `wamid.${enviados.length}` };
  }),
}));
vi.mock("../ai.server", () => ({
  AIUnavailable: class extends Error {},
  askAI: vi.fn(async () => respostaModelo),
}));
vi.mock("../lebre-fatos", () => ({ publicFacts: "fatos" }));

import {
  atenderImplantacao,
  iniciarImplantacao,
  processarImplantacoes,
} from "./implantacao-whatsapp.server";

type Op = { tabela: string; op: string; valor?: unknown; filtros: unknown[][] };
/** Banco falso: `dados[tabela]` é o que select/maybeSingle devolve; `contagem[tabela]` o count. */
function bancoFalso(dados: Record<string, unknown> = {}, contagem: Record<string, number> = {}) {
  const ops: Op[] = [];
  const db = {
    from(tabela: string) {
      const reg: Op = { tabela, op: "select", filtros: [] };
      const q: Record<string, unknown> = {};
      const filtro =
        (nome: string) =>
        (...a: unknown[]) => {
          reg.filtros.push([nome, ...a]);
          return q;
        };
      const escrita = (op: string) => (valor?: unknown) => {
        reg.op = op;
        reg.valor = valor;
        ops.push(reg);
        return q;
      };
      const resultado = () => {
        const chave = `${tabela}:${reg.op}`;
        if (chave in dados) return dados[chave];
        return reg.op === "select" ? (dados[tabela] ?? null) : null;
      };
      Object.assign(q, {
        select: filtro("select"),
        eq: filtro("eq"),
        like: filtro("like"),
        order: filtro("order"),
        limit: filtro("limit"),
        insert: escrita("insert"),
        update: escrita("update"),
        single: async () => ({ data: resultado(), error: null }),
        maybeSingle: async () => ({ data: resultado(), error: null }),
        then: (ok: (v: unknown) => void) =>
          ok({
            data: resultado() ?? [],
            error: dados[`${tabela}:erro`] ?? null,
            count: contagem[tabela] ?? 0,
          }),
      });
      return q;
    },
  };
  return { db, ops };
}

const agora = new Date(Date.UTC(2026, 11, 8, 13)); // terça, 10h em Fortaleza
const horasAtras = (h: number) => new Date(agora.getTime() - h * 3600e3).toISOString();

beforeEach(() => {
  enviados.length = 0;
  process.env["WHATSAPP_TOKEN"] = "t";
  process.env["WHATSAPP_PHONE_NUMBER_ID"] = "p";
  delete process.env["WHATSAPP_IMPLANTACAO_MODELOS"];
});

const conversa = {
  id: "c1",
  phone: "5585999990000",
  name: "Carla",
  lead_id: "l1",
  last_inbound_at: horasAtras(2),
  optout: false,
  lebre_ativa: true,
};
const restaurante = { id: "r1", name: "Bistrô da Praia", phone: "(85) 99999-0000", logo_url: null };
const imp = {
  restaurant_id: "r1",
  conversation_id: "c1",
  phone: "5585999990000",
  contato: "Carla Souza",
  email: "carla@bistro.com",
  status: "ativa",
  boas_vindas_at: horasAtras(26),
  tentativas: 0,
  lembretes: 0,
  ultimo_lembrete_at: null,
  pendentes: [],
};

describe("início da implantação", () => {
  it("usa a conversa do cadastro pelo WhatsApp e manda boas-vindas com botões na janela aberta", async () => {
    const { db, ops } = bancoFalso({
      restaurants: restaurante,
      user_roles: { user_id: "u1" },
      staff_members: { display_name: "Carla Souza", email: "carla@bistro.com" },
      wa_conversations: conversa,
    });
    const r = await iniciarImplantacao(db, "r1", agora);
    expect(r).toMatchObject({ ok: true, nova: true, enviada: true });
    expect(enviados).toHaveLength(1);
    expect(enviados[0]!.tipo).toBe("botoes");
    expect(JSON.stringify(enviados[0]!.corpo)).toContain("tipe.digital/entrar");
    const ins = ops.find((o) => o.tabela === "wa_implantacoes" && o.op === "insert");
    expect(ins?.valor).toMatchObject({
      restaurant_id: "r1",
      conversation_id: "c1",
      email: "carla@bistro.com",
    });
    expect(
      ops.some(
        (o) =>
          o.tabela === "wa_conversations" &&
          o.op === "update" &&
          (o.valor as { etapa?: string }).etapa === "cliente",
      ),
    ).toBe(true);
  });

  it("é idempotente: não manda nada se já começou", async () => {
    const { db, ops } = bancoFalso({ wa_implantacoes: { restaurant_id: "r1" } });
    expect(await iniciarImplantacao(db, "r1", agora)).toEqual({ ok: true, nova: false });
    expect(enviados).toHaveLength(0);
    expect(ops).toHaveLength(0);
  });

  it("fora da janela e sem modelo aprovado, guarda para tentar depois", async () => {
    const { db, ops } = bancoFalso({
      restaurants: restaurante,
      user_roles: { user_id: "u1" },
      staff_members: { display_name: "Carla", email: "carla@bistro.com" },
      wa_conversations: { ...conversa, last_inbound_at: horasAtras(48) },
    });
    const r = await iniciarImplantacao(db, "r1", agora);
    expect(r).toMatchObject({ ok: true, enviada: false });
    expect(enviados).toHaveLength(0);
    const up = ops.find((o) => o.tabela === "wa_implantacoes" && o.op === "update");
    expect(up?.valor).toMatchObject({ tentativas: 1 });
  });

  it("fora da janela com modelo aprovado, usa o modelo de boas-vindas", async () => {
    process.env["WHATSAPP_IMPLANTACAO_MODELOS"] = "aprovados";
    const { db } = bancoFalso({
      restaurants: restaurante,
      user_roles: { user_id: "u1" },
      staff_members: { display_name: "Carla Souza", email: "carla@bistro.com" },
      wa_conversations: { ...conversa, last_inbound_at: null },
    });
    await iniciarImplantacao(db, "r1", agora);
    expect(enviados[0]).toMatchObject({
      tipo: "modelo",
      corpo: {
        nome: "tipe_implantacao_boas_vindas",
        params: ["Carla", "Bistrô da Praia", "carla@bistro.com"],
      },
    });
  });

  it("não começa para quem pediu para sair nem sem WhatsApp", async () => {
    const a = bancoFalso({
      restaurants: restaurante,
      wa_conversations: { ...conversa, optout: true },
    });
    expect((await iniciarImplantacao(a.db, "r1", agora)).ok).toBe(false);
    const b = bancoFalso({ restaurants: { ...restaurante, phone: null } });
    expect(await iniciarImplantacao(b.db, "r1", agora)).toMatchObject({
      ok: false,
      motivo: "Cadastro sem WhatsApp",
    });
    expect(enviados).toHaveLength(0);
  });
});

describe("agendador", () => {
  it("lembra do que falta um dia depois (modelo, janela fechada)", async () => {
    process.env["WHATSAPP_IMPLANTACAO_MODELOS"] = "aprovados";
    const { db, ops } = bancoFalso(
      {
        wa_implantacoes: [imp],
        wa_conversations: { ...conversa, last_inbound_at: horasAtras(30) },
        restaurants: restaurante,
      },
      { pdv_menu_items: 5 },
    );
    const r = await processarImplantacoes(db, agora);
    expect(r.lembretes).toBe(1);
    expect(enviados[0]).toMatchObject({
      tipo: "modelo",
      corpo: {
        nome: "tipe_implantacao_lembrete",
        params: [
          "Carla",
          "Bistrô da Praia",
          "cadastrar as mesas, informar a conta de recebimento e convidar a equipe",
        ],
      },
    });
    expect(
      ops.some((o) => o.op === "update" && (o.valor as { lembretes?: number }).lembretes === 1),
    ).toBe(true);
  });

  it("conclui quando tudo está pronto", async () => {
    const { db, ops } = bancoFalso(
      {
        wa_implantacoes: [imp],
        wa_conversations: conversa,
        restaurants: { ...restaurante, logo_url: "https://x/logo.png" },
      },
      { pdv_menu_items: 5, restaurant_tables: 10, staff_members: 3, restaurant_payout_accounts: 1 },
    );
    const r = await processarImplantacoes(db, agora);
    expect(r.concluidas).toBe(1);
    expect(
      ops.some((o) => o.op === "update" && (o.valor as { status?: string }).status === "concluida"),
    ).toBe(true);
    expect(String(enviados[0]!.corpo)).toContain("tudo pronto");
  });

  it("pausa quem saiu", async () => {
    const { db, ops } = bancoFalso({
      wa_implantacoes: [imp],
      wa_conversations: { ...conversa, optout: true },
    });
    await processarImplantacoes(db, agora);
    expect(
      ops.some((o) => o.op === "update" && (o.valor as { status?: string }).status === "pausada"),
    ).toBe(true);
    expect(enviados).toHaveLength(0);
  });
});

describe("atendimento do cliente", () => {
  const base = {
    wa_implantacoes: imp,
    restaurants: restaurante,
    wa_settings: { lebre_ativa: true },
  };

  it("conversa que não é de cliente segue para o comercial", async () => {
    const { db } = bancoFalso({});
    expect(await atenderImplantacao(db, conversa, "oi", agora)).toBe(false);
  });

  it("botão Começar agora explica o próximo passo sem IA", async () => {
    const { db } = bancoFalso(base);
    expect(
      await atenderImplantacao(db, conversa, "Começar agora", agora, {
        tipo: "botao",
        id: "impl_comecar",
        titulo: "Começar agora",
      }),
    ).toBe(true);
    expect(String(enviados[0]!.corpo)).toContain("Cardápio");
  });

  it("login: link de nova senha, nunca a senha", async () => {
    const { db } = bancoFalso(base);
    await atenderImplantacao(db, conversa, "esqueci minha senha", agora);
    expect(String(enviados[0]!.corpo)).toContain("tipe.digital/esqueci-a-senha");
  });

  it("pedido de pessoa vai para a Central com tarefa", async () => {
    const { db, ops } = bancoFalso(base);
    await atenderImplantacao(db, conversa, "quero falar com alguém", agora);
    const up = ops.find((o) => o.tabela === "wa_conversations" && o.op === "update");
    expect(up?.valor).toMatchObject({ precisa_humano: true, lebre_ativa: false });
    expect(ops.some((o) => o.tabela === "crm_tasks" && o.op === "insert")).toBe(true);
  });

  it("'cancelar' vai para a equipe e não vira opt-out", async () => {
    const { db, ops } = bancoFalso(base);
    expect(await atenderImplantacao(db, conversa, "Cancelar", agora)).toBe(true);
    expect(ops.find((o) => o.tabela === "wa_conversations")?.valor).toMatchObject({
      precisa_humano: true,
    });
  });

  it("'parar de mandar' pausa a implantação e devolve para o opt-out comum", async () => {
    const { db, ops } = bancoFalso(base);
    expect(await atenderImplantacao(db, conversa, "não quero mais receber mensagens", agora)).toBe(
      false,
    );
    expect(ops[0]).toMatchObject({ tabela: "wa_implantacoes", valor: { status: "pausada" } });
  });

  it("dúvida livre usa a IA de suporte e escala cobrança", async () => {
    respostaModelo =
      '{"resposta":"Vou chamar a equipe para ver a sua mensalidade.","humano":true,"motivo":"cobrança"}';
    const { db, ops } = bancoFalso(base);
    await atenderImplantacao(db, conversa, "fui cobrado duas vezes", agora);
    expect(String(enviados[0]!.corpo)).toContain("mensalidade");
    expect(ops.find((o) => o.tabela === "wa_conversations")?.valor).toMatchObject({
      motivo_humano: "Implantação: cobrança",
    });
  });

  it("equipe assumiu: Lebre fica quieta e avisa a Central", async () => {
    const { db } = bancoFalso(base);
    await atenderImplantacao(db, { ...conversa, lebre_ativa: false }, "oi", agora);
    expect(enviados).toHaveLength(0);
  });
});
