import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/tripAssistedSale', () => ({ assistedRpc: rpc }));
vi.mock('@/integrations/supabase/client', () => {
  const answer = (table: string) => table === 'trip_capacity_pools' ? { data: { total_capacity: 39 }, error: null } : { data: [], error: null };
  const chain = (table: string): any => { const c: any = { select: () => c, eq: () => c, is: () => c, in: () => c, maybeSingle: () => Promise.resolve(answer(table)), then: (ok: any) => Promise.resolve(answer(table)).then(ok) }; return c; };
  return { supabase: { from: (t: string) => chain(t) } };
});
import SharedTripRooming from './SharedTripRooming';

const rooming = {
  shared: true, pool_id: 'pool', nights: ['2027-01-18', '2027-01-21'],
  groups: [{ group_key: 'hotel_individual', room_count: 10, places_per_room: 1 }, { group_key: 'hotel_doble', room_count: 10, places_per_room: 2 }, { group_key: 'cabana_3_plazas', room_count: 3, places_per_room: 3 }],
  rooms: [{ id: 'r1', name: 'INTERNO · hotel_doble · 01 (provisional)', capacity: 2, group_key: 'hotel_doble' }],
  participants: [
    { id: 'a', name: 'Ana Full', event: 'Camp completo', package: 'Doble', group_key: 'hotel_doble', check_in: '2027-01-18', check_out: '2027-01-24', room_id: null, companions: [] },
    { id: 'b', name: 'Beto Mini', event: 'Mini Camp', package: 'Doble', group_key: 'hotel_doble', check_in: '2027-01-21', check_out: '2027-01-24', room_id: null, companions: [] },
  ],
};

describe('Alojamiento compartido Full/Mini', () => {
  it('muestra 39 plazas, reservadas y disponibles sin confundirlas con unidades sin asignar', async () => {
    rpc.mockResolvedValue(rooming);
    render(<SharedTripRooming eventId="e" />);
    const box = await screen.findByLabelText('Plazas del inventario compartido');
    expect(await within(box).findByText('39')).toBeInTheDocument();
    expect(within(box).getAllByText('37')).toHaveLength(2); // 39 − 2 reservadas (total y noche del 21), aunque ninguna tenga habitación
    expect(within(box).getByText('18/01/2027').closest('tr')!.textContent).toBe('18/01/20271381');
    expect(within(box).getByText(/Camp completo: 1 · Mini Camp: 1/)).toBeInTheDocument();
    expect(within(box).getByText(/Una unidad sin asignar no es una plaza libre/)).toBeInTheDocument();
    const doble = within(box).getByText('Doble').closest('tr')!;
    expect(doble.textContent).toBe('Doble10202180 de 1');
    expect(screen.getByText(/códigos internos son provisionales/i)).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('admin_shared_trip_rooming', { p_event_id: 'e' });
  });

  const placed = { ...rooming, rooms: [...rooming.rooms, { id: 'r2', name: 'INTERNO · hotel_doble · 02 (provisional)', real_name: 'Habitación 204', capacity: 2, group_key: 'hotel_doble' }], participants: [{ ...rooming.participants[0], room_id: 'r1' }, rooming.participants[1]] };

  it('centra la vista en unidades y permite asignar sin texto manual', async () => {
    rpc.mockReset(); rpc.mockResolvedValue(placed);
    render(<SharedTripRooming eventId="e" />);
    const card = await screen.findByTestId('room-r1');
    expect(within(card).getByText('Ana Full')).toBeInTheDocument();
    expect(within(card).getByText('1/2')).toBeInTheDocument();
    expect(within(card).getByText('1 plaza(s) libre(s)')).toBeInTheDocument();
    expect(within(card).getByText('Provisional')).toBeInTheDocument();
    expect(within(card).queryByLabelText('Ocupación por noche')).toBeNull(); // misma ocupación todas las noches: sin detalle
    expect(within(screen.getByTestId('room-r2')).getByText('Habitación 204')).toBeInTheDocument();
    expect(within(screen.getByTestId('room-r2')).queryByText('Provisional')).toBeNull();
    // Como en octubre: cada tipo muestra sus unidades y, al lado, quienes todavía no tienen unidad.
    const pending = within(screen.getByLabelText('Unidades Doble')).getByLabelText('Sin unidad · Doble');
    expect(screen.getByRole('button', { name: /Doble · 2\/20 · 1 sin unidad/ })).toBeInTheDocument();
    expect(within(pending).getByText('Beto Mini')).toBeInTheDocument();
    expect(within(pending).getByLabelText('Asignar unidad a Beto Mini')).toBeEnabled();
    expect(within(card).getByLabelText(/Agregar participante a/)).toBeEnabled();
    expect(screen.queryByLabelText(/Constancia de revisión manual/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Buscar participante'), { target: { value: 'zzz' } });
    expect(within(pending).queryByText('Beto Mini')).toBeNull();
    fireEvent.change(screen.getByLabelText('Buscar participante'), { target: { value: 'mini doble' } });
    expect(within(pending).getByText('Beto Mini')).toBeInTheDocument();
  });

  it('Full y Mini en la misma unidad: ocupación por noche, completa solo cuando coinciden y sin duplicar plazas', async () => {
    const mixed = { ...placed, participants: [{ ...rooming.participants[0], room_id: 'r1' }, { ...rooming.participants[1], room_id: 'r1' }] };
    rpc.mockReset(); rpc.mockResolvedValue(mixed);
    render(<SharedTripRooming eventId="e" />);
    const card = await screen.findByTestId('room-r1');
    expect(within(card).getByText('18/01 · 1/2')).toBeInTheDocument();
    expect(within(card).getByText('21/01 · 2/2')).toBeInTheDocument();
    expect(within(card).getByText('Completa')).toBeInTheDocument();
    expect(within(card).queryByLabelText(/Agregar participante a/)).toBeNull(); // nadie más entra en todas sus noches
    expect(within(screen.getByLabelText('Sin unidad · Doble')).getByText(/Todas las reservas de este tipo tienen unidad/)).toBeInTheDocument();
    expect(within(card).getByLabelText('Trasladar a Beto Mini')).toBeEnabled(); // r2 libre: traslado en un paso
    const box = screen.getByLabelText('Plazas del inventario compartido');
    expect(within(box).getAllByText('37')).toHaveLength(2); // siguen siendo 2 plazas vendidas de 39
  });

  it('quita a un ocupante con nota automática que no afirma comprobaciones', async () => {
    rpc.mockReset(); rpc.mockResolvedValue(placed);
    render(<SharedTripRooming eventId="e" />);
    fireEvent.click(await screen.findByLabelText('Quitar a Ana Full'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('admin_assign_shared_trip_room', expect.objectContaining({ p_reservation_id: 'a', p_room_id: null })));
    const note = rpc.mock.calls.find(c => c[0] === 'admin_assign_shared_trip_room')![1].p_note as string;
    expect(note).toMatch(/^Operación administrativa.*retiro de INTERNO · hotel_doble · 01/);
    expect(note).toMatch(/Sin constancia de verificación de compañeros ni de consentimiento/);
  });

  it('guarda el nombre real por el circuito acotado, sin tocar plazas', async () => {
    rpc.mockReset(); rpc.mockResolvedValue(placed);
    render(<SharedTripRooming eventId="e" />);
    fireEvent.click(await screen.findByLabelText('Editar nombre real de INTERNO · hotel_doble · 01 (provisional)'));
    fireEvent.change(screen.getByLabelText('Nombre o número real de la unidad'), { target: { value: 'Habitación 101' } });
    fireEvent.click(screen.getByLabelText('Guardar nombre'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('admin_rename_shared_trip_room', { p_room_id: 'r1', p_name: 'Habitación 101' }));
  });

  it('en solo lectura no ofrece ninguna acción', async () => {
    rpc.mockReset(); rpc.mockResolvedValue(placed);
    render(<SharedTripRooming eventId="e" readOnly />);
    await screen.findByTestId('room-r1');
    expect(screen.queryByLabelText('Quitar a Ana Full')).toBeNull();
    expect(screen.queryByLabelText(/Asignar unidad a/)).toBeNull();
    expect(screen.queryByLabelText(/Editar nombre real/)).toBeNull();
  });

  it('plaza adicional por excepción: exige motivo y las dos confirmaciones, y no cambia las plazas de venta', async () => {
    const cab = (id: string, capacity = 3) => ({ id, name: `INTERNO · cabana_3_plazas · ${id} (provisional)`, capacity, group_key: 'cabana_3_plazas' });
    const groups = rooming.groups.map(g => g.group_key === 'cabana_3_plazas' ? { ...g, max_extra_place_units: 1 } : g);
    const before = { ...rooming, groups, rooms: [...rooming.rooms, cab('c1'), cab('c2')] };
    rpc.mockReset(); rpc.mockResolvedValue(before);
    const view = render(<SharedTripRooming eventId="e" />);
    expect(within(await screen.findByTestId('room-r1')).queryByText(/por excepción/)).toBeNull(); // dobles: sin excepción posible
    expect(screen.queryByLabelText('Capacidad física con excepción')).toBeNull();
    fireEvent.click(within(screen.getByTestId('room-c1')).getByRole('button', { name: /Habilitar 4 plazas por excepción/ }));
    const save = screen.getByRole('button', { name: 'Habilitar excepción' });
    fireEvent.change(screen.getByLabelText('Motivo (obligatorio)'), { target: { value: 'Grupo de cuatro, hotel confirmó' } });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByLabelText('El hotel autorizó la plaza adicional'));
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Los participantes acuerdan compartir'));
    expect(save).toBeEnabled();
    rpc.mockResolvedValue({ ...before, rooms: [...rooming.rooms, cab('c1', 4), cab('c2')] });
    fireEvent.click(save);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('admin_set_shared_trip_room_extra_place', { p_room_id: 'c1', p_enable: true, p_reason: 'Grupo de cuatro, hotel confirmó', p_hotel_authorized: true, p_participants_agree: true }));
    const note = await screen.findByLabelText('Capacidad física con excepción');
    expect(note.textContent).toMatch(/Plazas de venta: 39, sin cambios/);
    expect(within(screen.getByTestId('room-c1')).getByRole('button', { name: /Volver a 3 plazas/ })).toBeInTheDocument();
    expect(within(screen.getByTestId('room-c2')).queryByRole('button', { name: /por excepción/ })).toBeNull(); // una sola
    expect(within(screen.getByLabelText('Plazas del inventario compartido')).getByText('Cabaña triple').closest('tr')!.textContent).toMatch(/^Cabaña triple39/);
    view.unmount();
  });
});
