import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ get: vi.fn(), ask: vi.fn(), withdraw: vi.fn(), save: vi.fn(), edit: vi.fn(), manage: vi.fn() }));
vi.mock('@/lib/tripCampPrep', async original => ({
  ...await original<typeof import('@/lib/tripCampPrep')>(),
  getCampPrep: m.get, requestCampExtra: m.ask, withdrawCampExtra: m.withdraw, saveCampPrep: m.save, editCampExtraRequest: m.edit, manageCampExtra: m.manage,
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import TripCampPrep from './TripCampPrep';

const R = '00000000-0000-4000-8000-000000000011';
const extra = (id: string, over: object) => ({ id: `00000000-0000-4000-8000-0000000000${id}`, nombre: 'Masaje 40 minutos', descripcion: null, categoria: 'servicio', kind: 'servicio', meal_slot: null, per_date: false, fixed_date: null, nota: null, state: 'disponible', precio: 30000, currency: 'ARS', max: 1, ...over });
const base = (over: object = {}) => ({
  reservation_id: R, event_id: '00000000-0000-4000-8000-000000000042', editable: true, extra_night_date: null, event_start: '2027-01-21', event_end: '2027-01-24', prep: {},
  extras: [extra('e1', {}), extra('e2', { nombre: 'Cena regular', kind: 'comida', meal_slot: 'cena', per_date: true, precio: 45000 }), extra('e3', { nombre: 'Almuerzo regular', kind: 'comida', meal_slot: 'almuerzo', per_date: true, state: 'incluido', precio: null })],
  requests: [{ id: '00000000-0000-4000-8000-0000000000b1', addon_id: '00000000-0000-4000-8000-0000000000e9', nombre: 'Cena de Bienvenida', meal_slot: 'cena', service_date: '2027-01-21', cantidad: 1, unit_price: 45000, currency: 'ARS', status: 'confirmada', decision_note: null }],
  ...over,
});
const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TripCampPrep reservationId={R} /></QueryClientProvider>);
beforeEach(() => { Object.values(m).forEach(f => f.mockReset()); });

describe('Preparar mi camp · titular', () => {
  it('pide una cena con fecha y precio mostrado; no ofrece la fecha de la cena de bienvenida ni lo incluido', async () => {
    m.get.mockResolvedValue(base()); m.ask.mockResolvedValue(base());
    mount();
    const fecha = await screen.findByLabelText('Fecha para Cena regular');
    expect(within(fecha).queryByRole('option', { name: '21/01' })).toBeNull();
    expect(within(fecha).getByRole('option', { name: '22/01' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pedir Cena regular' })).toBeDisabled();
    expect(screen.getByText('Incluido en tu paquete')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pedir Almuerzo regular' })).toBeNull();
    fireEvent.change(fecha, { target: { value: '2027-01-22' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pedir Cena regular' }));
    await waitFor(() => expect(m.ask).toHaveBeenCalledTimes(1));
    expect(m.ask.mock.calls[0]).toEqual([R, expect.objectContaining({ nombre: 'Cena regular', precio: 45000 }), 1, '2027-01-22']);
    expect(await screen.findByText(/No suma a tu saldo/)).toBeInTheDocument();
  });
  it('un pedido ya confirmado por administración no se puede quitar; uno pendiente sí', async () => {
    m.get.mockResolvedValue(base({ requests: [...base().requests, { id: '00000000-0000-4000-8000-0000000000b2', addon_id: '00000000-0000-4000-8000-0000000000e1', nombre: 'Masaje 40 minutos', meal_slot: null, service_date: null, cantidad: 1, unit_price: 30000, currency: 'ARS', status: 'solicitada', decision_note: null }] }));
    m.withdraw.mockResolvedValue(base());
    mount();
    const list = await screen.findByRole('list', { name: 'Mis pedidos' });
    expect(within(list).getAllByRole('button', { name: 'Quitar' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Pedir Masaje 40 minutos' })).toBeNull();
    fireEvent.click(within(list).getByRole('button', { name: 'Quitar' }));
    await waitFor(() => expect(m.withdraw).toHaveBeenCalledExactlyOnceWith(R, '00000000-0000-4000-8000-0000000000b2'));
  });
  it('permite cambiar una fecha pendiente de forma atómica sin cargar otro pedido', async () => {
    const pending = { ...base().requests[0], addon_id: base().extras[1].id, status: 'solicitada', nombre: 'Cena regular' };
    m.get.mockResolvedValue(base({ requests: [pending] })); m.edit.mockResolvedValue(base());
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Modificar pedido' }));
    fireEvent.change(screen.getByLabelText('Nueva fecha del pedido'), { target: { value: '2027-01-22' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambio' }));
    await waitFor(() => expect(m.edit).toHaveBeenCalledWith(R, pending, 1, '2027-01-22'));
    expect(m.ask).not.toHaveBeenCalled(); expect(m.withdraw).not.toHaveBeenCalled();
  });
  it('reserva cancelada o vencida: solo lectura, sin pedir ni guardar', async () => {
    m.get.mockResolvedValue(base({ editable: false }));
    mount();
    expect(await screen.findByText('Esta reserva no admite cambios.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pedir/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar mi ficha' })).toBeNull();
    expect(m.ask).not.toHaveBeenCalled(); expect(m.save).not.toHaveBeenCalled();
  });
  it('en enlace privado de externo pasa el token al leer y guardar, y oculta la ficha si el servidor rechaza el acceso', async () => {
    const tok = 'a'.repeat(32);
    m.get.mockResolvedValue(base()); m.save.mockResolvedValue(base());
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(<QueryClientProvider client={qc}><TripCampPrep reservationId={R} accessToken={tok} /></QueryClientProvider>);
    await screen.findByText('Preparar mi camp');
    expect(m.get).toHaveBeenCalledWith(R, tok);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar mi ficha' }));
    await waitFor(() => expect(m.save).toHaveBeenCalledWith(R, {}, tok));
    unmount();
    m.get.mockRejectedValue(new Error('No autorizado'));
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TripCampPrep reservationId={R} accessToken={tok} /></QueryClientProvider>);
    await waitFor(() => expect(m.get).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Preparar mi camp')).toBeNull();
  });
});

describe('San Luis enero · contratación directa como octubre', () => {
  const jan = (over: object = {}) => base({ event_id: '5380df24-6bbf-4d25-81cd-a1ab2b41bd94', requests: [], ...over });
  it('contrata con consentimiento y refresca el saldo', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const refresh = vi.fn();
    m.get.mockResolvedValue(jan()); m.manage.mockResolvedValue(jan());
    render(<QueryClientProvider client={new QueryClient()}><TripCampPrep reservationId={R} onRefresh={refresh} /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Contratar Masaje 40 minutos' }));
    await waitFor(() => expect(m.manage).toHaveBeenCalledWith(R, 'add', expect.objectContaining({ qty: 1, price: 30000, date: null })));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(m.ask).not.toHaveBeenCalled();
    confirm.mockRestore();
  });
  it('permite quitar un extra cargado desde el enlace privado', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const tok = 'a'.repeat(32);
    const r = { ...base().requests[0], addon_id: base().extras[1].id, status: 'cargada' };
    m.get.mockResolvedValue(jan({requests:[r]})); m.manage.mockResolvedValue(jan());
    render(<QueryClientProvider client={new QueryClient()}><TripCampPrep reservationId={R} accessToken={tok} /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole('button', {name:'Quitar'}));
    await waitFor(() => expect(m.manage).toHaveBeenCalledWith(R, 'remove', {requestId:r.id}, tok));
    confirm.mockRestore();
  });
});
