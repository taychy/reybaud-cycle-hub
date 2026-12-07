-- Venta asistida con instrucciones de pago inmediatas (sin validación administrativa previa ni vencimiento automático).
-- Parametrizado por alojamiento compartido; por defecto apagado: otros viajes conservan validación y vigencia.
ALTER TABLE public.trip_capacity_pools ADD COLUMN IF NOT EXISTS assisted_direct_payment boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.trip_capacity_pools.assisted_direct_payment IS 'true: la reserva asistida con condiciones aceptadas y cupo comprobado habilita de inmediato las instrucciones de pago; sin validación manual previa ni cancelación automática por vigencia. La confirmación sigue exigiendo ingreso acreditado.';

-- Fecha técnica de la reserva: con pago directo se conserva hasta el fin del camp (no hay caducidad comercial).
CREATE OR REPLACE FUNCTION public._trip_assisted_expiry(p_pool_id uuid,p_event_id uuid) RETURNS timestamptz LANGUAGE sql STABLE SET search_path TO 'public' AS $$
 SELECT CASE WHEN p.assisted_direct_payment THEN ((e.check_out+1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires') ELSE now()+make_interval(hours=>p.assisted_validity_hours) END
 FROM public.trip_capacity_pools p JOIN public.trip_capacity_events e ON e.pool_id=p.id WHERE p.id=p_pool_id AND e.event_id=p_event_id $$;
REVOKE ALL ON FUNCTION public._trip_assisted_expiry(uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.admin_trip_assisted_mode(p_event_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_build_object('requires_validation',NOT p.assisted_direct_payment,'no_expiry',p.assisted_direct_payment) FROM public.trip_capacity_events e JOIN public.trip_capacity_pools p ON p.id=e.pool_id WHERE e.event_id=p_event_id),jsonb_build_object('requires_validation',true,'no_expiry',false)); END $$;
REVOKE ALL ON FUNCTION public.admin_trip_assisted_mode(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_trip_assisted_mode(uuid) TO authenticated,service_role;

-- Parches verificados: cada fragmento debe existir exactamente una vez en la función vigente; si no, todo se revierte.
CREATE FUNCTION pg_temp.patch_fn(fn regprocedure,VARIADIC pairs text[]) RETURNS void LANGUAGE plpgsql AS $$ DECLARE d text:=pg_get_functiondef(fn);i integer:=1;hits integer; BEGIN
 WHILE i<array_length(pairs,1) LOOP
  hits:=(length(d)-length(replace(d,pairs[i],'')))/length(pairs[i]);
  IF hits<>1 THEN RAISE EXCEPTION 'Parche no aplicable en % (% coincidencias): %',fn,hits,left(pairs[i],80); END IF;
  d:=replace(d,pairs[i],pairs[i+1]);i:=i+2;
 END LOOP;
 EXECUTE d; END $$;

SELECT pg_temp.patch_fn('public._trip_assisted_receipt(uuid)'::regprocedure,
 $a$'validated',b.validated_at IS NOT NULL,$a$, $b$'validated',b.validated_at IS NOT NULL,'requires_validation',NOT pl.assisted_direct_payment,'no_expiry',pl.assisted_direct_payment,$b$,
 $a$CASE WHEN b.validated_at IS NOT NULL AND (b.expires_at>now() OR $a$, $b$CASE WHEN (b.validated_at IS NOT NULL OR pl.assisted_direct_payment) AND (pl.assisted_direct_payment OR b.expires_at>now() OR $b$,
 $a$FROM public.trip_assisted_bookings b JOIN public.events e ON e.id=b.event_id WHERE b.id=p_booking_id$a$, $b$FROM public.trip_assisted_bookings b JOIN public.events e ON e.id=b.event_id JOIN public.trip_capacity_pools pl ON pl.id=b.pool_id WHERE b.id=p_booking_id$b$);

SELECT pg_temp.patch_fn('public.get_trip_assisted_offer(uuid,uuid)'::regprocedure,
 $a$SELECT e.*,p.assisted_sale_enabled,p.assisted_validity_hours INTO c$a$, $b$SELECT e.*,p.assisted_sale_enabled,p.assisted_validity_hours,p.assisted_direct_payment INTO c$b$,
 $a$'validity_hours',c.assisted_validity_hours,$a$, $b$'validity_hours',c.assisted_validity_hours,'no_expiry',c.assisted_direct_payment,'requires_validation',NOT c.assisted_direct_payment,$b$);

SELECT pg_temp.patch_fn('public.submit_trip_assisted_booking(uuid,text,uuid,uuid,jsonb,text,text,text,boolean,boolean,text)'::regprocedure,
 $a$SELECT e.*,p.assisted_validity_hours INTO c$a$, $b$SELECT e.*,p.assisted_validity_hours,p.assisted_direct_payment INTO c$b$,
 $a$WHERE bk.pool_id=c.pool_id AND bk.expires_at<now() AND NOT EXISTS$a$, $b$WHERE NOT c.assisted_direct_payment AND bk.pool_id=c.pool_id AND bk.expires_at<now() AND NOT EXISTS$b$,
 $a$now()+make_interval(hours=>c.assisted_validity_hours));$a$, $b$public._trip_assisted_expiry(c.pool_id,p_event_id));$b$,
 $a$'Reserva asistida con condiciones aceptadas, pendiente de validación y seña'$a$, $b$CASE WHEN c.assisted_direct_payment THEN 'Reserva asistida con condiciones aceptadas y cupo comprobado; instrucciones de pago habilitadas, pendiente de seña' ELSE 'Reserva asistida con condiciones aceptadas, pendiente de validación y seña' END$b$,
 $a$'terms_version',terms->>'version','sin_pago',true)$a$, $b$'terms_version',terms->>'version','sin_pago',true,'instrucciones_pago_inmediatas',c.assisted_direct_payment,'identidad_verificada_por_administracion',false)$b$,
 $a$'titulo','Nueva reserva San Luis pendiente de validación y seña'$a$, $b$'titulo',CASE WHEN c.assisted_direct_payment THEN 'Nueva reserva San Luis · pendiente de seña (instrucciones de pago ya habilitadas)' ELSE 'Nueva reserva San Luis pendiente de validación y seña' END$b$);

SELECT pg_temp.patch_fn('public.admin_register_trip_assisted_payment(uuid,uuid,numeric,text,text,date,text)'::regprocedure,
 $a$IF b.validated_at IS NULL OR (b.expires_at<now() AND NOT EXISTS($a$, $b$IF (b.validated_at IS NULL AND NOT capacity.assisted_direct_payment) OR (NOT capacity.assisted_direct_payment AND b.expires_at<now() AND NOT EXISTS($b$);

SELECT pg_temp.patch_fn('public._trip_assisted_reservation_row(public.event_reservations,public.event_reservations,text)'::regprocedure,
 $a$SELECT bk.*,p.assisted_sale_enabled INTO b$a$, $b$SELECT bk.*,p.assisted_sale_enabled,p.assisted_direct_payment INTO b$b$,
 $a$IF b.validated_at IS NULL OR paid<=0 OR$a$, $b$IF (b.validated_at IS NULL AND NOT b.assisted_direct_payment) OR paid<=0 OR$b$);

SELECT pg_temp.patch_fn('public._trip_assisted_reopen_expired(uuid)'::regprocedure,
 $a$new_exp:=now()+make_interval(hours=>hours);$a$, $b$new_exp:=public._trip_assisted_expiry(b.pool_id,b.event_id);$b$);

-- >>> DATA
-- Orden explícita de Scarlett Tayná (07/12/2026): Camp completo y Mini San Luis enero 2027, reservas nuevas y activas anteriores.
DO $$ DECLARE pool uuid:='07180718-2027-4027-8027-000000000039';evs uuid[]:=ARRAY['408a8eb8-fb62-4a50-ad6d-040bd5716797','5380df24-6bbf-4d25-81cd-a1ab2b41bd94']::uuid[];
 old_p text:='La reserva identifica cada participante y retiene sus plazas por 48 horas, pendiente de seña. Administración valida identidad, autorización y distribución del alojamiento antes de habilitar instrucciones reales de transferencia de Eventos y Viajes. El efectivo se acredita solo por administración con constancia. No hay cobro automático ni confirmación por adjuntar un comprobante. Una reserva sin pagos acreditados puede caducar al vencer su vigencia. No transferir después del vencimiento sin consultar primero.';
 new_p text:='La reserva identifica cada participante y retiene sus plazas, pendiente de seña, sin vencimiento automático. Al registrarla con estas condiciones aceptadas y el cupo comprobado se habilitan de inmediato, en el enlace privado de la reserva, las instrucciones de transferencia de Eventos y Viajes. El efectivo se acredita solo por administración con constancia. No hay cobro automático ni confirmación por adjuntar un comprobante: la reserva queda confirmada únicamente cuando administración acredita el ingreso real.';
 new_v text:='san-luis-asistida-20261207-v3';pay_before bigint;inst_before text;n integer; BEGIN
 IF (SELECT count(*) FROM public.trip_capacity_events WHERE pool_id=pool AND event_id=ANY(evs))<>2 OR (SELECT count(*) FROM public.trip_capacity_events WHERE pool_id=pool)<>2 THEN RAISE EXCEPTION 'Alcance inesperado del alojamiento compartido'; END IF;
 -- Reapertura idempotente: Tamara y Pablo ya deben estar activas; no se reabre ni se duplica nada.
 IF (SELECT count(*) FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id IN ('df0844d7-d94d-4101-8124-e582c262bd34','e1ff3a63-900b-400a-b56a-114ef14517af') AND r.reservation_status='pendiente_pago' AND r.cancelled_at IS NULL)<>2 THEN RAISE EXCEPTION 'Las dos reservas recuperadas no están activas; revisar antes de continuar'; END IF;
 SELECT count(*) INTO pay_before FROM public.reservation_payments p JOIN public.trip_assisted_reservations l ON l.reservation_id=p.reservation_id;
 SELECT md5(string_agg(i.id::text||i.amount||i.due_date||i.status||coalesce(i.paid_amount,0),'|' ORDER BY i.id)) INTO inst_before FROM public.reservation_installments i JOIN public.trip_assisted_reservations l ON l.reservation_id=i.reservation_id;
 UPDATE public.trip_capacity_pools SET assisted_direct_payment=true WHERE id=pool;
 -- Reservas activas anteriores: sin vencimiento automático; no se completa validated_by/validated_at ni se certifica identidad.
 WITH act AS (SELECT b.id,b.expires_at old_exp,public._trip_assisted_expiry(b.pool_id,b.event_id) new_exp FROM public.trip_assisted_bookings b WHERE b.pool_id=pool
   AND EXISTS(SELECT 1 FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL AND r.reservation_status NOT IN ('cancelada','rechazada'))
   AND NOT EXISTS(SELECT 1 FROM public.trip_assisted_history h WHERE h.booking_id=b.id AND h.action='pago_directo_habilitado')),
 upd AS (UPDATE public.trip_assisted_bookings b SET expires_at=act.new_exp FROM act WHERE b.id=act.id RETURNING b.id)
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details)
  SELECT act.id,NULL,'pago_directo_habilitado',jsonb_build_object('authority','Orden explícita de Scarlett Tayná · 07/12/2026','previous_expires_at',act.old_exp,'new_expires_at',act.new_exp,'sin_vencimiento_automatico',true,'sin_validacion_administrativa',true,'identity_verified',false,'sin_pago',true) FROM act JOIN upd ON upd.id=act.id;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>3 THEN RAISE EXCEPTION 'Se esperaban 3 reservas activas, hubo %',n; END IF;
 UPDATE public.admin_notification_events ev SET payload=jsonb_set(payload,'{titulo}',to_jsonb('Reserva San Luis · pendiente de seña (instrucciones de pago ya habilitadas)'::text))
  WHERE tipo='trip_assisted_booking' AND payload->>'titulo'='Nueva reserva San Luis pendiente de validación y seña' AND EXISTS(SELECT 1 FROM public.trip_assisted_history h WHERE h.booking_id=(ev.payload->>'booking_id')::uuid AND h.action='pago_directo_habilitado');
 -- Condiciones v3 para reservas nuevas; la versión anterior queda archivada y las aceptaciones ya registradas no se tocan.
 UPDATE public.events SET metadata=jsonb_set(metadata,'{assisted_sale,terms}',jsonb_build_object('version',new_v,'title',metadata->'assisted_sale'->'terms'->'title','text',replace(metadata->'assisted_sale'->'terms'->>'text',old_p,new_p),
   'history',coalesce(metadata->'assisted_sale'->'terms'->'history','[]'::jsonb)||jsonb_build_array(jsonb_build_object('version',metadata->'assisted_sale'->'terms'->'version','title',metadata->'assisted_sale'->'terms'->'title','text',metadata->'assisted_sale'->'terms'->'text','archived_at',now()))))
  WHERE id=ANY(evs) AND metadata->'assisted_sale'->'terms'->>'version'='san-luis-asistida-20261129-v2' AND position(old_p in metadata->'assisted_sale'->'terms'->>'text')>0;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>2 OR EXISTS(SELECT 1 FROM public.events WHERE id=ANY(evs) AND (metadata->'assisted_sale'->'terms'->>'text' ILIKE '%48 horas%' OR metadata->'assisted_sale'->'terms'->>'version'<>new_v)) THEN RAISE EXCEPTION 'Condiciones no actualizadas como se esperaba'; END IF;
 IF EXISTS(SELECT 1 FROM public.trip_assisted_bookings WHERE pool_id=pool AND validated_at IS NOT NULL) THEN RAISE EXCEPTION 'No debe existir validación administrativa registrada por este cambio'; END IF;
 IF pay_before<>(SELECT count(*) FROM public.reservation_payments p JOIN public.trip_assisted_reservations l ON l.reservation_id=p.reservation_id) OR inst_before IS DISTINCT FROM (SELECT md5(string_agg(i.id::text||i.amount||i.due_date||i.status||coalesce(i.paid_amount,0),'|' ORDER BY i.id)) FROM public.reservation_installments i JOIN public.trip_assisted_reservations l ON l.reservation_id=i.reservation_id) THEN RAISE EXCEPTION 'Pagos o cuotas alterados'; END IF;
END $$;
