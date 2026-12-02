import { MfaGate } from "@/components/tipe/FounderMfaGate";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { usuarioDaSessao } from "@/integrations/supabase/lazy";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const user = await usuarioDaSessao();
    // Central é da equipe Tipe: o acesso dela é /admin. O resto (restaurantes) segue em /entrar.
    if (!user)
      throw redirect({
        to: /^\/(central|admin|backoffice)(\/|$)/.test(location.pathname) ? "/admin" : "/entrar",
      });
    return { user };
  },
  // Quem ativou a verificação em duas etapas confirma o código antes de qualquer área.
  component: () => (
    <MfaGate>
      <Outlet />
    </MfaGate>
  ),
});
