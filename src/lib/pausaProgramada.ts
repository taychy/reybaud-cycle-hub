// Pausa mensual programada desde Administración (próximo mes calendario completo).
// El período, el precio y los bloqueos los resuelve el servidor (admin_programar_pausa_mensual).

export interface PausaProgramadaResult {
  ok: boolean;
  preview?: boolean;
  creada?: boolean;
  ya_programada?: boolean;
  suscripcion_id?: string;
  estado?: string;
  alumno: string;
  periodo_inicio: string;
  periodo_fin: string;
  plan_pausa: string;
  precio: number;
  moneda: string;
  plan_retorno: { id: string; nombre: string } | null;
  bloqueo?: string | null;
  detalle?: string | null;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "2027-01-01","2027-01-31" → "1–31 de enero de 2027" (sin pasar por Date: evita corrimientos de zona). */
export function formatPeriodoPausa(inicio: string, fin: string): string {
  const [y, m, d] = inicio.slice(0, 10).split("-").map(Number);
  const [, , d2] = fin.slice(0, 10).split("-").map(Number);
  return `${d}–${d2} de ${MESES[m - 1]} de ${y}`;
}

/** "2027-01-01" → "1 de enero" */
export function formatDiaPausa(fecha: string): string {
  const [, m, d] = fecha.slice(0, 10).split("-").map(Number);
  return `${d} de ${MESES[m - 1]}`;
}

/** Motivo por el que no se puede programar, en palabras de Administración. */
export function pausaBloqueoCopy(code: string | null | undefined, detalle?: string | null): string {
  switch (code) {
    case "cuota_existente":
      return `Ya hay una cuota para ese mes${detalle ? ` (${detalle})` : ""}. Cancelala o resolvela antes de programar la pausa; no se superponen.`;
    case "baja":
      return "El alumno tiene una baja en trámite. No se programa una pausa sobre una baja.";
    case "alumno_inactivo":
      return "El alumno está inactivo. Reactivalo antes de programar una pausa.";
    case "cobro_automatico":
      return "El alumno tiene cobro automático activo. Desactivalo primero para que no se debite el mes pausado.";
    case "debito_externo":
      return "Hay un débito recurrente de Mercado Pago vinculado a este alumno sin baja verificada. Revisalo en Pagos > Recurrentes MP antes de ofrecer la pausa.";
    case "baja_no_elegible":
      return "Esta baja no admite la pausa como alternativa: solo una solicitud en revisión, o una baja aprobada que rige el primer día del mes a pausar y con el mes actual cubierto.";
    case "tope_dos_meses":
      return "Ya lleva dos meses seguidos de pausa, que es el máximo.";
    case "periodo_cambio":
      return "Cambió el mes a programar. Revisá el período y confirmá de nuevo.";
    case "precio_cambio":
      return "Cambió el precio del plan de pausa. Revisá el importe y confirmá de nuevo.";
    case "conflicto":
      return `No se pudo programar: ${detalle || "hay otra suscripción que se superpone"}.`;
    default:
      return "No se puede programar la pausa en este momento.";
  }
}

/** Una pausa cuyo período todavía no empezó (para rotularla en la ficha). */
export function isPausaProgramada(sub: { fecha_inicio: string | null; cancelada_at?: string | null; planes?: { categoria?: string | null } | null }, todayISO: string): boolean {
  return sub.planes?.categoria === "pausa" && !sub.cancelada_at && !!sub.fecha_inicio && sub.fecha_inicio.slice(0, 10) > todayISO;
}
