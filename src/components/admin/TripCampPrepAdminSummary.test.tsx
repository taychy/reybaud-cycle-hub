import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/tripAssistedSale', () => ({ assistedRpc: (name: string, args: Record<string, unknown>) => rpc(name, args) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import TripCampPrepAdminSummary from './TripCampPrepAdminSummary';
import { adminAddableExtras, adminExtraMaxQty, adminExtraNeedsDate } from '@/lib/tripCampPrep';

const R = '00000000-0000-4000-8000-000000000001'; const BICI = '00000000-0000-4000-8000-0000000000b1'; const REQ = '00000000-0000-4000-8000-0000000000c1';
const extra = (over = {}) => ({ id: BICI, nombre: 'Traslado de Bicicleta', descripcion: null, categoria: null, kind: 'transporte', meal_slot: null, per_date: false, fixed_date: null, nota: null, state: 'disponible', precio: 190000, currency: 'ARS', max: 1, ...over });
const prep = (requests: unknown[] = []) => ({ reservation_id: R, event_id: '00000000-0000-4000-8000-000000000002', editable: false, extra_night_date: null, event_start: '2027-01-18', event_end: '2027-01-24', prep: {}, extras: [extra()], requests });
const summary = (financial_enabled = true) => ({ base: 1950000, extras_total: 0, extras_balance: 0, installments_balance: 1365000, financial_enabled });
const mount = (onChanged = vi.fn()) => { render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TripCampPrepAdminSummary reservationId={R} onChanged={onChanged} /></QueryClientProvider>); return onChanged; };
const serve = (p: unknown, s: unknown) => rpc.mockImplementation(async (name: string) => name === 'get_my_trip_camp_prep' ? p : name === 'admin_get_trip_extras_summary' ? s : { ok: true });

describe('Ficha: extras del camp en una sola acción', () => {
  beforeEach(() => { rpc.mockReset(); vi.spyOn(window, 'confirm').mockReturnValue(true); });
  it('agrega un extra solo con la confirmación del pedido, enviando el precio mostrado', async () => {
    serve(prep(), summary()); const changed = mount();
    fireEvent.change(await screen.findByLabelText('Extra a agregar'), { target: { value: BICI } });
    const button = screen.getByRole('button', { name: 'Agregar y sumar al saldo' });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByLabelText('El participante pidió este extra y conoce su precio'));
    fireEvent.click(button);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('admin_add_trip_camp_extra', { p_reservation_id: R, p_addon_id: BICI, p_cantidad: 1, p_expected_price: 190000, p_service_date: null, p_consent: true, p_note: null }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(await screen.findByText(/no se registró ningún pago/)).toBeInTheDocument();
  });
  it('confirma y carga un pedido existente en un paso; el cargado solo se quita con motivo', async () => {
    const req = (status: string) => ({ id: REQ, addon_id: BICI, nombre: 'Traslado de Bicicleta', meal_slot: null, service_date: null, cantidad: 1, unit_price: 190000, currency: 'ARS', status, decision_note: null });
    serve(prep([req('solicitada')]), summary()); mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar y sumar al saldo' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('admin_confirm_charge_trip_camp_extra', { p_request_id: REQ, p_service_date: null, p_note: null }));
  });
  it('sin cargo habilitado no ofrece acciones', async () => {
    serve(prep([{ id: REQ, addon_id: BICI, nombre: 'Traslado de Bicicleta', meal_slot: null, service_date: null, cantidad: 1, unit_price: 190000, currency: 'ARS', status: 'solicitada', decision_note: null }]), summary(false)); mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('deshabilitado');
    expect(screen.queryByRole('button', { name: 'Confirmar y sumar al saldo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Agregar y sumar al saldo' })).toBeNull();
  });
  it('reglas de alta: comidas con fecha y de a una, incluidos y sin precio fuera', () => {
    expect(adminExtraNeedsDate({ per_date: true, meal_slot: 'almuerzo', fixed_date: null })).toBe(true);
    expect(adminExtraNeedsDate({ per_date: false, meal_slot: 'cena', fixed_date: null })).toBe(true);
    expect(adminExtraNeedsDate({ per_date: false, meal_slot: null, fixed_date: '2027-01-17' })).toBe(false);
    expect(adminExtraMaxQty({ per_date: true, meal_slot: 'almuerzo', max: 5 })).toBe(1);
    expect(adminExtraMaxQty({ per_date: false, meal_slot: null, max: 3 })).toBe(3);
    expect(adminAddableExtras([extra(), extra({ state: 'incluido' }), extra({ precio: null }), extra({ state: 'agotado' })] as never).length).toBe(1);
    expect(adminAddableExtras([extra()] as never, [{ addon_id: BICI, status: 'cargada' }]).length).toBe(0);
    expect(adminAddableExtras([extra({ per_date: true, meal_slot: 'almuerzo' })] as never, [{ addon_id: BICI, status: 'cargada' }]).length).toBe(1);
  });
});
