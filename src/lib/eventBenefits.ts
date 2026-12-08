// Beneficios (cupones) de carreras. El evento es la única fuente de título, fecha, imagen y enlace de inscripción;
// acá solo viven los atributos del cupón. Los códigos nunca están en el cliente: llegan desde get_my_event_benefits()
// únicamente cuando el servidor confirma el derecho del alumno.

export interface EventBenefitCode { id?: string; distance_label: string | null; code: string }

export interface EventBenefit {
  id: string;
  event_id: string;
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
  codes: { distance_label: string; code: string }[];
}

export const EMPTY_EVENT_BENEFIT_DRAFT: EventBenefitDraft = {
  discount_label: "", conditions: "", valid_from: "", valid_until: "", registration_url_override: "", status: "borrador",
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
    return { title: "Tu plan actual no incluye beneficios", body: "Los cupones para carreras están disponibles para planes con acceso a beneficios. Si creés que te corresponde, escribile a Administración." };
  }
  return { title: "No pudimos confirmar tu acceso a beneficios", body: "Por seguridad no mostramos los cupones. Si creés que te corresponde, escribile a Administración." };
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
      .map((b) => ({ ...b, codes: Array.isArray(b.codes) ? b.codes.filter((c) => c && typeof c.code === "string" && c.code.length > 0) : [] })),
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
