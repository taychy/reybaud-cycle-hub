// GPT administrative gateway - deliberately deterministic; no LLM, SQL text or service-role client.
// Requires an individual Supabase access token and NATALIA_EXECUTION_SIGNING_KEY.
// IMPORTANT: Not an OAuth/MCP endpoint. Expose to ChatGPT only through an OAuth-capable broker.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const FULL_EVENT = "408a8eb8-fb62-4a50-ad6d-040bd5716797";
const MINI_EVENT = "5380df24-6bbf-4d25-81cd-a1ab2b41bd94";
const enc = new TextEncoder();
const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const response = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const fail = (code: string, message: string, status = 422) => response(status, { status: "rechazada", code, message });
const b64 = (data: Uint8Array) => btoa(String.fromCharCode(...data)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const unb64 = (data: string) => Uint8Array.from(atob(data.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
async function signer() {
  const secret = Deno.env.get("NATALIA_EXECUTION_SIGNING_KEY");
  if (!secret || secret.length < 32) throw new Error("Signing key not configured");
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function seal(v: Record<string, unknown>) {
  const body = b64(enc.encode(JSON.stringify(v)));
  const signature = await crypto.subtle.sign("HMAC", await signer(), enc.encode(body));
  return body + "." + b64(new Uint8Array(signature));
}
async function open(token: string): Promise<Record<string, unknown> | null> {
  const parts = token.split(".");
  if (parts.length !== 2 || parts.some(x => !/^[A-Za-z0-9_-]+$/.test(x))) return null;
  const valid = await crypto.subtle.verify("HMAC", await signer(), unb64(parts[1]), enc.encode(parts[0]));
  if (!valid) return null;
  const obj = JSON.parse(new TextDecoder().decode(unb64(parts[0])));
  return obj && typeof obj === "object" && typeof obj.exp === "number" && obj.exp > Date.now() ? obj : null;
}
async function main(req: Request): Promise<Response> {
  if (req.method !== "POST") return fail("METHOD", "Solo se admite POST.", 405);
  if ((Number(req.headers.get("content-length")) || 0) > 8192) return fail("SIZE", "Solicitud demasiado grande.", 413);
  const bearer = req.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!bearer) return fail("AUTH", "Falta la sesión individual.", 401);
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !anon) return fail("CONFIG", "Supabase no configurado.", 503);
  const db = createClient(url, anon, { global: { headers: { Authorization: "Bearer " + bearer } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: identity, error: authErr } = await db.auth.getUser(bearer);
  const uid = identity.user?.id;
  if (authErr || !uid) return fail("AUTH", "Sesión inválida o vencida.", 401);
  const { data: allowed, error: roleErr } = await db.rpc("has_role", { _user_id: uid, _role: "admin" });
  const { data: superAdmin } = await db.rpc("is_super_admin", { _user_id: uid });
  if (roleErr || (!allowed && !superAdmin)) return fail("ROLE", "La cuenta no tiene permisos administrativos.", 403);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail("JSON", "Solicitud inválida."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("JSON", "Se requiere un objeto.");
  if (body.action !== "preview_add_bike_transfer" && body.action !== "confirm_add_bike_transfer") {
    return fail("TOOL", "Herramienta no autorizada; no se aceptan operaciones arbitrarias.");
  }
  const eventId = body.modalidad === "mini" ? MINI_EVENT : body.modalidad === "full" ? FULL_EVENT : null;
  if (!eventId) return fail("EVENT", "Indicar modalidad full o mini.");
  const person = typeof body.participante === "string" ? normalize(body.participante) : "";
  if (person.length < 5 || person.length > 120) return fail("PERSON", "Indicar el nombre completo del participante.");
  const { data: listing, error: listingError } = await db.rpc("admin_list_trip_camp_extras", { p_event_id: eventId });
  if (listingError || !listing || !Array.isArray(listing.participants)) return fail("LOOKUP", "No se pudo verificar el camp y sus participantes.");
  const matches = listing.participants.filter((p: { nombre: string }) => normalize(p.nombre) === person);
  if (matches.length !== 1) return fail("AMBIGUOUS_PERSON", matches.length === 0 ? "No se encontró una reserva con ese nombre exacto." : "Hay reservas ambiguas: resolver manualmente.");
  const participant = matches[0];
  if (!participant.activa || !listing.financial_enabled) return fail("NOT_ELIGIBLE", "Reserva inactiva o cargos financieros deshabilitados.");
  const reservationId: string = participant.reservation_id;
  const { data: prep, error: prepError } = await db.rpc("get_my_trip_camp_prep", { p_reservation_id: reservationId });
  const { data: summary, error: summaryError } = await db.rpc("admin_get_trip_extras_summary", { p_reservation_id: reservationId });
  if (prepError || summaryError || !prep || !summary || !Array.isArray(prep.extras)) return fail("READ", "No se pudo verificar el precio y el saldo.");
  const bikeExtras = prep.extras.filter((e: { nombre: string; kind: string }) => e.kind === "transporte" && /bicicleta|\bbici\b/.test(normalize(e.nombre)) && /traslado|transporte/.test(normalize(e.nombre)));
  if (bikeExtras.length !== 1) return fail("AMBIGUOUS_EXTRA", "El extra de traslado de bicicleta no es único o no está configurado.");
  const extra = bikeExtras[0];
  const existing = (prep.requests || []).filter((r: { addon_id: string; status: string }) => r.addon_id === extra.id && ["solicitada", "confirmada", "cargada"].includes(r.status));
  if (existing.length) return fail("DUPLICATE", "El participante ya tiene un pedido abierto o cargado de ese traslado.");
  if (extra.state !== "disponible" || typeof extra.precio !== "number" || extra.precio <= 0 || extra.max < 1) return fail("UNAVAILABLE", "El traslado no está disponible con precio válido.");
  const quote = { uid, eventId, reservationId, addonId: extra.id, price: extra.precio, currency: extra.currency, total: summary.base, extras: summary.extras_total, pending: summary.installments_balance, exp: Date.now() + 5 * 60_000 };
  const preview = {
    status: "pendiente_confirmacion", participante: participant.nombre, modalidad: body.modalidad,
    reserva: reservationId, paquete: participant.paquete, extra: extra.nombre, cantidad: 1,
    precio_unitario: extra.precio, moneda: extra.currency,
    saldo_extras_anterior: summary.extras_balance, cuotas_pendientes_sin_cambios: summary.installments_balance,
    advertencia: "Se incrementa el total y saldo; las cuotas existentes NO se redistribuyen. No se registra ningún pago.",
  };
  if (body.action === "preview_add_bike_transfer") return response(200, { ...preview, preview_token: await seal(quote) });
  if (body.confirmacion_explicita !== true || body.consentimiento_participante !== true) return fail("CONFIRMATION", "Se requiere confirmación explícita y declaración de consentimiento del participante.");
  if (typeof body.preview_token !== "string") return fail("TOKEN", "Falta la simulación firmada.");
  const original = await open(body.preview_token);
  if (!original || original.uid !== uid || original.eventId !== eventId || original.reservationId !== reservationId ||
      original.addonId !== extra.id || original.price !== extra.precio || original.currency !== extra.currency ||
      original.total !== summary.base || original.extras !== summary.extras_total || original.pending !== summary.installments_balance) {
    return fail("STALE", "La simulación venció o cambió el precio, la reserva o el saldo. Volvé a simular.");
  }
  const { data: committed, error: writeError } = await db.rpc("admin_add_trip_camp_extra", {
    p_reservation_id: reservationId, p_addon_id: extra.id, p_cantidad: 1,
    p_expected_price: extra.precio, p_service_date: null, p_consent: true,
    p_note: "Ejecutado desde GPT-Reybaud con confirmación explícita; origen: Natalia Ejecución App",
  });
  if (writeError) return fail("WRITE", "Servidor rechazó la operación: " + writeError.message);
  // Verify from a fresh read, not merely the mutation acknowledgment.
  const { data: verified, error: verifyErr } = await db.rpc("get_my_trip_camp_prep", { p_reservation_id: reservationId });
  const found = !verifyErr && verified?.requests?.some((r: { addon_id: string; status: string }) => r.addon_id === extra.id && r.status === "cargada");
  if (!found) return response(502, { status: "error_verificacion", message: "La escritura devolvió respuesta pero no se pudo confirmar el extra. Revisar antes de reintentar." });
  return response(200, { status: "ejecutada_verificada", participante: participant.nombre, reserva: reservationId, extra: extra.nombre, moneda: extra.currency, total_nuevo: committed?.total, saldo_nuevo: committed?.balance, pagos_conservados: committed?.paid, cuotas_originales_conservadas: true });
}
serve(async (req) => {
  try { return await main(req); }
  catch (err) {
    console.error("natalia-gpt-execution", err instanceof Error ? err.name : "unknown");
    return fail("SERVER", "Error interno. No se confirmó la operación.", 500);
  }
});
