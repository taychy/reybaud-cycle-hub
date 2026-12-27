-- Prueba ficticia: correr SOLO en una base local descartable con la estructura cargada y camp_credit_regularizacion_grupo.sql aplicado.
-- Debe imprimir CAMP_CREDIT_GROUP_SQL_OK. Sin datos reales.
\set ON_ERROR_STOP on
CREATE FUNCTION pg_temp.ok(c boolean, m text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF c IS NOT TRUE THEN RAISE EXCEPTION 'FALLA: %', m; END IF; RAISE NOTICE 'ok: %', m; END $$;
CREATE FUNCTION pg_temp.raises(q text, pat text) RETURNS boolean LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN false; EXCEPTION WHEN OTHERS THEN IF SQLERRM ILIKE '%'||pat||'%' THEN RETURN true; END IF; RAISE NOTICE 'otro error: %', SQLERRM; RETURN false; END $$;
CREATE FUNCTION pg_temp.as_user(u uuid) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claims', CASE WHEN u IS NULL THEN '' ELSE json_build_object('sub', u, 'email', 'demo@example.com')::text END, false) $$;
CREATE FUNCTION pg_temp.u(s text) RETURNS uuid LANGUAGE sql AS $$ SELECT ('00000000-0000-4000-8000-' || lpad(s, 12, '0'))::uuid $$;

SET session_replication_role = replica; -- solo para sembrar datos ficticios sin disparar reglas de alta
INSERT INTO admin_profiles (user_id, first_name, last_name, email, role) VALUES
 (pg_temp.u('a1'),'Super','Demo','super@example.com','super_admin'), (pg_temp.u('a2'),'Admin','Demo','admin@example.com','admin');
INSERT INTO user_roles (user_id, role) VALUES (pg_temp.u('a1'),'admin'),(pg_temp.u('a2'),'admin');
INSERT INTO alumnos (id, nombre, email) SELECT pg_temp.u('b'||n), 'Titular '||n, 't'||n||'@example.com' FROM generate_series(1,8) n;
INSERT INTO events (id, title, date) VALUES (pg_temp.u('e1'),'Camp Origen','2026-11-20'),(pg_temp.u('e2'),'Camp Destino','2027-01-18');
-- Orígenes cancelados: c1 (titular 1, 517.000 en dos cobros), c2 (titular 2, 392.430), c3 (titular 3, 50.000); c9 activo.
INSERT INTO event_reservations (id, event_id, alumno_id, external_email, external_participant_id, reservation_status, payment_status, amount_total, amount_paid, balance_due, currency_snapshot, cancelled_at) VALUES
 (pg_temp.u('c1'),pg_temp.u('e1'),pg_temp.u('b1'),NULL,NULL,'cancelada','parcial',656000,517000,139000,'ARS','2026-10-31 22:06+00'),
 (pg_temp.u('c2'),pg_temp.u('e1'),pg_temp.u('b2'),NULL,NULL,'cancelada','parcial',684860,392430,292430,'ARS','2026-10-31 22:06+00'),
 (pg_temp.u('c3'),pg_temp.u('e1'),pg_temp.u('b3'),NULL,NULL,'cancelada','parcial',684860,50000,634860,'ARS','2026-10-31 22:06+00'),
 (pg_temp.u('c9'),pg_temp.u('e1'),pg_temp.u('b1'),NULL,NULL,'confirmada','parcial',656000,517000,139000,'ARS',NULL),
 -- Destinos: t1 con ficha; t2 acompañante sin ficha vinculada, mismo correo que el titular 2.
 (pg_temp.u('d1'),pg_temp.u('e2'),pg_temp.u('b1'),NULL,NULL,'confirmada','parcial',1070000,454715,615285,'ARS',NULL),
 (pg_temp.u('d2'),pg_temp.u('e2'),NULL,' T2@Example.com',pg_temp.u('77'),'confirmada','parcial',1070000,454715,615285,'ARS',NULL);
INSERT INTO reservation_payments (id, reservation_id, alumno_id, amount, currency, payment_date, payment_method, payment_reference, status, mp_payment_id, created_at) VALUES
 (pg_temp.u('f1'),pg_temp.u('c1'),pg_temp.u('b1'),100000,'ARS','2026-07-15','mercadopago','111','validado','111','2026-07-15 02:10+00'),
 (pg_temp.u('f2'),pg_temp.u('c1'),pg_temp.u('b1'),417000,'ARS','2026-09-14','mercadopago','222','validado','222','2026-09-14 16:47+00'),
 (pg_temp.u('f3'),pg_temp.u('c2'),pg_temp.u('b2'),392430,'ARS','2026-08-28','mercadopago','333','validado','333','2026-08-31 16:51+00'),
 (pg_temp.u('f4'),pg_temp.u('c3'),pg_temp.u('b3'),50000,'ARS','2026-08-28','transferencia','x','validado',NULL,'2026-08-31 16:51+00'),
 (pg_temp.u('f9'),pg_temp.u('c9'),pg_temp.u('b1'),517000,'ARS','2026-08-28','transferencia','y','validado',NULL,'2026-08-31 16:51+00'),
 (pg_temp.u('91'),pg_temp.u('d1'),pg_temp.u('b1'),454715,'ARS','2026-12-10','transferencia','Saldo Demo','validado',NULL,'2026-12-10 18:34+00'),
 (pg_temp.u('92'),pg_temp.u('d2'),NULL,454715,'ARS','2026-12-10','transferencia','Saldo Demo','validado',NULL,'2026-12-10 18:34+00');
INSERT INTO reservation_installments (reservation_id, installment_number, label, amount, currency, paid_amount, balance_due, status, due_date)
 SELECT r, n, l, a, 'ARS', p, a - p, st, d::date FROM (VALUES (pg_temp.u('d1')),(pg_temp.u('d2'))) x(r),
  (VALUES (0,'Seña',321000,321000,'pagada','2026-12-10'),(1,'Primera cuota',374500,133715,'parcial','2026-12-15'),(2,'Segunda cuota',374500,0,'pendiente','2027-01-10')) y(n,l,a,p,st,d);
INSERT INTO reservation_refund_obligations (reservation_id, estado, monto_bruto, monto_retenido, monto_sugerido, monto_devuelto, moneda, regla_aplicada) VALUES
 (pg_temp.u('c2'),'pendiente',392430,0,392430,0,'ARS','Regla'), (pg_temp.u('c3'),'pendiente',50000,0,50000,0,'ARS','Regla');
INSERT INTO facturacion_cola (id, source, pago_id, referencia_tipo, referencia_id, concepto, monto, pagado_at, periodo_pago, periodo_operativo, estado, auto_estado) VALUES
 (pg_temp.u('71'),'reservation_payment','333','reservation_payment',pg_temp.u('f3'),'Evento',392430,now(),'2026-08-01','2026-08-01','facturada','manual'),
 (pg_temp.u('72'),'reservation_payment','reservation:91','reservation_payment',pg_temp.u('91'),'Evento',454715,now(),'2026-12-01','2026-12-01','pendiente','manual'),
 (pg_temp.u('73'),'reservation_payment','reservation:92','reservation_payment',pg_temp.u('92'),'Evento',454715,now(),'2026-12-01','2026-12-01','pendiente','manual');
INSERT INTO trip_assisted_bookings (id, pool_id, event_id, package_id, receipt_hash, request_hash, reference, email, phone, attendees, terms_snapshot, expires_at)
 VALUES (pg_temp.u('99'), gen_random_uuid(), pg_temp.u('e2'), gen_random_uuid(), 'h1','h2','REF','t1@example.com','1100000000','[]','{}', now() + interval '7 days');
INSERT INTO trip_assisted_reservations (booking_id, attendee_index, reservation_id) VALUES (pg_temp.u('99'), 0, pg_temp.u('d1')), (pg_temp.u('99'), 1, pg_temp.u('d2'));
INSERT INTO trip_assisted_receipts (id, booking_id, account_id, reference, method, amount, payment_date, note, actor, created_at)
 VALUES (pg_temp.u('81'), pg_temp.u('99'), gen_random_uuid(), 'saldo demo', 'transferencia', 909430, '2026-12-10', 'Validado', pg_temp.u('a2'), '2026-12-10 18:34+00');
INSERT INTO trip_assisted_receipt_allocations (receipt_id, payment_id, reservation_id, amount) VALUES
 (pg_temp.u('81'), pg_temp.u('91'), pg_temp.u('d1'), 454715), (pg_temp.u('81'), pg_temp.u('92'), pg_temp.u('d2'), 454715);

-- Grupo ambiguo (titulares 5 a 8): dos sobrantes y dos faltantes → no hay una única distribución.
INSERT INTO event_reservations (id, event_id, alumno_id, reservation_status, payment_status, amount_total, amount_paid, balance_due, currency_snapshot, cancelled_at)
 SELECT pg_temp.u('c'||n), pg_temp.u('e1'), pg_temp.u('b'||n), 'cancelada','parcial',1000, CASE WHEN n <= 6 THEN 300 ELSE 100 END, 0,'ARS','2026-10-31 22:06+00'::timestamptz FROM generate_series(5,8) n
 UNION ALL SELECT pg_temp.u('d'||n), pg_temp.u('e2'), pg_temp.u('b'||n), 'confirmada','parcial',1000,200,800,'ARS',NULL FROM generate_series(5,8) n;
INSERT INTO reservation_payments (id, reservation_id, alumno_id, amount, currency, payment_date, payment_method, payment_reference, status, created_at)
 SELECT pg_temp.u('f'||n), pg_temp.u('c'||n), pg_temp.u('b'||n), CASE WHEN n <= 6 THEN 300 ELSE 100 END,'ARS','2026-08-28'::date,'transferencia','o','validado','2026-08-31 16:51+00'::timestamptz FROM generate_series(5,8) n
 UNION ALL SELECT pg_temp.u('9'||n), pg_temp.u('d'||n), pg_temp.u('b'||n), 200,'ARS','2026-12-10','transferencia','g','validado','2026-12-10 18:34+00' FROM generate_series(5,8) n;
INSERT INTO trip_assisted_receipts (id, booking_id, account_id, reference, method, amount, payment_date, note, actor, created_at)
 VALUES (pg_temp.u('82'), pg_temp.u('99'), gen_random_uuid(), 'grupo ambiguo', 'transferencia', 800, '2026-12-10', 'Validado', pg_temp.u('a2'), '2026-12-10 18:34+00');
INSERT INTO trip_assisted_receipt_allocations (receipt_id, payment_id, reservation_id, amount) SELECT pg_temp.u('82'), pg_temp.u('9'||n), pg_temp.u('d'||n), 200 FROM generate_series(5,8) n;
SET session_replication_role = origin;

CREATE TEMP TABLE snap AS
 SELECT (SELECT md5(string_agg(to_jsonb(p)::text, '|' ORDER BY id)) FROM reservation_payments p) pagos,
        (SELECT md5(string_agg(to_jsonb(i)::text, '|' ORDER BY reservation_id, installment_number)) FROM reservation_installments i) cuotas,
        (SELECT md5(string_agg(jsonb_build_object('t',amount_total,'p',amount_paid,'b',balance_due,'e',payment_status,'s',reservation_status)::text, '|' ORDER BY id)) FROM event_reservations) reservas,
        (SELECT md5(string_agg(to_jsonb(x)::text, '|' ORDER BY id)) FROM trip_assisted_receipts x) recibos,
        (SELECT md5(string_agg(to_jsonb(x)::text, '|' ORDER BY payment_id)) FROM trip_assisted_receipt_allocations x) asignaciones,
        (SELECT count(*) FROM devoluciones) devs,
        (SELECT count(*) FROM v_ingresos_netos WHERE referencia_id IN (pg_temp.u('91'), pg_temp.u('92'))) ingreso_destino,
        (SELECT count(*) FROM v_ingresos_netos WHERE referencia_id IN (pg_temp.u('f1'), pg_temp.u('f2'), pg_temp.u('f3'))) ingreso_origen;

DO $$
DECLARE S uuid := pg_temp.u('a1'); A uuid := pg_temp.u('a2'); rc text := pg_temp.u('81')::text;
  c1 text := pg_temp.u('c1')::text; c2 text := pg_temp.u('c2')::text; r jsonb; r2 jsonb; pr jsonb;
  grp text; call text;
BEGIN
  grp := format('ARRAY[%L,%L]::uuid[]', c1, c2);
  call := format('SELECT admin_regularize_applied_camp_credit_group(%L, %s, %L, true)', rc, grp, 'Autorizado por administración: prueba');
  -- T1 permisos y vista previa
  PERFORM pg_temp.as_user(NULL);
  PERFORM pg_temp.ok(pg_temp.raises(call, 'super administración'), 'sin sesión no regulariza');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_applied_camp_credit_group_preview(%L)', c1), 'No autorizado'), 'sin sesión no ve la vista previa');
  PERFORM pg_temp.as_user(A);
  PERFORM pg_temp.ok(pg_temp.raises(call, 'super administración'), 'admin común no regulariza');
  r := admin_applied_camp_credit_group_preview(c1::uuid);
  pr := r->'proposals'->0;
  PERFORM pg_temp.ok(jsonb_array_length(r->'proposals') = 1 AND pr->'blocked' IS NULL AND (r->>'can_execute')::boolean = false AND r->'done' = 'null'::jsonb
    AND (pr#>>'{receipt,amount}')::numeric = 909430 AND jsonb_array_length(pr->'sources') = 2 AND jsonb_array_length(pr->'payments') = 2
    AND (pr->>'cession_total')::numeric = 62285, 'vista previa desde el titular 1: recibo 909.430, dos orígenes, dos pagos, cesión 62.285');
  PERFORM pg_temp.ok((SELECT string_agg(right(x->>'source_reservation_id',2)||'>'||right(x->>'payment_id',2)||':'||(x->>'amount')||':'||(x->>'cession'), ',' ORDER BY x->>'source_reservation_id', x->>'payment_id')
      FROM jsonb_array_elements(pr->'distribution') x) = 'c1>91:454715:false,c1>92:62285:true,c2>92:392430:false', 'distribución: 454.715 propio, 62.285 cedido, 392.430 propio');
  r := admin_applied_camp_credit_group_preview(c2::uuid);
  PERFORM pg_temp.ok(r->'proposals'->0->'distribution' = pr->'distribution', 'misma propuesta vista desde el titular 2 (acompañante sin ficha vinculada)');
  r := admin_applied_camp_credit_group_preview(pg_temp.u('c5'));
  PERFORM pg_temp.ok(r->'proposals'->0->>'blocked' ILIKE '%no es única%', 'grupo ambiguo: no se propone distribución');
  PERFORM pg_temp.ok(NOT has_function_privilege('anon','admin_regularize_applied_camp_credit_group(uuid,uuid[],text,boolean)','execute')
    AND NOT has_function_privilege('anon','admin_applied_camp_credit_group_preview(uuid)','execute')
    AND NOT has_function_privilege('authenticated','_camp_credit_group_plan(uuid,uuid[])','execute')
    AND NOT has_table_privilege('anon','training_camp_credit_regularization_allocations','select')
    AND NOT has_table_privilege('authenticated','training_camp_credit_regularization_allocations','insert'), 'sin acceso público ni escritura directa');

  -- T2 invariantes: nada se ejecuta si algo no cierra
  PERFORM pg_temp.as_user(S);
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit_group(%L, %s, %L, true)', rc, grp, 'corto'), 'quién autorizó'), 'exige motivo');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit_group(%L, %s, %L)', rc, grp, 'Autorizado por administración'), 'autorización expresa'), 'sin autorización expresa de la cesión: rechazado');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit_group(%L, ARRAY[%L]::uuid[], %L, true)', rc, c1, 'Autorizado por administración'), 'al menos dos'), 'un solo origen: rechazado');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit_group(%L, ARRAY[%L,%L]::uuid[], %L, true)', rc, c1, pg_temp.u('c3'), 'Autorizado por administración'), 'no coincide'), 'orígenes que no suman el recibo: rechazado');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit_group(%L, ARRAY[%L,%L]::uuid[], %L, true)', rc, pg_temp.u('c9'), c2, 'Autorizado por administración'), 'no está cancelada'), 'origen activo: rechazado');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit_group(%L, ARRAY[%L,%L,%L,%L]::uuid[], %L, true)', pg_temp.u('82'), pg_temp.u('c5'), pg_temp.u('c6'), pg_temp.u('c7'), pg_temp.u('c8'), 'Autorizado por administración'), 'no es única'), 'distribución ambigua: rechazado');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit(%L,%L,%L)', c1, pg_temp.u('91'), 'Autorizado por administración'), 'no coincide'), 'la regularización individual no admite el importe parcial');
  PERFORM pg_temp.ok((SELECT count(*) FROM training_camp_credit_conciliations) = 0 AND (SELECT count(*) FROM training_camp_credit_ledger) = 0
    AND (SELECT count(*) FROM training_camp_credit_regularization_allocations) = 0 AND (SELECT count(*) FROM audit_log) = 0
    AND (SELECT estado FROM reservation_refund_obligations WHERE reservation_id = c2::uuid) = 'pendiente', 'los rechazos no dejan rastro');

  -- T3 regularización del grupo
  r := admin_regularize_applied_camp_credit_group(rc::uuid, ARRAY[c2, c1]::uuid[], 'Autorizado por administración: saldos del camp cancelado aplicados al camp de enero', true);
  PERFORM pg_temp.ok(r->>'status' = 'regularizado' AND (r->>'amount')::numeric = 909430 AND (r->>'cession_total')::numeric = 62285
    AND (r->>'billing_rows_excluded')::int = 2 AND (r->>'refunds_closed')::int = 1, 'regularizado: '||(r->>'reference'));
  PERFORM pg_temp.ok((SELECT pagos = (SELECT md5(string_agg(to_jsonb(p)::text, '|' ORDER BY id)) FROM reservation_payments p)
      AND cuotas = (SELECT md5(string_agg(to_jsonb(i)::text, '|' ORDER BY reservation_id, installment_number)) FROM reservation_installments i)
      AND reservas = (SELECT md5(string_agg(jsonb_build_object('t',amount_total,'p',amount_paid,'b',balance_due,'e',payment_status,'s',reservation_status)::text, '|' ORDER BY id)) FROM event_reservations)
      AND recibos = (SELECT md5(string_agg(to_jsonb(x)::text, '|' ORDER BY id)) FROM trip_assisted_receipts x)
      AND asignaciones = (SELECT md5(string_agg(to_jsonb(x)::text, '|' ORDER BY payment_id)) FROM trip_assisted_receipt_allocations x)
      AND devs = (SELECT count(*) FROM devoluciones) FROM snap), 'recibo, pagos, cuotas y saldos idénticos; ningún pago ni devolución nuevos');
  PERFORM pg_temp.ok((SELECT amount_total = 1070000 AND amount_paid = 454715 AND balance_due = 615285 FROM event_reservations WHERE id = pg_temp.u('d1'))
    AND (SELECT amount_total = 1070000 AND amount_paid = 454715 AND balance_due = 615285 FROM event_reservations WHERE id = pg_temp.u('d2'))
    AND (SELECT string_agg(installment_number||':'||balance_due::int, ',' ORDER BY reservation_id, installment_number) FROM reservation_installments) = '0:0,1:240785,2:374500,0:0,1:240785,2:374500',
    'cada destino: 1.070.000 / 454.715 / 615.285, cuotas 240.785 y 374.500');
  PERFORM pg_temp.ok((SELECT string_agg(right(a.source_reservation_id::text,2)||':'||l.kind||':'||l.amount::int||':'||coalesce(right(l.target_reservation_id::text,2),'-'), ',' ORDER BY a.source_reservation_id, l.kind DESC, l.amount DESC)
      FROM training_camp_credit_ledger l JOIN training_camp_credit_accounts a ON a.id = l.account_id) = 'c1:issue:517000:-,c1:apply:454715:d1,c1:apply:62285:d2,c2:issue:392430:-,c2:apply:392430:d2'
    AND _camp_credit_source_available(c1::uuid) = 0 AND _camp_credit_source_available(c2::uuid) = 0, 'libro: cada origen emitido y aplicado completo, sin saldo disponible');
  PERFORM pg_temp.ok((SELECT string_agg(right(source_reservation_id::text,2)||'>'||right(payment_id::text,2)||':'||amount_ars::int||':'||is_cession, ',' ORDER BY source_reservation_id, payment_id)
      FROM training_camp_credit_regularization_allocations) = 'c1>91:454715:false,c1>92:62285:true,c2>92:392430:false'
    AND (SELECT sum(amount_ars) FROM training_camp_credit_regularization_allocations) = 909430
    AND is_camp_credit_payment(pg_temp.u('91')) AND is_camp_credit_payment(pg_temp.u('92')) AND NOT is_camp_credit_payment(pg_temp.u('f3')), 'trazabilidad exacta origen → pago; ambos pagos clasificados como crédito');
  PERFORM pg_temp.ok((SELECT estado = 'credito_aplicado' AND monto_devuelto = 0 AND monto_bruto = 392430 FROM reservation_refund_obligations WHERE reservation_id = c2::uuid)
    AND (SELECT estado = 'pendiente' FROM reservation_refund_obligations WHERE reservation_id = pg_temp.u('c3')), 'devolución del origen cerrada como crédito aplicado; la de otra reserva intacta');
  PERFORM pg_temp.ok((SELECT bool_and(excluida_facturacion AND estado = 'excluida' AND exclusion_por = S) FROM facturacion_cola WHERE id IN (pg_temp.u('72'), pg_temp.u('73')))
    AND (SELECT count(*) FROM facturacion_cola_exclusion_log WHERE accion = 'excluir' AND usuario_id = S) = 2
    AND (SELECT estado = 'facturada' AND NOT excluida_facturacion FROM facturacion_cola WHERE id = pg_temp.u('71')), 'los dos créditos salen de facturación (auditado); el cobro real ya facturado del origen sigue igual');
  PERFORM pg_temp.ok((SELECT ingreso_destino FROM snap) = 2 AND (SELECT count(*) FROM v_ingresos_netos WHERE referencia_id IN (pg_temp.u('91'), pg_temp.u('92'))) = 0
    AND (SELECT count(*) FROM v_ingresos_netos WHERE referencia_id IN (pg_temp.u('f1'), pg_temp.u('f2'), pg_temp.u('f3'))) = (SELECT ingreso_origen FROM snap)
    AND (SELECT count(*) FROM vw_conciliacion_pagos WHERE registro_id IN (pg_temp.u('91'), pg_temp.u('92'))) = 0, 'no cuentan como ingreso nuevo; el ingreso real de los orígenes se conserva');
  PERFORM pg_temp.ok((SELECT count(*) FROM trip_assisted_history WHERE booking_id = pg_temp.u('99') AND action = 'credito_regularizado' AND actor = S) = 2
    AND (SELECT count(*) FROM audit_log WHERE action = 'camp_credit_group_regularized' AND user_id = S AND (details->>'cession_ars')::numeric = 62285 AND (details->>'cession_confirmed')::boolean) = 1, 'historial de cada reserva y auditoría con la cesión autorizada');

  -- T4 idempotencia y doble crédito
  r2 := admin_regularize_applied_camp_credit_group(rc::uuid, ARRAY[c1, c2]::uuid[], 'Autorizado por administración: repetición', true);
  PERFORM pg_temp.ok(r2->>'status' = 'ya_regularizado' AND r2->>'reference' = r->>'reference' AND (SELECT count(*) FROM training_camp_credit_ledger) = 5
    AND (SELECT count(*) FROM training_camp_credit_regularization_allocations) = 3 AND (SELECT count(*) FROM audit_log WHERE action = 'camp_credit_group_regularized') = 1
    AND (SELECT count(*) FROM facturacion_cola_exclusion_log) = 2 AND (SELECT count(*) FROM trip_assisted_history WHERE action = 'credito_regularizado') = 2, 'repetir no duplica nada');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit_group(%L, ARRAY[%L,%L]::uuid[], %L, true)', rc, c1, pg_temp.u('c3'), 'Autorizado por administración'), 'otros orígenes'), 'el mismo recibo no se regulariza con otros orígenes');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit(%L,%L,%L)', c1, pg_temp.u('91'), 'Autorizado por administración'), 'ya fue usado como crédito'), 'el saldo de un origen del grupo no se usa de nuevo por la vía individual');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit(%L,%L,%L)', pg_temp.u('c3'), pg_temp.u('92'), 'Autorizado por administración'), 'ya está vinculado'), 'un pago del grupo no se vincula a otro crédito');
  PERFORM pg_temp.as_user(A);
  r := admin_applied_camp_credit_group_preview(c1::uuid);
  PERFORM pg_temp.ok(jsonb_array_length(r#>'{done,allocations}') = 3 AND jsonb_array_length(r->'proposals') = 0, 'vista previa: vínculo del grupo a la vista y sin propuestas');
  r := admin_applied_camp_credit_preview(c1::uuid);
  PERFORM pg_temp.ok((r->>'available')::numeric = 0 AND r->'done' = 'null'::jsonb AND jsonb_array_length(r->'candidates') = 0, 'la vista individual no ofrece nada sobre un origen de grupo');
  PERFORM pg_temp.as_user(S);

  -- T5 doble reembolso, pagos y distribución inmutables
  PERFORM pg_temp.ok(pg_temp.raises(format($q$INSERT INTO devoluciones (alumno_id, monto, moneda, fecha, metodo, motivo, reservation_id) VALUES (%L, 1, 'ARS', '2026-12-27', 'transferencia', 'prueba', %L)$q$, pg_temp.u('b1'), c1), 'como crédito')
    AND pg_temp.raises(format($q$INSERT INTO devoluciones (alumno_id, monto, moneda, fecha, metodo, motivo, reservation_payment_id) VALUES (%L, 392430, 'ARS', '2026-12-27', 'transferencia', 'prueba', %L)$q$, pg_temp.u('b2'), pg_temp.u('f3')), 'como crédito'), 'no se puede devolver en dinero lo ya aplicado, en ninguno de los dos orígenes');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT ajustar_obligacion_devolucion(%L, 1000, %L)', c2, 'prueba'), 'no corresponde devolución'), 'la devolución cerrada no se reabre a mano');
  PERFORM pg_temp.ok((pg_temp.raises(format('UPDATE reservation_payments SET amount = 1 WHERE id = %L', pg_temp.u('92')), 'inmutable') OR pg_temp.raises(format('UPDATE reservation_payments SET amount = 1 WHERE id = %L', pg_temp.u('92')), 'no puede modificarse'))
    AND (pg_temp.raises(format('DELETE FROM reservation_payments WHERE id = %L', pg_temp.u('91')), 'inmutable') OR pg_temp.raises(format('DELETE FROM reservation_payments WHERE id = %L', pg_temp.u('91')), 'no puede')), 'los pagos clasificados no se modifican ni se borran');
  PERFORM pg_temp.ok(pg_temp.raises('UPDATE training_camp_credit_regularization_allocations SET amount_ars = 1', 'no se modifica')
    AND pg_temp.raises('DELETE FROM training_camp_credit_regularization_allocations', 'no se modifica')
    AND pg_temp.raises(format($q$INSERT INTO training_camp_credit_regularization_allocations (conciliation_id, receipt_id, source_reservation_id, payment_id, target_reservation_id, source_holder_alumno_id, target_holder_alumno_id, amount_ars)
        SELECT id, %L, %L, %L, %L, %L, %L, 1 FROM training_camp_credit_conciliations$q$, rc, pg_temp.u('c3'), pg_temp.u('f9'), pg_temp.u('c9'), pg_temp.u('b3'), pg_temp.u('b1')), 'solo se registra'), 'la distribución no se edita ni se carga a mano');

  -- T6 otras reservas no cambian de comportamiento
  INSERT INTO devoluciones (alumno_id, monto, moneda, fecha, metodo, motivo, reservation_id) VALUES (pg_temp.u('b3'), 50000, 'ARS', '2026-12-27', 'transferencia', 'prueba', pg_temp.u('c3'));
  PERFORM pg_temp.ok((SELECT estado = 'completada' AND monto_devuelto = 50000 FROM reservation_refund_obligations WHERE reservation_id = pg_temp.u('c3')), 'una devolución común de otra reserva sigue funcionando');
  RAISE NOTICE 'CAMP_CREDIT_GROUP_SQL_OK';
END $$;
