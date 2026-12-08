-- Retiro del catálogo independiente (nunca usado): queda inerte y marcado como obsoleto.
DROP FUNCTION IF EXISTS public.admin_save_race_benefit(uuid, jsonb, jsonb);
DROP FUNCTION IF EXISTS public.get_my_race_benefits();
DROP FUNCTION IF EXISTS public.race_benefits_access_reason();
DROP POLICY IF EXISTS "Admins manage race benefits" ON public.race_benefits;
DROP POLICY IF EXISTS "Admins manage race benefit codes" ON public.race_benefit_codes;
REVOKE ALL ON public.race_benefits, public.race_benefit_codes FROM authenticated, anon;
COMMENT ON TABLE public.race_benefits IS 'DEPRECATED: replaced by event_benefits (events is the single source). Empty, locked, safe to drop.';
COMMENT ON TABLE public.race_benefit_codes IS 'DEPRECATED: replaced by event_benefit_codes. Empty, locked, safe to drop.';

CREATE TABLE public.event_benefits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  discount_label text NOT NULL CHECK (char_length(btrim(discount_label)) BETWEEN 1 AND 120),
  conditions text CHECK (conditions IS NULL OR char_length(conditions) <= 1000),
  valid_from date NOT NULL,
  valid_until date NOT NULL,
  registration_url_override text CHECK (registration_url_override IS NULL OR (registration_url_override ~ '^https://[^[:space:]]+$' AND char_length(registration_url_override) <= 500)),
  status text NOT NULL DEFAULT 'borrador' CHECK (status IN ('borrador','activo')),
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_benefits_one_per_event UNIQUE (event_id),
  CONSTRAINT event_benefits_valid_range CHECK (valid_until >= valid_from)
);
COMMENT ON TABLE public.event_benefits IS 'Cupón de descuento de una carrera existente en events (fuente única de título, fecha, imagen y enlace). Solo atributos del cupón. Lectura de alumnos solo vía get_my_event_benefits().';

CREATE TABLE public.event_benefit_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  benefit_id uuid NOT NULL REFERENCES public.event_benefits(id) ON DELETE CASCADE,
  distance_label text CHECK (distance_label IS NULL OR char_length(btrim(distance_label)) BETWEEN 1 AND 80),
  code text NOT NULL CHECK (code = btrim(code) AND code !~ '[[:space:]]' AND char_length(code) BETWEEN 1 AND 80),
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX event_benefit_codes_benefit_idx ON public.event_benefit_codes (benefit_id, position);
CREATE UNIQUE INDEX event_benefit_codes_unique_idx ON public.event_benefit_codes (benefit_id, lower(code), lower(coalesce(distance_label,'')));
CREATE INDEX event_benefits_status_dates_idx ON public.event_benefits (status, valid_from, valid_until);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_benefits, public.event_benefit_codes TO authenticated;
GRANT ALL ON public.event_benefits, public.event_benefit_codes TO service_role;

ALTER TABLE public.event_benefits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_benefit_codes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage event benefits" ON public.event_benefits
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins manage event benefit codes" ON public.event_benefit_codes
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE FUNCTION public._event_benefits_require_race()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.events e WHERE e.id = NEW.event_id AND e.type = 'carrera'::public.event_type) THEN
    RAISE EXCEPTION 'Los beneficios solo se cargan en eventos de tipo carrera' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER event_benefits_require_race
  BEFORE INSERT OR UPDATE OF event_id ON public.event_benefits
  FOR EACH ROW EXECUTE FUNCTION public._event_benefits_require_race();

CREATE FUNCTION public.student_benefits_access_reason()
RETURNS text
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_alumno uuid;
  v_estado text;
  v_hoy date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
BEGIN
  IF v_uid IS NULL THEN RETURN 'sin_sesion'; END IF;
  IF public.has_role(v_uid, 'admin'::public.app_role) THEN RETURN 'admin'; END IF;
  IF public.student_portal_is_blocked() THEN RETURN 'suspendido'; END IF;
  v_alumno := public.current_alumno_id();
  IF v_alumno IS NULL THEN RETURN 'sin_ficha'; END IF;
  SELECT a.estado INTO v_estado FROM public.alumnos a WHERE a.id = v_alumno;
  IF v_estado IS DISTINCT FROM 'activo' THEN RETURN 'ficha_no_activa'; END IF;
  IF EXISTS (
    SELECT 1
      FROM public.suscripciones s
      JOIN public.planes p ON p.id = s.plan_id
     WHERE s.alumno_id = v_alumno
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
REVOKE ALL ON FUNCTION public.student_benefits_access_reason() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_benefits_access_reason() TO authenticated, service_role;

CREATE FUNCTION public._event_benefit_registration_url(_override text, _metadata jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT CASE WHEN u ~ '^https://[^[:space:]]+$' AND char_length(u) <= 500 THEN u END
    FROM (SELECT coalesce(_override, nullif(btrim(coalesce(_metadata->>'registration_url','')), '')) AS u) x
$$;

CREATE FUNCTION public.get_my_event_benefits(p_event_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_reason text := public.student_benefits_access_reason();
  v_hoy date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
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
           'registration_url', public._event_benefit_registration_url(b.registration_url_override, e.metadata),
           'codes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'distance_label', c.distance_label, 'code', c.code)
                                               ORDER BY c.position, c.created_at), '[]'::jsonb)
                       FROM public.event_benefit_codes c WHERE c.benefit_id = b.id)
         ) ORDER BY b.valid_until, e.date, e.title), '[]'::jsonb)
    INTO v_items
    FROM public.event_benefits b
    JOIN public.events e ON e.id = b.event_id
   WHERE (p_event_id IS NULL OR e.id = p_event_id)
     AND b.status = 'activo'
     AND v_hoy BETWEEN b.valid_from AND b.valid_until
     AND e.type = 'carrera'::public.event_type
     AND e.is_active IS TRUE
     AND e.visible_to_students IS TRUE
     AND e.estado_publicacion IN ('proximamente','publicado','agotado','cerrado')
     AND EXISTS (SELECT 1 FROM public.event_benefit_codes c WHERE c.benefit_id = b.id);
  RETURN jsonb_build_object('access', true, 'reason', v_reason, 'benefits', v_items);
END;
$$;
REVOKE ALL ON FUNCTION public.get_my_event_benefits(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_event_benefits(uuid) TO authenticated, service_role;

CREATE FUNCTION public.admin_save_event_benefit(p_event_id uuid, p_data jsonb, p_codes jsonb)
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
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;
  SELECT e.type, e.metadata INTO v_type, v_meta FROM public.events e WHERE e.id = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'La carrera no existe' USING ERRCODE = 'P0002'; END IF;
  IF v_type <> 'carrera'::public.event_type THEN
    RAISE EXCEPTION 'Los beneficios solo se cargan en eventos de tipo carrera' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(coalesce(p_codes,'[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'Códigos inválidos' USING ERRCODE = '22023';
  END IF;
  v_n := jsonb_array_length(coalesce(p_codes,'[]'::jsonb));
  IF v_n > 30 THEN RAISE EXCEPTION 'Demasiados códigos (máximo 30)' USING ERRCODE = '22023'; END IF;
  IF v_status = 'activo' AND v_n = 0 THEN
    RAISE EXCEPTION 'Para activar el beneficio cargá al menos un código' USING ERRCODE = '22023';
  END IF;
  IF v_status = 'activo' AND public._event_benefit_registration_url(v_override, v_meta) IS NULL THEN
    RAISE EXCEPTION 'Para activar el beneficio la carrera necesita un link de inscripción https' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.event_benefits AS b (event_id, discount_label, conditions, valid_from, valid_until, registration_url_override, status, created_by, updated_by)
  VALUES (p_event_id, btrim(p_data->>'discount_label'), nullif(btrim(coalesce(p_data->>'conditions','')),''),
          (p_data->>'valid_from')::date, (p_data->>'valid_until')::date, v_override, v_status, v_uid, v_uid)
  ON CONFLICT (event_id) DO UPDATE SET
    discount_label = EXCLUDED.discount_label,
    conditions = EXCLUDED.conditions,
    valid_from = EXCLUDED.valid_from,
    valid_until = EXCLUDED.valid_until,
    registration_url_override = EXCLUDED.registration_url_override,
    status = EXCLUDED.status,
    updated_by = v_uid,
    updated_at = now()
  RETURNING b.id INTO v_id;

  DELETE FROM public.event_benefit_codes WHERE benefit_id = v_id;
  INSERT INTO public.event_benefit_codes (benefit_id, distance_label, code, position)
  SELECT v_id, nullif(btrim(coalesce(x.item->>'distance_label','')),''), btrim(x.item->>'code'), x.ord::int
    FROM jsonb_array_elements(coalesce(p_codes,'[]'::jsonb)) WITH ORDINALITY AS x(item, ord);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_save_event_benefit(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_event_benefit(uuid, jsonb, jsonb) TO authenticated, service_role;