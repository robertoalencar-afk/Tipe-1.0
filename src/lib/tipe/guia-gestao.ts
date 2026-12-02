/**
 * Guia da Lebre no primeiro acesso à Gestão: um passo por tela, só das telas que a pessoa
 * pode abrir. Regras puras, testadas em guia-gestao.test.ts.
 */

export type EstadoRestaurante = {
  temLogo: boolean;
  pratos: number;
  mesas: number;
  pessoas: number;
};

export type PassoGuia = {
  /** Tela que o passo abre (chave da seção da Gestão). */
  k: string;
  titulo: string;
  texto: string;
  /** Pergunta pronta para a Lebre, se a pessoa quiser ajuda neste passo. */
  pergunta?: string;
  /** Já está feito? (só passos de configuração). */
  feito?: (e: EstadoRestaurante) => boolean;
};

export const PASSOS_GUIA: PassoGuia[] = [
  {
    k: "inicio",
    titulo: "Oi! Eu sou a Lebre",
    texto:
      "Vou te mostrar a Gestão em poucos passos. Em cada um eu abro a tela certa: você pode fazer agora ou seguir e voltar depois. O Início mostra o resumo do dia e o que precisa de você.",
  },
  {
    k: "identidade",
    titulo: "Coloque a sua logomarca",
    texto:
      "A logo aparece na conta do cliente, nos QR Codes e aqui no painel. Envie uma imagem quadrada e com fundo claro.",
    feito: (e) => e.temLogo,
  },
  {
    k: "config",
    titulo: "Confira os dados da casa",
    texto:
      "Nome, taxa de serviço e as formas de pagamento que o cliente vê na mesa. É o que aparece na conta de cada cliente.",
    pergunta: "Como mudo a taxa de serviço?",
  },
  {
    k: "cardapio",
    titulo: "Monte o cardápio",
    texto:
      "Cadastre pratos, preços e categorias. Dica: me mande uma foto ou PDF do cardápio que eu preencho para você conferir.",
    pergunta: "Quero importar meu cardápio",
    feito: (e) => e.pratos > 0,
  },
  {
    k: "qr",
    titulo: "Cadastre as mesas e imprima os QR Codes",
    texto:
      "Cada mesa tem um QR Code. O cliente aponta o celular, vê a conta, divide por itens e paga, sem baixar nada.",
    pergunta: "Cadastrar as mesas de 1 a 10",
    feito: (e) => e.mesas > 0,
  },
  {
    k: "equipe",
    titulo: "Convide a equipe",
    texto:
      "Chame gerente, caixa e garçons pelo e-mail. Cada função só vê o que precisa, e você ajusta os poderes de cada pessoa.",
    pergunta: "Cadastrar o garçom João",
    feito: (e) => e.pessoas > 1,
  },
  {
    k: "recebimentos",
    titulo: "Diga onde receber",
    texto: "Informe a conta que recebe os pagamentos feitos pelo celular na mesa.",
  },
  {
    k: "salao",
    titulo: "Acompanhe o salão",
    texto:
      "Cada mesa ao vivo: livre, ocupada, aguardando confirmação ou encerrada. Toque numa mesa para ver o que foi pedido e o que já foi pago.",
  },
  {
    k: "pdv",
    titulo: "Lance um pedido",
    texto:
      "Escolha a mesa, os itens e envie. A cozinha recebe na hora e o cliente já vê os itens na conta pelo celular.",
    pergunta: "Lança 2 chopp na mesa 1",
  },
  {
    k: "cozinha",
    titulo: "Cozinha e bar",
    texto:
      "Os pedidos chegam separados por setor. A equipe toca para marcar em preparo, pronto e entregue.",
  },
  {
    k: "caixa",
    titulo: "Abra e feche o caixa",
    texto:
      "Abra o caixa no começo do turno. Pagamentos em dinheiro ou maquininha aparecem aqui para confirmar. No fim do dia, feche com os números conferidos.",
  },
  {
    k: "comofunciona",
    titulo: "Pronto, você já sabe o básico",
    texto:
      "Ficou alguma dúvida? Em Como funciona tem tudo explicado com calma. E quando quiser, é só tocar em Conversar com a Lebre, no topo da tela.",
  },
];

/** Passos desta pessoa: só os das telas que ela pode abrir, na ordem do guia. */
export function passosPara(secoes: readonly string[]) {
  const pode = new Set(secoes);
  return PASSOS_GUIA.filter((p) => pode.has(p.k));
}

/** Chave do navegador que lembra que a pessoa já viu o guia neste restaurante. */
export const chaveGuia = (slug: string, quem: string) =>
  `tipe:guia-gestao:${slug}:${quem.toLowerCase()}`;
