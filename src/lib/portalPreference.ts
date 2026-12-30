import { supabase } from "@/integrations/supabase/client";

export type Portal = "admin" | "coach" | "deposito" | "alumno";

const REMEMBER_KEY = "reybaud:portalRemembered";

export const PORTAL_PATHS: Record<Portal, string> = {
  admin: "/admin",
  coach: "/coach",
  deposito: "/deposito",
  alumno: "/alumno",
};

export const PORTAL_LABELS: Record<Portal, string> = {
  admin: "Admin",
  coach: "Staff",
  deposito: "Depósito",
  alumno: "Alumno",
};

export function getRememberedPortal(): Portal | null {
  try {
    const v = localStorage.getItem(REMEMBER_KEY);
    if (v && ["admin", "coach", "deposito", "alumno"].includes(v)) return v as Portal;
    return null;
  } catch {
    return null;
  }
}

export function setRememberedPortal(portal: Portal | null) {
  try {
    if (portal) localStorage.setItem(REMEMBER_KEY, portal);
    else localStorage.removeItem(REMEMBER_KEY);
  } catch {}
}

// Resolve the signed-in identity, including additional emails and merged records.
export async function getPortalAccess(userId: string) {
  const [admin, coach, deposito, student] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "coach" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "deposito" }),
    supabase.rpc("current_alumno_id"),
  ]);
  const portals: Portal[] = [];
  if (admin.data) portals.push("admin");
  if (coach.data) portals.push("coach");
  if (deposito.data) portals.push("deposito");
  if (student.data) portals.push("alumno");
  return {
    portals, alumnoId: student.data,
    error: student.error || admin.error || coach.error || deposito.error,
  };
}

export async function getAvailablePortals(userId: string): Promise<Portal[]> {
  return (await getPortalAccess(userId)).portals;
}
