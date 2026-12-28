import type { GroupBenefit } from "./groupBenefits";

// Beneficios (cupones) de carreras. El evento es la única fuente de título, fecha, imagen y enlace de inscripción;
// acá solo viven los atributos del cupón. Los códigos nunca están en el cliente: llegan desde get_my_event_benefits()
// únicamente cuando el servidor confirma el derecho del alumno.

export interface EventBenefitCode { id?: string; distance_label: string | null; code: string }

export type EventBenefitAccessMode = "codigo" | "token_alumno";

export interface EventBenefit {
  id: string;
  /** «token_alumno»: sin código compartido; el alumno muestra un token temporal que solo acredita que es alumno activo. */
  access_mode?: EventBenefitAccessMode | "grupo";
  event_id: string;
  group?: GroupBenefit | null;
  event_title: string;
  event_date: string | null;
  event_end_date: string | null;
  event_location: string | null;
  event_image_url: string | null;
  discount_label: string;
  conditions: string | null;
  valid_from: string;
  valid_until: string;
  registration_url: string | null;
  codes: EventBenefitCode[];
}

export type EventBenefitStatus = "borrador" | "activo";

export interface EventBenefitDraft {
  discount_label: string;
  conditions: string;
  valid_from: string;
  valid_until: string;
  registration_url_override: string;
  status: EventBenefitStatus;
  access_mode: EventBenefitAccessMode;
  codes: { distance_label: string; code: string }[];
}

export const EMPTY_EVENT_BENEFIT_DRAFT: EventBenefitDraft = {
  discount_label: "", conditions: "", valid_from: "", valid_until: "", registration_url_override: "", status: "borrador", access_mode: "codigo",
  codes: [{ distance_label: "", code: "" }],
};

export interface MyEventBenefits { access: boolean; reason: string; benefits: EventBenefit[] }

/** Solo enlaces https bien formados; cualquier otra cosa no se muestra como enlace. */
export function isSafeHttpsUrl(url: string | null | undefined): url is string {
  if (!url || /\s/.test(url)) return false;
  try { return new URL(url).protocol === "https:"; } catch { return false; }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Fecha literal (sin pasar por Date, para no correr el día por zona horaria). */
export function formatBenefitDate(iso: string | null | undefined): string {
  if (!iso || !ISO_DATE.test(iso)) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** Hoy en Argentina como AAAA-MM-DD. */
export function todayInArgentina(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Tope técnico de un beneficio sin vencimiento: nunca se muestra como fecha, ni al alumno ni en administración. */
export const OPEN_ENDED_UNTIL = "9999-12-31";
export const isOpenEndedBenefit = (validUntil: string | null | undefined): boolean => validUntil === OPEN_ENDED_UNTIL;

export type BenefitAdminState = "borrador" | "programado" | "vigente" | "vencido";

/** Estado informativo para administración (la visibilidad real la decide el servidor). Vigencia inclusiva en ambos extremos. */
export function benefitAdminState(b: { status: string; valid_from: string; valid_until: string }, today: string = todayInArgentina()): BenefitAdminState {
  if (b.status !== "activo") return "borrador";
  if (today < b.valid_from) return "programado";
  if (today > b.valid_until) return "vencido";
  return "vigente";
}

export const BENEFIT_ADMIN_STATE_LABEL: Record<BenefitAdminState, string> = {
  borrador: "Borrador · no visible", programado: "Activo · todavía no empezó", vigente: "Activo y vigente", vencido: "Vencido · no visible",
};

/** Códigos con contenido, recortados. */
export function cleanDraftCodes(codes: EventBenefitDraft["codes"]): EventBenefitCode[] {
  return codes
    .map((c) => ({ distance_label: c.distance_label.trim() || null, code: c.code.trim() }))
    .filter((c) => c.code.length > 0);
}

/** `eventRegistrationUrl` es el link de inscripción ya guardado en la carrera. */
export function validateEventBenefitDraft(d: EventBenefitDraft, status: EventBenefitStatus, eventRegistrationUrl: string | null | undefined): string | null {
  if (!d.discount_label.trim()) return "Indicá el descuento (por ejemplo «15% OFF»).";
  if (!ISO_DATE.test(d.valid_from) || !ISO_DATE.test(d.valid_until)) return "Elegí la vigencia desde y hasta.";
  if (d.valid_until < d.valid_from) return "La fecha «hasta» no puede ser anterior a «desde».";
  // Token de alumno activo: no lleva códigos ni enlace de inscripción.
  if (d.access_mode === "token_alumno") return null;
  const override = d.registration_url_override.trim();
  if (override && !isSafeHttpsUrl(override)) return "El enlace alternativo debe empezar con https://";
  if (d.codes.some((c) => c.distance_label.trim() && !c.code.trim())) return "Hay una distancia sin código.";
  if (d.codes.some((c) => /\s/.test(c.code.trim()))) return "Los códigos no pueden tener espacios.";
  const codes = cleanDraftCodes(d.codes);
  const keys = codes.map((c) => `${c.code.toLowerCase()}|${(c.distance_label ?? "").toLowerCase()}`);
  if (new Set(keys).size !== keys.length) return "Hay un código repetido para la misma distancia.";
  if (status === "activo") {
    if (codes.length === 0) return "Para activarlo, cargá al menos un código.";
    if (!override && !isSafeHttpsUrl((eventRegistrationUrl ?? "").trim())) return "Para activarlo, la carrera necesita un «Link de inscripción» https (o cargá un enlace alternativo).";
  }
  return null;
}

/** Mensaje para el alumno sin acceso. Nunca expone motivos financieros ni datos internos. */
export function benefitsDeniedMessage(reason: string): { title: string; body: string } {
  if (reason === "sin_plan_con_beneficios") {
    return { title: "Tu plan actual no incluye beneficios", body: "Los beneficios para carreras están disponibles para planes con acceso a beneficios. Si creés que te corresponde, escribile a Administración." };
  }
  return { title: "No pudimos confirmar tu acceso a beneficios", body: "Por seguridad no mostramos los beneficios. Si creés que te corresponde, escribile a Administración." };
}

/** Normaliza la respuesta del servidor; ante cualquier forma inesperada, deniega. */
export function parseMyEventBenefits(raw: unknown): MyEventBenefits {
  const r = raw as Partial<MyEventBenefits> | null;
  if (!r || r.access !== true || !Array.isArray(r.benefits)) {
    return { access: false, reason: typeof r?.reason === "string" ? r.reason : "desconocido", benefits: [] };
  }
  return {
    access: true,
    reason: typeof r.reason === "string" ? r.reason : "ok",
    benefits: r.benefits
      .filter((b) => b && typeof b.event_id === "string")
      .map((b) => {
        const access_mode: EventBenefit["access_mode"] = b.access_mode === "grupo" || b.access_mode === "token_alumno" ? b.access_mode : "codigo";
        const codes = access_mode === "codigo" && Array.isArray(b.codes) ? b.codes.filter((c) => c && typeof c.code === "string" && c.code.length > 0) : [];
        const g = b.group;
        const group = g && g.event_id === b.event_id && g.status === "activo"
          && Number.isInteger(g.paid_per_block) && g.paid_per_block > 0
          && Number.isInteger(g.spots_per_block) && g.spots_per_block > 0
          && Number.isInteger(g.validated) && g.validated >= 0 && Number.isInteger(g.reported) && g.reported >= g.validated
          ? { ...g, can_participate: r.reason === "ok" && g.can_participate === true } : null;
        return { ...b, access_mode, codes, group };
      })
      .filter(b => b.access_mode !== "grupo" || !!b.group),
  };
}

/** Copia EXACTAMENTE el texto recibido y devuelve true solo si realmente se copió. */
export async function copyExact(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* se intenta el método alternativo */ }
  try {
    const el = document.createElement("textarea");
    el.value = text; el.setAttribute("readonly", ""); el.style.position = "fixed"; el.style.opacity = "0";
    document.body.appendChild(el); el.select(); el.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok === true;
  } catch { return false; }
}

// ---- Token de alumno activo (beneficios sin código compartido) ----
// El token lo emite y lo valida el servidor; acá solo se le da formato. Solo acredita que la persona es alumna activa:
// no consume descuentos ni acredita la inscripción a la carrera.

export const STUDENT_TOKEN_LENGTH = 10;

/** Deja solo letras y números en mayúsculas (lo que el servidor compara). */
export function normalizeTokenCode(input: string | null | undefined): string {
  return (input ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** «ABCDE-FGHJK» para leerlo en voz alta o tipearlo. */
export function formatTokenCode(code: string): string {
  const c = normalizeTokenCode(code);
  return c.length === STUDENT_TOKEN_LENGTH ? `${c.slice(0, 5)}-${c.slice(5)}` : c;
}

/** Enlace del QR. El código viaja después de «#», así no queda en registros de servidores. */
export function tokenVerifyUrl(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, "")}/verificar-alumno#${normalizeTokenCode(code)}`;
}

/** Tiempo restante como «m:ss»; nunca negativo. */
export function formatTokenRemaining(msLeft: number): string {
  const s = Math.max(0, Math.ceil(msLeft / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Mensaje cuando el servidor no emite el token. Nunca expone motivos financieros. */
export function tokenDeniedMessage(reason: string): string {
  if (reason === "admin") return "El token solo se genera para alumnos con plan vigente. Desde una cuenta de administración se ve el beneficio, pero no se puede generar un token.";
  if (reason === "beneficio_no_disponible") return "Este beneficio no está disponible en este momento.";
  return "No pudimos confirmar tu acceso como alumno activo. Si creés que te corresponde, escribile a Administración.";
}
