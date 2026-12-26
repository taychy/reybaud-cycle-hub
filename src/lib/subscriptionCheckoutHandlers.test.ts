// Executes the existing handlers with isolated storage/provider adapters: no external calls.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { validateSubscriptionPayment, authorizeSubscriptionPayer } from "../../supabase/functions/_shared/subscription-checkout-guard";
import { autocobroBloqueadoPorBaja, cerrarIncidenciaMp, registrarIncidenciaMp } from "../../supabase/functions/_shared/baja-guard";
const sid="40000000-0000-4000-8000-000000000001", aid="10000000-0000-4000-8000-000000000001", pid="30000000-0000-4000-8000-000000000001";
function load(name: string, options: { amount?: number; expected?: number; paid?: boolean; reject?: boolean; authorized?: boolean } = {}) {
 let handler: (req: Request) => Promise<Response> = async () => new Response();
 const sub:any={ id:sid, alumno_id:aid, plan_id:pid, precio_base:options.amount??73500, precio_final:options.amount??73500, fecha_inicio:"2026-12-01",fecha_fin:"2026-12-31", estado:options.paid?"activa":"pendiente",mp_status:options.paid?"approved":null,mp_payment_id:options.paid?"191105697729":null };
 const writes: {table:string; data:any}[]=[];
 const client:any={auth:{getUser:async()=>({data:{user:options.authorized===false?null:{id:aid,email:"isolated@example.test"}},error:null})},rpc:vi.fn(async()=>({data: options.reject?{ok:false,error:"Tarifa inconsistente"}:{ok:true,paid:!!options.paid,precio_final:options.expected??73500},error:null})),from:(table:string)=>{
  let op="select", payload:any;
  const q:any={select:()=>q,eq:()=>q,in:()=>q,maybeSingle:()=>q,single:()=>q,limit:()=>q,order:()=>q,
   update:(d:any)=>{op="update";payload=d;return q;},insert:(d:any)=>{op="insert";payload=d;return q;},
   then:(done:any)=>{ if(op!=="select"){writes.push({table,data:payload});if(table==="suscripciones")Object.assign(sub,payload);return Promise.resolve({error:null}).then(done);}
    const data=table==="suscripciones"?{...sub}:table==="planes"?{id:pid,nombre:"Grupal",precio:68775,frecuencia:"mensual",permite_auto_cobro:true,moneda:"ARS"}:table==="alumnos"?{id:aid,user_id:aid,email:"isolated@example.test",nombre:"QA"}:table==="cuentas_mp"?[]:null;
    return Promise.resolve({data,error:null}).then(done);}};return q;}};
 const fetch=vi.fn(async(url:string,init?:any)=>{
  if(url.includes("api.mercadopago.com/v1/payments/")) return new Response(JSON.stringify({id:191105697729,status:"approved",external_reference:sid,transaction_amount:options.amount??73500,currency_id:"ARS"}),{status:200});
  if(url.includes("api.mercadopago.com/checkout/preferences"))return new Response(JSON.stringify({id:"isolated-preference",init_point:"https://example.test/payment"}),{status:200});
  if(url.includes("api.mercadopago.com/preapproval"))return new Response(JSON.stringify({id:"isolated-preapproval",status:"authorized"}),{status:200});
  return new Response(JSON.stringify({ok:true}),{status:200});
 });
 let source=readFileSync(resolve(`supabase/functions/${name}/index.ts`),"utf8").replace(/^import .*?;\s*$/gm,"");
 const context={Deno:{env:{get:(key:string)=>key==="MP_ACCESS_TOKEN"?"isolated-not-a-secret":"isolated"},serve:(fn:any)=>{handler=fn;}},createClient:()=>client,
  resolveCuentaMP:async()=>({access_token:"isolated-not-a-secret",slug:null,cuenta_id:null}),validateSubscriptionPayment,authorizeSubscriptionPayer,autocobroBloqueadoPorBaja,cerrarIncidenciaMp,registrarIncidenciaMp,
  sendLegacyEmailPayload:async()=>{throw Error("Unexpected email");},fetch,Response,Request,URL,console,Date,crypto:globalThis.crypto,
  corsHeaders:{"Access-Control-Allow-Origin":"*"}};
 if(source.includes("const corsHeaders"))delete (context as any).corsHeaders;
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText,context);
 return { handler,sub,writes,fetch,client };
}
const request=(expected=73500)=>new Request("https://example.test/checkout",{method:"POST",headers:{Authorization:"Bearer isolated-session","Content-Type":"application/json"},body:JSON.stringify({plan_id:pid,alumno_id:aid,suscripcion_id:sid,expected_amount:expected,transaction_amount:expected,token:"isolated-token",payment_method_id:"visa",installments:1,payer:{email:"isolated@example.test",identification:{type:"DNI",number:"12345678"}},card_token_id:"isolated-token",payer_email:"isolated@example.test"})});
describe("handlers de mensualidades sin red real",()=>{
 it("preferencia bloquea tarifa vieja antes de contactar MP",async()=>{const x=load("create-mp-preference",{reject:true});const r=await x.handler(request(68775));expect(r.status).toBe(409);expect(x.fetch).not.toHaveBeenCalled();expect(x.writes).toEqual([]);});
 it("tarjeta bloquea tarifa inconsistente antes de cobrar",async()=>{const x=load("process-card-payment",{reject:true});expect((await x.handler(request(68775))).status).toBe(409);expect(x.fetch).not.toHaveBeenCalled();expect(x.writes).toEqual([]);});
 it("preferencia usa 73500 presentado, no catálogo 68775",async()=>{const x=load("create-mp-preference");const r=await x.handler(request());expect(r.status).toBe(200);const body=JSON.parse(x.fetch.mock.calls[0][1].body);expect(body.items[0].unit_price).toBe(73500);});
 it("preferencia respeta beca50 en 36750",async()=>{const x=load("create-mp-preference",{amount:36750,expected:36750});expect((await x.handler(request(36750))).status).toBe(200);expect(JSON.parse(x.fetch.mock.calls[0][1].body).items[0].unit_price).toBe(36750);});
 it("preferencia pagada no llama MP",async()=>{const x=load("create-mp-preference",{paid:true});expect((await x.handler(request())).status).toBe(409);expect(x.fetch).not.toHaveBeenCalled();});
 it("sesión ajena no llega a validación ni a MP",async()=>{const x=load("create-mp-preference",{authorized:false});expect((await x.handler(request())).status).toBe(403);expect(x.client.rpc).not.toHaveBeenCalled();expect(x.fetch).not.toHaveBeenCalled();});
 it("preapproval diciembre no reescribe fechas a noviembre",async()=>{const x=load("create-mp-preapproval");expect((await x.handler(request())).status).toBe(200);expect(x.sub.fecha_inicio).toBe("2026-12-01");expect(x.sub.fecha_fin).toBe("2026-12-31");});
 it("preapproval pendiente con tarifa incorrecta no llama MP",async()=>{const x=load("create-mp-preapproval",{reject:true});expect((await x.handler(request(68775))).status).toBe(409);expect(x.fetch).not.toHaveBeenCalled();});
 it("webhook aprobado conserva precio y período, incluido reintento",async()=>{const x=load("mp-webhook",{amount:68775});const req=()=>new Request("https://example.test/webhook?type=payment&data.id=191105697729",{method:"POST",body:JSON.stringify({type:"payment",data:{id:"191105697729"}}),headers:{"Content-Type":"application/json"}});expect((await x.handler(req())).status).toBe(200);expect((await x.handler(req())).status).toBe(200);expect(x.sub.precio_final).toBe(68775);expect(x.sub.precio_base).toBe(68775);expect(x.sub.fecha_inicio).toBe("2026-12-01");expect(x.sub.estado).toBe("activa");expect(x.writes.filter(w=>w.table==="suscripciones").every(w=>!("precio_final" in w.data)&&!("precio_base" in w.data))).toBe(true);});
});
