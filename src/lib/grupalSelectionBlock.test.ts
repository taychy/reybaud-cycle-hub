import { describe, it, expect } from "vitest";
import { resolveGrupalBlock } from "./grupalSelectionBlock";
import { computeNextPeriodFromFechaFin } from "./earlyRenewal";
const base = { categoria: "grupal", isEarlyRenewal: false, isUpgradeFlow: false, hasReuseSub: false };
const novPend = { planId: "g1", estado: "pendiente", fechaFin: "2026-11-30" };
describe("resolveGrupalBlock", () => {
  it("Nov pendiente mismo plan: bloquea y ofrece diciembre", () => {
    expect(resolveGrupalBlock({ ...base, planId: "g1", active: novPend })).toEqual({ kind: "same_plan", offerNextPeriod: true });
    expect(computeNextPeriodFromFechaFin("2026-11-30")).toEqual({ fechaInicio: "2026-12-01", fechaFin: "2026-12-31" });
  });
  it("Nov pagado mismo plan: bloquea sin ofrecer diciembre", () => {
    expect(resolveGrupalBlock({ ...base, planId: "g1", active: { ...novPend, estado: "activa" } })).toEqual({ kind: "same_plan", offerNextPeriod: false });
  });
  it("otro grupal mismo período: siempre bloquea", () => {
    expect(resolveGrupalBlock({ ...base, planId: "g2", active: { ...novPend, estado: "activa" } })?.kind).toBe("other_grupal");
    expect(resolveGrupalBlock({ ...base, planId: "g2", active: novPend, hasReuseSub: true })?.kind).toBe("other_grupal");
  });
  it("Pagar este plan (reuse) deja pagar noviembre", () => {
    expect(resolveGrupalBlock({ ...base, planId: "g1", active: novPend, hasReuseSub: true })).toBeNull();
  });
  it("renovación diciembre elegida no bloquea", () => {
    expect(resolveGrupalBlock({ ...base, planId: "g2", active: novPend, isEarlyRenewal: true })).toBeNull();
  });
});
