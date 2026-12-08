"""Pruebas de acceso directo a la API para beneficios de carreras ligados a eventos.

SOLO para el backend local aislado de un borrador: se niega a correr contra cualquier otro host.
Crea usuarios, eventos y códigos FICTICIOS (example.com) y los elimina al terminar.
Uso: python3 tests/draft/event_benefits_api_test.py
"""
import json, os, subprocess, sys, urllib.request, urllib.error, secrets

URL = os.environ["SUPABASE_URL"].rstrip("/")
assert URL.startswith("http://127.0.0.1"), "Solo backend local del borrador"
SRK = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
PK = os.environ["SUPABASE_PUBLISHABLE_KEY"]
PW = secrets.token_urlsafe(18)
TAG = "ebtest"
fails = []
n = 0

def http(method, path, token=None, body=None, key=PK):
    req = urllib.request.Request(URL + path, method=method, data=None if body is None else json.dumps(body).encode())
    req.add_header("apikey", key); req.add_header("Content-Type", "application/json"); req.add_header("Prefer", "return=representation")
    if token: req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read(); return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try: return e.code, json.loads(raw)
        except Exception: return e.code, raw.decode()[:200]

def srv(method, path, body=None):
    s, b = http(method, "/rest/v1/" + path, token=SRK, key=SRK, body=body)
    assert s in (200, 201, 204), (method, path, s, b)
    return b

def sql(q):
    out = subprocess.run(["psql", "-At", "-v", "ON_ERROR_STOP=1", "-c", q], capture_output=True, text=True)
    if out.returncode: raise RuntimeError(out.stderr)
    return out.stdout.strip()

def check(name, cond, detail=""):
    global n; n += 1
    print(("ok   " if cond else "FAIL ") + name + ("" if cond else f" -> {detail}"))
    if not cond: fails.append(name)

def cleanup():
    srv("DELETE", f"events?title=like.{TAG}*")  # arrastra beneficios y códigos
    ids = sql(f"select id from alumnos where email like '{TAG}-%@example.com'").split()
    if ids:
        inl = ",".join(ids)
        srv("DELETE", f"alumno_portal_access_reviews?alumno_id=in.({inl})")
        srv("DELETE", f"suscripciones?alumno_id=in.({inl})")
        srv("DELETE", f"alumnos?id=in.({inl})")
    srv("DELETE", f"planes?nombre=like.{TAG}*")
    for uid in sql(f"select id from auth.users where email like '{TAG}-%@example.com'").split():
        srv("DELETE", f"user_roles?user_id=eq.{uid}")
        http("DELETE", f"/auth/v1/admin/users/{uid}", token=SRK, key=SRK)

def user(name):
    email = f"{TAG}-{name}@example.com"
    s, b = http("POST", "/auth/v1/admin/users", token=SRK, key=SRK, body={"email": email, "password": PW, "email_confirm": True})
    assert s in (200, 201), (s, b)
    s, t = http("POST", "/auth/v1/token?grant_type=password", body={"email": email, "password": PW})
    assert s == 200, (s, t)
    return b["id"], email, t["access_token"]

def alumno(uid, email, estado="activo"):
    return srv("POST", "alumnos", {"nombre": f"Ficticio {email[:14]}", "email": email, "user_id": uid, "estado": estado})[0]["id"]

MES_INI = sql("select date_trunc('month', current_date)::date")
MES_FIN = sql("select (date_trunc('month', current_date) + interval '1 month - 1 day')::date")
def sub(alumno_id, plan_id, **over):
    row = {"alumno_id": alumno_id, "plan_id": plan_id, "estado": "activa", "fecha_inicio": MES_INI, "fecha_fin": MES_FIN, "origen_registro": "cargado_admin", "metodo_pago": "efectivo"}
    row.update(over); srv("POST", "suscripciones", row)

def event(title, **over):
    row = {"title": f"{TAG} {title}", "date": "2099-06-01", "type": "carrera", "is_active": True, "visible_to_students": True,
           "estado_publicacion": "publicado", "status": "publicado", "image_url": "https://example.com/foto-1.jpg",
           "location": "Ciudad Ficticia", "metadata": {"registration_url": "https://example.com/inscripcion"}}
    row.update(over)
    return srv("POST", "events", row)[0]["id"]

def mine(token, event_id=None):
    return http("POST", "/rest/v1/rpc/get_my_event_benefits", token=token, body={"p_event_id": event_id} if event_id else {})

def titles(resp):
    s, b = resp
    return sorted(x["event_title"] for x in b["benefits"]) if s == 200 and isinstance(b, dict) else (s, b)

cleanup()
try:
    plan_si = srv("POST", "planes", {"nombre": f"{TAG} con beneficios", "precio": 1, "frecuencia": "mensual", "acceso_beneficios": True})[0]["id"]
    plan_no = srv("POST", "planes", {"nombre": f"{TAG} sin beneficios", "precio": 1, "frecuencia": "mensual"})[0]
    check("un plan nuevo nace sin beneficios (default false)", plan_no["acceso_beneficios"] is False)
    plan_no = plan_no["id"]

    admin_id, _, T_ADMIN = user("admin"); srv("POST", "user_roles", {"user_id": admin_id, "role": "admin"})
    U = {k: user(k) for k in ["ok", "sinplan", "vencida", "impaga", "futura", "cancelada", "inactivo", "suspendido", "sinficha"]}
    A = {k: alumno(v[0], v[1], "inactivo" if k == "inactivo" else "activo") for k, v in U.items() if k != "sinficha"}
    sub(A["ok"], plan_si)
    sub(A["sinplan"], plan_no)
    sub(A["vencida"], plan_si, estado="finalizada", fecha_inicio="2020-01-01", fecha_fin="2020-01-31")
    sub(A["impaga"], plan_si, estado="pendiente", origen_registro="renovacion_pendiente")
    sub(A["futura"], plan_si, fecha_inicio=sql("select (date_trunc('month', current_date) + interval '1 month')::date"), fecha_fin=sql("select (date_trunc('month', current_date) + interval '2 month - 1 day')::date"))
    sub(A["cancelada"], plan_si, cancelada_at="2026-01-01T00:00:00Z")
    sub(A["inactivo"], plan_si)
    sub(A["suspendido"], plan_si)
    srv("POST", "alumno_portal_access_reviews", {"alumno_id": A["suspendido"], "reason": "prueba ficticia", "authority": "prueba"})
    T_OK = U["ok"][2]

    race = event("Gran Fondo Ficticio")
    race2 = event("Segunda Carrera")
    race_nolink = event("Carrera sin link", metadata={})
    camp = event("Camp ficticio", type="camp")
    race_free = event("Carrera sin beneficio")
    n_events = int(sql(f"select count(*) from events where title like '{TAG}%'"))

    def save(token, ev, data, codes):
        return http("POST", "/rest/v1/rpc/admin_save_event_benefit", token=token, body={"p_event_id": ev, "p_data": data, "p_codes": codes})
    base = {"discount_label": "15% OFF", "conditions": "Prueba", "valid_from": "2020-01-01", "valid_until": "2099-12-31", "status": "activo"}
    codes = [{"distance_label": "100 km", "code": "FICTICIO-100"}, {"distance_label": "60 km", "code": "FICTICIO-60"}, {"distance_label": "", "code": "FICTICIO-GRAL"}]
    count = lambda t, f: len(srv("GET", f"{t}?select=id&{f}"))

    # --- Administración: un beneficio por carrera, ligado al evento
    s, bid = save(T_ADMIN, race, base, codes); check("admin activa el beneficio de una carrera con 3 códigos", s == 200 and isinstance(bid, str), (s, bid))
    s, b2 = save(T_ADMIN, race, {**base, "discount_label": "20% OFF"}, codes); check("volver a guardar actualiza el mismo beneficio (sin duplicados)", s == 200 and b2 == bid and count("event_benefits", f"event_id=eq.{race}") == 1 and count("event_benefit_codes", f"benefit_id=eq.{bid}") == 3, (s, b2))
    s, b = http("POST", "/rest/v1/event_benefits", token=T_ADMIN, body={"event_id": race, "discount_label": "x", "valid_from": "2020-01-01", "valid_until": "2099-01-01"}); check("no admite un segundo beneficio para la misma carrera", s == 409, (s, b))
    s, b = save(T_ADMIN, camp, base, codes); check("rechaza beneficio en un evento que no es carrera", s >= 400, (s, b))
    s, b = http("POST", "/rest/v1/event_benefits", token=T_ADMIN, body={"event_id": camp, "discount_label": "x", "valid_from": "2020-01-01", "valid_until": "2099-01-01"}); check("también lo rechaza por inserción directa", s >= 400, (s, b))
    s, b = save(T_ADMIN, "00000000-0000-0000-0000-000000000001", base, codes); check("rechaza una carrera inexistente (no crea eventos)", s >= 400, (s, b))
    s, b = save(T_ADMIN, race2, base, []); check("rechaza activar sin códigos", s >= 400, (s, b))
    s, b = save(T_ADMIN, race_nolink, base, codes); check("rechaza activar si la carrera no tiene link https ni enlace alternativo", s >= 400, (s, b))
    s, b = save(T_ADMIN, race_nolink, {**base, "registration_url_override": "http://example.com/x"}, codes); check("rechaza enlace alternativo que no es https", s >= 400, (s, b))
    s, b = save(T_ADMIN, race_nolink, {**base, "registration_url_override": "javascript:alert(1)"}, codes); check("rechaza enlace javascript:", s >= 400, (s, b))
    s, b = save(T_ADMIN, race2, base, [{"distance_label": "", "code": "CON ESPACIO"}]); check("rechaza códigos con espacios", s >= 400, (s, b))
    s, b = save(T_ADMIN, race2, base, [codes[0], codes[0]]); check("rechaza código duplicado", s >= 400, (s, b))
    s, b = save(T_ADMIN, race2, {**base, "valid_from": "2030-01-02", "valid_until": "2030-01-01"}, codes); check("rechaza vigencia invertida", s >= 400, (s, b))
    check("los rechazos no dejan beneficios a medias", count("event_benefits", f"event_id=in.({race2},{race_nolink},{camp})") == 0)
    s, b = save(T_ADMIN, race_nolink, {**base, "registration_url_override": "https://example.com/alternativo"}, codes[:1]); check("acepta enlace alternativo https", s == 200, (s, b))
    s, b = save(T_ADMIN, race2, {**base, "status": "borrador"}, []); check("admin guarda un borrador sin códigos", s == 200, (s, b))
    check("cargar beneficios no creó ni duplicó eventos", int(sql(f"select count(*) from events where title like '{TAG}%'")) == n_events)
    cols = sql("select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_schema='public' and table_name='event_benefits'")
    check("el beneficio no guarda título, fecha, imagen ni descripción del evento", not any(c in cols.split(",") for c in ["title", "race_name", "date", "image_url", "description"]), cols)

    # --- Alumno autorizado
    s, b = mine(T_OK)
    check("autorizado: acceso concedido", s == 200 and b["access"] is True and b["reason"] == "ok", (s, b))
    check("autorizado: una entrada por carrera, solo activas y vigentes", titles((s, b)) == [f"{TAG} Carrera sin link", f"{TAG} Gran Fondo Ficticio"], titles((s, b)))
    it = next(x for x in b["benefits"] if x["event_id"] == race)
    check("los datos vienen del evento (título, fecha, lugar, imagen)", it["event_title"] == f"{TAG} Gran Fondo Ficticio" and it["event_date"] == "2099-06-01" and it["event_location"] == "Ciudad Ficticia" and it["event_image_url"] == "https://example.com/foto-1.jpg", it)
    check("códigos exactos por distancia y en orden", [(c["distance_label"], c["code"]) for c in it["codes"]] == [("100 km", "FICTICIO-100"), ("60 km", "FICTICIO-60"), (None, "FICTICIO-GRAL")], it["codes"])
    check("usa el link de inscripción de la carrera", it["registration_url"] == "https://example.com/inscripcion", it)
    alt = next(x for x in b["benefits"] if x["event_id"] == race_nolink)
    check("usa el enlace alternativo cuando se cargó", alt["registration_url"] == "https://example.com/alternativo", alt)
    s, b = mine(T_OK, race); check("ficha: devuelve solo el beneficio de esa carrera", titles((s, b)) == [f"{TAG} Gran Fondo Ficticio"], titles((s, b)))
    s, b = mine(T_OK, race2); check("ficha de carrera con beneficio en borrador: nada", s == 200 and b["benefits"] == [], (s, b))
    s, b = mine(T_OK, camp); check("ficha de evento sin beneficio: nada", s == 200 and b["benefits"] == [], (s, b))

    # --- El evento es la única fuente
    srv("PATCH", f"events?id=eq.{race}", {"title": f"{TAG} Gran Fondo Renombrado", "image_url": "https://example.com/foto-2.jpg", "date": "2099-07-15"})
    for label, resp in [("lista", mine(T_OK)), ("ficha", mine(T_OK, race))]:
        it = next(x for x in resp[1]["benefits"] if x["event_id"] == race)
        check(f"cambiar título, imagen y fecha del evento se refleja en la {label}", it["event_title"] == f"{TAG} Gran Fondo Renombrado" and it["event_image_url"] == "https://example.com/foto-2.jpg" and it["event_date"] == "2099-07-15", it)
    srv("PATCH", f"events?id=eq.{race}", {"metadata": {"registration_url": "https://example.com/nueva-inscripcion"}})
    check("cambiar el link de la carrera se refleja", next(x for x in mine(T_OK)[1]["benefits"] if x["event_id"] == race)["registration_url"] == "https://example.com/nueva-inscripcion")
    srv("PATCH", f"events?id=eq.{race}", {"metadata": {"registration_url": "http://example.com/inseguro"}})
    check("si el link de la carrera deja de ser https, no se entrega enlace", next(x for x in mine(T_OK)[1]["benefits"] if x["event_id"] == race)["registration_url"] is None)
    srv("PATCH", f"events?id=eq.{race}", {"metadata": {"registration_url": "https://example.com/inscripcion"}})

    # --- Publicación / visibilidad del evento
    for label, patch, restore in [("oculto para alumnos", {"visible_to_students": False}, {"visible_to_students": True}),
                                  ("inactivo", {"is_active": False}, {"is_active": True}),
                                  ("en borrador", {"estado_publicacion": "borrador"}, {"estado_publicacion": "publicado"}),
                                  ("que deja de ser carrera", {"type": "otro"}, {"type": "carrera"})]:
        srv("PATCH", f"events?id=eq.{race}", patch)
        l, f = mine(T_OK), mine(T_OK, race)
        check(f"evento {label}: el beneficio desaparece de lista y ficha", l[0] == 200 and all(x["event_id"] != race for x in l[1]["benefits"]) and f[1]["benefits"] == [], (l, f))
        srv("PATCH", f"events?id=eq.{race}", restore)
    check("al volver a publicar reaparece", any(x["event_id"] == race for x in mine(T_OK)[1]["benefits"]))

    # --- Lecturas y escrituras directas del alumno autorizado
    for tbl in ["event_benefits", "event_benefit_codes"]:
        s, b = http("GET", f"/rest/v1/{tbl}?select=*", token=T_OK); check(f"autorizado: lectura directa de {tbl} no devuelve filas", s == 200 and b == [], (s, b))
    s, b = save(T_OK, race2, base, codes); check("autorizado: no puede guardar por RPC", s in (401, 403), (s, b))
    s, b = http("POST", "/rest/v1/event_benefits", token=T_OK, body={"event_id": race_free, "discount_label": "x", "valid_from": "2020-01-01", "valid_until": "2099-01-01"}); check("autorizado: no puede insertar", s in (401, 403) and count("event_benefits", f"event_id=eq.{race_free}") == 0, (s, b))
    http("PATCH", f"/rest/v1/event_benefits?id=eq.{bid}", token=T_OK, body={"status": "borrador"}); check("autorizado: no puede modificar", count("event_benefits", f"id=eq.{bid}&status=eq.activo") == 1)
    http("DELETE", f"/rest/v1/event_benefit_codes?benefit_id=eq.{bid}", token=T_OK); check("autorizado: no puede borrar códigos", count("event_benefit_codes", f"benefit_id=eq.{bid}") == 3)

    # --- No autorizados (deniega por defecto)
    expected = {"sinplan": "sin_plan_con_beneficios", "vencida": "sin_plan_con_beneficios", "impaga": "sin_plan_con_beneficios", "futura": "sin_plan_con_beneficios",
                "cancelada": "sin_plan_con_beneficios", "inactivo": "ficha_no_activa", "suspendido": None, "sinficha": "sin_ficha"}
    for k, reason in expected.items():
        for label, resp in [("lista", mine(U[k][2])), ("ficha", mine(U[k][2], race))]:
            s, b = resp
            if reason is None:
                check(f"{k}/{label}: sin códigos (acceso suspendido)", "FICTICIO" not in json.dumps(b) and (s >= 400 or b["access"] is False), (s, b))
            else:
                check(f"{k}/{label}: denegado ({reason}) y sin códigos", s == 200 and b == {"access": False, "reason": reason, "benefits": []}, (s, b))
        s, b = http("GET", "/rest/v1/event_benefit_codes?select=code", token=U[k][2]); check(f"{k}: lectura directa sin códigos", "FICTICIO" not in json.dumps(b), (s, b))

    # --- Anónimo
    for label, body in [("lista", {}), ("ficha", {"p_event_id": race})]:
        s, b = http("POST", "/rest/v1/rpc/get_my_event_benefits", body=body); check(f"anónimo/{label}: rechazado y sin códigos", s in (401, 403, 404) and "FICTICIO" not in json.dumps(b), (s, b))
    s, b = http("POST", "/rest/v1/rpc/student_benefits_access_reason", body={}); check("anónimo: no puede consultar el derecho", s in (401, 403, 404), (s, b))
    s, b = save(None, race2, base, codes); check("anónimo: no puede guardar", s in (401, 403, 404), (s, b))
    for tbl in ["event_benefits", "event_benefit_codes"]:
        s, b = http("GET", f"/rest/v1/{tbl}?select=*"); check(f"anónimo: {tbl} inaccesible y sin códigos", (s in (401, 403) or b == []) and "FICTICIO" not in json.dumps(b), (s, b))
    s, b = http("GET", f"/rest/v1/events?select=*&id=eq.{race}"); check("el evento público no expone códigos ni descuento", s == 200 and "FICTICIO" not in json.dumps(b) and "15% OFF" not in json.dumps(b) and "20% OFF" not in json.dumps(b), (s, b))

    # --- Catálogo anterior retirado
    for tbl in ["race_benefits", "race_benefit_codes"]:
        s, b = http("GET", f"/rest/v1/{tbl}?select=*", token=T_ADMIN); check(f"catálogo anterior {tbl}: bloqueado incluso para admin", s in (401, 403, 404), (s, b))
    s, b = http("POST", "/rest/v1/rpc/get_my_race_benefits", token=T_OK, body={}); check("la consulta anterior ya no existe", s == 404, (s, b))

    # --- Vigencia inclusiva en fecha de Argentina
    hoy = sql("select (now() at time zone 'America/Argentina/Buenos_Aires')::date")
    ayer = sql("select (now() at time zone 'America/Argentina/Buenos_Aires')::date - 1")
    manana = sql("select (now() at time zone 'America/Argentina/Buenos_Aires')::date + 1")
    has = lambda: any(x["event_id"] == race for x in mine(T_OK)[1]["benefits"])
    save(T_ADMIN, race, {**base, "valid_from": hoy, "valid_until": hoy}, codes); check("vigente el mismo día de inicio y de fin", has())
    save(T_ADMIN, race, {**base, "valid_until": ayer}, codes); check("vencido ayer: no se ve", not has())
    save(T_ADMIN, race, {**base, "valid_from": manana}, codes); check("empieza mañana: no se ve", not has())
    save(T_ADMIN, race, {**base, "status": "borrador"}, codes); check("en borrador: no se ve", not has())
    save(T_ADMIN, race, base, codes); check("activo y vigente: se ve", has())

    # --- Permiso del plan y vista del admin
    srv("PATCH", f"planes?id=eq.{plan_si}", {"acceso_beneficios": False})
    s, b = mine(T_OK); check("si el plan pierde el permiso, el alumno pierde el acceso", s == 200 and b["access"] is False and b["benefits"] == [], (s, b))
    srv("PATCH", f"planes?id=eq.{plan_si}", {"acceso_beneficios": True})
    s, b = mine(T_ADMIN); check("admin ve la misma vista que el alumno (solo activos, vigentes y publicados)", s == 200 and b["reason"] == "admin" and len(b["benefits"]) == 2, (s, b))
    s, b = http("GET", "/rest/v1/event_benefits?select=id,status", token=T_ADMIN); check("admin lee todos los beneficios, incluido el borrador", s == 200 and len(b) == 3, (s, b))

    # --- Eliminar
    s, _ = http("DELETE", f"/rest/v1/event_benefits?event_id=eq.{race_nolink}", token=T_ADMIN); check("admin elimina un beneficio y sus códigos; la carrera queda", s in (200, 204) and count("event_benefits", f"event_id=eq.{race_nolink}") == 0 and count("events", f"id=eq.{race_nolink}") == 1)
    srv("DELETE", f"events?id=eq.{race}"); check("eliminar la carrera elimina su beneficio y códigos", count("event_benefits", f"id=eq.{bid}") == 0 and count("event_benefit_codes", f"benefit_id=eq.{bid}") == 0)
finally:
    cleanup()
    left = sql(f"select (select count(*) from events where title like '{TAG}%') + (select count(*) from alumnos where email like '{TAG}-%') + (select count(*) from auth.users where email like '{TAG}-%') + (select count(*) from planes where nombre like '{TAG}%')")
    check("limpieza: no quedan datos de prueba", left == "0" and len(srv("GET", "event_benefits?select=id")) == 0, left)

print(f"\n{n - len(fails)}/{n} verificaciones correctas")
sys.exit(1 if fails else 0)
