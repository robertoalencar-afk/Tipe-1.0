import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Implantação pela Lebre no WhatsApp (agendador tipe-cron, a cada 5 minutos): boas-vindas que
// ficaram pendentes, lembretes do que falta (seg a sáb, 9h às 19h de Fortaleza) e conclusão.
export const Route = createFileRoute("/api/public/implantacao/lembretes")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { processarImplantacoes } =
          await import("@/lib/tipe/crm/implantacao-whatsapp.server");
        try {
          const r = await processarImplantacoes(supabaseAdmin as never);
          return Response.json({ ok: true, ...r });
        } catch (e) {
          console.error("implantacao lembretes", (e as Error).message);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
