import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import ContactEventRequests from './ContactEventRequests';
import { COLONIA_CONTACT_EVENT_ID } from '@/lib/contactEvent';
const mocks=vi.hoisted(()=>({rpc:vi.fn(),alias:null as string|null,confirmed:false,required:true}));
const row={id:'request',package_id:'shower',reference:'QA-LOCAL',email:'ana@example.test',phone:'+59899123456',attendees:[{firstName:'Ana',lastName:'Prueba'}],comment:'',status:'recibida',estimated_total:100,currency:'USD',admin_notes:'',created_at:'2026-11-30T15:00:00Z',contact_terms:{package_name:'Rodada + brunch + ducha',deposit_amount:20,deposit_currency:'USD',recipient:'Valentín Carsillo'}};
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mocks.rpc,from:(table:string)=>{
  let data:unknown=[];
  if(table==='event_enrollment_requests') data=[row];
  if(table==='event_contact_private_costs') data=null;
  if(table==='event_packages') data=[{id:'shower',nombre:row.contact_terms.package_name}];
  if(table==='events') data={is_active:true,show_public:true,estado_publicacion:'publicado',metadata:{external_deposit:{required:mocks.required,alias:mocks.alias,manual_confirmation_enabled:true}}};
  if(table==='event_contact_external_confirmations' && mocks.confirmed) data=[{request_id:'request',amount:20,currency:'USD',recipient:'Valentín Carsillo',remaining_snapshot:80,verified_at:'2026-11-30T15:00:00Z',reference:'REF',verification_note:'Recibido por titular'}];
  const chain:Record<string,unknown>={};
  for(const name of ['select','eq','order','maybeSingle']) chain[name]=()=>chain;
  chain.then=(resolve:(v:unknown)=>unknown)=>Promise.resolve({data,error:null}).then(resolve);
  return chain;
}}}));
beforeAll(()=>{vi.stubGlobal('ResizeObserver',class{observe(){}unobserve(){}disconnect(){}});vi.stubGlobal('location',{host:'id-preview--6a1f3174-a013-459c-8bd9-30c01c52e32a.lovable.app',origin:'https://id-preview--6a1f3174-a013-459c-8bd9-30c01c52e32a.lovable.app'});});
afterAll(()=>vi.unstubAllGlobals());
beforeEach(()=>{mocks.rpc.mockReset();mocks.alias=null;mocks.confirmed=false;mocks.required=true;row.comment='';mocks.rpc.mockImplementation(async()=>{mocks.confirmed=true;return{data:{ok:true},error:null};});});
describe('manual external confirmation',()=>{
 it('shows unknown peloton and preserves comment with no deposit action',async()=>{
   mocks.required=false;row.comment='[REYBAUD_PELOTON_V1:no_se]\nNecesito orientación';
   render(<ContactEventRequests eventId={COLONIA_CONTACT_EVENT_ID} title="Rodada"/>);
   const contact=await screen.findByRole('link',{name:'Contactar por WhatsApp'});
   await waitFor(()=>expect(screen.queryByRole('button',{name:'Verificar seña externa'})).toBeNull());
   expect(screen.getByText('Necesito orientación')).toBeInTheDocument();
   expect(screen.getByText(/Pelotón: No sé mi pelotón/)).toBeInTheDocument();
   const contactHref=decodeURIComponent(contact.getAttribute('href') ?? '');
   expect(contactHref).toContain(`https://reybaud-app.com/eventos/${COLONIA_CONTACT_EVENT_ID}`);
   expect(contactHref).not.toContain('lovable.app');
   expect(contactHref).not.toContain('id-preview');
   expect(mocks.rpc).not.toHaveBeenCalled();
 });
 it('blocks confirmation without a supplied alias, no money calls',async()=>{
   render(<ContactEventRequests eventId="event" title="Rodada"/>);
   const verify=await screen.findByRole('button',{name:'Verificar seña externa'});
   expect(verify).toBeDisabled(); fireEvent.click(verify); expect(mocks.rpc).not.toHaveBeenCalled();
 });
 it('requires actual USD20 check and sends only off-ledger confirmation RPC',async()=>{
   mocks.alias='LOCAL-ONLY-FIXTURE';render(<ContactEventRequests eventId="event" title="Rodada"/>);
   const verify=await screen.findByRole('button',{name:'Verificar seña externa'});await waitFor(()=>expect(verify).toBeEnabled());fireEvent.click(verify);
   const submit=screen.getByRole('button',{name:'Confirmar lugar · constancia externa'});expect(submit).toBeDisabled();
   fireEvent.change(screen.getByLabelText('Motivo de verificación externa'),{target:{value:'Titular confirmó la recepción'}});
   fireEvent.click(screen.getByRole('checkbox'));fireEvent.change(screen.getByLabelText('Importe recibido (USD)'),{target:{value:'19'}});expect(submit).toBeDisabled();
   fireEvent.change(screen.getByLabelText('Importe recibido (USD)'),{target:{value:'20'}});fireEvent.change(screen.getByLabelText('Referencia del comprobante (opcional)'),{target:{value:'REF'}});
   fireEvent.click(submit);await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledTimes(1));
   expect(mocks.rpc).toHaveBeenCalledWith('admin_confirm_contact_external_deposit',{p_request_id:'request',p_received_amount:20,p_currency:'USD',p_recipient:'Valentín Carsillo',p_note:'Titular confirmó la recepción',p_reference:'REF'});
   await waitFor(()=>expect(screen.queryByRole('button',{name:'Verificar seña externa'})).toBeNull());
 });
});