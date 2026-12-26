/**
 * Baja de la escuela con cobertura paga: textos y fechas compartidos por alumno y administración.
 * La decisión (programada o inmediata) la toma siempre el servidor; acá solo se lee y se explica.
 */
export interface BajaSolicitudLite {
  estado?: string | null;
  efectiva_desde?: string | null;
  cobertura_hasta?: string | null;
}

/** dd/mm/aa sin pasar por Date: no hay deriva horaria. */
export const bajaFecha = (iso: string) => {
  const [y, m, d] = iso.substring(0, 10).split("-");
  return `${d}/${m}/${y.slice(-2)}`;
};

/** Fechas de una baja aprobada que todavía no es efectiva; null si no aplica o faltan datos. */
export function bajaProgramada(row: BajaSolicitudLite | null | undefined): { hasta: string; desde: string } | null {
  if (!row || row.estado !== "programada" || !row.efectiva_desde || !row.cobertura_hasta) return null;
  return { hasta: bajaFecha(row.cobertura_hasta), desde: bajaFecha(row.efectiva_desde) };
}

export const BAJA_REGLA_ADMIN =
  "Si tiene una mensualidad ya abonada o bonificada, conserva estado, grupo y acceso hasta el último día cubierto y la baja se hace efectiva al día siguiente. Sin cobertura, la baja es inmediata. La renovación y los cobros futuros se detienen en el momento.";

/** Mensaje para administración después de aprobar; nunca anuncia como efectiva una baja programada. */
export function bajaResultadoAdmin(row: BajaSolicitudLite | null | undefined): string {
  const p = bajaProgramada(row);
  return p
    ? `Baja aprobada: conserva el acceso hasta el ${p.hasta} inclusive y queda efectiva el ${p.desde}.`
    : "Baja registrada: el alumno quedó inactivo.";
}
