import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import ProximosMesesSection from "./ProximosMesesSection";
import type { UpcomingRow } from "@/lib/proximosMeses";

const row = (o: Partial<UpcomingRow>): UpcomingRow => ({
  key: "grupal|2027-01-01", activity: "grupal", fechaInicio: "2027-01-01", fechaFin: "2027-01-31", periodo: "enero 2027",
  planId: "p", planNombre: "Grupal 2x mensual", moneda: "ARS", kind: "existente", subId: "jan", sourceSubId: null,
  amount: 80000, amountKind: "real", estado: "pendiente", action: { type: "pay" }, ...o,
});
const rows = [row({}), row({ key: "grupal|2027-02-01", periodo: "febrero 2027", kind: "proyectado", subId: null, amountKind: "estimado", estado: "a_generar", action: { type: "anterior", label: "enero 2027" } })];
const fmt = (n: number) => `$${n}`;
const view = (readOnly: boolean, onPay = vi.fn(), onMore = vi.fn()) => {
  render(<ProximosMesesSection rows={rows} readOnly={readOnly} payingKey={null} formatPrice={fmt} onPay={onPay} onMore={onMore} />);
  return { onPay, onMore };
};

describe("ProximosMesesSection", () => {
  it("el alumno paga la cuota existente y ve el orden y la diferencia entre importe real y estimado", () => {
    const { onPay, onMore } = view(false);
    expect(screen.getByText("Enero 2027")).toBeInTheDocument();
    expect(screen.getByText("Importe de la cuota")).toBeInTheDocument();
    expect(screen.getByText("Estimado · se confirma al pagar")).toBeInTheDocument();
    expect(screen.getByText("Pagá primero enero 2027.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Pagar/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Pagar" }));
    expect(onPay).toHaveBeenCalledWith(rows[0]);
    fireEvent.click(screen.getByRole("button", { name: "Ver más" }));
    expect(onMore).toHaveBeenCalledTimes(1);
  });
  it("Ver como usuario: muestra la acción como vista previa, deshabilitada y sin operar", () => {
    const { onPay } = view(true);
    const btn = screen.getByRole("button", { name: "Pagar · vista previa" });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(onPay).not.toHaveBeenCalled();
    expect(screen.getByText(/desde acá no se puede pagar por él/)).toBeInTheDocument();
  });
  it("sin filas no ocupa lugar", () => {
    const { container } = render(<ProximosMesesSection rows={[]} readOnly={false} payingKey={null} formatPrice={fmt} onPay={vi.fn()} onMore={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
