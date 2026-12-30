import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { fetchTarifaVigente } from "@/lib/tarifaVigente";
import { buildUpcomingMonths, upcomingMonthsNeeded, type UpcomingRow, type UpcomingSub } from "@/lib/proximosMeses";
import type { PendienteMensualidad } from "@/lib/portalPagos";

/** Filas de «Próximos meses». Solo lee: la tarifa de cada período sale del servidor y nada se genera por mirar. */
export function useProximosMeses(input: {
  subs: UpcomingSub[]; pendientes: PendienteMensualidad[] | null; today: string; months: number; bajaDesde?: string | null;
}): { rows: UpcomingRow[]; build: (pend: PendienteMensualidad[] | null) => UpcomingRow[] } {
  const { subs, pendientes, today, bajaDesde } = input;
  const months = upcomingMonthsNeeded(subs, today, input.months);
  const draft = useMemo(() => buildUpcomingMonths({ subs, pendientes, today, months, bajaDesde }), [subs, pendientes, today, months, bajaDesde]);
  const pairs = useMemo(
    () => [...new Set(draft.filter((r) => r.kind === "proyectado").map((r) => `${r.planId}|${r.fechaInicio}`))].sort(),
    [draft],
  );
  // Al ampliar el calendario sólo se consultan las tarifas que faltan.
  const prices = useQueries({
    queries: pairs.map((key) => {
      const [planId, fecha] = key.split("|");
      return {
        queryKey: ["proximos-meses-tarifas", planId, fecha],
        staleTime: 5 * 60_000,
        queryFn: () => fetchTarifaVigente("plan", planId, fecha),
      };
    }),
  });
  const data = new Map(pairs.map((key, i) => [key, prices[i].data] as const));
  const tarifa = (planId: string, fecha: string) => data.get(planId + "|" + fecha);
  const build = (pend: PendienteMensualidad[] | null) => buildUpcomingMonths({ subs, pendientes: pend, today, months, bajaDesde, tarifa });
  return { rows: build(pendientes), build };
}
