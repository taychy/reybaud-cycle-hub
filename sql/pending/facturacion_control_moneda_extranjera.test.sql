-- Prueba sintética (sin datos personales): SOLO en una base local descartable. Debe imprimir FACT_CONTROL_ME_SQL_OK.
\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
CREATE TYPE public.app_role AS ENUM ('admin','alumno');
CREATE TYPE public.event_type AS ENUM ('record_hora','camp','carrera','otro','viaje');
CREATE FUNCTION public.has_role(uuid, public.app_role) RETURNS boolean LANGUAGE sql AS 'SELECT $1 IS NOT NULL';
CREATE FUNCTION public.is_super_admin(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
CREATE FUNCTION public.resolver_emisor_facturacion(text, text, uuid, uuid, uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT CASE WHEN nullif(current_setting('test.emisor', true), '') IS NULL THEN '{"motivo":"sin emisor (prueba)"}'::jsonb ELSE jsonb_build_object('emisor_id', current_setting('test.emisor', true)) END $$;
CREATE OR REPLACE FUNCTION public._fact_segmento_norm(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE lower(trim(coalesce(p,'')))
    WHEN 'eventos' THEN 'viajes' WHEN 'evento' THEN 'viajes' WHEN 'viajes' THEN 'viajes'
    WHEN 'escuela' THEN 'escuela' WHEN 'tienda' THEN 'tienda' ELSE NULL END
$function$;
CREATE TABLE public.events(id uuid PRIMARY KEY, title text, type public.event_type, currency text, metadata jsonb DEFAULT '{}', date date, end_date date);
CREATE TABLE public.event_reservations(id uuid PRIMARY KEY, event_id uuid);
CREATE TABLE public.alumnos(id uuid PRIMARY KEY, nombre text, apellido text, nombre_fiscal text, documento text);
CREATE TABLE public.planes(id uuid PRIMARY KEY, nombre text, precio numeric, moneda text);
CREATE TABLE public.suscripciones(id uuid PRIMARY KEY, alumno_id uuid, plan_id uuid, mp_payment_id text, mp_status text, precio_final numeric, precio_base numeric, metodo_pago text, origen_registro text, estado text, pago_confirmado_at timestamptz, fecha_inicio date, fecha_fin date, cuenta_mp_id uuid, updated_at timestamptz DEFAULT now(), created_at timestamptz DEFAULT now());
CREATE TABLE public.emisores_fiscales(id uuid PRIMARY KEY, facturacion_automatica boolean, tiene_credenciales boolean);
CREATE TABLE public.emisor_segmento_config(emisor_id uuid, segmento text, habilitado boolean, auto_habilitado boolean, auto_desde timestamptz);
CREATE TABLE public.reservation_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reservation_id uuid, alumno_id uuid, amount numeric, currency text DEFAULT 'ARS', payment_method text DEFAULT 'efectivo', status text DEFAULT 'informado', anulado_at timestamptz, anulado_motivo text, mp_payment_id text, cuenta_mp_id uuid, reviewed_at timestamptz, created_at timestamptz DEFAULT now());
CREATE TABLE public.facturas(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), facturacion_cola_id uuid, referencia_tipo text, referencia_id uuid, estado text, cae text, recuperacion_estado text, monto numeric, moneda text);
CREATE TABLE public.audit_log(
id uuid DEFAULT gen_random_uuid() NOT NULL,
user_id uuid,
user_email text,
user_role text NOT NULL,
action text NOT NULL,
entity_type text NOT NULL,
entity_id text,
details jsonb,
created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.facturacion_cola(
id uuid DEFAULT gen_random_uuid() NOT NULL,
source text NOT NULL,
pago_id text NOT NULL,
referencia_tipo text NOT NULL,
referencia_id uuid NOT NULL,
alumno_id uuid,
cliente_nombre text,
cliente_cuit text,
concepto text NOT NULL,
monto numeric NOT NULL,
moneda text DEFAULT 'ARS'::text NOT NULL,
emisor_id uuid,
segmento text,
metodo_pago text,
origen_registro text,
pagado_at timestamp with time zone NOT NULL,
periodo_pago date NOT NULL,
periodo_operativo date NOT NULL,
motivo_arrastre text,
estado text DEFAULT 'pendiente'::text NOT NULL,
factura_id uuid,
notas text,
created_at timestamp with time zone DEFAULT now() NOT NULL,
updated_at timestamp with time zone DEFAULT now() NOT NULL,
ingreso text DEFAULT 'rebuild'::text NOT NULL,
cuenta_mp_id uuid,
emisor_resuelto_id uuid,
emisor_origen text,
emisor_override_id uuid,
emisor_override_por uuid,
emisor_override_at timestamp with time zone,
emisor_override_motivo text,
servicio_desde date,
servicio_hasta date,
fecha_comprobante date,
auto_estado text DEFAULT 'manual'::text NOT NULL,
auto_motivo text,
auto_intentos integer DEFAULT 0 NOT NULL,
auto_proximo_intento_at timestamp with time zone,
auto_ultimo_intento_at timestamp with time zone,
auto_ultimo_error text,
auto_lock_at timestamp with time zone,
auto_reevaluar_at timestamp with time zone,
excluida_facturacion boolean DEFAULT false NOT NULL,
exclusion_por uuid,
exclusion_at timestamp with time zone,
reinclusion_por uuid,
reinclusion_at timestamp with time zone,
PRIMARY KEY (id), UNIQUE (referencia_tipo, referencia_id, pago_id));

\set ev_int '''e0000000-0000-4000-8000-000000000001'''
\set ev_pol '''e0000000-0000-4000-8000-000000000002'''
\set ev_nac '''e0000000-0000-4000-8000-000000000003'''
INSERT INTO events(id,title,type,currency,metadata,date) VALUES
 (:ev_int,'Viaje Europa A','camp','EUR','{}','2027-07-01'),
 (:ev_pol,'Viaje Europa B','camp','ARS','{"payment_policy":{}}','2027-06-21'),
 (:ev_nac,'Camp Nacional','camp','ARS','{}','2027-01-18');
INSERT INTO event_reservations VALUES ('a0000000-0000-4000-8000-000000000001',:ev_int),('a0000000-0000-4000-8000-000000000002',:ev_pol),('a0000000-0000-4000-8000-000000000003',:ev_nac);
INSERT INTO alumnos VALUES ('c0000000-0000-4000-8000-000000000001','Persona','Ficticia',NULL,'20000000001');
INSERT INTO planes VALUES ('d0000000-0000-4000-8000-000000000001','Plan Escuela USD',100,'USD');

-- Estado previo a la migración (sin triggers): cobros ya registrados con el comportamiento anterior.
INSERT INTO reservation_payments(id,reservation_id,alumno_id,amount,currency,status,reviewed_at) VALUES
 ('b0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001',100,'EUR','validado',now()),
 ('b0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001',900,'EUR','validado',now()),
 ('b0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001',300,'EUR','validado',now());
INSERT INTO facturacion_cola(id,source,pago_id,referencia_tipo,referencia_id,concepto,monto,moneda,segmento,pagado_at,periodo_pago,periodo_operativo,estado,auto_estado,auto_motivo,excluida_facturacion) VALUES
 ('f0000000-0000-4000-8000-000000000001','reservation_payment','reservation:b1','reservation_payment','b0000000-0000-4000-8000-000000000001','Evento Viaje Europa A',100,'EUR','viajes',now(),current_date,current_date,'pendiente','error_manual','moneda_no_soportada_automaticamente: solo ARS en esta fase',false),
 ('f0000000-0000-4000-8000-000000000002','reservation_payment','reservation:b2','reservation_payment','b0000000-0000-4000-8000-000000000002','Evento Viaje Europa A',900,'EUR','viajes',now(),current_date,current_date,'facturada','facturada',NULL,false),
 ('f0000000-0000-4000-8000-000000000003','reservation_payment','reservation:b3','reservation_payment','b0000000-0000-4000-8000-000000000003','Evento Viaje Europa A',300,'EUR','viajes',now(),current_date,current_date,'excluida','excluida',NULL,true),
 ('f0000000-0000-4000-8000-000000000004','suscripcion','manual:s1','suscripcion','50000000-0000-4000-8000-000000000001','Suscripción Plan Escuela USD',100,'USD','escuela',now(),current_date,current_date,'pendiente','error_manual','moneda_no_soportada_automaticamente: solo ARS en esta fase',false);
INSERT INTO facturas(facturacion_cola_id,estado,cae) VALUES ('f0000000-0000-4000-8000-000000000002','emitida','12345678901234');

\i drizzle/migrations/0181_facturacion_control_moneda_extranjera.sql
\i drizzle/migrations/0181_facturacion_control_moneda_extranjera.sql
\i drizzle/migrations/0182_facturacion_cola_comprobante_desalineado.sql
INSERT INTO emisores_fiscales VALUES ('ee000000-0000-4000-8000-000000000001', true, true);
INSERT INTO emisor_segmento_config VALUES ('ee000000-0000-4000-8000-000000000001', 'viajes', true, true, now() - interval '1 day');
-- Triggers que ya existen en producción.
CREATE TRIGGER trg_facturacion_cola_auto BEFORE INSERT OR UPDATE ON public.facturacion_cola FOR EACH ROW EXECUTE FUNCTION tg_facturacion_cola_auto();
CREATE TRIGGER trg_reservation_payments_facturacion AFTER INSERT OR UPDATE ON public.reservation_payments FOR EACH ROW EXECUTE FUNCTION enqueue_reservation_payment_facturacion();

DO $$
DECLARE n int; s numeric; q record; j jsonb;
 al uuid := 'c0000000-0000-4000-8000-000000000001';
 r_int uuid := 'a0000000-0000-4000-8000-000000000001'; r_pol uuid := 'a0000000-0000-4000-8000-000000000002'; r_nac uuid := 'a0000000-0000-4000-8000-000000000003';
 p_split uuid := 'b0000000-0000-4000-8000-0000000000a1'; p_part uuid := 'b0000000-0000-4000-8000-0000000000a2';
 p_auto uuid := 'b0000000-0000-4000-8000-0000000000a6'; p_ars uuid := 'b0000000-0000-4000-8000-0000000000a3'; p_usd_nac uuid := 'b0000000-0000-4000-8000-0000000000a4'; p_cur uuid := 'b0000000-0000-4000-8000-0000000000a5';
BEGIN
 -- 1. Clasificación inicial: el EUR internacional pendiente sale de los errores; facturada y excluida conservan todo; escuela USD no se mueve.
 SELECT * INTO q FROM facturacion_cola WHERE id='f0000000-0000-4000-8000-000000000001';
 ASSERT q.circuito='control_moneda_extranjera' AND q.auto_estado='moneda_no_soportada_automaticamente' AND q.estado='pendiente' AND q.monto=100, 'backfill pendiente';
 SELECT * INTO q FROM facturacion_cola WHERE id='f0000000-0000-4000-8000-000000000002';
 ASSERT q.circuito='operativa' AND q.estado='facturada' AND q.auto_estado='facturada' AND q.monto=900 AND q.updated_at=q.created_at, 'facturada sin tocar';
 SELECT * INTO q FROM facturacion_cola WHERE id='f0000000-0000-4000-8000-000000000003';
 ASSERT q.circuito='operativa' AND q.estado='excluida' AND q.excluida_facturacion AND q.auto_estado='excluida' AND q.updated_at=q.created_at, 'excluida sin tocar';
 SELECT * INTO q FROM facturacion_cola WHERE id='f0000000-0000-4000-8000-000000000004';
 ASSERT q.circuito='operativa' AND q.auto_estado='error_manual', 'escuela USD no se separa';

 -- 2. Ejemplo ficticio: 1.208,75 EUR en viaje internacional (evento en ARS con política internacional).
 INSERT INTO reservation_payments(id,reservation_id,alumno_id,amount,currency,payment_method,status,reviewed_at) VALUES (p_split,r_pol,al,1208.75,'EUR','plataforma_externa','validado',now());
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id=p_split;
 ASSERT q.monto=1208.75 AND q.circuito='control_moneda_extranjera' AND q.auto_estado='moneda_no_soportada_automaticamente' AND q.auto_motivo LIKE 'control_moneda_extranjera%', 'alta EUR internacional';

 -- 3. Partición 771,25 + 437,50: el original se ajusta y la porción entra como pago vinculado.
 UPDATE reservation_payments SET amount=771.25 WHERE id=p_split;
 INSERT INTO reservation_payments(id,reservation_id,alumno_id,amount,currency,payment_method,status,reviewed_at) VALUES (p_part,r_int,al,437.50,'EUR','plataforma_externa','validado',now());
 SELECT count(*), sum(monto) INTO n, s FROM facturacion_cola WHERE referencia_id IN (p_split,p_part);
 ASSERT n=2 AND s=1208.75, format('partición sin doble cómputo: %s filas, %s', n, s);
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id=p_split;
 ASSERT q.monto=771.25 AND q.pago_id='reservation:'||p_split AND q.estado='pendiente' AND q.circuito='control_moneda_extranjera' AND q.auto_estado='moneda_no_soportada_automaticamente' AND q.notas LIKE '%1208.75 EUR → 771.25 EUR%', 'original conciliado con referencia y nota';
 SELECT count(*) INTO n FROM audit_log WHERE action='facturacion.cola.conciliacion_pago' AND details->>'payment_id'=p_split::text AND (details->'antes'->>'monto')::numeric=1208.75 AND (details->'despues'->>'monto')::numeric=771.25;
 ASSERT n=1, 'auditoría de la conciliación';

 -- 4. Idempotencia: repetir la conciliación y la actualización de cola no cambia ni duplica nada.
 ASSERT _fact_cola_sync_reservation_payment(p_split)=0, 'sync repetida';
 PERFORM set_config('test.uid','99999999-0000-4000-8000-000000000001',true);
 j := rebuild_facturacion_cola('2000-01-01'); j := rebuild_facturacion_cola('2000-01-01');
 ASSERT (j->>'reconciled')::int=0 AND (j->>'inserted')::int=0, 'rebuild idempotente: '||j::text;
 SELECT count(*) INTO n FROM audit_log WHERE action='facturacion.cola.conciliacion_pago'; ASSERT n=1, 'sin auditoría repetida';
 SELECT count(*) INTO n FROM (SELECT referencia_id FROM facturacion_cola WHERE referencia_tipo='reservation_payment' GROUP BY 1 HAVING count(*)>1) d; ASSERT n=0, 'sin duplicados';

 -- 5. Fila pendiente que quedó vieja antes de esta corrección: la actualización de cola la concilia una sola vez.
 ALTER TABLE reservation_payments DISABLE TRIGGER trg_reservation_payments_facturacion_sync;
 UPDATE reservation_payments SET amount=450 WHERE id=p_part;
 ALTER TABLE reservation_payments ENABLE TRIGGER trg_reservation_payments_facturacion_sync;
 j := rebuild_facturacion_cola('2000-01-01'); ASSERT (j->>'reconciled')::int=1, 'rebuild concilia fila vieja';
 SELECT monto INTO s FROM facturacion_cola WHERE referencia_id=p_part; ASSERT s=450, 'importe alineado';
 UPDATE reservation_payments SET amount=437.50 WHERE id=p_part;

 -- 6. Pago que más tarde recibe identificador de Mercado Pago o se revalida: sigue siendo una sola fila.
 UPDATE reservation_payments SET mp_payment_id='9990001' WHERE id=p_part;
 UPDATE reservation_payments SET status='informado' WHERE id=p_part;
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id=p_part;
 ASSERT q.auto_estado='error_manual' AND q.auto_motivo LIKE 'pago_fuente_no_vigente%', 'pago ya no validado: bloqueado';
 UPDATE reservation_payments SET status='validado' WHERE id=p_part;
 j := rebuild_facturacion_cola('2000-01-01');
 SELECT count(*) INTO n FROM facturacion_cola WHERE referencia_id=p_part; ASSERT n=1, 'sin fila duplicada por identificador nuevo';
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id=p_part;
 ASSERT q.auto_estado='moneda_no_soportada_automaticamente' AND q.monto=437.50, 'revalidado vuelve al control';

 -- 7. ARS nacional: no cambia de circuito y sigue su evaluación habitual; su importe también se concilia.
 INSERT INTO reservation_payments(id,reservation_id,alumno_id,amount,currency,status,reviewed_at) VALUES (p_ars,r_nac,al,100000,'ARS','validado',now());
 UPDATE reservation_payments SET amount=120000 WHERE id=p_ars;
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id=p_ars;
 ASSERT q.circuito='operativa' AND q.auto_estado='requiere_revision_emisor' AND q.monto=120000, 'ARS nacional no afectado';
 -- ARS en viaje internacional: sigue en la cola operativa.
 INSERT INTO reservation_payments(id,reservation_id,alumno_id,amount,currency,status,reviewed_at) VALUES (p_cur,r_int,al,500000,'ARS','validado',now());
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id=p_cur; ASSERT q.circuito='operativa' AND q.auto_estado='requiere_revision_emisor', 'ARS internacional operativo';
 -- ...y si el pago se corrige a EUR pasa al control y nunca queda listo para emisión automática.
 UPDATE reservation_payments SET amount=300, currency='EUR' WHERE id=p_cur;
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id=p_cur; ASSERT q.circuito='control_moneda_extranjera' AND q.moneda='EUR' AND q.auto_estado='moneda_no_soportada_automaticamente', 'cambio de moneda';

 -- 8. USD en viaje nacional y USD de escuela: no se separan (siguen visibles en la cola operativa).
 INSERT INTO reservation_payments(id,reservation_id,alumno_id,amount,currency,status,reviewed_at) VALUES (p_usd_nac,r_nac,al,250,'USD','validado',now());
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id=p_usd_nac; ASSERT q.circuito='operativa' AND q.auto_estado='error_manual', 'USD viaje nacional operativo';
 INSERT INTO suscripciones(id,alumno_id,plan_id,mp_payment_id,mp_status,precio_final) VALUES ('50000000-0000-4000-8000-000000000002',al,'d0000000-0000-4000-8000-000000000001','mp-usd-1','approved',100);
 j := rebuild_facturacion_cola('2000-01-01');
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id='50000000-0000-4000-8000-000000000002'; ASSERT q.moneda='USD' AND q.circuito='operativa' AND q.auto_estado='error_manual', 'USD escuela operativo';

 -- 9. Facturada, excluida y en emisión: el cambio del pago no las toca.
 UPDATE reservation_payments SET amount=800 WHERE id='b0000000-0000-4000-8000-000000000002';
 UPDATE reservation_payments SET amount=200 WHERE id='b0000000-0000-4000-8000-000000000003';
 UPDATE facturacion_cola SET auto_estado='emitiendo' WHERE id='f0000000-0000-4000-8000-000000000001';
 UPDATE reservation_payments SET amount=90 WHERE id='b0000000-0000-4000-8000-000000000001';
 j := rebuild_facturacion_cola('2000-01-01');
 SELECT count(*) INTO n FROM facturacion_cola WHERE (id='f0000000-0000-4000-8000-000000000002' AND monto=900 AND estado='facturada' AND notas IS NULL)
   OR (id='f0000000-0000-4000-8000-000000000003' AND monto=300 AND estado='excluida' AND excluida_facturacion AND notas IS NULL)
   OR (id='f0000000-0000-4000-8000-000000000001' AND monto=100 AND auto_estado='emitiendo' AND notas IS NULL);
 ASSERT n=3, 'facturada/excluida/en emisión preservadas';
 SELECT count(*) INTO n FROM facturas WHERE estado='emitida' AND cae='12345678901234'; ASSERT n=1, 'comprobante intacto';

 -- 10. Nada del circuito de control puede ser tomado por la emisión automática (exige ARS y estado pendiente/reintentable).
 SELECT count(*) INTO n FROM facturacion_cola WHERE circuito='control_moneda_extranjera' AND (upper(moneda)='ARS' OR auto_estado IN ('pendiente','error_reintentable')); ASSERT n=0, 'control nunca automático';
 -- 11. El circuito es derivado: no se puede forzar a mano.
 UPDATE facturacion_cola SET circuito='control_moneda_extranjera' WHERE referencia_id=p_ars;
 SELECT circuito INTO q FROM facturacion_cola WHERE referencia_id=p_ars; ASSERT q.circuito='operativa', 'circuito no editable';
 -- 12. Los pagos de origen conservan sus importes.
 SELECT sum(amount) INTO s FROM reservation_payments WHERE id IN (p_split,p_part); ASSERT s=1208.75, 'pagos intactos';
 -- 13. Emisión automática en pesos: un comprobante sin emitir con el importe viejo bloquea el reintento automático.
 PERFORM set_config('test.emisor','ee000000-0000-4000-8000-000000000001',true);
 INSERT INTO reservation_payments(id,reservation_id,alumno_id,amount,currency,status,reviewed_at) VALUES (p_auto,r_nac,al,1000,'ARS','validado',now());
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id=p_auto; ASSERT q.auto_estado='pendiente', 'ARS automático listo: '||q.auto_estado||' '||coalesce(q.auto_motivo,'');
 INSERT INTO facturas(facturacion_cola_id,estado,monto,moneda) VALUES (q.id,'error',1000,'ARS');
 UPDATE facturacion_cola SET auto_estado='error_reintentable' WHERE id=q.id;
 UPDATE reservation_payments SET amount=800 WHERE id=p_auto;
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id=p_auto;
 ASSERT q.monto=800 AND q.auto_estado='error_manual' AND q.auto_motivo LIKE 'comprobante_desalineado%', 'comprobante viejo bloquea: '||q.auto_estado;
 SELECT count(*) INTO n FROM facturas WHERE facturacion_cola_id=q.id AND monto=1000 AND estado='error'; ASSERT n=1, 'comprobante sin modificar';
 -- Si comprobante y cobro coinciden, el reintento normal sigue disponible.
 UPDATE reservation_payments SET amount=1000 WHERE id=p_auto;
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id=p_auto; ASSERT q.auto_estado='pendiente' AND q.auto_motivo IS NULL, 'reintento normal';
 -- Invalidar, revalidar e invalidar de nuevo: siempre termina bloqueado.
 UPDATE reservation_payments SET status='informado' WHERE id=p_auto;
 UPDATE reservation_payments SET status='validado' WHERE id=p_auto;
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id=p_auto; ASSERT q.auto_estado='pendiente' AND q.auto_motivo IS NULL, 'revalidado limpio';
 UPDATE reservation_payments SET status='informado' WHERE id=p_auto;
 SELECT * INTO q FROM facturacion_cola WHERE referencia_id=p_auto; ASSERT q.auto_estado='error_manual' AND q.auto_motivo LIKE 'pago_fuente_no_vigente%', 'segunda invalidación bloquea';
 RAISE NOTICE 'FACT_CONTROL_ME_SQL_OK';
END $$;
