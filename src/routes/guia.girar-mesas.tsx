import { createFileRoute, Link } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { Secao, SitePage, Titulo } from "@/components/tipe/site/Site";
import { whatsappLink } from "@/lib/tipe/contact";

// Guia gratuito enviado na prospecção (WhatsApp D0): conteúdo útil antes de qualquer venda.
const TITLE = "5 jeitos de girar mais mesas no fim de semana sem contratar ninguém | Tipe";
const DESC =
  "Guia prático para restaurantes: o que fazer entre o pedido da conta e a mesa livre para atender mais clientes no sábado, com a mesma equipe.";
const URL = "https://tipe.digital/guia/girar-mesas";

const DICAS: { titulo: string; texto: string; faca: string }[] = [
  {
    titulo: "Meça o tempo da conta antes de mudar qualquer coisa",
    texto:
      "A maior parte do tempo perdido no fim do jantar fica entre \"a conta, por favor\" e a mesa livre. Quase ninguém mede isso, e por isso parece pouco.",
    faca:
      "No próximo sábado, anote em 10 mesas a hora em que pediram a conta e a hora em que levantaram. A média é o seu ponto de partida.",
  },
  {
    titulo: "Leve a conta antes de pedirem",
    texto:
      "Quando o café ou a sobremesa chegam, a mesa já decidiu que está terminando. Esperar o cliente chamar o garçom costuma custar alguns minutos por mesa.",
    faca:
      "Combine com a equipe: café na mesa, pré-conta junto, sem pressa e sem empurrar. O cliente paga quando quiser, mas não precisa esperar por ela.",
  },
  {
    titulo: "Resolva a divisão da conta na hora",
    texto:
      "Mesa de amigos que divide por consumo é onde a maquininha mais demora: vários cartões, contas de cabeça, refazer o valor.",
    faca:
      "Deixe a pré-conta já separada por pessoa quando a mesa avisar que vai dividir, ou permita que cada um pague os próprios itens.",
  },
  {
    titulo: "Deixe a mesa pagar sozinha",
    texto:
      "Com um QR Code na mesa, o cliente vê a conta, escolhe os itens dele e paga por Pix, Apple Pay ou Google Pay. O garçom deixa de ir e voltar com a maquininha e fica livre para atender.",
    faca:
      "Teste em 2 ou 3 mesas primeiro. Se quiser ver como fica no celular do cliente, o simulador da Tipe mostra em 1 minuto.",
  },
  {
    titulo: "Prepare a virada da mesa antes de ela vagar",
    texto:
      "Mesa paga ainda não é mesa pronta. Talher, guardanapo e cardápio buscados só depois que o cliente sai somam mais alguns minutos.",
    faca:
      "Monte um kit de reposição por praça e combine quem vira cada mesa. Com fila na porta, a meta é sentar o próximo cliente em até 3 minutos.",
  },
];

export const Route = createFileRoute("/guia/girar-mesas")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:url", content: URL },
    ],
    links: [{ rel: "canonical", href: URL }],
  }),
  component: Guia,
});

function Guia() {
  return (
    <SitePage>
      <Secao className="-mt-16 !pt-32 sm:!pt-40">
        <div className="container-page max-w-3xl">
          <Titulo
            as="h1"
            rotulo="Guia gratuito para restaurantes"
            titulo="5 jeitos de girar mais mesas no fim de semana sem contratar ninguém"
            texto="Ideias simples para o fim do jantar, que é onde a mesa mais fica parada. Leitura de 3 minutos."
          />
          <ol className="mt-10 space-y-6">
            {DICAS.map((d, i) => (
              <li key={d.titulo} className="rounded-2xl border border-border bg-background p-6">
                <p className="text-sm font-semibold text-muted-foreground">{i + 1} de {DICAS.length}</p>
                <h2 className="mt-1 text-xl font-semibold tracking-tight">{d.titulo}</h2>
                <p className="mt-3 leading-relaxed text-muted-foreground">{d.texto}</p>
                <p className="mt-3 leading-relaxed">
                  <strong>Faça assim: </strong>
                  {d.faca}
                </p>
              </li>
            ))}
          </ol>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/simulador"
              className="inline-flex h-12 items-center justify-center rounded-full bg-foreground px-6 font-medium text-background"
            >
              Ver o simulador da conta na mesa
            </Link>
            <a
              href={whatsappLink("Olá! Li o guia de girar mais mesas e quero conversar sobre o meu restaurante.")}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-border px-6 font-medium"
            >
              <MessageCircle className="h-4 w-4" aria-hidden />
              Falar com a Tipe no WhatsApp
            </a>
          </div>
        </div>
      </Secao>
    </SitePage>
  );
}
