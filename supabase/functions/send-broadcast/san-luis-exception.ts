// Excepción única a la regla de 7 días autorizada por Tay para la campaña de San Luis del 26/12/2026.
// Vale solo ese día (Buenos Aires), en modo comercial, audiencia marketing general con opt-in,
// con el motivo, el asunto y la plantilla exactos. Vista previa y envío calculan el mismo público en vivo.
// No relaja supresiones, bajas, revalidación previa a Brevo ni el antirreenvío: se aplica encima de ellos.
export const SL = {
  reason: "Excepción única autorizada por Tay para San Luis 26/12/2026 tras RELEVO",
  subject: "Dopamina barata o dopamina ganada?",
  templateId: "f66e9ea7-2ceb-4cb5-850a-9b927a22e688",
  day: "2026-12-26",
  eventIds: ["408a8eb8-fb62-4a50-ad6d-040bd5716797", "5380df24-6bbf-4d25-81cd-a1ab2b41bd94"],
  relevoTags: [
    "569b741c-2409-4453-a212-3b445819cb26",
    "9af3e95d-ddcf-4d66-8799-7554d0b4dae1",
    "eca8bc9e-cf58-4f4a-9ee6-b5a2b385025c",
  ],
  relevoSince: "2026-12-23T03:26:00Z",
  testAlumnoIds: [
    "6e974711-1828-4118-9b8b-2854d806a16e",
    "e08bde18-a452-4626-9c77-ea9494cdf7d4",
    "27518adb-c730-408e-be0a-ecdb0638b35e",
  ],
  testEmails: ["test@gmail.com"],
  // Eventos de Brevo que dejan a la persona fuera de esta campaña.
  blockingEvents: ["blocked", "hardBounces", "spam", "invalid", "unsubscribed"],
} as const;

const GATE_ERROR = "La excepción de San Luis solo vale el 26/12/2026 (Buenos Aires), en envío comercial a marketing general con opt-in, con el asunto y la plantilla autorizados.";
const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();
const flat = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();
const none = (a: unknown) => !Array.isArray(a) || a.length === 0;

export const buenosAiresDay = (ms: number) => new Date(ms - 3 * 3600_000).toISOString().slice(0, 10);

/** La excepción se identifica por el motivo exacto (la vista previa no lleva asunto). */
export function isSanLuisException(f: any): boolean {
  return !!f?.marketing_ignore_frequency && String(f?.marketing_frequency_reason ?? "").trim() === SL.reason;
}

/** Error si el pedido se sale de lo autorizado; null si puede seguir. */
export function sanLuisGateError(f: any, mode: string, subject: string | undefined, nowMs: number): string | null {
  const aud = Array.isArray(f.audience) ? f.audience : ["students"];
  const ok =
    buenosAiresDay(nowMs) === SL.day &&
    aud.length === 1 && aud[0] === "marketing" &&
    (f.tipo_envio ?? "comercial") === "comercial" &&
    !f.marketing_include_opt_out &&
    none(f.marketing_tipos) && none(f.marketing_tags) && none(f.marketing_contact_ids) &&
    none(f.alumno_ids) && none(f.coach_ids) && none(f.waitlist_event_ids) &&
    !f.rsvp_event_id && !f.date_poll_slug &&
    (mode === "preview_count" || (mode === "send" && String(subject ?? "").trim() === SL.subject));
  return ok ? null : GATE_ERROR;
}

/** El contenido enviado debe ser el de la plantilla autorizada, leída en el momento. */
export function templateMismatch(tpl: any, subject: string | undefined, contentHtml: string | undefined): string | null {
  if (!tpl) return "No se pudo leer la plantilla autorizada; no se envía.";
  if (String(tpl.subject ?? "").trim() !== SL.subject || String(subject ?? "").trim() !== SL.subject) return GATE_ERROR;
  if (flat(tpl.content_html) !== flat(contentHtml)) return "El contenido no coincide con la plantilla autorizada para esta excepción.";
  return null;
}

export interface SlData {
  contacts: any[];      // marketing_contacts (todos)
  alumnos: any[];       // id, email, fusionada_en, emails_adicionales
  reservations: any[];  // de los dos eventos
  participants: any[];  // event_participants de esas reservas
  externals: any[];     // event_external_participants de esas reservas
  brevoBlocked: Set<string>; // emails con bloqueo, queja, rebote duro o baja en los envíos de RELEVO
}

export interface SlResult { allowed: Set<string>; counts: Record<string, number> }

const isLive = (r: any) => r.reservation_status !== "cancelada" && r.estado !== "cancelada" && !r.cancelled_at;

/** Decisión pura: emails habilitados para esta campaña, uno por persona. */
export function computeSanLuisAudience(d: SlData): SlResult {
  const byId = new Map<string, any>(d.alumnos.map((a) => [a.id, a]));
  const rootOf = (id: string | null | undefined): string | null => {
    let cur = id ? byId.get(id) : null;
    for (let i = 0; cur && i < 6; i++) {
      if (!cur.fusionada_en) return cur.id;
      cur = byId.get(cur.fusionada_en);
    }
    return null;
  };
  const emailPids = new Map<string, Set<string>>(), pidEmails = new Map<string, Set<string>>(), principal = new Set<string>();
  for (const a of d.alumnos) {
    const pid = rootOf(a.id);
    if (!pid) continue;
    const add = (raw: unknown, main: boolean) => {
      const e = norm(raw);
      if (!e) return;
      (emailPids.get(e) ?? emailPids.set(e, new Set()).get(e)!).add(pid);
      (pidEmails.get(pid) ?? pidEmails.set(pid, new Set()).get(pid)!).add(e);
      if (main) principal.add(`${pid}|${e}`);
    };
    add(a.email, true);
    for (const x of a.emails_adicionales || []) add(x, false);
  }
  const pidOf = (c: any): string | null => {
    const linked = rootOf(c.alumno_id ?? c.source_alumno_id);
    if (linked) return linked;
    const s = emailPids.get(norm(c.email));
    return s?.size ? [...s].sort()[0] : null;
  };
  const cs = d.contacts.map((c) => ({ ...c, email: norm(c.email), pid: pidOf(c) }));

  const live = d.reservations.filter(isLive);
  const liveIds = new Set(live.map((r) => r.id));
  const resPids = new Set<string>(), resEmails = new Set<string>();
  for (const r of live) {
    const p = rootOf(r.alumno_id);
    if (p) { resPids.add(p); for (const e of pidEmails.get(p) || []) resEmails.add(e); }
    if (norm(r.external_email)) resEmails.add(norm(r.external_email));
  }
  const partIds = new Set(live.map((r) => r.event_participant_id).filter(Boolean));
  for (const p of d.participants) if ((liveIds.has(p.event_reservation_id) || partIds.has(p.id)) && norm(p.email)) resEmails.add(norm(p.email));
  const extIds = new Set(live.map((r) => r.external_participant_id).filter(Boolean));
  for (const x of d.externals) if (extIds.has(x.id) && norm(x.email)) resEmails.add(norm(x.email));
  // Personas alcanzadas por el mail de una reserva (aunque escriban desde otra dirección).
  for (const c of cs) if (c.pid && resEmails.has(c.email)) resPids.add(c.pid);
  for (const e of [...resEmails]) for (const p of emailPids.get(e) || []) resPids.add(p);

  const testPids = new Set(SL.testAlumnoIds.map((id) => rootOf(id)).filter(Boolean) as string[]);
  const testEmails = new Set<string>(SL.testEmails);
  for (const p of testPids) for (const e of pidEmails.get(p) || []) testEmails.add(e);

  const outEmails = new Set<string>(), outPids = new Set<string>();
  for (const c of cs) if (c.opt_out_at) { outEmails.add(c.email); if (c.pid) outPids.add(c.pid); }

  const brevoPids = new Set<string>();
  for (const e of d.brevoBlocked) for (const p of emailPids.get(e) || []) brevoPids.add(p);
  for (const c of cs) if (c.pid && d.brevoBlocked.has(c.email)) brevoPids.add(c.pid);

  const counts: Record<string, number> = { base: 0, baja_expresa: 0, prueba: 0, reserva_vigente: 0, duplicado_persona: 0, antes_bloqueos_brevo: 0, brevo: 0, elegibles: 0 };
  let rows = cs.filter((c) => c.opt_in_marketing === true && !c.opt_out_at && c.email.includes("@") && !/\.invalid$/.test(c.email));
  counts.base = rows.length;
  const step = (key: string, keep: (c: any) => boolean) => {
    const next = rows.filter(keep);
    counts[key] = rows.length - next.length;
    rows = next;
  };
  step("baja_expresa", (c) => !outEmails.has(c.email) && !(c.pid && outPids.has(c.pid)));
  step("prueba", (c) => !testEmails.has(c.email) && !(c.pid && testPids.has(c.pid)));
  step("reserva_vigente", (c) => !resEmails.has(c.email) && !(c.pid && resPids.has(c.pid)));
  // Una vez por persona y por email: primero el email principal de la ficha.
  const rank = (c: any) => (c.pid && principal.has(`${c.pid}|${c.email}`) ? 0 : 1) * 2 + (c.es_email_secundario ? 1 : 0);
  rows.sort((a, b) => rank(a) - rank(b) || String(a.id).localeCompare(String(b.id)));
  const seen = new Set<string>();
  step("duplicado_persona", (c) => {
    const k = c.pid ? `p:${c.pid}` : `e:${c.email}`;
    if (seen.has(k) || seen.has(`e:${c.email}`)) return false;
    seen.add(k); seen.add(`e:${c.email}`);
    return true;
  });
  counts.antes_bloqueos_brevo = rows.length;
  step("brevo", (c) => !d.brevoBlocked.has(c.email) && !(c.pid && brevoPids.has(c.pid)));
  counts.elegibles = rows.length;
  return { allowed: new Set(rows.map((c) => c.email)), counts };
}

/** Emails bloqueados, con queja, rebote duro o baja en los envíos de RELEVO. Lectura completa o error. */
export function blockedFromEvents(events: any[], tag: string): Set<string> {
  if (!events.some((e) => e.event === "requests")) throw new Error(`Lectura de Brevo incompleta para la etiqueta ${tag}`);
  const since = Date.parse(SL.relevoSince), out = new Set<string>();
  for (const e of events) {
    if (!(SL.blockingEvents as readonly string[]).includes(e.event)) continue;
    if (Date.parse(e.date) < since) continue;
    if (norm(e.email)) out.add(norm(e.email));
  }
  return out;
}

export async function loadBrevoBlocked(getJson: (path: string) => Promise<any>, nowMs: number): Promise<Set<string>> {
  const out = new Set<string>();
  const end = new Date(nowMs).toISOString().slice(0, 10);
  for (const tag of SL.relevoTags) {
    const events: any[] = [];
    for (let offset = 0; ; offset += 2500) {
      const d = await getJson(`/smtp/statistics/events?tags=${tag}&startDate=2026-12-22&endDate=${end}&limit=2500&offset=${offset}&sort=asc`);
      const page = Array.isArray(d?.events) ? d.events : [];
      events.push(...page);
      if (page.length < 2500) break;
    }
    for (const e of blockedFromEvents(events, tag)) out.add(e);
  }
  return out;
}

/** Lecturas completas por páginas; cualquier error corta el envío. */
export async function loadSanLuisData(admin: any, getJson: (path: string) => Promise<any>, nowMs: number): Promise<SlData> {
  const all = async (make: () => any) => {
    const acc: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await make().order("id").range(from, from + 999);
      if (error) throw error;
      acc.push(...(data || []));
      if ((data || []).length < 1000) return acc;
    }
  };
  const [contacts, alumnos, reservations, brevoBlocked] = await Promise.all([
    all(() => admin.from("marketing_contacts").select("id, email, opt_in_marketing, opt_out_at, alumno_id, source_alumno_id, es_email_secundario")),
    all(() => admin.from("alumnos").select("id, email, fusionada_en, emails_adicionales")),
    all(() => admin.from("event_reservations")
      .select("id, alumno_id, reservation_status, estado, cancelled_at, external_email, external_participant_id, event_participant_id")
      .in("event_id", [...SL.eventIds])),
    loadBrevoBlocked(getJson, nowMs),
  ]);
  const [participants, externals] = await Promise.all([
    all(() => admin.from("event_participants").select("id, email, event_reservation_id").in("event_id", [...SL.eventIds])),
    (async () => {
      const ids = [...new Set(reservations.map((r: any) => r.external_participant_id).filter(Boolean))];
      return ids.length ? all(() => admin.from("event_external_participants").select("id, email").in("id", ids)) : [];
    })(),
  ]);
  if (!contacts.length || !alumnos.length) throw new Error("Lectura de contactos incompleta; no se envía.");
  return { contacts, alumnos, reservations, participants, externals, brevoBlocked };
}
