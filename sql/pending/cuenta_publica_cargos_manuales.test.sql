-- Prueba ficticia: correr solo en una base local descartable con la estructura cargada, despues de aplicar cuenta_publica_cargos_manuales.sql. Nunca en produccion.
\set ON_ERROR_STOP on
set session_replication_role = replica;
insert into planes(id,nombre,precio,frecuencia,moneda) values ('11111111-0000-0000-0000-000000000001','Pase Ficticio',94000,'mensual','ARS');
insert into alumnos(id,nombre,apellido,email) values
 ('aaaaaaaa-0000-0000-0000-000000000001','Ana','Prueba','a@test.invalid'),
 ('aaaaaaaa-0000-0000-0000-000000000002','Beto','Prueba','b@test.invalid'),
 ('aaaaaaaa-0000-0000-0000-000000000003','Caro','Prueba','c@test.invalid');
insert into cuenta_corriente_tokens(alumno_id,token) values
 ('aaaaaaaa-0000-0000-0000-000000000001','eeeeeeee-0000-0000-0000-000000000001'),
 ('aaaaaaaa-0000-0000-0000-000000000002','eeeeeeee-0000-0000-0000-000000000002'),
 ('aaaaaaaa-0000-0000-0000-000000000003','eeeeeeee-0000-0000-0000-000000000003');
insert into cuenta_corriente_tokens(alumno_id,token,revoked_at) values ('aaaaaaaa-0000-0000-0000-000000000001','eeeeeeee-0000-0000-0000-000000000009',now());
-- A: caso esperado
insert into suscripciones(id,alumno_id,plan_id,estado,metodo_pago,origen_registro,fecha_inicio,fecha_fin,precio_base,precio_final) values
 ('5a000000-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','vencida','efectivo','renovacion_pendiente','2026-07-01','2026-07-31',80030,80030),
 ('5a000000-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','pendiente','pendiente','cargado_admin','2026-11-01','2026-11-30',87675,87675);
insert into cuenta_ajustes(id,alumno_id,tipo,concepto,monto,moneda,fecha,notas) values
 ('ca000000-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','cargo','Octubre',87675,'ARS','2026-10-01','NOTA SECRETA');
-- B: parciales, créditos, cancelados, monedas
insert into suscripciones(id,alumno_id,plan_id,estado,metodo_pago,fecha_inicio,fecha_fin,precio_base,precio_final,cancelada_at) values
 ('5b000000-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001','pendiente','pendiente','2026-12-01','2026-12-31',null,null,null),
 ('5b000000-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001','cancelada','pendiente','2026-08-01','2026-08-31',9999,9999,now());
insert into cuenta_ajustes(id,alumno_id,tipo,concepto,monto,moneda,fecha,notas,aplicado_a_fuente_tabla,aplicado_a_fuente_id) values
 ('cb000000-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000002','cargo','Cargo parcial',1000,'ARS','2026-09-01','NOTA SECRETA',null,null),
 ('cb000000-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000002','credito','Pago a cuenta',400,'ARS','2026-09-05',null,'cuenta_ajustes','cb000000-0000-0000-0000-000000000001'),
 ('cb000000-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000002','cargo','Cargo saldado',500,'ARS','2026-09-02',null,null,null),
 ('cb000000-0000-0000-0000-000000000004','aaaaaaaa-0000-0000-0000-000000000002','cargo','Cargo en dolares',50,'USD','2026-09-03',null,null,null),
 ('cb000000-0000-0000-0000-000000000005','aaaaaaaa-0000-0000-0000-000000000002','credito','Saldo libre',300,'ARS','2026-09-04',null,null,null),
 ('cb000000-0000-0000-0000-000000000006','aaaaaaaa-0000-0000-0000-000000000002','cargo','Turnera: sistema',777,'ARS','2026-09-06',null,'reservas_turnera','cb000000-0000-0000-0000-0000000000ff');
insert into mp_account_movements(id,cuenta_mp_id,mp_payment_id,amount,fecha_movimiento,status,alumno_id) values
 ('ab000000-0000-0000-0000-000000000001','cc000000-0000-0000-0000-000000000001','FICT-1',500,'2026-09-02','approved','aaaaaaaa-0000-0000-0000-000000000002');
insert into pagos_imputaciones(pago_origen_tipo,pago_origen_id,obligacion_tipo,obligacion_id,alumno_id,monto,moneda) values
 ('mp_movement','ab000000-0000-0000-0000-000000000001','otro','cb000000-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000002',500,'ARS');
set session_replication_role = origin;

do $$
declare j jsonb; d jsonb; r jsonb; n numeric; c int;
begin
  -- 1 caso esperado
  j := get_cuenta_publica('eeeeeeee-0000-0000-0000-000000000001');
  d := j->'deudas';
  select sum((x->>'por_pagar_neto')::numeric), count(*) into n, c from jsonb_array_elements(d) x;
  if n <> 255380 or c <> 3 then raise exception 'T1 total % filas %', n, c; end if;
  select x into r from jsonb_array_elements(d) x where x->>'tipo'='ajuste_cargo';
  if (r->>'por_pagar')::numeric <> 87675 or (r->>'mp_disponible')::boolean or r->>'fecha' <> '2026-10-01'
     or r->'due_date' <> 'null'::jsonb or r->>'concepto' <> 'Octubre' or r->'payment_payload' <> '{}'::jsonb then raise exception 'T1 cargo %', r; end if;
  if (select (x->>'por_pagar')::numeric from jsonb_array_elements(d) x where x->>'ref_id'='5a000000-0000-0000-0000-000000000002') <> 87675 then raise exception 'T1 noviembre'; end if;
  if j::text like '%NOTA SECRETA%' then raise exception 'T1 notas expuestas'; end if;
  if (select sum(por_pagar) from get_cuenta_publica_deudas_raw('aaaaaaaa-0000-0000-0000-000000000001')) <> 255380 then raise exception 'T1 raw'; end if;
  if (j->'saldos'->0->>'saldo')::numeric <> 255380 then raise exception 'T1 saldo vista %', j->'saldos'; end if;
  raise notice 'T1 ok: 80030 + 87675 + 87675 = 255380';

  -- 2 parciales, créditos, cancelados, monedas
  j := get_cuenta_publica_legacy('eeeeeeee-0000-0000-0000-000000000002');
  d := j->'deudas';
  if jsonb_array_length(d) <> 3 then raise exception 'T2 filas %', d; end if;
  select x into r from jsonb_array_elements(d) x where x->>'ref_id'='cb000000-0000-0000-0000-000000000001';
  if (r->>'total')::numeric<>1000 or (r->>'pagado')::numeric<>400 or (r->>'por_pagar')::numeric<>600
     or (r->>'credito_aplicado')::numeric<>300 or (r->>'por_pagar_neto')::numeric<>300 then raise exception 'T2 parcial %', r; end if;
  select x into r from jsonb_array_elements(d) x where x->>'ref_id'='cb000000-0000-0000-0000-000000000004';
  if r->>'moneda'<>'USD' or (r->>'por_pagar_neto')::numeric<>50 then raise exception 'T2 usd %', r; end if;
  select x into r from jsonb_array_elements(d) x where x->>'ref_id'='5b000000-0000-0000-0000-000000000001';
  if (r->>'por_pagar')::numeric<>94000 or (r->>'credito_aplicado')::numeric<>0 or r->>'tipo'<>'suscripcion' then raise exception 'T2 sub %', r; end if;
  if d::text like '%Cargo saldado%' or d::text like '%Turnera%' or d::text like '%9999%' or j::text like '%NOTA SECRETA%' then raise exception 'T2 exclusiones %', d; end if;
  if jsonb_array_length(j->'creditos') <> 0 then raise exception 'T2 creditos %', j->'creditos'; end if;
  if (select sum(por_pagar) from get_cuenta_publica_deudas_raw('aaaaaaaa-0000-0000-0000-000000000002') where moneda='ARS') <> 94600 then raise exception 'T2 raw'; end if;
  raise notice 'T2 ok: parcial, saldado, credito libre una vez, cancelada, monedas';

  -- 3 sin deudas / tokens
  if jsonb_array_length(get_cuenta_publica_legacy('eeeeeeee-0000-0000-0000-000000000003')->'deudas') <> 0 then raise exception 'T3'; end if;
  if get_cuenta_publica('eeeeeeee-0000-0000-0000-0000000000ff')->>'reason' <> 'not_found' then raise exception 'T3 token'; end if;
  if get_cuenta_publica('eeeeeeee-0000-0000-0000-000000000009')->>'reason' <> 'revoked' then raise exception 'T3 revocado'; end if;
  if cuenta_publica_consume_credit('eeeeeeee-0000-0000-0000-0000000000ff','suscripciones','5a000000-0000-0000-0000-000000000002')->>'reason' <> 'invalid_token' then raise exception 'T3 consume token'; end if;
  if (cuenta_publica_consume_credit('eeeeeeee-0000-0000-0000-000000000002','suscripciones','5a000000-0000-0000-0000-000000000002')->>'reason') <> 'not_found' then raise exception 'T3 ajeno'; end if;
  raise notice 'T3 ok: sin deudas, token invalido/revocado, suscripcion ajena';

  -- 4 consumo de crédito
  r := cuenta_publica_consume_credit('eeeeeeee-0000-0000-0000-000000000001','suscripciones','5a000000-0000-0000-0000-000000000002');
  if (r->>'remaining')::numeric <> 87675 or (r->>'applied')::numeric <> 0 then raise exception 'T4 nov %', r; end if;
  r := cuenta_publica_consume_credit('eeeeeeee-0000-0000-0000-000000000002','cuenta_ajustes','cb000000-0000-0000-0000-000000000001');
  if (r->>'applied')::numeric <> 0 or (select count(*) from cuenta_ajustes where tipo='credito' and aplicado_a_fuente_id is null and alumno_id='aaaaaaaa-0000-0000-0000-000000000002') <> 1 then raise exception 'T4 cargo %', r; end if;
  r := cuenta_publica_consume_credit('eeeeeeee-0000-0000-0000-000000000002','suscripciones','5b000000-0000-0000-0000-000000000001');
  if (r->>'applied')::numeric <> 300 or (r->>'remaining')::numeric <> 93700 then raise exception 'T4 credito %', r; end if;
  raise notice 'T4 ok: consumo con precio de la suscripcion, cargo sin consumo';

  if has_function_privilege('anon','public._cuenta_publica_cargos_pendientes(uuid)','execute')
     or has_function_privilege('authenticated','public._cuenta_publica_cargos_pendientes(uuid)','execute') then raise exception 'T5 permisos'; end if;
  raise notice 'T5 ok: helper sin acceso publico';
  raise notice 'CUENTA_PUBLICA_SQL_OK';
end $$;
