// Send broadcast emails via Brevo connector gateway.
// Modes: "test" (single recipient) or "send" (all targeted recipients).
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { decorateRsvpRecipients as decorateRsvpOnly, filterRsvpRecipients, markRsvpSent as markRsvpOnly } from "./event-rsvp.ts";
import { decorateDatePollRecipients, markDatePollSent, personalizeDatePoll } from "./date-poll.ts";
const decorateRsvpRecipients = async (a: any, rows: any[], f: any, t = false) =>
  decorateDatePollRecipients(a, await decorateRsvpOnly(a, rows, f, t), f, t);
const markRsvpSent = async (a: any, r: any, f: any, t = false) => { await markRsvpOnly(a, r, f, t); await markDatePollSent(a, r, f, t); };

import {
  computeSanLuisAudience, isSanLuisException, loadSanLuisData, sanLuisGateError, SL, templateMismatch,
} from "./san-luis-exception.ts";
import { syncBrevoSuppressions } from "./brevo-suppressions.ts";
import { keepAllowedEstados, loadPlanActivoIds, missingEstadoError, recheckStudentRecipient } from "./segment-eligibility.ts";
import {
  alumnoBlockMotivo, emailBlockMotivo, isStaffFicha, operativoError, planFiltroOf, resumenMotivos, tipoEnvioOf,
  type Motivo,
} from "../_shared/student-audience.ts";
const GATEWAY_URL = "https://connector-gateway.lovable.dev/brevo";
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
const BREVO_API_KEY = Deno.env.get("BREVO_API_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const FREQUENCY_DAYS = 7;
// Campañas con excepción puntual autorizada a la regla de 7 días (Scarlett Tayná, 20/10/2026).
const FREQUENCY_EXCEPTION_SUBJECTS = [
  "🚴 ¿Conocés a alguien que necesite aprender a rodar en pelotón?",
];

interface SegmentFilters {
  audience?: ("students" | "coaches" | "marketing" | "waitlist")[];
  estados?: string[];
  sede_ids?: string[];
  grupos?: string[];
  plan_ids?: string[];
  has_email_only?: boolean;
  alumno_ids?: string[];
  coach_ids?: string[];
  // marketing
  marketing_tipos?: string[];          // ['lead','ex_alumno',...]
  marketing_tags?: string[];           // tags a matchear (OR)
  marketing_contact_ids?: string[];    // selección puntual
  marketing_ignore_frequency?: boolean;
  marketing_frequency_reason?: string; // motivo obligatorio de la excepción
  // waitlist
  waitlist_event_ids?: string[];       // eventos cuyas listas de espera se incluyen
  waitlist_estados?: string[];         // nuevo | contactado | convertido | descartado
  marketing_include_opt_out?: boolean;
  // "plain": correo blanco simple (el contenido trae su propio HTML y botón); solo se agrega la baja.
  layout?: "plain";
  // Enlaces individuales de eventos informativos; se materializan sólo al probar/enviar.
  rsvp_event_id?: string;
  rsvp_kind?: "invitacion" | "almuerzo" | "recordatorio";
  // Encuesta de preferencia de fecha (date_polls.slug); placeholders {poll_url_<opcion>}.
  date_poll_slug?: string;
  // "operativo": aviso solo para alumnos activos (horarios, cambios de clase). Sin dato = comercial.
  tipo_envio?: "comercial" | "operativo";
  // Desglose de alumnos: con plan activo / en revisión sin plan activo. Sin dato = ambos.
  plan_activo?: "con_plan" | "revision";
}

interface SendBody {
  mode: "test" | "send" | "preview_count" | "retry_failed";
  test_email?: string;
  broadcast_id?: string;
  subject?: string;
  content_html?: string;
  preheader?: string;
  segment_filters?: SegmentFilters;
  sender_email?: string;
  sender_name?: string;
  reply_to?: string;
  save_as?: "draft" | "sent";
  cta_url?: string;
  cta_label?: string;
  excluded_emails?: string[];
  include_full_list?: boolean;
  promo_product_ids?: string[];
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function linkifyPlain(escaped: string) {
  // markdown [text](url) — url puede contener caracteres ya escapados
  let out = escaped.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_m, text, url) => `<a href="${url}" style="color:#F08A2A;text-decoration:underline">${text}</a>`,
  );
  // URLs sueltas (que no estén ya dentro de un href)
  out = out.replace(
    /(^|[^"'>])(https?:\/\/[^\s<)]+)/g,
    (_m, pre, url) => `${pre}<a href="${url}" style="color:#F08A2A;text-decoration:underline">${url}</a>`,
  );
  return out;
}

const PUBLIC_ORIGIN = "https://reybaud-app.com";

function fmtMoney(n: number, currency = "ARS") {
  try {
    return new Intl.NumberFormat("es-AR", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `$${Math.round(n).toLocaleString("es-AR")}`;
  }
}

// Bloque discreto de productos en promoción al pie del mail.
function buildPromoBlock(products: any[]) {
  if (!products?.length) return "";
  const cards = products.slice(0, 4).map((p) => {
    const url = `${PUBLIC_ORIGIN}/tienda/producto/${p.id}`;
    const img = p.image_url
      ? `<img src="${p.image_url}" width="64" height="64" alt="${escapeHtml(p.name)}" style="display:block;width:64px;height:64px;object-fit:cover;border-radius:8px"/>`
      : "";
    const old = p.old_price
      ? `<span style="color:#777;text-decoration:line-through;font-size:12px;margin-right:6px">${fmtMoney(Number(p.old_price), p.currency || "ARS")}</span>`
      : "";
    return `<tr>
      <td width="64" style="padding:8px 12px 8px 0;vertical-align:top">${img}</td>
      <td style="padding:8px 0;vertical-align:top">
        <a href="${url}" style="color:#e8e8e8;text-decoration:none;font-size:13px;font-weight:600">${escapeHtml(p.name)}</a>
        <div style="margin-top:2px">${old}<span style="color:#F08A2A;font-size:13px;font-weight:700">${fmtMoney(Number(p.price), p.currency || "ARS")}</span></div>
      </td>
    </tr>`;
  }).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:28px;border-top:1px solid #262626">
    <tr><td style="padding:16px 0 4px;color:#777;font-size:11px;letter-spacing:2px;text-transform:uppercase">También en la tienda</td></tr>
    <tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cards}</table></td></tr>
    <tr><td style="padding:10px 0 0"><a href="${PUBLIC_ORIGIN}/tienda" style="color:#F08A2A;font-size:12px;text-decoration:underline">Ver toda la tienda</a></td></tr>
  </table>`;
}

async function loadPromoProducts(admin: any, ids?: string[] | null) {
  if (!ids?.length) return [];
  const { data } = await admin
    .from("store_products")
    .select("id, name, price, old_price, currency, image_url")
    .in("id", ids)
    .eq("status", "active");
  const order = new Map(ids.map((id, i) => [id, i]));
  return (data || []).sort((a: any, b: any) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

// Emite un token de baja individual (hash en BD, token crudo solo en el link).
// Devuelve null si falla: en ese caso NO se envía, porque todo correo debe
// llevar un enlace de baja funcional.
async function issueUnsubscribeUrl(admin: any, email: string): Promise<string | null> {
  const { data, error } = await admin.rpc("issue_broadcast_unsubscribe", { p_email: email });
  if (error || !data) {
    console.error("issue_broadcast_unsubscribe failed", { email, error: error?.message });
    return null;
  }
  return `${PUBLIC_ORIGIN}/baja-mailing?token=${data}`;
}

function plainWrap(content: string, preheader?: string, unsubscribeUrl?: string) {
  const pre = preheader
    ? `<div style="display:none;font-size:1px;color:#ffffff;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden">${escapeHtml(preheader)}</div>`
    : "";
  const foot = unsubscribeUrl
    ? `<div style="max-width:640px;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#888888;">Si no querés recibir más comunicaciones, <a href="${unsubscribeUrl}" style="color:#888888;text-decoration:underline">date de baja acá</a>.</div>`
    : "";
  const inner = content.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? content;
  return `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body style="margin:0;padding:0;background:#ffffff;">${pre}${inner}${foot}</body></html>`;
}

function htmlWrap(content: string, preheader?: string, cta?: { url?: string; label?: string }, promoHtml = "", unsubscribeUrl?: string, layout?: string) {
  if (layout === "plain") return plainWrap(content, preheader, unsubscribeUrl);
  const safe = content.includes("<") && content.includes(">")
    ? content
    : linkifyPlain(escapeHtml(content)).replace(/\n/g, "<br/>");
  const pre = preheader
    ? `<div style="display:none;font-size:1px;color:#121212;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden">${escapeHtml(preheader)}</div>`
    : "";
  const ctaBlock = cta?.url
    ? `<div style="text-align:center;padding:24px 0 8px"><a href="${cta.url}" style="display:inline-block;background:#F08A2A;color:#0a0a0a;padding:14px 28px;border-radius:10px;font-weight:700;text-decoration:none;font-family:Inter,Arial,sans-serif">${escapeHtml(cta.label || "Ver más")}</a></div>`
    : "";
  const bodyHtml = `<div style="font-size:15px;line-height:1.6;color:#e8e8e8">${safe}</div>`;
  return `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:0;background:#121212;font-family:Inter,-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#e8e8e8">
${pre}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#121212">
  <tr><td align="center" style="padding:24px 12px">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#1a1a1a;border-radius:14px;overflow:hidden;border:1px solid #262626">
      <tr><td style="padding:28px 32px 20px;text-align:left;border-bottom:1px solid #262626">
        <div style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;font-size:24px;letter-spacing:4px;color:#F08A2A;font-weight:800">REYBAUD</div>
      </td></tr>
      <tr><td style="padding:28px 32px 12px">${bodyHtml}${ctaBlock}${promoHtml}</td></tr>
      <tr><td style="padding:20px 32px;border-top:1px solid #262626;color:#666;font-size:11px;text-align:center;line-height:1.6">
        Recibís este email porque sos parte de Reybaud.<br/>
        ${unsubscribeUrl
          ? `Si no querés recibir más comunicaciones, <a href="${unsubscribeUrl}" style="color:#999;text-decoration:underline">dátete de baja acá</a>.`
          : `Para dejar de recibir comunicaciones, respondé "BAJA" a este email.`}
      </td></tr>
    </table>
  </td></tr>
</table></body></html>`;
}

function encodeUrlValue(value: unknown) {
  return encodeURIComponent(String(value ?? ""));
}

function personalize(value: string | undefined, recipient: any) {
  if (!value) return value;
  const nombre = recipient?.display_name || recipient?.name || recipient?.recipient_name || `${recipient?.nombre ?? ""} ${recipient?.apellido ?? ""}`.trim();
  const email = recipient?.email || "";
  return personalizeDatePoll(value, recipient)
    .replaceAll("{nombre_url}", encodeUrlValue(nombre))
    .replaceAll("{email_url}", encodeUrlValue(email))
    .replaceAll("{nombre}", escapeHtml(nombre))
    .replaceAll("{email}", escapeHtml(email))
    .replaceAll("{rsvp_receipt_whatsapp_url}", recipient?.rsvp_receipt_whatsapp_url || "")
    .replaceAll("{rsvp_voy_url}", recipient?.rsvp_voy_url || "")
    .replaceAll("{rsvp_no_voy_url}", recipient?.rsvp_no_voy_url || "")
    .replaceAll("{rsvp_lunch_url}", recipient?.rsvp_lunch_url || "")
    .replaceAll("{rsvp_adult_price}", recipient?.rsvp_adult_price || "")
    .replaceAll("{rsvp_child_price}", recipient?.rsvp_child_price || "")
    .replaceAll("{rsvp_under_4_price}", recipient?.rsvp_under_4_price || "");
}

type Excluded = { email: string; nombre: string; type: string; motivo: Motivo };

// Devuelve solo los destinatarios (compatibilidad) y deja los excluidos con su motivo en `out`.
async function loadRecipients(supabase: any, filters: SegmentFilters, out: Excluded[] = []) {
  const drop = (r: any, motivo: Motivo) => out.push({
    email: r.email || "", nombre: r.display_name || `${r.nombre ?? ""} ${r.apellido ?? ""}`.trim(),
    type: r.contact_type, motivo,
  });
  // Selección puntual por tipo: se suma al segmento amplio marcado.
  // Ej: alumnos activos + Claudio puntual = ambos conjuntos, deduplicados por email.
  const explicitAlumnos = Boolean(filters.alumno_ids?.length);
  const explicitCoaches = Boolean(filters.coach_ids?.length);
  const explicitMarketing = Boolean(filters.marketing_contact_ids?.length);
  const audience = Array.isArray(filters.audience) ? filters.audience : ["students"];
  let rows: any[] = [];

  // --- ALUMNOS ---
  if (audience.includes("students")) {
    let q = supabase.from("alumnos").select("id, nombre, apellido, email, estado, sede_id, grupo, fusionada_en, es_staff, user_id");
    if (filters.estados?.length) q = q.in("estado", filters.estados);
    if (filters.sede_ids?.length) q = q.in("sede_id", filters.sede_ids);
    if (filters.grupos?.length) q = q.in("grupo", filters.grupos);
    const { data, error } = await q;
    if (error) throw error;
    rows.push(...(data || []).map((a: any) => ({
      ...a,
      contact_type: "alumno",
      display_name: `${a.nombre ?? ""} ${a.apellido ?? ""}`.trim(),
    })));
  }
  if (explicitAlumnos) {
    const { data, error } = await supabase
      .from("alumnos")
      .select("id, nombre, apellido, email, estado, sede_id, grupo, fusionada_en, es_staff, user_id")
      .in("id", filters.alumno_ids!);
    if (error) throw error;
    rows.push(...keepAllowedEstados(data || [], filters).map((a: any) => ({
      ...a,
      contact_type: "alumno",
      display_name: `${a.nombre ?? ""} ${a.apellido ?? ""}`.trim(),
    })));
  }

  // Mismo criterio que Resumen y Alumnos: sin fichas fusionadas ni cuentas de prueba verificadas;
  // el staff con ficha sigue recibiendo y se informa aparte.
  if (rows.length) {
    const byId = new Map<string, any>();
    for (const r of rows) if (!byId.has(r.id)) byId.set(r.id, r);
    const alumnos = Array.from(byId.values());
    const planIds = await loadPlanActivoIds(supabase, alumnos.map((a) => a.id));
    const [co, ro, ad] = await Promise.all([
      supabase.from("coaches").select("user_id"),
      supabase.from("user_roles").select("user_id").in("role", ["coach", "admin"]),
      supabase.from("admin_profiles").select("user_id"),
    ]);
    const staffIds = new Set<string>(
      [...(co.data || []), ...(ro.data || []), ...(ad.data || [])].map((x: any) => x.user_id).filter(Boolean),
    );
    rows = [];
    for (const a of alumnos) {
      a.plan_activo = planIds.has(a.id);
      a.staff_ficha = isStaffFicha(a, staffIds);
      const m = alumnoBlockMotivo(filters, a, a.plan_activo);
      if (m) drop(a, m); else rows.push(a);
    }
  }

  // --- COACHES ---
  if (audience.includes("coaches")) {
    let q = supabase.from("coaches").select("id, nombre, email, estado, sede_id, grupos");
    if (filters.estados?.length) q = q.in("estado", filters.estados);
    if (filters.sede_ids?.length) q = q.in("sede_id", filters.sede_ids);
    if (filters.grupos?.length) q = q.overlaps("grupos", filters.grupos);
    const { data, error } = await q;
    if (error) throw error;
    rows.push(...(data || []).map((c: any) => ({
      ...c,
      contact_type: "coach",
      display_name: c.nombre,
    })));
  }
  if (explicitCoaches) {
    const { data, error } = await supabase
      .from("coaches")
      .select("id, nombre, email, estado, sede_id, grupos")
      .in("id", filters.coach_ids!);
    if (error) throw error;
    rows.push(...(data || []).map((c: any) => ({
      ...c,
      contact_type: "coach",
      display_name: c.nombre,
    })));
  }

  // --- MARKETING CONTACTS ---
  if (audience.includes("marketing")) {
    const make = () => {
      let q = supabase.from("marketing_contacts").select(
        "id, email, nombre, apellido, tipo, tags, opt_in_marketing, last_campaign_sent_at"
      );
      if (!filters.marketing_include_opt_out) q = q.eq("opt_in_marketing", true);
      if (filters.marketing_tipos?.length) q = q.in("tipo", filters.marketing_tipos);
      if (filters.marketing_tags?.length) q = q.overlaps("tags", filters.marketing_tags);
      // Frequency cap (7 días): last_campaign_sent_at IS NULL OR <= cutoff
      if (!filters.marketing_ignore_frequency) {
        const cutoff = new Date(Date.now() - FREQUENCY_DAYS * 24 * 60 * 60 * 1000).toISOString();
        q = q.or(`last_campaign_sent_at.is.null,last_campaign_sent_at.lte.${cutoff}`);
      }
      return q;
    };
    // Lectura completa por páginas (la base supera las 1000 filas); un error corta la operación.
    const data: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error } = await make().order("id").range(from, from + 999);
      if (error) throw error;
      data.push(...(page || []));
      if ((page || []).length < 1000) break;
    }
    rows.push(...data.map((m: any) => ({
      id: m.id,
      email: m.email,
      nombre: m.nombre,
      apellido: m.apellido,
      contact_type: "marketing",
      marketing_tipo: m.tipo,
      display_name: `${m.nombre ?? ""} ${m.apellido ?? ""}`.trim() || m.email,
    })));
  }
  if (explicitMarketing) {
    let q = supabase
      .from("marketing_contacts")
      .select("id, email, nombre, apellido, tipo, tags, opt_in_marketing, last_campaign_sent_at")
      .in("id", filters.marketing_contact_ids!);
    // Un contacto elegido a mano NO puede saltear la baja.
    if (!filters.marketing_include_opt_out) q = q.eq("opt_in_marketing", true);
    const { data, error } = await q;
    if (error) throw error;

    rows.push(...(data || []).map((m: any) => ({
      id: m.id,
      email: m.email,
      nombre: m.nombre,
      apellido: m.apellido,
      contact_type: "marketing",
      marketing_tipo: m.tipo,
      display_name: `${m.nombre ?? ""} ${m.apellido ?? ""}`.trim() || m.email,
    })));
  }

  // --- LISTAS DE ESPERA ---
  if (audience.includes("waitlist")) {
    let q = supabase
      .from("event_waitlist_entries")
      .select("id, event_id, nombre, email, estado");
    if (filters.waitlist_event_ids?.length) q = q.in("event_id", filters.waitlist_event_ids);
    if (filters.waitlist_estados?.length) q = q.in("estado", filters.waitlist_estados);
    const { data, error } = await q;
    if (error) throw error;
    rows.push(...(data || []).map((w: any) => ({
      id: w.id,
      email: w.email,
      nombre: w.nombre,
      contact_type: "waitlist",
      event_id: w.event_id,
      display_name: w.nombre || w.email,
    })));
  }

  rows = rows.filter((a: any) => {
    const ok = a.email && a.email.includes("@") && !/\.invalid$/i.test(String(a.email).trim());
    if (!ok) drop(a, "email_invalido");
    return ok;
  });

  // Supresiones (baja, rebote, queja) y bajas de marketing: valen para todo envío, sin excepción.
  // La falta de aceptación comercial solo frena los envíos comerciales.
  if (rows.length) {
    // Lectura completa por páginas; si falla, se corta: sin bajas ni supresiones no se envía a nadie.
    const all = async (make: () => any) => {
      const acc: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await make().order("id").range(from, from + 999);
        if (error) throw error;
        acc.push(...(data || []));
        if ((data || []).length < 1000) return acc;
      }
    };
    const [sup, outs] = await Promise.all([
      all(() => supabase.from("suppressed_emails").select("id, email, reason")),
      all(() => supabase.from("marketing_contacts").select("id, email, opt_out_at").eq("opt_in_marketing", false)),
    ]);
    const supMap = new Map<string, string>();
    for (const x of sup) if (x?.email) supMap.set(String(x.email).trim().toLowerCase(), x.reason || "supresion");
    const express = new Set<string>(), noOptIn = new Set<string>();
    for (const o of outs) {
      if (!o?.email) continue;
      (o.opt_out_at ? express : noOptIn).add(String(o.email).trim().toLowerCase());
    }
    rows = rows.filter((r: any) => {
      const k = r.email.trim().toLowerCase();
      const m = emailBlockMotivo(filters, {
        suppressedReason: supMap.get(k) ?? null, optOutExpress: express.has(k), noOptIn: noOptIn.has(k),
      });
      if (m) drop(r, m);
      return !m;
    });
  }

  // de-dupe by email (prioriza alumno > coach > marketing)
  const priority: Record<string, number> = { alumno: 0, coach: 1, waitlist: 2, marketing: 3 };

  rows.sort((a, b) => (priority[a.contact_type] ?? 9) - (priority[b.contact_type] ?? 9));
  const seen = new Set<string>();
  return rows.filter((r: any) => {
    const k = r.email.toLowerCase();
    if (seen.has(k)) { drop(r, "duplicado"); return false; }
    seen.add(k);
    return true;
  });
}

async function sendOne(payload: any) {
  console.log("[brevo] POST /smtp/email", { from: payload?.sender, to: payload?.to, subject: payload?.subject });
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
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  console.log("[brevo] response", resp.status, text.slice(0, 500));
  const ok = resp.ok && !!(json && (json.messageId || json.messageIds));
  return { ok, status: resp.status, body: json ?? text };
}

// Envío con reintentos + backoff exponencial. Se reintenta en 429/5xx/red.
async function sendWithRetries(payload: any, maxAttempts = 3) {
  let last: Awaited<ReturnType<typeof sendOne>> | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      last = await sendOne(payload);
    } catch (e) {
      last = { ok: false, status: 0, body: `network_error: ${(e as Error).message}` } as any;
    }
    if (last!.ok) return { ...last!, attempts: attempt };
    const retriable = last!.status === 0 || last!.status === 429 || last!.status >= 500;
    if (!retriable || attempt === maxAttempts) return { ...last!, attempts: attempt };
    const backoffMs = Math.min(1000 * 2 ** (attempt - 1), 8000) + Math.floor(Math.random() * 250);
    console.log(`[brevo] retry ${attempt}/${maxAttempts - 1} in ${backoffMs}ms (status ${last!.status})`);
    await new Promise((res) => setTimeout(res, backoffMs));
  }
  return { ...(last as any), attempts: maxAttempts };
}


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!LOVABLE_API_KEY || !BREVO_API_KEY) {
    return new Response(JSON.stringify({ error: "Missing LOVABLE_API_KEY or BREVO_API_KEY" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const userClient = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: "unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const { data: isAdmin } = await userClient.rpc("has_role", { _user_id: user.id, _role: "admin" });
    if (!isAdmin) {
      return new Response(JSON.stringify({ error: "forbidden" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const body: SendBody = await req.json();
    const filters = body.segment_filters || {};
    // Excepción a la regla de 7 días: solo campañas autorizadas y con motivo escrito.
    if (filters.marketing_ignore_frequency && body.mode !== "test") {
      const reason = (filters.marketing_frequency_reason || "").trim();
      const subj = (body.subject || "").trim();
      // Excepción única de San Luis (26/12/2026): reglas propias, más estrictas.
      const slErr = isSanLuisException(filters) ? sanLuisGateError(filters, body.mode, body.subject, Date.now()) : null;
      if (slErr) {
        return new Response(JSON.stringify({ error: slErr }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (!isSanLuisException(filters) && (reason.length < 15 || (body.mode !== "preview_count" && !FREQUENCY_EXCEPTION_SUBJECTS.includes(subj)))) {
        return new Response(JSON.stringify({
          error: "La excepción a la frecuencia de 7 días requiere motivo y solo está autorizada para campañas aprobadas.",
        }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    let senderEmail = body.sender_email;
    let senderName = body.sender_name;
    let replyTo = body.reply_to;
    if (!senderEmail || !senderName) {
      const { data: cfg } = await admin.from("broadcast_sender_config").select("*").limit(1).maybeSingle();
      senderEmail = senderEmail || cfg?.sender_email || "news@reybaud-app.com";
      senderName = senderName || cfg?.sender_name || "Reybaud";
      replyTo = replyTo || cfg?.reply_to || undefined;
    }

    const estadoErr = body.mode === "test" ? null : missingEstadoError(filters);
    if (estadoErr) {
      return new Response(JSON.stringify({ error: estadoErr }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Aviso operativo: solo alumnos activos y nada comercial. Se valida en vista previa y envío.
    const opErr = body.mode === "retry_failed" ? null : operativoError(filters, body.promo_product_ids);
    if (opErr) {
      return new Response(JSON.stringify({ error: opErr }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Lectura de Brevo (solo GET) con reintentos acotados; si no responde bien, se corta con error.
    const brevoGetJson = async (path: string) => {
      for (let attempt = 0; ; attempt++) {
        const res = await fetch(`${GATEWAY_URL}${path}`, {
          headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "X-Connection-Api-Key": BREVO_API_KEY!, Accept: "application/json" },
        });
        if (res.ok) return await res.json();
        const txt = await res.text();
        if (attempt >= 3 || ![429, 500, 502, 503].includes(res.status)) throw new Error(`Lectura de Brevo fallida [${res.status}]: ${txt.slice(0, 200)}`);
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    };
    // Bloqueos permanentes de Brevo → supresiones locales, un barrido por operación y antes de armar
    // cualquier lista (vista previa, envío y reintento; todas las audiencias). Si falla, no se envía.
    const brevoSync = body.mode === "preview_count" || body.mode === "send" || body.mode === "retry_failed"
      ? await syncBrevoSuppressions(admin, brevoGetJson, { id: user.id, email: user.email }, body.mode)
      : undefined;

    const excludedSet = new Set((body.excluded_emails || []).map((e) => e.toLowerCase()));

    // Público de la excepción de San Luis: mismo cálculo en vivo para vista previa y envío.
    // Si falla una lectura (base o Brevo) se corta con error y no se envía a nadie.
    const slActive = isSanLuisException(filters) && (body.mode === "preview_count" || body.mode === "send");
    let slCounts: Record<string, number> | undefined;
    const applySanLuis = async (rows: any[]) => {
      if (!slActive) return rows;
      const r = computeSanLuisAudience(await loadSanLuisData(admin, brevoGetJson, Date.now()));
      slCounts = r.counts;
      // Misma lista segura para vista previa y envío: una sola fila por dirección habilitada.
      const once = new Set<string>();
      return rows.filter((x: any) => {
        const e = String(x.email).trim().toLowerCase();
        if (x.contact_type !== "marketing" || !r.allowed.has(e) || once.has(e)) return false;
        once.add(e);
        return true;
      });
    };

    if (body.mode === "preview_count") {
      const excluded: Excluded[] = [];
      const rows = await applySanLuis(await filterRsvpRecipients(admin, await loadRecipients(admin, filters, excluded), filters));
      const filtered = rows.filter((r: any) => !excludedSet.has(r.email.toLowerCase()));
      const al = filtered.filter((r: any) => r.contact_type === "alumno");
      const mapped = filtered.map((r: any) => ({
        email: r.email,
        nombre: r.display_name || `${r.nombre ?? ""} ${r.apellido ?? ""}`.trim(),
        type: r.contact_type,
        staff: r.staff_ficha || undefined,
        plan_activo: r.contact_type === "alumno" ? !!r.plan_activo : undefined,
      }));
      return new Response(JSON.stringify({
        tipo_envio: tipoEnvioOf(filters),
        plan_activo: planFiltroOf(filters),
        breakdown: {
          alumnos: al.length,
          con_plan: al.filter((r: any) => r.plan_activo).length,
          revision_sin_plan: al.filter((r: any) => !r.plan_activo).length,
          staff: al.filter((r: any) => r.staff_ficha).length,
          otros: filtered.length - al.length,
        },
        excluded_summary: resumenMotivos(excluded),
        excluded: body.include_full_list ? excluded : undefined,
        san_luis_exception: slCounts,
        brevo_sync: brevoSync,
        count: filtered.length,
        sample: mapped.slice(0, 5),
        recipients: body.include_full_list ? mapped : undefined,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (body.mode === "test") {
      if (!body.test_email || !body.subject || !body.content_html) {
        return new Response(JSON.stringify({ error: "Faltan test_email, subject o content_html" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const testRecipient = { email: body.test_email, display_name: "Test Reybaud" };
      const [rsvpTestRecipient] = await decorateRsvpRecipients(admin, [testRecipient], filters, true);
      const resolvedTestRecipient = rsvpTestRecipient || testRecipient;
      const promoHtml = buildPromoBlock(await loadPromoProducts(admin, body.promo_product_ids));
      const testUnsubUrl = await issueUnsubscribeUrl(admin, body.test_email);
      if (!testUnsubUrl) {
        return new Response(JSON.stringify({ error: "No se pudo generar el enlace de baja; no se envió la prueba" }), {
          status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const html = htmlWrap(
        personalize(body.content_html, resolvedTestRecipient) || "",
        body.preheader,
        { url: personalize(body.cta_url, resolvedTestRecipient), label: body.cta_label },
        promoHtml,
        testUnsubUrl,
        filters.layout,
      );
      const r = await sendOne({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: body.test_email }],
        replyTo: replyTo ? { email: replyTo } : undefined,
        subject: `[TEST] ${body.subject}`,
        htmlContent: html,
      });
      return new Response(JSON.stringify({ ok: r.ok, status: r.status, response: r.body }), {
        status: r.ok ? 200 : r.status, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (body.mode === "send") {
      if (!body.subject || !body.content_html) {
        return new Response(JSON.stringify({ error: "Faltan subject o content_html" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      // Anti-duplicado: no se puede enviar dos veces la misma campaña (mismo asunto).
      const { data: dup } = await admin
        .from("broadcasts")
        .select("id, status")
        .eq("subject", body.subject)
        .in("status", ["sending", "sent"])
        .limit(1);
      if (dup && dup.length) {
        return new Response(JSON.stringify({ error: "Esta campaña ya fue enviada o está en curso", broadcast_id: dup[0].id }), {
          status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (slActive) {
        const { data: tpl, error: tplErr } = await admin.from("broadcast_templates")
          .select("subject, content_html").eq("id", SL.templateId).maybeSingle();
        const tErr = tplErr ? "No se pudo leer la plantilla autorizada; no se envía." : templateMismatch(tpl, body.subject, body.content_html);
        if (tErr) {
          return new Response(JSON.stringify({ error: tErr }), {
            status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }
      const allRecipients = await applySanLuis(await filterRsvpRecipients(admin, await loadRecipients(admin, filters), filters));
      const recipients = await decorateRsvpRecipients(admin,
        allRecipients.filter((r: any) => !excludedSet.has(r.email.toLowerCase())), filters);
      if (!recipients.length) {
        return new Response(JSON.stringify({ error: "Sin destinatarios" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: bc, error: bcErr } = await admin.from("broadcasts").insert({
        subject: body.subject,
        content_html: body.content_html,
        preheader: body.preheader,
        sender_email: senderEmail,
        sender_name: senderName,
        reply_to: replyTo,
        // El tipo queda siempre escrito en el historial, también cuando llegó sin dato.
        segment_filters: { ...filters, tipo_envio: tipoEnvioOf(filters) } as any,
        status: "sending",
        total_recipients: recipients.length,
        created_by: user.id,
        promo_product_ids: body.promo_product_ids || [],
      }).select().single();
      if (bcErr) throw bcErr;

      const promoHtml = buildPromoBlock(await loadPromoProducts(admin, body.promo_product_ids));

      await admin.from("broadcast_recipients").insert(
        recipients.map((r: any) => ({
          broadcast_id: bc.id,
          alumno_id: r.contact_type === "alumno" ? r.id : null,
          email: r.email,
          name: r.display_name || `${r.nombre ?? ""} ${r.apellido ?? ""}`.trim(),
          status: "pending",
        }))
      );

      // Ejecutar el envío en background para evitar el timeout de 150s.
      const processBroadcast = async () => {
        let sent = 0, failed = 0;
        const marketingSentEmails: string[] = [];
        const BATCH_SIZE = 8;

        for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
          const batch = recipients.slice(i, i + BATCH_SIZE);
          await Promise.all(batch.map(async (r: any) => {
            const skip = await recheckStudentRecipient(admin, filters, r.contact_type === "alumno" ? r.id : null, r.email);
            if (skip) {
              await admin.from("broadcast_recipients").update({ status: "suppressed", error_message: skip })
                .eq("broadcast_id", bc.id).eq("email", r.email);
              return;
            }
            const unsubUrl = await issueUnsubscribeUrl(admin, r.email);
            if (!unsubUrl) {
              failed++;
              await admin.from("broadcast_recipients").update({
                status: "failed",
                error_message: "No se pudo generar el enlace de baja; envío omitido",
              }).eq("broadcast_id", bc.id).eq("email", r.email);
              return;
            }
            const html = htmlWrap(
              personalize(body.content_html, r) || "",
              body.preheader,
              { url: personalize(body.cta_url, r), label: body.cta_label },
              promoHtml,
              unsubUrl,
              filters.layout,
            );
            const r1 = await sendWithRetries({
              sender: { name: senderName, email: senderEmail },
              to: [{ email: r.email, name: r.display_name || undefined }],
              replyTo: replyTo ? { email: replyTo } : undefined,
              subject: body.subject!,
              htmlContent: html,
              tags: ["broadcast", bc.id],
            });
            if (r1.ok) {
              sent++;
              await markRsvpSent(admin, r, filters);
              if (r.contact_type === "marketing") marketingSentEmails.push(r.email.toLowerCase());
              await admin.from("broadcast_recipients").update({
                status: "sent",
                brevo_message_id: r1.body?.messageId ?? null,
                sent_at: new Date().toISOString(),
                error_message: null,
              }).eq("broadcast_id", bc.id).eq("email", r.email);
            } else {
              failed++;
              const errBody = typeof r1.body === "string" ? r1.body : JSON.stringify(r1.body);
              await admin.from("broadcast_recipients").update({
                status: "failed",
                error_message: `[HTTP ${r1.status} · ${r1.attempts} intento(s)] ${errBody}`.slice(0, 1000),
              }).eq("broadcast_id", bc.id).eq("email", r.email);
            }

          }));
          // Progreso parcial
          await admin.from("broadcasts").update({
            sent_count: sent,
            failed_count: failed,
          }).eq("id", bc.id);
        }

        if (marketingSentEmails.length) {
          await admin
            .from("marketing_contacts")
            .update({ last_campaign_sent_at: new Date().toISOString() })
            .in("email", marketingSentEmails);
        }

        await admin.from("broadcasts").update({
          status: failed === recipients.length ? "failed" : "sent",
          sent_count: sent,
          failed_count: failed,
          sent_at: new Date().toISOString(),
        }).eq("id", bc.id);
      };

      // @ts-ignore EdgeRuntime existe en Supabase Edge Functions
      if (typeof EdgeRuntime !== "undefined" && EdgeRuntime.waitUntil) {
        // @ts-ignore
        EdgeRuntime.waitUntil(processBroadcast().catch((e) => console.error("processBroadcast error", e)));
      } else {
        processBroadcast().catch((e) => console.error("processBroadcast error", e));
      }

      return new Response(JSON.stringify({
        ok: true,
        broadcast_id: bc.id,
        queued: recipients.length,
        total: recipients.length,
        status: "sending",
      }), {
        status: 202,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (body.mode === "retry_failed") {
      if (!body.broadcast_id) {
        return new Response(JSON.stringify({ error: "Falta broadcast_id" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { data: bc, error: bcErr } = await admin
        .from("broadcasts").select("*").eq("id", body.broadcast_id).maybeSingle();
      if (bcErr || !bc) {
        return new Response(JSON.stringify({ error: "Broadcast no encontrado" }), {
          status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      // Un reintento respeta el tipo guardado: si la campaña ya no cumple sus reglas, no sale.
      const retryErr = operativoError((bc.segment_filters as any) || {}, (bc as any).promo_product_ids);
      if (retryErr) {
        return new Response(JSON.stringify({ error: retryErr }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { data: failedRows } = await admin
        .from("broadcast_recipients").select("*")
        .eq("broadcast_id", bc.id).eq("status", "failed");
      const failedRsvpRows = await filterRsvpRecipients(admin, (failedRows as any[]) || [], (bc.segment_filters as any) || {});
      const rows = await decorateRsvpRecipients(admin, failedRsvpRows, (bc.segment_filters as any) || {});
      if (!rows.length) {
        return new Response(JSON.stringify({ ok: true, retried: 0, message: "No hay destinatarios fallidos" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Marcar como pending mientras reintenta
      await admin.from("broadcast_recipients").update({ status: "pending", error_message: null })
        .eq("broadcast_id", bc.id).eq("status", "failed");
      await admin.from("broadcasts").update({ status: "sending" }).eq("id", bc.id);

      const retryPromoHtml = buildPromoBlock(await loadPromoProducts(admin, (bc as any).promo_product_ids));

      const retryProcess = async () => {
        let sent = 0, failed = 0;
        const BATCH_SIZE = 8;
        for (let i = 0; i < rows.length; i += BATCH_SIZE) {
          const batch = rows.slice(i, i + BATCH_SIZE);
          await Promise.all(batch.map(async (r: any) => {
            const skip = await recheckStudentRecipient(admin, (bc.segment_filters as any) || {}, r.alumno_id, r.email);
            if (skip) {
              await admin.from("broadcast_recipients").update({ status: "suppressed", error_message: skip }).eq("id", r.id);
              return;
            }
            const recipient = { email: r.email, display_name: r.name, nombre: r.name };
            const retryUnsubUrl = await issueUnsubscribeUrl(admin, r.email);
            if (!retryUnsubUrl) {
              failed++;
              await admin.from("broadcast_recipients").update({
                status: "failed",
                error_message: "No se pudo generar el enlace de baja; reintento omitido",
              }).eq("id", r.id);
              return;
            }
            const html = htmlWrap(
              personalize(bc.content_html, recipient) || "",
              bc.preheader,
              { url: personalize((bc.segment_filters as any)?.cta_url, recipient), label: (bc.segment_filters as any)?.cta_label },
              retryPromoHtml,
              retryUnsubUrl,
              (bc.segment_filters as any)?.layout,
            );
            const r1 = await sendWithRetries({
              sender: { name: bc.sender_name, email: bc.sender_email },
              to: [{ email: r.email, name: r.name || undefined }],
              replyTo: bc.reply_to ? { email: bc.reply_to } : undefined,
              subject: bc.subject,
              htmlContent: html,
              tags: ["broadcast", bc.id, "retry"],
            });
            if (r1.ok) {
              sent++;
              await markRsvpSent(admin, r, (bc.segment_filters as any) || {});
              await admin.from("broadcast_recipients").update({
                status: "sent",
                brevo_message_id: r1.body?.messageId ?? null,
                sent_at: new Date().toISOString(),
                error_message: null,
              }).eq("id", r.id);
            } else {
              failed++;
              const errBody = typeof r1.body === "string" ? r1.body : JSON.stringify(r1.body);
              await admin.from("broadcast_recipients").update({
                status: "failed",
                error_message: `[reintento · HTTP ${r1.status} · ${r1.attempts} intento(s)] ${errBody}`.slice(0, 1000),
              }).eq("id", r.id);
            }
          }));
        }
        // Recalcular totales del broadcast
        const { data: agg } = await admin.from("broadcast_recipients")
          .select("status").eq("broadcast_id", bc.id);
        const s = (agg as any[] || []).filter(x => x.status === "sent").length;
        const f = (agg as any[] || []).filter(x => x.status === "failed").length;
        await admin.from("broadcasts").update({
          status: f === (bc.total_recipients || 0) ? "failed" : "sent",
          sent_count: s,
          failed_count: f,
        }).eq("id", bc.id);
        console.log(`[retry_failed] broadcast ${bc.id} → sent=${sent} failed=${failed}`);
      };

      // @ts-ignore
      if (typeof EdgeRuntime !== "undefined" && EdgeRuntime.waitUntil) {
        // @ts-ignore
        EdgeRuntime.waitUntil(retryProcess().catch((e) => console.error("retry_failed error", e)));
      } else {
        retryProcess().catch((e) => console.error("retry_failed error", e));
      }
      return new Response(JSON.stringify({ ok: true, broadcast_id: bc.id, retried: rows.length, status: "sending" }), {
        status: 202, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "modo inválido" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("send-broadcast error", e);
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
