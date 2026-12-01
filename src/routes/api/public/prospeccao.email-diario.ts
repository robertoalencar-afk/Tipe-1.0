import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Lote diário de e-mails de prospecção (agendador tipe-cron, dias úteis de manhã).
// Mesmas regras do lote da Central: limite diário, opt-out, sequência D0/D3/D8.
export const Route = createFileRoute("/api/public/prospeccao/email-diario")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { loteDiarioAutomatico } = await import("@/lib/tipe/prospeccao-email.server");
        try {
          const r = await loteDiarioAutomatico(supabaseAdmin as never);
          return Response.json({ ok: true, desligado: r.desligado, enviados: r.enviados, falhas: r.falhas.length });
        } catch (e) {
          console.error("prospeccao email-diario", (e as Error).message);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
