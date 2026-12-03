-- Cadastro só vale pago ou aprovado pela Tipe (migração 0104). Rode com tests/db/run.sh.
\set ON_ERROR_STOP 1
SET client_min_messages = notice;
SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION pg_temp.ok(cond boolean, msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FALHOU: %', msg; END IF; RAISE NOTICE 'ok: %', msg; END $$;

DO $$
DECLARE v_a uuid; v_b uuid; v_old uuid; r text;
BEGIN
  INSERT INTO restaurants (slug, name) VALUES ('cad-antigo', 'Antigo') RETURNING id INTO v_old;
  PERFORM pg_temp.ok((SELECT signup_status FROM restaurants WHERE id = v_old) = 'ativo', 'restaurante antigo continua ativo');

  INSERT INTO restaurants (slug, name, signup_status) VALUES ('cad-pago', 'Paga Pix', 'aguardando_pagamento') RETURNING id INTO v_a;
  PERFORM pg_temp.ok(restaurant_access(v_a)->>'reason' = 'aguardando_pagamento', 'cadastro sem pagamento fica bloqueado');
  PERFORM pg_temp.ok(NOT restaurant_can_operate(v_a), 'cadastro sem pagamento não opera');

  -- Pix confirmado pelo provedor libera.
  INSERT INTO plan_payments (restaurant_id, plan, method, monthly_cents, setup_cents, amount_cents, idempotency_key, provider_order_id)
  VALUES (v_a, 'essencial', 'pix', 7900, 0, 7900, 'cad-pago-0001', 'or_cad0001');
  r := settle_plan_payment('or_cad0001', true, 7900);
  PERFORM pg_temp.ok((SELECT signup_status = 'ativo' AND signup_approved_via = 'pagamento' FROM restaurants WHERE id = v_a), 'pagamento confirmado libera o cadastro');
  PERFORM pg_temp.ok(restaurant_access(v_a)->>'state' = 'full', 'pago opera');

  -- Aprovação manual do fundador.
  INSERT INTO restaurants (slug, name, signup_status) VALUES ('cad-aprov', 'Aprovado', 'aguardando_pagamento') RETURNING id INTO v_b;
  UPDATE restaurant_subscriptions SET trial_ends_at = now() WHERE restaurant_id = v_b;
  BEGIN
    PERFORM aprovar_cadastro(v_b, gen_random_uuid(), 0);
    RAISE EXCEPTION 'FALHOU: aceitou prazo 0';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'FALHOU%' THEN RAISE; END IF;
    PERFORM pg_temp.ok(true, 'prazo inválido recusado');
  END;
  r := aprovar_cadastro(v_b, gen_random_uuid(), 7);
  PERFORM pg_temp.ok(r = 'aprovado', 'fundador aprova');
  PERFORM pg_temp.ok((SELECT signup_status = 'ativo' AND signup_approved_via = 'aprovacao_tipe' FROM restaurants WHERE id = v_b), 'aprovação marca a origem');
  PERFORM pg_temp.ok(restaurant_access(v_b)->>'state' = 'full', 'aprovado opera no prazo');
  PERFORM pg_temp.ok((SELECT trial_ends_at BETWEEN now() + interval '6 days' AND now() + interval '8 days' FROM restaurant_subscriptions WHERE restaurant_id = v_b), 'aprovado ganha os dias para pagar');
  PERFORM pg_temp.ok(aprovar_cadastro(v_b, gen_random_uuid(), 7) = 'ja_ativo', 'aprovar de novo não muda nada');
  PERFORM pg_temp.ok(NOT has_function_privilege('authenticated', 'public.aprovar_cadastro(uuid, uuid, int)', 'EXECUTE'), 'usuário comum não aprova');
END $$;
