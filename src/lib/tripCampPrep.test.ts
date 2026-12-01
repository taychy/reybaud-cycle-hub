import { describe, expect, it, vi } from 'vitest';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/tripAssistedSale', () => ({ assistedRpc: rpc }));
import { buildCampPrepPayload, extraPriceLabel, isCampPrepUnavailable, setCampExtra, type CampExtra } from './tripCampPrep';
import { addonActivationError } from './eventAddonDraft';

const base: CampExtra = { id: '00000000-0000-4000-8000-000000000001', nombre: 'Cena', descripcion: null, categoria: 'gastronomia', state: 'disponible', precio: 35000, currency: 'ARS', max: 1, contratado: 0 };
const fmt = (n: number) => `$${n}`;
describe('Preparar mi camp', () => {
  it('extra sin precio se muestra "A cotizar"', () => {
    expect(extraPriceLabel({ ...base, state: 'a_cotizar', precio: null }, fmt)).toBe('A cotizar');
    expect(extraPriceLabel({ ...base, precio: 0 }, fmt)).toBe('A cotizar');
    expect(extraPriceLabel({ ...base, state: 'incluido' }, fmt)).toBe('Incluido en tu paquete');
  });
  it('envía el precio mostrado para que el servidor rechace uno distinto; interés va sin precio', async () => {
    rpc.mockRejectedValue(new Error('x'));
    await setCampExtra('r', base, 1).catch(() => null);
    expect(rpc).toHaveBeenLastCalledWith('set_my_trip_camp_extra', { p_reservation_id: 'r', p_addon_id: base.id, p_cantidad: 1, p_expected_price: 35000 });
    await setCampExtra('r', { ...base, state: 'a_cotizar', precio: null }, 1).catch(() => null);
    expect(rpc.mock.lastCall?.[1].p_expected_price).toBeNull();
  });
  it('Mini sin noche extra: no se envía el interés', () => {
    expect(buildCampPrepPayload({ peloton: 'G2', noche_extra_interes: true, dieta: '  ' }, false)).toEqual({ peloton: 'G2' });
    expect(buildCampPrepPayload({ noche_extra_interes: true }, true)).toEqual({ noche_extra_interes: true });
  });
  it('función pendiente de instalar se detecta (falla cerrada)', () => {
    expect(isCampPrepUnavailable(new Error('Could not find the function public.get_my_trip_camp_prep'))).toBe(true);
    expect(isCampPrepUnavailable(new Error('No autorizado'))).toBe(false);
  });
  it('un extra opcional solo se activa con precio de venta positivo', () => {
    expect(addonActivationError({ tipo: 'opcional', precio: 0 })).not.toBeNull();
    expect(addonActivationError({ tipo: 'opcional', precio: 10 })).toBeNull();
    expect(addonActivationError({ tipo: 'incluido', precio: 0 })).toBeNull();
  });
});
