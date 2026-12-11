"""Opción B: las reservas de Full/Mini NO caducan (como octubre); las cuotas sí vencen y quedan como deuda.
Solo backend AISLADO del borrador. Uso: python3 tests/trip-native-flow/no_expiry.py"""
import json, os, secrets, subprocess, sys, urllib.request, uuid
URL=os.environ.get("DRAFT_BACKEND_URL","http://127.0.0.1:8001"); KEY=os.environ["SUPABASE_PUBLISHABLE_KEY"]; SRK=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
assert "127.0.0.1" in URL or "localhost" in URL, "solo backend local del borrador"
FULL,MINI="408a8eb8-fb62-4a50-ad6d-040bd5716797","5380df24-6bbf-4d25-81cd-a1ab2b41bd94"; POOL="07180718-2027-4027-8027-000000000039"
IND,CAB="4f36e4ea-0684-4112-af4b-c64fb2cfd821","2d4ac361-9f03-4504-8811-87c7c326ac5a"
ok=0; fails=[]
def check(name,cond,extra=""):
    global ok
    if cond: ok+=1; print("  ok  ",name)
    else: fails.append(name); print("  FAIL",name,extra)
def http(path,body=None,token=None,method=None,key=KEY,headers=None):
    h={"apikey":key,"Authorization":"Bearer "+(token or key),"Content-Type":"application/json"}; h.update(headers or {})
    req=urllib.request.Request(URL+path,data=None if body is None else json.dumps(body).encode(),headers=h,method=method or ("POST" if body is not None else "GET"))
    try:
        with urllib.request.urlopen(req) as r: t=r.read().decode(); return r.status,(json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        t=e.read().decode()
        try: return e.code,json.loads(t)
        except Exception: return e.code,t
def rpc(fn,args,token=None,key=KEY): return http("/rest/v1/rpc/"+fn,args,token,key=key)
def sql(q):
    r=subprocess.run(["psql","-AtX","-v","ON_ERROR_STOP=1","-c",q],capture_output=True,text=True); return r.stdout.strip() if r.returncode==0 else "ERR "+r.stderr.strip()
admin=http("/auth/v1/token?grant_type=password",{"email":"demo@example.com","password":"demo-borrador-2027"})[1]["access_token"]
terms=rpc("get_trip_assisted_offer",{"p_event_id":MINI,"p_package_id":IND})[1]["terms"]["version"]
tag=secrets.token_hex(3)
def book(name,event=MINI,pkg=IND):
    bid=str(uuid.uuid4()); e=f"{name}-{tag}@example.com"
    s,d=rpc("submit_trip_assisted_booking",{"p_booking_id":bid,"p_secret":secrets.token_hex(32),"p_event_id":event,"p_package_id":pkg,"p_attendees":[{"firstName":name,"lastName":"Prueba","email":e}],"p_email":e,"p_phone":"1100000000","p_terms_version":terms,"p_accept":True})
    return bid,s,d
flag=lambda on,why: rpc("admin_set_trip_native_flow",{"p_pool_id":POOL,"p_enabled":on,"p_note":why},admin)
cap=lambda: rpc("get_trip_request_capacity",{"p_event_id":MINI,"p_package_id":IND},key=SRK,token=SRK)[1]["remaining"]
active=lambda b: sql(f"select count(*) from event_reservations r join trip_assisted_reservations l on l.reservation_id=r.id where l.booking_id='{b}' and r.cancelled_at is null and r.reservation_status not in ('cancelada','rechazada')")=="1"
exp=lambda b: sql(f"select expires_at from trip_assisted_bookings where id='{b}'")
hist=lambda b,a: int(sql(f"select count(*) from trip_assisted_history where booking_id='{b}' and action='{a}'"))
money=lambda b: sql(f"select r.amount_total,r.amount_paid,r.balance_due,(select count(*) from reservation_payments p where p.reservation_id=r.id),(select jsonb_agg(jsonb_build_array(i.amount,i.paid_amount,i.status) order by i.installment_number) from reservation_installments i where i.reservation_id=r.id) from event_reservations r join trip_assisted_reservations l on l.reservation_id=r.id where l.booking_id='{b}'")
import datetime
ago=lambda **k:(datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(**k)).isoformat()
# Simulación del paso del tiempo: solo en el backend aislado, con la llave de servicio local.
srv=lambda table,flt,body: http(f"/rest/v1/{table}?{flt}",body,SRK,"PATCH",key=SRK,headers={"Prefer":"return=representation"})
def age(b,h,only_created=False):
    s,d=srv("trip_assisted_bookings","id=eq."+b,{"created_at":ago(hours=h+48),"accepted_at":ago(hours=h+48)} if only_created else {"expires_at":ago(hours=h),"created_at":ago(hours=h+48),"accepted_at":ago(hours=h+48)})
    assert s==200 and d, (s,d)
if sql(f"select native_flow_enabled from trip_capacity_pools where id='{POOL}'")=="t": flag(False,"Limpieza previa a la prueba")
for old in sql(f"select distinct b.id from trip_assisted_bookings b join trip_assisted_reservations l on l.booking_id=b.id join event_reservations r on r.id=l.reservation_id where b.pool_id='{POOL}' and r.cancelled_at is null").split():
    rpc("admin_cancel_trip_assisted_booking",{"p_booking_id":old,"p_note":"Limpieza previa a la prueba"},admin)

print("A) Control: con el circuito apagado la caducidad de 48 h existe (régimen actual)")
c0,s,d=book("control"); check("reserva de control",s==200,str(d)[:200])
check("nace con vigencia de 48 h",not exp(c0).startswith("inf"))
age(c0,1); x,s,d=book("entra0"); check("entra otra reserva",s==200,str(d)[:200])
check("régimen actual: la vencida se cancela al entrar otra reserva",not active(c0) and hist(c0,"vigencia_vencida")==1)

print("B) Prórroga transitoria con el circuito apagado (mecanismo vigente hoy)")
t1,s,d=book("transit"); m0=money(t1); cap0=cap(); e0=exp(t1)
s,d=rpc("admin_validate_trip_assisted_booking",{"p_booking_id":t1,"p_note":"Prórroga transitoria: se mantiene la plaza hasta habilitar el circuito sin vencimiento"},admin); check("prórroga aceptada",s==200,str(d)[:200])
check("vigencia extendida 48 h desde ahora",sql(f"select expires_at>'{e0}'::timestamptz and expires_at>now()+interval '47 hours' from trip_assisted_bookings where id='{t1}'")=="t")
check("queda auditada con autor y motivo",sql(f"select count(*) from trip_assisted_history where booking_id='{t1}' and action='validacion_administrativa' and actor is not null and details->>'note' like 'Prórroga%'")=="1")
check("no cambia importes, pagos ni cuotas",money(t1)==m0)
check("no cambia el cupo",cap()==cap0)
s,d=rpc("admin_validate_trip_assisted_booking",{"p_booking_id":c0,"p_note":"Intento sobre cancelada"},admin); check("no reactiva una cancelada",s>=400 and not active(c0),str(d)[:200])
s,d=rpc("admin_validate_trip_assisted_booking",{"p_booking_id":t1,"p_note":"Prórroga"},http("/auth/v1/token?grant_type=password",{"email":"alumna-demo@example.com","password":"demo-borrador-2027"})[1]["access_token"]); check("solo administración",s>=400)

print("C) Reservas activas previas al encender el circuito")
p1,s,d=book("previa1"); p2,s,d=book("previa2",FULL,CAB); age(p1,1)
check("previa 1 ya pasó sus 48 h y sigue activa (nadie reservó después)",active(p1) and sql(f"select expires_at<now() from trip_assisted_bookings where id='{p1}'")=="t")
capA=cap(); mA=(money(p1),money(p2),money(t1))
s,d=flag(True,"Prueba: reservas sin vencimiento como octubre"); check("encendido",s==200 and d["changed"],str(d)[:200])
check("activas previas quedan sin vencimiento (incluida la ya vencida)",all(exp(b).startswith("inf") for b in (p1,p2,t1,x)))
check("la cancelada sigue cancelada y con su fecha",not active(c0) and not exp(c0).startswith("inf"))
check("encender no cambia importes, pagos ni cuotas",(money(p1),money(p2),money(t1))==mA)
check("encender no cambia el cupo",cap()==capA)

print("D) Reservas nuevas y paso del tiempo")
n1,s,d=book("nueva1"); check("reserva nueva",s==200,str(d)[:200]); check("nace sin vencimiento",exp(n1).startswith("inf"))
[age(b,24*30,True) for b in (n1,p1,p2)]
check("ninguna activa tiene fecha de caducidad alcanzable",sql(f"select count(*) from trip_assisted_bookings b where b.pool_id='{POOL}' and b.expires_at<now()+interval '50 years' and exists(select 1 from trip_assisted_reservations l join event_reservations r on r.id=l.reservation_id where l.booking_id=b.id and r.cancelled_at is null)")=="0")
capB=cap(); n2,s,d=book("nueva2"); check("entra otra reserva 30 días después",s==200,str(d)[:200])
check("al entrar otra reserva, nuevas y previas siguen activas",all(active(b) for b in (p1,p2,t1,x,n1,n2)))
check("ninguna cancelación automática registrada",sum(hist(b,"vigencia_vencida") for b in (p1,p2,t1,x,n1,n2))==0)
check("cada reserva conserva su plaza (el cupo solo baja por la nueva)",cap()==capB-1,f"{capB}->{cap()}")

print("E) Cuotas vencidas: quedan como deuda, no cancelan")
rid=sql(f"select reservation_id from trip_assisted_reservations where booking_id='{n1}'"); bal=sql(f"select balance_due from event_reservations where id='{rid}'")
r=srv("reservation_installments",f"reservation_id=eq.{rid}&installment_number=eq.1",{"due_date":ago(days=10)[:10]})
check("la cuota queda vencida",sql(f"select count(*) from reservation_installments where reservation_id='{rid}' and due_date<current_date and coalesce(paid_amount,0)=0 and status<>'pagada'")=="1",r)
n3,s,d=book("nueva3"); check("entra otra reserva con una cuota vencida en el grupo",s==200,str(d)[:200])
check("la reserva con cuota vencida sigue activa y con su plaza",active(n1))
check("la deuda se mantiene íntegra",sql(f"select balance_due from event_reservations where id='{rid}'")==bal and float(bal)>0)

print("F) Cancelación manual y canceladas")
capC=cap(); s,d=rpc("admin_cancel_trip_assisted_booking",{"p_booking_id":n2,"p_note":"Prueba: cancelación manual"},admin); check("cancelación manual",s==200 and not active(n2),str(d)[:200])
check("la cancelación manual libera el cupo",cap()==capC+1,f"{capC}->{cap()}")
r2=sql(f"select reservation_id from trip_assisted_reservations where booking_id='{n2}'")
s,d=http("/rest/v1/event_reservations?id=eq."+r2,{"reservation_status":"pendiente_pago","estado":"pendiente_pago","cancelled_at":None},admin,"PATCH"); check("una cancelada no se reactiva a mano",s>=400 and not active(n2),str(d)[:200])
flag(False,"Prueba: apagar y encender"); flag(True,"Prueba: apagar y encender")
check("apagar y encender no reactiva canceladas",not active(n2) and not active(c0))
check("apagar y encender no cancela activas",all(active(b) for b in (p1,p2,t1,x,n1,n3)))
check("y vuelven a quedar sin vencimiento",all(exp(b).startswith("inf") for b in (p1,p2,t1,x,n1,n3)))
s,d=rpc("_trip_assisted_reopen_expired",{"p_booking_id":n2},admin); check("la reapertura no está disponible sin autorización individual",s>=400,str(d)[:200])

print(f"\n{ok} verificaciones correctas, {len(fails)} fallidas"); [print(" -",f) for f in fails]; sys.exit(1 if fails else 0)
