import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RefacturacionModal, type RefacturacionPlan } from "./RefacturacionModal";

const state = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  rpc: (...a: any[]) => state.rpc(...a),
  functions: { invoke: (...a: any[]) => state.invoke(...a) },
} }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));

const factura = {
  id: "f1", cliente_nombre: "Cliente Prueba", monto: 830000, moneda: "ARS",
  numero_comprobante: "00001-00000131", tipo_comprobante: 11, emisor_id: "e1",
};
const plan: RefacturacionPlan = {
  id: "p1", factura_origen_id: "f1", nota_credito_id: null, factura_reemplazo_id: null,
  items: [{ descripcion: "Alojamiento", importe_centavos: 60000000 }, { descripcion: "Servicios", importe_centavos: 23000000 }],
  total_centavos: 83000000, nc_idempotency_key: "11111111-1111-4111-8111-111111111111",
};
const ncTotal = { monto: 830000, estado: "emitida", cae: "7000", numero_comprobante: "00001-00000009" };

function open(props: Partial<React.ComponentProps<typeof RefacturacionModal>> = {}) {
  const onChanged = vi.fn();
  render(<RefacturacionModal open onOpenChange={() => {}} factura={factura} plan={null} notas={[]} reemplazo={null} onChanged={onChanged} {...props} />);
  return onChanged;
}

beforeEach(() => {
  state.rpc.mockReset(); state.invoke.mockReset();
  state.rpc.mockResolvedValue({ data: { factura_reemplazo_id: "r1" }, error: null });
  state.invoke.mockResolvedValue({ data: { numero_comprobante: "00001-00000200", cae: "1" }, error: null });
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("RefacturacionModal", () => {
  it("prepara y previsualiza sin emitir nada, y no guarda si los ítems no suman el total", async () => {
    const onChanged = open();
    fireEvent.change(screen.getByLabelText("Descripción del ítem 1"), { target: { value: "Alojamiento" } });
    fireEvent.change(screen.getByLabelText("Importe del ítem 1"), { target: { value: "600.000,00" } });
    fireEvent.change(screen.getByLabelText("Descripción del ítem 2"), { target: { value: "Servicios" } });
    fireEvent.change(screen.getByLabelText("Importe del ítem 2"), { target: { value: "229.999,99" } });
    const guardar = screen.getByRole("button", { name: "Guardar preparación" }) as HTMLButtonElement;
    expect(guardar.disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("Falta asignar");

    fireEvent.change(screen.getByLabelText("Importe del ítem 2"), { target: { value: "230.000,00" } });
    expect(guardar.disabled).toBe(false);
    expect(screen.queryByRole("button", { name: "Emitir nota de crédito total" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Emitir factura de reemplazo" })).toBeNull();
    fireEvent.click(guardar);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(state.rpc).toHaveBeenCalledWith("admin_prepare_refacturacion", {
      p_factura_id: "f1",
      p_items: [{ descripcion: "Alojamiento", importe_centavos: 60000000 }, { descripcion: "Servicios", importe_centavos: 23000000 }],
    });
    expect(state.invoke).not.toHaveBeenCalled();
  });

  it("con la preparación guardada solo ofrece la nota de crédito total, con confirmación y clave fija", async () => {
    open({ plan });
    expect(screen.queryByRole("button", { name: "Emitir factura de reemplazo" })).toBeNull();
    (window.confirm as any).mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Emitir nota de crédito total" }));
    expect(state.invoke).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Emitir nota de crédito total" }));
    await waitFor(() => expect(state.invoke).toHaveBeenCalledTimes(1));
    expect(state.invoke).toHaveBeenCalledWith("emit-nota-credito-afip", { body: {
      factura_id: "f1", monto: 830000, motivo: "Refacturación en dos ítems", idempotency_key: plan.nc_idempotency_key,
    } });
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("no ofrece el reemplazo mientras la nota de crédito está en proceso", () => {
    open({ plan, notas: [{ ...ncTotal, estado: "enviando", cae: null }] });
    expect(screen.queryByRole("button", { name: "Emitir factura de reemplazo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Emitir nota de crédito total" })).toBeNull();
  });

  it("con nota de crédito total autorizada crea el reemplazo en el servidor y lo emite por el circuito existente", async () => {
    open({ plan, notas: [ncTotal] });
    expect(screen.queryByRole("button", { name: "Emitir nota de crédito total" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Emitir factura de reemplazo" }));
    await waitFor(() => expect(state.invoke).toHaveBeenCalledTimes(1));
    expect(state.rpc).toHaveBeenCalledWith("admin_crear_factura_reemplazo", { p_refacturacion_id: "p1" });
    expect(state.invoke).toHaveBeenCalledWith("emit-factura-afip", { body: { factura_id: "r1" } });
  });

  it("si el servidor rechaza el reemplazo no se emite nada", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { message: "El reemplazo solo se habilita con una nota de crédito total autorizada por ARCA" } });
    const onChanged = open({ plan, notas: [ncTotal] });
    fireEvent.click(screen.getByRole("button", { name: "Emitir factura de reemplazo" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(state.invoke).not.toHaveBeenCalled();
  });

  it("bloquea con nota de crédito parcial y cierra el circuito cuando el reemplazo ya está emitido", () => {
    open({ plan, notas: [{ ...ncTotal, monto: 100000 }] });
    expect(screen.getByRole("alert").textContent).toContain("nota de crédito parcial");
    expect(screen.queryByRole("button", { name: /Emitir/ })).toBeNull();
    cleanup();
    open({
      plan: { ...plan, factura_reemplazo_id: "r1", nota_credito_id: "n1" }, notas: [ncTotal],
      reemplazo: { id: "r1", estado: "emitida", cae: "9", numero_comprobante: "00001-00000200", error_detalle: null },
    });
    expect(screen.queryByRole("button", { name: /Emitir|Guardar/ })).toBeNull();
    expect((screen.getByLabelText("Importe del ítem 1") as HTMLInputElement).disabled).toBe(true);
  });
});
