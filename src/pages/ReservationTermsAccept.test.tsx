import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ReservationTermsAccept from './ReservationTermsAccept';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
const token = 'a'.repeat(48);
const info = { status: 'pendiente', event_title: 'Camp QA', terms: { version: 'QA-2027', politica_sena: 'Condiciones exclusivamente de prueba' }, summary: {
  event_id: '408a8eb8-fb62-4a50-ad6d-040bd5716797', package_id: 'f6f4bc69-e7cb-42b6-9d6e-063104bf215a', package: 'Doble', check_in: '2027-01-18', check_out: '2027-01-24', price: 1950000, currency: 'ARS', source_sha256: 'b'.repeat(64),
  provider: { name: 'Proveedor QA', tax_id: 'Identidad QA', address: 'Domicilio QA', contact: 'Canal QA' }, insurance: { accredited: true, policy_number: 'Póliza exclusivamente QA', proof_reference: 'Documento exclusivamente QA', insurer: 'Seguro QA', validity: 'Vigencia QA', risks: 'Riesgos QA', limits: 'Limites QA', exclusions: 'Exclusiones QA' },
  payment_plan: { calculated: { total: 1950000, installments: [{ numero: 0, descripcion: 'Seña', monto: 585000, due_date: '2026-11-28' }, { numero: 1, descripcion: 'Primera cuota', monto: 682500, due_date: '2026-12-15' }, { numero: 2, descripcion: 'Segunda cuota', monto: 682500, due_date: '2027-01-10' }] } },
} };
const open = () => render(<MemoryRouter initialEntries={[`/condiciones/${token}`]}><Routes><Route path='/condiciones/:token' element={<ReservationTermsAccept />} /></Routes></MemoryRouter>);
beforeEach(() => rpc.mockReset());
describe('Aceptación individual antes del cobro', () => {
  it('solo envía la versión exacta tras consentimiento y permite reintentar si el servidor rechaza', async () => {
    rpc.mockResolvedValueOnce({ data: info, error: null }).mockResolvedValueOnce({ data: null, error: { message: 'Rechazo QA' } }).mockResolvedValueOnce({ data: { ok: true, aceptado_at: '2026-11-28T22:00:00Z' }, error: null });
    open();
    const button = await screen.findByRole('button', { name: 'Aceptar condiciones' });
    fireEvent.click(button);
    expect(rpc).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Acepto las condiciones' }));
    fireEvent.click(button);
    await waitFor(() => expect(button).not.toBeDisabled());
    expect(rpc).toHaveBeenNthCalledWith(2, 'accept_reservation_terms_by_token', { p_token: token, p_version: 'QA-2027' });
    fireEvent.click(button);
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(3));
    expect(rpc).toHaveBeenNthCalledWith(3, 'accept_reservation_terms_by_token', { p_token: token, p_version: 'QA-2027' });
  });
});
 it('cambiar la versión exige consentimiento nuevo sin aceptar automáticamente', async () => {
  rpc.mockResolvedValue({ data: info, error: null });
  const { TermsAcceptForm } = await import('@/components/reservation/ReservationTermsPending');
  const accept = vi.fn().mockResolvedValue(null);
  const view = render(<TermsAcceptForm inscription terms={{ version:'v1' }} onAccept={accept} />);
  fireEvent.click(screen.getByRole('checkbox', { name:'Acepto las condiciones' }));
  view.rerender(<TermsAcceptForm inscription terms={{ version:'v2' }} onAccept={accept} />);
  expect(screen.getByRole('button', { name:'Aceptar condiciones' })).toBeDisabled();
  expect(accept).not.toHaveBeenCalled();
 });
