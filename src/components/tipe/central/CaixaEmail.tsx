import { Carregando } from "@/components/tipe/Carregando";
import { useEffect, useState, type ReactNode } from "react";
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
import { Aviso, Esqueleto, iniciais, inputCls } from "@/components/tipe/painel/ui";
import { deleteMailForever, getMailOverview, getMailThread, listMail, saveMailDraft, saveMailSignature, sendMail, updateMail } from "@/lib/tipe/central-email.functions";
import { CorpoEmail } from "@/components/tipe/central/CorpoEmail";
import { PASTA_LABEL, assinaturaHtml, assuntoEncaminhar, blocoAssinatura, assuntoResposta, citar, type Pasta } from "@/lib/tipe/mail";

const ICONE: Record<Pasta, typeof Inbox> = { inbox: Inbox, sent: Send, drafts: FileText, spam: Ban, trash: Trash2, archive: Archive };
const ORDEM: Pasta[] = ["inbox", "drafts", "sent", "archive", "spam", "trash"];
type Rascunho = { id?: string; para: string; cc: string; assunto: string; texto: string; respondeId?: string };
type Filtro = "todos" | "naolidos" | "estrela";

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
  const fOverview = useServerFn(getMailOverview), fLista = useServerFn(listMail), fThread = useServerFn(getMailThread), fUpd = useServerFn(updateMail), fDel = useServerFn(deleteMailForever), fSend = useServerFn(sendMail), fDraft = useServerFn(saveMailDraft), fSig = useServerFn(saveMailSignature);
  const [caixa, setCaixa] = useState<string | null>(null);
  const [pasta, setPasta] = useState<Pasta>("inbox");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [aberto, setAberto] = useState<string | null>(null);
  const [escrevendo, setEscrevendo] = useState<Rascunho | null>(null);
  const [assinando, setAssinando] = useState<string | null>(null);
  const [pastasCelular, setPastasCelular] = useState(false);
  const [expandidas, setExpandidas] = useState<Set<string>>(new Set());

  const ov = useQuery({ queryKey: ["mail-ov"], queryFn: () => fOverview(), refetchInterval: 30_000 });
  useEffect(() => { if (!caixa && ov.data?.caixas[0]) setCaixa(ov.data.caixas[0].address); }, [ov.data, caixa]);
  const estrela = filtro === "estrela";
  const lista = useQuery({ queryKey: ["mail-list", caixa, pasta, busca, estrela], enabled: Boolean(caixa), refetchInterval: 30_000, queryFn: () => fLista({ data: { caixa: caixa!, pasta, ...(busca ? { busca } : {}), ...(estrela ? { estrela: true } : {}), pagina: 0 } }) });
  const conversa = useQuery({ queryKey: ["mail-thread", aberto], enabled: Boolean(aberto), queryFn: () => fThread({ data: { id: aberto! } }) });
  useEffect(() => { setExpandidas(new Set()); }, [aberto]);
  const inv = () => Promise.all([qc.invalidateQueries({ queryKey: ["mail-ov"] }), qc.invalidateQueries({ queryKey: ["mail-list"] }), qc.invalidateQueries({ queryKey: ["mail-thread"] })]);
  const mUpd = useMutation({ mutationFn: (v: { ids: string[]; pasta?: Pasta; lida?: boolean; estrela?: boolean }) => fUpd({ data: v }), onSuccess: inv, onError: (e: Error) => toast.error(e.message) });
  const mDel = useMutation({ mutationFn: (ids: string[]) => fDel({ data: { ids } }), onSuccess: () => { setAberto(null); toast.success("Excluído para sempre"); inv(); }, onError: (e: Error) => toast.error(e.message) });
  const mSend = useMutation({ mutationFn: (r: Rascunho) => fSend({ data: { caixa: caixa!, para: r.para, cc: r.cc, assunto: r.assunto, texto: r.texto, ...(r.respondeId ? { respondeId: r.respondeId } : {}), ...(r.id ? { rascunhoId: r.id } : {}) } }), onSuccess: () => { toast.success("E-mail enviado"); setEscrevendo(null); inv(); }, onError: (e: Error) => toast.error(e.message) });
  const mDraft = useMutation({ mutationFn: (r: Rascunho) => fDraft({ data: { caixa: caixa!, para: r.para, cc: r.cc, assunto: r.assunto, texto: r.texto, ...(r.id ? { rascunhoId: r.id } : {}) } }), onSuccess: () => { toast.success("Rascunho salvo"); setEscrevendo(null); inv(); }, onError: (e: Error) => toast.error(e.message) });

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
  const mover = (p: Pasta, ids = idsAbertos) => { if (!ids.length) return; mUpd.mutate({ ids, pasta: p }); if (ids === idsAbertos) setAberto(null); };
  const irPasta = (endereco: string, p: Pasta) => { setCaixa(endereco); setPasta(p); setAberto(null); setPastasCelular(false); };
  const temAberto = Boolean(aberto && msgs.length);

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
                  {ORDEM.map((p) => { const I = ICONE[p]; const n = nao(c.address, p); const sel = pasta === p; return (
                    <li key={p}>
                      <button type="button" onClick={() => irPasta(c.address, p)} aria-current={sel ? "page" : undefined}
                        className={cx("relative flex w-full items-center gap-3 rounded-md py-1.5 pl-8 pr-3 text-left text-sm transition-colors hover:bg-muted", sel && "bg-brand-soft/70 font-semibold hover:bg-brand-soft/70")}>
                        {sel && <span aria-hidden className="absolute inset-y-1.5 left-1.5 w-[3px] rounded-full bg-brand-strong" />}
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
      <div className="border-t border-border p-2">
        <button type="button" onClick={() => { setAssinando(cxAtual?.signature ?? ""); setPastasCelular(false); }} className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-muted">
          <Signature className="size-4 text-muted-foreground" /> Assinatura
        </button>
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
          <Comando icone={Reply} rotulo="Responder" disabled={!temAberto || pasta === "trash"} onClick={() => ultima && responder(ultima)} />
          <Comando icone={ReplyAll} rotulo="Responder a todos" curto disabled={!temAberto || pasta === "trash"} onClick={() => ultima && responder(ultima, true)} />
          <Comando icone={Forward} rotulo="Encaminhar" disabled={!temAberto || pasta === "trash"} onClick={() => ultima && encaminhar(ultima)} />
          <span aria-hidden className="mx-1.5 h-5 w-px bg-border" />
          <Comando icone={Mail} rotulo="Marcar como não lida" curto disabled={!temAberto} onClick={() => { mUpd.mutate({ ids: idsAbertos, lida: false }); setAberto(null); }} />
          <Comando icone={Star} rotulo={ultima?.starred ? "Tirar estrela" : "Estrela"} disabled={!temAberto} onClick={() => ultima && mUpd.mutate({ ids: [ultima.id], estrela: !ultima.starred })} />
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
                    {g.itens.map((it: any) => {
                      const quem = it.direction === "out" ? (it.to_addrs ?? []).map((a: any) => a.nome || a.email).join(", ") || "(sem destinatário)" : it.from_name || it.from_addr;
                      const naoLido = !it.is_read;
                      const sel = aberto === it.id;
                      return (
                        <li key={it.id} className="group relative">
                          <button type="button" onClick={() => abrirItem(it)} aria-current={sel ? "true" : undefined}
                            className={cx("flex w-full gap-3 border-b border-border/60 py-2.5 pl-4 pr-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-none", sel && "bg-brand-soft/60 hover:bg-brand-soft/60")}>
                            {naoLido && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-brand-strong" />}
                            <Foto nome={String(it.from_name || it.from_addr || "?")} className="mt-0.5 size-8 text-[11px]" />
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
                          {/* Ações rápidas ao passar o mouse */}
                          <span className="absolute right-2 top-1.5 flex items-center gap-0.5 rounded-md bg-card/95 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                            {pasta !== "trash" && <button type="button" onClick={() => mover("trash", [it.id])} aria-label="Excluir" title="Excluir" className="grid size-7 place-items-center rounded hover:bg-muted"><Trash2 className="size-3.5" /></button>}
                            <button type="button" onClick={() => mUpd.mutate({ ids: [it.id], lida: naoLido })} aria-label={naoLido ? "Marcar como lida" : "Marcar como não lida"} title={naoLido ? "Marcar como lida" : "Marcar como não lida"} className="grid size-7 place-items-center rounded hover:bg-muted">{naoLido ? <MailOpen className="size-3.5" /> : <Mail className="size-3.5" />}</button>
                            <button type="button" onClick={() => mUpd.mutate({ ids: [it.id], estrela: !it.starred })} aria-label={it.starred ? "Tirar estrela" : "Marcar com estrela"} title={it.starred ? "Tirar estrela" : "Estrela"} className="grid size-7 place-items-center rounded hover:bg-muted"><Star className={cx("size-3.5", it.starred && "fill-current text-amber-500")} /></button>
                          </span>
                          {it.starred && <Star aria-label="Com estrela" className="pointer-events-none absolute bottom-3 right-3 size-3.5 fill-current text-amber-500 group-hover:opacity-0" />}
                        </li>
                      );
                    })}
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
                    <IconBtn label="Marcar como não lida" onClick={() => { mUpd.mutate({ ids: idsAbertos, lida: false }); setAberto(null); }}><Mail /></IconBtn>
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
