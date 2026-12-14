import { createFileRoute } from "@tanstack/react-router";
import { BotaoPrincipal, FaixaCta, Secao, SitePage, Titulo } from "@/components/tipe/site/Site";
import { COMPANY } from "@/lib/tipe/legal";

const TITLE = "Quem somos · Equipe e empresa por trás da Tipe | Tipe";
const DESC =
  "A Tipe é uma empresa de tecnologia de Fortaleza que leva pagamento na mesa, pedidos e gestão para restaurantes. Conheça quem fundou e lidera a Tipe.";

const FUNDADOR = {
  nome: "Roberto Alencar",
  cargo: "Fundador",
  texto:
    "Fundou a Tipe em 2026 e lidera produto, tecnologia e relacionamento com restaurantes. É o responsável legal pela empresa e pelo tratamento de dados pessoais.",
};

export const Route = createFileRoute("/sobre")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:url", content: "https://tipe.digital/sobre" },
    ],
    links: [{ rel: "canonical", href: "https://tipe.digital/sobre" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "Tipe",
          legalName: COMPANY.legalName,
          url: "https://tipe.digital",
          email: COMPANY.email,
          foundingDate: "2026-10-06",
          taxID: COMPANY.cnpj,
          address: {
            "@type": "PostalAddress",
            addressLocality: "Fortaleza",
            addressRegion: "CE",
            addressCountry: "BR",
          },
          founder: { "@type": "Person", name: FUNDADOR.nome, jobTitle: FUNDADOR.cargo },
        }),
      },
    ],
  }),
  component: Sobre,
});

function Sobre() {
  return (
    <SitePage>
      <Secao className="-mt-16 !pt-32 sm:!pt-40">
        <div className="container-page max-w-4xl">
          <Titulo
            as="h1"
            rotulo="Quem somos"
            titulo="Tecnologia para o restaurante girar."
            texto="A Tipe nasceu em Fortaleza para tirar a espera da mesa: o cliente paga pelo QR Code, e o restaurante ganha pedidos, cozinha, equipe, reservas e gestão no mesmo sistema."
          />
        </div>
      </Secao>

      <Secao>
        <div className="container-page max-w-4xl">
          <h2 className="font-display text-3xl tracking-[-0.03em]">Liderança</h2>
          <article className="mt-6 rounded-3xl border border-border p-6 sm:p-8">
            <p className="font-display text-2xl tracking-[-0.02em]">{FUNDADOR.nome}</p>
            <p className="mt-1 text-brand-strong">{FUNDADOR.cargo}</p>
            <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">{FUNDADOR.texto}</p>
          </article>
        </div>
      </Secao>

      <Secao>
        <div className="container-page max-w-4xl">
          <h2 className="font-display text-3xl tracking-[-0.03em]">A empresa</h2>
          <dl className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-muted-foreground">Razão social</dt>
              <dd className="mt-1">{COMPANY.legalName}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">CNPJ</dt>
              <dd className="mt-1">{COMPANY.cnpj}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Sede</dt>
              <dd className="mt-1">{COMPANY.city}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Fundação</dt>
              <dd className="mt-1">Outubro de 2026</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Contato</dt>
              <dd className="mt-1">
                <a href={`mailto:${COMPANY.email}`} className="underline underline-offset-4">
                  {COMPANY.email}
                </a>
              </dd>
            </div>
          </dl>
          <div className="mt-10">
            <BotaoPrincipal />
          </div>
        </div>
      </Secao>

      <FaixaCta />
    </SitePage>
  );
}
