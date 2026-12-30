import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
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
  const { data } = useQuery({
    queryKey: ["proximos-meses-tarifas", pairs.join(",")],
    enabled: pairs.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => Object.fromEntries(await Promise.all(pairs.map(async (k) => {
      const [planId, fecha] = k.split("|");
      return [k, await fetchTarifaVigente("plan", planId, fecha)] as const;
    }))) as Record<string, number | null>,
  });
  return useMemo(() => {
    const tarifa = (planId: string, fecha: string) => (data && `${planId}|${fecha}` in data ? data[`${planId}|${fecha}`] : undefined);
    const build = (pend: PendienteMensualidad[] | null) => buildUpcomingMonths({ subs, pendientes: pend, today, months, bajaDesde, tarifa });
    return { rows: build(pendientes), build };
  }, [data, subs, pendientes, today, months, bajaDesde]);
}
