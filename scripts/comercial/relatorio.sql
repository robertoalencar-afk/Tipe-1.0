-- Diagnóstico do roteiro do anúncio (só leitura, sem dados pessoais).
BEGIN READ ONLY;
SELECT column_name, data_type FROM information_schema.columns WHERE table_name='wa_conversations' AND column_name IN ('roteiro','cadastro','cadastro_token','origem','lebre_ativa');
SELECT count(*) AS conversas, count(roteiro) AS com_roteiro FROM wa_conversations;
SELECT conname, left(pg_get_constraintdef(oid),160) AS def FROM pg_constraint WHERE conrelid='public.wa_conversations'::regclass AND contype='c';
SELECT is_nullable FROM information_schema.columns WHERE table_name='restaurant_leads' AND column_name='email';
SELECT count(*) AS botoes_enviados, max(status) AS status FROM wa_messages WHERE direction='out' AND body ILIKE '%[Bot%';
ROLLBACK;
