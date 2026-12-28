// Rotinas agendadas da TIPE (antes eram agendadas pela Lovable).
//   a cada minuto:   POST /api/public/pdv/sync          (PDVs sem webhook)
//   a cada 5 minutos: POST /api/public/payments/reconcile (pagamentos presos)
//   a cada minuto:   POST /api/public/menu/review (só roda quem venceu o next_run; traduções
//                    em andamento voltam em 1 minuto, o resto segue a cada 5)
//   a cada 5 minutos: POST /api/public/instagram/publicar (post aprovado da agenda do Instagram)
//   a cada 5 minutos: POST /api/public/implantacao/lembretes (Lebre: boas-vindas e lembretes da implantação)
//   dias úteis 9h10 (Fortaleza): POST /api/public/prospeccao/email-diario (lote de prospecção)
//     (na Cloudflare os dias vão de 1 = domingo a 7 = sábado, então 2-6 é segunda a sexta)
const JOBS = {
  "* * * * *": ["/api/public/pdv/sync", "/api/internal/fiscal/process", "/api/public/menu/review"],
  "*/5 * * * *": ["/api/public/payments/reconcile", "/api/public/instagram/publicar", "/api/public/implantacao/lembretes"],
  "10 12 * * 2-6": ["/api/public/prospeccao/email-diario"],
};

export default {
  async scheduled(event, env, ctx) {
    const paths = JOBS[event.cron] ?? [];
    ctx.waitUntil(
      Promise.all(
        paths.map(async (path) => {
          const res = await env.APP.fetch(`https://tipe.digital${path}`, {
            method: "POST",
            headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
          });
          if (!res.ok) console.error("cron", path, res.status, (await res.text()).slice(0, 200));
        }),
      ),
    );
  },
};
