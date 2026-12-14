import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TripAssistedGestionSlot } from './TripAssistedSalesPanel';

const flow = vi.hoisted(() => ({ value: true as boolean | undefined, rpc: vi.fn() }));
vi.mock('@/hooks/useTripNativeFlow', () => ({ useTripNativeFlow: () => flow.value, useTripMpEnabled: () => false }));
const receipt = { ok: true, booking_id: '00000000-0000-4000-8000-000000000091', event_id: '5380df24-6bbf-4d25-81cd-a1ab2b41bd94', reference: 'FIXTURE-91', expires_at: 'infinity', validated: false, automatic_payment_enabled: false, transfer: null, reservations: [] };
const rows = [{ id: receipt.booking_id, reference: 'FIXTURE-91', email: 'fixture@example.invalid', phone: '1112345678', validated_at: null, expires_at: 'infinity', attendees: [{ firstName: 'Persona', lastName: 'Fixture' }], reservations: [{ reservation: { reservation_status: 'pendiente_pago', confirmed_at: null, amount_paid: 0, balance_due: 830000 } }] }];
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: flow.rpc, from: () => {
  const chain: Record<string, unknown> = {}; for (const k of ['select', 'eq', 'order']) chain[k] = () => chain;
  chain.then = (resolve: (x: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve); return chain;
} } }));
vi.mock('@/components/event/TripAssistedReceipt', () => ({ default: () => null }));
vi.mock('./AssistedParticipantAccess', () => ({ default: () => <p>acceso individual</p> }));
const id = '5380df24-6bbf-4d25-81cd-a1ab2b41bd94';
beforeEach(() => { flow.rpc.mockReset(); flow.rpc.mockResolvedValue({ data: receipt, error: null }); });

describe('Gestión · un solo circuito de reservas', () => {
  it('con el circuito de Eventos y Viajes no muestra el panel asistido arriba del listado', () => {
    flow.value = true;
    const { container } = render(<TripAssistedGestionSlot slot="primary" eventId={id} />);
    expect(container).toBeEmptyDOMElement();
  });
  it('sin saber el modo tampoco lo muestra arriba', () => {
    flow.value = undefined;
    const { container } = render(<><TripAssistedGestionSlot slot="primary" eventId={id} /><TripAssistedGestionSlot slot="secondary" eventId={id} /></>);
    expect(container).toBeEmptyDOMElement();
  });
  it('queda como consulta plegada con reemisión de acceso y sin validar ni acreditar ingresos', async () => {
    flow.value = true;
    render(<TripAssistedGestionSlot slot="secondary" eventId={id} />);
    expect(screen.getByText('Enlaces privados e historial de inscripción', { selector: 'summary' }).closest('details')).not.toHaveAttribute('open');
    fireEvent.click(await screen.findByRole('button', { name: 'Ver historial y enlaces' }));
    expect(await screen.findByText('acceso individual')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Validar y habilitar transferencia · sin cobrar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Acreditar ingreso y actualizar reserva' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Cancelar reserva y liberar cupo/ })).toBeNull();
    expect(flow.rpc).toHaveBeenCalledTimes(1);
    expect(flow.rpc).toHaveBeenCalledWith('admin_get_trip_assisted_booking', { p_booking_id: receipt.booking_id });
  });
  it('con el circuito asistido activo conserva el panel principal y no duplica el secundario', () => {
    flow.value = false;
    render(<><TripAssistedGestionSlot slot="primary" eventId={id} /><TripAssistedGestionSlot slot="secondary" eventId={id} /></>);
    expect(screen.getAllByRole('heading', { name: 'Reservas · venta asistida' })).toHaveLength(1);
    expect(screen.queryByText('Enlaces privados e historial de inscripción')).toBeNull();
  });
});
