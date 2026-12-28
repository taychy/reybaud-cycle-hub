-- Caso autorizado por la administración (Scarlett Tayná, 28/12/2026): el saldo de la reserva cancelada 38035bab (San Luis 2026,
-- ARS 333.000 en tres cobros de Mercado Pago) ya estaba aplicado en la reserva ef21c318 (Mini Camp enero 2027) como pago
-- 9ed2f792 del 14/12, cargado como transferencia. El destino figura como externo: es el mismo titular, comprobado por correo
-- único, nombre y apellido. Se regulariza con el mecanismo de administración (admin_regularize_applied_camp_credit), a nombre
-- de quien lo autorizó. No crea pagos, devoluciones ni comprobantes; no cambia importes, fechas, fichas ni titularidades.
-- En una base sin estas reservas no hace nada.
DO $$
DECLARE v_actor uuid := '0d70cac6-b7ff-4041-a90e-d40614f39622';
        v_src uuid := '38035bab-e2ac-47bb-9b43-dfd7db7d91dd'; v_dst uuid := 'ef21c318-9eff-4b37-8452-7f31f5d3c4ba';
        v_pay uuid := '9ed2f792-cb83-4566-8f88-ae52b827b8b0'; r jsonb; v_email text; v_holder uuid; v_fiscal text; v_res text; v_npay int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.event_reservations WHERE id = v_src) THEN RAISE NOTICE 'Caso no presente en esta base: sin cambios'; RETURN; END IF;

  -- Invariantes del caso, tal como fue informado. Si algo difiere, no se ejecuta nada.
  SELECT alumno_id INTO v_holder FROM public.event_reservations WHERE id = v_src AND reservation_status = 'cancelada' AND amount_paid = 333000;
  IF v_holder IS NULL THEN RAISE EXCEPTION 'Origen distinto de lo informado'; END IF;
  IF (SELECT string_agg(amount::bigint || '@' || payment_date || ':' || payment_method || ':' || status, ',' ORDER BY payment_date)
        FROM public.reservation_payments WHERE reservation_id = v_src AND anulado_at IS NULL)
     IS DISTINCT FROM '100000@2026-06-30:mercadopago:validado,116500@2026-07-07:mercadopago:validado,116500@2026-07-30:mercadopago:validado' THEN RAISE EXCEPTION 'Pagos del origen distintos de lo informado'; END IF;
  IF public._camp_credit_source_available(v_src) <> 333000 THEN RAISE EXCEPTION 'Saldo disponible del origen distinto de lo informado'; END IF;
  IF EXISTS (SELECT 1 FROM public.training_camp_credit_accounts WHERE source_reservation_id = v_src)
     OR EXISTS (SELECT 1 FROM public.devoluciones WHERE reservation_id IN (v_src, v_dst) OR reservation_payment_id IN (SELECT id FROM public.reservation_payments WHERE reservation_id IN (v_src, v_dst))) THEN
    RAISE EXCEPTION 'El caso ya tiene devoluciones o créditos registrados'; END IF;
  IF NOT (SELECT amount_total = 830000 AND amount_paid = 333000 AND balance_due = 497000 AND cancelled_at IS NULL AND alumno_id IS NULL FROM public.event_reservations WHERE id = v_dst) THEN RAISE EXCEPTION 'Destino distinto de lo informado'; END IF;
  IF NOT public._camp_credit_same_holder(v_holder, v_dst) THEN RAISE EXCEPTION 'No se pudo comprobar que el destino sea del mismo titular'; END IF;
  IF NOT (SELECT p.reservation_id = v_dst AND p.amount = 333000 AND p.status = 'validado' AND p.payment_method = 'transferencia' AND p.payment_date = '2026-12-14'
                 AND p.notes ILIKE 'Saldo acreditado del TCSLNov%' AND p.mp_payment_id IS NULL
                 AND NOT EXISTS (SELECT 1 FROM public.trip_assisted_receipt_allocations a WHERE a.payment_id = p.id)
            FROM public.reservation_payments p WHERE p.id = v_pay) THEN RAISE EXCEPTION 'Pago de destino distinto de lo informado'; END IF;
  IF (SELECT string_agg(installment_number || ':' || balance_due::bigint, ',' ORDER BY installment_number) FROM public.reservation_installments WHERE reservation_id = v_dst AND installment_number IN (1,2))
     IS DISTINCT FROM '1:206500,2:290500' THEN RAISE EXCEPTION 'Cuotas del destino distintas de lo informado'; END IF;
  IF (SELECT count(*) FROM public.reservation_payments WHERE reservation_id = v_dst AND status = 'validado' AND anulado_at IS NULL) <> 1 THEN RAISE EXCEPTION 'El destino tiene otros pagos validados'; END IF;
  IF (SELECT string_agg(estado || ':' || excluida_facturacion, ',') FROM public.facturacion_cola WHERE referencia_tipo = 'reservation_payment' AND referencia_id = v_pay) IS DISTINCT FROM 'pendiente:false'
     OR EXISTS (SELECT 1 FROM public.facturas WHERE referencia_tipo = 'reservation_payment' AND referencia_id = v_pay) THEN RAISE EXCEPTION 'La línea de facturación del pago de enero no está pendiente y sin comprobante'; END IF;

  -- Estado fiscal del origen y datos de reservas/fichas: deben quedar idénticos.
  SELECT (SELECT string_agg(q.id || ':' || q.estado || ':' || q.excluida_facturacion || ':' || coalesce(q.auto_estado,'') || ':' || coalesce(q.factura_id::text,''), ',' ORDER BY q.id)
            FROM public.facturacion_cola q WHERE q.referencia_tipo = 'reservation_payment' AND q.referencia_id IN (SELECT id FROM public.reservation_payments WHERE reservation_id = v_src))
         || '|' || (SELECT coalesce(string_agg(f.id || ':' || f.estado, ',' ORDER BY f.id), '') FROM public.facturas f WHERE f.referencia_tipo = 'reservation_payment' AND f.referencia_id IN (SELECT id FROM public.reservation_payments WHERE reservation_id IN (v_src, v_dst)))
    INTO v_fiscal;
  SELECT md5(string_agg(to_jsonb(x)::text, '|' ORDER BY x.id)) INTO v_res FROM (SELECT * FROM public.event_reservations WHERE id IN (v_src, v_dst)) x;
  SELECT count(*) INTO v_npay FROM public.reservation_payments WHERE reservation_id IN (v_src, v_dst);

  SELECT email INTO v_email FROM public.admin_profiles WHERE user_id = v_actor AND role = 'super_admin';
  IF v_email IS NULL THEN RAISE EXCEPTION 'Quien autoriza ya no es super administración'; END IF;
  PERFORM set_config('request.jwt.claim.sub', v_actor::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_actor, 'email', v_email, 'role', 'authenticated')::text, true);
  r := public.admin_regularize_applied_camp_credit(v_src, v_pay,
    'Autorizado por la administración (Scarlett Tayná, 28/12/2026): el saldo de la reserva cancelada de San Luis 2026 (ARS 333.000, tres cobros de Mercado Pago) se aplicó como crédito al Mini Camp de enero 2027. El pago del 14/12 «Saldo acreditado del TCSLNov- 2026» no fue una transferencia bancaria. Destino cargado como externo: mismo titular, comprobado por correo único, nombre y apellido. Regularización ejecutada por migración a nombre de quien autorizó.');
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);

  IF r->>'status' NOT IN ('regularizado','ya_regularizado') THEN RAISE EXCEPTION 'Resultado inesperado: %', r; END IF;
  IF (SELECT md5(string_agg(to_jsonb(x)::text, '|' ORDER BY x.id)) FROM (SELECT * FROM public.event_reservations WHERE id IN (v_src, v_dst)) x) IS DISTINCT FROM v_res
     OR (SELECT string_agg(installment_number || ':' || balance_due::bigint, ',' ORDER BY installment_number) FROM public.reservation_installments WHERE reservation_id = v_dst AND installment_number IN (1,2)) IS DISTINCT FROM '1:206500,2:290500'
     OR (SELECT count(*) FROM public.reservation_payments WHERE reservation_id IN (v_src, v_dst)) <> v_npay
     OR EXISTS (SELECT 1 FROM public.devoluciones WHERE reservation_id IN (v_src, v_dst))
     OR (SELECT (SELECT string_agg(q.id || ':' || q.estado || ':' || q.excluida_facturacion || ':' || coalesce(q.auto_estado,'') || ':' || coalesce(q.factura_id::text,''), ',' ORDER BY q.id)
            FROM public.facturacion_cola q WHERE q.referencia_tipo = 'reservation_payment' AND q.referencia_id IN (SELECT id FROM public.reservation_payments WHERE reservation_id = v_src))
         || '|' || (SELECT coalesce(string_agg(f.id || ':' || f.estado, ',' ORDER BY f.id), '') FROM public.facturas f WHERE f.referencia_tipo = 'reservation_payment' AND f.referencia_id IN (SELECT id FROM public.reservation_payments WHERE reservation_id IN (v_src, v_dst)))) IS DISTINCT FROM v_fiscal
     OR (SELECT string_agg(estado || ':' || excluida_facturacion, ',') FROM public.facturacion_cola WHERE referencia_tipo = 'reservation_payment' AND referencia_id = v_pay) IS DISTINCT FROM 'excluida:true'
     OR NOT public.is_camp_credit_payment(v_pay) OR public._camp_credit_source_available(v_src) <> 0 THEN
    RAISE EXCEPTION 'Verificación posterior fallida: se revierte';
  END IF;
  RAISE NOTICE 'Regularizado: %', r->>'reference';
END $$;
