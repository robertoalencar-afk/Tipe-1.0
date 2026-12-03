-- Cadastro só vale depois do pagamento (pedido do Roberto, 03/12/2026).
-- O restaurante criado pelo /cadastro (site ou link do WhatsApp) nasce "aguardando_pagamento":
-- não acessa o painel, não conta como cliente e não entra em implantação. Vira "ativo" quando
-- o Pagar.me confirma o 1º pagamento (assinatura vira active, via settle_plan_payment ou
-- webhook do cartão), quando a Tipe dá isenção, ou quando o fundador aprova na Central.
-- Restaurantes antigos ficam "ativo". Reversível: DROP das colunas, do gatilho e da função.

ALTER TABLE public.restaurants
  ADD COLUMN IF NOT EXISTS signup_status text NOT NULL DEFAULT 'ativo'
    CHECK (signup_status IN ('aguardando_pagamento', 'ativo')),
  ADD COLUMN IF NOT EXISTS signup_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS signup_approved_by uuid,
  ADD COLUMN IF NOT EXISTS signup_approved_via text
    CHECK (signup_approved_via IS NULL OR signup_approved_via IN ('pagamento', 'isencao', 'aprovacao_tipe'));

-- Cadastros feitos pelo site desde 01/12 que não pagaram (o teste do Roberto) voltam a aguardar.
UPDATE public.restaurants r SET signup_status = 'aguardando_pagamento'
WHERE r.created_at >= '2026-12-01' AND r.signup_status = 'ativo'
  AND EXISTS (SELECT 1 FROM public.restaurant_subscriptions s
              WHERE s.restaurant_id = r.id AND s.status = 'trialing' AND NOT s.exempt
                AND s.provider_subscription_id IS NULL)
  AND NOT EXISTS (SELECT 1 FROM public.plan_payments p WHERE p.restaurant_id = r.id AND p.status = 'paid');

CREATE OR REPLACE FUNCTION public.liberar_cadastro_pago()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF NEW.status = 'active' OR NEW.exempt THEN
    UPDATE restaurants
       SET signup_status = 'ativo',
           signup_approved_at = now(),
           signup_approved_via = CASE WHEN NEW.exempt THEN 'isencao' ELSE 'pagamento' END
     WHERE id = NEW.restaurant_id AND signup_status = 'aguardando_pagamento';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.liberar_cadastro_pago() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS restaurant_subscriptions_liberar_cadastro ON public.restaurant_subscriptions;
CREATE TRIGGER restaurant_subscriptions_liberar_cadastro
  AFTER INSERT OR UPDATE OF status, exempt ON public.restaurant_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.liberar_cadastro_pago();

-- Aprovação manual do fundador (Central): libera sem pagamento e dá p_dias para pagar.
CREATE OR REPLACE FUNCTION public.aprovar_cadastro(p_rid uuid, p_by uuid, p_dias int)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE s record;
BEGIN
  IF p_dias IS NULL OR p_dias < 1 OR p_dias > 90 THEN RAISE EXCEPTION 'Prazo inválido'; END IF;
  UPDATE restaurants
     SET signup_status = 'ativo', signup_approved_at = now(), signup_approved_by = p_by,
         signup_approved_via = 'aprovacao_tipe'
   WHERE id = p_rid AND signup_status = 'aguardando_pagamento';
  IF NOT FOUND THEN RETURN 'ja_ativo'; END IF;
  SELECT * INTO s FROM restaurant_subscriptions WHERE restaurant_id = p_rid;
  IF FOUND AND s.status = 'trialing' THEN
    UPDATE restaurant_subscriptions
       SET trial_ends_at = greatest(trial_ends_at, now() + make_interval(days => p_dias))
     WHERE restaurant_id = p_rid;
    INSERT INTO subscription_events (restaurant_id, from_status, to_status, detail)
    VALUES (p_rid, s.status, s.status, format('cadastro aprovado pela Tipe sem pagamento: %s dias para pagar', p_dias));
  END IF;
  RETURN 'aprovado';
END $$;
REVOKE ALL ON FUNCTION public.aprovar_cadastro(uuid, uuid, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aprovar_cadastro(uuid, uuid, int) TO service_role;

-- Regra de acesso: igual à 0099, mais o bloqueio de cadastro aguardando pagamento.
CREATE OR REPLACE FUNCTION public.restaurant_access(p_rid uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE s record; v_grace interval := interval '7 days'; v_until timestamptz;
BEGIN
  -- Cadastro feito pelo site só vale depois do 1º pagamento ou da aprovação da Tipe (0104).
  IF EXISTS (SELECT 1 FROM restaurants WHERE id = p_rid AND signup_status = 'aguardando_pagamento') THEN
    RETURN jsonb_build_object('state', 'blocked', 'reason', 'aguardando_pagamento');
  END IF;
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
