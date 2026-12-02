import { Carregando } from "@/components/tipe/Carregando";
import { useEffect, useRef, useState, type DragEvent as DragEv, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Archive,
  ArrowLeft,
  Ban,
  ChevronDown,
  FileText,
  FolderInput,
  Forward,
  Keyboard,
  Inbox,
  Mail,
  MailOpen,
  Menu,
  Paperclip,
  PenLine,
  Reply,
  ReplyAll,
  Search,
  Send,
  Settings2,
  ShieldBan,
  Signature,
  Star,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Aviso, Esqueleto, iniciais, inputCls } from "@/components/tipe/painel/ui";
import { blockSender, deleteMailForever, getMailOverview, getMailThread, listBlockedSenders, listMail, saveMailDraft, saveMailSignature, sendMail, updateMail } from "@/lib/tipe/central-email.functions";
import { CorpoEmail } from "@/components/tipe/central/CorpoEmail";
import { PASTA_LABEL, assinaturaHtml, assuntoEncaminhar, blocoAssinatura, assuntoResposta, citar, type Pasta } from "@/lib/tipe/mail";

const ICONE: Record<Pasta, typeof Inbox> = { inbox: Inbox, sent: Send, drafts: FileText, spam: Ban, trash: Trash2, archive: Archive };
const ORDEM: Pasta[] = ["inbox", "drafts", "sent", "archive", "spam", "trash"];
type Rascunho = { id?: string; para: string; cc: string; assunto: string; texto: string; respondeId?: string };
type Filtro = "todos" | "naolidos" | "estrela";
/** Ações rápidas (deslizar no celular, teclado e menu do botão direito). */
type Acao = "lida" | "excluir" | "arquivar" | "spam" | "bloquear" | "estrela" | "nada";
const ACAO: Record<Acao, { l: string; i: typeof Inbox; cor: string }> = {
  lida: { l: "Lida / não lida", i: Mail, cor: "bg-info" },
  excluir: { l: "Excluir", i: Trash2, cor: "bg-destructive" },
  arquivar: { l: "Arquivar", i: Archive, cor: "bg-brand-strong" },
  spam: { l: "Spam", i: Ban, cor: "bg-warning" },
  bloquear: { l: "Bloquear remetente", i: ShieldBan, cor: "bg-ink" },
  estrela: { l: "Estrela", i: Star, cor: "bg-highlight" },
  nada: { l: "Nenhuma", i: X, cor: "bg-muted" },
};
type Deslize = { direita: Acao; esquerda: Acao };
const DESLIZE_PADRAO: Deslize = { direita: "lida", esquerda: "excluir" };
const CHAVE_DESLIZE = "tipe-email-deslizar";
function lerDeslize(): Deslize {
  try { const v = JSON.parse(localStorage.getItem(CHAVE_DESLIZE) ?? "null"); if (v && v.direita in ACAO && v.esquerda in ACAO) return v; } catch { /* sem armazenamento */ }
  return DESLIZE_PADRAO;
}
const MIME_ARRASTE = "application/x-tipe-email";
const ATALHOS: [string, string][] = [
  ["N", "Nova mensagem"], ["R", "Responder"], ["Shift + R", "Responder a todos"], ["Shift + F", "Encaminhar"],
  ["Delete", "Excluir"], ["E", "Arquivar"], ["J", "Marcar como spam"], ["Q", "Marcar como lida"], ["U", "Marcar como não lida"],
  ["Insert", "Estrela"], ["↑ / ↓", "Mensagem anterior / próxima"], ["Ctrl + A", "Selecionar tudo"], ["Ctrl + clique", "Selecionar várias"],
  ["Shift + clique", "Selecionar um intervalo"], ["Esc", "Limpar seleção / fechar"], ["?", "Mostrar atalhos"],
];

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// ---------- Datas no padrão de cliente de e-mail ----------
const DIA = 864e5;
const inicioDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const diasAtras = (iso: string) => Math.round((inicioDia(new Date()) - inicioDia(new Date(iso))) / DIA);
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
function quandoLista(iso: string) {
  const n = diasAtras(iso);
  if (n <= 0) return hhmm(iso);
  if (n < 7) return `${new Date(iso).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")} ${hhmm(iso)}`;
  return new Date(iso).toLocaleDateString("pt-BR");
}
function grupoData(iso: string) {
  const n = diasAtras(iso);
  if (n <= 0) return "Hoje";
  if (n === 1) return "Ontem";
  const hoje = new Date();
  const inicioSemana = inicioDia(hoje) - hoje.getDay() * DIA;
  const t = new Date(iso).getTime();
  if (t >= inicioSemana) return "Esta semana";
  if (t >= inicioSemana - 7 * DIA) return "Semana passada";
  if (new Date(iso).getMonth() === hoje.getMonth() && new Date(iso).getFullYear() === hoje.getFullYear()) return "Este mês";
  return "Mais antigos";
}
const dataCompleta = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

function Foto({ nome, className }: { nome: string; className?: string }) {
  return (
    <span aria-hidden className={cx("grid shrink-0 place-items-center rounded-full bg-ink font-semibold text-white", className)}>
      {iniciais(nome)}
    </span>
  );
}

/** Botão da barra de comandos: ícone + rótulo (rótulo some em telas menores). */
function Comando({ icone: I, rotulo, onClick, disabled, destaque, curto }: { icone: typeof Inbox; rotulo: string; onClick?: () => void; disabled?: boolean; destaque?: boolean; curto?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={rotulo}
      aria-label={rotulo}
      className={cx(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:pointer-events-none disabled:opacity-40",
        destaque ? "bg-brand-strong px-3 font-medium text-white hover:opacity-90" : "text-foreground hover:bg-muted",
      )}
    >
      <I className={cx("size-4", !destaque && "text-brand-strong")} />
      <span className={curto ? "hidden 2xl:inline" : "hidden xl:inline"}>{rotulo}</span>
    </button>
  );
}

function IconBtn({ label, onClick, children, className }: { label: string; onClick?: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx("grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 [&_svg]:size-[18px]", className)}
    >
      {children}
    </button>
  );
}

export function CaixaEmail() {
  const qc = useQueryClient();
  const fOverview = useServerFn(getMailOverview), fLista = useServerFn(listMail), fThread = useServerFn(getMailThread), fUpd = useServerFn(updateMail), fDel = useServerFn(deleteMailForever), fSend = useServerFn(sendMail), fDraft = useServerFn(saveMailDraft), fSig = useServerFn(saveMailSignature), fBlock = useServerFn(blockSender), fBloqueados = useServerFn(listBlockedSenders);
  const [caixa, setCaixa] = useState<string | null>(null);
  const [pasta, setPasta] = useState<Pasta>("inbox");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [aberto, setAberto] = useState<string | null>(null);
  const [escrevendo, setEscrevendo] = useState<Rascunho | null>(null);
  const [assinando, setAssinando] = useState<string | null>(null);
  const [pastasCelular, setPastasCelular] = useState(false);
  const [expandidas, setExpandidas] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ancora, setAncora] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [alvoArraste, setAlvoArraste] = useState<string | null>(null);
  const [vendoBloqueados, setVendoBloqueados] = useState(false);
  const [vendoAtalhos, setVendoAtalhos] = useState(false);
  const [vendoDeslize, setVendoDeslize] = useState(false);
  const [deslize, setDeslize] = useState<Deslize>(DESLIZE_PADRAO);
  useEffect(() => { setDeslize(lerDeslize()); }, []);
  useEffect(() => { setSel(new Set()); }, [caixa, pasta]);
  // Atalhos de teclado: o manipulador muda a cada render (estado atual); o ouvinte é um só.
  const teclas = useRef<((e: KeyboardEvent) => void) | null>(null);
  useEffect(() => { const f = (e: KeyboardEvent) => teclas.current?.(e); window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, []);

  const ov = useQuery({ queryKey: ["mail-ov"], queryFn: () => fOverview(), refetchInterval: 30_000 });
  useEffect(() => { if (!caixa && ov.data?.caixas[0]) setCaixa(ov.data.caixas[0].address); }, [ov.data, caixa]);
  const estrela = filtro === "estrela";
  const lista = useQuery({ queryKey: ["mail-list", caixa, pasta, busca, estrela], enabled: Boolean(caixa), refetchInterval: 30_000, queryFn: () => fLista({ data: { caixa: caixa!, pasta, ...(busca ? { busca } : {}), ...(estrela ? { estrela: true } : {}), pagina: 0 } }) });
  const conversa = useQuery({ queryKey: ["mail-thread", aberto], enabled: Boolean(aberto), queryFn: () => fThread({ data: { id: aberto! } }) });
  useEffect(() => { setExpandidas(new Set()); }, [aberto]);
  const bloqueadosQ = useQuery({ queryKey: ["mail-bloq", caixa], enabled: vendoBloqueados && Boolean(caixa), queryFn: () => fBloqueados({ data: { caixa: caixa! } }) });
  const inv = () => Promise.all([qc.invalidateQueries({ queryKey: ["mail-ov"] }), qc.invalidateQueries({ queryKey: ["mail-list"] }), qc.invalidateQueries({ queryKey: ["mail-thread"] })]);
  const mUpd = useMutation({ mutationFn: (v: { ids: string[]; pasta?: Pasta; lida?: boolean; estrela?: boolean }) => fUpd({ data: v }), onSuccess: inv, onError: (e: Error) => toast.error(e.message) });
  const mDel = useMutation({ mutationFn: (ids: string[]) => fDel({ data: { ids } }), onSuccess: () => { setAberto(null); toast.success("Excluído para sempre"); inv(); }, onError: (e: Error) => toast.error(e.message) });
  const mSend = useMutation({ mutationFn: (r: Rascunho) => fSend({ data: { caixa: caixa!, para: r.para, cc: r.cc, assunto: r.assunto, texto: r.texto, ...(r.respondeId ? { respondeId: r.respondeId } : {}), ...(r.id ? { rascunhoId: r.id } : {}) } }), onSuccess: () => { toast.success("E-mail enviado"); setEscrevendo(null); inv(); }, onError: (e: Error) => toast.error(e.message) });
  const mDraft = useMutation({ mutationFn: (r: Rascunho) => fDraft({ data: { caixa: caixa!, para: r.para, cc: r.cc, assunto: r.assunto, texto: r.texto, ...(r.id ? { rascunhoId: r.id } : {}) } }), onSuccess: () => { toast.success("Rascunho salvo"); setEscrevendo(null); inv(); }, onError: (e: Error) => toast.error(e.message) });

  const mBlock = useMutation({ mutationFn: (v: { endereco: string; bloquear: boolean }) => fBlock({ data: { caixa: caixa!, ...v } }), onSuccess: () => { inv(); qc.invalidateQueries({ queryKey: ["mail-bloq"] }); }, onError: (e: Error) => toast.error(e.message) });
  const mSig = useMutation({ mutationFn: (v: { caixa: string; assinatura: string }) => fSig({ data: v }), onSuccess: () => { toast.success("Assinatura salva"); setAssinando(null); inv(); }, onError: (e: Error) => toast.error(e.message) });

  if (ov.isPending || !ov.data) return <Esqueleto linhas={6} />;
  const o = ov.data, cxAtual = o.caixas.find((c) => c.address === caixa);
  const nao = (cx_: string | null, p: Pasta) => o.naoLidas[`${cx_}|${p}`] ?? 0;
  const itensTodos = lista.data?.itens ?? [];
  const itens = filtro === "naolidos" ? itensTodos.filter((it: any) => !it.is_read) : itensTodos;
  const msgs = conversa.data?.mensagens ?? [];
  const idsAbertos = msgs.map((m: any) => m.id);
  const ultima = msgs[msgs.length - 1];

  function responder(m: any, todos = false) {
    const para = m.direction === "out" ? (m.to_addrs ?? []).map((a: any) => a.email).join(", ") : m.from_addr;
    const cc = todos ? (m.cc_addrs ?? []).map((a: any) => a.email).filter((e: string) => e !== caixa).join(", ") : "";
    setEscrevendo({ para, cc, assunto: assuntoResposta(m.subject), texto: blocoAssinatura(cxAtual?.signature) + citar(m.from_name || m.from_addr, new Date(m.at), m.text_body ?? ""), respondeId: m.id });
  }
  const encaminhar = (m: any) => setEscrevendo({ para: "", cc: "", assunto: assuntoEncaminhar(m.subject), texto: `${blocoAssinatura(cxAtual?.signature)}\n\n---------- Mensagem encaminhada ----------\nDe: ${m.from_name ? `${m.from_name} <${m.from_addr}>` : m.from_addr}\nAssunto: ${m.subject}\n\n${m.text_body ?? ""}` });
  const novaMensagem = () => setEscrevendo({ para: "", cc: "", assunto: "", texto: blocoAssinatura(cxAtual?.signature) });
  const abrirItem = async (it: any) => {
    if (it.folder === "drafts") {
      try {
        const r = await fThread({ data: { id: it.id } });
        const m = r.mensagens.find((x: any) => x.id === it.id) ?? r.mensagens[0];
        setEscrevendo({ id: it.id, para: (it.to_addrs ?? []).map((a: any) => a.email).join(", "), cc: (m?.cc_addrs ?? []).map((a: any) => a.email).join(", "), assunto: it.subject, texto: m?.text_body ?? it.snippet ?? "" });
      } catch (e) { toast.error((e as Error).message); }
      return;
    }
    setEscrevendo(null);
    setAberto(it.id);
  };
  // Alvo das ações: a seleção (várias mensagens) ou a conversa aberta.
  const alvo: string[] = sel.size ? [...sel] : idsAbertos;
  const itensAlvo: any[] = sel.size ? itens.filter((x: any) => sel.has(x.id)) : msgs;
  const temAberto = alvo.length > 0;
  const alvoNaoLido = itensAlvo.some((x: any) => !x.is_read);
  const alvoSemEstrela = itensAlvo.some((x: any) => !x.starred);
  const remetenteAlvo: any = sel.size ? itensAlvo.find((x: any) => x.direction === "in") : [...msgs].reverse().find((m: any) => m.direction === "in");
  /** Move com "Desfazer", como nos clientes de e-mail. */
  const mover = (p: Pasta, ids: string[] = alvo) => {
    if (!ids.length || p === pasta) return;
    const origem = pasta;
    mUpd.mutate({ ids, pasta: p }, { onSuccess: () => { toast(`${ids.length > 1 ? `${ids.length} mensagens movidas` : "Mensagem movida"} para ${PASTA_LABEL[p]}`, { action: { label: "Desfazer", onClick: () => mUpd.mutate({ ids, pasta: origem }) } }); } });
    if (aberto && (ids.includes(aberto) || ids === idsAbertos)) setAberto(null);
    setSel(new Set());
  };
  const marcarLida = (ids: string[], lida: boolean) => { if (ids.length) mUpd.mutate({ ids, lida }); };
  const marcarEstrela = (ids: string[], estrela: boolean) => { if (ids.length) mUpd.mutate({ ids, estrela }); };
  function bloquear(it: any) {
    const addr = String(it?.direction === "in" ? it.from_addr ?? "" : "").toLowerCase();
    if (!addr) { toast.error("Só dá para bloquear quem mandou o e-mail para você."); return; }
    const ids = itensTodos.filter((x: any) => x.direction === "in" && String(x.from_addr).toLowerCase() === addr).map((x: any) => x.id);
    const origem = pasta;
    mBlock.mutate({ endereco: addr, bloquear: true }, { onSuccess: () => { toast(`${addr} bloqueado: os e-mails dele vão direto para o Spam.`, { action: { label: "Desfazer", onClick: () => { mBlock.mutate({ endereco: addr, bloquear: false }); if (ids.length && origem !== "spam") mUpd.mutate({ ids, pasta: origem }); } } }); } });
    if (aberto && (ids.includes(aberto) || it.id === aberto)) setAberto(null);
    setSel(new Set());
  }
  function executar(a: Acao, its: any[]) {
    const ids = its.map((x) => x.id);
    if (!ids.length || a === "nada") return;
    if (a === "lida") marcarLida(ids, its.some((x) => !x.is_read));
    else if (a === "estrela") marcarEstrela(ids, its.some((x) => !x.starred));
    else if (a === "excluir") { if (pasta === "trash") toast("Para apagar de vez, use Excluir para sempre."); else mover("trash", ids); }
    else if (a === "arquivar") mover(pasta === "archive" ? "inbox" : "archive", ids);
    else if (a === "spam") mover(pasta === "spam" ? "inbox" : "spam", ids);
    else if (a === "bloquear") bloquear(its[0]);
  }
  async function agirNaConversa(it: any, modo: "r" | "t" | "f") {
    try {
      const r = await qc.fetchQuery({ queryKey: ["mail-thread", it.id], queryFn: () => fThread({ data: { id: it.id } }) });
      const m = r.mensagens.find((x: any) => x.id === it.id) ?? r.mensagens[r.mensagens.length - 1];
      if (!m) return;
      if (modo === "f") encaminhar(m); else responder(m, modo === "t");
    } catch (e) { toast.error((e as Error).message); }
  }
  const alternar = (id: string) => setSel((s0) => { const n = new Set(s0); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  function clique(e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }, it: any) {
    if (e.metaKey || e.ctrlKey) { alternar(it.id); setAncora(it.id); return; }
    if (e.shiftKey && ancora) {
      const ids = itens.map((x: any) => x.id), a = ids.indexOf(ancora), b = ids.indexOf(it.id);
      if (a >= 0 && b >= 0) { const [x, y] = a < b ? [a, b] : [b, a]; setSel(new Set(ids.slice(x, y + 1))); return; }
    }
    setSel(new Set()); setAncora(it.id); abrirItem(it);
  }
  function arrastar(e: DragEv, it: any) {
    const ids = sel.has(it.id) ? [...sel] : [it.id];
    e.dataTransfer.setData(MIME_ARRASTE, JSON.stringify(ids));
    e.dataTransfer.effectAllowed = "move";
    const g = document.createElement("div");
    g.textContent = ids.length > 1 ? `${ids.length} mensagens` : it.subject || "(sem assunto)";
    g.style.cssText = "position:fixed;top:-1000px;left:0;padding:6px 12px;border-radius:8px;background:#0b2233;color:#fff;font:600 13px system-ui,sans-serif;max-width:260px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
    document.body.appendChild(g);
    e.dataTransfer.setDragImage(g, 12, 12);
    setTimeout(() => g.remove(), 0);
    setArrastando(true);
  }
  const lerArraste = (e: DragEv): string[] => { try { const v = JSON.parse(e.dataTransfer.getData(MIME_ARRASTE)); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; } };
  const soltavel = (e: DragEv) => e.dataTransfer.types.includes(MIME_ARRASTE);
  const irPasta = (endereco: string, p: Pasta) => { setCaixa(endereco); setPasta(p); setAberto(null); setPastasCelular(false); };

  teclas.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t?.closest("input, textarea, select, [contenteditable='true'], [role='dialog'], [role='menu']")) return;
    if (escrevendo || assinando !== null || vendoBloqueados || vendoAtalhos || vendoDeslize || e.altKey) return;
    const k = e.key, ctrl = e.ctrlKey || e.metaKey, lst = itens as any[];
    const fazer = (f: () => void) => { e.preventDefault(); f(); };
    if (ctrl) { if (k.toLowerCase() === "a") fazer(() => setSel(new Set(lst.map((x) => x.id)))); return; }
    if (k === "ArrowDown" || k === "ArrowUp") return fazer(() => {
      const i = lst.findIndex((x) => x.id === aberto);
      const n = lst[Math.min(lst.length - 1, Math.max(0, i < 0 ? 0 : i + (k === "ArrowDown" ? 1 : -1)))];
      if (n) { setSel(new Set()); setAncora(n.id); abrirItem(n); document.getElementById(`email-${n.id}`)?.scrollIntoView({ block: "nearest" }); }
    });
    if (k === "Escape") return fazer(() => { if (sel.size) setSel(new Set()); else setAberto(null); });
    if (k === "?") return fazer(() => setVendoAtalhos(true));
    const kk = k.toLowerCase();
    if (kk === "n" && !e.shiftKey) return fazer(novaMensagem);
    if (k === "Delete" || k === "Backspace") return fazer(() => { if (pasta !== "trash") mover("trash"); });
    if (kk === "e" && !e.shiftKey) return fazer(() => mover(pasta === "archive" ? "inbox" : "archive"));
    if (kk === "j" && !e.shiftKey) return fazer(() => mover(pasta === "spam" ? "inbox" : "spam"));
    if (kk === "q" && !e.shiftKey) return fazer(() => marcarLida(alvo, true));
    if (kk === "u" && !e.shiftKey) return fazer(() => marcarLida(alvo, false));
    if (k === "Insert") return fazer(() => marcarEstrela(alvo, alvoSemEstrela));
    if (!ultima || sel.size || pasta === "trash") return;
    if (kk === "r") return fazer(() => responder(ultima, e.shiftKey));
    if (kk === "f" && e.shiftKey) return fazer(() => encaminhar(ultima));
  };

  /** Menu do botão direito (ou toque longo no celular). Age na seleção quando o item faz parte dela. */
  const menuDoItem = (it: any) => {
    const its: any[] = sel.has(it.id) && sel.size > 1 ? itens.filter((x: any) => sel.has(x.id)) : [it];
    const ids = its.map((x) => x.id), varios = its.length > 1;
    const algumNaoLido = its.some((x) => !x.is_read), algumSemEstrela = its.some((x) => !x.starred);
    return (
      <>
        {varios && <p className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">{its.length} mensagens selecionadas</p>}
        {!varios && pasta !== "trash" && pasta !== "drafts" && (
          <>
            <ContextMenuItem onSelect={() => agirNaConversa(it, "r")}><Reply className="size-4" /> Responder<ContextMenuShortcut>R</ContextMenuShortcut></ContextMenuItem>
            <ContextMenuItem onSelect={() => agirNaConversa(it, "t")}><ReplyAll className="size-4" /> Responder a todos<ContextMenuShortcut>⇧R</ContextMenuShortcut></ContextMenuItem>
            <ContextMenuItem onSelect={() => agirNaConversa(it, "f")}><Forward className="size-4" /> Encaminhar<ContextMenuShortcut>⇧F</ContextMenuShortcut></ContextMenuItem>
            <ContextMenuSeparator />
          </>
        )}
        <ContextMenuItem onSelect={() => marcarLida(ids, algumNaoLido)}>{algumNaoLido ? <MailOpen className="size-4" /> : <Mail className="size-4" />} {algumNaoLido ? "Marcar como lida" : "Marcar como não lida"}<ContextMenuShortcut>{algumNaoLido ? "Q" : "U"}</ContextMenuShortcut></ContextMenuItem>
        <ContextMenuItem onSelect={() => marcarEstrela(ids, algumSemEstrela)}><Star className="size-4" /> {algumSemEstrela ? "Marcar com estrela" : "Tirar estrela"}<ContextMenuShortcut>Ins</ContextMenuShortcut></ContextMenuItem>
        <ContextMenuSeparator />
        {pasta === "trash" ? (
          <>
            <ContextMenuItem onSelect={() => mover("inbox", ids)}><Undo2 className="size-4" /> Restaurar</ContextMenuItem>
            <ContextMenuItem onSelect={() => mDel.mutate(ids)} className="text-destructive focus:text-destructive"><Trash2 className="size-4" /> Excluir para sempre</ContextMenuItem>
          </>
        ) : (
          <>
            <ContextMenuSub>
              <ContextMenuSubTrigger><FolderInput className="mr-2 size-4" /> Mover para</ContextMenuSubTrigger>
              <ContextMenuSubContent className="[&_[role=menuitem]]:gap-2.5">
                {ORDEM.filter((p) => p !== pasta && p !== "drafts" && p !== "sent").map((p) => { const I = ICONE[p]; return (
                  <ContextMenuItem key={p} onSelect={() => mover(p, ids)}><I className="size-4" /> {PASTA_LABEL[p]}</ContextMenuItem>
                ); })}
              </ContextMenuSubContent>
            </ContextMenuSub>
            {pasta !== "archive" && <ContextMenuItem onSelect={() => mover("archive", ids)}><Archive className="size-4" /> Arquivar<ContextMenuShortcut>E</ContextMenuShortcut></ContextMenuItem>}
            <ContextMenuItem onSelect={() => mover("trash", ids)}><Trash2 className="size-4" /> Excluir<ContextMenuShortcut>Del</ContextMenuShortcut></ContextMenuItem>
            <ContextMenuItem onSelect={() => mover(pasta === "spam" ? "inbox" : "spam", ids)}><Ban className="size-4" /> {pasta === "spam" ? "Não é spam" : "Marcar como spam"}<ContextMenuShortcut>J</ContextMenuShortcut></ContextMenuItem>
            {!varios && it.direction === "in" && <ContextMenuItem onSelect={() => bloquear(it)}><ShieldBan className="size-4" /> <span className="truncate">Bloquear {it.from_addr}</span></ContextMenuItem>}
          </>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => alternar(it.id)}><input type="checkbox" readOnly checked={sel.has(it.id)} tabIndex={-1} aria-hidden className="pointer-events-none size-4" /> {sel.has(it.id) ? "Tirar da seleção" : "Selecionar"}</ContextMenuItem>
      </>
    );
  };

  // Agrupa a lista por período (Hoje, Ontem, Esta semana...), como os clientes de e-mail.
  const grupos: { titulo: string; itens: any[] }[] = [];
  for (const it of itens as any[]) {
    const g = grupoData(it.at);
    const ult = grupos[grupos.length - 1];
    if (ult && ult.titulo === g) ult.itens.push(it); else grupos.push({ titulo: g, itens: [it] });
  }

  const pastasNav = (
    <nav aria-label="Pastas" className="flex min-h-0 flex-1 flex-col">
      <div className="p-3 lg:hidden">
        <Button variant="brand" className="h-10 w-full justify-start rounded-md" onClick={() => { novaMensagem(); setPastasCelular(false); }}>
          <PenLine className="size-4" /> Nova mensagem
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 lg:pt-3">
        {o.caixas.map((c) => {
          const atual = c.address === caixa;
          return (
            <div key={c.address} className="mb-1">
              <button type="button" onClick={() => irPasta(c.address, "inbox")} aria-expanded={atual}
                className="flex w-full items-center gap-1.5 rounded-md px-2 py-2 text-left text-[13px] font-semibold hover:bg-muted">
                <ChevronDown className={cx("size-4 shrink-0 transition-transform", !atual && "-rotate-90")} />
                <span className="truncate">{c.address}</span>
                {!atual && nao(c.address, "inbox") > 0 && <span className="ml-auto text-xs font-semibold text-brand-strong">{nao(c.address, "inbox")}</span>}
              </button>
              {atual && (
                <ul className="space-y-px">
                  {ORDEM.map((p) => { const I = ICONE[p]; const n = nao(c.address, p); const ativa = pasta === p; const recebe = p !== pasta && p !== "drafts" && p !== "sent"; return (
                    <li key={p}>
                      {/* Pastas aceitam mensagens arrastadas da lista (mover). */}
                      <button type="button" onClick={() => irPasta(c.address, p)} aria-current={ativa ? "page" : undefined}
                        onDragOver={(e) => { if (recebe && soltavel(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setAlvoArraste(p); } }}
                        onDragLeave={() => setAlvoArraste((a) => (a === p ? null : a))}
                        onDrop={(e) => { e.preventDefault(); setAlvoArraste(null); setArrastando(false); const ids = lerArraste(e); if (recebe && ids.length) mover(p, ids); }}
                        className={cx("relative flex w-full items-center gap-3 rounded-md py-1.5 pl-8 pr-3 text-left text-sm transition-colors hover:bg-muted", ativa && "bg-brand-soft/70 font-semibold hover:bg-brand-soft/70", alvoArraste === p && "bg-brand-soft ring-2 ring-brand-strong", arrastando && recebe && alvoArraste !== p && "ring-1 ring-dashed ring-border")}>
                        {ativa && <span aria-hidden className="absolute inset-y-1.5 left-1.5 w-[3px] rounded-full bg-brand-strong" />}
                        <I className="size-4 shrink-0 text-muted-foreground" />
                        <span className="truncate">{PASTA_LABEL[p]}</span>
                        {n > 0 && <span className="ml-auto text-xs font-semibold text-brand-strong">{n}</span>}
                      </button>
                    </li>
                  ); })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      {arrastando && (
        <div onDragOver={(e) => { if (soltavel(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setAlvoArraste("bloquear"); } }}
          onDragLeave={() => setAlvoArraste(null)}
          onDrop={(e) => { e.preventDefault(); setAlvoArraste(null); setArrastando(false); const ids = lerArraste(e); const it = itensTodos.find((x: any) => ids.includes(x.id) && x.direction === "in"); if (it) bloquear(it); else toast.error("Só dá para bloquear quem mandou o e-mail para você."); }}
          className={cx("mx-2 mb-2 flex items-center gap-2 rounded-md border-2 border-dashed px-3 py-3 text-sm", alvoArraste === "bloquear" ? "border-foreground bg-ink text-white" : "border-border text-muted-foreground")}>
          <ShieldBan className="size-4" /> Solte aqui para bloquear o remetente
        </div>
      )}
      <div className="space-y-px border-t border-border p-2">
        {([
          [Signature, "Assinatura", () => setAssinando(cxAtual?.signature ?? "")],
          [ShieldBan, "Remetentes bloqueados", () => setVendoBloqueados(true)],
          [Settings2, "Deslizar no celular", () => setVendoDeslize(true)],
          [Keyboard, "Atalhos de teclado", () => setVendoAtalhos(true)],
        ] as const).map(([I, l, f]) => (
          <button key={l} type="button" onClick={() => { f(); setPastasCelular(false); }} className="flex w-full items-center gap-3 rounded-md px-3 py-1.5 text-left text-sm hover:bg-muted">
            <I className="size-4 text-muted-foreground" /> {l}
          </button>
        ))}
      </div>
    </nav>
  );

  const barraMover = (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={!temAberto} title="Mover para" aria-label="Mover para"
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-[13px] hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:pointer-events-none disabled:opacity-40">
        <FolderInput className="size-4 text-brand-strong" /><span className="hidden xl:inline">Mover para</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {ORDEM.filter((p) => p !== pasta && p !== "drafts" && p !== "sent").map((p) => { const I = ICONE[p]; return (
          <DropdownMenuItem key={p} onSelect={() => mover(p)}><I className="size-4" /> {PASTA_LABEL[p]}</DropdownMenuItem>
        ); })}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const comandosLeitura = pasta === "trash" ? (
    <>
      <Comando icone={Undo2} rotulo="Restaurar" disabled={!temAberto} onClick={() => mover("inbox")} />
      <Comando icone={Trash2} rotulo="Excluir para sempre" disabled={!temAberto || mDel.isPending} onClick={() => mDel.mutate(idsAbertos)} />
    </>
  ) : (
    <>
      <Comando icone={Trash2} rotulo="Excluir" disabled={!temAberto} onClick={() => mover("trash")} />
      <Comando icone={Archive} rotulo="Arquivar" disabled={!temAberto} onClick={() => mover("archive")} />
      <Comando icone={Ban} rotulo={pasta === "spam" ? "Não é spam" : "Spam"} disabled={!temAberto} onClick={() => mover(pasta === "spam" ? "inbox" : "spam")} />
      <Comando icone={ShieldBan} rotulo="Bloquear remetente" curto disabled={!remetenteAlvo} onClick={() => remetenteAlvo && bloquear(remetenteAlvo)} />
      {barraMover}
    </>
  );

  return (
    <div className="space-y-3">
      {o.recebimento === "sem_segredo" && <Aviso tone="warning">Recebimento sem segredo: o segredo EMAIL_INBOUND_SECRET sai na próxima publicação do site. Depois falta ligar o Email Routing no Cloudflare (docs/internos/EMAIL-CENTRAL.md).</Aviso>}
      {o.recebimento === "aguardando" && <Aviso tone="neutral">Recebimento pronto no servidor, aguardando o primeiro e-mail. Falta ligar o Cloudflare Email Routing para roberto@ e contato@ (passos 3 e 4 do guia); até lá, o recebimento continua no provedor atual.</Aviso>}
      {!o.envio && <Aviso tone="warning">Envio desligado: falta RESEND_API_KEY.</Aviso>}

      <div className="flex h-[calc(100dvh-12rem)] min-h-[520px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm lg:h-[calc(100dvh-15rem)]">
        {/* Barra de comandos (computador) */}
        <div role="toolbar" aria-label="Ações de e-mail" className="hidden h-11 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-border bg-muted/40 px-2 lg:flex [scrollbar-width:none]">
          <Comando icone={PenLine} rotulo="Nova mensagem" destaque onClick={novaMensagem} />
          <span aria-hidden className="mx-1.5 h-5 w-px bg-border" />
          {comandosLeitura}
          <span aria-hidden className="mx-1.5 h-5 w-px bg-border" />
          <Comando icone={Reply} rotulo="Responder" disabled={!ultima || sel.size > 0 || pasta === "trash"} onClick={() => ultima && responder(ultima)} />
          <Comando icone={ReplyAll} rotulo="Responder a todos" curto disabled={!ultima || sel.size > 0 || pasta === "trash"} onClick={() => ultima && responder(ultima, true)} />
          <Comando icone={Forward} rotulo="Encaminhar" disabled={!ultima || sel.size > 0 || pasta === "trash"} onClick={() => ultima && encaminhar(ultima)} />
          <span aria-hidden className="mx-1.5 h-5 w-px bg-border" />
          <Comando icone={alvoNaoLido ? MailOpen : Mail} rotulo={alvoNaoLido ? "Marcar como lida" : "Marcar como não lida"} curto disabled={!temAberto} onClick={() => { marcarLida(alvo, alvoNaoLido); if (!alvoNaoLido && !sel.size) setAberto(null); }} />
          <Comando icone={Star} rotulo={!temAberto || alvoSemEstrela ? "Estrela" : "Tirar estrela"} disabled={!temAberto} onClick={() => marcarEstrela(alvo, alvoSemEstrela)} />
          <span className="flex-1" />
          {sel.size > 0 && <span className="shrink-0 px-2 text-xs text-muted-foreground">{sel.size} selecionada{sel.size > 1 ? "s" : ""}</span>}
          <Comando icone={Keyboard} rotulo="Atalhos de teclado" curto onClick={() => setVendoAtalhos(true)} />
        </div>

        <div className="relative flex min-h-0 flex-1">
          {/* Painel de pastas */}
          <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-muted/30 lg:flex">{pastasNav}</aside>
          {pastasCelular && (
            <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Pastas">
              <div className="flex w-72 max-w-[85vw] flex-col bg-card shadow-xl">
                <div className="flex h-12 items-center justify-between border-b border-border pl-4 pr-1"><span className="font-semibold">Pastas</span><IconBtn label="Fechar pastas" onClick={() => setPastasCelular(false)}><X /></IconBtn></div>
                {pastasNav}
              </div>
              <button type="button" aria-label="Fechar pastas" className="flex-1 bg-black/40" onClick={() => setPastasCelular(false)} />
            </div>
          )}

          {/* Lista de mensagens */}
          <section aria-label="Mensagens" className="flex w-full min-w-0 flex-col border-border lg:w-[360px] lg:shrink-0 lg:border-r xl:w-[400px]">
            <div className="shrink-0 space-y-2 border-b border-border px-3 pb-2 pt-3">
              <div className="flex items-center gap-1">
                <IconBtn label="Pastas" onClick={() => setPastasCelular(true)} className="-ml-1 lg:hidden"><Menu /></IconBtn>
                <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{PASTA_LABEL[pasta]}</h2>
                <IconBtn label="Nova mensagem" onClick={novaMensagem} className="text-brand-strong lg:hidden"><PenLine /></IconBtn>
              </div>
              <label className="flex h-8 items-center gap-2 rounded-md border border-border bg-background px-2.5 text-sm focus-within:border-brand-strong focus-within:ring-1 focus-within:ring-brand-strong">
                <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar assunto ou remetente" aria-label="Pesquisar e-mails" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground" />
                {busca && <button type="button" onClick={() => setBusca("")} aria-label="Limpar pesquisa"><X className="size-4 text-muted-foreground" /></button>}
              </label>
              <div role="tablist" aria-label="Filtro" className="flex gap-4 text-sm">
                {([["todos", "Todos"], ["naolidos", "Não lidos"], ["estrela", "Com estrela"]] as const).map(([k, l]) => (
                  <button key={k} type="button" role="tab" aria-selected={filtro === k} onClick={() => setFiltro(k)}
                    className={cx("relative pb-1.5 pt-0.5 transition-colors", filtro === k ? "font-semibold text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-brand-strong" : "text-muted-foreground hover:text-foreground")}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {sel.size > 0 && (
              <div className="flex shrink-0 items-center gap-1 border-b border-border bg-brand-soft/50 py-1 pl-4 pr-2 text-sm">
                <input type="checkbox" aria-label="Selecionar tudo" checked={sel.size === itens.length} onChange={(e) => setSel(e.target.checked ? new Set(itens.map((x: any) => x.id)) : new Set())} className="mr-2 size-4 accent-[var(--brand-primary-strong)]" />
                <span className="flex-1 font-medium">{sel.size} selecionada{sel.size > 1 ? "s" : ""}</span>
                {pasta !== "trash" && <IconBtn label="Excluir" onClick={() => mover("trash")}><Trash2 /></IconBtn>}
                {pasta !== "trash" && <IconBtn label="Arquivar" onClick={() => mover(pasta === "archive" ? "inbox" : "archive")}><Archive /></IconBtn>}
                {pasta === "trash" && <IconBtn label="Restaurar" onClick={() => mover("inbox")}><Undo2 /></IconBtn>}
                <IconBtn label={alvoNaoLido ? "Marcar como lida" : "Marcar como não lida"} onClick={() => marcarLida(alvo, alvoNaoLido)}>{alvoNaoLido ? <MailOpen /> : <Mail />}</IconBtn>
                <IconBtn label="Limpar seleção" onClick={() => setSel(new Set())}><X /></IconBtn>
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto">
              {lista.isPending && <div className="flex justify-center p-6"><Carregando tamanho="sm" texto="Carregando" className="justify-center" /></div>}
              {!lista.isPending && itens.length === 0 && (
                <div className="flex flex-col items-center gap-2 px-6 py-14 text-center text-sm text-muted-foreground">
                  <MailOpen className="size-8" />
                  {busca ? "Nada encontrado para essa pesquisa." : filtro === "naolidos" ? "Tudo lido por aqui." : filtro === "estrela" ? "Nenhuma mensagem com estrela." : `${PASTA_LABEL[pasta]} vazia.`}
                </div>
              )}
              {grupos.map((g) => (
                <div key={g.titulo}>
                  <p className="sticky top-0 z-[1] bg-card px-4 pb-1 pt-3 text-xs font-semibold text-muted-foreground">{g.titulo}</p>
                  <ul>
                    {g.itens.map((it: any) => (
                      <ItemEmail key={it.id} it={it} pasta={pasta} ativo={aberto === it.id} selecionado={sel.has(it.id)} modoSelecao={sel.size > 0} deslize={deslize}
                        onClick={(e) => clique(e, it)} onCheck={() => { alternar(it.id); setAncora(it.id); }} onAcao={(a) => executar(a, [it])}
                        onMover={(p) => mover(p, [it.id])} onLida={(v) => marcarLida([it.id], v)} onEstrela={(v) => marcarEstrela([it.id], v)}
                        onArrastar={(e) => arrastar(e, it)} onFimArraste={() => { setArrastando(false); setAlvoArraste(null); }}
                        onMenu={() => { if (!sel.has(it.id)) setSel(new Set()); }} menu={menuDoItem(it)} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          {/* Painel de leitura / escrita (no celular, ocupa a tela) */}
          <section aria-label={escrevendo ? "Nova mensagem" : "Leitura"}
            className={cx("min-w-0 flex-1 flex-col bg-background", escrevendo || aberto ? "fixed inset-0 z-40 flex lg:static lg:z-auto" : "hidden lg:flex")}>
            {escrevendo ? (
              <Escrever r={escrevendo} set={setEscrevendo} de={cxAtual?.address ?? ""} temAssinatura={Boolean(cxAtual?.signature)} envio={o.envio}
                enviando={mSend.isPending} salvando={mDraft.isPending}
                enviar={() => mSend.mutate(escrevendo)} salvar={() => mDraft.mutate(escrevendo)} descartar={() => setEscrevendo(null)} />
            ) : !aberto || !conversa.data ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-sm text-muted-foreground">
                {aberto ? <Carregando tamanho="sm" texto="Abrindo" className="justify-center" /> : (<>
                  <span className="grid size-20 place-items-center rounded-full bg-brand-soft text-brand-strong"><MailOpen className="size-9" /></span>
                  <p className="text-base font-medium text-foreground">Selecione um item para ler</p>
                  <p>Nada selecionado.</p>
                </>)}
              </div>
            ) : (
              <>
                {/* Barra do celular */}
                <div className="flex h-12 shrink-0 items-center gap-0.5 border-b border-border bg-card px-1 lg:hidden">
                  <IconBtn label="Voltar" onClick={() => setAberto(null)}><ArrowLeft /></IconBtn>
                  <span className="flex-1" />
                  {pasta === "trash" ? (<>
                    <IconBtn label="Restaurar" onClick={() => mover("inbox")}><Undo2 /></IconBtn>
                    <IconBtn label="Excluir para sempre" onClick={() => mDel.mutate(idsAbertos)}><Trash2 /></IconBtn>
                  </>) : (<>
                    <IconBtn label="Arquivar" onClick={() => mover("archive")}><Archive /></IconBtn>
                    <IconBtn label="Excluir" onClick={() => mover("trash")}><Trash2 /></IconBtn>
                    <IconBtn label={pasta === "spam" ? "Não é spam" : "Spam"} onClick={() => mover(pasta === "spam" ? "inbox" : "spam")}><Ban /></IconBtn>
                    {remetenteAlvo && <IconBtn label="Bloquear remetente" onClick={() => bloquear(remetenteAlvo)}><ShieldBan /></IconBtn>}
                    <IconBtn label="Marcar como não lida" onClick={() => { marcarLida(idsAbertos, false); setAberto(null); }}><Mail /></IconBtn>
                  </>)}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
                  <div className="mb-4 flex flex-wrap items-center gap-2 px-1">
                    <h2 className="min-w-0 flex-1 text-xl font-semibold leading-snug">{msgs[0]?.subject || "(sem assunto)"}</h2>
                    {conversa.data.lead && <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand-strong">Lead: {conversa.data.lead.name ?? "sem nome"}</span>}
                  </div>
                  <ol className="space-y-3">
                    {msgs.map((m: any, i: number) => {
                      const ultimaMsg = i === msgs.length - 1;
                      const aberta = ultimaMsg || expandidas.has(m.id);
                      if (!aberta) return (
                        <li key={m.id}>
                          <button type="button" onClick={() => setExpandidas(new Set([...expandidas, m.id]))} className="flex w-full items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-left hover:bg-muted/50">
                            <Foto nome={String(m.from_name || m.from_addr)} className="size-8 text-[11px]" />
                            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{m.from_name || m.from_addr}</span><span className="block truncate text-xs text-muted-foreground">{(m.text_body ?? "").slice(0, 160)}</span></span>
                            <span className="shrink-0 text-xs text-muted-foreground">{quandoLista(m.at)}</span>
                          </button>
                        </li>
                      );
                      return (
                        <li key={m.id} className="min-w-0 rounded-lg border border-border bg-card p-4 shadow-sm sm:p-5">
                          <div className="flex items-start gap-3">
                            <Foto nome={String(m.from_name || m.from_addr)} className="size-10 text-xs" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm"><span className="font-semibold">{m.from_name || m.from_addr}</span>{m.from_name && <span className="text-muted-foreground"> &lt;{m.from_addr}&gt;</span>}</p>
                              <p className="truncate text-xs text-muted-foreground">Para: {(m.to_addrs ?? []).map((a: any) => a.email).join(", ")}{(m.cc_addrs?.length ?? 0) > 0 ? ` · Cc: ${m.cc_addrs.map((a: any) => a.email).join(", ")}` : ""}</p>
                              <p className="text-xs text-muted-foreground">{dataCompleta(m.at)}</p>
                            </div>
                            <div className="flex shrink-0 items-center">
                              {pasta !== "trash" && (<>
                                <IconBtn label="Responder" onClick={() => responder(m)}><Reply /></IconBtn>
                                <IconBtn label="Responder a todos" onClick={() => responder(m, true)} className="hidden sm:grid"><ReplyAll /></IconBtn>
                                <IconBtn label="Encaminhar" onClick={() => encaminhar(m)}><Forward /></IconBtn>
                              </>)}
                              <IconBtn label={m.starred ? "Tirar estrela" : "Marcar com estrela"} onClick={() => mUpd.mutate({ ids: [m.id], estrela: !m.starred })}><Star className={m.starred ? "fill-current text-amber-500" : ""} /></IconBtn>
                            </div>
                          </div>
                          {/* HTML de terceiros: limpo e isolado em iframe sandbox sem scripts (CorpoEmail). */}
                          <div className="mt-4 sm:pl-[52px]">
                            <CorpoEmail html={m.direction === "in" ? m.html_body : null} texto={m.text_body} bloquearImagens={pasta === "spam"} />
                            {(m.attachments?.length ?? 0) > 0 && <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><Paperclip className="size-3" />{m.attachments.map((a: any, k: number) => <span key={k} className="rounded border border-border px-2 py-1">{a.filename ?? "anexo"}</span>)} (anexos não são guardados)</p>}
                            {ultimaMsg && pasta !== "trash" && (
                              <div className="mt-5 flex flex-wrap gap-2">
                                <Button variant="outline" size="sm" className="rounded-md" onClick={() => responder(m)}><Reply className="size-4" /> Responder</Button>
                                <Button variant="outline" size="sm" className="rounded-md" onClick={() => responder(m, true)}><ReplyAll className="size-4" /> Responder a todos</Button>
                                <Button variant="outline" size="sm" className="rounded-md" onClick={() => encaminhar(m)}><Forward className="size-4" /> Encaminhar</Button>
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </>
            )}
          </section>
        </div>
      </div>

      {vendoBloqueados && (
        <Janela titulo={`Remetentes bloqueados · ${cxAtual?.address ?? ""}`} fechar={() => setVendoBloqueados(false)}>
          <p className="text-sm text-muted-foreground">E-mails novos destes endereços vão direto para o Spam, sem aviso no celular.</p>
          {bloqueadosQ.isPending ? <Carregando tamanho="sm" texto="Carregando" /> : (bloqueadosQ.data?.itens.length ?? 0) === 0 ? (
            <p className="rounded-lg bg-muted/60 p-4 text-center text-sm text-muted-foreground">Nenhum remetente bloqueado. Clique com o botão direito num e-mail e escolha "Bloquear", ou arraste o e-mail até "Solte aqui para bloquear".</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {bloqueadosQ.data!.itens.map((b) => (
                <li key={b.addr} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{b.addr}</span>
                  <Button variant="outline" size="sm" className="rounded-md" disabled={mBlock.isPending} onClick={() => mBlock.mutate({ endereco: b.addr, bloquear: false }, { onSuccess: () => toast.success(`${b.addr} desbloqueado`) })}>Desbloquear</Button>
                </li>
              ))}
            </ul>
          )}
        </Janela>
      )}
      {vendoDeslize && (
        <Janela titulo="Deslizar no celular" fechar={() => setVendoDeslize(false)}>
          <p className="text-sm text-muted-foreground">Escolha o que acontece ao deslizar uma mensagem da lista para cada lado. Fica salvo neste aparelho.</p>
          {([["direita", "Deslizar para a direita →"], ["esquerda", "← Deslizar para a esquerda"]] as const).map(([lado, l]) => (
            <label key={lado} className="block text-sm font-medium">{l}
              <select className={`${inputCls} mt-1 h-10 w-full`} value={deslize[lado]} onChange={(e) => { const v = { ...deslize, [lado]: e.target.value as Acao }; setDeslize(v); try { localStorage.setItem(CHAVE_DESLIZE, JSON.stringify(v)); } catch { /* sem armazenamento */ } }}>
                {(Object.keys(ACAO) as Acao[]).map((a) => <option key={a} value={a}>{ACAO[a].l}</option>)}
              </select>
            </label>
          ))}
          <div className="flex justify-end"><Button variant="brand" onClick={() => setVendoDeslize(false)}>Pronto</Button></div>
        </Janela>
      )}
      {vendoAtalhos && (
        <Janela titulo="Atalhos de teclado" fechar={() => setVendoAtalhos(false)}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {ATALHOS.map(([k, l]) => (
              <div key={k} className="contents"><dt><kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs">{k}</kbd></dt><dd>{l}</dd></div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">Clique com o botão direito numa mensagem para ver todas as ações. No celular, segure o dedo sobre ela.</p>
        </Janela>
      )}
      {assinando !== null && (
        <div role="dialog" aria-modal="true" aria-label="Assinatura" className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
          <form className="flex max-h-[92vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-t-2xl bg-card p-4 shadow-xl sm:rounded-2xl" onSubmit={(e) => { e.preventDefault(); mSig.mutate({ caixa: caixa!, assinatura: assinando }); }}>
            <h2 className="font-display text-lg font-bold">Assinatura de {cxAtual?.address}</h2>
            <label className="text-sm font-medium">Texto<textarea className={`${inputCls} mt-1 min-h-28 w-full py-2`} value={assinando} onChange={(e) => setAssinando(e.target.value)} maxLength={600} /></label>
            <p className="text-xs text-muted-foreground">1ª linha: nome. 2ª: cargo. Demais: contatos. E-mails e tipe.digital viram link.</p>
            <div className="rounded-xl border border-border bg-white p-4" aria-label="Prévia"><div dangerouslySetInnerHTML={{ __html: assinaturaHtml(assinando) || "<em style='color:#575b5f;font-size:13px'>Sem assinatura</em>" }} /></div>
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setAssinando(null)}>Cancelar</Button><Button type="submit" variant="brand" disabled={mSig.isPending}>Salvar</Button></div>
          </form>
        </div>
      )}
    </div>
  );
}

/** Composição no painel de leitura, com campos em linha (De, Para, Cc, Assunto) como nos clientes de e-mail. */
function Escrever({ r, set, de, temAssinatura, envio, enviando, salvando, enviar, salvar, descartar }: {
  r: Rascunho; set: (r: Rascunho) => void; de: string; temAssinatura: boolean; envio: boolean; enviando: boolean; salvando: boolean;
  enviar: () => void; salvar: () => void; descartar: () => void;
}) {
  const pronto = envio && r.para.trim() && r.assunto.trim() && r.texto.trim();
  const linha = "flex items-center gap-3 border-b border-border px-4";
  return (
    <form className="flex min-h-0 flex-1 flex-col bg-card lg:m-3 lg:rounded-lg lg:border lg:border-border lg:shadow-sm" onSubmit={(e) => { e.preventDefault(); if (pronto) enviar(); }}>
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-2 sm:px-3">
        <IconBtn label="Fechar" onClick={descartar} className="lg:hidden"><ArrowLeft /></IconBtn>
        <Button type="submit" variant="brand" size="sm" className="rounded-md" disabled={!pronto || enviando}><Send className="size-4" /> Enviar</Button>
        <Button type="button" variant="ghost" size="sm" className="rounded-md" disabled={salvando} onClick={salvar}><FileText className="size-4" /> <span className="hidden sm:inline">Salvar rascunho</span></Button>
        <span className="flex-1" />
        <Button type="button" variant="ghost" size="sm" className="rounded-md" onClick={descartar}><Trash2 className="size-4" /> <span className="hidden sm:inline">Descartar</span></Button>
      </div>
      <div className={cx(linha, "h-10 text-sm text-muted-foreground")}>De: <strong className="font-medium text-foreground">{de}</strong></div>
      <label className={cx(linha, "h-10 text-sm")}><span className="w-14 shrink-0 text-muted-foreground">Para</span><input className="min-w-0 flex-1 bg-transparent outline-none" value={r.para} onChange={(e) => set({ ...r, para: e.target.value })} placeholder="nome@exemplo.com, outro@exemplo.com" /></label>
      <label className={cx(linha, "h-10 text-sm")}><span className="w-14 shrink-0 text-muted-foreground">Cc</span><input className="min-w-0 flex-1 bg-transparent outline-none" value={r.cc} onChange={(e) => set({ ...r, cc: e.target.value })} /></label>
      <label className={cx(linha, "h-11")}><span className="sr-only">Assunto</span><input className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground" value={r.assunto} onChange={(e) => set({ ...r, assunto: e.target.value })} placeholder="Adicione um assunto" maxLength={300} /></label>
      <label className="flex min-h-0 flex-1 flex-col"><span className="sr-only">Mensagem</span><textarea className="min-h-56 flex-1 resize-none bg-transparent px-4 py-3 text-[15px] leading-relaxed outline-none" value={r.texto} onChange={(e) => set({ ...r, texto: e.target.value })} /></label>
      {temAssinatura && <p className="shrink-0 border-t border-border px-4 py-2 text-xs text-muted-foreground">A assinatura de {de} já está no texto, abaixo de "Atenciosamente,". Escreva acima dela.</p>}
      {!envio && <p className="shrink-0 border-t border-border px-4 py-2 text-xs text-destructive">Envio desligado: falta RESEND_API_KEY.</p>}
    </form>
  );
}

function Janela({ titulo, fechar, children }: { titulo: string; fechar: () => void; children: ReactNode }) {
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === "Escape") fechar(); }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, [fechar]);
  return (
    <div role="dialog" aria-modal="true" aria-label={titulo} className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) fechar(); }}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-2xl bg-card p-5 shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between gap-3"><h2 className="truncate font-display text-lg font-bold">{titulo}</h2><IconBtn label="Fechar" onClick={fechar}><X /></IconBtn></div>
        {children}
      </div>
    </div>
  );
}

/** Item da lista: clique (Ctrl/Shift para selecionar), botão direito, arrastar para pastas e deslizar no celular. */
function ItemEmail({ it, pasta, ativo, selecionado, modoSelecao, deslize, onClick, onCheck, onAcao, onMover, onLida, onEstrela, onArrastar, onFimArraste, onMenu, menu }: {
  it: any; pasta: Pasta; ativo: boolean; selecionado: boolean; modoSelecao: boolean; deslize: Deslize;
  onClick: (e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }) => void; onCheck: () => void; onAcao: (a: Acao) => void;
  onMover: (p: Pasta) => void; onLida: (v: boolean) => void; onEstrela: (v: boolean) => void;
  onArrastar: (e: DragEv) => void; onFimArraste: () => void; onMenu: () => void; menu: ReactNode;
}) {
  const [dx, setDx] = useState(0);
  const toque = useRef<{ x: number; y: number; ativo: boolean } | null>(null);
  const deslizou = useRef(false);
  const quem = it.direction === "out" ? (it.to_addrs ?? []).map((a: any) => a.nome || a.email).join(", ") || "(sem destinatário)" : it.from_name || it.from_addr;
  const naoLido = !it.is_read;
  const lado: Acao = dx > 0 ? deslize.direita : deslize.esquerda;
  const A = ACAO[lado];
  const LIMITE = 90;
  return (
    <ContextMenu onOpenChange={(v) => { if (v) onMenu(); }}>
      <ContextMenuTrigger asChild>
        <li id={`email-${it.id}`} className="group relative overflow-hidden" style={{ touchAction: "pan-y" }}
          draggable onDragStart={onArrastar} onDragEnd={onFimArraste}
          onTouchStart={(e) => { const t = e.touches[0]; if (!t) return; toque.current = { x: t.clientX, y: t.clientY, ativo: false }; deslizou.current = false; }}
          onTouchMove={(e) => {
            const c = toque.current, t = e.touches[0];
            if (!c || !t) return;
            const d = t.clientX - c.x, dy = t.clientY - c.y;
            if (!c.ativo) { if (Math.abs(d) > 12 && Math.abs(d) > Math.abs(dy) * 1.5) c.ativo = true; else if (Math.abs(dy) > 12) { toque.current = null; return; } }
            if (c.ativo) { deslizou.current = true; setDx(Math.max(-170, Math.min(170, d))); }
          }}
          onTouchEnd={() => { if (Math.abs(dx) > LIMITE) onAcao(dx > 0 ? deslize.direita : deslize.esquerda); setDx(0); toque.current = null; }}
          onTouchCancel={() => { setDx(0); toque.current = null; }}>
          {dx !== 0 && lado !== "nada" && (
            <div aria-hidden className={cx("absolute inset-0 flex items-center gap-2 px-5 text-sm font-medium text-white transition-opacity", A.cor, dx > 0 ? "justify-start" : "justify-end", Math.abs(dx) > LIMITE ? "opacity-100" : "opacity-70")}>
              <A.i className="size-5" /><span>{lado === "lida" ? (naoLido ? "Lida" : "Não lida") : A.l}</span>
            </div>
          )}
          <div className={cx("relative", ativo || selecionado ? "bg-brand-soft/60" : "bg-card")} style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: dx ? "none" : "transform .18s ease-out" }}>
            <button type="button" onClick={(e) => { if (deslizou.current) { deslizou.current = false; return; } onClick(e); }} aria-current={ativo ? "true" : undefined}
              className="flex w-full gap-3 border-b border-border/60 py-2.5 pl-4 pr-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-none">
              {naoLido && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-brand-strong" />}
              <span className={cx("mt-0.5", modoSelecao || selecionado ? "invisible" : "lg:group-hover:invisible")}><Foto nome={String(it.from_name || it.from_addr || "?")} className="size-8 text-[11px]" /></span>
              <span className="min-w-0 flex-1">
                <span className={cx("block truncate pr-16 text-sm", naoLido && "font-semibold")}>{it.folder === "drafts" ? <span className="text-destructive">[Rascunho] </span> : null}{quem}</span>
                <span className="flex items-center gap-2">
                  <span className={cx("min-w-0 flex-1 truncate text-sm", naoLido ? "font-semibold text-brand-strong" : "text-foreground/90")}>{it.subject || "(sem assunto)"}</span>
                  <span className={cx("shrink-0 text-xs", naoLido ? "font-semibold text-foreground" : "text-muted-foreground")}>{quandoLista(it.at)}</span>
                </span>
                <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                  {(it.attachments?.length ?? 0) > 0 && <Paperclip className="size-3 shrink-0" aria-label="Com anexo" />}
                  <span className="truncate">{it.snippet}</span>
                </span>
              </span>
            </button>
            <input type="checkbox" aria-label={`Selecionar ${it.subject || "mensagem"}`} checked={selecionado} onChange={onCheck}
              className={cx("absolute left-6 top-5 size-4 cursor-pointer accent-[var(--brand-primary-strong)]", modoSelecao || selecionado ? "" : "opacity-0 focus:opacity-100 lg:group-hover:opacity-100")} />
            {/* Ações rápidas ao passar o mouse */}
            <span className="absolute right-2 top-1.5 hidden items-center gap-0.5 rounded-md bg-card/95 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 lg:flex">
              {pasta !== "trash" && <button type="button" onClick={() => onMover("trash")} aria-label="Excluir" title="Excluir" className="grid size-7 place-items-center rounded hover:bg-muted"><Trash2 className="size-3.5" /></button>}
              {pasta !== "trash" && pasta !== "archive" && <button type="button" onClick={() => onMover("archive")} aria-label="Arquivar" title="Arquivar" className="grid size-7 place-items-center rounded hover:bg-muted"><Archive className="size-3.5" /></button>}
              <button type="button" onClick={() => onLida(naoLido)} aria-label={naoLido ? "Marcar como lida" : "Marcar como não lida"} title={naoLido ? "Marcar como lida" : "Marcar como não lida"} className="grid size-7 place-items-center rounded hover:bg-muted">{naoLido ? <MailOpen className="size-3.5" /> : <Mail className="size-3.5" />}</button>
              <button type="button" onClick={() => onEstrela(!it.starred)} aria-label={it.starred ? "Tirar estrela" : "Marcar com estrela"} title={it.starred ? "Tirar estrela" : "Estrela"} className="grid size-7 place-items-center rounded hover:bg-muted"><Star className={cx("size-3.5", it.starred && "fill-current text-amber-500")} /></button>
            </span>
            {it.starred && <Star aria-label="Com estrela" className="pointer-events-none absolute bottom-3 right-3 size-3.5 fill-current text-amber-500 lg:group-hover:opacity-0" />}
          </div>
        </li>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-64 [&_[role=menuitem]]:gap-2.5">{menu}</ContextMenuContent>
    </ContextMenu>
  );
}
