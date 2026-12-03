-- Implantação acompanhada pela Lebre no WhatsApp, 12/2026.
-- Uma linha por restaurante, criada quando o pagamento do plano é confirmado pelo Pagar.me.
-- Guarda a conversa usada, quando saíram as boas-vindas e os lembretes, e quando concluiu.
-- Só o service role lê e escreve (RLS ligada, sem política). Reversível: DROP TABLE.
CREATE TABLE IF NOT EXISTS public.wa_implantacoes (
  restaurant_id uuid PRIMARY KEY REFERENCES public.restaurants(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES public.wa_conversations(id) ON DELETE SET NULL,
  phone text NOT NULL CHECK (phone ~ '^55[0-9]{10,11}$'),
  contato text CHECK (contato IS NULL OR length(contato) <= 120),
  email text CHECK (email IS NULL OR length(email) <= 254),
  status text NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa', 'concluida', 'pausada')),
  boas_vindas_at timestamptz,
  ultimo_erro text CHECK (ultimo_erro IS NULL OR length(ultimo_erro) <= 300),
  tentativas integer NOT NULL DEFAULT 0,
  lembretes integer NOT NULL DEFAULT 0,
  ultimo_lembrete_at timestamptz,
  pendentes text[] NOT NULL DEFAULT '{}',
  concluida_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wa_implantacoes_conversa ON public.wa_implantacoes (conversation_id);
CREATE INDEX IF NOT EXISTS wa_implantacoes_ativas ON public.wa_implantacoes (status) WHERE status = 'ativa';
GRANT ALL ON public.wa_implantacoes TO service_role;
ALTER TABLE public.wa_implantacoes ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS set_wa_implantacoes_updated_at ON public.wa_implantacoes;
CREATE TRIGGER set_wa_implantacoes_updated_at BEFORE UPDATE ON public.wa_implantacoes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
