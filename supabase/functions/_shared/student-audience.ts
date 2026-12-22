// Criterio ÚNICO de "alumno activo administrativo" y de elegibilidad de mailing.
// Lo usan Resumen, Alumnos y send-broadcast (vista previa, envío y reintentos).
// Módulo puro: sin Deno ni Supabase, importable desde src/lib/studentAudience.ts.
import { getEffectiveSubStatus, type SubStatusInput } from "./subscription-status.ts";

/** Cuentas de prueba verificadas una por una. Solo por ID: nunca por nombre o email parecido. */
export const VERIFIED_TEST_ALUMNO_IDS: readonly string[] = [
  "e08bde18-a452-4626-9c77-ea9494cdf7d4", // Google Play · Cuenta de prueba
  "27518adb-c730-408e-be0a-ecdb0638b35e", // Test Reybaud
  "a819df50-acae-4ca4-91b9-7c0be01e97fc", // xxx xxx
];
const TEST_IDS = new Set(VERIFIED_TEST_ALUMNO_IDS);

export interface AlumnoAudienceRow {
  id: string;
  estado?: string | null;
  fusionada_en?: string | null;
  es_staff?: boolean | null;
  user_id?: string | null;
}

export const isTestAlumno = (id: string | null | undefined) => !!id && TEST_IDS.has(id);
export const isMergedAlumno = (a: AlumnoAudienceRow) => a.estado === "fusionada" || !!a.fusionada_en;

/** Ficha en estado activo, no fusionada y que no es una cuenta de prueba verificada. */
export const isActivoAdministrativo = (a: AlumnoAudienceRow) =>
  a.estado === "activo" && !isMergedAlumno(a) && !isTestAlumno(a.id);

/** Staff con ficha: marca en la ficha o usuario vinculado a profesor/administración. Sigue siendo activo. */
export const isStaffFicha = (a: AlumnoAudienceRow, staffUserIds: ReadonlySet<string>) =>
  !!a.es_staff || (!!a.user_id && staffUserIds.has(a.user_id));

/** Misma regla que la pantalla Alumnos para "plan activo". */
export function isPlanEfectivamenteActivo(s: SubStatusInput): boolean {
  const eff = getEffectiveSubStatus({
    estado: s.estado, fecha_fin: s.fecha_fin, cancelada_at: s.cancelada_at,
    cancelada_motivo: s.cancelada_motivo, mp_status: s.mp_status, origen_registro: s.origen_registro,
  });
  return eff === "activa" || eff === "pendiente_verificacion" || eff === "pausa" || eff === "pago_pendiente";
}

export interface ActivosResumen {
  activos: number; conPlan: number; revisionSinPlan: number; staff: number; prueba: number;
}

/** Desglose informativo. "Revisión sin plan activo" es una lista para mirar: nunca da de baja a nadie. */
export function resumenActivos(
  alumnos: AlumnoAudienceRow[],
  planActivoIds: ReadonlySet<string>,
  staffUserIds: ReadonlySet<string>,
): ActivosResumen {
  const r: ActivosResumen = { activos: 0, conPlan: 0, revisionSinPlan: 0, staff: 0, prueba: 0 };
  for (const a of alumnos) {
    if (isMergedAlumno(a)) continue;
    if (isTestAlumno(a.id)) { r.prueba++; continue; }
    if (a.estado !== "activo") continue;
    r.activos++;
    if (planActivoIds.has(a.id)) r.conPlan++; else r.revisionSinPlan++;
    if (isStaffFicha(a, staffUserIds)) r.staff++;
  }
  return r;
}

// ---------------------------------------------------------------- Mailing

export type TipoEnvio = "comercial" | "operativo";
export type PlanFiltro = "con_plan" | "revision";

export interface AudienceFilters {
  audience?: string[];
  estados?: string[];
  tipo_envio?: string;
  plan_activo?: string;
  marketing_include_opt_out?: boolean;
  marketing_ignore_frequency?: boolean;
  coach_ids?: string[];
  marketing_contact_ids?: string[];
}

const audienceOf = (f: AudienceFilters) => (Array.isArray(f.audience) ? f.audience : ["students"]);

/** Sin tipo guardado = comercial (campañas anteriores y versiones previas de la app). */
export const tipoEnvioOf = (f: AudienceFilters): TipoEnvio => (f?.tipo_envio === "operativo" ? "operativo" : "comercial");

export const planFiltroOf = (f: AudienceFilters): PlanFiltro | null =>
  f?.plan_activo === "con_plan" || f?.plan_activo === "revision" ? f.plan_activo : null;

/** Un aviso operativo va solo a alumnos activos y no admite nada comercial. Devuelve el motivo del rechazo. */
export function operativoError(f: AudienceFilters, promoProductIds?: string[] | null): string | null {
  if (f?.tipo_envio !== undefined && f.tipo_envio !== "operativo" && f.tipo_envio !== "comercial") {
    return "Tipo de envío no reconocido";
  }
  if (tipoEnvioOf(f) !== "operativo") return null;
  const aud = audienceOf(f);
  if (aud.length !== 1 || aud[0] !== "students") return "El aviso operativo es solo para alumnos activos: quitá las otras audiencias.";
  if ((f.estados || []).length !== 1 || f.estados![0] !== "activo") return "El aviso operativo es solo para alumnos en estado activo.";
  if (f.coach_ids?.length || f.marketing_contact_ids?.length) return "El aviso operativo no admite contactos que no sean alumnos.";
  if (promoProductIds?.length) return "El aviso operativo no puede llevar promociones de la tienda.";
  if (f.marketing_include_opt_out || f.marketing_ignore_frequency) return "El aviso operativo no admite excepciones comerciales.";
  return null;
}

export type Motivo =
  | "cuenta_prueba" | "ficha_fusionada" | "sin_plan_activo" | "con_plan_activo" | "fuera_de_estado"
  | "email_invalido" | "baja_expresa" | "rebote" | "queja" | "supresion" | "sin_opt_in_comercial" | "duplicado";

export const MOTIVO_LABEL: Record<Motivo, string> = {
  cuenta_prueba: "Cuenta de prueba",
  ficha_fusionada: "Ficha fusionada",
  sin_plan_activo: "Sin plan activo (fuera del filtro elegido)",
  con_plan_activo: "Con plan activo (fuera del filtro elegido)",
  fuera_de_estado: "Estado fuera del segmento",
  email_invalido: "Sin email válido",
  baja_expresa: "Pidió la baja",
  rebote: "Email rebotado",
  queja: "Marcó el correo como no deseado",
  supresion: "Email suprimido",
  sin_opt_in_comercial: "Sin aceptación de envíos comerciales",
  duplicado: "Email repetido en otra ficha",
};

export interface EmailFlags {
  /** suppressed_emails.reason si el email está suprimido. */
  suppressedReason?: string | null;
  /** Hay un contacto con opt_in_marketing=false y fecha de baja. */
  optOutExpress?: boolean;
  /** Hay un contacto con opt_in_marketing=false pero sin baja registrada. */
  noOptIn?: boolean;
}

/**
 * Bloqueo por email. Baja expresa, rebote, queja y supresión valen para TODO envío, sin excepción.
 * La falta de aceptación comercial solo frena lo comercial; ante un motivo desconocido, se excluye.
 */
export function emailBlockMotivo(f: AudienceFilters, flags: EmailFlags): Motivo | null {
  const s = (flags.suppressedReason || "").toLowerCase();
  if (s) {
    if (s.includes("unsub") || s.includes("baja")) return "baja_expresa";
    if (s.includes("bounce") || s.includes("rebote")) return "rebote";
    if (s.includes("complain") || s.includes("spam") || s.includes("queja")) return "queja";
    return "supresion";
  }
  if (flags.optOutExpress) return "baja_expresa";
  if (flags.noOptIn && tipoEnvioOf(f) === "comercial" && !f.marketing_include_opt_out) return "sin_opt_in_comercial";
  return null;
}

/** Bloqueo por ficha de alumno (no depende del email). */
export function alumnoBlockMotivo(
  f: AudienceFilters,
  a: AlumnoAudienceRow,
  hasPlanActivo: boolean | null,
): Motivo | null {
  if (isTestAlumno(a.id)) return "cuenta_prueba";
  if (isMergedAlumno(a)) return "ficha_fusionada";
  if (f.estados?.length && !f.estados.includes(String(a.estado ?? ""))) return "fuera_de_estado";
  if (tipoEnvioOf(f) === "operativo" && a.estado !== "activo") return "fuera_de_estado";
  const pf = planFiltroOf(f);
  // Sin dato de plan y con filtro de plan pedido: ante la duda, queda afuera.
  if (pf === "con_plan" && hasPlanActivo !== true) return "sin_plan_activo";
  if (pf === "revision" && hasPlanActivo !== false) return "con_plan_activo";
  return null;
}

export function resumenMotivos(excluded: { motivo: Motivo }[]): { motivo: Motivo; label: string; count: number }[] {
  const m = new Map<Motivo, number>();
  for (const e of excluded) m.set(e.motivo, (m.get(e.motivo) || 0) + 1);
  return Array.from(m.entries()).map(([motivo, count]) => ({ motivo, label: MOTIVO_LABEL[motivo] || motivo, count }));
}
