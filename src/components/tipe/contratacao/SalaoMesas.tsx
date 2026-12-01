// O salão do restaurante em bolinhas: as mesas escolhidas acendem e o plano que
// comporta o salão aparece junto. Decorativo; o controle é a régua ao lado.
import type { CSSProperties } from "react";

export function SalaoMesas({
  mesas,
  limite,
  total = 40,
}: {
  mesas: number;
  limite: number;
  total?: number;
}) {
  return (
    <div
      aria-hidden="true"
      className="grid grid-cols-8 gap-2 rounded-[1.75rem] bg-white p-4 sm:gap-3.5 sm:rounded-[2rem] sm:p-8"
    >
      {Array.from({ length: total }, (_, i) => {
        const acesa = i < Math.min(mesas, total);
        const noPlano = i < limite;
        return (
          <span
            key={i}
            style={{ "--d": `${Math.min(i, 20) * 12}ms` } as CSSProperties}
            className={`grid aspect-square place-items-center rounded-full text-[0.6rem] font-medium tabular-nums transition-[background-color,color,transform] duration-300 [transition-delay:var(--d)] motion-reduce:transition-none sm:text-[0.8rem] ${
              acesa
                ? "scale-100 bg-primary text-secondary"
                : noPlano
                  ? "bg-brand-soft text-brand-strong"
                  : "scale-90 bg-background-muted text-muted-foreground"
            }`}
          >
            {i + 1}
          </span>
        );
      })}
    </div>
  );
}
