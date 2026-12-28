import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GroupAdminData, GroupEntry } from "@/lib/groupBenefits";
import GroupBenefitEditor from "./GroupBenefitEditor";

const m = vi.hoisted(() => ({ rpc: vi.fn(), getSession: vi.fn(), download: vi.fn(), error: vi.fn() }));
vi.mock("@/hooks/useMyEventBenefits", () => ({ useBenefitUserId: () => "admin" }));
vi.mock("@/contexts/ImpersonationContext", () => ({ useImpersonation: () => ({ isImpersonating: false }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: m.rpc, auth: { getSession: m.getSession } } }));
vi.mock("@/lib/groupBenefitReport", () => ({ downloadGroupBenefitReport: m.download }));
vi.mock("sonner", () => ({ toast: { error: m.error, success: vi.fn() } }));

const entry = (status: GroupEntry["status"], nombre: string): GroupEntry => ({
  id: nombre, nombre, apellido: "Prueba", email: null, distance: "120 km", reference: "00042",
  status, version: 3, created_at: "2027-01-02",
});
const saved: GroupAdminData = {
  event_title: "Prueba", event_date: "2027-02-15",
  rules: { status: "activo", valid_from: "2027-01-01", valid_until: "2027-02-05", paid_per_block: 1,
    spots_per_block: 1, staff_reserved: 1, granted: 1, draw_open: false, conditions: "", version: 1 },
  entries: [entry("validada", "Una"), entry("validada", "Otra"), entry("pendiente", "Alicia"), entry("sorteo", "Eva")],
};

let client: QueryClient;
async function open(data: GroupAdminData = saved) {
  m.rpc.mockResolvedValue({ data, error: null });
  render(<QueryClientProvider client={client}><GroupBenefitEditor eventId="test-race" /></QueryClientProvider>);
  expect(m.rpc).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /Beneficio colectivo/ }));
  await screen.findByText("Reglas y cupos");
  expect(m.rpc).toHaveBeenCalledWith("admin_group_benefit", { p_event_id: "test-race", p_input: null });
}

const sent = (input: object) => waitFor(() => expect(m.rpc).toHaveBeenLastCalledWith("admin_group_benefit", {
  p_event_id: "test-race", p_input: input,
}));

beforeEach(() => {
  client = new QueryClient();
  m.getSession.mockResolvedValue({ data: { session: { user: { id: "admin" } } } });
});
afterEach(() => { cleanup(); client.clear(); vi.resetAllMocks(); });

describe("Administración de liberados", () => {
  it("una carrera nueva requiere indicar cantidad, fechas y activación explícita", async () => {
    await open({ ...saved, rules: null, entries: [] });
    fireEvent.click(screen.getByText("Guardar borrador"));
    expect(m.rpc).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2027-01-10" } });
    fireEvent.change(screen.getByLabelText("Inscripciones pagas por grupo"), { target: { value: "9" } });
    fireEvent.click(screen.getByText("Guardar borrador"));
    await sent({ action: "save", rules: expect.objectContaining({
      paid_per_block: 9, status: "borrador", version: 0, granted: 0, staff_reserved: 1, draw_open: false,
    }) });
  });

  it("mantiene el sorteo cerrado hasta que se confirmen cupos de la comunidad", async () => {
    await open();
    fireEvent.click(screen.getByText("Reglas y cupos"));
    const toggle = screen.getByRole("checkbox", { name: /Abrir la inscripción/ });
    expect(toggle).toBeDisabled();
    const granted = screen.getByLabelText("Total otorgado por la organización");
    fireEvent.change(granted, { target: { value: "3" } });
    fireEvent.click(screen.getByText("Guardar cambios"));
    expect(m.rpc).toHaveBeenCalledTimes(1);
    fireEvent.change(granted, { target: { value: "2" } });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByText("Guardar cambios"));
    await sent({ action: "save", rules: { ...saved.rules, granted: 2, draw_open: true } });
  });

  it("separa el sorteo y valida solo la versión elegida", async () => {
    await open();
    const list = within(screen.getByRole("list", { name: /Inscripciones informadas/ }));
    expect(list.queryByText(/Eva/)).toBeNull();
    fireEvent.click(list.getByText("Validar"));
    await sent({ action: "review", id: "Alicia", status: "validada", version: 3 });
  });

  it("vuelve a consultar antes de exportar y no envía datos extra por defecto", async () => {
    await open();
    const fresh = { ...saved, entries: saved.entries.slice(0, 1) };
    m.rpc.mockResolvedValue({ data: fresh, error: null });
    fireEvent.click(screen.getByText("Descargar Excel (2)"));
    await waitFor(() => expect(m.download).toHaveBeenCalledWith(fresh, { includePending: false, includeEmail: false }));
  });

  it("no exporta la caché si falla el nuevo control de acceso", async () => {
    await open();
    m.getSession.mockResolvedValue({ data: { session: { user: { id: "otra-cuenta" } } } });
    fireEvent.click(screen.getByText("Descargar Excel (2)"));
    await waitFor(() => expect(m.error).toHaveBeenCalledWith(expect.stringContaining("perfil de administración")));
    expect(m.download).not.toHaveBeenCalled();
  });
});
