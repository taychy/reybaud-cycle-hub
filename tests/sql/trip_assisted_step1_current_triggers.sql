-- Read-only current guards and billing queue trigger; no invoice emitter.
CREATE OR REPLACE FUNCTION public._trip_assisted_installment_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE b uuid;BEGIN
 SELECT booking_id INTO b FROM public.trip_assisted_reservations WHERE reservation_id=CASE WHEN TG_OP='DELETE' THEN OLD.reservation_id ELSE NEW.reservation_id END;
 IF FOUND THEN
  IF TG_OP='DELETE' OR current_setting('app.trip_assisted',true) IS DISTINCT FROM b::text OR coalesce(NEW.condoned_amount,0)<>0 THEN RAISE EXCEPTION 'Cuotas asistidas solo por circuito auditado'; END IF;
  IF TG_OP='UPDATE' AND (NEW.amount,NEW.due_date,NEW.installment_number,NEW.installment_type) IS DISTINCT FROM (OLD.amount,OLD.due_date,OLD.installment_number,OLD.installment_type) THEN RAISE EXCEPTION 'Calendario y tarifas aceptados inmutables'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;END $function$;

CREATE OR REPLACE FUNCTION public._trip_native_payment_closed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a record;receipt record;
BEGIN
 IF TG_OP='UPDATE' AND OLD.reservation_id IS DISTINCT FROM NEW.reservation_id AND EXISTS(SELECT 1 FROM public.trip_capacity_events e JOIN public.event_reservations r ON r.event_id=e.event_id WHERE r.id=OLD.reservation_id) THEN RAISE EXCEPTION 'No se mueve un pago entre reservas'; END IF;
 IF EXISTS(SELECT 1 FROM public.trip_assisted_reservations WHERE reservation_id=CASE WHEN TG_OP='DELETE' THEN OLD.reservation_id ELSE NEW.reservation_id END) THEN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Recibo asistido inmutable: corrección requiere revisión auditada, nunca borrar'; END IF;
  SELECT * INTO a FROM public.trip_assisted_receipt_allocations WHERE payment_id=NEW.id AND reservation_id=NEW.reservation_id;
  SELECT * INTO receipt FROM public.trip_assisted_receipts WHERE id=a.receipt_id;
  IF auth.uid() IS NULL OR NOT(public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_super_admin(auth.uid())) OR current_setting('app.trip_assisted_receipt',true) IS DISTINCT FROM receipt.id::text OR NEW.alumno_id IS DISTINCT FROM (SELECT alumno_id FROM public.event_reservations WHERE id=NEW.reservation_id) OR NEW.amount IS DISTINCT FROM a.amount OR NEW.currency<>'ARS' OR NEW.status<>'validado' OR NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.cuenta_mp_id IS DISTINCT FROM receipt.account_id OR NEW.payment_method<>receipt.method OR NEW.anulado_at IS NOT NULL OR NEW.mp_payment_id IS NOT NULL OR NEW.equivalent_amount_event_currency IS DISTINCT FROM a.amount OR lower(trim(NEW.payment_reference)) IS DISTINCT FROM receipt.reference THEN RAISE EXCEPTION 'Pago solo por acreditación administrativa identificada'; END IF;
  RETURN NEW;
 END IF;
 IF EXISTS(SELECT 1 FROM public.event_reservations r JOIN public.trip_capacity_events e ON e.event_id=r.event_id WHERE r.id=CASE WHEN TG_OP='DELETE' THEN OLD.reservation_id ELSE NEW.reservation_id END) THEN RAISE EXCEPTION 'Cobro automático bloqueado'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.enqueue_reservation_payment_facturacion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_alumno_nombre text; v_alumno_doc text; v_evento_nombre text; v_pago_id text;
BEGIN
  IF NEW.payment_method = 'credito_interevento' THEN RETURN NEW; END IF;
  IF NEW.status = 'validado' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'validado') THEN
    BEGIN
      v_pago_id := COALESCE(NEW.mp_payment_id, 'reservation:' || NEW.id::text);
      SELECT COALESCE(NULLIF(TRIM(a.nombre_fiscal),''), NULLIF(TRIM(CONCAT(a.nombre, ' ', a.apellido)), ''), '—'), a.documento
        INTO v_alumno_nombre, v_alumno_doc
      FROM public.alumnos a WHERE a.id = NEW.alumno_id;
      SELECT e.title INTO v_evento_nombre
      FROM public.event_reservations r LEFT JOIN public.events e ON e.id = r.event_id
      WHERE r.id = NEW.reservation_id;

      INSERT INTO public.facturacion_cola (
        source, pago_id, referencia_tipo, referencia_id, alumno_id, cliente_nombre, cliente_cuit, concepto,
        monto, moneda, segmento, metodo_pago, origen_registro, pagado_at, periodo_pago, periodo_operativo, ingreso
      ) VALUES (
        'reservation_payment', v_pago_id, 'reservation_payment', NEW.id, NEW.alumno_id,
        COALESCE(v_alumno_nombre, '—'), v_alumno_doc, CONCAT('Evento ', COALESCE(v_evento_nombre, '')),
        COALESCE(NEW.amount, 0)::numeric, COALESCE(NEW.currency, 'ARS'), 'viajes',
        COALESCE(NEW.payment_method, 'efectivo'), 'reservation',
        COALESCE(NEW.reviewed_at, NEW.created_at),
        date_trunc('month', (COALESCE(NEW.reviewed_at, NEW.created_at) AT TIME ZONE 'America/Argentina/Buenos_Aires'))::date,
        date_trunc('month', (COALESCE(NEW.reviewed_at, NEW.created_at) AT TIME ZONE 'America/Argentina/Buenos_Aires'))::date,
        'automatico'
      )
      ON CONFLICT (referencia_tipo, referencia_id, pago_id) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'facturacion_cola reserva %: %', NEW.id, SQLERRM;
    END;
  END IF;

  IF NEW.anulado_at IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.anulado_at IS NULL) THEN
    UPDATE public.facturacion_cola
    SET estado = 'excluida',
        notas = COALESCE(notas || ' | ', '') || 'Pago anulado: ' || COALESCE(NEW.anulado_motivo, ''),
        updated_at = now()
    WHERE referencia_tipo = 'reservation_payment' AND referencia_id = NEW.id AND estado = 'pendiente';
  END IF;
  RETURN NEW;
END;
$function$;