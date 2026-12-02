import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { NONCE_META, podeAtivar, sha256Hex } from "./cadastro-conta";

/**
 * Ativa a conta recém-criada no /cadastro sem o link do e-mail, para o dono pagar na hora.
 * Exige o segredo de uso único cujo hash foi gravado no signUp; devolve um token de login
 * de uso único (magic link) que o navegador troca pela sessão com verifyOtp.
 */
export const ativarContaNova = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ userId: z.string().uuid(), nonce: z.string().regex(/^[0-9a-f]{64}$/) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { rateLimit, logSecurityEvent } = await import("./security.server");
    if (!(await rateLimit(`conta-nova:${data.userId}`, 5, 900))) return { ok: false as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: u } = await supabaseAdmin.auth.admin.getUserById(data.userId);
    const user = u.user;
    if (!user?.email || !podeAtivar(user, await sha256Hex(data.nonce))) {
      await logSecurityEvent({
        action: "cadastro_ativacao",
        result: "denied",
        actorId: data.userId,
      });
      return { ok: false as const };
    }
    const meta = { ...(user.user_metadata ?? {}), [NONCE_META]: null };
    const { error: e1 } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
      email_confirm: true,
      user_metadata: meta,
    });
    if (e1) return { ok: false as const };
    const { data: link, error: e2 } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: user.email,
    });
    const tokenHash = link?.properties?.hashed_token;
    if (e2 || !tokenHash) return { ok: false as const };
    return { ok: true as const, tokenHash };
  });
