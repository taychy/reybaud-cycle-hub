// Una pausa "cubre" un mes si no está cancelada y su período se superpone con él,
// esté pendiente de pago, activa o ya conciliada. Una pausa de otro mes no bloquea.
export const PAUSA_COVER_ESTADOS = [
  "activa", "pendiente", "pendiente_verificacion", "pago_pendiente", "acceso_pausado", "conciliado", "finalizada",
];

export interface PausaRow {
  id?: string;
  alumno_id: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  estado: string;
  cancelada_at?: string | null;
}

/** Devuelve la pausa del alumno que cubre [ini, fin] (fechas YYYY-MM-DD), o null. */
export function pausaCoveringPeriod(pausas: PausaRow[], alumnoId: string, ini: string, fin: string): PausaRow | null {
  for (const p of pausas) {
    if (p.alumno_id !== alumnoId) continue;
    if (p.cancelada_at) continue;
    if (!PAUSA_COVER_ESTADOS.includes(p.estado)) continue;
    if (!p.fecha_inicio || !p.fecha_fin) continue;
    if (p.fecha_inicio.slice(0, 10) <= fin && p.fecha_fin.slice(0, 10) >= ini) return p;
  }
  return null;
}
