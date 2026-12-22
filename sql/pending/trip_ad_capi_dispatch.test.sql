-- Prueba sintética: SOLO en una base local descartable. Debe imprimir TRIP_AD_CAPI_SQL_OK.
\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto SCHEMA extensions; CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';
CREATE TYPE public.app_role AS ENUM ('admin','alumno');
CREATE FUNCTION public.has_role(uuid, public.app_role) RETURNS boolean LANGUAGE sql AS 'SELECT false';
CREATE TYPE public.installment_type_enum AS ENUM ('sena','cuota');
CREATE TABLE public.events(id uuid PRIMARY KEY, metadata jsonb DEFAULT '{}');
CREATE TABLE public.event_reservations(id uuid PRIMARY KEY, event_id uuid, created_at timestamptz DEFAULT now(), cancelled_at timestamptz, estado text);
CREATE TABLE public.reservation_installments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reservation_id uuid, installment_type public.installment_type_enum, status text, amount numeric, paid_amount numeric DEFAULT 0, condoned_amount numeric, currency text);
CREATE TABLE public.reservation_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reservation_id uuid, installment_id uuid, amount numeric, status text, anulado_at timestamptz, mp_payment_id text, obligation_amount_contract numeric, equivalent_amount_event_currency numeric, created_at timestamptz DEFAULT now());
CREATE TABLE public.trip_assisted_bookings(id uuid PRIMARY KEY, event_id uuid, receipt_hash text, created_at timestamptz DEFAULT now());
CREATE TABLE public.trip_assisted_reservations(booking_id uuid, reservation_id uuid);
\i sql/pending/trip_ad_measurement.sql
\i sql/pending/trip_ad_capi_dispatch.sql
\i sql/pending/trip_ad_capi_dispatch.sql

\set full '''408a8eb8-fb62-4a50-ad6d-040bd5716797'''
\set mini '''5380df24-6bbf-4d25-81cd-a1ab2b41bd94'''
INSERT INTO events VALUES (:full, jsonb_build_object('ad_measurement', jsonb_build_object('enabled',true,'modality','full','since',now()-interval '1 hour','public_url','https://reybaud-app.com/san-luis-2027?camp=full'))),
 (:mini, jsonb_build_object('ad_measurement', jsonb_build_object('enabled',true,'modality','mini','since',now()-interval '1 hour','public_url','https://reybaud-app.com/san-luis-2027?camp=mini')));
-- a: Full por Mercado Pago · b: Mini administrativa · c: Full, retira el permiso antes de pagar
INSERT INTO event_reservations(id,event_id) VALUES ('a0000000-0000-4000-8000-000000000001', :full), ('b0000000-0000-4000-8000-000000000001', :mini), ('c0000000-0000-4000-8000-000000000001', :full);
INSERT INTO trip_assisted_bookings SELECT (l||'1000000-0000-4000-8000-000000000001')::uuid, e, encode(extensions.digest(repeat('a',64),'sha256'),'hex'), now()
  FROM (VALUES ('a',:full::uuid),('b',:mini::uuid),('c',:full::uuid)) v(l,e);
INSERT INTO trip_assisted_reservations SELECT (l||'1000000-0000-4000-8000-000000000001')::uuid, (l||'0000000-0000-4000-8000-000000000001')::uuid FROM (VALUES ('a'),('b'),('c')) v(l);
INSERT INTO reservation_installments(reservation_id,installment_type,status,amount,currency)
 SELECT (l||'0000000-0000-4000-8000-000000000001')::uuid, t::installment_type_enum, 'pendiente', a, 'ARS'
   FROM (VALUES ('a','sena',585000),('a','cuota',682500),('b','sena',300000),('b','cuota',350000),('c','sena',585000)) v(l,t,a);

DO $$
DECLARE n integer; row record; sec text := repeat('a',64);
 a_b uuid := 'a1000000-0000-4000-8000-000000000001'; a_r uuid := 'a0000000-0000-4000-8000-000000000001';
 b_b uuid := 'b1000000-0000-4000-8000-000000000001'; b_r uuid := 'b0000000-0000-4000-8000-000000000001';
 c_b uuid := 'c1000000-0000-4000-8000-000000000001'; c_r uuid := 'c0000000-0000-4000-8000-000000000001';
BEGIN
 -- reservas con consentimiento (y reintento duplicado)
 PERFORM record_trip_ad_booking(a_b,sec,true,'{"utm_campaign":"sl27","ua":"UA","fbp":"fb.1.1.2"}');
 PERFORM record_trip_ad_booking(a_b,sec,true,'{"utm_campaign":"otra"}');
 PERFORM record_trip_ad_booking(b_b,sec,true,'{"ua":"UA"}');
 PERFORM record_trip_ad_booking(c_b,sec,true,'{"ua":"UA"}');
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE event_name='reservation_created' AND capi_status='retenido' AND capi_claimed_at IS NULL; ASSERT n=3, 'tres altas en cola';

 -- Full: seña íntegra por Mercado Pago (+ cuota y pago repetido: una sola compra por el valor de la seña)
 INSERT INTO reservation_payments(reservation_id,amount,status,mp_payment_id) VALUES (a_r,585000,'validado','mp1');
 UPDATE reservation_installments SET status='pagada',paid_amount=amount WHERE reservation_id=a_r AND installment_type='sena';
 INSERT INTO reservation_payments(reservation_id,amount,status,mp_payment_id) VALUES (a_r,682500,'validado','mp2');
 UPDATE reservation_installments SET status='pagada',paid_amount=amount WHERE reservation_id=a_r AND installment_type='cuota';
 UPDATE reservation_payments SET status='validado' WHERE mp_payment_id='mp1';
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE event_name='purchase' AND reservation_id=a_r; ASSERT n=1, 'una compra Full';
 SELECT * INTO row FROM trip_ad_conversions WHERE meta_event_id='purchase.'||a_r;
 ASSERT row.value=585000 AND row.source='mercadopago' AND row.modality='full' AND row.capi_status='retenido' AND row.consent='granted', 'compra MP Full';

 -- Mini: seña íntegra administrativa; la cuota posterior no suma
 UPDATE reservation_installments SET status='pagada',paid_amount=amount WHERE reservation_id=b_r AND installment_type='sena';
 INSERT INTO reservation_payments(reservation_id,amount,status) VALUES (b_r,300000,'validado');
 INSERT INTO reservation_payments(reservation_id,amount,status) VALUES (b_r,350000,'validado');
 UPDATE reservation_installments SET status='pagada',paid_amount=amount WHERE reservation_id=b_r AND installment_type='cuota';
 SELECT * INTO row FROM trip_ad_conversions WHERE meta_event_id='purchase.'||b_r;
 ASSERT row.value=300000 AND row.source='administrativo' AND row.modality='mini' AND row.capi_status='retenido', 'compra admin Mini';
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE event_name='purchase'; ASSERT n=2, 'cuotas no cuentan';

 -- Verificación final sin efectos sobre las inscripciones.
 ASSERT NOT has_function_privilege('anon','public.trip_ad_ready_for_delivery(uuid)','EXECUTE');
 ASSERT NOT has_function_privilege('authenticated','public.trip_ad_ready_for_delivery(uuid)','EXECUTE');
 ASSERT has_function_privilege('service_role','public.trip_ad_ready_for_delivery(uuid)','EXECUTE');
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE trip_ad_ready_for_delivery(id);
 ASSERT n=5, 'tres reservas, dos señas';
 ASSERT jsonb_array_length(get_trip_ad_purchases(a_b,sec))=1;
 ASSERT jsonb_array_length(get_trip_ad_purchases(a_b,repeat('x',64)))=0;
 UPDATE reservation_payments SET installment_id=(SELECT id FROM reservation_installments WHERE reservation_id=a_r AND installment_type='cuota') WHERE mp_payment_id='mp2';
 UPDATE reservation_payments SET anulado_at=now() WHERE mp_payment_id='mp1';
 ASSERT NOT trip_ad_ready_for_delivery((SELECT id FROM trip_ad_conversions WHERE reservation_id=a_r)), 'la cuota no reemplaza una seña anulada';
 ASSERT jsonb_array_length(get_trip_ad_purchases(a_b,sec))=0;
 UPDATE reservation_payments SET anulado_at=NULL WHERE mp_payment_id='mp1';
 UPDATE event_reservations SET cancelled_at=now() WHERE id=b_r;
 ASSERT jsonb_array_length(get_trip_ad_purchases(b_b,sec))=0, 'reserva cancelada';
 UPDATE event_reservations SET cancelled_at=NULL WHERE id=b_r;
 ASSERT jsonb_array_length(get_trip_ad_purchases(b_b,sec))=1;
 -- toma concurrente: de dos ejecuciones con la misma lectura, una sola obtiene la fila
 UPDATE trip_ad_conversions SET capi_claimed_at=now(), capi_attempts=1 WHERE meta_event_id='purchase.'||a_r AND capi_status='retenido' AND consent='granted' AND capi_attempts=0 AND capi_claimed_at IS NULL;
 GET DIAGNOSTICS n = ROW_COUNT; ASSERT n=1, 'primera toma';
 ASSERT jsonb_array_length(get_trip_ad_purchases(a_b,sec))=0, 'en curso';
 UPDATE trip_ad_conversions SET capi_claimed_at=now(), capi_attempts=1 WHERE meta_event_id='purchase.'||a_r AND capi_status='retenido' AND consent='granted' AND capi_attempts=0 AND capi_claimed_at IS NULL;
 GET DIAGNOSTICS n = ROW_COUNT; ASSERT n=0, 'segunda toma rechazada';
 UPDATE trip_ad_conversions SET capi_status='enviado', capi_sent_at=now(), capi_claimed_at=NULL WHERE meta_event_id='purchase.'||a_r;

 ASSERT jsonb_array_length(get_trip_ad_purchases(a_b,sec))=0, 'no repetir venta al volver';
 ASSERT NOT trip_ad_ready_for_delivery((SELECT id FROM trip_ad_conversions WHERE reservation_id=a_r));
 -- retiro desde el navegador: ids desconocidos, vacíos o excesivos no hacen nada
 PERFORM revoke_trip_ad_consent(ARRAY['reserva.99999999-9999-4999-8999-999999999999']);
 PERFORM revoke_trip_ad_consent(ARRAY[]::text[]); PERFORM revoke_trip_ad_consent(NULL);
 PERFORM revoke_trip_ad_consent((SELECT array_agg('reserva.'||a_b) FROM generate_series(1,51)));
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE consent<>'granted'; ASSERT n=0, 'retiro inválido no cambia nada';
 -- retiro real de a: alta y compra quedan sin permiso ni atribución; lo ya enviado conserva su estado
 PERFORM revoke_trip_ad_consent(ARRAY['reserva.'||a_b]);
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE booking_id=a_b AND consent='denied' AND attribution='{}'::jsonb AND capi_claimed_at IS NULL; ASSERT n=2, 'retiro alcanza alta y compra';
 SELECT capi_status INTO row FROM trip_ad_conversions WHERE meta_event_id='reserva.'||a_b; ASSERT row.capi_status='omitido', 'alta fuera de cola';
 SELECT capi_status INTO row FROM trip_ad_conversions WHERE meta_event_id='purchase.'||a_r; ASSERT row.capi_status='enviado', 'enviado no se reescribe';
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE booking_id=b_b AND consent='granted'; ASSERT n=2, 'otras reservas intactas';
 -- no se reactiva sin la decisión de la persona
 PERFORM record_trip_ad_booking(a_b,sec,true,'{"utm_campaign":"x"}');
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE booking_id=a_b AND consent='granted'; ASSERT n=0, 'sin reactivación';
 -- c retira antes de pagar: la compra nace fuera de la cola
 PERFORM revoke_trip_ad_consent(ARRAY['reserva.'||c_b]);
 UPDATE reservation_installments SET status='pagada',paid_amount=amount WHERE reservation_id=c_r;
 INSERT INTO reservation_payments(reservation_id,amount,status,mp_payment_id) VALUES (c_r,585000,'validado','mp9');
 SELECT * INTO row FROM trip_ad_conversions WHERE meta_event_id='purchase.'||c_r;
 ASSERT row.consent='denied' AND row.capi_status='omitido' AND row.attribution='{}'::jsonb, 'compra posterior al retiro';
 -- retiro por identificador de compra (Mini)
 PERFORM revoke_trip_ad_consent(ARRAY['purchase.'||b_r]);
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE consent='granted' OR capi_status='retenido'; ASSERT n=0, 'cola vacía tras retiros';
 ASSERT NOT has_function_privilege('anon','public._trip_ad_record_purchase(uuid)','EXECUTE') AND has_function_privilege('anon','public.revoke_trip_ad_consent(text[])','EXECUTE');
 RAISE NOTICE 'TRIP_AD_CAPI_SQL_OK';
END $$;
\i sql/pending/trip_ad_capi_dispatch_rollback.sql
\i sql/pending/trip_ad_measurement_rollback.sql
