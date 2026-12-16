import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ list: vi.fn(), decide: vi.fn(), charge: vi.fn() }));
vi.mock('@/lib/tripCampPrep', async original => ({
  ...await original<typeof import('@/lib/tripCampPrep')>(),
  listCampExtrasAdmin: m.list, decideCampExtra: m.decide, confirmChargeCampExtra: m.charge,
  getCampEventDates: async () => ({ start: '2027-01-21', end: '2027-01-24' }),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import TripCampExtrasAdminPanel from './TripCampExtrasAdminPanel';

const rq = (id: string, over: object) => ({ id: `00000000-0000-4000-8000-0000000000${id}`, addon_id: '00000000-0000-4000-8000-000000000001', nombre: 'Masaje 40 minutos', meal_slot: null, service_date: null, cantidad: 1, unit_price: 30000, currency: 'ARS', status: 'solicitada', decision_note: null, precio_vigente: 30000, ...over });
const data = (financial_enabled = false) => ({
  event_id: '5380df24-6bbf-4d25-81cd-a1ab2b41bd94', financial_enabled,
  participants: [
    { reservation_id: '00000000-0000-4000-8000-000000000011', nombre: 'Ana Prueba', paquete: 'Mini · Cabaña sin almuerzo ni cena', incluye_gastronomia: false, status: 'reserva_confirmada', activa: true, prep: { jersey: 'M', peloton: 'G2' },
      requests: [rq('a1', {}), rq('a2', { nombre: 'Cena de Bienvenida', meal_slot: 'cena', unit_price: 45000, precio_vigente: 45000 }), rq('a3', { nombre: 'Masaje 50 minutos', unit_price: 45000, precio_vigente: 50000 }), rq('a4', { nombre: 'Traslado de Bicicleta', unit_price: 190000, precio_vigente: 190000, status: 'confirmada' })] },
    { reservation_id: '00000000-0000-4000-8000-000000000012', nombre: 'Beto Sin Pedidos', paquete: 'Mini · Doble', incluye_gastronomia: true, status: 'pendiente_pago', activa: true, prep: {}, requests: [] },
  ],
});
const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TripCampExtrasAdminPanel eventId="5380df24-6bbf-4d25-81cd-a1ab2b41bd94" /></QueryClientProvider>);
const row = (name: string) => screen.getByText(new RegExp(`^${name}`)).closest('li')!;
beforeEach(() => { m.list.mockReset(); m.decide.mockReset().mockResolvedValue({}); m.charge.mockReset(); });

describe('Extras del camp · administración', () => {
  it('resume por participante y abrir no modifica nada', async () => {
    m.list.mockResolvedValue(data());
    mount();
    const p = await screen.findByLabelText('Participante Ana Prueba');
    expect(within(p).getByText(/Jersey M · Pelotón G2/)).toBeInTheDocument();
    expect(screen.getByText('3 pedidos pendientes de revisión')).toBeInTheDocument();
    expect(screen.queryByLabelText('Participante Beto Sin Pedidos')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Todos' }));
    expect(screen.getByLabelText('Participante Beto Sin Pedidos')).toBeInTheDocument();
    expect(m.decide).not.toHaveBeenCalled(); expect(m.charge).not.toHaveBeenCalled();
  });
  it('confirmar disponibilidad no genera cargo; con la confirmación financiera deshabilitada no existe el botón', async () => {
    m.list.mockResolvedValue(data());
    mount();
    await screen.findByLabelText('Participante Ana Prueba');
    expect(screen.getByText(/La generación de cargos está deshabilitada/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generar cargo' })).toBeNull();
    fireEvent.click(within(row('Masaje 40 minutos')).getByRole('button', { name: 'Confirmar disponibilidad' }));
    await waitFor(() => expect(m.decide).toHaveBeenCalledExactlyOnceWith('00000000-0000-4000-8000-0000000000a1', 'confirmar', null, null));
    expect(m.charge).not.toHaveBeenCalled();
  });
  it('cena especial exige fecha; precio cambiado solo permite rechazar; rechazo exige motivo', async () => {
    m.list.mockResolvedValue(data());
    mount();
    await screen.findByLabelText('Participante Ana Prueba');
    const cena = row('Cena de Bienvenida');
    expect(within(cena).getByRole('button', { name: 'Confirmar disponibilidad' })).toBeDisabled();
    fireEvent.change(await within(cena).findByLabelText('Fecha de Cena de Bienvenida'), { target: { value: '2027-01-21' } });
    fireEvent.click(within(cena).getByRole('button', { name: 'Confirmar disponibilidad' }));
    await waitFor(() => expect(m.decide).toHaveBeenLastCalledWith('00000000-0000-4000-8000-0000000000a2', 'confirmar', null, '2027-01-21'));
    const caro = row('Masaje 50 minutos');
    expect(within(caro).getByRole('button', { name: 'Confirmar disponibilidad' })).toBeDisabled();
    fireEvent.click(within(caro).getByRole('button', { name: 'Rechazar' }));
    const confirm = within(caro).getByRole('button', { name: 'Confirmar rechazo' });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(caro).getByLabelText('Motivo del rechazo'), { target: { value: 'Cambió la tarifa' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(m.decide).toHaveBeenLastCalledWith('00000000-0000-4000-8000-0000000000a3', 'rechazar', 'Cambió la tarifa', null));
  });
});
