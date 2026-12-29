import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Fixtures only: no real reservation, person or backend. The session is a plain admin: the panel has no role branch.
const rpc = vi.fn();
const writes = vi.fn();
const tables: Record<string, unknown> = {};
vi.mock('@/lib/tripAssistedSale', () => ({ assistedRpc: (name: string, args: Record<string, unknown>) => rpc(name, args) }));
vi.mock('@/components/admin/ExtraNightEditDialog', () => ({ default: () => null }));
vi.mock('@/integrations/supabase/client', () => {
  const builder = (table: string) => {
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order', 'limit', 'maybeSingle']) b[m] = () => b;
    for (const m of ['insert', 'update', 'delete']) b[m] = (...a: unknown[]) => { writes(table, m, ...a); return b; };
    b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: tables[table] ?? null, error: null }).then(ok);
    return b;
  };
  return { supabase: { from: (t: string) => builder(t), auth: { getUser: async () => ({ data: { user: { id: 'admin-comun' } } }) } } };
});
import ReservationAddonsPanel from './ReservationAddonsPanel';
import { adminAddableNow, adminNoExtrasReason, unmatchedContracted } from '@/lib/tripCampPrep';

const FULL = '408a8eb8-fb62-4a50-ad6d-040bd5716797'; const MINI = '5380df24-6bbf-4d25-81cd-a1ab2b41bd94'; const OCT = '67b4e85d-b00b-4b74-9644-99458d948c65';
const R = '00000000-0000-4000-8000-000000000001'; const BICI = '00000000-0000-4000-8000-0000000000b1'; const MASAJE = '00000000-0000-4000-8000-0000000000b2';
const ALM = '00000000-0000-4000-8000-0000000000b3'; const REQ = '00000000-0000-4000-8000-0000000000c1'; const REQ2 = '00000000-0000-4000-8000-0000000000c2';
const extra = (over = {}) => ({ id: BICI, nombre: 'Traslado de Bicicleta', descripcion: null, categoria: null, kind: 'transporte', meal_slot: null, per_date: false, fixed_date: null, nota: null, state: 'disponible', precio: 190000, currency: 'ARS', max: 1, ...over });
const req = (over = {}) => ({ id: REQ, addon_id: BICI, nombre: 'Traslado de Bicicleta', meal_slot: null, service_date: null, cantidad: 1, unit_price: 190000, currency: 'ARS', status: 'solicitada', decision_note: null, ...over });
const prep = (eventId: string, extras: unknown[], requests: unknown[] = []) => ({ reservation_id: R, event_id: eventId, editable: false, extra_night_date: null, event_start: '2027-01-21', event_end: '2027-01-23', prep: {}, extras, requests });
const summary = { base: 1177000, extras_total: 0, extras_balance: 0, installments_balance: 800000, financial_enabled: true };
const serve = (p: unknown, more: Record<string, () => unknown> = {}) => rpc.mockImplementation(async (name: string) =>
  more[name] ? more[name]() : name === 'get_my_trip_camp_prep' ? p : name === 'admin_get_trip_extras_summary' ? summary : { ok: true });
const mount = (eventId: string) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ReservationAddonsPanel reservationId={R} eventId={eventId} onChanged={vi.fn()} /></QueryClientProvider>);
const classicAddon = { id: MASAJE, nombre: 'Masaje', precio: 30000, currency: 'ARS', tipo: 'x', categoria: 'servicio', aplica_a_paquetes: [], max_por_participante: null, activo: true };
const row = (id: string, addon_id: string, nombre: string) => ({ id, reservation_id: R, addon_id, cantidad: 1, precio_unitario: 190000, subtotal: 190000, currency: 'ARS', notas: null, noche_timing: null, addon: { ...classicAddon, id: addon_id, nombre } });

beforeEach(() => {
  rpc.mockReset(); writes.mockReset(); vi.spyOn(window, 'confirm').mockReturnValue(true);
  for (const k of Object.keys(tables)) delete tables[k];
  Object.assign(tables, { event_addons: [classicAddon], reservation_addons: [], event_reservations: { package_id: null, reservation_status: 'confirmada', created_by: 'public_assisted' }, trip_additional_day_config: [], reservation_rescheduling_requests: null });
});

describe('Compra · Extras contratados unificado (San Luis enero, admin común)', () => {
  it('Full: un solo bloque con lo cargado, el pedido pendiente con su acción y «Agregar extra», sin repetir ítems ni formulario clásico', async () => {
    tables.reservation_addons = [row('ra1', MASAJE, 'Masaje')];
    serve(prep(FULL, [extra(), extra({ id: MASAJE, nombre: 'Masaje', precio: 30000 }), extra({ id: ALM, nombre: 'Almuerzo', kind: 'comida', meal_slot: 'almuerzo', per_date: true, precio: 35000 })],
      [req(), req({ id: REQ2, addon_id: MASAJE, nombre: 'Masaje', unit_price: 30000, status: 'cargada' })]));
    mount(FULL);
    const block = await screen.findByRole('region', { name: 'Extras contratados' });
    expect(screen.getAllByText('Extras contratados')).toHaveLength(1);
    expect(within(block).getAllByText(/Masaje ×1/)).toHaveLength(1); // cargado: una sola vez aunque figure como pedido y como extra de la reserva
    expect(within(block).getByRole('button', { name: 'Quitar…' })).toBeInTheDocument();
    expect(within(block).getByText('Agregar extra')).toBeInTheDocument();
    // El pedido pendiente y el ya cargado no se ofrecen de nuevo: solo queda el almuerzo.
    const options = within(await screen.findByLabelText('Extra a agregar')).getAllByRole('option').map(o => o.textContent);
    expect(options).toHaveLength(2); expect(options[1]).toContain('Almuerzo');
    expect(screen.queryByRole('button', { name: 'Agregar' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar y sumar al saldo' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('admin_confirm_charge_trip_camp_extra', { p_request_id: REQ, p_service_date: null, p_note: null }));
    expect(writes).not.toHaveBeenCalled();
  });

  it('Mini: alta con precio y total a la vista y confirmación explícita; el doble clic envía una sola vez por la RPC auditada', async () => {
    let release: (v: unknown) => void = () => undefined;
    serve(prep(MINI, [extra({ max: 3 })]), { admin_add_trip_camp_extra: () => new Promise(r => { release = r; }) });
    mount(MINI);
    fireEvent.change(await screen.findByLabelText('Extra a agregar'), { target: { value: BICI } });
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '2' } });
    expect(screen.getByLabelText('Precio y total del extra').textContent).toMatch(/190\.000.*× 2.*Total.*380\.000/);
    const button = screen.getByRole('button', { name: 'Agregar y sumar al saldo' });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByLabelText('El participante pidió este extra y conoce su precio'));
    fireEvent.click(button); fireEvent.click(button);
    await waitFor(() => expect(rpc.mock.calls.filter(c => c[0] === 'admin_add_trip_camp_extra')).toHaveLength(1));
    expect(rpc).toHaveBeenCalledWith('admin_add_trip_camp_extra', { p_reservation_id: R, p_addon_id: BICI, p_cantidad: 2, p_expected_price: 190000, p_service_date: null, p_consent: true, p_note: null });
    release({ ok: true });
    await waitFor(() => expect(rpc.mock.calls.filter(c => c[0] === 'get_my_trip_camp_prep').length).toBeGreaterThan(1)); // vuelve a leer del servidor
    await screen.findByLabelText('Extra a agregar');
    expect(rpc.mock.calls.filter(c => c[0] === 'admin_add_trip_camp_extra')).toHaveLength(1); // refresca sin reenviar
    expect(writes).not.toHaveBeenCalled();
  });

  it('sin opciones compatibles: «Agregar extra» sigue visible y explica el motivo y cómo resolver el pedido', async () => {
    serve(prep(MINI, [extra(), extra({ id: MASAJE, nombre: 'Masaje', state: 'incluido' })], [req()]));
    mount(MINI);
    const note = await screen.findByRole('note', { name: 'Sin extras para agregar' });
    expect(screen.getByText('Agregar extra')).toBeInTheDocument();
    expect(note).toHaveTextContent('Con pedido pendiente (Traslado de Bicicleta)');
    expect(note).toHaveTextContent('Confirmar y sumar al saldo');
    expect(note).toHaveTextContent('Incluidos en el paquete (Masaje)');
    expect(screen.queryByLabelText('Extra a agregar')).toBeNull();
  });

  it('carga y error: nunca muestra el formulario clásico; Reintentar vuelve a leer y no escribe', async () => {
    let fail = true;
    serve(null, { get_my_trip_camp_prep: () => { if (fail) throw new Error('fallo de red'); return prep(FULL, [extra()]); } });
    mount(FULL);
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron consultar los extras');
    expect(screen.queryByRole('button', { name: 'Agregar' })).toBeNull();
    expect(screen.queryByText('Agregar extra')).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByLabelText('Extra a agregar')).toBeInTheDocument();
    expect(writes).not.toHaveBeenCalled();
  });

  it('mientras consulta muestra el estado y ningún formulario', async () => {
    serve(null, { get_my_trip_camp_prep: () => new Promise(() => undefined) });
    mount(MINI);
    expect(await screen.findByText(/Consultando los extras de esta reserva/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Agregar' })).toBeNull();
  });

  it('reglas: misma fecha no se ofrece, y lo cargado por pedido no se repite', () => {
    const almuerzo = extra({ id: ALM, nombre: 'Almuerzo', kind: 'comida', meal_slot: 'almuerzo', per_date: true, precio: 35000 });
    const taken = (dates: string[]) => dates.map((d, i) => req({ id: `00000000-0000-4000-8000-00000000010${i}`, addon_id: ALM, meal_slot: 'almuerzo', service_date: d, status: 'cargada' }));
    const base = { event_start: '2027-01-21', event_end: '2027-01-23' };
    expect(adminAddableNow({ ...base, extras: [almuerzo], requests: taken(['2027-01-21']) } as never)).toHaveLength(1);
    const full = { ...base, extras: [almuerzo], requests: taken(['2027-01-21', '2027-01-22', '2027-01-23']) } as never;
    expect(adminAddableNow(full)).toHaveLength(0);
    expect(adminNoExtrasReason(full)).toContain('Sin fechas libres (Almuerzo)');
    const lines = [{ id: 'a', addon_id: BICI, nombre: 'Bici', cantidad: 1, subtotal: 1, currency: 'ARS', notas: null }, { id: 'b', addon_id: MASAJE, nombre: 'Masaje', cantidad: 1, subtotal: 1, currency: 'ARS', notas: null }];
    expect(unmatchedContracted(lines, [{ addon_id: BICI, status: 'cargada' }, { addon_id: MASAJE, status: 'solicitada' }]).map(x => x.id)).toEqual(['b']);
  });
});

describe('Regresión: octubre y reservas no asistidas conservan el formulario clásico', () => {
  it('octubre: un bloque «Extras contratados» con quitar y «Agregar» clásico', async () => {
    tables.event_reservations = { package_id: null, reservation_status: 'reserva_confirmada', created_by: 'admin' };
    tables.reservation_addons = [row('ra1', MASAJE, 'Masaje')];
    serve(null, { get_my_trip_camp_prep: () => { throw new Error('No autorizado'); } });
    mount(OCT);
    expect(await screen.findByRole('button', { name: 'Agregar' })).toBeInTheDocument();
    expect(screen.getAllByText('Extras contratados')).toHaveLength(1);
    expect(screen.getByText('Agregar extra')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
  });
  it('enero no asistida: sigue con el formulario clásico', async () => {
    tables.event_reservations = { package_id: null, reservation_status: 'confirmada', created_by: 'admin' };
    serve(null, { get_my_trip_camp_prep: () => { throw new Error('No autorizado'); } });
    mount(FULL);
    expect(await screen.findByRole('button', { name: 'Agregar' })).toBeInTheDocument();
  });
});
