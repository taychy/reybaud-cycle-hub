-- Caso autorizado por la administración (Scarlett Tayná, 27/12/2026): los saldos de las reservas canceladas de San Luis 2026
-- 70b5606f (ARS 517.000) y eb9070ef (ARS 392.430) ya estaban aplicados en las reservas f56d9e62 y 8de7d9b1 del Mini Camp de
-- enero 2027 mediante un único recibo asistido compartido (b2c276c9, ARS 909.430, 10/12), cargado como transferencia y
-- repartido en partes iguales (ARS 454.715 cada una). Se regulariza con el mismo mecanismo de administración
-- (admin_regularize_applied_camp_credit_group), a nombre de quien lo autorizó, con la cesión de ARS 62.285 entre titulares.
-- No crea pagos ni devoluciones ni cambia el recibo, importes o fechas. En una base sin este recibo no hace nada.
DO $$
DECLARE v_actor uuid := '0d70cac6-b7ff-4041-a90e-d40614f39622'; v_rc uuid := 'b2c276c9-4c4b-43b8-8723-92a9c551472d';
        s1 uuid := '70b5606f-4bca-43a4-8026-3fe2d5609f67'; s2 uuid := 'eb9070ef-ca35-49c8-92eb-8381263dcbd0';
        d1 uuid := 'f56d9e62-97db-42ec-899c-b927c24e8a71'; d2 uuid := '8de7d9b1-3eb4-4a87-beb2-cdbc60b7428b';
        p1 uuid := '2eb56e1b-1e88-489c-ad8c-a75f4b2fcf5c'; p2 uuid := '74cdf80c-05f0-43a3-a867-0b4dfdd44147';
        v_all uuid[]; v_dist text := '70b5606f>2eb56e1b:454715:false,70b5606f>74cdf80c:62285:true,eb9070ef>74cdf80c:392430:false';
        r jsonb; v_plan jsonb; v_email text; v_snap jsonb; v_npay int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.trip_assisted_receipts WHERE id = v_rc) THEN RAISE NOTICE 'Caso no presente en esta base: sin cambios'; RETURN; END IF;
  v_all := ARRAY[s1, s2, d1, d2];

  -- Invariantes del caso, tal como fue informado. Si algo difiere, no se ejecuta nada.
  IF (SELECT string_agg(left(id::text,8) || ':' || reservation_status || ':' || amount_paid::bigint, ',' ORDER BY id) FROM public.event_reservations WHERE id IN (s1, s2))
     IS DISTINCT FROM '70b5606f:cancelada:517000,eb9070ef:cancelada:392430' THEN RAISE EXCEPTION 'Orígenes distintos de lo informado'; END IF;
  IF public._camp_credit_source_available(s1) <> 517000 OR public._camp_credit_source_available(s2) <> 392430 THEN RAISE EXCEPTION 'Saldo disponible de los orígenes distinto de lo informado'; END IF;
  IF EXISTS (SELECT 1 FROM public.reservation_refund_obligations WHERE reservation_id IN (s1, s2))
     OR EXISTS (SELECT 1 FROM public.training_camp_credit_accounts WHERE source_reservation_id IN (s1, s2))
     OR EXISTS (SELECT 1 FROM public.devoluciones WHERE reservation_id = ANY(v_all) OR reservation_payment_id IN (SELECT id FROM public.reservation_payments WHERE reservation_id = ANY(v_all))) THEN
    RAISE EXCEPTION 'Los orígenes tienen devoluciones o créditos registrados'; END IF;
  IF NOT (SELECT amount = 909430 AND method = 'transferencia' AND payment_date = '2026-12-10' FROM public.trip_assisted_receipts WHERE id = v_rc)
     OR (SELECT string_agg(payment_id || '>' || reservation_id || ':' || amount::bigint, ',' ORDER BY payment_id) FROM public.trip_assisted_receipt_allocations WHERE receipt_id = v_rc)
        IS DISTINCT FROM p1 || '>' || d1 || ':454715,' || p2 || '>' || d2 || ':454715' THEN RAISE EXCEPTION 'Recibo o distribución original distintos de lo informado'; END IF;
  IF (SELECT count(*) FROM public.event_reservations WHERE id IN (d1, d2) AND cancelled_at IS NULL AND amount_total = 1070000 AND amount_paid = 454715 AND balance_due = 615285) <> 2 THEN RAISE EXCEPTION 'Destinos distintos de lo informado'; END IF;
  IF (SELECT string_agg(installment_number || ':' || balance_due::bigint, ',' ORDER BY reservation_id, installment_number) FROM public.reservation_installments WHERE reservation_id IN (d1, d2) AND installment_number IN (1,2))
     IS DISTINCT FROM '1:240785,2:374500,1:240785,2:374500' THEN RAISE EXCEPTION 'Cuotas de los destinos distintas de lo informado'; END IF;
  IF (SELECT count(*) FROM public.reservation_payments WHERE reservation_id IN (d1, d2) AND status = 'validado' AND anulado_at IS NULL) <> 2 THEN RAISE EXCEPTION 'Los destinos tienen otros pagos validados'; END IF;
  IF (SELECT alumno_id FROM public.event_reservations WHERE id = d1) IS DISTINCT FROM (SELECT alumno_id FROM public.event_reservations WHERE id = s1) THEN RAISE EXCEPTION 'El primer destino no es de la misma titular'; END IF;

  -- La distribución que calcula el sistema debe ser exactamente la esperada.
  v_plan := public._camp_credit_group_plan(v_rc, ARRAY[s1, s2]);
  IF (SELECT string_agg(left(x->>'source_reservation_id',8) || '>' || left(x->>'payment_id',8) || ':' || ((x->>'amount')::numeric)::bigint || ':' || (x->>'cession'), ',' ORDER BY x->>'source_reservation_id', x->>'payment_id')
        FROM jsonb_array_elements(v_plan->'distribution') x) IS DISTINCT FROM v_dist OR (v_plan->>'cession_total')::numeric <> 62285 THEN
    RAISE EXCEPTION 'La distribución calculada no es la esperada: %', v_plan->'distribution'; END IF;

  v_snap := public._camp_credit_group_snapshot(v_all);
  SELECT count(*) INTO v_npay FROM public.reservation_payments WHERE reservation_id = ANY(v_all);
  SELECT email INTO v_email FROM public.admin_profiles WHERE user_id = v_actor AND role = 'super_admin';
  IF v_email IS NULL THEN RAISE EXCEPTION 'Quien autoriza ya no es super administración'; END IF;
  PERFORM set_config('request.jwt.claim.sub', v_actor::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_actor, 'email', v_email, 'role', 'authenticated')::text, true);
  r := public.admin_regularize_applied_camp_credit_group(v_rc, ARRAY[s1, s2],
    'Autorizado por la administración (Scarlett Tayná, 27/12/2026): los saldos de las dos reservas canceladas de San Luis 2026 (ARS 517.000 y ARS 392.430, cobrados por Mercado Pago) se aplicaron como crédito a las dos reservas del Mini Camp de enero 2027. El recibo compartido del 10/12 por ARS 909.430 no fue una transferencia bancaria; se repartió en partes iguales, por lo que ARS 62.285 del primer saldo cubren la reserva del segundo titular, cesión autorizada expresamente. Regularización ejecutada por migración a nombre de quien autorizó.',
    true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);

  IF r->>'status' NOT IN ('regularizado','ya_regularizado') THEN RAISE EXCEPTION 'Resultado inesperado: %', r; END IF;
  IF public._camp_credit_group_snapshot(v_all) IS DISTINCT FROM v_snap
     OR (SELECT count(*) FROM public.reservation_payments WHERE reservation_id = ANY(v_all)) <> v_npay
     OR EXISTS (SELECT 1 FROM public.devoluciones WHERE reservation_id = ANY(v_all))
     OR (SELECT count(*) || ':' || sum(amount_ars)::bigint FROM public.training_camp_credit_regularization_allocations WHERE receipt_id = v_rc) <> '3:909430'
     OR public._camp_credit_source_available(s1) <> 0 OR public._camp_credit_source_available(s2) <> 0
     OR NOT public.is_camp_credit_payment(p1) OR NOT public.is_camp_credit_payment(p2)
     OR NOT (SELECT amount = 909430 FROM public.trip_assisted_receipts WHERE id = v_rc) THEN
    RAISE EXCEPTION 'Verificación posterior fallida: se revierte';
  END IF;
  RAISE NOTICE 'Regularizado: %', r->>'reference';
END $$;
