-- Contratação do plano com pagamento na hora (Pix ou carteira digital) pelo Pagar.me.
--
-- O dono paga a implantação (quando o plano tem) e a mensalidade adiantada.
-- A conta só vira "ativa" quando o Pagar.me confirma o pagamento: o webhook
-- (ou a consulta de status) reconsulta o pedido na API e chama
-- settle_plan_payment, que confere o valor, é idempotente e deixa trilha.
-- Sem cartão recorrente, a mensalidade vence em current_period_end; depois
-- disso a conta tem 7 dias de carência e então bloqueia, como no atraso.
-- Idempotente.

ALTER TABLE public.plan_catalog ADD COLUMN IF NOT EXISTS setup_price numeric(10,2) NOT NULL DEFAULT 0
  CHECK (setup_price >= 0);
-- Implantação aprovada por Roberto em 13/11/2026 (plans.ts): R$ 200 no Essencial e no Profissional; grátis a partir do Premium.
UPDATE public.plan_catalog SET setup_price = 200 WHERE id IN ('essencial', 'profissional') AND setup_price = 0;

ALTER TABLE public.restaurant_subscriptions
  ADD COLUMN IF NOT EXISTS manual_billing boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS setup_paid_at timestamptz;

CREATE TABLE IF NOT EXISTS public.plan_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('essencial', 'profissional', 'premium')),
  method text NOT NULL CHECK (method IN ('pix', 'google_pay', 'apple_pay')),
  months integer NOT NULL DEFAULT 1 CHECK (months BETWEEN 1 AND 12),
  monthly_cents integer NOT NULL CHECK (monthly_cents > 0),
  setup_cents integer NOT NULL DEFAULT 0 CHECK (setup_cents >= 0),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'expired', 'review')),
  idempotency_key text NOT NULL UNIQUE CHECK (idempotency_key ~ '^[A-Za-z0-9_-]{8,80}$'),
  provider text NOT NULL DEFAULT 'pagarme',
  provider_order_id text UNIQUE,
  pix_code text,
  pix_qr_url text,
  expires_at timestamptz,
  paid_at timestamptz,
  detail text CHECK (detail IS NULL OR length(detail) <= 300),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (amount_cents = monthly_cents * months + setup_cents)
);
CREATE INDEX IF NOT EXISTS plan_payments_rid ON public.plan_payments (restaurant_id, created_at DESC);
ALTER TABLE public.plan_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_payments FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.plan_payments TO service_role;
-- O dono lê os pagamentos do próprio restaurante; escrita só pelo servidor.
GRANT SELECT ON public.plan_payments TO authenticated;
DROP POLICY IF EXISTS plan_payments_owner_read ON public.plan_payments;
CREATE POLICY plan_payments_owner_read ON public.plan_payments FOR SELECT TO authenticated
  USING (public.has_restaurant_role(auth.uid(), restaurant_id, ARRAY['owner']::app_role[]));

-- Confirmação do pagamento. Só o servidor chama, depois de reconsultar o pedido no Pagar.me.
-- Devolve o status final do pagamento; chamar de novo não muda nada.
CREATE OR REPLACE FUNCTION public.settle_plan_payment(p_order_id text, p_paid boolean, p_paid_cents integer)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE p plan_payments%ROWTYPE; s restaurant_subscriptions%ROWTYPE; v_base timestamptz;
BEGIN
  SELECT * INTO p FROM plan_payments WHERE provider_order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  IF p.status <> 'pending' THEN RETURN p.status; END IF;
  IF NOT p_paid THEN
    UPDATE plan_payments SET status = 'failed', updated_at = now() WHERE id = p.id;
    RETURN 'failed';
  END IF;
  -- Valor pago diferente do cobrado: não libera nada, vai para conferência da equipe.
  IF p_paid_cents IS DISTINCT FROM p.amount_cents THEN
    UPDATE plan_payments SET status = 'review', updated_at = now(),
      detail = format('valor pago %s difere do cobrado %s', p_paid_cents, p.amount_cents) WHERE id = p.id;
    INSERT INTO subscription_events (restaurant_id, from_status, to_status, detail)
    SELECT p.restaurant_id, status, status, 'pagamento do plano em conferência: valor divergente'
    FROM restaurant_subscriptions WHERE restaurant_id = p.restaurant_id;
    RETURN 'review';
  END IF;
  SELECT * INTO s FROM restaurant_subscriptions WHERE restaurant_id = p.restaurant_id FOR UPDATE;
  UPDATE plan_payments SET status = 'paid', paid_at = now(), updated_at = now() WHERE id = p.id;
  IF NOT FOUND OR s.restaurant_id IS NULL THEN RETURN 'paid'; END IF;
  -- Período pago começa agora, ou no fim do período ainda vigente (renovação adiantada).
  v_base := CASE WHEN s.status = 'active' AND s.current_period_end > now() THEN s.current_period_end ELSE now() END;
  UPDATE restaurant_subscriptions SET
    plan = p.plan,
    status = 'active',
    manual_billing = true,
    current_period_end = v_base + make_interval(months => p.months),
    setup_paid_at = CASE WHEN p.setup_cents > 0 THEN coalesce(setup_paid_at, now()) ELSE setup_paid_at END,
    updated_at = now()
  WHERE restaurant_id = p.restaurant_id;
  INSERT INTO subscription_events (restaurant_id, from_status, to_status, from_plan, to_plan, detail)
  VALUES (p.restaurant_id, s.status, 'active', s.plan, p.plan,
          format('pagamento %s confirmado pelo provedor: %s centavos (%s)', p.id, p.amount_cents, p.method));
  RETURN 'paid';
END; $function$;
REVOKE EXECUTE ON FUNCTION public.settle_plan_payment(text, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_plan_payment(text, boolean, integer) TO service_role;

-- Regra de acesso: igual à 0036, mais o vencimento da mensalidade paga sem cartão recorrente.
CREATE OR REPLACE FUNCTION public.restaurant_access(p_rid uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE s record; v_grace interval := interval '7 days'; v_until timestamptz;
BEGIN
  SELECT * INTO s FROM restaurant_subscriptions WHERE restaurant_id = p_rid;
  IF NOT FOUND THEN RETURN jsonb_build_object('state', 'blocked', 'reason', 'sem_assinatura'); END IF;
  IF s.exempt THEN RETURN jsonb_build_object('state', 'full', 'reason', 'isento'); END IF;
  IF s.status = 'active' THEN
    IF s.manual_billing AND s.provider_subscription_id IS NULL AND s.current_period_end IS NOT NULL AND s.current_period_end <= now() THEN
      IF s.current_period_end + v_grace > now() THEN
        RETURN jsonb_build_object('state', 'grace', 'reason', 'mensalidade_vencida', 'until', s.current_period_end + v_grace);
      END IF;
      RETURN jsonb_build_object('state', 'blocked', 'reason', 'mensalidade_vencida', 'since', s.current_period_end + v_grace);
    END IF;
    RETURN jsonb_build_object('state', 'full', 'reason', 'ativa', 'until', s.current_period_end);
  END IF;
  IF s.status = 'trialing' THEN
    IF s.trial_ends_at > now() THEN RETURN jsonb_build_object('state', 'full', 'reason', 'teste', 'until', s.trial_ends_at); END IF;
    IF s.provider_subscription_id IS NOT NULL AND s.trial_ends_at + v_grace > now() THEN
      RETURN jsonb_build_object('state', 'grace', 'reason', 'aguardando_cobranca', 'until', s.trial_ends_at + v_grace);
    END IF;
    RETURN jsonb_build_object('state', 'blocked', 'reason', 'teste_encerrado', 'since', s.trial_ends_at);
  END IF;
  IF s.status = 'past_due' THEN
    v_until := coalesce(s.past_due_since, s.updated_at) + v_grace;
    IF v_until > now() THEN RETURN jsonb_build_object('state', 'grace', 'reason', 'pagamento_atrasado', 'until', v_until); END IF;
    RETURN jsonb_build_object('state', 'blocked', 'reason', 'pagamento_atrasado', 'since', v_until);
  END IF;
  IF s.status = 'canceled' THEN
    IF s.current_period_end IS NOT NULL AND s.current_period_end > now() THEN
      RETURN jsonb_build_object('state', 'grace', 'reason', 'cancelada_ate_fim_do_periodo', 'until', s.current_period_end);
    END IF;
    RETURN jsonb_build_object('state', 'blocked', 'reason', 'cancelada', 'since', coalesce(s.canceled_at, s.updated_at));
  END IF;
  IF s.status = 'suspended' THEN RETURN jsonb_build_object('state', 'blocked', 'reason', 'suspensa', 'since', s.updated_at); END IF;
  RETURN jsonb_build_object('state', 'blocked', 'reason', 'teste_encerrado', 'since', s.trial_ends_at);
END; $function$;
