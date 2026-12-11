import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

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
    expect(screen.getAllByText(/códigos provisionales/i).length).toBeGreaterThan(0);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('admin_shared_trip_rooming', { p_event_id: 'e' });
  });
});
