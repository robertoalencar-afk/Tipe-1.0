import { HareOutline } from "../HareOutline";
import { Sublinhado } from "@/components/tipe/Rabisco";
/**
 * Moldura dos sistemas internos da Tipe (Central Tipe e Tipe Gestão).
 *
 * Um só esqueleto para os dois ambientes, no padrão do CRM (/crm): cabeçalho com a
 * marca em pílula, um grupo de navegação por pílula, as páginas do grupo ativo
 * logo abaixo, cartão de contexto (restaurante ou Tipe) à direita, botões redondos
 * de busca (Ctrl+K), atalhos (+), Lebre e conta, e gaveta no celular.
 * Os ambientes mudam só o conteúdo dos grupos.
 * Tokens: docs/design-system.md. Nada de cor nova aqui.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import {
  Bell,
  ChevronRight,
  ChevronsUpDown,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  Search,
  X,
} from "lucide-react";
import { TipeLogo } from "@/components/tipe/Logo";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { openLebre, useMascotPreference } from "@/lib/tipe/mascot-preference";
import { cn } from "@/lib/utils";

export type Icone = ComponentType<{ className?: string | undefined }>;

export type ItemNav = {
  /** Chave única; é o que `ativo` compara e o que `onNavegar` recebe. */
  k: string;
  l: string;
  i: Icone;
  /** Número à direita (pendências). Zero ou undefined não aparece. */
  badge?: number | undefined;
  /** Tom do badge: atenção (laranja) ou neutro. */
  badgeTone?: "warning" | "neutral" | undefined;
  /** Palavras extras para a busca global encontrar este item. */
  busca?: string | undefined;
  /** O que o número quer dizer (ex.: "E-mail com falha de entrega"). Aparece ao passar o mouse. */
  dica?: string | undefined;
};

/** Quem está logado: nome em destaque, função e (opcional) logomarca do restaurante. */
export type Usuario = {
  nome: string;
  avatarUrl?: string | null | undefined;
  funcao: string;
  detalhe?: string | undefined;
  logoUrl?: string | null | undefined;
};

function iniciaisDe(nome: string) {
  return (
    nome
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "?"
  );
}

function Avatar({ u, className }: { u: Usuario; className?: string }) {
  return (
    <span
      className={cn(
        "grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-brand text-xs font-semibold text-ink",
        className,
      )}
      aria-hidden
    >
      {u.avatarUrl ? (
        <img src={u.avatarUrl} alt="" className="size-full object-cover" />
      ) : (
        iniciaisDe(u.nome)
      )}
    </span>
  );
}

/** Atalho do menu da conta (perfil, segurança...). */
export type OpcaoConta = { l: string; i: Icone; onSelect: () => void };

/** Menu da conta como no Claude: avatar e nome no pé da barra; ao tocar, abre as opções para cima. */
function MenuUsuario({
  u,
  onSair,
  claro = false,
  compacto = false,
  lado = "top",
  opcoes,
}: {
  u: Usuario;
  onSair?: (() => void) | undefined;
  claro?: boolean;
  compacto?: boolean;
  lado?: "top" | "bottom";
  opcoes?: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition-colors data-[state=open]:bg-muted",
            compacto && "w-auto justify-center",
            claro ? "hover:bg-muted" : "hover:bg-white/[0.07]",
          )}
          aria-label={`Conta de ${u.nome}`}
          title={compacto ? u.nome : undefined}
        >
          <Avatar u={u} />
          <span className={cn("min-w-0 flex-1 leading-tight", compacto && "hidden")}>
            <span
              className={cn(
                "block truncate text-sm font-semibold",
                claro ? "text-foreground" : "text-white",
              )}
            >
              {u.nome}
            </span>
            <span
              className={cn(
                "block truncate text-xs",
                claro ? "text-muted-foreground" : "text-white/60",
              )}
            >
              {u.funcao}
            </span>
          </span>
          <ChevronsUpDown
            className={cn(
              "size-4 shrink-0",
              compacto && "hidden",
              claro ? "text-muted-foreground" : "text-white/50",
            )}
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={lado}
        align="start"
        sideOffset={8}
        className="w-[min(16rem,calc(100vw-1.5rem))]"
      >
        <DropdownMenuLabel className="flex items-center gap-2.5 font-normal">
          <Avatar u={u} className="size-8" />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-semibold">{u.nome}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {u.funcao}
              {u.detalhe ? ` · ${u.detalhe}` : ""}
            </span>
          </span>
        </DropdownMenuLabel>
        {opcoes && (
          <>
            <DropdownMenuSeparator />
            {opcoes}
          </>
        )}
        {onSair && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onSair} className="text-destructive focus:text-destructive">
              <LogOut className="mr-2 size-4" /> Sair
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type GrupoNav = { l: string; itens: ItemNav[] };

export type AcaoBusca = {
  k: string;
  l: string;
  grupo: string;
  i?: Icone | undefined;
  /** Texto de apoio (restaurante, e-mail…). */
  d?: string | undefined;
  onSelect: () => void;
};

/** Classe dos botões redondos do cabeçalho (mesma medida do CRM). */
const botaoRedondo =
  "relative grid size-10 shrink-0 place-items-center rounded-full bg-card text-foreground shadow-xs ring-1 ring-border transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Dica({ texto, children }: { texto: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent className="bg-popover text-popover-foreground ring-1 ring-border">
        {texto}
      </TooltipContent>
    </Tooltip>
  );
}

const dicaDo = (g: GrupoNav) =>
  g.itens
    .filter((i) => i.badge && i.dica)
    .map((i) => i.dica)
    .join(" · ") || undefined;

const pendenciasDo = (g: GrupoNav) =>
  g.itens.reduce((t, i) => t + (i.badgeTone === "warning" ? (i.badge ?? 0) : 0), 0);

function BadgeItem({ n, tom }: { n: number; tom?: "warning" | "neutral" | undefined }) {
  return (
    <span
      aria-label={tom === "warning" ? `${n} pendência${n === 1 ? "" : "s"}` : undefined}
      className={cn(
        "grid h-4 min-w-4 place-items-center rounded-full px-1 text-[0.6rem] font-bold leading-none",
        tom === "warning" ? "bg-destructive text-white" : "bg-foreground/10 text-foreground",
      )}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}

export function Shell({
  ambiente,
  mascotScope,
  contexto,
  grupos,
  ativo,
  onNavegar,
  titulo,
  descricao,
  acoes,
  rodape,
  usuario,
  onSair,
  busca,
  menuConta,
  atalhos,
  avisos,
  lebre = true,
  layout = "topo",
  guia,
  children,
}: {
  /** Nome do ambiente: "Central Tipe" ou "Tipe Gestão". */
  ambiente: string;
  mascotScope?: string;
  /** Cartão de contexto (logo e nome do restaurante, ou marca Tipe). */
  contexto?: ReactNode;
  grupos: GrupoNav[];
  ativo: string;
  onNavegar: (k: string) => void;
  titulo?: ReactNode;
  descricao?: ReactNode;
  acoes?: ReactNode;
  /** Área extra no fim da gaveta do menu. */
  rodape?: ReactNode;
  /** Pessoa logada: avatar no cabeçalho, com menu da conta e botão Sair. */
  usuario?: Usuario | undefined;
  onSair?: (() => void) | undefined;
  /** Itens extras da busca global além da navegação (registros, atalhos). */
  busca?: AcaoBusca[] | undefined;
  /** Atalhos no menu da conta (Perfil, Segurança...). */
  menuConta?: OpcaoConta[] | undefined;
  /** Ações rápidas do botão "+" (só o que a pessoa pode usar). */
  atalhos?: OpcaoConta[] | undefined;
  /** Número de avisos no botão da Lebre (a Lebre lista cada um ao abrir). Sem a prop, soma as pendências do menu. */
  avisos?: number | undefined;
  /** Mostra o botão "Conversar com a Lebre" no cabeçalho (falso onde a Lebre não está disponível). */
  lebre?: boolean | undefined;
  /** "topo": cabeçalho com pílulas (Central). "lateral": barra lateral fixa (Gestão do restaurante). */
  layout?: "topo" | "lateral" | undefined;
  /** Cartão do guia da Lebre (primeiro acesso), mostrado acima do título da página. */
  guia?: ReactNode;
  children: ReactNode;
}) {
  // Central e Gestão têm o mesmo visual: ver docs/internos/PADRAO-CENTRAL-GESTAO.md.
  const nomeAmbiente = ambiente === "Central Tipe" ? "central" : "gestão";
  const [mascotVisible, setMascotVisible] = useMascotPreference(mascotScope);
  const temPendencia = grupos.some((g) => pendenciasDo(g) > 0);
  const [gaveta, setGaveta] = useState(false);
  const [buscaAberta, setBuscaAberta] = useState(false);
  // Número no botão da Lebre: os avisos recebidos ou, sem eles, as pendências do menu.
  const totalAvisos = avisos ?? grupos.reduce((t, g) => t + pendenciasDo(g), 0);

  // Até 5 grupos cabem a partir de 1024 px; com mais, as pílulas aparecem a partir de 1280 px
  // e, abaixo disso, o menu (gaveta) mostra tudo.
  const cabe = grupos.length <= 5;
  const lateral = layout === "lateral";
  const grupoAtivo = grupos.find((g) => g.itens.some((i) => i.k === ativo)) ?? grupos[0];

  const opcoesConta = (
    <>
      {menuConta?.map((o) => (
        <DropdownMenuItem key={o.l} onSelect={o.onSelect}>
          <o.i className="mr-2 size-4" />
          {o.l}
        </DropdownMenuItem>
      ))}
      {menuConta?.length ? <DropdownMenuSeparator /> : null}
      {lebre && (
        <DropdownMenuItem onSelect={() => openLebre()}>
          <MessageSquare className="mr-2 size-4" />
          Conversar com a Lebre
        </DropdownMenuItem>
      )}
      {mascotScope && (
        <DropdownMenuItem onSelect={() => setMascotVisible(!mascotVisible)}>
          <HareOutline className="mr-2 size-4" />
          {mascotVisible ? "Esconder a Lebre" : "Mostrar a Lebre"}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={() => setBuscaAberta(true)}>
        <Search className="mr-2 size-4" />
        Buscar na {nomeAmbiente}
      </DropdownMenuItem>
    </>
  );

  // Mesmas cores do CRM (fundo claro acinzentado, cartões brancos, navy e turquesa).
  // Vai no <html> para que menus, diálogos e avisos em portal herdem os tokens.
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("crm-theme");
    return () => html.classList.remove("crm-theme");
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setBuscaAberta((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ir = useCallback(
    (k: string) => {
      onNavegar(k);
      setGaveta(false);
      setBuscaAberta(false);
      if (typeof window !== "undefined") window.scrollTo({ top: 0 });
    },
    [onNavegar],
  );

  const itensBusca = useMemo<AcaoBusca[]>(
    () => [
      ...grupos.flatMap((g) =>
        g.itens.map<AcaoBusca>((it) => ({
          k: `nav:${it.k}`,
          l: it.l,
          grupo: g.l,
          i: it.i,
          d: it.busca,
          onSelect: () => ir(it.k),
        })),
      ),
      ...(atalhos ?? []).map<AcaoBusca>((a) => ({
        k: `atalho:${a.l}`,
        l: a.l,
        grupo: "Ações rápidas",
        i: a.i,
        onSelect: () => {
          setBuscaAberta(false);
          a.onSelect();
        },
      })),
      ...(busca ?? []),
    ],
    [grupos, busca, atalhos, ir],
  );

  // Uma pílula por grupo; abre a primeira página do grupo (como no CRM).
  const pilulas = (
    <nav
      aria-label={`Áreas de ${ambiente}`}
      className={cn(
        "hidden min-w-0 max-w-full items-center gap-0.5 overflow-x-auto rounded-full bg-card p-1 shadow-xs ring-1 ring-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        cabe ? "lg:flex" : "xl:flex",
      )}
    >
      {grupos.map((g) => {
        const on = g === grupoAtivo;
        const n = pendenciasDo(g);
        return (
          <button
            key={g.l}
            type="button"
            onClick={() => ir(g.itens[0]!.k)}
            aria-current={on ? "page" : undefined}
            title={n > 0 ? dicaDo(g) : undefined}
            className={cn(
              "relative flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[0.8rem] font-medium text-muted-foreground transition-colors hover:text-foreground xl:px-4",
              on && "bg-secondary text-secondary-foreground hover:text-secondary-foreground",
            )}
          >
            {g.l}
            {n > 0 && <BadgeItem n={n} tom="warning" />}
          </button>
        );
      })}
    </nav>
  );

  // Páginas do grupo ativo, em pílulas menores sob o cabeçalho.
  const subnav = grupoAtivo ? (
    <nav
      aria-label={`Páginas de ${grupoAtivo.l}`}
      className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <ul className="flex items-center gap-1">
        {grupoAtivo.itens.map(({ k, l, i: Icon, badge, badgeTone, dica }) => {
          const on = ativo === k;
          return (
            <li key={k} className="shrink-0">
              <button
                type="button"
                onClick={() => ir(k)}
                aria-current={on ? "page" : undefined}
                title={badge ? dica : undefined}
                className={cn(
                  "flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground",
                  on && "bg-card text-foreground shadow-xs ring-1 ring-border",
                )}
              >
                <Icon className={cn("size-3.5 shrink-0", on && "text-brand-strong")} />
                {l}
                {badge ? <BadgeItem n={badge} tom={badgeTone} /> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  ) : null;

  // Navegação completa (gaveta do celular): todos os grupos e páginas.
  const navCompleta = (
    <nav aria-label={`Seções de ${ambiente}`} className="flex flex-col gap-4" data-nav-completa>
      {grupos.map((g) => (
        <div key={g.l}>
          <p className="mb-1 px-2.5 text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {g.l}
          </p>
          <ul className="space-y-0.5">
            {g.itens.map(({ k, l, i: Icon, badge, badgeTone, dica }) => {
              const on = ativo === k;
              return (
                <li key={k}>
                  <button
                    type="button"
                    onClick={() => ir(k)}
                    data-nav={k}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "flex min-h-10 w-full items-center gap-2.5 rounded-full px-3 text-left text-[0.85rem] font-medium text-foreground/80 transition-colors hover:bg-muted",
                      lateral && "min-h-9 rounded-xl",
                      on && "bg-secondary text-secondary-foreground hover:bg-secondary",
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{l}</span>
                      {badge && dica ? (
                        <span className="block truncate text-[0.7rem] font-normal opacity-70">
                          {dica}
                        </span>
                      ) : null}
                    </span>
                    {badge ? (
                      <span className="shrink-0">
                        <BadgeItem n={badge} tom={badgeTone} />
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  // Cartão de contexto em pílula (o mesmo lugar do seletor de organização do CRM).
  const chipContexto = contexto ? (
    <div className="hidden max-w-[18rem] shrink-0 items-center rounded-full bg-card py-1 pl-1 pr-3.5 shadow-xs ring-1 ring-border md:flex [&_.size-9]:size-7 [&_.size-9]:rounded-full">
      {contexto}
    </div>
  ) : null;

  // Botões redondos à direita (busca, +, Lebre e conta): iguais nos dois layouts.
  const botoesDireita = (
    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
      <Dica texto="Buscar (Ctrl K)">
        <button
          type="button"
          onClick={() => setBuscaAberta(true)}
          className={cn(botaoRedondo, !mascotScope && !lateral && "hidden sm:grid")}
          aria-label={`Buscar na ${nomeAmbiente}`}
        >
          <Search className="size-4" />
        </button>
      </Dica>
      {atalhos && atalhos.length > 0 && (
        <DropdownMenu>
          <Dica texto="Ações rápidas">
            <DropdownMenuTrigger
              className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
              aria-label="Ações rápidas"
            >
              <Plus className="size-4" />
            </DropdownMenuTrigger>
          </Dica>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              Ações rápidas
            </DropdownMenuLabel>
            {atalhos.map((a) => (
              <DropdownMenuItem key={a.l} onSelect={a.onSelect} className="gap-2 text-xs">
                <a.i className="size-3.5" />
                {a.l}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {lebre && (
        <Dica
          texto={
            totalAvisos
              ? `Conversar com a Lebre: ${totalAvisos} aviso${totalAvisos === 1 ? "" : "s"}`
              : "Conversar com a Lebre"
          }
        >
          <button
            type="button"
            onClick={() => openLebre()}
            className={cn(botaoRedondo, mascotScope && "hidden sm:grid")}
            aria-label={
              totalAvisos
                ? `Conversar com a Lebre, ${totalAvisos} aviso${totalAvisos === 1 ? "" : "s"}`
                : "Conversar com a Lebre"
            }
          >
            <MessageSquare className="size-4" />
            {totalAvisos > 0 && (
              <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[0.6rem] font-bold text-white ring-2 ring-background">
                {totalAvisos > 99 ? "99+" : totalAvisos}
              </span>
            )}
          </button>
        </Dica>
      )}
      {usuario && (
        <span className={cn(lateral && "lg:hidden")}>
          <MenuUsuario
            u={usuario}
            onSair={onSair}
            claro
            compacto
            lado="bottom"
            opcoes={opcoesConta}
          />
        </span>
      )}
    </div>
  );

  const cabecalhoPagina = (titulo || descricao) && (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 lg:mb-6">
      <div className="min-w-0">
        {titulo && (
          <h1 className="font-display text-[clamp(1.5rem,1.2rem+1vw,2.1rem)] font-medium leading-[1.08] tracking-[-0.03em]">
            <span className="relative inline-block pb-[0.14em]">
              {titulo}
              <Sublinhado className="absolute inset-x-0 -bottom-[0.06em]" />
            </span>
          </h1>
        )}
        {descricao && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{descricao}</p>}
      </div>
    </div>
  );

  const gavetaMenu = (
    <Sheet open={gaveta} onOpenChange={setGaveta}>
      <SheetContent
        side="left"
        className="w-[288px] border-0 bg-card p-0 text-foreground [&>button]:hidden"
      >
        <SheetTitle className="sr-only">Menu de {ambiente}</SheetTitle>
        <div className="flex h-16 items-center justify-between border-b border-border px-4">
          <div>
            <TipeLogo variant="dark" className="h-6" />
            <p className="mt-1 text-[11px] text-muted-foreground">{ambiente}</p>
          </div>
          <button
            type="button"
            onClick={() => setGaveta(false)}
            className="rounded-full p-2 text-muted-foreground hover:bg-muted"
            aria-label="Fechar menu"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="flex h-[calc(100%-4rem)] flex-col">
          {contexto && (
            <div className="border-b border-border px-4 py-3 text-xs text-muted-foreground">
              {contexto}
            </div>
          )}
          <div className="flex-1 overflow-y-auto px-2.5 py-3">
            {lebre && (
              <button
                type="button"
                onClick={() => {
                  setGaveta(false);
                  openLebre();
                }}
                className="mb-3 flex min-h-10 w-full items-center gap-2.5 rounded-full px-3 text-[0.85rem] font-medium hover:bg-muted"
              >
                <MessageSquare className="size-4" />
                Conversar com a Lebre
              </button>
            )}
            {navCompleta}
          </div>
          {(rodape || usuario) && (
            <div className="border-t border-border p-2">
              {usuario && <MenuUsuario u={usuario} onSair={onSair} claro opcoes={opcoesConta} />}
              {rodape}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );

  const buscaGlobal = (
    <CommandDialog open={buscaAberta} onOpenChange={setBuscaAberta}>
      <CommandInput placeholder="Para onde você quer ir?" />
      <CommandList>
        <CommandEmpty>Nada encontrado.</CommandEmpty>
        {Object.entries(
          itensBusca.reduce<Record<string, AcaoBusca[]>>((acc, it) => {
            (acc[it.grupo] ??= []).push(it);
            return acc;
          }, {}),
        ).map(([grupo, itens]) => (
          <CommandGroup key={grupo} heading={grupo}>
            {itens.map((it) => {
              const Icon = it.i;
              return (
                <CommandItem
                  key={it.k}
                  value={`${it.l} ${it.d ?? ""} ${grupo}`}
                  onSelect={it.onSelect}
                >
                  {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
                  <span className="truncate">{it.l}</span>
                  {it.d && (
                    <span className="ml-auto truncate text-xs text-muted-foreground">{it.d}</span>
                  )}
                </CommandItem>
              );
            })}
          </CommandGroup>
        ))}
      </CommandList>
    </CommandDialog>
  );

  // Gestão do restaurante: barra lateral fixa com todas as seções (pedido do Roberto em 02/12).
  if (lateral)
    return (
      <TooltipProvider delayDuration={250}>
        <div className="crm-theme min-h-dvh overflow-x-clip bg-background text-foreground lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
          <a
            href="#conteudo"
            className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-secondary focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-secondary-foreground"
          >
            Pular para o conteúdo
          </a>
          <aside
            aria-label={`Menu de ${ambiente}`}
            className="sticky top-0 hidden h-dvh flex-col border-r border-border bg-card lg:flex print:hidden"
          >
            <div className="flex h-16 shrink-0 items-center gap-2 px-5">
              <button
                type="button"
                onClick={() => ir(grupos[0]?.itens[0]?.k ?? ativo)}
                aria-label={`Tipe, início de ${ambiente}`}
              >
                <TipeLogo variant="dark" className="h-6" />
              </button>
              <span className="border-l border-border pl-2 text-[0.7rem] font-medium text-muted-foreground">
                {ambiente.replace(/^Tipe /, "")}
              </span>
            </div>
            {contexto && (
              <div className="mx-3 mb-2 rounded-2xl bg-background px-3 py-2.5 ring-1 ring-border">
                {contexto}
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-2 [scrollbar-width:thin]">
              {navCompleta}
            </div>
            {(rodape || usuario) && (
              <div className="shrink-0 border-t border-border p-2">
                {usuario && <MenuUsuario u={usuario} onSair={onSair} claro opcoes={opcoesConta} />}
                {rodape}
              </div>
            )}
          </aside>
          <div className="min-w-0">
            <header className="sticky top-0 z-30 border-b border-border/60 bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75 print:hidden">
              <div className="mx-auto flex h-16 w-full max-w-[1320px] items-center gap-2 px-3 sm:gap-3 sm:px-5 lg:px-8">
                <button
                  type="button"
                  className={cn(botaoRedondo, "lg:hidden")}
                  onClick={() => setGaveta(true)}
                  aria-label={temPendencia ? "Abrir menu, há pendências" : "Abrir menu"}
                >
                  <Menu className="size-4" />
                  {temPendencia && (
                    <span
                      aria-hidden
                      className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-destructive ring-2 ring-background"
                    />
                  )}
                </button>
                <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm text-muted-foreground">
                  <span className="hidden truncate sm:inline">{grupoAtivo?.l}</span>
                  <ChevronRight className="hidden size-3.5 shrink-0 sm:block" aria-hidden />
                  <span className="truncate font-medium text-foreground">
                    {grupoAtivo?.itens.find((i) => i.k === ativo)?.l}
                  </span>
                </span>
                {acoes && (
                  <div className="hidden shrink-0 items-center gap-1.5 md:flex">{acoes}</div>
                )}
                {botoesDireita}
              </div>
            </header>
            <main
              id="conteudo"
              className="mx-auto w-full min-w-0 max-w-[1320px] px-3 pb-24 pt-5 sm:px-5 lg:px-8 lg:pb-16 lg:pt-7"
            >
              {guia}
              {cabecalhoPagina}
              {children}
            </main>
          </div>
          {gavetaMenu}
          {buscaGlobal}
        </div>
      </TooltipProvider>
    );

  return (
    <TooltipProvider delayDuration={250}>
      <div className="crm-theme min-h-dvh overflow-x-clip bg-background text-foreground">
        <a
          href="#conteudo"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-secondary focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-secondary-foreground"
        >
          Pular para o conteúdo
        </a>
        <header className="sticky top-0 z-30 bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75 print:hidden">
          <div className="mx-auto flex h-[4.25rem] w-full max-w-[1480px] items-center gap-2 px-3 sm:gap-3 sm:px-5 lg:px-6">
            <button
              type="button"
              className={cn(botaoRedondo, cabe ? "lg:hidden" : "xl:hidden")}
              onClick={() => setGaveta(true)}
              aria-label={temPendencia ? "Abrir menu, há pendências" : "Abrir menu"}
            >
              <Menu className="size-4" />
              {temPendencia && (
                <span
                  aria-hidden
                  className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-destructive ring-2 ring-background"
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => ir(grupos[0]?.itens[0]?.k ?? ativo)}
              className="flex h-10 shrink-0 items-center gap-2 rounded-full bg-card px-4 shadow-xs ring-1 ring-border"
              aria-label={`Tipe, início de ${ambiente}`}
            >
              <TipeLogo variant="dark" className="h-6" />
              <span className="hidden border-l border-border pl-2 text-[0.7rem] font-medium text-muted-foreground xl:inline">
                {ambiente.replace(/^Tipe /, "")}
              </span>
            </button>
            <div className="flex min-w-0 flex-1 justify-center">{pilulas}</div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Dica texto="Buscar (Ctrl K)">
                <button
                  type="button"
                  onClick={() => setBuscaAberta(true)}
                  className={cn(botaoRedondo, !mascotScope && "hidden sm:grid")}
                  aria-label={`Buscar na ${nomeAmbiente}`}
                >
                  <Search className="size-4" />
                </button>
              </Dica>
              {atalhos && atalhos.length > 0 && (
                <DropdownMenu>
                  <Dica texto="Ações rápidas">
                    <DropdownMenuTrigger
                      className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
                      aria-label="Ações rápidas"
                    >
                      <Plus className="size-4" />
                    </DropdownMenuTrigger>
                  </Dica>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel className="text-xs text-muted-foreground">
                      Ações rápidas
                    </DropdownMenuLabel>
                    {atalhos.map((a) => (
                      <DropdownMenuItem key={a.l} onSelect={a.onSelect} className="gap-2 text-xs">
                        <a.i className="size-3.5" />
                        {a.l}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              {lebre && (
                <Dica
                  texto={
                    totalAvisos
                      ? `Conversar com a Lebre: ${totalAvisos} aviso${totalAvisos === 1 ? "" : "s"}`
                      : "Conversar com a Lebre"
                  }
                >
                  <button
                    type="button"
                    onClick={() => openLebre()}
                    className={cn(botaoRedondo, mascotScope && "hidden sm:grid")}
                    aria-label={
                      totalAvisos
                        ? `Conversar com a Lebre, ${totalAvisos} aviso${totalAvisos === 1 ? "" : "s"}`
                        : "Conversar com a Lebre"
                    }
                  >
                    <MessageSquare className="size-4" />
                    {totalAvisos > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[0.6rem] font-bold text-white ring-2 ring-background">
                        {totalAvisos > 99 ? "99+" : totalAvisos}
                      </span>
                    )}
                  </button>
                </Dica>
              )}
              {usuario && (
                <MenuUsuario
                  u={usuario}
                  onSair={onSair}
                  claro
                  compacto
                  lado="bottom"
                  opcoes={opcoesConta}
                />
              )}
            </div>
          </div>
          <div className="mx-auto flex w-full max-w-[1480px] items-center gap-3 px-3 pb-2 sm:px-5 lg:px-6">
            {subnav}
            {acoes && <div className="flex shrink-0 items-center gap-1.5">{acoes}</div>}
            {chipContexto}
          </div>
        </header>

        <main
          id="conteudo"
          className="mx-auto w-full min-w-0 max-w-[1480px] px-3 pb-24 pt-3 sm:px-5 lg:px-6 lg:pb-16 lg:pt-4"
        >
          {guia}
          {(titulo || descricao) && (
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3 lg:mb-6">
              <div className="min-w-0">
                {titulo && (
                  <h1 className="font-display text-[clamp(1.5rem,1.2rem+1vw,2.1rem)] font-medium leading-[1.08] tracking-[-0.03em]">
                    <span className="relative inline-block pb-[0.14em]">
                      {titulo}
                      <Sublinhado className="absolute inset-x-0 -bottom-[0.06em]" />
                    </span>
                  </h1>
                )}
                {descricao && (
                  <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{descricao}</p>
                )}
              </div>
            </div>
          )}
          {children}
        </main>
        {mascotScope && <div id={`tipe-lebre-dock-${mascotScope}`} className="@container" />}

        {/* Gaveta (celular e tablet) */}
        <Sheet open={gaveta} onOpenChange={setGaveta}>
          <SheetContent
            side="left"
            className="w-[288px] border-0 bg-card p-0 text-foreground [&>button]:hidden"
          >
            <SheetTitle className="sr-only">Menu de {ambiente}</SheetTitle>
            <div className="flex h-16 items-center justify-between border-b border-border px-4">
              <div>
                <TipeLogo variant="dark" className="h-6" />
                <p className="mt-1 text-[11px] text-muted-foreground">{ambiente}</p>
              </div>
              <button
                type="button"
                onClick={() => setGaveta(false)}
                className="rounded-full p-2 text-muted-foreground hover:bg-muted"
                aria-label="Fechar menu"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="flex h-[calc(100%-4rem)] flex-col">
              {contexto && (
                <div className="border-b border-border px-4 py-3 text-xs text-muted-foreground">
                  {contexto}
                </div>
              )}
              <div className="flex-1 overflow-y-auto px-2.5 py-3">
                {lebre && (
                  <button
                    type="button"
                    onClick={() => {
                      setGaveta(false);
                      openLebre();
                    }}
                    className="mb-3 flex min-h-10 w-full items-center gap-2.5 rounded-full px-3 text-[0.85rem] font-medium hover:bg-muted"
                  >
                    <MessageSquare className="size-4" />
                    Conversar com a Lebre
                  </button>
                )}
                {navCompleta}
              </div>
              {(rodape || usuario) && (
                <div className="border-t border-border p-2">
                  {usuario && (
                    <MenuUsuario u={usuario} onSair={onSair} claro opcoes={opcoesConta} />
                  )}
                  {rodape}
                </div>
              )}
            </div>
          </SheetContent>
        </Sheet>

        {/* Busca global */}
        <CommandDialog open={buscaAberta} onOpenChange={setBuscaAberta}>
          <CommandInput placeholder="Para onde você quer ir?" />
          <CommandList>
            <CommandEmpty>Nada encontrado.</CommandEmpty>
            {Object.entries(
              itensBusca.reduce<Record<string, AcaoBusca[]>>((acc, it) => {
                (acc[it.grupo] ??= []).push(it);
                return acc;
              }, {}),
            ).map(([grupo, itens]) => (
              <CommandGroup key={grupo} heading={grupo}>
                {itens.map((it) => {
                  const Icon = it.i;
                  return (
                    <CommandItem
                      key={it.k}
                      value={`${it.l} ${it.d ?? ""} ${grupo}`}
                      onSelect={it.onSelect}
                    >
                      {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
                      <span className="truncate">{it.l}</span>
                      {it.d && (
                        <span className="ml-auto truncate text-xs text-muted-foreground">
                          {it.d}
                        </span>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}
          </CommandList>
        </CommandDialog>
      </div>
    </TooltipProvider>
  );
}
