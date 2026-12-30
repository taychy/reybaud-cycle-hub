-- Prueba sintética (sin datos personales): SOLO en una base local descartable. Debe imprimir PAUSA_PROGRAMADA_SQL_OK.
-- Uso: psql -v mirrors=<espejo de disparadores reales> -v mig=sql/pending/pausa_programada_mensual.sql -f este_archivo
\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
CREATE TYPE public.app_role AS ENUM ('admin','alumno','coach');
CREATE FUNCTION public.has_role(uuid, public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1 IS NOT NULL AND $2 = 'admin' AND current_setting('test.admin', true) = '1' $$;
CREATE FUNCTION public.is_super_admin(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
CREATE TABLE public.alumnos(id uuid PRIMARY KEY, nombre text, apellido text, email text, user_id uuid, estado text, baja_solicitud_id uuid,
  pause_motivo text, pause_fecha_estimada_retorno date, updated_at timestamptz);
CREATE TABLE public.planes(id uuid PRIMARY KEY, nombre text, categoria text, precio numeric, moneda text DEFAULT 'ARS', activo boolean DEFAULT true,
  es_programa_cerrado boolean DEFAULT false, created_at timestamptz DEFAULT now());
CREATE TABLE public.precio_historial(plan_id uuid, precio_nuevo numeric, fecha_vigencia date, fecha_cambio timestamptz DEFAULT now());
CREATE TABLE public.suscripciones(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), alumno_id uuid NOT NULL, plan_id uuid NOT NULL, estado text NOT NULL DEFAULT 'pendiente',
  fecha_inicio date, fecha_fin date, cancelada_at timestamptz, cancelada_motivo text, auto_renovacion boolean NOT NULL DEFAULT false, auto_cobro_activo boolean DEFAULT false,
  metodo_pago text, mp_status text, origen_registro text, precio_base numeric, precio_final numeric, notas text, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE public.bajas_solicitudes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), alumno_id uuid, estado text);
CREATE TABLE public.audit_log(id uuid DEFAULT gen_random_uuid(), user_id uuid, user_email text, user_role text NOT NULL, action text NOT NULL, entity_type text NOT NULL, entity_id text, details jsonb, created_at timestamptz DEFAULT now());
\i :mirrors
CREATE FUNCTION public.apply_pausa_side_effects() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END';
CREATE FUNCTION public.expire_overdue_pausas() RETURNS TABLE(suscripcion_id uuid, alumno_id uuid, alumno_email text, alumno_nombre text, fecha_fin date) LANGUAGE sql AS 'SELECT NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::date WHERE false';
CREATE TRIGGER a_auto_expire_subscription BEFORE INSERT OR UPDATE ON public.suscripciones FOR EACH ROW EXECUTE FUNCTION auto_expire_subscription();
CREATE TRIGGER check_grupal_category_conflict_trg BEFORE INSERT OR UPDATE ON public.suscripciones FOR EACH ROW EXECUTE FUNCTION check_grupal_category_conflict();
CREATE TRIGGER prevent_duplicate_active_subscription BEFORE INSERT OR UPDATE ON public.suscripciones FOR EACH ROW EXECUTE FUNCTION check_duplicate_active_subscription();
CREATE TRIGGER trg_normalize_suscripcion_periodo BEFORE INSERT OR UPDATE OF fecha_inicio, fecha_fin, plan_id ON public.suscripciones FOR EACH ROW EXECUTE FUNCTION normalize_suscripcion_periodo();
CREATE TRIGGER trg_apply_pausa_side_effects AFTER INSERT OR UPDATE ON public.suscripciones FOR EACH ROW EXECUTE FUNCTION apply_pausa_side_effects();
CREATE TRIGGER trg_close_previous_subscription_on_new AFTER INSERT ON public.suscripciones FOR EACH ROW EXECUTE FUNCTION close_previous_subscription_on_new();
CREATE TRIGGER trg_cancel_subs_on_alumno_inactivo AFTER UPDATE OF estado ON public.alumnos FOR EACH ROW EXECUTE FUNCTION cancel_subs_on_alumno_inactivo();
\i :mig
-- Reloj de prueba (solo en esta base descartable).
CREATE OR REPLACE FUNCTION public._pausa_hoy() RETURNS date LANGUAGE sql STABLE AS
$$ SELECT COALESCE(nullif(current_setting('test.hoy', true), '')::date, (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date) $$;

DO $t$
DECLARE
  m0 date := date_trunc('month', (now() AT TIME ZONE 'America/Argentina/Buenos_Aires'))::date;  -- "diciembre"
  m1 date := (m0 + interval '1 month')::date;  -- "enero"
  m2 date := (m0 + interval '2 month')::date;  -- "febrero"
  m3 date := (m0 + interval '3 month')::date;
  f0 date := m1 - 1; f1 date := m2 - 1; f2 date := m3 - 1;
  hoy0 date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
  pp uuid := gen_random_uuid(); pg uuid := gen_random_uuid(); pl uuid := gen_random_uuid();
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); a3 uuid := gen_random_uuid(); a4 uuid := gen_random_uuid();
  a5 uuid := gen_random_uuid(); a6 uuid := gen_random_uuid(); a7 uuid := gen_random_uuid(); a8 uuid := gen_random_uuid(); a9 uuid := gen_random_uuid();
  r jsonb; r2 jsonb; n int; s record; dic uuid; pj uuid; pf uuid; ok boolean;
BEGIN
  INSERT INTO planes(id, nombre, categoria, precio) VALUES (pp,'Plan reducido 50%','pausa',30000),(pg,'Grupal 2x','grupal',80000),(pl,'Pase Libre','grupal',94000);
  INSERT INTO precio_historial(plan_id, precio_nuevo, fecha_vigencia) VALUES (pp, 34388, m0 - 60), (pp, 36750, m0), (pp, 99999, NULL);
  INSERT INTO alumnos(id, nombre, apellido, estado) SELECT x, 'Alumno', 'Prueba', 'activo' FROM unnest(ARRAY[a1,a2,a3,a4,a5,a6,a7,a8,a9]) x;
  -- "Diciembre" pago para todos
  INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, metodo_pago, mp_status, origen_registro, precio_base, precio_final)
    SELECT x, CASE WHEN x IN (a2,a3) THEN pl ELSE pg END, 'activa', m0, f0, 'mercadopago', 'approved', 'automatico', 80000, 80000 FROM unnest(ARRAY[a1,a2,a3,a4,a5,a6,a7,a8,a9]) x;
  SELECT id INTO dic FROM suscripciones WHERE alumno_id = a1;

  -- Permisos
  PERFORM set_config('test.uid', gen_random_uuid()::text, false); PERFORM set_config('test.admin', '0', false);
  BEGIN PERFORM admin_programar_pausa_mensual(a1); RAISE EXCEPTION 'debía rechazar'; EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'No autorizado' THEN RAISE; END IF; END;
  PERFORM set_config('test.admin', '1', false);

  -- Vista previa: sin escrituras, mes siguiente completo, precio vigente, plan de retorno
  r := admin_programar_pausa_mensual(a1);
  ASSERT (r->>'ok')::boolean AND (r->>'preview')::boolean, r::text;
  ASSERT (r->>'periodo_inicio')::date = m1 AND (r->>'periodo_fin')::date = f1, r::text;
  ASSERT (r->>'precio')::numeric = 36750 AND r->'plan_retorno'->>'nombre' = 'Grupal 2x', r::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a1) = 1;

  -- Reconfirmación si cambió el precio o el período; sin escrituras
  r := admin_programar_pausa_mensual(a1, m1, 30000, true); ASSERT r->>'bloqueo' = 'precio_cambio', r::text;
  r := admin_programar_pausa_mensual(a1, m0, 36750, true); ASSERT r->>'bloqueo' = 'periodo_cambio', r::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a1) = 1;

  -- Programar: una sola cuota pendiente, sin pago; "diciembre" y el alumno intactos
  r := admin_programar_pausa_mensual(a1, m1, 36750, true);
  ASSERT (r->>'creada')::boolean, r::text;
  SELECT * INTO s FROM suscripciones WHERE id = (r->>'suscripcion_id')::uuid;
  ASSERT s.estado = 'pendiente' AND s.metodo_pago = 'pendiente' AND s.mp_status IS NULL AND s.fecha_inicio = m1 AND s.fecha_fin = f1
     AND s.precio_final = 36750 AND NOT s.auto_renovacion AND s.notas LIKE 'PAUSA_PROGRAMADA PAUSA_RETORNO_PLAN:' || pg::text;
  ASSERT (SELECT estado = 'activa' AND cancelada_at IS NULL AND fecha_fin = f0 AND auto_renovacion = false FROM suscripciones WHERE id = dic);
  ASSERT (SELECT estado = 'activo' AND pause_fecha_estimada_retorno IS NULL AND pause_motivo IS NULL FROM alumnos WHERE id = a1);
  ASSERT (SELECT count(*) FROM audit_log WHERE action = 'pausa_efectos_inicio') = 0;

  -- Reintento: idempotente
  r2 := admin_programar_pausa_mensual(a1, m1, 36750, true);
  ASSERT (r2->>'ya_programada')::boolean AND NOT (r2->>'creada')::boolean AND r2->>'suscripcion_id' = r->>'suscripcion_id', r2::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a1 AND plan_id = pp) = 1;
  ASSERT (admin_programar_pausa_mensual(a1)->>'ya_programada')::boolean;

  -- Pago anticipado de la pausa futura: nada cambia antes del comienzo
  UPDATE suscripciones SET estado = 'activa', metodo_pago = 'mercadopago', mp_status = 'approved' WHERE id = s.id;
  ASSERT (SELECT estado = 'activa' AND cancelada_at IS NULL FROM suscripciones WHERE id = dic);
  ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = a1);
  ASSERT (SELECT count(*) FROM aplicar_pausas_iniciadas()) = 0;

  -- La cuota normal del mes pausado no se puede generar
  BEGIN
    INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, origen_registro) VALUES (a1, pg, 'pendiente', m1, f1, 'renovacion_pendiente');
    RAISE EXCEPTION 'debía bloquear la cuota normal';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE '%PAUSA%' THEN RAISE; END IF; END;
  -- Una pausa de otro mes no bloquea: "febrero" sí se puede generar
  INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, origen_registro) VALUES (a1, pg, 'pendiente', m2, f2, 'renovacion_pendiente') RETURNING id INTO pf;
  DELETE FROM suscripciones WHERE id = pf;

  -- a2 (Pase Libre) con cuota de "enero" ya generada: se bloquea, sin escrituras
  INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, metodo_pago, origen_registro, precio_base, precio_final)
    VALUES (a2, pg, 'pendiente', m1, f1, 'efectivo', 'renovacion_pendiente', 80000, 80000);
  r := admin_programar_pausa_mensual(a2); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'cuota_existente' AND r->>'detalle' = 'Grupal 2x', r::text;
  r := admin_programar_pausa_mensual(a2, m1, 36750, true); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'cuota_existente', r::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a2) = 2;

  -- a3 (Pase Libre): dos pausas consecutivas ya conciliadas
  INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, metodo_pago, mp_status, origen_registro, precio_base, precio_final)
    VALUES (a3, pp, 'conciliado', m1, f1, 'mercadopago', 'conciliado', 'cargado_admin', 36750, 36750),
           (a3, pp, 'conciliado', m2, f2, 'mercadopago', 'conciliado', 'cargado_admin', 36750, 36750);
  ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = a3);
  ASSERT (admin_programar_pausa_mensual(a3)->>'ya_programada')::boolean;

  -- a4: "enero" paga + "febrero" pendiente
  INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, metodo_pago, mp_status, origen_registro, precio_base, precio_final)
    VALUES (a4, pp, 'activa', m1, f1, 'mercadopago', 'approved', 'cargado_admin', 36750, 36750) RETURNING id INTO pj;
  INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, metodo_pago, origen_registro, precio_base, precio_final, notas)
    VALUES (a4, pp, 'pendiente', m2, f2, 'pendiente', 'cargado_admin', 36750, 36750, 'PAUSA_PROGRAMADA') RETURNING id INTO pf;
  ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = a4);

  -- Bloqueos: baja, cobro automático, inactivo, tope de dos meses
  INSERT INTO bajas_solicitudes(alumno_id, estado) VALUES (a5, 'programada');
  ASSERT admin_programar_pausa_mensual(a5)->>'bloqueo' = 'baja';
  UPDATE suscripciones SET auto_cobro_activo = true WHERE alumno_id = a6;
  ASSERT admin_programar_pausa_mensual(a6)->>'bloqueo' = 'cobro_automatico';
  UPDATE alumnos SET estado = 'inactivo' WHERE id = a7;
  ASSERT admin_programar_pausa_mensual(a7)->>'bloqueo' = 'alumno_inactivo';
  UPDATE suscripciones SET estado = 'finalizada', fecha_inicio = m0 - 70, fecha_fin = m0 - 65 WHERE alumno_id = a8;
  INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, cancelada_at, origen_registro)
    VALUES (a8, pp, 'vencida', (m0 - interval '1 month')::date, m0 - 1, now(), 'cargado_admin'), (a8, pp, 'conciliado', m0, f0, NULL, 'cargado_admin');
  ASSERT admin_programar_pausa_mensual(a8)->>'bloqueo' = 'tope_dos_meses', admin_programar_pausa_mensual(a8)::text;

  -- Pausa inmediata (regresión): sigue aplicando sus efectos hoy
  r := start_pausa_alumno(a9, hoy0 + 30);
  ASSERT (SELECT estado = 'vacaciones' AND pause_fecha_estimada_retorno = hoy0 + 30 FROM alumnos WHERE id = a9);

  -- ===== 1 de "enero" =====
  PERFORM set_config('test.hoy', m1::text, false);
  ASSERT (SELECT count(*) FROM expire_overdue_pausas()) = 0;
  SELECT count(*) INTO n FROM aplicar_pausas_iniciadas(); ASSERT n = 3, n::text;  -- a1, a3, a4
  ASSERT (SELECT bool_and(estado = 'vacaciones' AND pause_fecha_estimada_retorno = f1) FROM alumnos WHERE id IN (a1, a3, a4));
  -- períodos anteriores intactos
  ASSERT (SELECT bool_and(cancelada_at IS NULL AND estado = 'activa' AND fecha_fin = f0) FROM suscripciones WHERE alumno_id IN (a1, a3, a4) AND plan_id IN (pg, pl) AND fecha_inicio = m0);
  -- una sola vez por pausa, aunque administración revierta el estado
  UPDATE alumnos SET estado = 'activo' WHERE id = a1;
  ASSERT (SELECT count(*) FROM aplicar_pausas_iniciadas()) = 0;
  ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = a1);
  UPDATE alumnos SET estado = 'vacaciones' WHERE id = a1;
  -- a2 no tiene pausa: nada cambió
  ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = a2);

  -- ===== 1 de "febrero" =====
  PERFORM set_config('test.hoy', m2::text, false);
  SELECT count(*) INTO n FROM expire_overdue_pausas();
  ASSERT n = 2, n::text;                                   -- solo a1 y a9 (sin pausa siguiente) vencen y avisan
  ASSERT (SELECT estado = 'inactivo' FROM alumnos WHERE id = a1);
  ASSERT (SELECT estado = 'vencida' FROM suscripciones WHERE id = pj);                   -- "enero" de a4 cierra
  ASSERT (SELECT estado = 'pendiente' AND cancelada_at IS NULL FROM suscripciones WHERE id = pf);  -- "febrero" de a4 sigue
  ASSERT (SELECT estado = 'vacaciones' FROM alumnos WHERE id = a4);
  SELECT count(*) INTO n FROM aplicar_pausas_iniciadas(); ASSERT n = 2, n::text;  -- a3 y a4 (febrero)
  ASSERT (SELECT bool_and(estado = 'vacaciones' AND pause_fecha_estimada_retorno = f2) FROM alumnos WHERE id IN (a3, a4));
  ASSERT (SELECT count(*) = 2 AND bool_and(estado = 'conciliado' AND cancelada_at IS NULL) FROM suscripciones WHERE alumno_id = a3 AND plan_id = pp);

  -- ===== 1 de "marzo" =====
  PERFORM set_config('test.hoy', m3::text, false);
  SELECT count(*) INTO n FROM expire_overdue_pausas(); ASSERT n = 1, n::text;  -- a4
  ASSERT (SELECT estado = 'inactivo' FROM alumnos WHERE id = a4);
  ASSERT (SELECT count(*) FROM aplicar_pausas_iniciadas()) = 0;
  RAISE NOTICE 'PAUSA_PROGRAMADA_SQL_OK';
END $t$;
