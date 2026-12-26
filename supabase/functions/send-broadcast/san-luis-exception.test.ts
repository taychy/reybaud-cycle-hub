import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  blockedFromEvents, buenosAiresDay, computeSanLuisAudience, isSanLuisException, sanLuisGateError, SL, templateMismatch,
} from "./san-luis-exception.ts";

const F = { audience: ["marketing"], marketing_ignore_frequency: true, marketing_frequency_reason: SL.reason };
const DAY = Date.parse("2026-12-26T14:00:00Z"); // 11 h Buenos Aires

Deno.test("identifica la excepción solo por el motivo exacto", () => {
  assertEquals(isSanLuisException(F), true);
  assertEquals(isSanLuisException({ ...F, marketing_frequency_reason: SL.reason + " y más" }), false);
  assertEquals(isSanLuisException({ ...F, marketing_ignore_frequency: false }), false);
});

Deno.test("solo vale el 26/12/2026 de Buenos Aires", () => {
  assertEquals(buenosAiresDay(Date.parse("2026-12-26T02:59:00Z")), "2026-12-25");
  assertEquals(sanLuisGateError(F, "preview_count", undefined, DAY), null);
  assertEquals(sanLuisGateError(F, "send", SL.subject, DAY), null);
  assertEquals(!!sanLuisGateError(F, "send", SL.subject, Date.parse("2026-12-26T02:59:00Z")), true);
  assertEquals(!!sanLuisGateError(F, "send", SL.subject, Date.parse("2026-12-27T03:00:00Z")), true);
});

Deno.test("rechaza otro asunto, otro público, modo operativo o saltear bajas", () => {
  assertEquals(!!sanLuisGateError(F, "send", "Otro asunto", DAY), true);
  assertEquals(!!sanLuisGateError({ ...F, audience: ["marketing", "students"] }, "send", SL.subject, DAY), true);
  assertEquals(!!sanLuisGateError({ ...F, tipo_envio: "operativo" }, "send", SL.subject, DAY), true);
  assertEquals(!!sanLuisGateError({ ...F, marketing_include_opt_out: true }, "send", SL.subject, DAY), true);
  assertEquals(!!sanLuisGateError({ ...F, marketing_contact_ids: ["x"] }, "preview_count", undefined, DAY), true);
  assertEquals(!!sanLuisGateError(F, "retry_failed", SL.subject, DAY), true);
});

Deno.test("la plantilla debe coincidir con la autorizada", () => {
  const tpl = { subject: SL.subject, content_html: "<p>Hola</p>\n" };
  assertEquals(templateMismatch(tpl, SL.subject, " <p>Hola</p>"), null);
  assertEquals(!!templateMismatch(tpl, SL.subject, "<p>Otro</p>"), true);
  assertEquals(!!templateMismatch(null, SL.subject, "<p>Hola</p>"), true);
  assertEquals(!!templateMismatch({ ...tpl, subject: "x" }, SL.subject, "<p>Hola</p>"), true);
});

const c = (id: string, email: string, extra: any = {}) => ({ id, email, opt_in_marketing: true, opt_out_at: null, ...extra });
const base = () => ({
  contacts: [
    c("c01", "libre@ej.test"),
    c("c02", "sin-optin@ej.test", { opt_in_marketing: false }),
    c("c03", "baja@ej.test", { opt_in_marketing: false, opt_out_at: "2026-11-01" }),
    c("c04", "test@gmail.com"),
    c("c05", "ficha-prueba@ej.test", { alumno_id: SL.testAlumnoIds[0] }),
    c("c06", "ana@ej.test", { alumno_id: "a1" }),                              // principal
    c("c07", "ana.alt@ej.test", { source_alumno_id: "a1", es_email_secundario: true }), // misma persona
    c("c08", "fusionada@ej.test", { alumno_id: "a2" }),                         // a2 fusionada en a1
    c("c09", "reserva-alumno@ej.test", { alumno_id: "a3" }),
    c("c10", "reserva-externa@ej.test"),
    c("c11", "participante@ej.test"),
    c("c12", "externo@ej.test"),
    c("c13", "cancelada@ej.test"),
    c("c14", "beto.alt@ej.test"),                                               // adicional de a4, que tiene baja
    c("c15", "beto@ej.test", { alumno_id: "a4", opt_in_marketing: false, opt_out_at: "2026-10-01" }),
    c("c16", "bloqueado@ej.test"),
    c("c17", "caro.alt@ej.test", { alumno_id: "a5", es_email_secundario: true }), // su principal fue bloqueado
    c("c18", "pendiente@ej.test"),
    c("c19", "LIBRE@ej.test "),                                                  // mismo email normalizado
  ],
  alumnos: [
    { id: SL.testAlumnoIds[0], email: "ficha@ej.test", fusionada_en: null, emails_adicionales: [] },
    { id: "a1", email: "ana@ej.test", fusionada_en: null, emails_adicionales: ["ana.alt@ej.test"] },
    { id: "a2", email: "fusionada@ej.test", fusionada_en: "a1", emails_adicionales: [] },
    { id: "a3", email: "otro@ej.test", fusionada_en: null, emails_adicionales: [] },
    { id: "a4", email: "beto@ej.test", fusionada_en: null, emails_adicionales: ["beto.alt@ej.test"] },
    { id: "a5", email: "caro@ej.test", fusionada_en: null, emails_adicionales: ["caro.alt@ej.test"] },
  ],
  reservations: [
    { id: "r1", alumno_id: "a3", reservation_status: "confirmada", estado: "confirmada" },
    { id: "r2", reservation_status: "pendiente_pago", estado: "pendiente_pago", external_email: "Reserva-Externa@ej.test" },
    { id: "r3", reservation_status: "confirmada", estado: "pendiente_verificacion", external_participant_id: "x1" },
    { id: "r4", reservation_status: "cancelada", estado: "cancelada", external_email: "cancelada@ej.test" },
    { id: "r5", reservation_status: "pendiente_pago", estado: "pendiente_pago", external_email: "pendiente@ej.test" },
  ],
  participants: [{ id: "p1", email: "participante@ej.test", event_reservation_id: "r1" }],
  externals: [{ id: "x1", email: "externo@ej.test" }],
  brevoBlocked: new Set(["bloqueado@ej.test", "caro@ej.test"]),
});

Deno.test("público: opt-in, sin pruebas, sin reservas vigentes, una vez por persona, sin bloqueos de Brevo", () => {
  const r = computeSanLuisAudience(base());
  assertEquals([...r.allowed].sort(), ["ana@ej.test", "cancelada@ej.test", "libre@ej.test"]);
  assertEquals(r.counts.elegibles, 3);
  assertEquals(r.counts.antes_bloqueos_brevo, 5);
  assertEquals(r.counts.brevo, 2);
  assertEquals(r.counts.prueba, 2);
  assertEquals(r.counts.reserva_vigente, 5);
  assertEquals(r.counts.baja_expresa, 1);
  assertEquals(r.counts.duplicado_persona, 3);
});

Deno.test("mismo resultado al repetir (vista previa = envío)", () => {
  assertEquals([...computeSanLuisAudience(base()).allowed].sort(), [...computeSanLuisAudience(base()).allowed].sort());
});

Deno.test("Brevo: solo bloqueos, quejas, rebotes duros y bajas desde el corte; lectura vacía corta", () => {
  const ev = [
    { event: "requests", email: "a@ej.test", date: "2026-12-23T03:30:00Z" },
    { event: "delivered", email: "a@ej.test", date: "2026-12-23T03:31:00Z" },
    { event: "softBounces", email: "s@ej.test", date: "2026-12-23T03:31:00Z" },
    { event: "blocked", email: "B@ej.test", date: "2026-12-23T03:31:00Z" },
    { event: "hardBounces", email: "h@ej.test", date: "2026-12-23T03:31:00Z" },
    { event: "spam", email: "q@ej.test", date: "2026-12-24T03:31:00Z" },
    { event: "blocked", email: "viejo@ej.test", date: "2026-12-22T03:31:00Z" },
  ];
  assertEquals([...blockedFromEvents(ev, "t")].sort(), ["b@ej.test", "h@ej.test", "q@ej.test"]);
  assertThrows(() => blockedFromEvents([], "t"));
});
