// Recordatorio mensual (día 25, 10:00 AR) para alumnos sobre cambios de plan, pausas y bajas.
// Disparado por pg_cron. La invocación manual ({ dry_run, test_email }) exige administración o clave de servicio.
//
// Mejoras aplicadas:
//  1. Filtra alumnos pausados / vacaciones / bloqueados / cancelados.
//  2. Excluye direcciones en `suppressed_emails`.
//  3. Loguea cada envío en `email_send_log` (status sent/failed/suppressed).
//  4. Calcula deadline (día 28) y etiqueta en timezone Argentina (America/Argentina/Buenos_Aires).
//  5. Throttle suave (~120/min) para no saturar Brevo.
//  6. dry_run no envía ni registra; test_email se registra con plantilla "-test".
//  7. Deuda: solo saldo canónico (RPC alumno_mensualidades_pendientes), nunca por estado de la suscripción.
//  8. Un envío por dirección y mes; fechas y textos en template.ts.
//  9. Con baja de la escuela ya aprobada (programada) no se envía; si esa lectura falla, tampoco.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const GATEWAY_URL = "https://connector-gateway.lovable.dev/brevo";
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
const BREVO_API_KEY = Deno.env.get("BREVO_API_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const APP_URL = (Deno.env.get("PUBLIC_APP_URL")?.replace(/\/+$/, "") || "https://reybaud-app.com");

import { buildReminderEmail, claimablePendientes, isScheduledWindow, reminderDates, testDebtFixture, type PendienteRow } from "./template.ts";
import { isActivoAdministrativo, isPlanEfectivamenteActivo } from "../_shared/student-audience.ts";
import { consumeCronTicket, CRON_TICKET_HEADER } from "./cron-ticket.ts";

async function sendOne(payload: any) {
  const resp = await fetch(`${GATEWAY_URL}/smtp/email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${LOVABLE_API_KEY}`,
      "X-Connection-Api-Key": BREVO_API_KEY!,
    },
    body: JSON.stringify(payload),
  });
  const text = await resp.text();
  let json: any = null; try { json = JSON.parse(text); } catch {}
  const messageId = json?.messageId || (Array.isArray(json?.messageIds) ? json.messageIds[0] : null) || null;
  return { ok: resp.ok && !!messageId, status: resp.status, body: json ?? text, messageId };
}

const sleep = (ms: number) => new Promise(res => setTimeout(res, ms));

/** Clave de servicio o sesión de administración verificada en el servidor. */
async function callerAuthorization(req: Request, admin: any): Promise<{ privileged: boolean }> {
  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return { privileged: false };
  if (token === SERVICE_ROLE) return { privileged: true };
  try {
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) return { privileged: false };
    const { data: isAdmin } = await admin.rpc("has_role", { _user_id: user.id, _role: "admin" });
    return { privileged: isAdmin === true };
  } catch (_) {
    return { privileged: false };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!LOVABLE_API_KEY || !BREVO_API_KEY) {
    return new Response(JSON.stringify({ error: "Missing LOVABLE_API_KEY or BREVO_API_KEY" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
  const json = (payload: unknown, status = 200) =>
    new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  let body: any = {};
  try { body = await req.json(); } catch {}
  const dryRun: boolean = !!body.dry_run;
  const testEmail: string | undefined = typeof body.test_email === "string" ? body.test_email.toLowerCase().trim() || undefined : undefined;
  const testHasDebt: boolean = !!body.test_has_debt;

  // Fecha límite y mes de aplicación: siempre calculados hoy en Buenos Aires.
  const now = new Date();

  // Autorización (servidor): simulación, prueba y cualquier disparo manual exigen clave de servicio o
  // una sesión de administración. Sin eso solo corre la tarea programada: día 25, 10 h de Buenos Aires,
  // sin parámetros de prueba y con el permiso de un solo uso que genera el propio cron. Una marca pública
  // y la hora no alcanzan: sin permiso, vencido, repetido o fuera de horario no se hace nada.
  const authz = await callerAuthorization(req, admin);
  if (!authz.privileged) {
    const manual = dryRun || !!testEmail || body.test_email != null || body.test_has_debt != null || body.test_has_plan != null;
    if (manual || body.source !== "cron" || !isScheduledWindow(now)) return json({ error: "forbidden" }, 403);
    if (!(await consumeCronTicket(admin, req.headers.get(CRON_TICKET_HEADER)))) return json({ error: "forbidden" }, 403);
  }
  const { deadlineText, nextMonth, runTag, monthStartISO } = reminderDates(now);

  // Sender
  const { data: cfg } = await admin.from("broadcast_sender_config").select("*").limit(1).maybeSingle();
  const senderEmail = cfg?.sender_email || "news@reybaud-app.com";
  const senderName = cfg?.sender_name || "Ciclismo Reybaud";

  // Recipients
  let recipients: { email: string; nombre: string; alumno_id?: string }[] = [];
  let alreadySent = 0;
  let excluidosBaja = 0;
  // Destinatarios elegibles antes del control de «ya enviado este mes» (solo para la simulación).
  let eligible: typeof recipients = [];
  if (testEmail) {
    recipients = [{ email: testEmail, nombre: "Alumno (prueba)" }];
  } else {
    // Mismo criterio que Resumen/Alumnos/Mailing: ficha activa, no fusionada y no cuenta de prueba.
    const { data, error } = await admin
      .from("alumnos")
      .select("id, email, nombre, estado, fusionada_en, es_staff, user_id")
      .eq("estado", "activo");
    if (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const seen = new Set<string>();
    recipients = (data || [])
      .filter((a: any) => isActivoAdministrativo(a))
      .filter((a: any) => a.email && /.+@.+\..+/.test(a.email))
      .map((a: any) => ({ email: a.email.toLowerCase().trim(), nombre: a.nombre || "Alumno", alumno_id: a.id }))
      .filter((r) => { if (seen.has(r.email)) return false; seen.add(r.email); return true; });

    // Filtrar suppressed. Si la lectura falla no se envía a nadie.
    if (recipients.length > 0) {
      const emails = recipients.map(r => r.email);
      const supp: any[] = [];
      for (let i = 0; i < emails.length; i += 100) {
        const { data: part, error: suppErr } = await admin
          .from("suppressed_emails")
          .select("email")
          .in("email", emails.slice(i, i + 100));
        if (suppErr) return json({ error: "No se pudieron leer las supresiones; no se envió nada." }, 500);
        supp.push(...(part || []));
      }
      const suppSet = new Set((supp || []).map((s: any) => s.email.toLowerCase()));
      if (suppSet.size > 0) {
        recipients = recipients.filter(r => !suppSet.has(r.email));
      }
    }

    // Baja de la escuela ya aprobada (sigue activo hasta el fin de su cobertura): no recibe el aviso de
    // renovación. Si la lectura falla no se envía a nadie.
    if (recipients.length > 0) {
      const { data: bajas, error: bajasErr } = await admin
        .from("bajas_solicitudes").select("alumno_id").eq("estado", "programada").limit(5000);
      if (bajasErr) return json({ error: "No se pudieron leer las bajas aprobadas; no se envió nada." }, 500);
      const conBaja = new Set((bajas || []).map((b: any) => b.alumno_id));
      excluidosBaja = recipients.filter(r => r.alumno_id && conBaja.has(r.alumno_id)).length;
      recipients = recipients.filter(r => !(r.alumno_id && conBaja.has(r.alumno_id)));
    }

    // Un solo envío por mes y por dirección: si ya salió este mes, no se repite.
    if (recipients.length > 0) {
      const { data: prev, error: prevErr } = await admin
        .from("email_send_log")
        .select("recipient_email")
        .eq("template_name", "monthly-plan-changes-reminder")
        .eq("status", "sent")
        .gte("created_at", `${monthStartISO}T03:00:00Z`)
        .limit(5000);
      if (prevErr) return json({ error: "No se pudieron leer los envíos previos; no se envió nada." }, 500);
      const done = new Set((prev || []).map((r: any) => String(r.recipient_email).toLowerCase()));
      alreadySent = recipients.filter(r => done.has(r.email)).length;
      eligible = recipients;
      recipients = recipients.filter(r => !done.has(r.email));
    }
  }

  // Estado real de cada destinatario, leído justo antes de su envío:
  //  - programa cerrado (cursada con fechas y cuotas propias): no recibe este aviso;
  //  - plan vigente: misma regla que la pantalla Alumnos;
  //  - pendientes: saldo canónico (alumno_mensualidades_pendientes). Si la consulta falla, no se reclama nada.
  async function recipientState(alumnoId: string) {
    const { data: subs, error: subsErr } = await admin
      .from("suscripciones")
      .select("estado, fecha_fin, cancelada_at, cancelada_motivo, mp_status, origen_registro, planes(es_programa_cerrado)")
      .eq("alumno_id", alumnoId)
      .in("estado", ["activa", "pendiente", "vencida", "pendiente_verificacion", "pausa"]);
    if (subsErr) return { error: true as const, programa: false, hasPlan: false, pendientes: [] as PendienteRow[] };
    // Revalidación: una baja aprobada entre el armado de la lista y este envío también lo excluye; sin lectura, no se envía.
    const { data: baja, error: bajaErr } = await admin
      .from("bajas_solicitudes").select("id").eq("alumno_id", alumnoId).eq("estado", "programada").limit(1);
    if (bajaErr || (baja || []).length > 0) return { error: true as const, programa: false, hasPlan: false, pendientes: [] as PendienteRow[] };
    const list = (subs || []) as any[];
    const programa = list.some(s => s.planes?.es_programa_cerrado && ["activa", "pendiente", "vencida"].includes(s.estado));
    const hasPlan = list.some(s => isPlanEfectivamenteActivo(s));
    let pendientes: PendienteRow[] = [];
    const { data: pend, error: pendErr } = await admin.rpc("alumno_mensualidades_pendientes", { p_alumno_id: alumnoId });
    if (pendErr) console.error("[monthly-reminder] pendientes no disponibles", alumnoId, pendErr.message);
    else pendientes = (pend || []) as PendienteRow[];
    return { error: false as const, programa, hasPlan, pendientes };
  }

  // Justo antes de cada envío real: ¿ya salió este mes a esta dirección? ¿quedó suprimida? Si no se puede leer, no se envía.
  async function blockedNow(email: string): Promise<boolean> {
    const [prev, supp] = await Promise.all([
      admin.from("email_send_log").select("id").eq("template_name", "monthly-plan-changes-reminder").eq("status", "sent")
        .eq("recipient_email", email).gte("created_at", `${monthStartISO}T03:00:00Z`).limit(1),
      admin.from("suppressed_emails").select("email").eq("email", email).limit(1),
    ]);
    return !!prev.error || !!supp.error || (prev.data || []).length > 0 || (supp.data || []).length > 0;
  }

  const subject = buildReminderEmail({ nombre: "", now, appUrl: APP_URL, hasPlan: true }).subject;

  if (dryRun) {
    // Solo recuentos: no se devuelven direcciones ni nombres.
    let conPendiente = 0, sinPlan = 0, programa = 0;
    for (const r of eligible) {
      if (!r.alumno_id) continue;
      const st = await recipientState(r.alumno_id);
      if (st.error) continue;
      if (st.programa) { programa++; continue; }
      if (!st.hasPlan) sinPlan++;
      if (claimablePendientes(st.pendientes).length > 0) conPendiente++;
    }
    return new Response(JSON.stringify({
      ok: true, dry_run: true, elegibles: eligible.length - programa, a_enviar_ahora: recipients.length, con_pendiente: conPendiente, sin_plan: sinPlan,
      excluidos_programa: programa, excluidos_baja_aprobada: excluidosBaja, ya_enviados_este_mes: alreadySent, subject, deadlineText, nextMonth,
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // Las pruebas se registran aparte para no bloquear el envío real del mes.
  const templateName = testEmail ? "monthly-plan-changes-reminder-test" : "monthly-plan-changes-reminder";

  let sent = 0, failed = 0, skipped = 0;
  for (const r of recipients) {
    let hasPlan = true;
    let pendientes: PendienteRow[] = [];
    if (testEmail) {
      hasPlan = body.test_has_plan !== false;
      if (testHasDebt) {
        pendientes = testDebtFixture(now);
      }
    } else if (r.alumno_id) {
      const st = await recipientState(r.alumno_id);
      if (st.error || st.programa) { skipped++; continue; }
      if (await blockedNow(r.email)) { skipped++; continue; }
      hasPlan = st.hasPlan;
      pendientes = st.pendientes;
    }
    const mail = buildReminderEmail({ nombre: r.nombre, now, appUrl: APP_URL, hasPlan, pendientes });
    const payload = {
      sender: { email: senderEmail, name: senderName },
      to: [{ email: r.email, name: r.nombre }],
      subject: mail.subject,
      htmlContent: mail.html,
      tags: ["monthly-plan-reminder", `month-${runTag}`, ...(testEmail ? ["test"] : [])],
    };
    const res = await sendOne(payload);
    if (res.ok) sent++; else failed++;

    try {
      await admin.from("email_send_log").insert({
        recipient_email: r.email,
        template_name: templateName,
        status: res.ok ? "sent" : "failed",
        message_id: res.messageId,
        error_message: res.ok ? null : (typeof res.body === "string" ? res.body : JSON.stringify(res.body))?.slice(0, 1000),
      });
    } catch (_) { /* no romper el batch por logging */ }

    // Throttle ~120/min (500ms entre envíos). Sin delay en test.
    if (!testEmail) await sleep(500);
  }

  return new Response(JSON.stringify({
    ok: true, total: recipients.length, sent, failed, skipped, ya_enviados_este_mes: alreadySent, deadlineText, nextMonth, test: !!testEmail,
  }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
});
