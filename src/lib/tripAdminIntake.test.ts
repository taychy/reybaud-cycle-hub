import { describe, expect, it } from 'vitest';
import { assistedIntakeLink, historyAlumnoIds, intakeAvailability, intakeBlockMessage, liveAlumnoIds } from './tripAdminIntake';

const rows = [
  { alumno_id: 'pablo', reservation_status: 'cancelada', cancelled_at: '2026-12-10T17:10:10Z' },
  { alumno_id: 'ana', reservation_status: 'solicitud_enviada', cancelled_at: null },
  { alumno_id: 'leo', reservation_status: 'cancelada', cancelled_at: '2026-12-01T00:00:00Z' },
  { alumno_id: 'leo', reservation_status: 'reserva_confirmada', cancelled_at: null },
  { alumno_id: 'rita', reservation_status: 'rechazada', cancelled_at: null },
  { alumno_id: null, reservation_status: 'reserva_confirmada', cancelled_at: null },
];

describe('Alta administrativa en viajes con alojamiento compartido', () => {
  it('una reserva cancelada o rechazada no excluye al alumno del buscador; una vigente sí', () => {
    expect([...liveAlumnoIds(rows)].sort()).toEqual(['ana', 'leo']);
    expect([...historyAlumnoIds(rows)].sort()).toEqual(['pablo', 'rita']);
  });
  it('no permite doble reserva: quien canceló y volvió a reservar queda excluido', () => {
    expect(liveAlumnoIds(rows).has('leo')).toBe(true);
    expect(historyAlumnoIds(rows).has('leo')).toBe(false);
  });
  it('arma el enlace del camp con el paquete elegido y no inventa uno para otros eventos', () => {
    expect(assistedIntakeLink('https://reybaud-app.com', '408a8eb8-fb62-4a50-ad6d-040bd5716797', '02ce40fb-9c74-4a97-a820-d1978db5cd26'))
      .toBe('https://reybaud-app.com/san-luis-2027?camp=full&paquete=02ce40fb-9c74-4a97-a820-d1978db5cd26');
    expect(assistedIntakeLink('https://reybaud-app.com', '5380df24-6bbf-4d25-81cd-a1ab2b41bd94', null)).toBe('https://reybaud-app.com/san-luis-2027?camp=mini');
    expect(assistedIntakeLink('https://reybaud-app.com', '67b4e85d-b00b-4b74-9644-99458d948c65', 'x')).toBeNull();
  });
  it('cupo: sin plazas o sin lectura no se ofrece el enlace', () => {
    expect(intakeAvailability({ ok: true, remaining: 1 })).toEqual({ canInvite: true, text: expect.stringMatching(/^1 plaza/) });
    const none = intakeAvailability({ ok: true, remaining: 0, limit_reason: 'no quedan plazas de ese tipo de alojamiento en al menos una noche' });
    expect(none.canInvite).toBe(false);
    expect(none.text).toMatch(/Sin plazas para este paquete: no quedan plazas de ese tipo/);
    expect(intakeAvailability(null).canInvite).toBe(false);
    expect(intakeAvailability({ ok: false }).canInvite).toBe(false);
  });
  it('explica el bloqueo del servidor con la acción que lo resuelve', () => {
    expect(intakeBlockMessage('Reserva y cobro bloqueados: requiere conversión administrativa y condiciones finales validadas')).toMatch(/acepta las condiciones desde su enlace.*copiá el enlace/);
    expect(intakeBlockMessage('Este alumno ya tiene una reserva activa en este evento')).toMatch(/no se crea una segunda/);
    expect(intakeBlockMessage('No se puede reactivar un cupo liberado')).toMatch(/no se reactiva.*inscripción nueva desde «Agregar»/);
    expect(intakeBlockMessage('Confirmación bloqueada hasta aceptación y circuito de pago verificado')).toMatch(/aceptó las condiciones y la seña/);
    expect(intakeBlockMessage('Otro error')).toBe('Otro error');
  });
});
