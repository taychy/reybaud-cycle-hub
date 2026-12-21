import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
import SharedTripIntakeGuide from './SharedTripIntakeGuide';

const full = '408a8eb8-fb62-4a50-ad6d-040bd5716797';
const pkg = '02ce40fb-9c74-4a97-a820-d1978db5cd26';
const pablo = { nombre: 'Pablo', apellido: 'Sintético', email: 'pablo@example.com', hasHistory: true };
const show = (packageId = pkg) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <SharedTripIntakeGuide eventId={full} packageId={packageId} packageLabel="Habitación individual" person={pablo} />
  </QueryClientProvider>,
);

describe('Paso a paso de inscripción con enlace', () => {
  beforeEach(() => rpc.mockReset());

  it('con plaza: copia el enlace del paquete elegido y no escribe nada', async () => {
    rpc.mockResolvedValue({ data: { ok: true, remaining: 1 }, error: null });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    show();
    expect(screen.getByText(/reserva anterior está cancelada.*no se reactiva/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /Copiar enlace de inscripción · Habitación individual/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/san-luis-2027?camp=full&paquete=${pkg}`));
    expect(await screen.findByText(/no se envió ningún mensaje/)).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledTimes(1); // solo la lectura de disponibilidad
    expect(rpc).toHaveBeenCalledWith('get_trip_request_capacity', { p_event_id: full, p_package_id: pkg });
  });

  it('sin plazas: explica el motivo y no ofrece el enlace', async () => {
    rpc.mockResolvedValue({ data: { ok: true, remaining: 0, limit_reason: 'inventario total del alojamiento completo en al menos una noche' }, error: null });
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Sin plazas para este paquete: inventario total/);
    expect(screen.queryByRole('button', { name: /Copiar enlace/ })).toBeNull();
  });

  it('si falla la lectura no ofrece el enlace y permite reintentar', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'permission denied' } }).mockResolvedValue({ data: { ok: true, remaining: 2 }, error: null });
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent(/No se pudo leer la disponibilidad/);
    expect(screen.queryByRole('button', { name: /Copiar enlace/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('button', { name: /Copiar enlace/ })).toBeInTheDocument();
  });

  it('sin paquete elegido no consulta ni ofrece nada, y nunca presenta la unidad como confirmada', () => {
    show('');
    expect(screen.getByText('Elegí primero el paquete.')).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.getByText(/sigue siendo provisional/)).toBeInTheDocument();
    expect(screen.getByText(/La plaza no queda retenida antes de ese paso/)).toBeInTheDocument();
  });
});
