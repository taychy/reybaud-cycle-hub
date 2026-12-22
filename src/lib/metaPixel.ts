/** Meta tracking is disabled until the site has a configured Pixel ID and the visitor opts in. */
const PIXEL_ID = (import.meta.env.VITE_META_PIXEL_ID as string | undefined) || "862321973574316";
import { measurementHostAllowed, publicUrl, META_DELIVERY_WINDOW_MS } from "./tripAdMeasurement";
const CONSENT_KEY = "reybaud_meta_marketing_consent";
const OUTBOX_KEY = "reybaud_meta_outbox";
let initialized = false;
let configLoadedAt = 0;
/** Solo las anclas fijas del formulario son públicas. Una clave de reserva nunca lo es. */
export function isPublicPixelUrl(href: string) {
  const url = new URL(href);
  if (url.protocol !== "https:" || !measurementHostAllowed(url.hostname) || url.username || url.password || url.port) return false;
  if (/^\/san-luis-2027\/?$/.test(url.pathname) && (url.hash === "#inscripcion" || url.hash === "#preinscripcion")) {
    url.hash = "";
  }
  return publicUrl(url.href) === url.href;
}
const onPublicUrl = () => isPublicPixelUrl(window.location.href);
/** La librería envía en el acto (y por lo tanto con la dirección actual) solo cuando ya cargó su configuración. */
const pixelReady = () => Boolean((window.fbq as any)?.callMethod) && configLoadedAt > 0 && performance.now() - configLoadedAt > 500;
declare global {
  interface Window { fbq?: (...args: unknown[]) => void; _fbq?: (...args: unknown[]) => void }
}
/** Solo el sitio público mide: en vistas previas, borradores y localhost no sale ni se registra nada. */
export const measurementAllowed = () => typeof window !== "undefined" && measurementHostAllowed(window.location.hostname);
export const hasMetaPixel = () => Boolean(PIXEL_ID && /^\d+$/.test(PIXEL_ID)) && measurementAllowed();
export const getMarketingConsent = (): "granted" | "denied" | null => {
  try {
    const value = localStorage.getItem(CONSENT_KEY);
    return value === "granted" || value === "denied" ? value : null;
  } catch { return null; }
};
const revokeListeners: Array<() => void> = [];
/** Avisa del retiro del permiso a quien guarda registros asociados a este navegador (p. ej. reservas medidas). */
export const onMarketingConsentRevoked = (fn: () => void) => { revokeListeners.push(fn); };
export function setMarketingConsent(value: "granted" | "denied") {
  try { localStorage.setItem(CONSENT_KEY, value); } catch { /* storage blocked */ }
  if (value === "granted") { window.fbq?.("consent", "grant"); initMetaPixel(); return; }
  // Revocación: nada pendiente, ninguna campaña guardada y sin identificadores de Meta en el navegador.
  window.fbq?.("consent", "revoke");
  for (const fn of revokeListeners) { try { fn(); } catch { /* el retiro local nunca falla */ } }
  try {
    for (const k of [OUTBOX_KEY, "reybaud_ad_attribution"]) localStorage.removeItem(k);
    const host = window.location.hostname.replace(/^www\./, "");
    for (const c of ["_fbp", "_fbc"]) for (const d of ["", `; domain=${host}`, `; domain=.${host}`]) document.cookie = `${c}=; path=/; max-age=0${d}`;
  } catch { /* storage blocked */ }
}
export function initMetaPixel() {
  if (!hasMetaPixel() || getMarketingConsent() !== "granted" || initialized || typeof window === "undefined" || !onPublicUrl()) return;
  initialized = true;
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) if (e.name.includes(`/signals/config/${PIXEL_ID}`)) configLoadedAt = Math.max(configLoadedAt, (e as PerformanceResourceTiming).responseEnd || performance.now());
    }).observe({ type: "resource", buffered: true });
  } catch { /* sin esta señal no se informa nada */ }
  const fbq = function (...args: unknown[]) {
    if ((fbq as any).callMethod) (fbq as any).callMethod.apply(fbq, args);
    else ((fbq as any).queue ||= []).push(args);
  };
  (fbq as any).push = fbq;
  (fbq as any).loaded = true;
  (fbq as any).version = "2.0";
  (fbq as any).queue = [];
  // Sin vistas automáticas al cambiar la dirección: un enlace privado de reserva nunca debe informarse.
  (fbq as any).disablePushState = true;
  window.fbq = fbq;
  window._fbq = fbq;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);
  // Sin eventos automáticos (clics en botones, textos de página): solo los definidos acá.
  fbq("set", "autoConfig", false, PIXEL_ID);
  fbq("init", PIXEL_ID);
}
export type MetaEventName = "PageView" | "ViewContent" | "Contact" | "InitiateCheckout" | "CompleteRegistration" | "Purchase";
interface Pending { name: MetaEventName; params: Record<string, unknown>; eventId: string; at: number }
const readOutbox = (): Pending[] => { try { return JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? "[]"); } catch { return []; } };
const freshPixelEvent = (p: Pending) => {
  const ttl = p.name === "CompleteRegistration" || p.name === "Purchase" ? META_DELIVERY_WINDOW_MS : 7 * 86400_000;
  return Date.now() - p.at < ttl;
};
const writeOutbox = (items: Pending[]) => { try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(items.slice(-20))); } catch { /* storage blocked */ } };

/**
 * eventId estable = deduplicación con el registro interno y la salida de servidor. Nunca recibe datos personales.
 * Solo se envía desde una dirección pública y con la librería lista; un evento con identificador que no puede
 * salir en ese momento queda guardado y sale en la próxima página pública (flushMetaOutbox). El resto se descarta.
 */
export function trackMetaEvent(name: MetaEventName, params: Record<string, unknown> = {}, eventId?: string) {
  if (!hasMetaPixel() || getMarketingConsent() !== "granted") return;
  initMetaPixel();
  if (eventId) {
    const saved = readOutbox();
    writeOutbox([...saved.filter(p => p.eventId !== eventId), { name, params, eventId, at: saved.find(p => p.eventId === eventId)?.at ?? Date.now() }]);
  }
  let tries = 0;
  const attempt = () => {
    if (getMarketingConsent() !== "granted" || !onPublicUrl()) return;
    if (!pixelReady()) { if (++tries < 40) setTimeout(attempt, 250); return; }
    if (eventId) {
      const outbox = readOutbox();
      const pending = outbox.find(p => p.eventId === eventId);
      if (!pending) return;
      writeOutbox(outbox.filter(p => p.eventId !== eventId));
      if (!freshPixelEvent(pending)) return;
    }
    window.fbq?.("track", name, params, eventId ? { eventID: eventId } : {});
  };
  attempt();
}

/** Reintenta, en una página pública, los eventos pendientes dentro del plazo de cada tipo. */
export function flushMetaOutbox() {
  if (getMarketingConsent() !== "granted") { try { localStorage.removeItem(OUTBOX_KEY); } catch { /* storage blocked */ } return; }
  if (!onPublicUrl()) return;
  const fresh = readOutbox().filter(freshPixelEvent);
  writeOutbox(fresh);
  for (const p of fresh) trackMetaEvent(p.name, p.params, p.eventId);
}
