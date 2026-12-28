import { fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import SanLuis2027 from "./SanLuis2027";
import { sanLuisPackages } from "@/lib/sanLuisPreRegistration";

// Importes ficticios de servidor (etapa vigente); la página no debe usar ningún precio fijo.
const server = vi.hoisted(() => ({ prices: {} as Record<string, number>, stage: "Etapa 2 — Precio actualizado", fail: false }));
vi.mock("@/hooks/useTripNativeFlow", () => ({ useTripNativeFlow: () => false, useTripMpEnabled: () => false }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(async (name: string, args: { p_package_id: string }) => {
  if (name !== "get_trip_assisted_offer") return { data: { ok: true, remaining: 9 }, error: null };
  if (server.fail) return { data: { ok: false, error: "Paquete o condiciones no disponibles" }, error: null };
  const price = server.prices[args.p_package_id];
  return { data: { ok: true, price, stage_id: "stage-test", stage_nombre: server.stage, offer_id: `offer-${price}`, package: "Paquete", currency: "ARS", validity_hours: 48, automatic_payment_enabled: false, terms: { version: "test-v1", title: "Condiciones", text: "Condiciones verificadas. ".repeat(20) } }, error: null };
}) } }));
vi.mock("@/hooks/useTripBookingIdentity", () => ({ useTripBookingIdentity: () => ({ identity: null, loading: false, error: '', revision: 0, isImpersonating: false }) }));
beforeAll(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterAll(() => vi.unstubAllGlobals());
const stage2 = { full: [2145000, 2728000, 2145000, 1562000], mini: [1177000, 1474000, 1177000, 913000] } as const;
const setPrices = (factor = 1) => { server.prices = Object.fromEntries((["full", "mini"] as const).flatMap(c => sanLuisPackages[c].map((p, i) => [p.id, stage2[c][i] * factor]))); };
const rx = (n: number) => new RegExp(n.toLocaleString("es-AR").replace(/\./g, "\\."));
beforeEach(() => { server.fail = false; server.stage = "Etapa 2 — Precio actualizado"; setPrices(); window.history.replaceState(null, "", "/san-luis-2027"); });

describe("San Luis · precio de la etapa vigente", () => {
  const cases = (["full", "mini"] as const).flatMap(c => stage2[c].map((price, i) => [c, i, price] as const));
  it.each(cases)("%s modalidad %i: resumen, total, cuotas y tarjeta usan ARS %i del servidor", async (camp, index, price) => {
    render(<MemoryRouter><SanLuis2027 /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }));
    fireEvent.change(screen.getByLabelText("Camp *"), { target: { value: camp } });
    fireEvent.change(screen.getByLabelText("Alojamiento *"), { target: { value: sanLuisPackages[camp][index].id } });
    const summary = within(screen.getByRole("region", { name: "Resumen de solicitud" }));
    await waitFor(() => expect(summary.getAllByText(rx(price))).toHaveLength(2));
    expect(summary.getByText("Etapa 2 · precio vigente")).toBeTruthy();
    expect(summary.getByText(rx(Math.round(price * 0.3)))).toBeTruthy();
    expect(summary.getByText(rx(Math.round(price * 0.35)), { exact: false })).toBeTruthy();
    // Tarjeta de la modalidad y selector «Cambiar» con el mismo importe; ningún precio anterior en pantalla.
    const card = screen.getByRole("link", { name: `Reservar mi lugar: ${sanLuisPackages[camp][index].label}` }).closest("article")!;
    await waitFor(() => expect(within(card).getByText(rx(price))).toBeTruthy());
    expect(within(card).getByText(/Etapa 2 · ARS por ciclista/)).toBeTruthy();
    expect((screen.getByLabelText("Alojamiento *") as HTMLSelectElement).selectedOptions[0].textContent).toMatch(rx(price));
    expect(screen.queryByText(rx(sanLuisPackages[camp][index].price))).toBeNull();
  });

  it("«Desde» y los enlaces directos usan el importe vigente", async () => {
    window.history.replaceState(null, "", `/san-luis-2027?camp=mini&paquete=${sanLuisPackages.mini[1].id}`);
    render(<MemoryRouter><SanLuis2027 /></MemoryRouter>);
    const summary = within(screen.getByRole("region", { name: "Resumen de solicitud" }));
    await waitFor(() => expect(summary.getAllByText(rx(1474000))).toHaveLength(2));
    await waitFor(() => expect(screen.getByText(/Desde · cabaña sin almuerzo ni cena · Etapa 2/).parentElement!.textContent).toMatch(rx(913000)));
  });

  it("refleja la etapa y el importe que devuelva administración, sin tocar código", async () => {
    setPrices(2); server.stage = "Etapa 3 — Última semana";
    render(<MemoryRouter><SanLuis2027 /></MemoryRouter>);
    const summary = within(screen.getByRole("region", { name: "Resumen de solicitud" }));
    await waitFor(() => expect(summary.getAllByText(rx(3124000))).toHaveLength(2));
    expect(summary.getByText("Etapa 3 · precio vigente")).toBeTruthy();
  });

  it("sin oferta del servidor no muestra ningún precio ni permite reservar", async () => {
    server.fail = true;
    render(<MemoryRouter><SanLuis2027 /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText("Precio a confirmar").length).toBeGreaterThan(0));
    expect(screen.getByText("Precio no disponible por el momento. No se solicitó dinero.")).toBeTruthy();
    expect(screen.queryByText(/\d\.\d{3}\.\d{3}/)).toBeNull();
    expect((screen.getByRole("button", { name: "Reservar mi lugar" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
