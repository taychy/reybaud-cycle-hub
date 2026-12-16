import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TripAssistedReceipt from './TripAssistedReceipt';
import { assistedReceiptSchema, type AssistedReceipt } from '@/lib/tripAssistedSale';

vi.mock('@/components/reservation/TripConsumerRequestControls', () => ({ default: () => null }));

const base = (over: Partial<AssistedReceipt> = {}, status = 'pendiente_pago'): AssistedReceipt => assistedReceiptSchema.parse({
  ok: true, booking_id: '00000000-0000-4000-8000-000000000001', event_id: '00000000-0000-4000-8000-000000000002', reference: 'FIXTURE', expires_at: 'infinity', validated: false, automatic_payment_enabled: false,
  mp_enabled: true, transfer: { alias: 'alias.fixture', cbu: '0000000000000000000000', titular: 'Titular Fixture' },
  reservations: [{ id: '00000000-0000-4000-8000-000000000003', name: 'Persona Fixture', package: 'Cabaña', total: 830000, paid: 0, balance: 830000, due_now: 249000, status, confirmed_at: null, next_installment: 0, installments: [{ label: 'Seña', amount: 249000, paid: 0, due_date: '2026-12-11' }] }],
  ...over,
});

describe('Comprobante de reserva · medios de pago sin validación previa', () => {
  it('muestra transferencia y Mercado Pago apenas se crea la reserva', () => {
    render(<TripAssistedReceipt receipt={base()} allowPay payAuth={{ booking_id: 'b', secret: 's' }} />);
    expect(screen.getByText('alias.fixture')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pagar con Mercado Pago' })).toBeEnabled();
  });
  it('no ofrece Mercado Pago si el servidor no lo habilita, en vistas administrativas, sin importe exigible o cancelada', () => {
    const { rerender } = render(<TripAssistedReceipt receipt={base({ mp_enabled: false })} allowPay payAuth={{ booking_id: 'b', secret: 's' }} />);
    expect(screen.queryByRole('button', { name: 'Pagar con Mercado Pago' })).toBeNull();
    rerender(<TripAssistedReceipt receipt={base()} />);
    expect(screen.queryByRole('button', { name: 'Pagar con Mercado Pago' })).toBeNull();
    rerender(<TripAssistedReceipt receipt={base()} allowPay />); // sin prueba de acceso no se ofrece el cobro
    expect(screen.queryByRole('button', { name: 'Pagar con Mercado Pago' })).toBeNull();
    const settled = base(); settled.reservations[0].due_now = 0;
    rerender(<TripAssistedReceipt receipt={settled} allowPay payAuth={{ booking_id: 'b', secret: 's' }} />);
    expect(screen.queryByRole('button', { name: 'Pagar con Mercado Pago' })).toBeNull();
    rerender(<TripAssistedReceipt receipt={base({}, 'cancelada')} allowPay payAuth={{ booking_id: 'b', secret: 's' }} />);
    expect(screen.queryByRole('button', { name: 'Pagar con Mercado Pago' })).toBeNull();
  });
  it('respuestas anteriores sin los campos nuevos siguen siendo válidas y no ofrecen pago automático', () => {
    const legacy = base(); delete (legacy as { mp_enabled?: boolean }).mp_enabled; delete legacy.reservations[0].next_installment;
    render(<TripAssistedReceipt receipt={assistedReceiptSchema.parse(legacy)} allowPay payAuth={{ booking_id: 'b', secret: 's' }} />);
    expect(screen.queryByRole('button', { name: 'Pagar con Mercado Pago' })).toBeNull();
  });
  it('con las cuotas pagadas muestra el saldo de extras aparte y cómo pagarlo', () => {
    const r = base(); Object.assign(r.reservations[0], { total: 1020000, paid: 830000, balance: 190000, due_now: 0, next_installment: null, status: 'confirmada', extras_total: 190000, extras_balance: 190000, extras: [{ name: 'Traslado de Bicicleta', quantity: 1, subtotal: 190000 }] });
    render(<TripAssistedReceipt receipt={r} allowPay payAuth={{ booking_id: 'b', secret: 's' }} />);
    expect(screen.getByLabelText('Extras de Persona Fixture')).toHaveTextContent('Traslado de Bicicleta');
    expect(screen.getByLabelText('Extras de Persona Fixture')).toHaveTextContent('Saldo de extras');
    expect(screen.getByText('alias.fixture')).toBeInTheDocument();
    expect(screen.getByText(/Extras pendientes/)).toBeInTheDocument();
    expect(assistedReceiptSchema.parse({ ...r, reservations: [{ ...r.reservations[0], due_now: null }] }).reservations[0].due_now).toBe(0);
  });
});
