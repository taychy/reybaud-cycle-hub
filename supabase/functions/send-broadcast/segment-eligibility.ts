// Elegibilidad de alumnos en campañas segmentadas a "students".
// Las campañas a marketing / exalumnos / listas de espera no pasan por acá.

export const MISSING_ESTADO_ERROR = "Elegí al menos un estado";

type Filters = { audience?: string[]; estados?: string[]; marketing_include_opt_out?: boolean };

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

/** Decisión pura: motivo de omisión, o null si sigue siendo elegible. */
export function ineligibleReason(
  f: Filters,
  current: { estado?: string | null } | null,
  flags: { suppressed: boolean; optedOut: boolean },
): string | null {
  if (!isStudentSegment(f)) return null;
  if (!current) return "Omitido: el alumno ya no existe";
  if (f.estados?.length && !f.estados.includes(String(current.estado ?? ""))) {
    return `Omitido: estado actual '${current.estado ?? "sin estado"}' fuera del segmento`;
  }
  if (flags.suppressed) return "Omitido: email suprimido (rebote/queja)";
  if (flags.optedOut && !f.marketing_include_opt_out) return "Omitido: pidió la baja de comunicaciones";
  return null;
}

/** Revalida contra la base justo antes de llamar a Brevo. Solo aplica a filas de alumno. */
export async function recheckStudentRecipient(
  admin: any,
  f: Filters,
  alumnoId: string | null | undefined,
  email: string,
): Promise<string | null> {
  if (!isStudentSegment(f) || !alumnoId) return null;
  const e = email.toLowerCase();
  const [{ data: al }, { data: sup }, { data: outs }] = await Promise.all([
    admin.from("alumnos").select("estado").eq("id", alumnoId).maybeSingle(),
    admin.from("suppressed_emails").select("email").eq("email", e).limit(1),
    admin.from("marketing_contacts").select("email").ilike("email", e).eq("opt_in_marketing", false).limit(1),
  ]);
  return ineligibleReason(f, al ?? null, {
    suppressed: Boolean(sup?.length),
    optedOut: Boolean(outs?.length),
  });
}
