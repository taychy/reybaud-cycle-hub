// Prueba descartable (PGlite en memoria) de sql/pending/unpaid_continuity_review.sql. Sin datos reales.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
const db = new PGlite();
const q = async (s) => (await db.exec(s)).at(-1)?.rows ?? [];
const A='00000000-0000-0000-0000-00000000000a', B='00000000-0000-0000-0000-00000000000b', UA='00000000-0000-0000-0000-0000000000a1', ADM='00000000-0000-0000-0000-0000000000ad', G='10000000-0000-0000-0000-000000000001';
await db.exec(`create role anon; create role authenticated; create role service_role;
create schema auth; create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('t.uid',true),'')::uuid $$;
grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
create type app_role as enum('admin','alumno'); create table user_roles(user_id uuid, role app_role);
create function has_role(u uuid, r app_role) returns bool language sql security definer as $$ select exists(select 1 from user_roles where user_id=u and role=r) $$;
create table alumnos(id uuid primary key, user_id uuid, nombre text, apellido text);
create table planes(id uuid primary key, tipo text, categoria text, tipo_consumo text);
create table suscripciones(id uuid primary key default gen_random_uuid(), alumno_id uuid, plan_id uuid, estado text, fecha_inicio date, cancelada_at timestamptz, precio_base numeric, precio_final numeric);
create table vw_cuenta_corriente_movimientos(alumno_id uuid, fuente_tabla text, fuente_id uuid, debe numeric, haber numeric, moneda text, referencia_extra jsonb default '{}');
grant usage on schema public to authenticated, anon;`);
await db.exec(readFileSync("sql/pending/unpaid_continuity_review.sql", "utf8"));
await db.exec(`insert into alumnos values ('${A}','${UA}','Ana','T'),('${B}',null,'Beto','T'); insert into user_roles values ('${ADM}','admin');
insert into planes values ('${G}','suscripcion','grupal',null),('10000000-0000-0000-0000-000000000002','suscripcion','pausa',null),('10000000-0000-0000-0000-000000000003','programa','formacion',null),('10000000-0000-0000-0000-000000000004','suscripcion','otro','clases');
insert into suscripciones(alumno_id,plan_id,estado,fecha_inicio,cancelada_at,precio_base,precio_final) values
('${A}','${G}','vencida','2026-08-01',null,70000,70000),('${A}','${G}','vencida','2026-09-01',null,70000,70000),('${A}','${G}','vencida','2026-09-01',null,30000,30000),
('${A}','${G}','pendiente','2026-10-01',null,70000,70000),('${A}','${G}','activa','2026-11-01',null,70000,70000),
('${A}','10000000-0000-0000-0000-000000000002','pendiente','2026-07-01',null,5000,5000),('${A}','10000000-0000-0000-0000-000000000003','pendiente','2026-06-01',null,9,9),
('${A}','10000000-0000-0000-0000-000000000004','pendiente','2026-05-01',null,9,9),('${A}','${G}','pendiente','2026-04-01',null,0,0),
('${A}','${G}','cancelada','2026-03-01',now(),9,9),('${A}','${G}','pendiente_verificacion','2026-02-01',null,9,9),('${A}','${G}','pendiente','2099-01-01',null,9,9),
('${B}','${G}','vencida','2026-08-01',null,70000,70000),('${B}','${G}','vencida','2026-09-01',null,70000,70000),('${B}','${G}','vencida','2026-10-01',null,70000,70000);
insert into vw_cuenta_corriente_movimientos(alumno_id,fuente_tabla,fuente_id,debe,haber,moneda) select alumno_id,'suscripciones',id,precio_final,case when estado='activa' then precio_final else 0 end,'ARS' from suscripciones;
insert into vw_cuenta_corriente_movimientos(alumno_id,fuente_tabla,fuente_id,debe,haber,moneda) values ('${B}','suscripciones',gen_random_uuid(),0,70000,'ARS');`);
const ok = (c, m) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("ok", m); };
const ana = await q(`select count(*)::int n, sum(monto)::int t from _unpaid_monthly_months('${A}')`);
ok(ana[0].n === 3 && ana[0].t === 240000, "Ana: 3 meses (sep con 2 planes = 1 mes), excluye pausa/programa/clases/beca/cancelada/revisión/futuro/pagado");
const beto = await q(`select count(*)::int n from _unpaid_monthly_months('${B}')`);
ok(beto[0].n === 2, "Beto: saldo a favor cubre el mes más viejo → 2 meses");
await db.exec(`set t.uid='${UA}'; set role authenticated;`);
const n = await q(`select get_my_continuity_notice() j`); ok(n[0].j.meses === 3 && n[0].j.explicado === false, "alumno ve su aviso");
ok((await q(`select submit_continuity_explanation('economico','Perdí el trabajo') r`))[0].r === true, "envío único aceptado");
ok((await q(`select submit_continuity_explanation('salud','x') r`))[0].r === false, "segundo envío ignorado");
let denied=false; try { await q(`select admin_list_continuity_reviews()`); } catch { denied=true; } ok(denied, "alumno no puede listar casos");
ok((await q(`select count(*)::int c from continuity_review_cases`))[0].c === 0, "RLS: alumno no lee la tabla");
denied=false; try { await q(`update continuity_review_cases set estado='decidido'`); const c=(await q(`select 1`)); } catch { denied=true; }
await db.exec(`reset role; set t.uid='${ADM}'; set role authenticated;`);
const rows = await q(`select x->>'alumno_nombre' a, x->>'student_motivo' m from admin_list_continuity_reviews() x`);
ok(rows.length === 1 && rows[0].a.startsWith("Ana") && rows[0].m === "economico", "admin ve solo el caso de Ana con su explicación");
denied=false; try { await q(`select admin_record_continuity_decision((select id from continuity_review_cases),'decidido','Plan de pagos','x')`); } catch { denied=true; } ok(denied, "motivo obligatorio");
await q(`select admin_record_continuity_decision((select id from continuity_review_cases),'decidido','Plan de pagos acordado','Conversado con la alumna')`);
await db.exec(`reset role;`);
ok((await q(`select count(*)::int c from suscripciones where cancelada_at is not null`))[0].c === 1, "decisión no cancela suscripciones");
ok((await q(`select sum(debe)::int d from vw_cuenta_corriente_movimientos`))[0].d === 525045, "deuda intacta (suma de cargos sin cambios)");
await db.exec(`set role anon;`); denied=false; try { await q(`select get_my_continuity_notice()`); } catch { denied=true; } ok(denied, "anónimo bloqueado");
console.log("ALL OK");
