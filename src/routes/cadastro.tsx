import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { MailCheck, Minus, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { TipeLogo } from "@/components/tipe/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SenhaForteInput } from "@/components/tipe/SenhaForte";
import { avaliarSenha, mensagemErroSenha, SENHA_MAX, SENHA_MIN } from "@/lib/tipe/senha";
import { idealEmFrase, PLANS, SETUP_PROMO, type PlanId } from "@/lib/tipe/plans";
import { signupRestaurant } from "@/lib/tipe/subscription.functions";
import { recordLegalAcceptance } from "@/lib/tipe/legal.functions";
import { ativarContaNova } from "@/lib/tipe/cadastro-conta.functions";
import { NONCE_META, novoNonce, sha256Hex } from "@/lib/tipe/cadastro-conta";
import { Checkbox } from "@/components/ui/checkbox";
import { MSG_CAPTCHA_FALHOU, ehErroCaptcha, useTurnstile } from "@/components/tipe/Turnstile";
import mesaV720 from "@/assets/cenas/cena-mesa-liberada-vertical-720.webp";
import mesaV1440 from "@/assets/cenas/cena-mesa-liberada-vertical-1440.webp";
import mesa800 from "@/assets/cenas/cena-mesa-liberada-800.webp";
import mesa1600 from "@/assets/cenas/cena-mesa-liberada-1600.webp";
import donoV720 from "@/assets/cenas/cena-dono-vertical-720.webp";
import donoV1440 from "@/assets/cenas/cena-dono-vertical-1440.webp";
import dono800 from "@/assets/cenas/cena-dono-800.webp";
import dono1600 from "@/assets/cenas/cena-dono-1600.webp";
import caixaV720 from "@/assets/cenas/cena-caixa-vertical-720.webp";
import caixaV1440 from "@/assets/cenas/cena-caixa-vertical-1440.webp";
import caixa800 from "@/assets/cenas/cena-caixa-800.webp";
import caixa1600 from "@/assets/cenas/cena-caixa-1600.webp";
import { PagamentoPlano } from "@/components/tipe/contratacao/PagamentoPlano";
import { cnpjValido, mascaraCnpj } from "@/lib/tipe/cnpj";
import { lerCadastroWhatsapp } from "@/lib/tipe/cadastro-whatsapp.functions";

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
    // Link enviado pela Lebre depois do formulário de cadastro no WhatsApp.
    wa: z
      .string()
      .regex(/^[0-9a-f]{32}$/)
      .optional()
      .catch(undefined),
  }),
  head: () => ({
    meta: [
      { title: "Aderir à Tipe | Tipe" },
      {
        name: "description",
        content:
          "Escolha o plano pelo número de mesas, pague com Pix e comece a receber pelas mesas hoje.",
      },
      { property: "og:title", content: "Aderir à Tipe" },
      {
        property: "og:description",
        content:
          "Planos mensais pelo número de mesas, sem fidelidade e com implantação grátis por tempo limitado. Pagamento na hora com Pix.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Cadastro,
});

const PENDING = "tipe:cadastro-pendente";
const SENHA_PENDENTE = "tipe:cadastro-senha-pendente";

// Foto do salão à esquerda: uma por passo, troca conforme o passo entra na tela.
const CENAS = [
  {
    v: `${mesaV720} 720w, ${mesaV1440} 1440w`,
    h: `${mesa800} 800w, ${mesa1600} 1600w`,
    src: mesa800,
    alt: "Mesa posta no salão de um restaurante",
    titulo: "Do tamanho do seu salão.",
    sub: "O plano acompanha o número de mesas.",
  },
  {
    v: `${donoV720} 720w, ${donoV1440} 1440w`,
    h: `${dono800} 800w, ${dono1600} 1600w`,
    src: dono800,
    alt: "Dono acompanhando o salão pelo painel da Tipe",
    titulo: "Seu painel, seu salão.",
    sub: "Mesas, cardápio e equipe no mesmo lugar.",
  },
  {
    v: `${caixaV720} 720w, ${caixaV1440} 1440w`,
    h: `${caixa800} 800w, ${caixa1600} 1600w`,
    src: caixa800,
    alt: "Caixa de restaurante",
    titulo: "Pix confirmado, painel aberto.",
    sub: "Sem boleto, sem esperar compensar.",
  },
] as const;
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

function Cadastro() {
  const { plano, pagar, wa } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const signup = useServerFn(signupRestaurant);
  const aceitar = useServerFn(recordLegalAcceptance);
  const ativar = useServerFn(ativarContaNova);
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
  // Veio do WhatsApp: tudo o que a pessoa já respondeu lá entra preenchido aqui.
  const lerWhatsapp = useServerFn(lerCadastroWhatsapp);
  useEffect(() => {
    if (!wa || pagar) return;
    let vivo = true;
    lerWhatsapp({ data: { token: wa } })
      .then((d) => {
        if (!vivo || !d) return;
        setF((v) => ({
          ...v,
          displayName: d.responsavel,
          name: d.restaurante,
          slug: slugDe(d.restaurante),
          cnpj: d.cnpj,
          address: d.endereco || v.address,
          phone: d.telefone,
          tables: d.mesas,
          plan: d.plano,
        }));
        setConta((c) => ({ ...c, email: d.email }));
        toast.success("Seus dados do WhatsApp já estão aqui. Confira e siga para o pagamento.");
      })
      .catch(() => {
        /* link vencido ou inválido: segue o cadastro normal */
      });
    return () => {
      vivo = false;
    };
  }, [wa]); // eslint-disable-line react-hooks/exhaustive-deps
  // Conta criada aqui com senha aleatória: depois do pagamento o dono cria a senha dele.
  const [senhaPendente, setSenhaPendente] = useState(() => {
    try {
      return localStorage.getItem(SENHA_PENDENTE) === "1";
    } catch {
      return false;
    }
  });
  const marcarSenhaPendente = (v: boolean) => {
    setSenhaPendente(v);
    try {
      if (v) localStorage.setItem(SENHA_PENDENTE, "1");
      else localStorage.removeItem(SENHA_PENDENTE);
    } catch {
      /* navegador sem armazenamento: segue sem lembrar */
    }
  };
  const [criarSenha, setCriarSenha] = useState<string | null>(null);
  const [salvandoSenha, setSalvandoSenha] = useState(false);
  const depoisDoPagamento = (slug: string) =>
    senhaPendente ? setCriarSenha(slug) : void abrirPainel(slug);
  async function salvarSenha(e: React.FormEvent) {
    e.preventDefault();
    if (!criarSenha) return;
    const forca = avaliarSenha(conta.senha, { email: conta.email, nomes: [f.displayName] });
    if (!forca.ok)
      return void toast.error(`Senha fraca: ${forca.faltam.join(", ").toLowerCase()}.`);
    if (conta.senha !== conta.senha2) return void toast.error("As senhas não conferem.");
    setSalvandoSenha(true);
    const { error } = await supabase.auth.updateUser({ password: conta.senha });
    setSalvandoSenha(false);
    if (error)
      return void toast.error(
        mensagemErroSenha(error.message) ?? "Não foi possível salvar a senha.",
      );
    marcarSenhaPendente(false);
    toast.success("Senha criada. Bem-vindo à Tipe!");
    await abrirPainel(criarSenha);
  }
  const [aguardandoEmail, setAguardandoEmail] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const captcha = useTurnstile();
  const tentou = useRef(false);
  const [pagamento, setPagamento] = useState<{ slug: string; plan: PlanId } | null>(
    pagar ? { slug: pagar, plan: plano ?? "essencial" } : null,
  );
  const [etapa, setEtapa] = useState<0 | 1 | 2>(pagar ? 2 : 0);
  useEffect(() => {
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting)
            setEtapa(Number((e.target as HTMLElement).dataset["etapa"]) as 0 | 1 | 2);
        }),
      { rootMargin: "-45% 0px -45% 0px" },
    );
    document.querySelectorAll("[data-etapa]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [aguardandoEmail]);
  // A barra do total fica fixa embaixo: WhatsApp e Lebre sobem acima dela.
  const barra = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = barra.current;
    const raiz = document.documentElement.style;
    if (!el) {
      raiz.removeProperty("--barra-fixa");
      return;
    }
    const ro = new ResizeObserver(() => raiz.setProperty("--barra-fixa", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      raiz.removeProperty("--barra-fixa");
    };
  }, [pagamento, aguardandoEmail]);
  const abrirPainel = async (slug: string) => {
    await qc.invalidateQueries({ queryKey: ["access"] });
    navigate({ to: "/$restaurante", params: { restaurante: slug } });
  };
  // A régua de mesas escolhe o menor plano que comporta o salão.
  const planoDasMesas = (n: number): PlanId => (PLANS.find((p) => n <= p.maxTables) ?? PLANS[2]).id;
  const plan = PLANS.find((p) => p.id === f.plan) ?? PLANS[0];
  // Escolher o plano leva a contagem de mesas para dentro da faixa dele.
  const escolherPlano = (id: PlanId) => {
    const i = PLANS.findIndex((p) => p.id === id);
    const min = i > 0 ? PLANS[i - 1]!.maxTables + 1 : 1;
    setF((v) => ({
      ...v,
      plan: id,
      tables: Math.min(Math.max(v.tables, min), PLANS[i]!.maxTables),
    }));
  };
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
      // Pagamento primeiro: a conta nasce com uma senha aleatória e o dono cria a dele
      // depois de pagar (passo "Crie sua senha").
      localStorage.setItem(PENDING, JSON.stringify(f));
      // Segredo de uso único: só o hash vai no cadastro; com ele a conta entra na hora,
      // sem esperar o link do e-mail, e o dono paga em seguida.
      const nonce = novoNonce();
      const { data, error } = await supabase.auth.signUp({
        email: conta.email,
        password: `${novoNonce()}Aa!9`,
        options: {
          emailRedirectTo: `${window.location.origin}/cadastro`,
          data: { name: f.displayName, [NONCE_META]: await sha256Hex(nonce) },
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
      // E-mail já cadastrado: o Supabase devolve um usuário sem identidades.
      if (data.user && !data.session && data.user.identities?.length === 0)
        throw new Error("Este e-mail já tem conta. Entre com sua senha para continuar.");
      marcarSenhaPendente(true);
      tentou.current = true;
      if (!data.session && data.user) {
        const r = await ativar({ data: { userId: data.user.id, nonce } }).catch(() => null);
        const ok =
          r?.ok &&
          !(await supabase.auth.verifyOtp({ token_hash: r.tokenHash, type: "magiclink" })).error;
        if (!ok) {
          tentou.current = false;
          setAguardandoEmail(true);
          return;
        }
      } else if (!data.session) {
        tentou.current = false;
        setAguardandoEmail(true);
        return;
      }
      setLogado(true);
      await criarRestaurante(f);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      captcha.reset();
      setEnviando(false);
    }
  }

  const campo = "block text-sm font-medium";
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const reais = (v: number) => brl(v).replace(",00", "");
  const hoje = plan.fullPrice + plan.setupPrice;
  const bloqueado = enviando || logado === null || (!logado && captcha.pendente);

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

  if (criarSenha) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-brand-soft p-6">
        <form onSubmit={salvarSenha} className="w-full max-w-md rounded-[2rem] bg-white p-8">
          <h1 className="text-3xl font-medium tracking-[-0.03em]">
            Pagamento feito. Crie sua senha.
          </h1>
          <p className="mt-2 text-muted-foreground">
            É com ela que você entra no painel com o e-mail{" "}
            <strong className="text-foreground">{conta.email || "cadastrado"}</strong>.
          </p>
          <div className="mt-6 space-y-4">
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
          <Button
            type="submit"
            variant="brand"
            size="lg"
            className="mt-6 w-full"
            disabled={salvandoSenha}
          >
            {salvandoSenha ? "Salvando…" : "Criar senha e abrir o painel"}
          </Button>
          <p className="mt-3 text-sm text-muted-foreground">
            Senhas vazadas na internet são recusadas.
          </p>
        </form>
      </main>
    );
  }

  const cena = CENAS[etapa];
  const celular = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  return (
    <main className="min-h-screen bg-background lg:grid lg:grid-cols-2">
      <aside
        aria-label="Fotos de restaurantes"
        className="relative h-[42svh] overflow-hidden bg-ink lg:sticky lg:top-0 lg:h-svh"
      >
        {CENAS.map((c, i) => (
          <picture key={c.src}>
            <source media="(min-width: 1024px)" srcSet={c.v} sizes="50vw" />
            <img
              src={c.src}
              srcSet={c.h}
              sizes="100vw"
              alt={i === etapa ? c.alt : ""}
              aria-hidden={i !== etapa}
              fetchPriority={i === 0 ? "high" : "low"}
              className={`absolute inset-0 h-full w-full object-cover motion-safe:transition-[opacity,transform] motion-safe:duration-[800ms,6000ms] motion-safe:ease-out ${i === etapa ? "scale-100 opacity-100" : "scale-[1.06] opacity-0"}`}
            />
          </picture>
        ))}
        <Link
          to="/"
          aria-label="Tipe, voltar ao site"
          className="absolute left-5 top-4 z-10 sm:left-10 sm:top-7"
        >
          <TipeLogo variant="light" className="h-6 sm:h-7" />
        </Link>
        <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[oklch(0.15_0.02_250/0.8)] to-transparent px-5 pb-5 pt-24 text-white sm:px-10 sm:pb-9">
          <p
            aria-live="polite"
            className="text-[clamp(1.4rem,1.1rem+1.2vw,2rem)] font-medium leading-tight tracking-[-0.03em]"
          >
            {cena.titulo}
          </p>
          <p className="mt-1 text-[0.95rem] text-white/85">{cena.sub}</p>
        </div>
      </aside>

      <form
        id="cadastro-form"
        onSubmit={enviar}
        className="mx-auto w-full max-w-[42rem] px-5 pb-40 pt-7 sm:px-10 lg:px-16 lg:pt-10"
      >
        {logado === false && (
          <p className="hidden text-right text-[0.95rem] lg:block">
            Já tem conta?{" "}
            <Link to="/entrar" search={{ r: "/cadastro" }} className="font-medium underline">
              Entrar
            </Link>
          </p>
        )}
        <h1 className="text-[clamp(2.6rem,1.6rem+3.4vw,4rem)] font-medium leading-[0.98] tracking-[-0.05em] lg:mt-6">
          Aderir à Tipe.
        </h1>
        <p className="mt-3 max-w-[38ch] text-[clamp(1.05rem,1rem+0.3vw,1.2rem)]">
          Três passos, um Pix e a sua casa recebe pelas mesas hoje à noite.
        </p>

        <fieldset disabled={!!pagamento} className={pagamento ? "opacity-50" : ""}>
          <section data-etapa={0} className="mt-12 scroll-mt-8 lg:mt-16">
            <h2 className="text-[clamp(1.5rem,1.3rem+0.8vw,1.8rem)] font-medium tracking-[-0.03em]">
              Mesas. <span className="text-muted-foreground">Qual é o tamanho do salão?</span>
            </h2>
            <div role="radiogroup" aria-label="Plano" className="mt-5 grid gap-3">
              {PLANS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={f.plan === p.id}
                  onClick={() => escolherPlano(p.id)}
                  className={`grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 rounded-[1.25rem] border-2 bg-card px-5 py-5 text-left transition-colors sm:px-6 ${f.plan === p.id ? "border-foreground" : "border-border hover:border-foreground/30"}`}
                >
                  <span className="text-[1.35rem] font-medium tracking-[-0.02em]">{p.name}</span>
                  <span className="money text-right text-[1.25rem] font-medium">
                    {reais(p.fullPrice)}
                    <span className="text-sm font-normal text-muted-foreground">/mês</span>
                  </span>
                  <span className="text-sm text-muted-foreground">Até {p.maxTables} mesas</span>
                  <span className="text-right text-sm text-muted-foreground">
                    {p.setupRegular && !p.setupPrice
                      ? "Implantação grátis*"
                      : p.setupPrice
                        ? `+ ${reais(p.setupPrice)} implantação`
                        : "Implantação grátis"}
                  </span>
                  <span className="col-span-2 mt-2 text-sm text-foreground/80">
                    Ideal para {idealEmFrase(p.idealPara)}
                  </span>
                  {p.id === "profissional" && (
                    <span className="col-span-2 mt-2 text-[0.8rem] font-medium text-brand-strong">
                      Mais escolhido
                    </span>
                  )}
                </button>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <span id="mesas-rotulo" className="text-[0.95rem] font-medium">
                Mesas no salão
              </span>
              <div className="flex items-center gap-1" role="group" aria-labelledby="mesas-rotulo">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Menos uma mesa"
                  disabled={f.tables <= 1}
                  onClick={() => mudarMesas(f.tables - 1)}
                >
                  <Minus />
                </Button>
                <output
                  aria-live="polite"
                  className="w-16 text-center text-lg font-medium tabular-nums"
                >
                  {f.tables}
                </output>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Mais uma mesa"
                  disabled={f.tables >= 40}
                  onClick={() => mudarMesas(f.tables + 1)}
                >
                  <Plus />
                </Button>
              </div>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              *{SETUP_PROMO}. Mais de 40 mesas?{" "}
              <Link to="/solicitar-demonstracao" className="text-foreground underline">
                Fale com a gente
              </Link>
              .
            </p>
          </section>

          <section data-etapa={1} className="mt-14 scroll-mt-8 lg:mt-20">
            <h2 className="text-[clamp(1.5rem,1.3rem+0.8vw,1.8rem)] font-medium tracking-[-0.03em]">
              Sua casa. <span className="text-muted-foreground">Para o painel e a nota.</span>
            </h2>
            <div className="mt-5 space-y-4">
              <label className={campo}>
                Nome do restaurante
                <Input
                  required
                  minLength={2}
                  maxLength={80}
                  autoComplete="organization"
                  placeholder="Ex.: Bistrô da Praia"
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
                    E-mail de acesso
                    <Input
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="voce@restaurante.com.br"
                      className="mt-1.5"
                      value={conta.email}
                      onChange={(e) => setConta({ ...conta, email: e.target.value })}
                    />
                  </label>
                  <p className="text-sm text-muted-foreground">
                    Você cria a senha logo depois do pagamento. Já tem conta?{" "}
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
            </div>
          </section>
        </fieldset>

        <section
          id="pagamento"
          data-etapa={2}
          aria-labelledby="pagamento-titulo"
          className="mt-14 scroll-mt-8 lg:mt-20"
        >
          <h2
            id="pagamento-titulo"
            className="text-[clamp(1.5rem,1.3rem+0.8vw,1.8rem)] font-medium tracking-[-0.03em]"
          >
            Pagamento. <span className="text-muted-foreground">Liberado na hora.</span>
          </h2>
          {pagamento ? (
            <div className="mt-5 rounded-[1.75rem] bg-ink p-6 text-white sm:p-8">
              <PagamentoPlano
                slug={pagamento.slug}
                plan={pagamento.plan}
                onPago={() => depoisDoPagamento(pagamento.slug)}
                onPular={() => depoisDoPagamento(pagamento.slug)}
              />
            </div>
          ) : (
            <>
              <ul className="mt-5 grid gap-2.5">
                {(celular
                  ? ([
                      ["PIX", "Pix", "bg-[oklch(0.62_0.12_180)] text-white"],
                      ["G Pay", "Google Pay", "border border-black/10 bg-white text-neutral-700"],
                      ["Pay", "Apple Pay", "bg-black text-white"],
                    ] as const)
                  : ([
                      ["PIX", "Pix", "bg-[oklch(0.62_0.12_180)] text-white"],
                      [
                        "CARD",
                        "Cartão de crédito",
                        "bg-gradient-to-br from-slate-700 to-slate-900 text-white",
                      ],
                    ] as const)
                ).map(([marca, nome, cor]) => (
                  <li
                    key={nome}
                    className="flex h-16 items-center gap-3 rounded-2xl border border-border bg-card px-4 font-medium"
                  >
                    <span
                      className={`grid h-6 w-9 shrink-0 place-items-center rounded-md text-[0.6rem] font-bold ${cor}`}
                    >
                      {marca}
                    </span>
                    {nome}
                    <span className="ml-auto text-sm font-normal text-muted-foreground">
                      {nome === "Cartão de crédito" ? "Mensal automático" : "Aprovado na hora"}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-sm text-muted-foreground">
                Ao continuar, a forma de pagamento abre aqui mesmo. Depois de pagar, você cria a
                senha. Processado pelo Pagar.me; o painel libera sozinho quando o pagamento é
                confirmado.
              </p>
            </>
          )}
        </section>
      </form>

      {!pagamento && (
        <div
          ref={barra}
          className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-10 lg:left-1/2 lg:px-16 lg:py-4"
        >
          <div className="mx-auto flex max-w-[42rem] items-center gap-4 lg:max-w-none">
            <p className="text-sm text-muted-foreground">
              Total hoje
              <span className="money block text-[clamp(1.35rem,1.2rem+0.6vw,1.65rem)] font-medium leading-tight tracking-[-0.03em] text-foreground">
                {brl(hoje)}
              </span>
            </p>
            <p className="hidden whitespace-nowrap text-sm text-muted-foreground sm:block">
              Depois {reais(plan.fullPrice)}/mês, sem fidelidade
              <span className="block">Implantação grátis*</span>
            </p>
            <Button
              type="submit"
              form="cadastro-form"
              variant="brand"
              size="lg"
              className="ml-auto px-6 sm:px-8"
              disabled={bloqueado}
            >
              {enviando ? "Cadastrando…" : "Continuar para o pagamento"}
            </Button>
          </div>
        </div>
      )}
    </main>
  );
}
