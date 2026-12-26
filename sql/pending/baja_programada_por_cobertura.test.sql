-- Prueba sintética (sin datos personales): SOLO en una base local descartable. Debe imprimir BAJA_PROGRAMADA_SQL_OK.
\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
CREATE FUNCTION auth.email() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.email', true), '') $$;
CREATE TYPE public.app_role AS ENUM ('admin','alumno');
CREATE TYPE public.grupo_ciclismo AS ENUM ('G1','G2','Sin grupo');
CREATE FUNCTION public.has_role(uuid, public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1 IS NOT NULL AND current_setting('test.admin', true) = '1' $$;
CREATE FUNCTION public.is_super_admin(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
CREATE TABLE public.alumnos(id uuid PRIMARY KEY, email text, estado text, grupo public.grupo_ciclismo, fecha_baja date, motivo_baja text,
  baja_solicitud_id uuid, baja_confirmada_por_user_id uuid, pause_motivo text, pause_fecha_estimada_retorno date, updated_at timestamptz);
CREATE TABLE public.planes(id uuid PRIMARY KEY, nombre text, tipo text, es_programa_cerrado boolean, frecuencia text, tipo_consumo text, categoria text,
  acceso_entrenamientos boolean DEFAULT true, acceso_whatsapp boolean DEFAULT false, cuotas_cantidad int);
CREATE TABLE public.suscripciones(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), alumno_id uuid, plan_id uuid, estado text, fecha_inicio date, fecha_fin date,
  cancelada_at timestamptz, cancelada_motivo text, auto_renovacion boolean DEFAULT false, auto_cobro_activo boolean DEFAULT false, mp_preapproval_id text,
  metodo_pago text, mp_status text, origen_registro text, chequeado_admin boolean, mp_payment_id text, precio_final numeric DEFAULT 1000, updated_at timestamptz);
CREATE TABLE public.bajas_solicitudes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), alumno_id uuid, origen text, solicitada_por_user_id uuid, motivo text,
  motivo_otro_detalle text, comentario text, estado text DEFAULT 'solicitada', snapshot jsonb DEFAULT '{}', confirmada_at timestamptz, confirmada_por_user_id uuid,
  confirmada_notas text, email_notificado boolean DEFAULT false, evitada_at timestamptz, evitada_motivo text, evitada_por_user_id uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(),
  CONSTRAINT bajas_solicitudes_estado_check CHECK (estado = ANY (ARRAY['solicitada','confirmada','evitada','cancelada_por_alumno'])));
CREATE UNIQUE INDEX uq_bajas_solicitudes_abierta ON public.bajas_solicitudes(alumno_id) WHERE estado='solicitada';
CREATE TABLE public.tareas(id uuid DEFAULT gen_random_uuid(), origen text, entidad_id text, estado text, cerrada_at timestamptz, nota_cierre text);
CREATE TABLE public.audit_log(id uuid DEFAULT gen_random_uuid(), user_id uuid, user_email text, user_role text NOT NULL, action text NOT NULL, entity_type text NOT NULL, entity_id text, details jsonb, created_at timestamptz DEFAULT now());
CREATE FUNCTION public.build_baja_snapshot(uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
-- Espejos reducidos de las reglas reales de pago y saldo.
CREATE FUNCTION public.is_subscription_paid(_sub_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE(s.mp_status,'')='approved' OR (COALESCE(s.metodo_pago,'pendiente') NOT IN ('pendiente','mercadopago')
     AND (COALESCE(s.origen_registro,'') IN ('automatico','cargado_admin') OR COALESCE(s.chequeado_admin,false)))
  FROM public.suscripciones s WHERE s.id=_sub_id $$;
CREATE FUNCTION public.obligacion_saldo_pendiente(text, _id uuid) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN s.cancelada_at IS NOT NULL OR public.is_subscription_paid(s.id) THEN 0 ELSE s.precio_final END FROM public.suscripciones s WHERE s.id=_id $$;
-- Disparadores reales del ciclo de vida que podrían interferir.
CREATE FUNCTION public.cancel_subs_on_alumno_inactivo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.estado = 'inactivo' AND (OLD.estado IS DISTINCT FROM 'inactivo') THEN
    UPDATE public.suscripciones SET estado='cancelada', cancelada_at=COALESCE(cancelada_at, now()), cancelada_motivo=COALESCE(cancelada_motivo,'baja_alumno_auto'),
      auto_renovacion=false, auto_cobro_activo=false, updated_at=now()
    WHERE alumno_id=NEW.id AND estado IN ('activa','pendiente','pendiente_verificacion','pago_pendiente','acceso_pausado','pausa');
  END IF; RETURN NEW; END $$;
CREATE TRIGGER trg_cancel_subs_on_alumno_inactivo AFTER UPDATE OF estado ON public.alumnos FOR EACH ROW EXECUTE FUNCTION public.cancel_subs_on_alumno_inactivo();

\i sql/pending/baja_programada_por_cobertura.sql
-- Reloj de prueba.
CREATE OR REPLACE FUNCTION public._baja_hoy() RETURNS date LANGUAGE sql STABLE AS $$ SELECT current_setting('test.hoy')::date $$;

INSERT INTO public.planes VALUES
 ('00000000-0000-0000-0000-0000000000a1','Mensual grupal','suscripcion',false,'mensual','mensual','grupal'),
 ('00000000-0000-0000-0000-0000000000a2','Mensual pista','suscripcion',false,'mensual','mensual','grupal'),
 ('00000000-0000-0000-0000-0000000000a3','Programa en cuotas','programa',true,'unico','mensual','formacion');
UPDATE public.planes SET cuotas_cantidad = 3 WHERE id = '00000000-0000-0000-0000-0000000000a3';
INSERT INTO public.planes(id,nombre,tipo,es_programa_cerrado,frecuencia,tipo_consumo,categoria,acceso_entrenamientos,acceso_whatsapp) VALUES
 ('00000000-0000-0000-0000-0000000000a4','Plan anual pago único','programa',false,'unico','mensual','otro',true,false),
 ('00000000-0000-0000-0000-0000000000a5','Servicio sin acceso de escuela','suscripcion',false,'unico','mensual','otro',false,false),
 ('00000000-0000-0000-0000-0000000000a6','Pack de clases','suscripcion',false,'mensual','bono','otro',true,true),
 ('00000000-0000-0000-0000-0000000000a7','Plan Test anual','programa',false,'unico','mensual','otro',true,true),
 ('00000000-0000-0000-0000-0000000000a8','Pausa','suscripcion',false,'mensual','mensual','pausa',false,true);
CREATE FUNCTION pg_temp.alumno(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('00000000-0000-0000-0000-0000000001'||lpad(n::text,2,'0'))::uuid $$;
INSERT INTO public.alumnos(id,email,estado,grupo) SELECT pg_temp.alumno(n), 'a'||n||'@example.test','activo','G2' FROM generate_series(1,19) n;
CREATE FUNCTION pg_temp.sub(n int, plan text, est text, fi date, ff date, pagada boolean, precio numeric DEFAULT 1000, origen text DEFAULT NULL) RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO public.suscripciones(alumno_id,plan_id,estado,fecha_inicio,fecha_fin,metodo_pago,origen_registro,precio_final,auto_renovacion,mp_preapproval_id)
  VALUES (pg_temp.alumno(n), ('00000000-0000-0000-0000-0000000000'||plan)::uuid, est, fi, ff, CASE WHEN pagada THEN 'efectivo' ELSE 'pendiente' END,
    COALESCE(origen, CASE WHEN pagada THEN 'cargado_admin' ELSE 'admin' END), precio, est='activa' AND pagada, CASE WHEN est='activa' AND pagada THEN 'pre-'||n END) RETURNING id $$;
CREATE FUNCTION pg_temp.ok(c boolean, m text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF c IS NOT TRUE THEN RAISE EXCEPTION 'FALLA: %', m; END IF; RAISE NOTICE 'ok: %', m; END $$;
CREATE FUNCTION pg_temp.falla(q text, m text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN BEGIN EXECUTE q; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'ok: % (%)', m, SQLERRM; RETURN; END; RAISE EXCEPTION 'FALLA: % no fue rechazado', m; END $$;
CREATE FUNCTION pg_temp.pedir(n int) RETURNS uuid LANGUAGE sql AS $$ INSERT INTO public.bajas_solicitudes(alumno_id,origen,motivo) VALUES (pg_temp.alumno(n),'alumno','economico') RETURNING id $$;

SELECT set_config('test.uid','00000000-0000-0000-0000-0000000000ff',false), set_config('test.admin','1',false), set_config('test.hoy','2026-12-26',false);

-- 1) Cobertura paga hasta 31/12 + deuda vieja + renovación de enero impaga.
SELECT pg_temp.sub(1,'a1','vencida','2026-10-01','2026-10-31',false);
SELECT pg_temp.sub(1,'a1','activa','2026-12-01','2026-12-31',true);
SELECT pg_temp.sub(1,'a1','pendiente','2027-01-01','2027-01-31',false);
SELECT pg_temp.pedir(1) AS s1 \gset
INSERT INTO public.tareas(origen,entidad_id,estado) VALUES ('baja_solicitada', :'s1', 'pendiente');
SELECT mp_preapproval_ids = ARRAY['pre-1'] AS c FROM public.confirm_baja_alumno(:'s1') \gset
SELECT pg_temp.ok(:'c', 'aprobación devuelve la autorización de Mercado Pago a cancelar');
SELECT pg_temp.ok((SELECT estado='programada' AND cobertura_hasta='2026-12-31' AND efectiva_desde='2027-01-01' AND finalizada_at IS NULL FROM public.bajas_solicitudes WHERE id=:'s1'), 'baja programada para el 01/01');
SELECT pg_temp.ok((SELECT estado='activo' AND grupo='G2' AND fecha_baja IS NULL FROM public.alumnos WHERE id=pg_temp.alumno(1)), '26/12: alumno sigue activo y con grupo');
SELECT pg_temp.ok((SELECT estado='activa' AND cancelada_at IS NULL AND NOT auto_renovacion FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(1) AND fecha_fin='2026-12-31'), 'plan pago sin cancelar y sin renovación');
SELECT pg_temp.ok((SELECT estado='cancelada' FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(1) AND fecha_inicio='2027-01-01'), 'cargo futuro impago cancelado');
SELECT pg_temp.ok((SELECT estado='vencida' AND cancelada_at IS NULL FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(1) AND fecha_fin='2026-10-31'), 'deuda vieja intacta');
SELECT pg_temp.ok((SELECT estado='hecha' FROM public.tareas WHERE entidad_id=:'s1'), 'tarea cerrada una sola vez');
-- duplicados
SELECT pg_temp.falla(format('SELECT * FROM public.confirm_baja_alumno(%L)', :'s1'), 'segunda aprobación');
SELECT set_config('test.email','a1@example.test',false);
SELECT pg_temp.ok(public.request_baja_alumno(pg_temp.alumno(1),'economico') = :'s1'::uuid, 'nueva solicitud devuelve la baja programada');
SELECT pg_temp.falla(format('SELECT * FROM public.dar_baja_directa(%L,%L)', pg_temp.alumno(1), 'otro'), 'baja directa sobre programada');
SELECT pg_temp.ok((SELECT count(*)=1 FROM public.bajas_solicitudes WHERE alumno_id=pg_temp.alumno(1)), 'sin solicitudes duplicadas');
-- reintentos de renovación
SELECT pg_temp.falla($$INSERT INTO public.suscripciones(alumno_id,plan_id,estado,origen_registro,fecha_inicio,fecha_fin) VALUES (pg_temp.alumno(1),'00000000-0000-0000-0000-0000000000a1','pendiente','renovacion_pendiente','2027-01-01','2027-01-31')$$, 'renovación automática con baja programada');
-- 26/12 y 31/12: nada cambia
SELECT pg_temp.ok(public.finalizar_bajas_programadas('2026-12-26')=0 AND public.finalizar_bajas_programadas('2026-12-31')=0, 'finalización no actúa el 26/12 ni el 31/12');
SELECT pg_temp.ok((SELECT estado='activo' AND grupo='G2' FROM public.alumnos WHERE id=pg_temp.alumno(1)), '31/12: sigue activo');
-- 01/01
SELECT pg_temp.ok(public.finalizar_bajas_programadas('2027-01-01')=1, '01/01: una baja efectiva');
SELECT pg_temp.ok((SELECT estado='inactivo' AND grupo='Sin grupo' AND fecha_baja='2027-01-01' FROM public.alumnos WHERE id=pg_temp.alumno(1)), '01/01: inactivo, sin grupo');
SELECT pg_temp.ok((SELECT estado='finalizada' AND cancelada_at IS NULL FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(1) AND fecha_fin='2026-12-31'), 'período pago queda finalizado, no cancelado');
SELECT pg_temp.ok((SELECT estado='vencida' FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(1) AND fecha_fin='2026-10-31'), 'deuda vieja se conserva tras la baja');
SELECT pg_temp.ok((SELECT estado='confirmada' AND finalizada_at IS NOT NULL FROM public.bajas_solicitudes WHERE id=:'s1'), 'solicitud confirmada');
SELECT pg_temp.ok(public.finalizar_bajas_programadas('2027-01-01')=0 AND public.finalizar_bajas_programadas('2027-01-02')=0, 'finalización idempotente');
SELECT pg_temp.ok((SELECT count(*)=1 FROM public.audit_log WHERE action='baja_alumno_confirmada' AND entity_id=pg_temp.alumno(1)::text), 'una sola auditoría de baja efectiva');
SELECT pg_temp.falla($$INSERT INTO public.suscripciones(alumno_id,plan_id,estado,origen_registro,fecha_inicio,fecha_fin) VALUES (pg_temp.alumno(1),'00000000-0000-0000-0000-0000000000a1','pendiente','renovacion_pendiente','2027-01-01','2027-01-31')$$, 'renovación automática tras la baja');

-- 2) Sin cobertura (solo impago): baja inmediata.
SELECT pg_temp.sub(2,'a1','pendiente','2026-12-01','2026-12-31',false);
SELECT pg_temp.pedir(2) AS s2 \gset
SELECT count(*) FROM public.confirm_baja_alumno(:'s2');
SELECT pg_temp.ok((SELECT a.estado='inactivo' AND a.fecha_baja='2026-12-26' AND b.estado='confirmada' AND b.finalizada_at IS NOT NULL FROM public.alumnos a JOIN public.bajas_solicitudes b ON b.alumno_id=a.id WHERE a.id=pg_temp.alumno(2)), 'sin cobertura: baja inmediata');
SELECT pg_temp.ok((SELECT estado='cancelada' FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(2)), 'sin cobertura: impago cancelado como hasta ahora');

-- 3) Cobertura bonificada (precio 0).
SELECT pg_temp.sub(3,'a1','activa','2026-12-01','2026-12-31',false,0);
SELECT pg_temp.pedir(3) AS s3 \gset
SELECT count(*) FROM public.confirm_baja_alumno(:'s3');
SELECT pg_temp.ok((SELECT estado='programada' AND efectiva_desde='2027-01-01' FROM public.bajas_solicitudes WHERE id=:'s3'), 'bonificada vigente cuenta como cobertura');

-- 4) Varios planes y períodos ya abonados: manda el último día pago.
SELECT pg_temp.sub(4,'a1','activa','2026-12-01','2026-12-31',true);
SELECT pg_temp.sub(4,'a2','pendiente','2027-01-01','2027-01-31',true);
SELECT pg_temp.sub(4,'a2','activa','2026-12-01','2026-12-31',false);
SELECT pg_temp.pedir(4) AS s4 \gset
SELECT count(*) FROM public.confirm_baja_alumno(:'s4');
SELECT pg_temp.ok((SELECT estado='programada' AND efectiva_desde='2027-02-01' FROM public.bajas_solicitudes WHERE id=:'s4'), 'varios períodos pagos: efectiva el 01/02');
SELECT public.finalizar_bajas_programadas('2027-01-15'); -- hace efectiva la del caso 3 (01/01), no esta
SELECT pg_temp.ok((SELECT b.estado='programada' AND a.estado='activo' AND a.grupo='G2' FROM public.bajas_solicitudes b JOIN public.alumnos a ON a.id=b.alumno_id WHERE b.id=:'s4'), 'no corta acceso pago de enero');
SELECT pg_temp.ok((SELECT estado='inactivo' FROM public.alumnos WHERE id=pg_temp.alumno(3)), 'bonificada: efectiva al terminar su período');
SELECT pg_temp.ok(public.finalizar_bajas_programadas('2027-02-01')=1, '01/02 efectiva');
SELECT pg_temp.ok((SELECT estado='vencida' FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(4) AND plan_id='00000000-0000-0000-0000-0000000000a2' AND fecha_fin='2026-12-31'), 'impago del período terminado queda como deuda');

-- 5) Impago vigente no extiende; un plan en cuotas tampoco (una cuota paga no acredita el plan completo).
SELECT pg_temp.sub(5,'a1','activa','2026-12-01','2026-12-31',false);
SELECT pg_temp.sub(5,'a3','activa','2026-11-01','2027-03-31',true);
SELECT pg_temp.pedir(5) AS s5 \gset
SELECT count(*) FROM public.confirm_baja_alumno(:'s5');
SELECT pg_temp.ok((SELECT estado='confirmada' FROM public.bajas_solicitudes WHERE id=:'s5'), 'impago y plan en cuotas no generan cobertura');

-- 6) Pago nuevo cargado por administración antes de la fecha: se reprograma, no se corta.
SELECT pg_temp.sub(6,'a1','activa','2026-12-01','2026-12-31',true);
SELECT pg_temp.pedir(6) AS s6 \gset
SELECT count(*) FROM public.confirm_baja_alumno(:'s6');
SELECT pg_temp.sub(6,'a1','pendiente','2027-01-01','2027-01-31',true);
SELECT pg_temp.ok(public.finalizar_bajas_programadas('2027-01-01')=0, 'con cobertura nueva no se finaliza');
SELECT pg_temp.ok((SELECT b.estado='programada' AND b.efectiva_desde='2027-02-01' AND a.estado='activo' FROM public.bajas_solicitudes b JOIN public.alumnos a ON a.id=b.alumno_id WHERE b.id=:'s6'), 'reprogramada al 01/02');

-- 7) Retención de una baja programada.
SELECT pg_temp.sub(7,'a1','activa','2026-12-01','2026-12-31',true);
SELECT pg_temp.pedir(7) AS s7 \gset
SELECT count(*) FROM public.confirm_baja_alumno(:'s7');
SELECT public.marcar_baja_evitada(:'s7','Se queda');
SELECT pg_temp.ok(public.finalizar_bajas_programadas('2027-03-01')=1, 'solo finaliza la del caso 6');
SELECT pg_temp.ok((SELECT a.estado='activo' AND b.estado='evitada' FROM public.bajas_solicitudes b JOIN public.alumnos a ON a.id=b.alumno_id WHERE b.id=:'s7'), 'baja programada retenida no se ejecuta');

-- 8) Baja directa con cobertura y aprobación el 31/12.
SELECT set_config('test.hoy','2026-12-31',false);
SELECT pg_temp.sub(8,'a1','activa','2026-12-01','2026-12-31',true);
SELECT count(*) FROM public.dar_baja_directa(pg_temp.alumno(8),'otro');
SELECT pg_temp.ok((SELECT b.estado='programada' AND b.efectiva_desde='2027-01-01' AND a.estado='activo' FROM public.bajas_solicitudes b JOIN public.alumnos a ON a.id=b.alumno_id WHERE a.id=pg_temp.alumno(8)), 'baja directa el 31/12: activo ese día, efectiva el 01/01');
-- 9) Aprobación el 01/01 con diciembre pago: ya no hay cobertura.
SELECT set_config('test.hoy','2027-01-01',false);
SELECT pg_temp.sub(9,'a1','activa','2026-12-01','2026-12-31',true);
SELECT count(*) FROM public.dar_baja_directa(pg_temp.alumno(9),'otro');
SELECT pg_temp.ok((SELECT estado='inactivo' FROM public.alumnos WHERE id=pg_temp.alumno(9)), 'el 01/01 la baja es inmediata');

-- 11) Plan no mensual ya abonado con acceso de escuela y vencimiento: cubre hasta su último día inclusive.
SELECT set_config('test.hoy','2026-12-26',false);
SELECT pg_temp.sub(11,'a4','activa','2026-03-01','2027-02-28',true);
SELECT pg_temp.pedir(11) AS s11 \gset
SELECT count(*) FROM public.confirm_baja_alumno(:'s11');
SELECT pg_temp.ok((SELECT estado='programada' AND cobertura_hasta='2027-02-28' AND efectiva_desde='2027-03-01' FROM public.bajas_solicitudes WHERE id=:'s11'), 'plan no mensual pago con acceso: efectiva el 01/03');
SELECT public.finalizar_bajas_programadas('2027-02-28'); -- último día del plan no mensual
SELECT pg_temp.ok((SELECT estado='activo' AND grupo='G2' FROM public.alumnos WHERE id=pg_temp.alumno(11)), '28/02: activo y con grupo');
-- 12) No extienden: servicio sin acceso de escuela, pack de clases, plan de prueba, plan no mensual impago.
SELECT pg_temp.sub(12,'a5','activa','2026-03-01','2027-06-30',true);
SELECT pg_temp.sub(12,'a6','activa','2026-12-01','2027-06-30',true);
SELECT pg_temp.sub(12,'a7','activa','2026-03-01','2027-06-30',true);
SELECT pg_temp.sub(12,'a4','activa','2026-03-01','2027-06-30',false);
SELECT pg_temp.ok(public._baja_cobertura_hasta(pg_temp.alumno(12),'2026-12-26') IS NULL, 'extras, pruebas, servicios sin acceso e impagos no dan cobertura');
SELECT pg_temp.sub(12,'a8','activa','2026-12-01','2026-12-31',true);
SELECT pg_temp.ok(public._baja_cobertura_hasta(pg_temp.alumno(12),'2026-12-26') = '2026-12-31', 'pausa paga (acceso a la comunidad) cubre solo hasta su propio vencimiento');
-- 13) La baja no borra deudas previas: un impago de un período ya terminado queda como deuda, no cancelado.
SELECT pg_temp.sub(13,'a1','pendiente','2026-11-01','2026-11-30',false);
SELECT pg_temp.sub(13,'a1','pago_pendiente','2026-10-01','2026-10-31',false);
SELECT pg_temp.sub(13,'a1','pendiente','2026-12-01','2026-12-31',false);
SELECT pg_temp.pedir(13) AS s13 \gset
SELECT count(*) FROM public.confirm_baja_alumno(:'s13');
SELECT pg_temp.ok((SELECT estado='inactivo' FROM public.alumnos WHERE id=pg_temp.alumno(13)), 'sin cobertura: baja inmediata aunque haya deuda');
SELECT pg_temp.ok((SELECT count(*)=2 FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(13) AND estado='vencida' AND cancelada_at IS NULL AND fecha_fin<'2026-12-01'), 'deudas de períodos terminados se conservan (no se cancelan)');
SELECT pg_temp.ok((SELECT public.obligacion_saldo_pendiente('suscripcion', id) > 0 FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(13) AND fecha_fin='2026-11-30'), 'el saldo de la deuda previa sigue vigente');
SELECT pg_temp.ok((SELECT estado='cancelada' FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(13) AND fecha_fin='2026-12-31'), 'el período en curso impago se cancela como hasta ahora');
-- 14) Cobro automático bloqueado en origen con la baja aprobada; un alta posterior legítima no se toca.
SELECT pg_temp.sub(14,'a1','activa','2026-12-01','2026-12-31',true);
SELECT pg_temp.pedir(14) AS s14 \gset
SELECT count(*) FROM public.confirm_baja_alumno(:'s14');
UPDATE public.suscripciones SET auto_renovacion=true, auto_cobro_activo=true, mp_status='approved' WHERE alumno_id=pg_temp.alumno(14);
SELECT pg_temp.ok((SELECT NOT auto_renovacion AND NOT auto_cobro_activo AND mp_status='approved' FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(14)), 'aviso tardío con baja programada: no reactiva el cobro y el resto se guarda');
INSERT INTO public.suscripciones(alumno_id,plan_id,estado,fecha_inicio,fecha_fin,auto_cobro_activo,auto_renovacion,origen_registro) VALUES (pg_temp.alumno(14),'00000000-0000-0000-0000-0000000000a1','pendiente','2027-01-01','2027-01-31',true,true,'automatico');
SELECT pg_temp.ok((SELECT NOT auto_renovacion AND NOT auto_cobro_activo FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(14) AND fecha_inicio='2027-01-01'), 'alta con cobro automático durante la baja programada: queda apagado');
DELETE FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(14) AND fecha_inicio='2027-01-01';
SELECT pg_temp.ok(public.finalizar_bajas_programadas('2027-01-01')>=1, 'baja del caso 14 efectiva el 01/01');
SELECT pg_temp.sub(14,'a1','pendiente','2027-01-01','2027-01-31',false) AS viejo \gset
UPDATE public.suscripciones SET estado='cancelada', cancelada_at=now(), cancelada_motivo='Baja del alumno — economico' WHERE id=:'viejo';
UPDATE public.suscripciones SET auto_cobro_activo=true WHERE id=:'viejo';
SELECT pg_temp.ok((SELECT NOT auto_cobro_activo FROM public.suscripciones WHERE id=:'viejo'), 'plan cancelado por la baja: un aviso tardío no enciende el cobro');
INSERT INTO public.suscripciones(alumno_id,plan_id,estado,fecha_inicio,fecha_fin,auto_cobro_activo,auto_renovacion,origen_registro,metodo_pago) VALUES (pg_temp.alumno(14),'00000000-0000-0000-0000-0000000000a1','activa','2027-03-01','2027-03-31',true,true,'automatico','mercadopago_recurrente');
SELECT pg_temp.ok((SELECT auto_renovacion AND auto_cobro_activo FROM public.suscripciones WHERE alumno_id=pg_temp.alumno(14) AND fecha_inicio='2027-03-01'), 'alta posterior a la baja: cobro automático permitido');

-- 10) Permisos.
SELECT set_config('test.admin','0',false);
SELECT pg_temp.pedir(9) AS s9 \gset
SELECT pg_temp.falla(format('SELECT * FROM public.confirm_baja_alumno(%L)', :'s9'), 'no-admin no aprueba');
SELECT pg_temp.falla(format('SELECT public.marcar_baja_evitada(%L,%L)', :'s9', 'xxx'), 'no-admin no retiene');
SELECT pg_temp.ok(NOT has_function_privilege('authenticated','public.finalizar_bajas_programadas(date)','EXECUTE') AND NOT has_function_privilege('anon','public._baja_aplicar_efectiva(uuid,date,uuid,text)','EXECUTE'), 'funciones internas sin acceso público');
\echo BAJA_PROGRAMADA_SQL_OK
