import { ArrowLeft, ArrowRight, Check, MessageSquare, X } from "lucide-react";
import lebre from "@/assets/lebre/avatar-ola.webp";
import { Button } from "@/components/ui/button";
import { openLebre } from "@/lib/tipe/mascot-preference";
import type { EstadoRestaurante, PassoGuia } from "@/lib/tipe/guia-gestao";
import { cn } from "@/lib/utils";

/**
 * Cartão do guia da Lebre no primeiro acesso. Fica no topo da página (não flutua): cada passo
 * abre a tela certa, explica o que fazer e oferece a Lebre para ajudar naquele ponto.
 */
export function GuiaLebre({
  passos,
  atual,
  estado,
  onIr,
  onFechar,
}: {
  passos: PassoGuia[];
  atual: number;
  estado: EstadoRestaurante;
  onIr: (i: number) => void;
  onFechar: () => void;
}) {
  const p = passos[atual];
  if (!p) return null;
  const ultimo = atual === passos.length - 1;
  const feito = p.feito?.(estado);
  return (
    <section
      aria-label="Guia da Lebre"
      aria-live="polite"
      className="relative mb-6 overflow-hidden rounded-2xl bg-ink p-4 text-white shadow-soft sm:p-5"
    >
      <div
        className="pointer-events-none absolute -right-12 -top-20 size-56 rounded-full bg-brand/25 blur-3xl"
        aria-hidden
      />
      <button
        type="button"
        onClick={onFechar}
        className="absolute right-3 top-3 grid size-8 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"
        aria-label="Sair do guia"
        title="Sair do guia (dá para rever em Como funciona)"
      >
        <X className="size-4" />
      </button>
      <div className="relative flex gap-3 sm:gap-4">
        <img src={lebre} alt="" className="size-12 shrink-0 rounded-full bg-brand/25 sm:size-14" />
        <div className="min-w-0 flex-1 pr-6">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-brand">
            Guia da Lebre · passo {atual + 1} de {passos.length}
          </p>
          <h2 className="mt-1 flex flex-wrap items-center gap-2 font-display text-lg font-medium leading-snug sm:text-xl">
            {p.titulo}
            {feito && (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/20 px-2 py-0.5 text-[0.7rem] font-semibold text-white">
                <Check className="size-3" /> Já feito
              </span>
            )}
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-white/75">{p.texto}</p>
          <div className="mt-3 flex items-center gap-1" aria-hidden>
            {passos.map((x, i) => (
              <span
                key={x.k}
                className={cn(
                  "h-1 rounded-full transition-all",
                  i === atual ? "w-6 bg-brand" : i < atual ? "w-3 bg-white/60" : "w-3 bg-white/20",
                )}
              />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {atual > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="text-white hover:bg-white/10 hover:text-white"
                onClick={() => onIr(atual - 1)}
              >
                <ArrowLeft /> Voltar
              </Button>
            )}
            <Button
              size="sm"
              className="bg-brand text-ink hover:bg-brand/90"
              onClick={() => (ultimo ? onFechar() : onIr(atual + 1))}
            >
              {ultimo ? "Concluir o guia" : "Próximo passo"}
              {!ultimo && <ArrowRight />}
            </Button>
            {p.pergunta && (
              <Button
                size="sm"
                variant="ghost"
                className="text-white hover:bg-white/10 hover:text-white"
                onClick={() => openLebre(p.pergunta)}
              >
                <MessageSquare /> Fazer com a Lebre
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
