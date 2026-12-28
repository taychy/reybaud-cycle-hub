import { sanLuisCamps, sanLuisPackages } from "./sanLuisPreRegistration";

// Only while the old, undated 22-place server is answering. Withhold one double
// place for the pending party. Never create a sellable place on the client.
// The dated RPC includes protected_count even on release (0), replacing this guard.
export function onlineInventory(eventId: string, packageId: string, input: unknown): unknown {
  const row = input as Record<string, unknown> | null;
  if (!row || row.ok !== true || 'protected_count' in row || row.total_capacity !== 22 ||
      !Number.isSafeInteger(row.remaining) || Number(row.remaining) < 1) return input;
  const key = eventId === sanLuisCamps.full.id ? 'full' : eventId === sanLuisCamps.mini.id ? 'mini' : null;
  if (!key || !sanLuisPackages[key].some(p => p.id === packageId && p.occupancy === 2)) return input;
  return { ...row, remaining: Number(row.remaining) - 1 };
}
