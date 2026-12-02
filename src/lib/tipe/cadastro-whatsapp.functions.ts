import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Preenche o /cadastro com o que a pessoa já informou no formulário do WhatsApp.
 * Público: quem tem o link (token de 128 bits enviado só para aquele WhatsApp, válido por 7 dias).
 */
export const lerCadastroWhatsapp = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ token: z.string().regex(/^[0-9a-f]{32}$/) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { lerPreenchimento } = await import("./crm/cadastro-whatsapp.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas wa_* fora dos tipos gerados
    return lerPreenchimento(supabaseAdmin as unknown as { from: (t: string) => any }, data.token);
  });
