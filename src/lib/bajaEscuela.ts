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
  "Si tiene un plan con acceso a la escuela ya abonado o bonificado, conserva estado, grupo y acceso hasta su último día inclusive y la baja se hace efectiva al día siguiente. Sin cobertura, la baja es inmediata. La renovación y los cobros futuros se detienen en el momento; las deudas anteriores se conservan.";

/** Mensaje para administración después de aprobar; nunca anuncia como efectiva una baja programada ni una que no se pudo leer. */
export function bajaResultadoAdmin(row: BajaSolicitudLite | null | undefined): string {
  const p = bajaProgramada(row);
  if (p) return `Baja aprobada: conserva el acceso hasta el ${p.hasta} inclusive y queda efectiva el ${p.desde}.`;
  if (row?.estado === "confirmada") return "Baja registrada: el alumno quedó inactivo.";
  return "Baja aprobada. No pudimos leer si ya es efectiva o quedó programada: revisá la fecha en Solicitudes de baja.";
}

/** Aviso para administración cuando Mercado Pago no confirmó la cancelación de uno o más débitos automáticos. */
export const bajaMpSinConfirmar = (cantidad: number) =>
  `Mercado Pago no confirmó la cancelación de ${cantidad} débito(s) automático(s): en la app la renovación quedó detenida y se creó una tarea para administración.`;

/** Aviso para el alumno con la baja ya aprobada: reemplaza las acciones de renovar, cambiar, pausar o pedir otra baja. */
export function bajaAvisoAlumno(p: { hasta: string; desde: string }): { title: string; body: string } {
  return {
    title: "Tu baja de la escuela ya está aprobada",
    body: `Conservás tu plan, tu grupo y tu acceso hasta el ${p.hasta} inclusive; la baja rige desde el ${p.desde}. Por eso no hay nada para renovar, cambiar ni pausar, y no se generan nuevos cobros. Si cambiaste de idea, escribinos.`,
  };
}
