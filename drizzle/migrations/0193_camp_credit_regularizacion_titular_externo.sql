-- Regularización individual de un crédito ya aplicado cuando la reserva de destino quedó cargada como «externa»
-- (sin ficha vinculada) pero es inequívocamente del mismo titular del origen. No relaja permisos ni admite cesión:
-- el correo de la reserva debe coincidir exactamente con el correo principal de UNA sola ficha vigente, esa ficha
-- debe ser la titular del origen, y nombre y apellido deben coincidir. No modifica fichas, titularidades ni reservas.
CREATE OR REPLACE FUNCTION public._camp_credit_same_holder(p_alumno_id uuid, p_target_reservation_id uuid)
 RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t record; a record; v_email text; v_n int;
BEGIN
  IF p_alumno_id IS NULL THEN RETURN false; END IF;
  SELECT r.alumno_id, r.external_email, r.external_first_name, r.external_last_name, x.email AS x_email, x.nombre AS x_nombre, x.apellido AS x_apellido
    INTO t FROM event_reservations r LEFT JOIN event_external_participants x ON x.id = r.external_participant_id WHERE r.id = p_target_reservation_id;
  IF NOT FOUND THEN RETURN false; END IF;
  IF t.alumno_id IS NOT NULL THEN RETURN t.alumno_id = p_alumno_id; END IF;
  v_email := lower(trim(coalesce(t.external_email, '')));
  IF v_email = '' OR position('@' in v_email) = 0 THEN RETURN false; END IF;
  -- Si la reserva tiene participante externo, sus datos no pueden contradecir los de la reserva.
  IF t.x_email IS NOT NULL AND lower(trim(t.x_email)) <> v_email THEN RETURN false; END IF;
  -- Una sola ficha vigente con ese correo, en cualquier forma (principal o adicional), y tiene que ser la del origen.
  SELECT count(*) INTO v_n FROM alumnos WHERE fusionada_en IS NULL
     AND (lower(trim(email)) = v_email OR EXISTS (SELECT 1 FROM unnest(coalesce(emails_adicionales, '{}'::text[])) u WHERE lower(trim(u)) = v_email));
  IF v_n <> 1 THEN RETURN false; END IF;
  SELECT nombre, apellido, email INTO a FROM alumnos WHERE id = p_alumno_id AND fusionada_en IS NULL;
  IF NOT FOUND OR lower(trim(coalesce(a.email, ''))) <> v_email THEN RETURN false; END IF;
  RETURN nullif(regexp_replace(lower(trim(coalesce(a.nombre, ''))), '\s+', ' ', 'g'), '') = regexp_replace(lower(trim(coalesce(t.external_first_name, t.x_nombre, ''))), '\s+', ' ', 'g')
     AND nullif(regexp_replace(lower(trim(coalesce(a.apellido, ''))), '\s+', ' ', 'g'), '') = regexp_replace(lower(trim(coalesce(t.external_last_name, t.x_apellido, ''))), '\s+', ' ', 'g');
END $function$;
REVOKE ALL ON FUNCTION public._camp_credit_same_holder(uuid, uuid) FROM PUBLIC, anon, authenticated;

DO $$
DECLARE d text; n text;
BEGIN
  d := pg_get_functiondef('public.admin_regularize_applied_camp_credit(uuid,uuid,text)'::regprocedure);
  IF position('_camp_credit_same_holder' in d) = 0 THEN
    n := replace(d, $r$IF t.alumno_id IS DISTINCT FROM s.alumno_id THEN RAISE EXCEPTION$r$, $r$IF NOT _camp_credit_same_holder(s.alumno_id, t.id) THEN RAISE EXCEPTION$r$);
    IF n = d THEN RAISE EXCEPTION 'No se pudo parchear admin_regularize_applied_camp_credit (titular)'; END IF;
    d := n;
    -- Deja constancia de cómo se comprobó la identidad cuando el destino no tiene ficha vinculada.
    n := replace(d, $r$'Regularización de crédito ya aplicado: pago existente ' || p.id);$r$,
      $r$'Regularización de crédito ya aplicado: pago existente ' || p.id || CASE WHEN t.alumno_id IS NULL THEN '. Destino sin ficha vinculada: mismo titular comprobado por correo único, nombre y apellido.' ELSE '' END);$r$);
    IF n = d THEN RAISE EXCEPTION 'No se pudo parchear admin_regularize_applied_camp_credit (constancia)'; END IF;
    EXECUTE n;
  END IF;
  d := pg_get_functiondef('public.admin_applied_camp_credit_preview(uuid)'::regprocedure);
  IF position('_camp_credit_same_holder' in d) = 0 THEN
    n := replace(d, $r$WHERE t.alumno_id = s.alumno_id AND t.id <> s.id$r$,
      $r$WHERE (t.alumno_id = s.alumno_id OR (t.alumno_id IS NULL AND lower(trim(t.external_email)) = (SELECT lower(trim(email)) FROM alumnos WHERE id = s.alumno_id) AND _camp_credit_same_holder(s.alumno_id, t.id))) AND t.id <> s.id$r$);
    IF n = d THEN RAISE EXCEPTION 'No se pudo parchear la vista previa (titular)'; END IF;
    EXECUTE n;
  END IF;
END $$;
