import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { reminderOffsets, reminderRecipient, reservationGetsReminders } from "./eligibility.ts";

const snapshot = { template: { installments: [{ numero: 1, reminders_config: [] }, { numero: 2, reminders_config: [] }] } };

Deno.test("canceladas, rechazadas, vencidas y lista de espera no reciben recordatorios", () => {
  for (const s of ["cancelada", "rechazada", "expirada", "lista_espera"]) assertEquals(reservationGetsReminders({ reservation_status: s, cancelled_at: null }), false);
  assertEquals(reservationGetsReminders({ reservation_status: "pendiente_pago", cancelled_at: "2026-12-07" }), false);
  assertEquals(reservationGetsReminders(null), false);
  for (const s of ["pendiente_pago", "confirmada", "reserva_confirmada"]) assertEquals(reservationGetsReminders({ reservation_status: s, cancelled_at: null }), true);
});

Deno.test("enero sin configuración propia usa los mismos días que octubre", () => {
  assertEquals(reminderOffsets({ installment_type: "cuota", installment_number: 1 }, snapshot), [-7, -2, 0, 3, 7]);
  assertEquals(reminderOffsets({ installment_type: "cuota", installment_number: 2 }, snapshot), [-14, -7, -2, 0, 3, 7]);
  assertEquals(reminderOffsets({ installment_type: "sena", installment_number: 0 }, snapshot), [0, 1, 3]);
});

Deno.test("la configuración copiada al plan manda sobre los valores por defecto", () => {
  const s = { template: { installments: [{ numero: 1, reminders_config: [-7, -2, 0, 3, 7] }, { numero: 2, reminders_config: [-7, -2, 0, 3, 7] }] } };
  assertEquals(reminderOffsets({ installment_type: "cuota", installment_number: 2 }, s), [-7, -2, 0, 3, 7]);
});

Deno.test("participante sin ficha recibe aviso solo en viajes del circuito habilitado", () => {
  const r = { external_email: " Externo@Example.com ", external_first_name: "Ana" };
  assertEquals(reminderRecipient(null, r, false), null);
  assertEquals(reminderRecipient(null, r, true), { nombre: "Ana", email: "externo@example.com" });
  assertEquals(reminderRecipient(null, { external_email: "no-es-mail" }, true), null);
  assertEquals(reminderRecipient({ nombre: "Lu", email: "lu@example.com" }, r, true), { nombre: "Lu", email: "lu@example.com" });
});
