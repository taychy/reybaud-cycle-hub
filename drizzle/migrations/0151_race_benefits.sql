CREATE TABLE public.race_benefits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  race_name text NOT NULL CHECK (char_length(btrim(race_name)) BETWEEN 2 AND 160),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  discount_label text NOT NULL CHECK (char_length(btrim(discount_label)) BETWEEN 1 AND 120),
  valid_from date NOT NULL,
  valid_until date NOT NULL,
  registration_url text CHECK (registration_url IS NULL OR (registration_url ~ '^https://[^[:space:]]+$' AND char_length(registration_url) <= 500)),
  image_url text CHECK (image_url IS NULL OR (image_url ~ '^https://[^[:space:]]+$' AND char_length(image_url) <= 500)),
  status text NOT NULL DEFAULT 'borrador' CHECK (status IN ('borrador','activo')),
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT race_benefits_valid_range CHECK (valid_until >= valid_from),
  CONSTRAINT race_benefits_active_needs_url CHECK (status <> 'activo' OR registration_url IS NOT NULL)
);
COMMENT ON TABLE public.race_benefits IS 'Beneficios/cupones de carreras y eventos externos para alumnos. Separado de descuentos financieros internos. Lectura de alumnos solo vía get_my_race_benefits().';

CREATE TABLE public.race_benefit_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  benefit_id uuid NOT NULL REFERENCES public.race_benefits(id) ON DELETE CASCADE,
  distance_label text CHECK (distance_label IS NULL OR char_length(btrim(distance_label)) BETWEEN 1 AND 80),
  code text NOT NULL CHECK (code = btrim(code) AND char_length(code) BETWEEN 1 AND 80),
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX race_benefit_codes_benefit_idx ON public.race_benefit_codes (benefit_id, position);
CREATE UNIQUE INDEX race_benefit_codes_unique_idx ON public.race_benefit_codes (benefit_id, lower(code), lower(coalesce(distance_label,'')));
CREATE INDEX race_benefits_event_idx ON public.race_benefits (event_id);
CREATE INDEX race_benefits_status_dates_idx ON public.race_benefits (status, valid_from, valid_until);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.race_benefits, public.race_benefit_codes TO authenticated;
GRANT ALL ON public.race_benefits, public.race_benefit_codes TO service_role;

ALTER TABLE public.race_benefits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.race_benefit_codes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage race benefits" ON public.race_benefits
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins manage race benefit codes" ON public.race_benefit_codes
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Derecho efectivo del alumno: deniega salvo que todo esté confirmado.
CREATE FUNCTION public.race_benefits_access_reason()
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
REVOKE ALL ON FUNCTION public.race_benefits_access_reason() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.race_benefits_access_reason() TO authenticated, service_role;

CREATE FUNCTION public.get_my_race_benefits()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_reason text := public.race_benefits_access_reason();
  v_hoy date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
  v_items jsonb;
BEGIN
  IF v_reason NOT IN ('ok','admin') THEN
    RETURN jsonb_build_object('access', false, 'reason', v_reason, 'benefits', '[]'::jsonb);
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', b.id,
           'race_name', b.race_name,
           'description', b.description,
           'discount_label', b.discount_label,
           'valid_from', b.valid_from,
           'valid_until', b.valid_until,
           'registration_url', b.registration_url,
           'image_url', b.image_url,
           'event_id', b.event_id,
           'codes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'distance_label', c.distance_label, 'code', c.code)
                                               ORDER BY c.position, c.created_at), '[]'::jsonb)
                       FROM public.race_benefit_codes c WHERE c.benefit_id = b.id)
         ) ORDER BY b.valid_until, b.race_name), '[]'::jsonb)
    INTO v_items
    FROM public.race_benefits b
   WHERE b.status = 'activo'
     AND v_hoy BETWEEN b.valid_from AND b.valid_until
     AND EXISTS (SELECT 1 FROM public.race_benefit_codes c WHERE c.benefit_id = b.id);
  RETURN jsonb_build_object('access', true, 'reason', v_reason, 'benefits', v_items);
END;
$$;
REVOKE ALL ON FUNCTION public.get_my_race_benefits() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_race_benefits() TO authenticated, service_role;

-- Alta/edición atómica de un beneficio con sus códigos (solo admin).
CREATE FUNCTION public.admin_save_race_benefit(p_id uuid, p_data jsonb, p_codes jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid := p_id;
  v_status text := coalesce(p_data->>'status', 'borrador');
  v_event uuid := nullif(p_data->>'event_id','')::uuid;
  v_n int;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(coalesce(p_codes,'[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'Códigos inválidos' USING ERRCODE = '22023';
  END IF;
  v_n := jsonb_array_length(coalesce(p_codes,'[]'::jsonb));
  IF v_n > 30 THEN RAISE EXCEPTION 'Demasiados códigos (máximo 30)' USING ERRCODE = '22023'; END IF;
  IF v_status = 'activo' AND v_n = 0 THEN
    RAISE EXCEPTION 'Para activar el beneficio cargá al menos un código' USING ERRCODE = '22023';
  END IF;
  IF v_event IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.events e WHERE e.id = v_event) THEN
    RAISE EXCEPTION 'El evento vinculado no existe' USING ERRCODE = '22023';
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.race_benefits (event_id, race_name, description, discount_label, valid_from, valid_until, registration_url, image_url, status, created_by, updated_by)
    VALUES (v_event, btrim(p_data->>'race_name'), nullif(btrim(coalesce(p_data->>'description','')),''), btrim(p_data->>'discount_label'),
            (p_data->>'valid_from')::date, (p_data->>'valid_until')::date,
            nullif(btrim(coalesce(p_data->>'registration_url','')),''), nullif(btrim(coalesce(p_data->>'image_url','')),''),
            v_status, v_uid, v_uid)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.race_benefits SET
      event_id = v_event,
      race_name = btrim(p_data->>'race_name'),
      description = nullif(btrim(coalesce(p_data->>'description','')),''),
      discount_label = btrim(p_data->>'discount_label'),
      valid_from = (p_data->>'valid_from')::date,
      valid_until = (p_data->>'valid_until')::date,
      registration_url = nullif(btrim(coalesce(p_data->>'registration_url','')),''),
      image_url = nullif(btrim(coalesce(p_data->>'image_url','')),''),
      status = v_status,
      updated_by = v_uid,
      updated_at = now()
    WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Beneficio inexistente' USING ERRCODE = 'P0002'; END IF;
    DELETE FROM public.race_benefit_codes WHERE benefit_id = v_id;
  END IF;

  INSERT INTO public.race_benefit_codes (benefit_id, distance_label, code, position)
  SELECT v_id, nullif(btrim(coalesce(x.item->>'distance_label','')),''), btrim(x.item->>'code'), x.ord::int
    FROM jsonb_array_elements(coalesce(p_codes,'[]'::jsonb)) WITH ORDINALITY AS x(item, ord);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_save_race_benefit(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_race_benefit(uuid, jsonb, jsonb) TO authenticated, service_role;