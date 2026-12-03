// Implantação acompanhada pela Lebre no WhatsApp oficial, depois que o restaurante paga o plano.
// Regras puras (sem banco nem rede), testadas em implantacao-whatsapp.test.ts. O envio fica em
// implantacao-whatsapp.server.ts.
//
// Princípios:
// - Começa sozinha quando o pagamento do plano é confirmado pelo Pagar.me (nunca pelo navegador).
// - Dentro da janela de 24 h da Meta manda texto e botões; fora dela, só modelo aprovado.
// - Nunca pede nem envia senha: login com o e-mail da conta e, se precisar, link de nova senha
//   que chega no e-mail (tipe.digital/esqueci-a-senha).
// - Lembra só do que falta, com espaço entre um lembrete e outro, no horário comercial.
// - Dúvida de cobrança, erro, reclamação ou pedido de falar com uma pessoa: vai para a Central.

export type EstadoImplantacao = {
  temLogo: boolean;
  pratos: number;
  mesas: number;
  /** Pessoas com acesso ao restaurante, contando o dono. */
  pessoas: number;
  temRecebimento: boolean;
};

export type PassoImplantacao = "cardapio" | "mesas" | "recebimentos" | "equipe" | "logo";

/** Ordem em que a Lebre conduz: o que destrava a primeira venda vem antes. */
export const PASSOS: Record<
  PassoImplantacao,
  { curto: string; feito: (e: EstadoImplantacao) => boolean; como: string }
> = {
  cardapio: {
    curto: "montar o cardápio",
    feito: (e) => e.pratos > 0,
    como: "Abra Cardápio e cadastre pratos, preços e categorias. Se tiver o cardápio em foto ou PDF, toque em Conversar com a Lebre, no topo da Gestão, e envie o arquivo: eu preencho tudo para você só conferir.",
  },
  mesas: {
    curto: "cadastrar as mesas",
    feito: (e) => e.mesas > 0,
    como: "Abra Mesas e QR Codes, cadastre as mesas (por exemplo, de 1 a 10) e imprima os QR Codes. Cada mesa recebe o seu: o cliente aponta a câmera, vê a conta e paga, sem baixar nada.",
  },
  recebimentos: {
    curto: "informar a conta de recebimento",
    feito: (e) => e.temRecebimento,
    como: "Abra Recebimentos e informe a conta que recebe os pagamentos feitos pelo celular na mesa. Precisa ser do mesmo titular do CNPJ.",
  },
  equipe: {
    curto: "convidar a equipe",
    feito: (e) => e.pessoas > 1,
    como: "Abra Equipe e garçons e convide gerente, caixa e garçons pelo e-mail de cada um. Cada função só vê o que precisa, e você ajusta os poderes de cada pessoa.",
  },
  logo: {
    curto: "colocar a logomarca",
    feito: (e) => e.temLogo,
    como: "No menu da sua conta, abra Perfil e envie a logomarca, de preferência quadrada e com fundo claro. Ela aparece na conta do cliente e nos QR Codes.",
  },
};
export const ORDEM: PassoImplantacao[] = ["cardapio", "mesas", "recebimentos", "equipe", "logo"];

export function pendentes(e: EstadoImplantacao): PassoImplantacao[] {
  return ORDEM.filter((p) => !PASSOS[p].feito(e));
}

/** "montar o cardápio, cadastrar as mesas e convidar a equipe" (no máximo 3, para caber no modelo). */
export function listaCurta(p: PassoImplantacao[]): string {
  const itens = p.slice(0, 3).map((k) => PASSOS[k].curto);
  if (itens.length <= 1) return itens[0] ?? "";
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

const primeiro = (n: string | null | undefined) => (n ?? "").trim().split(/\s+/)[0] ?? "";
const oi = (nome: string | null | undefined) => (primeiro(nome) ? `Oi, ${primeiro(nome)}!` : "Oi!");

export const LINK_ENTRAR = "tipe.digital/entrar";
export const LINK_SENHA = "tipe.digital/esqueci-a-senha";

/** Botões de resposta (no máximo 3, título até 20 caracteres). */
export const BOTOES = {
  comecar: { id: "impl_comecar", titulo: "Começar agora" },
  login: { id: "impl_login", titulo: "Ajuda com o login" },
  humano: { id: "impl_humano", titulo: "Falar com a equipe" },
} as const;

export type Contexto = { nome?: string | null; restaurante: string; email?: string | null };

export function textoBoasVindas(c: Contexto): string {
  return `${oi(c.nome)} Aqui é a Lebre, da Tipe. O pagamento do ${c.restaurante} foi confirmado e eu vou acompanhar a sua implantação por aqui, passo a passo.

Para entrar na Gestão, abra ${LINK_ENTRAR} e use o e-mail ${c.email ?? "da sua conta"} com a senha que você criou depois do pagamento. Não criou ou esqueceu? Abra ${LINK_SENHA} que enviamos um link seguro para o seu e-mail.

Qualquer dúvida, é só me chamar aqui, a qualquer hora. Vamos começar?`;
}

export function textoLogin(c: Contexto): string {
  return `Para entrar, abra ${LINK_ENTRAR} no celular ou no computador e use o e-mail ${c.email ?? "da sua conta"}. A senha é a que você criou logo depois do pagamento.

Se não criou ou esqueceu, abra ${LINK_SENHA}, informe o mesmo e-mail e enviamos um link seguro para criar uma nova. Por segurança, eu nunca peço nem envio senha por aqui.`;
}

/** Próximo passo explicado, ou parabéns se não falta nada. */
export function textoProximoPasso(c: Contexto, p: PassoImplantacao[]): string {
  const [prox] = p;
  if (!prox) return textoConcluida(c);
  const depois =
    p.length > 1
      ? ` Depois disso faltam ${p.length - 1 === 1 ? "só mais um passo" : `${p.length - 1} passos`}.`
      : " É o último passo.";
  return `Vamos lá! Agora é ${PASSOS[prox].curto}. ${PASSOS[prox].como}${depois} Me avise quando terminar ou se travar em alguma parte.`;
}

export function textoLembrete(c: Contexto, p: PassoImplantacao[]): string {
  return `${oi(c.nome)} Passando para lembrar da implantação do ${c.restaurante} na Tipe. Falta ${listaCurta(p)}. Leva poucos minutos em ${LINK_ENTRAR} e eu te ajudo por aqui se precisar.`;
}

export function textoConcluida(c: Contexto): string {
  return `${oi(c.nome)} O ${c.restaurante} está com tudo pronto na Tipe: cardápio, mesas, recebimentos e equipe. A partir de agora os clientes já podem pagar pelo QR Code da mesa. Continuo por aqui para qualquer dúvida.`;
}

export function textoHumano(c: Contexto, quando: string): string {
  return `Combinado${primeiro(c.nome) ? `, ${primeiro(c.nome)}` : ""}. Já chamei a equipe de implantação da Tipe e alguém te responde por aqui ${quando}.`;
}

/**
 * Modelos para aprovar na Meta (categoria Utilidade, idioma pt_BR). Fora da janela de 24 h só
 * eles podem ser enviados. Os botões são de resposta rápida (não levam variável).
 */
export const MODELOS_IMPLANTACAO = {
  boasVindas: {
    nome: "tipe_implantacao_boas_vindas",
    corpo:
      "Oi, {{1}}! Aqui é a Lebre, da Tipe. O pagamento do {{2}} foi confirmado e eu vou acompanhar a sua implantação por aqui, passo a passo. Para entrar na Gestão, abra tipe.digital/entrar e use o e-mail {{3}}. Se ainda não criou a senha, abra tipe.digital/esqueci-a-senha e enviamos um link seguro para o seu e-mail.",
    botoes: [BOTOES.comecar.titulo, BOTOES.login.titulo, BOTOES.humano.titulo],
    exemplo: ["Carla", "Bistrô da Praia", "carla@bistrodapraia.com.br"],
  },
  lembrete: {
    nome: "tipe_implantacao_lembrete",
    corpo:
      "Oi, {{1}}! Passando para lembrar da implantação do {{2}} na Tipe. Falta {{3}}. Leva poucos minutos em tipe.digital/entrar e eu te ajudo por aqui se precisar.",
    botoes: [BOTOES.comecar.titulo, BOTOES.humano.titulo],
    exemplo: ["Carla", "Bistrô da Praia", "montar o cardápio e cadastrar as mesas"],
  },
  concluida: {
    nome: "tipe_implantacao_concluida",
    corpo:
      "Oi, {{1}}! O {{2}} está com tudo pronto na Tipe. A partir de agora os clientes já podem pagar pelo QR Code da mesa. Qualquer dúvida, é só responder esta mensagem.",
    botoes: [] as string[],
    exemplo: ["Carla", "Bistrô da Praia"],
  },
} as const;

export const parametrosBoasVindas = (c: Contexto) => [
  primeiro(c.nome) || "tudo bem",
  c.restaurante,
  c.email ?? "da sua conta",
];
export const parametrosLembrete = (c: Contexto, p: PassoImplantacao[]) => [
  primeiro(c.nome) || "tudo bem",
  c.restaurante,
  listaCurta(p),
];
export const parametrosConcluida = (c: Contexto) => [primeiro(c.nome) || "tudo bem", c.restaurante];

/** Dias depois das boas-vindas em que sai cada lembrete. Depois do último, a Lebre para. */
export const CADENCIA_DIAS = [1, 3, 7, 14] as const;

/** Lembretes só de segunda a sábado, das 9h às 19h de Fortaleza (UTC-3). */
export function horaDeLembrar(agora: Date): boolean {
  const local = new Date(agora.getTime() - 3 * 3600e3);
  const h = local.getUTCHours();
  return local.getUTCDay() !== 0 && h >= 9 && h < 19;
}

export function deveLembrar(o: {
  boasVindasAt: string | null;
  lembretes: number;
  ultimoContatoAt: string | null;
  pendentes: number;
  agora: Date;
}): boolean {
  if (!o.boasVindasAt || o.pendentes === 0) return false;
  const dia = CADENCIA_DIAS[o.lembretes];
  if (dia === undefined) return false;
  if (!horaDeLembrar(o.agora)) return false;
  const desde = o.agora.getTime() - Date.parse(o.boasVindasAt);
  if (desde < dia * 86400e3 - 3600e3) return false;
  // Quem falou com a Lebre nas últimas 20 h já está sendo acompanhado: não precisa de lembrete.
  if (o.ultimoContatoAt && o.agora.getTime() - Date.parse(o.ultimoContatoAt) < 20 * 3600e3)
    return false;
  return true;
}

/** A janela de 24 h da Meta está aberta? (com 30 min de folga) */
export function janelaAberta(ultimaEntrada: string | null | undefined, agora: Date): boolean {
  if (!ultimaEntrada) return false;
  return agora.getTime() - Date.parse(ultimaEntrada) < 23.5 * 3600e3;
}

/** Telefone do cadastro no formato do WhatsApp (55 + DDD + número), ou null. */
export function foneWhatsapp(fone: string | null | undefined): string | null {
  let d = (fone ?? "").replace(/\D/g, "");
  if (d.startsWith("0")) d = d.replace(/^0+/, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (!/^55\d{10,11}$/.test(d)) return null;
  return d;
}

const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

export type Intencao = "comecar" | "login" | "humano" | "pronto" | null;

/** Respostas que a Lebre resolve sem IA (botões e pedidos diretos). */
export function intencao(texto: string, botaoId?: string): Intencao {
  if (botaoId === BOTOES.comecar.id) return "comecar";
  if (botaoId === BOTOES.login.id) return "login";
  if (botaoId === BOTOES.humano.id) return "humano";
  const t = sem(texto).replace(/[!.?\s]+$/g, "");
  if (
    /^(comecar agora|me ajuda agora|vamos|bora|sim|vamos la|pode ser|comecar|proximo passo|qual o proximo passo)$/.test(
      t,
    )
  )
    return "comecar";
  if (t === "ajuda com o login") return "login";
  if (t === "falar com a equipe") return "humano";
  if (
    /\b(atendente|humano|pessoa real|falar com (alguem|uma pessoa|a equipe|o roberto|o suporte)|me liga|ligar pra mim)\b/.test(
      t,
    )
  )
    return "humano";
  if (/^(pronto|feito|terminei|ja fiz|concluido|consegui|ok,? feito|fiz)$/.test(t)) return "pronto";
  if (
    /\b(login|logar|entrar na (gestao|conta|plataforma)|nao consigo entrar|senha|esqueci)\b/.test(t)
  )
    return "login";
  return null;
}

/** Instruções da Lebre como suporte de implantação (resposta em JSON, lida por lerSuporte). */
export function promptSuporte(o: {
  fatos: string;
  c: Contexto;
  p: PassoImplantacao[];
  quando: string;
}): string {
  const guia = ORDEM.map((k) => `- ${PASSOS[k].curto}: ${PASSOS[k].como}`).join("\n");
  return `Você é a Lebre, assistente da Tipe no WhatsApp oficial (85) 3179-0290. Agora você atende um CLIENTE que já assinou a Tipe: ${o.c.nome ?? "o responsável"}, do restaurante ${o.c.restaurante}. Seu papel é de suporte de implantação: ensinar a usar a Gestão, tirar dúvidas e deixar a casa pronta para receber pagamentos pelo QR Code da mesa.

Como escrever (isto é WhatsApp):
- Mensagens curtas, de 1 a 4 frases, em português do Brasil do dia a dia. Uma orientação por vez.
- Texto simples: sem listas, títulos, markdown, asteriscos ou travessões. No máximo um emoji, e nunca em assunto de dinheiro, erro ou reclamação.
- Diga sempre o caminho exato na tela (nome do menu). Não diga que é humana; se perguntarem, você é a assistente virtual da Tipe.

Login: o endereço é ${LINK_ENTRAR}, com o e-mail ${o.c.email ?? "da conta"}. Senha esquecida ou não criada: ${LINK_SENHA}, que envia um link seguro ao e-mail. NUNCA peça, sugira ou envie senha, código ou link de acesso pelo WhatsApp.

Passos da implantação, na ordem:
${guia}
${o.p.length ? `Ainda falta: ${listaCurta(o.p)}.` : "Todos os passos já estão feitos."}

Chame a equipe (humano = true) quando: for cobrança, mensalidade, reembolso, cancelamento ou nota fiscal; algo der erro ou não funcionar como você explicou; houver reclamação; pedirem uma pessoa; ou você não tiver certeza. Nesses casos diga que a equipe de implantação responde por aqui ${o.quando} e não invente.

Regras firmes: use só os fatos abaixo e os passos acima. Não invente tela, botão, preço, prazo ou integração. Não peça CPF, cartão, senha ou dados bancários.

Fatos da Tipe:
${o.fatos}

Responda SOMENTE com um JSON: {"resposta": "mensagem para o cliente", "humano": false, "motivo": ""}`;
}

export function lerSuporte(bruto: string): { resposta: string; humano: boolean; motivo?: string } {
  const m = bruto.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      const j = JSON.parse(m[0]) as { resposta?: unknown; humano?: unknown; motivo?: unknown };
      if (typeof j.resposta === "string" && j.resposta.trim())
        return {
          resposta: limpar(j.resposta),
          humano: j.humano === true,
          ...(typeof j.motivo === "string" && j.motivo.trim()
            ? { motivo: j.motivo.slice(0, 200) }
            : {}),
        };
    } catch {
      /* cai no texto cru */
    }
  }
  const t = limpar(bruto);
  if (!t || t.startsWith("{"))
    return { resposta: "", humano: true, motivo: "Resposta automática em formato inválido" };
  return { resposta: t, humano: false };
}

/** Tira marcação que não cabe no WhatsApp. */
function limpar(s: string): string {
  return s
    .replace(/[*_`#]+/g, "")
    .replace(/\s+—\s+/g, ", ")
    .trim()
    .slice(0, 1500);
}
