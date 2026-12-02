import { useState } from "react";
import {
  ArrowRight,
  Banknote,
  ClipboardList,
  MessageSquare,
  Moon,
  Smartphone,
  Sparkles,
  Sun,
  Utensils,
  Brain,
  ChefHat,
  ImageIcon,
  PencilLine,
  PlusCircle,
  QrCode,
  ShieldCheck,
  UsersRound,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { AJUDA } from "@/content/ajuda";
import { openLebre } from "@/lib/tipe/mascot-preference";
import { cn } from "@/lib/utils";

const PASSOS = [
  {
    k: "cardapio",
    i: ImageIcon,
    t: "Monte o cardápio",
    d: "Cadastre pratos, preços e categorias. Use o Banco de imagens para dar uma foto a cada prato.",
    b: "Abrir cardápio",
  },
  {
    k: "qr",
    i: QrCode,
    t: "Imprima os QR Codes das mesas",
    d: "Cada mesa tem um QR Code. O cliente aponta o celular e acompanha a conta sem baixar nada.",
    b: "Ver mesas e QR",
  },
  {
    k: "equipe",
    i: UsersRound,
    t: "Convide a equipe",
    d: "Dê a cada pessoa a função certa: gerente, caixa ou garçom. Cada função só vê o que precisa.",
    b: "Abrir equipe",
  },
  {
    k: "pdv",
    i: ChefHat,
    t: "Lance pedidos e acompanhe a cozinha",
    d: "O garçom lança na mesa, a cozinha recebe por setor e o cliente vê os itens na hora no celular.",
    b: "Lançar pedido",
  },
  {
    k: "caixa",
    i: Wallet,
    t: "Receba e feche o caixa",
    d: "O cliente divide por itens e paga. Você confirma o que for no balcão e fecha o dia com os números conferidos.",
    b: "Abrir caixa",
  },
] as const;

/** O que a Lebre faz no painel. Cada exemplo abre a Lebre já com a frase escrita. */
const HABILIDADES = [
  {
    k: "incluir",
    i: PlusCircle,
    t: "Incluir",
    d: "Abre mesas, lança pedidos e cadastra mesas e garçons. Você fala do seu jeito e ela prepara tudo.",
    ex: [
      "Abrir a mesa 5",
      "Lança 2 chopp e 1 picanha na mesa 4",
      "Cadastrar a mesa 12",
      "Cadastrar o garçom João",
    ],
  },
  {
    k: "modificar",
    i: PencilLine,
    t: "Modificar",
    d: "Muda preços, pausa o que acabou, volta itens ao cardápio, ativa ou desativa o QR de uma mesa e fecha contas.",
    ex: [
      "Muda o preço da picanha para 89,90",
      "Acabou o chopp",
      "Voltar a caipirinha ao cardápio",
      "Fechar e liberar a mesa 3",
    ],
  },
  {
    k: "aprender",
    i: Brain,
    t: "Aprender",
    d: "Guarda o jeito da casa e o seu: apelidos de pratos, mesas da varanda, como você gosta das respostas. Lembra nas próximas conversas.",
    ex: [
      "Lembre que a mesa 10 é da varanda",
      "Lembre de mim que prefiro respostas curtas",
      "O que você lembra?",
      "Esqueça que a mesa 10 é da varanda",
    ],
  },
] as const;

function HabilidadesLebre() {
  return (
    <section className="space-y-4" aria-labelledby="habilidades-lebre">
      <div className="space-y-1">
        <h2 id="habilidades-lebre" className="font-display text-xl font-semibold">
          O que a Lebre faz por você
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Escreva ou fale com a Lebre pelo botão Conversar com a Lebre, no topo da tela. Toque num
          exemplo para ela abrir com a frase pronta.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {HABILIDADES.map((h) => (
          <div key={h.k} className="surface-card flex min-w-0 flex-col gap-3 p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong">
                <h.i className="size-5" aria-hidden />
              </span>
              <h3 className="font-display text-lg font-semibold">{h.t}</h3>
            </div>
            <p className="text-sm text-muted-foreground">{h.d}</p>
            <ul className="flex flex-wrap gap-2">
              {h.ex.map((e) => (
                <li key={e}>
                  <button
                    type="button"
                    onClick={() => openLebre(e)}
                    className="rounded-full border border-border px-3 py-1.5 text-left text-sm hover:border-primary hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    “{e}”
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-4 text-sm">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand-strong" aria-hidden />
        <div className="space-y-1">
          <p>
            <strong className="font-semibold">Nada muda sem você confirmar.</strong> A Lebre mostra
            um cartão com o que vai fazer e só executa depois do seu toque. Garçom e caixa abrem
            mesas e lançam pedidos; preços, cadastros e cardápio ficam com o dono.
          </p>
          <p className="text-muted-foreground">
            Ela nunca guarda CPF, cartão, senha, telefone, e-mail, endereço, saúde ou salário, nem
            chaves de integração. Para tirar algo da memória, diga “esqueça...”.
          </p>
        </div>
      </div>
    </section>
  );
}

/** O caminho de uma mesa, do QR Code à mesa livre. */
const CAMINHO = [
  {
    i: Smartphone,
    t: "O cliente senta",
    d: "Aponta a câmera para o QR Code da mesa e vê a conta no celular, sem baixar nada.",
  },
  {
    i: ClipboardList,
    t: "O garçom lança",
    d: "Os itens entram na mesa pelo Lançar pedido (ou pelo seu sistema, se integrado).",
  },
  {
    i: ChefHat,
    t: "A cozinha prepara",
    d: "Cada setor recebe só o que é dele e avisa quando está pronto.",
  },
  {
    i: Banknote,
    t: "O cliente paga",
    d: "Divide por itens e paga pelo celular, ou paga no caixa em dinheiro ou maquininha.",
  },
  {
    i: Wallet,
    t: "O caixa confere",
    d: "Confirma o que foi pago no balcão. Mesa paga fica livre para o próximo cliente.",
  },
] as const;

type Papel = "owner" | "manager" | "cashier" | "waiter";
const FUNCOES: { k: Papel; t: string; d: string; faz: string[] }[] = [
  {
    k: "owner",
    t: "Dono",
    d: "Vê e configura tudo.",
    faz: [
      "Monta o cardápio, as mesas e os QR Codes",
      "Convida a equipe e escolhe o que cada pessoa pode fazer",
      "Define taxa de serviço, formas de pagamento e conta de recebimento",
      "Acompanha relatórios, avaliações e assinatura",
    ],
  },
  {
    k: "manager",
    t: "Gerente",
    d: "Cuida da operação do dia.",
    faz: [
      "Acompanha o salão e a cozinha",
      "Lança pedidos e confere o caixa",
      "Vê os relatórios de vendas",
    ],
  },
  {
    k: "cashier",
    t: "Caixa",
    d: "Cuida do dinheiro.",
    faz: [
      "Abre e fecha o caixa",
      "Confirma pagamentos em dinheiro e maquininha",
      "Faz vendas no balcão",
    ],
  },
  {
    k: "waiter",
    t: "Garçom",
    d: "Atende as mesas.",
    faz: [
      "Vê as mesas e lança os pedidos",
      "Acompanha as próprias gorjetas e avaliações",
      "Não mexe no caixa nem em preços",
    ],
  },
];

const DIA = [
  {
    i: Sun,
    t: "Ao abrir",
    d: "Abra o caixa com o valor em dinheiro da gaveta e confira se o cardápio está com tudo disponível.",
  },
  {
    i: Utensils,
    t: "Durante o serviço",
    d: "Acompanhe o Salão, lance os pedidos e confirme no Caixa o que for pago no balcão. Os avisos aparecem no botão da Lebre.",
  },
  {
    i: Moon,
    t: "Ao fechar",
    d: "Confira se não há mesa aberta nem pagamento a confirmar e feche o caixa. Os números do dia ficam em Relatórios.",
  },
] as const;

const DUVIDAS_PAINEL = [
  {
    p: "Um item acabou. Como tiro do cardápio?",
    r: "Em Cardápio, desligue a disponibilidade do item. Ou diga à Lebre: “acabou o chopp”. Ele volta quando você ligar de novo.",
  },
  {
    p: "Lancei um item errado na mesa.",
    r: "Abra a mesa no Salão e toque no sinal de menos ao lado do item para estornar uma unidade, informando o motivo. Só caixa, gerente ou dono fazem isso, e o item precisa ainda não estar pago.",
  },
  {
    p: "O cliente pagou em dinheiro. O que faço?",
    r: "O pagamento aparece em Caixa como “aguardando”. Confira o valor recebido e toque em Confirmar recebimento.",
  },
];

/** Passo a passo do Tipe Gestão, explicado com calma, com atalho para cada tela. */
export function ComoFuncionaGestao({
  ir,
  onGuia,
  papel = "owner",
}: {
  ir: (k: string) => void;
  onGuia?: () => void;
  papel?: Papel;
}) {
  const [funcao, setFuncao] = useState<Papel>(papel);
  const f = FUNCOES.find((x) => x.k === funcao)!;
  const duvidas = [
    ...DUVIDAS_PAINEL,
    ...AJUDA.filter((a) => a.id === "restaurante" || a.id === "pagamento").flatMap(
      (a) => a.perguntas,
    ),
  ].filter((q) => q.p !== "Como começo a usar a Tipe?");
  return (
    <div className="space-y-10">
      <section className="surface-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0 space-y-1">
          <h2 className="font-display text-xl font-semibold">Comece pelo guia da Lebre</h2>
          <p className="max-w-xl text-sm text-muted-foreground">
            Ela abre cada tela, explica o que fazer e mostra o que já está pronto. Leva poucos
            minutos e você pode sair quando quiser.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {onGuia && (
            <Button onClick={onGuia}>
              <Sparkles /> Começar o guia
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => openLebre("Como funciona a Tipe no meu restaurante?")}
          >
            <MessageSquare /> Perguntar à Lebre
          </Button>
        </div>
      </section>

      <section className="space-y-4" aria-labelledby="caminho-mesa">
        <div className="space-y-1">
          <h2 id="caminho-mesa" className="font-display text-xl font-semibold">
            O caminho de uma mesa
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Tudo na Tipe gira em torno da mesa. Entendendo esses cinco momentos, você entende o
            painel inteiro.
          </p>
        </div>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {CAMINHO.map((c, n) => (
            <li key={c.t} className="surface-card relative flex min-w-0 flex-col gap-2 p-4">
              <span className="flex items-center gap-2">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground">
                  {n + 1}
                </span>
                <c.i className="size-4 text-brand-strong" aria-hidden />
              </span>
              <h3 className="font-semibold leading-snug">{c.t}</h3>
              <p className="text-sm text-muted-foreground">{c.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="space-y-4" aria-labelledby="para-comecar">
        <div className="space-y-1">
          <h2 id="para-comecar" className="font-display text-xl font-semibold">
            Para começar a usar
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Faça uma vez, na ordem. Toque em cada passo para ir direto à tela.
          </p>
        </div>
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {PASSOS.map((p, n) => (
            <li key={p.k} className="surface-card flex min-w-0 flex-col gap-3 p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong">
                  <p.i className="size-5" aria-hidden />
                </span>
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Passo {n + 1}
                </span>
              </div>
              <h3 className="font-display text-lg font-semibold leading-snug">{p.t}</h3>
              <p className="flex-1 text-sm text-muted-foreground">{p.d}</p>
              <Button variant="outline" size="sm" className="w-fit" onClick={() => ir(p.k)}>
                {p.b}
                <ArrowRight className="ml-1.5 size-4" />
              </Button>
            </li>
          ))}
        </ol>
      </section>

      <section className="space-y-4" aria-labelledby="funcoes">
        <div className="space-y-1">
          <h2 id="funcoes" className="font-display text-xl font-semibold">
            O que cada pessoa da equipe faz
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Cada função vê só o que precisa. O dono ainda pode ligar ou desligar poderes de cada
            pessoa em Equipe e garçons.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Funções">
          {FUNCOES.map((x) => (
            <button
              key={x.k}
              type="button"
              role="tab"
              aria-selected={funcao === x.k}
              onClick={() => setFuncao(x.k)}
              className={cn(
                "h-9 rounded-full px-4 text-sm font-medium ring-1 ring-border transition-colors hover:bg-muted",
                funcao === x.k &&
                  "bg-secondary text-secondary-foreground ring-secondary hover:bg-secondary",
              )}
            >
              {x.t}
              {x.k === papel && <span className="ml-1.5 text-xs opacity-70">(você)</span>}
            </button>
          ))}
        </div>
        <div className="surface-card p-5" role="tabpanel">
          <p className="font-semibold">
            {f.t}: <span className="font-normal text-muted-foreground">{f.d}</span>
          </p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {f.faz.map((t) => (
              <li key={t} className="flex gap-2 text-sm">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="space-y-4" aria-labelledby="dia">
        <h2 id="dia" className="font-display text-xl font-semibold">
          Um dia de trabalho
        </h2>
        <ol className="grid gap-3 md:grid-cols-3">
          {DIA.map((x) => (
            <li key={x.t} className="surface-card flex gap-3 p-4 sm:p-5">
              <x.i className="mt-0.5 size-5 shrink-0 text-brand-strong" aria-hidden />
              <div>
                <h3 className="font-semibold">{x.t}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{x.d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <HabilidadesLebre />

      <section className="space-y-3" aria-labelledby="duvidas">
        <h2 id="duvidas" className="font-display text-xl font-semibold">
          Dúvidas comuns
        </h2>
        <Accordion type="single" collapsible className="surface-card px-4 sm:px-5">
          {duvidas.map((q) => (
            <AccordionItem key={q.p} value={q.p}>
              <AccordionTrigger className="text-left">{q.p}</AccordionTrigger>
              <AccordionContent className="text-muted-foreground">{q.r}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
        <p className="text-sm text-muted-foreground">
          Não achou? Toque em{" "}
          <button
            type="button"
            className="font-medium text-foreground underline underline-offset-4"
            onClick={() => openLebre()}
          >
            Conversar com a Lebre
          </button>{" "}
          e pergunte do seu jeito.
        </p>
      </section>
    </div>
  );
}
