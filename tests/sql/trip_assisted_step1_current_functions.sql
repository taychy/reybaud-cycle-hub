-- Read-only structure snapshot, 07/12/2026; disposable PostgreSQL only.
CREATE OR REPLACE FUNCTION public._trip_assisted_reservation_row(n event_reservations, o event_reservations, op text)
 RETURNS event_reservations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b record;ctx text:=current_setting('app.trip_assisted',true);paid numeric;expected numeric;
BEGIN
 SELECT bk.*,p.assisted_sale_enabled INTO b FROM public.trip_assisted_reservations l JOIN public.trip_assisted_bookings bk ON bk.id=l.booking_id JOIN public.trip_capacity_pools p ON p.id=bk.pool_id WHERE l.reservation_id=CASE WHEN op='DELETE' THEN o.id ELSE n.id END;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva sin origen asistido'; END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=b.pool_id FOR UPDATE;
 IF op='DELETE' THEN RAISE EXCEPTION 'Conservá la reserva y su historial'; END IF;
 SELECT coalesce(sum(amount),0) INTO paid FROM public.reservation_payments WHERE reservation_id=n.id AND status='validado' AND anulado_at IS NULL;
 IF op='INSERT' THEN
  IF ctx IS DISTINCT FROM b.id::text OR NOT b.assisted_sale_enabled OR n.event_id<>b.event_id OR n.package_id<>b.package_id OR n.created_by<>'public_assisted' OR n.alumno_id IS DISTINCT FROM public._trip_assisted_verified_holder(n.external_email,(SELECT attendee_index FROM public.trip_assisted_reservations WHERE reservation_id=n.id)) OR (n.alumno_id IS NOT NULL AND n.external_participant_id IS NOT NULL) OR n.amount_paid<>0 OR n.confirmed_at IS NOT NULL OR n.reservation_status<>'pendiente_pago' OR NOT n.accepted_terms OR n.terminos_pendientes OR n.terminos_snapshot->>'booking_id'<>b.id::text THEN RAISE EXCEPTION 'Alta asistida inconsistente'; END IF;
 ELSE
  IF (n.created_by,n.event_id,n.package_id,CASE WHEN public._trip_assisted_identity_link_allowed(n,o) THEN o.alumno_id ELSE n.alumno_id END,n.external_participant_id,n.external_email,n.external_first_name,n.external_last_name,n.amount_total,n.price_snapshot,n.currency_snapshot,n.moneda,n.monto,n.payment_plan_id,n.payment_plan_snapshot,n.accepted_terms,n.terminos_pendientes,n.terminos_snapshot,n.terminos_aceptados_at,n.terminos_version_aceptada) IS DISTINCT FROM (o.created_by,o.event_id,o.package_id,o.alumno_id,o.external_participant_id,o.external_email,o.external_first_name,o.external_last_name,o.amount_total,o.price_snapshot,o.currency_snapshot,o.moneda,o.monto,o.payment_plan_id,o.payment_plan_snapshot,o.accepted_terms,o.terminos_pendientes,o.terminos_snapshot,o.terminos_aceptados_at,o.terminos_version_aceptada) THEN RAISE EXCEPTION 'Identidad, precio, condiciones y plan son inmutables'; END IF;
  IF o.cancelled_at IS NOT NULL AND (n.cancelled_at,n.reservation_status) IS DISTINCT FROM (o.cancelled_at,o.reservation_status) THEN RAISE EXCEPTION 'No se reactiva una reserva cancelada'; END IF;
  IF (n.cancelled_at,n.reservation_status) IS DISTINCT FROM (o.cancelled_at,o.reservation_status) THEN
   IF n.reservation_status='cancelada' THEN
    IF ctx IS DISTINCT FROM b.id::text OR (paid>0 AND (auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())))) THEN RAISE EXCEPTION 'Cancelación solo por circuito auditado'; END IF;
   ELSIF n.reservation_status<>'confirmada' OR ctx IS DISTINCT FROM b.id::text THEN RAISE EXCEPTION 'Estado solo por acreditación auditada'; END IF;
  END IF;
 END IF;
 IF n.estado IS DISTINCT FROM n.reservation_status OR n.payment_status IS DISTINCT FROM (CASE WHEN paid<=0 THEN 'no_informado' WHEN paid>=n.amount_total THEN 'pago_validado' ELSE 'parcial' END) THEN RAISE EXCEPTION 'Estado debe reflejar reserva y dinero acreditado'; END IF;
 IF n.amount_paid IS DISTINCT FROM paid OR n.balance_due IS DISTINCT FROM greatest(0,n.amount_total-paid) THEN RAISE EXCEPTION 'Saldo debe coincidir con pagos reales del evento'; END IF;
 IF n.reservation_status='confirmada' OR n.confirmed_at IS NOT NULL THEN
  SELECT coalesce(sum(amount) FILTER(WHERE installment_type='sena' OR due_date<=(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date),0) INTO expected FROM public.reservation_installments WHERE reservation_id=n.id;
  IF b.validated_at IS NULL OR paid<=0 OR (o.confirmed_at IS NULL AND paid<expected) THEN RAISE EXCEPTION 'Confirmación exige validación administrativa y seña/vencidos acreditados'; END IF;
 END IF;
 RETURN n;
END $function$;

CREATE OR REPLACE FUNCTION public._trip_native_due_amount(p_reservation_id uuid, p_date date)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT least(coalesce(r.balance_due,r.amount_total,0),coalesce(sum(greatest(0,coalesce(i.balance_due,i.amount-coalesce(i.paid_amount,0)))) FILTER(WHERE i.installment_type='sena' OR i.due_date<=p_date),0))
 FROM public.event_reservations r JOIN public.reservation_installments i ON i.reservation_id=r.id WHERE r.id=p_reservation_id AND coalesce(i.status,'') NOT IN ('pagada','condonada','anulada') GROUP BY r.balance_due,r.amount_total $function$;

CREATE OR REPLACE FUNCTION public.admin_register_trip_assisted_payment(p_booking_id uuid, p_receipt_id uuid, p_amount numeric, p_reference text, p_method text, p_date date, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b record;prev record;account uuid;rec record;n integer;allocated numeric;part numeric;pid uuid;idx integer:=0;due numeric;capacity record;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración'; END IF;
 IF p_receipt_id IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2) OR p_amount::text IN ('NaN','Infinity','-Infinity') OR length(trim(coalesce(p_reference,'')))<3 OR length(p_reference)>150 OR p_method NOT IN ('transferencia','efectivo') OR p_date IS NULL OR p_date>(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date OR length(trim(coalesce(p_note,'')))<5 THEN RAISE EXCEPTION 'Registrá importe real, referencia, fecha y validación del ingreso'; END IF;
 SELECT * INTO b FROM public.trip_assisted_bookings WHERE id=p_booking_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
 SELECT * INTO capacity FROM public.trip_capacity_pools WHERE id=b.pool_id FOR UPDATE;
 IF NOT capacity.assisted_manual_payment_enabled THEN RAISE EXCEPTION 'Acreditación manual no habilitada'; END IF;
 SELECT (metadata->'assisted_sale'->>'account_id')::uuid INTO account FROM public.events WHERE id=b.event_id;
 IF NOT EXISTS(SELECT 1 FROM public.cuenta_mp_routing r JOIN public.cuentas_mp c ON c.id=r.cuenta_mp_id WHERE r.cuenta_mp_id=account AND r.unidad_negocio='viaje_camp' AND r.activa AND c.activa) THEN RAISE EXCEPTION 'Cuenta de Viajes no habilitada'; END IF;
 SELECT * INTO prev FROM public.trip_assisted_receipts WHERE id=p_receipt_id;
 IF FOUND THEN
  IF prev.booking_id<>b.id OR prev.amount<>p_amount OR prev.reference<>lower(trim(p_reference)) OR prev.method<>p_method OR prev.payment_date<>p_date THEN RAISE EXCEPTION 'Reintento de comprobante inconsistente'; END IF;
  RETURN public._trip_assisted_receipt(b.id)||jsonb_build_object('duplicate',true);
 END IF;
 IF b.validated_at IS NULL OR (b.expires_at<now() AND NOT EXISTS(SELECT 1 FROM public.event_reservations rr JOIN public.trip_assisted_reservations ll ON ll.reservation_id=rr.id WHERE ll.booking_id=b.id AND rr.confirmed_at IS NOT NULL AND rr.cancelled_at IS NULL)) THEN RAISE EXCEPTION 'Validá identidad y alojamiento dentro de la vigencia antes de acreditar'; END IF;
 PERFORM 1 FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id WHERE l.booking_id=b.id ORDER BY l.attendee_index FOR UPDATE OF r;
 SELECT count(*) INTO n FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL;
 IF n=0 OR p_amount>(SELECT coalesce(sum(r.balance_due),0) FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL) THEN RAISE EXCEPTION 'Importe supera saldo o reserva cancelada'; END IF;
 IF EXISTS(SELECT 1 FROM public.reservation_payments WHERE status='validado' AND anulado_at IS NULL AND lower(trim(payment_reference))=lower(trim(p_reference)) AND (cuenta_mp_id=account OR cuenta_mp_id IS NULL)) THEN RAISE EXCEPTION 'Esa referencia ya representa un ingreso registrado; no duplicar'; END IF;
 INSERT INTO public.trip_assisted_receipts(id,booking_id,account_id,reference,method,amount,payment_date,note,actor) VALUES(p_receipt_id,b.id,account,lower(trim(p_reference)),p_method,p_amount,p_date,trim(p_note),auth.uid());
 allocated:=0;PERFORM set_config('app.trip_assisted',b.id::text,true);PERFORM set_config('app.trip_assisted_receipt',p_receipt_id::text,true);
 FOR rec IN SELECT r.* FROM public.event_reservations r JOIN public.trip_assisted_reservations l ON l.reservation_id=r.id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL ORDER BY l.attendee_index LOOP
  idx:=idx+1;part:=CASE WHEN idx=n THEN p_amount-allocated ELSE trunc(p_amount/n,2) END;allocated:=allocated+part;
  IF part<=0 OR part>rec.balance_due THEN RAISE EXCEPTION 'La distribución por participante excede su saldo'; END IF;
  pid:=gen_random_uuid();INSERT INTO public.trip_assisted_receipt_allocations(receipt_id,payment_id,reservation_id,amount) VALUES(p_receipt_id,pid,rec.id,part);
  INSERT INTO public.reservation_payments(id,reservation_id,alumno_id,amount,currency,original_amount,original_currency,event_currency,exchange_rate_to_event_currency,equivalent_amount_event_currency,payment_date,payment_method,payment_reference,status,review_action,reviewed_at,reviewed_by,review_notes,notes,cuenta_mp_id)
  VALUES(pid,rec.id,rec.alumno_id,part,'ARS',part,'ARS','ARS',1,part,p_date,p_method,trim(p_reference),'validado','validado',now(),auth.uid(),trim(p_note),'Recibo asistido '||p_receipt_id||'; distribución identificada del grupo',account);
  PERFORM public.recalculate_reservation_payment_totals(rec.id);
  SELECT public._trip_native_due_amount(rec.id,(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date) INTO due;
  IF due<=0 THEN UPDATE public.event_reservations SET reservation_status='confirmada',estado='confirmada',confirmed_at=coalesce(confirmed_at,now()),updated_at=now() WHERE id=rec.id; END IF;
  INSERT INTO public.reservation_status_history(reservation_id,old_payment_status,new_payment_status,changed_by,changed_by_role,note) VALUES(rec.id,rec.payment_status,'acreditado_manual',auth.uid(),'admin','Ingreso real de Viajes '||trim(p_reference)||': ARS '||part::text);
 END LOOP;
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(b.id,auth.uid(),'pago_acreditado',jsonb_build_object('receipt',p_receipt_id,'amount',p_amount,'method',p_method,'reference',trim(p_reference),'account',account,'note',trim(p_note)));
 PERFORM set_config('app.trip_assisted','',true);PERFORM set_config('app.trip_assisted_receipt','',true);
 RETURN public._trip_assisted_receipt(b.id);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_validate_trip_assisted_booking(p_booking_id uuid, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b record;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) THEN RAISE EXCEPTION 'Solo administración'; END IF;
 IF length(trim(coalesce(p_note,'')))<5 THEN RAISE EXCEPTION 'Registrá validación de identidad, alojamiento y medio de Viajes'; END IF;
 SELECT * INTO b FROM public.trip_assisted_bookings WHERE id=p_booking_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
 PERFORM 1 FROM public.trip_capacity_pools WHERE id=b.pool_id FOR UPDATE;
 IF b.expires_at<now() OR NOT EXISTS(SELECT 1 FROM public.trip_assisted_reservations l JOIN public.event_reservations r ON r.id=l.reservation_id WHERE l.booking_id=b.id AND r.cancelled_at IS NULL) THEN RAISE EXCEPTION 'La reserva venció o fue cancelada'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.events e JOIN public.cuenta_mp_routing route ON route.cuenta_mp_id=(e.metadata->'assisted_sale'->>'account_id')::uuid JOIN public.cuentas_mp c ON c.id=route.cuenta_mp_id WHERE e.id=b.event_id AND route.unidad_negocio='viaje_camp' AND route.activa AND c.activa AND nullif(e.metadata->'assisted_sale'->'transfer'->>'alias','') IS NOT NULL) THEN RAISE EXCEPTION 'Faltan instrucciones reales y ruteo de Viajes'; END IF;
 UPDATE public.trip_assisted_bookings SET validated_by=auth.uid(),validated_at=now(),validation_note=trim(p_note),expires_at=greatest(expires_at,now()+interval '48 hours') WHERE id=b.id;
 INSERT INTO public.trip_assisted_history(booking_id,actor,action,details) VALUES(b.id,auth.uid(),'validacion_administrativa',jsonb_build_object('note',trim(p_note),'sin_pago',true));
 RETURN public._trip_assisted_receipt(b.id);
END $function$;

CREATE OR REPLACE FUNCTION public.recalculate_reservation_payment_totals(p_reservation_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_amount_total   numeric;
  v_amount_paid    numeric;
  v_condoned_total numeric;
  v_balance        numeric;
  v_new_status     text;
  v_old_status     text;
  v_event_currency text;
  v_pool           numeric;
  v_inst           record;
  v_owe            numeric;
  v_apply          numeric;
  v_spec           numeric;
  v_status         text;
BEGIN
  SELECT COALESCE(r.currency_snapshot, e.currency, 'ARS')
    INTO v_event_currency
  FROM public.event_reservations r
  LEFT JOIN public.events e ON e.id = r.event_id
  WHERE r.id = p_reservation_id;

  SELECT COALESCE(SUM(COALESCE(p.equivalent_amount_event_currency,
           CASE WHEN COALESCE(p.currency, v_event_currency) = v_event_currency THEN p.amount END, 0)), 0)
    INTO v_amount_paid
  FROM public.reservation_payments p
  WHERE p.reservation_id = p_reservation_id
    AND p.status = 'validado'
    AND p.anulado_at IS NULL;

  SELECT COALESCE(SUM(condoned_amount), 0) INTO v_condoned_total
  FROM public.reservation_installments WHERE reservation_id = p_reservation_id;

  SELECT amount_total, payment_status INTO v_amount_total, v_old_status
  FROM public.event_reservations WHERE id = p_reservation_id;

  v_amount_total := COALESCE(v_amount_total, 0);
  v_balance := GREATEST(v_amount_total - v_amount_paid - v_condoned_total, 0);

  IF v_amount_total <= 0 THEN
    v_new_status := COALESCE(v_old_status, 'no_aplica');
  ELSIF (v_amount_paid + v_condoned_total) <= 0 THEN
    IF EXISTS (SELECT 1 FROM public.reservation_payments
               WHERE reservation_id = p_reservation_id AND status = 'informado' AND anulado_at IS NULL) THEN
      v_new_status := 'pago_informado';
    ELSE
      v_new_status := 'no_informado';
    END IF;
  ELSIF v_balance <= 0 THEN
    v_new_status := 'pago_validado';
  ELSE
    v_new_status := 'parcial';
  END IF;

  UPDATE public.event_reservations
  SET amount_paid = v_amount_paid, balance_due = v_balance,
      payment_status = v_new_status, updated_at = now()
  WHERE id = p_reservation_id;

  -- Pool = pagado − lo aplicado por destino explícito marcado (tope: deuda de la cuota vigente).
  SELECT v_amount_paid - COALESCE(SUM(LEAST(GREATEST(ri.amount - COALESCE(ri.condoned_amount, 0), 0), s.eq)), 0)
    INTO v_pool
  FROM public.reservation_installments ri
  JOIN (SELECT p.installment_id,
               SUM(COALESCE(p.equivalent_amount_event_currency,
                   CASE WHEN COALESCE(p.currency, v_event_currency) = v_event_currency THEN p.amount END, 0)) eq
          FROM public.reservation_payments p
         WHERE p.reservation_id = p_reservation_id AND p.status = 'validado'
           AND p.anulado_at IS NULL AND p.mp_explicit_installment AND p.installment_id IS NOT NULL
         GROUP BY p.installment_id) s ON s.installment_id = ri.id
  WHERE ri.reservation_id = p_reservation_id
    AND ri.status IS DISTINCT FROM 'reprogramada'
    AND COALESCE(ri.condoned_amount, 0) < ri.amount;
  v_pool := GREATEST(COALESCE(v_pool, v_amount_paid), 0);

  FOR v_inst IN
    SELECT id, amount, COALESCE(condoned_amount, 0) AS condoned_amount, installment_number, status
    FROM public.reservation_installments
    WHERE reservation_id = p_reservation_id
    ORDER BY installment_number ASC, due_date ASC NULLS LAST, id ASC
  LOOP
    IF v_inst.status = 'reprogramada' THEN
      UPDATE public.reservation_installments
      SET paid_amount = 0, monto_pagado = 0,
          balance_due = GREATEST(v_inst.amount - v_inst.condoned_amount, 0),
          saldo_pendiente = GREATEST(v_inst.amount - v_inst.condoned_amount, 0),
          updated_at = now()
      WHERE id = v_inst.id;
      CONTINUE;
    END IF;

    IF v_inst.condoned_amount >= v_inst.amount THEN
      UPDATE public.reservation_installments
      SET paid_amount = 0, monto_pagado = 0, balance_due = 0, saldo_pendiente = 0,
          status = 'condonada', updated_at = now()
      WHERE id = v_inst.id;
      CONTINUE;
    END IF;

    v_owe := GREATEST(v_inst.amount - v_inst.condoned_amount, 0);
    SELECT LEAST(v_owe, COALESCE(SUM(COALESCE(p.equivalent_amount_event_currency,
             CASE WHEN COALESCE(p.currency, v_event_currency) = v_event_currency THEN p.amount END, 0)), 0))
      INTO v_spec
    FROM public.reservation_payments p
    WHERE p.installment_id = v_inst.id AND p.reservation_id = p_reservation_id
      AND p.status = 'validado' AND p.anulado_at IS NULL AND p.mp_explicit_installment;

    v_apply := LEAST(v_pool, v_owe - v_spec);
    v_pool := v_pool - v_apply;
    v_apply := v_apply + v_spec;

    IF (v_apply + v_inst.condoned_amount) <= 0 THEN
      v_status := 'pendiente';
    ELSIF v_apply >= v_owe THEN
      v_status := 'pagada';
    ELSE
      v_status := 'parcial';
    END IF;

    UPDATE public.reservation_installments
    SET paid_amount = v_apply, monto_pagado = v_apply,
        balance_due = GREATEST(v_owe - v_apply, 0),
        saldo_pendiente = GREATEST(v_owe - v_apply, 0),
        status = v_status, updated_at = now()
    WHERE id = v_inst.id;
  END LOOP;
END;
$function$;