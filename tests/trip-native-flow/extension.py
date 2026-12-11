"""Prueba del script de prórroga transitoria sobre COPIAS temporales del borrador aislado (no toca nada real).
Sustituye las 3 reservas reales por 2 activas y 1 cancelada de ejemplo. Uso: python3 tests/trip-native-flow/extension.py"""
import subprocess, sys, re
def psql(q):
    r=subprocess.run(["psql","-AtX","-v","ON_ERROR_STOP=1"],input=q,capture_output=True,text=True); assert r.returncode==0, r.stderr; return r.stdout.strip().splitlines()
ok=0; fails=[]
def check(name,cond,extra=""):
    global ok
    if cond: ok+=1; print("  ok  ",name)
    else: fails.append(name); print("  FAIL",name,extra)
act=psql("select distinct b.id from trip_assisted_bookings b join trip_assisted_reservations l on l.booking_id=b.id join event_reservations r on r.id=l.reservation_id where r.cancelled_at is null limit 2")
can=psql("select b.id from trip_assisted_bookings b where not exists(select 1 from trip_assisted_reservations l join event_reservations r on r.id=l.reservation_id where l.booking_id=b.id and r.cancelled_at is null) limit 1")
assert len(act)==2 and len(can)==1, "faltan reservas de ejemplo: correr antes no_expiry.py"
s=open("sql/pending/trip_assisted_extension_20261211.sql").read(); real=re.findall(r"'([0-9a-f-]{36})'",s); assert len(real)==3
for a,b in zip(real,act+can): s=s.replace(a,b)
s=s.replace("public.trip_assisted_bookings","pg_temp.trip_assisted_bookings").replace("public.trip_assisted_history","pg_temp.trip_assisted_history")
ids="','".join(act+can)
state=f"select md5(string_agg(b.id::text||b.expires_at::text,',' order by b.id)) from pg_temp.trip_assisted_bookings b where b.id not in ('{ids}');"
q=f"""create temp table trip_assisted_bookings as select * from public.trip_assisted_bookings; create temp table trip_assisted_history as select * from public.trip_assisted_history;
update pg_temp.trip_assisted_bookings set expires_at=now()+interval '10 hours' where id in ('{ids}');
select count(*) from pg_temp.trip_assisted_history; {state}
{s}
select count(*) from pg_temp.trip_assisted_bookings where id in ('{act[0]}','{act[1]}') and expires_at=timestamptz '2026-12-31 23:59:00-03';
select count(*) from pg_temp.trip_assisted_bookings where id='{can[0]}' and expires_at<now()+interval '11 hours';
select count(*) from pg_temp.trip_assisted_history; {state}
select count(*) from pg_temp.trip_assisted_history h where h.action='prorroga_administrativa' and h.booking_id in ('{act[0]}','{act[1]}') and (h.details->>'previous_expires_at')::timestamptz<now()+interval '11 hours' and h.details->>'new_expires_at' is not null and h.details->>'authority'<>'';
{s}
select count(*) from pg_temp.trip_assisted_history;
select (select md5(string_agg(r.id::text||r.reservation_status||r.amount_paid::text||r.balance_due::text||coalesce(r.cancelled_at::text,''),',' order by r.id)) from event_reservations r);"""
before_res=psql("select md5(string_agg(r.id::text||r.reservation_status||r.amount_paid::text||r.balance_due::text||coalesce(r.cancelled_at::text,''),',' order by r.id)) from event_reservations r")[0]
o=[x for x in psql(q) if not x.startswith(("CREATE","SELECT","UPDATE","INSERT"))]
h0,others0,ext,canc,h1,others1,audit,h2,res=o
check("las dos activas quedan prorrogadas al 31/12 23:59",ext=="2",ext)
check("la cancelada queda afuera: no se prorroga ni se reactiva",canc=="1")
check("una constancia por reserva prorrogada, con fecha anterior, nueva y autorización",audit=="2" and int(h1)==int(h0)+2,f"{h0}->{h1} {audit}")
check("ninguna otra reserva cambia",others0==others1)
check("repetirlo no hace nada",h2==h1)
check("reservas, pagos, saldos y canceladas sin cambios",res==before_res)
print(f"\n{ok} verificaciones correctas, {len(fails)} fallidas"); sys.exit(1 if fails else 0)
