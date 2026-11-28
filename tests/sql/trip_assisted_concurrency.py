import os,subprocess,concurrent.futures
base=['psql','-X','-h',os.environ['CAPACITY_LOCAL_SOCKET'],'-p',os.environ['CAPACITY_LOCAL_PORT'],'-U','lovable','-d',os.environ['CAPACITY_LOCAL_DB'],'-v','ON_ERROR_STOP=1','-At']
def query(sql):
 r=subprocess.run(base+['-c',sql],capture_output=True,text=True)
 return r.returncode==0,r.stdout.strip(),r.stderr
# Existing one single from regression; simultaneous full+mini must stop at 10 shared singles.
def reserve(i):
 pkg='00000000-0000-4000-8000-000000000010' if i%2 else '00000000-0000-4000-8000-000000000020'
 return query(f"select public.qa_assisted({i},'{pkg}');")
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool: results=list(pool.map(reserve,range(100,124)))
assert sum(ok for ok,_,_ in results)==9,results
ok,count,err=query("select count(*) from public.event_reservations r join public.trip_capacity_packages m on m.package_id=r.package_id where m.group_key='hotel_individual' and r.cancelled_at is null;")
assert ok and count=='10',(count,err)
# Cabins with/without meals share 9, not 18.
def cabin(i):
 pkg='00000000-0000-4000-8000-000000000030' if i%2 else '00000000-0000-4000-8000-000000000040'
 return query(f"select public.qa_assisted({i},'{pkg}');")
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool: results=list(pool.map(cabin,range(200,220)))
assert sum(ok for ok,_,_ in results)==9,results
# One duplicate id submitted concurrently -> one native participant.
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool: results=list(pool.map(lambda _:query("select public.qa_assisted(300,'00000000-0000-4000-8000-000000000050');"),range(2)))
assert all(r[0] for r in results),results
assert query("select count(*) from public.trip_assisted_reservations where booking_id=md5('booking:300')::uuid;")[1]=='1'
# Payment RPC concurrency shares one source receipt and creates one ledger representation.
query("select set_config('test.actor','00000000-0000-4000-8000-000000000001',false); select public.admin_validate_trip_assisted_booking(md5('booking:300')::uuid,'Identidad y hotel QA aislados');")
def pay(_):return query("select set_config('test.actor','00000000-0000-4000-8000-000000000001',false); select public.admin_register_trip_assisted_payment(md5('booking:300')::uuid,md5('receipt:300')::uuid,585000,'BANK-QA-300','transferencia',current_date,'Ingreso bancario QA aislado');")
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:results=list(pool.map(pay,range(2)))
assert all(r[0] for r in results),results
assert query("select count(*) from public.trip_assisted_receipt_allocations where receipt_id=md5('receipt:300')::uuid;")[1]=='1'
print('Concurrent singles 10, cabins 9, booking/payment double-click idempotency OK')
def double(i):
 pkg='00000000-0000-4000-8000-000000000050' if i%2 else '00000000-0000-4000-8000-000000000060'
 return query(f"select public.qa_assisted({i},'{pkg}');")
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool: results=list(pool.map(double,range(400,460)))
assert sum(ok for ok,_,_ in results)==19,results
assert query("select count(*) from public.event_reservations r join public.trip_capacity_events e on e.event_id=r.event_id where r.cancelled_at is null;")[1]=='39'
assert query("select count(*)>30 from public.event_reservations where event_id='408a8eb8-fb62-4a50-ad6d-040bd5716797' and cancelled_at is null;")[1]=='f'
assert query("select count(*)>15 from public.event_reservations where event_id='5380df24-6bbf-4d25-81cd-a1ab2b41bd94' and cancelled_at is null;")[1]=='f'
print('Global 39, doubles 20, Full <=30 and Mini <=15 under concurrency OK')
