import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import TripAssistedBookingForm from './TripAssistedBookingForm';
import { sanLuisPackages } from '@/lib/sanLuisPreRegistration';
// Estas pruebas cubren el circuito asistido (modo de Eventos y Viajes apagado).
vi.mock('@/hooks/useTripNativeFlow', () => ({ useTripNativeFlow: () => false, useTripMpEnabled: () => false }));

const mocks=vi.hoisted(()=>({ session: { identity: null as null | {id:string;firstName:string;lastName:string;email:string;phone:string}, loading:false,error:'',revision:0,isImpersonating:false }, rpc:vi.fn() }));
vi.mock('@/hooks/useTripBookingIdentity',()=>({useTripBookingIdentity:()=>mocks.session}));
vi.mock('@/lib/tripAssistedSale',async importOriginal=>({...await importOriginal<typeof import('@/lib/tripAssistedSale')>(),assistedRpc:mocks.rpc}));
const offer={ok:true,price:1950000,package:'Doble',currency:'ARS',validity_hours:48,automatic_payment_enabled:false,terms:{version:'test-v1',title:'Condiciones',text:'Condiciones verificadas. '.repeat(20)}};
beforeAll(()=>vi.stubGlobal('ResizeObserver',class{observe(){} unobserve(){} disconnect(){}}));
afterAll(()=>vi.unstubAllGlobals());
function form(){return <MemoryRouter><TripAssistedBookingForm capacity={{get:()=>({status:"ready",remaining:6,commercialCap:16}),refresh:async()=>({})}} camp="full" packageId={sanLuisPackages.full[0].id} onSelectionChange={vi.fn()}/></MemoryRouter>;}
beforeEach(()=>{mocks.session={identity:null,loading:false,error:'',revision:0,isImpersonating:false};mocks.rpc.mockReset().mockResolvedValue(offer);window.history.replaceState(null,'','/san-luis-2027');});
describe('Reserva asistida · identidad y datos',()=>{
  it('usa datos canónicos y edita únicamente el payload de reserva',async()=>{
    mocks.session.identity={id:'canonical',firstName:'Ana',lastName:'Prueba',email:'ana@example.test',phone:'1123456789'};
    render(form());
    expect(screen.queryByLabelText('Nombre *')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Editar datos'}));
    fireEvent.change(screen.getByLabelText('WhatsApp de contacto *'),{target:{value:'1198765432'}});
    await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledTimes(1));
    mocks.rpc.mockRejectedValueOnce(new Error('Respuesta aislada'));
    fireEvent.click(screen.getByRole('checkbox',{name:/Leí y acepto/}));
    fireEvent.submit(screen.getByRole('form'));
    await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledWith('submit_trip_assisted_booking',expect.objectContaining({p_phone:'1198765432',p_email:'ana@example.test',p_accept:true,p_terms_version:'test-v1',p_attendees:[{firstName:'Ana',lastName:'Prueba',email:'ana@example.test'}]})));
    expect(mocks.session.identity.phone).toBe('1123456789');
  });
  it('pide solo WhatsApp si falta en la ficha',()=>{
    mocks.session.identity={id:'canonical',firstName:'Ana',lastName:'Prueba',email:'ana@example.test',phone:''};render(form());
    expect(screen.getByLabelText('WhatsApp de contacto *')).toHaveValue('');expect(screen.queryByLabelText('Email de contacto *')).toBeNull();expect(screen.queryByLabelText('Apellido *')).toBeNull();
  });
  it('borra identidad y edición al cerrar sesión',()=>{
    mocks.session.identity={id:'canonical',firstName:'Ana',lastName:'Privada',email:'ana@example.test',phone:'1123456789'};const view=render(form());
    mocks.session={...mocks.session,identity:null,revision:1};view.rerender(form());
    expect(screen.queryByText(/ana@example.test/)).toBeNull();expect(screen.getByLabelText('Nombre *')).toHaveValue('');expect(screen.getByLabelText('WhatsApp de contacto *')).toHaveValue('');
  });
  it('conserva participantes al reducir y volver a ampliar, pero no envía los ocultos',async()=>{
    render(form());
    fireEvent.change(screen.getByLabelText('Cantidad de personas *'),{target:{value:'2'}});
    fireEvent.change(screen.getByLabelText('Nombre de la persona 2 *'),{target:{value:'Beto'}});
    fireEvent.change(screen.getByLabelText('Cantidad de personas *'),{target:{value:'1'}});
    fireEvent.change(screen.getByLabelText('Cantidad de personas *'),{target:{value:'2'}});
    expect(screen.getByLabelText('Nombre de la persona 2 *')).toHaveValue('Beto');
    fireEvent.change(screen.getByLabelText('Cantidad de personas *'),{target:{value:'1'}});
    fireEvent.change(screen.getByLabelText('Nombre *'),{target:{value:'Ana'}});fireEvent.change(screen.getByLabelText('Apellido *'),{target:{value:'Prueba'}});fireEvent.change(screen.getByLabelText('Email de contacto *'),{target:{value:'ana@example.test'}});fireEvent.change(screen.getByLabelText('WhatsApp de contacto *'),{target:{value:'1123456789'}});
    await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledTimes(1));mocks.rpc.mockRejectedValueOnce(new Error('Aislado'));fireEvent.click(screen.getByRole('checkbox',{name:/Leí y acepto/}));fireEvent.submit(screen.getByRole('form'));
    await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledWith('submit_trip_assisted_booking',expect.objectContaining({p_attendees:[{firstName:'Ana',lastName:'Prueba',email:'ana@example.test'}]})));
  });
  it('no envía sin aceptación o con emails duplicados',async()=>{
    render(form());await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledTimes(1));fireEvent.submit(screen.getByRole('form'));expect(mocks.rpc).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Cantidad de personas *'),{target:{value:'2'}});
    for(const [label,value] of [['Nombre *','Ana'],['Apellido *','Prueba'],['Email de contacto *','ana@example.test'],['WhatsApp de contacto *','1123456789'],['Nombre de la persona 2 *','Beto'],['Apellido de la persona 2 *','Prueba'],['Email individual de la persona 2 *','ana@example.test']])fireEvent.change(screen.getByLabelText(label),{target:{value}});
    fireEvent.click(screen.getByRole('checkbox',{name:/Leí y acepto/}));fireEvent.submit(screen.getByRole('form'));await waitFor(()=>expect(screen.getByRole('alert')).toBeTruthy());expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it('agregar participantes exige renovar consentimiento',async()=>{
    render(form());await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledTimes(1));
    const consent=screen.getByRole('checkbox',{name:/Leí y acepto/});fireEvent.click(consent);expect(consent).toBeChecked();
    fireEvent.change(screen.getByLabelText('Cantidad de personas *'),{target:{value:'2'}});expect(consent).not.toBeChecked();fireEvent.submit(screen.getByRole('form'));expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it('doble envío genera una sola llamada, sin crear operaciones reales',async()=>{
    mocks.session.identity={id:'canonical',firstName:'Ana',lastName:'Prueba',email:'ana@example.test',phone:'1123456789'};render(form());await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledTimes(1));
    mocks.rpc.mockReturnValueOnce(new Promise(()=>{}));fireEvent.click(screen.getByRole('checkbox',{name:/Leí y acepto/}));fireEvent.submit(screen.getByRole('form'));fireEvent.submit(screen.getByRole('form'));
    expect(mocks.rpc.mock.calls.filter(c=>c[0]==='submit_trip_assisted_booking')).toHaveLength(1);
  });
});
describe('Reserva asistida · precio vigente del servidor',()=>{
  const fill=()=>{fireEvent.change(screen.getByLabelText('Nombre *'),{target:{value:'Ana'}});fireEvent.change(screen.getByLabelText('Apellido *'),{target:{value:'Prueba'}});fireEvent.change(screen.getByLabelText('Email de contacto *'),{target:{value:'ana@example.test'}});fireEvent.change(screen.getByLabelText('WhatsApp de contacto *'),{target:{value:'1123456789'}});};
  it('envía la oferta vista y, si el importe cambió, exige volver a aceptar con el precio nuevo',async()=>{
    const seen={...offer,price:2145000,stage_id:'s2',stage_nombre:'Etapa 2 — Precio actualizado',offer_id:'oferta-a'};
    const next={...seen,price:2359500,stage_id:'s3',stage_nombre:'Etapa 3 — Final',offer_id:'oferta-b'};
    mocks.rpc.mockReset().mockImplementation(async(name:string)=>{if(name==='submit_trip_assisted_booking')throw new Error('El importe vigente cambió. Revisá el precio actualizado y volvé a confirmar; no se creó ninguna reserva.');return mocks.rpc.mock.calls.filter(c=>c[0]==='submit_trip_assisted_booking').length?next:seen;});
    render(form());
    await waitFor(()=>expect(screen.getByText('Etapa 2 · precio vigente')).toBeTruthy());
    fill();fireEvent.click(screen.getByRole('checkbox',{name:/Leí y acepto/}));fireEvent.click(screen.getByRole('button',{name:'Reservar mi lugar'}));
    await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledWith('submit_trip_assisted_booking',expect.objectContaining({p_terms_version:'test-v1@oferta:oferta-a'})));
    expect(Object.keys(mocks.rpc.mock.calls.find(c=>c[0]==='submit_trip_assisted_booking')![1]).some(k=>/price|precio|monto|amount/i.test(k))).toBe(false);
    await waitFor(()=>expect(screen.getByText('Etapa 3 · precio vigente')).toBeTruthy());
    expect(screen.getByText(/El precio vigente se actualizó/)).toBeTruthy();
    expect(screen.getAllByText(/2\.359\.500/).length).toBe(2);
    expect(screen.getByRole('checkbox',{name:/Leí y acepto/}).getAttribute('aria-checked')).toBe('false');
    expect((screen.getByRole('button',{name:'Reservar mi lugar'}) as HTMLButtonElement).disabled).toBe(true);
  });
});
