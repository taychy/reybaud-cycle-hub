"""Opción B: saldo a favor entre viajes por el mecanismo existente (conciliación de crédito aprobada).
Solo backend local del borrador y datos inventados. Uso: python3 tests/trip-native-flow/credit.py"""
import os
exec(open(os.path.join(os.path.dirname(__file__),"run.py")).read().split("admin=login")[0])
admin=login("demo@example.com"); alumna=login("alumna-demo@example.com"); A1="00000000-0000-4000-8000-0000000000a1"; ALU="00000000-0000-4000-8000-0000000000b2"
terms=rpc("get_trip_assisted_offer",{"p_event_id":MINI,"p_package_id":PK["mini_doble"]})[1]["terms"]["version"]; tag=secrets.token_hex(3)
def book(email):
    bid=str(uuid.uuid4()); s,d=rpc("submit_trip_assisted_booking",{"p_booking_id":bid,"p_secret":secrets.token_hex(32),"p_event_id":MINI,"p_package_id":PK["mini_doble"],"p_attendees":[{"firstName":"Credito","lastName":"Prueba","email":email}],"p_email":email,"p_phone":"1100000000","p_terms_version":terms,"p_accept":True}); assert s==200,d
    return bid,sql(f"select reservation_id from trip_assisted_reservations where booking_id='{bid}'")
srv=lambda path,body: http(path,body,SRK,key=SRK,headers={"Prefer":"return=representation"})
# El traslado exige super administración: perfil temporal para la cuenta de ejemplo, retirado al final.
s0,d0=srv("/rest/v1/admin_profiles",{"user_id":A1,"first_name":"Demo","last_name":"Prueba","email":"demo@example.com","role":"super_admin","status":"active"}); assert s0 in (200,201),d0
import atexit; atexit.register(lambda: http("/rest/v1/admin_profiles?user_id=eq."+A1,None,SRK,"DELETE",key=SRK))
bs,src=book(f"origen-{tag}@example.com"); bt,dst=book(f"destino-{tag}@example.com")
s,d=http("/rest/v1/reservation_payments",{"reservation_id":src,"amount":321000,"currency":"ARS","original_amount":321000,"original_currency":"ARS","event_currency":"ARS","exchange_rate_to_event_currency":1,"equivalent_amount_event_currency":321000,"payment_date":"2026-12-11","payment_method":"transferencia","payment_reference":f"cred-{tag}","status":"validado","review_action":"validado","reviewed_at":"2026-12-11T03:00:00Z","reviewed_by":A1},admin,headers={"Prefer":"return=representation"}); check("origen con seña acreditada",s in (200,201),str(d)[:200])
rpc("recalculate_reservation_payment_totals",{"p_reservation_id":src},admin)
s,d=http("/rest/v1/reservation_payments",{"reservation_id":dst,"amount":321000,"currency":"ARS","payment_method":"credito_interevento","status":"validado"},admin); check("un crédito no se carga a mano como pago",s>=400,str(d)[:150])
tot=float(sql(f"select amount_total from event_reservations where id='{dst}'"))
def concil(ref):
    s,d=srv("/rest/v1/training_camp_credit_conciliations",{"reference":ref,"target_reservation_id":dst,"total_ars":321000,"fx_ars_per_unit":1,"recognized_amount":321000,"recognized_currency":"ARS","expected_target_total":tot,"expected_target_paid_before":0,"authorization_note":"Prueba en borrador: traslado de saldo a favor","authorized_by":A1,"status":"aprobada"}); assert s in (200,201),d
    cid=d[0]["id"]; s,d=srv("/rest/v1/training_camp_credit_conciliation_sources",{"conciliation_id":cid,"source_reservation_id":src,"holder_alumno_id":ALU,"amount_ars":321000,"is_cession":True,"note":"Prueba"}); assert s in (200,201),d
    return cid
cid=concil(f"PRUEBA-{tag}")
s,d=rpc("admin_execute_camp_credit_conciliation",{"p_id":cid},admin); check("no se traslada crédito de una reserva que sigue activa",s>=400 and "cancelad" in str(d),str(d)[:200])
s,d=rpc("admin_cancel_trip_assisted_booking",{"p_booking_id":bs,"p_note":"Prueba: baja con saldo a favor"},admin); check("baja del origen conserva sus pagos",s==200 and sql(f"select amount_paid::int from event_reservations where id='{src}'")=="321000",str(d)[:200])
s,d=rpc("admin_execute_camp_credit_conciliation",{"p_id":cid},alumna); check("solo super administración traslada crédito",s>=400 and "super" in str(d))
fact0=sql("select count(*) from facturacion_cola")
s,d=rpc("admin_execute_camp_credit_conciliation",{"p_id":cid},admin); check("traslado ejecutado",s==200,str(d)[:300]); pay=d
check("el destino queda con el crédito como pago, cuota de seña saldada",sql(f"select payment_status||'|'||amount_paid::int||'|'||balance_due::int from event_reservations where id='{dst}'")==f"parcial|321000|{int(tot)-321000}" and sql(f"select status from reservation_installments where reservation_id='{dst}' and installment_number=0")=="pagada",sql(f"select payment_status||'|'||amount_paid::int||'|'||balance_due::int from event_reservations where id='{dst}'"))
check("el crédito no es ingreso nuevo: no entra a facturación",sql("select count(*) from facturacion_cola")==fact0)
check("el origen no pierde su historial de pagos",sql(f"select count(*)||'|'||sum(amount)::int from reservation_payments where reservation_id='{src}'")=="1|321000")
s,d=rpc("admin_execute_camp_credit_conciliation",{"p_id":cid},admin); check("ejecutar dos veces no duplica",s==200 and d==pay and sql(f"select count(*) from reservation_payments where reservation_id='{dst}'")=="1")
s,d=srv("/rest/v1/training_camp_credit_conciliation_sources",{"conciliation_id":cid,"source_reservation_id":src,"holder_alumno_id":ALU,"amount_ars":321000,"is_cession":True}); check("el mismo saldo no se usa dos veces",s>=400,str(d)[:200])
print(f"\n{ok} verificaciones correctas, {len(fails)} fallidas"); [print(" -",f) for f in fails]; sys.exit(1 if fails else 0)
