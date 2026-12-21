import { describe, expect, it } from 'vitest';
import { eventsTabMode, liveOwnEventIds } from './ownEventAccess';
import { getAccessPermissions } from './subscriptionStatus';

describe('acceso a reservas propias con mensualidad pendiente', () => {
  it('cuenta solo reservas vigentes: ni canceladas ni rechazadas', () => {
    const ids = liveOwnEventIds([
      { event_id: 'alpes', reservation_status: 'reserva_confirmada', cancelled_at: null },
      { event_id: 'maratona', reservation_status: 'solicitud_enviada', cancelled_at: null },
      { event_id: 'san-luis', reservation_status: 'cancelada', cancelled_at: '2026-07-23' },
      { event_id: 'otro', reservation_status: 'rechazada', cancelled_at: null },
      { event_id: 'marcada', reservation_status: 'solicitud_enviada', cancelled_at: '2026-07-23' },
    ]);
    expect([...ids].sort()).toEqual(['alpes', 'maratona']);
  });

  it('con mora y reserva vigente propia abre solo sus reservas', () => {
    expect(eventsTabMode(false, 1)).toBe('own_only');
  });

  it('con mora y sin reserva vigente (solo cancelada o ninguna) sigue bloqueado', () => {
    expect(eventsTabMode(false, liveOwnEventIds([{ event_id: 'x', reservation_status: 'cancelada', cancelled_at: '2026-01-01' }]).size)).toBe('blocked');
    expect(eventsTabMode(false, 0)).toBe('blocked');
    expect(eventsTabMode(undefined, 0)).toBe('blocked');
  });

  it('al día ve el catálogo completo', () => {
    expect(eventsTabMode(true, 0)).toBe('full');
  });

  it('la mora sigue bloqueando entrenamiento, progreso e inscripciones nuevas', () => {
    const p = getAccessPermissions([{ estado: 'pendiente', fecha_inicio: '2026-12-01', fecha_fin: '2026-12-31', origen_registro: 'admin' } as any]);
    if (!p.canViewEvents) {
      expect(p.canMarkTraining).toBe(false);
      expect(p.canViewProgress).toBe(false);
      expect(p.canReserveActivities).toBe(false);
    }
    expect(p.canMarkTraining).toBe(false);
  });
});
