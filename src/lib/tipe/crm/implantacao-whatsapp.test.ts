import { describe, expect, it } from "vitest";
import {
  BOTOES,
  MODELOS_IMPLANTACAO,
  deveLembrar,
  foneWhatsapp,
  intencao,
  janelaAberta,
  lerSuporte,
  listaCurta,
  parametrosLembrete,
  pendentes,
  promptSuporte,
  textoBoasVindas,
  textoLogin,
  textoProximoPasso,
} from "./implantacao-whatsapp";

const vazio = { temLogo: false, pratos: 0, mesas: 0, pessoas: 1, temRecebimento: false };
const c = { nome: "Carla Souza", restaurante: "Bistrô da Praia", email: "carla@bistro.com" };
// Terça, 10h em Fortaleza (13h UTC).
const terca10h = new Date(Date.UTC(2026, 11, 8, 13));

describe("passos pendentes", () => {
  it("segue a ordem que destrava a primeira venda", () => {
    expect(pendentes(vazio)).toEqual(["cardapio", "mesas", "recebimentos", "equipe", "logo"]);
    expect(pendentes({ ...vazio, pratos: 3, mesas: 10 })).toEqual([
      "recebimentos",
      "equipe",
      "logo",
    ]);
    expect(
      pendentes({ temLogo: true, pratos: 1, mesas: 1, pessoas: 2, temRecebimento: true }),
    ).toEqual([]);
  });
  it("lista curta cabe no modelo (até 3 itens)", () => {
    expect(listaCurta(["cardapio"])).toBe("montar o cardápio");
    expect(listaCurta(["cardapio", "mesas", "equipe", "logo"])).toBe(
      "montar o cardápio, cadastrar as mesas e convidar a equipe",
    );
  });
});

describe("textos", () => {
  it("boas-vindas ensina o login sem nunca mandar senha", () => {
    const t = textoBoasVindas(c);
    expect(t).toContain("Oi, Carla!");
    expect(t).toContain("tipe.digital/entrar");
    expect(t).toContain("carla@bistro.com");
    expect(t).toContain("tipe.digital/esqueci-a-senha");
    expect(t).not.toMatch(/sua senha é|senha:/i);
    expect(t.length).toBeLessThan(1024); // limite do corpo de mensagem com botões
  });
  it("login reforça que a Lebre não pede senha", () => {
    expect(textoLogin(c)).toMatch(/nunca peço nem envio senha/);
  });
  it("próximo passo explica o caminho e conta o que falta", () => {
    const t = textoProximoPasso(c, ["mesas", "equipe"]);
    expect(t).toContain("Mesas e QR Codes");
    expect(t).toContain("só mais um passo");
    expect(textoProximoPasso(c, [])).toContain("tudo pronto");
  });
  it("modelos: sem gorjeta, sem senha, variáveis na ordem dos parâmetros", () => {
    for (const m of Object.values(MODELOS_IMPLANTACAO)) {
      expect(m.corpo).not.toMatch(/70|30%|gorjeta/i);
      expect(m.corpo.length).toBeLessThan(1024);
      const n = new Set(m.corpo.match(/\{\{\d\}\}/g)).size;
      expect(m.exemplo).toHaveLength(n);
      for (const b of m.botoes) expect(b.length).toBeLessThanOrEqual(20);
    }
    expect(parametrosLembrete(c, ["cardapio"])).toEqual([
      "Carla",
      "Bistrô da Praia",
      "montar o cardápio",
    ]);
  });
});

describe("lembretes", () => {
  const base = {
    boasVindasAt: new Date(terca10h.getTime() - 26 * 3600e3).toISOString(),
    lembretes: 0,
    ultimoContatoAt: null,
    pendentes: 2,
    agora: terca10h,
  };
  it("primeiro lembrete um dia depois das boas-vindas", () => {
    expect(deveLembrar(base)).toBe(true);
    expect(
      deveLembrar({
        ...base,
        boasVindasAt: new Date(terca10h.getTime() - 5 * 3600e3).toISOString(),
      }),
    ).toBe(false);
  });
  it("respeita a cadência, o horário e quem já está conversando", () => {
    expect(deveLembrar({ ...base, lembretes: 1 })).toBe(false); // segundo só no 3º dia
    expect(deveLembrar({ ...base, lembretes: 4 })).toBe(false); // acabou a cadência
    expect(deveLembrar({ ...base, pendentes: 0 })).toBe(false);
    expect(deveLembrar({ ...base, agora: new Date(Date.UTC(2026, 11, 8, 2)) })).toBe(false); // 23h
    expect(
      deveLembrar({
        ...base,
        agora: new Date(Date.UTC(2026, 11, 13, 13)),
        boasVindasAt: new Date(Date.UTC(2026, 11, 11, 13)).toISOString(),
      }),
    ).toBe(false); // domingo
    expect(
      deveLembrar({
        ...base,
        ultimoContatoAt: new Date(terca10h.getTime() - 3600e3).toISOString(),
      }),
    ).toBe(false);
  });
  it("janela de 24 h", () => {
    expect(janelaAberta(new Date(terca10h.getTime() - 3600e3).toISOString(), terca10h)).toBe(true);
    expect(janelaAberta(new Date(terca10h.getTime() - 24 * 3600e3).toISOString(), terca10h)).toBe(
      false,
    );
    expect(janelaAberta(null, terca10h)).toBe(false);
  });
});

describe("telefone e intenção", () => {
  it("normaliza o WhatsApp do cadastro", () => {
    expect(foneWhatsapp("(85) 99999-0000")).toBe("5585999990000");
    expect(foneWhatsapp("+55 85 3179-0290")).toBe("558531790290");
    expect(foneWhatsapp("123")).toBeNull();
    expect(foneWhatsapp(null)).toBeNull();
  });
  it("entende botões e pedidos diretos", () => {
    expect(intencao("", BOTOES.comecar.id)).toBe("comecar");
    expect(intencao("Começar agora")).toBe("comecar"); // botão do modelo chega como texto
    expect(intencao("Falar com a equipe")).toBe("humano");
    expect(intencao("não consigo entrar, esqueci a senha")).toBe("login");
    expect(intencao("pronto!")).toBe("pronto");
    expect(intencao("como imprimo o QR?")).toBeNull();
  });
});

describe("resposta da IA", () => {
  it("lê o JSON e tira markdown", () => {
    expect(lerSuporte('{"resposta":"Abra **Cardápio**.","humano":false}')).toEqual({
      resposta: "Abra Cardápio.",
      humano: false,
    });
    expect(
      lerSuporte('ok {"resposta":"Vou chamar a equipe.","humano":true,"motivo":"cobrança"}').motivo,
    ).toBe("cobrança");
    expect(lerSuporte("Texto simples").resposta).toBe("Texto simples");
    expect(lerSuporte('{"ficha":1}').humano).toBe(true);
  });
  it("prompt proíbe senha e manda cobrança para a equipe", () => {
    const p = promptSuporte({ fatos: "F", c, p: ["cardapio"], quando: "ainda hoje" });
    expect(p).toMatch(/NUNCA peça, sugira ou envie senha/);
    expect(p).toMatch(/cobrança/);
    expect(p).toContain("Ainda falta: montar o cardápio");
  });
});
