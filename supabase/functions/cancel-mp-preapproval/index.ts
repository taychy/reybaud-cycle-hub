import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCuentaMPTokenById, resolveCuentaMP } from "../_shared/resolve-cuenta-mp.ts";
import { cancelPreapprovalAtMp, cerrarIncidenciaMp, registrarIncidenciaMp } from "../_shared/baja-guard.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    // Authn: require JWT
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) {
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const jwt = authHeader.replace("Bearer ", "");
    const { data: claimsData, error: claimsErr } = await userClient.auth.getClaims(jwt);
    const uid = claimsData?.claims?.sub;
    if (claimsErr || !uid) {
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Contrato retrocompatible: aceptamos `suscripcion_id` (canónico) o
    // `preapproval_id` (usado por los orquestadores de baja).
    const body = await req.json().catch(() => ({} as Record<string, unknown>));
    const suscripcionIdIn = (body as { suscripcion_id?: string }).suscripcion_id;
    const preapprovalIdIn = (body as { preapproval_id?: string }).preapproval_id;

    if (!suscripcionIdIn && !preapprovalIdIn) {
      return new Response(
        JSON.stringify({ error: "Falta suscripcion_id o preapproval_id" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(
      supabaseUrl,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Resolver la suscripción destino de forma segura
    let suscripcion_id = suscripcionIdIn as string | undefined;
    if (!suscripcion_id) {
      const { data: byPreapproval, error: preErr } = await supabaseAdmin
        .from("suscripciones")
        .select("id")
        .eq("mp_preapproval_id", preapprovalIdIn)
        .order("created_at", { ascending: false })
        .limit(1);
      if (preErr || !byPreapproval || byPreapproval.length === 0) {
        return new Response(
          JSON.stringify({ error: "Suscripción no encontrada para ese preapproval_id" }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      suscripcion_id = byPreapproval[0].id as string;
    }

    // Authz: caller must own the subscription (via alumnos.user_id) or be admin
    const { data: isAdmin } = await supabaseAdmin.rpc("has_role", { _user_id: uid, _role: "admin" });
    if (!isAdmin) {
      const { data: subOwner } = await supabaseAdmin
        .from("suscripciones")
        .select("alumno_id, alumnos:alumno_id(user_id)")
        .eq("id", suscripcion_id)
        .maybeSingle();
      const ownerUserId = (subOwner as any)?.alumnos?.user_id;
      if (!ownerUserId || ownerUserId !== uid) {
        return new Response(
          JSON.stringify({ error: "Forbidden" }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    const { data: sub, error: subErr } = await supabaseAdmin
      .from("suscripciones")
      .select("id, alumno_id, mp_preapproval_id, mp_preapproval_status, auto_cobro_activo, cuenta_mp_id")
      .eq("id", suscripcion_id)
      .single();


    if (subErr || !sub) {
      return new Response(
        JSON.stringify({ error: "Suscripción no encontrada" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!sub.mp_preapproval_id) {
      // Nothing to cancel on MP side, just flip the flags
      await supabaseAdmin
        .from("suscripciones")
        .update({ auto_cobro_activo: false, auto_renovacion: false })
        .eq("id", suscripcion_id);

      return new Response(
        JSON.stringify({ ok: true, already_disabled: true }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Bloqueo local primero y siempre: pase lo que pase con Mercado Pago, la app no renueva ni cobra.
    // Vale para todos los períodos que comparten esa autorización.
    await supabaseAdmin
      .from("suscripciones")
      .update({ auto_cobro_activo: false, auto_renovacion: false })
      .eq("mp_preapproval_id", sub.mp_preapproval_id);

    // Ya confirmada antes: no se vuelve a llamar a Mercado Pago.
    if (sub.mp_preapproval_status === "cancelled") {
      await cerrarIncidenciaMp(supabaseAdmin, sub.mp_preapproval_id);
      return new Response(
        JSON.stringify({ ok: true, mp_confirmed: true, mp_status: "cancelled", already_cancelled: true }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Resolver token: primero el de la cuenta de la sub, luego routing, luego legacy
    let token = "";
    try {
      if (sub.cuenta_mp_id) token = await getCuentaMPTokenById(supabaseAdmin, sub.cuenta_mp_id);
      if (!token) token = (await resolveCuentaMP(supabaseAdmin, { unidad_negocio: "suscripcion_escuela" })).access_token;
    } catch (_) { token = ""; }

    const outcome = token
      ? await cancelPreapprovalAtMp(sub.mp_preapproval_id, token)
      : ({ confirmed: false, reason: "sin_credencial" } as const);
    console.log("[cancel-mp-preapproval]", { suscripcion_id, confirmed: outcome.confirmed, reason: outcome.confirmed ? null : outcome.reason });

    if (outcome.confirmed) {
      await supabaseAdmin.from("suscripciones").update({ mp_preapproval_status: "cancelled" }).eq("mp_preapproval_id", sub.mp_preapproval_id);
      await cerrarIncidenciaMp(supabaseAdmin, sub.mp_preapproval_id);
      return new Response(
        JSON.stringify({ ok: true, mp_confirmed: true, mp_status: "cancelled" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Sin confirmación de Mercado Pago: no se guarda "cancelled" ni se responde éxito.
    // Queda el bloqueo local y una tarea para administración (una sola por autorización).
    const incidencia = await registrarIncidenciaMp(supabaseAdmin, {
      preapprovalId: sub.mp_preapproval_id, suscripcionId: suscripcion_id, alumnoId: sub.alumno_id, motivo: outcome.reason,
    });
    return new Response(
      JSON.stringify({
        ok: false, mp_confirmed: false, local_blocked: true, incidencia,
        error: "Mercado Pago no confirmó la cancelación. La renovación quedó detenida en la app y administración lo va a revisar.",
      }),
      { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("cancel-mp-preapproval error:", err);
    return new Response(
      JSON.stringify({ error: "Error interno al cancelar renovación automática" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
