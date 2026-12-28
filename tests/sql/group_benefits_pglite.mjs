// Desde la raíz: node tests/sql/group_benefits_pglite.mjs
// PostgreSQL en memoria. PGLITE_TEST_MODULE admite una ruta externa a @electric-sql/pglite 0.3.14.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
const { PGlite } = await import(process.env.PGLITE_TEST_MODULE ?? "@electric-sql/pglite");
const db = new PGlite();
const migration = (name) => readFileSync(`drizzle/migrations/${name}`, "utf8");
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const A = uuid(101), B = uuid(102), store = uuid(103), trip = uuid(104);
const admin = 99, blocked = 70, unpaid = 71, alias = 72, lottery = 23;
const as = async (id) => db.exec(`reset role; set test.uid='${id ? uuid(id) : ""}'; set role ${id ? "authenticated" : "anon"}`);
const sql = async (s, params = []) => (await db.query(s, params)).rows[0]?.v;
const list = (event = null) => sql("select get_my_event_benefits($1) v", [event]);
const group = async (event = A) => (await list(event)).benefits.find(b => b.group)?.group;
const manage = (event, input = null) =>
  sql("select admin_group_benefit($1, $2) v", [event, input && JSON.stringify(input)]);
const save = (event, rules) => manage(event, {action: "save", rules});
const review = (event, {id, version}, status = "validada") => manage(event, {action: "review", status, id, version});
const student = (event, action, extra = {}) =>
  sql("select student_group_benefit($1, $2) v", [event, JSON.stringify(action === "report" ? { action, consent: true, ...extra } : { action, ...extra })]);
const deny = (operation) => assert.rejects(operation, err =>
  ["42501", "22023", "P0001", "P0002", "23514", "23505", "40001"].includes(err.code));
const rules = {
  status: "activo", valid_from: "2000-01-01", valid_until: "2099-12-31", conditions: "Solo pago confirmado",
  paid_per_block: 9, spots_per_block: 1, staff_reserved: 1, granted: 0, draw_open: false, version: 0,
};

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated, service_role;
    create type app_role as enum ('admin', 'alumno');
    create type event_type as enum ('carrera','viaje');
    create function has_role(u uuid, r app_role) returns boolean language sql stable as $$ select u='${uuid(admin)}' and r='admin' $$;
    create table auth.users(id uuid primary key);
    create table alumnos(id uuid primary key, user_id uuid, nombre text, apellido text, email text, estado text default 'activo');
    create function current_alumno_id() returns uuid language sql stable security definer as $$
      select id from public.alumnos where user_id = case auth.uid() when '${uuid(alias)}' then '${uuid(1)}'::uuid else auth.uid() end $$;
    create function student_portal_is_blocked() returns boolean language sql stable as $$ select auth.uid()='${uuid(blocked)}' $$;
    create table planes(id int primary key, acceso_beneficios boolean);
    create table suscripciones(alumno_id uuid, plan_id int, estado text, fecha_inicio date, fecha_fin date,
      cancelada_at timestamptz, mp_status text, origen_registro text, pago_confirmado_at timestamptz);
    create table events(id uuid primary key, title text, type event_type default 'carrera', date date default current_date + 20, end_date date,
      metadata jsonb default '{}', image_url text, location text, is_active boolean default true,
      estado_publicacion text default 'publicado', visible_to_students boolean default true);
    insert into events(id,title) values ('${A}', 'Carrera A'), ('${B}', 'Carrera B'), ('${store}', 'Comercio');
    insert into events(id,title,type) values ('${trip}','Viaje','viaje');
    insert into auth.users select ('00000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid from generate_series(1,99) i;
    insert into alumnos(id,user_id,nombre,apellido,email)
      select gen_random_uuid(),id,'Persona '||right(id::text,2),'Prueba',right(id::text,2)||'@example.test'
      from auth.users where id not in ('${uuid(admin)}','${uuid(alias)}');
    insert into planes values (1,true);
    insert into suscripciones(alumno_id,plan_id,estado,mp_status)
      select id,1,'activa','approved' from alumnos where user_id <> '${uuid(unpaid)}';
  `);

  // Cargamos las reglas reales de acceso, vigencia, cupones y tokens anteriores a la nueva migración.
  const coupons = migration("0152_event_benefits_replace_race_benefits.sql");
  await db.exec(coupons.slice(coupons.indexOf("CREATE TABLE public.event_benefits"), coupons.indexOf("CREATE FUNCTION public.admin_save_event_benefit")));
  const tokens = migration("0168_student_benefit_token.sql");
  await db.exec(tokens.slice(0, tokens.indexOf("CREATE OR REPLACE FUNCTION public.admin_save_event_benefit")));
  await db.exec(`
    insert into event_benefits(event_id,discount_label,valid_from,valid_until,status,access_mode) values
      ('${B}','Cupón activo','2000-01-01','2099-12-31','activo','codigo'),
      ('${store}','Beneficio comercial','2000-01-01','2099-12-31','activo','token_alumno');
    insert into event_benefit_codes(benefit_id,code) select id,'DEMO' from event_benefits where event_id='${B}';
  `);
  const file = readdirSync("drizzle/migrations").find(name => name.endsWith("_group_benefits.sql"));
  assert.ok(file, "Se necesita la migración de beneficios grupales");
  await db.exec(migration(file));
  await db.exec(migration(file)); // Sin redefinir tablas existentes al repetir la migración.
  await as(null);
  await deny(manage(A));
  await deny(student(A, "report"));
  await deny(list());
  await as(admin);
  assert.equal((await manage(A)).rules, null);
  await deny(save(trip, rules));
  await deny(save(A, {...rules, paid_per_block: 0}));
  const draft = (await save(A, {...rules, status: "borrador"})).rules;
  await as(1);
  await deny(manage(A));
  await deny(save(A, rules));
  await deny(sql("select * from private.event_group_entries"));
  await deny(sql("select * from private.event_group_benefits"));
  assert.equal(await group(), undefined);
  await deny(student(A, "report"));
  await as(admin);
  const active = (await save(A, {...draft, status:"activo"})).rules;
  await deny(save(A, draft)); // edición concurrente desde otro navegador
  await save(B, {...rules, paid_per_block: 2, spots_per_block: 2, staff_reserved: 0});
  assert.equal((await group()).can_participate, false);
  await deny(student(A, "report"));
  for (const id of [blocked, unpaid]) {
    await as(id);
    assert.equal((await list()).access, false);
    await deny(student(A, "report"));
  }
  await as(1);
  const all = (await list()).benefits;
  assert.equal(all.length, 3); // B debe aparecer una sola vez, aunque tenga cupón y convocatoria.
  assert.equal(all.filter(b => b.group).length, 2);
  assert.equal(all.find(b => b.event_id === B).codes[0].code, "DEMO");
  assert.equal(all.find(b => b.event_id === store).access_mode, "token_alumno");
  assert.equal((await group(B)).staff_reserved, 0);
  assert.equal((await group()).can_participate, true);
  await db.exec(`reset role; update event_benefits set status='borrador' where event_id='${B}'; set role authenticated`);
  const onlyGroup = (await list(B)).benefits[0];
  assert.equal(onlyGroup.group.event_id, B);
  assert.deepEqual(onlyGroup.codes, []);
  assert.equal(onlyGroup.access_mode, "grupo");
  await db.exec(`reset role; update event_benefits set status='activo' where event_id='${B}'; set role authenticated`);
  await db.exec(`reset role; update events set visible_to_students=false where id='${A}'; set role authenticated`);
  assert.equal(await group(), undefined);
  await deny(student(A, "report"));
  await db.exec(`reset role; update events set visible_to_students=true where id='${A}'; set role authenticated`);
  console.log("OK · Roles, plan, borrador, visibilidad y convivencia con los beneficios existentes");

  await deny(student(A, "report", { consent: false }));
  await deny(student(A, "report", { reference: "a".repeat(81) }));
  await student(A, "report", { distance: "100 km", reference: "REF-UNO" });
  assert.equal((await group()).my_reference, "REF-UNO");
  await as(alias);
  assert.equal((await group()).my_status, "pendiente");
  await student(A, "report", { distance: "100 km", reference: "REF-UNO" });
  await deny(student(A, "report", { reference: "NO-SOBRESCRIBIR" }));
  assert.equal((await group()).my_reference, "REF-UNO");
  assert.equal((await group()).reported, 1);
  await student(A, "withdraw");
  assert.equal((await group()).reported, 0);
  await as(1);
  await student(A, "report", { distance: "70 km", reference: "REF-DOS" });
  await student(B, "report", { reference: "OTRA-CARRERA" });
  await as(2);
  const other = await group();
  assert.equal(other.my_status, null);
  assert.equal(other.reported, 1);
  assert.equal(other.validated, 0);
  assert.doesNotMatch(JSON.stringify(await list()), /REF-DOS|OTRA-CARRERA|@example.test|Persona 01/);
  await as(admin);
  const first = (await manage(A)).entries[0];
  assert.equal(first.nombre, "Persona 01");
  assert.equal(first.email, "01@example.test");
  assert.equal(first.distance, "70 km");
  assert.equal(first.reference, "REF-DOS");
  assert.equal((await manage(B)).entries[0].reference, "OTRA-CARRERA");
  await deny(review(B, first));
  await review(A, first, "rechazada");
  await deny(review(A, first)); // revisión obsoleta
  await as(1);
  assert.equal((await group()).reported, 0);
  assert.equal((await group()).my_status, "rechazada");
  await student(A, "report", { reference: "REF-CORREGIDA" });
  assert.equal((await group()).my_status, "pendiente");
  console.log("OK · Alta, alias, retiro, listados privados, rechazo, corrección y separación por carrera");

  for (let i=2; i<=18; i++) {
    await as(i);
    await student(A,"report");
  }
  await as(admin);
  const roster = (await manage(A)).entries;
  assert.equal(roster.length, 18);
  assert.equal(new Set(roster.map(e=>e.email)).size, 18);
  assert.equal((await group()).validated, 0);
  await deny(save(A,{...active, granted:1}));
  for (const entry of roster.slice(0,9)) await review(A,entry);
  assert.equal((await group()).validated, 9);
  const teacher = (await save(A, {...active, granted:1})).rules;
  await deny(save(A,{...teacher, draw_open:true}));
  await as(lottery);
  await deny(student(A,"draw"));
  await as(admin);
  for (const entry of roster.slice(9)) await review(A,entry);
  assert.equal((await group()).validated, 18);
  assert.equal((await group(B)).validated, 0);
  const open = (await save(A,{...teacher, granted:2,draw_open:true})).rules;
  await as(1);
  await deny(student(A,"withdraw"));
  await deny(student(A,"draw"));
  await as(lottery);
  await student(A,"draw");
  await student(A,"draw"); // Doble toque.
  assert.equal((await group()).my_status, "sorteo");
  await deny(student(A,"report"));
  assert.equal((await group()).reported, 18);
  assert.equal((await group()).validated, 18);
  await as(admin);
  const after = (await manage(A)).entries;
  assert.equal(after.filter(e=>e.status==="sorteo").length, 1);
  assert.equal(after.filter(e=>e.status==="validada").length, 18);
  const raffle = after.find(e => e.status === "sorteo");
  assert.equal(raffle.email, null);
  await deny(review(A, raffle));
  await deny(review(A, after.find(e => e.status === "validada"), "rechazada"));
  await as(lottery);
  await student(A,"leave_draw");
  assert.equal((await group()).my_status, null);
  await as(admin);
  await save(A,{...open,draw_open:false,valid_until:"2001-01-01"});
  await as(lottery);
  assert.equal(await group(), undefined);
  await deny(student(A,"report"));
  await as(admin);
  assert.equal((await manage(A)).entries.length, 18);
  const second = (await manage(B)).rules;
  await save(B, {...second, status: "borrador"});
  await as(1);
  const onlyCoupon = (await list(B)).benefits[0];
  assert.equal(onlyCoupon.group, null);
  assert.equal(onlyCoupon.codes[0].code, "DEMO");
  await deny(student(B, "report"));
  console.log("OK · 18 pagos, dos liberados, cupo docente reservado, sorteo separado y reporte tras vencimiento");
} finally {
  await db.close();
}
