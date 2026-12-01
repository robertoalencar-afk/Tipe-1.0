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
ROLLBACK;
