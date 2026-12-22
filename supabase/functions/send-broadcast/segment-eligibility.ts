// Elegibilidad de destinatarios de mailing. El criterio vive en _shared/student-audience.ts
// (el mismo que usan Resumen y Alumnos); acá solo se lee la base y se arma el motivo.
import {
  alumnoBlockMotivo, emailBlockMotivo, isPlanEfectivamenteActivo, MOTIVO_LABEL, planFiltroOf,
  type AudienceFilters, type EmailFlags, type Motivo,
} from "../_shared/student-audience.ts";

export const MISSING_ESTADO_ERROR = "Elegí al menos un estado";

type Filters = AudienceFilters;

const audienceOf = (f: Filters) => (Array.isArray(f.audience) ? f.audience : ["students"]);

export function isStudentSegment(f: Filters): boolean {
  return audienceOf(f).includes("students");
}

/** Audiencia alumnos sin estados = error, nunca "todos" por omisión. */
export function missingEstadoError(f: Filters): string | null {
  return isStudentSegment(f) && !(f.estados?.length) ? MISSING_ESTADO_ERROR : null;
}

/** La selección manual de alumnos respeta los estados de la campaña, sin ampliar el segmento. */
export function keepAllowedEstados<T extends { estado?: string | null }>(rows: T[], f: Filters): T[] {
  if (!f.estados?.length) return rows;
  const allowed = new Set(f.estados);
  return rows.filter((r) => allowed.has(String(r.estado ?? "")));
}

const omitido = (m: Motivo, extra = "") => `Omitido: ${MOTIVO_LABEL[m].toLowerCase()}${extra}`;

/**
 * Decisión pura: motivo de omisión, o null si sigue siendo elegible.
 * `current` es la ficha actual cuando el destinatario es un alumno; undefined para el resto.
 */
export function ineligibleReason(
  f: Filters,
  current: { id?: string; estado?: string | null; fusionada_en?: string | null } | null | undefined,
  flags: EmailFlags,
  hasPlanActivo: boolean | null = null,
): string | null {
  if (current === null) return "Omitido: el alumno ya no existe";
  if (current) {
    const m = alumnoBlockMotivo(f, { id: current.id ?? "", ...current }, hasPlanActivo);
    if (m === "fuera_de_estado") return `Omitido: estado actual '${current.estado ?? "sin estado"}' fuera del segmento`;
    if (m) return omitido(m);
  }
  const e = emailBlockMotivo(f, flags);
  return e ? omitido(e) : null;
}

/** Lee suscripciones recientes y devuelve los alumnos con plan efectivamente activo. */
export async function loadPlanActivoIds(admin: any, alumnoIds: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  const desde = new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10);
  for (let i = 0; i < alumnoIds.length; i += 40) {
    const { data, error } = await admin.from("suscripciones")
      .select("alumno_id, estado, fecha_fin, cancelada_at, cancelada_motivo, mp_status, origen_registro")
      .in("alumno_id", alumnoIds.slice(i, i + 40))
      .or(`fecha_fin.is.null,fecha_fin.gte.${desde},estado.in.(pendiente_verificacion,pausa)`)
      .limit(1000);
    if (error) throw error;
    for (const s of data || []) if (isPlanEfectivamenteActivo(s)) out.add(s.alumno_id);
  }
  return out;
}

/** Estado de supresión y baja de un email, leído en el momento. */
export async function loadEmailFlags(admin: any, email: string): Promise<EmailFlags> {
  const e = email.toLowerCase();
  const [{ data: sup }, { data: outs }] = await Promise.all([
    admin.from("suppressed_emails").select("email, reason").eq("email", e).limit(1),
    admin.from("marketing_contacts").select("email, opt_out_at").ilike("email", e).eq("opt_in_marketing", false).limit(20),
  ]);
  return {
    suppressedReason: sup?.length ? (sup[0].reason || "supresion") : null,
    optOutExpress: (outs || []).some((o: any) => !!o.opt_out_at),
    noOptIn: (outs || []).some((o: any) => !o.opt_out_at),
  };
}

/** Revalida contra la base justo antes de llamar a Brevo, en el envío y en cada reintento. */
export async function recheckStudentRecipient(
  admin: any,
  f: Filters,
  alumnoId: string | null | undefined,
  email: string,
): Promise<string | null> {
  const flags = await loadEmailFlags(admin, email);
  if (!alumnoId) return ineligibleReason(f, undefined, flags);
  const { data: al } = await admin.from("alumnos").select("id, estado, fusionada_en").eq("id", alumnoId).maybeSingle();
  const plan = al && planFiltroOf(f) ? (await loadPlanActivoIds(admin, [alumnoId])).has(alumnoId) : null;
  return ineligibleReason(f, al ?? null, flags, plan);
}
