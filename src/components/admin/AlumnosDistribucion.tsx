import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Info } from "lucide-react";
import {
  distribucionPorPlan,
  contarMultiPlan,
  contarSinPlanActivo,
  type DistAlumno,
  type PlanEntry,
} from "@/lib/studentDistribution";
import { grupoOperativoFilterKey, type GrupoOpBucket } from "@/lib/grupoOperativo";
import { isStaffFicha } from "@/lib/studentAudience";

interface Props {
  /** Alumnos que entran en el total "Activos" de la pantalla. */
  activos: (DistAlumno & { user_id: string | null; es_staff?: boolean })[];
  /** Una fila por (alumno activo, plan activo) según el mismo helper de la pantalla. */
  planEntries: PlanEntry[];
  /** Buckets de grupo OPERATIVO derivado (suman el total de activos). */
  gruposOperativos: GrupoOpBucket[];
  statusFilter: string;
  onSelectGrupo: (grupo: string) => void;
  onSelectPlan: (planId: string) => void;
  onSelectSinPlanActivo: () => void;
  /** Usuarios de profesores/administración; null mientras carga. */
  staffUserIds: Set<string> | null;
  /** Cuentas de prueba verificadas: quedan fuera del total de activos. */
  pruebaCount: number;
  onSelectKey: (key: string) => void;
}


const chipBase =
  "rounded-full border px-3 py-1.5 text-xs transition-colors whitespace-nowrap";

export default function AlumnosDistribucion({
  activos,
  planEntries,
  gruposOperativos,
  statusFilter,
  onSelectGrupo,
  onSelectPlan,
  onSelectSinPlanActivo,
  staffUserIds,
  pruebaCount,
  onSelectKey,
}: Props) {
  const grupos = gruposOperativos;
  const planes = useMemo(() => distribucionPorPlan(planEntries), [planEntries]);
  const multiPlan = useMemo(() => contarMultiPlan(planEntries), [planEntries]);
  const sinPlanActivo = useMemo(() => contarSinPlanActivo(activos, planEntries), [activos, planEntries]);
  const staffCount = useMemo(
    () => (staffUserIds ? activos.filter((a) => isStaffFicha(a, staffUserIds)).length : null),
    [activos, staffUserIds],
  );

  const total = activos.length;
  if (total === 0) return null;

  return (
    <Card className="p-4 space-y-4 bg-card/60">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground">
          Distribución de activos
        </h3>
        <span className="text-xs text-muted-foreground">
          Denominador: <b className="text-foreground">{total} activos</b>
        </span>
      </div>

      {/* Por grupo operativo (derivado de relaciones actuales, no de alumnos.grupo) */}
      <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
          Por grupo operativo · suma {total}
        </p>
        <div className="flex flex-wrap gap-2">
          {grupos.map((g) => {
            const active = statusFilter === grupoOperativoFilterKey(g.grupo);
            return (
              <button
                key={g.grupo}
                onClick={() => onSelectGrupo(g.grupo)}
                className={`${chipBase} ${active ? "bg-primary text-primary-foreground border-primary" : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"}`}
              >
                {g.grupo} · <b>{g.count}</b>
              </button>
            );
          })}
        </div>

      </div>

      {/* Por plan activo */}
      <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
          Por plan activo
        </p>
        <div className="flex flex-wrap gap-2">
          {planes.map((p) => {
            const active = statusFilter === `active_plan_${p.planId}`;
            return (
              <button
                key={p.planId}
                onClick={() => onSelectPlan(p.planId)}
                className={`${chipBase} ${active ? "bg-primary text-primary-foreground border-primary" : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"}`}
              >
                {p.planNombre} · <b>{p.count}</b>
              </button>
            );
          })}
          <button
            onClick={() => onSelectKey("con_plan_activo")}
            className={`${chipBase} ${statusFilter === "con_plan_activo" ? "bg-primary text-primary-foreground border-primary" : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"}`}
          >
            Con plan activo · <b>{total - sinPlanActivo}</b>
          </button>
          {sinPlanActivo > 0 && (
            <button
              onClick={onSelectSinPlanActivo}
              className={`${chipBase} ${statusFilter === "sin_plan_activo" ? "bg-primary text-primary-foreground border-primary" : "border-dashed border-border bg-secondary/20 text-muted-foreground hover:text-foreground"}`}
            >
              Revisión: sin plan activo · <b>{sinPlanActivo}</b>
            </button>
          )}
        </div>
        <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
          <Info className="w-3 h-3 mt-[2px] shrink-0" />
          <span>
            Un alumno puede aparecer en más de un plan; estos números no suman {total}.
            {multiPlan > 0 && ` ${multiPlan} alumno${multiPlan === 1 ? "" : "s"} con más de un plan activo.`}
          </span>
        </p>
      </div>

      {/* Staff y cuentas de prueba */}
      <div className="pt-2 border-t border-border/60 space-y-2">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onSelectKey("staff")}
            className={`${chipBase} ${statusFilter === "staff" ? "bg-primary text-primary-foreground border-primary" : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"}`}
          >
            Staff con ficha · <b>{staffCount === null ? "…" : staffCount}</b>
          </button>
          {pruebaCount > 0 && (
            <button
              onClick={() => onSelectKey("prueba")}
              className={`${chipBase} ${statusFilter === "prueba" ? "bg-primary text-primary-foreground border-primary" : "border-dashed border-border bg-secondary/20 text-muted-foreground hover:text-foreground"}`}
            >
              Cuentas de prueba (aparte) · <b>{pruebaCount}</b>
            </button>
          )}
        </div>
        <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
          <Info className="w-3 h-3 mt-[2px] shrink-0" />
          <span>
            El staff con ficha está dentro de los {total} activos y se muestra aparte. Las cuentas de prueba
            no cuentan como activos. «Revisión: sin plan activo» es una lista para mirar caso por caso:
            no da de baja a nadie.
          </span>
        </p>
      </div>
    </Card>
  );
}
