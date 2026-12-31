-- Prueba sintética (sin datos personales): SOLO en una base local descartable. Debe imprimir PAUSA_OFERTA_SQL_OK.
-- Uso: psql -v mirrors=sql/pending/pausa_programada_mensual.mirrors.sql -v mig=sql/pending/pausa_programada_mensual.sql -v mig2=sql/pending/pausa_oferta_individual.sql -v mig3=sql/pending/pausa_oferta_debito_externo.sql -v mig4=sql/pending/pausa_alternativa_baja.sql -v mig5=sql/pending/pausa_baja_reemplazo_al_acreditar.sql -f este_archivo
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
ALTER TABLE public.bajas_solicitudes ADD COLUMN efectiva_desde date, ADD COLUMN cobertura_hasta date, ADD COLUMN evitada_at timestamptz,
  ADD COLUMN evitada_motivo text, ADD COLUMN evitada_por_user_id uuid, ADD COLUMN updated_at timestamptz DEFAULT now();
CREATE TABLE public.tareas(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), origen text, entidad_id text, estado text DEFAULT 'pendiente', cerrada_at timestamptz, nota_cierre text);
-- Espejo mínimo de la cobertura paga (la real mira pagos e imputaciones).
CREATE FUNCTION public._baja_cobertura_hasta(p_alumno_id uuid, p_hoy date) RETURNS date LANGUAGE sql STABLE AS
$$ SELECT max(s.fecha_fin) FROM public.suscripciones s WHERE s.alumno_id = p_alumno_id AND s.cancelada_at IS NULL AND s.estado = 'activa' AND s.fecha_fin >= p_hoy $$;
\i :mig4
-- Espejos mínimos de la evidencia de pago real (mismas reglas que is_subscription_paid y las imputaciones).
ALTER TABLE public.suscripciones ADD COLUMN chequeado_admin boolean DEFAULT false, ADD COLUMN mp_payment_id text;
CREATE TABLE public.mp_account_movements(suscripcion_id uuid, status text, direccion text DEFAULT 'ingreso', amount numeric);
CREATE TABLE public.pagos_imputaciones(obligacion_tipo text, obligacion_id uuid, monto numeric, anulado_at timestamptz);
CREATE FUNCTION public.obligacion_imputado(_tipo text, _id uuid) RETURNS numeric LANGUAGE sql STABLE AS
$$ SELECT COALESCE(sum(pi.monto), 0) FROM public.pagos_imputaciones pi WHERE pi.obligacion_tipo = _tipo AND pi.obligacion_id = _id AND pi.anulado_at IS NULL $$;
CREATE FUNCTION public.is_subscription_paid(_sub_id uuid, _metodo_pago text, _mp_status text, _origen_registro text, _chequeado_admin boolean, _mp_payment_id text) RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT (COALESCE(_mp_status, '') = 'approved' OR EXISTS (SELECT 1 FROM public.mp_account_movements mp WHERE mp.suscripcion_id = _sub_id AND mp.status = 'approved'))
     OR (COALESCE(_metodo_pago, 'pendiente') NOT IN ('pendiente', 'mercadopago')
         AND (COALESCE(_origen_registro, '') IN ('automatico', 'cargado_admin') OR COALESCE(_chequeado_admin, false) = true)) $$;
CREATE FUNCTION public.is_subscription_paid(_sub_id uuid) RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT public.is_subscription_paid(s.id, s.metodo_pago, s.mp_status, s.origen_registro, s.chequeado_admin, s.mp_payment_id) FROM public.suscripciones s WHERE s.id = _sub_id $$;
\i :mig5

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


  -- Pausa de un mes como alternativa a la baja de la escuela.
  DECLARE
    c uuid[] := ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 17));
    w uuid[] := ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 17));
    bj uuid; bj2 uuid; tk text; tk2 text; sc uuid; snap text;
    sc4 uuid; bj4 uuid; sc13 uuid; bj13 uuid; sc14 uuid; bj14 uuid; sc15 uuid; bj15 uuid; sc16 uuid; bj16 uuid; sc17 uuid; tk13 text;
  BEGIN
    INSERT INTO alumnos(id, nombre, apellido, estado, user_id, email)
      SELECT c[i], 'Alumno', 'Baja ' || i, 'activo', w[i], 'baja' || i || '@prueba.invalid' FROM generate_series(1, 17) i;
    INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, metodo_pago, mp_status, origen_registro, precio_base, precio_final)
      SELECT c[i], pg, 'activa', m0, f0, 'mercadopago', 'approved', 'automatico', 80000, CASE WHEN i = 9 THEN 0 ELSE 80000 END FROM generate_series(1, 17) i;

    -- Permisos: las funciones del alumno solo para sesiones; las internas y la de Administración no se abren.
    ASSERT NOT has_function_privilege('anon', 'public.get_my_pausa_alternativa_baja(uuid)', 'EXECUTE');
    ASSERT NOT has_function_privilege('anon', 'public.accept_my_pausa_alternativa_baja(uuid,date,numeric,uuid,boolean)', 'EXECUTE');
    ASSERT NOT has_function_privilege('anon', 'public.accept_my_pausa_oferta_baja(text,date,numeric,uuid,boolean)', 'EXECUTE');
    ASSERT NOT has_function_privilege('anon', 'public.admin_pausa_oferta_baja_enlace(uuid)', 'EXECUTE');
    ASSERT has_function_privilege('authenticated', 'public.accept_my_pausa_alternativa_baja(uuid,date,numeric,uuid,boolean)', 'EXECUTE');
    ASSERT NOT has_function_privilege('authenticated', 'public._pausa_oferta_aceptar(uuid,date,numeric,uuid,boolean)', 'EXECUTE');
    ASSERT NOT has_function_privilege('authenticated', 'public._pausa_oferta_estado(uuid,date,uuid)', 'EXECUTE');
    ASSERT NOT has_function_privilege('authenticated', 'public._pausa_oferta_estado(uuid,date)', 'EXECUTE');
    ASSERT NOT has_function_privilege('authenticated', 'public._pausa_alternativa_contexto(uuid)', 'EXECUTE');

    -- c1: sin baja. Abrir la alternativa solo lee; otra cuenta, un admin o nadie no ven ni aceptan nada.
    PERFORM set_config('test.uid', w[1]::text, false); PERFORM set_config('test.admin', '0', false);
    SELECT md5(string_agg(x::text, '|' ORDER BY x::text)) INTO snap FROM (SELECT q FROM suscripciones q WHERE q.alumno_id = ANY(c)) x;
    r := get_my_pausa_alternativa_baja(c[1]);
    ASSERT (r->>'ok')::boolean AND r->>'oferta_estado' = 'disponible' AND (r->>'periodo_inicio')::date = m1 AND (r->>'precio')::numeric = 36750
       AND NOT (r ? 'reemplaza_baja') AND NOT (r ? '_plan_id'), r::text;
    ASSERT get_my_pausa_alternativa_baja(c[2])->>'oferta_estado' = 'no_disponible';
    r := accept_my_pausa_alternativa_baja(c[2], m1, 36750, NULL, true); ASSERT NOT (r->>'ok')::boolean AND r->>'oferta_estado' = 'no_disponible', r::text;
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
    r := accept_my_pausa_alternativa_baja(c[1], m1, 36750, NULL, true); ASSERT NOT (r->>'ok')::boolean, r::text;
    PERFORM set_config('test.uid', '', false); PERFORM set_config('test.admin', '0', false);
    BEGIN PERFORM get_my_pausa_alternativa_baja(c[1]); RAISE EXCEPTION 'debía rechazar'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN PERFORM accept_my_pausa_alternativa_baja(c[1], m1, 36750, NULL, true); RAISE EXCEPTION 'debía rechazar'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    ASSERT (SELECT count(*) FROM private.pausa_ofertas WHERE alumno_id = ANY(c)) = 0;
    ASSERT snap = (SELECT md5(string_agg(x::text, '|' ORDER BY x::text)) FROM (SELECT q FROM suscripciones q WHERE q.alumno_id = ANY(c)) x);
    -- Acepta sin haber pedido la baja: una cuota, ninguna baja registrada; importe o mes cambiado no dejan rastro.
    PERFORM set_config('test.uid', w[1]::text, false);
    r := accept_my_pausa_alternativa_baja(c[1], m1, 30000, NULL, false); ASSERT r->>'bloqueo' = 'precio_cambio', r::text;
    r := accept_my_pausa_alternativa_baja(c[1], m0, 36750, NULL, false); ASSERT r->>'bloqueo' = 'periodo_cambio', r::text;
    ASSERT (SELECT count(*) FROM private.pausa_ofertas WHERE alumno_id = c[1]) = 0 AND (SELECT count(*) FROM suscripciones WHERE alumno_id = c[1]) = 1;
    r := accept_my_pausa_alternativa_baja(c[1], m1, 36750, NULL, false);
    ASSERT (r->>'ok')::boolean AND (r->>'creada')::boolean AND r->>'oferta_estado' = 'pendiente_pago' AND NOT (r->>'baja_reemplazada')::boolean, r::text;
    sc := (r->>'suscripcion_id')::uuid;
    ASSERT (SELECT estado = 'pendiente' AND metodo_pago = 'pendiente' AND NOT auto_renovacion AND NOT COALESCE(auto_cobro_activo, false)
              AND fecha_inicio = m1 AND fecha_fin = f1 AND precio_final = 36750 FROM suscripciones WHERE id = sc);
    ASSERT (SELECT count(*) FROM bajas_solicitudes WHERE alumno_id = c[1]) = 0;
    ASSERT (SELECT estado = 'activa' AND cancelada_at IS NULL AND fecha_fin = f0 FROM suscripciones WHERE alumno_id = c[1] AND plan_id = pg);
    ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = c[1]);
    r2 := accept_my_pausa_alternativa_baja(c[1], m1, 36750, NULL, false);   -- abandono y reintento
    ASSERT (r2->>'ok')::boolean AND NOT (r2->>'creada')::boolean AND (r2->>'suscripcion_id')::uuid = sc, r2::text;
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = c[1] AND plan_id = pp) = 1 AND (SELECT count(*) FROM private.pausa_ofertas WHERE alumno_id = c[1]) = 1;

    -- c2: solicitud en revisión. La alternativa se ve; sin consentimiento o para otra solicitud no cambia nada.
    INSERT INTO bajas_solicitudes(alumno_id, estado) VALUES (c[2], 'solicitada') RETURNING id INTO bj;
    INSERT INTO tareas(origen, entidad_id) VALUES ('baja_solicitada', bj::text);
    PERFORM set_config('test.uid', w[2]::text, false);
    r := get_my_pausa_alternativa_baja(c[2]);
    ASSERT r->>'oferta_estado' = 'disponible' AND (r->>'reemplaza_baja')::boolean AND (r->>'baja_solicitud_id')::uuid = bj, r::text;
    r := accept_my_pausa_alternativa_baja(c[2], m1, 36750, bj, false); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'consentimiento', r::text;
    r := accept_my_pausa_alternativa_baja(c[2], m1, 36750, NULL, true); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'baja_cambio', r::text;
    r := accept_my_pausa_alternativa_baja(c[2], m1, 36750, gen_random_uuid(), true); ASSERT r->>'bloqueo' = 'baja_cambio', r::text;
    r := accept_my_pausa_alternativa_baja(c[2], m1, 1, bj, true); ASSERT r->>'bloqueo' = 'precio_cambio', r::text;
    ASSERT (SELECT estado = 'solicitada' AND evitada_at IS NULL FROM bajas_solicitudes WHERE id = bj);
    ASSERT (SELECT estado = 'pendiente' FROM tareas WHERE entidad_id = bj::text);
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = c[2]) = 1 AND (SELECT count(*) FROM private.pausa_ofertas WHERE alumno_id = c[2]) = 0;
    -- Con consentimiento: se registra y queda UNA cuota pagable; la baja sigue vigente hasta que el pago se acredite.
    r := accept_my_pausa_alternativa_baja(c[2], m1, 36750, bj, true);
    ASSERT (r->>'ok')::boolean AND (r->>'creada')::boolean AND NOT (r->>'baja_reemplazada')::boolean AND (r->>'baja_pendiente_pago')::boolean
       AND r->>'oferta_estado' = 'pendiente_pago', r::text;
    sc := (r->>'suscripcion_id')::uuid;
    ASSERT (SELECT estado = 'solicitada' AND evitada_at IS NULL AND evitada_motivo IS NULL FROM bajas_solicitudes WHERE id = bj);
    ASSERT (SELECT estado = 'pendiente' AND cerrada_at IS NULL FROM tareas WHERE entidad_id = bj::text);
    ASSERT (SELECT count(*) FROM audit_log WHERE action = 'baja_reemplazada_por_pausa' AND entity_id = c[2]::text) = 0;
    ASSERT (SELECT count(*) FROM audit_log WHERE action = 'pausa_baja_consentimiento' AND entity_id = c[2]::text AND details->>'solicitud_id' = bj::text) = 1;
    ASSERT (SELECT NOT auto_renovacion AND estado = 'pendiente' FROM suscripciones WHERE id = sc);
    ASSERT (SELECT estado = 'activa' AND cancelada_at IS NULL FROM suscripciones WHERE alumno_id = c[2] AND plan_id = pg);
    r := get_my_pausa_alternativa_baja(c[2]);
    ASSERT r->>'oferta_estado' = 'pendiente_pago' AND (r->>'reemplaza_baja')::boolean AND (r->>'baja_pendiente_pago')::boolean, r::text;
    -- Abandono y reintento: sin consentimiento nada; con consentimiento, la misma cuota y la baja igual.
    r2 := accept_my_pausa_alternativa_baja(c[2], m1, 36750, NULL, false); ASSERT NOT (r2->>'ok')::boolean AND r2->>'bloqueo' = 'baja_cambio', r2::text;
    r2 := accept_my_pausa_alternativa_baja(c[2], m1, 36750, bj, false); ASSERT r2->>'bloqueo' = 'consentimiento', r2::text;
    r2 := accept_my_pausa_alternativa_baja(c[2], m1, 36750, bj, true);
    ASSERT (r2->>'ok')::boolean AND NOT (r2->>'creada')::boolean AND (r2->>'suscripcion_id')::uuid = sc, r2::text;
    ASSERT (SELECT count(*) FROM audit_log WHERE action = 'pausa_baja_consentimiento' AND entity_id = c[2]::text) = 1;
    -- Mercado Pago: en proceso y rechazado (como los deja el aviso real). La baja no cambia.
    PERFORM set_config('test.uid', '', false);
    UPDATE suscripciones SET estado = 'pendiente', mp_payment_id = 'mp-c2-1', mp_status = 'in_process', metodo_pago = 'mercadopago', origen_registro = 'automatico' WHERE id = sc;
    ASSERT (SELECT estado = 'solicitada' FROM bajas_solicitudes WHERE id = bj);
    UPDATE suscripciones SET estado = 'cancelada', mp_status = 'rejected' WHERE id = sc;
    ASSERT (SELECT estado = 'solicitada' AND evitada_at IS NULL FROM bajas_solicitudes WHERE id = bj) AND (SELECT estado = 'activo' FROM alumnos WHERE id = c[2]);
    -- Reintento tras el rechazo: se reabre ESA cuota (una sola referencia pagable), sin tocar la baja.
    PERFORM set_config('test.uid', w[2]::text, false);
    ASSERT get_my_pausa_alternativa_baja(c[2])->>'oferta_estado' = 'disponible';
    r2 := accept_my_pausa_alternativa_baja(c[2], m1, 36750, bj, true);
    ASSERT (r2->>'ok')::boolean AND NOT (r2->>'creada')::boolean AND (r2->>'suscripcion_id')::uuid = sc, r2::text;
    ASSERT (SELECT estado = 'pendiente' AND metodo_pago = 'pendiente' AND mp_status IS NULL AND notas LIKE '%PAUSA_OFERTA:%' FROM suscripciones WHERE id = sc);
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = c[2] AND plan_id = pp) = 1;
    ASSERT (SELECT estado = 'solicitada' FROM bajas_solicitudes WHERE id = bj);
    -- Aprobado: recién acá, una vez y en la misma operación, la baja queda reemplazada (tarea y auditoría).
    PERFORM set_config('test.uid', '', false);
    UPDATE suscripciones SET estado = 'activa', mp_payment_id = 'mp-c2-2', mp_status = 'approved', metodo_pago = 'mercadopago', origen_registro = 'automatico' WHERE id = sc;
    ASSERT (SELECT estado = 'evitada' AND evitada_at IS NOT NULL AND evitada_por_user_id = w[2] AND evitada_motivo LIKE 'Reemplazada por la pausa de %paga%' FROM bajas_solicitudes WHERE id = bj);
    ASSERT (SELECT estado = 'hecha' AND cerrada_at IS NOT NULL FROM tareas WHERE entidad_id = bj::text);
    ASSERT (SELECT count(*) FROM audit_log WHERE action = 'baja_reemplazada_por_pausa' AND entity_id = c[2]::text
              AND details->>'solicitud_id' = bj::text AND details->>'suscripcion_id' = sc::text AND (details->>'pago_acreditado')::boolean
              AND details->>'origen' = 'pago') = 1;
    -- Aviso duplicado de Mercado Pago y ediciones posteriores: nada se repite.
    UPDATE suscripciones SET estado = 'activa', mp_payment_id = 'mp-c2-2', mp_status = 'approved', metodo_pago = 'mercadopago', origen_registro = 'automatico' WHERE id = sc;
    UPDATE suscripciones SET updated_at = now() WHERE id = sc;
    ASSERT (SELECT count(*) FROM audit_log WHERE action = 'baja_reemplazada_por_pausa' AND entity_id = c[2]::text) = 1;
    ASSERT (SELECT count(*) FROM bajas_solicitudes WHERE alumno_id = c[2]) = 1;
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = c[2] AND plan_id = pp) = 1;
    -- El mes en curso sigue intacto y la pausa todavía no produce efectos.
    ASSERT (SELECT estado = 'activa' AND cancelada_at IS NULL AND fecha_fin = f0 FROM suscripciones WHERE alumno_id = c[2] AND plan_id = pg);
    ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = c[2]);
    PERFORM set_config('test.uid', w[2]::text, false);
    r2 := accept_my_pausa_alternativa_baja(c[2], m1, 36750, NULL, false);   -- ya paga: no se cobra de nuevo
    ASSERT (r2->>'ok')::boolean AND NOT (r2->>'creada')::boolean AND r2->>'oferta_estado' = 'pagada', r2::text;

    -- c3: enlace desde la fila de la solicitud (Administración). Generarlo y abrirlo no cambia la baja.
    INSERT INTO bajas_solicitudes(alumno_id, estado) VALUES (c[3], 'solicitada') RETURNING id INTO bj;
    PERFORM set_config('test.uid', w[3]::text, false);
    BEGIN PERFORM admin_pausa_oferta_baja_enlace(bj); RAISE EXCEPTION 'debía rechazar'; EXCEPTION WHEN raise_exception THEN
      IF SQLERRM <> 'No autorizado' THEN RAISE; END IF; END;
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
    ASSERT admin_pausa_oferta_enlace(c[3])->>'bloqueo' = 'baja';                                   -- el enlace general sigue bloqueado
    ASSERT admin_programar_pausa_mensual(c[3], m1, 36750, false)->>'bloqueo' = 'baja';            -- y Programar pausa también
    r := admin_pausa_oferta_baja_enlace(bj);
    ASSERT (r->>'ok')::boolean AND length(r->>'token') = 64 AND (r->>'reemplaza_baja')::boolean AND r->>'baja_estado' = 'solicitada' AND NOT (r ? '_plan_id'), r::text;
    tk := r->>'token';
    ASSERT admin_pausa_oferta_baja_enlace(bj)->>'token' = tk;
    ASSERT (SELECT estado = 'solicitada' AND evitada_at IS NULL FROM bajas_solicitudes WHERE id = bj);
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = c[3]) = 1;
    -- Otra cuenta con el enlace: nada. El destinatario lo abre: solo lectura, con el aviso de reemplazo.
    PERFORM set_config('test.uid', w[4]::text, false); PERFORM set_config('test.admin', '0', false);
    ASSERT get_my_pausa_oferta(tk)->>'oferta_estado' = 'no_disponible';
    ASSERT accept_my_pausa_oferta_baja(tk, m1, 36750, bj, true)->>'oferta_estado' = 'no_disponible';
    PERFORM set_config('test.uid', w[3]::text, false);
    r := get_my_pausa_oferta(tk);
    ASSERT r->>'oferta_estado' = 'disponible' AND (r->>'reemplaza_baja')::boolean AND (r->>'baja_solicitud_id')::uuid = bj, r::text;
    -- La aceptación sin reemplazo (firma anterior) o sin consentimiento no sustituye la baja.
    r := accept_my_pausa_oferta(tk, m1, 36750); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'consentimiento', r::text;
    r := accept_my_pausa_oferta_baja(tk, m1, 36750, bj, NULL); ASSERT r->>'bloqueo' = 'consentimiento', r::text;
    ASSERT (SELECT estado = 'solicitada' FROM bajas_solicitudes WHERE id = bj) AND (SELECT count(*) FROM suscripciones WHERE alumno_id = c[3]) = 1;
    r := accept_my_pausa_oferta_baja(tk, m1, 36750, bj, true);
    ASSERT (r->>'ok')::boolean AND (r->>'creada')::boolean AND NOT (r->>'baja_reemplazada')::boolean AND (r->>'baja_pendiente_pago')::boolean, r::text;
    sc := (r->>'suscripcion_id')::uuid;
    ASSERT (SELECT estado = 'solicitada' AND evitada_at IS NULL FROM bajas_solicitudes WHERE id = bj);
    r2 := accept_my_pausa_oferta_baja(tk, m1, 36750, bj, true);   -- reintento desde el mismo enlace
    ASSERT (r2->>'ok')::boolean AND NOT (r2->>'creada')::boolean AND (r2->>'suscripcion_id')::uuid = sc, r2::text;
    ASSERT accept_my_pausa_oferta(tk, m1, 36750)->>'bloqueo' = 'consentimiento';
    r := get_my_pausa_oferta(tk);
    ASSERT r->>'oferta_estado' = 'pendiente_pago' AND (r->>'reemplaza_baja')::boolean AND (r->>'baja_pendiente_pago')::boolean, r::text;
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = c[3] AND plan_id = pp) = 1;
    -- Administración: el mismo enlace sigue sirviendo y ve que la baja espera el pago; Programar pausa sigue bloqueado.
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
    r := admin_pausa_oferta_baja_enlace(bj);
    ASSERT (r->>'ok')::boolean AND r->>'token' = tk AND (r->>'baja_pendiente_pago')::boolean, r::text;
    ASSERT admin_pausa_ofertas_baja_estado(ARRAY[bj])->0->>'estado' = 'pendiente_pago';
    ASSERT NOT (admin_programar_pausa_mensual(c[3], m1, 36750, false)->>'ok')::boolean;
    -- Pago informado (en verificación): la baja sigue vigente.
    PERFORM set_config('test.uid', '', false); PERFORM set_config('test.admin', '0', false);
    UPDATE suscripciones SET estado = 'pendiente_verificacion', metodo_pago = 'transferencia', origen_registro = 'informado_alumno' WHERE id = sc;
    ASSERT (SELECT estado = 'solicitada' AND evitada_at IS NULL FROM bajas_solicitudes WHERE id = bj);
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
    ASSERT admin_pausa_ofertas_baja_estado(ARRAY[bj])->0->>'estado' = 'en_verificacion';
    ASSERT admin_pausa_oferta_baja_enlace(bj)->>'bloqueo' = 'pausa_en_verificacion';
    PERFORM set_config('test.uid', w[3]::text, false); PERFORM set_config('test.admin', '0', false);
    r := get_my_pausa_oferta(tk); ASSERT r->>'oferta_estado' = 'en_verificacion' AND (r->>'baja_pendiente_pago')::boolean, r::text;
    r := accept_my_pausa_oferta_baja(tk, m1, 36750, bj, true); ASSERT (r->>'ok')::boolean AND r->>'oferta_estado' = 'en_verificacion', r::text;
    -- Administración rechaza el comprobante (como lo deja la acción real): baja igual; el reintento reabre la misma cuota.
    PERFORM set_config('test.uid', '', false);
    UPDATE suscripciones SET estado = 'vencida', chequeado_admin = false, metodo_pago = 'pendiente', mp_status = NULL, notas = '[Pago rechazado]' WHERE id = sc;
    ASSERT (SELECT estado = 'solicitada' FROM bajas_solicitudes WHERE id = bj);
    PERFORM set_config('test.uid', w[3]::text, false);
    ASSERT get_my_pausa_oferta(tk)->>'oferta_estado' = 'disponible';
    r := accept_my_pausa_oferta_baja(tk, m1, 36750, bj, true);
    ASSERT (r->>'ok')::boolean AND NOT (r->>'creada')::boolean AND (r->>'suscripcion_id')::uuid = sc, r::text;
    ASSERT (SELECT estado = 'pendiente' AND notas LIKE '%PAUSA_OFERTA:%' FROM suscripciones WHERE id = sc);
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = c[3] AND plan_id = pp) = 1;
    -- Pago manual informado y confirmado por Administración: recién ahí se reemplaza la baja, una sola vez.
    PERFORM set_config('test.uid', '', false);
    UPDATE suscripciones SET estado = 'pendiente_verificacion', metodo_pago = 'transferencia', origen_registro = 'informado_alumno' WHERE id = sc;
    ASSERT (SELECT estado = 'solicitada' FROM bajas_solicitudes WHERE id = bj);
    UPDATE suscripciones SET estado = 'activa', mp_status = 'manual', chequeado_admin = true WHERE id = sc;
    ASSERT (SELECT estado = 'evitada' AND evitada_por_user_id = w[3] FROM bajas_solicitudes WHERE id = bj);
    UPDATE suscripciones SET updated_at = now() WHERE id = sc;
    ASSERT (SELECT count(*) FROM audit_log WHERE action = 'baja_reemplazada_por_pausa' AND entity_id = c[3]::text) = 1;
    PERFORM set_config('test.uid', w[3]::text, false);
    r := get_my_pausa_oferta(tk);
    ASSERT r->>'oferta_estado' = 'pagada' AND (r->>'baja_reemplazada')::boolean AND NOT (r ? 'reemplaza_baja'), r::text;
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
    ASSERT admin_pausa_ofertas_baja_estado(ARRAY[bj])->0->>'estado' = 'reemplazada';

    -- c4: la baja cambia después del enlace (Administración la aprueba y queda programada): esa autorización ya no vale.
    INSERT INTO bajas_solicitudes(alumno_id, estado) VALUES (c[4], 'solicitada') RETURNING id INTO bj;
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
    tk := admin_pausa_oferta_baja_enlace(bj)->>'token';
    UPDATE bajas_solicitudes SET estado = 'programada', cobertura_hasta = f0, efectiva_desde = m1 WHERE id = bj;
    PERFORM set_config('test.uid', w[4]::text, false); PERFORM set_config('test.admin', '0', false);
    r := get_my_pausa_oferta(tk); ASSERT r->>'oferta_estado' = 'bloqueada' AND r->>'bloqueo' = 'baja_cambio', r::text;
    r := accept_my_pausa_oferta_baja(tk, m1, 36750, bj, true); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'baja_cambio', r::text;
    ASSERT get_my_pausa_alternativa_baja(c[4])->>'oferta_estado' = 'no_disponible';   -- con baja aprobada no hay autoservicio
    ASSERT (SELECT estado = 'programada' FROM bajas_solicitudes WHERE id = bj) AND (SELECT count(*) FROM suscripciones WHERE alumno_id = c[4]) = 1;
    -- Programada con cobertura hasta fin de mes y efectiva el primer día de la pausa: enlace nuevo, y solo ese vale.
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
    r := admin_pausa_oferta_baja_enlace(bj);
    ASSERT (r->>'ok')::boolean AND r->>'baja_estado' = 'programada' AND r->>'token' <> tk, r::text;
    tk2 := r->>'token';
    PERFORM set_config('test.uid', w[4]::text, false); PERFORM set_config('test.admin', '0', false);
    ASSERT get_my_pausa_oferta(tk)->>'oferta_estado' = 'no_disponible';
    r := accept_my_pausa_oferta_baja(tk2, m1, 36750, bj, true);
    ASSERT (r->>'ok')::boolean AND (r->>'creada')::boolean AND NOT (r->>'baja_reemplazada')::boolean AND (r->>'baja_pendiente_pago')::boolean, r::text;
    sc4 := (r->>'suscripcion_id')::uuid; bj4 := bj;
    -- Con baja programada también queda una sola cuota pagable, y la baja sigue programada.
    ASSERT (SELECT estado = 'programada' AND efectiva_desde = m1 AND evitada_at IS NULL FROM bajas_solicitudes WHERE id = bj);
    ASSERT (accept_my_pausa_oferta_baja(tk2, m1, 36750, bj, true)->>'suscripcion_id')::uuid = sc4;
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = c[4] AND plan_id = pp) = 1;
    ASSERT (SELECT NOT auto_renovacion FROM suscripciones WHERE id = sc4);
    -- Pago parcial: no reemplaza la baja.
    INSERT INTO pagos_imputaciones(obligacion_tipo, obligacion_id, monto) VALUES ('suscripcion', sc4, 10000);
    UPDATE suscripciones SET estado = 'activa' WHERE id = sc4;   -- activada a mano, sin pago total
    ASSERT (SELECT estado = 'programada' FROM bajas_solicitudes WHERE id = bj);
    ASSERT (SELECT count(*) FROM audit_log WHERE action = 'baja_reemplazada_por_pausa' AND entity_id = c[4]::text) = 0;
    ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = c[4]);

    -- c5: programada de otro mes (efectiva más adelante) y c6: programada sin cobertura hasta fin de mes → no se ofrece.
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
    UPDATE suscripciones SET fecha_fin = f1 WHERE alumno_id = c[5];
    INSERT INTO bajas_solicitudes(alumno_id, estado, cobertura_hasta, efectiva_desde) VALUES (c[5], 'programada', f1, m2) RETURNING id INTO bj;
    r := admin_pausa_oferta_baja_enlace(bj); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'baja_no_elegible' AND NOT (r ? 'token'), r::text;
    INSERT INTO bajas_solicitudes(alumno_id, estado, cobertura_hasta, efectiva_desde) VALUES (c[6], 'programada', f0, m1) RETURNING id INTO bj;
    UPDATE suscripciones SET estado = 'finalizada' WHERE alumno_id = c[6];
    r := admin_pausa_oferta_baja_enlace(bj); ASSERT r->>'bloqueo' = 'baja_no_elegible', r::text;
    -- Baja ya cerrada o efectiva: tampoco.
    INSERT INTO bajas_solicitudes(alumno_id, estado) VALUES (c[6], 'confirmada') RETURNING id INTO bj2;
    ASSERT admin_pausa_oferta_baja_enlace(bj2)->>'bloqueo' = 'baja_no_elegible';
    ASSERT (SELECT count(*) FROM private.pausa_ofertas WHERE alumno_id IN (c[5], c[6])) = 0;

    -- c7: el alumno cancela su solicitud después del enlace; el enlace muere y la baja no se toca.
    INSERT INTO bajas_solicitudes(alumno_id, estado) VALUES (c[7], 'solicitada') RETURNING id INTO bj;
    tk := admin_pausa_oferta_baja_enlace(bj)->>'token';
    UPDATE bajas_solicitudes SET estado = 'cancelada_por_alumno' WHERE id = bj;
    PERFORM set_config('test.uid', w[7]::text, false); PERFORM set_config('test.admin', '0', false);
    ASSERT accept_my_pausa_oferta_baja(tk, m1, 36750, bj, true)->>'bloqueo' = 'baja_cambio';
    ASSERT (SELECT estado = 'cancelada_por_alumno' FROM bajas_solicitudes WHERE id = bj) AND (SELECT count(*) FROM suscripciones WHERE alumno_id = c[7]) = 1;
    -- El enlace general posterior no reutiliza la autorización caducada.
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
    r := admin_pausa_oferta_enlace(c[7]); ASSERT (r->>'ok')::boolean AND r->>'token' <> tk, r::text;

    -- c8: bloqueos que protegen al alumno también con baja: débito de MP (interno y externo), otra cuota, tope, inactivo.
    INSERT INTO bajas_solicitudes(alumno_id, estado) VALUES (c[8], 'solicitada') RETURNING id INTO bj;
    INSERT INTO mp_preapprovals(preapproval_id, alumno_id, estado) VALUES ('pre-c8', c[8], 'confirmado');
    ASSERT admin_pausa_oferta_baja_enlace(bj)->>'bloqueo' = 'debito_externo';
    PERFORM set_config('test.uid', w[8]::text, false); PERFORM set_config('test.admin', '0', false);
    ASSERT get_my_pausa_alternativa_baja(c[8])->>'bloqueo' = 'debito_externo';
    r := accept_my_pausa_alternativa_baja(c[8], m1, 36750, bj, true); ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'debito_externo', r::text;
    UPDATE mp_preapprovals SET estado = 'ignorado' WHERE preapproval_id = 'pre-c8';
    UPDATE suscripciones SET auto_cobro_activo = true WHERE alumno_id = c[8];
    r := accept_my_pausa_alternativa_baja(c[8], m1, 36750, bj, true); ASSERT r->>'bloqueo' = 'cobro_automatico', r::text;
    UPDATE suscripciones SET auto_cobro_activo = false WHERE alumno_id = c[8];
    INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, metodo_pago, origen_registro, precio_base, precio_final)
      VALUES (c[8], pg, 'pendiente', m1, f1, 'pendiente', 'renovacion_pendiente', 80000, 80000);
    r := accept_my_pausa_alternativa_baja(c[8], m1, 36750, bj, true); ASSERT r->>'bloqueo' = 'cuota_existente' AND NOT (r ? 'detalle'), r::text;
    ASSERT (SELECT estado = 'solicitada' AND evitada_at IS NULL FROM bajas_solicitudes WHERE id = bj);
    ASSERT (SELECT count(*) FROM private.pausa_ofertas WHERE alumno_id = c[8]) = 0;
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = c[8] AND plan_id = pp) = 0;

    -- c9: plan bonificado: la alternativa no se ofrece sola (va por invitación). c10: sin plan de escuela vigente.
    PERFORM set_config('test.uid', w[9]::text, false);
    ASSERT get_my_pausa_alternativa_baja(c[9])->>'oferta_estado' = 'no_disponible';
    r := accept_my_pausa_alternativa_baja(c[9], m1, 36750, NULL, true); ASSERT NOT (r->>'ok')::boolean AND r->>'oferta_estado' = 'no_disponible', r::text;
    UPDATE suscripciones SET estado = 'finalizada' WHERE alumno_id = c[10];
    PERFORM set_config('test.uid', w[10]::text, false);
    ASSERT get_my_pausa_alternativa_baja(c[10])->>'oferta_estado' = 'no_disponible';
    ASSERT (SELECT count(*) FROM private.pausa_ofertas WHERE alumno_id IN (c[9], c[10])) = 0;

    -- c11: fallo al crear la cuota (conflicto de un trigger): la baja queda intacta, sin cuota ni oferta.
    INSERT INTO bajas_solicitudes(alumno_id, estado) VALUES (c[11], 'solicitada') RETURNING id INTO bj;
    INSERT INTO tareas(origen, entidad_id) VALUES ('baja_solicitada', bj::text);
    CREATE FUNCTION public._t_falla() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN
      IF NEW.notas LIKE 'PAUSA_PROGRAMADA%' AND current_setting('test.falla', true) = '1' THEN RAISE EXCEPTION 'fallo simulado'; END IF; RETURN NEW; END $f$;
    CREATE TRIGGER zz_falla BEFORE INSERT ON public.suscripciones FOR EACH ROW EXECUTE FUNCTION _t_falla();
    PERFORM set_config('test.falla', '1', false); PERFORM set_config('test.uid', w[11]::text, false);
    r := accept_my_pausa_alternativa_baja(c[11], m1, 36750, bj, true);
    ASSERT NOT (r->>'ok')::boolean AND r->>'bloqueo' = 'conflicto', r::text;
    ASSERT (SELECT estado = 'solicitada' AND evitada_at IS NULL AND evitada_motivo IS NULL FROM bajas_solicitudes WHERE id = bj);
    ASSERT (SELECT estado = 'pendiente' AND cerrada_at IS NULL FROM tareas WHERE entidad_id = bj::text);
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = c[11]) = 1 AND (SELECT count(*) FROM private.pausa_ofertas WHERE alumno_id = c[11]) = 0;
    ASSERT (SELECT count(*) FROM audit_log WHERE action = 'baja_reemplazada_por_pausa' AND entity_id = c[11]::text) = 0;
    PERFORM set_config('test.falla', '0', false);
    -- Vencimiento: empezado el mes, ni alternativa ni reemplazo.
    PERFORM set_config('test.hoy', m1::text, false);
    r := accept_my_pausa_alternativa_baja(c[11], m1, 36750, bj, true); ASSERT NOT (r->>'ok')::boolean, r::text;
    ASSERT (SELECT estado = 'solicitada' FROM bajas_solicitudes WHERE id = bj);
    PERFORM set_config('test.hoy', '', false);

    -- ===== Baja vigente hasta el pago acreditado: vencimiento, baja que cambia, pagos tardíos =====
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
    INSERT INTO bajas_solicitudes(alumno_id, estado) VALUES (c[13], 'solicitada') RETURNING id INTO bj13;
    tk13 := admin_pausa_oferta_baja_enlace(bj13)->>'token';
    INSERT INTO bajas_solicitudes(alumno_id, estado, cobertura_hasta, efectiva_desde) VALUES (c[14], 'programada', f0, m1) RETURNING id INTO bj14;
    tk := admin_pausa_oferta_baja_enlace(bj14)->>'token';
    INSERT INTO bajas_solicitudes(alumno_id, estado) VALUES (c[15], 'solicitada') RETURNING id INTO bj15;
    INSERT INTO bajas_solicitudes(alumno_id, estado) VALUES (c[16], 'solicitada') RETURNING id INTO bj16;
    tk2 := admin_pausa_oferta_enlace(c[17])->>'token';
    PERFORM set_config('test.admin', '0', false);
    PERFORM set_config('test.uid', w[13]::text, false); sc13 := (accept_my_pausa_oferta_baja(tk13, m1, 36750, bj13, true)->>'suscripcion_id')::uuid;
    PERFORM set_config('test.uid', w[14]::text, false); sc14 := (accept_my_pausa_oferta_baja(tk, m1, 36750, bj14, true)->>'suscripcion_id')::uuid;
    PERFORM set_config('test.uid', w[15]::text, false); sc15 := (accept_my_pausa_alternativa_baja(c[15], m1, 36750, bj15, true)->>'suscripcion_id')::uuid;
    PERFORM set_config('test.uid', w[16]::text, false); sc16 := (accept_my_pausa_alternativa_baja(c[16], m1, 36750, bj16, true)->>'suscripcion_id')::uuid;
    ASSERT sc13 IS NOT NULL AND sc14 IS NOT NULL AND sc15 IS NOT NULL AND sc16 IS NOT NULL;
    ASSERT (SELECT count(*) FROM bajas_solicitudes WHERE id IN (bj13, bj15, bj16) AND estado = 'solicitada') = 3
       AND (SELECT estado = 'programada' FROM bajas_solicitudes WHERE id = bj14);
    -- c17: pausa ordinaria (sin baja): rechazo y reintento sobre la misma cuota; al aprobarse queda paga. Nada de bajas.
    PERFORM set_config('test.uid', w[17]::text, false);
    sc17 := (accept_my_pausa_oferta(tk2, m1, 36750)->>'suscripcion_id')::uuid;
    PERFORM set_config('test.uid', '', false);
    UPDATE suscripciones SET estado = 'cancelada', mp_payment_id = 'mp-c17-1', mp_status = 'rejected', metodo_pago = 'mercadopago', origen_registro = 'automatico' WHERE id = sc17;
    PERFORM set_config('test.uid', w[17]::text, false);
    r := accept_my_pausa_oferta(tk2, m1, 36750);
    ASSERT (r->>'ok')::boolean AND (r->>'suscripcion_id')::uuid = sc17 AND NOT (r->>'baja_pendiente_pago')::boolean, r::text;
    PERFORM set_config('test.uid', '', false);
    UPDATE suscripciones SET estado = 'activa', mp_payment_id = 'mp-c17-2', mp_status = 'approved', metodo_pago = 'mercadopago', origen_registro = 'automatico' WHERE id = sc17;
    PERFORM set_config('test.uid', w[17]::text, false);
    ASSERT get_my_pausa_oferta(tk2)->>'oferta_estado' = 'pagada';
    ASSERT (SELECT count(*) FROM suscripciones WHERE alumno_id = c[17] AND plan_id = pp) = 1 AND (SELECT count(*) FROM bajas_solicitudes WHERE alumno_id = c[17]) = 0;
    ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = c[17]);

    -- c15: Administración aprueba la baja antes del pago → la autorización caduca; la cuota impaga se cancela (sin deuda).
    PERFORM set_config('test.uid', '', false);
    UPDATE bajas_solicitudes SET estado = 'programada', cobertura_hasta = f0, efectiva_desde = m1 WHERE id = bj15;
    PERFORM resolver_pausas_oferta_baja();
    ASSERT (SELECT estado = 'cancelada' AND cancelada_at IS NOT NULL AND cancelada_motivo LIKE 'Oferta de pausa sin pago%' FROM suscripciones WHERE id = sc15);
    ASSERT (SELECT estado = 'programada' AND evitada_at IS NULL FROM bajas_solicitudes WHERE id = bj15);
    ASSERT (SELECT baja_resultado = 'baja_cambio' FROM private.pausa_ofertas WHERE baja_solicitud_id = bj15);
    -- El repaso no toca a quienes todavía pueden pagar (c13, c14) ni al pago parcial (c4).
    ASSERT (SELECT count(*) FROM private.pausa_ofertas WHERE baja_solicitud_id IN (bj13, bj14, bj4, bj16) AND baja_resultado IS NULL) = 4;
    ASSERT (SELECT count(*) FROM suscripciones WHERE id IN (sc13, sc14, sc16) AND estado = 'pendiente' AND cancelada_at IS NULL) = 3;

    -- c16: el alumno retira su pedido de baja y después paga: no hay nada que reemplazar; la pausa sigue como cualquier otra.
    UPDATE bajas_solicitudes SET estado = 'cancelada_por_alumno' WHERE id = bj16;
    UPDATE suscripciones SET estado = 'activa', mp_payment_id = 'mp-c16', mp_status = 'approved', metodo_pago = 'mercadopago', origen_registro = 'automatico' WHERE id = sc16;
    ASSERT (SELECT estado = 'cancelada_por_alumno' AND evitada_at IS NULL FROM bajas_solicitudes WHERE id = bj16);
    ASSERT (SELECT baja_resultado = 'baja_cerrada' AND baja_reemplazada_at IS NULL FROM private.pausa_ofertas WHERE baja_solicitud_id = bj16);
    ASSERT (SELECT count(*) FROM audit_log WHERE action = 'baja_reemplazada_por_pausa' AND entity_id = c[16]::text) = 0;

    -- Empieza el mes. c14: su baja programada se hace efectiva (como en la corrida real) y cancela la cuota impaga.
    PERFORM set_config('test.hoy', m1::text, false);
    UPDATE bajas_solicitudes SET estado = 'confirmada' WHERE id = bj14;
    UPDATE alumnos SET estado = 'inactivo', baja_solicitud_id = bj14 WHERE id = c[14];
    ASSERT (SELECT estado = 'cancelada' AND cancelada_at IS NOT NULL FROM suscripciones WHERE id = sc14);
    PERFORM count(*) FROM aplicar_pausas_iniciadas();
    -- c13: venció sin pago → cuota cancelada (sin deuda), baja original intacta, sin pausa.
    ASSERT (SELECT estado = 'cancelada' AND cancelada_at IS NOT NULL AND cancelada_motivo LIKE 'Oferta de pausa sin pago%' FROM suscripciones WHERE id = sc13);
    ASSERT (SELECT estado = 'solicitada' AND evitada_at IS NULL FROM bajas_solicitudes WHERE id = bj13);
    ASSERT (SELECT baja_resultado = 'vencida' FROM private.pausa_ofertas WHERE baja_solicitud_id = bj13);
    ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = c[13]);
    ASSERT (SELECT estado = 'activa' AND cancelada_at IS NULL FROM suscripciones WHERE alumno_id = c[13] AND plan_id = pg);
    ASSERT (SELECT count(*) FROM audit_log WHERE action = 'pausa_efectos_inicio' AND entity_id IN (sc13::text, sc14::text, sc4::text)) = 0;
    ASSERT (SELECT baja_resultado = 'baja_cambio' FROM private.pausa_ofertas WHERE baja_solicitud_id = bj14);
    -- c4 (pago parcial, baja programada): nada automático; queda para revisión, sin cancelar ni pausar.
    ASSERT (SELECT baja_resultado = 'revision' FROM private.pausa_ofertas WHERE baja_solicitud_id = bj4 AND revoked_at IS NULL);
    ASSERT (SELECT estado = 'programada' FROM bajas_solicitudes WHERE id = bj4) AND (SELECT cancelada_at IS NULL FROM suscripciones WHERE id = sc4);
    ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = c[4]);
    -- Pausas pagas con la baja ya reemplazada (c2, c3) o retirada (c16): empiezan normalmente.
    ASSERT (SELECT count(*) FROM alumnos WHERE id IN (c[2], c[3], c[16]) AND estado = 'vacaciones') = 3;
    -- Pago tardío sobre la oferta vencida (c13): se registra, pero no reemplaza la baja ni activa la pausa.
    UPDATE suscripciones SET estado = 'activa', mp_payment_id = 'mp-c13', mp_status = 'approved', metodo_pago = 'mercadopago', origen_registro = 'automatico' WHERE id = sc13;
    ASSERT (SELECT estado = 'solicitada' AND evitada_at IS NULL FROM bajas_solicitudes WHERE id = bj13);
    ASSERT (SELECT baja_resultado = 'revision' FROM private.pausa_ofertas WHERE baja_solicitud_id = bj13);
    ASSERT (SELECT count(*) FROM audit_log WHERE action = 'pausa_oferta_baja_revision' AND entity_id = c[13]::text AND (details->>'pago_tardio')::boolean) = 1;
    UPDATE suscripciones SET updated_at = now() WHERE id = sc13;   -- aviso duplicado
    ASSERT (SELECT count(*) FROM audit_log WHERE action = 'pausa_oferta_baja_revision' AND entity_id = c[13]::text) = 1;
    ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = c[13]);
    PERFORM set_config('test.uid', w[13]::text, false);
    ASSERT get_my_pausa_oferta(tk13)->>'bloqueo' = 'pago_en_revision';
    ASSERT accept_my_pausa_oferta_baja(tk13, m1, 36750, bj13, true)->>'bloqueo' = 'pago_en_revision';
    -- Pago tardío con la baja ya efectiva (c14): no se reactiva al alumno automáticamente; Administración sí puede.
    PERFORM set_config('test.uid', '', false);
    UPDATE suscripciones SET estado = 'activa', mp_payment_id = 'mp-c14', mp_status = 'approved', metodo_pago = 'mercadopago', origen_registro = 'automatico' WHERE id = sc14;
    ASSERT (SELECT baja_resultado = 'revision' FROM private.pausa_ofertas WHERE baja_solicitud_id = bj14);
    UPDATE alumnos SET estado = 'activo' WHERE id = c[14];   -- paso automático que sigue al aviso de pago
    ASSERT (SELECT estado = 'inactivo' FROM alumnos WHERE id = c[14]);
    ASSERT (SELECT estado = 'confirmada' FROM bajas_solicitudes WHERE id = bj14);
    PERFORM set_config('test.uid', adm::text, false);
    UPDATE alumnos SET estado = 'activo' WHERE id = c[14];
    ASSERT (SELECT estado = 'activo' FROM alumnos WHERE id = c[14]);
    UPDATE alumnos SET estado = 'inactivo' WHERE id = c[14];
    ASSERT (SELECT count(*) FROM audit_log WHERE action = 'baja_reemplazada_por_pausa' AND entity_id IN (c[4]::text, c[13]::text, c[14]::text, c[15]::text)) = 0;
    PERFORM set_config('test.hoy', '', false);

    -- Preparación de la concurrencia con baja (c12, sesiones reales fuera de este bloque).
    UPDATE alumnos SET id = id WHERE false;
    INSERT INTO alumnos(id, nombre, apellido, estado, user_id, email) VALUES
      ('00000000-0000-4000-8000-0000000000c2', 'Alumno', 'Concurrente baja', 'activo', '00000000-0000-4000-8000-0000000000d2', 'c2@prueba.invalid'),
      ('00000000-0000-4000-8000-0000000000c3', 'Alumno', 'Concurrente admin', 'activo', '00000000-0000-4000-8000-0000000000d3', 'c3@prueba.invalid');
    INSERT INTO suscripciones(alumno_id, plan_id, estado, fecha_inicio, fecha_fin, metodo_pago, mp_status, origen_registro, precio_base, precio_final)
      SELECT x, pg, 'activa', m0, f0, 'mercadopago', 'approved', 'automatico', 80000, 80000
      FROM unnest(ARRAY['00000000-0000-4000-8000-0000000000c2','00000000-0000-4000-8000-0000000000c3']::uuid[]) x;
    INSERT INTO bajas_solicitudes(id, alumno_id, estado) VALUES
      ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000c2', 'solicitada'),
      ('00000000-0000-4000-8000-0000000000b3', '00000000-0000-4000-8000-0000000000c3', 'solicitada');
    PERFORM set_config('test.uid', adm::text, false); PERFORM set_config('test.admin', '1', false);
  END;

  -- Preparación de la prueba de concurrencia (dos sesiones reales, fuera de este bloque).
  PERFORM admin_pausa_oferta_enlace('00000000-0000-4000-8000-0000000000c1');
  RAISE NOTICE 'PAUSA_OFERTA_SQL_OK';
END $t$;
