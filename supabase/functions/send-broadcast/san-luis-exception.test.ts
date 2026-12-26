import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  blockedFromEvents, buenosAiresDay, computeSanLuisAudience, isSanLuisException, nameKey, phoneKey, sanLuisGateError, SL, templateMismatch,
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
    c("c20", "alias-prueba@ej.test"),                                            // alias de la ficha de prueba
    c("c21", "suprimido@ej.test"),
    c("c22", "mal formado@ej.test"),
  ],
  alumnos: [
    { id: SL.testAlumnoIds[0], email: "ficha@ej.test", fusionada_en: null, emails_adicionales: [] },
    { id: "a1", email: "ana@ej.test", fusionada_en: null, emails_adicionales: ["ana.alt@ej.test"] },
    { id: "a2", email: "fusionada@ej.test", fusionada_en: "a1", emails_adicionales: [] },
    { id: "a3", email: "otro@ej.test", fusionada_en: null, emails_adicionales: [] },
    { id: "a4", email: "beto@ej.test", fusionada_en: null, emails_adicionales: ["beto.alt@ej.test"] },
    { id: "a5", email: "caro@ej.test", fusionada_en: null, emails_adicionales: ["caro.alt@ej.test"] },
  ],
  aliases: [{ id: "al1", alumno_id: SL.testAlumnoIds[0], email: "Alias-Prueba@ej.test" }],
  reservations: [
    { id: "r1", alumno_id: "a3", reservation_status: "confirmada", estado: "confirmada" },
    { id: "r2", reservation_status: "pendiente_pago", estado: "pendiente_pago", external_email: "Reserva-Externa@ej.test" },
    { id: "r3", reservation_status: "confirmada", estado: "pendiente_verificacion", external_participant_id: "x1" },
    { id: "r4", reservation_status: "cancelada", estado: "cancelada", external_email: "cancelada@ej.test" },
    { id: "r5", reservation_status: "pendiente_pago", estado: "pendiente_pago", external_email: "pendiente@ej.test" },
  ],
  participants: [{ id: "p1", email: "participante@ej.test", event_reservation_id: "r1" }],
  externals: [{ id: "x1", email: "externo@ej.test" }],
  suppressed: [{ id: "s1", email: "Suprimido@ej.test" }],
  brevoBlocked: new Set(["bloqueado@ej.test", "caro@ej.test"]),
});

Deno.test("público: opt-in, sin pruebas, sin reservas vigentes, una vez por persona, sin bloqueos ni supresiones", () => {
  const r = computeSanLuisAudience(base());
  assertEquals([...r.allowed].sort(), ["ana@ej.test", "cancelada@ej.test", "libre@ej.test"]);
  assertEquals(r.counts.base, 18);
  assertEquals(r.counts.baja_expresa, 1);
  assertEquals(r.counts.supresion_local, 1);
  assertEquals(r.counts.prueba, 3);
  assertEquals(r.counts.reserva_vigente, 5);
  assertEquals(r.counts.brevo, 2);
  assertEquals(r.counts.duplicado_persona, 3);
  assertEquals(r.counts.elegibles, 3);
});

Deno.test("mismo resultado al repetir (vista previa = envío)", () => {
  assertEquals([...computeSanLuisAudience(base()).allowed].sort(), [...computeSanLuisAudience(base()).allowed].sort());
});

Deno.test("teléfono argentino: mismas claves con o sin 54, 9, 0 y 15; descarta cortos, ficticios y múltiples", () => {
  const k = phoneKey("1145678923");
  for (const v of ["+54 9 11 4567-8923", "5491145678923", "011 15 4567 8923", "541145678923", "(011) 4567-8923", "549 011 15 45678923"]) {
    assertEquals(phoneKey(v), k, v);
  }
  assertEquals(phoneKey("0351 15 456 7892"), phoneKey("+54 9 351 456-7892"));
  assertEquals(phoneKey("+55 11 91234 5078"), "i5511912345078");
  for (const v of ["45678923", "1111111111", "1140000000", "1123456789", "", null, "no tiene", "1145678923 / 1145678924"]) {
    assertEquals(phoneKey(v), null, String(v));
  }
});

Deno.test("nombre completo normalizado; genéricos y con números no cuentan", () => {
  assertEquals(nameKey(" María  José", "PÉREZ"), nameKey("Maria Jose", "Perez"));
  assertEquals(nameKey("CR1", "Lead"), null);
  assertEquals(nameKey("Juan", null), null);
  assertEquals(nameKey("Cliente", "Tienda"), null);
});

const mk = (contacts: any[], extra: any = {}) => ({
  contacts, alumnos: [], aliases: [], reservations: [], participants: [], externals: [], suppressed: [], brevoBlocked: new Set<string>(), ...extra,
});
const emails = (d: any) => [...computeSanLuisAudience(d).allowed].sort();

Deno.test("une por teléfono original aunque el normalizado esté vacío, y deja una sola dirección", () => {
  const d = mk([
    c("m1", "uno@ej.test", { telefono: "+54 9 11 4567-8923", telefono_normalizado: "5491145678923" }),
    c("m2", "dos@ej.test", { telefono: "011 15 4567 8923", telefono_normalizado: null }),
  ]);
  const r = computeSanLuisAudience(d);
  assertEquals([...r.allowed], ["uno@ej.test"]);
  assertEquals(r.counts.duplicado_persona, 1);
  assertEquals(r.counts.unidos_por_telefono, 1);
});

Deno.test("una baja, supresión, bloqueo o reserva en cualquier dirección excluye al grupo entero (transitivo)", () => {
  const tel = { telefono: "1145678923" };
  const otro = { telefono: "3514567892" };
  // baja en un contacto enlazado solo por teléfono
  assertEquals(emails(mk([c("m1", "a@ej.test", tel), c("m2", "b@ej.test", { ...tel, opt_in_marketing: false, opt_out_at: "2026-01-01" })])), []);
  // supresión local y bloqueo de Brevo sobre el otro correo
  assertEquals(emails(mk([c("m1", "a@ej.test", tel), c("m2", "b@ej.test", { ...tel, opt_in_marketing: false })], { suppressed: [{ id: "s", email: "b@ej.test" }] })), []);
  assertEquals(emails(mk([c("m1", "a@ej.test", tel), c("m2", "b@ej.test", tel)], { brevoBlocked: new Set(["b@ej.test"]) })), []);
  // reserva pendiente de un externo cuyo teléfono coincide con el contacto; cadena teléfono → ficha → adicional
  const d = mk([c("m1", "a@ej.test", tel), c("m2", "adic@ej.test", otro), c("m3", "libre@ej.test")], {
    alumnos: [{ id: "f1", email: "ficha@ej.test", telefono: "+54 9 351 456 7892", fusionada_en: null, emails_adicionales: [] }],
    externals: [{ id: "x9", email: "ext@ej.test", telefono: "54 9 11 4567 8923" }, { id: "x8", email: "ficha@ej.test", telefono: null }],
    reservations: [
      { id: "r9", reservation_status: "pendiente_pago", estado: "pendiente_pago", external_participant_id: "x9" },
      { id: "r8", reservation_status: "confirmada", estado: "confirmada", external_participant_id: "x8" },
    ],
  });
  assertEquals(emails(d), ["libre@ej.test"]);
  // reserva cancelada no excluye
  d.reservations.forEach((r: any) => { r.reservation_status = "cancelada"; r.estado = "cancelada"; });
  assertEquals(emails(d), ["a@ej.test", "adic@ej.test", "libre@ej.test"]);
});

Deno.test("prioriza el email principal de la ficha vigente sobre secundarios", () => {
  const d = mk([
    c("m1", "viejo@ej.test", { alumno_id: "f1", es_email_secundario: true }),
    c("m2", "principal@ej.test", { telefono: "1145678923" }),
  ], { alumnos: [{ id: "f1", email: "Principal@ej.test", estado: "activo", telefono: "1145678923", fusionada_en: null, emails_adicionales: [] }] });
  assertEquals(emails(d), ["principal@ej.test"]);
});

Deno.test("mismo nombre: sin teléfonos se conserva uno; con teléfonos distintos son personas distintas; nunca fusiona por nombre", () => {
  const n = { nombre: "Laura", apellido: "Gómez" };
  // sin teléfono en uno: queda el comprobable, el alternativo se aparta
  let r = computeSanLuisAudience(mk([c("m1", "l1@ej.test", n), c("m2", "l2@ej.test", { ...n, telefono: "1145678923" })]));
  assertEquals([...r.allowed], ["l2@ej.test"]);
  assertEquals(r.counts.homonimo_sin_corroborar, 1);
  assertEquals(r.counts.duplicado_persona, 0);
  // homónimos con teléfonos identificables y distintos: ambos
  assertEquals(emails(mk([c("m1", "l1@ej.test", { ...n, telefono: "3514567892" }), c("m2", "l2@ej.test", { ...n, telefono: "1145678923" })])), ["l1@ej.test", "l2@ej.test"]);
  // nombres genéricos no se agrupan
  assertEquals(emails(mk([c("m1", "g1@ej.test", { nombre: "CR1", apellido: "" }), c("m2", "g2@ej.test", { nombre: "CR1", apellido: "" })])), ["g1@ej.test", "g2@ej.test"]);
  // homónimo de alguien con baja y sin teléfono que lo distinga: apartado; con teléfonos distintos: se conserva
  const baja = c("m9", "baja@ej.test", { ...n, opt_in_marketing: false, opt_out_at: "2026-01-01", telefono: "3514567892" });
  assertEquals(emails(mk([c("m1", "l1@ej.test", n), baja])), []);
  assertEquals(emails(mk([c("m1", "l1@ej.test", { ...n, telefono: "1145678923" }), baja])), ["l1@ej.test"]);
});

Deno.test("un teléfono repetido en demasiados registros no une identidades", () => {
  const rows = Array.from({ length: 8 }, (_, i) => c(`m${i}`, `p${i}@ej.test`, { telefono: "1145678923" }));
  const r = computeSanLuisAudience(mk(rows));
  assertEquals(r.allowed.size, 8);
  assertEquals(r.counts.telefonos_descartados, 1);
});

Deno.test("agenda CR1 + local de 8 dígitos: una dirección y bloqueo de otra excluye todo el conjunto", () => {
  const etiqueta = { nombre: "Apodo", apellido: "CR1" }, telefono = "+54 9 45678923";
  const d = mk([
    c("q1", "q1@ej.test", { ...etiqueta, telefono }),
    c("q2", "q2@ej.test", { ...etiqueta, telefono }),
    c("q3", "suprimida@ej.test", { ...etiqueta, telefono, opt_in_marketing: false }),
    c("ok", "ok@ej.test"),
  ], { suppressed: [{ id: "s", email: "suprimida@ej.test" }] });
  const r = computeSanLuisAudience(d);
  assertEquals([...r.allowed], ["ok@ej.test"]);
  assertEquals(r.counts.supresion_local, 0);
  assertEquals(r.counts.cuarentena_agenda, 2);

  const sinBloqueo = mk([
    c("q1", "q1@ej.test", { ...etiqueta, telefono }),
    c("q2", "q2@ej.test", { ...etiqueta, telefono }),
  ]);
  assertEquals(computeSanLuisAudience(sinBloqueo).allowed.size, 1);
  assertEquals(computeSanLuisAudience(sinBloqueo).counts.duplicado_persona, 1);
});

Deno.test("agenda CR1 no descarta homónimos con teléfonos completos contradictorios ni locales distintos", () => {
  const etiqueta = { nombre: "Apodo", apellido: "CR1" }, telefono = "+54 9 45678923";
  const contradictorios = mk([
    c("q1", "q1@ej.test", { ...etiqueta, telefono, telefono_normalizado: "1145678923" }),
    c("q2", "q2@ej.test", { ...etiqueta, telefono, telefono_normalizado: "3514567892" }),
  ]);
  assertEquals(emails(contradictorios), ["q1@ej.test", "q2@ej.test"]);
  const localesDistintos = mk([
    c("q1", "q1@ej.test", { ...etiqueta, telefono }),
    c("q2", "q2@ej.test", { ...etiqueta, telefono: "+54 9 45678924" }),
  ]);
  assertEquals(emails(localesDistintos), ["q1@ej.test", "q2@ej.test"]);
  assertEquals(emails(mk([
    c("g1", "g1@ej.test", { nombre: "CR1", apellido: "", telefono }),
    c("g2", "g2@ej.test", { nombre: "CR1", apellido: "", telefono }),
  ])), ["g1@ej.test", "g2@ej.test"]);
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
