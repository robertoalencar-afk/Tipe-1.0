import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Publica no Instagram o post da agenda que venceu (agendador tipe-cron, a cada 5 min).
export const Route = createFileRoute("/api/public/instagram/publicar")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { publicarAgendado } = await import("@/lib/tipe/instagram-publicar.server");
        try {
          const r = await publicarAgendado();
          if ("post" in r) console.log("instagram", JSON.stringify(r));
          return Response.json(r);
        } catch (e) {
          console.error("instagram publicar", (e as Error).message);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
