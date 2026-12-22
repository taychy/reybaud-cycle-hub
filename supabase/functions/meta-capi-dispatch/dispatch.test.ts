import { assert, assertEquals } from "jsr:@std/assert";
import { capiGate, capiReceived } from "../_shared/trip-ad-measurement.ts";
import { dispatchCapi, type CapiQueue, type QueueRow, type SendResult } from "./dispatch.ts";

const FULL = "408a8eb8-fb62-4a50-ad6d-040bd5716797", MINI = "5380df24-6bbf-4d25-81cd-a1ab2b41bd94";
const START = "2026-12-23T00:00:00.000Z", now = new Date("2026-12-24T00:00:00Z");
const uuid = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
type Row = QueueRow & { capi_status: string; claimed: boolean };
const mk = (n: number, over: Partial<Row> = {}): Row => ({
  id: uuid(n), event_name: "purchase", meta_event_id: `purchase.${uuid(n)}`, event_id: FULL, modality: "full", value: 585000, currency: "ARS",
  consent: "granted", attribution: { ua: "Mozilla/5.0", fbp: "fb.1.1.2" }, occurred_at: "2026-12-23T12:00:00Z",
  public_url: "https://reybaud-app.com/san-luis-2027?camp=full", capi_attempts: 0, capi_status: "retenido", claimed: false, ...over,
});

/** Cola en memoria con la misma semántica que la tabla: toma atómica por comparación de intentos. */
function memQueue(rows: Row[], hooks: { beforeGrantCheck?: (id: string) => void } = {}) {
  const get = (id: string) => rows.find(r => r.id === id)!;
  const queue: CapiQueue = {
    candidates: (since, limit) => Promise.resolve(rows.filter(r => r.capi_status === "retenido" && r.consent === "granted" && !r.claimed && r.occurred_at >= since && [FULL, MINI].includes(r.event_id)).slice(0, limit).map(r => ({ ...r }))),
    claim: (row) => { const r = get(row.id); if (r.capi_status !== "retenido" || r.consent !== "granted" || r.claimed || r.capi_attempts !== row.capi_attempts) return Promise.resolve(null); r.claimed = true; r.capi_attempts++; return Promise.resolve({ ...r }); },
    stillGranted: (id) => { hooks.beforeGrantCheck?.(id); const r = get(id); return Promise.resolve(r.consent === "granted" && r.capi_status === "retenido"); },
    sent: (id) => { Object.assign(get(id), { capi_status: "enviado", claimed: false }); return Promise.resolve(); },
    skipped: (id) => { const r = get(id); if (r.capi_status === "retenido") r.capi_status = "omitido"; r.claimed = false; return Promise.resolve(); },
    failed: (id, attempts) => { const r = get(id); r.claimed = false; if (attempts >= 5) r.capi_status = "error"; return Promise.resolve(); },
  };
  return queue;
}
const sender = (result: SendResult = { received: true, code: "ok" }) => {
  const calls: { event: Record<string, any>; testCode?: string }[] = [];
  return { calls, send: (event: Record<string, unknown>, testCode?: string) => { calls.push({ event, testCode }); return Promise.resolve(result); } };
};

Deno.test("cerrada sin interruptor, credencial, fecha de encendido o con otro píxel", () => {
  const ok = { enabled: "true", pixelId: "862321973574316", token: "t", startAt: START };
  assertEquals(capiGate({}, now).reason, "desactivada");
  assertEquals(capiGate({ ...ok, token: "" }, now).reason, "sin_credencial");
  assertEquals(capiGate({ ...ok, pixelId: "1" }, now).reason, "sin_pixel");
  assertEquals(capiGate({ ...ok, startAt: undefined }, now).reason, "sin_fecha_encendido");
  assertEquals(capiGate({ ...ok, startAt: "2027-01-01T00:00:00Z" }, now).reason, "antes_del_encendido");
  assertEquals(capiGate({ ...ok, apiVersion: "latest" }, now).reason, "version_invalida");
  assert(capiGate(ok, now).open);
});

Deno.test("recepción exige events_received = 1", () => {
  assert(capiReceived({ events_received: 1 }));
  for (const b of [null, {}, { events_received: 0 }, { events_received: 2 }, { events_received: "1" }]) assert(!capiReceived(b));
});

Deno.test("Full y Mini: reserva y compra salen una vez, con el identificador web y la modalidad correcta", async () => {
  const rows = [
    mk(1), mk(2, { event_name: "reservation_created", meta_event_id: `reserva.${uuid(2)}`, value: null, currency: null }),
    mk(3, { event_id: MINI, modality: "mini", value: 300000, public_url: "https://www.reybaud-app.com/san-luis-2027?camp=mini" }),
  ];
  const s = sender();
  assertEquals(await dispatchCapi({ queue: memQueue(rows), send: s.send, startAt: START, now }), { mode: "real", sent: 3, skipped: 0, failed: 0 });
  assertEquals(s.calls.map(c => [c.event.event_name, c.event.event_id, c.event.custom_data.content_category, c.event.custom_data.value]), [
    ["Purchase", `purchase.${uuid(1)}`, "training_camp_full", 585000],
    ["CompleteRegistration", `reserva.${uuid(2)}`, "training_camp_full", undefined],
    ["Purchase", `purchase.${uuid(3)}`, "training_camp_mini", 300000],
  ]);
  assert(s.calls.every(c => c.testCode === undefined && !/@|reserva=|utm_/.test(JSON.stringify(c.event))));
  // segunda pasada: nada que enviar
  assertEquals((await dispatchCapi({ queue: memQueue(rows), send: s.send, startAt: START, now })).sent, 0);
  assertEquals(s.calls.length, 3);
});

Deno.test("no envía históricos, otros viajes, modalidad cruzada ni filas sin consentimiento", async () => {
  const rows = [
    mk(1, { occurred_at: "2026-12-22T23:59:59Z" }), mk(2, { event_id: uuid(99) }), mk(3, { modality: "mini" }),
    mk(4, { consent: "denied" }), mk(5, { consent: "unknown" }), mk(6, { meta_event_id: "purchase.otro" }),
  ];
  const s = sender();
  const r = await dispatchCapi({ queue: memQueue(rows), send: s.send, startAt: START, now });
  assertEquals([r.sent, s.calls.length], [0, 0]);
  assertEquals(rows[0].capi_status, "retenido"); // lo histórico ni se toca
});

Deno.test("dos ejecuciones simultáneas no duplican", async () => {
  const rows = [mk(1), mk(2), mk(3)];
  const queue = memQueue(rows), s = sender();
  const [a, b] = await Promise.all([dispatchCapi({ queue, send: s.send, startAt: START, now }), dispatchCapi({ queue, send: s.send, startAt: START, now })]);
  assertEquals(a.sent + b.sent, 3);
  assertEquals(new Set(s.calls.map(c => c.event.event_id)).size, s.calls.length);
});

Deno.test("retiro del permiso entre la toma y el envío: no sale", async () => {
  const rows = [mk(1)];
  const queue = memQueue(rows, { beforeGrantCheck: () => { rows[0].consent = "denied"; rows[0].capi_status = "omitido"; } });
  const s = sender();
  assertEquals(await dispatchCapi({ queue, send: s.send, startAt: START, now }), { mode: "real", sent: 0, skipped: 1, failed: 0 });
  assertEquals(s.calls.length, 0);
});

Deno.test("sin confirmación de Meta queda para reintento y se agota a los 5; un rechazo de credencial corta la tanda", async () => {
  const rows = [mk(1), mk(2)];
  const queue = memQueue(rows), bad = sender({ received: false, code: "meta_200" });
  for (let i = 0; i < 6; i++) await dispatchCapi({ queue, send: bad.send, startAt: START, now });
  assertEquals(rows.map(r => [r.capi_status, r.capi_attempts]), [["error", 5], ["error", 5]]);
  assertEquals(bad.calls.length, 10);
  const more = [mk(3), mk(4)], fatal = sender({ received: false, code: "meta_400_190", fatal: true });
  assertEquals((await dispatchCapi({ queue: memQueue(more), send: fatal.send, startAt: START, now })).failed, 1);
  assertEquals(fatal.calls.length, 1);
  const thrown = [mk(5)];
  assertEquals((await dispatchCapi({ queue: memQueue(thrown), send: () => Promise.reject(new Error("x")), startAt: START, now })).failed, 1);
  assertEquals(thrown[0].capi_status, "retenido");
});

Deno.test("modo validación: un evento sintético con código de prueba, la cola real no se lee", async () => {
  const rows = [mk(1)], s = sender();
  const queue = new Proxy(memQueue(rows), { get: () => () => { throw new Error("cola real tocada"); } });
  const r = await dispatchCapi({ queue, send: s.send, startAt: START, now, testCode: "TEST123", probeId: uuid(7) });
  assertEquals([r.mode, r.received, r.sent], ["validacion", true, 0]);
  assertEquals([s.calls.length, s.calls[0].testCode, s.calls[0].event.event_name, s.calls[0].event.event_id], [1, "TEST123", "PageView", `validacion.${uuid(7)}`]);
  assertEquals(rows[0].capi_status, "retenido");
});

Deno.test("seña anulada después de la toma y error de lectura antes de enviar", async () => {
  const rows = [mk(1), mk(2)];
  const queue = memQueue(rows), s = sender();
  queue.stillGranted = (id) => id === rows[0].id ? Promise.resolve(false) : Promise.reject(new Error("lectura"));
  const first = await dispatchCapi({ queue, send: s.send, startAt: START, now });
  assertEquals([first.skipped, first.failed, s.calls.length], [1, 1, 0]);
  assertEquals(rows.map(r => r.capi_status), ["omitido", "retenido"]);
  assertEquals((await dispatchCapi({ queue: memQueue(rows), send: s.send, startAt: START, now })).sent, 1);
  assertEquals(s.calls[0].event.event_id, rows[1].meta_event_id);
});

Deno.test("la tanda horaria excluye filas de más de 46 horas y admite pagos recién acreditados", async () => {
  const rows = [mk(1, { occurred_at: "2026-12-22T01:00:00.000Z" }), mk(2, { occurred_at: "2026-12-22T03:00:00.000Z" })];
  const s = sender();
  await dispatchCapi({ queue: memQueue(rows), send: s.send, startAt: "2026-12-20T00:00:00.000Z", now });
  assertEquals(s.calls.map(c => c.event.event_id), [rows[1].meta_event_id]);
  assertEquals(rows[0].capi_attempts, 0);
});

for (const [modality, event_id] of [["full", FULL], ["mini", MINI]] as const) {
  Deno.test(modality + " con el navegador cerrado y acreditación de seña tres días después", async () => {
    const trip = { modality, event_id, public_url: "https://reybaud-app.com/san-luis-2027?camp=" + modality };
    const rows = [mk(90, { ...trip, event_name: "reservation_created", meta_event_id: "reserva." + uuid(90),
      value: null, currency: null, occurred_at: "2026-12-23T12:55:00.000Z" })];
    const queue = memQueue(rows), s = sender();
    const run = (date: string) => dispatchCapi({ queue, send: s.send, startAt: START, now: new Date(date) });
    assertEquals((await run("2026-12-23T13:00:00Z")).sent, 1);
    assertEquals((await run("2026-12-26T13:00:00Z")).sent, 0);
    rows.push(mk(91, { ...trip, occurred_at: "2026-12-26T13:02:00.000Z", value: modality === "full" ? 585000 : 300000 }));
    assertEquals((await run("2026-12-26T14:00:00Z")).sent, 1);
    assertEquals((await run("2026-12-26T15:00:00Z")).sent, 0);
    assertEquals(s.calls.map(c => c.event.event_name), ["CompleteRegistration", "Purchase"]);
    assertEquals(s.calls[1].event.custom_data.content_category, "training_camp_" + modality);
  });
}
