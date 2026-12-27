-- Regularización de créditos entre camps YA aplicados, cuando un mismo recibo asistido cubrió a varios titulares
-- (grupo). Amplía la regularización individual (0189) sin cambiarla: no crea pagos ni devoluciones, no modifica
-- el recibo, los pagos, los importes ni las fechas. Registra la distribución exacta origen → pago de destino,
-- incluida la parte cedida entre titulares, que exige autorización expresa.

CREATE TABLE IF NOT EXISTS public.training_camp_credit_regularization_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conciliation_id uuid NOT NULL REFERENCES public.training_camp_credit_conciliations(id),
  receipt_id uuid NOT NULL,
  source_reservation_id uuid NOT NULL REFERENCES public.event_reservations(id),
  payment_id uuid NOT NULL REFERENCES public.reservation_payments(id),
  target_reservation_id uuid NOT NULL REFERENCES public.event_reservations(id),
  source_holder_alumno_id uuid NOT NULL,
  target_holder_alumno_id uuid NOT NULL,
  amount_ars numeric NOT NULL CHECK (amount_ars > 0),
  is_cession boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_reservation_id, payment_id)
);
CREATE INDEX IF NOT EXISTS camp_reg_alloc_conciliation_idx ON public.training_camp_credit_regularization_allocations (conciliation_id);
CREATE INDEX IF NOT EXISTS camp_reg_alloc_payment_idx ON public.training_camp_credit_regularization_allocations (payment_id);
CREATE INDEX IF NOT EXISTS camp_reg_alloc_target_idx ON public.training_camp_credit_regularization_allocations (target_reservation_id);
GRANT SELECT ON public.training_camp_credit_regularization_allocations TO authenticated;
GRANT ALL ON public.training_camp_credit_regularization_allocations TO service_role;
ALTER TABLE public.training_camp_credit_regularization_allocations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS camp_reg_alloc_admin ON public.training_camp_credit_regularization_allocations;
CREATE POLICY camp_reg_alloc_admin ON public.training_camp_credit_regularization_allocations FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()));

-- La distribución solo nace dentro de una regularización y después no se toca. Un pago representa un solo crédito.
CREATE OR REPLACE FUNCTION public.guard_camp_credit_regularization_allocation()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE v text := current_setting('reybaud.camp_credit_conciliation', true);
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'La distribución de un crédito regularizado no se modifica ni se elimina'; END IF;
  IF v IS NULL OR v = '' OR v <> NEW.conciliation_id::text THEN RAISE EXCEPTION 'La distribución de créditos solo se registra mediante la regularización'; END IF;
  IF EXISTS (SELECT 1 FROM training_camp_credit_conciliations WHERE payment_id = NEW.payment_id)
     OR EXISTS (SELECT 1 FROM training_camp_credit_regularization_allocations WHERE payment_id = NEW.payment_id AND conciliation_id <> NEW.conciliation_id) THEN
    RAISE EXCEPTION 'Ese pago ya está vinculado a otro crédito'; END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS trg_guard_camp_credit_regularization_allocation ON public.training_camp_credit_regularization_allocations;
CREATE TRIGGER trg_guard_camp_credit_regularization_allocation BEFORE INSERT OR UPDATE OR DELETE ON public.training_camp_credit_regularization_allocations
  FOR EACH ROW EXECUTE FUNCTION public.guard_camp_credit_regularization_allocation();

-- Misma clasificación de siempre (no es ingreso, no es facturable, es inmutable), ahora también para pagos de un grupo.
CREATE OR REPLACE FUNCTION public.is_camp_credit_payment(p_payment_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.training_camp_credit_conciliations c WHERE c.payment_id = p_payment_id AND c.status = 'ejecutada')
      OR EXISTS (SELECT 1 FROM public.training_camp_credit_regularization_allocations a JOIN public.training_camp_credit_conciliations c ON c.id = a.conciliation_id
                  WHERE a.payment_id = p_payment_id AND c.status = 'ejecutada')
$function$;

DO $$
DECLARE d text; n text;
BEGIN
  -- La regularización individual no toma un pago que ya pertenece a un grupo, ni muestra un grupo como si fuera individual.
  d := pg_get_functiondef('public.admin_regularize_applied_camp_credit(uuid,uuid,text)'::regprocedure);
  IF position('is_camp_credit_payment' in d) = 0 THEN
    n := replace(d, $r$IF EXISTS (SELECT 1 FROM training_camp_credit_conciliations WHERE payment_id = p_payment_id) THEN$r$,
                    $r$IF is_camp_credit_payment(p_payment_id) OR EXISTS (SELECT 1 FROM training_camp_credit_conciliations WHERE payment_id = p_payment_id) THEN$r$);
    IF n = d THEN RAISE EXCEPTION 'No se pudo parchear admin_regularize_applied_camp_credit'; END IF;
    EXECUTE n;
  END IF;
  d := pg_get_functiondef('public.admin_applied_camp_credit_preview(uuid)'::regprocedure);
  IF position('is_camp_credit_payment' in d) = 0 THEN
    n := replace(d, $r$WHERE x.source_reservation_id = s.id;$r$, $r$WHERE x.source_reservation_id = s.id AND c.payment_id IS NOT NULL;$r$);
    IF n = d THEN RAISE EXCEPTION 'No se pudo parchear la vista previa (vínculo)'; END IF;
    d := n;
    n := replace(d, $r$AND NOT EXISTS (SELECT 1 FROM training_camp_credit_conciliations c WHERE c.payment_id = p.id);$r$,
                    $r$AND NOT EXISTS (SELECT 1 FROM training_camp_credit_conciliations c WHERE c.payment_id = p.id) AND NOT is_camp_credit_payment(p.id);$r$);
    IF n = d THEN RAISE EXCEPTION 'No se pudo parchear la vista previa (candidatos)'; END IF;
    EXECUTE n;
  END IF;
END $$;

-- Foto de importes, cuotas y pagos de las reservas involucradas: debe ser idéntica antes y después.
CREATE OR REPLACE FUNCTION public._camp_credit_group_snapshot(p_reservations uuid[])
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'reservas', (SELECT jsonb_agg(jsonb_build_object('id', id, 'total', amount_total, 'pagado', amount_paid, 'saldo', balance_due, 'estado_pago', payment_status, 'estado', reservation_status) ORDER BY id)
                   FROM event_reservations WHERE id = ANY(p_reservations)),
    'cuotas', (SELECT jsonb_agg(jsonb_build_object('reserva', reservation_id, 'n', installment_number, 'importe', amount, 'pagado', paid_amount, 'saldo', balance_due, 'estado', status, 'vence', due_date) ORDER BY reservation_id, installment_number)
                 FROM reservation_installments WHERE reservation_id = ANY(p_reservations)),
    'pagos', (SELECT jsonb_agg(jsonb_build_object('id', id, 'reserva', reservation_id, 'importe', amount, 'fecha', payment_date, 'medio', payment_method, 'estado', status, 'referencia', payment_reference) ORDER BY id)
                FROM reservation_payments WHERE reservation_id = ANY(p_reservations)))
$function$;
REVOKE ALL ON FUNCTION public._camp_credit_group_snapshot(uuid[]) FROM PUBLIC, anon, authenticated;

-- Plan de distribución (solo lectura). Valida todo y falla con el motivo si algo no cierra.
-- Regla: cada origen cubre primero el pago de su propio titular; el sobrante se cede al pago que quedó sin cubrir.
-- Si hay más de un sobrante y más de un faltante, la distribución no es única y no se propone nada.
CREATE OR REPLACE FUNCTION public._camp_credit_group_plan(p_receipt_id uuid, p_sources uuid[])
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r record; s record; p record; o record; v_has_obl boolean;
  v_src jsonb := '[]'::jsonb; v_pay jsonb := '[]'::jsonb; v_dist jsonb := '[]'::jsonb;
  s_id uuid[] := '{}'; s_al uuid[] := '{}'; s_rem numeric[] := '{}';
  p_id uuid[] := '{}'; p_res uuid[] := '{}'; p_al uuid[] := '{}'; p_rem numeric[] := '{}';
  v_avail numeric; v_h uuid; v_hn int; v_hname text; v_sum_s numeric := 0; v_sum_p numeric := 0; v_last_cancel timestamptz;
  i int; j int; x numeric; n_sur int := 0; n_def int := 0; v_cession numeric := 0;
BEGIN
  SELECT * INTO r FROM trip_assisted_receipts WHERE id = p_receipt_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Recibo inexistente'; END IF;
  IF p_sources IS NULL OR cardinality(p_sources) < 2 OR cardinality(p_sources) <> (SELECT count(DISTINCT u) FROM unnest(p_sources) u) THEN
    RAISE EXCEPTION 'Indicá al menos dos reservas de origen distintas (para una sola usá la regularización individual)'; END IF;

  FOR s IN SELECT e.id, e.alumno_id, e.reservation_status, e.cancelled_at, e.currency_snapshot, ev.title, nullif(trim(concat_ws(' ', a.nombre, a.apellido)), '') AS holder
             FROM event_reservations e LEFT JOIN events ev ON ev.id = e.event_id LEFT JOIN alumnos a ON a.id = e.alumno_id
            WHERE e.id = ANY(p_sources) ORDER BY e.id LOOP
    IF s.reservation_status <> 'cancelada' OR s.cancelled_at IS NULL THEN RAISE EXCEPTION 'La reserva de origen % no está cancelada', left(s.id::text, 8); END IF;
    IF s.alumno_id IS NULL THEN RAISE EXCEPTION 'La reserva de origen % no tiene titular identificado', left(s.id::text, 8); END IF;
    IF coalesce(s.currency_snapshot, 'ARS') <> 'ARS' THEN RAISE EXCEPTION 'Solo se regularizan créditos en pesos'; END IF;
    IF EXISTS (SELECT 1 FROM training_camp_credit_conciliation_sources WHERE source_reservation_id = s.id)
       OR EXISTS (SELECT 1 FROM training_camp_credit_accounts WHERE source_reservation_id = s.id) THEN
      RAISE EXCEPTION 'El saldo de la reserva de origen % ya fue usado como crédito', left(s.id::text, 8); END IF;
    v_avail := _camp_credit_source_available(s.id);
    IF v_avail <= 0 THEN RAISE EXCEPTION 'La reserva de origen % no tiene saldo disponible', left(s.id::text, 8); END IF;
    SELECT * INTO o FROM reservation_refund_obligations WHERE reservation_id = s.id;
    v_has_obl := FOUND;
    IF v_has_obl AND (o.moneda <> 'ARS' OR o.monto_devuelto <> 0 OR o.estado NOT IN ('revision_manual','pendiente','no_corresponde')) THEN
      RAISE EXCEPTION 'La devolución de la reserva de origen % ya tiene movimientos (estado %, devuelto %)', left(s.id::text, 8), o.estado, o.monto_devuelto; END IF;
    s_id := s_id || s.id; s_al := s_al || s.alumno_id; s_rem := s_rem || v_avail;
    v_sum_s := v_sum_s + v_avail; v_last_cancel := greatest(v_last_cancel, s.cancelled_at);
    v_src := v_src || jsonb_build_object('reservation_id', s.id, 'alumno_id', s.alumno_id, 'holder', s.holder, 'event', s.title, 'available', v_avail,
      'refund', CASE WHEN v_has_obl THEN jsonb_build_object('id', o.id, 'estado', o.estado, 'regla', o.regla_aplicada, 'monto_sugerido', o.monto_sugerido) END);
  END LOOP;
  IF cardinality(s_id) <> cardinality(p_sources) THEN RAISE EXCEPTION 'Alguna reserva de origen no existe'; END IF;

  FOR p IN SELECT a.amount AS alloc_amount, a.reservation_id AS alloc_res, pay.id AS pid, pay.reservation_id AS pres, pay.amount, pay.currency, pay.status, pay.anulado_at,
                  pay.payment_method, pay.mp_payment_id, pay.created_at, pay.payment_date, pay.payment_reference, pay.equivalent_amount_event_currency,
                  t.alumno_id AS t_alumno, t.external_email, t.cancelled_at AS t_cancelled, t.reservation_status AS t_status, t.currency_snapshot AS t_cur,
                  t.amount_total, t.amount_paid, t.balance_due, ev.title
             FROM trip_assisted_receipt_allocations a LEFT JOIN reservation_payments pay ON pay.id = a.payment_id
             LEFT JOIN event_reservations t ON t.id = pay.reservation_id LEFT JOIN events ev ON ev.id = t.event_id
            WHERE a.receipt_id = r.id ORDER BY a.payment_id LOOP
    IF p.pid IS NULL OR p.pres IS DISTINCT FROM p.alloc_res OR p.amount <> p.alloc_amount THEN RAISE EXCEPTION 'El recibo no coincide con sus pagos registrados'; END IF;
    IF p.t_cancelled IS NOT NULL OR p.t_status = 'cancelada' THEN RAISE EXCEPTION 'La reserva de destino % está cancelada', left(p.pres::text, 8); END IF;
    IF p.pres = ANY(s_id) THEN RAISE EXCEPTION 'Un pago del recibo pertenece a una reserva de origen'; END IF;
    IF p.status <> 'validado' OR p.anulado_at IS NOT NULL THEN RAISE EXCEPTION 'El pago % no está validado o fue anulado', left(p.pid::text, 8); END IF;
    IF p.currency <> 'ARS' OR coalesce(p.t_cur, 'ARS') <> 'ARS' OR coalesce(p.equivalent_amount_event_currency, p.amount) <> p.amount THEN
      RAISE EXCEPTION 'Solo se regularizan créditos en pesos sobre reservas en pesos'; END IF;
    IF p.payment_method IN ('credito_interevento','mercadopago') OR p.mp_payment_id IS NOT NULL OR is_camp_credit_payment(p.pid)
       OR EXISTS (SELECT 1 FROM training_camp_credit_conciliations c WHERE c.payment_id = p.pid)
       OR EXISTS (SELECT 1 FROM mp_account_movements m WHERE m.reservation_payment_id = p.pid) THEN
      RAISE EXCEPTION 'El pago % tiene un cobro real asociado o ya es un crédito', left(p.pid::text, 8); END IF;
    IF p.created_at < v_last_cancel THEN RAISE EXCEPTION 'El pago % es anterior a la cancelación de un origen', left(p.pid::text, 8); END IF;
    IF EXISTS (SELECT 1 FROM devoluciones WHERE reservation_payment_id = p.pid) THEN RAISE EXCEPTION 'El pago % ya tiene una devolución registrada', left(p.pid::text, 8); END IF;
    IF EXISTS (SELECT 1 FROM facturas f WHERE f.referencia_tipo = 'reservation_payment' AND f.referencia_id = p.pid AND (f.estado IN ('emitida','emitiendo') OR f.cae IS NOT NULL)) THEN
      RAISE EXCEPTION 'El pago % ya tiene un comprobante emitido: primero hay que resolverlo en Facturación', left(p.pid::text, 8); END IF;
    -- Titular del destino: la ficha de la reserva o, si es un acompañante sin ficha vinculada, la única ficha vigente con ese mismo correo.
    v_h := p.t_alumno;
    IF v_h IS NULL AND nullif(trim(p.external_email), '') IS NOT NULL THEN
      SELECT count(*), (array_agg(id))[1] INTO v_hn, v_h FROM alumnos WHERE fusionada_en IS NULL AND lower(trim(email)) = lower(trim(p.external_email));
      IF v_hn <> 1 THEN v_h := NULL; END IF;
    END IF;
    IF v_h IS NULL THEN RAISE EXCEPTION 'El titular de la reserva de destino % no está identificado con una ficha', left(p.pres::text, 8); END IF;
    SELECT nullif(trim(concat_ws(' ', nombre, apellido)), '') INTO v_hname FROM alumnos WHERE id = v_h;
    p_id := p_id || p.pid; p_res := p_res || p.pres; p_al := p_al || v_h; p_rem := p_rem || p.amount; v_sum_p := v_sum_p + p.amount;
    v_pay := v_pay || jsonb_build_object('payment_id', p.pid, 'reservation_id', p.pres, 'alumno_id', v_h, 'holder', v_hname, 'event', p.title, 'amount', p.amount,
      'payment_date', p.payment_date, 'method', p.payment_method, 'reference', p.payment_reference,
      'target_total', p.amount_total, 'target_paid', p.amount_paid, 'target_balance', p.balance_due,
      'billing', (SELECT string_agg(q.estado, ', ') FROM facturacion_cola q WHERE q.referencia_tipo = 'reservation_payment' AND q.referencia_id = p.pid));
  END LOOP;
  IF cardinality(p_id) = 0 THEN RAISE EXCEPTION 'El recibo no tiene pagos'; END IF;
  IF v_sum_p <> r.amount THEN RAISE EXCEPTION 'La distribución del recibo (ARS %) no suma su importe (ARS %)', v_sum_p, r.amount; END IF;
  IF v_sum_s <> r.amount THEN RAISE EXCEPTION 'El saldo disponible de los orígenes (ARS %) no coincide con el recibo (ARS %)', v_sum_s, r.amount; END IF;
  FOR i IN 1..cardinality(s_id) LOOP
    IF NOT (s_al[i] = ANY(p_al)) THEN
      RAISE EXCEPTION 'El titular de la reserva de origen % no tiene un pago propio en ese recibo: una cesión total requiere otro circuito', left(s_id[i]::text, 8); END IF;
  END LOOP;

  FOR i IN 1..cardinality(s_id) LOOP FOR j IN 1..cardinality(p_id) LOOP
    IF s_al[i] = p_al[j] AND s_rem[i] > 0 AND p_rem[j] > 0 THEN
      x := least(s_rem[i], p_rem[j]); s_rem[i] := s_rem[i] - x; p_rem[j] := p_rem[j] - x;
      v_dist := v_dist || jsonb_build_object('source_reservation_id', s_id[i], 'source_alumno_id', s_al[i], 'payment_id', p_id[j], 'target_reservation_id', p_res[j], 'target_alumno_id', p_al[j], 'amount', x, 'cession', false);
    END IF;
  END LOOP; END LOOP;
  SELECT count(*) INTO n_sur FROM unnest(s_rem) u WHERE u > 0;
  SELECT count(*) INTO n_def FROM unnest(p_rem) u WHERE u > 0;
  IF n_sur > 1 AND n_def > 1 THEN RAISE EXCEPTION 'La distribución entre titulares no es única: no se puede determinar qué saldo cubrió cada pago'; END IF;
  FOR i IN 1..cardinality(s_id) LOOP FOR j IN 1..cardinality(p_id) LOOP
    IF s_rem[i] > 0 AND p_rem[j] > 0 THEN
      x := least(s_rem[i], p_rem[j]); s_rem[i] := s_rem[i] - x; p_rem[j] := p_rem[j] - x; v_cession := v_cession + x;
      v_dist := v_dist || jsonb_build_object('source_reservation_id', s_id[i], 'source_alumno_id', s_al[i], 'payment_id', p_id[j], 'target_reservation_id', p_res[j], 'target_alumno_id', p_al[j], 'amount', x, 'cession', true);
    END IF;
  END LOOP; END LOOP;
  IF EXISTS (SELECT 1 FROM unnest(s_rem) u WHERE u <> 0) OR EXISTS (SELECT 1 FROM unnest(p_rem) u WHERE u <> 0) THEN RAISE EXCEPTION 'La distribución no cierra'; END IF;

  RETURN jsonb_build_object('receipt', jsonb_build_object('id', r.id, 'reference', r.reference, 'amount', r.amount, 'payment_date', r.payment_date, 'method', r.method, 'booking_id', r.booking_id),
    'sources', v_src, 'payments', v_pay, 'distribution', v_dist, 'cession_total', v_cession);
END $function$;
REVOKE ALL ON FUNCTION public._camp_credit_group_plan(uuid, uuid[]) FROM PUBLIC, anon, authenticated;

-- Vista previa para administración (solo lectura): vínculo de grupo existente o propuestas con su distribución.
CREATE OR REPLACE FUNCTION public.admin_applied_camp_credit_group_preview(p_source_reservation_id uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE s record; rc record; v_done jsonb; v_props jsonb := '[]'::jsonb; v_srcs uuid[]; v_avail numeric; v_email text;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(has_role(auth.uid(),'admin'::app_role) OR is_super_admin(auth.uid()), false) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  SELECT * INTO s FROM event_reservations WHERE id = p_source_reservation_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva inexistente'; END IF;
  SELECT jsonb_build_object('reference', c.reference, 'executed_at', c.executed_at, 'note', c.authorization_note, 'total', c.total_ars,
           'allocations', (SELECT jsonb_agg(jsonb_build_object('source_reservation_id', a.source_reservation_id, 'source_holder', nullif(trim(concat_ws(' ', sa.nombre, sa.apellido)), ''),
                              'payment_id', a.payment_id, 'target_reservation_id', a.target_reservation_id, 'target_holder', nullif(trim(concat_ws(' ', ta.nombre, ta.apellido)), ''),
                              'target_event', e.title, 'amount', a.amount_ars, 'cession', a.is_cession) ORDER BY a.source_reservation_id, a.payment_id)
                             FROM training_camp_credit_regularization_allocations a LEFT JOIN alumnos sa ON sa.id = a.source_holder_alumno_id
                             LEFT JOIN alumnos ta ON ta.id = a.target_holder_alumno_id LEFT JOIN event_reservations t ON t.id = a.target_reservation_id LEFT JOIN events e ON e.id = t.event_id
                            WHERE a.conciliation_id = c.id))
    INTO v_done FROM training_camp_credit_conciliations c
   WHERE c.status = 'ejecutada' AND EXISTS (SELECT 1 FROM training_camp_credit_regularization_allocations a WHERE a.conciliation_id = c.id AND a.source_reservation_id = s.id)
   LIMIT 1;

  IF v_done IS NULL AND s.reservation_status = 'cancelada' AND s.cancelled_at IS NOT NULL AND s.alumno_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM training_camp_credit_conciliation_sources WHERE source_reservation_id = s.id) THEN
    v_avail := _camp_credit_source_available(s.id);
    SELECT lower(trim(email)) INTO v_email FROM alumnos WHERE id = s.alumno_id AND fusionada_en IS NULL;
    IF v_avail > 0 THEN
      FOR rc IN SELECT x.id, x.amount, x.reference, x.payment_date, x.method, x.created_at FROM trip_assisted_receipts x
                 WHERE x.created_at >= s.cancelled_at AND x.amount > v_avail
                   AND (SELECT count(*) FROM trip_assisted_receipt_allocations a WHERE a.receipt_id = x.id) >= 2
                   AND EXISTS (SELECT 1 FROM trip_assisted_receipt_allocations a JOIN event_reservations t ON t.id = a.reservation_id
                                WHERE a.receipt_id = x.id AND t.cancelled_at IS NULL
                                  AND (t.alumno_id = s.alumno_id OR (t.alumno_id IS NULL AND v_email IS NOT NULL AND lower(trim(t.external_email)) = v_email)))
                   AND NOT EXISTS (SELECT 1 FROM trip_assisted_receipt_allocations a WHERE a.receipt_id = x.id AND is_camp_credit_payment(a.payment_id))
                 ORDER BY x.created_at, x.id LOOP
        -- Los demás orígenes: reservas canceladas con saldo de los otros titulares de ese mismo recibo.
        SELECT array_agg(DISTINCT e.id) INTO v_srcs
          FROM trip_assisted_receipt_allocations a JOIN event_reservations t ON t.id = a.reservation_id
          JOIN alumnos h ON (h.id = t.alumno_id OR (t.alumno_id IS NULL AND h.fusionada_en IS NULL AND lower(trim(h.email)) = lower(trim(t.external_email))))
          JOIN event_reservations e ON e.alumno_id = h.id AND e.reservation_status = 'cancelada' AND e.cancelled_at IS NOT NULL AND e.cancelled_at <= rc.created_at
         WHERE a.receipt_id = rc.id AND h.id <> s.alumno_id AND _camp_credit_source_available(e.id) > 0
           AND NOT EXISTS (SELECT 1 FROM training_camp_credit_conciliation_sources x WHERE x.source_reservation_id = e.id);
        v_srcs := array_append(coalesce(v_srcs, '{}'::uuid[]), s.id);
        BEGIN
          v_props := v_props || jsonb_build_array(_camp_credit_group_plan(rc.id, v_srcs) || jsonb_build_object('source_ids', to_jsonb(v_srcs)));
        EXCEPTION WHEN OTHERS THEN
          v_props := v_props || jsonb_build_array(jsonb_build_object('receipt', jsonb_build_object('id', rc.id, 'reference', rc.reference, 'amount', rc.amount, 'payment_date', rc.payment_date, 'method', rc.method), 'blocked', SQLERRM));
        END;
      END LOOP;
    END IF;
  END IF;
  RETURN jsonb_build_object('done', v_done, 'proposals', v_props, 'can_execute', is_super_admin(auth.uid()));
END $function$;
REVOKE ALL ON FUNCTION public.admin_applied_camp_credit_group_preview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_applied_camp_credit_group_preview(uuid) TO authenticated;

-- Regularización de grupo: solo super administración, una sola transacción, repetible sin efectos.
CREATE OR REPLACE FUNCTION public.admin_regularize_applied_camp_credit_group(p_receipt_id uuid, p_source_reservation_ids uuid[], p_note text, p_confirm_cession boolean DEFAULT false)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_actor uuid := auth.uid(); c record; q record; e jsonb; d jsonb; v_plan jsonb; v_ref text; v_cid uuid; v_acc uuid;
  v_srcs uuid[]; v_tgts uuid[]; v_pays uuid[]; v_before jsonb; v_after jsonb; v_cola int := 0; v_closed int := 0; v_cession numeric; v_total numeric;
  v_tt numeric; v_tp numeric; v_booking uuid; v_obls jsonb := '[]'::jsonb; v_detail text;
BEGIN
  IF v_actor IS NULL OR NOT is_super_admin(v_actor) THEN RAISE EXCEPTION 'Solo super administración'; END IF;
  IF p_receipt_id IS NULL OR p_source_reservation_ids IS NULL THEN RAISE EXCEPTION 'Faltan el recibo o las reservas de origen'; END IF;
  IF length(trim(coalesce(p_note,''))) < 10 THEN RAISE EXCEPTION 'Indicá quién autorizó el crédito y por qué'; END IF;
  SELECT array_agg(DISTINCT u ORDER BY u) INTO v_srcs FROM unnest(p_source_reservation_ids) u;

  PERFORM 1 FROM trip_assisted_receipts WHERE id = p_receipt_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Recibo inexistente'; END IF;
  v_ref := 'REGG-' || p_receipt_id::text;

  -- Idempotencia: el mismo recibo con los mismos orígenes devuelve lo ya guardado, sin tocar nada.
  SELECT * INTO c FROM training_camp_credit_conciliations WHERE reference = v_ref;
  IF FOUND THEN
    IF c.kind = 'regularizacion' AND c.status = 'ejecutada'
       AND (SELECT array_agg(DISTINCT a.source_reservation_id ORDER BY a.source_reservation_id) FROM training_camp_credit_regularization_allocations a WHERE a.conciliation_id = c.id) = v_srcs THEN
      RETURN jsonb_build_object('status','ya_regularizado','reference',c.reference,'conciliation_id',c.id,'amount',c.total_ars,
        'distribution', (SELECT jsonb_agg(jsonb_build_object('source_reservation_id', a.source_reservation_id, 'payment_id', a.payment_id, 'target_reservation_id', a.target_reservation_id, 'amount', a.amount_ars, 'cession', a.is_cession) ORDER BY a.source_reservation_id, a.payment_id)
                           FROM training_camp_credit_regularization_allocations a WHERE a.conciliation_id = c.id));
    END IF;
    RAISE EXCEPTION 'Ese recibo ya fue regularizado con otros orígenes (%)', c.reference;
  END IF;

  SELECT array_agg(DISTINCT reservation_id), array_agg(DISTINCT payment_id) INTO v_tgts, v_pays FROM trip_assisted_receipt_allocations WHERE receipt_id = p_receipt_id;
  PERFORM 1 FROM event_reservations WHERE id = ANY(v_srcs || coalesce(v_tgts, '{}'::uuid[])) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM reservation_payments WHERE id = ANY(coalesce(v_pays, '{}'::uuid[])) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM reservation_refund_obligations WHERE reservation_id = ANY(v_srcs) ORDER BY id FOR UPDATE;

  v_plan := _camp_credit_group_plan(p_receipt_id, v_srcs);
  v_cession := (v_plan->>'cession_total')::numeric;
  v_total := (v_plan#>>'{receipt,amount}')::numeric;
  IF v_cession > 0 AND p_confirm_cession IS NOT TRUE THEN
    RAISE EXCEPTION 'La distribución incluye ARS % cedidos entre titulares: hace falta la autorización expresa de esa cesión', v_cession; END IF;

  v_before := _camp_credit_group_snapshot(v_srcs || v_tgts);
  SELECT sum(amount_total), sum(amount_paid) INTO v_tt, v_tp FROM event_reservations WHERE id = ANY(v_tgts);

  INSERT INTO training_camp_credit_conciliations (reference, kind, target_reservation_id, total_ars, fx_ars_per_unit, recognized_amount, recognized_currency,
      expected_target_total, expected_target_paid_before, authorization_note, authorized_by, status)
    VALUES (v_ref, 'regularizacion', (v_plan#>>'{payments,0,reservation_id}')::uuid, v_total, 1, v_total, 'ARS', v_tt, v_tp - v_total, left(trim(p_note), 1000), v_actor, 'aprobada')
    RETURNING id INTO v_cid;
  PERFORM set_config('reybaud.camp_credit_conciliation', v_cid::text, true);

  FOR e IN SELECT * FROM jsonb_array_elements(v_plan->'sources') LOOP
    INSERT INTO training_camp_credit_conciliation_sources (conciliation_id, source_reservation_id, holder_alumno_id, amount_ars, is_cession, note)
      VALUES (v_cid, (e->>'reservation_id')::uuid, (e->>'alumno_id')::uuid, (e->>'available')::numeric,
        EXISTS (SELECT 1 FROM jsonb_array_elements(v_plan->'distribution') x WHERE x->>'source_reservation_id' = e->>'reservation_id' AND (x->>'cession')::boolean),
        'Regularización de crédito ya aplicado (grupo): recibo ' || p_receipt_id);
    INSERT INTO training_camp_credit_accounts (source_reservation_id, beneficiary_alumno_id, currency, balance)
      VALUES ((e->>'reservation_id')::uuid, (e->>'alumno_id')::uuid, 'ARS', 0) RETURNING id INTO v_acc;
    INSERT INTO training_camp_credit_ledger (account_id, kind, amount, idempotency_key, actor_id, conciliation_id)
      VALUES (v_acc, 'issue', (e->>'available')::numeric, md5(v_ref||':issue:'||(e->>'reservation_id'))::uuid, v_actor, v_cid);
    v_detail := NULL;
    FOR d IN SELECT * FROM jsonb_array_elements(v_plan->'distribution') x WHERE x->>'source_reservation_id' = e->>'reservation_id' LOOP
      INSERT INTO training_camp_credit_ledger (account_id, kind, amount, target_reservation_id, idempotency_key, actor_id, conciliation_id)
        VALUES (v_acc, 'apply', (d->>'amount')::numeric, (d->>'target_reservation_id')::uuid, md5(v_ref||':apply:'||(d->>'source_reservation_id')||':'||(d->>'payment_id'))::uuid, v_actor, v_cid);
      INSERT INTO training_camp_credit_regularization_allocations (conciliation_id, receipt_id, source_reservation_id, payment_id, target_reservation_id,
          source_holder_alumno_id, target_holder_alumno_id, amount_ars, is_cession)
        VALUES (v_cid, p_receipt_id, (d->>'source_reservation_id')::uuid, (d->>'payment_id')::uuid, (d->>'target_reservation_id')::uuid,
          (d->>'source_alumno_id')::uuid, (d->>'target_alumno_id')::uuid, (d->>'amount')::numeric, (d->>'cession')::boolean);
      v_detail := concat_ws('; ', v_detail, format('ARS %s en la reserva %s%s', d->>'amount', left(d->>'target_reservation_id', 8), CASE WHEN (d->>'cession')::boolean THEN ' (cesión autorizada)' ELSE '' END));
    END LOOP;
    -- La devolución pendiente del origen se cierra como crédito aplicado: sin devolución en dinero y sin tocar importes.
    IF e->'refund' IS NOT NULL AND e->'refund' <> 'null'::jsonb THEN
      UPDATE reservation_refund_obligations SET estado = 'credito_aplicado', updated_at = now(),
             regla_aplicada = format('Saldo aplicado como crédito: %s (%s). Sin devolución en dinero.', v_detail, v_ref)
       WHERE id = (e#>>'{refund,id}')::uuid;
      v_closed := v_closed + 1;
      v_obls := v_obls || jsonb_build_array(e->'refund' || jsonb_build_object('reservation_id', e->>'reservation_id'));
    END IF;
  END LOOP;
  UPDATE training_camp_credit_conciliations SET status = 'ejecutada', executed_by = v_actor, executed_at = now() WHERE id = v_cid;
  PERFORM set_config('reybaud.camp_credit_conciliation', '', true);

  -- No es ingreso nuevo: cada pago del recibo sale de la cola de facturación por la exclusión reversible y auditada de siempre.
  FOR q IN SELECT id, estado, excluida_facturacion FROM facturacion_cola WHERE referencia_tipo = 'reservation_payment' AND referencia_id = ANY(v_pays) ORDER BY id FOR UPDATE LOOP
    IF NOT (q.excluida_facturacion OR q.estado = 'excluida') THEN
      UPDATE facturacion_cola SET excluida_facturacion = true, estado = 'excluida' WHERE id = q.id;
      v_cola := v_cola + 1;
    END IF;
  END LOOP;

  FOR e IN SELECT * FROM jsonb_array_elements(v_plan->'payments') LOOP
    SELECT booking_id INTO v_booking FROM trip_assisted_reservations WHERE reservation_id = (e->>'reservation_id')::uuid;
    IF v_booking IS NOT NULL THEN
      INSERT INTO trip_assisted_history (booking_id, actor, action, details)
      VALUES (v_booking, v_actor, 'credito_regularizado', jsonb_build_object('reference', v_ref, 'conciliation_id', v_cid, 'receipt_id', p_receipt_id, 'payment_id', e->>'payment_id',
        'reservation_id', e->>'reservation_id', 'amount', (e->>'amount')::numeric, 'note', left(trim(p_note), 500),
        'origenes', (SELECT jsonb_agg(jsonb_build_object('source_reservation_id', x->>'source_reservation_id', 'amount', (x->>'amount')::numeric, 'cesion', (x->>'cession')::boolean))
                       FROM jsonb_array_elements(v_plan->'distribution') x WHERE x->>'payment_id' = e->>'payment_id'),
        'aclaracion', 'El pago registrado como ' || (e->>'method') || ' es crédito de reservas canceladas: no hubo ingreso nuevo de dinero.'));
    END IF;
  END LOOP;

  v_after := _camp_credit_group_snapshot(v_srcs || v_tgts);
  IF v_after IS DISTINCT FROM v_before THEN RAISE EXCEPTION 'La regularización alteró importes, fechas o pagos: se revierte'; END IF;

  INSERT INTO audit_log (user_id, user_email, user_role, action, entity_type, entity_id, details)
  VALUES (v_actor, (SELECT email FROM admin_profiles WHERE user_id = v_actor), 'super_admin', 'camp_credit_group_regularized', 'trip_assisted_receipt', p_receipt_id::text,
    jsonb_build_object('conciliation_id', v_cid, 'reference', v_ref, 'receipt_id', p_receipt_id, 'total_ars', v_total, 'cession_ars', v_cession, 'cession_confirmed', p_confirm_cession IS TRUE,
      'sources', v_plan->'sources', 'distribution', v_plan->'distribution', 'authorization', left(trim(p_note), 1000),
      'refund_obligations', v_obls, 'billing_rows_excluded', v_cola, 'saldos', v_before));

  RETURN jsonb_build_object('status','regularizado','reference',v_ref,'conciliation_id',v_cid,'amount',v_total,'cession_total',v_cession,
    'distribution', v_plan->'distribution','billing_rows_excluded',v_cola,'refunds_closed',v_closed,'saldos',v_after);
END $function$;
REVOKE ALL ON FUNCTION public.admin_regularize_applied_camp_credit_group(uuid, uuid[], text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_regularize_applied_camp_credit_group(uuid, uuid[], text, boolean) TO authenticated;
