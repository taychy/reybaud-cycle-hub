import { describe, it, expect } from "vitest";
import { parseContinuityNotice, validateExplanation } from "./continuityReview";
describe("continuity notice", () => {
  it("solo aparece desde 3 meses", () => {
    expect(parseContinuityNotice({ meses: 2, monto: 1 })).toBeNull();
    expect(parseContinuityNotice({ meses: 3, monto: 210000, explicado: false })).toEqual({ meses: 3, monto: 210000, explicado: false });
    expect(parseContinuityNotice(null)).toBeNull();
  });
  it("valida motivo y largo", () => {
    expect(validateExplanation("x", "")).not.toBeNull();
    expect(validateExplanation("salud", "a".repeat(501))).not.toBeNull();
    expect(validateExplanation("economico", "")).toBeNull();
  });
});
