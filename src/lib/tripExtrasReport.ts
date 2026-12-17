/**
 * Reporte consolidado de extras para viajes con «Preparar mi camp».
 * Solo lectura: une pedidos (trip_camp_extra_requests) con extras ya cargados
 * (reservation_addons) sin contar dos veces el mismo extra.
 */
import { supabase } from '@/integrations/supabase/client';
import { nocheTimingShortLabel } from '@/lib/nocheExtra';

export type ExtraKind = 'cargado' | 'confirmado_sin_cargo' | 'solicitado';
export type ExtraSection = 'cargados' | 'sin_cargo' | 'reserva_sin_confirmar';

export const EXTRA_KIND_LABEL: Record<ExtraKind, string> = {
  cargado: 'Cargado en la reserva',
  confirmado_sin_cargo: 'Disponibilidad confirmada · sin cargo',
  solicitado: 'Solicitado · sin cargo',
};
export const EXTRA_SECTION_LABEL: Record<ExtraSection, string> = {
  cargados: 'Extras contratados',
  sin_cargo: 'Pedidos sin cargo',
  reserva_sin_confirmar: 'Reservas todavía sin confirmar',
};

export interface ReportReservation {
  id: string; event_id: string; nombre: string; paquete: string | null;
  reservation_status: string; confirmed_at: string | null; cancelled_at: string | null;
}
export interface ReportRequest {
  id: string; reservation_id: string; event_id: string; addon_id: string | null; addon_nombre: string;
  service_date: string | null; cantidad: number; unit_price: number; currency: string;
  status: string; reservation_addon_id: string | null;
}
export interface ReportAddon {
  id: string; reservation_id: string; nombre: string; cantidad: number; subtotal: number;
  currency: string; notas: string | null; noche_timing: string | null;
}
export interface CampExtrasReportData {
  events: { id: string; title: string }[];
  reservations: ReportReservation[];
  requests: ReportRequest[];
  addons: ReportAddon[];
}
export interface ExtraLine {
  key: string; event_id: string; reservation_id: string; extra: string; fecha: string | null;
  participante: string; paquete: string | null; estado_reserva: string; kind: ExtraKind; section: ExtraSection;
  cantidad: number; importe: number; currency: string; detalle: string;
}

const INACTIVE = new Set(['cancelada', 'expirada', 'rechazada']);
export const isActiveReservation = (r: Pick<ReportReservation, 'reservation_status' | 'cancelled_at'>) =>
  !r.cancelled_at && !INACTIVE.has(r.reservation_status);
export const isConfirmedReservation = (r: Pick<ReportReservation, 'reservation_status' | 'confirmed_at'>) =>
  !!r.confirmed_at || r.reservation_status === 'confirmada';

const sectionOf = (confirmed: boolean, kind: ExtraKind): ExtraSection =>
  !confirmed ? 'reserva_sin_confirmar' : kind === 'cargado' ? 'cargados' : 'sin_cargo';

export function buildExtraLines(data: CampExtrasReportData): ExtraLine[] {
  const res = new Map(data.reservations.filter(isActiveReservation).map(r => [r.id, r]));
  const addonById = new Map(data.addons.map(a => [a.id, a]));
  const linked = new Map<string, { qty: number; amount: number }>();
  const lines: ExtraLine[] = [];
  const base = (r: ReportReservation, kind: ExtraKind) => ({
    event_id: r.event_id, reservation_id: r.id, participante: r.nombre || 'Participante', paquete: r.paquete,
    estado_reserva: r.reservation_status.replace(/_/g, ' '), kind, section: sectionOf(isConfirmedReservation(r), kind),
  });

  for (const q of data.requests) {
    const r = res.get(q.reservation_id);
    if (!r || q.status === 'rechazada' || q.status === 'retirada') continue;
    const qty = Number(q.cantidad) || 0;
    const amount = qty * (Number(q.unit_price) || 0);
    let kind: ExtraKind;
    if (q.status === 'cargada') {
      // Solo cuenta como cargado si el cargo sigue existiendo en la misma reserva.
      const a = q.reservation_addon_id ? addonById.get(q.reservation_addon_id) : null;
      if (!a || a.reservation_id !== q.reservation_id) continue;
      const l = linked.get(a.id) ?? { qty: 0, amount: 0 };
      linked.set(a.id, { qty: l.qty + qty, amount: l.amount + amount });
      kind = 'cargado';
    } else if (q.status === 'confirmada') kind = 'confirmado_sin_cargo';
    else if (q.status === 'solicitada') kind = 'solicitado';
    else continue;
    lines.push({ key: `q-${q.id}`, ...base(r, kind), extra: q.addon_nombre || 'Extra', fecha: q.service_date, cantidad: qty, importe: amount, currency: q.currency || 'ARS', detalle: '' });
  }

  for (const a of data.addons) {
    const r = res.get(a.reservation_id);
    if (!r) continue;
    const l = linked.get(a.id);
    // Un cargo que ya está detallado por sus pedidos no se vuelve a contar; solo el resto, si lo hay.
    const qty = (Number(a.cantidad) || 0) - (l?.qty ?? 0);
    if (l && qty <= 0) continue;
    const importe = l ? Math.max(0, (Number(a.subtotal) || 0) - l.amount) : Number(a.subtotal) || 0;
    lines.push({
      key: `a-${a.id}`, ...base(r, 'cargado'), extra: a.nombre || 'Extra', fecha: null, cantidad: qty, importe,
      currency: a.currency || 'ARS', detalle: [nocheTimingShortLabel(a.noche_timing), a.notas].filter(Boolean).join(' · '),
    });
  }

  return lines.sort((x, y) => x.extra.localeCompare(y.extra) || (x.fecha ?? '9999').localeCompare(y.fecha ?? '9999') || x.participante.localeCompare(y.participante));
}

export const filterLinesByEvent = (lines: ExtraLine[], eventId: string | null) =>
  eventId ? lines.filter(l => l.event_id === eventId) : lines;

export interface SectionTotal { lineas: number; unidades: number; montos: Record<string, number> }
export function summarizeExtraLines(lines: ExtraLine[]): Record<ExtraSection, SectionTotal> {
  const out: Record<ExtraSection, SectionTotal> = {
    cargados: { lineas: 0, unidades: 0, montos: {} }, sin_cargo: { lineas: 0, unidades: 0, montos: {} }, reserva_sin_confirmar: { lineas: 0, unidades: 0, montos: {} },
  };
  for (const l of lines) {
    const s = out[l.section];
    s.lineas += 1; s.unidades += l.cantidad; s.montos[l.currency] = (s.montos[l.currency] || 0) + l.importe;
  }
  return out;
}

/** Fecha literal aaaa-mm-dd → dd/mm/aaaa, sin pasar por Date. */
export const formatReportDate = (d: string | null) => {
  if (!d) return '';
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y}`;
};

export const EXTRAS_CSV_HEADER = ['Evento', 'Situación', 'Extra', 'Fecha', 'Participante', 'Paquete', 'Estado de la reserva', 'Estado del extra', 'Cantidad', 'Importe', 'Moneda', 'Detalle'];
export function extrasCsvRows(lines: ExtraLine[], events: { id: string; title: string }[]): string[][] {
  const title = new Map(events.map(e => [e.id, e.title]));
  return [EXTRAS_CSV_HEADER, ...lines.map(l => [
    title.get(l.event_id) ?? '', EXTRA_SECTION_LABEL[l.section], l.extra, formatReportDate(l.fecha), l.participante, l.paquete ?? '',
    l.estado_reserva, EXTRA_KIND_LABEL[l.kind], String(l.cantidad), String(l.importe), l.currency, l.detalle,
  ])];
}
export const csvText = (rows: string[][]) =>
  rows.map(r => r.map(v => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n');

/** Devuelve null cuando el evento no usa «Preparar mi camp»: ese evento conserva su reporte de siempre. */
export async function loadCampExtrasReport(eventId: string): Promise<CampExtrasReportData | null> {
  const db = supabase as any;
  const must = (r: { data: any; error: any }, what: string) => {
    if (r.error) throw new Error(`No se pudo leer ${what}: ${r.error.message}`);
    return r.data;
  };
  const prep = must(await db.from('trip_camp_prep_events').select('event_id').eq('event_id', eventId).maybeSingle(), 'la configuración del camp');
  if (!prep) return null;
  let ids: string[] = [eventId];
  const cap = must(await db.from('trip_capacity_events').select('pool_id').eq('event_id', eventId).maybeSingle(), 'el cupo compartido');
  if (cap?.pool_id) {
    const pool = must(await db.from('trip_capacity_events').select('event_id').eq('pool_id', cap.pool_id), 'los eventos del cupo compartido') as { event_id: string }[];
    const preps = must(await db.from('trip_camp_prep_events').select('event_id').in('event_id', pool.map(e => e.event_id)), 'la configuración del camp') as { event_id: string }[];
    ids = Array.from(new Set([eventId, ...preps.map(p => p.event_id)]));
  }
  const [evR, resR, reqR] = await Promise.all([
    db.from('events').select('id, title').in('id', ids).order('title'),
    db.from('event_reservations').select('id, event_id, alumno_id, external_participant_id, external_first_name, external_last_name, reservation_status, confirmed_at, cancelled_at, package_nombre_snapshot').in('event_id', ids).order('id'),
    db.from('trip_camp_extra_requests').select('id, reservation_id, event_id, addon_id, addon_nombre, service_date, cantidad, unit_price, currency, status, reservation_addon_id').in('event_id', ids).order('id'),
  ]);
  const events = must(evR, 'los eventos');
  const rawRes = must(resR, 'las reservas') as any[];
  const requests = must(reqR, 'los pedidos de extras') as ReportRequest[];
  const resIds = rawRes.map(r => r.id);
  const aluIds = rawRes.map(r => r.alumno_id).filter(Boolean);
  const extIds = rawRes.map(r => r.external_participant_id).filter(Boolean);
  const none = { data: [], error: null };
  const [addR, aluR, extR] = await Promise.all([
    resIds.length ? db.from('reservation_addons').select('id, reservation_id, cantidad, subtotal, currency, notas, noche_timing, addon:event_addons(nombre)').in('reservation_id', resIds).order('id') : none,
    aluIds.length ? db.from('alumnos').select('id, nombre, apellido').in('id', aluIds) : none,
    extIds.length ? db.from('event_external_participants').select('id, nombre, apellido').in('id', extIds) : none,
  ]);
  const rawAddons = must(addR, 'los extras cargados') as any[];
  const alu = new Map((must(aluR, 'los participantes') as any[]).map(a => [a.id, a]));
  const ext = new Map((must(extR, 'los participantes invitados') as any[]).map(a => [a.id, a]));
  const name = (r: any) => {
    const p = (r.alumno_id && alu.get(r.alumno_id)) || (r.external_participant_id && ext.get(r.external_participant_id));
    return (p ? `${p.nombre ?? ''} ${p.apellido ?? ''}` : `${r.external_first_name ?? ''} ${r.external_last_name ?? ''}`).trim()
      || `${r.external_first_name ?? ''} ${r.external_last_name ?? ''}`.trim();
  };
  return {
    events,
    reservations: rawRes.map(r => ({ id: r.id, event_id: r.event_id, nombre: name(r), paquete: r.package_nombre_snapshot ?? null, reservation_status: r.reservation_status, confirmed_at: r.confirmed_at, cancelled_at: r.cancelled_at })),
    requests,
    addons: rawAddons.map(a => ({ id: a.id, reservation_id: a.reservation_id, nombre: a.addon?.nombre || 'Extra', cantidad: a.cantidad, subtotal: a.subtotal, currency: a.currency, notas: a.notas, noche_timing: a.noche_timing })),
  };
}
