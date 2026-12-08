// Beneficios y cupones de carreras/eventos externos (separado de los descuentos financieros internos).
// Los códigos nunca viven en el cliente: llegan solo desde get_my_race_benefits() cuando el servidor confirma el derecho.

export interface RaceBenefitCode { id?: string; distance_label: string | null; code: string }

export interface RaceBenefit {
  id: string;
  race_name: string;
  description: string | null;
  discount_label: string;
  valid_from: string;
  valid_until: string;
  registration_url: string | null;
  image_url: string | null;
  event_id: string | null;
  codes: RaceBenefitCode[];
}

export type RaceBenefitStatus = "borrador" | "activo";

export interface RaceBenefitDraft {
  id?: string;
  race_name: string;
  description: string;
  discount_label: string;
  valid_from: string;
  valid_until: string;
  registration_url: string;
  image_url: string;
  event_id: string;
  status: RaceBenefitStatus;
  codes: { distance_label: string; code: string }[];
}

export const EMPTY_BENEFIT_DRAFT: RaceBenefitDraft = {
  race_name: "", description: "", discount_label: "", valid_from: "", valid_until: "",
  registration_url: "", image_url: "", event_id: "", status: "borrador", codes: [{ distance_label: "", code: "" }],
};

export interface MyRaceBenefits { access: boolean; reason: string; benefits: RaceBenefit[] }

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

/** Estado informativo para el panel de administración (la visibilidad real la decide el servidor). */
export function benefitAdminState(b: { status: string; valid_from: string; valid_until: string }, today: string = todayInArgentina()): BenefitAdminState {
  if (b.status !== "activo") return "borrador";
  if (today < b.valid_from) return "programado";
  if (today > b.valid_until) return "vencido";
  return "vigente";
}

export const BENEFIT_ADMIN_STATE_LABEL: Record<BenefitAdminState, string> = {
  borrador: "Borrador", programado: "Activo · todavía no empezó", vigente: "Visible para alumnos", vencido: "Vencido",
};

/** Códigos con contenido, recortados. */
export function cleanDraftCodes(codes: RaceBenefitDraft["codes"]): RaceBenefitCode[] {
  return codes
    .map((c) => ({ distance_label: c.distance_label.trim() || null, code: c.code.trim() }))
    .filter((c) => c.code.length > 0);
}

export function validateBenefitDraft(d: RaceBenefitDraft, status: RaceBenefitStatus): string | null {
  if (d.race_name.trim().length < 2) return "Falta el nombre de la carrera.";
  if (!d.discount_label.trim()) return "Indicá el descuento (por ejemplo «15% OFF»).";
  if (!ISO_DATE.test(d.valid_from) || !ISO_DATE.test(d.valid_until)) return "Elegí la vigencia desde y hasta.";
  if (d.valid_until < d.valid_from) return "La fecha «hasta» no puede ser anterior a «desde».";
  if (d.registration_url.trim() && !isSafeHttpsUrl(d.registration_url.trim())) return "El enlace de inscripción debe empezar con https://";
  if (d.image_url.trim() && !isSafeHttpsUrl(d.image_url.trim())) return "El enlace de la imagen debe empezar con https://";
  const codes = cleanDraftCodes(d.codes);
  if (d.codes.some((c) => c.distance_label.trim() && !c.code.trim())) return "Hay una distancia sin código.";
  const keys = codes.map((c) => `${c.code.toLowerCase()}|${(c.distance_label ?? "").toLowerCase()}`);
  if (new Set(keys).size !== keys.length) return "Hay un código repetido para la misma distancia.";
  if (status === "activo") {
    if (!d.registration_url.trim()) return "Para activarlo, cargá el enlace de inscripción.";
    if (codes.length === 0) return "Para activarlo, cargá al menos un código.";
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
export function parseMyRaceBenefits(raw: unknown): MyRaceBenefits {
  const r = raw as Partial<MyRaceBenefits> | null;
  if (!r || r.access !== true || !Array.isArray(r.benefits)) {
    return { access: false, reason: typeof r?.reason === "string" ? r.reason : "desconocido", benefits: [] };
  }
  return {
    access: true,
    reason: typeof r.reason === "string" ? r.reason : "ok",
    benefits: r.benefits.map((b) => ({ ...b, codes: Array.isArray(b.codes) ? b.codes : [] })),
  };
}

/** Copia al portapapeles y confirma solo si realmente se copió. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* se intenta el método alternativo */ }
  try {
    const el = document.createElement("textarea");
    el.value = text; el.setAttribute("readonly", ""); el.style.position = "fixed"; el.style.opacity = "0";
    document.body.appendChild(el); el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok === true;
  } catch { return false; }
}
