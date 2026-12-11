"""Opción B: prueba del script de configuración (recordatorios + condiciones v3 sin vencimiento).
1) Ejecuta el script real sobre COPIAS temporales (no toca nada) y revisa el resultado.
2) Carga ese resultado solo en los viajes de ejemplo del borrador aislado y prueba una reserva nueva.
Uso: python3 tests/trip-native-flow/terms_v3.py"""
import json, os, re, secrets, subprocess, sys, urllib.request, uuid
URL=os.environ.get("DRAFT_BACKEND_URL","http://127.0.0.1:8001"); KEY=os.environ["SUPABASE_PUBLISHABLE_KEY"]; SRK=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
assert "127.0.0.1" in URL or "localhost" in URL, "solo backend local del borrador"
FULL,MINI="408a8eb8-fb62-4a50-ad6d-040bd5716797","5380df24-6bbf-4d25-81cd-a1ab2b41bd94"; IND="4f36e4ea-0684-4112-af4b-c64fb2cfd821"
V2,V3="san-luis-asistida-20261129-v2","san-luis-eventos-viajes-v3"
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
def psql(q):
    r=subprocess.run(["psql","-AtX","-v","ON_ERROR_STOP=1"],input=q,capture_output=True,text=True); return r.returncode,r.stdout.strip(),r.stderr.strip()
script=open("sql/pending/trip_native_flow_config_after_approval.sql").read()
T=["events","event_package_payment_plan_installments","event_package_payment_plans","event_packages"]
def on_copies(sql_text,approved,from_v2=True):
    s=sql_text
    for t in T: s=s.replace("public."+t+" ","pg_temp."+t+" ")
    assert "public." not in re.sub(r"--.*","",s), "el script toca algo fuera de las copias"
    if approved: s=s.replace("approved boolean := false","approved boolean := true")
    pre="".join(f"create temp table {t} as select * from public.{t};" for t in T)
    pre+=f"update pg_temp.event_package_payment_plan_installments i set reminders_config='[]' from pg_temp.event_package_payment_plans p join pg_temp.event_packages k on k.id=p.package_id where p.id=i.plan_id and k.event_id in ('{FULL}','{MINI}');"
    if not from_v2: pre+=s
    post=f"select jsonb_build_object('ev',(select jsonb_object_agg(id,metadata) from pg_temp.events where id in ('{FULL}','{MINI}')),'rem',(select jsonb_agg(distinct jsonb_build_array(i.numero=p.cantidad_cuotas,i.reminders_config)) from pg_temp.event_package_payment_plan_installments i join pg_temp.event_package_payment_plans p on p.id=i.plan_id join pg_temp.event_packages k on k.id=p.package_id where k.event_id in ('{FULL}','{MINI}')),'otros',(select md5(jsonb_agg(metadata order by id)::text) from pg_temp.events where id not in ('{FULL}','{MINI}')));"
    return psql(pre+s+post)
cur=json.loads(psql(f"select jsonb_object_agg(id,metadata) from events where id in ('{FULL}','{MINI}')")[1])
orig={e:(m if m["assisted_sale"]["terms"]["version"]==V2 else None) for e,m in cur.items()}
if not all(orig.values()):  # el borrador ya tiene v3 cargada por una corrida anterior: se reconstruye la v2 desde su propio historial
    for e,m in cur.items():
        h=[x for x in m["assisted_sale"]["terms"]["history"] if x["version"]==V2][-1]; m=json.loads(json.dumps(m)); m["assisted_sale"]["terms"].update(version=V2,text=h["text"]); m["assisted_sale"]["terms"].pop("history",None)
        http(f"/rest/v1/events?id=eq.{e}",{"metadata":m},SRK,"PATCH",key=SRK); orig[e]=m
print("1) Script real sobre copias temporales")
rc,out,err=on_copies(script,False); check("sin aprobación explícita el script no aplica nada",rc!=0 and "pendiente de aprobación" in err,err[:200])
rc,out,err=on_copies(script,True); check("con aprobación corre completo",rc==0,err[:300]); res=json.loads(out.splitlines()[-1]) if rc==0 else sys.exit(1)
rc2,_,err2=on_copies(script,True,from_v2=False); check("segunda ejecución se detiene sin cambiar nada",rc2!=0 and "Se esperaban 2" in err2,err2[:200])
check("recordatorios como octubre: 7 y 2 días antes, el día, 3 y 7 después (última cuota suma 14 antes)",sorted(map(json.dumps,res["rem"]))==sorted(map(json.dumps,[[False,[-7,-2,0,3,7]],[True,[-14,-7,-2,0,3,7]]])),str(res["rem"]))
check("otros viajes sin cambios",res["otros"]==psql(f"select md5(jsonb_agg(metadata order by id)::text) from events where id not in ('{FULL}','{MINI}')")[1])
new_p=re.search(r"new_p text := '([^']+)'",script).group(1); old_p=re.search(r"old_p text := '([^']+)'",script).group(1)
for e,name in ((FULL,"Full"),(MINI,"Mini")):
    m=res["ev"][e]; t=m["assisted_sale"]["terms"]; o=orig[e]["assisted_sale"]["terms"]
    check(f"{name}: versión v3",t["version"]==V3)
    check(f"{name}: sin plazo de 48 h ni caducidad",not re.search(r"48 ?h|caduc|plazas por \d|vencer su vigencia|después del vencimiento",t["text"],re.I))
    check(f"{name}: dice sin vencimiento automático",new_p in t["text"] and "sin vencimiento automático" in t["text"])
    check(f"{name}: solo cambió ese párrafo",t["text"].replace(new_p,old_p)==o["text"])
    check(f"{name}: conserva seña, cupo, efectivo por administración, seguro e identidad",all(x in t["text"] for x in ("Seña 30%; cuota 35%","La reserva se confirma al acreditar la seña","Inventario físico único compartido","El efectivo se acredita solo por administración con constancia","Seguro de accidentes personales","La aceptación se guarda con identidad declarada")))
    check(f"{name}: la v2 queda archivada íntegra",t["history"][-1]["version"]==V2 and t["history"][-1]["text"]==o["text"])
    a=json.loads(json.dumps(m)); a["assisted_sale"].pop("terms"); b=json.loads(json.dumps(orig[e])); b["assisted_sale"].pop("terms"); check(f"{name}: el resto de la configuración no cambia",a==b)
print("2) Resultado cargado solo en los viajes de ejemplo del borrador")
snap=lambda: psql(f"select md5(coalesce(string_agg(b.id::text||md5(b.terms_snapshot::text),',' order by b.id),'')) from trip_assisted_bookings b; select md5(coalesce(string_agg(r.id::text||md5(coalesce(r.terminos_snapshot::text,''))||coalesce(r.terminos_aceptados_at::text,''),',' order by r.id),'')) from event_reservations r where r.event_id in ('{FULL}','{MINI}')")[1]
before=snap()
for e in (FULL,MINI): http(f"/rest/v1/events?id=eq.{e}",{"metadata":res["ev"][e]},SRK,"PATCH",key=SRK)
check("condiciones y constancias ya aceptadas intactas",snap()==before)
off=rpc("get_trip_assisted_offer",{"p_event_id":MINI,"p_package_id":IND})[1]; check("la oferta pública muestra v3",off["terms"]["version"]==V3 and "48 horas" not in off["terms"]["text"])
def book(v):
    bid=str(uuid.uuid4()); em=f"v3-{secrets.token_hex(3)}@example.com"
    s,d=rpc("submit_trip_assisted_booking",{"p_booking_id":bid,"p_secret":secrets.token_hex(32),"p_event_id":MINI,"p_package_id":IND,"p_attendees":[{"firstName":"Condiciones","lastName":"Prueba","email":em}],"p_email":em,"p_phone":"1100000000","p_terms_version":v,"p_accept":True}); return bid,s,d
b,s,d=book(V2); check("no se puede aceptar la versión anterior en una reserva nueva",s>=400,str(d)[:150])
b,s,d=book(V3); check("reserva nueva con v3",s==200,str(d)[:200])
check("la constancia nueva guarda el texto v3 íntegro",psql(f"select terms_snapshot->>'version'='{V3}' and position('48 horas' in terms_snapshot->>'text')=0 and position('sin vencimiento automático' in terms_snapshot->>'text')>0 from trip_assisted_bookings where id='{b}'")[1]=="t")
admin=http("/auth/v1/token?grant_type=password",{"email":"demo@example.com","password":"demo-borrador-2027"})[1]["access_token"]
rpc("admin_cancel_trip_assisted_booking",{"p_booking_id":b,"p_note":"Fin de la prueba de condiciones"},admin)
print(f"\n{ok} verificaciones correctas, {len(fails)} fallidas"); [print(" -",f) for f in fails]; sys.exit(1 if fails else 0)
