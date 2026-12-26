// Orquesta la confirmación de una baja de alumno:
//  1) Llama a RPC confirm_baja_alumno: con mensualidad ya abonada la baja queda programada para el día
//     siguiente al último cubierto (el alumno sigue activo); sin cobertura es inmediata.
//  2) Cancela los preapprovals MP devueltos por la RPC.
//  3) Si corresponde, avisa al alumno (sin anunciar como efectiva una baja programada, sin asegurar una
//     cancelación que Mercado Pago no confirmó y sin avisar nada si no se pudo leer el resultado).
//
// Requiere caller admin (la RPC ya valida).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendLegacyEmailPayload } from '../_shared/send-managed-email.ts';
import { buildBajaEmail } from './mail.ts';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface Body {
  solicitud_id: string;
  notas?: string;
  email_notificar?: boolean;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const body = (await req.json()) as Body;
    if (!body?.solicitud_id) return json({ error: "solicitud_id requerido" }, 400);

    const { data, error } = await supabase.rpc("confirm_baja_alumno", {
      p_solicitud_id: body.solicitud_id,
      p_notas: body.notas ?? null,
      p_email_notificar: body.email_notificar ?? true,
    });
    if (error) return json({ error: error.message }, 400);

    const row = Array.isArray(data) ? data[0] : data;
    const alumnoId: string = row?.alumno_id;
    const preapprovals: string[] = row?.mp_preapproval_ids || [];

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Resultado real de la aprobación. Si no se puede leer (dos intentos), no se afirma nada:
    // ni baja inmediata ni fechas. Con la base anterior a la migración el estado es siempre «confirmada».
    let estado: "programada" | "confirmada" | null = null;
    let programada: { hasta: string; desde: string } | null = null;
    for (const client of [supabase, admin]) {
      const { data: sol, error: solErr } = await client
        .from("bajas_solicitudes").select("*").eq("id", body.solicitud_id).maybeSingle();
      if (solErr || !sol) continue;
      if (sol.estado === "programada" && sol.efectiva_desde && sol.cobertura_hasta) {
        estado = "programada";
        programada = { hasta: sol.cobertura_hasta, desde: sol.efectiva_desde };
      } else if (sol.estado === "confirmada") {
        estado = "confirmada";
      }
      break;
    }

    const cancelled: string[] = [];
    const failed: { id: string; error: string }[] = [];

    // Cancelar autorizaciones en Mercado Pago: una llamada por autorización. Solo cuenta como cancelada si
    // Mercado Pago lo confirma; si no, la función deja el bloqueo local y una tarea para administración.
    for (const preapprovalId of [...new Set(preapprovals.filter(Boolean))]) {
      try {
        const res = await supabase.functions.invoke("cancel-mp-preapproval", {
          body: { preapproval_id: preapprovalId },
        });
        if (res.error || res.data?.ok !== true || res.data?.mp_confirmed === false) {
          failed.push({ id: preapprovalId, error: res.error?.message || "sin confirmación de Mercado Pago" });
        } else cancelled.push(preapprovalId);
      } catch (e) {
        failed.push({ id: preapprovalId, error: (e as Error).message });
      }
    }

    // Email opt-in (best-effort)
    let emailSolicitado = false;
    if (body.email_notificar !== false && estado !== null) {
      try {
        const { data: alumno } = await admin
          .from("alumnos")
          .select("email, nombre, apellido")
          .eq("id", alumnoId)
          .maybeSingle();
        if (alumno?.email) {
          const mail = buildBajaEmail({ nombre: alumno.nombre, programada, mpPendiente: failed.length > 0 });
          await sendLegacyEmailPayload({
              to: alumno.email,
              subject: mail.subject,
              html: mail.html,
              label: mail.label,
              idempotency_key: `baja-${body.solicitud_id}`,
            }, admin);
          emailSolicitado = true;
        }
      } catch (e) {
        console.warn("[process-baja-confirmacion] email warn:", (e as Error).message);
      }
    }

    return json({
      ok: true, alumno_id: alumnoId, mp_cancelled: cancelled, mp_failed: failed,
      estado: estado ?? "sin_confirmar", email_solicitado: emailSolicitado,
      cobertura_hasta: programada?.hasta ?? null, efectiva_desde: programada?.desde ?? null,
    });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});

function json(p: unknown, status = 200) {
  return new Response(JSON.stringify(p), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
