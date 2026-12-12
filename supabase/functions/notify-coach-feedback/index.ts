import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendRegisteredTemplate } from "../_shared/send-managed-email.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const tipoLabel: Record<string, string> = {
  tecnica: "Técnica",
  rendimiento: "Rendimiento",
  actitud: "Actitud",
  recomendacion: "Recomendación",
  general: "General",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const { feedback_id } = await req.json();
    if (!feedback_id) {
      return new Response(JSON.stringify({ error: "feedback_id requerido" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: fb, error } = await supabase
      .from("feedback_coach")
      .select("id, alumno_id, coach_id, coach_id_secundario, tipo, comentario, fecha, origen")
      .eq("id", feedback_id)
      .single();
    if (error || !fb) {
      return new Response(JSON.stringify({ error: "feedback no encontrado" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: alumno } = await supabase
      .from("alumnos").select("nombre, email").eq("id", fb.alumno_id).single();
    if (!alumno?.email) {
      return new Response(JSON.stringify({ ok: true, skipped: "no_email" }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const [{ data: c1 }, { data: c2 }] = await Promise.all([
      supabase.from("coaches").select("nombre").eq("id", fb.coach_id).maybeSingle(),
      fb.coach_id_secundario
        ? supabase.from("coaches").select("nombre").eq("id", fb.coach_id_secundario).maybeSingle()
        : Promise.resolve({ data: null } as any),
    ]);

    const coachName = [c1?.nombre, c2?.nombre].filter(Boolean).join(" y ") || "Tu entrenador";
    const firstName = (alumno.nombre || "").split(" ")[0] || "Hola";
    const tipoTxt = tipoLabel[fb.tipo || "general"] || "General";

    const fullComentario = fb.comentario || "";
    const [generalRaw, detalleRaw = ""] = fullComentario.split("---DETALLE---");
    const detailCount = detalleRaw
      .split("\n")
      .map((l: string) => l.trim())
      .filter((l: string) => l.startsWith("•")).length;

    const sendResult = await sendRegisteredTemplate("coach-feedback", alumno.email, {
      templateData: {
        firstName,
        coachName,
        tipoLabel: tipoTxt,
        generalNote: generalRaw.trim(),
        detailCount,
        appUrl: "https://reybaud-app.com/",
      },
      idempotencyKey: `coach-feedback-${fb.id}`,
      supabase,
    });

    if (!sendResult.sent && sendResult.reason === "failed") {
      console.error("coach-feedback send error", sendResult.error);
      return new Response(JSON.stringify({ error: "send_failed", detail: sendResult.error }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (sendResult.sent) {
      const { error: receiptError } = await supabase
        .from("coach_feedback_delivery")
        .upsert({
          feedback_id: fb.id,
          alumno_id: fb.alumno_id,
          email_message_id: sendResult.messageId,
        }, { onConflict: "feedback_id", ignoreDuplicates: true });
      if (receiptError) {
        console.error("coach-feedback receipt error", receiptError);
        return new Response(JSON.stringify({ error: "receipt_failed", sent: true }), {
          status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    return new Response(JSON.stringify({ ok: true, sent: sendResult.sent }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e: any) {
    console.error("notify-coach-feedback error", e);
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
