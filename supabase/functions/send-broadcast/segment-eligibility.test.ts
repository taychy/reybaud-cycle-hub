import { assertEquals, assertStringIncludes } from "jsr:@std/assert";
import { ineligibleReason, keepAllowedEstados, MISSING_ESTADO_ERROR, missingEstadoError, recheckStudentRecipient } from "./segment-eligibility.ts";

const activos = { audience: ["students"], estados: ["activo"] };
const operativo = { ...activos, tipo_envio: "operativo" };
const ok = {};

Deno.test("alumno activo sigue elegible", () => {
  assertEquals(ineligibleReason(activos, { id: "a", estado: "activo" }, ok), null);
});

Deno.test("alumno inactivo queda omitido", () => {
  assertStringIncludes(ineligibleReason(activos, { id: "a", estado: "inactivo" }, ok)!, "inactivo");
});

Deno.test("selección manual no amplía el segmento de activos", () => {
  const rows = [{ id: "a", estado: "activo" }, { id: "b", estado: "inactivo" }];
  assertEquals(keepAllowedEstados(rows, activos).map((r) => r.id), ["a"]);
});

Deno.test("alumnos sin estados bloquea vista previa y envío", () => {
  assertEquals(missingEstadoError({ audience: ["students"], estados: [] }), MISSING_ESTADO_ERROR);
  assertEquals(missingEstadoError({ audience: ["marketing"] }), null);
});

Deno.test("baja expresa se omite en comercial, en operativo y fuera de alumnos", () => {
  for (const f of [activos, operativo, { audience: ["marketing"] }]) {
    assertStringIncludes(ineligibleReason(f, f === activos || f === operativo ? { id: "a", estado: "activo" } : undefined, { optOutExpress: true })!, "baja");
  }
});

Deno.test("sin aceptación comercial: frena lo comercial, no el aviso operativo", () => {
  assertStringIncludes(ineligibleReason(activos, { id: "a", estado: "activo" }, { noOptIn: true })!, "comerciales");
  assertEquals(ineligibleReason(operativo, { id: "a", estado: "activo" }, { noOptIn: true }), null);
});

const fakeAdmin = (state: { estado: string; sup: any[]; outs: any[]; subs: any[] }) => ({
  from(table: string) {
    const q: any = {
      select: () => q, eq: () => q, ilike: () => q, in: () => q, or: () => q,
      limit: async () => ({ data: table === "suppressed_emails" ? state.sup : table === "suscripciones" ? state.subs : state.outs }),
      maybeSingle: async () => ({ data: table === "alumnos" ? { id: "al-1", estado: state.estado } : null }),
    };
    return q;
  },
});

Deno.test("revalida antes de Brevo: inactivación, rebote y baja posteriores a la cola", async () => {
  const st = { estado: "activo", sup: [] as any[], outs: [] as any[], subs: [] as any[] };
  const admin = fakeAdmin(st);
  assertEquals(await recheckStudentRecipient(admin, operativo, "al-1", "x@y.com"), null);
  st.estado = "inactivo";
  assertStringIncludes((await recheckStudentRecipient(admin, operativo, "al-1", "x@y.com"))!, "inactivo");
  st.estado = "activo"; st.sup = [{ email: "x@y.com", reason: "bounce" }];
  assertStringIncludes((await recheckStudentRecipient(admin, operativo, "al-1", "x@y.com"))!, "rebotado");
  st.sup = []; st.outs = [{ email: "x@y.com", opt_out_at: "2026-12-01" }];
  assertStringIncludes((await recheckStudentRecipient(admin, operativo, "al-1", "x@y.com"))!, "baja");
  // destinatario que no es alumno (reintento de una campaña a contactos): también se revalida
  assertStringIncludes((await recheckStudentRecipient(admin, { audience: ["marketing"] }, null, "x@y.com"))!, "baja");
});

Deno.test("filtro 'con plan activo' se revalida y, sin plan, queda afuera", async () => {
  const st = { estado: "activo", sup: [], outs: [], subs: [] as any[] };
  const f = { ...operativo, plan_activo: "con_plan" };
  assertStringIncludes((await recheckStudentRecipient(fakeAdmin(st), f, "al-1", "x@y.com"))!, "sin plan activo");
  st.subs = [{ alumno_id: "al-1", estado: "activa", fecha_fin: "2999-12-31" }];
  assertEquals(await recheckStudentRecipient(fakeAdmin(st), f, "al-1", "x@y.com"), null);
});
