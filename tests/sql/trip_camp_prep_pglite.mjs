// Prueba descartable (PGlite en memoria) de drizzle/migrations/0147_trip_camp_prep_extra_requests.sql. Solo fixtures inventados; sin datos reales.
// Las funciones de recálculo y validación de extras son copia de las vigentes en producción.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
const db = new PGlite();
const q = async (s) => (await db.exec(s)).at(-1)?.rows ?? [];
const U1='00000000-0000-0000-0000-0000000000a1',U2='00000000-0000-0000-0000-0000000000a2',U3='00000000-0000-0000-0000-0000000000a3',ADM='00000000-0000-0000-0000-0000000000ad';
const A1='00000000-0000-0000-0000-00000000000a',A2='00000000-0000-0000-0000-00000000000b',A3='00000000-0000-0000-0000-00000000000c';
const FULL='40000000-0000-0000-0000-000000000001',MINI='40000000-0000-0000-0000-000000000002',OTRO='40000000-0000-0000-0000-000000000003';
const PSC='50000000-0000-0000-0000-000000000001',PPC='50000000-0000-0000-0000-000000000002',PMS='50000000-0000-0000-0000-000000000003',PO='50000000-0000-0000-0000-000000000004';
const R1='60000000-0000-0000-0000-000000000001',R2='60000000-0000-0000-0000-000000000002',RC='60000000-0000-0000-0000-000000000003',RM='60000000-0000-0000-0000-000000000004',RN='60000000-0000-0000-0000-000000000005',RO='60000000-0000-0000-0000-000000000006',RX='60000000-0000-0000-0000-000000000007';
const XALM='70000000-0000-0000-0000-000000000001',XCEN='70000000-0000-0000-0000-000000000002',XBIE='70000000-0000-0000-0000-000000000003',XMAS='70000000-0000-0000-0000-000000000004',XMASM='70000000-0000-0000-0000-000000000005',XNOC='70000000-0000-0000-0000-000000000006',XSIN='70000000-0000-0000-0000-000000000007',XINA='70000000-0000-0000-0000-000000000008',XOTR='70000000-0000-0000-0000-000000000009',XALMM='70000000-0000-0000-0000-00000000000a';
await db.exec(`create role anon; create role authenticated; create role service_role; create role authenticator;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid',true),'')::uuid $$;
create function auth.role() returns text language sql stable as $$ select nullif(current_setting('t.role',true),'') $$;
grant usage on schema auth to authenticated, anon, service_role; grant execute on all functions in schema auth to authenticated, anon, service_role;
create type app_role as enum('admin','alumno','coach','deposito'); create table user_roles(user_id uuid, role app_role);
create function has_role(u uuid, r app_role) returns bool language sql stable security definer set search_path=public as $$ select exists(select 1 from user_roles where user_id=u and role=r) $$;
create function is_super_admin(u uuid) returns bool language sql stable as $$ select false $$;
create table alumnos(id uuid primary key, user_id uuid, nombre text, apellido text);
create function current_alumno_id() returns uuid language sql stable security definer set search_path=public as $$ select id from alumnos where user_id=auth.uid() $$;
create function student_portal_data_allowed() returns bool language sql stable as $$ select coalesce(current_setting('t.blocked',true),'')<>auth.uid()::text $$;
create table events(id uuid primary key, date date, end_date date, price numeric default 0, metadata jsonb default '{}');
create table event_packages(id uuid primary key, event_id uuid, nombre text, incluye_gastronomia boolean default false);
create table event_reservations(id uuid primary key, event_id uuid, package_id uuid, alumno_id uuid, created_by text, cancelled_at timestamptz, reservation_status text default 'pendiente_pago',
 price_snapshot numeric default 1000000, amount_total numeric default 1000000, amount_paid numeric default 0, balance_due numeric default 1000000, external_first_name text, external_last_name text, package_nombre_snapshot text, created_at timestamptz default now(), updated_at timestamptz default now());
create table trip_assisted_reservations(reservation_id uuid primary key);
create table reservation_installments(id uuid primary key default gen_random_uuid(), reservation_id uuid, amount numeric, condoned_amount numeric default 0, status text default 'pendiente');
create table event_addons(id uuid primary key, event_id uuid, nombre text, descripcion text, categoria text default 'general', tipo text default 'opcional', precio numeric default 0, currency text default 'ARS', aplica_a_paquetes uuid[] default '{}', max_por_participante int default 1, stock_total int, activo boolean default false, sort_order int default 0);
create table reservation_addons(id uuid primary key default gen_random_uuid(), reservation_id uuid references event_reservations(id), addon_id uuid references event_addons(id), cantidad int not null default 1, precio_unitario numeric not null default 0, subtotal numeric not null default 0, currency text default 'ARS', notas text, added_by uuid, unique(reservation_id,addon_id));
create table reservation_checklist_data(id uuid primary key default gen_random_uuid(), reservation_id uuid, alumno_id uuid, step_key text, data jsonb default '{}', completed boolean default false, unique(reservation_id,step_key));
-- copias de producción
create function trg_reservation_addons_subtotal() returns trigger language plpgsql set search_path=public as $$ begin NEW.subtotal := COALESCE(NEW.precio_unitario, 0) * COALESCE(NEW.cantidad, 0); return NEW; end $$;
create function recalculate_reservation_amount_total(p_reservation_id uuid) returns void language plpgsql security definer set search_path=public as $$
DECLARE v_event_id uuid; v_base numeric := 0; v_addons_total numeric := 0; v_paid numeric := 0; v_condoned numeric := 0; v_new_total numeric;
BEGIN
  SELECT er.event_id, COALESCE(er.price_snapshot, e.price, 0) INTO v_event_id, v_base FROM public.event_reservations er JOIN public.events e ON e.id = er.event_id WHERE er.id = p_reservation_id;
  IF v_event_id IS NULL THEN RETURN; END IF;
  SELECT COALESCE(SUM(subtotal), 0) INTO v_addons_total FROM public.reservation_addons WHERE reservation_id = p_reservation_id;
  v_new_total := v_base + v_addons_total;
  SELECT COALESCE(amount_paid, 0) INTO v_paid FROM public.event_reservations WHERE id = p_reservation_id;
  SELECT COALESCE(SUM(condoned_amount), 0) INTO v_condoned FROM public.reservation_installments WHERE reservation_id = p_reservation_id;
  UPDATE public.event_reservations SET amount_total = v_new_total, balance_due = GREATEST(v_new_total - v_paid - v_condoned, 0), updated_at = now() WHERE id = p_reservation_id;
END $$;
create function trg_reservation_addons_recalc_after() returns trigger language plpgsql security definer set search_path=public as $$
BEGIN IF TG_OP = 'DELETE' THEN PERFORM public.recalculate_reservation_amount_total(OLD.reservation_id); RETURN OLD; ELSE PERFORM public.recalculate_reservation_amount_total(NEW.reservation_id); RETURN NEW; END IF; END $$;
create trigger trg_reservation_addons_before_iu before insert or update on reservation_addons for each row execute function trg_reservation_addons_subtotal();
create trigger trg_reservation_addons_after_iud after insert or delete or update on reservation_addons for each row execute function trg_reservation_addons_recalc_after();
grant usage on schema public to authenticated, anon, service_role;
grant select, insert, update, delete on reservation_checklist_data, reservation_addons, event_addons to authenticated, service_role;
grant select on event_reservations, events, event_packages, reservation_installments to authenticated;`);
const SQL = readFileSync("drizzle/migrations/0147_trip_camp_prep_extra_requests.sql","utf8");
await db.exec(SQL); await db.exec(SQL); // idempotente
await db.exec(`insert into alumnos values ('${A1}','${U1}','Ana','Uno'),('${A2}','${U2}','Beto','Dos'),('${A3}','${U3}','Caro','Tres'); insert into user_roles values ('${ADM}','admin');
insert into events(id,date,end_date) values ('${FULL}','2027-01-18','2027-01-24'),('${MINI}','2027-01-21','2027-01-24'),('${OTRO}','2027-03-01','2027-03-05');
insert into event_packages values ('${PSC}','${FULL}','Cabaña sin comidas',false),('${PPC}','${FULL}','Doble con comidas',true),('${PMS}','${MINI}','Mini sin comidas',false),('${PO}','${OTRO}','Otro',false);
insert into event_reservations(id,event_id,package_id,alumno_id,created_by,cancelled_at,reservation_status) values
('${R1}','${FULL}','${PSC}','${A1}','public_assisted',null,'pendiente_pago'),('${R2}','${FULL}','${PPC}','${A2}','public_assisted',null,'pendiente_pago'),
('${RC}','${FULL}','${PSC}','${A1}','public_assisted',now(),'cancelada'),('${RM}','${MINI}','${PMS}','${A3}','public_assisted',null,'pendiente_pago'),
('${RN}','${FULL}','${PSC}',null,'public_assisted',null,'pendiente_pago'),('${RO}','${OTRO}','${PO}','${A1}','public_assisted',null,'pendiente_pago'),
('${RX}','${FULL}','${PSC}','${A1}','public_assisted',null,'expirada');
insert into trip_assisted_reservations values ('${R1}'),('${R2}'),('${RC}'),('${RM}'),('${RN}'),('${RO}'),('${RX}');
insert into reservation_installments(reservation_id,amount) values ('${R1}',300000),('${R1}',350000),('${R1}',350000);
insert into trip_camp_prep_events(event_id,extra_night_date) values ('${FULL}','2027-01-17'),('${MINI}',null);
insert into event_addons(id,event_id,nombre,categoria,precio,activo,max_por_participante) values
('${XALM}','${FULL}','Almuerzo regular','comida_regular',40000,true,null),('${XCEN}','${FULL}','Cena regular','comida_regular',45000,true,null),
('${XBIE}','${FULL}','Cena de Bienvenida','gastronomia',45000,true,1),('${XMAS}','${FULL}','Masaje 40','servicio',30000,true,1),
('${XMASM}','${MINI}','Masaje 40','servicio',30000,true,1),('${XNOC}','${FULL}','Noche extra','alojamiento',146472,true,1),
('${XSIN}','${FULL}','Sin regla','servicio',1000,true,1),('${XINA}','${FULL}','Inactivo','servicio',1000,false,1),('${XOTR}','${OTRO}','Otro viaje','servicio',1000,true,1),
('${XALMM}','${MINI}','Almuerzo regular','comida_regular',40000,true,null);
insert into trip_camp_extra_rules(addon_id,kind,meal_slot,per_date,fixed_date,stock_key,stock_total) values
('${XALM}','comida','almuerzo',true,null,null,null),('${XCEN}','comida','cena',true,null,null,null),('${XBIE}','comida','cena',false,null,null,null),
('${XMAS}','servicio',null,false,null,'masaje40',2),('${XMASM}','servicio',null,false,null,'masaje40',2),('${XNOC}','noche',null,false,'2027-01-17',null,null),
('${XINA}','servicio',null,false,null,null,null),('${XALMM}','comida','almuerzo',true,null,null,null);`);
let n=0; const ok=(c,m)=>{ if(!c){console.error("FAIL",m);process.exit(1);} n++; console.log("ok",m); };
const fails=async(s,re)=>{ try{ await q(s); console.error("  no falló:",s.slice(0,120)); return false; }catch(e){ if(!re.test(e.message)) console.error("  error inesperado:",e.message); return re.test(e.message); } };
const as=async(uid,role='authenticated')=>db.exec(`reset role; set t.uid='${uid??''}'; set t.role='${role}'; set role ${role};`);
const root=async()=>db.exec(`reset role; set t.uid=''; set t.role='';`);
const get=async(r)=>(await q(`select get_my_trip_camp_prep('${r}') j`))[0].j;
const fin=async(r)=>(await q(`select amount_total::float8 t, balance_due::float8 b, (select count(*)::int from reservation_addons where reservation_id='${r}') a, (select coalesce(sum(amount),0)::float8 from reservation_installments where reservation_id='${r}') i, (select count(*)::int from reservation_installments where reservation_id='${r}') ic from event_reservations where id='${r}'`))[0];
const req=(r,x,qty,price,d)=>`select request_my_trip_camp_extra('${r}','${x}',${qty},${price},${d?`'${d}'`:'null'}) j`;
const DENY=/No autorizado|permission denied/;

// --- acceso externo y aislamiento
await as(null,'anon');
ok(await fails(`select get_my_trip_camp_prep('${R1}')`,DENY),'anónimo no lee la ficha');
ok(await fails(req(R1,XMAS,1,30000),DENY),'anónimo no solicita extras');
ok(await fails(`select admin_list_trip_camp_extras('${FULL}')`,DENY),'anónimo no ve el resumen admin');
ok(await fails(`select * from trip_camp_extra_requests`,/permission denied/),'anónimo no lee la tabla de solicitudes');
ok(await fails(`select _trip_camp_prep_res('${R1}',false)`,/permission denied/),'auxiliares internos no ejecutables');
await as(U2);
ok(await fails(`select get_my_trip_camp_prep('${R1}')`,DENY),'otro titular no lee ficha ajena');
ok(await fails(`select save_my_trip_camp_prep('${R1}','{"jersey":"M"}')`,DENY),'otro titular no guarda ficha ajena');
ok(await fails(req(R1,XMAS,1,30000),DENY),'otro titular no pide extras ajenos');
ok(await fails(`select _trip_camp_extra_remaining('${XMAS}')`,/permission denied/),'cupo interno no ejecutable por alumnos');
await as(U1);
ok(await fails(`select get_my_trip_camp_prep('${RN}')`,DENY),'reserva de invitado sin titular no se abre con sesión ajena');
ok(await fails(`select get_my_trip_camp_prep('${RO}')`,DENY),'reserva propia de otro viaje queda fuera de alcance');
await db.exec(`set t.blocked='${U1}'`);
ok(await fails(`select get_my_trip_camp_prep('${R1}')`,DENY),'alumno con acceso suspendido no entra');
await db.exec(`set t.blocked=''`);

// --- ficha
let j=await get(R1);
ok(j.editable===true && j.extra_night_date==='2027-01-17' && j.event_start==='2027-01-18','titular abre su ficha Full con noche previa informativa');
ok(j.extras.map(x=>x.nombre).join('|')==='Almuerzo regular|Cena de Bienvenida|Cena regular|Masaje 40|Noche extra','solo extras activos, con regla y de su viaje');
j=(await q(`select save_my_trip_camp_prep('${R1}','{"jersey":"M","peloton":"G2","emergencia_telefono":" 11 5555 ","noche_extra_interes":true}') j`))[0].j;
ok(j.prep.jersey==='M' && j.prep.emergencia_telefono==='11 5555','guarda ficha saneada');
ok(await fails(`select save_my_trip_camp_prep('${R1}','{"precio":1}')`,/Campo no permitido/),'rechaza campos no permitidos');
ok(await fails(`select save_my_trip_camp_prep('${RC}','{"jersey":"M"}')`,/cancelada o vencida/),'reserva cancelada no admite cambios');
ok(await fails(`select save_my_trip_camp_prep('${RX}','{"jersey":"M"}')`,/cancelada o vencida/),'reserva expirada no admite cambios');
ok((await get(RC)).editable===false,'cancelada se consulta en solo lectura');
await as(U3);
ok(await fails(`select save_my_trip_camp_prep('${RM}','{"noche_extra_interes":true}')`,/Noche extra no disponible/),'Mini no ofrece noche previa');

// --- escritura directa e IDOR en UPDATE (fila anterior y nueva)
await as(U1);
ok(await fails(`insert into reservation_checklist_data(reservation_id,alumno_id,step_key,data) values ('${R2}','${A1}','camp_prep','{}')`,/circuito validado/),'no inserta ficha directa en reserva ajena');
ok(await fails(`update reservation_checklist_data set data='{"jersey":"XL"}' where reservation_id='${R1}' and step_key='camp_prep'`,/circuito validado/),'no edita su ficha por fuera del circuito');
await root(); await db.exec(`insert into reservation_checklist_data(reservation_id,alumno_id,step_key,data) values ('${RO}','${A1}','otro_paso','{}'),('${R1}','${A1}','otro_paso','{}')`);
await as(U1);
ok(await fails(`update reservation_checklist_data set reservation_id='${R2}' where reservation_id='${RO}' and step_key='otro_paso'`,/circuito validado/),'UPDATE no mueve una fila hacia una reserva ajena del camp');
ok(await fails(`update reservation_checklist_data set reservation_id='${RO}', step_key='x' where reservation_id='${R1}' and step_key='camp_prep'`,/circuito validado/),'UPDATE no saca la ficha del camp cambiando reserva y paso');
ok(await fails(`update reservation_checklist_data set step_key='camp_prep' where reservation_id='${R1}' and step_key='otro_paso'`,/circuito validado|duplicate/),'UPDATE no convierte otro paso en ficha del camp');
ok(await fails(`delete from reservation_checklist_data where reservation_id='${R1}' and step_key='camp_prep'`,/circuito validado/),'no borra la ficha directo');
await db.exec(`update reservation_checklist_data set data='{"a":1}' where reservation_id='${RO}' and step_key='otro_paso'`);
ok(true,'otros viajes y otros pasos siguen funcionando igual');
ok(await fails(`insert into reservation_addons(reservation_id,addon_id,cantidad,precio_unitario) values ('${R1}','${XMAS}',1,1)`,/Preparar mi camp/),'alumno no se carga extras con precio propio');
ok(await fails(`insert into trip_camp_extra_requests(reservation_id,event_id,addon_id,addon_nombre,cantidad,unit_price,currency,requested_by) values ('${R1}','${FULL}','${XMAS}','x',1,1,'ARS','${U1}')`,/permission denied/),'alumno no escribe solicitudes directo');
ok((await q(`select count(*)::int c from trip_camp_extra_requests`))[0].c===0,'alumno no lee solicitudes por tabla (RLS)');

// --- solicitudes, precios, paquete y gastronomía
const f0=await fin(R1);
ok(await fails(req(R1,XMAS,1,1),/precio cambió/),'precio manipulado rechazado');
ok(await fails(req(R1,XSIN,1,1000),/no disponible/),'extra sin regla no se ofrece');
ok(await fails(req(R1,XINA,1,1000),/no disponible/),'extra inactivo no se ofrece');
ok(await fails(req(R1,XMASM,1,30000),/no disponible/),'extra del Mini no se pide desde una reserva Full');
ok(await fails(req(R1,XOTR,1,1000),/no disponible/),'extra de otro viaje no se pide');
ok(await fails(req(R1,XMAS,2,30000),/Cantidad inválida/),'respeta máximo por persona');
j=(await q(req(R1,XMAS,1,30000)))[0].j; ok(j.requests.length===1 && j.requests[0].status==='solicitada' && j.requests[0].unit_price===30000,'solicitud con precio registrado');
j=(await q(req(R1,XMAS,1,30000)))[0].j; ok(j.requests.length===1,'reintento no duplica la solicitud');
ok(await fails(req(R1,XALM,1,40000),/Elegí la fecha/),'almuerzo exige fecha');
ok(await fails(req(R1,XALM,1,40000,'2027-01-17'),/fuera de tu camp/),'fecha fuera del camp rechazada');
ok(await fails(req(R1,XALM,2,40000,'2027-01-19'),/Cantidad inválida/),'una comida por fecha');
await q(req(R1,XALM,1,40000,'2027-01-19')); await q(req(R1,XALM,1,40000,'2027-01-19')); await q(req(R1,XALM,1,40000,'2027-01-20'));
j=(await q(req(R1,XCEN,1,45000,'2027-01-19')))[0].j;
ok(j.requests.filter(x=>x.meal_slot==='almuerzo').length===2 && j.requests.filter(x=>x.meal_slot==='cena').length===1,'almuerzos por fecha sin duplicar; cena del mismo día permitida');
ok(await fails(req(R1,XMAS,1,30000,'2027-01-19'),/no admite elegir fecha/),'servicio sin fecha no acepta fecha');
j=(await q(req(R1,XNOC,1,146472)))[0].j; ok(j.requests.find(x=>x.addon_id===XNOC).service_date==='2027-01-17','noche previa queda con su fecha fija, a confirmar');
j=(await q(req(R1,XBIE,1,45000)))[0].j; ok(j.requests.find(x=>x.addon_id===XBIE).service_date===null,'cena de bienvenida queda sin fecha hasta que administración la defina');
const f1=await fin(R1);
ok(f1.t===f0.t && f1.b===f0.b && f1.a===0 && f1.i===f0.i,'solicitar no cambia total, saldo, cuotas ni extras contratados');
await as(U2);
j=await get(R2); ok(j.extras.filter(x=>x.kind==='comida').every(x=>x.state==='incluido'),'paquete con comidas: almuerzos y cenas figuran incluidos');
ok(await fails(req(R2,XCEN,1,45000,'2027-01-19'),/incluido en tu paquete/),'paquete con comidas no pide cena extra');
// --- cupo compartido Full/Mini
ok((await q(req(R2,XMAS,1,30000)))[0].j.requests.length===1,'segundo masaje toma el último cupo compartido');
await as(U3);
ok((await get(RM)).extras.find(x=>x.id===XMASM).state==='agotado','Mini ve agotado el cupo compartido con Full');
ok(await fails(req(RM,XMASM,1,30000),/Sin cupo/),'Mini no supera el cupo compartido');
// --- retiro
await as(U2);
const r2req=(await get(R2)).requests[0].id;
await as(U1);
ok(await fails(`select withdraw_my_trip_camp_extra('${R1}','${r2req}')`,/Pedido no disponible/),'no retira un pedido ajeno usando su propia reserva');
ok(await fails(`select withdraw_my_trip_camp_extra('${R2}','${r2req}')`,DENY),'no retira un pedido en reserva ajena');
await as(U2);
await q(`select withdraw_my_trip_camp_extra('${R2}','${r2req}')`); j=(await q(`select withdraw_my_trip_camp_extra('${R2}','${r2req}') j`))[0].j;
ok(j.requests.length===0,'titular retira su pedido; repetir no falla');
await as(U3); ok((await q(req(RM,XMASM,1,30000)))[0].j.requests.length===1,'el cupo liberado vuelve a estar disponible');

// --- administración
await as(U1);
ok(await fails(`select admin_list_trip_camp_extras('${FULL}')`,DENY),'alumno no ve el resumen admin');
const ids=Object.fromEntries((await get(R1)).requests.map(x=>[x.addon_id+(x.service_date??''),x.id]));
ok(await fails(`select admin_decide_trip_camp_extra('${ids[XMAS]}','confirmar')`,DENY),'alumno no confirma pedidos');
ok(await fails(`select admin_charge_trip_camp_extra('${ids[XMAS]}')`,DENY),'alumno no genera cargos');
await as(ADM);
let L=(await q(`select admin_list_trip_camp_extras('${FULL}') j`))[0].j;
const p1=L.participants.find(p=>p.reservation_id===R1);
ok(L.financial_enabled===false && L.participants.length===5 && p1.nombre==='Ana Uno' && p1.requests.length===6 && p1.prep.jersey==='M','resumen admin por participante con ficha y pedidos');
ok(L.participants.every(p=>p.reservation_id!==RM && p.reservation_id!==RO),'resumen admin no mezcla Mini ni otros viajes');
ok(await fails(`select admin_list_trip_camp_extras('${OTRO}')`,/no usa la preparación/),'viaje fuera de alcance no tiene resumen');
ok((await get(R1)).editable===false,'admin lee la ficha sin poder editarla');
ok(await fails(`select save_my_trip_camp_prep('${R1}','{"jersey":"S"}')`,DENY),'admin no escribe la ficha del alumno');
ok(await fails(`update reservation_checklist_data set data='{}' where reservation_id='${R1}' and step_key='camp_prep'`,/circuito validado/),'admin no edita la ficha por tabla');
ok(await fails(`insert into reservation_addons(reservation_id,addon_id,cantidad,precio_unitario) values ('${R1}','${XMAS}',1,30000)`,/Preparar mi camp/),'admin no carga extras por fuera de las solicitudes');
ok(await fails(`select admin_decide_trip_camp_extra('${ids[XMAS]}','rechazar','')`,/motivo/),'rechazo exige motivo');
ok(await fails(`select admin_decide_trip_camp_extra('${ids[XBIE]}','confirmar')`,/Indicá la fecha/),'cena especial exige fecha para confirmarse');
ok(await fails(`select admin_decide_trip_camp_extra('${ids[XBIE]}','confirmar',null,'2027-01-19')`,/no se duplica/),'cena especial no se confirma el día de una cena regular ya pedida');
let d=(await q(`select admin_decide_trip_camp_extra('${ids[XBIE]}','confirmar',null,'2027-01-18') j`))[0].j;
ok(d.status==='confirmada' && d.service_date==='2027-01-18','cena de bienvenida confirmada con su fecha');
await as(U1);
ok(await fails(req(R1,XCEN,1,45000,'2027-01-18'),/no se duplica/),'cena regular no se suma a la bienvenida de esa fecha');
ok(await fails(`select withdraw_my_trip_camp_extra('${R1}','${ids[XBIE]}')`,/ya resolvió/),'titular no retira un pedido ya confirmado');
await as(ADM);
d=(await q(`select admin_decide_trip_camp_extra('${ids[XMAS]}','confirmar') j`))[0].j; await q(`select admin_decide_trip_camp_extra('${ids[XMAS]}','confirmar')`);
ok(d.status==='confirmada' && (await q(`select count(*)::int c from trip_camp_extra_request_log where request_id='${ids[XMAS]}' and action='confirmar'`))[0].c===1,'confirmar es idempotente y deja un solo registro');
d=(await q(`select admin_decide_trip_camp_extra('${ids[XNOC+'2027-01-17']}','rechazar','Hotel sin disponibilidad el 17/01') j`))[0].j;
ok(d.status==='rechazada' && d.decided_by===ADM,'rechazo auditado con motivo y responsable');
const f2=await fin(R1);
ok(f2.t===f0.t && f2.b===f0.b && f2.a===0,'confirmar o rechazar disponibilidad no genera cargo');
// precio cambiado después del pedido
await root(); await db.exec(`update event_addons set precio=50000 where id='${XALM}'`); await as(ADM);
ok(await fails(`select admin_decide_trip_camp_extra('${ids[XALM+'2027-01-19']}','confirmar')`,/precio registrado/),'no confirma si el precio vigente ya no es el registrado');
await root(); await db.exec(`update event_addons set precio=40000 where id='${XALM}'`); await as(ADM);
await q(`select admin_decide_trip_camp_extra('${ids[XALM+'2027-01-19']}','confirmar')`); await q(`select admin_decide_trip_camp_extra('${ids[XALM+'2027-01-20']}','confirmar')`);

// --- confirmación financiera: deshabilitada por defecto; idempotente cuando se habilita en fixture
ok(await fails(`select admin_charge_trip_camp_extra('${ids[XMAS]}')`,/deshabilitada/),'confirmación financiera deshabilitada por defecto');
ok((await fin(R1)).a===0,'con la confirmación financiera deshabilitada no hay extras contratados');
await root(); await db.exec(`update trip_camp_prep_events set financial_confirmation_enabled=true where event_id='${FULL}'`); await as(ADM);
ok(await fails(`select admin_charge_trip_camp_extra('${ids[XCEN+'2027-01-19']}')`,/Primero confirmá/),'no carga un pedido sin confirmar');
ok(await fails(`select admin_charge_trip_camp_extra('${ids[XNOC+'2027-01-17']}')`,/Primero confirmá/),'no carga un pedido rechazado');
await q(`select admin_charge_trip_camp_extra('${ids[XMAS]}')`); await q(`select admin_charge_trip_camp_extra('${ids[XMAS]}')`);
let f3=await fin(R1);
ok(f3.t===f0.t+30000 && f3.b===f0.b+30000 && f3.a===1,'cargo explícito suma una sola vez aunque se repita');
await q(`select admin_charge_trip_camp_extra('${ids[XALM+'2027-01-19']}')`); await q(`select admin_charge_trip_camp_extra('${ids[XALM+'2027-01-20']}')`); await q(`select admin_charge_trip_camp_extra('${ids[XALM+'2027-01-20']}')`);
f3=await fin(R1);
ok(f3.t===f0.t+30000+80000 && f3.a===2 && (await q(`select cantidad c from reservation_addons where reservation_id='${R1}' and addon_id='${XALM}'`))[0].c===2,'dos almuerzos de fechas distintas: un renglón, cantidad 2, sin duplicar');
ok(f3.i===f0.i && f3.ic===f0.ic,'las cuotas del contrato quedan intactas');
ok(await fails(`select admin_decide_trip_camp_extra('${ids[XMAS]}','rechazar','ya no lo quiere')`,/ya no se puede rechazar/),'un pedido cargado no se rechaza por esta vía');
ok(await fails(`delete from reservation_addons where reservation_id='${R1}'`,/Preparar mi camp/),'el extra cargado no se borra directo');
// cancelada: sin confirmación ni cargo, y libera cupo
await root(); await db.exec(`update event_reservations set cancelled_at=now(), reservation_status='cancelada' where id='${RM}'`); await as(ADM);
const mreq=(await q(`select id from trip_camp_extra_requests where reservation_id='${RM}'`))[0].id;
ok(await fails(`select admin_decide_trip_camp_extra('${mreq}','confirmar')`,/cancelada o vencida/),'no confirma pedidos de una reserva cancelada');
await root(); ok((await q(`select _trip_camp_extra_remaining('${XMAS}') r`))[0].r===1,'la cancelación libera el cupo compartido');
// guardas de catálogo y alcance
await as(ADM);
ok(await fails(`update event_addons set precio=0 where id='${XMAS}'`,/precio de venta mayor a cero/),'extra activo del camp no queda sin precio');
await db.exec(`update event_addons set precio=0 where id='${XOTR}'`); ok(true,'otros viajes no reciben la guarda de activación');
await db.exec(`insert into reservation_addons(reservation_id,addon_id,cantidad,precio_unitario) values ('${RO}','${XOTR}',1,10)`); ok(true,'otros viajes conservan su gestión de extras');
// servicio interno
await as(null,'service_role'); await db.exec(`update reservation_checklist_data set completed=true where reservation_id='${R1}' and step_key='camp_prep'`); ok(true,'proceso interno con clave de servicio conserva acceso');
await root();
ok((await q(`select count(*)::int c from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like '%trip_camp%' and p.prosecdef and not coalesce(p.proconfig::text,'') like '%search_path=public%'`))[0].c===0,'toda función con privilegios fija search_path');
ok((await q(`select count(*)::int c from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like '%trip_camp%' and has_function_privilege('anon',p.oid,'execute')`))[0].c===0,'ninguna función es ejecutable por anónimos');
console.log(`\n${n} verificaciones OK`);
