import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TripAssistedSalesPanel from './TripAssistedSalesPanel';
import { type AssistedReceipt } from '@/lib/tripAssistedSale';
// Estas pruebas cubren el circuito asistido (modo de Eventos y Viajes apagado).
vi.mock('@/hooks/useTripNativeFlow', () => ({ useTripNativeFlow: () => false, useTripMpEnabled: () => false }));
const mocks=vi.hoisted(()=>({rpc:vi.fn(),receipt:null as unknown,rows:[] as unknown[]}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mocks.rpc,from:()=>{
 const chain:Record<string,unknown>={};for(const k of ['select','eq','order'])chain[k]=()=>chain;
 chain.then=(resolve:(x:unknown)=>unknown)=>Promise.resolve({data:mocks.rows,error:null}).then(resolve);return chain;
}}}));
vi.mock('@/components/event/TripAssistedReceipt',()=>({default:()=>null}));
vi.mock('./AssistedParticipantAccess',()=>({default:()=>null}));
const booking='00000000-0000-4000-8000-000000000081';
const makeReceipt=(status='pendiente_pago',validated=false):AssistedReceipt=>({ok:true,booking_id:booking,event_id:'5380df24-6bbf-4d25-81cd-a1ab2b41bd94',reference:'FIXTURE-81',expires_at:new Date(Date.now()+3600000).toISOString(),validated,automatic_payment_enabled:false,transfer:null,reservations:[{id:'00000000-0000-4000-8000-000000000082',name:'Persona Fixture',package:'Individual',total:1340000,paid:0,balance:1340000,due_now:402000,status,confirmed_at:null,installments:[{label:'Seña',amount:402000,paid:0,due_date:'2026-12-07'}]}]});
function setup(r:AssistedReceipt){mocks.receipt=r;mocks.rows=[{id:booking,reference:r.reference,email:'fixture@example.invalid',phone:'1112345678',validated_at:r.validated?'2026-12-07T19:00:00Z':null,expires_at:r.expires_at,attendees:[{firstName:'Persona',lastName:'Fixture'}],reservations:r.reservations.map(p=>({reservation:{reservation_status:p.status,confirmed_at:p.confirmed_at,amount_paid:p.paid,balance_due:p.balance}}))}];}
beforeEach(()=>{mocks.rpc.mockReset();setup(makeReceipt());mocks.rpc.mockImplementation(async()=>({data:mocks.receipt,error:null}));});
describe('Panel asistido · validación e ingreso separados',()=>{
 it('abrir vigente no registra pago ni valida automáticamente',async()=>{
 render(<TripAssistedSalesPanel eventId="5380df24-6bbf-4d25-81cd-a1ab2b41bd94"/>);
 fireEvent.click(await screen.findByRole('button',{name:'Revisar disponibilidad e identidad'}));
 await screen.findByRole('button',{name:'Validar y habilitar transferencia · sin cobrar'});
 expect(mocks.rpc).toHaveBeenCalledTimes(1);expect(mocks.rpc).toHaveBeenCalledWith('admin_get_trip_assisted_booking',{p_booking_id:booking});
 });
 it.each(['cancelada','vencida'])('%s solo se consulta sin validación ni ingresos',async(state)=>{
 const r=makeReceipt(state==='cancelada'?'cancelada':'pendiente_pago',true);if(state==='vencida')r.expires_at='2026-01-01T00:00:00Z';setup(r);
 render(<TripAssistedSalesPanel eventId={r.event_id}/>);fireEvent.click(screen.getByRole('button',{name:'Incluir historial'}));
 fireEvent.click(await screen.findByRole('button',{name:'Ver historial'}));await screen.findByRole('dialog');
 expect(screen.queryByRole('button',{name:'Validar y habilitar transferencia · sin cobrar'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Acreditar ingreso y actualizar reserva'})).toBeNull();expect(mocks.rpc).toHaveBeenCalledTimes(1);
 });
 it('validación vuelve a leer estado y precarga seña real, aún no registra dinero',async()=>{
 render(<TripAssistedSalesPanel eventId="5380df24-6bbf-4d25-81cd-a1ab2b41bd94"/>);fireEvent.click(await screen.findByRole('button',{name:'Revisar disponibilidad e identidad'}));
 await screen.findByRole('dialog');fireEvent.change(screen.getByLabelText('Nota de validación / constancia *'),{target:{value:'Identidad y disponibilidad cotejadas'}});fireEvent.click(screen.getByRole('checkbox'));
 mocks.receipt=makeReceipt('pendiente_pago',true);fireEvent.click(screen.getByRole('button',{name:'Validar y habilitar transferencia · sin cobrar'}));
 await waitFor(()=>expect(screen.getByLabelText('Importe total recibido (ARS) *')).toHaveValue(402000));
 expect(mocks.rpc).toHaveBeenCalledWith('admin_validate_trip_assisted_booking',{p_booking_id:booking,p_note:'Identidad y disponibilidad cotejadas'});
 expect(mocks.rpc.mock.calls.some(c=>c[0]==='admin_register_trip_assisted_payment')).toBe(false);
 expect(screen.getByRole('button',{name:'Acreditar ingreso y actualizar reserva'})).toBeDisabled();
 });
});
