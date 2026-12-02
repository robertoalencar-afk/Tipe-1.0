-- Relatório do comercial (só leitura, só contagens: nada de dados pessoais no log).
BEGIN READ ONLY;
\echo '== Base de prospecção por status'
SELECT status, count(*) FROM crm_prospects GROUP BY 1 ORDER BY 2 DESC;
\echo '== Toques da cadência desde 23/11 (dia, canal, resultado)'
SELECT created_at::date AS dia, channel, outcome, count(*) FROM crm_prospect_touches
 WHERE created_at >= '2026-11-23' GROUP BY 1,2,3 ORDER BY 1,2;
\echo '== E-mails de prospecção (dia, template, status)'
SELECT created_at::date AS dia, template, status, count(*) FROM email_log
 WHERE prospect_id IS NOT NULL OR template ILIKE 'prospec%' GROUP BY 1,2,3 ORDER BY 1;
\echo '== Prospects com e-mail público / já receberam e-mail'
SELECT count(*) FILTER (WHERE email IS NOT NULL) AS com_email, count(*) FILTER (WHERE email_step > 0) AS ja_receberam FROM crm_prospects;
\echo '== WhatsApp: mensagens por dia e direção'
SELECT at::date AS dia, direction, count(*) FROM wa_messages WHERE at >= '2026-11-23' GROUP BY 1,2 ORDER BY 1;
\echo '== WhatsApp: conversas por etapa e temperatura'
SELECT etapa, temperatura, count(*) FROM wa_conversations GROUP BY 1,2;
\echo '== Leads criados desde 23/11 por origem'
SELECT created_at::date AS dia, coalesce(utm_source, discovery_source, '-') AS origem, count(*) FROM restaurant_leads
 WHERE created_at >= '2026-11-23' GROUP BY 1,2 ORDER BY 1;
\echo '== Opt-outs'
SELECT kind, count(*) FROM crm_optout GROUP BY 1;
\echo '== Últimas coletas'
SELECT created_at::date AS dia, city, found, inserted, updated, status FROM crm_prospect_runs ORDER BY created_at DESC LIMIT 5;
\echo '== Leads do site (todo o histórico) por mês e origem'
SELECT to_char(created_at,'YYYY-MM') AS mes, coalesce(origin_page,'-') AS pagina, coalesce(utm_source, discovery_source, '-') AS origem, count(*) FROM restaurant_leads GROUP BY 1,2,3 ORDER BY 1,2;
\echo '== Último lead criado'
SELECT max(created_at) AS ultimo_lead FROM restaurant_leads;
\echo '== Entregabilidade: eventos do Resend recebidos (webhook) por tipo, 30 dias'
SELECT type, count(*) FROM email_events WHERE created_at >= now() - interval '30 days' GROUP BY 1 ORDER BY 2 DESC;
\echo '== E-mails (todos os modelos) por status, 30 dias'
SELECT template, status, count(*) FROM email_log WHERE created_at >= now() - interval '30 days' GROUP BY 1,2 ORDER BY 1,2;
\echo '== Caixa da Central: e-mails recebidos por dia, 10 dias'
SELECT at::date AS dia, direction, count(*) FROM mail_messages WHERE at >= now() - interval '10 days' GROUP BY 1,2 ORDER BY 1,2;
\echo '== Base: canais disponíveis por faixa de score'
SELECT CASE WHEN score>=70 THEN 'A' WHEN score>=50 THEN 'B' ELSE 'C' END AS faixa, count(*) AS total,
 count(*) FILTER (WHERE whatsapp IS NOT NULL) AS whatsapp, count(*) FILTER (WHERE phone IS NOT NULL) AS telefone,
 count(*) FILTER (WHERE email IS NOT NULL) AS email, count(*) FILTER (WHERE instagram IS NOT NULL) AS instagram,
 count(*) FILTER (WHERE website IS NOT NULL) AS site FROM crm_prospects WHERE status IN ('novo','em_contato') GROUP BY 1 ORDER BY 1;
\echo '== WhatsApp: conversas com lead no CRM e com e-mail na ficha'
SELECT etapa, (lead_id IS NOT NULL) AS tem_lead, (ficha ? 'email') AS tem_email, (ficha ? 'restaurante') AS tem_restaurante, origem, count(*) FROM wa_conversations GROUP BY 1,2,3,4,5;
\echo '== Motivo das falhas de e-mail de prospecção, 7 dias (endereços mascarados)'
SELECT created_at::date AS dia, regexp_replace(left(coalesce(error, '-'), 120), '[^\s@<>]+@[^\s@<>]+', '<email>', 'g') AS motivo, count(*)
  FROM email_log WHERE template = 'prospeccao' AND status IN ('failed', 'bounced') AND created_at >= now() - interval '7 days' GROUP BY 1,2 ORDER BY 1;
\echo '== Oportunidades abertas no funil'
SELECT count(*) FROM crm_opportunities;
ROLLBACK;
