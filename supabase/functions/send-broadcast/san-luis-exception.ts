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
  contacts: any[];      // marketing_contacts (todos, con o sin opt-in)
  alumnos: any[];       // fichas, incluidas las fusionadas
  aliases?: any[];      // alumno_auth_aliases
  reservations: any[];  // de los dos eventos (Full y Mini)
  participants: any[];  // event_participants de esos eventos
  externals: any[];     // event_external_participants
  suppressed?: any[];   // suppressed_emails
  brevoBlocked: Set<string>; // emails con bloqueo, queja, rebote duro o baja en los envíos de RELEVO
}

export interface SlResult { allowed: Set<string>; counts: Record<string, number> }

const isLive = (r: any) => r.reservation_status !== "cancelada" && r.estado !== "cancelada" && !r.cancelled_at;
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
export const validEmail = (e: string) => EMAIL_RE.test(e) && !e.includes("..") && !/\.invalid$/.test(e);

const fakeDigits = (d: string) =>
  /^(\d)\1+$/.test(d) || /(\d)\1{6}$/.test(d) || /1234567|7654321|0123456/.test(d);

/** Clave de teléfono completo y fiable (AR con o sin 54, 9, 0 y 15); null si es corto, ambiguo o ficticio. */
export function phoneKey(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!s || /[a-z]/i.test(s) || /[\/;,|]/.test(s)) return null; // texto o más de un número en el campo
  const intl = /^(\+|00)/.test(s);
  let d = s.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (intl && !d.startsWith("54")) return d.length >= 10 && d.length <= 15 && !fakeDigits(d) ? `i${d}` : null;
  if (d.startsWith("54") && d.length >= 12) d = d.slice(2);
  if (d.startsWith("0")) d = d.slice(1);
  if (d.startsWith("9") && d.length >= 11) d = d.slice(1);
  if (d.startsWith("0")) d = d.slice(1);
  if (d.length === 12) {
    for (const n of [2, 3, 4]) if (d.slice(n, n + 2) === "15") { d = d.slice(0, n) + d.slice(n + 2); break; }
  }
  return d.length === 10 && !fakeDigits(d) ? `ar${d}` : null;
}

const GENERIC = new Set(["sin", "nombre", "cliente", "contacto", "test", "prueba", "alumno", "invitado", "usuario", "anonimo", "na"]);
/** Nombre y apellido completos normalizados; null si falta una parte o es genérico (p. ej. «CR1»). */
export function nameKey(nombre: unknown, apellido: unknown): string | null {
  const raw = `${nombre ?? ""} ${apellido ?? ""}`;
  if (/\d/.test(raw)) return null;
  const t = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-zñ]+/).filter(Boolean);
  if (t.length < 2 || t.some((x) => x.length < 2 || GENERIC.has(x)) || t.join("").length < 7) return null;
  return [...new Set(t)].sort().join(" ");
}

/** Etiqueta completa de agenda para la cuarentena de esta campaña; admite un sufijo CR1, no un CR1 solo. */
const agendaLabelKey = (nombre: unknown, apellido: unknown): string | null => {
  const t = `${nombre ?? ""} ${apellido ?? ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().split(/[^a-zñ0-9]+/).filter(Boolean);
  if (t.length < 2) return null;
  const core = /^cr\d+$/.test(t[t.length - 1]) ? t.slice(0, -1) : t;
  if (!core.length || core.some((x) => /\d/.test(x) || x.length < 2 || GENERIC.has(x)) || core.join("").length < 4) return null;
  return t.join(" ");
};

/** Local argentino de 8 dígitos, con prefijo 54/9 opcional; nunca es una identidad por sí solo. */
const agendaLocalPhoneKey = (raw: unknown): string | null => {
  const s = String(raw ?? "").trim();
  if (!s || /[a-z]/i.test(s) || /[\/;,|]/.test(s)) return null;
  const intl = /^(\+|00)/.test(s);
  let d = s.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (intl && !d.startsWith("54")) return null;
  if (d.startsWith("54")) {
    d = d.slice(2);
    if (d.startsWith("9")) d = d.slice(1);
  }
  return d.length === 8 && !fakeDigits(d) ? `local${d}` : null;
};

/** Un teléfono repetido en demasiados registros distintos no identifica a una persona. */
const MAX_PHONE_OWNERS = 6;

/**
 * Decisión pura: emails habilitados para esta campaña, uno por persona.
 * Las identidades se unen de forma transitiva por ficha raíz, correos (principal, adicionales y alias),
 * vínculos de participante/reserva y teléfono completo fiable. Si cualquier dirección de la persona
 * tiene baja, supresión, bloqueo de Brevo, reserva vigente o es de prueba, se excluye el grupo entero.
 * No modifica datos: solo decide el público de esta campaña.
 */
export function computeSanLuisAudience(d: SlData): SlResult {
  const byId = new Map<string, any>(d.alumnos.map((a) => [a.id, a]));
  const rootOf = (id: string | null | undefined): string | null => {
    let cur = id ? byId.get(id) : null;
    for (let i = 0; cur && i < 8; i++) {
      const next = cur.fusionada_en ? byId.get(cur.fusionada_en) : null;
      if (!next) return cur.id;
      cur = next;
    }
    return cur?.id ?? null;
  };

  // --- Unión transitiva de identidades ---
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.has(r) && parent.get(r) !== r) r = parent.get(r)!;
    if (!parent.has(r)) parent.set(r, r);
    for (let c = x; c !== r;) { const n = parent.get(c)!; parent.set(c, r); c = n; }
    return r;
  };
  const union = (a: string | null, b: string | null) => {
    if (!a || !b) return;
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb);
  };
  const E = (raw: unknown) => { const e = norm(raw); return e ? `e:${e}` : null; };
  const A = (id: unknown) => { const r = rootOf(id as string); return r ? `a:${r}` : null; };
  const phoneLinks: [string, string][] = [];
  const names: [string, string][] = [];
  const agendaBuckets = new Map<string, any[]>();
  const phone = (node: string | null, raw: unknown) => { const k = phoneKey(raw); if (node && k) phoneLinks.push([k, node]); };
  const name = (node: string | null, n: unknown, a: unknown) => { const k = nameKey(n, a); if (node && k) names.push([k, node]); };

  const principal = new Map<string, number>(); // email principal de ficha raíz → 0 activa, 1 otra
  for (const a of d.alumnos) {
    const node = A(a.id);
    if (!node) continue;
    union(node, E(a.email));
    for (const x of a.emails_adicionales || []) union(node, E(x));
    phone(node, a.telefono);
    name(node, a.nombre, a.apellido);
    if (!a.fusionada_en && norm(a.email)) principal.set(norm(a.email), norm(a.estado) === "activo" ? 0 : 1);
  }
  for (const al of d.aliases || []) union(A(al.alumno_id), E(al.email));
  for (const x of d.externals) {
    const node = `x:${x.id}`;
    union(node, E(x.email));
    phone(node, x.telefono);
    name(node, x.nombre, x.apellido);
  }
  const liveNodes: string[] = [];
  const liveIds = new Set<string>();
  for (const r of d.reservations) {
    const node = `r:${r.id}`;
    union(node, A(r.alumno_id));
    union(node, E(r.external_email));
    if (r.external_participant_id) union(node, `x:${r.external_participant_id}`);
    name(node, r.external_first_name, r.external_last_name);
    if (isLive(r)) {
      liveIds.add(r.id);
      liveNodes.push(node);
      if (r.event_participant_id) union(node, `p:${r.event_participant_id}`);
    }
  }
  for (const p of d.participants) {
    const node = `p:${p.id}`;
    union(node, E(p.email));
    name(node, p.first_name, p.last_name);
    if (p.event_reservation_id && liveIds.has(p.event_reservation_id)) union(node, `r:${p.event_reservation_id}`);
  }
  for (const c of d.contacts) {
    const node = `c:${c.id}`;
    union(node, E(c.email));
    union(node, A(c.alumno_id));
    union(node, A(c.source_alumno_id));
    if (c.source_event_participant_id) union(node, `p:${c.source_event_participant_id}`);
    phone(node, c.telefono);
    phone(node, c.telefono_normalizado);
    name(node, c.nombre, c.apellido);
    const label = agendaLabelKey(c.nombre, c.apellido), local = agendaLocalPhoneKey(c.telefono);
    if (label && local) {
      const k = `${label}|${local}`;
      (agendaBuckets.get(k) ?? agendaBuckets.set(k, []).get(k)!).push(c);
    }
  }
  // Teléfonos: se unen solo los que identifican a pocas personas (antes de unir por teléfono).
  const owners = new Map<string, Set<string>>();
  for (const [k, node] of phoneLinks) (owners.get(k) ?? owners.set(k, new Set()).get(k)!).add(find(node));
  let telefonosDescartados = 0;
  const okPhones = new Set<string>();
  for (const [k, o] of owners) { if (o.size > MAX_PHONE_OWNERS) telefonosDescartados++; else okPhones.add(k); }
  const gruposAntes = new Set(d.contacts.map((c) => find(`c:${c.id}`))).size;
  for (const [k, node] of phoneLinks) if (okPhones.has(k)) union(node, `t:${k}`);

  const groupPhones = new Map<string, Set<string>>(), groupNames = new Map<string, Set<string>>();
  for (const [k, node] of phoneLinks) if (okPhones.has(k)) { const g = find(node); (groupPhones.get(g) ?? groupPhones.set(g, new Set()).get(g)!).add(k); }
  for (const [k, node] of names) { const g = find(node); (groupNames.get(g) ?? groupNames.set(g, new Set()).get(g)!).add(k); }
  const hasPhone = (g: string) => !!groupPhones.get(g)?.size;

  // Cuarentena conservadora: misma etiqueta completa y mismo local de 8 dígitos. Si hay
  // teléfonos completos contradictorios, se conservan como personas distintas.
  const agendaKeys = new Map<string, string>();
  for (const [k, bucket] of agendaBuckets) {
    if (bucket.length < 2) continue;
    const full = new Set<string>();
    for (const c of bucket) for (const raw of [c.telefono, c.telefono_normalizado]) {
      const p = phoneKey(raw);
      if (p) full.add(p);
    }
    if (full.size > 1) continue;
    for (const c of bucket) agendaKeys.set(c.id, k);
  }

  // --- Motivos que excluyen al grupo completo ---
  const flag = (nodes: Iterable<string | null>) => { const s = new Set<string>(); for (const n of nodes) if (n) s.add(find(n)); return s; };
  const gBaja = flag(d.contacts.filter((c) => c.opt_out_at).map((c) => `c:${c.id}`));
  const gSup = flag((d.suppressed || []).map((x) => E(x.email)));
  const gBrevo = flag([...d.brevoBlocked].map((e) => E(e)));
  const gLive = flag(liveNodes);
  const gTest = flag([...SL.testAlumnoIds.map((id) => A(id) ?? `a:${id}`), ...SL.testEmails.map((e) => E(e))]);
  const blocked = new Set<string>([...gBaja, ...gSup, ...gTest, ...gLive, ...gBrevo]);
  const agendaBlocked = new Set<string>();
  for (const [k, bucket] of agendaBuckets) {
    if (!agendaKeys.has(bucket[0].id)) continue;
    const groups = new Set(bucket.map((c) => find(`c:${c.id}`)));
    if ([...groups].some((g) => blocked.has(g))) for (const g of groups) agendaBlocked.add(g);
  }

  const counts: Record<string, number> = {
    contactos_leidos: d.contacts.length, base: 0, baja_expresa: 0, supresion_local: 0, prueba: 0, reserva_vigente: 0,
    brevo: 0, cuarentena_agenda: 0, duplicado_persona: 0, homonimo_sin_corroborar: 0, elegibles: 0,
    unidos_por_telefono: 0, telefonos_descartados: telefonosDescartados,
  };
  let rows = d.contacts
    .map((c) => ({ ...c, email: norm(c.email), g: find(`c:${c.id}`) }))
    .filter((c) => c.opt_in_marketing === true && !c.opt_out_at && validEmail(c.email));
  counts.base = rows.length;
  const step = (key: string, keep: (c: any) => boolean) => {
    const next = rows.filter(keep);
    counts[key] = rows.length - next.length;
    rows = next;
  };
  step("baja_expresa", (c) => !gBaja.has(c.g));
  step("supresion_local", (c) => !gSup.has(c.g));
  step("prueba", (c) => !gTest.has(c.g));
  step("reserva_vigente", (c) => !gLive.has(c.g));
  step("brevo", (c) => !gBrevo.has(c.g));
  step("cuarentena_agenda", (c) => !agendaBlocked.has(c.g));
  // Una dirección por identidad: principal de ficha vigente, no secundario, con teléfono normalizado, id estable.
  const rank = (c: any) => (principal.get(c.email) ?? 2) * 4 + (c.es_email_secundario ? 2 : 0) + (c.telefono_normalizado ? 0 : 1);
  rows.sort((a, b) => rank(a) - rank(b) || String(a.id).localeCompare(String(b.id)));
  const seen = new Set<string>();
  const seenAgenda = new Set<string>();
  step("duplicado_persona", (c) => {
    const k = agendaKeys.get(c.id);
    if (seen.has(c.g) || (k && seenAgenda.has(k))) return false;
    seen.add(c.g);
    if (k) seenAgenda.add(k);
    return true;
  });

  // Mismo nombre y apellido sin teléfonos que corroboren: no se fusiona, pero el alternativo queda apartado.
  // Dos homónimos con teléfonos identificables y distintos son personas distintas y se conservan.
  const blockedByName = new Map<string, string[]>();
  for (const g of blocked) for (const k of groupNames.get(g) || []) (blockedByName.get(k) ?? blockedByName.set(k, []).get(k)!).push(g);
  const distinct = (a: string, b: string) => hasPhone(a) && hasPhone(b);
  const keptByName = new Map<string, string[]>();
  const order = (c: any) => (c.g.startsWith("a:") || principal.has(c.email) ? 0 : 2) + (hasPhone(c.g) ? 0 : 1);
  rows.sort((a, b) => order(a) - order(b) || rank(a) - rank(b) || String(a.id).localeCompare(String(b.id)));
  step("homonimo_sin_corroborar", (c) => {
    const ks = [...(groupNames.get(c.g) || [])];
    for (const k of ks) {
      if ((blockedByName.get(k) || []).some((b) => !distinct(c.g, b))) return false;
      if ((keptByName.get(k) || []).some((o) => !distinct(c.g, o))) return false;
    }
    for (const k of ks) (keptByName.get(k) ?? keptByName.set(k, []).get(k)!).push(c.g);
    return true;
  });
  counts.elegibles = rows.length;
  counts.unidos_por_telefono = gruposAntes - new Set(d.contacts.map((c) => find(`c:${c.id}`))).size;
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

/** Lecturas completas por páginas y verificadas contra el conteo exacto; cualquier diferencia o error corta. */
export async function loadSanLuisData(admin: any, getJson: (path: string) => Promise<any>, nowMs: number): Promise<SlData> {
  const all = async (label: string, make: (cols: string, opts?: any) => any, cols: string) => {
    const acc: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await make(cols).order("id").range(from, from + 999);
      if (error) throw error;
      acc.push(...(data || []));
      if ((data || []).length < 1000) break;
    }
    const { count, error } = await make("id", { count: "exact", head: true });
    if (error) throw error;
    if (count == null || count !== acc.length || new Set(acc.map((r) => r.id)).size !== acc.length) {
      throw new Error(`Lectura incompleta de ${label}; no se envía.`);
    }
    return acc;
  };
  const from = (t: string) => (cols: string, opts?: any) => admin.from(t).select(cols, opts);
  const ev = (t: string) => (cols: string, opts?: any) => admin.from(t).select(cols, opts).in("event_id", [...SL.eventIds]);
  const [contacts, alumnos, aliases, reservations, participants, externals, suppressed, brevoBlocked] = await Promise.all([
    all("contactos", from("marketing_contacts"),
      "id, email, nombre, apellido, telefono, telefono_normalizado, opt_in_marketing, opt_out_at, alumno_id, source_alumno_id, source_event_participant_id, es_email_secundario"),
    all("fichas", from("alumnos"), "id, email, nombre, apellido, telefono, estado, fusionada_en, emails_adicionales"),
    all("alias", from("alumno_auth_aliases"), "id, alumno_id, email"),
    all("reservas", ev("event_reservations"),
      "id, alumno_id, reservation_status, estado, cancelled_at, external_email, external_first_name, external_last_name, external_participant_id, event_participant_id"),
    all("participantes", ev("event_participants"), "id, email, first_name, last_name, event_reservation_id"),
    all("externos", from("event_external_participants"), "id, email, nombre, apellido, telefono"),
    all("supresiones", from("suppressed_emails"), "id, email"),
    loadBrevoBlocked(getJson, nowMs),
  ]);
  if (!contacts.length || !alumnos.length) throw new Error("Lectura de contactos incompleta; no se envía.");
  return { contacts, alumnos, aliases, reservations, participants, externals, suppressed, brevoBlocked };
}
