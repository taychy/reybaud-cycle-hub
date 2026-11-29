import { supabase } from "@/integrations/supabase/client";

export const CONTINUITY_THRESHOLD = 3;
export const CONTINUITY_MESSAGE =
  "Queremos que sigas siendo parte de nuestra escuela y nos gustaría encontrar juntos una solución. Sabemos que a veces surgen dificultades, por eso queremos escucharte y conocer tu situación antes de tomar una decisión sobre tu continuidad.";
export const CONTINUITY_MOTIVOS = [
  { key: "economico", label: "Económico" },
  { key: "salud", label: "Salud" },
  { key: "personal", label: "Personal" },
  { key: "otro", label: "Otro" },
] as const;
export const CONTINUITY_ESTADO_LABEL: Record<string, string> = {
  pendiente_revision: "Pendiente de revisión",
  en_evaluacion: "En evaluación",
  decidido: "Decisión registrada",
};

export interface ContinuityNotice { meses: number; monto: number; explicado: boolean }

/** Normaliza la respuesta del servidor; null si no hay caso o la función aún no existe. */
export function parseContinuityNotice(data: unknown): ContinuityNotice | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const meses = Number(d.meses);
  if (!Number.isFinite(meses) || meses < CONTINUITY_THRESHOLD) return null;
  return { meses, monto: Number(d.monto) || 0, explicado: d.explicado === true };
}

export function validateExplanation(motivo: string, comentario: string): string | null {
  if (!CONTINUITY_MOTIVOS.some((m) => m.key === motivo)) return "Elegí un motivo.";
  if (comentario.length > 500) return "El comentario puede tener hasta 500 caracteres.";
  return null;
}

export async function fetchMyContinuityNotice(): Promise<ContinuityNotice | null> {
  const { data, error } = await supabase.rpc("get_my_continuity_notice" as any);
  if (error) return null; // falla cerrada: sin aviso, nunca bloquea al alumno
  return parseContinuityNotice(data);
}
