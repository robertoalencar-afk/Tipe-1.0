-- Roteiro de venda do anúncio "clique para o WhatsApp" (12/2026).
-- roteiro: passo atual (mesas -> espera -> dor -> video -> oferta -> livre), respostas do
--   diagnóstico e o anúncio de origem (id/título vindos do campo referral da Meta).
-- A Central já lê a conversa inteira; só o service role (webhook) escreve.
-- Reversível: DROP COLUMN roteiro.
ALTER TABLE public.wa_conversations ADD COLUMN IF NOT EXISTS roteiro jsonb;
