import { describe, expect, it, vi } from 'vitest';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/tripAssistedSale', () => ({ assistedRpc: rpc }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import {
  buildCampPrepPayload, campDates, canRequestExtra, extraPriceLabel, isCampPrepUnavailable, mealDatesAvailable, needsDateToConfirm,
  priceChanged, requestCampExtra, type CampExtra, type CampRequest,
} from './tripCampPrep';
import { addonActivationError } from './eventAddonDraft';

const cena: CampExtra = { id: '00000000-0000-4000-8000-000000000001', nombre: 'Cena regular', descripcion: null, categoria: 'comida_regular', kind: 'comida', meal_slot: 'cena', per_date: true, fixed_date: null, nota: null, state: 'disponible', precio: 45000, currency: 'ARS', max: 1 };
const masaje: CampExtra = { ...cena, id: '00000000-0000-4000-8000-000000000002', nombre: 'Masaje', kind: 'servicio', meal_slot: null, per_date: false, precio: 30000 };
const req = (over: Partial<CampRequest>): CampRequest => ({ id: '00000000-0000-4000-8000-0000000000aa', addon_id: cena.id, nombre: 'Cena regular', meal_slot: 'cena', service_date: '2027-01-22', cantidad: 1, unit_price: 45000, currency: 'ARS', status: 'solicitada', decision_note: null, ...over });
const mini = { editable: true, event_start: '2027-01-21', event_end: '2027-01-24' };
const fmt = (n: number) => `$${n}`;

describe('Preparar mi camp', () => {
  it('fechas literales del camp, sin corrimiento de zona horaria', () => {
    expect(campDates('2027-01-21', '2027-01-24')).toEqual(['2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24']);
    expect(campDates('2027-01-30', '2027-02-01')).toEqual(['2027-01-30', '2027-01-31', '2027-02-01']);
    expect(campDates(null, '2027-01-24')).toEqual([]);
  });
  it('gastronomía: una cena por fecha, sea regular, de bienvenida o de cierre', () => {
    const bienvenida = req({ id: '00000000-0000-4000-8000-0000000000ab', addon_id: '00000000-0000-4000-8000-000000000009', nombre: 'Cena de Bienvenida', service_date: '2027-01-21', status: 'confirmada' });
    const data = { ...mini, requests: [req({}), bienvenida, req({ id: '00000000-0000-4000-8000-0000000000ac', service_date: '2027-01-23', status: 'rechazada' })] };
    expect(mealDatesAvailable(cena, data)).toEqual(['2027-01-23', '2027-01-24']);
    const almuerzo: CampExtra = { ...cena, id: '00000000-0000-4000-8000-000000000003', nombre: 'Almuerzo regular', meal_slot: 'almuerzo' };
    expect(mealDatesAvailable(almuerzo, data)).toHaveLength(4);
  });
  it('comida incluida en el paquete, sin cupo o reserva cerrada: no se puede pedir', () => {
    expect(canRequestExtra({ ...cena, state: 'incluido', precio: null }, { ...mini, requests: [] })).toBe(false);
    expect(canRequestExtra({ ...masaje, state: 'agotado' }, { ...mini, requests: [] })).toBe(false);
    expect(canRequestExtra(masaje, { ...mini, editable: false, requests: [] })).toBe(false);
    expect(canRequestExtra(masaje, { ...mini, requests: [] })).toBe(true);
    expect(canRequestExtra(masaje, { ...mini, requests: [req({ addon_id: masaje.id, meal_slot: null, service_date: null })] })).toBe(false);
    expect(extraPriceLabel({ ...cena, state: 'incluido', precio: null }, fmt)).toBe('Incluido en tu paquete');
    expect(extraPriceLabel(cena, fmt)).toBe('$45000 por servicio');
  });
  it('envía el precio mostrado y la fecha para que el servidor rechace uno distinto', async () => {
    rpc.mockRejectedValue(new Error('x'));
    await requestCampExtra('r', cena, 1, '2027-01-22').catch(() => null);
    expect(rpc).toHaveBeenLastCalledWith('request_my_trip_camp_extra', { p_reservation_id: 'r', p_addon_id: cena.id, p_cantidad: 1, p_expected_price: 45000, p_service_date: '2027-01-22' });
  });
  it('Mini sin noche previa: no se envía el interés', () => {
    expect(buildCampPrepPayload({ peloton: 'G2', noche_extra_interes: true, dieta: '  ' }, false)).toEqual({ peloton: 'G2' });
    expect(buildCampPrepPayload({ noche_extra_interes: true }, true)).toEqual({ noche_extra_interes: true });
  });
  it('administración: cena especial sin fecha exige fecha; precio cambiado bloquea confirmar', () => {
    expect(needsDateToConfirm({ meal_slot: 'cena', service_date: null })).toBe(true);
    expect(needsDateToConfirm({ meal_slot: 'cena', service_date: '2027-01-21' })).toBe(false);
    expect(needsDateToConfirm({ meal_slot: null, service_date: null })).toBe(false);
    expect(priceChanged({ unit_price: 45000, precio_vigente: 50000 })).toBe(true);
    expect(priceChanged({ unit_price: 45000, precio_vigente: 45000 })).toBe(false);
  });
  it('función pendiente de instalar se detecta (falla cerrada)', () => {
    expect(isCampPrepUnavailable(new Error('Could not find the function public.get_my_trip_camp_prep'))).toBe(true);
    expect(isCampPrepUnavailable(new Error('No autorizado'))).toBe(false);
  });
  it('un extra opcional solo se activa con precio de venta positivo', () => {
    expect(addonActivationError({ tipo: 'opcional', precio: 0 })).not.toBeNull();
    expect(addonActivationError({ tipo: 'opcional', precio: 10 })).toBeNull();
  });
});

describe('extraNightHint', () => {
  it('toma el desayuno de la regla del viaje y no promete nada si no hay regla', async () => {
    const { extraNightHint } = await import('./tripCampPrep');
    expect(extraNightHint([{ kind: 'noche', nota: 'Desayuno incluido. Sujeta a confirmación.' }])).toBe('consulta sujeta a confirmación, con desayuno, sin cobro');
    expect(extraNightHint([{ kind: 'noche', nota: 'Sin desayuno. Sujeta a confirmación.' }, { kind: 'servicio', nota: null }])).toBe('consulta sujeta a confirmación, sin desayuno, sin cobro');
    expect(extraNightHint([{ kind: 'comida', nota: 'x' }])).toBe('consulta sujeta a confirmación, sin cobro');
  });
});
