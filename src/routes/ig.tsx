import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Link da bio do Instagram (tipe.digital/ig). Marca a visita como vinda do Instagram
 * (UTM guardada no navegador): o lead do formulário chega no CRM com origem "instagram"
 * e o WhatsApp abre com a mensagem do Instagram. 302 para poder trocar o destino depois.
 */
export const Route = createFileRoute("/ig")({
  beforeLoad: ({ location }) => {
    const q = new URLSearchParams(location.searchStr ?? "");
    const medium = (q.get("m") ?? "bio").replace(/[^a-z0-9_-]/gi, "").slice(0, 30) || "bio";
    const campanha = (q.get("c") ?? "perfil").replace(/[^a-z0-9_-]/gi, "").slice(0, 40) || "perfil";
    throw redirect({
      href: `/?utm_source=instagram&utm_medium=${medium}&utm_campaign=${campanha}`,
      statusCode: 302,
    });
  },
});
