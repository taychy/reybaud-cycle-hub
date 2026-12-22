-- Prueba sintética: se corre SOLO en una base local descartable (ver trip_ad_measurement_ACTIVACION.md).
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
CREATE TABLE public.reservation_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reservation_id uuid, amount numeric, status text, anulado_at timestamptz, mp_payment_id text, obligation_amount_contract numeric, equivalent_amount_event_currency numeric, created_at timestamptz DEFAULT now());
CREATE TABLE public.trip_assisted_bookings(id uuid PRIMARY KEY, event_id uuid, receipt_hash text, created_at timestamptz DEFAULT now());
CREATE TABLE public.trip_assisted_reservations(booking_id uuid, reservation_id uuid);
\i sql/pending/trip_ad_measurement.sql

\set full '''11111111-1111-4111-8111-111111111111'''
\set mini '''22222222-2222-4222-8222-222222222222'''
\set off  '''33333333-3333-4333-8333-333333333333'''
\set sec  '''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'''
INSERT INTO events VALUES (:full, jsonb_build_object('ad_measurement', jsonb_build_object('enabled',true,'modality','full','since',now()-interval '1 hour','public_url','https://x.test/san-luis-2027?camp=full'))),
 (:mini, jsonb_build_object('ad_measurement', jsonb_build_object('enabled',true,'modality','mini','since',now()-interval '1 hour','public_url','https://x.test/san-luis-2027?camp=mini'))),
 (:off, '{}');
-- reservas: a (full, MP), b (mini, administrativo, sin consentimiento), h (histórica), o (evento sin medición)
INSERT INTO event_reservations(id,event_id,created_at) VALUES
 ('a0000000-0000-4000-8000-000000000001', :full, now()), ('b0000000-0000-4000-8000-000000000001', :mini, now()),
 ('c0000000-0000-4000-8000-000000000001', :full, now()-interval '2 days'), ('d0000000-0000-4000-8000-000000000001', :off, now());
INSERT INTO trip_assisted_bookings VALUES ('a1000000-0000-4000-8000-000000000001', :full, encode(extensions.digest(:sec,'sha256'),'hex'), now()),
 ('b1000000-0000-4000-8000-000000000001', :mini, encode(extensions.digest(:sec,'sha256'),'hex'), now());
INSERT INTO trip_assisted_reservations VALUES ('a1000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001'),('b1000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001');
INSERT INTO reservation_installments(reservation_id,installment_type,status,amount,currency)
 SELECT r, t::installment_type_enum, 'pendiente', a, 'ARS' FROM (VALUES
  ('a0000000-0000-4000-8000-000000000001'::uuid,'sena',585000),('a0000000-0000-4000-8000-000000000001','cuota',682500),
  ('b0000000-0000-4000-8000-000000000001','sena',300000),('c0000000-0000-4000-8000-000000000001','sena',585000),('d0000000-0000-4000-8000-000000000001','sena',585000)) v(r,t,a);

DO $$
DECLARE n integer; row record; j jsonb; sec text := repeat('a',64);
BEGIN
 -- alta con consentimiento: guarda solo la lista blanca
 j := record_trip_ad_booking('a1000000-0000-4000-8000-000000000001',sec,true,'{"utm_source":"ig","utm_campaign":"sl27","ad_id":"123","email":"x@y.com","utm_term":"a@b.com","ua":"UA"}');
 ASSERT j->>'event_id'='reserva.a1000000-0000-4000-8000-000000000001', 'event id estable';
 PERFORM record_trip_ad_booking('a1000000-0000-4000-8000-000000000001',sec,true,'{"utm_source":"otro"}'); -- reintento
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE event_name='reservation_created'; ASSERT n=1, 'un alta por reserva';
 SELECT * INTO row FROM trip_ad_conversions WHERE booking_id='a1000000-0000-4000-8000-000000000001';
 ASSERT row.attribution = '{"utm_source":"ig","utm_campaign":"sl27","ad_id":"123","ua":"UA"}'::jsonb, 'lista blanca: '||row.attribution::text;
 ASSERT row.modality='full' AND row.consent='granted' AND row.capi_status='retenido';
 ASSERT (record_trip_ad_booking('a1000000-0000-4000-8000-000000000001',repeat('b',64),true,'{}')->>'ok')='false', 'secreto inválido';
 -- sin consentimiento: sin atribución
 PERFORM record_trip_ad_booking('b1000000-0000-4000-8000-000000000001',sec,false,'{"utm_source":"ig"}');
 SELECT * INTO row FROM trip_ad_conversions WHERE booking_id='b1000000-0000-4000-8000-000000000001';
 ASSERT row.consent='denied' AND row.attribution='{}'::jsonb AND row.capi_status='omitido' AND row.modality='mini';

 -- seña parcial: sin compra
 INSERT INTO reservation_payments(reservation_id,amount,status,mp_payment_id) VALUES ('a0000000-0000-4000-8000-000000000001',200000,'validado','mp1');
 UPDATE reservation_installments SET status='parcial',paid_amount=200000 WHERE reservation_id='a0000000-0000-4000-8000-000000000001' AND installment_type='sena';
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE event_name='purchase'; ASSERT n=0, 'parcial no compra';
 -- cuota pagada sin seña completa: sin compra
 UPDATE reservation_installments SET status='pagada',paid_amount=682500 WHERE reservation_id='a0000000-0000-4000-8000-000000000001' AND installment_type='cuota';
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE event_name='purchase'; ASSERT n=0, 'cuota no compra';
 -- seña marcada pagada sin dinero validado suficiente (comprobante pendiente): sin compra
 INSERT INTO reservation_payments(reservation_id,amount,status,mp_payment_id) VALUES ('a0000000-0000-4000-8000-000000000001',385000,'pendiente_verificacion','mp2');
 UPDATE reservation_installments SET status='pagada',paid_amount=585000 WHERE reservation_id='a0000000-0000-4000-8000-000000000001' AND installment_type='sena';
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE event_name='purchase'; ASSERT n=0, 'sin validar no compra';
 -- se valida (Mercado Pago): una compra por el valor de la seña, no del total cobrado
 UPDATE reservation_payments SET status='validado' WHERE mp_payment_id='mp2';
 SELECT * INTO row FROM trip_ad_conversions WHERE event_name='purchase';
 ASSERT row.meta_event_id='purchase.a0000000-0000-4000-8000-000000000001' AND row.value=585000 AND row.currency='ARS' AND row.source='mercadopago'
   AND row.modality='full' AND row.consent='granted' AND row.attribution->>'utm_campaign'='sl27', 'compra MP';
 -- reintentos, cuotas y pagos posteriores: sigue siendo una
 UPDATE reservation_installments SET paid_amount=paid_amount WHERE reservation_id='a0000000-0000-4000-8000-000000000001';
 INSERT INTO reservation_payments(reservation_id,amount,status,mp_payment_id) VALUES ('a0000000-0000-4000-8000-000000000001',682500,'validado','mp3');
 PERFORM _trip_ad_record_purchase('a0000000-0000-4000-8000-000000000001');
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE event_name='purchase'; ASSERT n=1, 'una sola compra';

 -- pago administrativo (Mini, sin consentimiento): registro interno sí, salida a Meta omitida
 UPDATE reservation_installments SET status='pagada',paid_amount=300000 WHERE reservation_id='b0000000-0000-4000-8000-000000000001';
 INSERT INTO reservation_payments(reservation_id,amount,status) VALUES ('b0000000-0000-4000-8000-000000000001',300000,'validado');
 SELECT * INTO row FROM trip_ad_conversions WHERE reservation_id='b0000000-0000-4000-8000-000000000001';
 ASSERT row.source='administrativo' AND row.value=300000 AND row.modality='mini' AND row.consent='denied' AND row.capi_status='omitido' AND row.attribution='{}'::jsonb, 'compra admin';
 -- histórica y evento sin medición: nada
 UPDATE reservation_installments SET status='pagada',paid_amount=585000 WHERE reservation_id IN ('c0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001');
 INSERT INTO reservation_payments(reservation_id,amount,status) VALUES ('c0000000-0000-4000-8000-000000000001',585000,'validado'),('d0000000-0000-4000-8000-000000000001',585000,'validado');
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE event_name='purchase'; ASSERT n=2, 'histórica/apagado no cuentan';

 -- consulta del navegador: solo con consentimiento y secreto válido
 ASSERT jsonb_array_length(get_trip_ad_purchases('a1000000-0000-4000-8000-000000000001',sec))=1;
 ASSERT get_trip_ad_purchases('a1000000-0000-4000-8000-000000000001',sec)->0->>'event_id'='purchase.a0000000-0000-4000-8000-000000000001';
 ASSERT jsonb_array_length(get_trip_ad_purchases('b1000000-0000-4000-8000-000000000001',sec))=0;
 ASSERT jsonb_array_length(get_trip_ad_purchases('a1000000-0000-4000-8000-000000000001',repeat('c',64)))=0;
 -- retiro del consentimiento: borra atribución de alta y compra
 PERFORM record_trip_ad_booking('a1000000-0000-4000-8000-000000000001',sec,false,'{}');
 SELECT count(*) INTO n FROM trip_ad_conversions WHERE booking_id='a1000000-0000-4000-8000-000000000001' AND (consent<>'denied' OR attribution<>'{}'::jsonb OR capi_status<>'omitido');
 ASSERT n=0, 'retiro';
 ASSERT jsonb_array_length(get_trip_ad_purchases('a1000000-0000-4000-8000-000000000001',sec))=0;
 -- un fallo del registro nunca rompe el pago
 ALTER TABLE trip_ad_conversions RENAME TO trip_ad_conversions_x;
 INSERT INTO reservation_payments(reservation_id,amount,status) VALUES ('b0000000-0000-4000-8000-000000000001',1,'validado');
 ALTER TABLE trip_ad_conversions_x RENAME TO trip_ad_conversions;
 RAISE NOTICE 'TRIP_AD_SQL_OK';
END $$;
\i sql/pending/trip_ad_measurement_rollback.sql
