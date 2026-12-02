import { useEffect, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { mensagemWhatsappPorOrigem, whatsappLink } from "@/lib/tipe/contact";
import { getAttribution, trackCta } from "@/lib/tipe/tracking";

const PUBLICAS = [
  "/",
  "/simulador",
  "/cadastro",
  "/entrar",
  "/precos",
  "/pay",
  "/order",
  "/cozinha",
  "/equipe",
  "/gestao",
  "/lebre",
  "/reserva",
  "/integracoes",
  "/ajuda",
  "/solicitar-demonstracao",
  "/teste-gratis",
  "/termos",
  "/termos-parceiros",
  "/cookies",
];
const PREFIXOS = ["/legal", "/produtos/", "/privacidade", "/guia/"];

/** Páginas públicas do site: lá aparecem o WhatsApp e a Lebre flutuantes. */
export function ehPaginaPublica(pathname: string) {
  const path = pathname.replace(/\/$/, "") || "/";
  return PUBLICAS.includes(path) || PREFIXOS.some((p) => path.startsWith(p));
}

/** Botão flutuante de WhatsApp nas páginas públicas, logo acima do botão da Lebre. */
export function WhatsAppFloat() {
  const { pathname } = useLocation();
  // Quem veio do Instagram abre a conversa com a mensagem do Instagram (a Lebre marca a origem).
  const [href, setHref] = useState(() => whatsappLink(mensagemWhatsappPorOrigem(null)));
  useEffect(
    () => setHref(whatsappLink(mensagemWhatsappPorOrigem(getAttribution().utm_source))),
    [pathname],
  );
  if (!ehPaginaPublica(pathname)) return null;
  const aboveLebre = true;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => trackCta("whatsapp_flutuante")}
      aria-label="Fale no WhatsApp"
      className={`flutuante-tipe group fixed right-3 z-40 grid h-11 w-11 place-items-center rounded-full bg-[#25D366] text-white shadow-lg transition-transform hover:-translate-y-0.5 print:hidden sm:right-6 sm:h-12 sm:w-12 ${aboveLebre ? "bottom-[4.5rem] sm:bottom-[5.25rem]" : "bottom-4 sm:bottom-6"}`}
    >
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-6 w-6">
        <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.6-.92-2.2-.24-.58-.49-.5-.67-.5h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.75-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.32l-.34-.2-3.56.93.95-3.47-.22-.36a9.4 9.4 0 0 1-1.44-5.02c0-5.2 4.23-9.43 9.44-9.43 2.52 0 4.89.99 6.67 2.77a9.37 9.37 0 0 1 2.76 6.67c0 5.2-4.24 9.43-9.45 9.43m8.03-17.46A11.27 11.27 0 0 0 12.04.72C5.79.72.7 5.8.7 12.06c0 2 .52 3.95 1.52 5.67L.6 23.6l6.01-1.58a11.3 11.3 0 0 0 5.42 1.38h.01c6.25 0 11.34-5.09 11.34-11.34 0-3.03-1.18-5.88-3.3-8.02" />
      </svg>
      <span className="pointer-events-none absolute right-full mr-3 hidden whitespace-nowrap rounded-full bg-foreground px-3 py-1.5 text-xs font-semibold text-background opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 sm:block">
        Fale no WhatsApp
      </span>
    </a>
  );
}
