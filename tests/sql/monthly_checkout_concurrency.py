import concurrent.futures, os, subprocess
base=['psql','-X','-h',os.environ['MONTHLY_SOCKET'],'-p',os.environ['MONTHLY_PORT'],'-U','lovable','-d',os.environ['MONTHLY_DB'],'-v','ON_ERROR_STOP=1','-At']
query="""BEGIN; SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true); SELECT reuse_pending_subscription('40000000-0000-4000-8000-000000000008','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','pendiente',NULL,68775,73500); SELECT pg_sleep(0.15); COMMIT;"""
def run(_): return subprocess.run(base+['-c',query],capture_output=True,text=True,check=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool: list(pool.map(run,range(2)))
result=subprocess.run(base+['-c',"SELECT count(*) FROM audit_log WHERE action='checkout_tarifa_por_periodo' AND entity_id='40000000-0000-4000-8000-000000000008';"],capture_output=True,text=True,check=True)
assert result.stdout.strip()=='1',result.stdout
print('Concurrent double reuse: one price audit, same subscription OK')
