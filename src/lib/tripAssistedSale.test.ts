import { describe, expect, it } from 'vitest';
import { assistedAdminState, assistedState, assistedSplit, assistedOfferSchema, readAssistedAccess, shouldOpenAssistedCheckout, canOfferAssistedReopen, type AssistedReceipt } from './tripAssistedSale';
import { sanLuisPackages } from './sanLuisPreRegistration';
describe('Venta asistida real', () => {
  it('una reserva propia verificada permanece en Mis Reservas, no vuelve a nueva inscripción', () => expect(shouldOpenAssistedCheckout('00000000-0000-4000-8000-000000000002')).toBe(false));
  it('sin reserva propia verificada conserva el checkout asistido público', () => expect(shouldOpenAssistedCheckout(null)).toBe(true));
  it('preserva ocho precios definitivos', () => expect(Object.values(sanLuisPackages).flat().map(p => p.price)).toEqual([1950000,2480000,1950000,1420000,1070000,1340000,1070000,830000]));
  it('distribuye 30% del doble para dos personas sin crear más ingreso', () => expect(assistedSplit(1170000,2)).toEqual([585000,585000]));
  it('centavos se conservan en el último participante', () => expect(assistedSplit(100,3)).toEqual([33.33,33.33,33.34]));
  it('importe cero nunca acredita una seña', () => expect(() => assistedSplit(0,1)).toThrow());
  it('estado confirmada requiere dinero y constancia, no solo un texto de estado', () => {
    const r = {reservations:[{status:'confirmada',confirmed_at:'2026-11-28',paid:0}]} as AssistedReceipt;
    expect(assistedState(r)).toBe('pendiente_seña');
    r.reservations[0].paid=585000;expect(assistedState(r)).toBe('confirmada');
  });
  it('pasarela automática habilitada es rechazada', () => expect(assistedOfferSchema.safeParse({ok:true,price:1950000,package:'Doble',currency:'ARS',validity_hours:48,automatic_payment_enabled:true,terms:{version:'1',title:'Condiciones',text:'x'.repeat(200)}}).success).toBe(false));
  it('UUID sin secreto nunca habilita consulta de reserva', () => expect(readAssistedAccess('?reserva=408a8eb8-fb62-4a50-ad6d-040bd5716797','#inscripcion')).toBeNull());
});
describe('Elegibilidad administrativa asistida', () => {
  const now = Date.parse('2026-12-07T19:00:00Z');
  const pending = {expires_at:'2026-12-09T14:53:00Z',validated:false,reservations:[{status:'pendiente_pago',paid:0,confirmed_at:null}]} as AssistedReceipt;
  it('vigente Mini espera validación sin ingreso', () => expect(assistedAdminState(pending,now)).toBe('pendiente_validacion'));
  it('validación sin seña no confirma', () => expect(assistedAdminState({...pending,validated:true},now)).toBe('pendiente_seña'));
  it('vencida no ofrece acreditación aunque tenga validación', () => expect(assistedAdminState({...pending,validated:true,expires_at:'2026-12-07T18:00:00Z'},now)).toBe('vencida'));
  it('cancelada prevalece sobre vigencia y pago', () => expect(assistedAdminState({...pending,reservations:[{...pending.reservations[0],status:'cancelada'}]},now)).toBe('cancelada'));
  it('confirmada permite cuotas posteriores a la vigencia inicial', () => expect(assistedAdminState({...pending,validated:true,expires_at:'2026-12-06T00:00:00Z',reservations:[{...pending.reservations[0],status:'confirmada',paid:402000,confirmed_at:'2026-12-07T18:00:00Z'}]},now)).toBe('confirmada'));
  it('fecha no determinada cierra las acciones', () => expect(assistedAdminState({...pending,expires_at:''},now)).toBe('vencida'));
});

describe('reservas sin vencimiento (circuito de Eventos y Viajes)', () => {
  it('una reserva sin vencimiento no figura vencida ni pendiente de validación', async () => {
    const { assistedAdminState, assistedNoExpiry } = await import('./tripAssistedSale');
    expect(assistedNoExpiry('infinity')).toBe(true);
    expect(assistedAdminState({ expires_at: 'infinity', validated: false, reservations: [{ status: 'pendiente_pago', paid: 0, confirmed_at: null }] })).toBe('pendiente_seña');
    expect(assistedAdminState({ expires_at: 'infinity', validated: false, reservations: [{ status: 'cancelada', paid: 0, confirmed_at: null }] })).toBe('cancelada');
  });
  it('con vencimiento real se conserva la regla anterior', async () => {
    const { assistedAdminState } = await import('./tripAssistedSale');
    expect(assistedAdminState({ expires_at: '2026-12-01T00:00:00Z', validated: true, reservations: [{ status: 'pendiente_pago', paid: 0, confirmed_at: null }] }, Date.parse('2026-12-05T00:00:00Z'))).toBe('vencida');
  });
});

describe('reapertura desde el panel', () => {
  it('solo se ofrece a una reserva asistida cancelada con pago validado', () => {
    expect(canOfferAssistedReopen({ created_by: 'public_assisted', reservation_status: 'cancelada', amount_paid: 408030 })).toBe(true);
    expect(canOfferAssistedReopen({ created_by: 'public_assisted', reservation_status: 'cancelada', amount_paid: 0 })).toBe(false);
    expect(canOfferAssistedReopen({ created_by: 'public_assisted', reservation_status: 'pendiente_pago', amount_paid: 408030 })).toBe(false);
    expect(canOfferAssistedReopen({ created_by: 'admin', reservation_status: 'cancelada', amount_paid: 408030 })).toBe(false);
  });
});
