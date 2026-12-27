-- Caso autorizado por la administración (Scarlett Tayná, 27/12/2026): el saldo de la reserva cancelada 0b85fcf4 (San Luis 2026)
-- ya estaba aplicado en la reserva 1f6bd169 (San Luis enero 2027) como recibo asistido «saldo slnov», cargado como transferencia.
-- Se regulariza con el mismo mecanismo de administración (admin_regularize_applied_camp_credit), a nombre de quien lo autorizó.
-- No crea pagos ni devoluciones ni cambia importes o fechas. En una base sin estas reservas no hace nada.
DO $$
DECLARE v_actor uuid := '0d70cac6-b7ff-4041-a90e-d40614f39622';
        v_src uuid := '0b85fcf4-22da-4323-aba9-72a130f542bd'; v_dst uuid := '1f6bd169-0406-43c8-b0d7-eae8e86980cd';
        v_pay uuid := 'ec7f3a9d-16c3-4a88-9834-623733f5e015'; r jsonb; v_email text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.event_reservations WHERE id = v_src) THEN RAISE NOTICE 'Caso no presente en esta base: sin cambios'; RETURN; END IF;

  -- Invariantes del caso, tal como fue informado. Si algo difiere, no se ejecuta nada.
  IF NOT (SELECT reservation_status = 'cancelada' AND amount_paid = 684860 FROM public.event_reservations WHERE id = v_src) THEN RAISE EXCEPTION 'Origen distinto de lo informado'; END IF;
  IF (SELECT string_agg(amount::bigint || '@' || payment_date || ':' || payment_method || ':' || status, ',' ORDER BY payment_date)
        FROM public.reservation_payments WHERE reservation_id = v_src AND anulado_at IS NULL)
     IS DISTINCT FROM '100000@2026-10-28:mercadopago:validado,584860@2026-10-30:mercadopago:validado' THEN RAISE EXCEPTION 'Pagos del origen distintos de lo informado'; END IF;
  IF NOT (SELECT estado = 'revision_manual' AND monto_bruto = 684860 AND monto_devuelto = 0 FROM public.reservation_refund_obligations WHERE reservation_id = v_src) THEN RAISE EXCEPTION 'Devolución del origen distinta de lo informado'; END IF;
  IF NOT (SELECT amount_total = 2140000 AND amount_paid = 684860 AND balance_due = 1455140 AND cancelled_at IS NULL FROM public.event_reservations WHERE id = v_dst) THEN RAISE EXCEPTION 'Destino distinto de lo informado'; END IF;
  IF NOT (SELECT p.reservation_id = v_dst AND p.amount = 684860 AND p.status = 'validado' AND p.payment_method = 'transferencia' AND p.payment_date = '2026-12-10'
                 AND lower(trim(p.payment_reference)) = 'saldo slnov' AND p.mp_payment_id IS NULL
                 AND EXISTS (SELECT 1 FROM public.trip_assisted_receipt_allocations a JOIN public.trip_assisted_receipts x ON x.id = a.receipt_id
                              WHERE a.payment_id = p.id AND x.reference = 'saldo slnov' AND x.amount = 684860)
            FROM public.reservation_payments p WHERE p.id = v_pay) THEN RAISE EXCEPTION 'Recibo asistido distinto de lo informado'; END IF;
  IF (SELECT string_agg(installment_number || ':' || balance_due::bigint, ',' ORDER BY installment_number) FROM public.reservation_installments WHERE reservation_id = v_dst AND installment_number IN (1,2))
     IS DISTINCT FROM '1:677640,2:777500' THEN RAISE EXCEPTION 'Cuotas del destino distintas de lo informado'; END IF;
  IF (SELECT count(*) FROM public.reservation_payments WHERE reservation_id = v_dst AND status = 'validado' AND anulado_at IS NULL) <> 1 THEN RAISE EXCEPTION 'El destino tiene otros pagos validados'; END IF;

  SELECT email INTO v_email FROM public.admin_profiles WHERE user_id = v_actor AND role = 'super_admin';
  IF v_email IS NULL THEN RAISE EXCEPTION 'Quien autoriza ya no es super administración'; END IF;
  PERFORM set_config('request.jwt.claim.sub', v_actor::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_actor, 'email', v_email, 'role', 'authenticated')::text, true);
  r := public.admin_regularize_applied_camp_credit(v_src, v_pay,
    'Autorizado por la administración (Scarlett Tayná, 27/12/2026): el saldo de la reserva cancelada de San Luis 2026 (ARS 684.860, pagos Mercado Pago del 28/10 y 30/10) se aplicó como crédito a San Luis enero 2027. El recibo «saldo slnov» del 10/12 no fue una transferencia bancaria. Regularización ejecutada por migración a nombre de quien autorizó.');
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);

  IF r->>'status' NOT IN ('regularizado','ya_regularizado') THEN RAISE EXCEPTION 'Resultado inesperado: %', r; END IF;
  IF NOT (SELECT amount_total = 2140000 AND amount_paid = 684860 AND balance_due = 1455140 FROM public.event_reservations WHERE id = v_dst)
     OR (SELECT string_agg(installment_number || ':' || balance_due::bigint, ',' ORDER BY installment_number) FROM public.reservation_installments WHERE reservation_id = v_dst AND installment_number IN (1,2)) IS DISTINCT FROM '1:677640,2:777500'
     OR NOT (SELECT estado = 'credito_aplicado' AND monto_devuelto = 0 FROM public.reservation_refund_obligations WHERE reservation_id = v_src)
     OR (SELECT count(*) FROM public.reservation_payments WHERE reservation_id IN (v_src, v_dst)) <> 3
     OR EXISTS (SELECT 1 FROM public.devoluciones WHERE reservation_id IN (v_src, v_dst)) THEN
    RAISE EXCEPTION 'Verificación posterior fallida: se revierte';
  END IF;
  RAISE NOTICE 'Regularizado: %', r->>'reference';
END $$;
