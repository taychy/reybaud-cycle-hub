// Plantilla y fechas del recordatorio mensual. Módulo puro (sin Deno ni red) para poder probarlo.
export const AR_TZ = "America/Argentina/Buenos_Aires";
export const WHATSAPP_URL = "https://wa.me/5491140312299";
const MONTHS_ES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];

export interface PendienteRow {
  suscripcion_id: string;
  plan_nombre: string | null;
  periodo_inicio: string | null;
  periodo_fin: string | null;
  importe?: number | string | null;
  saldo: number | string;
  moneda: string | null;
  es_historica: boolean;
}

/** Fecha de hoy en Buenos Aires. */
export function arToday(now: Date): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: AR_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (t: string) => parseInt(parts.find((p) => p.type === t)?.value ?? "0", 10);
  return { y: get("year"), m: get("month"), d: get("day") };
}

/** Ventana de la tarea programada: día 25, de 10:00 a 10:59 de Buenos Aires (cron «0 13 25 * *»). */
export function isScheduledWindow(now: Date): boolean {
  const hour = parseInt(new Intl.DateTimeFormat("en-GB", { timeZone: AR_TZ, hour: "2-digit", hour12: false }).format(now), 10);
  return arToday(now).d === 25 && hour === 10;
}

/**
 * Fecha límite (día 28) y mes al que aplican los cambios, siempre en Buenos Aires.
 * Si el 28 de este mes ya pasó, se usa el del mes siguiente: nunca una fecha vencida.
 */
export function reminderDates(now: Date) {
  const t = arToday(now);
  let y = t.y, m = t.m;
  if (t.d > 28) { m += 1; if (m > 12) { m = 1; y += 1; } }
  const probe = new Date(Date.UTC(y, m - 1, 28, 15, 0, 0));
  const weekday = new Intl.DateTimeFormat("es-AR", { timeZone: AR_TZ, weekday: "long" }).format(probe);
  const deadlineText = `${weekday} 28/${String(m).padStart(2, "0")}`;
  const nm = m === 12 ? 1 : m + 1;
  const ny = m === 12 ? y + 1 : y;
  return {
    deadlineText,
    nextMonth: `${MONTHS_ES[nm - 1]} ${ny}`,
    nextMonthName: MONTHS_ES[nm - 1],
    runTag: `${t.y}-${String(t.m).padStart(2, "0")}`,
    monthStartISO: `${t.y}-${String(t.m).padStart(2, "0")}-01`,
  };
}

/**
 * Solo se reclama por mail un saldo real > 0 con período identificable (inicio y fin) y en pesos.
 * Sin corte por antigüedad. Lo que no cumple no se reclama por mail: se ve en el portal.
 */
export function claimablePendientes(rows: PendienteRow[] | null | undefined): PendienteRow[] {
  const iso = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v);
  return (rows ?? []).filter((r) =>
    Number(r.saldo) > 0.01 && iso(r.periodo_inicio) && iso(r.periodo_fin) &&
    String(r.moneda ?? "").toUpperCase() === "ARS" && !!r.suscripcion_id);
}

/**
 * Deuda ficticia para el envío de prueba: mes en curso completo, en pesos, con un identificador que no
 * pertenece a nadie. Pasa por los mismos filtros que una deuda real (no se relaja ninguno).
 */
export function testDebtFixture(now: Date): PendienteRow[] {
  const t = arToday(now);
  const mm = String(t.m).padStart(2, "0");
  const last = new Date(Date.UTC(t.y, t.m, 0)).getUTCDate();
  return [{
    suscripcion_id: "00000000-0000-0000-0000-000000000000", plan_nombre: "Plan de ejemplo",
    periodo_inicio: `${t.y}-${mm}-01`, periodo_fin: `${t.y}-${mm}-${String(last).padStart(2, "0")}`,
    importe: 1000, saldo: 1000, moneda: "ARS", es_historica: false,
  }];
}

export function formatMoney(amount: number | string, moneda?: string | null): string {
  const n = Number(amount) || 0;
  const cur = (moneda || "ARS").toUpperCase();
  const txt = n.toLocaleString("es-AR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
  return cur === "ARS" ? `$ ${txt} ARS` : `${cur} ${txt}`;
}

const dmy = (iso: string) => { const [y, m, d] = iso.substring(0, 10).split("-"); return `${d}/${m}/${y.slice(-2)}`; };

/** "noviembre 2026" si es un mes calendario completo; si no, el rango de fechas. */
export function formatPeriodo(inicio: string | null, fin: string | null): string {
  if (inicio && fin) {
    const [y1, m1, d1] = inicio.substring(0, 10).split("-").map(Number);
    const [y2, m2, d2] = fin.substring(0, 10).split("-").map(Number);
    const lastDay = new Date(Date.UTC(y1, m1, 0)).getUTCDate();
    if (y1 === y2 && m1 === m2 && d1 === 1 && d2 === lastDay) return `${MONTHS_ES[m1 - 1]} ${y1}`;
    return `${dmy(inicio)} al ${dmy(fin)}`;
  }
  if (fin) return `hasta el ${dmy(fin)}`;
  return "período sin fecha";
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export interface ReminderEmailInput {
  nombre: string;
  now: Date;
  appUrl: string;
  /** Tiene al menos un plan vigente (misma regla que la pantalla Alumnos). */
  hasPlan: boolean;
  /** Filas de alumno_mensualidades_pendientes; se filtran acá con claimablePendientes. */
  pendientes?: PendienteRow[] | null;
}

export function buildReminderEmail(input: ReminderEmailInput): { subject: string; html: string; debtCount: number } {
  const { deadlineText, nextMonth, nextMonthName } = reminderDates(input.now);
  const app = input.appUrl.replace(/\/+$/, "");
  const nombre = esc((input.nombre || "").trim().split(/\s+/)[0] || "");
  const debts = claimablePendientes(input.pendientes);
  const link = (action: string) => `${app}/alumno/pagos?action=${action}`;
  const subject = input.hasPlan
    ? `Tu plan de ${nextMonthName}: cambios, pausas o bajas hasta el ${deadlineText}`
    : `Tus opciones para entrenar en ${nextMonth}`;

  const font = "font-family:Arial,Helvetica,sans-serif;";
  const p = (html: string) => `<p style="${font}font-size:16px;line-height:1.6;color:#1a1a1a;margin:0 0 16px;">${html}</p>`;
  const secondary = (href: string, label: string) =>
    `<a href="${href}" style="${font}display:block;border:1px solid #d4d4d8;border-radius:10px;padding:13px 16px;margin:0 0 10px;color:#1a1a1a;text-decoration:none;font-size:15px;font-weight:600;text-align:center;">${label}</a>`;

  const intro = input.hasPlan
    ? p(`Si para <strong>${nextMonth}</strong> querés cambiar de plan, pausar o pedir la baja, avisanos hasta el <strong>${deadlineText}</strong>. Así organizamos los grupos con tiempo.`) +
      p(`Si querés seguir igual, no tenés que hacer ningún cambio en tu plan.`)
    : p(`Hoy no vemos un plan vigente a tu nombre. Si querés entrenar en <strong>${nextMonth}</strong>, podés elegir tu plan desde la app o escribirnos y lo vemos juntos.`);

  const debtBlock = debts.length === 0 ? "" : `
    <div style="border:1px solid #fdba74;background:#fff7ed;border-radius:12px;padding:16px;margin:24px 0 0;">
      <p style="${font}font-size:15px;font-weight:700;color:#9a3412;margin:0 0 10px;">${debts.length === 1 ? "Tenés una mensualidad pendiente" : "Tenés mensualidades pendientes"}</p>
      ${debts.map((d) => `
      <div style="${font}font-size:15px;line-height:1.5;color:#1a1a1a;margin:0 0 10px;">
        <strong>${esc(d.plan_nombre || "Mensualidad")}</strong> · ${formatPeriodo(d.periodo_inicio, d.periodo_fin)}<br/>
        Saldo pendiente: <strong>${formatMoney(d.saldo, d.moneda)}</strong>
      </div>
      <a href="${app}/alumno/pagos?action=pagar&amp;sub=${encodeURIComponent(d.suscripcion_id)}" style="${font}display:block;background:#9a3412;color:#ffffff;border-radius:10px;padding:13px 16px;margin:0 0 14px;text-decoration:none;font-size:15px;font-weight:700;text-align:center;">Ver este pendiente</a>`).join("")}
      <p style="${font}font-size:13px;line-height:1.5;color:#7c2d12;margin:10px 0 0;">Si ya lo pagaste, escribinos por WhatsApp y lo revisamos.</p>
    </div>`;

  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${esc(subject)}</title></head>
<body style="background:#ffffff;margin:0;padding:0;">
  <div style="max-width:520px;margin:0 auto;padding:0 20px 28px;">
    <div style="border-bottom:3px solid #E8832A;padding:22px 0 12px;margin:0 0 22px;">
      <span style="font-family:'Oswald',Arial,sans-serif;font-size:18px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#1a1a1a;">Ciclismo Reybaud</span>
    </div>
    ${p(nombre ? `Hola ${nombre}:` : "Hola:")}
    ${intro}
    <a href="${link("gestionar")}" style="${font}display:block;background:#E8832A;color:#ffffff;border-radius:10px;padding:15px 16px;margin:22px 0 12px;text-decoration:none;font-size:16px;font-weight:700;text-align:center;">${input.hasPlan ? "Gestionar mi plan" : "Ver planes y pagos"}</a>
    ${input.hasPlan ? secondary(link("cambiar-plan"), "Cambiar de plan") + secondary(link("pausa"), "Pausar") : ""}
    ${secondary(link("baja"), "Solicitar baja de la escuela")}
    <p style="${font}font-size:13px;line-height:1.5;color:#666666;margin:4px 0 0;">Ningún botón aplica cambios por sí solo: en la app ves el detalle y confirmás vos.</p>
    ${debtBlock}
    <p style="${font}font-size:14px;line-height:1.6;color:#444444;margin:26px 0 0;padding-top:16px;border-top:1px solid #eeeeee;">
      Necesitás ayuda? Escribinos por <a href="${WHATSAPP_URL}" style="color:#E8832A;font-weight:700;">WhatsApp</a>.
    </p>
    <p style="${font}font-size:12px;line-height:1.5;color:#888888;margin:10px 0 0;">Enviamos este aviso una vez por mes a los alumnos activos de la escuela.</p>
  </div>
</body></html>`;
  return { subject, html, debtCount: debts.length };
}
