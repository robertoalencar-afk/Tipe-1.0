// Passo de pagamento da contratação. No celular: Pix (copia e cola), Google Pay e Apple Pay.
// No computador: Pix (QR Code) e cartão de crédito com cobrança mensal automática. O valor vem
// do servidor; a conta só libera quando o Pagar.me confirma (webhook ou consulta).
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  getPlanCheckout,
  getPlanPaymentStatus,
  startPlanPayment,
} from "@/lib/tipe/plano-pagamento.functions";
import { startSubscription } from "@/lib/tipe/subscription.functions";
import { getPaymentConfig } from "@/lib/tipe/payments.functions";
import { CardFields } from "@/components/tipe/CardFields";
import { cardValid, tokenizeCard, type CardInput } from "@/lib/tipe/pagarme-client";
import { GooglePayCancelado, pedirTokenGooglePay } from "@/lib/tipe/google-pay";
import type { MetodoPlano } from "@/lib/tipe/plano-pagamento";
import type { PlanId } from "@/lib/tipe/plans";

const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const novaChave = () => `plano_${crypto.randomUUID().replace(/-/g, "")}`;

type Metodo = MetodoPlano | "cartao";
// Celular = tela de toque; lá as carteiras abrem nativas e o Pix vai pelo copia e cola.
const ehCelular = () =>
  typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

type Pix = { id: string; code: string | null; qrUrl: string | null; expiresAt: string | null };

export function PagamentoPlano({
  slug,
  plan,
  onPago,
  onPular,
}: {
  slug: string;
  plan: PlanId;
  onPago: () => void;
  onPular: () => void;
}) {
  const checkoutFn = useServerFn(getPlanCheckout);
  const startFn = useServerFn(startPlanPayment);
  const statusFn = useServerFn(getPlanPaymentStatus);
  const assinarFn = useServerFn(startSubscription);
  const [celular] = useState(ehCelular);
  const [pk, setPk] = useState<string | null>(null);
  const [cartao, setCartao] = useState<CardInput>({ number: "", holder: "", exp: "", cvv: "" });
  const [aguardandoCartao, setAguardandoCartao] = useState(false);
  useEffect(() => {
    if (celular) return;
    getPaymentConfig({ data: {} })
      .then((c) => setPk(c.publicKey))
      .catch(() => undefined);
  }, [celular]);
  const q = useQuery({
    queryKey: ["plan-checkout", slug, plan],
    queryFn: () => checkoutFn({ data: { slug, plan } }),
  });
  const [metodo, setMetodo] = useState<Metodo>("pix");
  const [pix, setPix] = useState<Pix | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [pago, setPago] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const chave = useRef(novaChave());

  // Pix gerado antes (voltou para a página): retoma o mesmo QR.
  useEffect(() => {
    const p = q.data?.pendingPix;
    if (p && !pix) setPix({ id: p.id, code: p.pixCode, qrUrl: p.pixQrUrl, expiresAt: p.expiresAt });
  }, [q.data, pix]);

  // Acompanha o Pix até o Pagar.me confirmar.
  useEffect(() => {
    if (!pix || pago) return;
    let vivo = true;
    const t = setInterval(async () => {
      try {
        const r = await statusFn({ data: { slug, id: pix.id } });
        if (!vivo) return;
        if (r.status === "paid") {
          setPago(true);
          clearInterval(t);
        } else if (r.status === "failed" || r.status === "expired") {
          setPix(null);
          chave.current = novaChave();
          setAviso("Este Pix expirou. Gere um novo para continuar.");
          clearInterval(t);
        } else if (r.status === "review") {
          setAviso(
            "Recebemos o pagamento e a equipe Tipe está conferindo. Você recebe um aviso em instantes.",
          );
          clearInterval(t);
        }
      } catch {
        /* rede instável: tenta de novo no próximo ciclo */
      }
    }, 4000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [pix, pago, slug, statusFn]);

  // Cartão: a assinatura ativa quando o Pagar.me confirma a 1ª cobrança (webhook).
  useEffect(() => {
    if (!aguardandoCartao || pago) return;
    const t = setInterval(async () => {
      const r = await q.refetch();
      if (r.data?.status === "active") {
        setPago(true);
        clearInterval(t);
      }
    }, 4000);
    return () => clearInterval(t);
  }, [aguardandoCartao, pago, q]);

  useEffect(() => {
    if (!pago) return;
    const t = setTimeout(onPago, 2200);
    return () => clearTimeout(t);
  }, [pago, onPago]);

  async function pagar() {
    if (!q.data) return;
    setEnviando(true);
    setAviso(null);
    try {
      if (metodo === "cartao") {
        if (!pk) throw new Error("O cartão ainda não está ativo. Use Pix.");
        const cardToken = await tokenizeCard(pk, cartao);
        const r = await assinarFn({ data: { slug, cardToken } });
        if (!r.ok) {
          setAviso(r.message);
          return;
        }
        setAviso("Cartão enviado. Aguardando a aprovação do Pagar.me…");
        setAguardandoCartao(true);
        return;
      }
      let walletToken: string | undefined;
      if (metodo === "google_pay") {
        if (!q.data.googlePay)
          throw new Error("Google Pay ainda não está ativo para o plano. Use Pix.");
        walletToken = await pedirTokenGooglePay(q.data.googlePay, q.data.amountCents / 100);
      }
      const r = await startFn({
        data: {
          slug,
          plan,
          method: metodo as MetodoPlano,
          idempotencyKey: chave.current,
          ...(walletToken ? { walletToken } : {}),
        },
      });
      if (!r.ok) {
        setAviso(r.message);
        chave.current = novaChave();
        return;
      }
      if (r.status === "paid") {
        setPago(true);
        return;
      }
      if (metodo === "pix")
        setPix({ id: r.id, code: r.pixCode, qrUrl: r.pixQrUrl, expiresAt: r.expiresAt });
      else setAviso("Pagamento enviado. Aguardando a confirmação do Pagar.me…");
    } catch (e) {
      if (!(e instanceof GooglePayCancelado)) toast.error((e as Error).message);
      chave.current = novaChave();
    } finally {
      setEnviando(false);
    }
  }

  if (q.isLoading)
    return (
      <div className="space-y-3" aria-busy="true">
        <div className="h-28 animate-pulse rounded-[1.5rem] bg-white/10" />
        <div className="h-16 animate-pulse rounded-2xl bg-white/10" />
      </div>
    );
  if (q.isError || !q.data)
    return (
      <p className="text-white/80">
        Não foi possível carregar o valor do plano.{" "}
        <button className="underline" onClick={() => q.refetch()}>
          Tentar de novo
        </button>
      </p>
    );
  const c = q.data;

  if (pago) {
    return (
      <div role="status" className="rounded-[1.75rem] bg-white p-8 text-center text-foreground">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-primary text-primary-foreground">
          <Check className="size-7" />
        </span>
        <h3 className="mt-4 text-2xl font-medium tracking-[-0.03em]">Pagamento confirmado</h3>
        <p className="mt-1 text-muted-foreground">
          Plano {c.planName} ativo. Abrindo o painel do {c.restaurant}…
        </p>
      </div>
    );
  }

  if (c.exempt || (c.status === "active" && c.hasCard)) {
    return (
      <div className="rounded-[1.75rem] bg-white/10 p-6">
        <p>
          {c.exempt
            ? "Esta conta é isenta: não há nada a pagar."
            : "Sua mensalidade já é cobrada no cartão."}
        </p>
        <Button variant="brand" size="lg" className="mt-4 w-full" onClick={onPular}>
          Abrir o painel
        </Button>
      </div>
    );
  }

  const metodos: { id: Metodo; nome: string; nota: string; ativo: boolean }[] = celular
    ? [
        { id: "pix", nome: "Pix", nota: "Copia e cola, na hora", ativo: true },
        { id: "google_pay", nome: "Google Pay", nota: "Aprovado na hora", ativo: !!c.googlePay },
        { id: "apple_pay", nome: "Apple Pay", nota: "Aprovado na hora", ativo: true },
      ]
    : [
        { id: "pix", nome: "Pix", nota: "QR Code, na hora", ativo: true },
        { id: "cartao", nome: "Cartão de crédito", nota: "Mensal automático", ativo: !!pk },
      ];

  return (
    <div>
      <p className="money text-[clamp(3rem,2rem+4vw,4.5rem)] font-medium leading-none tracking-[-0.05em]">
        {brl(c.amountCents)}
      </p>
      <p className="money mt-3 text-[0.95rem] text-white/75">
        {brl(c.monthlyCents)} da mensalidade
        {c.setupCents > 0
          ? ` + ${brl(c.setupCents)} de implantação (uma vez só)`
          : ", implantação grátis"}
        . Depois, {brl(c.monthlyCents)} por mês, sem fidelidade.
      </p>

      {pix ? (
        <div className="mt-6 rounded-[1.5rem] bg-white p-5 text-foreground sm:flex sm:items-center sm:gap-6">
          {!celular && (
            <div className="mx-auto w-fit rounded-2xl bg-white p-2 sm:mx-0">
              {pix.code ? (
                <QRCodeSVG value={pix.code} size={168} level="M" aria-label="QR Code do Pix" />
              ) : pix.qrUrl ? (
                <img src={pix.qrUrl} alt="QR Code do Pix" className="size-[168px]" />
              ) : null}
            </div>
          )}
          <div className="mt-4 sm:mt-0">
            <p className="text-lg font-medium">Pix de {brl(c.amountCents)} gerado</p>
            <p className="mt-1 text-[0.95rem] text-muted-foreground">
              {celular
                ? "Copie o código, abra o app do banco e escolha Pix copia e cola. Esta tela muda sozinha quando o Pix cair."
                : "Abra o app do banco e leia o QR Code. Esta tela muda sozinha quando o Pix cair."}
            </p>
            {pix.code && (
              <Button
                variant={celular ? "brand" : "default"}
                size={celular ? "lg" : "default"}
                className={celular ? "mt-4 w-full" : "mt-4"}
                onClick={() =>
                  navigator.clipboard.writeText(pix.code!).then(
                    () => toast.success("Código Pix copiado"),
                    () => toast.error("Não foi possível copiar"),
                  )
                }
              >
                <Copy /> Copiar código Pix
              </Button>
            )}
            <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Aguardando o pagamento
            </p>
          </div>
        </div>
      ) : (
        <>
          <div role="radiogroup" aria-label="Forma de pagamento" className="mt-6 grid gap-2.5">
            {metodos.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={metodo === m.id}
                disabled={!m.ativo}
                onClick={() => setMetodo(m.id)}
                className={`flex h-16 items-center gap-3 rounded-2xl border-2 px-4 text-left font-medium transition-colors ${metodo === m.id ? "border-white bg-white text-foreground" : "border-transparent bg-white/10 text-white hover:bg-white/15"} disabled:cursor-not-allowed disabled:opacity-60`}
              >
                <MarcaMetodo id={m.id} />
                {m.nome}
                <span
                  className={`ml-auto text-sm font-normal ${metodo === m.id ? "text-muted-foreground" : "text-white/70"}`}
                >
                  {m.nota}
                </span>
              </button>
            ))}
          </div>
          {metodo === "cartao" && (
            <div className="mt-4 text-foreground">
              <CardFields value={cartao} onChange={setCartao} />
            </div>
          )}
          <Button
            variant="brand"
            size="lg"
            className="mt-5 w-full text-[1.05rem]"
            disabled={enviando || aguardandoCartao || (metodo === "cartao" && !cardValid(cartao))}
            onClick={pagar}
          >
            {enviando ? <Loader2 className="animate-spin" /> : null}
            {metodo === "pix"
              ? `Gerar Pix de ${brl(c.amountCents)}`
              : metodo === "cartao"
                ? `Pagar ${brl(c.amountCents)} no cartão`
                : `Pagar ${brl(c.amountCents)} com ${metodo === "google_pay" ? "Google Pay" : "Apple Pay"}`}
          </Button>
        </>
      )}

      {aviso && (
        <p role="status" className="mt-4 rounded-2xl bg-white/10 p-4 text-[0.95rem]">
          {aviso}
        </p>
      )}
      {!c.live && (
        <Button variant="link" className="mt-2 h-auto px-0 text-white underline" onClick={onPular}>
          Continuar para o painel e pagar depois
        </Button>
      )}
      <p className="mt-4 text-sm text-white/70">
        Pagamento processado pelo Pagar.me. O painel libera sozinho quando o pagamento é confirmado.
      </p>
    </div>
  );
}

function MarcaMetodo({ id }: { id: Metodo }) {
  const base = "grid h-6 w-9 shrink-0 place-items-center rounded-md text-[0.6rem] font-bold";
  if (id === "cartao")
    return (
      <span className={`${base} bg-gradient-to-br from-slate-700 to-slate-900 text-white`}>
        CARD
      </span>
    );
  if (id === "pix")
    return <span className={`${base} bg-[oklch(0.62_0.12_180)] text-white`}>PIX</span>;
  if (id === "apple_pay") return <span className={`${base} bg-black text-white`}>Pay</span>;
  return <span className={`${base} border border-black/10 bg-white text-neutral-700`}>G Pay</span>;
}
