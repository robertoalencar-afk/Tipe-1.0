import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Rabisco: traço de caneta que se desenha sozinho, como o rabisco do app Claude Duet.
 * Só o movimento vem de lá; a cor é a da Tipe (currentColor, turquesa por padrão).
 * SVG + CSS (classes ".rabisco-*" em styles.css), sem JS de animação.
 * Com movimento reduzido o traço aparece pronto e parado.
 *
 * - `Rabisco` (pensando): um laço contínuo que se desenha, respira e se apaga no
 *   sentido da caneta, em volta. Para espera curta (Lebre pensando, envio).
 * - `Sublinhado`: risco à mão que corre por baixo de um título na entrada da tela.
 *   Dentro de um título animado palavra a palavra (`[data-palavras]`) ele espera o
 *   título entrar; com `quandoVisivel` espera o próprio grifo aparecer na tela.
 */

/** Laço de caneta: três voltas soltas que terminam num rabicho. */
const LACO =
  "M6 25 C4 13 15 5 24 9 C33 13 30 26 21 27 C12 28 12 15 22 12 C32 9 41 15 39 24 C37 31 27 31 27 24 C27 17 36 14 44 18";

/** Risco de sublinhar: vai, volta mais curto, como quem grifa com pressa. */
const GRIFO = "M2 8.5 C24 4.5 58 3.6 98 5.2 C72 7.2 44 8.4 22 11.6";

export function Rabisco({ className = "size-6" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 36"
      fill="none"
      className={cn("rabisco-pensando shrink-0 overflow-visible text-primary", className)}
      aria-hidden
    >
      <path
        d={LACO}
        pathLength={1}
        stroke="currentColor"
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Sublinhado({
  className,
  atraso = 250,
  quandoVisivel = false,
}: {
  className?: string;
  /** Espera (ms) antes de grifar, para o título aparecer primeiro. */
  atraso?: number;
  /** Só grifa quando entra na tela (títulos abaixo da primeira dobra). */
  quandoVisivel?: boolean;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [visto, setVisto] = useState(!quandoVisivel);
  useEffect(() => {
    const el = ref.current;
    if (!quandoVisivel || !el) return;
    if (typeof IntersectionObserver === "undefined") return setVisto(true);
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setVisto(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [quandoVisivel]);
  return (
    <svg
      ref={ref}
      data-espera={visto ? undefined : ""}
      viewBox="0 0 100 14"
      preserveAspectRatio="none"
      fill="none"
      className={cn(
        "rabisco-grifo pointer-events-none block h-[0.32em] w-full text-primary",
        className,
      )}
      aria-hidden
    >
      <path
        d={GRIFO}
        pathLength={1}
        stroke="currentColor"
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ animationDelay: `${atraso}ms` }}
      />
    </svg>
  );
}
