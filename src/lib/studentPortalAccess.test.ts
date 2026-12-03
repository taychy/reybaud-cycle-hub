import { describe, expect, it } from "vitest";
import { canConfirmPortalRelease } from "./studentPortalAccess";

describe("Liberación individual de acceso", () => {
  it("requiere motivo obligatorio", () => {
    expect(canConfirmPortalRelease("   ", true, true)).toBe(false);
  });
  it("requiere revisión de la suscripción", () => {
    expect(canConfirmPortalRelease("Caso regularizado individualmente", false, true)).toBe(false);
  });
  it("requiere revisión de cuenta corriente", () => {
    expect(canConfirmPortalRelease("Caso regularizado individualmente", true, false)).toBe(false);
  });
  it("habilita confirmación solo con ambas revisiones y motivo", () => {
    expect(canConfirmPortalRelease("Caso regularizado individualmente", true, true)).toBe(true);
  });
});