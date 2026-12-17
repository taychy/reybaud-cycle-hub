ALTER TABLE public.event_benefits
  ADD COLUMN access_mode text NOT NULL DEFAULT 'codigo'
  CONSTRAINT event_benefits_access_mode_check CHECK (access_mode IN ('codigo','token_alumno'));

-- Derecho a beneficios de una ficha concreta (misma regla que ya usaba student_benefits_access_reason, sin cambios).
CREATE FUNCTION public._student_benefits_alumno_reason(p_alumno uuid)
RETURNS text
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_estado text;
  v_hoy date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
BEGIN
  IF p_alumno IS NULL THEN RETURN 'sin_ficha'; END IF;
  SELECT a.estado INTO v_estado FROM public.alumnos a WHERE a.id = p_alumno;
  IF v_estado IS DISTINCT FROM 'activo' THEN RETURN 'ficha_no_activa'; END IF;
  IF EXISTS (
    SELECT 1
      FROM public.suscripciones s
      JOIN public.planes p ON p.id = s.plan_id
     WHERE s.alumno_id = p_alumno
       AND p.acceso_beneficios IS TRUE
       AND s.estado = 'activa'
       AND s.cancelada_at IS NULL
       AND (s.fecha_inicio IS NULL OR s.fecha_inicio <= v_hoy)
       AND (s.fecha_fin IS NULL OR s.fecha_fin >= v_hoy)
       AND (coalesce(s.mp_status,'') = 'approved'
            OR coalesce(s.origen_registro,'') IN ('cargado_admin','automatico')
            OR s.pago_confirmado_at IS NOT NULL)
  ) THEN RETURN 'ok'; END IF;
  RETURN 'sin_plan_con_beneficios';
END;
$$;
REVOKE ALL ON FUNCTION public._student_benefits_alumno_reason(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.student_benefits_access_reason()
RETURNS text
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_alumno uuid;
BEGIN
  IF v_uid IS NULL THEN RETURN 'sin_sesion'; END IF;
  IF public.has_role(v_uid, 'admin'::public.app_role) THEN RETURN 'admin'; END IF;
  IF public.student_portal_is_blocked() THEN RETURN 'suspendido'; END IF;
  v_alumno := public.current_alumno_id();
  RETURN public._student_benefits_alumno_reason(v_alumno);
END;
$$;

-- Beneficio activo, dentro de su vigencia (fecha de Argentina) y con la carrera publicada y visible para alumnos.
CREATE FUNCTION public._event_benefit_is_live(p_benefit_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.event_benefits b
      JOIN public.events e ON e.id = b.event_id
     WHERE b.id = p_benefit_id
       AND b.status = 'activo'
       AND (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date BETWEEN b.valid_from AND b.valid_until
       AND e.type = 'carrera'::public.event_type
       AND e.is_active IS TRUE
       AND e.visible_to_students IS TRUE
       AND e.estado_publicacion IN ('proximamente','publicado','agotado','cerrado')
  )
$$;
REVOKE ALL ON FUNCTION public._event_benefit_is_live(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_event_benefits(p_event_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_reason text := public.student_benefits_access_reason();
  v_items jsonb;
BEGIN
  IF v_reason NOT IN ('ok','admin') THEN
    RETURN jsonb_build_object('access', false, 'reason', v_reason, 'benefits', '[]'::jsonb);
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', b.id,
           'event_id', e.id,
           'event_title', e.title,
           'event_date', e.date,
           'event_end_date', e.end_date,
           'event_location', e.location,
           'event_image_url', e.image_url,
           'discount_label', b.discount_label,
           'conditions', b.conditions,
           'valid_from', b.valid_from,
           'valid_until', b.valid_until,
           'access_mode', b.access_mode,
           'registration_url', public._event_benefit_registration_url(b.registration_url_override, e.metadata),
           'codes', CASE WHEN b.access_mode = 'codigo' THEN
                      (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'distance_label', c.distance_label, 'code', c.code)
                                                 ORDER BY c.position, c.created_at), '[]'::jsonb)
                         FROM public.event_benefit_codes c WHERE c.benefit_id = b.id)
                    ELSE '[]'::jsonb END
         ) ORDER BY b.valid_until, e.date, e.title), '[]'::jsonb)
    INTO v_items
    FROM public.event_benefits b
    JOIN public.events e ON e.id = b.event_id
   WHERE (p_event_id IS NULL OR e.id = p_event_id)
     AND public._event_benefit_is_live(b.id)
     AND (b.access_mode = 'token_alumno'
          OR EXISTS (SELECT 1 FROM public.event_benefit_codes c WHERE c.benefit_id = b.id));
  RETURN jsonb_build_object('access', true, 'reason', v_reason, 'benefits', v_items);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_save_event_benefit(p_event_id uuid, p_data jsonb, p_codes jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
  v_status text := coalesce(p_data->>'status', 'borrador');
  v_override text := nullif(btrim(coalesce(p_data->>'registration_url_override','')),'');
  v_meta jsonb;
  v_type public.event_type;
  v_n int;
  v_mode text;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;
  SELECT e.type, e.metadata INTO v_type, v_meta FROM public.events e WHERE e.id = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'La carrera no existe' USING ERRCODE = 'P0002'; END IF;
  IF v_type <> 'carrera'::public.event_type THEN
    RAISE EXCEPTION 'Los beneficios solo se cargan en eventos de tipo carrera' USING ERRCODE = '22023';
  END IF;
  -- Sin modalidad explícita se conserva la ya guardada (pantallas anteriores no la envían).
  v_mode := coalesce(nullif(p_data->>'access_mode',''),
                     (SELECT b.access_mode FROM public.event_benefits b WHERE b.event_id = p_event_id),
                     'codigo');
  IF v_mode NOT IN ('codigo','token_alumno') THEN
    RAISE EXCEPTION 'Modalidad de beneficio inválida' USING ERRCODE = '22023';
  END IF;
  IF v_mode = 'token_alumno' THEN p_codes := '[]'::jsonb; END IF;
  IF jsonb_typeof(coalesce(p_codes,'[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'Códigos inválidos' USING ERRCODE = '22023';
  END IF;
  v_n := jsonb_array_length(coalesce(p_codes,'[]'::jsonb));
  IF v_n > 30 THEN RAISE EXCEPTION 'Demasiados códigos (máximo 30)' USING ERRCODE = '22023'; END IF;
  IF v_mode = 'codigo' THEN
    IF v_status = 'activo' AND v_n = 0 THEN
      RAISE EXCEPTION 'Para activar el beneficio cargá al menos un código' USING ERRCODE = '22023';
    END IF;
    IF v_status = 'activo' AND public._event_benefit_registration_url(v_override, v_meta) IS NULL THEN
      RAISE EXCEPTION 'Para activar el beneficio la carrera necesita un link de inscripción https' USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO public.event_benefits AS b (event_id, discount_label, conditions, valid_from, valid_until, registration_url_override, status, access_mode, created_by, updated_by)
  VALUES (p_event_id, btrim(p_data->>'discount_label'), nullif(btrim(coalesce(p_data->>'conditions','')),''),
          (p_data->>'valid_from')::date, (p_data->>'valid_until')::date, v_override, v_status, v_mode, v_uid, v_uid)
  ON CONFLICT (event_id) DO UPDATE SET
    discount_label = EXCLUDED.discount_label,
    conditions = EXCLUDED.conditions,
    valid_from = EXCLUDED.valid_from,
    valid_until = EXCLUDED.valid_until,
    registration_url_override = EXCLUDED.registration_url_override,
    status = EXCLUDED.status,
    access_mode = EXCLUDED.access_mode,
    updated_by = v_uid,
    updated_at = now()
  RETURNING b.id INTO v_id;

  DELETE FROM public.event_benefit_codes WHERE benefit_id = v_id;
  INSERT INTO public.event_benefit_codes (benefit_id, distance_label, code, position)
  SELECT v_id, nullif(btrim(coalesce(x.item->>'distance_label','')),''), btrim(x.item->>'code'), x.ord::int
    FROM jsonb_array_elements(coalesce(p_codes,'[]'::jsonb)) WITH ORDINALITY AS x(item, ord);
  IF v_mode <> 'token_alumno' OR v_status <> 'activo' THEN
    DELETE FROM public.student_benefit_tokens WHERE benefit_id = v_id;
  END IF;
  RETURN v_id;
END;
$$;

-- Tokens temporales de alumno activo: un token vivo por alumno y beneficio; solo se guarda la huella.
CREATE TABLE public.student_benefit_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  benefit_id uuid NOT NULL REFERENCES public.event_benefits(id) ON DELETE CASCADE,
  alumno_id uuid NOT NULL REFERENCES public.alumnos(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT student_benefit_tokens_one_per_alumno UNIQUE (benefit_id, alumno_id)
);
CREATE INDEX student_benefit_tokens_alumno_idx ON public.student_benefit_tokens (alumno_id);
GRANT ALL ON public.student_benefit_tokens TO service_role;
ALTER TABLE public.student_benefit_tokens ENABLE ROW LEVEL SECURITY;
-- Sin políticas a propósito: solo se accede mediante las funciones de emisión y validación.

CREATE FUNCTION public.issue_student_benefit_token(p_benefit_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_reason text := public.student_benefits_access_reason();
  v_alumno uuid;
  v_bytes bytea;
  v_code text := '';
  v_exp timestamptz := now() + interval '10 minutes';
BEGIN
  -- Solo alumno habilitado: administración ('admin') no emite tokens.
  IF v_reason <> 'ok' THEN
    RETURN jsonb_build_object('ok', false, 'reason', v_reason);
  END IF;
  v_alumno := public.current_alumno_id();
  IF v_alumno IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'sin_ficha'); END IF;
  IF NOT public._event_benefit_is_live(p_benefit_id)
     OR NOT EXISTS (SELECT 1 FROM public.event_benefits b WHERE b.id = p_benefit_id AND b.access_mode = 'token_alumno') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'beneficio_no_disponible');
  END IF;

  v_bytes := extensions.gen_random_bytes(10);
  FOR i IN 0..9 LOOP
    v_code := v_code || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(v_bytes, i) % 32) + 1, 1);
  END LOOP;

  DELETE FROM public.student_benefit_tokens WHERE expires_at < now() - interval '1 hour';
  INSERT INTO public.student_benefit_tokens AS t (benefit_id, alumno_id, token_hash, expires_at)
  VALUES (p_benefit_id, v_alumno, encode(sha256(convert_to(v_code, 'UTF8')), 'hex'), v_exp)
  ON CONFLICT (benefit_id, alumno_id) DO UPDATE SET
    token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at, created_at = now();

  RETURN jsonb_build_object('ok', true, 'code', v_code, 'expires_at', v_exp);
END;
$$;
REVOKE ALL ON FUNCTION public.issue_student_benefit_token(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_student_benefit_token(uuid) TO authenticated, service_role;

-- Validación para el comercio: sin datos personales. Solo dice si el token acredita a un alumno activo ahora.
CREATE FUNCTION public.verify_student_benefit_token(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_norm text := upper(regexp_replace(coalesce(p_code,''), '[^A-Za-z0-9]', '', 'g'));
  v_alumno uuid;
  v_benefit uuid;
  v_exp timestamptz;
  v_title text;
BEGIN
  IF char_length(coalesce(p_code,'')) > 40 OR char_length(v_norm) <> 10 THEN
    RETURN jsonb_build_object('valid', false);
  END IF;
  SELECT t.alumno_id, t.benefit_id, t.expires_at INTO v_alumno, v_benefit, v_exp
    FROM public.student_benefit_tokens t
   WHERE t.token_hash = encode(sha256(convert_to(v_norm, 'UTF8')), 'hex')
     AND t.expires_at > now();
  IF NOT FOUND THEN RETURN jsonb_build_object('valid', false); END IF;
  IF EXISTS (SELECT 1 FROM public.alumno_portal_access_reviews r WHERE r.alumno_id = v_alumno AND r.blocked)
     OR public._student_benefits_alumno_reason(v_alumno) <> 'ok'
     OR NOT public._event_benefit_is_live(v_benefit) THEN
    RETURN jsonb_build_object('valid', false);
  END IF;
  SELECT b.discount_label INTO v_title FROM public.event_benefits b WHERE b.id = v_benefit AND b.access_mode = 'token_alumno';
  IF NOT FOUND THEN RETURN jsonb_build_object('valid', false); END IF;
  RETURN jsonb_build_object('valid', true, 'benefit_title', v_title, 'expires_at', v_exp);
END;
$$;
REVOKE ALL ON FUNCTION public.verify_student_benefit_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_student_benefit_token(text) TO anon, authenticated, service_role;