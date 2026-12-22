// Medición publicitaria de viajes: reglas puras compartidas entre la app, la salida de servidor y las pruebas.
// Nunca incluye nombre, email, teléfono, documento ni enlaces privados de reserva.

export type AdModality = "full" | "mini";
export type AdEventKind = "checkout" | "reserva" | "purchase";

/** Nombre del evento en Meta para cada hito interno. */
export const META_EVENT_NAME = { checkout: "InitiateCheckout", reserva: "CompleteRegistration", purchase: "Purchase" } as const;

/** Únicos datos de campaña/anuncio que se conservan (y solo con consentimiento). */
export const ATTRIBUTION_KEYS = [
  "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "utm_id",
  "campaign_id", "adset_id", "ad_id", "campaign_name", "adset_name", "ad_name", "placement", "fbclid",
] as const;
/** Identificadores técnicos del navegador para la salida de servidor; no identifican a la persona por sí solos. */
const TECHNICAL_KEYS = ["fbp", "fbc", "ua"] as const;
const MAX_LEN: Record<string, number> = { fbclid: 500, fbc: 600, ua: 300 };

const looksPersonal = (v: string) => /@/.test(v) || /\d{8,}/.test(v.replace(/[\s().+-]/g, "")) && !/^[\w.-]+$/.test(v);

/** Lista blanca + límites. Descarta cualquier valor con forma de email o teléfono. */
export function sanitizeAttribution(input: unknown, opts: { technical?: boolean } = {}): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input || typeof input !== "object") return out;
  const keys: readonly string[] = opts.technical ? [...ATTRIBUTION_KEYS, ...TECHNICAL_KEYS] : ATTRIBUTION_KEYS;
  for (const key of keys) {
    const raw = (input as Record<string, unknown>)[key];
    if (typeof raw !== "string") continue;
    const value = raw.trim().slice(0, MAX_LEN[key] ?? 150);
    if (!value) continue;
    if (!TECHNICAL_KEYS.includes(key as never) && key !== "fbclid" && looksPersonal(value)) continue;
    out[key] = value;
  }
  return out;
}

/** Lee la campaña de la URL de llegada; sin ningún dato de campaña devuelve null (no pisa una atribución previa). */
export function attributionFromSearch(search: string): Record<string, string> | null {
  const params = new URLSearchParams(search);
  const found = sanitizeAttribution(Object.fromEntries(params.entries()));
  return Object.keys(found).length ? found : null;
}

/** Identificador estable por hito: el mismo en navegador, registro interno y servidor, y en todo reintento. */
export function adEventId(kind: AdEventKind, id: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("id inválido para medición");
  return `${kind}.${id.toLowerCase()}`;
}

/** Parámetros del evento: solo modalidad y viaje. */
export function modalityParams(modality: AdModality, eventId: string) {
  return {
    content_name: modality === "mini" ? "San Luis enero 2027 · Mini Camp" : "San Luis enero 2027 · Camp completo",
    content_category: `training_camp_${modality}`,
    content_ids: [eventId],
    content_type: "product",
  };
}

/** Únicos sitios desde los que se mide: el dominio público. Previews, borradores y localhost quedan afuera. */
export const MEASUREMENT_HOSTS: readonly string[] = ["reybaud-app.com", "www.reybaud-app.com"];
export const measurementHostAllowed = (hostname: string) => MEASUREMENT_HOSTS.includes(String(hostname ?? "").trim().toLowerCase());
const urlHostAllowed = (href: string) => { try { const u = new URL(href); return u.protocol === "https:" && measurementHostAllowed(u.hostname); } catch { return false; } };

/** Dirección pública que puede informarse: sin fragmento y solo con parámetros de campaña o modalidad. */
const PUBLIC_PARAMS = new Set<string>([...ATTRIBUTION_KEYS, "camp"]);
export function publicUrl(href: string): string {
  const url = new URL(href);
  const clean = new URLSearchParams();
  url.searchParams.forEach((v, k) => { if (PUBLIC_PARAMS.has(k) && !looksPersonal(v)) clean.set(k, v); });
  url.hash = "";
  url.search = clean.toString();
  return url.toString();
}

export interface AdConversionRow {
  event_name: "reservation_created" | "purchase";
  meta_event_id: string;
  event_id: string;
  modality: string | null;
  value: number | null;
  currency: string | null;
  consent: string;
  attribution: Record<string, unknown> | null;
  occurred_at: string;
  public_url: string | null;
}

/** La salida de servidor solo existe con el interruptor explícito, el identificador del píxel y la credencial. */
export function capiGate(env: { enabled?: string | null; pixelId?: string | null; token?: string | null }) {
  if (env.enabled !== "true") return { open: false as const, reason: "desactivada" };
  if (!env.pixelId || !/^\d+$/.test(env.pixelId)) return { open: false as const, reason: "sin_pixel" };
  if (!env.token) return { open: false as const, reason: "sin_credencial" };
  return { open: true as const, reason: "ok" };
}

/** Evento para la API de conversiones. null = no se envía (sin consentimiento, sin datos mínimos o fuera de plazo). */
export function buildCapiEvent(row: AdConversionRow, now: Date = new Date()) {
  if (row.consent !== "granted") return null;
  const at = Date.parse(row.occurred_at);
  if (!Number.isFinite(at) || now.getTime() - at > 7 * 86400_000 || at > now.getTime() + 60_000) return null;
  const tech = sanitizeAttribution(row.attribution, { technical: true });
  if (!tech.ua || !row.public_url || !urlHostAllowed(row.public_url)) return null;
  const purchase = row.event_name === "purchase";
  if (purchase && !(Number(row.value) > 0 && /^[A-Z]{3}$/.test(row.currency ?? ""))) return null;
  const modality: AdModality = row.modality === "mini" ? "mini" : "full";
  const user_data: Record<string, string> = { client_user_agent: tech.ua };
  if (tech.fbp) user_data.fbp = tech.fbp;
  if (tech.fbc) user_data.fbc = tech.fbc;
  return {
    event_name: purchase ? META_EVENT_NAME.purchase : META_EVENT_NAME.reserva,
    event_time: Math.floor(at / 1000),
    event_id: row.meta_event_id,
    action_source: "website",
    event_source_url: publicUrl(row.public_url),
    user_data,
    custom_data: { ...modalityParams(modality, row.event_id), ...(purchase ? { value: Number(row.value), currency: row.currency } : {}) },
  };
}
