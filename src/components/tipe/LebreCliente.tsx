import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Send, X } from "lucide-react";
import lebreAvatar from "@/assets/lebre/avatar-feliz.webp";
import { perguntarLebreCliente } from "@/lib/tipe/lebre-cliente.functions";
import type { MenuLanguage } from "@/lib/tipe/menu-intelligence";

type Msg = { de: "cliente" | "lebre"; texto: string; pratos?: string[] };

const L = {
  pt: {
    abrir: "Pergunte à Lebre",
    titulo: "Lebre",
    sub: "Tira dúvidas do cardápio. Para pedir, toque no prato.",
    ola: "Oi! Posso te ajudar a escolher. O que você está com vontade de comer?",
    campo: "Sua pergunta",
    placeholder: "Ex.: tem opção sem glúten?",
    enviar: "Enviar pergunta",
    fechar: "Fechar a Lebre",
    pensando: "Pensando…",
    erro: "Não consegui responder agora. Tente de novo ou chame o garçom.",
    aviso: "A Lebre pode errar. Alergia? Confirme com a equipe.",
    sugestoes: ["O que você recomenda?", "Tem opção sem glúten?", "Algo leve para dividir?"],
    ver: "Ver",
  },
  en: {
    abrir: "Ask Lebre",
    titulo: "Lebre",
    sub: "Menu questions answered. To order, tap the dish.",
    ola: "Hi! I can help you choose. What are you in the mood for?",
    campo: "Your question",
    placeholder: "E.g.: any gluten-free options?",
    enviar: "Send question",
    fechar: "Close Lebre",
    pensando: "Thinking…",
    erro: "I couldn't answer right now. Try again or call the waiter.",
    aviso: "Lebre can make mistakes. Allergies? Check with the staff.",
    sugestoes: ["What do you recommend?", "Any gluten-free options?", "Something light to share?"],
    ver: "View",
  },
  es: {
    abrir: "Pregúntale a Lebre",
    titulo: "Lebre",
    sub: "Resuelve dudas del menú. Para pedir, toca el plato.",
    ola: "¡Hola! Te ayudo a elegir. ¿Qué tienes ganas de comer?",
    campo: "Tu pregunta",
    placeholder: "Ej.: ¿hay opción sin gluten?",
    enviar: "Enviar pregunta",
    fechar: "Cerrar Lebre",
    pensando: "Pensando…",
    erro: "No pude responder ahora. Intenta de nuevo o llama al mesero.",
    aviso: "Lebre puede equivocarse. ¿Alergias? Confirma con el equipo.",
    sugestoes: ["¿Qué me recomiendas?", "¿Hay opción sin gluten?", "¿Algo ligero para compartir?"],
    ver: "Ver",
  },
} as const;

/**
 * Lebre do cliente: botão flutuante que abre uma conversa curta sobre o cardápio.
 * Usada no cardápio da mesa (Tipe Order) e na fila de espera (Tipe Reserva).
 */
export function LebreCliente({
  slug,
  onde,
  idioma = "pt",
  pratos = [],
  onAbrirPrato,
  acimaDoCarrinho = false,
}: {
  slug: string;
  onde: "mesa" | "fila";
  idioma?: MenuLanguage;
  /** Código e nome dos pratos, para mostrar atalhos dos pratos citados. */
  pratos?: Array<{ code: string; nome: string }>;
  onAbrirPrato?: ((code: string) => void) | undefined;
  /** Sobe o botão quando a barra do carrinho está aberta. */
  acimaDoCarrinho?: boolean;
}) {
  const t = L[idioma];
  const [aberta, setAberta] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    fim.current?.scrollIntoView({ block: "end" });
  }, [msgs, enviando]);

  useEffect(() => {
    if (!aberta) return;
    campo.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && fechar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aberta]);

  function fechar() {
    setAberta(false);
    botao.current?.focus();
  }

  async function perguntar(pergunta: string) {
    const q = pergunta.trim().slice(0, 400);
    if (!q || enviando) return;
    const historico = msgs.slice(-4).map(({ de, texto }) => ({ de, texto }));
    setMsgs((m) => [...m, { de: "cliente", texto: q }]);
    setTexto("");
    setEnviando(true);
    try {
      const r = await perguntarLebreCliente({
        data: { slug, onde, idioma, pergunta: q, historico },
      });
      setMsgs((m) => [...m, { de: "lebre", texto: r.resposta, pratos: r.pratos }]);
    } catch {
      setMsgs((m) => [...m, { de: "lebre", texto: t.erro }]);
    } finally {
      setEnviando(false);
    }
  }

  const nomeDe = (code: string) => pratos.find((p) => p.code === code)?.nome;

  return (
    <>
      {!aberta && (
        <button
          ref={botao}
          type="button"
          aria-label={t.abrir}
          title={t.abrir}
          onClick={() => setAberta(true)}
          className={`fixed right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full border border-border bg-card shadow-md transition-[bottom] duration-200 ${acimaDoCarrinho ? "bottom-28" : "bottom-5"}`}
        >
          <img src={lebreAvatar} alt="" width={44} height={44} className="h-11 w-11 rounded-full" />
        </button>
      )}
      {aberta &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 sm:items-center">
            <button
              type="button"
              aria-label={t.fechar}
              tabIndex={-1}
              className="absolute inset-0 cursor-default"
              onClick={fechar}
            />
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="lebre-cliente-titulo"
              className="relative flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-2xl border border-border bg-background shadow-xl sm:rounded-2xl"
            >
              <header className="flex items-center gap-3 border-b border-border p-4">
                <img
                  src={lebreAvatar}
                  alt=""
                  width={40}
                  height={40}
                  className="h-10 w-10 rounded-full"
                />
                <div className="min-w-0 flex-1">
                  <h2 id="lebre-cliente-titulo" className="font-semibold">
                    {t.titulo}
                  </h2>
                  <p className="text-xs text-muted-foreground">{t.sub}</p>
                </div>
                <button
                  type="button"
                  aria-label={t.fechar}
                  title={t.fechar}
                  onClick={fechar}
                  className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-muted"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </header>

              <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
                <p className="max-w-[85%] rounded-2xl rounded-tl-sm bg-muted px-3 py-2 text-sm">
                  {t.ola}
                </p>
                {msgs.map((m, k) => (
                  <div key={k} className={m.de === "cliente" ? "flex justify-end" : ""}>
                    <p
                      className={`max-w-[85%] whitespace-pre-line rounded-2xl px-3 py-2 text-sm ${m.de === "cliente" ? "rounded-tr-sm bg-primary text-primary-foreground" : "rounded-tl-sm bg-muted"}`}
                    >
                      {m.texto}
                    </p>
                    {m.de === "lebre" && onAbrirPrato && !!m.pratos?.length && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {m.pratos.map((code) => {
                          const nome = nomeDe(code);
                          return nome ? (
                            <button
                              key={code}
                              type="button"
                              onClick={() => {
                                setAberta(false);
                                onAbrirPrato(code);
                              }}
                              className="min-h-11 rounded-full border border-primary/40 px-3 text-sm font-medium text-primary"
                            >
                              {t.ver} {nome}
                            </button>
                          ) : null;
                        })}
                      </div>
                    )}
                  </div>
                ))}
                {enviando && (
                  <p role="status" className="text-sm text-muted-foreground">
                    {t.pensando}
                  </p>
                )}
                {!msgs.length && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {t.sugestoes.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => perguntar(s)}
                        className="min-h-11 rounded-full border border-border bg-card px-3 text-sm"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
                <div ref={fim} />
              </div>

              <form
                className="border-t border-border p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void perguntar(texto);
                }}
              >
                <label htmlFor="lebre-cliente-campo" className="sr-only">
                  {t.campo}
                </label>
                <div className="flex gap-2">
                  <input
                    id="lebre-cliente-campo"
                    ref={campo}
                    value={texto}
                    maxLength={400}
                    onChange={(e) => setTexto(e.target.value)}
                    placeholder={t.placeholder}
                    autoComplete="off"
                    className="min-h-12 flex-1 rounded-xl border border-border bg-card px-3 text-base"
                  />
                  <button
                    type="submit"
                    aria-label={t.enviar}
                    title={t.enviar}
                    disabled={!texto.trim() || enviando}
                    className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground disabled:opacity-50"
                  >
                    <Send className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
                <p className="mt-2 text-center text-[11px] text-muted-foreground">{t.aviso}</p>
              </form>
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
