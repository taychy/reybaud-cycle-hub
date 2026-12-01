import { assertEquals, assertStringIncludes } from "jsr:@std/assert";
import { ineligibleReason, keepAllowedEstados, MISSING_ESTADO_ERROR, missingEstadoError, recheckStudentRecipient } from "./segment-eligibility.ts";

const activos = { audience: ["students"], estados: ["activo"] };
const ok = { suppressed: false, optedOut: false };

Deno.test("alumno activo sigue elegible", () => {
  assertEquals(ineligibleReason(activos, { estado: "activo" }, ok), null);
});

Deno.test("alumno inactivo queda omitido", () => {
  assertStringIncludes(ineligibleReason(activos, { estado: "inactivo" }, ok)!, "inactivo");
});

Deno.test("selección manual no amplía el segmento de activos", () => {
  const rows = [{ id: "a", estado: "activo" }, { id: "b", estado: "inactivo" }];
  assertEquals(keepAllowedEstados(rows, activos).map((r) => r.id), ["a"]);
});

Deno.test("alumnos sin estados bloquea vista previa y envío", () => {
  assertEquals(missingEstadoError({ audience: ["students"], estados: [] }), MISSING_ESTADO_ERROR);
  assertEquals(missingEstadoError({ audience: ["marketing"] }), null);
});

Deno.test("marketing mantiene su lógica separada", () => {
  assertEquals(ineligibleReason({ audience: ["marketing"] }, null, { suppressed: false, optedOut: true }), null);
});

Deno.test("opt-out actual se omite", () => {
  assertStringIncludes(ineligibleReason(activos, { estado: "activo" }, { suppressed: false, optedOut: true })!, "baja");
});

Deno.test("inactivado después de quedar en cola: se omite antes de Brevo", async () => {
  let estado = "activo";
  const admin = {
    from(table: string) {
      const q: any = {
        select: () => q, eq: () => q, ilike: () => q,
        limit: async () => ({ data: [] }),
        maybeSingle: async () => ({ data: table === "alumnos" ? { estado } : null }),
      };
      return q;
    },
  };
  assertEquals(await recheckStudentRecipient(admin, activos, "al-1", "x@y.com"), null);
  estado = "inactivo"; // cambia mientras la campaña está en cola
  assertStringIncludes((await recheckStudentRecipient(admin, activos, "al-1", "x@y.com"))!, "inactivo");
});
