import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { MailCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { TipeLogo } from "@/components/tipe/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SenhaForteInput } from "@/components/tipe/SenhaForte";
import { avaliarSenha, mensagemErroSenha, SENHA_MAX, SENHA_MIN } from "@/lib/tipe/senha";
import { PLANS, type PlanId } from "@/lib/tipe/plans";
import { signupRestaurant } from "@/lib/tipe/subscription.functions";
import { recordLegalAcceptance } from "@/lib/tipe/legal.functions";
import { Checkbox } from "@/components/ui/checkbox";
import { MSG_CAPTCHA_FALHOU, ehErroCaptcha, useTurnstile } from "@/components/tipe/Turnstile";
import { SalaoMesas } from "@/components/tipe/contratacao/SalaoMesas";
import { PagamentoPlano } from "@/components/tipe/contratacao/PagamentoPlano";

export const Route = createFileRoute("/cadastro")({
  ssr: false,
  validateSearch: z.object({
    plano: z.enum(["essencial", "profissional", "premium"]).optional().catch(undefined),
    // Dono que já tem restaurante e quer pagar o plano agora.
    pagar: z
      .string()
      .regex(/^[a-z0-9-]{2,64}$/)
      .optional()
      .catch(undefined),
  }),
  head: () => ({
    meta: [
      { title: "Contrate a Tipe para o seu restaurante | Tipe" },
      {
        name: "description",
        content:
          "Escolha o plano pelo número de mesas, pague com Pix e comece a receber pelas mesas hoje.",
      },
      { property: "og:title", content: "Contrate a Tipe para o seu restaurante" },
      {
        property: "og:description",
        content: "Planos mensais pelo número de mesas, sem fidelidade. Pagamento na hora com Pix.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Cadastro,
});

const PENDING = "tipe:cadastro-pendente";
type Dados = {
  displayName: string;
  name: string;
  slug: string;
  cnpj: string;
  address: string;
  phone: string;
  tables: number;
  plan: PlanId;
};

function cnpjValido(v: string) {
  const c = v.replace(/\D/g, "");
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const dv = (base: string) => {
    const pesos =
      base.length === 12
        ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const r = base.split("").reduce((s, n, i) => s + Number(n) * pesos[i]!, 0) % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(c.slice(0, 12)) === Number(c[12]) && dv(c.slice(0, 13)) === Number(c[13]);
}
const mascaraCnpj = (v: string) =>
  v
    .replace(/\D/g, "")
    .slice(0, 14)
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");

function Cadastro() {
  const { plano, pagar } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const signup = useServerFn(signupRestaurant);
  const aceitar = useServerFn(recordLegalAcceptance);
  const [aceite, setAceite] = useState(false);
  const [logado, setLogado] = useState<boolean | null>(null);
  const [f, setF] = useState<Dados>({
    displayName: "",
    name: "",
    slug: "",
    cnpj: "",
    address: "",
    phone: "",
    tables: plano === "premium" ? 30 : plano === "profissional" ? 15 : 8,
    plan: plano ?? "essencial",
  });
  const [slugEditado, setSlugEditado] = useState(false);
  const slugDe = (nome: string) =>
    nome
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "")
      .slice(0, 40);
  const [conta, setConta] = useState({ email: "", senha: "", senha2: "" });
  const [aguardandoEmail, setAguardandoEmail] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const captcha = useTurnstile();
  const tentou = useRef(false);
  const [pagamento, setPagamento] = useState<{ slug: string; plan: PlanId } | null>(
    pagar ? { slug: pagar, plan: plano ?? "essencial" } : null,
  );
  const abrirPainel = async (slug: string) => {
    await qc.invalidateQueries({ queryKey: ["access"] });
    navigate({ to: "/$restaurante", params: { restaurante: slug } });
  };
  // A régua de mesas escolhe o menor plano que comporta o salão.
  const planoDasMesas = (n: number): PlanId => (PLANS.find((p) => n <= p.maxTables) ?? PLANS[2]).id;
  const plan = PLANS.find((p) => p.id === f.plan) ?? PLANS[0];
  const mudarMesas = (n: number) => setF((v) => ({ ...v, tables: n, plan: planoDasMesas(n) }));

  async function criarRestaurante(d: Dados) {
    await aceitar({ data: { documents: ["partner_terms", "privacy_policy"] } });
    const r = await signup({ data: { ...d, cnpj: d.cnpj.replace(/\D/g, "") } });
    localStorage.removeItem(PENDING);
    toast.success("Restaurante cadastrado. Falta só o pagamento.");
    setPagamento({ slug: r.slug, plan: d.plan });
    requestAnimationFrame(() =>
      document.getElementById("pagamento")?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }

  // Ao voltar do link de confirmação do e-mail, conclui o cadastro salvo neste aparelho.
  useEffect(() => {
    const salvo = localStorage.getItem(PENDING);
    if (salvo)
      try {
        setF(JSON.parse(salvo) as Dados);
      } catch {
        /* ignora */
      }
    const verificar = async (temSessao: boolean) => {
      setLogado(temSessao);
      const p = localStorage.getItem(PENDING);
      if (temSessao && p && !tentou.current) {
        tentou.current = true;
        setEnviando(true);
        try {
          await criarRestaurante(JSON.parse(p) as Dados);
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setEnviando(false);
        }
      }
    };
    supabase.auth.getSession().then(({ data }) => verificar(!!data.session));
    const { data } = supabase.auth.onAuthStateChange((ev, s) => {
      if (ev === "SIGNED_IN") void verificar(!!s);
    });
    return () => data.subscription.unsubscribe();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!aceite)
      return void toast.error(
        "Aceite os Termos para Parceiros e a Política de Privacidade para continuar.",
      );
    if (!cnpjValido(f.cnpj)) return void toast.error("CNPJ inválido. Confira os números.");
    setEnviando(true);
    try {
      if (logado) {
        await criarRestaurante(f);
        return;
      }
      const forca = avaliarSenha(conta.senha, { email: conta.email, nomes: [f.displayName] });
      if (!forca.ok) throw new Error(`Senha fraca: ${forca.faltam.join(", ").toLowerCase()}.`);
      if (conta.senha !== conta.senha2) throw new Error("As senhas não conferem.");
      localStorage.setItem(PENDING, JSON.stringify(f));
      const { data, error } = await supabase.auth.signUp({
        email: conta.email,
        password: conta.senha,
        options: {
          emailRedirectTo: `${window.location.origin}/cadastro`,
          data: { name: f.displayName },
          ...captcha.opcoes,
        },
      });
      if (ehErroCaptcha(error)) throw new Error(MSG_CAPTCHA_FALHOU);
      if (error)
        throw new Error(
          error.message.toLowerCase().includes("registered")
            ? "Este e-mail já tem conta. Entre com sua senha para continuar."
            : (mensagemErroSenha(error.message) ?? "Não foi possível criar a conta"),
        );
      if (data.session) {
        tentou.current = true;
        await criarRestaurante(f);
      } else setAguardandoEmail(true);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      captcha.reset();
      setEnviando(false);
    }
  }

  const campo = "block text-sm font-medium";
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const hoje = plan.fullPrice + plan.setupPrice;

  if (aguardandoEmail) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-brand-soft p-6">
        <div className="max-w-md rounded-[2rem] bg-white p-8 text-center">
          <MailCheck className="mx-auto h-12 w-12 text-brand-strong" />
          <h1 className="mt-4 text-3xl font-medium tracking-[-0.03em]">Confirme seu e-mail</h1>
          <p className="mt-2 text-muted-foreground">
            Enviamos um link para <strong className="text-foreground">{conta.email}</strong>. Abra-o{" "}
            <strong className="text-foreground">neste mesmo aparelho</strong>: o restaurante é
            cadastrado e você cai direto no pagamento de {brl(hoje)}.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background">
      <section className="bg-brand-soft">
        <header className="mx-auto flex max-w-[90rem] items-center justify-between px-4 py-4 sm:px-14 sm:py-5">
          <Link to="/" aria-label="Tipe, voltar ao site">
            <TipeLogo variant="dark" className="h-7 sm:h-8" />
          </Link>
          {logado === false && (
            <Link
              to="/entrar"
              search={{ r: "/cadastro" }}
              className="text-[0.95rem] font-medium hover:underline"
            >
              Entrar
            </Link>
          )}
        </header>

        <div className="mx-auto grid max-w-[90rem] items-center gap-8 px-4 pb-12 pt-2 sm:px-14 sm:pb-20 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
          <div>
            <h1 className="text-balance text-[clamp(2.6rem,1.5rem+4.2vw,5rem)] font-medium leading-[0.95] tracking-[-0.05em]">
              Quantas mesas tem a sua casa?
            </h1>
            <p className="mt-4 max-w-[34ch] text-[clamp(1.05rem,0.95rem+0.4vw,1.25rem)]">
              A Tipe escolhe o plano pelo tamanho do salão. Pague com Pix e comece a receber pelas
              mesas hoje.
            </p>
            <div className="mt-7 max-w-md">
              <label
                htmlFor="mesas"
                className="flex items-baseline justify-between text-[0.95rem] font-medium"
              >
                Mesas no salão{" "}
                <span className="tabular-nums">
                  {f.tables} {f.tables === 1 ? "mesa" : "mesas"}
                </span>
              </label>
              <input
                id="mesas"
                type="range"
                min={1}
                max={40}
                value={Math.min(f.tables, 40)}
                onChange={(e) => mudarMesas(Number(e.target.value))}
                aria-valuetext={`${f.tables} mesas, plano ${plan.name}`}
                className="mt-3 h-8 w-full cursor-pointer accent-[var(--brand-primary-strong)]"
              />
              <p className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="money whitespace-nowrap text-[clamp(2.5rem,2rem+2vw,3.5rem)] font-medium leading-none tracking-[-0.045em]">
                  {brl(plan.fullPrice).replace(",00", "")}
                </span>
                <span className="text-[1.05rem]">
                  por mês · {plan.name}, até {plan.maxTables} mesas
                </span>
              </p>
              <p className="mt-3 text-sm text-muted-foreground">
                Mais de 40 mesas?{" "}
                <Link to="/solicitar-demonstracao" className="text-foreground underline">
                  Fale com a gente
                </Link>{" "}
                para um plano personalizado.
              </p>
            </div>
          </div>
          <SalaoMesas mesas={f.tables} limite={plan.maxTables} />
        </div>
      </section>

      <div className="mx-auto grid max-w-[90rem] gap-10 px-4 py-12 sm:px-14 sm:py-20 lg:grid-cols-2 lg:gap-16">
        <form
          onSubmit={enviar}
          className={pagamento ? "hidden lg:block lg:opacity-40 lg:[&_*]:pointer-events-none" : ""}
          aria-hidden={!!pagamento}
        >
          <h2 className="text-[clamp(1.9rem,1.5rem+1.4vw,2.6rem)] font-medium leading-none tracking-[-0.04em]">
            Seu restaurante
          </h2>
          <div className="mt-7 space-y-4">
            <label className={campo}>
              Nome do restaurante
              <Input
                required
                minLength={2}
                maxLength={80}
                autoComplete="organization"
                className="mt-1.5"
                value={f.name}
                onChange={(e) =>
                  setF({
                    ...f,
                    name: e.target.value,
                    slug: slugEditado ? f.slug : slugDe(e.target.value),
                  })
                }
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={campo}>
                CNPJ
                <Input
                  required
                  inputMode="numeric"
                  placeholder="00.000.000/0000-00"
                  className="mt-1.5"
                  value={mascaraCnpj(f.cnpj)}
                  onChange={(e) =>
                    setF({ ...f, cnpj: e.target.value.replace(/\D/g, "").slice(0, 14) })
                  }
                />
              </label>
              <label className={campo}>
                WhatsApp
                <Input
                  type="tel"
                  autoComplete="tel"
                  placeholder="(85) 90000-0000"
                  maxLength={30}
                  className="mt-1.5"
                  value={f.phone}
                  onChange={(e) => setF({ ...f, phone: e.target.value })}
                />
              </label>
            </div>
            <label className={campo}>
              Endereço completo
              <Input
                required
                minLength={8}
                maxLength={160}
                autoComplete="street-address"
                placeholder="Rua, número, bairro, cidade – UF"
                className="mt-1.5"
                value={f.address}
                onChange={(e) => setF({ ...f, address: e.target.value })}
              />
            </label>
            <label className={campo}>
              Endereço na Tipe
              <div className="mt-1.5 flex items-center rounded-[0.9rem] border border-input bg-card pl-4 text-base focus-within:border-foreground">
                <span className="text-muted-foreground">tipe.digital/</span>
                <input
                  required
                  pattern="[a-z0-9-]{2,64}"
                  className="h-12 min-w-0 flex-1 bg-transparent px-1 outline-none"
                  value={f.slug}
                  onChange={(e) => {
                    setSlugEditado(true);
                    setF({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") });
                  }}
                />
              </div>
            </label>

            <h3 className="pt-6 text-xl font-medium tracking-[-0.025em]">Seu acesso</h3>
            <label className={campo}>
              Seu nome completo
              <Input
                required
                minLength={2}
                maxLength={80}
                autoComplete="name"
                className="mt-1.5"
                value={f.displayName}
                onChange={(e) => setF({ ...f, displayName: e.target.value })}
              />
            </label>
            {logado === false && (
              <>
                <label className={campo}>
                  E-mail
                  <Input
                    type="email"
                    required
                    autoComplete="email"
                    className="mt-1.5"
                    value={conta.email}
                    onChange={(e) => setConta({ ...conta, email: e.target.value })}
                  />
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <SenhaForteInput
                    id="cadastro-senha"
                    className={campo}
                    value={conta.senha}
                    onChange={(v) => setConta({ ...conta, senha: v })}
                    contexto={{ email: conta.email, nomes: [f.displayName] }}
                  />
                  <label className={campo}>
                    Confirmar senha
                    <Input
                      type="password"
                      required
                      minLength={SENHA_MIN}
                      maxLength={SENHA_MAX}
                      autoComplete="new-password"
                      className="mt-1.5"
                      value={conta.senha2}
                      onChange={(e) => setConta({ ...conta, senha2: e.target.value })}
                    />
                  </label>
                </div>
                <p className="text-sm text-muted-foreground">
                  Senhas vazadas na internet são recusadas. Já tem conta?{" "}
                  <Link
                    to="/entrar"
                    search={{ r: "/cadastro" }}
                    className="text-foreground underline"
                  >
                    Entre aqui
                  </Link>
                  .
                </p>
              </>
            )}
            {logado && (
              <p className="text-sm text-muted-foreground">
                Você está conectado; o restaurante será vinculado à sua conta.
              </p>
            )}

            <div className="flex items-start gap-3 pt-2">
              <Checkbox
                id="aceite-parceiro"
                checked={aceite}
                onCheckedChange={(v) => setAceite(v === true)}
                className="mt-0.5"
              />
              <label htmlFor="aceite-parceiro" className="text-sm text-muted-foreground">
                Li e aceito os{" "}
                <Link
                  to="/legal/$livro"
                  params={{ livro: "parceiros" }}
                  target="_blank"
                  className="text-foreground underline"
                >
                  Termos para Parceiros
                </Link>{" "}
                e a{" "}
                <Link
                  to="/legal/$livro"
                  params={{ livro: "privacidade" }}
                  target="_blank"
                  className="text-foreground underline"
                >
                  Política de Privacidade
                </Link>
                . Nada é cobrado até você confirmar o pagamento.
              </label>
            </div>
            {!logado && captcha.elemento}
            <Button
              type="submit"
              size="lg"
              className="w-full lg:hidden"
              disabled={enviando || logado === null || (!logado && captcha.pendente)}
            >
              {enviando ? "Cadastrando…" : `Continuar para o pagamento`}
            </Button>
          </div>
        </form>

        <section
          id="pagamento"
          aria-labelledby="pagamento-titulo"
          className="order-first h-fit scroll-mt-6 rounded-[1.75rem] bg-ink lg:order-none p-6 text-white sm:rounded-[2rem] sm:p-10 lg:sticky lg:top-6"
        >
          <h2
            id="pagamento-titulo"
            className="text-[clamp(1.9rem,1.5rem+1.4vw,2.6rem)] font-medium leading-none tracking-[-0.04em]"
          >
            {pagamento ? "Pague e libere o painel" : "Total hoje"}
          </h2>
          {pagamento ? (
            <div className="mt-6">
              <PagamentoPlano
                slug={pagamento.slug}
                plan={pagamento.plan}
                onPago={() => abrirPainel(pagamento.slug)}
                onPular={() => abrirPainel(pagamento.slug)}
              />
            </div>
          ) : (
            <>
              <p className="money mt-6 text-[clamp(3rem,2rem+4vw,4.5rem)] font-medium leading-none tracking-[-0.05em]">
                {brl(hoje)}
              </p>
              <p className="money mt-3 text-[0.95rem] text-white/75">
                {brl(plan.fullPrice)} da mensalidade
                {plan.setupPrice
                  ? ` + ${brl(plan.setupPrice)} de implantação (uma vez só)`
                  : ", implantação grátis"}
                . Depois, {brl(plan.fullPrice)} por mês, sem fidelidade.
              </p>
              <div role="radiogroup" aria-label="Plano" className="mt-6 grid grid-cols-3 gap-2">
                {PLANS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={f.plan === p.id}
                    onClick={() =>
                      setF({ ...f, plan: p.id, tables: Math.min(f.tables, p.maxTables) })
                    }
                    className={`rounded-2xl border-2 p-3 text-left transition-colors ${f.plan === p.id ? "border-white bg-white text-foreground" : "border-transparent bg-white/10 hover:bg-white/15"}`}
                  >
                    <span className="block font-medium">{p.name}</span>
                    <span
                      className={`money block text-xs ${f.plan === p.id ? "text-muted-foreground" : "text-white/70"}`}
                    >
                      até {p.maxTables} mesas
                    </span>
                  </button>
                ))}
              </div>
              <ul className="mt-6 space-y-2 text-[0.95rem] text-white/85">
                <li>Pix aprovado na hora · Google Pay e Apple Pay em piloto</li>
                <li>{plan.features.slice(-3).join(" · ")}</li>
              </ul>
              <Button
                type="button"
                variant="brand"
                size="lg"
                className="mt-6 hidden w-full text-[1.05rem] lg:flex"
                disabled={enviando || logado === null || (!logado && captcha.pendente)}
                onClick={() =>
                  (document.querySelector("main form") as HTMLFormElement | null)?.requestSubmit()
                }
              >
                {enviando ? "Cadastrando…" : "Continuar para o pagamento"}
              </Button>
              <p className="mt-4 text-sm text-white/70">
                Pagamento processado pelo Pagar.me. O painel libera sozinho quando o pagamento é
                confirmado.
              </p>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
