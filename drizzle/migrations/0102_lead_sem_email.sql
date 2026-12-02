-- Lead do WhatsApp sem e-mail (12/2026): a Lebre qualifica pelo WhatsApp e muita gente pede
-- demonstração sem passar e-mail. Antes o lead só nascia no CRM com e-mail, e a conversa quente
-- ficava fora do funil. Agora basta nome do restaurante + telefone; o e-mail continua obrigatório
-- no formulário do site (validação no servidor). Reversível: SET NOT NULL depois de preencher.
ALTER TABLE public.restaurant_leads ALTER COLUMN email DROP NOT NULL;
ALTER TABLE public.restaurant_leads DROP CONSTRAINT IF EXISTS restaurant_leads_contato_minimo;
ALTER TABLE public.restaurant_leads
  ADD CONSTRAINT restaurant_leads_contato_minimo CHECK (email IS NOT NULL OR phone IS NOT NULL) NOT VALID;

-- Recupera conversas do WhatsApp que já tinham restaurante e pedido de demonstração (ou nome),
-- mas ficaram sem lead por falta de e-mail. O gatilho do CRM abre oportunidade e tarefa.
DO $$
DECLARE c record; novo uuid;
BEGIN
  FOR c IN
    SELECT id, phone, name, ficha, origem FROM public.wa_conversations
     WHERE lead_id IS NULL AND coalesce(optout, false) = false
       AND nullif(ficha->>'restaurante', '') IS NOT NULL
       AND (nullif(ficha->>'nome', '') IS NOT NULL OR nullif(ficha->>'demo', '') IS NOT NULL OR nullif(ficha->>'email', '') IS NOT NULL)
  LOOP
    INSERT INTO public.restaurant_leads
      (restaurant_name, contact_name, email, phone, city, neighborhood, pdv_system, message,
       discovery_source, origin_page, utm_source, utm_medium, marketing_opt_in, notes)
    VALUES (
      left(c.ficha->>'restaurante', 120),
      left(coalesce(nullif(c.ficha->>'nome', ''), c.name, 'Contato do WhatsApp'), 120),
      nullif(lower(c.ficha->>'email'), ''),
      '+' || c.phone,
      nullif(c.ficha->>'cidade', ''), nullif(c.ficha->>'bairro', ''), nullif(c.ficha->>'pdv', ''),
      nullif(c.ficha->>'dor', ''),
      'whatsapp', 'whatsapp/comercial', 'whatsapp', coalesce(c.origem, 'direto'), false,
      concat_ws(E'\n', 'Lead do WhatsApp comercial, qualificado pela Lebre (recuperado em 12/2026).',
        'Demonstração pedida para: ' || nullif(c.ficha->>'demo', ''),
        'Interesse: ' || nullif(c.ficha->>'interesse', ''))
    ) RETURNING id INTO novo;
    UPDATE public.wa_conversations SET lead_id = novo WHERE id = c.id;
  END LOOP;
END $$;
