import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { pausaCoveringPeriod, type PausaRow } from "./pausa-cover.ts";

const A = "alumno-a";
const row = (estado: string, ini: string, fin: string, extra: Partial<PausaRow> = {}): PausaRow =>
  ({ alumno_id: A, estado, fecha_inicio: ini, fecha_fin: fin, cancelada_at: null, ...extra });
const ENE: [string, string] = ["2027-01-01", "2027-01-31"];
const FEB: [string, string] = ["2027-02-01", "2027-02-28"];
const DIC: [string, string] = ["2026-12-01", "2026-12-31"];

Deno.test("pausa de enero pendiente, activa o conciliada cubre enero", () => {
  for (const estado of ["pendiente", "activa", "conciliado", "pago_pendiente"]) {
    assertEquals(!!pausaCoveringPeriod([row(estado, ...ENE)], A, ...ENE), true, estado);
  }
});

Deno.test("una pausa de otro mes no bloquea: enero no cubre diciembre ni febrero", () => {
  const p = [row("pendiente", ...ENE)];
  assertEquals(pausaCoveringPeriod(p, A, ...DIC), null);
  assertEquals(pausaCoveringPeriod(p, A, ...FEB), null);
});

Deno.test("dos pausas consecutivas pagas cubren enero y febrero, no marzo", () => {
  const p = [row("conciliado", ...ENE), row("conciliado", ...FEB)];
  assertEquals(!!pausaCoveringPeriod(p, A, ...ENE), true);
  assertEquals(!!pausaCoveringPeriod(p, A, ...FEB), true);
  assertEquals(pausaCoveringPeriod(p, A, "2027-03-01", "2027-03-31"), null);
});

Deno.test("pausa cancelada, vencida o de otro alumno no cubre", () => {
  assertEquals(pausaCoveringPeriod([row("pendiente", ...ENE, { cancelada_at: "2026-12-30T10:00:00Z" })], A, ...ENE), null);
  assertEquals(pausaCoveringPeriod([row("cancelada", ...ENE)], A, ...ENE), null);
  assertEquals(pausaCoveringPeriod([row("vencida", ...ENE)], A, ...ENE), null);
  assertEquals(pausaCoveringPeriod([row("activa", ...ENE, { alumno_id: "otro" })], A, ...ENE), null);
});

Deno.test("pausa inmediata a mitad de mes cubre los meses que toca", () => {
  const p = [row("activa", "2026-12-20", "2027-01-19")];
  assertEquals(!!pausaCoveringPeriod(p, A, ...ENE), true);
  assertEquals(pausaCoveringPeriod(p, A, ...FEB), null);
});
