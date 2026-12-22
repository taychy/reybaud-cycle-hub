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

/** Píxel, versión de la API y únicos viajes (con su modalidad) que la salida de servidor puede informar. */
// Margen para que las dos vías mantengan el mismo evento dentro de las 48 h de deduplicación.
export const META_DELIVERY_WINDOW_MS = 46 * 3_600_000;
export const META_PIXEL_ID = "862321973574316";
export const GRAPH_API_VERSION = "v27.0";
export const CAPI_TRIPS: Readonly<Record<string, AdModality>> = {
  "408a8eb8-fb62-4a50-ad6d-040bd5716797": "full",
  "5380df24-6bbf-4d25-81cd-a1ab2b41bd94": "mini",
};

/**
 * La salida de servidor solo existe con el interruptor explícito, el píxel correcto, la credencial y una fecha
 * de encendido ya alcanzada. Nada anterior a esa fecha se envía nunca.
 */
export function capiGate(env: { enabled?: string | null; pixelId?: string | null; token?: string | null; startAt?: string | null; apiVersion?: string | null }, now: Date = new Date()) {
  const closed = (reason: string) => ({ open: false as const, reason });
  if (env.enabled !== "true") return closed("desactivada");
  if (env.pixelId !== META_PIXEL_ID) return closed("sin_pixel");
  if (!env.token) return closed("sin_credencial");
  const start = /^\d{4}-\d{2}-\d{2}T/.test(env.startAt ?? "") ? Date.parse(env.startAt!) : NaN;
  if (!Number.isFinite(start)) return closed("sin_fecha_encendido");
  if (start > now.getTime()) return closed("antes_del_encendido");
  const version = env.apiVersion || GRAPH_API_VERSION;
  if (!/^v\d{2}\.\d$/.test(version)) return closed("version_invalida");
  return { open: true as const, reason: "ok", startAt: new Date(start).toISOString(), version };
}

/** Meta confirma la recepción de exactamente el evento enviado. */
export const capiReceived = (body: unknown) => Boolean(body) && typeof body === "object" && (body as { events_received?: unknown }).events_received === 1;

/** Identificadores de hitos originados en este navegador que pueden usarse para retirar el permiso en el servidor. */
export function revocableEventIds(sent: unknown): string[] {
  if (!Array.isArray(sent)) return [];
  return [...new Set(sent.filter((v): v is string => typeof v === "string" && /^(reserva|purchase)\.[0-9a-f-]{36}$/.test(v)))].slice(-50);
}

/** Evento sintético de validación: nunca es una conversión ni sale de la cola real. */
export function buildCapiProbe(id: string, now: Date = new Date()) {
  return {
    event_name: "PageView", event_time: Math.floor(now.getTime() / 1000), event_id: `validacion.${id}`, action_source: "website",
    event_source_url: "https://reybaud-app.com/san-luis-2027", user_data: { client_user_agent: "reybaud-capi-validacion/1.0" },
  };
}

/** Evento para la API de conversiones. null = no se envía (sin consentimiento, sin datos mínimos o fuera de plazo). */
export function buildCapiEvent(row: AdConversionRow, now: Date = new Date(), startAt?: string) {
  if (row.consent !== "granted") return null;
  // Solo los viajes habilitados, con la modalidad que les corresponde y el identificador del navegador.
  if (CAPI_TRIPS[row.event_id] === undefined || CAPI_TRIPS[row.event_id] !== row.modality) return null;
  if (!new RegExp(`^${row.event_name === "purchase" ? "purchase" : "reserva"}\\.[0-9a-f-]{36}$`).test(row.meta_event_id)) return null;
  if (startAt && !(Date.parse(row.occurred_at) >= Date.parse(startAt))) return null;
  const at = Date.parse(row.occurred_at);
  if (!Number.isFinite(at) || now.getTime() - at >= META_DELIVERY_WINDOW_MS || at > now.getTime() + 60_000) return null;
  const tech = sanitizeAttribution(row.attribution, { technical: true });
  if (!tech.ua || !row.public_url || !urlHostAllowed(row.public_url)) return null;
  const purchase = row.event_name === "purchase";
  if (purchase && !(Number(row.value) > 0 && /^[A-Z]{3}$/.test(row.currency ?? ""))) return null;
  const modality = CAPI_TRIPS[row.event_id];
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
