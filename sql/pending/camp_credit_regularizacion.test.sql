-- Prueba ficticia: correr SOLO en una base local descartable con la estructura cargada y camp_credit_regularizacion.sql aplicado.
-- Debe imprimir CAMP_CREDIT_REG_SQL_OK. Sin datos reales.
\set ON_ERROR_STOP on
CREATE FUNCTION pg_temp.ok(c boolean, m text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF c IS NOT TRUE THEN RAISE EXCEPTION 'FALLA: %', m; END IF; RAISE NOTICE 'ok: %', m; END $$;
CREATE FUNCTION pg_temp.raises(q text, pat text) RETURNS boolean LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN false; EXCEPTION WHEN OTHERS THEN IF SQLERRM ILIKE '%'||pat||'%' THEN RETURN true; END IF; RAISE NOTICE 'otro error: %', SQLERRM; RETURN false; END $$;
CREATE FUNCTION pg_temp.as_user(u uuid) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claims', CASE WHEN u IS NULL THEN '' ELSE json_build_object('sub', u, 'email', 'demo@example.com')::text END, false) $$;

SET session_replication_role = replica; -- solo para sembrar datos ficticios sin disparar reglas de alta
INSERT INTO admin_profiles (user_id, first_name, last_name, email, role) VALUES
 ('00000000-0000-4000-8000-0000000000a1','Super','Demo','super@example.com','super_admin'),
 ('00000000-0000-4000-8000-0000000000a2','Admin','Demo','admin@example.com','admin');
INSERT INTO user_roles (user_id, role) VALUES ('00000000-0000-4000-8000-0000000000a1','admin'),('00000000-0000-4000-8000-0000000000a2','admin');
INSERT INTO alumnos (id, nombre, email) VALUES ('00000000-0000-4000-8000-0000000000b1','Titular','t@example.com'),('00000000-0000-4000-8000-0000000000b2','Otro','o@example.com');
INSERT INTO events (id, title, date) VALUES ('00000000-0000-4000-8000-0000000000e1','Camp Origen','2026-11-20'),('00000000-0000-4000-8000-0000000000e2','Camp Destino','2027-01-18');
INSERT INTO event_reservations (id, event_id, alumno_id, reservation_status, payment_status, amount_total, amount_paid, balance_due, currency_snapshot, cancelled_at) VALUES
 ('00000000-0000-4000-8000-0000000000c1','00000000-0000-4000-8000-0000000000e1','00000000-0000-4000-8000-0000000000b1','cancelada','pago_validado',684860,684860,0,'ARS','2026-11-02 16:16+00'),
 ('00000000-0000-4000-8000-0000000000c2','00000000-0000-4000-8000-0000000000e2','00000000-0000-4000-8000-0000000000b1','confirmada','parcial',2140000,684860,1455140,'ARS',NULL),
 ('00000000-0000-4000-8000-0000000000c3','00000000-0000-4000-8000-0000000000e2','00000000-0000-4000-8000-0000000000b2','confirmada','parcial',2140000,684860,1455140,'ARS',NULL),
 ('00000000-0000-4000-8000-0000000000c4','00000000-0000-4000-8000-0000000000e1','00000000-0000-4000-8000-0000000000b2','cancelada','pago_validado',50000,50000,0,'ARS','2026-11-02 16:16+00'),
 ('00000000-0000-4000-8000-0000000000c5','00000000-0000-4000-8000-0000000000e1','00000000-0000-4000-8000-0000000000b1','confirmada','pago_validado',684860,684860,0,'ARS',NULL);
INSERT INTO reservation_payments (id, reservation_id, alumno_id, amount, currency, payment_date, payment_method, payment_reference, status, mp_payment_id, created_at) VALUES
 ('00000000-0000-4000-8000-0000000000d1','00000000-0000-4000-8000-0000000000c1','00000000-0000-4000-8000-0000000000b1',100000,'ARS','2026-10-28','mercadopago','111','validado','111','2026-10-28 22:45+00'),
 ('00000000-0000-4000-8000-0000000000d2','00000000-0000-4000-8000-0000000000c1','00000000-0000-4000-8000-0000000000b1',584860,'ARS','2026-10-30','mercadopago','222','validado','222','2026-10-31 01:07+00'),
 ('00000000-0000-4000-8000-0000000000d3','00000000-0000-4000-8000-0000000000c2','00000000-0000-4000-8000-0000000000b1',684860,'ARS','2026-12-10','transferencia','Saldo Demo','validado',NULL,'2026-12-10 18:19+00'),
 ('00000000-0000-4000-8000-0000000000d4','00000000-0000-4000-8000-0000000000c3','00000000-0000-4000-8000-0000000000b2',684860,'ARS','2026-12-10','transferencia','Ajeno','validado',NULL,'2026-12-10 18:19+00'),
 ('00000000-0000-4000-8000-0000000000d5','00000000-0000-4000-8000-0000000000c4','00000000-0000-4000-8000-0000000000b2',50000,'ARS','2026-10-30','transferencia','x','validado',NULL,'2026-10-30 18:19+00'),
 ('00000000-0000-4000-8000-0000000000d6','00000000-0000-4000-8000-0000000000c2','00000000-0000-4000-8000-0000000000b1',1000,'ARS','2026-12-11','efectivo','chico','informado',NULL,'2026-12-11 18:19+00'),
 ('00000000-0000-4000-8000-0000000000d7','00000000-0000-4000-8000-0000000000c5','00000000-0000-4000-8000-0000000000b1',684860,'ARS','2026-10-30','transferencia','y','validado',NULL,'2026-10-30 18:19+00');
INSERT INTO reservation_installments (reservation_id, installment_number, label, amount, currency, paid_amount, balance_due, status, due_date) VALUES
 ('00000000-0000-4000-8000-0000000000c2',0,'Seña',585000,'ARS',585000,0,'pagada','2026-12-09'),
 ('00000000-0000-4000-8000-0000000000c2',1,'Primera cuota',777500,'ARS',99860,677640,'parcial','2026-12-15'),
 ('00000000-0000-4000-8000-0000000000c2',2,'Segunda cuota',777500,'ARS',0,777500,'pendiente','2027-01-10');
INSERT INTO reservation_refund_obligations (reservation_id, estado, monto_bruto, monto_retenido, monto_sugerido, monto_devuelto, moneda, regla_aplicada) VALUES
 ('00000000-0000-4000-8000-0000000000c1','revision_manual',684860,0,0,0,'ARS','Política en texto'),
 ('00000000-0000-4000-8000-0000000000c4','pendiente',50000,0,50000,0,'ARS','Regla');
INSERT INTO facturacion_cola (id, source, pago_id, referencia_tipo, referencia_id, concepto, monto, pagado_at, periodo_pago, periodo_operativo, estado, auto_estado) VALUES
 ('00000000-0000-4000-8000-0000000000f1','reservation_payment','111','reservation_payment','00000000-0000-4000-8000-0000000000d1','Evento',100000,now(),'2026-10-01','2026-10-01','pendiente','manual'),
 ('00000000-0000-4000-8000-0000000000f3','reservation_payment','reservation:d3','reservation_payment','00000000-0000-4000-8000-0000000000d3','Evento',684860,now(),'2026-12-01','2026-12-01','pendiente','manual');
INSERT INTO trip_assisted_bookings (id, pool_id, event_id, package_id, receipt_hash, request_hash, reference, email, phone, attendees, terms_snapshot, expires_at)
 VALUES ('00000000-0000-4000-8000-000000000099', gen_random_uuid(), '00000000-0000-4000-8000-0000000000e2', gen_random_uuid(), 'h1','h2','REF','t@example.com','1100000000','[]','{}', now() + interval '7 days');
INSERT INTO trip_assisted_reservations (booking_id, attendee_index, reservation_id) VALUES ('00000000-0000-4000-8000-000000000099', 0, '00000000-0000-4000-8000-0000000000c2');
SET session_replication_role = origin;

CREATE TEMP TABLE snap AS
 SELECT (SELECT md5(string_agg(to_jsonb(p)::text, '|' ORDER BY id)) FROM reservation_payments p) pagos,
        (SELECT md5(string_agg(to_jsonb(i)::text, '|' ORDER BY reservation_id, installment_number)) FROM reservation_installments i) cuotas,
        (SELECT md5(string_agg(jsonb_build_object('t',amount_total,'p',amount_paid,'b',balance_due,'e',payment_status,'s',reservation_status)::text, '|' ORDER BY id)) FROM event_reservations) reservas,
        (SELECT count(*) FROM devoluciones) devs,
        (SELECT count(*) FROM v_ingresos_netos WHERE referencia_id = '00000000-0000-4000-8000-0000000000d3') ingreso_destino,
        (SELECT count(*) FROM v_ingresos_netos WHERE referencia_id IN ('00000000-0000-4000-8000-0000000000d1','00000000-0000-4000-8000-0000000000d2')) ingreso_origen;

DO $$
DECLARE S uuid := '00000000-0000-4000-8000-0000000000a1'; A uuid := '00000000-0000-4000-8000-0000000000a2';
  src text := '00000000-0000-4000-8000-0000000000c1'; pay text := '00000000-0000-4000-8000-0000000000d3'; r jsonb; r2 jsonb; n int;
  call text;
BEGIN
  call := format('SELECT admin_regularize_applied_camp_credit(%L,%L,%L)', src, pay, 'Autorizado por administración: prueba');
  -- T1 permisos
  PERFORM pg_temp.as_user(NULL);
  PERFORM pg_temp.ok(pg_temp.raises(call, 'super administración'), 'sin sesión no regulariza');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_applied_camp_credit_preview(%L)', src), 'No autorizado'), 'sin sesión no ve la vista previa');
  PERFORM pg_temp.as_user(A);
  PERFORM pg_temp.ok(pg_temp.raises(call, 'super administración'), 'admin común no regulariza');
  r := admin_applied_camp_credit_preview(src::uuid);
  PERFORM pg_temp.ok((r->>'available')::numeric = 684860 AND jsonb_array_length(r->'candidates') = 1 AND r->'candidates'->0->>'payment_id' = pay
    AND (r->>'can_execute')::boolean = false AND r->'done' = 'null'::jsonb, 'vista previa: disponible 684.860 y un solo candidato del mismo titular');
  PERFORM pg_temp.ok(NOT has_function_privilege('anon','admin_regularize_applied_camp_credit(uuid,uuid,text)','execute')
    AND NOT has_function_privilege('anon','admin_applied_camp_credit_preview(uuid)','execute')
    AND NOT has_function_privilege('authenticated','_camp_credit_source_available(uuid)','execute'), 'sin acceso público');

  -- T2 invariantes: nada se ejecuta si algo no cierra
  PERFORM pg_temp.as_user(S);
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit(%L,%L,%L)', src, pay, 'corto'), 'quién autorizó'), 'exige motivo');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit(%L,%L,%L)', src, '00000000-0000-4000-8000-0000000000d4', 'Autorizado por administración'), 'mismo titular'), 'otro titular: rechazado');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit(%L,%L,%L)', src, '00000000-0000-4000-8000-0000000000d1', 'Autorizado por administración'), 'misma reserva'), 'pago del propio origen: rechazado');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit(%L,%L,%L)', src, '00000000-0000-4000-8000-0000000000d6', 'Autorizado por administración'), 'validado'), 'pago sin validar: rechazado');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit(%L,%L,%L)', '00000000-0000-4000-8000-0000000000c5', pay, 'Autorizado por administración'), 'no está cancelada'), 'origen activo: rechazado');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit(%L,%L,%L)', '00000000-0000-4000-8000-0000000000c4', '00000000-0000-4000-8000-0000000000d4', 'Autorizado por administración'), 'no coincide'), 'importe distinto al saldo disponible: rechazado');
  PERFORM pg_temp.ok((SELECT count(*) FROM training_camp_credit_conciliations) = 0 AND (SELECT count(*) FROM training_camp_credit_ledger) = 0
    AND (SELECT estado FROM reservation_refund_obligations WHERE reservation_id = src::uuid) = 'revision_manual', 'los rechazos no dejan rastro');

  -- T3 regularización del caso
  r := admin_regularize_applied_camp_credit(src::uuid, pay::uuid, 'Autorizado por administración: saldo del camp cancelado aplicado al camp de enero');
  PERFORM pg_temp.ok(r->>'status' = 'regularizado' AND (r->>'amount')::numeric = 684860 AND (r->>'billing_rows_excluded')::int = 1 AND (r->>'refund_closed')::boolean, 'regularizado: '||(r->>'reference'));
  PERFORM pg_temp.ok((r#>>'{saldos,destino,total}')::numeric = 2140000 AND (r#>>'{saldos,destino,pagado}')::numeric = 684860 AND (r#>>'{saldos,destino,saldo}')::numeric = 1455140
    AND (r#>>'{saldos,cuotas,1,saldo}')::numeric = 677640 AND (r#>>'{saldos,cuotas,2,saldo}')::numeric = 777500, 'saldos del destino: 2.140.000 / 684.860 / 1.455.140, cuotas 677.640 y 777.500');
  PERFORM pg_temp.ok((SELECT pagos = (SELECT md5(string_agg(to_jsonb(p)::text, '|' ORDER BY id)) FROM reservation_payments p)
      AND cuotas = (SELECT md5(string_agg(to_jsonb(i)::text, '|' ORDER BY reservation_id, installment_number)) FROM reservation_installments i)
      AND reservas = (SELECT md5(string_agg(jsonb_build_object('t',amount_total,'p',amount_paid,'b',balance_due,'e',payment_status,'s',reservation_status)::text, '|' ORDER BY id)) FROM event_reservations)
      AND devs = (SELECT count(*) FROM devoluciones) FROM snap), 'pagos, cuotas y saldos idénticos; ningún pago ni devolución nuevos');
  PERFORM pg_temp.ok((SELECT count(*) FROM training_camp_credit_conciliations WHERE kind='regularizacion' AND status='ejecutada' AND payment_id = pay::uuid AND target_reservation_id = '00000000-0000-4000-8000-0000000000c2') = 1
    AND (SELECT string_agg(kind||':'||amount::int, ',' ORDER BY kind DESC) FROM training_camp_credit_ledger) = 'issue:684860,apply:684860'
    AND (SELECT balance FROM training_camp_credit_accounts WHERE source_reservation_id = src::uuid) = 0, 'crédito emitido y aplicado en el libro, pago vinculado al origen');
  PERFORM pg_temp.ok((SELECT estado = 'credito_aplicado' AND monto_devuelto = 0 AND monto_sugerido = 0 AND monto_bruto = 684860 FROM reservation_refund_obligations WHERE reservation_id = src::uuid), 'devolución cerrada como crédito aplicado, devuelto 0');
  PERFORM pg_temp.ok((SELECT excluida_facturacion AND estado = 'excluida' AND exclusion_por = S FROM facturacion_cola WHERE id = '00000000-0000-4000-8000-0000000000f3')
    AND (SELECT count(*) FROM facturacion_cola_exclusion_log WHERE cola_id = '00000000-0000-4000-8000-0000000000f3' AND accion='excluir' AND usuario_id = S) = 1
    AND (SELECT estado = 'pendiente' AND NOT excluida_facturacion FROM facturacion_cola WHERE id = '00000000-0000-4000-8000-0000000000f1'), 'el crédito sale de facturación (auditado); el cobro real del origen sigue igual');
  PERFORM pg_temp.ok((SELECT ingreso_destino FROM snap) = 1 AND (SELECT count(*) FROM v_ingresos_netos WHERE referencia_id = pay::uuid) = 0
    AND (SELECT count(*) FROM v_ingresos_netos WHERE referencia_id IN ('00000000-0000-4000-8000-0000000000d1','00000000-0000-4000-8000-0000000000d2')) = (SELECT ingreso_origen FROM snap)
    AND (SELECT count(*) FROM vw_conciliacion_pagos WHERE registro_id = pay::uuid) = 0, 'no cuenta como ingreso nuevo; el ingreso real del origen se conserva');
  PERFORM pg_temp.ok((SELECT count(*) FROM trip_assisted_history WHERE booking_id = '00000000-0000-4000-8000-000000000099' AND action = 'credito_regularizado' AND actor = S) = 1
    AND (SELECT count(*) FROM audit_log WHERE action = 'camp_credit_regularized' AND user_id = S AND details->>'payment_id' = pay) = 1, 'historial de la reserva y auditoría');

  -- T4 idempotencia y doble crédito
  r2 := admin_regularize_applied_camp_credit(src::uuid, pay::uuid, 'Autorizado por administración: repetición');
  PERFORM pg_temp.ok(r2->>'status' = 'ya_regularizado' AND r2->>'reference' = r->>'reference' AND (SELECT count(*) FROM training_camp_credit_ledger) = 2
    AND (SELECT count(*) FROM audit_log WHERE action = 'camp_credit_regularized') = 1 AND (SELECT count(*) FROM facturacion_cola_exclusion_log) = 1, 'repetir no duplica nada');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT admin_regularize_applied_camp_credit(%L,%L,%L)', src, '00000000-0000-4000-8000-0000000000d7', 'Autorizado por administración'), 'ya fue usado como crédito'), 'el mismo saldo no se usa dos veces');
  PERFORM pg_temp.ok(pg_temp.raises(format($q$INSERT INTO training_camp_credit_conciliation_sources (conciliation_id, source_reservation_id, holder_alumno_id, amount_ars) SELECT id, %L, '00000000-0000-4000-8000-0000000000b1', 1 FROM training_camp_credit_conciliations$q$, src), 'duplicate'), 'tampoco por el traslado nativo');
  r := admin_applied_camp_credit_preview(src::uuid);
  PERFORM pg_temp.ok((r->>'available')::numeric = 0 AND r#>>'{done,payment_id}' = pay AND jsonb_array_length(r->'candidates') = 0, 'vista previa: sin saldo disponible y con el vínculo a la vista');

  -- T5 doble reembolso y pago inmutable
  PERFORM pg_temp.ok(pg_temp.raises(format($q$INSERT INTO devoluciones (alumno_id, monto, moneda, fecha, metodo, motivo, reservation_id) VALUES ('00000000-0000-4000-8000-0000000000b1', 1, 'ARS', '2026-12-27', 'transferencia', 'prueba', %L)$q$, src), 'como crédito'), 'no se puede devolver en dinero lo ya aplicado');
  PERFORM pg_temp.ok(pg_temp.raises(format($q$INSERT INTO devoluciones (alumno_id, monto, moneda, fecha, metodo, motivo, reservation_payment_id) VALUES ('00000000-0000-4000-8000-0000000000b1', 100000, 'ARS', '2026-12-27', 'transferencia', 'prueba', '00000000-0000-4000-8000-0000000000d1')$q$), 'como crédito'), 'tampoco por el pago de origen');
  PERFORM pg_temp.ok(pg_temp.raises(format('SELECT ajustar_obligacion_devolucion(%L, 1000, %L)', src, 'prueba'), 'no corresponde devolución'), 'la devolución cerrada no se reabre a mano');
  PERFORM pg_temp.ok(_refund_estado(0, 0, 'credito_aplicado') = 'credito_aplicado' AND _refund_estado(0,0,'revision_manual') = 'revision_manual' AND _refund_estado(100,100,'pendiente') = 'completada', 'estado de devolución');
  PERFORM pg_temp.ok(pg_temp.raises(format('UPDATE reservation_payments SET amount = 1 WHERE id = %L', pay), 'inmutable') OR pg_temp.raises(format('UPDATE reservation_payments SET amount = 1 WHERE id = %L', pay), 'no puede modificarse'), 'el pago clasificado no se modifica');
  PERFORM pg_temp.ok(pg_temp.raises(format('DELETE FROM reservation_payments WHERE id = %L', pay), 'inmutable') OR pg_temp.raises(format('DELETE FROM reservation_payments WHERE id = %L', pay), 'no puede'), 'ni se borra');

  -- T6 otras reservas no cambian de comportamiento
  INSERT INTO devoluciones (alumno_id, monto, moneda, fecha, metodo, motivo, reservation_id) VALUES ('00000000-0000-4000-8000-0000000000b2', 50000, 'ARS', '2026-12-27', 'transferencia', 'prueba', '00000000-0000-4000-8000-0000000000c4');
  PERFORM pg_temp.ok((SELECT estado = 'completada' AND monto_devuelto = 50000 FROM reservation_refund_obligations WHERE reservation_id = '00000000-0000-4000-8000-0000000000c4'), 'una devolución común de otra reserva sigue funcionando');
  RAISE NOTICE 'CAMP_CREDIT_REG_SQL_OK';
END $$;
