"""San Luis enero: extras como octubre. Alta/confirmación + cargo en una acción, total y saldo, cuotas intactas,
saldo de extras aparte, pagos, duplicados, cupo compartido, permisos, baja y cancelada. Contra las funciones y guardas reales
del backend AISLADO del borrador (sin simulaciones). Uso: python3 tests/trip-native-flow/extras.py   (requiere db/seed.sql)"""
import os, threading
exec(open(os.path.join(os.path.dirname(__file__),"run.py")).read().split("admin=login")[0])
admin=login("demo@example.com"); alumna=login("alumna-demo@example.com"); A1="00000000-0000-4000-8000-0000000000a1"
srv=lambda path,body: http(path,body,SRK,"PATCH",key=SRK,headers={"Prefer":"return=representation"})
if sql(f"select native_flow_enabled from trip_capacity_pools where id='{POOL}'")!="t": rpc("admin_set_trip_native_flow",{"p_pool_id":POOL,"p_enabled":True,"p_note":"Prueba de extras"},admin)
check("circuito de Eventos y Viajes habilitado",sql(f"select native_flow_enabled from trip_capacity_pools where id='{POOL}'")=="t")
# Datos limpios: cancela (con motivo, sin borrar) las reservas activas de ejemplo de corridas anteriores.
for old in sql(f"select distinct b.id from trip_assisted_bookings b join trip_assisted_reservations l on l.booking_id=b.id join event_reservations r on r.id=l.reservation_id where b.pool_id='{POOL}' and r.cancelled_at is null").split():
    rpc("admin_cancel_trip_assisted_booking",{"p_booking_id":old,"p_note":"Limpieza previa a la prueba"},admin)
AD={"bici_full":"2ab6bcb8-9ad6-4f84-bf12-e4e75a34a51c","bici_mini":"eb2614ff-b40e-4d72-8396-38981b4e5d54","masaje40":"9b8edc99-2846-4469-8828-d3f5810ff7f9","masaje50_full":"850e97fa-427c-4ce6-99cd-9ceefbc096d7","masaje50_mini":"50eb95f4-2eda-411a-9408-b01afa17c5ce","almuerzo":"bdc5b8ef-7e4b-463c-9544-f4453cbff359","cena_cierre":"69237a28-1178-4901-826a-901db7121b14"}
for k in ("bici_full","bici_mini","masaje40","masaje50_full","masaje50_mini","almuerzo"): srv("/rest/v1/event_addons?id=eq."+AD[k],{"activo":True})
srv("/rest/v1/event_addons?id=eq."+AD["cena_cierre"],{"activo":False})
tag=secrets.token_hex(3); SEC={}
def book(event,pkg,email,token=None,first="Extra",last="Prueba"):
    bid=str(uuid.uuid4()); sec=secrets.token_hex(32); terms=rpc("get_trip_assisted_offer",{"p_event_id":event,"p_package_id":pkg})[1]["terms"]["version"]
    s,d=rpc("submit_trip_assisted_booking",{"p_booking_id":bid,"p_secret":sec,"p_event_id":event,"p_package_id":pkg,"p_attendees":[{"firstName":first,"lastName":last,"email":email}],"p_email":email,"p_phone":"1100000000","p_terms_version":terms,"p_accept":True},token)
    assert s==200,d; SEC[bid]=sec
    return bid,sql(f"select reservation_id from trip_assisted_reservations where booking_id='{bid}'")
def row(r): return sql(f"select reservation_status,payment_status,amount_total::int,amount_paid::int,balance_due::int,price_snapshot::int from event_reservations where id='{r}'").split("|")
def insts(r): return sql(f"select string_agg(installment_type||':'||amount::int||':'||due_date||':'||status||':'||paid_amount::int,' ' order by installment_number) from reservation_installments where reservation_id='{r}'")
def plan(r): return sql(f"select string_agg(amount::int||':'||due_date,' ' order by installment_number) from reservation_installments where reservation_id='{r}'")
def pay(r,amt):
    s,d=http("/rest/v1/reservation_payments",{"reservation_id":r,"amount":amt,"currency":"ARS","original_amount":amt,"original_currency":"ARS","event_currency":"ARS","exchange_rate_to_event_currency":1,"equivalent_amount_event_currency":amt,"payment_date":"2026-12-11","payment_method":"transferencia","payment_reference":f"extras-{tag}-{secrets.token_hex(2)}","status":"validado","review_action":"validado","reviewed_at":"2026-12-11T03:00:00Z","reviewed_by":A1},admin,headers={"Prefer":"return=representation"})
    if s in (200,201): rpc("recalculate_reservation_payment_totals",{"p_reservation_id":r},admin)
    return s,d
def add(r,addon,price,token=None,qty=1,date=None,consent=True,key=KEY):
    return rpc("admin_add_trip_camp_extra",{"p_reservation_id":r,"p_addon_id":addon,"p_cantidad":qty,"p_expected_price":price,"p_service_date":date,"p_consent":consent,"p_note":None},token if token is not None else admin,key=key)
def receipt(b): return rpc("get_trip_assisted_booking",{"p_booking_id":b,"p_secret":SEC[b]})[1]["reservations"][0]
def side(): return sql("select (select count(*) from reservation_payments)||'|'||(select count(*) from facturacion_cola)||'|'||(select count(*) from admin_notification_events)||'|'||(select count(*) from reservation_installment_reminders)||'|'||(select count(*) from reservation_payment_intents)")
oct_before=sql(f"select md5(row_to_json(e)::text)||(select count(*) from reservation_addons ra join event_reservations r on r.id=ra.reservation_id where r.event_id='{OCT}') from events e where id='{OCT}'")

print("1) La falla informada: el extra no llegaba al total")
bA,rA=book(FULL,PK["full_doble"],f"augusto-{tag}@example.com",first="Augusto",last="Ficticio")
s,d=pay(rA,585000); check("seña de $585.000 acreditada",s in (201,200) and row(rA)[2:5]==["1950000","585000","1365000"],str(d)[:200]+str(row(rA)))
planA=plan(rA); st0=row(rA)[0]
check("las cuotas de base suman el precio del paquete",sum(int(x.split(":")[0]) for x in planA.split(" "))==1950000,planA)
s,d=http("/rest/v1/reservation_addons",{"reservation_id":rA,"addon_id":AD["bici_full"],"cantidad":1,"precio_unitario":190000,"currency":"ARS"},admin); check("la carga directa de octubre está cerrada en enero",s>=400,str(d)[:200])
srv("/rest/v1/trip_camp_prep_events?event_id=eq."+FULL,{"financial_confirmation_enabled":False})
s,d=add(rA,AD["bici_full"],190000); check("con el cargo de extras apagado (estado previo) no se puede sumar",s>=400 and "deshabilitada" in str(d) and row(rA)[2]=="1950000",str(d)[:200])
srv("/rest/v1/trip_camp_prep_events?event_id=eq."+FULL,{"financial_confirmation_enabled":True})

print("2) Augusto: traslado de bici desde la ficha, una sola acción")
before=side()
s,d=add(rA,AD["bici_full"],190000,consent=False); check("exige confirmar el pedido del participante",s>=400 and row(rA)[2]=="1950000",str(d)[:200])
s,d=add(rA,AD["bici_full"],180000); check("precio distinto al vigente: rechazado",s>=400,str(d)[:200])
s,d=add(rA,AD["bici_full"],190000); check("extra agregado",s==200 and d["total"]==2140000 and d["balance"]==1555000 and d["extras_total"]==190000 and d["extras_balance"]==190000,str(d)[:400])
check("total 2.140.000 · pagado 585.000 · saldo 1.555.000 · base 1.950.000",row(rA)[2:]==["2140000","585000","1555000","1950000"],str(row(rA)))
check("cuotas, fechas y seña sin cambios",plan(rA)==planA,plan(rA))
check("el estado de la reserva no cambia",row(rA)[0]==st0 and row(rA)[1]=="parcial",str(row(rA)))
check("sin pagos, facturas, avisos, recordatorios ni cobros nuevos",side()==before,side()+" vs "+before)
check("un pedido cargado, un extra, con auditoría",sql(f"select (select count(*) from trip_camp_extra_requests where reservation_id='{rA}' and status='cargada')||'|'||(select count(*)||'|'||sum(subtotal)::int from reservation_addons where reservation_id='{rA}')||'|'||(select count(*) from audit_log where action='reserva.extra.cargado' and entity_id='{rA}')")=="1|1|190000|1")
s,d=add(rA,AD["bici_full"],190000); check("repetir la acción no duplica",s>=400 and row(rA)[2]=="2140000" and sql(f"select count(*)||'|'||sum(cantidad) from reservation_addons where reservation_id='{rA}'")=="1|1",str(d)[:200])
req=sql(f"select id from trip_camp_extra_requests where reservation_id='{rA}'")
s,d=rpc("admin_confirm_charge_trip_camp_extra",{"p_request_id":req},admin); check("reintento del mismo pedido: sin segundo cargo",s==200 and d["already_charged"] and row(rA)[2]=="2140000",str(d)[:200])
rc=receipt(bA); check("el participante ve cuotas de base y extras aparte",rc["total"]==2140000 and rc["balance"]==1555000 and rc["extras_total"]==190000 and rc["extras_balance"]==190000 and sum(i["amount"] for i in rc["installments"])==1950000 and rc["base"]==1950000 and rc["extras"][0]["name"]=="Traslado de Bicicleta",str(rc)[:500])
s,d=pay(rA,100000); check("pago parcial: va a la cuota pendiente, el saldo de extras sigue visible",row(rA)[3:5]==["685000","1455000"] and receipt(bA)["extras_balance"]==190000 and plan(rA)==planA,str(row(rA)))

print("3) Pedido existente del participante")
bS,rS=book(FULL,PK["full_cab"],"alumna-demo@example.com",alumna,"Alumna","Demo")
s,d=rpc("request_my_trip_camp_extra",{"p_reservation_id":rS,"p_addon_id":AD["masaje40"],"p_cantidad":1,"p_expected_price":30000},alumna); check("la alumna pide un masaje",s==200,str(d)[:200])
check("el pedido pendiente no genera cargo",row(rS)[2]=="1420000" and sql(f"select count(*) from reservation_addons where reservation_id='{rS}'")=="0")
reqS=sql(f"select id from trip_camp_extra_requests where reservation_id='{rS}'")
for name,tok,k in (("la alumna",alumna,KEY),("alguien sin sesión",None,KEY)):
    s,d=rpc("admin_confirm_charge_trip_camp_extra",{"p_request_id":reqS},tok,key=k); check(f"{name} no puede confirmar ni cargar",s>=400 and row(rS)[2]=="1420000",str(d)[:150])
    s,d=rpc("admin_add_trip_camp_extra",{"p_reservation_id":rS,"p_addon_id":AD["bici_full"],"p_cantidad":1,"p_expected_price":190000,"p_consent":True},tok,key=k); check(f"{name} no puede agregar extras, ni a su propia reserva",s>=400 and row(rS)[2]=="1420000",str(d)[:150])
    s,d=rpc("admin_get_trip_extras_summary",{"p_reservation_id":rA},tok,key=k); check(f"{name} no lee el desglose de otra reserva",s>=400,str(d)[:150])
s,d=rpc("admin_confirm_charge_trip_camp_extra",{"p_request_id":reqS},admin); check("administración confirma y suma en un paso",s==200 and row(rS)[2:5]==["1450000","0","1450000"] and row(rS)[0]=="pendiente_pago",str(d)[:300]+str(row(rS)))
s,d=add(rS,AD["masaje40"],30000); check("agregar el mismo extra ya cargado: rechazado",s>=400 and row(rS)[2]=="1450000",str(d)[:150])

print("4) Comidas, paquetes y fechas")
s,d=add(rA,AD["almuerzo"],40000,date="2027-01-19"); check("almuerzo en paquete con comidas incluidas: no se cobra",s>=400 and row(rA)[2]=="2140000",str(d)[:150])
s,d=add(rS,AD["almuerzo"],40000); check("comida sin fecha: rechazada",s>=400,str(d)[:150])
s,d=add(rS,AD["almuerzo"],40000,date="2027-01-30"); check("fecha fuera del camp: rechazada",s>=400,str(d)[:150])
s,d=add(rS,AD["almuerzo"],40000,date="2027-01-19"); check("almuerzo del 19/01 en cabaña sin comidas",s==200 and row(rS)[2]=="1490000",str(d)[:200])
s,d=add(rS,AD["almuerzo"],40000,date="2027-01-19"); check("el mismo almuerzo no se duplica",s>=400 and row(rS)[2]=="1490000",str(d)[:150])
s,d=add(rS,AD["almuerzo"],40000,date="2027-01-20"); check("otro día suma otro almuerzo",s==200 and row(rS)[2]=="1530000" and sql(f"select cantidad from reservation_addons where reservation_id='{rS}' and addon_id='{AD['almuerzo']}'")=="2",str(d)[:200])
s,d=add(rS,AD["bici_mini"],190000); check("extra de otro camp: rechazado",s>=400,str(d)[:150])
s,d=add(rS,AD["cena_cierre"],45000,date="2027-01-23"); check("extra inactivo: rechazado",s>=400,str(d)[:150])
s,d=add(rS,AD["bici_full"],190000,qty=5); check("cantidad por encima del máximo: rechazada",s>=400,str(d)[:150])

print("4b) Modificación atómica de extra (solo base aislada)")
mealReq=sql(f"select id from trip_camp_extra_requests where reservation_id='{rS}' and addon_id='{AD['almuerzo']}' and service_date='2027-01-19' and status='cargada'")
edit_args={"p_request_id":mealReq,"p_cantidad":1,"p_service_date":"2027-01-21","p_note":"Cambio de fecha de prueba"}
snapshot=row(rS); meal_plan=plan(rS); side_before=side()
s,d=rpc("admin_edit_trip_camp_extra",edit_args,alumna); check("alumno no puede modificar",s>=400 and row(rS)==snapshot,str(d)[:200])
s,d=rpc("admin_edit_trip_camp_extra",{**edit_args,"p_service_date":"2027-01-20"},admin); check("fecha duplicada se rechaza sin quitar cargo",s>=400 and row(rS)==snapshot,str(d)[:200])
s,d=rpc("admin_edit_trip_camp_extra",{**edit_args,"p_service_date":"2027-02-01"},admin); check("fecha inválida revierte toda la operación",s>=400 and row(rS)==snapshot and sql(f"select status from trip_camp_extra_requests where id='{mealReq}'")=="cargada",str(d)[:200])
s,d=rpc("admin_edit_trip_camp_extra",edit_args,admin); check("admin mueve comida sin alterar total, pago ni cuotas",s==200 and row(rS)==snapshot and plan(rS)==meal_plan and side()==side_before,str(d)[:300])
check("reporte: dos comidas cargadas, dos fechas, sin doble cargo",sql(f"select string_agg(service_date::text,',' order by service_date) from trip_camp_extra_requests where reservation_id='{rS}' and addon_id='{AD['almuerzo']}' and status='cargada'")=="2027-01-20,2027-01-21" and sql(f"select cantidad from reservation_addons where reservation_id='{rS}' and addon_id='{AD['almuerzo']}'")=="2")
s,d=rpc("admin_edit_trip_camp_extra",edit_args,admin); check("reintento no duplica cargo",s>=400 and row(rS)==snapshot)

print("4c) Titular: contratación, cambio y baja directos")
self_args={"p_reservation_id":rS,"p_action":"add","p_request_id":None,"p_addon_id":AD["bici_full"],"p_cantidad":1,"p_expected_price":190000,"p_service_date":None}
before_self=row(rS); before_plan=plan(rS)
s,d=rpc("manage_my_trip_camp_extra",{**self_args,"p_reservation_id":rA},alumna); check("el titular no modifica una reserva ajena",s>=400,str(d)[:150])
s,d=rpc("manage_my_trip_camp_extra",{**self_args,"p_expected_price":1},alumna); check("no acepta precio manipulado",s>=400 and row(rS)==before_self,str(d)[:150])
s,d=rpc("manage_my_trip_camp_extra",self_args,alumna); check("contratación propia suma al saldo",s==200 and int(row(rS)[2])==int(before_self[2])+190000 and plan(rS)==before_plan,str(d)[:200])
self_req=sql(f"select id from trip_camp_extra_requests where reservation_id='{rS}' and addon_id='{AD['bici_full']}' and status='cargada'")
s,d=rpc("manage_my_trip_camp_extra",self_args,alumna); check("reintento no duplica",s==200 and int(row(rS)[2])==int(before_self[2])+190000)
s,d=rpc("manage_my_trip_camp_extra",{**self_args,"p_action":"edit","p_request_id":self_req,"p_cantidad":2},alumna); check("cambio de cantidad actualiza saldo",s==200 and int(row(rS)[2])==int(before_self[2])+380000 and plan(rS)==before_plan,str(d)[:200])
s,d=rpc("manage_my_trip_camp_extra",{**self_args,"p_action":"remove","p_request_id":self_req},alumna); check("baja del extra impago resta saldo",s==200 and row(rS)==before_self and plan(rS)==before_plan,str(d)[:200])

guest_token=sql(f"select coalesce(r.access_token,e.access_token) from event_reservations r join event_external_participants e on e.id=r.external_participant_id where r.id='{rA}'")
guest_args={**self_args,"p_reservation_id":rA,"p_addon_id":AD["masaje40"],"p_expected_price":30000,"p_token":guest_token}
gb=row(rA)
s,d=rpc("guest_manage_trip_camp_extra",{**guest_args,"p_token":"x"*32}); check("token ajeno no contrata",s>=400 and row(rA)==gb,str(d)[:200])
s,d=rpc("guest_manage_trip_camp_extra",guest_args); check("externo contrata con enlace privado",s==200 and int(row(rA)[2])==int(gb[2])+30000,str(d)[:200])
guest_req=sql(f"select id from trip_camp_extra_requests where reservation_id='{rA}' and addon_id='{AD['masaje40']}' and status='cargada'")
s,d=rpc("guest_manage_trip_camp_extra",{**guest_args,"p_action":"remove","p_request_id":guest_req}); check("externo puede quitar extra impago",s==200 and row(rA)==gb,str(d)[:200])

print("5) Reserva totalmente pagada + extra, y pago del extra")
bP,rP=book(MINI,PK["mini_doble"],f"pagada-{tag}@example.com")
s,d=pay(rP,1070000); stP=row(rP)[0]; check("reserva saldada",row(rP)[1:5]==["pago_validado","1070000","1070000","0"],str(row(rP)))
planP=plan(rP); s,d=add(rP,AD["bici_mini"],190000)
check("el extra reabre saldo sin perderse: 190.000 pendientes",s==200 and row(rP)[1:5]==["parcial","1260000","1070000","190000"],str(d)[:200]+str(row(rP)))
check("la reserva no retrocede de estado y las cuotas siguen pagadas",row(rP)[0]==stP and plan(rP)==planP and sql(f"select bool_and(status='pagada') from reservation_installments where reservation_id='{rP}'")=="t",str(row(rP))+insts(rP))
rc=receipt(bP); tr=rpc("get_trip_assisted_booking",{"p_booking_id":bP,"p_secret":SEC[bP]})[1]["transfer"]
check("el participante ve el saldo de extras y cómo pagarlo",rc["extras_balance"]==190000 and rc["due_now"]==0 and tr is not None,str(rc)[:300])
s,d=pay(rP,190000); check("pago manual del extra: saldo cero y conciliado",row(rP)[1:5]==["pago_validado","1260000","1260000","0"] and receipt(bP)["extras_balance"]==0 and sql(f"select sum(amount)::int from reservation_payments where reservation_id='{rP}' and status='validado'")=="1260000",str(row(rP)))
reqP=sql(f"select id from trip_camp_extra_requests where reservation_id='{rP}'")
s,d=rpc("admin_remove_trip_camp_extra",{"p_request_id":reqP,"p_note":"Prueba de baja"},admin); check("no se quita un extra ya pagado sin circuito de devolución",s>=400 and row(rP)[2]=="1260000",str(d)[:200])

print("6) Baja auditada de un extra impago")
s,d=rpc("admin_remove_trip_camp_extra",{"p_request_id":reqS,"p_note":"x"},admin); check("la baja exige motivo",s>=400 and row(rS)[2]=="1530000")
s,d=rpc("admin_remove_trip_camp_extra",{"p_request_id":reqS,"p_note":"Prueba de baja"},alumna); check("la alumna no puede quitarlo",s>=400 and row(rS)[2]=="1530000")
s,d=rpc("admin_remove_trip_camp_extra",{"p_request_id":reqS,"p_note":"Prueba de baja"},admin); check("administración lo quita: baja 30.000",s==200 and row(rS)[2:5]==["1500000","0","1500000"] and sql(f"select count(*) from audit_log where action='reserva.extra.quitado' and entity_id='{rS}' and details->>'request_id'='{reqS}'")=="1",str(d)[:200]+str(row(rS)))
s,d=rpc("admin_remove_trip_camp_extra",{"p_request_id":reqS,"p_note":"Prueba de baja"},admin); check("quitar dos veces no resta dos veces",s>=400 and row(rS)[2]=="1500000")
s,d=http("/rest/v1/reservation_addons?reservation_id=eq."+rS,None,admin,"DELETE"); check("borrado directo de extras sigue cerrado",row(rS)[2]=="1500000" and sql(f"select count(*) from reservation_addons where reservation_id='{rS}'")=="1")

print("7) Acciones simultáneas")
bC,rC=book(MINI,PK["mini_doble"],f"simul-{tag}@example.com"); out=[]
ts=[threading.Thread(target=lambda: out.append(add(rC,AD["bici_mini"],190000)[0])) for _ in range(4)]+[threading.Thread(target=lambda: out.append(("pago",pay(rC,321000)[0])))]
[t.start() for t in ts]; [t.join() for t in ts]
rpc("recalculate_reservation_payment_totals",{"p_reservation_id":rC},admin)
check("cuatro altas a la vez: un solo cargo",sorted(x for x in out if isinstance(x,int)).count(200)==1 and sql(f"select count(*)||'|'||sum(cantidad) from reservation_addons where reservation_id='{rC}'")=="1|1",str(out))
check("pago y extra simultáneos: saldo = total − pagado",row(rC)[2:5]==["1260000","321000","939000"],str(row(rC)))

print("8) Cupo compartido entre Full y Mini")
srv("/rest/v1/trip_camp_extra_rules?stock_key=eq.san_luis_ene27_masaje_50",{"stock_total":1})
s,d=add(rA,AD["masaje50_full"],45000); check("último masaje de 50' en Full",s==200,str(d)[:200])
s,d=add(rP,AD["masaje50_mini"],45000); check("sin cupo en Mini: mismo stock, no se sobrevende",s>=400 and "cupo" in str(d) and row(rP)[2]=="1260000",str(d)[:200])
srv("/rest/v1/trip_camp_extra_rules?stock_key=eq.san_luis_ene27_masaje_50",{"stock_total":None})

print("9) Cancelada y otros viajes")
bX,rX=book(MINI,PK["mini_doble"],f"baja-{tag}@example.com"); rpc("admin_cancel_trip_assisted_booking",{"p_booking_id":bX,"p_note":"Prueba: baja"},admin)
s,d=add(rX,AD["bici_mini"],190000); check("reserva cancelada: no admite extras",s>=400 and row(rX)[2]=="1070000",str(d)[:150])
check("octubre sin cambios",sql(f"select md5(row_to_json(e)::text)||(select count(*) from reservation_addons ra join event_reservations r on r.id=ra.reservation_id where r.event_id='{OCT}') from events e where id='{OCT}'")==oct_before)
check("pagado = pagos validados en todas las reservas de prueba",sql(f"select bool_and(r.amount_paid=coalesce((select sum(amount) from reservation_payments p where p.reservation_id=r.id and p.status='validado'),0) and r.balance_due=greatest(0,r.amount_total-r.amount_paid) and r.amount_total=r.price_snapshot+coalesce((select sum(subtotal) from reservation_addons a where a.reservation_id=r.id),0)) from event_reservations r where r.id in ('{rA}','{rS}','{rP}','{rC}','{rX}')")=="t")
check("ningún recordatorio ni cobro por Mercado Pago durante la prueba",sql("select (select count(*) from reservation_installment_reminders)+(select count(*) from reservation_payment_intents)")=="0")
print(f"\n{ok} verificaciones correctas, {len(fails)} fallidas"); [print(" -",f) for f in fails]; sys.exit(1 if fails else 0)
