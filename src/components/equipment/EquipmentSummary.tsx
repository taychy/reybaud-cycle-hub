import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { useEquipamiento } from "@/hooks/useEquipamiento";
import { EQUIP_ETAPAS, PRIORIDAD_LABEL, pendientesPorPrioridad, progresoEquip } from "@/lib/equipamiento";

/** Consulta de solo lectura del equipamiento de un alumno, para profesores y administración. */
export function EquipmentSummary({ alumnoId }: { alumnoId: string }) {
  const q = useEquipamiento(alumnoId);
  if (q.isLoading) return <p role="status" className="text-sm text-muted-foreground">Cargando equipamiento…</p>;
  if (q.isError || !q.data) {
    return (
      <div role="alert" className="space-y-2">
        <p className="text-sm text-foreground">No pudimos cargar el equipamiento.</p>
        <Button variant="outline" size="sm" onClick={() => q.refetch()}>Reintentar</Button>
      </div>
    );
  }
  const { items, estados } = q.data;
  const p = progresoEquip(items, estados);
  const pend = pendientesPorPrioridad(items, estados);
  const sinCargar = Object.keys(estados).length === 0;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-heading font-semibold uppercase tracking-wider text-foreground">Equipamiento</h3>
        <span className="text-sm text-muted-foreground">{p.tengo} de {p.total} · {p.pct}%</span>
      </div>
      <Progress value={p.pct} className="h-2" aria-label="Progreso de equipamiento" />
      {sinCargar ? (
        <p className="text-sm text-muted-foreground">Todavía no cargó su equipamiento.</p>
      ) : pend.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sin pendientes.</p>
      ) : (
        <ul className="space-y-1">
          {pend.map((i) => (
            <li key={i.id} className="flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 text-foreground">{i.nombre}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {PRIORIDAD_LABEL[i.prioridad]} · {EQUIP_ETAPAS.find((e) => e.etapa === i.etapa)?.titulo}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
