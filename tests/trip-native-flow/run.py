"""Opción B (San Luis enero): prueba de punta a punta contra el backend AISLADO del borrador.
Crea reservas por el circuito real (alta asistida con cupo), activa el modo nativo y verifica
conciliación, doble ejecución, reversa, pagos nativos, extras y guardas. No toca la app real.
Uso: python3 tests/trip-native-flow/run.py   (requiere db/seed.sql aplicado)"""
import json, os, secrets, subprocess, sys, urllib.request, uuid
URL=os.environ.get("DRAFT_BACKEND_URL","http://127.0.0.1:8001"); KEY=os.environ["SUPABASE_PUBLISHABLE_KEY"]; SRK=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
assert "127.0.0.1" in URL or "localhost" in URL, "solo backend local del borrador"
FULL,MINI="408a8eb8-fb62-4a50-ad6d-040bd5716797","5380df24-6bbf-4d25-81cd-a1ab2b41bd94"
POOL="07180718-2027-4027-8027-000000000039"; OCT="67b4e85d-b00b-4b74-9644-99458d948c65"
PK={"full_doble":"f6f4bc69-e7cb-42b6-9d6e-063104bf215a","mini_ind":"4f36e4ea-0684-4112-af4b-c64fb2cfd821","full_cab":"2d4ac361-9f03-4504-8811-87c7c326ac5a","mini_doble":"4f79eb11-a90b-4deb-9786-eadf8474bc8c"}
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
def login(email): return http("/auth/v1/token?grant_type=password",{"email":email,"password":"demo-borrador-2027"})[1]["access_token"]
def rpc(fn,args,token=None,key=KEY): return http("/rest/v1/rpc/"+fn,args,token,key=key)
def sql(q): return subprocess.run(["psql","-AtX","-c",q],capture_output=True,text=True).stdout.strip()
def snap():
    return sql(f"""select jsonb_build_object('res',(select jsonb_agg(jsonb_build_array(r.id,r.reservation_status,r.amount_total,r.amount_paid,r.balance_due,r.package_id,r.payment_plan_id,md5(r.terminos_snapshot::text),r.alumno_id,r.external_participant_id) order by r.id) from event_reservations r where r.event_id in ('{FULL}','{MINI}')),
      'inst',(select jsonb_agg(jsonb_build_array(i.id,i.amount,i.due_date,i.paid_amount,i.status) order by i.id) from reservation_installments i join event_reservations r on r.id=i.reservation_id where r.event_id in ('{FULL}','{MINI}')),
      'pay',(select jsonb_agg(jsonb_build_array(p.id,p.amount,p.status,p.reservation_id) order by p.id) from reservation_payments p join event_reservations r on r.id=p.reservation_id where r.event_id in ('{FULL}','{MINI}')),
      'fact',(select count(*) from facturacion_cola))""")
admin=login("demo@example.com"); alumna=login("alumna-demo@example.com")
terms=rpc("get_trip_assisted_offer",{"p_event_id":FULL,"p_package_id":PK["full_doble"]})[1]["terms"]["version"]
def book(event,pkg,people,email,token=None):
    bid=str(uuid.uuid4())
    s,d=rpc("submit_trip_assisted_booking",{"p_booking_id":bid,"p_secret":secrets.token_hex(32),"p_event_id":event,"p_package_id":pkg,"p_attendees":people,"p_email":email,"p_phone":"1100000000","p_terms_version":terms,"p_accept":True},token)
    return bid,s,d
P=lambda f,l,e:{"firstName":f,"lastName":l,"email":e}
tag=secrets.token_hex(3)
# Datos limpios: apaga el circuito y cancela (con motivo, sin borrar) las reservas activas de ejemplo de corridas anteriores.
if "--keep" not in sys.argv:
    if sql(f"select native_flow_enabled from trip_capacity_pools where id='{POOL}'")=="t": rpc("admin_set_trip_native_flow",{"p_pool_id":POOL,"p_enabled":False,"p_note":"Limpieza previa a la prueba"},admin)
    for old in sql(f"select distinct b.id from trip_assisted_bookings b join trip_assisted_reservations l on l.booking_id=b.id join event_reservations r on r.id=l.reservation_id where b.pool_id='{POOL}' and r.cancelled_at is null").split():
        rpc("admin_cancel_trip_assisted_booking",{"p_booking_id":old,"p_note":"Limpieza previa a la prueba"},admin)
print("1) Reservas de prueba por el circuito actual (modo nativo apagado)")
check("modo nativo apagado al inicio",sql(f"select native_flow_enabled from trip_capacity_pools where id='{POOL}'")=="f")
cap0=rpc("get_trip_request_capacity",{"p_event_id":FULL,"p_package_id":PK["full_doble"]},key=SRK,token=SRK)[1]["remaining"]
bA,s,d=book(FULL,PK["full_doble"],[P("Alumna","Demo","alumna-demo@example.com")],"alumna-demo@example.com",alumna) if not sql(f"select 1 from event_reservations where alumno_id='00000000-0000-4000-8000-0000000000b2' and cancelled_at is null limit 1") else (sql("select l.booking_id from trip_assisted_reservations l join event_reservations r on r.id=l.reservation_id where r.alumno_id='00000000-0000-4000-8000-0000000000b2' and r.cancelled_at is null limit 1"),200,None)
check("alumna con ficha reserva Full doble",s==200,str(d)[:200])
bB,s,d=book(MINI,PK["mini_ind"],[P("Externo","Prueba",f"externo-{tag}@example.com")],f"externo-{tag}@example.com"); check("externo reserva Mini individual",s==200,str(d)[:200])
bC,s,d=book(FULL,PK["full_cab"],[P("Baja","Prueba",f"baja-{tag}@example.com")],f"baja-{tag}@example.com"); check("externo reserva Full cabaña",s==200,str(d)[:200])
s,d=rpc("admin_cancel_trip_assisted_booking",{"p_booking_id":bC,"p_note":"Fixture: reserva cancelada"},admin); check("cancelación administrativa",s==200,str(d)[:200])
rA=sql(f"select reservation_id from trip_assisted_reservations where booking_id='{bA}'"); rB=sql(f"select reservation_id from trip_assisted_reservations where booking_id='{bB}'"); rC=sql(f"select reservation_id from trip_assisted_reservations where booking_id='{bC}'")
if sql(f"select amount_paid from event_reservations where id='{rA}'") in ("0","0.00"):
    s,d=rpc("admin_validate_trip_assisted_booking",{"p_booking_id":bA,"p_note":"Fixture: validación previa"},admin); check("validación (régimen anterior)",s==200,str(d)[:200])
    s,d=rpc("admin_register_trip_assisted_payment",{"p_booking_id":bA,"p_receipt_id":str(uuid.uuid4()),"p_amount":585000,"p_reference":f"fixture-{tag}","p_method":"transferencia","p_date":sql("select (now() at time zone 'America/Argentina/Buenos_Aires')::date"),"p_note":"Fixture: seña acreditada"},admin); check("seña acreditada en régimen anterior (pago parcial)",s==200,str(d)[:300])
check("cupo descuenta reservas activas",rpc("get_trip_request_capacity",{"p_event_id":FULL,"p_package_id":PK["full_doble"]},key=SRK,token=SRK)[1]["remaining"]<=cap0)
print("2) Con el modo apagado el circuito nativo sigue cerrado")
s,d=http("/rest/v1/reservation_payments",{"reservation_id":rB,"amount":1000,"currency":"ARS","status":"informado","payment_method":"transferencia"},admin); check("pago nativo rechazado con modo apagado",s>=400)
oct_before=sql(f"select md5(row_to_json(e)::text) from events e where id='{OCT}'")
before=snap()
print("3) Activación, doble ejecución y conciliación")
s,d=rpc("admin_set_trip_native_flow",{"p_pool_id":POOL,"p_enabled":True,"p_note":"x"},admin); check("exige motivo",s>=400)
s,d=rpc("admin_set_trip_native_flow",{"p_pool_id":POOL,"p_enabled":True,"p_note":"Prueba opción B"},alumna); check("solo administración activa",s>=400)
s,d=rpc("admin_set_trip_native_flow",{"p_pool_id":POOL,"p_enabled":True,"p_note":"Prueba opción B"},admin); check("activación",s==200 and d["changed"],str(d)[:300]); t1=d
s,d=rpc("admin_set_trip_native_flow",{"p_pool_id":POOL,"p_enabled":True,"p_note":"Prueba opción B"},admin); check("segunda ejecución no cambia nada",s==200 and not d["changed"] and d["bookings_touched"]==0,str(d)[:300])
check("conciliación idéntica: IDs, importes, cuotas, pagos, facturas, condiciones",snap()==before)
check("totales antes = después",t1["before"]=={k:t1["after"].get(k) for k in t1["before"]} or all(t1["before"][k]==t1["after"][k] for k in t1["after"]),str(t1))
check("sin vencimiento en reservas activas",sql(f"select bool_and(expires_at='infinity') from trip_assisted_bookings where id in ('{bA}','{bB}')")=="t")
check("la cancelada no se toca",sql(f"select expires_at<>'infinity' from trip_assisted_bookings where id='{bC}'")=="t")
check("no se llenó validación administrativa",sql(f"select validated_at is null and validated_by is null from trip_assisted_bookings where id='{bB}'")=="t")
print("4) Circuito nativo con el modo activo")
tokB=sql(f"select x.access_token from event_external_participants x join event_reservations r on r.external_participant_id=x.id where r.id='{rB}'")
s,d=rpc("get_guest_reservation_by_token",{"_token":tokB}); check("externo accede con su enlace privado y ve solo su reserva",s==200 and d and [x["id"] for x in d["reservations"]]==[rB],str(d)[:200])
s,d=rpc("get_guest_reservation_by_token",{"_token":"x"*40}); check("enlace inválido no expone datos",not d or s>=400,str(d)[:200])
s,d=http("/rest/v1/event_reservations?id=eq."+rB,{"reservation_status":"confirmada","estado":"confirmada"},alumna,"PATCH",headers={"Prefer":"return=representation"}); check("otra persona no confirma una reserva ajena",s>=400 or d==[],str(d)[:200])
s,d=http("/rest/v1/reservation_payments",{"reservation_id":rB,"amount":402000,"original_amount":402000,"original_currency":"ARS","currency":"ARS","status":"informado","payment_method":"transferencia","payment_reference":f"nativo-{tag}"},admin,headers={"Prefer":"return=representation"}); check("pago informado por circuito nativo",s in (200,201),str(d)[:300])
payB=d[0]["id"] if s in (200,201) else None
s,d=http("/rest/v1/event_reservations?id=eq."+rB,{"amount_paid":402000,"balance_due":938000,"payment_status":"parcial"},admin,"PATCH",headers={"Prefer":"return=representation"}); check("no se acredita dinero sin pago validado",s>=400,str(d)[:200])
if payB:
    s,d=http("/rest/v1/reservation_payments?id=eq."+payB,{"status":"validado","reviewed_by":"00000000-0000-4000-8000-0000000000a1"},admin,"PATCH",headers={"Prefer":"return=representation"}); check("administración valida el pago",s==200 and d,str(d)[:300])
    s,d=http("/rest/v1/event_reservations?id=eq."+rB,{"amount_paid":402000,"balance_due":938000,"payment_status":"parcial","reservation_status":"confirmada","estado":"confirmada","confirmed_at":"now()"},admin,"PATCH",headers={"Prefer":"return=representation"}); check("seña acreditada confirma la reserva",s==200 and d and d[0]["reservation_status"]=="confirmada",str(d)[:300])
    s,d=http("/rest/v1/reservation_payments?id=eq."+payB,None,admin,"DELETE"); check("los pagos no se borran",s>=400 or sql(f"select count(*) from reservation_payments where id='{payB}'")=="1")
    check("el pago validado entra a la cola de facturación una sola vez",sql(f"select count(*) from facturacion_cola where referencia_tipo='reservation_payment' and referencia_id='{payB}'") in ("1",),sql(f"select count(*) from facturacion_cola where referencia_tipo='reservation_payment' and referencia_id='{payB}'"))
s,d=http("/rest/v1/reservation_payment_intents",{"reservation_id":rA,"amount":100000,"currency":"ARS"},admin,headers={"Prefer":"return=representation"}); check("Mercado Pago cerrado por defecto aun con el circuito activo",s>=400 and "Mercado Pago" in str(d),str(d)[:200])
s,d=http("/rest/v1/event_reservations?id=eq."+rA,{"package_id":PK["full_cab"]},admin,"PATCH"); check("paquete y contrato se conservan",s>=400,str(d)[:200])
s,d=http("/rest/v1/event_reservations?id=eq."+rC,{"reservation_status":"pendiente_pago","estado":"pendiente_pago","cancelled_at":None},admin,"PATCH"); check("no se reactiva una cancelada",s>=400,str(d)[:200])
s,d=http("/rest/v1/event_reservations?id=eq."+rA,None,admin,"DELETE"); check("no se borra una reserva",sql(f"select count(*) from event_reservations where id='{rA}'")=="1")
print("5) Extras generan deuda por el mecanismo de siempre")
addon=sql(f"select id from event_addons where event_id='{FULL}' and nombre='Masaje 40 minutos'")
srv=lambda path,body: http(path,body,SRK,"PATCH",key=SRK,headers={"Prefer":"return=representation"})
s,d=http("/rest/v1/reservation_addons",{"reservation_id":rA,"addon_id":addon,"cantidad":1},admin); check("alta directa de extra sigue cerrada: pasa por Preparar mi camp",s>=400)
srv("/rest/v1/event_addons?id=eq."+addon,{"activo":True}); srv("/rest/v1/trip_camp_prep_events?event_id=eq."+FULL,{"financial_confirmation_enabled":True})
totA=float(sql(f"select amount_total from event_reservations where id='{rA}'")); balA=float(sql(f"select balance_due from event_reservations where id='{rA}'"))
s,d=rpc("request_my_trip_camp_extra",{"p_reservation_id":rA,"p_addon_id":addon,"p_cantidad":1,"p_expected_price":30000},alumna); check("la alumna pide el extra",s==200,str(d)[:300])
req=sql(f"select id from trip_camp_extra_requests where reservation_id='{rA}' and addon_id='{addon}' order by created_at desc limit 1")
check("pedir no genera deuda",float(sql(f"select amount_total from event_reservations where id='{rA}'"))==totA)
s,d=rpc("admin_decide_trip_camp_extra",{"p_request_id":req,"p_action":"confirmar","p_note":"Prueba"},admin); check("administración confirma el extra",s==200,str(d)[:300])
s,d=rpc("admin_charge_trip_camp_extra",{"p_request_id":req},admin); check("el extra confirmado se carga a la reserva",s==200,str(d)[:300])
s,d=rpc("admin_charge_trip_camp_extra",{"p_request_id":req},admin); check("cargar dos veces no duplica",s==200 and sql(f"select count(*),sum(cantidad) from reservation_addons where reservation_id='{rA}'")=="1|1",sql(f"select count(*),sum(cantidad) from reservation_addons where reservation_id='{rA}'"))
check("el extra suma al total y al saldo, sin tocar lo pagado",float(sql(f"select amount_total from event_reservations where id='{rA}'"))==totA+30000 and float(sql(f"select balance_due from event_reservations where id='{rA}'"))==balA+30000 and sql(f"select amount_paid from event_reservations where id='{rA}'").startswith("585000"),sql(f"select amount_total,amount_paid,balance_due from event_reservations where id='{rA}'"))
print("6) Cupo, duplicados y nuevas reservas")
b2,s,d=book(MINI,PK["mini_doble"],[P("Alumna","Demo","alumna-demo@example.com")],"alumna-demo@example.com",alumna); check("duplicado en fechas superpuestas rechazado",s>=400,str(d)[:200])
bN,s,d=book(MINI,PK["mini_doble"],[P("Nueva","Prueba",f"nueva-{tag}@example.com")],f"nueva-{tag}@example.com"); check("nueva reserva con modo activo",s==200,str(d)[:200])
check("nueva reserva nace sin vencimiento",sql(f"select expires_at='infinity' from trip_assisted_bookings where id='{bN}'")=="t")
srv("/rest/v1/trip_capacity_events?event_id=eq."+MINI,{"commercial_cap":int(sql(f"select count(*) from event_reservations where event_id='{MINI}' and cancelled_at is null"))})
bX,s,d=book(MINI,PK["mini_doble"],[P("Sincupo","Prueba",f"sincupo-{tag}@example.com")],f"sincupo-{tag}@example.com"); check("sin cupo: rechazo",s>=400 and "plazas" in str(d),str(d)[:200])
srv("/rest/v1/trip_capacity_events?event_id=eq."+MINI,{"commercial_cap":15})
print("7) Octubre intacto y reversa")
check("octubre sin cambios",sql(f"select md5(row_to_json(e)::text) from events e where id='{OCT}'")==oct_before)
mid=snap()
s,d=rpc("admin_set_trip_native_flow",{"p_pool_id":POOL,"p_enabled":False,"p_note":"Prueba de reversa"},admin); check("reversa",s==200 and d["changed"],str(d)[:300])
check("reversa no altera reservas, cuotas ni pagos",snap()==mid)
check("vuelve la vigencia a las impagas",sql(f"select expires_at<>'infinity' from trip_assisted_bookings where id='{bN}'")=="t")
s,d=http("/rest/v1/reservation_payments",{"reservation_id":rA,"amount":1000,"currency":"ARS","status":"informado","payment_method":"transferencia"},admin); check("tras la reversa el circuito nativo vuelve a cerrarse",s>=400)
s,d=rpc("admin_set_trip_native_flow",{"p_pool_id":POOL,"p_enabled":True,"p_note":"Reactivación para vista previa"},admin); check("reactivación",s==200)
print(f"\n{ok} verificaciones correctas, {len(fails)} fallidas"); [print(" -",f) for f in fails]; sys.exit(1 if fails else 0)
