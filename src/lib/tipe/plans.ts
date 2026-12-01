// Mensalidades regulares verificadas no plan_catalog em 13/11/2026.
// Implantação: R$ 200 no Essencial e Profissional (13/11/2026). Desde 01/12/2026, grátis em todos
// os planos por tempo limitado (decisão do Roberto): setupPrice é o que se cobra, setupRegular o preço cheio.
// Descontos restritos não são oferta pública.
export const SETUP_PROMO = "Implantação grátis por tempo limitado";
export const SHOW_PLAN_PRICES = true;
export const PLANS = [
  {
    id: "essencial",
    name: "Essencial",
    price: 59,
    fullPrice: 79,
    maxTables: 10,
    setupPrice: 0,
    setupRegular: 200,
    idealPara: ["Lanchonetes", "Cafés", "Barracas de praia", "Açaí e sorveterias", "Quiosques"],
    features: [
      "Pagamento na mesa por QR Code",
      "Gorjeta extra para a equipe",
      "Painel em tempo real",
      "Lançamento TIPE incluso",
      "Tipe Order: cardápio e pedidos pelo celular",
      "Tipe Equipe: área do garçom e gorjetas",
      "Tipe Cozinha: pedidos por setor (KDS)",
    ],
  },
  {
    id: "profissional",
    name: "Profissional",
    price: 89,
    fullPrice: 119,
    maxTables: 20,
    setupPrice: 0,
    setupRegular: 200,
    popular: true,
    idealPara: [
      "Restaurantes",
      "Bares",
      "Pizzarias",
      "Hamburguerias",
      "Barracas de praia",
    ],
    features: [
      "Tudo do Essencial",
      "Integração via API TIPE",
      "Relatórios por garçom",
      "Material de mesa com QR Code (condições na proposta)",
    ],
  },
  {
    id: "premium",
    name: "Premium",
    price: 129,
    fullPrice: 179,
    maxTables: 40,
    setupPrice: 0,
    setupRegular: 0,
    idealPara: [
      "Restaurantes grandes",
      "Churrascarias",
      "Beach clubs",
      "Cervejarias",
      "Casas de show",
    ],
    features: ["Tudo do Profissional", "Controle de caixa", "Suporte prioritário"],
  },
] as const;
export const IDEAL_PERSONALIZADO = ["Redes e franquias", "Food halls", "Hotéis e resorts"];
/** "lanchonetes, cafés e barracas de praia": os primeiros tipos do plano, em frase. */
export const idealEmFrase = (tipos: readonly string[], n = 3) => {
  const t = tipos.slice(0, n).map((x) => x.toLowerCase());
  return t.length > 1 ? `${t.slice(0, -1).join(", ")} e ${t[t.length - 1]}` : (t[0] ?? "");
};
export type PlanId = (typeof PLANS)[number]["id"];
export const planById = (id: string) => PLANS.find((p) => p.id === id);
export const priceLabel = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2 });

export const PUBLIC_PRICING =
  "Essencial: R$ 79/mês, até 10 mesas; Profissional: R$ 119/mês, até 20 mesas; Premium: R$ 179/mês, até 40 mesas. Implantação grátis em todos os planos, por tempo limitado. Personalizado sob consulta. Todos os planos incluem Tipe Order, Tipe Equipe e Tipe Cozinha.";
