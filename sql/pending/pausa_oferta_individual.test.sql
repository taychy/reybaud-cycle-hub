-- Prueba sintética (sin datos personales): SOLO en una base local descartable. Debe imprimir PAUSA_OFERTA_SQL_OK.
-- Uso: psql -v mirrors=sql/pending/pausa_programada_mensual.mirrors.sql -v mig=sql/pending/pausa_programada_mensual.sql -v mig2=sql/pending/pausa_oferta_individual.sql -v mig3=sql/pending/pausa_oferta_debito_externo.sql -f este_archivo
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
CREATE SCHEMA private;
CREATE FUNCTION auth.email() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.email', true), '') $$;
\i :mig2
ALTER TABLE public.suscripciones ADD COLUMN mp_preapproval_id text, ADD COLUMN mp_preapproval_status text;
CREATE TABLE public.mp_preapprovals(preapproval_id text PRIMARY KEY, alumno_id uuid, plan_id uuid, payer_email text,
  estado text NOT NULL DEFAULT 'detectado' CHECK (estado IN ('detectado','confirmado','ignorado')), origen_alumno text);
\i :mig3

DO $t$
DECLARE
  hoy0 date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
  m0 date := date_trunc('month', hoy0)::date; m1 date := (m0 + interval '1 month')::date; m2 date := (m0 + interval '2 month')::date;
  f0 date := m1 - 1; f1 date := m2 - 1;
  pp uuid := gen_random_uuid(); pg uuid := gen_random_uuid();
  adm uuid := gen_random_uuid();
  a uuid[] := ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 9));
  u uuid[] := ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 9));
  r jsonb; r2 jsonb; tok text; tok2 text; sid uuid; dic uuid; s record; n int;
BEGIN
  INSERT INTO planes(id, nombre, categoria, precio) VALUES (pp,'Plan reducido 50%','pausa',30000),(pg,'Grupal 2x','grupal',80000);
  INSERT INTO precio_historial(plan_id, precio_nuevo, fecha_vigencia) VALUES (pp, 34388, m0 - 60), (pp, 36750, m0);
  INSERT INTO alumnos(id, nombre, apellido, estado, user_id, email)
    SELECT a[i], 'Alumno', 'Prueba ' || i, 'activo', CASE WHEN i = 7 THEN NULL ELSE u[i] END, 'alumno' || i || '@prueba.invalid' FROM generate_series(1, 9) i;
  INSERT INTO alumnos(id, nombre, apellido, estado, user_id, email)
    VALUES ('00000000-0000-4000-8000-0000000000c1', 'Alumno', 'Concurrente', 'activo', '00000000-0000-4000-8000-0000000000d1', 'c1@prueba.invalid');
  INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, metodo_pago, mp_status, origen_registro, precio_base, precio_final)
    SELECT id, pg, 'activa', m0, f0, 'mercadopago', 'approved', 'automatico', 80000, 80000 FROM alumnos;
  SELECT id INTO dic FROM suscripciones WHERE alumno_id = a[1];

  -- Permisos: solo authenticated ejecuta las tres funciones públicas; las internas, nadie desde la API.
  ASSERT NOT has_function_privilege('anon', 'public.admin_pausa_oferta_enlace(uuid)', 'EXECUTE');
  ASSERT NOT has_function_privilege('anon', 'public.get_my_pausa_oferta(text)', 'EXECUTE');
  ASSERT NOT has_function_privilege('anon', 'public.accept_my_pausa_oferta(text,date,numeric)', 'EXECUTE');
  ASSERT has_function_privilege('authenticated', 'public.get_my_pausa_oferta(text)', 'EXECUTE');
  ASSERT has_function_privilege('authenticated', 'public.accept_my_pausa_oferta(text,date,numeric)', 'EXECUTE');
  ASSERT NOT has_function_privilege('authenticated', 'public._pausa_oferta_estado(uuid,date)', 'EXECUTE');
  ASSERT NOT has_function_privilege('authenticated', 'public._pausa_oferta_propia(text)', 'EXECUTE');
  ASSERT NOT has_table_privilege('authenticated', 'private.pausa_ofertas', 'SELECT') AND NOT has_table_privilege('anon', 'private.pausa_ofertas', 'SELECT');

  -- Un alumno (no admin) no puede crear enlaces, ni para sí mismo.
  PERFORM set_config('test.uid', u[1]::text, false); PERFORM set_config('test.admin', '0', false);
  BEGIN PERFORM admin_pausa_oferta_enlace(a[1]); RAISE EXCEPTION 'debía rechazar'; EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'No autorizado' THEN RAISE; END IF; END;
  ASSERT (SELECT count(*) FROM private.pausa_ofertas) = 0;

  -- Administración: crea el enlace del mes próximo, sin generar cuota; reintento = mismo enlace.
  PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
  r := admin_pausa_oferta_enlace(a[1]);
  ASSERT (r->>'ok')::boolean AND NOT (r->>'reutilizada')::boolean AND length(r->>'token') = 64, r::text;
  ASSERT (r->>'periodo_inicio')::date = m1 AND (r->>'periodo_fin')::date = f1 AND (r->>'precio')::numeric = 36750, r::text;
  ASSERT NOT (r ? '_plan_id'), r::text;
  tok := r->>'token';
  r2 := admin_pausa_oferta_enlace(a[1]);
  ASSERT r2->>'token' = tok AND (r2->>'reutilizada')::boolean, r2::text;
  ASSERT (SELECT count(*) FROM private.pausa_ofertas WHERE alumno_id = a[1]) = 1;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a[1]) = 1;   -- no se generó cuota
  ASSERT (SELECT count(*) FROM audit_log WHERE action = 'pausa_oferta_creada') = 1;

  -- Sin sesión: rechazado.
  PERFORM set_config('test.uid', '', false); PERFORM set_config('test.admin', '0', false);
  BEGIN PERFORM get_my_pausa_oferta(tok); RAISE EXCEPTION 'debía rechazar'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM accept_my_pausa_oferta(tok, m1, 36750); RAISE EXCEPTION 'debía rechazar'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Otro alumno con el enlace ajeno, un enlace inventado y un admin: no disponible, sin datos ni escrituras.
  PERFORM set_config('test.uid', u[2]::text, false);
  r := get_my_pausa_oferta(tok); ASSERT r = '{"ok": false, "oferta_estado": "no_disponible"}'::jsonb, r::text;
  r := accept_my_pausa_oferta(tok, m1, 36750); ASSERT r = '{"ok": false, "oferta_estado": "no_disponible"}'::jsonb, r::text;
  r := get_my_pausa_oferta(repeat('0', 64)); ASSERT r->>'oferta_estado' = 'no_disponible';
  r := get_my_pausa_oferta(a[2]::text); ASSERT r->>'oferta_estado' = 'no_disponible';   -- un ID de alumno no autoriza
  PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
  r := accept_my_pausa_oferta(tok, m1, 36750); ASSERT r->>'oferta_estado' = 'no_disponible', r::text;
  PERFORM set_config('test.admin', '0', false);
  ASSERT (SELECT count(*) FROM suscripciones WHERE plan_id = pp) = 0;

  -- El destinatario abre el enlace: solo lectura.
  PERFORM set_config('test.uid', u[1]::text, false);
  r := get_my_pausa_oferta(tok);
  ASSERT (r->>'ok')::boolean AND r->>'oferta_estado' = 'disponible' AND (r->>'periodo_inicio')::date = m1
     AND (r->>'periodo_fin')::date = f1 AND (r->>'precio')::numeric = 36750 AND r->>'plan_retorno' = 'Grupal 2x' AND NOT (r ? '_plan_id'), r::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a[1]) = 1;
  ASSERT (SELECT accepted_at IS NULL AND suscripcion_id IS NULL FROM private.pausa_ofertas WHERE alumno_id = a[1]);
  ASSERT (SELECT count(*) FROM audit_log WHERE action = 'pausa_oferta_aceptada') = 0;

  -- Importe o mes distinto del vigente: no se crea nada.
  r := accept_my_pausa_oferta(tok, m1, 30000); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'precio_cambio', r::text;
  r := accept_my_pausa_oferta(tok, m0, 36750); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'periodo_cambio', r::text;
  r := accept_my_pausa_oferta(tok, NULL, NULL); ASSERT NOT (r->>'ok')::boolean, r::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a[1]) = 1;

  -- Aceptación explícita: exactamente una cuota futura de pausa, pendiente, sin pago ni débito; el mes actual intacto.
  r := accept_my_pausa_oferta(tok, m1, 36750);
  ASSERT (r->>'ok')::boolean AND (r->>'creada')::boolean AND r->>'oferta_estado' = 'pendiente_pago', r::text;
  sid := (r->>'suscripcion_id')::uuid;
  SELECT * INTO s FROM suscripciones WHERE id = sid;
  ASSERT s.plan_id = pp AND s.estado = 'pendiente' AND s.metodo_pago = 'pendiente' AND s.mp_status IS NULL AND s.fecha_inicio = m1 AND s.fecha_fin = f1
     AND s.precio_final = 36750 AND NOT s.auto_renovacion AND NOT COALESCE(s.auto_cobro_activo, false)
     AND s.notas LIKE 'PAUSA_PROGRAMADA PAUSA_OFERTA:%PAUSA_RETORNO_PLAN:' || pg::text, s.notas;
  ASSERT (SELECT estado = 'activa' AND cancelada_at IS NULL AND fecha_fin = f0 AND metodo_pago = 'mercadopago' AND precio_final = 80000 FROM suscripciones WHERE id = dic);
  ASSERT (SELECT estado = 'activo' AND pause_fecha_estimada_retorno IS NULL AND pause_motivo IS NULL FROM alumnos WHERE id = a[1]);
  ASSERT (SELECT count(*) FROM audit_log WHERE action = 'pausa_efectos_inicio') = 0;
  ASSERT (SELECT accepted_by = u[1] AND suscripcion_id = sid FROM private.pausa_ofertas WHERE alumno_id = a[1]);

  -- Abandono y reintento (o doble clic): la misma cuota.
  r2 := accept_my_pausa_oferta(tok, m1, 36750);
  ASSERT (r2->>'ok')::boolean AND NOT (r2->>'creada')::boolean AND (r2->>'suscripcion_id')::uuid = sid, r2::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a[1] AND plan_id = pp) = 1;
  ASSERT get_my_pausa_oferta(tok)->>'oferta_estado' = 'pendiente_pago';
  ASSERT (SELECT count(*) FROM audit_log WHERE action = 'pausa_oferta_aceptada') = 1;
  -- Administración ve esa misma cuota como ya programada (mismo bloqueo y misma regla).
  PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
  r2 := admin_programar_pausa_mensual(a[1], m1, 36750, true);
  ASSERT (r2->>'ya_programada')::boolean AND (r2->>'suscripcion_id')::uuid = sid, r2::text;
  ASSERT admin_pausa_oferta_enlace(a[1])->>'token' = tok;
  PERFORM set_config('test.uid', u[1]::text, false); PERFORM set_config('test.admin', '0', false);

  -- Ya pagada (o conciliada): se informa pagada y no se cobra ni se crea nada.
  UPDATE suscripciones SET estado = 'pendiente_verificacion', metodo_pago = 'transferencia' WHERE id = sid;
  ASSERT accept_my_pausa_oferta(tok, m1, 36750)->>'oferta_estado' = 'en_verificacion';
  UPDATE suscripciones SET estado = 'activa', metodo_pago = 'mercadopago', mp_status = 'approved' WHERE id = sid;
  r := accept_my_pausa_oferta(tok, m1, 36750);
  ASSERT (r->>'ok')::boolean AND NOT (r->>'creada')::boolean AND r->>'oferta_estado' = 'pagada', r::text;
  ASSERT get_my_pausa_oferta(tok)->>'oferta_estado' = 'pagada';
  UPDATE suscripciones SET estado = 'conciliado' WHERE id = sid;
  ASSERT get_my_pausa_oferta(tok)->>'oferta_estado' = 'pagada';
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a[1]) = 2;
  ASSERT (SELECT estado = 'activa' AND cancelada_at IS NULL FROM suscripciones WHERE id = dic);
  ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = a[1]);

  -- a3: Administración ya programó la pausa; el enlace recupera esa cuota, sin crear otra.
  PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
  r := admin_programar_pausa_mensual(a[3], m1, 36750, true); sid := (r->>'suscripcion_id')::uuid;
  tok2 := admin_pausa_oferta_enlace(a[3])->>'token'; ASSERT tok2 IS NOT NULL;
  PERFORM set_config('test.uid', u[3]::text, false); PERFORM set_config('test.admin', '0', false);
  ASSERT get_my_pausa_oferta(tok2)->>'oferta_estado' = 'pendiente_pago';
  r := accept_my_pausa_oferta(tok2, m1, 36750);
  ASSERT (r->>'ok')::boolean AND NOT (r->>'creada')::boolean AND (r->>'suscripcion_id')::uuid = sid, r::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a[3] AND plan_id = pp) = 1;

  -- a4: baja en trámite. Administración no puede crear el enlace…
  PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
  INSERT INTO bajas_solicitudes(alumno_id, estado) VALUES (a[4], 'solicitada');
  r := admin_pausa_oferta_enlace(a[4]); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'baja' AND NOT (r ? 'token'), r::text;
  ASSERT (SELECT count(*) FROM private.pausa_ofertas WHERE alumno_id = a[4]) = 0;
  -- …y si la baja llega después del enlace (a5), el alumno no puede aceptar: nada se anula ni se crea.
  tok2 := admin_pausa_oferta_enlace(a[5])->>'token';
  INSERT INTO bajas_solicitudes(alumno_id, estado) VALUES (a[5], 'programada');
  PERFORM set_config('test.uid', u[5]::text, false); PERFORM set_config('test.admin', '0', false);
  r := get_my_pausa_oferta(tok2); ASSERT r->>'oferta_estado' = 'bloqueada' AND r->>'bloqueo' = 'baja', r::text;
  r := accept_my_pausa_oferta(tok2, m1, 36750); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'baja', r::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a[5]) = 1;
  ASSERT (SELECT count(*) FROM bajas_solicitudes WHERE alumno_id = a[5] AND estado = 'programada') = 1;

  -- a6: débito automático activo después del enlace.
  PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
  tok2 := admin_pausa_oferta_enlace(a[6])->>'token';
  UPDATE suscripciones SET auto_cobro_activo = true WHERE alumno_id = a[6];
  ASSERT admin_pausa_oferta_enlace(a[6])->>'bloqueo' = 'cobro_automatico';
  PERFORM set_config('test.uid', u[6]::text, false); PERFORM set_config('test.admin', '0', false);
  r := accept_my_pausa_oferta(tok2, m1, 36750); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'cobro_automatico', r::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a[6]) = 1;

  -- a8: ya tiene otra cuota para ese mes (generada después del enlace): no se superpone.
  PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
  tok2 := admin_pausa_oferta_enlace(a[8])->>'token';
  INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, metodo_pago, origen_registro, precio_base, precio_final)
    VALUES (a[8], pg, 'pendiente', m1, f1, 'pendiente', 'renovacion_pendiente', 80000, 80000);
  PERFORM set_config('test.uid', u[8]::text, false); PERFORM set_config('test.admin', '0', false);
  r := accept_my_pausa_oferta(tok2, m1, 36750); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'cuota_existente' AND NOT (r ? 'detalle'), r::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a[8]) = 2;

  -- a9: datos inconsistentes (pausa que no coincide con el mes exacto): revisión administrativa.
  PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
  tok2 := admin_pausa_oferta_enlace(a[9])->>'token';
  UPDATE suscripciones SET estado = 'finalizada' WHERE alumno_id = a[9];
  INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, metodo_pago, origen_registro, precio_base, precio_final, notas)
    VALUES (a[9], pp, 'conciliado', m1 + 9, f1, 'mercadopago', 'cargado_admin', 36750, 36750, 'PAUSA_PROGRAMADA');
  PERFORM set_config('test.uid', u[9]::text, false); PERFORM set_config('test.admin', '0', false);
  r := accept_my_pausa_oferta(tok2, m1, 36750); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'inconsistente', r::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a[9] AND plan_id = pp) = 1;

  -- a7: cuenta vinculada por correo (sin user_id), y vencimiento de la oferta al empezar el mes.
  PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
  tok2 := admin_pausa_oferta_enlace(a[7])->>'token';
  PERFORM set_config('test.uid', gen_random_uuid()::text, false); PERFORM set_config('test.admin', '0', false);
  ASSERT get_my_pausa_oferta(tok2)->>'oferta_estado' = 'no_disponible';
  PERFORM set_config('test.email', ' Alumno7@Prueba.invalid', false);
  ASSERT get_my_pausa_oferta(tok2)->>'oferta_estado' = 'disponible';
  PERFORM set_config('test.hoy', m1::text, false);
  ASSERT get_my_pausa_oferta(tok2)->>'oferta_estado' = 'vencida';
  r := accept_my_pausa_oferta(tok2, m1, 36750); ASSERT NOT (r->>'ok')::boolean AND r->>'oferta_estado' = 'vencida', r::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a[7]) = 1;
  PERFORM set_config('test.email', '', false);

  -- Cambio de año y año bisiesto: el mes ofrecido es siempre el calendario siguiente de Buenos Aires.
  PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
  PERFORM set_config('test.hoy', '2026-12-30', false);
  r := admin_pausa_oferta_enlace(a[2]); ASSERT r->>'periodo_inicio' = '2027-01-01' AND r->>'periodo_fin' = '2027-01-31', r::text;
  PERFORM set_config('test.hoy', '2028-01-31', false);
  r2 := admin_pausa_oferta_enlace(a[2]); ASSERT r2->>'periodo_inicio' = '2028-02-01' AND r2->>'periodo_fin' = '2028-02-29' AND r2->>'token' <> r->>'token', r2::text;
  ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = a[2]) = 1;
  PERFORM set_config('test.hoy', '', false);

  -- Débito recurrente externo de Mercado Pago (mp_preapprovals): indicio sin baja verificada → revisión de Administración.
  DECLARE
    b uuid[] := ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 6));
    v uuid[] := ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 6));
    tk text; sb uuid;
  BEGIN
    INSERT INTO alumnos(id, nombre, apellido, estado, user_id, email)
      SELECT b[i], 'Alumno', 'Debito ' || i, 'activo', v[i], 'debito' || i || '@prueba.invalid' FROM generate_series(1, 6) i;
    INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, metodo_pago, mp_status, origen_registro, precio_base, precio_final)
      SELECT b[i], pg, 'activa', m0, f0, 'mercadopago', 'approved', 'automatico', 80000, 80000 FROM generate_series(1, 6) i;
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);

    -- b1: recurrencia confirmada y vinculada antes del enlace: no se genera (auto_cobro_activo no la refleja).
    INSERT INTO mp_preapprovals(preapproval_id, alumno_id, plan_id, estado, origen_alumno) VALUES ('pre-b1', b[1], pg, 'confirmado', 'confirmado_admin');
    ASSERT (SELECT NOT COALESCE(bool_or(auto_cobro_activo), false) FROM suscripciones WHERE alumno_id = b[1]);
    r := admin_pausa_oferta_enlace(b[1]);
    ASSERT NOT (r->>'ok')::boolean AND r->>'oferta_estado' = 'bloqueada' AND r->>'bloqueo' = 'debito_externo' AND NOT (r ? 'token'), r::text;
    ASSERT (SELECT count(*) FROM private.pausa_ofertas WHERE alumno_id = b[1]) = 0;

    -- b3: recurrencia no vinculada a ningún alumno (aunque el correo coincida) y b4: vinculada pero ignorada → no bloquean.
    INSERT INTO mp_preapprovals(preapproval_id, alumno_id, payer_email, estado) VALUES ('pre-b3', NULL, 'debito3@prueba.invalid', 'detectado');
    INSERT INTO mp_preapprovals(preapproval_id, alumno_id, estado) VALUES ('pre-b4', b[4], 'ignorado');
    r := admin_pausa_oferta_enlace(b[3]); ASSERT (r->>'ok')::boolean AND r->>'oferta_estado' = 'disponible', r::text;
    r := admin_pausa_oferta_enlace(b[4]); ASSERT (r->>'ok')::boolean AND r->>'oferta_estado' = 'disponible', r::text;
    PERFORM set_config('test.uid', v[4]::text, false); PERFORM set_config('test.admin', '0', false);
    r := accept_my_pausa_oferta(r->>'token', m1, 36750); ASSERT (r->>'ok')::boolean AND (r->>'creada')::boolean, r::text;
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = b[4] AND plan_id = pp) = 1;

    -- b2: recurrencia detectada y vinculada después del enlace: ni leer como disponible ni aceptar; nada se crea.
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
    tk := admin_pausa_oferta_enlace(b[2])->>'token'; ASSERT tk IS NOT NULL;
    INSERT INTO mp_preapprovals(preapproval_id, alumno_id, estado, origen_alumno) VALUES ('pre-b2', b[2], 'detectado', 'sugerido_sync');
    ASSERT admin_pausa_oferta_enlace(b[2])->>'bloqueo' = 'debito_externo';
    PERFORM set_config('test.uid', v[2]::text, false); PERFORM set_config('test.admin', '0', false);
    r := get_my_pausa_oferta(tk); ASSERT r->>'oferta_estado' = 'bloqueada' AND r->>'bloqueo' = 'debito_externo', r::text;
    r := accept_my_pausa_oferta(tk, m1, 36750); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'debito_externo', r::text;
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = b[2]) = 1;
    ASSERT (SELECT accepted_at IS NULL AND suscripcion_id IS NULL FROM private.pausa_ofertas WHERE alumno_id = b[2]);
    -- Administración la revisa y la ignora: el mismo enlace vuelve a servir; aceptación = una sola cuota.
    UPDATE mp_preapprovals SET estado = 'ignorado' WHERE preapproval_id = 'pre-b2';
    ASSERT get_my_pausa_oferta(tk)->>'oferta_estado' = 'disponible';
    r := accept_my_pausa_oferta(tk, m1, 36750);
    ASSERT (r->>'ok')::boolean AND (r->>'creada')::boolean AND r->>'oferta_estado' = 'pendiente_pago', r::text;
    sb := (r->>'suscripcion_id')::uuid;
    -- Reintento con un indicio que reaparece: bloqueado, sin otra cuota y sin tocar la existente.
    UPDATE mp_preapprovals SET estado = 'confirmado' WHERE preapproval_id = 'pre-b2';
    r := accept_my_pausa_oferta(tk, m1, 36750); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'debito_externo', r::text;
    ASSERT get_my_pausa_oferta(tk)->>'bloqueo' = 'debito_externo';
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = b[2] AND plan_id = pp) = 1;
    ASSERT (SELECT estado = 'pendiente' AND cancelada_at IS NULL AND precio_final = 36750 FROM suscripciones WHERE id = sb);
    -- Resuelto: el reintento recupera la misma cuota.
    UPDATE mp_preapprovals SET estado = 'ignorado' WHERE preapproval_id = 'pre-b2';
    r := accept_my_pausa_oferta(tk, m1, 36750);
    ASSERT (r->>'ok')::boolean AND NOT (r->>'creada')::boolean AND (r->>'suscripcion_id')::uuid = sb, r::text;
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = b[2] AND plan_id = pp) = 1;
    -- Ya pagada: se informa pagada sin cobrar, aunque reaparezca el indicio.
    UPDATE suscripciones SET estado = 'activa', metodo_pago = 'mercadopago', mp_status = 'approved' WHERE id = sb;
    UPDATE mp_preapprovals SET estado = 'confirmado' WHERE preapproval_id = 'pre-b2';
    ASSERT accept_my_pausa_oferta(tk, m1, 36750)->>'oferta_estado' = 'pagada';
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = b[2]) = 2;

    -- b5: preapproval activo en una suscripción (autorizado) bloquea; b6: dado de baja en Mercado Pago, no.
    UPDATE suscripciones SET mp_preapproval_id = 'pre-b5', mp_preapproval_status = 'Authorized' WHERE alumno_id = b[5];
    UPDATE suscripciones SET mp_preapproval_id = 'pre-b6', mp_preapproval_status = 'cancelled' WHERE alumno_id = b[6];
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
    ASSERT admin_pausa_oferta_enlace(b[5])->>'bloqueo' = 'debito_externo';
    r := admin_pausa_oferta_enlace(b[6]); ASSERT (r->>'ok')::boolean AND r->>'oferta_estado' = 'disponible', r::text;
    -- La programación manual de Administración no cambia.
    r := admin_programar_pausa_mensual(b[1], m1, 36750, false); ASSERT r->>'bloqueo' IS DISTINCT FROM 'debito_externo', r::text;
    ASSERT NOT has_function_privilege('authenticated', 'public._pausa_oferta_estado(uuid,date)', 'EXECUTE');
  END;

  -- Preparación de la prueba de concurrencia (dos sesiones reales, fuera de este bloque).
  PERFORM admin_pausa_oferta_enlace('00000000-0000-4000-8000-0000000000c1');
  RAISE NOTICE 'PAUSA_OFERTA_SQL_OK';
END $t$;
