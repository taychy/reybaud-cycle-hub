-- Alta pública a novedades (landing /conecta). Solo registra consentimiento y, si corresponde,
-- crea el contacto en la lista de marketing existente. No envía correos ni modifica contactos previos:
-- una baja anterior nunca se revierte sola; queda como "reactivación pendiente" para Administración.
CREATE TABLE public.marketing_signup_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = lower(trim(email)) AND length(email) <= 255),
  contact_id uuid REFERENCES public.marketing_contacts(id) ON DELETE SET NULL,
  outcome text NOT NULL CHECK (outcome IN ('created','already_subscribed','reactivation_pending','suppressed')),
  source text NOT NULL,
  utm jsonb NOT NULL DEFAULT '{}'::jsonb,
  consent_version text NOT NULL,
  consent_text text NOT NULL,
  consent_at timestamptz NOT NULL DEFAULT now(),
  signup_day date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date),
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT marketing_signup_events_once_per_day UNIQUE (email, source, signup_day)
);
CREATE INDEX marketing_signup_events_contact_idx ON public.marketing_signup_events (contact_id);
CREATE INDEX marketing_signup_events_outcome_idx ON public.marketing_signup_events (outcome, created_at DESC);
GRANT SELECT ON public.marketing_signup_events TO authenticated;
GRANT ALL ON public.marketing_signup_events TO service_role;
ALTER TABLE public.marketing_signup_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY marketing_signup_events_admin_read ON public.marketing_signup_events FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_super_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.subscribe_marketing_newsletter(
  p_email text, p_consent boolean, p_consent_version text, p_source text, p_utm jsonb DEFAULT '{}'::jsonb, p_website text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_email text := lower(trim(coalesce(p_email, '')));
  v_text constant text := 'Acepto recibir novedades de Ciclismo Reybaud por email y la Política de privacidad. Puedo darme de baja cuando quiera.';
  v_utm jsonb := '{}'::jsonb;
  v_key text; v_val text;
  v_contact public.marketing_contacts%ROWTYPE;
  v_sup_reason text;
  v_outcome text;
  v_contact_id uuid;
  v_ua text;
BEGIN
  -- Campo trampa: los formularios reales lo envían vacío.
  IF coalesce(trim(p_website), '') <> '' THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_request'); END IF;
  IF p_consent IS DISTINCT FROM true THEN RETURN jsonb_build_object('ok', false, 'error', 'consent_required'); END IF;
  IF p_consent_version IS DISTINCT FROM 'conecta-2026-12' OR p_source IS DISTINCT FROM 'landing_conecta' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_request');
  END IF;
  IF length(v_email) > 255 OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR v_email ~ '\.invalid$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_email');
  END IF;

  IF jsonb_typeof(p_utm) = 'object' THEN
    FOREACH v_key IN ARRAY ARRAY['utm_source','utm_medium','utm_campaign','utm_content','utm_term'] LOOP
      v_val := CASE WHEN jsonb_typeof(p_utm -> v_key) = 'string' THEN left(trim(p_utm ->> v_key), 120) END;
      IF v_val IS NOT NULL AND v_val <> '' THEN v_utm := v_utm || jsonb_build_object(v_key, v_val); END IF;
    END LOOP;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('marketing_signup:' || v_email, 0));

  -- Idempotente: el mismo email no genera más de un registro por día y origen.
  IF EXISTS (SELECT 1 FROM public.marketing_signup_events e
             WHERE e.email = v_email AND e.source = p_source
               AND e.signup_day = (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date) THEN
    RETURN jsonb_build_object('ok', true);
  END IF;

  SELECT * INTO v_contact FROM public.marketing_contacts c WHERE lower(trim(c.email)) = v_email ORDER BY c.created_at LIMIT 1;
  v_contact_id := v_contact.id;
  SELECT s.reason INTO v_sup_reason FROM public.suppressed_emails s WHERE lower(trim(s.email)) = v_email LIMIT 1;

  IF v_contact_id IS NOT NULL AND v_contact.opt_in_marketing IS DISTINCT FROM true THEN
    v_outcome := 'reactivation_pending';
  ELSIF v_sup_reason = 'unsubscribe' THEN
    v_outcome := 'reactivation_pending';
  ELSIF v_sup_reason IS NOT NULL THEN
    v_outcome := 'suppressed';
  ELSIF v_contact_id IS NOT NULL THEN
    v_outcome := 'already_subscribed';
  ELSE
    INSERT INTO public.marketing_contacts (email, tipo, origen, tags, opt_in_marketing)
    VALUES (v_email, 'lead', 'landing_conecta', ARRAY['novedades_web'], true)
    RETURNING id INTO v_contact_id;
    v_outcome := 'created';
  END IF;

  BEGIN
    v_ua := left(nullif(current_setting('request.headers', true), '')::json ->> 'user-agent', 300);
  EXCEPTION WHEN others THEN v_ua := NULL;
  END;

  INSERT INTO public.marketing_signup_events (email, contact_id, outcome, source, utm, consent_version, consent_text, user_agent)
  VALUES (v_email, v_contact_id, v_outcome, p_source, v_utm, p_consent_version, v_text, v_ua);

  -- La respuesta nunca revela si el email ya existía ni su estado.
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.subscribe_marketing_newsletter(text, boolean, text, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.subscribe_marketing_newsletter(text, boolean, text, text, jsonb, text) TO anon, authenticated, service_role;