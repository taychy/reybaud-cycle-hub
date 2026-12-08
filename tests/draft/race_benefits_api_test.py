"""Pruebas de acceso directo a la API para beneficios de carreras.

SOLO para el backend local aislado de un borrador: se niega a correr contra cualquier otro host.
Crea usuarios y datos FICTICIOS (example.com, códigos inventados) y los elimina al terminar.
Uso: python3 tests/draft/race_benefits_api_test.py
"""
import json, os, subprocess, sys, urllib.request, urllib.error, secrets

URL = os.environ["SUPABASE_URL"].rstrip("/")
assert URL.startswith("http://127.0.0.1"), "Solo backend local del borrador"
SRK = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
PK = os.environ["SUPABASE_PUBLISHABLE_KEY"]
PW = secrets.token_urlsafe(18)
TAG = "rbtest"
fails = []
n = 0

def http(method, path, token=None, body=None, key=PK):
    req = urllib.request.Request(URL + path, method=method, data=None if body is None else json.dumps(body).encode())
    req.add_header("apikey", key); req.add_header("Content-Type", "application/json")
    if token: req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read(); return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try: return e.code, json.loads(raw)
        except Exception: return e.code, raw.decode()[:200]

def sql(q):
    out = subprocess.run(["psql", "-At", "-v", "ON_ERROR_STOP=1", "-c", q], capture_output=True, text=True)
    if out.returncode: raise RuntimeError(out.stderr)
    return out.stdout.strip()

def count(tbl, flt):
    s_, b_ = http("GET", f"/rest/v1/{tbl}?select=id&{flt}", token=SRK, key=SRK)
    assert s_ == 200, (s_, b_)
    return len(b_)

def check(name, cond, detail=""):
    global n; n += 1
    print(("ok   " if cond else "FAIL ") + name + ("" if cond else f" -> {detail}"))
    if not cond: fails.append(name)

def rm(path):
    s_, b_ = http("DELETE", "/rest/v1/" + path, token=SRK, key=SRK)
    assert s_ in (200, 204), (path, s_, b_)

def cleanup():
    rm(f"race_benefits?race_name=like.{TAG}*")
    ids = sql(f"select id from alumnos where email like '{TAG}-%@example.com'").split()
    if ids:
        inl = ",".join(ids)
        rm(f"alumno_portal_access_reviews?alumno_id=in.({inl})")
        rm(f"suscripciones?alumno_id=in.({inl})")
        rm(f"alumnos?id=in.({inl})")
    rm(f"planes?nombre=like.{TAG}*")
    for uid in sql(f"select id from auth.users where email like '{TAG}-%@example.com'").split():
        rm(f"user_roles?user_id=eq.{uid}")
        http("DELETE", f"/auth/v1/admin/users/{uid}", token=SRK, key=SRK)

def user(name):
    email = f"{TAG}-{name}@example.com"
    s, b = http("POST", "/auth/v1/admin/users", token=SRK, key=SRK, body={"email": email, "password": PW, "email_confirm": True})
    assert s in (200, 201), (s, b)
    s, t = http("POST", "/auth/v1/token?grant_type=password", body={"email": email, "password": PW})
    assert s == 200, (s, t)
    return b["id"], email, t["access_token"]

def alumno(uid, email, estado="activo"):
    return sql(f"insert into alumnos (nombre, email, user_id, estado) values ('Ficticio {email[:12]}', '{email}', '{uid}', '{estado}') returning id").split()[0]

def sub(alumno_id, plan_id, estado="activa", ini="current_date - 5", fin="current_date + 20", origen="cargado_admin", extra=""):
    sql(f"insert into suscripciones (alumno_id, plan_id, estado, fecha_inicio, fecha_fin, origen_registro, metodo_pago{', cancelada_at' if extra else ''}) values ('{alumno_id}','{plan_id}','{estado}',{ini},{fin},'{origen}','efectivo'{extra})")

cleanup()
try:
    plan_si = sql(f"insert into planes (nombre, precio, frecuencia, acceso_beneficios) values ('{TAG} con beneficios', 1, 'mensual', true) returning id").split()[0]
    plan_no = sql(f"insert into planes (nombre, precio, frecuencia) values ('{TAG} sin beneficios', 1, 'mensual') returning id").split()[0]
    check("el plan nuevo nace sin beneficios (default false)", sql(f"select acceso_beneficios from planes where id='{plan_no}'") == "f")

    admin_id, _, T_ADMIN = user("admin"); sql(f"insert into user_roles (user_id, role) values ('{admin_id}','admin')")
    U = {}
    for name in ["ok", "sinplan", "vencida", "impaga", "futura", "cancelada", "inactivo", "suspendido", "sinficha"]:
        U[name] = user(name)
    A = {k: alumno(v[0], v[1], "inactivo" if k == "inactivo" else "activo") for k, v in U.items() if k != "sinficha"}
    sub(A["ok"], plan_si)
    sub(A["sinplan"], plan_no)
    sub(A["vencida"], plan_si, estado="finalizada", ini="current_date - 40", fin="current_date - 1")
    sub(A["impaga"], plan_si, estado="pendiente", origen="renovacion_pendiente")
    sub(A["futura"], plan_si, ini="(date_trunc('month', current_date) + interval '1 month')::date", fin="(date_trunc('month', current_date) + interval '2 month - 1 day')::date")
    print("     (fixture futura:", sql(f"select fecha_inicio, fecha_fin, estado from suscripciones where alumno_id='{A['futura']}'"), ")")
    sub(A["cancelada"], plan_si, extra=", now()")
    sub(A["inactivo"], plan_si)
    sub(A["suspendido"], plan_si)
    s, b = http("POST", "/rest/v1/alumno_portal_access_reviews", token=SRK, key=SRK, body={"alumno_id": A["suspendido"], "reason": "prueba ficticia", "authority": "prueba"})
    assert s in (200, 201), (s, b)

    # --- Admin: alta por RPC
    def save(token, data, codes, pid=None):
        return http("POST", "/rest/v1/rpc/admin_save_race_benefit", token=token, body={"p_id": pid, "p_data": data, "p_codes": codes})
    base = {"race_name": f"{TAG} Gran Fondo Ficticio", "description": "Prueba", "discount_label": "15% OFF", "valid_from": "2020-01-01", "valid_until": "2099-12-31", "registration_url": "https://example.com/inscripcion", "status": "activo"}
    codes = [{"distance_label": "100 km", "code": "FICTICIO-100"}, {"distance_label": "60 km", "code": "FICTICIO-60"}]
    s, vig = save(T_ADMIN, base, codes); check("admin crea beneficio activo con 2 códigos", s == 200 and isinstance(vig, str), (s, vig))
    s, b = save(T_ADMIN, {**base, "race_name": f"{TAG} Borrador", "status": "borrador"}, codes); check("admin crea borrador", s == 200, (s, b))
    s, b = save(T_ADMIN, {**base, "race_name": f"{TAG} Vencido", "valid_until": "2020-12-31"}, codes); check("admin crea beneficio vencido", s == 200, (s, b))
    s, b = save(T_ADMIN, {**base, "race_name": f"{TAG} Futuro", "valid_from": "2099-01-01"}, codes); check("admin crea beneficio futuro", s == 200, (s, b))
    s, b = save(T_ADMIN, {**base, "race_name": f"{TAG} http", "registration_url": "http://example.com/x"}, codes); check("rechaza enlace que no es https", s >= 400, (s, b))
    s, b = save(T_ADMIN, {**base, "race_name": f"{TAG} js", "registration_url": "javascript:alert(1)"}, codes); check("rechaza enlace javascript:", s >= 400, (s, b))
    s, b = save(T_ADMIN, {**base, "race_name": f"{TAG} sin codigos"}, []); check("rechaza activar sin códigos", s >= 400, (s, b))
    s, b = save(T_ADMIN, {**base, "race_name": f"{TAG} sin url", "registration_url": ""}, codes); check("rechaza activar sin enlace", s >= 400, (s, b))
    s, b = save(T_ADMIN, {**base, "race_name": f"{TAG} rango", "valid_from": "2030-01-02", "valid_until": "2030-01-01"}, codes); check("rechaza vigencia invertida", s >= 400, (s, b))
    s, b = save(T_ADMIN, {**base, "race_name": f"{TAG} dup"}, codes + [codes[0]]); check("rechaza código duplicado", s >= 400, (s, b))
    s, b = save(T_ADMIN, {**base, "race_name": f"{TAG} evento", "event_id": "00000000-0000-0000-0000-000000000001"}, codes); check("rechaza evento inexistente", s >= 400, (s, b))
    check("los rechazos no dejan filas a medias", count("race_benefits", f"race_name=like.{TAG}*") == 4)
    s, b = save(T_ADMIN, {**base, "discount_label": "20% OFF"}, codes[:1], pid=vig); check("admin edita y reemplaza códigos", s == 200 and count("race_benefit_codes", f"benefit_id=eq.{vig}") == 1, (s, b))
    save(T_ADMIN, {**base, "discount_label": "20% OFF"}, codes, pid=vig)
    s, b = http("GET", "/rest/v1/race_benefits?select=race_name,status", token=T_ADMIN); check("admin lista los 4 (incluye borrador y vencidos)", s == 200 and len(b) == 4, (s, b))

    # --- Alumno autorizado
    T_OK = U["ok"][2]
    s, b = http("POST", "/rest/v1/rpc/get_my_race_benefits", token=T_OK, body={})
    names = [x["race_name"] for x in (b or {}).get("benefits", [])] if s == 200 else []
    check("autorizado: acceso concedido", s == 200 and b["access"] is True and b["reason"] == "ok", (s, b))
    check("autorizado: ve solo el activo y vigente", names == [f"{TAG} Gran Fondo Ficticio"], names)
    check("autorizado: recibe los 2 códigos por distancia", s == 200 and [c["code"] for c in b["benefits"][0]["codes"]] == ["FICTICIO-100", "FICTICIO-60"], b)
    for tbl in ["race_benefits", "race_benefit_codes"]:
        s, b = http("GET", f"/rest/v1/{tbl}?select=*", token=T_OK); check(f"autorizado: lectura directa de {tbl} no devuelve filas", s == 200 and b == [], (s, b))
    s, b = save(T_OK, {**base, "race_name": f"{TAG} intruso"}, codes); check("autorizado: no puede crear por RPC", s in (401, 403), (s, b))
    s, b = http("POST", "/rest/v1/race_benefits", token=T_OK, body={"race_name": f"{TAG} intruso2", "discount_label": "x", "valid_from": "2020-01-01", "valid_until": "2099-01-01"}); check("autorizado: no puede insertar en la tabla", s in (401, 403), (s, b))
    s, b = http("PATCH", f"/rest/v1/race_benefits?id=eq.{vig}", token=T_OK, body={"status": "borrador"}); check("autorizado: no puede modificar", count("race_benefits", f"id=eq.{vig}&status=eq.activo") == 1, (s, b))
    s, b = http("DELETE", f"/rest/v1/race_benefit_codes?benefit_id=eq.{vig}", token=T_OK); check("autorizado: no puede borrar códigos", count("race_benefit_codes", f"benefit_id=eq.{vig}") == 2, (s, b))

    # --- No autorizados (deniega por defecto)
    expected = {"sinplan": "sin_plan_con_beneficios", "vencida": "sin_plan_con_beneficios", "impaga": "sin_plan_con_beneficios", "futura": "sin_plan_con_beneficios",
                "cancelada": "sin_plan_con_beneficios", "inactivo": "ficha_no_activa", "suspendido": None, "sinficha": "sin_ficha"}
    for k, reason in expected.items():
        s, b = http("POST", "/rest/v1/rpc/get_my_race_benefits", token=U[k][2], body={})
        if reason is None:
            check(f"{k}: sin códigos (portal suspendido)", (s >= 400) or (b["access"] is False and b["benefits"] == []), (s, b))
        else:
            check(f"{k}: denegado ({reason}) y sin códigos", s == 200 and b == {"access": False, "reason": reason, "benefits": []}, (s, b))
        s, b = http("GET", "/rest/v1/race_benefit_codes?select=code", token=U[k][2]); check(f"{k}: lectura directa sin códigos", "FICTICIO" not in json.dumps(b), (s, b))

    # --- Anónimo
    s, b = http("POST", "/rest/v1/rpc/get_my_race_benefits", body={}); check("anónimo: la consulta de beneficios es rechazada", s in (401, 403, 404), (s, b))
    s, b = http("POST", "/rest/v1/rpc/race_benefits_access_reason", body={}); check("anónimo: no puede consultar el derecho", s in (401, 403, 404), (s, b))
    s, b = save(None, base, codes); check("anónimo: no puede crear", s in (401, 403, 404), (s, b))
    for tbl in ["race_benefits", "race_benefit_codes"]:
        s, b = http("GET", f"/rest/v1/{tbl}?select=*"); check(f"anónimo: {tbl} inaccesible", s in (401, 403) or b == [], (s, b)); check(f"anónimo: {tbl} sin códigos en la respuesta", "FICTICIO" not in json.dumps(b), b)

    # --- Vencimiento y estado en vivo
    save(T_ADMIN, {**base, "discount_label": "20% OFF", "valid_until": "2020-12-31"}, codes, pid=vig)
    s, b = http("POST", "/rest/v1/rpc/get_my_race_benefits", token=T_OK, body={}); check("al vencer deja de verse", s == 200 and b["benefits"] == [], (s, b))
    hoy = sql("select (now() at time zone 'America/Argentina/Buenos_Aires')::date")
    save(T_ADMIN, {**base, "valid_from": hoy, "valid_until": hoy}, codes, pid=vig)
    s, b = http("POST", "/rest/v1/rpc/get_my_race_benefits", token=T_OK, body={}); check("vigente el mismo día de inicio y fin (fecha de Argentina)", s == 200 and len(b["benefits"]) == 1, (s, b))
    save(T_ADMIN, {**base, "status": "borrador"}, codes, pid=vig)
    s, b = http("POST", "/rest/v1/rpc/get_my_race_benefits", token=T_OK, body={}); check("al pasar a borrador deja de verse", s == 200 and b["benefits"] == [], (s, b))
    save(T_ADMIN, base, codes, pid=vig)
    http("PATCH", f"/rest/v1/planes?id=eq.{plan_si}", token=SRK, key=SRK, body={"acceso_beneficios": False})
    s, b = http("POST", "/rest/v1/rpc/get_my_race_benefits", token=T_OK, body={}); check("si el plan pierde el permiso, el alumno pierde el acceso", s == 200 and b["access"] is False, (s, b))
    http("PATCH", f"/rest/v1/planes?id=eq.{plan_si}", token=SRK, key=SRK, body={"acceso_beneficios": True})
    s, b = http("POST", "/rest/v1/rpc/get_my_race_benefits", token=T_ADMIN, body={}); check("admin ve la vista de alumno (activos y vigentes)", s == 200 and b["reason"] == "admin" and len(b["benefits"]) == 1, (s, b))
    s, _ = http("DELETE", f"/rest/v1/race_benefits?id=eq.{vig}", token=T_ADMIN); check("admin elimina y arrastra sus códigos", s in (200, 204) and count("race_benefit_codes", f"benefit_id=eq.{vig}") == 0)
finally:
    cleanup()
    left = sql(f"select (select count(*) from alumnos where email like '{TAG}-%') + (select count(*) from auth.users where email like '{TAG}-%')")
    check("limpieza: no quedan datos de prueba", left == "0" and count("race_benefits", f"race_name=like.{TAG}*") == 0, left)

print(f"\n{n - len(fails)}/{n} verificaciones correctas")
sys.exit(1 if fails else 0)
