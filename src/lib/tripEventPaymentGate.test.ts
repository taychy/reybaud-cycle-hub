import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
function handler(controlled:boolean){let serve:(req:Request)=>Promise<Response>=async()=>new Response();const fetch=vi.fn();const writes:any[]=[];
 const client={from:(table:string)=>{const q:any={select:()=>q,eq:()=>q,single:()=>q,maybeSingle:()=>q,insert:(data:any)=>{writes.push(data);return q;},then:(done:any)=>Promise.resolve({data:table==='event_reservations'?{id:'r',event_id:'e',terminos_pendientes:true}:table==='trip_capacity_events'?(controlled?{event_id:'e'}:null):null,error:null}).then(done)};return q;}};
 const source=readFileSync('supabase/functions/create-event-mp-preference/index.ts','utf8').replace(/^import .*?;\s*$/gm,'');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText,{Deno:{env:{get:()=>''},serve:(fn:any)=>{serve=fn;}},createClient:()=>client,fetch,Response,Request,console,corsHeaders:{'Access-Control-Allow-Origin':'*'}});
 return {run:()=>serve(new Request('https://example.invalid',{method:'POST',body:JSON.stringify({reservation_id:'r'})})),fetch,writes};}
describe('Cobro controlado de viajes',()=>{
 it('San Luis bloquea antes de iniciar intención o contactar pasarela',async()=>{const h=handler(true);const r=await h.run();expect(r.status).toBe(409);expect(await r.json()).toMatchObject({code:'controlled_trip_payment_closed'});expect(h.fetch).not.toHaveBeenCalled();expect(h.writes).toEqual([]);});
 it('otros eventos conservan su bloqueo nativo por condiciones pendientes',async()=>{const h=handler(false);const r=await h.run();expect(r.status).toBe(409);expect(await r.json()).toMatchObject({code:'terms_pending'});expect(h.fetch).not.toHaveBeenCalled();});
});
