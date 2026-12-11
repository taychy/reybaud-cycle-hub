"""Opción B: ficha admin (seña, parcial, total, exceso), estados, conciliación y recordatorios.
Usa el mismo camino que la pantalla de administración (pago validado + recálculo). Solo backend local del borrador.
Uso: python3 tests/trip-native-flow/admin_sheet.py   (requiere db/seed.sql y el circuito habilitado)"""
import os
exec(open(os.path.join(os.path.dirname(__file__),"run.py")).read().split("admin=login")[0])
admin=login("demo@example.com"); alumna=login("alumna-demo@example.com"); A1="00000000-0000-4000-8000-0000000000a1"
check("circuito de Eventos y Viajes habilitado",sql(f"select native_flow_enabled from trip_capacity_pools where id='{POOL}'")=="t")
terms=rpc("get_trip_assisted_offer",{"p_event_id":MINI,"p_package_id":PK["mini_doble"]})[1]["terms"]["version"]
tag=secrets.token_hex(3)
def book(email):
    bid=str(uuid.uuid4())
    s,d=rpc("submit_trip_assisted_booking",{"p_booking_id":bid,"p_secret":secrets.token_hex(32),"p_event_id":MINI,"p_package_id":PK["mini_doble"],"p_attendees":[{"firstName":"Ficha","lastName":"Prueba","email":email}],"p_email":email,"p_phone":"1100000000","p_terms_version":terms,"p_accept":True})
    assert s==200,d
    return bid,sql(f"select reservation_id from trip_assisted_reservations where booking_id='{bid}'")
def row(r): return sql(f"select reservation_status,payment_status,amount_total::int,amount_paid::int,balance_due::int from event_reservations where id='{r}'").split("|")
def insts(r): return sql(f"select string_agg(status||':'||paid_amount::int||':'||balance_due::int,' ' order by installment_number) from reservation_installments where reservation_id='{r}'")
def inst(r,n): return sql(f"select id from reservation_installments where reservation_id='{r}' and installment_number={n}")
def pay(r,amt,i=None,token=None):
    s,d=http("/rest/v1/reservation_payments",{"reservation_id":r,"amount":amt,"currency":"ARS","original_amount":amt,"original_currency":"ARS","event_currency":"ARS","exchange_rate_to_event_currency":1,"equivalent_amount_event_currency":amt,"payment_date":"2026-12-11","payment_method":"transferencia","payment_reference":f"ficha-{tag}-{secrets.token_hex(2)}","status":"validado","review_action":"validado","reviewed_at":"2026-12-11T03:00:00Z","reviewed_by":A1,"installment_id":i},token or admin,headers={"Prefer":"return=representation"})
    if s in (200,201): rpc("recalculate_reservation_payment_totals",{"p_reservation_id":r},admin)
    return s,d
fact0=int(sql("select count(*) from facturacion_cola"))
print("1) Reserva nueva: sin validación previa ni vencimiento")
b1,r1=book(f"ficha1-{tag}@example.com"); b2,r2=book(f"ficha2-{tag}@example.com"); b3,r3=book(f"ficha3-{tag}@example.com")
check("nace pendiente de seña, sin vencimiento ni validación",row(r1)[:2]==["pendiente_pago","no_informado"] and sql(f"select expires_at='infinity' and validated_at is null and validated_by is null from trip_assisted_bookings where id='{b1}'")=="t")
tot=int(row(r1)[2]); sena=int(sql(f"select amount::int from reservation_installments where id='{inst(r1,0)}'")); c1=int(sql(f"select amount::int from reservation_installments where id='{inst(r1,1)}'"))
check("plan 30/35/35 con fechas contractuales",sql(f"select string_agg(due_date::text,',' order by installment_number) from reservation_installments where reservation_id='{r1}' and installment_number>0")=="2026-12-15,2027-01-10" and sena==round(tot*0.3))
print("2) Seña")
s,d=pay(r1,sena,inst(r1,0),alumna); check("una persona sin permiso no acredita pagos",s>=400 or not d,str(d)[:150])
s,d=pay(r1,sena,inst(r1,0)); check("administración registra la seña",s in (200,201),str(d)[:200])
check("seña imputada: cuota de seña pagada, saldo correcto",row(r1)[1:]==["parcial",str(tot),str(sena),str(tot-sena)] and insts(r1).startswith(f"pagada:{sena}:0 pendiente:0:{c1}"),str(row(r1))+insts(r1))
check("el pago no confirma solo: sigue pendiente hasta la confirmación",row(r1)[0]=="pendiente_pago")
s,d=rpc("confirm_reservation",{"_reservation_id":r1},alumna); check("solo administración confirma",s>=400)
s,d=rpc("confirm_reservation",{"_reservation_id":r1},admin); check("confirmación con seña acreditada",s==200 and row(r1)[0]=="reserva_confirmada",str(d)[:200])
s,d=rpc("confirm_reservation",{"_reservation_id":r1},admin); check("confirmar dos veces no duplica",s==200 and d.get("already_confirmed") is True)
print("3) Pago parcial de una cuota")
s,d=pay(r1,100000,inst(r1,1)); check("pago parcial imputado a la primera cuota",insts(r1).split(" ")[1]==f"parcial:100000:{c1-100000}" and row(r1)[3:]==[str(sena+100000),str(tot-sena-100000)],insts(r1))
print("4) Pago total")
s,d=pay(r2,tot); check("pago total sin elegir cuota",s in (200,201),str(d)[:200])
check("todas las cuotas saldadas y saldo cero",row(r2)[1:]==["pago_validado",str(tot),str(tot),"0"] and insts(r2)==f"pagada:{sena}:0 pagada:{c1}:0 pagada:{tot-sena-c1}:0",str(row(r2))+insts(r2))
print("5) Pago en exceso")
s,d=pay(r3,tot+50000); check("el exceso queda registrado como pagado de más, sin deuda negativa ni cuotas sobrepagadas",row(r3)[1:]==["pago_validado",str(tot),str(tot+50000),"0"] and insts(r3)==insts(r2),str(row(r3))+insts(r3))
print("6) Conciliación")
for r in (r1,r2,r3):
    check(f"pagado = pagos validados ({r[:8]})",sql(f"select (select amount_paid from event_reservations where id='{r}')=(select sum(amount) from reservation_payments where reservation_id='{r}' and status='validado')")=="t")
check("cuotas imputadas no superan lo pagado",sql(f"select bool_and((select coalesce(sum(paid_amount),0) from reservation_installments i where i.reservation_id=r.id)<=r.amount_paid) from event_reservations r where r.id in ('{r1}','{r2}','{r3}')")=="t")
check("una entrada de facturación por pago, ninguna emitida",int(sql("select count(*) from facturacion_cola"))-fact0==4 and sql(f"select count(*) from facturacion_cola f join reservation_payments p on p.id=f.referencia_id where p.reservation_id in ('{r1}','{r2}','{r3}') and f.auto_estado not in ('requiere_datos_fiscales','manual','pendiente')")=="0",sql("select string_agg(distinct auto_estado,',') from facturacion_cola"))
check("los pagos no se borran",http("/rest/v1/reservation_payments?reservation_id=eq."+r1,None,admin,"DELETE")[0]>=400 or sql(f"select count(*) from reservation_payments where reservation_id='{r1}'")=="2")
print("7) Confirmación sin pago")
bq,rq=book(f"ficha4-{tag}@example.com")
s,d=http("/rest/v1/event_reservations?id=eq."+rq,{"reservation_status":"reserva_confirmada"},alumna,"PATCH",headers={"Prefer":"return=representation"}); check("sin pago acreditado nadie más que administración confirma",(s>=400 or d==[]) and row(rq)[0]=="pendiente_pago")
print("8) Recordatorios: candidatos como octubre, sin canceladas")
s,d=rpc("admin_cancel_trip_assisted_booking",{"p_booking_id":bq,"p_note":"Prueba: baja"},admin); check("baja administrativa",s==200,str(d)[:200])
check("la cancelada conserva cuotas pendientes (por eso el envío debe excluirla)",int(sql(f"select count(*) from reservation_installments where reservation_id='{rq}' and status in ('pendiente','parcial')"))>0 and sql(f"select cancelled_at is not null from event_reservations where id='{rq}'")=="t")
check("planes de enero con los días de octubre",sql(f"select string_agg(distinct i.numero||'='||i.reminders_config::text,' | ' order by i.numero||'='||i.reminders_config::text) from event_package_payment_plan_installments i join event_package_payment_plans p on p.id=i.plan_id join event_packages k on k.id=p.package_id where k.event_id in ('{FULL}','{MINI}')")=="1=[-7, -2, 0, 3, 7] | 2=[-14, -7, -2, 0, 3, 7]")
check("un mismo aviso no puede registrarse dos veces",sql("select count(*) from pg_indexes where tablename='reservation_installment_reminders' and indexdef ilike '%unique%' and indexdef ilike '%idempotency_key%'")!="0")
check("ningún recordatorio ni correo salió durante la prueba",sql("select count(*) from reservation_installment_reminders")=="0")
print(f"\n{ok} verificaciones correctas, {len(fails)} fallidas"); [print(" -",f) for f in fails]; sys.exit(1 if fails else 0)
