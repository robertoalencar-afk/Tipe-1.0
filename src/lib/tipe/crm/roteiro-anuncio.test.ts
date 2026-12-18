import { describe, expect, it } from "vitest";
import {
  BOTOES_ROTEIRO as B,
  avancarRoteiro,
  contextoRoteiro,
  iniciarRoteiro,
  oferta,
  respostaObjecao,
  veioDoAnuncio,
  type Roteiro,
  type Saida,
} from "./roteiro-anuncio";
import { pedeCadastro } from "./cadastro-whatsapp";
import { origemPelaMensagem } from "./lebre-whatsapp";
import { parseWebhook } from "./whatsapp";

const agora = new Date("2026-12-15T15:00:00Z");
const textoDe = (s: Saida[]) => s.map((x) => (x.tipo === "video" ? "[video]" : x.texto)).join("\n");

describe("roteiro do anúncio", () => {
  it("reconhece a mensagem pronta do anúncio", () => {
    expect(veioDoAnuncio("Oi! Vi o anúncio da Tipe e quero ver como funciona")).toBe(true);
    expect(origemPelaMensagem("Oi! Vi o anúncio da Tipe no Instagram")).toBe("anuncio");
  });

  it("faz 3 perguntas antes do vídeo e só mostra preço depois do vídeo", () => {
    const p0 = iniciarRoteiro("Oi! Vi o anúncio da Tipe", agora);
    expect(p0.roteiro.passo).toBe("mesas");
    expect(textoDe(p0.saidas)).not.toMatch(/R\$/);
    const p1 = avancarRoteiro(p0.roteiro, "De 11 a 20 mesas", B.ate20.id);
    expect(p1.roteiro.passo).toBe("espera");
    const p2 = avancarRoteiro(p1.roteiro, "Mais de 15 minutos", B.mais15.id);
    expect(p2.roteiro.passo).toBe("dor");
    const p3 = avancarRoteiro(p2.roteiro, "Fila no caixa", B.fila.id);
    expect(p3.roteiro.passo).toBe("video");
    expect(p3.saidas.map((s) => s.tipo)).toEqual(["texto", "video", "botoes"]);
    expect(textoDe(p3.saidas)).toMatch(/mais de 15 minutos/);
    expect(textoDe(p3.saidas)).not.toMatch(/R\$/);
    expect(p3.ficha?.dor).toMatch(/caixa/i);
    const p4 = avancarRoteiro(p3.roteiro, "Ver o preço", B.preco.id);
    expect(p4.roteiro.passo).toBe("oferta");
    expect(textoDe(p4.saidas)).toMatch(/Profissional: R\$ 119 por mês/);
    expect(textoDe(p4.saidas)).toMatch(/sem fidelidade/);
    const ultimo = p4.saidas.at(-1);
    expect(ultimo?.tipo === "botoes" && ultimo.botoes[0]?.titulo).toBe("Quero aderir");
  });

  it("o botão Quero aderir abre o cadastro (formulário + pagamento)", () => {
    expect(pedeCadastro(B.aderir.titulo)).toBe(true);
  });

  it("entende mesas e espera digitadas", () => {
    const r: Roteiro = { passo: "mesas", inicio: agora.toISOString() };
    const p = avancarRoteiro(r, "uns 8 mesas", undefined);
    expect(p.roteiro).toMatchObject({ mesas: 8, faixa: "ate10", passo: "espera" });
    const e = avancarRoteiro(p.roteiro, "uns 20 min", undefined);
    expect(e.roteiro.espera).toBe("mais15");
  });

  it("pergunta de novo uma vez e depois segue sem travar", () => {
    const r: Roteiro = { passo: "mesas", inicio: agora.toISOString() };
    const a = avancarRoteiro(r, "como funciona?", undefined);
    expect(a.roteiro.passo).toBe("mesas");
    const b = avancarRoteiro(a.roteiro, "não sei", undefined);
    expect(b.roteiro.passo).toBe("espera");
  });

  it("casa com mais de 40 mesas vai para o Roberto", () => {
    const r: Roteiro = { passo: "video", mesas: 60, faixa: "mais20", inicio: agora.toISOString() };
    expect(oferta(r)).toBeNull();
    const p = avancarRoteiro(r, "Ver o preço", B.preco.id);
    expect(p.humano).toMatch(/40 mesas/);
  });

  it("responde objeções sem citar divisão de gorjeta", () => {
    for (const t of [
      "tem taxa?",
      "achei caro",
      "já tenho maquininha",
      "meu cliente é idoso",
      "tem teste grátis?",
      "é seguro?",
      "vou ver com meu sócio",
    ]) {
      const r = respostaObjecao(t);
      expect(r, t).toBeTruthy();
      expect(r!).not.toMatch(/70|30%|gorjeta/);
    }
    expect(respostaObjecao("qual a cor do logo?")).toBeNull();
  });

  it("dúvida sem resposta pronta vai para a Lebre com o contexto do diagnóstico", () => {
    const r: Roteiro = {
      passo: "livre",
      mesas: 15,
      faixa: "ate20",
      espera: "5a15",
      dor: "dividir",
      viuPreco: true,
      inicio: agora.toISOString(),
    };
    const p = avancarRoteiro(r, "funciona com nota fiscal?", undefined);
    expect(p.soltar).toBe(true);
    const ctx = contextoRoteiro(p.roteiro);
    expect(ctx).toMatch(/15 mesas/);
    expect(ctx).toMatch(/Profissional/);
    expect(ctx).not.toMatch(/70/);
  });
});

describe("referral do anúncio no webhook", () => {
  it("marca a mensagem que veio de anúncio clique para o WhatsApp", () => {
    const ev = parseWebhook({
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
                    from: "5585999990000",
                    id: "wamid.x",
                    timestamp: "1765800000",
                    type: "text",
                    text: { body: "Oi" },
                    referral: {
                      source_type: "ad",
                      source_id: "120000",
                      headline: "Pagamento na mesa",
                    },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    expect(ev[0]).toMatchObject({
      kind: "message",
      anuncio: { tipo: "ad", id: "120000", titulo: "Pagamento na mesa" },
    });
  });
});
