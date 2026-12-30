import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { getPortalAccess, getRememberedPortal, PORTAL_PATHS } from "./portalPreference";
import { getSafeReturnTo } from "./pendingOtp";
import { reschedulingLoginReturn } from "./reschedulingLoginReturn";

export type Student = { id: string; estado: string; grupo: string };
export type Account = {
  user: User;
  student: Student | null;
  target: string | null;
  complete: boolean;
  link: boolean;
};
type Entry = { to: string } | { account: Account } | { error: string };

// The profile is for presentation only. Never use user-editable metadata to grant access.
export function profileName(user: User) {
  const meta = user.user_metadata ?? {};
  const field = (s: unknown) => typeof s === "string" ? s.trim() : "";
  const [first, ...rest] = (field(meta.full_name) || field(meta.name)).split(/\s+/);
  return {
    nombre: field(meta.reybaud_profile?.nombre) || field(meta.given_name) || first,
    apellido: field(meta.reybaud_profile?.apellido) || field(meta.family_name) || rest.join(" "),
  };
}

export function publicDestination(value?: string | null) {
  const safe = getSafeReturnTo(value);
  if (!safe) return null;
  const path = new URL(safe, "https://reybaud-app.com").pathname;
  // These destinations perform their own ownership/access checks.
  return /^\/(?:mis-reservas|mi-reserva|eventos|reservar|tienda|preventa|asesoria|viaje|ingreso|conecta|reprogramacion|interes|jornada|san-luis-2027)(?:\/|$)/.test(path) ? safe : null;
}

export const loginFor = (target?: string | null) => {
  const safe = getSafeReturnTo(target);
  return safe ? "/?returnTo=" + encodeURIComponent(safe) : "/";
};

export async function resolveEntry(user: User, returnTo: string | null, link = false): Promise<Entry> {
  const safe = getSafeReturnTo(returnTo);
  const target = publicDestination(safe);
  const path = safe?.split(/[?#]/)[0];
  const survey = reschedulingLoginReturn(safe);
  if (survey || path === "/viaje/encuesta-gastronomica") return { to: safe! };
  const { portals, alumnoId, error } = await getPortalAccess(user.id);
  if (error) throw error;
  const staff = portals.filter(p => p !== "alumno");
  const remember = getRememberedPortal();
  const portalHome = remember && portals.includes(remember) ? PORTAL_PATHS[remember] : "/portal";
  if (staff.length && !alumnoId) {
    return { to: target || (staff.length === 1 ? PORTAL_PATHS[staff[0]] : portalHome) };
  }
  let student: Student | null = null;
  if (alumnoId) {
    const { data, error: readError } = await supabase.from("alumnos")
      .select("id, estado, grupo").eq("id", alumnoId).maybeSingle();
    if (readError) throw readError;
    if (!data || data.estado === "bloqueado" || data.estado === "fusionada") {
      if (staff.length) return { to: PORTAL_PATHS[staff[0]] };
      return { error: "Tu acceso de alumno no está habilitado. Consultá con Administración." };
    }
    student = data;
    const enabled = data.estado === "vacaciones" || (data.estado === "activo" && !!data.grupo && data.grupo !== "Sin grupo");
    if (target && (!link || enabled || !path?.startsWith("/eventos/"))) return { to: target };
    if (staff.length && !safe) return { to: portalHome };
    if (enabled) {
      // Keep the existing verified identity binding. It never replaces another owner.
      const alias = await supabase.rpc("register_current_auth_alias");
      if (alias.error || alias.data !== alumnoId) throw new Error("No se pudo validar la ficha.");
      return { to: safe || "/alumno" };
    }
  }
  const name = profileName(user);
  const complete = !!student || !!(user.user_metadata?.reybaud_profile?.completed && name.nombre && name.apellido);
  if (complete && target && !link) return { to: target };
  return { account: { user, student, complete, target, link: !student && link } };
}
