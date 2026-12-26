// Sincroniza los bloqueos permanentes de Brevo (bajas, rebotes duros, quejas) con suppressed_emails.
// Solo lectura en Brevo; en la base solo agrega: nunca desbloquea, borra, da de alta ni vuelve a habilitar.
// Un barrido por operación (vista previa, envío, reintento). Si la lectura falla o queda incompleta, corta.
export type SuppressionReason = "unsubscribe" | "bounce" | "complaint";

/** Código de Brevo → motivo local. Rebotes blandos y diferidos no están en esta lista: no suprimen. */
export const BREVO_REASON: Record<string, SuppressionReason> = {
  unsubscribedViaEmail: "unsubscribe",
  unsubscribedViaApi: "unsubscribe",
  unsubscribedViaMA: "unsubscribe",
  hardBounce: "bounce",
  contactFlaggedAsSpam: "complaint",
};

export const OPT_OUT_REASON_BREVO = "Baja registrada en Brevo";
export const TAG_BY_REASON: Record<Exclude<SuppressionReason, "unsubscribe">, string> = {
  bounce: "no_habilitado_rebote_duro",
  complaint: "no_habilitado_queja",
};
const SENDER_DOMAIN = "reybaud-app.com";
const PRIORITY: Record<SuppressionReason, number> = { complaint: 0, unsubscribe: 1, bounce: 2 };
const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();

export interface BrevoBlock { email: string; reason: SuppressionReason; code: string; blockedAt: string | null }

/** Lista completa de bloqueos (paginada). Lanza si la respuesta no trae todo lo que Brevo dice tener. */
export async function fetchBrevoBlocked(getJson: (path: string) => Promise<any>): Promise<any[]> {
  const out: any[] = [];
  let total: number | null = null;
  for (let offset = 0; offset < 100_000; offset += 100) {
    const d = await getJson(`/smtp/blockedContacts?limit=100&offset=${offset}&sort=asc`);
    if (!d || !Array.isArray(d.contacts) || typeof d.count !== "number") throw new Error("Lectura de bloqueos de Brevo inválida; no se envía.");
    total = d.count;
    out.push(...d.contacts);
    if (d.contacts.length < 100 || out.length >= d.count) break;
  }
  if (total === null || out.length !== total) throw new Error("Lectura de bloqueos de Brevo incompleta; no se envía.");
  return out;
}

/** Normaliza, filtra al remitente de la escuela y deja un motivo por dirección (queja > baja > rebote duro). */
export function classifyBrevoBlocked(contacts: any[]): { blocks: BrevoBlock[]; unknown: number; otherSender: number } {
  const by = new Map<string, BrevoBlock>();
  let unknown = 0, otherSender = 0;
  for (const c of contacts) {
    const email = norm(c?.email);
    if (!email || !email.includes("@")) continue;
    const sender = norm(c?.senderEmail);
    if (sender && !sender.endsWith(`@${SENDER_DOMAIN}`)) { otherSender++; continue; }
    const code = String(c?.reason?.code ?? "");
    const reason = BREVO_REASON[code];
    if (!reason) { unknown++; continue; }
    const prev = by.get(email);
    if (!prev || PRIORITY[reason] < PRIORITY[prev.reason]) by.set(email, { email, reason, code, blockedAt: typeof c?.blockedAt === "string" ? c.blockedAt : null });
  }
  return { blocks: [...by.values()], unknown, otherSender };
}

export interface ContactRow { id: string; email: string; opt_in_marketing: boolean | null; opt_out_at: string | null; tags: string[] | null }
export interface SyncPlan {
  inserts: { email: string; reason: SuppressionReason; metadata: Record<string, unknown> }[];
  optOuts: { id: string; opt_out_at: string }[];
  tags: { id: string; tags: string[] }[];
}

/**
 * Decisión pura e idempotente:
 *  - suppressed_emails: solo direcciones que todavía no están (lo previo conserva motivo y fecha);
 *  - baja de Brevo: el contacto pasa a baja expresa con la fecha de Brevo, solo si no tenía una baja local;
 *  - rebote duro o queja: se marca con una etiqueta, sin tocar el consentimiento ni registrar una baja voluntaria.
 */
export function planBrevoSync(blocks: BrevoBlock[], suppressed: ReadonlySet<string>, contacts: ContactRow[], nowIso: string): SyncPlan {
  const plan: SyncPlan = { inserts: [], optOuts: [], tags: [] };
  const byEmail = new Map(blocks.map((b) => [b.email, b]));
  for (const b of blocks) {
    if (suppressed.has(b.email)) continue;
    plan.inserts.push({ email: b.email, reason: b.reason, metadata: { source: "brevo_blocked_contacts", brevo_code: b.code, blocked_at: b.blockedAt, synced_at: nowIso } });
  }
  for (const c of contacts) {
    const b = byEmail.get(norm(c.email));
    if (!b) continue;
    if (b.reason === "unsubscribe") {
      if (!c.opt_out_at) plan.optOuts.push({ id: c.id, opt_out_at: b.blockedAt || nowIso });
    } else {
      const tag = TAG_BY_REASON[b.reason], cur = Array.isArray(c.tags) ? c.tags : [];
      if (!cur.includes(tag)) plan.tags.push({ id: c.id, tags: [...cur, tag] });
    }
  }
  return plan;
}

/** Barrido completo. Cualquier error de lectura o escritura se propaga: quien llama no debe enviar. */
export async function syncBrevoSuppressions(
  admin: any, getJson: (path: string) => Promise<any>, actor: { id?: string; email?: string | null }, mode: string,
): Promise<Record<string, number>> {
  const nowIso = new Date().toISOString();
  const { blocks, unknown, otherSender } = classifyBrevoBlocked(await fetchBrevoBlocked(getJson));
  const all = async (make: () => any) => {
    const acc: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await make().order("id").range(from, from + 999);
      if (error) throw error;
      acc.push(...(data || []));
      if ((data || []).length < 1000) return acc;
    }
  };
  const suppressed = new Set<string>((await all(() => admin.from("suppressed_emails").select("id, email"))).map((r: any) => norm(r.email)));
  const emails = blocks.map((b) => b.email);
  const contacts: ContactRow[] = [];
  for (let i = 0; i < emails.length; i += 100) {
    const { data, error } = await admin.from("marketing_contacts")
      .select("id, email, opt_in_marketing, opt_out_at, tags").in("email", emails.slice(i, i + 100));
    if (error) throw error;
    contacts.push(...((data || []) as ContactRow[]));
  }
  const plan = planBrevoSync(blocks, suppressed, contacts, nowIso);
  for (let i = 0; i < plan.inserts.length; i += 200) {
    const { error } = await admin.from("suppressed_emails")
      .upsert(plan.inserts.slice(i, i + 200), { onConflict: "email", ignoreDuplicates: true });
    if (error) throw error;
  }
  for (const o of plan.optOuts) {
    const { error } = await admin.from("marketing_contacts")
      .update({ opt_in_marketing: false, opt_out_at: o.opt_out_at, opt_out_reason: OPT_OUT_REASON_BREVO })
      .eq("id", o.id).is("opt_out_at", null);
    if (error) throw error;
  }
  for (const t of plan.tags) {
    const { error } = await admin.from("marketing_contacts").update({ tags: t.tags }).eq("id", t.id);
    if (error) throw error;
  }
  const counts = {
    brevo_bloqueos: blocks.length, sin_clasificar: unknown, otro_remitente: otherSender,
    supresiones_nuevas: plan.inserts.length, bajas_reflejadas: plan.optOuts.length, etiquetas: plan.tags.length,
  };
  if (plan.inserts.length || plan.optOuts.length || plan.tags.length) {
    // Auditoría solo con recuentos: sin direcciones.
    const { error } = await admin.from("audit_log").insert({
      user_id: actor.id ?? null, user_email: actor.email ?? null, user_role: "admin",
      action: "mailing.brevo_suppression_sync", entity_type: "suppressed_emails", entity_id: null,
      details: { ...counts, mode, por_motivo: plan.inserts.reduce((a: Record<string, number>, r) => ({ ...a, [r.reason]: (a[r.reason] || 0) + 1 }), {}) },
    });
    if (error) throw error;
  }
  return counts;
}
