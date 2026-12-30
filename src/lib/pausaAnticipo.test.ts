import { describe, expect, it, vi } from "vitest";
import { recheckAdvance } from "./advanceCheckout";
import { getPendingSubscriptionQuote } from "./pendingSubscriptionQuote";
import { supabase } from "@/integrations/supabase/client";

vi.mock("./scheduledTariff", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./scheduledTariff")>()), todayAR: () => "2026-12-29",
}));
vi.mock("./pendingSubscriptionQuote", () => ({ getPendingSubscriptionQuote: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));

describe("Confirmación de anticipos durante una pausa", () => {
  const period = { fechaInicio: "2027-01-01", fechaFin: "2027-01-31" };
  const selected = {
    ...period, alumnoId: "a", key: "grupal|2027-01-01", planId: "pausa", subId: "pa-ene", sourceSubId: null,
  };
  const dic = {
    id: "dic", plan_id: "grupal", estado: "activa", fecha_inicio: "2026-12-01", fecha_fin: "2026-12-31",
    precio_base: 94000, precio_final: 94000, planes: { categoria: "grupal", nombre: "Pase libre" },
  };
  const cuota = {
    id: "pa-ene", plan_id: "pausa", estado: "pendiente", fecha_inicio: period.fechaInicio, fecha_fin: period.fechaFin,
    precio_base: 36750, precio_final: 36750, planes: { categoria: "pausa", nombre: "Plan reducido" },
  };
  function mockAccount(estado: string) {
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      const data = table === "suscripciones" ? [dic, { ...cuota, estado }] : [];
      return { select() { return this; }, eq() { return this; }, is() { return this; }, data, error: null } as never;
    });
    (supabase.rpc as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({ data: estado === "pendiente" ? [{
      suscripcion_id: cuota.id, plan_id: cuota.plan_id, periodo_inicio: period.fechaInicio,
      periodo_fin: period.fechaFin, saldo: 36750, importe: 36750,
    }] : [], error: null } as never);
  }
  it("rechaza el grupal si la pausa se concilió después de abrir la pantalla", async () => {
    mockAccount("conciliado");
    vi.mocked(getPendingSubscriptionQuote).mockResolvedValue(null);
    const proyeccion = { ...selected, planId: "grupal", subId: null, sourceSubId: "dic" };
    expect(await recheckAdvance(proyeccion, "a", "grupal", period, 94000)).toBe(false);
  });
  it("solo permite confirmar la misma pausa y por el saldo total ratificado", async () => {
    mockAccount("pendiente");
    vi.mocked(getPendingSubscriptionQuote).mockResolvedValue({ ...cuota, ok: true, paid: false, descuento_id: null });
    expect(await recheckAdvance(selected, "a", "pausa", period, 36750)).toBe(true);
    expect(await recheckAdvance(selected, "a", "pausa", period, 94000)).toBe(false);
    expect(await recheckAdvance({ ...selected, subId: "otra" }, "a", "pausa", period, 36750)).toBe(false);
    mockAccount("conciliado");
    expect(await recheckAdvance(selected, "a", "pausa", period, 36750)).toBe(false);
  });
});
