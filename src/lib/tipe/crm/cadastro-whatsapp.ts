// Cadastro do restaurante pelo WhatsApp comercial: regras puras (sem banco nem rede).
//
// Fluxo (pensado para não cansar quem está com pressa):
// 1. A pessoa diz que quer aderir; a Lebre manda o formulário nativo do WhatsApp (WhatsApp Flow)
//    com 4 campos: CNPJ, nome, e-mail e mesas. O plano sai do número de mesas, como no /cadastro.
// 2. Na volta, o servidor busca razão social e endereço pelo CNPJ (BrasilAPI, grátis) e pergunta
//    com botões: "Está certo ✅" ou "Preciso corrigir ❌".
// 3. "Está certo" manda o link do /cadastro já preenchido: falta só aceitar os termos e pagar o Pix.
//    "Preciso corrigir" reabre o formulário preenchido, com o campo de endereço à mostra.
//
// O formulário é estático (sem endpoint de dados), então não precisa de chave de criptografia na
// Meta: basta publicar o JSON de FLOW_CADASTRO no WhatsApp Manager e informar o ID do Flow.
import { cnpjValido, mascaraCnpj, soDigitos } from "../cnpj";
import { PLANS, type PlanId } from "../plans";

export const TELA_CADASTRO = "CADASTRO";
export const BOTAO_CERTO = "cadastro_certo";
export const BOTAO_CORRIGIR = "cadastro_corrigir";
export const VALIDADE_DIAS = 7;

/** JSON do Flow para colar no WhatsApp Manager (Ferramentas da conta › Flows › Criar). */
export const FLOW_CADASTRO = {
  version: "7.1",
  screens: [
    {
      id: TELA_CADASTRO,
      title: "Aderir à Tipe",
      terminal: true,
      success: true,
      data: {
        cnpj: { type: "string", __example__: "" },
        nome: { type: "string", __example__: "" },
        email: { type: "string", __example__: "" },
        mesas: { type: "string", __example__: "" },
        corrigir: { type: "boolean", __example__: false },
      },
      layout: {
        type: "SingleColumnLayout",
        children: [
          {
            type: "TextBody",
            text: "Leva menos de 1 minuto. O endereço a gente busca pelo CNPJ.",
          },
          {
            type: "TextInput",
            name: "cnpj",
            label: "CNPJ do restaurante",
            "input-type": "number",
            required: true,
            "min-chars": 14,
            "max-chars": 14,
            "helper-text": "Só os números",
            "init-value": "${data.cnpj}",
          },
          {
            type: "TextInput",
            name: "nome",
            label: "Seu nome",
            "input-type": "text",
            required: true,
            "init-value": "${data.nome}",
          },
          {
            type: "TextInput",
            name: "email",
            label: "Seu e-mail",
            "input-type": "email",
            required: true,
            "init-value": "${data.email}",
          },
          {
            type: "TextInput",
            name: "mesas",
            label: "Quantas mesas tem o salão?",
            "input-type": "number",
            required: true,
            "max-chars": 3,
            "init-value": "${data.mesas}",
          },
          {
            type: "TextInput",
            name: "endereco",
            label: "Endereço do restaurante",
            "input-type": "text",
            required: false,
            visible: "${data.corrigir}",
            "helper-text": "Só se for diferente do endereço do CNPJ",
          },
          {
            type: "Footer",
            label: "Continuar",
            "on-click-action": {
              name: "complete",
              payload: {
                cnpj: "${form.cnpj}",
                nome: "${form.nome}",
                email: "${form.email}",
                mesas: "${form.mesas}",
                endereco: "${form.endereco}",
              },
            },
          },
        ],
      },
    },
  ],
} as const;

/** O que a pessoa digitou no formulário, já conferido. */
export type Respostas = {
  cnpj: string;
  nome: string;
  email: string;
  mesas: number;
  endereco?: string | undefined;
};

/** Dados públicos da empresa (Receita Federal, via BrasilAPI). */
export type Empresa = {
  razao: string;
  fantasia?: string | undefined;
  endereco?: string | undefined;
  bairro?: string | undefined;
  cidade?: string | undefined;
  uf?: string | undefined;
  cep?: string | undefined;
  ativa: boolean;
};

export type Cadastro = Respostas & {
  plano: PlanId;
  empresa?: Empresa | undefined;
  status: "formulario" | "confirmar" | "confirmado";
  criadoEm: string;
};

const PEDE_CADASTRO = [
  /\b(quero|queria|gostaria de|vamos|bora|posso|como (eu )?(fa[cç]o para|posso))\b.{0,40}\b(contratar|aderir|assinar|cadastrar|fechar|come[cç]ar a usar|entrar na tipe)/i,
  /\b(aderir|ades[aã]o|cadastr(o|ar) (do|o|meu|nosso)? ?restaurante|assinar a tipe|contratar a tipe)\b/i,
  /\bcomo (eu )?(contrato|assino|me cadastro|fa[cç]o o cadastro)\b/i,
];

/** A pessoa quer se cadastrar agora? (então a Lebre manda o formulário) */
export function pedeCadastro(texto: string): boolean {
  const t = texto.trim();
  if (t.length > 400) return false;
  return PEDE_CADASTRO.some((r) => r.test(t));
}

const limpo = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Confere a resposta do formulário. Nunca confia no que veio do celular. */
export function lerRespostas(
  dados: Record<string, unknown>,
): { ok: true; respostas: Respostas } | { ok: false; erro: string } {
  const cnpj = soDigitos(limpo(dados["cnpj"], 30));
  if (!cnpjValido(cnpj)) return { ok: false, erro: "cnpj" };
  const nome = limpo(dados["nome"], 80);
  if (nome.length < 2) return { ok: false, erro: "nome" };
  const email = limpo(dados["email"], 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, erro: "email" };
  const mesas = Number(soDigitos(limpo(dados["mesas"], 6)));
  if (!Number.isInteger(mesas) || mesas < 1 || mesas > 500) return { ok: false, erro: "mesas" };
  const endereco = limpo(dados["endereco"], 160);
  return {
    ok: true,
    respostas: { cnpj, nome, email, mesas, ...(endereco.length >= 8 ? { endereco } : {}) },
  };
}

/** Mesmo critério do /cadastro: o menor plano que comporta o salão. */
export const planoDasMesas = (n: number): PlanId =>
  (PLANS.find((p) => n <= p.maxTables) ?? PLANS[PLANS.length - 1]!).id;

const titulo = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s/(-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/\b(D[aeo]s?|E|Em|Na|No)\b/g, (m) => m.toLowerCase())
    .replace(/^(\p{L})/u, (m) => m.toUpperCase());

/** Converte a resposta da BrasilAPI (/api/cnpj/v1/{cnpj}) no que interessa. */
export function lerEmpresa(j: Record<string, unknown>): Empresa | null {
  const razao = limpo(j["razao_social"], 160);
  if (!razao) return null;
  const tipo = limpo(j["descricao_tipo_de_logradouro"], 30);
  const rua = limpo(j["logradouro"], 120);
  const numero = limpo(j["numero"], 20);
  const compl = limpo(j["complemento"], 60);
  const ruaCompleta = rua
    ? titulo(
        [tipo && !rua.toUpperCase().startsWith(tipo.toUpperCase()) ? tipo : "", rua]
          .filter(Boolean)
          .join(" "),
      )
    : "";
  const fantasia = limpo(j["nome_fantasia"], 120);
  const bairro = limpo(j["bairro"], 80);
  const cidade = limpo(j["municipio"], 80);
  const uf = limpo(j["uf"], 2).toUpperCase();
  const cep = soDigitos(limpo(String(j["cep"] ?? ""), 12));
  const situacao = limpo(j["descricao_situacao_cadastral"], 30).toUpperCase();
  return {
    razao: titulo(razao),
    ...(fantasia ? { fantasia: titulo(fantasia) } : {}),
    ...(ruaCompleta
      ? {
          endereco: [
            ruaCompleta,
            numero && numero !== "S/N" ? numero : "s/n",
            compl ? titulo(compl) : "",
          ]
            .filter(Boolean)
            .join(", "),
        }
      : {}),
    ...(bairro ? { bairro: titulo(bairro) } : {}),
    ...(cidade ? { cidade: titulo(cidade) } : {}),
    ...(uf ? { uf } : {}),
    ...(cep.length === 8 ? { cep } : {}),
    ativa: !situacao || situacao === "ATIVA",
  };
}

/** Nome do restaurante: o fantasia quando existe, senão a razão social. */
export const nomeRestaurante = (c: Pick<Cadastro, "empresa" | "nome">) =>
  c.empresa?.fantasia || c.empresa?.razao || c.nome;

/** Endereço numa linha só, como o /cadastro espera (mínimo de 8 caracteres). */
export function enderecoCompleto(c: Pick<Cadastro, "empresa" | "endereco">): string {
  if (c.endereco) return c.endereco;
  const e = c.empresa;
  if (!e?.endereco) return "";
  const cep = e.cep ? `CEP ${e.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")}` : "";
  return [e.endereco, e.bairro, [e.cidade, e.uf].filter(Boolean).join(" - "), cep]
    .filter(Boolean)
    .join(", ")
    .slice(0, 160);
}

/** Texto da confirmação, no estilo do print da Vivo: rótulo em negrito e um dado por linha. */
export function textoConfirmacao(c: Cadastro): string {
  const plano = PLANS.find((p) => p.id === c.plano)!;
  const e = c.empresa;
  const linhas = [
    "Confere se está tudo certo:",
    "",
    `*Restaurante:* ${nomeRestaurante(c)}`,
    ...(e?.razao && e.razao !== nomeRestaurante(c) ? [`*Razão social:* ${e.razao}`] : []),
    `*CNPJ:* ${mascaraCnpj(c.cnpj)}`,
  ];
  if (c.endereco) linhas.push(`*Endereço:* ${c.endereco}`);
  else if (e?.endereco) {
    linhas.push(`*Endereço:* ${e.endereco}`);
    if (e.bairro) linhas.push(`*Bairro:* ${e.bairro}`);
    if (e.cidade) linhas.push(`*Cidade-UF:* ${e.cidade}${e.uf ? ` - ${e.uf}` : ""}`);
    if (e.cep) linhas.push(`*CEP:* ${e.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")}`);
  } else linhas.push("*Endereço:* você confirma no próximo passo");
  linhas.push(
    `*Responsável:* ${c.nome}`,
    `*E-mail:* ${c.email}`,
    `*Mesas:* ${c.mesas} (plano ${plano.name}, R$ ${plano.fullPrice}/mês)`,
  );
  if (e && !e.ativa)
    linhas.push(
      "",
      "Atenção: esse CNPJ não aparece como ativo na Receita. Se for outro, toque em corrigir.",
    );
  return linhas.join("\n");
}

/** Mensagem interativa que abre o formulário (Graph API: type "flow"). */
export function mensagemFormulario(o: {
  flowId: string;
  token: string;
  texto: string;
  inicial?: Partial<Respostas> | undefined;
  corrigir?: boolean | undefined;
  rascunho?: boolean | undefined;
}) {
  return {
    type: "flow",
    body: { text: o.texto },
    footer: { text: "Leva menos de 1 minuto" },
    action: {
      name: "flow",
      parameters: {
        flow_message_version: "3",
        flow_token: o.token,
        flow_id: o.flowId,
        flow_cta: "Preencher cadastro",
        flow_action: "navigate",
        ...(o.rascunho ? { mode: "draft" } : {}),
        flow_action_payload: {
          screen: TELA_CADASTRO,
          data: {
            cnpj: o.inicial?.cnpj ?? "",
            nome: o.inicial?.nome ?? "",
            email: o.inicial?.email ?? "",
            mesas: o.inicial?.mesas ? String(o.inicial.mesas) : "",
            corrigir: Boolean(o.corrigir),
          },
        },
      },
    },
  };
}

/** Pergunta com os dois botões de resposta rápida (títulos até 20 caracteres). */
export function mensagemConfirmacao(texto: string) {
  return {
    type: "button",
    body: { text: texto.slice(0, 1024) },
    action: {
      buttons: [
        { type: "reply", reply: { id: BOTAO_CERTO, title: "Está certo ✅" } },
        { type: "reply", reply: { id: BOTAO_CORRIGIR, title: "Preciso corrigir ❌" } },
      ],
    },
  };
}

export const TEXTO_ABRIR =
  "Perfeito! Agora preciso de alguns dados para seguirmos com o cadastro do seu restaurante.";
export const TEXTO_CORRIGIR = "Sem problema. Toque abaixo, ajuste o que precisar e envie de novo.";
export const ERRO_CAMPO: Record<string, string> = {
  cnpj: "Esse CNPJ não confere. Toque abaixo e confira os números, por favor.",
  nome: "Faltou o seu nome. Toque abaixo para completar.",
  email: "O e-mail parece incompleto. Toque abaixo para conferir.",
  mesas: "Confere o número de mesas, por favor (de 1 a 500).",
  naoEncontrado:
    "Não encontrei esse CNPJ na Receita. Toque abaixo e confira os números, por favor.",
};

export const linkCadastro = (token: string, base = "https://tipe.digital") =>
  `${base}/cadastro?wa=${token}`;

export function textoLink(c: Cadastro, link: string): string {
  return [
    `Tudo certo, ${c.nome.split(" ")[0]}! Deixei o cadastro do ${nomeRestaurante(c)} pronto para você.`,
    "",
    `Falta só aceitar os termos e pagar a primeira mensalidade no Pix. A implantação está grátis por tempo limitado.`,
    "",
    link,
  ].join("\n");
}

/** O token do formulário vale 7 dias. */
export function cadastroValido(
  c: Pick<Cadastro, "criadoEm"> | null | undefined,
  agora = new Date(),
) {
  if (!c?.criadoEm) return false;
  return agora.getTime() - new Date(c.criadoEm).getTime() < VALIDADE_DIAS * 86_400_000;
}

/** Token de uso no Flow e no link (128 bits, hexadecimal). */
export function novoToken() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}
