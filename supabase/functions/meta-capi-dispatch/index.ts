// Salida de servidor hacia la API de conversiones de Meta. DESACTIVADA por defecto:
// sin META_CAPI_ENABLED="true", identificador de píxel y credencial no lee ni envía nada.
// Solo la invoca el propio backend (clave de servicio); nunca el navegador.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { buildCapiEvent, capiGate, type AdConversionRow } from "../_shared/trip-ad-measurement.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!serviceKey || req.headers.get("Authorization") !== `Bearer ${serviceKey}`) return json({ error: "No autorizado" }, 401);

  const pixelId = Deno.env.get("META_PIXEL_ID");
  const token = Deno.env.get("META_CAPI_ACCESS_TOKEN");
  const gate = capiGate({ enabled: Deno.env.get("META_CAPI_ENABLED"), pixelId, token });
  if (!gate.open) return json({ sent: 0, enabled: false, reason: gate.reason });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
  const testCode = Deno.env.get("META_CAPI_TEST_EVENT_CODE");
  const { data: rows, error } = await db.from("trip_ad_conversions")
    .select("id,event_name,meta_event_id,event_id,modality,value,currency,consent,attribution,occurred_at,public_url,capi_attempts")
    .eq("capi_status", "retenido").eq("consent", "granted").lt("capi_attempts", 5).order("occurred_at").limit(25);
  if (error) return json({ error: "No se pudo leer el registro interno" }, 500);

  let sent = 0, skipped = 0, failed = 0;
  for (const row of rows ?? []) {
    // El consentimiento se vuelve a leer justo antes de cada envío o reintento.
    const { data: fresh } = await db.from("trip_ad_conversions").select("consent,capi_status").eq("id", row.id).maybeSingle();
    const event = fresh?.consent === "granted" && fresh.capi_status === "retenido" ? buildCapiEvent(row as unknown as AdConversionRow) : null;
    if (!event) { await db.from("trip_ad_conversions").update({ capi_status: "omitido" }).eq("id", row.id).eq("capi_status", "retenido"); skipped++; continue; }
    try {
      const res = await fetch(`https://graph.facebook.com/v21.0/${pixelId}/events`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: [event], access_token: token, ...(testCode ? { test_event_code: testCode } : {}) }),
      });
      if (!res.ok) throw new Error(`Meta ${res.status}`);
      await res.text();
      await db.from("trip_ad_conversions").update({ capi_status: "enviado", capi_sent_at: new Date().toISOString(), capi_attempts: row.capi_attempts + 1, capi_last_error: null }).eq("id", row.id);
      sent++;
    } catch (e) {
      await db.from("trip_ad_conversions").update({ capi_attempts: row.capi_attempts + 1, capi_last_error: (e as Error).message.slice(0, 200), ...(row.capi_attempts + 1 >= 5 ? { capi_status: "error" } : {}) }).eq("id", row.id);
      failed++;
    }
  }
  return json({ enabled: true, sent, skipped, failed });
});
