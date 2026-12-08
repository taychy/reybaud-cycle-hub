// Landing pública «Conectá con Reybaud» (/conecta): helpers puros, sin escrituras.
import { z } from "zod";
import { isEventDateTbd, DATES_TBD_LABEL } from "@/lib/eventDates";
import { resolveEventPublicAudience } from "@/lib/eventPublicAudience";

/** Deben coincidir con los valores que valida el servidor en `subscribe_marketing_newsletter`. */
export const CONECTA_CONSENT_VERSION = "conecta-2026-12";
export const CONECTA_SOURCE = "landing_conecta";

export const CONECTA_WHATSAPP_URL =
  "https://wa.me/5491140312299?text=" + encodeURIComponent("Hola, quiero conocer más sobre Ciclismo Reybaud.");
export const CONECTA_INSTAGRAM_URL = "https://www.instagram.com/ciclismoreybaud1/";

export const newsletterEmailSchema = z
  .string()
  .trim()
  .min(1, "Ingresá tu email")
  .max(255, "El email es demasiado largo")
  .email("Revisá el email: no parece válido");

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

/** Solo las claves UTM conocidas, recortadas; el servidor vuelve a filtrar. */
export function extractUtm(search: string): Record<string, string> {
  const params = new URLSearchParams(search);
  const out: Record<string, string> = {};
  for (const key of UTM_KEYS) {
    const value = (params.get(key) ?? "").trim().slice(0, 120);
    if (value) out[key] = value;
  }
  return out;
}

export interface ConectaEvent {
  id: string;
  title: string;
  date: string;
  end_date: string | null;
  type: string;
  location: string | null;
  image_url: string | null;
  estado_publicacion?: string | null;
  is_active?: boolean | null;
  visible_to_students?: boolean | null;
  metadata?: Record<string, unknown> | null;
}

/** Fecha local YYYY-MM-DD, sin pasar por UTC. */
export function localToday(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/**
 * Destacados: solo eventos publicados, activos, abiertos al público y no vencidos.
 * Borradores, próximamente, agotados, cerrados y exclusivos de alumnos quedan afuera.
 */
export function pickConectaEvents(events: ConectaEvent[], today: string, limit = 4): ConectaEvent[] {
  return events
    .filter((e) =>
      e.estado_publicacion === "publicado" &&
      e.is_active === true &&
      e.visible_to_students === true &&
      resolveEventPublicAudience(e) === "open" &&
      /^\d{4}-\d{2}-\d{2}/.test(e.date ?? "") &&
      (e.end_date || e.date).slice(0, 10) >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, limit);
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const parts = (iso: string) => iso.slice(0, 10).split("-").map(Number) as [number, number, number];

/** Fecha literal (sin instanciar Date) para evitar corrimientos de zona horaria. */
export function formatConectaEventDate(e: Pick<ConectaEvent, "date" | "end_date" | "metadata">): string {
  if (isEventDateTbd(e.metadata)) return DATES_TBD_LABEL;
  const [y, m, d] = parts(e.date);
  if (!e.end_date || e.end_date.slice(0, 10) === e.date.slice(0, 10)) return `${d} ${MONTHS[m - 1]} ${y}`;
  const [y2, m2, d2] = parts(e.end_date);
  if (y === y2 && m === m2) return `${d}–${d2} ${MONTHS[m - 1]} ${y}`;
  if (y === y2) return `${d} ${MONTHS[m - 1]} – ${d2} ${MONTHS[m2 - 1]} ${y}`;
  return `${d} ${MONTHS[m - 1]} ${y} – ${d2} ${MONTHS[m2 - 1]} ${y2}`;
}

export const CONECTA_EVENT_TYPE_LABEL: Record<string, string> = {
  camp: "Camp", viaje: "Viaje", carrera: "Carrera", record_hora: "Record", otro: "Evento",
};
