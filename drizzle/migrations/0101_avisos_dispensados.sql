-- Avisos da Central ("Precisa da sua atenção") que o fundador pediu para apagar, pela Lebre ou pela tela.
-- O aviso some enquanto nada mudar nele: se o mesmo item voltar a acontecer depois (nova mensagem,
-- nova falha), ele reaparece, porque a data do fato fica mais nova que a data em que foi apagado.
CREATE TABLE IF NOT EXISTS public.central_avisos_dispensados (
  aviso_id text PRIMARY KEY CHECK (length(aviso_id) BETWEEN 3 AND 200),
  titulo text CHECK (titulo IS NULL OR length(titulo) <= 300),
  dispensado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  dispensado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.central_avisos_dispensados ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.central_avisos_dispensados FROM anon, authenticated;
GRANT SELECT ON public.central_avisos_dispensados TO authenticated;
GRANT ALL ON public.central_avisos_dispensados TO service_role;
DROP POLICY IF EXISTS founder_reads ON public.central_avisos_dispensados;
CREATE POLICY founder_reads ON public.central_avisos_dispensados FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'founder'));
DROP POLICY IF EXISTS mfa_if_enrolled ON public.central_avisos_dispensados;
CREATE POLICY mfa_if_enrolled ON public.central_avisos_dispensados AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.mfa_session_ok()));
