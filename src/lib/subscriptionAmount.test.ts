import { describe, it, expect } from "vitest";
import { subscriptionAmount, isSubscriptionPriceLocked } from "./subscriptionAmount";

describe("subscriptionAmount", () => {
  it("Lourdes dic prepagada: respeta snapshot 68.775 aunque el catálogo cambie", () => {
    expect(subscriptionAmount({ precio_base: 68775, precio_final: 68775 }, 73590)).toBe(68775);
  });
  it("beca 100%: final 0 no cae al catálogo", () => {
    expect(subscriptionAmount({ precio_base: 60000, precio_final: 0 }, 64200)).toBe(0);
  });
  it("descuento porcentual usa precio_final", () => {
    expect(subscriptionAmount({ precio_base: 100000, precio_final: 85000 }, 107000)).toBe(85000);
  });
  it("noviembre sin final usa base, no catálogo nuevo", () => {
    expect(subscriptionAmount({ precio_base: 60000, precio_final: null }, 64200)).toBe(60000);
  });
  it("sin snapshot cae al catálogo", () => {
    expect(subscriptionAmount({}, 64200)).toBe(64200);
  });
  it("panel resumen diciembre conserva 504.275 / 410.275 / 94.000", () => {
    const subs = [68775, 85000, 94000, 82500, 90000, 84000].map((p, i) => ({ precio_final: p, mp_status: i === 2 ? null : "approved" }));
    const total = subs.reduce((s, x) => s + subscriptionAmount(x), 0);
    const cobrado = subs.filter((s) => s.mp_status === "approved").reduce((s, x) => s + subscriptionAmount(x), 0);
    expect(total).toBe(504275);
    expect(cobrado).toBe(410275);
    expect(total - cobrado).toBe(94000);
  });
});

describe("isSubscriptionPriceLocked", () => {
  it("bloquea MP approved (Lourdes) y pagadas", () => {
    expect(isSubscriptionPriceLocked({ estado: "pendiente_pago", mp_status: "approved" })).toBe(true);
    expect(isSubscriptionPriceLocked({ estado: "activa" })).toBe(true);
  });
  it("permite revisar pendientes sin pago", () => {
    expect(isSubscriptionPriceLocked({ estado: "pendiente_pago", mp_status: null })).toBe(false);
  });
});
