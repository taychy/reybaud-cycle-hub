import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { classifyBrevoBlocked, fetchBrevoBlocked, planBrevoSync, syncBrevoSuppressions, OPT_OUT_REASON_BREVO } from "./brevo-suppressions.ts";

const bc = (email: string, code: string, extra: any = {}) => ({ email, senderEmail: "news@reybaud-app.com", reason: { code }, blockedAt: "2026-12-23T10:00:00.000Z", ...extra });
const LIST = [
  bc(" Baja@ej.test ", "unsubscribedViaEmail"),
  bc("baja@ej.test", "hardBounce", { senderEmail: "" }),          // duplicado: gana la baja
  bc("rebote@ej.test", "hardBounce", { senderEmail: "" }),
  bc("queja@ej.test", "contactFlaggedAsSpam"),
  bc("blando@ej.test", "softBounce"),                              // no suprime
  bc("otro@ej.test", "unsubscribedViaEmail", { senderEmail: "x@otra.test" }),
  bc("ya@ej.test", "unsubscribedViaApi"),
  bc("local@ej.test", "unsubscribedViaEmail"),
];

Deno.test("clasifica: normaliza, deduplica, solo remitente propio, sin rebotes blandos", () => {
  const r = classifyBrevoBlocked(LIST);
  assertEquals(r.blocks.map((b) => `${b.email}:${b.reason}`).sort(), [
    "baja@ej.test:unsubscribe", "local@ej.test:unsubscribe", "queja@ej.test:complaint", "rebote@ej.test:bounce", "ya@ej.test:unsubscribe",
  ]);
  assertEquals([r.unknown, r.otherSender], [1, 1]);
});

const contacts = () => [
  { id: "1", email: "baja@ej.test", opt_in_marketing: true, opt_out_at: null, tags: null },
  { id: "2", email: "rebote@ej.test", opt_in_marketing: true, opt_out_at: null, tags: ["vip"] },
  { id: "3", email: "queja@ej.test", opt_in_marketing: true, opt_out_at: null, tags: [] },
  { id: "4", email: "local@ej.test", opt_in_marketing: false, opt_out_at: "2026-10-01T00:00:00Z", tags: null }, // baja local previa
  { id: "5", email: "libre@ej.test", opt_in_marketing: true, opt_out_at: null, tags: null },
];

Deno.test("plan: agrega solo lo que falta, baja real como baja, rebote y queja como etiqueta", () => {
  const { blocks } = classifyBrevoBlocked(LIST);
  const p = planBrevoSync(blocks, new Set(["ya@ej.test"]), contacts(), "2026-12-26T00:00:00Z");
  assertEquals(p.inserts.map((i) => `${i.email}:${i.reason}`).sort(), ["baja@ej.test:unsubscribe", "local@ej.test:unsubscribe", "queja@ej.test:complaint", "rebote@ej.test:bounce"]);
  assertEquals(p.optOuts, [{ id: "1", opt_out_at: "2026-12-23T10:00:00.000Z" }]); // la baja local previa conserva su fecha
  assertEquals(p.tags, [{ id: "2", tags: ["vip", "no_habilitado_rebote_duro"] }, { id: "3", tags: ["no_habilitado_queja"] }]);
});

// Base en memoria mínima para probar el barrido completo sin red ni envíos.
function fakeDb(failOn?: string) {
  const t: Record<string, any[]> = {
    suppressed_emails: [{ id: "s0", email: "ya@ej.test", reason: "unsubscribe", metadata: null }],
    marketing_contacts: contacts(), audit_log: [],
  };
  const from = (name: string) => {
    const q: any = { _f: [] as ((r: any) => boolean)[], _upd: null as any };
    const done = () => {
      if (failOn === name) return { data: null, error: new Error("fallo " + name) };
      const rows = t[name].filter((r) => q._f.every((f: any) => f(r)));
      if (q._upd) rows.forEach((r) => Object.assign(r, q._upd));
      return { data: rows, error: null };
    };
    q.select = () => q; q.order = () => q;
    q.range = () => Promise.resolve(done());
    q.in = (c: string, v: any[]) => { q._f.push((r: any) => v.includes(r[c])); return q; };
    q.eq = (c: string, v: any) => { q._f.push((r: any) => r[c] === v); return q; };
    q.is = (c: string, v: any) => { q._f.push((r: any) => (r[c] ?? null) === v); return q; };
    q.update = (u: any) => { q._upd = u; return q; };
    q.upsert = (rows: any[]) => {
      if (failOn === name) return Promise.resolve({ error: new Error("fallo") });
      for (const r of rows) if (!t[name].some((x) => x.email === r.email)) t[name].push({ id: "n" + t[name].length, ...r });
      return Promise.resolve({ error: null });
    };
    q.insert = (r: any) => { if (failOn === name) return Promise.resolve({ error: new Error("fallo") }); t[name].push(r); return Promise.resolve({ error: null }); };
    q.then = (res: any, rej: any) => Promise.resolve(done()).then(res, rej);
    return q;
  };
  return { t, admin: { from } };
}
const getJson = (list: any[]) => (_p: string) => Promise.resolve({ contacts: list, count: list.length });

Deno.test("barrido: doble corrida idempotente, sin altas, sin tocar bajas locales ni consentimiento por rebote", async () => {
  const { t, admin } = fakeDb();
  const a = await syncBrevoSuppressions(admin, getJson(LIST), { id: "u" }, "preview_count");
  assertEquals([a.supresiones_nuevas, a.bajas_reflejadas, a.etiquetas], [4, 1, 2]);
  const snapshot = JSON.stringify(t);
  const b = await syncBrevoSuppressions(admin, getJson(LIST), { id: "u" }, "send");
  assertEquals([b.supresiones_nuevas, b.bajas_reflejadas, b.etiquetas], [0, 0, 0]);
  assertEquals(JSON.stringify(t), snapshot);
  assertEquals(t.suppressed_emails.length, 5);
  assertEquals(t.marketing_contacts.length, 5);
  const c = (id: string) => t.marketing_contacts.find((x) => x.id === id);
  assertEquals([c("1").opt_in_marketing, c("1").opt_out_reason], [false, OPT_OUT_REASON_BREVO]);
  assertEquals([c("2").opt_in_marketing, c("2").opt_out_at], [true, null]);          // rebote: no es baja
  assertEquals(c("4").opt_out_at, "2026-10-01T00:00:00Z");                             // baja local intacta
  assertEquals([c("5").opt_in_marketing, c("5").tags], [true, null]);                  // ajeno intacto
  assertEquals(t.audit_log.length, 1);
  assertEquals(JSON.stringify(t.audit_log).includes("@"), false);                      // auditoría sin direcciones
});

Deno.test("no desbloquea: quien sale de la lista de Brevo sigue suprimido", async () => {
  const { t, admin } = fakeDb();
  await syncBrevoSuppressions(admin, getJson(LIST), {}, "send");
  await syncBrevoSuppressions(admin, getJson([]), {}, "send");
  assertEquals(t.suppressed_emails.length, 5);
});

Deno.test("fallo seguro: lectura incompleta, inválida o error de base cortan", async () => {
  await assertRejects(() => fetchBrevoBlocked(() => Promise.resolve({ contacts: [bc("a@ej.test", "hardBounce")], count: 3 })));
  await assertRejects(() => fetchBrevoBlocked(() => Promise.resolve({ error: "x" })));
  await assertRejects(() => fetchBrevoBlocked(() => Promise.reject(new Error("429"))));
  await assertRejects(() => syncBrevoSuppressions(fakeDb("suppressed_emails").admin, getJson(LIST), {}, "send"));
  await assertRejects(() => syncBrevoSuppressions(fakeDb("marketing_contacts").admin, getJson(LIST), {}, "send"));
});

Deno.test("paginación: junta todas las páginas", async () => {
  const many = Array.from({ length: 230 }, (_, i) => bc(`p${i}@ej.test`, "hardBounce"));
  const got = await fetchBrevoBlocked((p) => {
    const off = Number(new URL("https://x" + p).searchParams.get("offset"));
    return Promise.resolve({ contacts: many.slice(off, off + 100), count: many.length });
  });
  assertEquals(got.length, 230);
});
