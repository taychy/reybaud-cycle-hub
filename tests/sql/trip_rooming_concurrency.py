import os, subprocess, concurrent.futures
base=['psql','-X','-h',os.environ['CAPACITY_LOCAL_SOCKET'],'-p',os.environ['CAPACITY_LOCAL_PORT'],'-U','lovable','-d',os.environ['CAPACITY_LOCAL_DB'],'-v','ON_ERROR_STOP=1','-At']
def query(sql):
 r=subprocess.run(base+['-c',sql],capture_output=True,text=True)
 return r.returncode==0,r.stdout.strip(),r.stderr
actor="select set_config('test.actor','00000000-0000-4000-8000-000000000001',false);"
assert query(actor+"select public.admin_prepare_shared_trip_rooms('408a8eb8-fb62-4a50-ad6d-040bd5716797');")[0]
for i,pkg in [(700,'50'),(701,'60'),(702,'50')]:
 assert query(f"select public.qa_assisted({i},'00000000-0000-4000-8000-0000000000{pkg}');")[0]
room="(select id from public.event_rooms where tipo='doble' order by sort_order limit 1)"
def assign(i):
 return query(actor+f"select public.admin_assign_shared_trip_room((select reservation_id from public.trip_assisted_reservations where booking_id=md5('booking:{i}')::uuid),{room},'Compañeros verificados en prueba concurrente aislada');")
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
 results=list(pool.map(assign,[700,701,702]))
assert sum(r[0] for r in results)==2,results
assert query(f"select count(*) from public.event_room_assignments where room_id={room};")[1]=='2'
for i in [700,701,702]:
 assert query(actor+f"select public.admin_cancel_trip_assisted_booking(md5('booking:{i}')::uuid,'Baja de prueba aislada sin reintegro');")[0]
assert query("select count(*) from public.event_room_assignments;")[1]=='0'
print('Concurrent Full/Mini room assignment: double capacity 2, cancellation releases physical room OK')