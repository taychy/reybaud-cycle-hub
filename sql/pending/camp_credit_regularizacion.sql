-- Regularización de créditos entre camps YA aplicados (flujo admin manual, atómico e idempotente).
-- Caso típico: el saldo de una reserva cancelada se usó en otra reserva del mismo titular, pero quedó cargado como
-- si fuera una transferencia nueva. Este flujo NO crea pagos ni devoluciones y NO modifica el pago, el recibo,
-- los importes ni las fechas: vincula el pago existente con su origen, lo clasifica como crédito (no es caja,
-- ni ingreso nuevo, ni facturable) y cierra la devolución pendiente del origen como «crédito aplicado».

ALTER TABLE public.training_camp_credit_conciliations ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'traslado';
ALTER TABLE public.training_camp_credit_conciliations DROP CONSTRAINT IF EXISTS training_camp_credit_conciliations_kind_check;
ALTER TABLE public.training_camp_credit_conciliations ADD CONSTRAINT training_camp_credit_conciliations_kind_check CHECK (kind IN ('traslado','regularizacion'));
-- Un pago solo puede representar un crédito.
CREATE UNIQUE INDEX IF NOT EXISTS training_camp_credit_conciliations_payment_uidx
  ON public.training_camp_credit_conciliations (payment_id) WHERE payment_id IS NOT NULL;

ALTER TABLE public.reservation_refund_obligations DROP CONSTRAINT IF EXISTS reservation_refund_obligations_estado_check;
ALTER TABLE public.reservation_refund_obligations ADD CONSTRAINT reservation_refund_obligations_estado_check
  CHECK (estado = ANY (ARRAY['no_corresponde'::text, 'pendiente'::text, 'parcial'::text, 'completada'::text, 'revision_manual'::text, 'credito_aplicado'::text]));

-- Espejo de refundEstado (src/lib/cancellationRefund.ts): «crédito aplicado» es un cierre definitivo.
CREATE OR REPLACE FUNCTION public._refund_estado(p_sugerido numeric, p_devuelto numeric, p_actual text)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN p_actual = 'credito_aplicado' THEN 'credito_aplicado'
    WHEN p_actual = 'revision_manual' AND coalesce(p_devuelto,0) <= 0 THEN 'revision_manual'
    WHEN coalesce(p_sugerido,0) <= 0 THEN 'no_corresponde'
    WHEN p_devuelto + 0.01 >= p_sugerido THEN 'completada'
    WHEN p_devuelto > 0 THEN 'parcial'
    ELSE 'pendiente' END
$function$;

-- ¿Este pago es un crédito entre camps ya conciliado? (traslado nativo o regularización)
CREATE OR REPLACE FUNCTION public.is_camp_credit_payment(p_payment_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.training_camp_credit_conciliations c WHERE c.payment_id = p_payment_id AND c.status = 'ejecutada')
$function$;
REVOKE ALL ON FUNCTION public.is_camp_credit_payment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_camp_credit_payment(uuid) TO authenticated, service_role;

-- Saldo del origen todavía disponible: pagos validados − devoluciones − créditos ya aplicados (misma cuenta que el traslado nativo).
CREATE OR REPLACE FUNCTION public._camp_credit_source_available(p_source_reservation_id uuid)
 RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT (SELECT coalesce(sum(amount),0) FROM public.reservation_payments
           WHERE reservation_id = p_source_reservation_id AND status='validado' AND anulado_at IS NULL AND currency='ARS')
       - (SELECT coalesce(sum(monto),0) FROM public.devoluciones
           WHERE moneda='ARS' AND (reservation_id = p_source_reservation_id OR reservation_payment_id IN
                 (SELECT id FROM public.reservation_payments WHERE reservation_id = p_source_reservation_id)))
       - (SELECT coalesce(sum(l.amount),0) FROM public.training_camp_credit_ledger l JOIN public.training_camp_credit_accounts a ON a.id=l.account_id
           WHERE a.source_reservation_id = p_source_reservation_id AND l.kind='apply'
             AND NOT EXISTS (SELECT 1 FROM public.training_camp_credit_ledger r WHERE r.reverses_id = l.id))
$function$;
REVOKE ALL ON FUNCTION public._camp_credit_source_available(uuid) FROM PUBLIC, anon, authenticated;

DO $$
DECLARE d text; n text; vname text; opts text;
BEGIN
  -- La devolución de una reserva cuyo saldo ya es crédito aplicado no se vuelve a ajustar a mano.
  d := pg_get_functiondef('public.ajustar_obligacion_devolucion(uuid,numeric,text)'::regprocedure);
  IF position('credito_aplicado' in d) = 0 THEN
    n := replace(d, $r$IF NOT FOUND THEN RAISE EXCEPTION 'La reserva no tiene devolución registrada'; END IF;$r$,
      $r$IF NOT FOUND THEN RAISE EXCEPTION 'La reserva no tiene devolución registrada'; END IF;
  IF v_row.estado = 'credito_aplicado' THEN RAISE EXCEPTION 'El saldo de esta reserva ya se aplicó como crédito en otra reserva: no corresponde devolución'; END IF;$r$);
    IF n = d THEN RAISE EXCEPTION 'No se pudo parchear ajustar_obligacion_devolucion'; END IF;
    EXECUTE n;
  END IF;

  -- Un crédito regularizado tampoco es ingreso ni cobro a conciliar: mismas tres vistas que ya excluyen el traslado nativo.
  FOREACH vname IN ARRAY ARRAY['v_ingresos_netos','vw_backfill_ingresos','vw_conciliacion_pagos'] LOOP
    d := pg_get_viewdef(('public.'||vname)::regclass);
    IF position('is_camp_credit_payment' in d) = 0 THEN
      n := replace(d, $r$(rp.payment_method IS DISTINCT FROM 'credito_interevento'::text)$r$,
                      $r$((rp.payment_method IS DISTINCT FROM 'credito_interevento'::text) AND (NOT public.is_camp_credit_payment(rp.id)))$r$);
      IF n = d THEN RAISE EXCEPTION 'No se pudo parchear %', vname; END IF;
      SELECT coalesce(' WITH (' || array_to_string(reloptions, ', ') || ')', '') INTO opts FROM pg_class WHERE oid = ('public.'||vname)::regclass;
      EXECUTE format('CREATE OR REPLACE VIEW public.%I%s AS %s', vname, coalesce(opts,''), n);
    END IF;
  END LOOP;
END $$;

-- Un pago clasificado como crédito queda tan inmutable como un traslado nativo.
CREATE OR REPLACE FUNCTION public.guard_interevent_credit_payment()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE v text := current_setting('reybaud.camp_credit_conciliation', true);
BEGIN
  IF TG_OP = 'INSERT' AND NEW.payment_method = 'credito_interevento' THEN
    IF v IS NULL OR v = '' OR NOT EXISTS (SELECT 1 FROM training_camp_credit_conciliations WHERE id::text = v AND status='aprobada') THEN
      RAISE EXCEPTION 'Los créditos interevento solo se registran mediante una conciliación aprobada';
    END IF;
  ELSIF TG_OP = 'UPDATE' AND (OLD.payment_method = 'credito_interevento' OR NEW.payment_method = 'credito_interevento') THEN
    RAISE EXCEPTION 'Un crédito interevento conciliado no puede modificarse';
  ELSIF TG_OP = 'DELETE' AND OLD.payment_method = 'credito_interevento' THEN
    RAISE EXCEPTION 'Un crédito interevento conciliado no puede eliminarse';
  ELSIF TG_OP IN ('UPDATE','DELETE') AND public.is_camp_credit_payment(OLD.id) THEN
    RAISE EXCEPTION 'Este pago está regularizado como crédito de otra reserva: no puede modificarse ni eliminarse';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$;

-- Sin doble reembolso: lo que ya se aplicó como crédito no se puede devolver además en dinero.
CREATE OR REPLACE FUNCTION public.guard_devolucion_credito_aplicado()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_rid uuid; v_paid numeric; v_used numeric; v_ref numeric;
BEGIN
  v_rid := coalesce(NEW.reservation_id, (SELECT reservation_id FROM reservation_payments WHERE id = NEW.reservation_payment_id));
  IF v_rid IS NULL OR NEW.moneda IS DISTINCT FROM 'ARS' THEN RETURN NEW; END IF;
  SELECT coalesce(sum(l.amount),0) INTO v_used FROM training_camp_credit_ledger l JOIN training_camp_credit_accounts a ON a.id=l.account_id
   WHERE a.source_reservation_id = v_rid AND l.kind='apply' AND NOT EXISTS (SELECT 1 FROM training_camp_credit_ledger r WHERE r.reverses_id = l.id);
  IF v_used <= 0 THEN RETURN NEW; END IF;
  SELECT coalesce(sum(amount),0) INTO v_paid FROM reservation_payments WHERE reservation_id = v_rid AND status='validado' AND anulado_at IS NULL AND currency='ARS';
  SELECT coalesce(sum(monto),0) INTO v_ref FROM devoluciones
   WHERE moneda='ARS' AND id IS DISTINCT FROM NEW.id
     AND (reservation_id = v_rid OR reservation_payment_id IN (SELECT id FROM reservation_payments WHERE reservation_id = v_rid));
  IF v_ref + NEW.monto > v_paid - v_used + 0.01 THEN
    RAISE EXCEPTION 'Esta reserva ya aplicó ARS % como crédito en otra reserva: quedan ARS % para devolver', v_used, greatest(v_paid - v_used - v_ref, 0);
  END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS trg_guard_devolucion_credito_aplicado ON public.devoluciones;
CREATE TRIGGER trg_guard_devolucion_credito_aplicado BEFORE INSERT OR UPDATE ON public.devoluciones
  FOR EACH ROW EXECUTE FUNCTION public.guard_devolucion_credito_aplicado();

-- Vista previa para administración: saldo disponible del origen, pagos candidatos y regularización existente. Solo lectura.
CREATE OR REPLACE FUNCTION public.admin_applied_camp_credit_preview(p_source_reservation_id uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE s record; v_avail numeric; v_done jsonb; v_cands jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(has_role(auth.uid(),'admin'::app_role) OR is_super_admin(auth.uid()), false) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  SELECT * INTO s FROM event_reservations WHERE id = p_source_reservation_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva inexistente'; END IF;
  v_avail := _camp_credit_source_available(s.id);
  SELECT jsonb_build_object('reference', c.reference, 'kind', c.kind, 'executed_at', c.executed_at, 'amount', x.amount_ars,
           'payment_id', c.payment_id, 'target_reservation_id', c.target_reservation_id, 'target_event', e.title, 'note', c.authorization_note)
    INTO v_done
    FROM training_camp_credit_conciliation_sources x JOIN training_camp_credit_conciliations c ON c.id = x.conciliation_id
    LEFT JOIN event_reservations t ON t.id = c.target_reservation_id LEFT JOIN events e ON e.id = t.event_id
   WHERE x.source_reservation_id = s.id;
  IF v_done IS NULL AND s.reservation_status = 'cancelada' AND s.alumno_id IS NOT NULL AND v_avail > 0 THEN
    SELECT jsonb_agg(jsonb_build_object('payment_id', p.id, 'reservation_id', t.id, 'event', e.title, 'amount', p.amount, 'payment_date', p.payment_date,
             'method', p.payment_method, 'reference', p.payment_reference, 'target_total', t.amount_total, 'target_paid', t.amount_paid, 'target_balance', t.balance_due,
             'billing', (SELECT string_agg(q.estado, ', ') FROM facturacion_cola q WHERE q.referencia_tipo='reservation_payment' AND q.referencia_id = p.id))
             ORDER BY p.created_at)
      INTO v_cands
      FROM reservation_payments p JOIN event_reservations t ON t.id = p.reservation_id LEFT JOIN events e ON e.id = t.event_id
     WHERE t.alumno_id = s.alumno_id AND t.id <> s.id AND t.cancelled_at IS NULL AND t.reservation_status <> 'cancelada'
       AND coalesce(t.currency_snapshot,'ARS') = 'ARS' AND p.currency = 'ARS' AND p.status = 'validado' AND p.anulado_at IS NULL
       AND p.mp_payment_id IS NULL AND p.payment_method NOT IN ('credito_interevento','mercadopago')
       AND p.amount = v_avail AND p.created_at >= s.cancelled_at
       AND NOT EXISTS (SELECT 1 FROM mp_account_movements m WHERE m.reservation_payment_id = p.id)
       AND NOT EXISTS (SELECT 1 FROM training_camp_credit_conciliations c WHERE c.payment_id = p.id);
  END IF;
  RETURN jsonb_build_object('available', v_avail, 'cancelled', s.reservation_status = 'cancelada', 'done', v_done,
    'candidates', coalesce(v_cands, '[]'::jsonb), 'can_execute', is_super_admin(auth.uid()));
END $function$;
REVOKE ALL ON FUNCTION public.admin_applied_camp_credit_preview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_applied_camp_credit_preview(uuid) TO authenticated;

-- Regularización: solo super administración (igual que el traslado nativo), una sola transacción, repetible sin efectos.
CREATE OR REPLACE FUNCTION public.admin_regularize_applied_camp_credit(p_source_reservation_id uuid, p_payment_id uuid, p_note text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_actor uuid := auth.uid(); s record; t record; p record; o record; c record; q record;
        v_avail numeric; v_ref text; v_cid uuid; v_acc uuid; v_cola int := 0; v_booking uuid; v_before jsonb; v_after jsonb; v_obl jsonb;
BEGIN
  IF v_actor IS NULL OR NOT is_super_admin(v_actor) THEN RAISE EXCEPTION 'Solo super administración'; END IF;
  IF p_source_reservation_id IS NULL OR p_payment_id IS NULL THEN RAISE EXCEPTION 'Faltan la reserva de origen o el pago'; END IF;
  IF length(trim(coalesce(p_note,''))) < 10 THEN RAISE EXCEPTION 'Indicá quién autorizó el crédito y por qué'; END IF;

  SELECT * INTO s FROM event_reservations WHERE id = p_source_reservation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva de origen inexistente'; END IF;

  -- Idempotencia: la misma regularización devuelve el resultado ya guardado, sin tocar nada.
  SELECT c2.* INTO c FROM training_camp_credit_conciliations c2 JOIN training_camp_credit_conciliation_sources x ON x.conciliation_id = c2.id
   WHERE x.source_reservation_id = s.id;
  IF FOUND THEN
    IF c.kind = 'regularizacion' AND c.payment_id = p_payment_id AND c.status = 'ejecutada' THEN
      RETURN jsonb_build_object('status','ya_regularizado','reference',c.reference,'conciliation_id',c.id,'payment_id',c.payment_id,
        'target_reservation_id',c.target_reservation_id,'amount',c.total_ars);
    END IF;
    RAISE EXCEPTION 'El saldo de esa reserva ya fue usado como crédito (%)', c.reference;
  END IF;
  IF EXISTS (SELECT 1 FROM training_camp_credit_accounts WHERE source_reservation_id = s.id) THEN RAISE EXCEPTION 'La reserva de origen ya tiene una cuenta de crédito'; END IF;
  IF EXISTS (SELECT 1 FROM training_camp_credit_conciliations WHERE payment_id = p_payment_id) THEN RAISE EXCEPTION 'Ese pago ya está vinculado a otro crédito'; END IF;

  IF s.reservation_status <> 'cancelada' OR s.cancelled_at IS NULL THEN RAISE EXCEPTION 'La reserva de origen no está cancelada'; END IF;
  IF s.alumno_id IS NULL THEN RAISE EXCEPTION 'La reserva de origen no tiene titular identificado'; END IF;

  SELECT * INTO p FROM reservation_payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pago inexistente'; END IF;
  IF p.reservation_id = s.id THEN RAISE EXCEPTION 'El pago pertenece a la misma reserva de origen'; END IF;
  SELECT * INTO t FROM event_reservations WHERE id = p.reservation_id FOR UPDATE;
  IF t.cancelled_at IS NOT NULL OR t.reservation_status = 'cancelada' THEN RAISE EXCEPTION 'La reserva de destino está cancelada'; END IF;
  IF t.alumno_id IS DISTINCT FROM s.alumno_id THEN RAISE EXCEPTION 'Origen y destino no son del mismo titular: una cesión requiere otro circuito'; END IF;
  IF p.status <> 'validado' OR p.anulado_at IS NOT NULL THEN RAISE EXCEPTION 'El pago de destino no está validado o fue anulado'; END IF;
  IF p.currency <> 'ARS' OR coalesce(t.currency_snapshot,'ARS') <> 'ARS' OR coalesce(p.equivalent_amount_event_currency, p.amount) <> p.amount THEN
    RAISE EXCEPTION 'Solo se regularizan créditos en pesos sobre reservas en pesos'; END IF;
  IF p.payment_method IN ('credito_interevento','mercadopago') OR p.mp_payment_id IS NOT NULL
     OR EXISTS (SELECT 1 FROM mp_account_movements m WHERE m.reservation_payment_id = p.id) THEN
    RAISE EXCEPTION 'Ese pago tiene un cobro real asociado o ya es un crédito: no se puede clasificar como crédito aplicado'; END IF;
  IF p.created_at < s.cancelled_at THEN RAISE EXCEPTION 'El pago es anterior a la cancelación del origen'; END IF;
  IF EXISTS (SELECT 1 FROM devoluciones WHERE reservation_payment_id = p.id) THEN RAISE EXCEPTION 'Ese pago ya tiene una devolución registrada'; END IF;
  IF EXISTS (SELECT 1 FROM facturas f WHERE f.referencia_tipo = 'reservation_payment' AND f.referencia_id = p.id AND (f.estado IN ('emitida','emitiendo') OR f.cae IS NOT NULL)) THEN
    RAISE EXCEPTION 'Ese pago ya tiene un comprobante emitido: primero hay que resolverlo en Facturación'; END IF;

  v_avail := _camp_credit_source_available(s.id);
  IF v_avail <= 0 OR v_avail <> p.amount THEN
    RAISE EXCEPTION 'El saldo disponible del origen (ARS %) no coincide con el pago a regularizar (ARS %)', v_avail, p.amount; END IF;

  SELECT * INTO o FROM reservation_refund_obligations WHERE reservation_id = s.id FOR UPDATE;
  IF FOUND THEN
    IF o.moneda <> 'ARS' OR o.monto_devuelto <> 0 OR o.estado NOT IN ('revision_manual','pendiente','no_corresponde') THEN
      RAISE EXCEPTION 'La devolución del origen ya tiene movimientos (estado %, devuelto %)', o.estado, o.monto_devuelto; END IF;
    v_obl := jsonb_build_object('id', o.id, 'estado_anterior', o.estado, 'regla_anterior', o.regla_aplicada, 'monto_sugerido', o.monto_sugerido);
  END IF;

  v_before := jsonb_build_object(
    'origen', jsonb_build_object('pagado', s.amount_paid, 'total', s.amount_total),
    'destino', jsonb_build_object('total', t.amount_total, 'pagado', t.amount_paid, 'saldo', t.balance_due, 'estado_pago', t.payment_status),
    'cuotas', (SELECT jsonb_agg(jsonb_build_object('n', installment_number, 'importe', amount, 'pagado', paid_amount, 'saldo', balance_due, 'estado', status, 'vence', due_date) ORDER BY installment_number)
                 FROM reservation_installments WHERE reservation_id = t.id),
    'pagos_origen', (SELECT jsonb_agg(jsonb_build_object('id', id, 'importe', amount, 'fecha', payment_date, 'medio', payment_method, 'estado', status) ORDER BY created_at) FROM reservation_payments WHERE reservation_id = s.id),
    'pagos_destino', (SELECT jsonb_agg(jsonb_build_object('id', id, 'importe', amount, 'fecha', payment_date, 'medio', payment_method, 'estado', status, 'referencia', payment_reference) ORDER BY created_at) FROM reservation_payments WHERE reservation_id = t.id));

  v_ref := 'REG-' || left(s.id::text, 8) || '-' || left(p.id::text, 8);
  INSERT INTO training_camp_credit_conciliations (reference, kind, target_reservation_id, total_ars, fx_ars_per_unit, recognized_amount, recognized_currency,
      expected_target_total, expected_target_paid_before, authorization_note, authorized_by, status)
    VALUES (v_ref, 'regularizacion', t.id, p.amount, 1, p.amount, 'ARS', t.amount_total, t.amount_paid - p.amount, left(trim(p_note), 1000), v_actor, 'aprobada')
    RETURNING id INTO v_cid;
  INSERT INTO training_camp_credit_conciliation_sources (conciliation_id, source_reservation_id, holder_alumno_id, amount_ars, is_cession, note)
    VALUES (v_cid, s.id, s.alumno_id, p.amount, false, 'Regularización de crédito ya aplicado: pago existente ' || p.id);

  PERFORM set_config('reybaud.camp_credit_conciliation', v_cid::text, true);
  INSERT INTO training_camp_credit_accounts (source_reservation_id, beneficiary_alumno_id, currency, balance)
    VALUES (s.id, s.alumno_id, 'ARS', 0) RETURNING id INTO v_acc;
  INSERT INTO training_camp_credit_ledger (account_id, kind, amount, idempotency_key, actor_id, conciliation_id)
    VALUES (v_acc, 'issue', p.amount, md5(v_ref||':issue:'||s.id)::uuid, v_actor, v_cid);
  INSERT INTO training_camp_credit_ledger (account_id, kind, amount, target_reservation_id, idempotency_key, actor_id, conciliation_id)
    VALUES (v_acc, 'apply', p.amount, t.id, md5(v_ref||':apply:'||s.id)::uuid, v_actor, v_cid);
  UPDATE training_camp_credit_conciliations SET status='ejecutada', payment_id = p.id, executed_by = v_actor, executed_at = now() WHERE id = v_cid;
  PERFORM set_config('reybaud.camp_credit_conciliation', '', true);

  -- La devolución pendiente del origen se cierra como crédito aplicado: sin devolución en dinero y sin tocar importes.
  IF v_obl IS NOT NULL THEN
    UPDATE reservation_refund_obligations
       SET estado = 'credito_aplicado', updated_at = now(),
           regla_aplicada = format('Saldo aplicado como crédito en la reserva %s (%s). Sin devolución en dinero.', left(t.id::text, 8), v_ref)
     WHERE id = o.id;
  END IF;

  -- No es ingreso nuevo: sale de la cola de facturación por la exclusión reversible y auditada de siempre.
  FOR q IN SELECT id, estado, excluida_facturacion FROM facturacion_cola WHERE referencia_tipo = 'reservation_payment' AND referencia_id = p.id ORDER BY id FOR UPDATE LOOP
    IF NOT (q.excluida_facturacion OR q.estado = 'excluida') THEN
      UPDATE facturacion_cola SET excluida_facturacion = true, estado = 'excluida' WHERE id = q.id;
      v_cola := v_cola + 1;
    END IF;
  END LOOP;

  SELECT booking_id INTO v_booking FROM trip_assisted_reservations WHERE reservation_id = t.id;
  IF v_booking IS NOT NULL THEN
    INSERT INTO trip_assisted_history (booking_id, actor, action, details)
    VALUES (v_booking, v_actor, 'credito_regularizado', jsonb_build_object('reference', v_ref, 'conciliation_id', v_cid, 'payment_id', p.id,
      'reservation_id', t.id, 'source_reservation_id', s.id, 'amount', p.amount, 'note', left(trim(p_note), 500),
      'aclaracion', 'El pago registrado como ' || p.payment_method || ' es crédito de otra reserva: no hubo ingreso nuevo de dinero.'));
  END IF;

  v_after := jsonb_build_object(
    'origen', (SELECT jsonb_build_object('pagado', amount_paid, 'total', amount_total) FROM event_reservations WHERE id = s.id),
    'destino', (SELECT jsonb_build_object('total', amount_total, 'pagado', amount_paid, 'saldo', balance_due, 'estado_pago', payment_status) FROM event_reservations WHERE id = t.id),
    'cuotas', (SELECT jsonb_agg(jsonb_build_object('n', installment_number, 'importe', amount, 'pagado', paid_amount, 'saldo', balance_due, 'estado', status, 'vence', due_date) ORDER BY installment_number)
                 FROM reservation_installments WHERE reservation_id = t.id),
    'pagos_origen', (SELECT jsonb_agg(jsonb_build_object('id', id, 'importe', amount, 'fecha', payment_date, 'medio', payment_method, 'estado', status) ORDER BY created_at) FROM reservation_payments WHERE reservation_id = s.id),
    'pagos_destino', (SELECT jsonb_agg(jsonb_build_object('id', id, 'importe', amount, 'fecha', payment_date, 'medio', payment_method, 'estado', status, 'referencia', payment_reference) ORDER BY created_at) FROM reservation_payments WHERE reservation_id = t.id));
  IF v_after IS DISTINCT FROM v_before THEN RAISE EXCEPTION 'La regularización alteró importes, fechas o pagos: se revierte'; END IF;

  INSERT INTO audit_log (user_id, user_email, user_role, action, entity_type, entity_id, details)
  VALUES (v_actor, (SELECT email FROM admin_profiles WHERE user_id = v_actor), 'super_admin', 'camp_credit_regularized', 'event_reservation', t.id::text,
    jsonb_build_object('conciliation_id', v_cid, 'reference', v_ref, 'payment_id', p.id, 'source_reservation_id', s.id, 'target_reservation_id', t.id,
      'amount_ars', p.amount, 'authorization', left(trim(p_note), 1000), 'refund_obligation', v_obl, 'billing_rows_excluded', v_cola, 'saldos', v_before));

  RETURN jsonb_build_object('status','regularizado','reference',v_ref,'conciliation_id',v_cid,'payment_id',p.id,'target_reservation_id',t.id,
    'amount',p.amount,'billing_rows_excluded',v_cola,'refund_closed',v_obl IS NOT NULL,'saldos',v_after);
END $function$;
REVOKE ALL ON FUNCTION public.admin_regularize_applied_camp_credit(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_regularize_applied_camp_credit(uuid, uuid, text) TO authenticated;
