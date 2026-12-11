import { fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import SanLuis2027 from "./SanLuis2027";
import { sanLuisPackages } from "@/lib/sanLuisPreRegistration";

vi.mock("@/hooks/useTripNativeFlow", () => ({ useTripNativeFlow: () => false, useTripMpEnabled: () => false }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn().mockResolvedValue({ data: { ok: true, remaining: 9 }, error: null }) } }));
vi.mock("@/hooks/useTripBookingIdentity", () => ({ useTripBookingIdentity: () => ({ identity: null, loading: false, error: '', revision: 0, isImpersonating: false }) }));
beforeAll(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterAll(() => vi.unstubAllGlobals());

describe("San Luis · precio de la elección actual", () => {
  const cases = [["full", 0, 1950000], ["full", 1, 2480000], ["full", 2, 1950000], ["full", 3, 1420000], ["mini", 0, 1070000], ["mini", 1, 1340000], ["mini", 2, 1070000], ["mini", 3, 830000]] as const;
  it.each(cases)("%s modalidad %i muestra su tarifa ARS %i, no el precio de entrada", async (camp, index, price) => {
    render(<MemoryRouter><SanLuis2027 /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }));
    fireEvent.change(screen.getByLabelText("Camp *"), { target: { value: camp } });
    fireEvent.change(screen.getByLabelText("Alojamiento *"), { target: { value: sanLuisPackages[camp][index].id } });
    await waitFor(() => expect(screen.getByText("9 plazas dentro del límite para esta modalidad")).toBeTruthy());
    const summary = within(screen.getByRole("region", { name: "Resumen de solicitud" }));
    expect(summary.getAllByText(new RegExp(price.toLocaleString("es-AR").replace(/\./g, "\\.")))).toHaveLength(2);
    if (index !== 3) {
      const entryPrice = camp === "full" ? "1.420.000" : "830.000";
      expect(summary.queryByText(new RegExp(entryPrice.replace(/\./g, "\\.")))).toBeNull();
    }
  });
});