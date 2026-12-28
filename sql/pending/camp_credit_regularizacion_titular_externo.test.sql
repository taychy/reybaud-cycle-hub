-- Prueba ficticia: correr SOLO en una base local descartable con la estructura y las regularizaciones aplicadas.
-- Debe imprimir CAMP_CREDIT_EXT_SQL_OK. Sin datos reales.
\set ON_ERROR_STOP on
CREATE FUNCTION pg_temp.ok(c boolean, m text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF c IS NOT TRUE THEN RAISE EXCEPTION 'FALLA: %', m; END IF; RAISE NOTICE 'ok: %', m; END $$;
CREATE FUNCTION pg_temp.raises(q text, pat text) RETURNS boolean LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN false; EXCEPTION WHEN OTHERS THEN IF SQLERRM ILIKE '%'||pat||'%' THEN RETURN true; END IF; RAISE NOTICE 'otro error: %', SQLERRM; RETURN false; END $$;
CREATE FUNCTION pg_temp.as_user(u uuid) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claims', CASE WHEN u IS NULL THEN '' ELSE json_build_object('sub', u, 'email', 'demo@example.com')::text END, false) $$;
CREATE FUNCTION pg_temp.u(s text) RETURNS uuid LANGUAGE sql AS $$ SELECT ('00000000-0000-4000-8000-' || lpad(s, 12, '0'))::uuid $$;

SET session_replication_role = replica;
INSERT INTO admin_profiles (user_id, first_name, last_name, email, role) VALUES
 (pg_temp.u('a1'),'Super','Demo','super@example.com','super_admin'), (pg_temp.u('a2'),'Admin','Demo','admin@example.com','admin');
INSERT INTO user_roles (user_id, role) VALUES (pg_temp.u('a1'),'admin'),(pg_temp.u('a2'),'admin');
-- b1 titular; b2 homónimo con el correo de b1 solo como adicional; b3 y b4 comparten correo principal; b5 fusionada.
INSERT INTO alumnos (id, nombre, apellido, email, emails_adicionales, fusionada_en) VALUES
 (pg_temp.u('b1'),'Dato','Ficticio','uno@example.com','{}',NULL),
 (pg_temp.u('b3'),'Tres','Ficticio','doble@example.com','{}',NULL),
 (pg_temp.u('b4'),'Tres','Ficticio','Doble@example.com','{}',NULL),
 (pg_temp.u('b6'),'Seis','Ficticio','seis@example.com','{}',NULL),
 (pg_temp.u('b7'),'Otro','Ficticio','siete@example.com',ARRAY['seis@example.com'],NULL);
INSERT INTO event_external_participants (id, nombre, apellido, email) VALUES
 (pg_temp.u('ee1'),'Dato','Ficticio','uno@example.com'), (pg_temp.u('ee2'),'Dato','Distinto','uno@example.com'),
 (pg_temp.u('ee3'),'Tres','Ficticio','doble@example.com'), (pg_temp.u('ee6'),'Seis','Ficticio','seis@example.com'), (pg_temp.u('ee9'),'Dato','Ficticio','otro@example.com');
INSERT INTO events (id, title, date) VALUES (pg_temp.u('e1'),'Camp Origen','2026-11-20'),(pg_temp.u('e2'),'Camp Destino','2027-01-18'),(pg_temp.u('e3'),'Camp Tres','2027-02-18'),(pg_temp.u('e4'),'Camp Cuatro','2027-03-18');
INSERT INTO event_reservations (id, event_id, alumno_id, external_participant_id, external_email, external_first_name, external_last_name, reservation_status, payment_status, amount_total, amount_paid, balance_due, currency_snapshot, cancelled_at) VALUES
 (pg_temp.u('c1'),pg_temp.u('e1'),pg_temp.u('b1'),NULL,NULL,NULL,NULL,'cancelada','parcial',566000,333000,233000,'ARS','2026-08-28 16:50+00'),
 (pg_temp.u('c3'),pg_temp.u('e1'),pg_temp.u('b3'),NULL,NULL,NULL,NULL,'cancelada','parcial',566000,333000,233000,'ARS','2026-08-28 16:50+00'),
 (pg_temp.u('c6'),pg_temp.u('e1'),pg_temp.u('b6'),NULL,NULL,NULL,NULL,'cancelada','parcial',566000,333000,233000,'ARS','2026-08-28 16:50+00'),
 (pg_temp.u('d1'),pg_temp.u('e2'),NULL,pg_temp.u('ee1'),' Uno@Example.com ','DATO ',' ficticio','confirmada','parcial',830000,333000,497000,'ARS',NULL),
 (pg_temp.u('d2'),pg_temp.u('e3'),NULL,pg_temp.u('ee2'),'uno@example.com','Dato','Distinto','confirmada','parcial',830000,333000,497000,'ARS',NULL),
 (pg_temp.u('d3'),pg_temp.u('e2'),NULL,pg_temp.u('ee3'),'doble@example.com','Tres','Ficticio','confirmada','parcial',830000,333000,497000,'ARS',NULL),
 (pg_temp.u('d6'),pg_temp.u('e2'),NULL,pg_temp.u('ee6'),'seis@example.com','Seis','Ficticio','confirmada','parcial',830000,333000,497000,'ARS',NULL),
 (pg_temp.u('d9'),pg_temp.u('e4'),NULL,pg_temp.u('ee9'),'uno@example.com','Dato','Ficticio','confirmada','parcial',830000,333000,497000,'ARS',NULL);
INSERT INTO reservation_payments (id, reservation_id, alumno_id, amount, currency, payment_date, payment_method, payment_reference, status, mp_payment_id, created_at)
 SELECT pg_temp.u('f'||right(r::text,1)), r, NULL::uuid, 333000,'ARS','2026-07-07'::date,'mercadopago','m','validado','9'||right(r::text,1),'2026-07-07 15:14+00'::timestamptz FROM (VALUES (pg_temp.u('c1')),(pg_temp.u('c3')),(pg_temp.u('c6'))) v(r)
 UNION ALL SELECT pg_temp.u('9'||right(r::text,1)), r, NULL, 333000,'ARS','2026-12-14','transferencia',NULL,'validado',NULL,'2026-12-14 17:44+00' FROM (VALUES (pg_temp.u('d1')),(pg_temp.u('d2')),(pg_temp.u('d3')),(pg_temp.u('d6')),(pg_temp.u('d9'))) v(r);
INSERT INTO reservation_installments (reservation_id, installment_number, label, amount, currency, paid_amount, balance_due, status, due_date) VALUES
 (pg_temp.u('d1'),0,'Seña',249000,'ARS',249000,0,'pagada','2026-12-11'),(pg_temp.u('d1'),1,'Primera cuota',290500,'ARS',84000,206500,'parcial','2026-12-15'),(pg_temp.u('d1'),2,'Segunda cuota',290500,'ARS',0,290500,'pendiente','2027-01-10');
INSERT INTO facturacion_cola (id, source, pago_id, referencia_tipo, referencia_id, concepto, monto, pagado_at, periodo_pago, periodo_operativo, estado, auto_estado) VALUES
 (pg_temp.u('71'),'reservation_payment','91','reservation_payment',pg_temp.u('f1'),'Evento',333000,now(),'2026-07-01','2026-07-01','facturada','facturada'),
 (pg_temp.u('72'),'reservation_payment','reservation:91','reservation_payment',pg_temp.u('91'),'Evento',333000,now(),'2026-12-01','2026-12-01','pendiente','requiere_datos_fiscales');
SET session_replication_role = origin;

CREATE TEMP TABLE snap AS
 SELECT (SELECT md5(string_agg(to_jsonb(p)::text, '|' ORDER BY id)) FROM reservation_payments p) pagos,
        (SELECT md5(string_agg(to_jsonb(i)::text, '|' ORDER BY reservation_id, installment_number)) FROM reservation_installments i) cuotas,
        (SELECT md5(string_agg(to_jsonb(r)::text, '|' ORDER BY id)) FROM event_reservations r) reservas,
        (SELECT md5(string_agg(to_jsonb(a)::text, '|' ORDER BY id)) FROM alumnos a) fichas,
        (SELECT md5(string_agg(to_jsonb(a)::text, '|' ORDER BY id)) FROM event_external_participants a) externos;

DO $$
DECLARE S uuid := pg_temp.u('a1'); A uuid := pg_temp.u('a2'); r jsonb; r2 jsonb; note text := 'Autorizado por administración: prueba';
  f text := 'SELECT admin_regularize_applied_camp_credit(%L,%L,%L)';
BEGIN
  PERFORM pg_temp.ok(_camp_credit_same_holder(pg_temp.u('b1'), pg_temp.u('d1')) AND NOT _camp_credit_same_holder(pg_temp.u('b1'), pg_temp.u('d2'))
    AND NOT _camp_credit_same_holder(pg_temp.u('b3'), pg_temp.u('d3')) AND NOT _camp_credit_same_holder(pg_temp.u('b6'), pg_temp.u('d6'))
    AND NOT _camp_credit_same_holder(pg_temp.u('b1'), pg_temp.u('d9')) AND NOT _camp_credit_same_holder(pg_temp.u('b3'), pg_temp.u('d1'))
    AND NOT _camp_credit_same_holder(NULL, pg_temp.u('d1')), 'identidad: solo correo único + nombre + apellido del mismo titular');
  PERFORM pg_temp.ok(NOT has_function_privilege('authenticated','_camp_credit_same_holder(uuid,uuid)','execute') AND NOT has_function_privilege('anon','_camp_credit_same_holder(uuid,uuid)','execute'), 'sin acceso directo');
  PERFORM pg_temp.as_user(A);
  PERFORM pg_temp.ok(pg_temp.raises(format(f, pg_temp.u('c1'), pg_temp.u('91'), note), 'super administración'), 'admin común no regulariza');
  r := admin_applied_camp_credit_preview(pg_temp.u('c1'));
  PERFORM pg_temp.ok(jsonb_array_length(r->'candidates') = 1 AND r->'candidates'->0->>'payment_id' = pg_temp.u('91')::text, 'vista previa: un solo candidato, el del mismo titular externo');
  PERFORM pg_temp.ok(jsonb_array_length(admin_applied_camp_credit_preview(pg_temp.u('c3'))->'candidates') = 0 AND jsonb_array_length(admin_applied_camp_credit_preview(pg_temp.u('c6'))->'candidates') = 0, 'sin candidatos cuando la identidad no es única');
  PERFORM pg_temp.as_user(S);
  PERFORM pg_temp.ok(pg_temp.raises(format(f, pg_temp.u('c1'), pg_temp.u('92'), note), 'mismo titular'), 'apellido distinto: rechazado');
  PERFORM pg_temp.ok(pg_temp.raises(format(f, pg_temp.u('c1'), pg_temp.u('99'), note), 'mismo titular'), 'participante externo con otro correo: rechazado');
  PERFORM pg_temp.ok(pg_temp.raises(format(f, pg_temp.u('c3'), pg_temp.u('93'), note), 'mismo titular'), 'correo en dos fichas: rechazado');
  PERFORM pg_temp.ok(pg_temp.raises(format(f, pg_temp.u('c6'), pg_temp.u('96'), note), 'mismo titular'), 'correo también adicional de otra ficha: rechazado');
  PERFORM pg_temp.ok(pg_temp.raises(format(f, pg_temp.u('c3'), pg_temp.u('91'), note), 'mismo titular'), 'cesión a otro titular: rechazada');
  PERFORM pg_temp.ok((SELECT count(*) FROM training_camp_credit_conciliations) = 0 AND (SELECT count(*) FROM audit_log) = 0, 'los rechazos no dejan rastro');

  r := admin_regularize_applied_camp_credit(pg_temp.u('c1'), pg_temp.u('91'), note);
  PERFORM pg_temp.ok(r->>'status' = 'regularizado' AND (r->>'amount')::numeric = 333000 AND (r->>'billing_rows_excluded')::int = 1 AND NOT (r->>'refund_closed')::boolean
    AND (r#>>'{saldos,destino,total}')::numeric = 830000 AND (r#>>'{saldos,destino,pagado}')::numeric = 333000 AND (r#>>'{saldos,destino,saldo}')::numeric = 497000
    AND (r#>>'{saldos,cuotas,1,saldo}')::numeric = 206500 AND (r#>>'{saldos,cuotas,2,saldo}')::numeric = 290500, 'regularizado: 830.000 / 333.000 / 497.000, cuotas 206.500 y 290.500');
  PERFORM pg_temp.ok((SELECT pagos = (SELECT md5(string_agg(to_jsonb(p)::text, '|' ORDER BY id)) FROM reservation_payments p)
      AND cuotas = (SELECT md5(string_agg(to_jsonb(i)::text, '|' ORDER BY reservation_id, installment_number)) FROM reservation_installments i)
      AND reservas = (SELECT md5(string_agg(to_jsonb(x)::text, '|' ORDER BY id)) FROM event_reservations x)
      AND fichas = (SELECT md5(string_agg(to_jsonb(x)::text, '|' ORDER BY id)) FROM alumnos x)
      AND externos = (SELECT md5(string_agg(to_jsonb(x)::text, '|' ORDER BY id)) FROM event_external_participants x) FROM snap)
    AND (SELECT count(*) FROM devoluciones) = 0, 'pagos, cuotas, reservas, fichas y externos idénticos; sin pagos ni devoluciones nuevos');
  PERFORM pg_temp.ok((SELECT alumno_id IS NULL FROM event_reservations WHERE id = pg_temp.u('d1'))
    AND (SELECT x.note LIKE '%mismo titular comprobado%' AND NOT x.is_cession AND x.holder_alumno_id = pg_temp.u('b1') FROM training_camp_credit_conciliation_sources x WHERE x. source_reservation_id = pg_temp.u('c1'))
    AND is_camp_credit_payment(pg_temp.u('91')) AND _camp_credit_source_available(pg_temp.u('c1')) = 0, 'titularidad intacta, constancia de identidad, sin cesión, saldo de origen en cero');
  PERFORM pg_temp.ok((SELECT excluida_facturacion AND estado = 'excluida' FROM facturacion_cola WHERE id = pg_temp.u('72'))
    AND (SELECT estado = 'facturada' AND auto_estado = 'facturada' AND NOT excluida_facturacion FROM facturacion_cola WHERE id = pg_temp.u('71'))
    AND (SELECT count(*) FROM facturacion_cola_exclusion_log WHERE cola_id = pg_temp.u('72') AND accion = 'excluir') = 1
    AND (SELECT count(*) FROM audit_log WHERE action = 'camp_credit_regularized' AND user_id = S) = 1, 'solo sale de facturación la línea del falso ingreso; lo fiscal del origen intacto; auditado');
  r2 := admin_regularize_applied_camp_credit(pg_temp.u('c1'), pg_temp.u('91'), note);
  PERFORM pg_temp.ok(r2->>'status' = 'ya_regularizado' AND (SELECT count(*) FROM training_camp_credit_ledger) = 2 AND (SELECT count(*) FROM audit_log WHERE action = 'camp_credit_regularized') = 1, 'repetir no duplica nada');
  PERFORM pg_temp.ok(pg_temp.raises(format($q$INSERT INTO devoluciones (alumno_id, monto, moneda, fecha, metodo, motivo, reservation_id) VALUES (%L, 1, 'ARS', '2026-12-27', 'transferencia', 'prueba', %L)$q$, pg_temp.u('b1'), pg_temp.u('c1')), 'como crédito'), 'sin doble devolución');
  RAISE NOTICE 'CAMP_CREDIT_EXT_SQL_OK';
END $$;
