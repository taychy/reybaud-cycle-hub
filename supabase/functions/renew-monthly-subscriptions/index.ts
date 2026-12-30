// Renovación mensual automática de suscripciones.
//
// Modelo:
//  - Al primer día del mes (o al ejecutar manualmente con targetDate/backfill=true),
//    tomamos toda sub 'activa' pagada cuyo fecha_fin ya pasó y NO fue cancelada,
//    NO tiene baja en trámite, NO es de categoría pausa/asesoria, y NO tiene ya
//    una renovación creada para el período siguiente.
//  - Marcamos la vieja como estado='finalizada': el período llegó acá sólo si
//    estaba PAGADO (filtro de pagadas), así que es un mes cobrado y cerrado.
//    'vencida' queda reservado para períodos realmente IMPAGOS, que marcan otras
//    rutinas del sistema; escribir 'vencida' acá pisaba meses ya cobrados.
//  - Insertamos una NUEVA sub para el mes siguiente:
//       plan_id = old.plan_id
//       fecha_inicio = old.fecha_fin + 1 día
//       fecha_fin    = último día del mes de fecha_inicio
//       estado       = 'pendiente'
//       origen_registro = 'renovacion_pendiente'
//       auto_renovacion = old.auto_renovacion (heredado)
//       precio_base   = precio vigente para la fecha de inicio del nuevo período.
//       descuento_id / precio_final = heredamos el MISMO descuento sólo si sigue vigente
//                                     globalmente, sigue activo en descuentos_alumno para
//                                     ese alumno, y cubre el nuevo período COMPLETO
//                                     (vigencia_hasta >= newFechaFin). Si no, precio_final
//                                     se recalcula igual a precio_base (sin descuento).
//                                     precio_final SIEMPRE se recalcula sobre el nuevo
//                                     precio_base, nunca se copia literal. Cada decisión
//                                     queda registrada en audit_log.
//  - Idempotencia: si ya existe una sub del mismo alumno_id+plan_id con fecha_inicio
//    correspondiente al mes siguiente, no duplicamos.
//
// Excluídos:
//   - Alumnos con baja_solicitud abierta o aprobada y programada (estado 'solicitada' | 'programada')
//   - Alumnos con una pausa no cancelada que cubre el MES A RENOVAR (pendiente de pago, activa
//     o ya conciliada; también dos pausas consecutivas). Una pausa de otro mes no bloquea.
//   - Planes no renovables: renovacion_auto_permitida=false, frecuencia='unico' o
//     es_programa_cerrado=true. Un programa/cohorte es una inscripción de pago único,
//     no una mensualidad; renovarlo genera cargos ('renovacion_pendiente') que el
//     alumno nunca contrató.
//   - Cambios de plan pendientes: NO. Regla del negocio: usar el plan de la ÚLTIMA sub.
//     Los cambios programados se aplican por otras vías.
//
// Uso:
//   POST body { dryRun?: boolean, targetDate?: 'YYYY-MM-DD' }
//     dryRun: true → no escribe, sólo devuelve el plan.
//     targetDate: fecha "de corte" (por defecto hoy). Se procesan subs con fecha_fin < targetDate.
//
// Programado por pg_cron diariamente (00:05 America/Argentina/Buenos_Aires).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendLegacyEmailPayload } from '../_shared/send-managed-email.ts';
import { PAUSA_COVER_ESTADOS, pausaCoveringPeriod, type PausaRow } from './pausa-cover.ts';

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PAID_ORIGENES = ["automatico", "cargado_admin"];

/** Último día del mes (YYYY-MM-DD) de la fecha dada. */
function endOfMonthISO(dateISO: string): string {
  const [y, m] = dateISO.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 0)); // day 0 of next month
  return d.toISOString().slice(0, 10);
}

function addDaysISO(dateISO: string, days: number): string {
  const [y, m, d] = dateISO.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  // maxAgeMonths: cuán "vieja" puede ser la última sub pagada para renovarla al mes actual.
  //   1 = sólo renueva si la última terminó en el mes anterior al target (default seguro).
  //   Aumentar sólo en backfills conscientes; sino se generan deudas retroactivas.
  let body: { dryRun?: boolean; targetDate?: string; maxAgeMonths?: number } = {};
  try {
    if (req.method === "POST") body = await req.json();
  } catch { /* empty body ok */ }

  const target = body.targetDate || todayISO();
  const dryRun = !!body.dryRun;
  const maxAgeMonths = Math.max(1, body.maxAgeMonths ?? 1);

  // Cutoff: fecha_fin >= (primer día del mes = target_month - maxAgeMonths)
  const [ty0, tm0] = target.split("-").map(Number);
  const cutoffDate = new Date(Date.UTC(ty0, tm0 - 1 - maxAgeMonths, 1));
  const cutoffISO = cutoffDate.toISOString().slice(0, 10);

  console.log("[renew-monthly-subs] start", { target, dryRun, maxAgeMonths, cutoffISO });

  // 1) Candidatas: subs 'activa', 'vencida' o 'finalizada' con fecha_fin < target, pagadas, no canceladas.
  //    Los tres estados representan períodos cerrados: 'activa' = aún no procesada por este cron;
  //    'vencida' = impaga marcada; 'finalizada' = paga y vencida. Todas pueden necesitar renovación.
  const { data: candidates, error: candErr } = await supabase
    .from("suscripciones")
    .select("id, alumno_id, plan_id, fecha_inicio, fecha_fin, estado, origen_registro, mp_status, auto_renovacion, descuento_id, precio_base, precio_final, planes(id, nombre, categoria, precio, moneda, renovacion_auto_permitida, frecuencia, tipo, es_programa_cerrado), descuentos(id, valor, tipo, categoria, vigencia_hasta, activo)")
    .in("estado", ["activa", "vencida", "finalizada"])
    .lt("fecha_fin", target)
    .gte("fecha_fin", cutoffISO)
    .is("cancelada_at", null);

  if (candErr) {
    console.error("[renew-monthly-subs] fetch error", candErr);
    return new Response(JSON.stringify({ error: candErr.message }), { status: 500, headers: { ...cors, "Content-Type": "application/json" } });
  }

  // Planes que NO se renuevan. Los programas/cohortes son una inscripción de pago
  // único (una cohorte cerrada), no una mensualidad recurrente: renovarlos crea
  // suscripciones 'renovacion_pendiente' que son cargos falsos, porque el alumno ya
  // pagó su programa completo.
  //   - renovacion_auto_permitida = false → regla explícita y general del plan.
  //   - frecuencia = 'unico'              → defensa adicional (no es recurrente).
  //   - es_programa_cerrado = true        → defensa adicional (cohorte terminada).
  // Todo plan mensual renovable (renovacion_auto_permitida = true) sigue exactamente igual.
  const nonRenewableReason = (plan: any): string | null => {
    if (!plan) return null; // sin datos del plan: no bloquear (comportamiento previo)
    if (plan.renovacion_auto_permitida === false) return "renovacion_auto_permitida=false";
    if (plan.frecuencia === "unico") return "frecuencia=unico";
    if (plan.es_programa_cerrado === true) return "es_programa_cerrado=true";
    return null;
  };

  const paidCandidates = (candidates || []).filter((s: any) => {
    // Sólo pagadas
    const paid = s.mp_status === "approved" || PAID_ORIGENES.includes(s.origen_registro);
    if (!paid) return false;
    // Excluir categorías que no auto-renuevan
    const cat = s.planes?.categoria;
    if (cat === "pausa" || cat === "asesoria") return false;
    // Excluir planes de pago único / programas cerrados / no renovables
    const reason = nonRenewableReason(s.planes);
    if (reason) {
      console.log("[renew-monthly-subs] plan no renovable, excluido", {
        sub_id: s.id, plan_id: s.plan_id, plan_nombre: s.planes?.nombre, reason,
      });
      return false;
    }
    return true;
  });

  // Deduplicar: por alumno+plan quedarse con la más reciente (max fecha_fin).
  // Evita generar renovaciones para períodos viejos ya cerrados.
  const latestByKey = new Map<string, any>();
  for (const s of paidCandidates) {
    const key = `${s.alumno_id}|${s.plan_id}`;
    const cur = latestByKey.get(key);
    if (!cur || s.fecha_fin > cur.fecha_fin) latestByKey.set(key, s);
  }
  const filtered = Array.from(latestByKey.values());

  // 2) Excluir alumnos con baja en trámite
  const alumnoIds = Array.from(new Set(filtered.map((s: any) => s.alumno_id)));
  let bajaOpen = new Set<string>();
  const pausaOpen = new Set<string>();
  let pausaRows: PausaRow[] = [];
  if (alumnoIds.length) {
    const { data: bajas } = await supabase
      .from("bajas_solicitudes")
      .select("alumno_id")
      .in("alumno_id", alumnoIds)
      .in("estado", ["solicitada", "programada"]);
    bajaOpen = new Set((bajas || []).map((b: any) => b.alumno_id));

    // Pausas no canceladas del alumno (pendientes, activas o conciliadas). Se evalúan más abajo
    // contra el período exacto a renovar: una pausa de otro mes no bloquea.
    const { data: pausas, error: pausasErr } = await supabase
      .from("suscripciones")
      .select("id, alumno_id, fecha_inicio, fecha_fin, estado, cancelada_at, planes!inner(categoria)")
      .in("alumno_id", alumnoIds)
      .eq("planes.categoria", "pausa")
      .in("estado", PAUSA_COVER_ESTADOS)
      .is("cancelada_at", null)
      .gte("fecha_fin", cutoffISO);
    if (pausasErr) {
      // Sin lectura de pausas no se renueva a nadie: mejor no generar que cobrar un mes pausado.
      console.error("[renew-monthly-subs] pausas fetch error", pausasErr);
      return new Response(JSON.stringify({ error: pausasErr.message }), { status: 500, headers: { ...cors, "Content-Type": "application/json" } });
    }
    pausaRows = (pausas || []) as PausaRow[];
  }

  const eligible = filtered.filter((s: any) => !bajaOpen.has(s.alumno_id));

  // 3) Chequeo idempotencia: para cada elegible, ¿ya existe renovación?
  //    Renovación = misma alumno+plan con fecha_inicio > old.fecha_fin.
  const renewals: any[] = [];
  const skipped: any[] = [];

  // Mes destino de la renovación = mes de `target` (día 1 al último día).
  // Si la vieja terminó hace tiempo, igual la renovación va al mes en curso, no a un mes pasado.
  const [ty, tm] = target.split("-").map(Number);
  const targetMonthStart = `${ty}-${String(tm).padStart(2, "0")}-01`;

  for (const old of eligible) {
    // Regla: nueva sub arranca SIEMPRE el día 1 del mes siguiente al mes de la vieja
    // (nunca `fecha_fin + 1`, que si la vieja se había extendido caería mitad de mes).
    // Si el mes siguiente ya pasó (backfill), usamos el mes de `target`.
    const [oy, om] = old.fecha_fin.split("-").map(Number);
    const nextMonthDate = new Date(Date.UTC(oy, om, 1)); // mes siguiente, día 1
    const nextMonthStart = nextMonthDate.toISOString().slice(0, 10);
    const newFechaIni = nextMonthStart > targetMonthStart ? nextMonthStart : targetMonthStart;
    const newFechaFin = endOfMonthISO(newFechaIni);

    // Mes cubierto por una pausa: no se genera cuota normal ni aviso.
    const pausaCubre = pausaCoveringPeriod(pausaRows, old.alumno_id, newFechaIni, newFechaFin);
    if (pausaCubre) {
      pausaOpen.add(old.alumno_id);
      skipped.push({ old_sub_id: old.id, reason: "pausa_covers_period", pausa_id: pausaCubre.id, periodo: newFechaIni });
      continue;
    }

    // Idempotencia: sólo cuentan renovaciones NO canceladas. Una sub cancelada
    // (o con cancelada_at) no representa una renovación vigente y no debe bloquear.
    const { data: existing } = await supabase
      .from("suscripciones")
      .select("id")
      .eq("alumno_id", old.alumno_id)
      .eq("plan_id", old.plan_id)
      .gt("fecha_inicio", old.fecha_fin)
      .neq("estado", "cancelada")
      .is("cancelada_at", null)
      .limit(1);

    if (existing && existing.length) {
      skipped.push({ old_sub_id: old.id, reason: "renewal_exists", existing_id: existing[0].id });
      continue;
    }

    // Regla de descuentos en renovación (política manual-por-admin):
    //  - Precio base = precio aplicable al inicio del nuevo período.
    //  - Se hereda EL MISMO descuento_id de la sub anterior SÓLO si:
    //      a) el descuento sigue globalmente activo,
    //      b) el alumno lo tiene asignado y activo en descuentos_alumno,
    //      c) cubre el nuevo período completo (vigencia_hasta >= newFechaFin) — o no tiene vencimiento.
    //  - Si no cubre todo el período, no se aplica en esta renovación (evitamos prorrateo).
    //  - `precio_final` se RECALCULA sobre el nuevo precio_base, nunca se copia literal.
    const { data: applicablePriceChange, error: priceChangeError } = await supabase
      .from("precio_historial")
      .select("precio_nuevo")
      .eq("plan_id", old.plan_id)
      .lte("fecha_vigencia", newFechaIni)
      .order("fecha_vigencia", { ascending: false })
      .order("fecha_cambio", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (priceChangeError) {
      skipped.push({ old_sub_id: old.id, reason: "price_resolution_failed", detail: priceChangeError.message });
      continue;
    }

    const newPrecioBase = applicablePriceChange?.precio_nuevo ?? old.planes?.precio ?? old.precio_base ?? null;
    let inheritDesc: string | null = null;
    let inheritPrecio: number | null = newPrecioBase;
    let discountDecision: "kept_recalculated" | "dropped_expired" | "dropped_inactive_on_student" | "dropped_inactive_global" | "no_previous_discount" | "dropped_no_base_price" = "no_previous_discount";

    if (old.descuento_id) {
      const d = old.descuentos as any;
      if (!d?.activo) {
        discountDecision = "dropped_inactive_global";
      } else if (d.vigencia_hasta && d.vigencia_hasta < newFechaFin) {
        // No cubre el período completo → no se aplica
        discountDecision = "dropped_expired";
      } else {
        // Verificar que el alumno lo tenga asignado y ACTIVO
        const { data: da } = await supabase
          .from("descuentos_alumno")
          .select("id, activo, fecha_inicio, fecha_fin")
          .eq("alumno_id", old.alumno_id)
          .eq("descuento_id", old.descuento_id)
          .maybeSingle();
        if (!da || !(da as any).activo) {
          discountDecision = "dropped_inactive_on_student";
        } else if ((da as any).fecha_fin && (da as any).fecha_fin < newFechaFin) {
          // La asignación al alumno vence antes del fin del nuevo período (ej. proporcional del mes).
          discountDecision = "dropped_expired";
        } else if (newPrecioBase == null) {
          discountDecision = "dropped_no_base_price";
        } else {
          // Recalcular precio_final sobre el nuevo precio_base
          const recalc = d.tipo === "fijo"
            ? Math.max(0, Number(newPrecioBase) - Number(d.valor))
            : Math.round(Number(newPrecioBase) * (1 - Number(d.valor) / 100));
          inheritDesc = old.descuento_id;
          inheritPrecio = recalc;
          discountDecision = "kept_recalculated";
        }
      }
    }

    renewals.push({
      old_sub_id: old.id,
      alumno_id: old.alumno_id,
      plan_id: old.plan_id,
      fecha_inicio: newFechaIni,
      fecha_fin: newFechaFin,
      estado: "pendiente",
      origen_registro: "renovacion_pendiente",
      auto_renovacion: old.auto_renovacion,
      descuento_id: inheritDesc,
      precio_base: newPrecioBase,
      precio_final: inheritPrecio ?? newPrecioBase,
      metodo_pago: "efectivo",
      _audit: {
        prev_descuento_id: old.descuento_id,
        prev_precio_final: old.precio_final,
        decision: discountDecision,
      },
    });
  }

  if (dryRun) {
    return new Response(JSON.stringify({
      dryRun: true,
      target,
      totalCandidates: candidates?.length || 0,
      afterFilters: eligible.length,
      willRenew: renewals.length,
      willSkip: skipped.length,
      renewals,
      skipped,
      excluded: {
        con_baja: Array.from(bajaOpen),
        con_pausa: Array.from(pausaOpen),
      },
    }, null, 2), { headers: { ...cors, "Content-Type": "application/json" } });
  }

  // 4) Ejecutar: marcar vieja 'finalizada' (paga y cerrada) + insertar nueva + encolar mail
  // Precargar plantilla renewal_pending (una sola vez) para wiring desde DB
  const { data: tplRow } = await supabase
    .from("email_templates")
    .select("subject, html_body, is_active")
    .eq("key", "renewal_pending")
    .maybeSingle();
  const renewalTpl = tplRow?.is_active === false ? null : tplRow;

  const SENDER_DOMAIN = "notify.reybaud-app.com";
  const FROM_NAME = "Reybaud Ciclismo";
  const SITE_URL = "https://reybaud-app.com";

  const fmtDateAR = (iso: string) => {
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  };
  const fmtMoney = (n: number | null, currency?: string) => {
    if (n == null) return "-";
    const cur = (currency || "ARS").toUpperCase();
    const symbol = cur === "USD" ? "US$" : cur === "EUR" ? "€" : "$";
    return `${symbol}${new Intl.NumberFormat("es-AR").format(Number(n))}`;
  };
  const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
  const interpolate = (s: string, vars: Record<string, string>) =>
    s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);

  const results: any[] = [];
  for (const r of renewals) {
    // insertar nueva
    const { data: newSub, error: insErr } = await supabase
      .from("suscripciones")
      .insert({
        alumno_id: r.alumno_id,
        plan_id: r.plan_id,
        fecha_inicio: r.fecha_inicio,
        fecha_fin: r.fecha_fin,
        estado: r.estado,
        origen_registro: r.origen_registro,
        auto_renovacion: r.auto_renovacion,
        descuento_id: r.descuento_id,
        precio_base: r.precio_base,
        precio_final: r.precio_final,
        metodo_pago: r.metodo_pago,
      })
      .select("id")
      .single();

    if (insErr) {
      console.error("[renew-monthly-subs] insert error", { old: r.old_sub_id, err: insErr });
      results.push({ old_sub_id: r.old_sub_id, ok: false, error: insErr.message });
      continue;
    }

    // Auditoría del tratamiento del descuento en la renovación
    try {
      await supabase.from("audit_log").insert({
        action: "subscription_renewal_discount",
        entity_type: "suscripciones",
        entity_id: newSub.id,
        metadata: {
          old_sub_id: r.old_sub_id,
          alumno_id: r.alumno_id,
          plan_id: r.plan_id,
          new_period: { fecha_inicio: r.fecha_inicio, fecha_fin: r.fecha_fin },
          prev_descuento_id: r._audit?.prev_descuento_id ?? null,
          prev_precio_final: r._audit?.prev_precio_final ?? null,
          new_descuento_id: r.descuento_id,
          new_precio_base: r.precio_base,
          new_precio_final: r.precio_final,
          decision: r._audit?.decision ?? "unknown",
        },
      });
    } catch (e) {
      console.warn("[renew-monthly-subs] audit_log insert failed", e);
    }

    // Cerrar la vieja como 'finalizada' (paga + vencida). Llegó acá sólo si estaba
    // pagada, así que el período es cobrado: 'vencida' queda sólo para impagos,
    // que marcan las otras rutinas del sistema.
    const { error: updErr } = await supabase
      .from("suscripciones")
      .update({ estado: "finalizada" })
      .eq("id", r.old_sub_id);

    if (updErr) {
      console.error("[renew-monthly-subs] update old error", { old: r.old_sub_id, err: updErr });
      results.push({ old_sub_id: r.old_sub_id, new_sub_id: newSub.id, ok: false, error: updErr.message });
      continue;
    }

    // Encolar mail renewal_pending (best-effort, no bloquea si falla)
    let emailQueued = false;
    if (renewalTpl) {
      try {
        const { data: alumno } = await supabase
          .from("alumnos")
          .select("nombre, apellido, email")
          .eq("id", r.alumno_id)
          .maybeSingle();
        const to = (alumno as any)?.email;
        if (to) {
          // Fetch plan info for currency
          const { data: plan } = await supabase
            .from("planes")
            .select("nombre, moneda")
            .eq("id", r.plan_id)
            .maybeSingle();
          const vars = {
            alumno_nombre: escapeHtml(`${(alumno as any).nombre || ""}`.trim() || "hola"),
            plan_nombre: escapeHtml((plan as any)?.nombre || "tu plan"),
            fecha_inicio: fmtDateAR(r.fecha_inicio),
            fecha_fin: fmtDateAR(r.fecha_fin),
            monto: fmtMoney(r.precio_final, (plan as any)?.moneda),
            link_pago: `${SITE_URL}/planes`,
          };
          const subject = interpolate(renewalTpl.subject, vars);
          const html = interpolate(renewalTpl.html_body, vars);
          const messageId = `renewal-pending-${newSub.id}`;
          const { error: enqErr } = await sendLegacyEmailPayload({
              message_id: messageId,
              to, from: `${FROM_NAME} <notificaciones@${SENDER_DOMAIN}>`,
              sender_domain: SENDER_DOMAIN,
              subject, html,
              text: `Tu plan ${vars.plan_nombre} se renovó. Regularizá antes del 5.`,
              purpose: "transactional", label: "renewal_pending",
              idempotency_key: messageId,
              queued_at: new Date().toISOString(),
            }, supabase);
          emailQueued = !enqErr;
          if (enqErr) console.warn("[renew-monthly-subs] enqueue email failed", { new_sub: newSub.id, err: enqErr.message });
        }
      } catch (e) {
        console.warn("[renew-monthly-subs] email step threw", e);
      }
    }

    results.push({ old_sub_id: r.old_sub_id, new_sub_id: newSub.id, ok: true, emailQueued });
  }


  console.log("[renew-monthly-subs] done", {
    target, renewed: results.filter(x => x.ok).length, failed: results.filter(x => !x.ok).length, skipped: skipped.length,
  });

  return new Response(JSON.stringify({
    target,
    processed: results.length,
    renewed: results.filter(x => x.ok).length,
    failed: results.filter(x => !x.ok).length,
    skipped: skipped.length,
    results,
    skipped_detail: skipped,
  }), { headers: { ...cors, "Content-Type": "application/json" } });
});
