-- Mensualidades realmente pendientes de un alumno (solo lectura).
-- Fuente única para el recordatorio mensual y el portal: vw_pagos_por_cobrar + obligacion_saldo_pendiente.
CREATE OR REPLACE FUNCTION public.alumno_mensualidades_pendientes(p_alumno_id uuid)
RETURNS TABLE(suscripcion_id uuid, plan_id uuid, plan_nombre text, periodo_inicio date, periodo_fin date, importe numeric, saldo numeric, moneda text, estado text, es_historica boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
#variable_conflict use_column
DECLARE
  v_hoy date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
  v_corte date;
BEGIN
  IF p_alumno_id IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501'; END IF;
  IF NOT (
    COALESCE(auth.role(), '') = 'service_role'
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR EXISTS (SELECT 1 FROM public.alumnos a WHERE a.id = p_alumno_id
               AND (a.user_id = auth.uid() OR lower(a.email) = lower(auth.email())))
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  -- Histórica: el período terminó antes del mes anterior al actual (Buenos Aires).
  v_corte := (date_trunc('month', v_hoy::timestamp) - interval '1 month')::date;
  RETURN QUERY
  SELECT q.sid, q.pid, q.pnombre, q.fi, q.ff, q.importe_total, q.saldo_real, q.cur, q.eff, q.hist
  FROM (
    SELECT DISTINCT ON (s.plan_id, s.fecha_fin)
      s.id AS sid, s.plan_id AS pid, p.nombre AS pnombre, s.fecha_inicio AS fi, s.fecha_fin AS ff,
      public.obligacion_monto('suscripcion', s.id) AS importe_total,
      x.saldo_real, v.currency AS cur, v.effective_status AS eff,
      (s.fecha_fin IS NOT NULL AND s.fecha_fin < v_corte) AS hist
    FROM public.vw_pagos_por_cobrar v
    JOIN public.suscripciones s ON s.id = v.item_id
    JOIN public.planes p ON p.id = s.plan_id
    CROSS JOIN LATERAL (SELECT public.obligacion_saldo_pendiente('suscripcion', s.id) AS saldo_real) x
    WHERE v.source = 'suscripcion'
      AND s.alumno_id = p_alumno_id
      AND x.saldo_real > 0.01
      AND p.nombre !~* '\mtest\M'
    ORDER BY s.plan_id, s.fecha_fin, x.saldo_real ASC, s.created_at ASC
  ) q
  ORDER BY q.ff NULLS LAST, q.pnombre;
END $fn$;

REVOKE ALL ON FUNCTION public.alumno_mensualidades_pendientes(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alumno_mensualidades_pendientes(uuid) TO authenticated, service_role;

-- Pruebas con datos ficticios; todo se revierte. Si una falla, la migración no se aplica.
DO $t$
DECLARE
  v_cta uuid; v_admin uuid;
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); p3 uuid := gen_random_uuid(); p4 uuid := gen_random_uuid();
  p5 uuid := gen_random_uuid(); p6 uuid := gen_random_uuid(); pt uuid := gen_random_uuid();
  s_full uuid := gen_random_uuid(); s_part uuid := gen_random_uuid(); s_canc uuid := gen_random_uuid();
  s_beca uuid := gen_random_uuid(); s_hist uuid := gen_random_uuid(); s_leg uuid := gen_random_uuid(); s_test uuid := gen_random_uuid();
  d0 date := date_trunc('month', (now() AT TIME ZONE 'America/Argentina/Buenos_Aires'))::date;
  v_mail text := 'qa-pend-' || a1 || '@test.local';
  n int; x numeric; b boolean; e text; fails text := '';
BEGIN
  SELECT id INTO v_cta FROM public.cuentas_mp LIMIT 1;
  SELECT user_id INTO v_admin FROM public.user_roles WHERE role = 'admin'::public.app_role LIMIT 1;
  BEGIN
    PERFORM set_config('app.programa_test','on',true);
    PERFORM set_config('app.sub_internal','on',true);
    INSERT INTO public.alumnos(id,nombre,apellido,email,telefono,grupo,estado) VALUES
      (a1,'QA','Pendientes',v_mail,'+5491100000021','Sin grupo','activo'),
      (a2,'QA','Sin deuda','qa-pend-'||a2||'@test.local','+5491100000022','Sin grupo','activo');
    INSERT INTO public.planes(id,nombre,precio,moneda,activo,frecuencia) VALUES
      (p1,'QA Pend A',100000,'ARS',true,'mensual'),(p2,'QA Pend B',100000,'ARS',true,'mensual'),
      (p3,'QA Pend C',100000,'ARS',true,'mensual'),(p4,'QA Pend D',100000,'ARS',true,'mensual'),
      (p5,'QA Pend E',100000,'ARS',true,'mensual'),(p6,'QA Pend F',100000,'ARS',true,'mensual'),
      (pt,'QA Plan test',1,'ARS',true,'mensual');
    INSERT INTO public.suscripciones(id,alumno_id,plan_id,estado,metodo_pago,origen_registro,precio_base,precio_final,fecha_inicio,fecha_fin) VALUES
      (s_full,a1,p1,'vencida','pendiente','cargado_admin',60000,60000,(d0-interval '1 month')::date,(d0-interval '1 day')::date),
      (s_part,a1,p2,'vencida','pendiente','cargado_admin',60000,60000,(d0-interval '1 month')::date,(d0-interval '1 day')::date),
      (s_canc,a1,p3,'vencida','pendiente','cargado_admin',60000,60000,(d0-interval '1 month')::date,(d0-interval '1 day')::date),
      (s_hist,a1,p5,'vencida','pendiente','cargado_admin',50000,50000,(d0-interval '4 month')::date,(d0-interval '3 month'-interval '1 day')::date),
      (s_leg ,a1,p6,'activa','pendiente','cargado_admin',64600,64600,(d0-interval '4 month')::date,(d0-interval '3 month'-interval '1 day')::date),
      (s_test,a1,pt,'vencida','pendiente','cargado_admin',1,1,(d0-interval '1 month')::date,(d0-interval '1 day')::date);
    -- Beca 100 %: precio final 0 con excepción autorizada
    INSERT INTO public.suscripciones(id,alumno_id,plan_id,estado,metodo_pago,origen_registro,precio_base,precio_final,precio_excepcion_motivo,fecha_inicio,fecha_fin) VALUES
      (s_beca,a1,p4,'pendiente','pendiente','cargado_admin',80000,0,'QA beca 100 %',d0,(d0+interval '1 month'-interval '1 day')::date);
    UPDATE public.suscripciones SET cancelada_at = now() WHERE id IN (s_canc, s_leg);
    INSERT INTO public.mp_account_movements(id,cuenta_mp_id,mp_payment_id,amount,currency,status,fecha_movimiento,alumno_id,suscripcion_id,direccion,description)
      VALUES (gen_random_uuid(),v_cta,'QA-PEND-'||s_part,20000,'ARS','approved',now(),a1,s_part,'ingreso','QA parcial');
    PERFORM set_config('app.sub_internal','',true);

    -- Como administración
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_admin, 'role','authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
    SELECT saldo INTO x FROM public.alumno_mensualidades_pendientes(a1) WHERE suscripcion_id = s_full;
    IF x IS DISTINCT FROM 60000 THEN fails := fails || format(' [canonica=%s]', x); END IF;
    SELECT saldo INTO x FROM public.alumno_mensualidades_pendientes(a1) WHERE suscripcion_id = s_part;
    IF x IS DISTINCT FROM 40000 THEN fails := fails || format(' [parcial=%s]', x); END IF;
    SELECT count(*) INTO n FROM public.alumno_mensualidades_pendientes(a1) WHERE suscripcion_id IN (s_canc, s_leg);
    IF n <> 0 THEN fails := fails || format(' [cancelada/legacy=%s]', n); END IF;
    SELECT count(*) INTO n FROM public.alumno_mensualidades_pendientes(a1) WHERE suscripcion_id = s_beca;
    IF n <> 0 THEN fails := fails || ' [beca100 listada]'; END IF;
    SELECT count(*) INTO n FROM public.alumno_mensualidades_pendientes(a1) WHERE suscripcion_id = s_test;
    IF n <> 0 THEN fails := fails || ' [plan test listado]'; END IF;
    SELECT es_historica INTO b FROM public.alumno_mensualidades_pendientes(a1) WHERE suscripcion_id = s_hist;
    IF b IS DISTINCT FROM true THEN fails := fails || format(' [historica=%s]', b); END IF;
    SELECT bool_or(es_historica) INTO b FROM public.alumno_mensualidades_pendientes(a1) WHERE suscripcion_id IN (s_full, s_part);
    IF b IS DISTINCT FROM false THEN fails := fails || ' [reciente marcada historica]'; END IF;
    SELECT count(*) INTO n FROM public.alumno_mensualidades_pendientes(a1);
    IF n <> 3 THEN fails := fails || format(' [total=%s]', n); END IF;
    SELECT count(*) INTO n FROM public.alumno_mensualidades_pendientes(a2);
    IF n <> 0 THEN fails := fails || ' [sin deuda con filas]'; END IF;

    -- Como titular (por email) ve lo propio y no lo ajeno
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role','authenticated','email', v_mail)::text, true);
    PERFORM set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
    PERFORM set_config('request.jwt.claim.email', v_mail, true);
    SELECT count(*) INTO n FROM public.alumno_mensualidades_pendientes(a1);
    IF n <> 3 THEN fails := fails || format(' [titular=%s]', n); END IF;
    e := NULL;
    BEGIN PERFORM * FROM public.alumno_mensualidades_pendientes(a2); EXCEPTION WHEN OTHERS THEN e := SQLERRM; END;
    IF e IS DISTINCT FROM 'not_authorized' THEN fails := fails || format(' [ajeno=%s]', COALESCE(e,'permitido')); END IF;
    IF has_function_privilege('anon','public.alumno_mensualidades_pendientes(uuid)','execute') THEN fails := fails || ' [anon puede ejecutar]'; END IF;

    RAISE EXCEPTION 'ROLLBACK_TESTS';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'ROLLBACK_TESTS' THEN RAISE EXCEPTION 'Pruebas de pendientes: error %', SQLERRM; END IF;
  END;
  IF fails <> '' THEN RAISE EXCEPTION 'Pruebas de pendientes fallidas:%', fails; END IF;
END $t$;
