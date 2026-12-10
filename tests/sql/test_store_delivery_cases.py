"""Run against an empty, disposable local PostgreSQL DB using PGPORT/PGUSER/PGDATABASE."""
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import uuid

root = Path(__file__).resolve().parents[2]
def sql(statement, fail=False):
    proc = subprocess.run(["psql", "-XAt", "-h", "127.0.0.1", "-v", "ON_ERROR_STOP=1"], input=statement, text=True, capture_output=True)
    if (proc.returncode != 0) != fail:
        raise RuntimeError(proc.stderr + statement[:400])
    return proc.stdout.strip().splitlines()[-1] if proc.stdout.strip() else ""

def read(path):
    return (root / path).read_text()

if os.getenv("PGDATABASE") != "delivery_test":
    raise SystemExit("Set PGDATABASE=delivery_test (empty, local only).")
setup = read("tests/sql/store_cambio_corrections_isolated.sql").split("-- Actual production stock")[0]
sql(setup)
stock = read("drizzle/migrations/0009_stock_negativo_y_sustitucion_falta_stock.sql").split("-- A.2)")[0]
sql(stock)
sql(read("drizzle/migrations/0093_store_cambio_audited_corrections.sql"))
sql("""
CREATE TYPE cambio_motivo AS ENUM('talle','color','otro','defecto');
CREATE TYPE cambio_estado AS ENUM('solicitado','aprobado','en_deposito','listo_retiro','entregado','cancelado','rechazado','devolucion_solicitada');
ALTER TABLE store_cambios ALTER COLUMN estado TYPE cambio_estado USING estado::cambio_estado;
CREATE TABLE alumnos(id uuid primary key,user_id uuid);
CREATE TABLE store_orders(id uuid primary key,alumno_id uuid,status text);
CREATE TABLE store_order_items(id uuid primary key,order_id uuid,product_id uuid,quantity int,variant_selection jsonb);
ALTER TABLE store_products ADD is_combo boolean DEFAULT false, ADD no_admite_cambio boolean DEFAULT false, ADD is_preorder boolean, ADD preorder_status text, ADD preorder_variants jsonb;
ALTER TABLE store_cambios ADD order_id uuid, ADD compra_id uuid, ADD cerrado_at timestamptz, ADD reemplazo_estado text default 'sin_definir', ADD preparado_por uuid, ADD metodo_preparacion cambio_metodo, ADD metodo_entrega_reemplazo cambio_metodo;
""")
def fn(path, prefix, end):
    src = read(path); a = src.index("CREATE OR REPLACE FUNCTION public."+prefix)
    return src[a:src.index(end,src.index("AS $",a))+len(end)]
sql(fn("supabase/migrations/20260620215230_325dbc14-2d27-4633-b921-1c4cacbaf0c0.sql","_build_variant_key","END;\n$$;"))
sql(fn("supabase/migrations/20261010190000_cambio_desde_venta_y_prueba_alumno.sql","request_cambio_indumentaria","END;\n$function$;"))
sql(read("supabase/migrations/20261010175500_preparar_cambio_sin_variante_predefinida.sql"))
sql(read("drizzle/migrations/0153_store_delivery_cases.sql"))
def uid(): return str(uuid.uuid4())
student,staff,admin,other,p,alt = [uid() for _ in range(6)]
def as_user(actor, statement, fail=False):
    return sql(f"SET test.actor='{actor}'; "+statement,fail)
def product(pid):
    sql(f"""INSERT INTO store_products(id,name,variants,variant_stock) VALUES('{pid}','Jersey',
    '[{{"name":"Talle","options":["S","M"]}},{{"name":"Color","options":["Negro","Blanco"]}}]',
    '{{"Talle:S|Color:Negro":5,"Talle:M|Color:Blanco":9}}')""")
product(p); product(alt)
sql(f"INSERT INTO alumnos VALUES('{student}','{student}'); INSERT INTO user_roles VALUES('{staff}','deposito'),('{admin}','admin'); INSERT INTO admin_profiles(user_id,role,status) VALUES('{admin}','admin','active')")
orig='{"Talle":"S","Color":"Negro"}'; new='{"Talle":"M","Color":"Blanco"}'
def sale(status):
    o,i=uid(),uid()
    sql(f"""INSERT INTO store_orders VALUES('{o}','{student}','{status}'); INSERT INTO store_order_items VALUES('{i}','{o}','{p}',1,'{orig}');
    INSERT INTO stock_movements(order_id,order_item_id,product_id,tipo,cantidad,variante) VALUES('{o}','{i}','{p}','egreso',1,'Talle:S|Color:Negro');""")
    return o,i
def exchange(o):
    x=uid()
    sql(f"INSERT INTO store_cambios(id,order_id,tipo,estado,producto_id,variante_origen) VALUES('{x}','{o}','cambio','aprobado','{p}','{orig}')")
    return x
def open_case(i,k,v,request,ex=None,qty=1):
    return f"SELECT store_open_delivery_case('{i}','{k}',{qty},"+("NULL" if v is None else f"'{v}'")+f",'{request}',"+(f"'{ex}'" if ex else "NULL")+")"
def resolve(c,k): return f"SELECT store_resolve_delivery_case('{c}','{k}')"
o,i=sale("en_camioneta"); request=uid(); stmt=open_case(i,'previo',new,request)
as_user(other,stmt,True)
as_user(student,open_case(i,'previo','{"Color":"Blanco"}',uid()),True)
with ThreadPoolExecutor(2) as pool:
    a,b=pool.map(lambda _:as_user(student,stmt),range(2))
assert a==b and sql(f"SELECT count(*) FROM stock_movements WHERE order_id='{o}'")=="1"
sql(f"UPDATE store_orders SET status='entregado' WHERE id='{o}'",True)
as_user(student,resolve(a,'entrega_solicitada'),True)
with ThreadPoolExecutor(2) as pool:
    list(pool.map(lambda _:as_user(staff,resolve(a,'entrega_solicitada')),range(2)))
assert sql(f"SELECT count(*) FROM stock_movements WHERE order_id='{o}'")=="3"
sql(f"UPDATE store_orders SET status='entregado' WHERE id='{o}'")
print("PASS transit, partial variant, actor permissions, pending handoff, concurrent retry and exact stock")
o,i=sale("preparando"); as_user(student,open_case(i,'previo',new,uid()))
assert sql(f"SELECT variant_selection='{new}'::jsonb FROM store_order_items WHERE id='{i}'")=="t"
o,i=sale("preparando")
as_user(student,open_case(i,'previo','{"Talle":"M","Color":"Negro"}',uid()),True)
assert sql(f"SELECT count(*) FROM stock_movements WHERE order_id='{o}'")=="1"
print("PASS preparation and out-of-stock transaction rollback")
o,i=sale("en_camioneta"); c=as_user(student,open_case(i,'previo',new,uid()))
as_user(staff,resolve(c,'entrega_original'))
assert sql(f"SELECT count(*) FROM stock_movements WHERE order_id='{o}'")=="1"
for kind in ('faltante','incorrecto','danado'):
    o,i=sale("entregado")
    as_user(student,open_case(i,kind,None,uid(),qty=2),True)
    c=as_user(student,open_case(i,kind,None,uid()))
    as_user(staff,resolve(c,'reintegro_registrado'),True)
    as_user(admin,f"SELECT store_resolve_delivery_case('{c}','reintegro_registrado','Referencia de prueba')")
    assert sql(f"SELECT count(*) FROM stock_movements WHERE order_id='{o}'")=="1"
print("PASS accepted original, three problem reasons, quantity and refund reference")
for kind in ('faltante','previo'):
    o,i=sale("entregado"); x=exchange(o)
    c=as_user(admin,open_case(i,kind,new if kind=='previo' else None,uid(),x))
    assert sql(f"SELECT estado FROM store_cambios WHERE id='{x}'")=="cancelado"
    if kind=='previo': assert sql(f"SELECT count(*) FROM stock_movements WHERE order_id='{o}'")=="3"
print("PASS historical reclassification and stock reconciliation")
o,i=sale("entregado"); x=exchange(o)
sql(f"UPDATE store_cambios SET recibido_en=now(),comentario='',motivo_admin='',variante_destino='{orig}' WHERE id='{x}'")
as_user(admin,f"""SELECT admin_correct_store_cambio('{x}',jsonb_build_object('producto_reemplazo_id','{alt}','variante_destino','{new}'::jsonb),'Falta de stock',true,gen_random_uuid(),(SELECT updated_at FROM store_cambios WHERE id='{x}'))""")
as_user(staff,f"SELECT deposito_preparar_reemplazo('{x}','qr','{p}','{orig}')",True)
as_user(staff,f"SELECT deposito_preparar_reemplazo('{x}','manual','{alt}','{new}')")
assert sql(f"SELECT producto_reemplazo_id='{alt}' FROM store_cambios WHERE id='{x}'")=="t"
print("PASS replacement preparation uses the corrected agreement")
# Verify the same policies used by the browser's authenticated role.
sql("ALTER FUNCTION has_role(uuid,app_role) SECURITY DEFINER; GRANT SELECT ON store_orders,alumnos TO authenticated; GRANT USAGE ON SCHEMA auth TO authenticated")
assert as_user(other, "SET ROLE authenticated; SELECT count(*) FROM store_delivery_cases")=="0"
assert int(as_user(student, "SET ROLE authenticated; SELECT count(*) FROM store_delivery_cases"))>0
assert not as_user(student, "SELECT has_table_privilege('authenticated','store_delivery_cases','UPDATE')")=="t"
o,i=sale("en_camioneta")
stmt=f"SELECT request_cambio_indumentaria('{p}','compra','{o}',NULL,'{orig}','{new}','talle',NULL,ARRAY[]::text[])"
case_id=as_user(student,stmt)
assert sql(f"SELECT outcome IS NULL FROM store_delivery_cases WHERE id='{case_id}'")=="t"
sql(f"UPDATE store_orders SET status='cancelado' WHERE id='{o}'")
assert sql(f"SELECT outcome FROM store_delivery_cases WHERE id='{case_id}'")=="pedido_cancelado"
print("PASS buyer visibility, staff-only writes, legacy transit entry point and cancellation")
