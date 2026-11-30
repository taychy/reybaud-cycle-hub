import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import ContactEventBooking from './ContactEventBooking';
import { COLONIA_CONTACT_EVENT_ID, readContactPeloton } from '@/lib/contactEvent';
const mocks=vi.hoisted(()=>({rpc:vi.fn(), getUser:vi.fn(), from:vi.fn(), user:null as null | {id:string}, offer:{event_id:'event',title:'Rodada',date:'2026-12-13',location:'Colonia',image_url:null,description:'Reconocimiento',includes:['Brunch'],distance_km:130,elevation_m:660,package_id:'package',package_name:'Jornada completa',price:43,currency:'USD',can_submit:true,draft:false,deposit:{required:true,amount:20,currency:'USD',recipient:'Valentín Carsillo',alias_ready:true},packages:[
{id:'route',name:'Solo rodada',price:43,currency:'USD',includes:['Sin brunch ni ducha'],brunch:false,shower:false},
{id:'brunch',name:'Rodada + brunch',price:65,currency:'USD',includes:['Brunch','Sin ducha'],brunch:true,shower:false},
{id:'shower',name:'Rodada + brunch + ducha',price:100,currency:'USD',includes:['Brunch','Ducha'],brunch:true,shower:true}]}}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mocks.rpc,from:mocks.from,auth:{getUser:mocks.getUser,onAuthStateChange:()=>({data:{subscription:{unsubscribe:vi.fn()}}})}}}));
beforeAll(()=>{
vi.stubGlobal('ResizeObserver',class{observe(){} unobserve(){} disconnect(){}});
Element.prototype.scrollIntoView=vi.fn(); Element.prototype.hasPointerCapture=vi.fn().mockReturnValue(false); Element.prototype.setPointerCapture=vi.fn(); Element.prototype.releasePointerCapture=vi.fn();
});
afterAll(()=>vi.unstubAllGlobals());
beforeEach(()=>{
  mocks.rpc.mockReset(); mocks.getUser.mockReset(); mocks.from.mockReset(); mocks.user=null;
  mocks.offer.can_submit=true; mocks.offer.draft=false;
  mocks.offer.deposit.required=true;
  mocks.getUser.mockImplementation(async()=>({data:{user:mocks.user}}));
  mocks.rpc.mockImplementation(async(name:string)=>({data:name==='get_contact_event_offer'?{...mocks.offer}:name==='current_alumno_id'?'canonical':{ok:true},error:null}));
});
async function form(){render(<ContactEventBooking eventId="event" onBack={vi.fn()}/>);await screen.findByLabelText('Nombre');await waitFor(()=>expect(mocks.getUser).toHaveBeenCalled());}
async function fill(){
  for(const [label,value] of [['Nombre','Ana'],['Apellido','Prueba'],['Email','ana@example.test'],['WhatsApp (con código de país)','+59899123456']]) fireEvent.change(screen.getByLabelText(label),{target:{value}});
  fireEvent.click(screen.getByRole('checkbox'));
  await waitFor(()=>expect(screen.getByRole('button',{name:/Solicitar mi lugar · seña/})).toBeEnabled());
}
describe('contact-only request behavior',()=>{
  it.each([['route','Solo rodada',43],['brunch','Rodada + brunch',65],['shower','Rodada + brunch + ducha',100]])('Colonia preserves server package %s and the contact-only receipt',async(id,name,price)=>{
    mocks.offer.deposit.required=false;
    render(<ContactEventBooking eventId={COLONIA_CONTACT_EVENT_ID} onBack={vi.fn()}/>);
    await screen.findByLabelText('Nombre');
    if(id!=='route'){
      fireEvent.keyDown(screen.getByLabelText('Modalidad'),{key:'ArrowDown'});
      fireEvent.click(await screen.findByRole('option',{name:new RegExp('^'+String(name).split('+').join('\\+')+' ·')}));
    }
    for(const [label,value] of [['Nombre','Ana'],['Apellido','Prueba'],['Email','ana@example.test'],['WhatsApp (con código de país)','+59899123456']]) fireEvent.change(screen.getByLabelText(label),{target:{value}});
    fireEvent.keyDown(screen.getByLabelText('¿En qué pelotón pedaleás?'),{key:'ArrowDown'});
    fireEvent.click(await screen.findByRole('option',{name:'G4 · 20 a 25 km/h'}));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button',{name:'Enviar consulta'}));
    await screen.findByRole('status');
    expect(mocks.offer.packages.find(p=>p.id===id)?.price).toBe(price);
    expect(mocks.rpc).toHaveBeenCalledWith('submit_contact_event_request',expect.objectContaining({p_package_id:id,p_comment:'[REYBAUD_PELOTON_V1:g4]\n'}));
    expect(mocks.rpc.mock.calls.filter(([n])=>n==='submit_contact_event_request')).toHaveLength(1);
    expect(screen.getByRole('status').textContent).not.toMatch(/seña|USD 20|Valentín/);
    expect(screen.getByRole('status').textContent).toMatch(/no queda reservado hasta nuestra confirmación/);
  });
  it('Colonia landing asks to consult availability without reserving a place',async()=>{
    mocks.offer.deposit.required=false;
    render(<ContactEventBooking eventId={COLONIA_CONTACT_EVENT_ID} onBack={vi.fn()}/>);
    await screen.findByLabelText('Nombre');
    expect(screen.getByRole('heading',{name:'Consultá disponibilidad'})).toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Enviar consulta'})).toBeInTheDocument();
    expect(screen.getAllByText('Consultar disponibilidad')).toHaveLength(3);
    expect(screen.getByText(/Ver opciones y consultar disponibilidad/)).toBeInTheDocument();
    expect(screen.getByText(/La disponibilidad se consulta\. Te confirmamos por WhatsApp si hay cupo, especialmente para las opciones con brunch\. Enviar el formulario no reserva un lugar\./)).toBeInTheDocument();
    expect(screen.getByText(/^No pagás ahora\. Recibimos tus datos y te contactamos por WhatsApp para confirmar disponibilidad y coordinar el pago\./)).toBeInTheDocument();
    expect(screen.queryByText(/Solicitar mi lugar|Solicitá tu lugar|Enviar solicitud/)).toBeNull();
  });
  it('Colonia draft stays closed even with package, peloton and consent',async()=>{
    mocks.offer.deposit.required=false; mocks.offer.can_submit=false; mocks.offer.draft=true;
    render(<ContactEventBooking eventId={COLONIA_CONTACT_EVENT_ID} onBack={vi.fn()}/>);
    await screen.findByLabelText('Nombre');
    fireEvent.keyDown(screen.getByLabelText('¿En qué pelotón pedaleás?'),{key:'ArrowDown'});
    fireEvent.click(await screen.findByRole('option',{name:'No sé mi pelotón'}));
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button',{name:'Enviar consulta'})).toBeDisabled();
    fireEvent.submit(screen.getByLabelText('Nombre').closest('form') as HTMLFormElement);
    expect(mocks.rpc.mock.calls.filter(([n])=>n==='submit_contact_event_request')).toHaveLength(0);
  });
  it.each([true,false])('Colonia requires peloton with deposit=%s and accepts no_se',async(required)=>{
    mocks.offer.deposit.required=required;
    render(<ContactEventBooking eventId={COLONIA_CONTACT_EVENT_ID} onBack={vi.fn()}/>);
    await screen.findByLabelText('Nombre');
    for(const [label,value] of [['Nombre','Ana'],['Apellido','Prueba'],['Email','ana@example.test'],['WhatsApp (con código de país)','+59899123456'],['Comentario (opcional)','Quiero orientación']]) fireEvent.change(screen.getByLabelText(label),{target:{value}});
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.submit(screen.getByLabelText('Nombre').closest('form') as HTMLFormElement);
    expect(mocks.rpc.mock.calls.filter(([name])=>name==='submit_contact_event_request')).toHaveLength(0);
    fireEvent.keyDown(screen.getByLabelText('¿En qué pelotón pedaleás?'),{key:'ArrowDown'});
    fireEvent.click(await screen.findByRole('option',{name:'No sé mi pelotón'}));
    fireEvent.submit(screen.getByLabelText('Nombre').closest('form') as HTMLFormElement);
    await screen.findByRole('status');
    const call=mocks.rpc.mock.calls.find(([name])=>name==='submit_contact_event_request');
    expect(readContactPeloton(call?.[1].p_comment ?? '')).toEqual({label:'No sé mi pelotón',comment:'Quiero orientación'});
    expect(mocks.rpc.mock.calls.filter(([name])=>name==='submit_contact_event_request')).toHaveLength(1);
    if(!required) expect(screen.getByRole('status').textContent).not.toMatch(/seña|USD 20|Valentín/);
  });
  it('submits only the contact RPC and creates no payment call',async()=>{
    await form(); await fill(); fireEvent.click(screen.getByRole('button',{name:/Solicitar mi lugar · seña/}));
    await screen.findByRole('status');
    expect(mocks.rpc.mock.calls.filter(([name])=>name==='submit_contact_event_request')).toEqual([['submit_contact_event_request',expect.objectContaining({p_event_id:'event',p_package_id:'route',p_email:'ana@example.test',p_phone:'+59899123456',p_consent:true})]]);
    expect(mocks.rpc.mock.calls.every(([name])=>['get_contact_event_offer','submit_contact_event_request'].includes(name))).toBe(true);
  });
  it.each([['route','Solo rodada',43],['brunch','Rodada + brunch',65],['shower','Rodada + brunch + ducha',100]])('submits chosen %s package without payment',async(id,name,price)=>{
    await form();
    if(id!=='route'){
      fireEvent.keyDown(screen.getByRole('combobox'),{key:'ArrowDown'});
      await screen.findByRole('option',{name:new RegExp('^'+String(name).split('+').join('\\+')+' ·')});
      fireEvent.click(screen.getByRole('option',{name:new RegExp('^'+String(name).split('+').join('\\+')+' ·')}));
    }
    await fill(); fireEvent.click(screen.getByRole('button',{name:/Solicitar mi lugar · seña/})); await screen.findByRole('status');
    expect(mocks.rpc).toHaveBeenCalledWith('submit_contact_event_request',expect.objectContaining({p_package_id:id}));
    expect(mocks.rpc.mock.calls.filter(([n])=>n==='submit_contact_event_request')).toHaveLength(1);
  });
  it('cannot submit a private draft even after consent',async()=>{
    mocks.offer.can_submit=false; mocks.offer.draft=true; await form(); fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button',{name:/Solicitar mi lugar · seña/})).toBeDisabled();
    fireEvent.submit(screen.getByLabelText('Nombre').closest('form') as HTMLFormElement);
    expect(mocks.rpc.mock.calls.filter(([n])=>n==='submit_contact_event_request')).toHaveLength(0);
  });
  it('requires consent and suppresses repeated submission after receipt',async()=>{
    await form(); expect(screen.getByRole('button',{name:/Solicitar mi lugar · seña/})).toBeDisabled(); await fill();
    fireEvent.click(screen.getByRole('button',{name:/Solicitar mi lugar · seña/})); await screen.findByRole('status');
    expect(mocks.rpc.mock.calls.filter(([n])=>n==='submit_contact_event_request')).toHaveLength(1);
  });
  it('prefills only the verified own student, without profile writes',async()=>{
    mocks.user={id:'session-owner'};
    const chain={select:vi.fn(),eq:vi.fn(),maybeSingle:vi.fn().mockResolvedValue({data:{nombre:'Ana',apellido:'Verificada',email:'own@example.test',telefono:'+59899123456'}})};
    chain.select.mockReturnValue(chain);chain.eq.mockReturnValue(chain); mocks.from.mockReturnValue(chain);
    await form(); await waitFor(()=>expect(screen.getByLabelText('Email')).toHaveValue('own@example.test'));
    expect(chain.eq).toHaveBeenCalledWith('user_id','session-owner');
    expect(screen.getByLabelText('Nombre')).toHaveAttribute('readonly');
  });
});