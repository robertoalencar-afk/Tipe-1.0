-- Remetentes bloqueados por caixa da Central: e-mail novo deles vai direto para o Spam.
CREATE TABLE IF NOT EXISTS public.mail_blocked_senders (
  mailbox text NOT NULL REFERENCES public.mail_mailboxes(address) ON DELETE CASCADE,
  addr text NOT NULL CHECK (addr = lower(addr) AND length(addr) BETWEEN 3 AND 254),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mailbox, addr)
);

ALTER TABLE public.mail_blocked_senders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mail_blocked_senders FROM anon, authenticated;
GRANT SELECT ON public.mail_blocked_senders TO authenticated;
GRANT ALL ON public.mail_blocked_senders TO service_role;
DROP POLICY IF EXISTS founder_reads ON public.mail_blocked_senders;
CREATE POLICY founder_reads ON public.mail_blocked_senders FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'founder'));
DROP POLICY IF EXISTS mfa_if_enrolled ON public.mail_blocked_senders;
CREATE POLICY mfa_if_enrolled ON public.mail_blocked_senders AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.mfa_session_ok()));
