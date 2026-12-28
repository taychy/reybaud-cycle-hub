-- Prueba con datos ficticios: correr SOLO en una base local descartable con la migración aplicada.
-- Todo ocurre dentro de una transacción que termina en ROLLBACK. Debe imprimir TURNERA_RECONCILIAR_ALTA_SQL_OK.
\set ON_ERROR_STOP on
BEGIN;
CREATE FUNCTION pg_temp.ok(c boolean, m text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF c IS NOT TRUE THEN RAISE EXCEPTION 'FALLA: %', m; END IF; RAISE NOTICE 'ok: %', m; END $$;
CREATE FUNCTION pg_temp.u(s text) RETURNS uuid LANGUAGE sql AS $$ SELECT ('00000000-0000-4000-8000-' || lpad(s, 12, '0'))::uuid $$;
-- Actor: 'admin' (sesión de administración), 'service' (servidor), 'user:<id>' (alumno), 'anon', '' (SQL directo).
CREATE FUNCTION pg_temp.actor(a text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', CASE
    WHEN a = 'admin' THEN json_build_object('sub', pg_temp.u('a1'), 'role', 'authenticated')::text
    WHEN a = 'service' THEN json_build_object('role', 'service_role')::text
    WHEN a = 'anon' THEN json_build_object('role', 'anon')::text
    WHEN a LIKE 'user:%' THEN json_build_object('sub', pg_temp.u(substr(a, 6)), 'role', 'authenticated')::text
    ELSE '' END, false) $$;
-- Reserva paga con precio: si el vínculo disparara la cuenta corriente, crearía cargo y crédito.
CREATE FUNCTION pg_temp.res(tag text, mail text, cel text, doc text DEFAULT NULL, nac date DEFAULT NULL,
    eo text DEFAULT 'realizada', srv text DEFAULT 'e0', nom text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  INSERT INTO reservas_turnera (id, servicio_id, coach_id, fecha, hora_inicio, hora_fin, nombre, apellido, email, celular, documento,
      fecha_nacimiento, estado_operativo, estado_economico, precio_snapshot, moneda_snapshot, pago_monto, pago_estado, metodo_pago)
  VALUES (pg_temp.u(tag), pg_temp.u(srv), pg_temp.u('c' || tag), '2026-12-01', '10:00', '11:00', COALESCE(nom, 'Caso ' || tag), 'Ficticio',
      mail, cel, doc, nac, eo, 'pagado', 1000, 'ARS', 1000, 'aprobado', 'transferencia') $$;
-- Alta por invitación del servidor (como invite-user): activa y con invited_at.
CREATE FUNCTION pg_temp.alta(tag text, mail text, tel text, doc text DEFAULT NULL, nac date DEFAULT NULL, nom text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  SELECT pg_temp.actor('service');
  INSERT INTO alumnos (id, nombre, apellido, email, telefono, documento, fecha_nacimiento, estado, invited_at)
  VALUES (pg_temp.u(tag), COALESCE(nom, 'Caso ' || tag), 'Ficticio', mail, tel, doc, nac, 'activo', now()) $$;
CREATE FUNCTION pg_temp.linked(tag text) RETURNS uuid LANGUAGE sql AS $$ SELECT alumno_id FROM reservas_turnera WHERE id = pg_temp.u(tag) $$;
CREATE FUNCTION pg_temp.movs() RETURNS bigint LANGUAGE sql AS $$ SELECT count(*) FROM cuenta_ajustes $$;

INSERT INTO servicios_turnera (id, nombre, slug) VALUES (pg_temp.u('e0'), 'Evaluatoria ficticia', 'clase-evaluatoria'), (pg_temp.u('e1'), 'Otra modalidad', 'clase-personalizada-test');
INSERT INTO user_roles (user_id, role) VALUES (pg_temp.u('a1'), 'admin');

-- 1. Alta posterior por canal confiable; formatos distintos de correo y celular.
SELECT pg_temp.res('101', ' Uno@Example.com ', '11 5555-0101');
SELECT pg_temp.ok(pg_temp.linked('101') IS NULL AND pg_temp.movs() = 0, 'reserva previa sin ficha: sin vínculo ni movimientos');
CREATE TEMP TABLE snap AS SELECT to_jsonb(r) - 'alumno_id' AS j FROM reservas_turnera r WHERE id = pg_temp.u('101');
SELECT pg_temp.alta('201', 'uno@example.com', '+54 9 11 5555-0101');
SELECT pg_temp.ok(pg_temp.linked('101') = pg_temp.u('201'), 'alta por invitación vincula la evaluatoria previa');
SELECT pg_temp.ok(pg_temp.movs() = 0, 'el vínculo no crea cargos ni créditos');
SELECT pg_temp.ok((SELECT estado = 'reconciliada_alta' AND alumno_id = pg_temp.u('201') AND cc_liberada_at IS NULL FROM turnera_vinculos_alumno WHERE reserva_id = pg_temp.u('101')), 'queda la marca de reconciliación');
SELECT pg_temp.ok((SELECT to_jsonb(r) - 'alumno_id' = (SELECT j FROM snap) FROM reservas_turnera r WHERE id = pg_temp.u('101')), 'solo cambió alumno_id');
UPDATE reservas_turnera SET nota = 'nota ficticia', admin_visto_at = now() WHERE id = pg_temp.u('101');
UPDATE reservas_turnera SET estado_operativo = 'reservada' WHERE id = pg_temp.u('101');
SELECT pg_temp.ok(pg_temp.movs() = 0, 'actualizaciones posteriores sin cambio económico: sin movimientos');
-- Reintento: idempotente.
SELECT pg_temp.ok(public._turnera_reconciliar_alta(pg_temp.u('201')) IS NULL AND pg_temp.movs() = 0 AND (SELECT count(*) = 1 FROM turnera_vinculos_alumno), 'reintento no cambia nada');
-- Pago posterior legítimo: vuelve el flujo normal.
UPDATE reservas_turnera SET pago_monto = 1200, precio_snapshot = 1200 WHERE id = pg_temp.u('101');
SELECT pg_temp.ok((SELECT count(*) FILTER (WHERE tipo = 'cargo') = 1 AND count(*) FILTER (WHERE tipo = 'credito') = 1 AND sum(monto) = 2400 FROM cuenta_ajustes WHERE aplicado_a_fuente_id = pg_temp.u('101')), 'cambio económico posterior genera cargo y crédito normales');
SELECT pg_temp.ok((SELECT cc_liberada_at IS NOT NULL FROM turnera_vinculos_alumno WHERE reserva_id = pg_temp.u('101')), 'la guarda se libera con el cambio económico');
UPDATE reservas_turnera SET nota = 'otra' WHERE id = pg_temp.u('101');
SELECT pg_temp.ok(pg_temp.movs() = 2, 'sin duplicar movimientos después');
DELETE FROM cuenta_ajustes;

-- 2. Caso original: reserva, luego autogestión, luego aprobación de administración.
SELECT pg_temp.res('102', 'dos@example.com', '1155550102');
SELECT pg_temp.actor('anon');
INSERT INTO alumnos (id, nombre, apellido, email, telefono, estado, user_id) VALUES (pg_temp.u('202'), 'Caso 202', 'Ficticio', 'dos@example.com', '011 15 5555-0102', 'inactivo', pg_temp.u('502'));
SELECT pg_temp.ok(pg_temp.linked('102') IS NULL, 'registro por autogestión no vincula');
SELECT pg_temp.actor('user:502');
UPDATE alumnos SET estado = 'activo' WHERE id = pg_temp.u('202');
SELECT pg_temp.ok(pg_temp.linked('102') IS NULL, 'el propio usuario activándose no vincula');
UPDATE alumnos SET estado = 'inactivo', telefono = '1155550102' WHERE id = pg_temp.u('202');
SELECT pg_temp.actor('service');
UPDATE alumnos SET estado = 'activo' WHERE id = pg_temp.u('202');
SELECT pg_temp.ok(pg_temp.linked('102') IS NULL, 'activación automática del servidor (cobro) no vincula');
UPDATE alumnos SET estado = 'inactivo' WHERE id = pg_temp.u('202');
SELECT pg_temp.actor('');
UPDATE alumnos SET estado = 'activo' WHERE id = pg_temp.u('202');
SELECT pg_temp.ok(pg_temp.linked('102') IS NULL, 'SQL directo sin sesión no vincula');
UPDATE alumnos SET estado = 'inactivo' WHERE id = pg_temp.u('202');
SELECT pg_temp.actor('admin');
UPDATE alumnos SET nombre = 'Caso 202', telefono = '1155550102' WHERE id = pg_temp.u('202');
SELECT pg_temp.ok(pg_temp.linked('102') IS NULL, 'edición de datos por administración no vincula');
UPDATE alumnos SET estado = 'activo' WHERE id = pg_temp.u('202');
SELECT pg_temp.ok(pg_temp.linked('102') = pg_temp.u('202') AND pg_temp.movs() = 0, 'aprobación de administración vincula sin movimientos');

-- 3. Alta del servidor sin invitación y reactivación de una baja: no vinculan.
SELECT pg_temp.res('103', 'tres@example.com', '1155550103');
SELECT pg_temp.actor('service');
INSERT INTO alumnos (id, nombre, email, telefono, estado) VALUES (pg_temp.u('203'), 'Caso 203', 'tres@example.com', '1155550103', 'activo');
SELECT pg_temp.ok(pg_temp.linked('103') IS NULL, 'alta del servidor sin invitación no vincula');
UPDATE alumnos SET estado = 'inactivo', fecha_baja = '2026-11-01' WHERE id = pg_temp.u('203');
SELECT pg_temp.actor('admin');
UPDATE alumnos SET estado = 'activo', reactivada_at = now() WHERE id = pg_temp.u('203');
SELECT pg_temp.ok(pg_temp.linked('103') IS NULL, 'reactivación de una ficha dada de baja no vincula');

-- 4. Duplicados y datos compartidos.
SELECT pg_temp.res('104', 'cuatro@example.com', '1155550104'); SELECT pg_temp.res('114', 'cuatro@example.com', '1155550104');
SELECT pg_temp.alta('204', 'cuatro@example.com', '1155550104');
SELECT pg_temp.ok(pg_temp.linked('104') IS NULL AND pg_temp.linked('114') IS NULL, 'dos reservas candidatas: ninguna');
SELECT pg_temp.res('105', 'cinco@example.com', '1155550105'); SELECT pg_temp.res('115', 'otro5@example.com', '1155550105');
SELECT pg_temp.alta('205', 'cinco@example.com', '1155550105');
SELECT pg_temp.ok(pg_temp.linked('105') IS NULL, 'otra reserva con el mismo celular: ninguna');
SELECT pg_temp.res('106', 'seis@example.com', '1155550106');
SELECT pg_temp.actor('anon');
INSERT INTO alumnos (id, nombre, email, telefono, estado) VALUES (pg_temp.u('216'), 'Vieja 216', 'vieja6@example.com', '+5491155550106', 'inactivo');
SELECT pg_temp.alta('206', 'seis@example.com', '1155550106');
SELECT pg_temp.ok(pg_temp.linked('106') IS NULL, 'teléfono compartido con otra ficha inactiva: ninguna');
SELECT pg_temp.res('107', 'siete@example.com', '1155550107');
SELECT pg_temp.actor('anon');
INSERT INTO alumnos (id, nombre, email, emails_adicionales, estado) VALUES (pg_temp.u('217'), 'Vieja 217', 'vieja7@example.com', ARRAY[' Siete@Example.com'], 'inactivo');
SELECT pg_temp.alta('207', 'siete@example.com', '1155550107');
SELECT pg_temp.ok(pg_temp.linked('107') IS NULL, 'correo compartido como adicional de otra ficha: ninguna');
SELECT pg_temp.res('108', 'ocho@example.com', '1155550108');
SELECT pg_temp.alta('208', 'ocho@example.com', '1155550999');
SELECT pg_temp.ok(pg_temp.linked('108') IS NULL, 'coincide el correo pero no el celular: ninguna');
SELECT pg_temp.res('109', 'nueve@example.com', '5555-0109');
SELECT pg_temp.alta('209', 'nueve@example.com', '5555-0109');
SELECT pg_temp.ok(pg_temp.linked('109') IS NULL, 'celular incompleto (sin característica): ninguna');
SELECT pg_temp.res('110', 'diez@example.com', '1155550110', NULL, NULL, 'realizada', 'e0', 'Homo Nimo');
SELECT pg_temp.actor('anon');
INSERT INTO alumnos (id, nombre, apellido, email, estado) VALUES (pg_temp.u('220'), 'Homó Nimo', 'Ficticio', 'homo@example.com', 'inactivo');
SELECT pg_temp.alta('210', 'diez@example.com', '1155550110', NULL, NULL, 'Homo Nimo');
SELECT pg_temp.ok(pg_temp.linked('110') IS NULL, 'homónimo en otra ficha: ninguna');

-- 5. Documento y fecha de nacimiento.
SELECT pg_temp.res('121', 'd1@example.com', '1155550121', '12.345.678');
SELECT pg_temp.alta('221', 'd1@example.com', '1155550121', '20-12345678-6');
SELECT pg_temp.ok(pg_temp.linked('121') = pg_temp.u('221'), 'DNI y CUIL personal válido del mismo núcleo: vincula');
SELECT pg_temp.res('122', 'd2@example.com', '1155550122', '22345678');
SELECT pg_temp.alta('222', 'd2@example.com', '1155550122', '20-22345678-0');
SELECT pg_temp.ok(pg_temp.linked('122') IS NULL, 'CUIT con verificador inválido: ninguna');
SELECT pg_temp.res('123', 'd3@example.com', '1155550123', '12345679');
SELECT pg_temp.alta('223', 'd3@example.com', '1155550123', '30-12345679-1');
SELECT pg_temp.ok(pg_temp.linked('123') IS NULL, 'CUIT no personal: ninguna');
SELECT pg_temp.res('124', 'd4@example.com', '1155550124', '32345678');
SELECT pg_temp.alta('224', 'd4@example.com', '1155550124', '32345679');
SELECT pg_temp.ok(pg_temp.linked('124') IS NULL, 'documentos distintos: ninguna');
SELECT pg_temp.res('125', 'd5@example.com', '1155550125', '42345678');
SELECT pg_temp.alta('225', 'd5@example.com', '1155550125', NULL);
SELECT pg_temp.ok(pg_temp.linked('125') = pg_temp.u('225'), 'documento solo en la reserva: vincula');
SELECT pg_temp.res('126', 'd6@example.com', '1155550126', NULL, '1990-01-01');
SELECT pg_temp.alta('226', 'd6@example.com', '1155550126', NULL, '1991-01-01');
SELECT pg_temp.ok(pg_temp.linked('126') IS NULL, 'fechas de nacimiento contradictorias: ninguna');
SELECT pg_temp.res('127', 'd7@example.com', '1155550127', '52345678');
SELECT pg_temp.actor('anon');
INSERT INTO alumnos (id, nombre, email, documento, estado) VALUES (pg_temp.u('237'), 'Vieja 237', 'vieja237@example.com', '52.345.678', 'inactivo');
SELECT pg_temp.alta('227', 'd7@example.com', '1155550127');
SELECT pg_temp.ok(pg_temp.linked('127') IS NULL, 'documento de la reserva en otra ficha: ninguna');

-- 6. Cancelada, otra modalidad y vínculo existente.
SELECT pg_temp.res('131', 'c1@example.com', '1155550131', NULL, NULL, 'cancelada_por_alumno');
SELECT pg_temp.alta('231', 'c1@example.com', '1155550131');
SELECT pg_temp.ok(pg_temp.linked('131') IS NULL, 'cancelada: nunca');
SELECT pg_temp.res('132', 'c2@example.com', '1155550132', NULL, NULL, 'realizada', 'e1');
SELECT pg_temp.alta('232', 'c2@example.com', '1155550132');
SELECT pg_temp.ok(pg_temp.linked('132') IS NULL, 'otra modalidad: nunca');
SELECT pg_temp.res('133', 'c3@example.com', '1155550133');
UPDATE reservas_turnera SET alumno_id = pg_temp.u('231') WHERE id = pg_temp.u('133');
DELETE FROM cuenta_ajustes WHERE aplicado_a_fuente_id = pg_temp.u('133');
SELECT pg_temp.alta('233', 'c3@example.com', '1155550133');
SELECT pg_temp.ok(pg_temp.linked('133') = pg_temp.u('231'), 'vínculo existente: no se pisa');

-- 7. Desvinculación manual: se respeta para siempre.
SELECT pg_temp.actor('admin');
UPDATE reservas_turnera SET alumno_id = NULL WHERE id = pg_temp.u('121');
SELECT pg_temp.ok((SELECT estado = 'desvinculada_manual' FROM turnera_vinculos_alumno WHERE reserva_id = pg_temp.u('121')), 'desvincular a mano deja la marca');
UPDATE alumnos SET estado = 'inactivo' WHERE id = pg_temp.u('221');
UPDATE alumnos SET estado = 'activo' WHERE id = pg_temp.u('221');
SELECT pg_temp.ok(pg_temp.linked('121') IS NULL AND public._turnera_reconciliar_alta(pg_temp.u('221')) IS NULL, 'desvinculada a mano: no se vuelve a vincular');
SELECT pg_temp.res('141', 'm1@example.com', '1155550141');
SELECT pg_temp.alta('241', 'm1@example.com', '1155550141');
SELECT pg_temp.actor('admin');
UPDATE reservas_turnera SET alumno_id = pg_temp.u('231') WHERE id = pg_temp.u('141');
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM turnera_vinculos_alumno WHERE reserva_id = pg_temp.u('141')) AND (SELECT count(*) = 2 FROM cuenta_ajustes WHERE aplicado_a_fuente_id = pg_temp.u('141')), 'vínculo manual a otra ficha: flujo normal de cuenta corriente');
DELETE FROM cuenta_ajustes WHERE aplicado_a_fuente_id = pg_temp.u('141');

-- 8. Flujo normal intacto: la reserva de alguien que ya tiene ficha se vincula al crearse y genera sus movimientos.
SELECT pg_temp.res('151', 'd5@example.com', '1155550125');
SELECT pg_temp.ok(pg_temp.linked('151') = pg_temp.u('225') AND (SELECT count(*) = 2 FROM cuenta_ajustes WHERE aplicado_a_fuente_id = pg_temp.u('151')) AND NOT EXISTS (SELECT 1 FROM turnera_vinculos_alumno WHERE reserva_id = pg_temp.u('151')), 'vinculación directa habitual sin cambios');
SELECT pg_temp.ok(pg_temp.movs() = 2, 'ningún otro movimiento en todo el recorrido');

-- 9. Permisos y contenido.
SELECT pg_temp.ok(NOT has_function_privilege('authenticated', 'public._turnera_reconciliar_alta(uuid)', 'EXECUTE') AND NOT has_function_privilege('anon', 'public._turnera_reconciliar_alta(uuid)', 'EXECUTE'), 'la reconciliación no es invocable desde la app');
SELECT pg_temp.ok(NOT has_table_privilege('anon', 'public.turnera_vinculos_alumno', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.turnera_vinculos_alumno', 'INSERT, UPDATE, DELETE') AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.turnera_vinculos_alumno'::regclass), 'marcas: sin acceso anónimo ni escritura, con RLS');
SELECT pg_temp.ok((SELECT array_agg(attname::text ORDER BY attnum) = ARRAY['reserva_id','estado','alumno_id','cc_liberada_at','created_at','updated_at'] FROM pg_attribute WHERE attrelid = 'public.turnera_vinculos_alumno'::regclass AND attnum > 0 AND NOT attisdropped), 'marcas sin datos personales');
SELECT pg_temp.ok((SELECT bool_and(proconfig::text LIKE '%search_path=public, pg_temp%') FROM pg_proc WHERE proname IN ('_turnera_reconciliar_alta','tg_alumno_reconciliar_turnera_alta','tg_turnera_vinculo_marca')), 'search_path fijo');
DO $$ BEGIN RAISE NOTICE 'TURNERA_RECONCILIAR_ALTA_SQL_OK'; END $$;
ROLLBACK;
