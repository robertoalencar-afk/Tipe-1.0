import { PLANS } from "../plans";

// Roteiro de venda para quem chega pelo anúncio "clique para o WhatsApp" (Meta).
// Regras puras, sem banco nem rede (testadas em roteiro-anuncio.test.ts). Quem chama é
// roteiro-anuncio.server.ts, a partir do atendimento da Lebre.
//
// Ordem, igual consulta médica: 3 perguntas de diagnóstico → vídeo do app → preço → adesão
// (o botão "Quero aderir" abre o formulário de cadastro que termina no pagamento do plano).
// Preço só depois do vídeo. Dúvidas comuns têm resposta pronta; o resto vai para a Lebre (IA)
// com o contexto do diagnóstico. Nunca cita a divisão da gorjeta (regra de marketing).

export type Faixa = "ate10" | "ate20" | "mais20";
export type Espera = "ate5" | "5a15" | "mais15";
export type Dor = "fila" | "dividir" | "garcom" | "outro";
export type PassoRoteiro = "mesas" | "espera" | "dor" | "video" | "oferta" | "livre";

export type Roteiro = {
  passo: PassoRoteiro;
  mesas?: number | undefined;
  faixa?: Faixa | undefined;
  espera?: Espera | undefined;
  dor?: Dor | undefined;
  dorTexto?: string | undefined;
  tentativas?: number | undefined;
  viuPreco?: boolean | undefined;
  anuncio?: { id?: string | undefined; titulo?: string | undefined } | undefined;
  inicio: string;
};

export type Botao = { id: string; titulo: string };
export type Saida =
  | { tipo: "texto"; texto: string }
  | { tipo: "botoes"; texto: string; botoes: Botao[] }
  | { tipo: "video"; legenda: string };

export type Passo = {
  roteiro: Roteiro;
  saidas: Saida[];
  /** Campos para a ficha comercial da conversa. */
  ficha?: { mesas?: number; dor?: string; interesse?: string };
  /** Passa para a equipe com este motivo. */
  humano?: string;
  /** Nada pronto para esta mensagem: a Lebre (IA) responde com o contexto do roteiro. */
  soltar?: boolean;
};

export const MENSAGEM_ANUNCIO =
  "Oi! Vi o anúncio da Tipe e quero ver como funciona no meu restaurante.";
export const VIDEO_DEMO = "https://tipe.digital/whatsapp/tipe-demo.mp4";

const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Mensagem pronta do anúncio (ou qualquer menção a anúncio na primeira mensagem). */
export function veioDoAnuncio(texto: string): boolean {
  return /\banuncio\b/.test(sem(texto));
}

export function pedePreco(texto: string): boolean {
  return /\b(preco|quanto (custa|fica|e|sai|cobra)|valor(es)?|mensalidade|plano|planos)\b/.test(
    sem(texto),
  );
}

const B = {
  ate10: { id: "rt_mesas_ate10", titulo: "Até 10 mesas" },
  ate20: { id: "rt_mesas_ate20", titulo: "De 11 a 20 mesas" },
  mais20: { id: "rt_mesas_mais20", titulo: "Mais de 20 mesas" },
  ate5: { id: "rt_espera_ate5", titulo: "Até 5 minutos" },
  e5a15: { id: "rt_espera_5a15", titulo: "De 5 a 15 minutos" },
  mais15: { id: "rt_espera_mais15", titulo: "Mais de 15 minutos" },
  fila: { id: "rt_dor_fila", titulo: "Fila no caixa" },
  dividir: { id: "rt_dor_dividir", titulo: "Dividir a conta" },
  garcom: { id: "rt_dor_garcom", titulo: "Garçom sem tempo" },
  preco: { id: "rt_preco", titulo: "Ver o preço" },
  duvida: { id: "rt_duvida", titulo: "Tenho uma dúvida" },
  outra: { id: "rt_duvida", titulo: "Tenho outra dúvida" },
  // O título "Quero aderir" é reconhecido pelo cadastro (pedeCadastro), que abre o formulário.
  aderir: { id: "rt_aderir", titulo: "Quero aderir" },
  roberto: { id: "rt_roberto", titulo: "Falar com o Roberto" },
} as const;
export const BOTOES_ROTEIRO = B;

const P_MESAS =
  "Antes de te mostrar o app, quero entender a sua casa. São só 3 perguntas rápidas.\n\nPrimeira: quantas mesas tem o restaurante, mais ou menos?";
const P_ESPERA =
  "Anotado. Agora pensa num sábado cheio: quanto tempo o cliente espera entre pedir a conta e conseguir ir embora?";
const P_DOR = "E o que mais trava aí na hora de fechar a conta?";

const botoesMesas = (texto: string): Saida => ({
  tipo: "botoes",
  texto,
  botoes: [B.ate10, B.ate20, B.mais20],
});
const botoesEspera = (texto: string): Saida => ({
  tipo: "botoes",
  texto,
  botoes: [B.ate5, B.e5a15, B.mais15],
});
const botoesDor = (texto: string): Saida => ({
  tipo: "botoes",
  texto,
  botoes: [B.fila, B.dividir, B.garcom],
});

/** Primeira resposta para quem chegou pelo anúncio. */
export function iniciarRoteiro(texto: string, agora: Date, anuncio?: Roteiro["anuncio"]): Passo {
  const roteiro: Roteiro = {
    passo: "mesas",
    inicio: agora.toISOString(),
    ...(anuncio ? { anuncio } : {}),
  };
  const ja = lerMesas(texto, undefined);
  const abertura = "Oi! Aqui é a Lebre, da Tipe 👋";
  const precoAntes = pedePreco(texto)
    ? " Já te passo o valor: ele depende do tamanho da casa."
    : "";
  if (ja) {
    return {
      roteiro: { ...roteiro, passo: "espera", ...ja },
      saidas: [
        botoesEspera(
          `${abertura}${precoAntes} São só 3 perguntas rápidas para eu entender a sua casa.\n\n${P_ESPERA.replace(/^Anotado\. Agora p/, "P")}`,
        ),
      ],
      ...(ja.mesas ? { ficha: { mesas: ja.mesas } } : {}),
    };
  }
  return { roteiro, saidas: [botoesMesas(`${abertura}${precoAntes} ${P_MESAS}`)] };
}

function lerMesas(
  texto: string,
  botao: string | undefined,
): Pick<Roteiro, "mesas" | "faixa"> | null {
  if (botao === B.ate10.id) return { faixa: "ate10" };
  if (botao === B.ate20.id) return { faixa: "ate20" };
  if (botao === B.mais20.id) return { faixa: "mais20" };
  const t = sem(texto);
  const m =
    t.match(/(\d{1,4})\s*(mesas?|mesinhas?)\b/) ??
    t.match(/^(?:umas?|uns|tenho|sao|cerca de|mais ou menos|quase)?\s*(\d{1,4})\s*[.!]?$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isInteger(n) || n <= 0 || n > 2000) return null;
  return { mesas: n, faixa: n <= 10 ? "ate10" : n <= 20 ? "ate20" : "mais20" };
}

function lerEspera(texto: string, botao: string | undefined): Espera | null {
  if (botao === B.ate5.id) return "ate5";
  if (botao === B.e5a15.id) return "5a15";
  if (botao === B.mais15.id) return "mais15";
  const t = sem(texto);
  if (/\b(hora|horas)\b/.test(t)) return "mais15";
  const m =
    t.match(/(\d{1,3})\s*(min|minutos?|m)\b/) ??
    t.match(/^(?:uns|umas|mais ou menos|quase)?\s*(\d{1,3})\s*[.!]?$/);
  if (m) {
    const n = Number(m[1]);
    return n <= 5 ? "ate5" : n <= 15 ? "5a15" : "mais15";
  }
  if (/\b(rapido|rapidinho|pouco|nada|nao demora)\b/.test(t)) return "ate5";
  if (/\b(demora|muito|eternidade|absurdo|demais)\b/.test(t)) return "mais15";
  return null;
}

function lerDor(texto: string, botao: string | undefined): { dor: Dor; dorTexto?: string } | null {
  if (botao === B.fila.id) return { dor: "fila" };
  if (botao === B.dividir.id) return { dor: "dividir" };
  if (botao === B.garcom.id) return { dor: "garcom" };
  const t = sem(texto);
  if (!t) return null;
  if (/\b(fila|caixa)\b/.test(t)) return { dor: "fila" };
  if (/\b(divid\w*|racha\w*|separar|cada um)\b/.test(t)) return { dor: "dividir" };
  if (/\b(garcom|garcons|maquininha|atendente)\b/.test(t)) return { dor: "garcom" };
  return { dor: "outro", dorTexto: texto.replace(/\s+/g, " ").trim().slice(0, 160) };
}

const ESPERA_TXT: Record<Espera, string> = {
  ate5: "até 5 minutos",
  "5a15": "de 5 a 15 minutos",
  mais15: "mais de 15 minutos",
};
const DOR_FICHA: Record<Exclude<Dor, "outro">, string> = {
  fila: "Fila no caixa na hora de pagar",
  dividir: "Divisão da conta na mesa",
  garcom: "Garçom sem tempo, correndo com a maquininha",
};

/** O diagnóstico em linguagem de dono de restaurante, sem número inventado. */
export function diagnostico(r: Roteiro): string {
  const casa = r.mesas
    ? `com ${r.mesas} mesas`
    : r.faixa === "ate10"
      ? "com até 10 mesas"
      : r.faixa === "ate20"
        ? "com 11 a 20 mesas"
        : r.faixa === "mais20"
          ? "com mais de 20 mesas"
          : "";
  const espera = r.espera ?? "5a15";
  const parte1 =
    espera === "ate5"
      ? `Bom sinal: aí a conta já anda rápido. Mesmo assim, numa casa ${casa || "cheia"}, cada minuto que o cliente passa esperando para pagar é mesa parada e garçom longe do salão.`
      : `Então, num sábado cheio, cada mesa ${casa ? `de uma casa ${casa} ` : ""}fica ${ESPERA_TXT[espera]} parada só esperando para pagar. É mesa que poderia estar recebendo o próximo cliente.`;
  const dor = r.dor ?? "outro";
  const parte2 =
    dor === "fila"
      ? "E a fila no caixa some quando cada um paga direto da mesa."
      : dor === "dividir"
        ? "E a divisão deixa de ser calculadora na mesa: cada um marca o que consumiu e paga a sua parte."
        : dor === "garcom"
          ? "E o garçom para de correr com a maquininha: o cliente paga sozinho e ele vê a mesa paga na hora."
          : r.dorTexto
            ? `Anotei o que você falou ("${r.dorTexto.slice(0, 80)}"). Vou levar isso em conta.`
            : "";
  return `${parte1}${parte2 ? `\n\n${parte2}` : ""}\n\nOlha como fica na prática. É o app de verdade, com dados de demonstração:`;
}

export const LEGENDA_VIDEO =
  "O cliente escaneia o QR da mesa, vê a conta em tempo real, escolhe o que consumiu e paga no Pix ou na carteira do celular. Sem baixar aplicativo.";

const posVideo = (): Saida => ({
  tipo: "botoes",
  texto: "Quer ver quanto fica para o seu restaurante?",
  botoes: [B.preco, B.duvida],
});

function planoDa(r: Roteiro) {
  if (r.mesas && r.mesas > 40) return null;
  const alvo = r.mesas ?? (r.faixa === "ate10" ? 10 : r.faixa === "ate20" ? 20 : 40);
  return PLANS.find((p) => p.maxTables >= alvo) ?? null;
}

const reais = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 0 });

/** A oferta: plano pelo tamanho da casa, preço público, implantação grátis e próximo passo. */
export function oferta(r: Roteiro): Saida[] | null {
  const p = planoDa(r);
  if (!p) return null;
  const faixaTxt =
    r.faixa === "mais20" && !r.mesas
      ? ` Ele vai até ${p.maxTables} mesas; acima disso a gente monta um plano sob medida.`
      : ` Ele vai até ${p.maxTables} mesas.`;
  const implantacao =
    p.setupRegular > 0
      ? `A implantação está grátis por tempo limitado (normalmente R$ ${reais(p.setupRegular)}): a gente cadastra as mesas, gera os QR Codes e treina sua equipe.`
      : "A implantação é por nossa conta: a gente cadastra as mesas, gera os QR Codes e treina sua equipe.";
  return [
    {
      tipo: "texto",
      texto: `Para o seu tamanho, o plano é o ${p.name}: R$ ${reais(p.fullPrice)} por mês.${faixaTxt}\n\nJá vem com pagamento na mesa pelo QR, cardápio e pedidos pelo celular, área do garçom e tela da cozinha. A Tipe não cobra taxa por transação: você paga só a tarifa do Pagar.me, e o dinheiro cai direto na sua conta.\n\n${implantacao} É mensal, sem fidelidade.`,
    },
    {
      tipo: "botoes",
      texto: "Quer começar? Você preenche o cadastro aqui mesmo no WhatsApp e paga no Pix.",
      botoes: [B.aderir, B.duvida, B.roberto],
    },
  ];
}

/** Respostas prontas para as objeções mais comuns (sempre com fatos públicos da Tipe). */
export function respostaObjecao(texto: string): string | null {
  const t = sem(texto);
  if (/\b(taxa|porcentagem|percentual|tarifa|comissao|cobra por (venda|transacao))\b/.test(t))
    return "A Tipe não cobra nada por transação. Você paga só a tarifa do Pagar.me, que processa o Pix e as carteiras, e o dinheiro cai direto na conta do restaurante.";
  if (
    /\b(caro|cara|salgado|puxado|apertado|sem dinheiro|nao tenho (verba|grana|dinheiro)|desconto)\b/.test(
      t,
    )
  )
    return "Entendo. Faz a conta comigo: se a Tipe girar uma mesa a mais por fim de semana, ela já se paga no mês. E é mensal, sem fidelidade: se não fizer diferença no seu salão, você cancela.";
  if (
    /\b(maquininha|maquina|ja tenho (pdv|sistema)|meu (pdv|sistema)|saipos|consumer|colibri|ifood|stone|cielo|pdv)\b/.test(
      t,
    )
  )
    return "Pode continuar com o que você já usa. A maquininha segue para quem quiser pagar no cartão, e a Tipe tira da fila quem prefere pagar pelo celular. Se você tem PDV, as mesas e os itens chegam pela API da Tipe com integração assistida. Se não tem, a Tipe já vem com lançamento de pedidos próprio.";
  if (
    /\b(idos[oa]s?|nao sabe usar|nao sabem usar|baixar (app|aplicativo)|aplicativo|complicado|dificil)\b/.test(
      t,
    )
  )
    return "Não precisa baixar nada: a câmera do celular lê o QR e a conta abre no navegador. E quem preferir continua pagando com o garçom: o pagamento no estabelecimento aparece para você confirmar.";
  if (/\b(teste|testar|gratis|de graca|trial|periodo)\b/.test(t))
    return "Não temos período grátis de uso, mas o plano é mensal e sem fidelidade, e a implantação está grátis por tempo limitado. Se quiser ver antes, o simulador mostra a conta funcionando: tipe.digital/simulador";
  if (
    /\b(seguro|seguranca|golpe|confiavel|confianca|dinheiro cai|recebo quando|onde cai)\b/.test(t)
  )
    return "Os pagamentos são processados pelo Pagar.me, do grupo Stone, e o dinheiro cai direto na conta do restaurante. A Tipe não fica com o valor das contas.";
  if (/\b(pensar|socio|socia|esposa|marido|depois|mais tarde|semana que vem|ver com)\b/.test(t))
    return "Claro, sem pressa. Se ajudar, o Roberto, fundador da Tipe, faz uma demonstração de 20 minutos por vídeo com você e seu sócio. E se quiser começar depois, é só me chamar aqui.";
  if (/\b(implantacao|instalar|instalacao|demora para (comecar|funcionar)|treinamento)\b/.test(t))
    return "A gente cuida da implantação: cadastra as mesas, gera os QR Codes e treina sua equipe. Depois do pagamento, eu mesma te acompanho por aqui passo a passo.";
  return null;
}

const botoesFechamento = (r: Roteiro): Botao[] =>
  r.viuPreco ? [B.aderir, B.outra, B.roberto] : [B.preco, B.outra];

/**
 * Próximo passo do roteiro para a mensagem do cliente. `botao` é o id do botão tocado.
 * Pedido de humano, de sair e de cadastro são tratados antes (no atendimento da Lebre).
 */
export function avancarRoteiro(r: Roteiro, texto: string, botao: string | undefined): Passo {
  const tent = r.tentativas ?? 0;
  if (r.passo === "mesas") {
    const m = lerMesas(texto, botao);
    if (!m && tent < 1 && !botao)
      return {
        roteiro: { ...r, tentativas: tent + 1 },
        saidas: [
          botoesMesas("Só para eu acertar o plano certo: quantas mesas tem a casa, mais ou menos?"),
        ],
      };
    const nr: Roteiro = { ...r, ...(m ?? {}), passo: "espera", tentativas: 0 };
    return {
      roteiro: nr,
      saidas: [
        botoesEspera(m ? P_ESPERA : P_ESPERA.replace(/^Anotado\. Agora p/, "Sem problema. P")),
      ],
      ...(m?.mesas ? { ficha: { mesas: m.mesas } } : {}),
    };
  }
  if (r.passo === "espera") {
    const e = lerEspera(texto, botao);
    if (!e && tent < 1 && !botao)
      return {
        roteiro: { ...r, tentativas: tent + 1 },
        saidas: [
          botoesEspera(
            "Mais ou menos, num sábado cheio: quanto tempo o cliente espera para pagar e ir embora?",
          ),
        ],
      };
    return {
      roteiro: { ...r, espera: e ?? undefined, passo: "dor", tentativas: 0 },
      saidas: [botoesDor(P_DOR)],
    };
  }
  if (r.passo === "dor") {
    const d = lerDor(texto, botao) ?? { dor: "outro" as const };
    const nr: Roteiro = { ...r, ...d, passo: "video", tentativas: 0 };
    const dorFicha = d.dor === "outro" ? d.dorTexto : DOR_FICHA[d.dor];
    return {
      roteiro: nr,
      saidas: [
        { tipo: "texto", texto: diagnostico(nr) },
        { tipo: "video", legenda: LEGENDA_VIDEO },
        posVideo(),
      ],
      ficha: {
        ...(dorFicha ? { dor: dorFicha } : {}),
        ...(nr.espera
          ? { interesse: `Anúncio: espera de ${ESPERA_TXT[nr.espera]} para pagar a conta` }
          : {}),
      },
    };
  }
  // Depois do vídeo: preço, dúvidas prontas ou a Lebre com contexto.
  if (
    botao === B.preco.id ||
    (r.passo === "video" &&
      /^(sim|quero|pode|manda|bora|claro|ok|beleza|show)\b/.test(sem(texto))) ||
    pedePreco(texto)
  ) {
    const o = oferta(r);
    if (!o)
      return {
        roteiro: { ...r, passo: "livre", viuPreco: true },
        saidas: [
          {
            tipo: "texto",
            texto:
              "Acima de 40 mesas a gente monta um plano sob medida. Vou passar sua conversa para o Roberto, fundador da Tipe, e ele te responde por aqui com a proposta.",
          },
        ],
        humano: "Anúncio: casa com mais de 40 mesas (plano Personalizado)",
      };
    return {
      roteiro: { ...r, passo: "oferta", viuPreco: true },
      saidas: o,
      ficha: { interesse: `Viu o preço do plano ${planoDa(r)?.name ?? ""}`.trim() },
    };
  }
  if (botao === B.duvida.id)
    return {
      roteiro: { ...r, passo: "livre" },
      saidas: [{ tipo: "texto", texto: "Pode mandar sua dúvida, estou aqui." }],
    };
  const obj = respostaObjecao(texto);
  if (obj)
    return {
      roteiro: { ...r, passo: r.passo === "video" ? "livre" : r.passo },
      saidas: [{ tipo: "botoes", texto: obj, botoes: botoesFechamento(r) }],
    };
  return {
    roteiro: { ...r, passo: r.passo === "video" ? "livre" : r.passo },
    saidas: [],
    soltar: true,
  };
}

/** Contexto do roteiro para o prompt da Lebre quando nenhuma resposta pronta serve. */
export function contextoRoteiro(r: Roteiro): string {
  const p = planoDa(r);
  return `Esta pessoa chegou por um anúncio no Instagram/Facebook e já passou pelo diagnóstico: ${
    r.mesas
      ? `${r.mesas} mesas`
      : r.faixa === "ate10"
        ? "até 10 mesas"
        : r.faixa === "ate20"
          ? "11 a 20 mesas"
          : r.faixa === "mais20"
            ? "mais de 20 mesas"
            : "mesas não informadas"
  }; espera para pagar num sábado: ${r.espera ? ESPERA_TXT[r.espera] : "não informada"}; maior trava: ${
    r.dor && r.dor !== "outro" ? DOR_FICHA[r.dor] : (r.dorTexto ?? "não informada")
  }. Ela já recebeu o vídeo do app${r.viuPreco && p ? ` e o preço do plano ${p.name} (R$ ${reais(p.fullPrice)}/mês, implantação grátis por tempo limitado, sem fidelidade)` : ""}.
Seu objetivo agora: responder a dúvida com os fatos abaixo, ligar a resposta ao que ela contou no diagnóstico e conduzir para a adesão. Quando ela quiser começar, diga para escrever "quero aderir" que o cadastro abre aqui mesmo no WhatsApp. ${r.viuPreco ? "" : "Se ela perguntar o preço, diga que é só tocar em Ver o preço ou perguntar."} Não ofereça demonstração a menos que ela peça ou diga que precisa mostrar a um sócio. Não fale da divisão da gorjeta.`;
}
