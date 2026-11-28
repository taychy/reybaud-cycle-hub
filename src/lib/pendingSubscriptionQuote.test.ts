import { describe, it, expect, vi } from "vitest";
import { parsePendingSubscriptionQuote, getPendingSubscriptionQuote } from "./pendingSubscriptionQuote";
import { tryReuseExistingSubscription, clearReuseSubId, setReuseSubId } from "./paymentReuseSub";
import { validateSubscriptionPayment } from "../../supabase/functions/_shared/subscription-checkout-guard";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
const id = "10000000-0000-4000-8000-000000000001";
const plan = "10000000-0000-4000-8000-000000000002";
const alumno = "10000000-0000-4000-8000-000000000003";
const quote = { ok: true, paid: false, id, plan_id: plan, fecha_inicio: "2026-12-01", fecha_fin: "2026-12-31", precio_base: 73500, precio_final: 73500, descuento_id: null };
describe("checkout por obligación existente", () => {
 it("mantiene diciembre y 73500 aun al entrar el 28/11", () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-28T20:00:00Z"));
  expect(parsePendingSubscriptionQuote(quote)).toMatchObject({ fecha_inicio: "2026-12-01", precio_final: 73500 });
  vi.useRealTimers();
 });
 it("rechaza pago aprobado de Lourdes sin recalcular 68775", () => {
  expect(() => parsePendingSubscriptionQuote({ ...quote, paid: true, precio_base: 68775, precio_final: 68775 })).toThrow("ya está pagada");
 });
 it("un error de cotización bloquea en vez de usar tarifa vieja", () => {
  expect(() => parsePendingSubscriptionQuote({ ok: false, error: "Revisar acuerdo" })).toThrow("Revisar acuerdo");
 });
 it("busca fallback solo del período presentado, nunca fecha_fin>=hoy solamente", async () => {
  clearReuseSubId(); rpc.mockResolvedValueOnce({ data: null, error: null });
  expect(await tryReuseExistingSubscription(alumno, plan, { estado: "pendiente", fecha_inicio: "2026-11-01", precio_final: 68775 })).toBeNull();
  expect(rpc).toHaveBeenLastCalledWith("get_pending_subscription_checkout", expect.objectContaining({ p_fecha_inicio: "2026-11-01", p_sub_id: null }));
 });
 it("RPC rechazada no genera fallback a INSERT", async () => {
  setReuseSubId(id); rpc.mockResolvedValueOnce({ data: null, error: { message: "Precio cambió" } });
  await expect(tryReuseExistingSubscription(alumno, plan, { estado: "pendiente", precio_final: 68775 })).rejects.toThrow("Precio cambió"); clearReuseSubId();
 });
 it("espera la respuesta real de cotización", async () => {
  rpc.mockResolvedValueOnce({ data: quote, error: null });
  expect(await getPendingSubscriptionQuote(alumno, plan, id, "2026-11-01")).toEqual(quote);
 });
});
describe("barrera antes de Mercado Pago", () => {
 it("autoriza solo 73500 validado por servidor", async () => {
  const mock = { rpc: vi.fn().mockResolvedValue({ data: quote, error: null }) };
  expect(await validateSubscriptionPayment(mock, { subId: id, alumnoId: alumno, planId: plan, expectedAmount: 73500 })).toEqual({ ok: true, amount: 73500 });
 });
 it("bloquea 68775 de noviembre sobre diciembre", async () => {
  const mock = { rpc: vi.fn().mockResolvedValue({ data: quote, error: null }) };
  expect((await validateSubscriptionPayment(mock, { subId: id, alumnoId: alumno, planId: plan, expectedAmount: 68775 })).ok).toBe(false);
 });
 it("beca 100% nunca crea un cobro de cero", async () => {
  const mock = { rpc: vi.fn().mockResolvedValue({ data: { ...quote, precio_final: 0 }, error: null }) };
  expect((await validateSubscriptionPayment(mock, { subId: id, alumnoId: alumno, planId: plan, expectedAmount: 0 })).ok).toBe(false);
 });
 it("sin importe presentado bloquea checkout antiguo", async () => {
  const mock = { rpc: vi.fn() };
  expect((await validateSubscriptionPayment(mock, { subId: id, alumnoId: alumno, planId: plan, expectedAmount: undefined })).ok).toBe(false);
  expect(mock.rpc).not.toHaveBeenCalled();
 });
});
