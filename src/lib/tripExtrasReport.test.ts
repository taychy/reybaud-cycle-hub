import { describe, expect, it, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { buildExtraLines, csvText, extrasCsvRows, filterLinesByEvent, summarizeExtraLines, type CampExtrasReportData, type ReportAddon, type ReportRequest, type ReportReservation } from './tripExtrasReport';

const FULL = 'full', MINI = 'mini';
const events = [{ id: FULL, title: 'Training Camp San Luis Enero 2027' }, { id: MINI, title: 'Mini Camp San Luis Enero 2027' }];
const res = (id: string, over: Partial<ReportReservation> = {}): ReportReservation => ({ id, event_id: FULL, nombre: `Persona ${id}`, paquete: 'Camp completo · Habitación doble', reservation_status: 'confirmada', confirmed_at: '2026-12-01T00:00:00Z', cancelled_at: null, ...over });
const req = (id: string, over: Partial<ReportRequest> = {}): ReportRequest => ({ id, reservation_id: 'r1', event_id: FULL, addon_id: 'ad', addon_nombre: 'Traslado de Bicicleta', service_date: null, cantidad: 1, unit_price: 190000, currency: 'ARS', status: 'solicitada', reservation_addon_id: null, ...over });
const addon = (id: string, over: Partial<ReportAddon> = {}): ReportAddon => ({ id, reservation_id: 'r1', nombre: 'Traslado de Bicicleta', cantidad: 1, subtotal: 190000, currency: 'ARS', notas: null, noche_timing: null, ...over });
const data = (over: Partial<CampExtrasReportData>): CampExtrasReportData => ({ events, reservations: [res('r1')], requests: [], addons: [], ...over });

describe('reporte de extras del camp', () => {
  it('caso actual: un traslado solicitado en Full por $190.000 y ningún extra contratado', () => {
    const lines = buildExtraLines(data({ reservations: [res('r1', { reservation_status: 'solicitud_enviada', confirmed_at: null })], requests: [req('q1')] }));
    const s = summarizeExtraLines(lines);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ extra: 'Traslado de Bicicleta', kind: 'solicitado', section: 'reserva_sin_confirmar', cantidad: 1, importe: 190000, currency: 'ARS', event_id: FULL });
    expect(s.cargados).toEqual({ lineas: 0, unidades: 0, montos: {} });
    expect(s.sin_cargo.unidades).toBe(0);
    expect(s.reserva_sin_confirmar).toEqual({ lineas: 1, unidades: 1, montos: { ARS: 190000 } });
    expect(filterLinesByEvent(lines, MINI)).toHaveLength(0);
    expect(filterLinesByEvent(lines, FULL)).toHaveLength(1);
  });

  it('separa solicitado y confirmado sin cargo de lo efectivamente cargado', () => {
    const lines = buildExtraLines(data({
      requests: [req('q1'), req('q2', { status: 'confirmada', addon_nombre: 'Masaje 40 minutos', unit_price: 30000 }), req('q3', { status: 'cargada', reservation_addon_id: 'a1' })],
      addons: [addon('a1')],
    }));
    const s = summarizeExtraLines(lines);
    expect(s.cargados).toEqual({ lineas: 1, unidades: 1, montos: { ARS: 190000 } });
    expect(s.sin_cargo).toEqual({ lineas: 2, unidades: 2, montos: { ARS: 220000 } });
  });

  it('un cargo con su pedido se cuenta una sola vez', () => {
    const lines = buildExtraLines(data({ requests: [req('q1', { status: 'cargada', reservation_addon_id: 'a1' })], addons: [addon('a1')] }));
    expect(lines).toHaveLength(1);
    expect(summarizeExtraLines(lines).cargados.unidades).toBe(1);
  });

  it('comidas de fechas distintas agrupadas en un mismo cargo: una línea por fecha, sin duplicar unidades', () => {
    const meal = { addon_nombre: 'Almuerzo extra', unit_price: 35000, status: 'cargada', reservation_addon_id: 'a1' };
    const lines = buildExtraLines(data({
      requests: [req('q1', { ...meal, service_date: '2027-01-20' }), req('q2', { ...meal, service_date: '2027-01-19' })],
      addons: [addon('a1', { nombre: 'Almuerzo extra', cantidad: 2, subtotal: 70000 })],
    }));
    expect(lines.map(l => l.fecha)).toEqual(['2027-01-19', '2027-01-20']);
    expect(summarizeExtraLines(lines).cargados).toEqual({ lineas: 2, unidades: 2, montos: { ARS: 70000 } });
  });

  it('si el cargo tiene más unidades que sus pedidos, el resto aparece una vez y el total coincide con el cargo', () => {
    const lines = buildExtraLines(data({
      requests: [req('q1', { addon_nombre: 'Almuerzo extra', unit_price: 35000, status: 'cargada', reservation_addon_id: 'a1', service_date: '2027-01-19' })],
      addons: [addon('a1', { nombre: 'Almuerzo extra', cantidad: 3, subtotal: 105000 })],
    }));
    expect(summarizeExtraLines(lines).cargados).toEqual({ lineas: 2, unidades: 3, montos: { ARS: 105000 } });
  });

  it('excluye reservas canceladas, expiradas y rechazadas, y pedidos rechazados o retirados', () => {
    const lines = buildExtraLines(data({
      reservations: [res('r1'), res('r2', { reservation_status: 'cancelada', cancelled_at: '2026-12-10T00:00:00Z' }), res('r3', { reservation_status: 'expirada' }), res('r4', { reservation_status: 'rechazada' }), res('r5', { cancelled_at: '2026-12-10T00:00:00Z' })],
      requests: [req('q1', { status: 'rechazada' }), req('q2', { status: 'retirada' }), req('q3', { reservation_id: 'r2' }), req('q4', { reservation_id: 'r3', status: 'confirmada' }), req('q5', { reservation_id: 'r5' }),
        req('q6', { status: 'cargada', reservation_addon_id: 'quitado' })],
      addons: [addon('a2', { reservation_id: 'r2' }), addon('a4', { reservation_id: 'r4' })],
    }));
    expect(lines).toEqual([]);
  });

  it('extras cargados sin pedido (como en octubre) suman las mismas unidades e importes que antes', () => {
    const addons = [addon('a1', { nombre: 'Noche extra', cantidad: 2, subtotal: 120000, noche_timing: 'antes', notas: 'llega tarde' }), addon('a2', { nombre: 'Masaje', cantidad: 1, subtotal: 30000, currency: 'USD' })];
    const lines = buildExtraLines(data({ addons }));
    expect(summarizeExtraLines(lines).cargados).toEqual({ lineas: 2, unidades: 3, montos: { ARS: 120000, USD: 30000 } });
    expect(lines.find(l => l.extra === 'Noche extra')!.detalle).toContain('llega tarde');
  });

  it('filtra por evento del cupo compartido', () => {
    const lines = buildExtraLines(data({ reservations: [res('r1'), res('r2', { event_id: MINI })], requests: [req('q1'), req('q2', { reservation_id: 'r2', event_id: MINI })] }));
    expect(filterLinesByEvent(lines, null)).toHaveLength(2);
    expect(filterLinesByEvent(lines, MINI).map(l => l.reservation_id)).toEqual(['r2']);
  });

  it('CSV: mismas líneas que la pantalla, con fecha, estado, cantidad, importe y moneda', () => {
    const lines = buildExtraLines(data({
      reservations: [res('r1', { nombre: 'Pérez, Ana' })],
      requests: [req('q1', { addon_nombre: 'Almuerzo extra', unit_price: 35000, status: 'cargada', reservation_addon_id: 'a1', service_date: '2027-01-19' }), req('q2')],
      addons: [addon('a1', { nombre: 'Almuerzo extra', subtotal: 35000 })],
    }));
    const rows = extrasCsvRows(lines, events);
    expect(rows).toHaveLength(lines.length + 1);
    expect(rows[1]).toEqual(['Training Camp San Luis Enero 2027', 'Extras contratados', 'Almuerzo extra', '19/01/2027', 'Pérez, Ana', 'Camp completo · Habitación doble', 'confirmada', 'Cargado en la reserva', '1', '35000', 'ARS', '']);
    expect(rows[2].slice(1, 4)).toEqual(['Pedidos sin cargo', 'Traslado de Bicicleta', '']);
    expect(csvText(rows)).toContain('"Pérez, Ana"');
  });
});
