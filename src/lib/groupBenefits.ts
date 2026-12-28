export interface GroupRules {
  status: "borrador" | "activo";
  valid_from: string;
  valid_until: string;
  paid_per_block: number;
  spots_per_block: number;
  staff_reserved: number;
  granted: number;
  draw_open: boolean;
  conditions: string;
  version: number;
}
export type GroupStatus = "pendiente" | "validada" | "rechazada" | "sorteo";
export interface GroupEntry {
  id: string;
  nombre: string;
  apellido: string;
  email: string | null;
  status: GroupStatus;
  distance: string | null;
  reference: string | null;
  created_at: string;
  version: number;
}
export interface GroupAdminData {
  event_title: string;
  event_date: string | null;
  rules: GroupRules | null;
  entries: GroupEntry[];
}
export interface GroupBenefit extends GroupRules {
  event_id: string;
  reported: number;
  validated: number;
  my_status: GroupStatus | null;
  my_distance: string | null;
  my_reference: string | null;
  can_participate: boolean;
}

export function groupProgress(r: GroupRules, validated: number) {
  const block = r.paid_per_block;
  const earned = Math.floor(validated / block) * r.spots_per_block;
  const pending = Math.max(0, earned - r.granted);
  const staff = Math.min(r.granted, r.staff_reserved);
  const draw = r.granted - staff;
  const remainder = validated % block;
  return { earned, pending, staff, draw, remainder, missing: block - remainder };
}
export type GroupAction =
  | { action: "report"; distance?: string; reference?: string }
  | { action: "withdraw" | "draw" | "leave_draw" };
export type GroupAdminAction =
  | { action: "save"; rules: GroupRules }
  | { action: "review"; id: string; version: number; status: "validada" | "rechazada" | "pendiente" };
