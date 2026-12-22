import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { getMarketingConsent, measurementAllowed, onMarketingConsentRevoked, trackMetaEvent } from "./metaPixel";
import { adEventId, attributionFromSearch, modalityParams, revocableEventIds, sanitizeAttribution, type AdModality } from "./tripAdMeasurement";

const ATTR_KEY = "reybaud_ad_attribution";
const SENT_KEY = "reybaud_ad_sent";
const ATTR_TTL_MS = 30 * 86400_000;
const granted = () => measurementAllowed() && getMarketingConsent() === "granted";

/** Guarda la campaña de llegada únicamente con consentimiento de publicidad. Una visita sin campaña no pisa la anterior. */
export function captureAttribution(search: string = window.location.search, now = Date.now()) {
  void syncAdConsentWithdrawal();
  if (!granted()) return;
  const found = attributionFromSearch(search);
  if (!found) return;
  try { localStorage.setItem(ATTR_KEY, JSON.stringify({ at: now, data: found })); } catch { /* storage blocked */ }
}

/** Sin consentimiento vigente no devuelve nada y borra lo guardado. */
export function readAttribution(now = Date.now()): Record<string, string> | null {
  try {
    if (!granted()) { localStorage.removeItem(ATTR_KEY); return null; }
    const saved = JSON.parse(localStorage.getItem(ATTR_KEY) ?? "null") as { at?: number; data?: unknown } | null;
    if (!saved || typeof saved.at !== "number" || now - saved.at > ATTR_TTL_MS) { localStorage.removeItem(ATTR_KEY); return null; }
    const data = sanitizeAttribution(saved.data);
    return Object.keys(data).length ? data : null;
  } catch { return null; }
}

const cookie = (name: string) => document.cookie.split("; ").find(c => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";
function technicalSignals(attribution: Record<string, string> | null, now = Date.now()) {
  const fbc = cookie("_fbc") || (attribution?.fbclid ? `fb.1.${now}.${attribution.fbclid}` : "");
  return sanitizeAttribution({ fbp: cookie("_fbp"), fbc, ua: navigator.userAgent }, { technical: true });
}

function firstTime(id: string): boolean {
  try {
    const sent: string[] = JSON.parse(localStorage.getItem(SENT_KEY) ?? "[]");
    if (sent.includes(id)) return false;
    localStorage.setItem(SENT_KEY, JSON.stringify([...sent, id].slice(-50)));
    return true;
  } catch { return false; } // sin almacenamiento no hay forma de deduplicar: no se informa
}

const rpc = (name: string, args: Record<string, unknown>) =>
  (supabase as unknown as { rpc: (n: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> }).rpc(name, args);

const REVOKE_KEY = "reybaud_ad_revoke_pending";
/**
 * Retiro del permiso también en el servidor, para las reservas medidas desde este navegador. Solo viajan los
 * identificadores de hito ya conocidos (nunca la clave del enlace privado); si falla, se reintenta en la próxima visita.
 */
export async function syncAdConsentWithdrawal() {
  try {
    if (!measurementAllowed() || getMarketingConsent() !== "denied" || localStorage.getItem(REVOKE_KEY) !== "1") return;
    const ids = revocableEventIds(JSON.parse(localStorage.getItem(SENT_KEY) ?? "[]"));
    if (ids.length) {
      const { error } = await rpc("revoke_trip_ad_consent", { p_event_ids: ids });
      if (error) return;
    }
    localStorage.removeItem(REVOKE_KEY);
  } catch { /* se reintenta en la próxima visita */ }
}
onMarketingConsentRevoked(() => {
  try { localStorage.setItem(REVOKE_KEY, "1"); } catch { /* storage blocked */ }
  void syncAdConsentWithdrawal();
});

/** Inicio de la reserva: una vez por sesión y por modalidad. */
export function trackTripCheckoutStart(modality: AdModality, eventId: string) {
  if (!granted()) return;
  try {
    const key = `reybaud_ad_ic_${modality}`;
    if (sessionStorage.getItem(key)) return;
    const id = crypto.randomUUID();
    sessionStorage.setItem(key, id);
    trackMetaEvent("InitiateCheckout", modalityParams(modality, eventId), adEventId("checkout", id));
  } catch { /* storage blocked */ }
}

/** Reserva creada con éxito (nunca en reintentos). También deja el registro interno con la decisión de publicidad. */
export async function trackTripReservationCreated(input: { modality: AdModality; eventId: string; bookingId: string; secret: string; people: number; duplicate: boolean }) {
  if (input.duplicate || !measurementAllowed()) return; // fuera del sitio público no hay registro de conversiones
  const eventId = adEventId("reserva", input.bookingId);
  if (!firstTime(eventId)) return;
  const consent = granted();
  if (consent) trackMetaEvent("CompleteRegistration", { ...modalityParams(input.modality, input.eventId), num_items: input.people }, eventId);
  const attribution = consent ? readAttribution() : null;
  try {
    await rpc("record_trip_ad_booking", {
      p_booking_id: input.bookingId, p_secret: input.secret, p_consent: consent,
      p_attribution: consent ? { ...(attribution ?? {}), ...technicalSignals(attribution) } : {},
    });
  } catch { /* la medición nunca interrumpe la reserva */ }
}

const purchasesSchema = z.array(z.object({
  event_id: z.string().regex(/^purchase\.[0-9a-f-]{36}$/), value: z.number().positive(), currency: z.string().regex(/^[A-Z]{3}$/),
  modality: z.enum(["full", "mini"]), trip_id: z.string().uuid(),
}));

/** Compra: solo la que el servidor registró al acreditarse la seña, una vez por reserva y con el mismo identificador. */
export async function trackTripPurchases(bookingId: string, secret: string) {
  if (!granted()) return;
  try {
    const { data, error } = await rpc("get_trip_ad_purchases", { p_booking_id: bookingId, p_secret: secret });
    if (error) return;
    const parsed = purchasesSchema.safeParse(data);
    if (!parsed.success) return;
    for (const p of parsed.data) {
      if (!granted() || !firstTime(p.event_id)) continue;
      trackMetaEvent("Purchase", { ...modalityParams(p.modality, p.trip_id), value: p.value, currency: p.currency }, p.event_id);
    }
  } catch { /* sin registro interno disponible no se informa compra */ }
}
