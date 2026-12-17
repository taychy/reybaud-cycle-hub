import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatPrice } from '@/lib/currency';
import {
  buildExtraLines, csvText, extrasCsvRows, filterLinesByEvent, formatReportDate, loadCampExtrasReport, summarizeExtraLines,
  EXTRA_KIND_LABEL, EXTRA_SECTION_LABEL, type ExtraSection,
} from '@/lib/tripExtrasReport';

const SECTIONS: { key: ExtraSection; hint: string; empty: string }[] = [
  { key: 'cargados', hint: 'Sumados a la reserva y con cargo. Es lo que cuenta para proveedores y logística.', empty: 'Todavía no hay extras contratados.' },
  { key: 'sin_cargo', hint: 'Pedidos y disponibilidades confirmadas que todavía no generaron ningún cargo.', empty: 'No hay pedidos sin cargo.' },
  { key: 'reserva_sin_confirmar', hint: 'Extras de personas cuya reserva aún no está confirmada. No contarlos para logística.', empty: 'No hay extras en reservas sin confirmar.' },
];
const money = (m: Record<string, number>) => Object.entries(m).map(([c, v]) => formatPrice(v, c as never)).join(' + ');

/**
 * Extras de un viaje con «Preparar mi camp», consolidados para los eventos que comparten cupo.
 * Solo lectura. Si el evento no usa ese circuito muestra `children` (el reporte de siempre).
 */
export default function TripCampExtrasReport({ eventId, eventTitle, children }: { eventId: string; eventTitle: string; children?: ReactNode }) {
  const q = useQuery({ queryKey: ['trip-camp-extras-report', eventId], queryFn: () => loadCampExtrasReport(eventId), retry: false, staleTime: 0, gcTime: 0, refetchOnMount: 'always' });
  const [eventFilter, setEventFilter] = useState<string | null>(null);
  const all = useMemo(() => (q.data ? buildExtraLines(q.data) : []), [q.data]);

  if (q.isLoading) return <p role="status" className="text-xs text-muted-foreground">Cargando extras del camp…</p>;
  if (q.error) return <>
    <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-2.5 text-xs flex items-start gap-2">
      <AlertCircle className="w-3.5 h-3.5 text-destructive shrink-0 mt-0.5" />
      <span className="flex-1">No se pudo cargar el reporte de extras del camp. {(q.error as Error).message}</span>
      <Button size="sm" variant="outline" onClick={() => void q.refetch()}>Reintentar</Button>
    </div>
    {children}
  </>;
  if (!q.data) return <>{children}</>;

  const { events } = q.data;
  const lines = filterLinesByEvent(all, eventFilter);
  const totals = summarizeExtraLines(lines);
  const title = new Map(events.map(e => [e.id, e.title]));
  const exportCsv = () => {
    const blob = new Blob(['\uFEFF' + csvText(extrasCsvRows(lines, events))], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `extras_${(eventFilter ? title.get(eventFilter) ?? eventTitle : events.length > 1 ? 'consolidado_' + eventTitle : eventTitle).replace(/\s+/g, '_')}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return <section aria-label="Extras del camp · reporte" className="space-y-3">
    <div className="flex items-start justify-between gap-2 flex-wrap">
      <div className="space-y-0.5">
        <h3 className="text-sm font-medium">Extras del camp{events.length > 1 ? ' · consolidado' : ''}</h3>
        <p className="text-xs text-muted-foreground">
          {totals.cargados.unidades} unidad(es) contratada(s){totals.cargados.lineas ? ` · ${money(totals.cargados.montos)}` : ''} · {totals.sin_cargo.unidades} pedida(s) sin cargo · {totals.reserva_sin_confirmar.unidades} en reservas sin confirmar
        </p>
      </div>
      <Button size="sm" variant="outline" onClick={exportCsv} disabled={lines.length === 0}><Download className="w-3.5 h-3.5 mr-1.5" /> CSV</Button>
    </div>
    {events.length > 1 && <div className="flex flex-wrap gap-1" role="group" aria-label="Filtro por evento">
      <Button size="sm" variant={eventFilter ? 'outline' : 'default'} aria-pressed={!eventFilter} onClick={() => setEventFilter(null)}>Todos</Button>
      {events.map(e => <Button key={e.id} size="sm" variant={eventFilter === e.id ? 'default' : 'outline'} aria-pressed={eventFilter === e.id} onClick={() => setEventFilter(e.id)}>{e.title}</Button>)}
    </div>}
    {SECTIONS.map(sec => {
      const rows = lines.filter(l => l.section === sec.key);
      const t = totals[sec.key];
      return <div key={sec.key} className="rounded-lg border border-border p-3 space-y-2" role="group" aria-label={EXTRA_SECTION_LABEL[sec.key]}>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-sm">{EXTRA_SECTION_LABEL[sec.key]}</span>
          <Badge variant="outline" className="text-[10px]">{t.unidades} unidad(es)</Badge>
          {t.lineas > 0 && <span className="ml-auto text-xs font-semibold">{money(t.montos)}</span>}
        </div>
        <p className="text-xs text-muted-foreground">{sec.hint}</p>
        {rows.length === 0 ? <p className="text-xs text-muted-foreground">{sec.empty}</p> :
          <div className="overflow-x-auto"><table className="w-full text-xs">
            <thead><tr className="border-b border-border text-left">
              <th className="py-1.5 pr-2">Extra</th><th className="py-1.5 pr-2">Fecha</th><th className="py-1.5 pr-2">Participante</th>
              <th className="py-1.5 pr-2">Reserva</th><th className="py-1.5 pr-2 text-right">Cant.</th><th className="py-1.5 text-right">Importe</th>
            </tr></thead>
            <tbody>{rows.map(l => <tr key={l.key} className="border-b border-border/50 align-top">
              <td className="py-1.5 pr-2 font-medium">{l.extra}
                {sec.key !== 'cargados' && <div className="text-[10px] font-normal text-muted-foreground">{EXTRA_KIND_LABEL[l.kind]}</div>}
                {l.detalle && <div className="text-[10px] font-normal text-muted-foreground italic">{l.detalle}</div>}</td>
              <td className="py-1.5 pr-2 whitespace-nowrap">{formatReportDate(l.fecha) || '—'}</td>
              <td className="py-1.5 pr-2">{l.participante}
                {events.length > 1 && !eventFilter && <div className="text-[10px] text-muted-foreground">{title.get(l.event_id)}</div>}</td>
              <td className="py-1.5 pr-2 capitalize">{l.estado_reserva}</td>
              <td className="py-1.5 pr-2 text-right">{l.cantidad}</td>
              <td className="py-1.5 text-right whitespace-nowrap">{formatPrice(l.importe, l.currency as never)}</td>
            </tr>)}</tbody>
          </table></div>}
      </div>;
    })}
  </section>;
}
