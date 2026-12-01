-- Contratação do plano com pagamento na hora (migração 0099). Rode com tests/db/run.sh.
\set ON_ERROR_STOP 1
SET client_min_messages = notice;
SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION pg_temp.ok(cond boolean, msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FALHOU: %', msg; END IF; RAISE NOTICE 'ok: %', msg; END $$;

DO $$
DECLARE v_rid uuid; r text; a jsonb; v_end timestamptz;
BEGIN
  INSERT INTO restaurants (slug, name) VALUES ('pix-plano', 'Plano Pix') RETURNING id INTO v_rid;
  PERFORM pg_temp.ok((SELECT setup_price FROM plan_catalog WHERE id = 'essencial') = 200, 'Essencial tem implantação de R$ 200');
  PERFORM pg_temp.ok((SELECT setup_price FROM plan_catalog WHERE id = 'premium') = 0, 'Premium não cobra implantação');

  INSERT INTO plan_payments (restaurant_id, plan, method, monthly_cents, setup_cents, amount_cents, idempotency_key, provider_order_id)
  VALUES (v_rid, 'profissional', 'pix', 11900, 20000, 31900, 'plano-pix-0001', 'or_pix0001');

  BEGIN
    INSERT INTO plan_payments (restaurant_id, plan, method, monthly_cents, setup_cents, amount_cents, idempotency_key)
    VALUES (v_rid, 'essencial', 'pix', 7900, 20000, 100, 'plano-pix-ruim');
    RAISE EXCEPTION 'FALHOU: aceitou total que não fecha';
  EXCEPTION WHEN check_violation THEN PERFORM pg_temp.ok(true, 'total precisa ser mensalidade + implantação');
  END;

  -- Pedido pendente não libera nada.
  PERFORM pg_temp.ok((SELECT status FROM restaurant_subscriptions WHERE restaurant_id = v_rid) = 'trialing', 'Pix gerado não muda a assinatura');

  -- Valor divergente vai para conferência e não ativa.
  INSERT INTO plan_payments (restaurant_id, plan, method, monthly_cents, setup_cents, amount_cents, idempotency_key, provider_order_id)
  VALUES (v_rid, 'essencial', 'pix', 7900, 20000, 27900, 'plano-pix-0002', 'or_pix0002');
  r := settle_plan_payment('or_pix0002', true, 100);
  PERFORM pg_temp.ok(r = 'review', 'valor pago diferente vai para conferência');
  PERFORM pg_temp.ok((SELECT status FROM restaurant_subscriptions WHERE restaurant_id = v_rid) = 'trialing', 'conferência não ativa a conta');

  -- Confirmado pelo provedor: ativa, troca o plano e marca a implantação.
  r := settle_plan_payment('or_pix0001', true, 31900);
  PERFORM pg_temp.ok(r = 'paid', 'pagamento confirmado fica pago');
  PERFORM pg_temp.ok((SELECT status = 'active' AND plan = 'profissional' AND manual_billing AND setup_paid_at IS NOT NULL
    AND current_period_end BETWEEN now() + interval '27 days' AND now() + interval '32 days'
    FROM restaurant_subscriptions WHERE restaurant_id = v_rid), 'conta ativa por um mês no plano pago, implantação registrada');
  PERFORM pg_temp.ok(restaurant_access(v_rid)->>'state' = 'full', 'conta paga opera normalmente');
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM subscription_events WHERE restaurant_id = v_rid AND detail LIKE 'pagamento % confirmado pelo provedor%'), 'confirmação fica na trilha');

  -- Webhook repetido não estende de novo.
  SELECT current_period_end INTO v_end FROM restaurant_subscriptions WHERE restaurant_id = v_rid;
  r := settle_plan_payment('or_pix0001', true, 31900);
  PERFORM pg_temp.ok(r = 'paid' AND (SELECT current_period_end FROM restaurant_subscriptions WHERE restaurant_id = v_rid) = v_end, 'confirmação repetida é idempotente');
  PERFORM pg_temp.ok(settle_plan_payment('or_inexistente', true, 1) = 'unknown', 'pedido desconhecido é ignorado');

  -- Renovação adiantada soma ao período vigente.
  INSERT INTO plan_payments (restaurant_id, plan, method, monthly_cents, amount_cents, idempotency_key, provider_order_id)
  VALUES (v_rid, 'profissional', 'pix', 11900, 11900, 'plano-pix-0003', 'or_pix0003');
  PERFORM settle_plan_payment('or_pix0003', true, 11900);
  PERFORM pg_temp.ok((SELECT current_period_end FROM restaurant_subscriptions WHERE restaurant_id = v_rid) = v_end + interval '1 month', 'renovação soma um mês ao fim do período');

  -- Recusado não muda nada.
  INSERT INTO plan_payments (restaurant_id, plan, method, monthly_cents, amount_cents, idempotency_key, provider_order_id)
  VALUES (v_rid, 'profissional', 'google_pay', 11900, 11900, 'plano-pix-0004', 'or_pix0004');
  PERFORM pg_temp.ok(settle_plan_payment('or_pix0004', false, 0) = 'failed', 'pagamento recusado fica recusado');
  PERFORM pg_temp.ok(settle_plan_payment('or_pix0004', true, 11900) = 'failed', 'recusado não vira pago depois');

  -- Mensalidade vencida sem cartão: 7 dias de carência, depois bloqueia.
  UPDATE restaurant_subscriptions SET current_period_end = now() - interval '1 day' WHERE restaurant_id = v_rid;
  a := restaurant_access(v_rid);
  PERFORM pg_temp.ok(a->>'state' = 'grace' AND a->>'reason' = 'mensalidade_vencida', 'mensalidade vencida dá carência');
  UPDATE restaurant_subscriptions SET current_period_end = now() - interval '8 days' WHERE restaurant_id = v_rid;
  PERFORM pg_temp.ok(restaurant_access(v_rid)->>'state' = 'blocked', 'depois da carência a conta bloqueia');
  -- Ativa por cartão recorrente ou pela equipe continua como antes.
  UPDATE restaurant_subscriptions SET manual_billing = false WHERE restaurant_id = v_rid;
  PERFORM pg_temp.ok(restaurant_access(v_rid)->>'state' = 'full', 'assinatura ativa sem cobrança avulsa segue liberada');
END $$;
