export const UPDATE_QUERY_PARAM = "_v";
export const SURVEY_LAUNCH_EVENT = "reybaud:survey-launch";

export const wantsFoodSurvey = (search: string) => {
  const params = new URLSearchParams(search);
  return params.get("encuesta") === "gastronomia" || params.get("step") === "gastronomia";
};
export const wantsExtraMealSurvey = (search: string) =>
  new URLSearchParams(search).get("encuesta") === "comidas-adicionales";
// Las confirmaciones públicas por enlace (incluido el Fondazo) deben abrirse
// con la versión más reciente, también cuando llegan a una PWA instalada.
export const isRsvpLinkPath = (pathname: string) =>
  /^\/confirmar-asistencia\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/?$/i.test(pathname);
export const isRsvpEventEntryPath = (pathname: string) =>
  /^\/eventos\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/confirmar\/?$/i.test(pathname);
export const isPublicJornadaPath = (pathname: string) => /^\/scott-(?:28-noviembre|19-diciembre)\/?$/.test(pathname);

// Landings públicas de eventos: siempre se abren con la versión vigente.
// No incluye pagos, admin, lista de espera ni subrutas de reserva.
export const isEventLandingPath = (pathname: string) =>
  /^\/eventos\/?$/.test(pathname) ||
  /^\/eventos\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/?$/i.test(pathname) ||
  /^\/san-luis-2027\/?$/.test(pathname) ||
  /^\/jornada\/[A-Za-z0-9_-]+\/?$/.test(pathname);

export const requiresSurveyUpdateCheck = (pathname: string, search: string) =>
  isEventLandingPath(pathname) || (isRsvpLinkPath(pathname) || isRsvpEventEntryPath(pathname) || isPublicJornadaPath(pathname)) ||
  pathname === "/viaje/encuesta-gastronomica" ||
  (pathname === "/viaje/mi-reserva" && (wantsFoodSurvey(search) || wantsExtraMealSurvey(search)));

/** Whitelist launch destinations; never log a target containing a private token. */
export const getAppLaunchDestination = (targetURL: string, origin: string): string | null => {
  try {
    const target = new URL(targetURL);
    if (target.origin !== origin) return null;
    const allowed = target.pathname === "/formacion-inicial" || /^\/conecta\/?$/.test(target.pathname) || target.pathname.startsWith("/preinscripcion/") ||
      target.pathname === "/viaje/encuesta-gastronomica" || target.pathname === "/viaje/mi-reserva" ||
      isRsvpLinkPath(target.pathname) || isRsvpEventEntryPath(target.pathname) || isPublicJornadaPath(target.pathname) ||
      isEventLandingPath(target.pathname);
    return allowed ? target.pathname + target.search + target.hash : null;
  } catch { return null; }
};

/**
 * Receives a deep link from an installed PWA while a window is already open.
 * Navigate through the SPA router (not through a second HTTP document load):
 * old service workers can otherwise serve an outdated index.html and 404.
 * The update check is still triggered before the survey is shown.
 */
export const routeAppLaunchDestination = (targetURL: string, origin: string): boolean => {
  const requested = getAppLaunchDestination(targetURL, origin);
  if (!requested) return false;
  const current = window.location.pathname + window.location.search + window.location.hash;
  if (requested !== current) {
    window.history.replaceState(window.history.state, "", requested);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  window.dispatchEvent(new Event(SURVEY_LAUNCH_EVENT));
  return true;
};

/** Build id embedded in this bundle at build time (full ISO timestamp). */
export const CLIENT_BUILD_ID: string =
  typeof __BUILD_TIME__ !== "undefined" ? __BUILD_TIME__ : "dev";

export const getCacheBustedUrl = (href = window.location.href) => {
  const url = new URL(href);
  const search = url.search.slice(1).split("&").filter((part) => part && part.split("=")[0] !== UPDATE_QUERY_PARAM).join("&");
  return `${url.origin}${url.pathname}?${search ? search + "&" : ""}${UPDATE_QUERY_PARAM}=${Date.now()}${url.hash}`;
};

/** Removes the technical `_v` param after a forced reload, keeping everything else. */
export const stripCacheBustParam = () => {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(UPDATE_QUERY_PARAM)) return;
    const search = url.search.slice(1).split("&").filter((part) => part.split("=")[0] !== UPDATE_QUERY_PARAM).join("&");
    window.history.replaceState(window.history.state, "", url.pathname + (search ? "?" + search : "") + url.hash);
  } catch {
    /* noop */
  }
};

/**
 * Service workers must never run in Lovable preview, iframes or dev:
 * they would keep serving stale builds while editing.
 */
export const isServiceWorkerAllowed = () => {
  if (!import.meta.env.PROD) return false;
  try {
    if (window.self !== window.top) return false;
  } catch {
    return false;
  }
  const h = window.location.hostname;
  if (h.startsWith("id-preview--") || h.startsWith("preview--")) return false;
  const blocked = ["lovableproject.com", "lovableproject-dev.com", "beta.lovable.dev"];
  if (blocked.some((d) => h === d || h.endsWith(`.${d}`))) return false;
  if (new URLSearchParams(window.location.search).get("sw") === "off") return false;
  return true;
};

export const clearBrowserCaches = async () => {
  if (!("caches" in window)) return;
  const keys = await caches.keys();
  const scope = `${window.location.origin}/`;
  await Promise.all(keys.filter((key) => /(^|-)precache-v\d+-|(^|-)runtime-|(^|-)googleAnalytics-/.test(key) && key.endsWith(scope)).map((key) => caches.delete(key)));
};

export const unregisterServiceWorkers = async () => {
  if (!("serviceWorker" in navigator)) return;
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.filter((registration) => {
    const worker = registration.active ?? registration.waiting ?? registration.installing;
    if (!worker) return false;
    const url = new URL(worker.scriptURL);
    return url.origin === window.location.origin && url.pathname === "/sw.js";
  }).map((registration) => registration.unregister().catch(() => false)));
};

/**
 * Returns the build id currently deployed on the server, or null if it
 * cannot be determined (offline, server error).
 * Primary source: /app-version.json (emitted on every build, never precached).
 */
export const fetchDeployedBuildId = async (): Promise<string | null> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`/app-version.json?t=${Date.now()}`, {
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") || "";
    if (!type.includes("json")) return null; // SPA fallback HTML → file missing
    const data = await res.json();
    return typeof data?.buildTime === "string" ? data.buildTime : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
};

/** Clears caches + service workers and performs a real navigation to the current URL. */
export const forceAppHardReload = async (delayMs = 150) => {
  try {
    await clearBrowserCaches();
  } catch (error) {
    console.warn("Cache cleanup failed", error);
  }

  try {
    await unregisterServiceWorkers();
  } catch (error) {
    console.warn("Service worker unregister failed", error);
  }

  await new Promise((resolve) => setTimeout(resolve, delayMs));
  window.location.replace(getCacheBustedUrl());
};

/* ─── Reload-loop guard ─── */
const ATTEMPT_KEY = "app:update-attempt";
export const MAX_AUTO_ATTEMPTS = 2;

type Attempt = { target: string; count: number };

export const readAttempt = (): Attempt | null => {
  try {
    const raw = sessionStorage.getItem(ATTEMPT_KEY);
    return raw ? (JSON.parse(raw) as Attempt) : null;
  } catch {
    return null;
  }
};

export const recordAttempt = (target: string): number => {
  const prev = readAttempt();
  const count = prev?.target === target ? prev.count + 1 : 1;
  try {
    sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify({ target, count }));
  } catch {
    /* noop */
  }
  return count;
};

export const clearAttempts = () => {
  try {
    sessionStorage.removeItem(ATTEMPT_KEY);
  } catch {
    /* noop */
  }
};

/** Decides what to do for a detected server build id. Pure, for tests. */
export const decideUpdateAction = (
  clientId: string,
  serverId: string | null,
  attempt: Attempt | null,
  maxAttempts = MAX_AUTO_ATTEMPTS,
): "none" | "auto-reload" | "blocking" => {
  if (!serverId || serverId === clientId) return "none";
  const done = attempt?.target === serverId ? attempt.count : 0;
  return done >= maxAttempts ? "blocking" : "auto-reload";
};

/**
 * A background check (focus/interval) must never wipe a form the visitor
 * already started on an event landing: defer to a voluntary update instead.
 */
export const shouldDeferUpdate = (pathname: string, formDirty: boolean, isEntryCheck: boolean) =>
  !isEntryCheck && formDirty && isEventLandingPath(pathname);

/** NotFound recovery for public RSVP links: one cache-bypassing reload per path. */
export const RSVP_NOTFOUND_KEY = "app:rsvp-404-recovery";
export const shouldRecoverRsvpNotFound = (pathname: string, alreadyTried: string | null) =>
  (isRsvpLinkPath(pathname) || isRsvpEventEntryPath(pathname)) && alreadyTried !== pathname;
