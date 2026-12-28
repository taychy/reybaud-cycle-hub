import { describe, expect, it } from "vitest";
import { packageVigentePrice } from "./packageVigentePrice";
import type { PriceStage } from "./priceStages";

const stage = (nombre: string, precio: number, desde: string, hasta: string | null): PriceStage => ({ id: nombre, package_id: "pkg-test", nombre, precio, currency: "ARS", vigente_desde: desde, vigente_hasta: hasta, incremento_pct: null, sort_order: 0, activo: true });
const stages = [stage("Etapa 1 — Precio actual", 1070000, "2026-11-28T03:00:00Z", "2026-12-28T03:00:00Z"), stage("Etapa 2 — Precio actualizado", 1177000, "2026-12-28T03:00:00Z", null)];

describe("resumen de paquete en administración", () => {
  it("muestra el importe y el nombre de la etapa vigente, no la base", () => {
    expect(packageVigentePrice(1070000, "ARS", stages, new Date("2026-12-28T19:00:00Z"))).toEqual({ precio: 1177000, currency: "ARS", stageName: "Etapa 2 — Precio actualizado" });
    expect(packageVigentePrice(1070000, "ARS", stages, new Date("2026-12-01T00:00:00Z")).stageName).toBe("Etapa 1 — Precio actual");
  });
  it("sin etapas (otros eventos) conserva la base sin nombre de etapa", () => {
    expect(packageVigentePrice(830000, "ARS", undefined)).toEqual({ precio: 830000, currency: "ARS", stageName: null });
  });
});
