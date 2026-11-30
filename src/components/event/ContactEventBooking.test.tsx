import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import ContactEventBooking from './ContactEventBooking';
const mocks=vi.hoisted(()=>({rpc:vi.fn(), getUser:vi.fn(), from:vi.fn(), user:null as null | {id:string}, offer:{event_id:'event',title:'Rodada',date:'2026-12-13',location:'Colonia',image_url:null,description:'Reconocimiento',includes:['Brunch'],distance_km:130,elevation_m:660,package_id:'package',package_name:'Jornada completa',price:100,currency:'USD',can_submit:true,draft:false}}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mocks.rpc,from:mocks.from,auth:{getUser:mocks.getUser,onAuthStateChange:()=>({data:{subscription:{unsubscribe:vi.fn()}}})}}}));
beforeAll(()=>vi.stubGlobal('ResizeObserver',class{observe(){} unobserve(){} disconnect(){}}));
afterAll(()=>vi.unstubAllGlobals());
beforeEach(()=>{
  mocks.rpc.mockReset(); mocks.getUser.mockReset(); mocks.from.mockReset(); mocks.user=null;
  mocks.offer.can_submit=true; mocks.offer.draft=false;
  mocks.getUser.mockImplementation(async()=>({data:{user:mocks.user}}));
  mocks.rpc.mockImplementation(async(name:string)=>({data:name==='get_contact_event_offer'?{...mocks.offer}:name==='current_alumno_id'?'canonical':{ok:true},error:null}));
});
async function form(){render(<ContactEventBooking eventId="event" onBack={vi.fn()}/>);await screen.findByLabelText('Nombre');await waitFor(()=>expect(mocks.getUser).toHaveBeenCalled());}
async function fill(){
  for(const [label,value] of [['Nombre','Ana'],['Apellido','Prueba'],['Email','ana@example.test'],['WhatsApp (con código de país)','+59899123456']]) fireEvent.change(screen.getByLabelText(label),{target:{value}});
  fireEvent.click(screen.getByRole('checkbox'));
  await waitFor(()=>expect(screen.getByRole('button',{name:'Reservar mi lugar'})).toBeEnabled());
}
describe('contact-only request behavior',()=>{
  it('submits only the contact RPC and creates no payment call',async()=>{
    await form(); await fill(); fireEvent.click(screen.getByRole('button',{name:'Reservar mi lugar'}));
    await screen.findByRole('status');
    expect(mocks.rpc.mock.calls.filter(([name])=>name==='submit_contact_event_request')).toEqual([['submit_contact_event_request',expect.objectContaining({p_event_id:'event',p_package_id:'package',p_email:'ana@example.test',p_phone:'+59899123456',p_consent:true})]]);
    expect(mocks.rpc.mock.calls.every(([name])=>['get_contact_event_offer','submit_contact_event_request'].includes(name))).toBe(true);
  });
  it('cannot submit a private draft even after consent',async()=>{
    mocks.offer.can_submit=false; mocks.offer.draft=true; await form(); fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button',{name:'Reservar mi lugar'})).toBeDisabled();
    fireEvent.submit(screen.getByLabelText('Nombre').closest('form') as HTMLFormElement);
    expect(mocks.rpc.mock.calls.filter(([n])=>n==='submit_contact_event_request')).toHaveLength(0);
  });
  it('requires consent and suppresses repeated submission after receipt',async()=>{
    await form(); expect(screen.getByRole('button',{name:'Reservar mi lugar'})).toBeDisabled(); await fill();
    fireEvent.click(screen.getByRole('button',{name:'Reservar mi lugar'})); await screen.findByRole('status');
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