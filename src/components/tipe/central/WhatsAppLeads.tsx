import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Check,
  CheckCheck,
  Clock3,
  Copy,
  FileText,
  Flame,
  Hand,
  Link2,
  MessageSquareText,
  MoreVertical,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  SendHorizontal,
  UserPlus,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Aviso, Campo, StatusBadge, iniciais, inputCls, type Tone } from "@/components/tipe/painel/ui";
import {
  criarLeadWa,
  sendWaReply,
  setWaLebre,
  updateWaConversation,
  type getComunicacao,
} from "@/lib/tipe/central.functions";
import {
  ENTRADAS,
  MODELOS_META,
  NUMERO_COMERCIAL,
  linkEntrada,
} from "@/lib/tipe/crm/lebre-whatsapp";
import { textoLegivel } from "@/lib/tipe/crm/whatsapp";


type Com = Awaited<ReturnType<typeof getComunicacao>>;
type Conv = Com["conversas"][number] & Record<string, any>;
type Filtro = "todas" | "naolidas" | "voce" | "lebre" | "quentes" | "demos" | "resolvidas";

const TEMP: Record<string, { l: string; tone: Tone }> = {
  quente: { l: "Quente", tone: "error" },
  morno: { l: "Morno", tone: "warning" },
  frio: { l: "Frio", tone: "neutral" },
};
const ETAPAS = [
  ["novo", "Novo contato"],
  ["qualificando", "Qualificando"],
  ["qualificado", "Qualificado"],
  ["demo", "Demonstração"],
  ["cliente", "Cliente"],
  ["perdido", "Sem interesse"],
] as const;
const ORIGEM: Record<string, string> = {
  site: "Site",
  instagram: "Instagram",
  qr: "QR impresso",
  indicacao: "Indicação",
  prospeccao: "Prospecção",
  anuncio: "Anúncio",
};
const CAMPOS_FICHA: [string, string][] = [
  ["nome", "Nome"],
  ["restaurante", "Restaurante"],
  ["tipo", "Tipo de casa"],
  ["cidade", "Cidade"],
  ["bairro", "Bairro"],
  ["mesas", "Mesas"],
  ["pdv", "PDV"],
  ["dor", "Maior dor"],
  ["interesse", "Interesse"],
  ["demo", "Demonstração"],
  ["email", "E-mail"],
];

/** Respostas prontas da equipe, escritas como gente escreve. O texto vai para a caixa e pode ser editado. */
const RAPIDAS = [
  {
    l: "Confirmar demo",
    t: "Perfeito! Fica confirmada nossa conversa para {horário}. Te mando o link da videochamada por aqui alguns minutos antes. Qualquer imprevisto, é só me avisar.",
  },
  {
    l: "Simulador",
    t: "Se quiser ver como fica para o seu cliente, dá para testar agora pelo celular: tipe.digital/simulador. Depois me conta o que achou.",
  },
  { l: "Pedir e-mail", t: "Qual o melhor e-mail para eu te enviar o convite da demonstração?" },
  {
    l: "Planos",
    t: "Os planos são por número de mesas, sem taxa da Tipe por transação: Essencial R$ 79, Profissional R$ 119 e Premium R$ 179 por mês. Quantas mesas tem a casa hoje?",
  },
  {
    l: "Retomar",
    t: "Oi! Passando para saber se ficou alguma dúvida. Se fizer sentido, separo 20 minutos para te mostrar a Tipe funcionando no seu salão.",
  },
];

const janelaAberta = (c: Conv | undefined) =>
  Boolean(c?.last_inbound_at && Date.now() - new Date(c.last_inbound_at).getTime() < 24 * 3600e3);
const telefone = (p: string) => {
  const n = p.startsWith("55") ? p.slice(2) : p;
  if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
  if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return `+${p}`;
};
const copiar = (t: string, ok = "Copiado") =>
  navigator.clipboard.writeText(t).then(
    () => toast.success(ok),
    () => toast.error("Não foi possível copiar"),
  );


// ---------- Datas no padrão de mensageiro: hora hoje, "Ontem", dia da semana, data ----------
const DIA = 864e5;
const inicioDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const diasAtras = (iso: string) => Math.round((inicioDia(new Date()) - inicioDia(new Date(iso))) / DIA);
const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
function quandoLista(iso: string) {
  const n = diasAtras(iso);
  if (n <= 0) return hhmm(iso);
  if (n === 1) return "Ontem";
  if (n < 7) return new Date(iso).toLocaleDateString("pt-BR", { weekday: "long" });
  return new Date(iso).toLocaleDateString("pt-BR");
}
function rotuloDia(iso: string) {
  const n = diasAtras(iso);
  if (n <= 0) return "Hoje";
  if (n === 1) return "Ontem";
  const d = new Date(iso);
  const t =
    n < 7
      ? d.toLocaleDateString("pt-BR", { weekday: "long" })
      : d.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Papel de parede da conversa: tom quente bem leve com pontilhado discreto, feito só com tokens. */
const FUNDO_CONVERSA = {
  backgroundColor: "color-mix(in oklab, var(--highlight) 7%, var(--background))",
  backgroundImage:
    "radial-gradient(color-mix(in oklab, var(--foreground) 8%, transparent) 1px, transparent 1.3px)",
  backgroundSize: "22px 22px",
} as const;

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

function IconBtn({
  label,
  onClick,
  children,
  className,
  disabled,
}: {
  label: string;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        "grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-5",
        className,
      )}
    >
      {children}
    </button>
  );
}

function Foto({ nome, className }: { nome: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        "grid shrink-0 place-items-center rounded-full bg-brand-soft font-semibold text-brand-strong",
        className,
      )}
    >
      {/[a-zA-ZÀ-ú]/.test(nome) ? iniciais(nome) : <UserRound className="size-[55%]" />}
    </span>
  );
}

function Ticks({ status, className }: { status: string; className?: string }) {
  const c = cx("size-4 shrink-0", className);
  if (status === "read") return <CheckCheck role="img" aria-label="Lida" className={cx(c, "text-info")} />;
  if (status === "delivered") return <CheckCheck role="img" aria-label="Entregue" className={c} />;
  if (status === "sent") return <Check role="img" aria-label="Enviada" className={c} />;
  if (status === "queued") return <Clock3 role="img" aria-label="Na fila" className={cx(c, "size-3.5")} />;
  if (status === "failed")
    return <AlertCircle role="img" aria-label="Não enviada" className={cx(c, "text-destructive")} />;
  return null;
}

type Painel = "indicadores" | "entradas" | "modelos";

export function WhatsAppLeads({
  d,
  conversaId,
  abrir,
  fundador,
  abrirLead,
  carregando,
}: {
  d: Com;
  conversaId: string | undefined;
  abrir: (c: string | undefined) => void;
  fundador: boolean;
  abrirLead: (id: string) => void;
  carregando?: boolean;
}) {
  const qc = useQueryClient();
  const inv = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["central-com"] }),
      qc.invalidateQueries({ queryKey: ["central-dash"] }),
    ]);
  const conversas = d.conversas as Conv[];
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [busca, setBusca] = useState("");
  const [painel, setPainel] = useState<Painel | null>(null);
  const [ficha, setFicha] = useState(false);
  const lebreGeral = d.lebre.ativa;
  const ligar = useServerFn(setWaLebre);
  const mLebre = useMutation({
    mutationFn: (ativa: boolean) => ligar({ data: { ativa } }),
    onSuccess: (_r, ativa) => {
      toast.success(ativa ? "A Lebre voltou a atender" : "Atendimento automático pausado");
      inv();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const n = useMemo(() => {
    const semana = Date.now() - 7 * 864e5;
    const novas = conversas.filter((c) => new Date(c.created_at).getTime() > semana);
    const tempos = conversas
      .filter((c) => c.primeira_resposta_at && c.created_at)
      .map(
        (c) =>
          (new Date(c.primeira_resposta_at).getTime() - new Date(c.created_at).getTime()) / 1000,
      )
      .filter((s) => s >= 0)
      .sort((a, b) => a - b);
    return {
      novas: novas.length,
      naolidas: conversas.filter((c) => c.unread > 0).length,
      voce: conversas.filter((c) => c.precisa_humano && c.status !== "resolved").length,
      lebre: conversas.filter((c) => c.lebre_ativa && !c.optout && c.status !== "resolved").length,
      quentes: conversas.filter((c) => c.temperatura === "quente" && c.status !== "resolved")
        .length,
      demos: conversas.filter((c) => c.etapa === "demo").length,
      resolvidas: conversas.filter((c) => c.status === "resolved").length,
      leads: novas.filter((c) => c.lead_id).length,
      mediana: tempos.length ? tempos[Math.floor(tempos.length / 2)]! : null,
    };
  }, [conversas]);

  const lista = conversas
    .filter((c) => {
      if (filtro === "naolidas") return c.unread > 0;
      if (filtro === "voce") return c.precisa_humano && c.status !== "resolved";
      if (filtro === "lebre") return c.lebre_ativa && !c.optout && c.status !== "resolved";
      if (filtro === "quentes") return c.temperatura === "quente" && c.status !== "resolved";
      if (filtro === "demos") return c.etapa === "demo";
      if (filtro === "resolvidas") return c.status === "resolved";
      return true;
    })
    .filter((c) => {
      if (!busca) return true;
      const b = busca.toLowerCase();
      return (
        String(c.name ?? "")
          .toLowerCase()
          .includes(b) ||
        String(c.ficha?.restaurante ?? "")
          .toLowerCase()
          .includes(b) ||
        c.phone.includes(busca.replace(/\D/g, "") || "§")
      );
    })
    .sort(
      (a, b) =>
        Number(b.precisa_humano && b.status !== "resolved") -
          Number(a.precisa_humano && a.status !== "resolved") ||
        String(b.last_message_at ?? "").localeCompare(String(a.last_message_at ?? "")),
    );

  const conv = conversas.find((c) => c.id === conversaId);
  const tempo =
    n.mediana === null
      ? "—"
      : n.mediana < 60
        ? `${Math.round(n.mediana)} s`
        : n.mediana < 3600
          ? `${Math.round(n.mediana / 60)} min`
          : `${Math.round(n.mediana / 3600)} h`;

  const FILTROS: [Filtro, string, number?][] = [
    ["todas", "Tudo"],
    ["naolidas", "Não lidas", n.naolidas],
    ["voce", "Precisam de você", n.voce],
    ["lebre", "Com a Lebre", n.lebre],
    ["quentes", "Quentes", n.quentes],
    ["demos", "Demonstrações", n.demos],
    ["resolvidas", "Resolvidas"],
  ];
  const filtrar = (f: Filtro) => {
    setFiltro(f);
    setPainel(null);
  };

  return (
    <div className="space-y-3">
      {!d.config.whatsappWebhook && (
        <Aviso tone="warning">
          O número {telefone(NUMERO_COMERCIAL)} ainda não está ligado à Central. Assim que as
          credenciais da Meta estiverem no ambiente de produção, as conversas aparecem aqui. Nenhuma
          conversa é inventada.
        </Aviso>
      )}

      <div className="relative flex h-[calc(100dvh-10rem)] min-h-[480px] overflow-hidden rounded-xl border border-border bg-card shadow-sm lg:h-[calc(100dvh-13rem)]">
        {/* Painel esquerdo: lista de conversas ou gaveta de ferramentas */}
        <aside
          aria-label="Conversas"
          className="flex w-full min-w-0 flex-col border-border lg:w-[360px] lg:shrink-0 lg:border-r xl:w-[400px]"
        >
          {painel ? (
            <Gaveta
              titulo={
                painel === "indicadores"
                  ? "Indicadores"
                  : painel === "entradas"
                    ? "Portas de entrada"
                    : "Modelos para aprovar na Meta"
              }
              voltar={() => setPainel(null)}
            >
              {painel === "indicadores" && (
                <ul className="-mx-4 divide-y divide-border">
                  {(
                    [
                      [Hand, "Precisam de você", n.voce, "Conversas na fila da equipe", "voce"],
                      [MessageSquareText, "Novas em 7 dias", n.novas, `${n.leads} viraram lead`, "todas"],
                      [Flame, "Leads quentes", n.quentes, "Prontos para a demonstração", "quentes"],
                      [Users, "Demonstrações pedidas", n.demos, "Confirme o horário por aqui", "demos"],
                      [Clock3, "Primeira resposta", tempo, "Tempo mediano", null],
                    ] as const
                  ).map(([I, l, v, h, f]) => (
                    <li key={l}>
                      <button
                        type="button"
                        disabled={!f}
                        onClick={() => f && filtrar(f)}
                        className="flex w-full items-center gap-4 px-4 py-3.5 text-left hover:bg-muted/60 disabled:hover:bg-transparent"
                      >
                        <span className="grid size-10 place-items-center rounded-full bg-brand-soft text-brand-strong">
                          <I className="size-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px]">{l}</span>
                          <span className="block text-xs text-muted-foreground">{h}</span>
                        </span>
                        <span className="font-display text-xl font-semibold tabular-nums">{v}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {painel === "entradas" && <Entradas />}
              {painel === "modelos" && <ModelosMeta />}
            </Gaveta>
          ) : (
            <>
              <header className="flex h-14 shrink-0 items-center gap-1 pl-4 pr-2">
                <h2 className="flex-1 font-display text-xl font-semibold tracking-tight">Conversas</h2>
                <IconBtn label="Indicadores" onClick={() => setPainel("indicadores")}>
                  <BarChart3 />
                </IconBtn>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label="Mais opções"
                    title="Mais opções"
                    className="grid size-10 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 data-[state=open]:bg-muted"
                  >
                    <MoreVertical className="size-5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-60">
                    <DropdownMenuItem onSelect={() => setPainel("indicadores")}>
                      <BarChart3 className="size-4" /> Indicadores
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setPainel("entradas")}>
                      <QrCode className="size-4" /> Portas de entrada (links e QR)
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setPainel("modelos")}>
                      <FileText className="size-4" /> Modelos da Meta
                    </DropdownMenuItem>
                    {fundador && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          disabled={mLebre.isPending}
                          onSelect={() => mLebre.mutate(!lebreGeral)}
                        >
                          <img src="/marca/lebre-esperando.webp" alt="" className="size-4 rounded-full" />
                          {lebreGeral ? "Pausar a Lebre" : "Ligar a Lebre"}
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </header>

              <div className="mx-3 mb-2 flex items-center gap-3 rounded-lg bg-brand-soft/70 px-3 py-2">
                <img
                  src="/marca/lebre-esperando.webp"
                  alt=""
                  className="size-9 shrink-0 rounded-full bg-card object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {lebreGeral ? "Lebre atendendo 24 horas" : "Atendimento automático pausado"}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {telefone(NUMERO_COMERCIAL)} ·{" "}
                    {lebreGeral ? "chama você quando precisa" : "tudo vai para a equipe"}
                  </p>
                </div>
                {fundador && (
                  <Switch
                    checked={lebreGeral}
                    disabled={mLebre.isPending}
                    onCheckedChange={(v) => mLebre.mutate(v)}
                    aria-label="Lebre atende o WhatsApp"
                  />
                )}
              </div>

              <div className="px-3 pb-2">
                <label className="flex h-9 items-center gap-3 rounded-lg bg-muted px-3 text-sm focus-within:ring-2 focus-within:ring-brand/40">
                  <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <input
                    type="text"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Pesquisar nome, casa ou número"
                    aria-label="Pesquisar conversas"
                    className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
                  />
                  {busca && (
                    <button type="button" onClick={() => setBusca("")} aria-label="Limpar pesquisa">
                      <X className="size-4 text-muted-foreground" />
                    </button>
                  )}
                </label>
              </div>

              <div
                role="group"
                aria-label="Filtro de conversas"
                className="flex shrink-0 gap-2 overflow-x-auto px-3 pb-2 [scrollbar-width:none]"
              >
                {FILTROS.map(([k, l, num]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={filtro === k}
                    onClick={() => setFiltro(k)}
                    className={cx(
                      "shrink-0 rounded-full px-3 py-1 text-[13px] transition-colors",
                      filtro === k
                        ? "bg-brand-soft font-medium text-brand-strong"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {l}
                    {num ? ` ${num}` : ""}
                  </button>
                ))}
              </div>

              <ul className="min-h-0 flex-1 overflow-y-auto border-t border-border">
                {lista.length === 0 && (
                  <li className="px-6 py-12 text-center text-sm text-muted-foreground">
                    {conversas.length === 0
                      ? "Quando alguém escrever para o número da Tipe, a conversa aparece aqui."
                      : busca
                        ? "Nenhuma conversa encontrada para essa pesquisa."
                        : "Nenhuma conversa neste filtro."}
                  </li>
                )}
                {lista.map((c) => (
                  <ItemConversa
                    key={c.id}
                    c={c}
                    ativo={c.id === conversaId}
                    onClick={() => abrir(c.id)}
                  />
                ))}
              </ul>
            </>
          )}
        </aside>

        {/* Conversa aberta (no celular, ocupa a tela inteira) */}
        <section
          aria-label="Conversa"
          className={
            conv
              ? "fixed inset-0 z-40 flex min-w-0 flex-1 flex-col bg-card lg:static lg:z-auto"
              : "hidden min-w-0 flex-1 lg:flex"
          }
        >
          {conv ? (
            <Chat
              key={conv.id}
              d={d}
              conv={conv}
              carregando={Boolean(carregando)}
              voltar={() => {
                setFicha(false);
                abrir(undefined);
              }}
              inv={inv}
              abrirFicha={() => setFicha(true)}
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 border-b-[6px] border-brand bg-muted/40 p-10 text-center">
              <img
                src="/marca/lebre-esperando.webp"
                alt=""
                className="size-28 rounded-full bg-brand-soft object-cover"
              />
              <h2 className="font-display text-3xl font-light tracking-tight">
                WhatsApp comercial da Tipe
              </h2>
              <p className="max-w-md text-sm text-muted-foreground">
                Responda aqui os restaurantes que escrevem para {telefone(NUMERO_COMERCIAL)}. A
                Lebre atende 24 horas e chama você quando a conversa precisa de uma pessoa.
              </p>
              {n.voce > 0 && filtro !== "voce" && (
                <Button variant="outline" className="rounded-full" onClick={() => setFiltro("voce")}>
                  <Hand className="size-4" /> Ver{" "}
                  {n.voce === 1 ? "1 conversa que precisa" : `${n.voce} conversas que precisam`} de
                  você
                </Button>
              )}
            </div>
          )}
        </section>

        {/* Dados do contato (ficha do lead) */}
        {conv && ficha && (
          <aside
            aria-label="Dados do contato"
            className="fixed inset-0 z-50 flex flex-col bg-card lg:absolute lg:inset-y-0 lg:left-auto lg:right-0 lg:z-20 lg:w-[380px] lg:border-l lg:border-border lg:shadow-xl xl:static xl:z-auto xl:w-[360px] xl:shrink-0 xl:shadow-none"
          >
            <Ficha key={conv.id} conv={conv} inv={inv} abrirLead={abrirLead} fechar={() => setFicha(false)} />
          </aside>
        )}
      </div>
    </div>
  );
}

function ItemConversa({ c, ativo, onClick }: { c: Conv; ativo: boolean; onClick: () => void }) {
  const u = c.ultima as { body: string; direction: string; status: string; autor: string | null; type: string } | null;
  const nome = c.name ?? telefone(c.phone);
  const precisa = c.precisa_humano && c.status !== "resolved";
  const previa = u
    ? `${u.direction === "out" && u.autor === "lebre" ? "Lebre: " : ""}${u.body || (u.type !== "text" ? `[${u.type}]` : "")}`
    : c.ficha?.restaurante
      ? `${c.ficha.restaurante}${c.ficha.cidade ? ` · ${c.ficha.cidade}` : ""}`
      : telefone(c.phone);
  return (
    <li className="group">
      <button
        type="button"
        onClick={onClick}
        aria-current={ativo ? "true" : undefined}
        className={cx(
          "flex w-full items-center gap-3 pl-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-none",
          ativo && "bg-muted",
        )}
      >
        <Foto nome={nome} className="size-12 text-sm" />
        <span className="flex min-w-0 flex-1 flex-col justify-center border-b border-border/70 py-3 pr-3 group-last:border-b-0">
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate text-[15px] text-foreground">{nome}</span>
            {c.last_message_at && (
              <span
                className={cx(
                  "shrink-0 text-xs",
                  c.unread > 0 ? "font-medium text-brand-strong" : "text-muted-foreground",
                )}
              >
                {quandoLista(c.last_message_at)}
              </span>
            )}
          </span>
          <span className="mt-0.5 flex items-center gap-1.5">
            <span className="flex min-w-0 flex-1 items-center gap-1 text-sm text-muted-foreground">
              {u?.direction === "out" && <Ticks status={u.status} />}
              <span className="truncate">{previa}</span>
            </span>
            {c.optout && <span className="shrink-0 text-[11px] text-muted-foreground">saiu da lista</span>}
            {c.status === "resolved" && !c.optout && (
              <Check role="img" aria-label="Resolvida" className="size-4 shrink-0 text-muted-foreground" />
            )}
            {precisa && <Hand role="img" aria-label="Precisa de você" className="size-4 shrink-0 text-warning" />}
            {c.temperatura === "quente" && c.status !== "resolved" && (
              <Flame role="img" aria-label="Lead quente" className="size-4 shrink-0 text-highlight" />
            )}
            {c.unread > 0 && (
              <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-brand-strong px-1.5 text-[11px] font-semibold text-white">
                {c.unread}
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}

function Gaveta({ titulo, voltar, children }: { titulo: string; voltar: () => void; children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-2">
        <IconBtn label="Voltar para as conversas" onClick={voltar}>
          <ArrowLeft />
        </IconBtn>
        <h2 className="truncate text-base font-semibold">{titulo}</h2>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
    </div>
  );
}

function Chat({
  d,
  conv,
  voltar,
  inv,
  abrirFicha,
  carregando,
}: {
  d: Com;
  conv: Conv;
  voltar: () => void;
  inv: () => Promise<unknown>;
  abrirFicha: () => void;
  carregando: boolean;
}) {
  const [texto, setTexto] = useState("");
  const [rapidas, setRapidas] = useState(false);
  const janela = janelaAberta(conv);
  const responder = useServerFn(sendWaReply);
  const atualizar = useServerFn(updateWaConversation);
  const caixa = useRef<HTMLTextAreaElement>(null);
  const rolagem = useRef<HTMLDivElement>(null);
  const msgs = (d.mensagens as any[]).filter((m) => m.conversation_id === conv.id);

  const mEnviar = useMutation({
    mutationFn: () => responder({ data: { conversaId: conv.id, body: texto } }),
    onSuccess: () => {
      setTexto("");
      inv();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const mConv = useMutation({
    mutationFn: (v: {
      id: string;
      lebreAtiva?: boolean;
      status?: "open" | "waiting" | "resolved";
      lida?: boolean;
    }) => atualizar({ data: v }),
    onSuccess: () => inv(),
    onError: (e: Error) => toast.error(e.message),
  });
  // Abrir a conversa marca como lida, como em qualquer mensageiro.
  useEffect(() => {
    if (conv.unread > 0) mConv.mutate({ id: conv.id, lida: true });
  }, [conv.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // Rola só a área das mensagens (scrollIntoView também rolaria a página inteira).
    const el = rolagem.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs.length]);
  useEffect(() => {
    const t = caixa.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${Math.min(t.scrollHeight, 144)}px`;
  }, [texto]);

  const podeEnviar = janela && d.config.whatsappEnvio && !conv.optout;
  const nome = conv.name ?? telefone(conv.phone);
  const atendendo = conv.optout
    ? "Pediu para não receber mensagens"
    : conv.status === "resolved"
      ? "Conversa resolvida"
      : conv.lebre_ativa
        ? "Lebre atendendo"
        : "Equipe atendendo";
  const motivoBloqueio = conv.optout
    ? "Contato fora da lista: ninguém da Tipe deve escrever para ele."
    : !d.config.whatsappEnvio
      ? "Envio pelo WhatsApp ainda não conectado (credenciais da Meta)."
      : !janela
        ? "Mais de 24 h sem mensagem do cliente: a Meta só aceita um modelo aprovado."
        : null;

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-1 border-b border-border bg-card pl-1 pr-2 sm:pl-3">
        <IconBtn label="Voltar para as conversas" onClick={voltar} className="lg:hidden">
          <ArrowLeft />
        </IconBtn>
        <button
          type="button"
          onClick={abrirFicha}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1 pr-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
          aria-label={`Dados do contato de ${nome}`}
        >
          <Foto nome={nome} className="size-10 text-xs" />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-medium leading-tight">{nome}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {atendendo} · {telefone(conv.phone)}
            </span>
          </span>
        </button>
        {!conv.optout && conv.status !== "resolved" &&
          (conv.lebre_ativa ? (
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              disabled={mConv.isPending}
              onClick={() => mConv.mutate({ id: conv.id, lebreAtiva: false })}
              title="Assumir conversa"
            >
              <Hand className="size-4" /> <span className="hidden sm:inline">Assumir</span>
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full"
              disabled={mConv.isPending || !d.lebre.ativa}
              onClick={() => mConv.mutate({ id: conv.id, lebreAtiva: true })}
              title="Devolver para a Lebre"
            >
              <RotateCcw className="size-4" /> <span className="hidden sm:inline">Devolver à Lebre</span>
            </Button>
          ))}
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Mais opções da conversa"
            title="Mais opções"
            className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 data-[state=open]:bg-muted"
          >
            <MoreVertical className="size-5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onSelect={abrirFicha}>
              <UserRound className="size-4" /> Dados do contato
            </DropdownMenuItem>
            {conv.status !== "resolved" ? (
              <DropdownMenuItem onSelect={() => mConv.mutate({ id: conv.id, status: "resolved" })}>
                <CheckCheck className="size-4" /> Marcar como resolvida
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={() => mConv.mutate({ id: conv.id, status: "open" })}>
                <RotateCcw className="size-4" /> Reabrir conversa
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={voltar}>
              <X className="size-4" /> Fechar conversa
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {conv.precisa_humano && conv.status !== "resolved" && (
        <div className="flex shrink-0 items-start gap-2 border-b border-border bg-warning/10 px-4 py-2 text-sm">
          <Hand className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <span>
            <strong>Precisa de você:</strong>{" "}
            {conv.motivo_humano ?? "a Lebre passou a conversa para a equipe"}.
          </span>
        </div>
      )}

      <div ref={rolagem} className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-[6%]" style={FUNDO_CONVERSA}>
        <ol className="flex flex-col" aria-live="polite" aria-label={`Mensagens com ${nome}`}>
          <li className="mb-2 flex justify-center">
            <span className="max-w-[90%] rounded-lg bg-[color-mix(in_oklab,var(--warning)_18%,var(--card))] px-3 py-1.5 text-center text-xs text-foreground/75 shadow-sm">
              Conversa pelo WhatsApp oficial da Tipe
              {conv.origem ? ` · chegou por ${ORIGEM[conv.origem] ?? conv.origem}` : ""}
            </span>
          </li>
          {carregando && msgs.length === 0 && (
            <li className="my-6 flex justify-center">
              <span className="rounded-lg bg-card px-3 py-1.5 text-xs text-muted-foreground shadow-sm">
                Carregando mensagens…
              </span>
            </li>
          )}
          {msgs.map((m, i) => {
            const ant = msgs[i - 1];
            const out = m.direction === "out";
            const novoDia = !ant || inicioDia(new Date(ant.at)) !== inicioDia(new Date(m.at));
            const primeiro =
              novoDia || ant.direction !== m.direction || (out && (ant.autor ?? "") !== (m.autor ?? ""));
            return (
              <MensagemItem key={m.id} m={m} out={out} primeiro={primeiro} novoDia={novoDia} />
            );
          })}
        </ol>
      </div>

      <footer className="shrink-0 border-t border-border bg-muted/60 px-2 py-2 sm:px-4">
        {motivoBloqueio && (
          <p className="mb-2 rounded-lg bg-card px-3 py-2 text-center text-xs text-muted-foreground">
            {motivoBloqueio}
          </p>
        )}
        <form
          className="flex items-end gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (texto.trim() && podeEnviar) mEnviar.mutate();
          }}
        >
          <Popover open={rapidas} onOpenChange={setRapidas}>
            <PopoverTrigger
              disabled={!podeEnviar}
              aria-label="Respostas rápidas"
              title="Respostas rápidas"
              className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:opacity-40 data-[state=open]:rotate-45"
            >
              <Plus className="size-6" />
            </PopoverTrigger>
            <PopoverContent side="top" align="start" className="w-80 p-1">
              <p className="px-3 pb-1 pt-2 text-xs font-medium text-muted-foreground">Respostas rápidas</p>
              <ul>
                {RAPIDAS.map((r) => (
                  <li key={r.l}>
                    <button
                      type="button"
                      onClick={() => {
                        setTexto(r.t.replace("{horário}", conv.ficha?.demo ?? "o horário combinado"));
                        setRapidas(false);
                        caixa.current?.focus();
                      }}
                      className="w-full rounded-md px-3 py-2 text-left hover:bg-muted"
                    >
                      <span className="block text-sm font-medium">{r.l}</span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">{r.t}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
          <textarea
            ref={caixa}
            rows={1}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (texto.trim() && podeEnviar) mEnviar.mutate();
              }
            }}
            placeholder={podeEnviar ? "Digite uma mensagem" : "Envio indisponível nesta conversa"}
            disabled={!podeEnviar}
            maxLength={4000}
            aria-label="Mensagem"
            className="min-h-10 flex-1 resize-none rounded-lg bg-card px-3 py-2.5 text-[15px] leading-5 outline-none ring-1 ring-border/60 placeholder:text-muted-foreground focus:ring-2 focus:ring-brand/40 disabled:opacity-60"
          />
          <button
            type="submit"
            aria-label="Enviar"
            title="Enviar"
            disabled={!podeEnviar || !texto.trim() || mEnviar.isPending}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-strong text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:opacity-40"
          >
            <SendHorizontal className="size-5" />
          </button>
        </form>
        {podeEnviar && conv.lebre_ativa && (
          <p className="mt-1 px-12 text-[11px] text-muted-foreground">
            Ao enviar, você assume a conversa e a Lebre para de responder este contato.
          </p>
        )}
      </footer>
    </>
  );
}

function MensagemItem({ m, out, primeiro, novoDia }: { m: any; out: boolean; primeiro: boolean; novoDia: boolean }) {
  return (
    <>
      {novoDia && (
        <li className="my-2 flex justify-center">
          <span className="rounded-lg bg-card px-3 py-1 text-xs text-muted-foreground shadow-sm">
            {rotuloDia(m.at)}
          </span>
        </li>
      )}
      <li className={cx("flex", out ? "justify-end" : "justify-start", primeiro ? "mt-2.5" : "mt-0.5")}>
        <div
          className={cx(
            "relative max-w-[85%] rounded-lg px-2.5 pb-1.5 pt-1.5 text-[14.5px] leading-[1.35] text-foreground shadow-[0_1px_0.5px_rgb(0_0_0/0.13)] sm:max-w-[65%]",
            out ? "bg-brand-soft" : "bg-card",
            primeiro && (out ? "rounded-tr-none" : "rounded-tl-none"),
          )}
        >
          {primeiro && (
            <svg
              aria-hidden
              viewBox="0 0 8 13"
              className={cx(
                "absolute top-0 h-[13px] w-2",
                out ? "-right-2 text-brand-soft" : "-left-2 text-card",
              )}
            >
              <path fill="currentColor" d={out ? "M8 0H0V12Z" : "M0 0H8V12Z"} />
            </svg>
          )}
          {out && primeiro && (
            <p className="text-[12.5px] font-medium text-brand-strong">
              {m.autor === "lebre" ? "Lebre" : "Equipe Tipe"}
            </p>
          )}
          <span className="whitespace-pre-wrap break-words">
            {textoLegivel(m.body) || (m.type && m.type !== "text" ? `[${m.type}]` : "")}
          </span>
          <span className="float-right ml-3 mt-1.5 flex translate-y-1 items-center gap-1 text-[11px] leading-none text-muted-foreground">
            {hhmm(m.at)}
            {out && <Ticks status={m.status} className="size-[15px]" />}
          </span>
        </div>
      </li>
      {m.error && (
        <li className={cx("mt-0.5 flex", out ? "justify-end" : "justify-start")}>
          <span className="max-w-[85%] text-[11px] text-destructive sm:max-w-[65%]">Não enviada: {m.error}</span>
        </li>
      )}
    </>
  );
}

function Ficha({
  conv,
  inv,
  abrirLead,
  fechar,
}: {
  conv: Conv;
  inv: () => Promise<unknown>;
  abrirLead: (id: string) => void;
  fechar: () => void;
}) {
  const f = (conv.ficha ?? {}) as Record<string, any>;
  const atualizar = useServerFn(updateWaConversation);
  const criar = useServerFn(criarLeadWa);
  const [form, setForm] = useState<{
    nome: string;
    restaurante: string;
    email: string;
    cidade: string;
  } | null>(null);
  const mEtapa = useMutation({
    mutationFn: (etapa: string) => atualizar({ data: { id: conv.id, etapa: etapa as any } }),
    onSuccess: () => inv(),
    onError: (e: Error) => toast.error(e.message),
  });
  const mLead = useMutation({
    mutationFn: () => criar({ data: { id: conv.id, ...form!, cidade: form!.cidade || undefined } }),
    onSuccess: (r) => {
      toast.success("Lead criado no CRM");
      setForm(null);
      inv();
      abrirLead(r.leadId);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const preenchidos = CAMPOS_FICHA.filter(([k]) => f[k] !== undefined && f[k] !== "");
  const nome = conv.name ?? telefone(conv.phone);

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-2">
        <IconBtn label="Fechar dados do contato" onClick={fechar}>
          <X />
        </IconBtn>
        <h2 className="text-base font-semibold">Dados do contato</h2>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto bg-muted/50">
        <section className="flex flex-col items-center gap-1 bg-card px-6 pb-5 pt-6 text-center">
          <Foto nome={nome} className="mb-2 size-24 text-2xl" />
          <p className="text-xl">{nome}</p>
          <p className="text-sm text-muted-foreground">{telefone(conv.phone)}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
            {conv.temperatura && TEMP[conv.temperatura] ? (
              <StatusBadge tone={TEMP[conv.temperatura]!.tone}>{TEMP[conv.temperatura]!.l}</StatusBadge>
            ) : (
              <StatusBadge tone="neutral">Sem dados ainda</StatusBadge>
            )}
            {conv.origem && <StatusBadge tone="info">{ORIGEM[conv.origem] ?? conv.origem}</StatusBadge>}
          </div>
        </section>

        <section className="mt-2 space-y-3 bg-card px-5 py-4">
          <Campo label="Etapa">
            <select
              className={`${inputCls} h-9`}
              value={conv.etapa ?? "novo"}
              onChange={(e) => mEtapa.mutate(e.target.value)}
              disabled={mEtapa.isPending}
            >
              {ETAPAS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Campo>
        </section>

        <section className="mt-2 bg-card px-5 py-4">
          <h3 className="mb-2 text-sm text-muted-foreground">Ficha montada pela Lebre</h3>
          {preenchidos.length ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
              {preenchidos.map(([k, l]) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground">{l}</dt>
                  <dd className="min-w-0 break-words font-medium">{String(f[k])}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nome, restaurante, mesas e a maior dor da casa aparecem aqui conforme a conversa avança.
            </p>
          )}
        </section>

        <section className="mt-2 space-y-2 bg-card px-5 py-4">
          {conv.lead_id ? (
            <Button variant="outline" className="w-full" onClick={() => abrirLead(conv.lead_id!)}>
              <Users className="size-4" /> Abrir no CRM
            </Button>
          ) : form ? (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                mLead.mutate();
              }}
            >
              <Campo label="Nome do contato">
                <input
                  className={inputCls}
                  value={form.nome}
                  onChange={(e) => setForm({ ...form, nome: e.target.value })}
                  required
                  minLength={2}
                />
              </Campo>
              <Campo label="Restaurante">
                <input
                  className={inputCls}
                  value={form.restaurante}
                  onChange={(e) => setForm({ ...form, restaurante: e.target.value })}
                  required
                  minLength={2}
                />
              </Campo>
              <Campo label="E-mail">
                <input
                  className={inputCls}
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </Campo>
              <Campo label="Cidade">
                <input
                  className={inputCls}
                  value={form.cidade}
                  onChange={(e) => setForm({ ...form, cidade: e.target.value })}
                />
              </Campo>
              <div className="flex gap-2">
                <Button type="submit" variant="brand" className="flex-1" disabled={mLead.isPending}>
                  Criar lead
                </Button>
                <Button type="button" variant="ghost" onClick={() => setForm(null)}>
                  Cancelar
                </Button>
              </div>
            </form>
          ) : (
            <Button
              variant="brand"
              className="w-full"
              onClick={() =>
                setForm({
                  nome: f["nome"] ?? conv.name ?? "",
                  restaurante: f["restaurante"] ?? "",
                  email: f["email"] ?? "",
                  cidade: f["cidade"] ?? "",
                })
              }
            >
              <UserPlus className="size-4" /> Criar lead no CRM
            </Button>
          )}
          {!conv.lead_id && (
            <p className="text-xs text-muted-foreground">
              A Lebre cria o lead sozinha quando tem nome, restaurante e e-mail. O CRM abre a
              oportunidade e a tarefa de contato.
            </p>
          )}
        </section>
      </div>
    </>
  );
}

function Entradas() {
  const [sel, setSel] = useState<string>(ENTRADAS[0].origem);
  const e = ENTRADAS.find((x) => x.origem === sel) ?? ENTRADAS[0];
  const link = linkEntrada(e.texto);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Links e QR Code que abrem conversa com a Tipe. A Lebre reconhece a origem pela primeira
        mensagem.
      </p>
      <div role="group" aria-label="Origem" className="flex flex-wrap gap-2">
        {ENTRADAS.map((x) => (
          <button
            key={x.origem}
            type="button"
            aria-pressed={sel === x.origem}
            onClick={() => setSel(x.origem)}
            className={cx(
              "rounded-full px-3 py-1 text-[13px] transition-colors",
              sel === x.origem
                ? "bg-brand-soft font-medium text-brand-strong"
                : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            {x.rotulo}
          </button>
        ))}
      </div>
      <div className="mx-auto w-fit rounded-xl bg-white p-3 ring-1 ring-border">
        <QRCodeSVG value={link} size={160} level="M" fgColor="#021e34" />
      </div>
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Mensagem que já vem escrita:</p>
        <p className="rounded-lg bg-muted/60 p-3 text-sm">{e.texto}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => copiar(link, "Link copiado")}>
            <Link2 className="size-4" /> Copiar link
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <a href={link} target="_blank" rel="noreferrer">
              Testar
            </a>
          </Button>
        </div>
      </div>
    </div>
  );
}

function ModelosMeta() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Para falar com quem não escreve há mais de 24 h. Cadastre no WhatsApp Manager › Modelos de
        mensagem, idioma Português (BR). Envio só para quem aceitou receber.
      </p>
      <ul className="space-y-3">
        {MODELOS_META.map((m) => (
          <li key={m.nome} className="rounded-lg border border-border p-3">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <code className="min-w-0 truncate text-xs font-semibold">{m.nome}</code>
              <span className="flex items-center gap-1">
                <StatusBadge tone="neutral">{m.categoria}</StatusBadge>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => copiar(m.corpo, "Texto do modelo copiado")}
                  aria-label={`Copiar ${m.nome}`}
                >
                  <Copy className="size-4" />
                </Button>
              </span>
            </div>
            <p className="text-sm text-muted-foreground">{m.corpo}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
