// Salida de servidor hacia la API de conversiones de Meta. DESACTIVADA por defecto: sin META_CAPI_ENABLED="true",
// credencial y fecha de encendido (META_CAPI_START_AT) no lee ni envía nada. Solo la invoca el backend
// (clave de servicio o tarea programada con x-cron-secret); nunca el navegador.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { capiGate, capiReceived, CAPI_TRIPS, META_PIXEL_ID } from "../_shared/trip-ad-measurement.ts";
import { dispatchCapi, MAX_ATTEMPTS, type CapiQueue, type CapiSend, type QueueRow } from "./dispatch.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const COLS = "id,event_name,meta_event_id,event_id,modality,value,currency,consent,attribution,occurred_at,public_url,capi_attempts";
const STALE_MS = 10 * 60_000;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const cronSecret = Deno.env.get("META_CAPI_CRON_SECRET") ?? "";
  const byService = serviceKey && req.headers.get("Authorization") === `Bearer ${serviceKey}`;
  const byCron = cronSecret.length >= 32 && req.headers.get("x-cron-secret") === cronSecret;
  if (!byService && !byCron) return json({ error: "No autorizado" }, 401);

  const token = Deno.env.get("META_CAPI_ACCESS_TOKEN");
  const gate = capiGate({
    enabled: Deno.env.get("META_CAPI_ENABLED"), pixelId: Deno.env.get("META_PIXEL_ID") ?? META_PIXEL_ID, token,
    startAt: Deno.env.get("META_CAPI_START_AT"), apiVersion: Deno.env.get("META_GRAPH_API_VERSION"),
  });
  if (!gate.open) return json({ sent: 0, enabled: false, reason: gate.reason });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
  const t = () => db.from("trip_ad_conversions");
  const queue: CapiQueue = {
    async candidates(since, limit) {
      const stale = new Date(Date.now() - STALE_MS).toISOString();
      const { data, error } = await t().select(COLS).eq("capi_status", "retenido").eq("consent", "granted")
        .in("event_id", Object.keys(CAPI_TRIPS)).gte("occurred_at", since).lt("capi_attempts", MAX_ATTEMPTS)
        .or(`capi_claimed_at.is.null,capi_claimed_at.lt.${stale}`).order("occurred_at").limit(limit);
      if (error) throw new Error("cola");
      return (data ?? []) as unknown as QueueRow[];
    },
    async claim(row) {
      const stale = new Date(Date.now() - STALE_MS).toISOString();
      const { data, error } = await t().update({ capi_claimed_at: new Date().toISOString(), capi_attempts: row.capi_attempts + 1 })
        .eq("id", row.id).eq("capi_status", "retenido").eq("consent", "granted").eq("capi_attempts", row.capi_attempts)
        .or(`capi_claimed_at.is.null,capi_claimed_at.lt.${stale}`).select(COLS).maybeSingle();
      if (error) throw new Error("toma");
      return (data as unknown as QueueRow | null) ?? null;
    },
    async stillGranted(id) {
      const { data, error } = await db.rpc("trip_ad_ready_for_delivery", { p_id: id });
      if (error || typeof data !== "boolean") throw new Error("verificacion");
      return data;
    },
    async sent(id) { await t().update({ capi_status: "enviado", capi_sent_at: new Date().toISOString(), capi_claimed_at: null, capi_last_error: null }).eq("id", id); },
    async skipped(id) { await t().update({ capi_status: "omitido", capi_claimed_at: null }).eq("id", id).eq("capi_status", "retenido"); },
    async failed(id, attempts, code) {
      await t().update({ capi_claimed_at: null, capi_last_error: code, ...(attempts >= MAX_ATTEMPTS ? { capi_status: "error" } : {}) }).eq("id", id).eq("capi_status", "retenido");
    },
  };
  // La credencial viaja en el cuerpo (nunca en la dirección) y de la respuesta solo se conserva un código.
  const send: CapiSend = async (event, testCode) => {
    const res = await fetch(`https://graph.facebook.com/${gate.version}/${META_PIXEL_ID}/events`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ data: [event], access_token: token, ...(testCode ? { test_event_code: testCode } : {}) }),
    });
    const body = await res.json().catch(() => null) as { error?: { code?: unknown } } | null;
    if (res.ok && capiReceived(body)) return { received: true, code: "ok" };
    const metaCode = Number.isInteger(body?.error?.code) ? `_${body!.error!.code}` : "";
    return { received: false, code: `meta_${res.status}${metaCode}`, fatal: res.status === 401 || res.status === 403 || metaCode === "_190" };
  };

  try {
    const result = await dispatchCapi({ queue, send, startAt: gate.startAt, testCode: Deno.env.get("META_CAPI_TEST_EVENT_CODE") });
    return json({ enabled: true, ...result });
  } catch {
    return json({ enabled: true, error: "No se pudo leer el registro interno" }, 500);
  }
});
