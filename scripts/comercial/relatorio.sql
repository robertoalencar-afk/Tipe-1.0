-- Diagnóstico da Lebre no WhatsApp (só leitura, sem telefone, nome nem texto).
BEGIN READ ONLY;
SELECT lebre_ativa, limite_por_conversa, updated_at FROM wa_settings;
SELECT left(md5(id::text),4) AS conv, lebre_ativa, optout, status, etapa, precisa_humano, left(motivo_humano,40) AS motivo, lebre_respostas, (lead_id IS NOT NULL) AS lead, (cadastro IS NOT NULL) AS cad, assigned_to IS NOT NULL AS equipe, last_inbound_at FROM wa_conversations ORDER BY last_message_at DESC;
SELECT left(md5(conversation_id::text),4) AS conv, direction, autor, status, left(error,120) AS erro, length(body) AS tam, at FROM wa_messages WHERE at >= '2026-12-07' ORDER BY at DESC LIMIT 30;
ROLLBACK;
