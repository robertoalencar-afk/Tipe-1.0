import { Palette } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SKINS, useSkin, type SkinId } from "@/lib/tipe/skin";
import { cn } from "@/lib/utils";

/** Amostra fixa de cada skin: papel, tinta e destaque, para escolher pelo olho. */
const AMOSTRA: Record<SkinId, [string, string, string]> = {
  tipe: ["oklch(0.968 0.002 250)", "oklch(0.2 0.04 250)", "oklch(0.77 0.14 178)"],
  duet: ["oklch(0.982 0.006 95)", "oklch(0.19 0.004 100)", "oklch(0.565 0.135 40)"],
};

/** Botão de ícone que troca a skin das áreas internas neste navegador. */
export function SkinPicker({ className }: { className?: string }) {
  const [skin, definir] = useSkin();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "grid h-9 w-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]",
          className,
        )}
        aria-label="Mudar a skin do painel"
        title="Skin do painel"
      >
        <Palette className="h-4 w-4" strokeWidth={1.75} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
          Skin do painel (só neste navegador)
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={skin} onValueChange={(v) => definir(v as SkinId)}>
          {SKINS.map((s) => (
            <DropdownMenuRadioItem key={s.id} value={s.id} className="items-start gap-3 py-2">
              <span
                className="mt-0.5 flex h-5 w-8 shrink-0 overflow-hidden rounded-md ring-1 ring-border"
                aria-hidden
              >
                {AMOSTRA[s.id].map((c) => (
                  <span key={c} className="flex-1" style={{ background: c }} />
                ))}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{s.nome}</span>
                <span className="block text-xs text-muted-foreground">{s.descricao}</span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
