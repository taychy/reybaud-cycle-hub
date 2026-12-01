import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import StudentTripAssistedReceipt from './StudentTripAssistedReceipt';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), receipt: vi.fn(), prep: vi.fn() }));
vi.mock('./TripCampPrep', () => ({ default: (props: unknown) => { mocks.prep(props); return null; } }));
vi.mock('@/lib/tripAssistedSale', async original => ({ ...await original<typeof import('@/lib/tripAssistedSale')>(), assistedRpc: mocks.rpc }));
vi.mock('@/components/event/TripAssistedReceipt', () => ({ default: (props: unknown) => { mocks.receipt(props); return null; } }));
const response = {
  ok: true, booking_id: '00000000-0000-4000-8000-000000000001', event_id: '408a8eb8-fb62-4a50-ad6d-040bd5716797',
  reference: 'ISOLATED', expires_at: '2026-12-01T00:00:00Z', validated: false, automatic_payment_enabled: false, transfer: null,
  reservations: [{ id: '00000000-0000-4000-8000-000000000002', name: 'Alumna QA', package: 'Doble', total: 1950000, paid: 0, balance: 1950000, due_now: 585000, status: 'pendiente_pago', confirmed_at: null, installments: [] }],
};
beforeEach(() => { mocks.rpc.mockReset(); mocks.receipt.mockReset(); });
describe('lectura privada reutilizada de reserva asistida', () => {
  it('consulta por reserva, sin enviar identidad ni secreto de otro participante', async () => {
    mocks.rpc.mockResolvedValue(response);
    render(<StudentTripAssistedReceipt reservationId={response.reservations[0].id} />);
    await waitFor(() => expect(mocks.receipt).toHaveBeenCalled());
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('get_my_trip_assisted_reservation', { p_reservation_id: response.reservations[0].id });
    expect(mocks.receipt.mock.calls[0][0].receipt.reservations[0].balance).toBe(1950000);
    expect(mocks.receipt.mock.calls[0][0].receipt.transfer).toBeNull();
    expect(mocks.prep).toHaveBeenLastCalledWith({ reservationId: response.reservations[0].id });
  });
  it('no muestra una respuesta de la reserva anterior después de cambiar de identidad/reserva', async () => {
    let finish: (value: unknown) => void = () => {};
    mocks.rpc.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockRejectedValueOnce(new Error('Sin acceso'));
    const view = render(<StudentTripAssistedReceipt reservationId={response.reservations[0].id} />);
    view.rerender(<StudentTripAssistedReceipt reservationId="00000000-0000-4000-8000-000000000003" />);
    finish(response);
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledTimes(2));
    expect(mocks.receipt).not.toHaveBeenCalled();
  });
});