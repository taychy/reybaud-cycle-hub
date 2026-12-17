import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/tripExtrasReport', async original => ({ ...await original<typeof import('@/lib/tripExtrasReport')>(), loadCampExtrasReport: m.load }));
import TripCampExtrasReport from './TripCampExtrasReport';

const FULL = '408a8eb8-fb62-4a50-ad6d-040bd5716797', MINI = '5380df24-6bbf-4d25-81cd-a1ab2b41bd94';
const current = {
  events: [{ id: MINI, title: 'Mini Camp San Luis Enero 2027' }, { id: FULL, title: 'Training Camp San Luis Enero 2027' }],
  reservations: [{ id: 'r1', event_id: FULL, nombre: 'Augusto Prueba', paquete: 'Camp completo · Habitación doble', reservation_status: 'solicitud_enviada', confirmed_at: null, cancelled_at: null }],
  requests: [{ id: 'q1', reservation_id: 'r1', event_id: FULL, addon_id: 'ad', addon_nombre: 'Traslado de Bicicleta', service_date: null, cantidad: 1, unit_price: 190000, currency: 'ARS', status: 'solicitada', reservation_addon_id: null }],
  addons: [],
};
const mount = (id = FULL) => render(<QueryClientProvider client={new QueryClient()}><TripCampExtrasReport eventId={id} eventTitle="Camp"><p>Reporte de siempre</p></TripCampExtrasReport></QueryClientProvider>);
beforeEach(() => m.load.mockReset());

describe('Reporte de extras del camp', () => {
  it('un evento sin «Preparar mi camp» (octubre) conserva su reporte de siempre', async () => {
    m.load.mockResolvedValue(null);
    mount('67b4e85d-b00b-4b74-9644-99458d948c65');
    expect(await screen.findByText('Reporte de siempre')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Extras del camp/ })).toBeNull();
  });

  it('muestra el error de consulta y deja reintentar', async () => {
    m.load.mockRejectedValueOnce(new Error('No se pudo leer los pedidos de extras: sin permiso')).mockResolvedValue(current);
    mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('sin permiso');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText(/0 unidad\(es\) contratada\(s\)/)).toBeInTheDocument();
  });

  it('caso actual: 0 contratados y un traslado solicitado de Full en reservas sin confirmar; el filtro Mini lo oculta', async () => {
    m.load.mockResolvedValue(current);
    mount();
    expect(await screen.findByText(/0 unidad\(es\) contratada\(s\) · 0 pedida\(s\) sin cargo · 1 en reservas sin confirmar/)).toBeInTheDocument();
    expect(screen.queryByText('Reporte de siempre')).toBeNull();
    expect(within(screen.getByRole('group', { name: 'Extras contratados' })).getByText('Todavía no hay extras contratados.')).toBeInTheDocument();
    const pend = within(screen.getByRole('group', { name: 'Reservas todavía sin confirmar' }));
    expect(pend.getByText('Traslado de Bicicleta')).toBeInTheDocument();
    expect(pend.getByText('Augusto Prueba')).toBeInTheDocument();
    expect(pend.getAllByText(/190\.000/)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Mini Camp San Luis Enero 2027' }));
    expect(screen.queryByText('Traslado de Bicicleta')).toBeNull();
  });

  it('vuelve a consultar al reabrir', async () => {
    m.load.mockResolvedValue(current);
    const first = mount();
    await screen.findByText('Traslado de Bicicleta');
    first.unmount();
    mount();
    await screen.findByText('Traslado de Bicicleta');
    expect(m.load).toHaveBeenCalledTimes(2);
  });
});
