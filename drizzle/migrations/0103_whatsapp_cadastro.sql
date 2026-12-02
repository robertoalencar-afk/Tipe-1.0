-- Cadastro do restaurante pelo formulário nativo do WhatsApp (WhatsApp Flow), 12/2026.
-- cadastro: respostas do formulário + dados públicos do CNPJ e o passo atual
--   (formulario -> confirmar -> confirmado).
-- cadastro_token: segredo de 128 bits usado como flow_token e no link /cadastro?wa=...;
--   vale 7 dias (conferido no servidor). Só o service role lê o link; a Central já lê a conversa.
-- Reversível: DROP COLUMN das duas.
ALTER TABLE public.wa_conversations ADD COLUMN IF NOT EXISTS cadastro jsonb;
ALTER TABLE public.wa_conversations ADD COLUMN IF NOT EXISTS cadastro_token text;
CREATE UNIQUE INDEX IF NOT EXISTS wa_conversations_cadastro_token_key
  ON public.wa_conversations (cadastro_token) WHERE cadastro_token IS NOT NULL;
