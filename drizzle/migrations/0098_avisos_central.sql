-- Avisos no celular da Central Tipe: e-mail recebido e mensagem no WhatsApp comercial.
-- Reaproveita staff_push_subscriptions; só amplia os tipos que um celular pode silenciar. Idempotente.
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO c FROM pg_constraint
   WHERE conrelid = 'public.staff_push_subscriptions'::regclass AND contype = 'c'
     AND pg_get_constraintdef(oid) LIKE '%muted_kinds%';
  IF c IS NOT NULL THEN EXECUTE format('ALTER TABLE public.staff_push_subscriptions DROP CONSTRAINT %I', c); END IF;
  ALTER TABLE public.staff_push_subscriptions ADD CONSTRAINT staff_push_subscriptions_muted_kinds_check
    CHECK (muted_kinds <@ ARRAY['pagamento','chamado','gorjeta','nota','saque','email','whatsapp']::text[]);
END $$;
