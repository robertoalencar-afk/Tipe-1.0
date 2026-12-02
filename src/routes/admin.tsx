import { createFileRoute } from "@tanstack/react-router";
import { TelaEntrar } from "./entrar";

/**
 * Único link de acesso da equipe Tipe (fundador e equipe interna) à Central
 * (decisão do Roberto, 02/12/2026). Restaurantes continuam em /entrar.
 */
export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Acesso da equipe — Tipe" },
      { name: "description", content: "Acesso administrativo da equipe Tipe." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => <TelaEntrar r="/central" admin />,
});
