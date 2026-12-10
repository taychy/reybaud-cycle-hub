import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeliveryCaseAction, DeliveryCaseList } from "./DeliveryCases";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: mocks }));
const line = {
  id: "line",
  product_name: "Jersey",
  quantity: 2,
  variant_selection: { Talle: "S", Color: "Negro" },
  product: {
    variants: [
      { name: "Talle", options: ["S", "M"] },
      { name: "Color", options: ["Negro", "Blanco"] },
    ],
  },
};
beforeEach(() => {
  mocks.rpc.mockResolvedValue({ error: null });
  mocks.from.mockImplementation(() => ({
    select: () => ({ eq: async () => ({ data: [line] }) }),
  }));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});
describe("Solicitudes sobre la entrega", () => {
  it("mantiene el talle al cambiar solo el color", async () => {
    render(
      <DeliveryCaseAction orderId="o" itemId="line" initialKind="previo" />,
    );
    fireEvent.click(screen.getByText("Cambiar talle o color"));
    expect(await screen.findByLabelText("Talle")).toHaveValue("S");
    expect(screen.getByText("Confirmar solicitud")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Color"), {
      target: { value: "Blanco" },
    });
    fireEvent.click(screen.getByText("Confirmar solicitud"));
    await waitFor(() =>
      expect(mocks.rpc).toHaveBeenCalledWith(
        "store_open_delivery_case",
        expect.objectContaining({
          p_item: "line",
          p_variant: { Talle: "S", Color: "Blanco" },
          p_quantity: 2,
        }),
      ),
    );
  });
  it("informa un faltante parcial", async () => {
    render(<DeliveryCaseAction orderId="o" initialKind="faltante" />);
    fireEvent.click(screen.getByText("Informar un problema con la entrega"));
    await screen.findByLabelText("Cantidad afectada");
    fireEvent.click(screen.getByText("Confirmar solicitud"));
    await waitFor(() =>
      expect(mocks.rpc).toHaveBeenCalledWith(
        "store_open_delivery_case",
        expect.objectContaining({
          p_kind: "faltante",
          p_quantity: 1,
          p_variant: null,
        }),
      ),
    );
  });
  it("exige talle físico al reclasificar una entrega histórica", async () => {
    render(
      <DeliveryCaseAction orderId="o" initialKind="faltante" exchangeId="ex" />,
    );
    fireEvent.click(screen.getByText("Reclasificar cambio"));
    await screen.findByLabelText("Cantidad afectada");
    fireEvent.change(screen.getByLabelText("¿Qué pasó?"), {
      target: { value: "previo" },
    });
    fireEvent.change(screen.getByLabelText("Color"), {
      target: { value: "Blanco" },
    });
    expect(screen.getByText("Confirmar corrección")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Talle"), {
      target: { value: "S" },
    });
    fireEvent.click(screen.getByText("Confirmar corrección"));
    await waitFor(() =>
      expect(mocks.rpc).toHaveBeenCalledWith(
        "store_open_delivery_case",
        expect.objectContaining({
          p_exchange: "ex",
          p_variant: { Talle: "S", Color: "Blanco" },
        }),
      ),
    );
  });
  it("permite al staff registrar la variante realmente entregada", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mocks.from.mockImplementation(() => ({
      select: () => ({
        order: () => ({
          is: async () => ({
            data: [
              {
                id: "c",
                kind: "previo",
                quantity: 1,
                requested: { Talle: "M" },
                order: { order_number: 1 },
                line: { product_name: "Jersey" },
              },
            ],
          }),
        }),
      }),
    }));
    render(<DeliveryCaseList />);
    fireEvent.click(await screen.findByText("El alumno aceptó la original"));
    await waitFor(() =>
      expect(mocks.rpc).toHaveBeenCalledWith("store_resolve_delivery_case", {
        p_case: "c",
        p_outcome: "entrega_original",
        p_note: null,
      }),
    );
  });
});
