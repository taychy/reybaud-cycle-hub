import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GroupBenefit } from "@/lib/groupBenefits";
import GroupBenefitPanel from "./GroupBenefitPanel";

const state = vi.hoisted(() => ({ rpc: vi.fn(), session: vi.fn(), impersonating: false }));
vi.mock("@/hooks/useMyEventBenefits", () => ({ useBenefitUserId: () => "alumno-1" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: state.rpc, auth: { getSession: state.session } } }));
vi.mock("@/contexts/ImpersonationContext", () => ({ useImpersonation: () => ({ isImpersonating: state.impersonating }) }));

const base: GroupBenefit = {
  event_id: "carrera-1", status: "activo", conditions: "Solo para la distancia larga", version: 1,
  valid_from: "2027-01-01", valid_until: "2027-02-28", paid_per_block: 9, spots_per_block: 1, staff_reserved: 1,
  granted: 1, draw_open: false, reported: 18, validated: 17, can_participate: true,
  my_status: null, my_distance: null, my_reference: null,
};
let client: QueryClient;
beforeEach(() => {
  client = new QueryClient();
  state.session.mockResolvedValue({ data: { session: { user: { id: "alumno-1" } } } });
  state.rpc.mockResolvedValue({ error: null });
});
const panel = (overrides: Partial<GroupBenefit> = {}) => (
  <QueryClientProvider client={client}><GroupBenefitPanel group={{ ...base, ...overrides }} /></QueryClientProvider>
);
const sent = (input: object) => waitFor(() => expect(state.rpc).toHaveBeenLastCalledWith("student_group_benefit", {
  p_event_id: "carrera-1", p_input: input,
}));
const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
afterEach(() => { cleanup(); client.clear(); vi.clearAllMocks(); state.impersonating = false; });

describe("Beneficio colectivo desde el perfil de alumno", () => {
  it("suma solo validadas y no confunde la meta con un cupo otorgado", () => {
    const view = render(panel());
    expect(screen.getByText("Solo para la distancia larga")).toBeVisible();
    expect(screen.getByText(/28\/02\/2027/)).toBeVisible();
    expect(screen.getByText("17 validadas · 1 en revisión")).toBeVisible();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "8 de 9");
    view.rerender(panel({ validated: 18 }));
    expect(screen.getByText("2 cupos estimados · 1 sin confirmar")).toBeVisible();
    expect(screen.getByText("1 cupo confirmado por la organización")).toBeVisible();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "9 de 9");
    expect(screen.queryByRole("button", { name: /sorteo/ })).toBeNull();
    view.rerender(panel({ validated: 18, granted: 2 }));
    expect(screen.getByText("2 cupos confirmados por la organización")).toBeVisible();
    expect(screen.getAllByText("1 cupo")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /sorteo/ })).toBeNull();
  });

  it("adapta los bloques y la distribución a las reglas de cada carrera", () => {
    render(panel({ paid_per_block: 5, spots_per_block: 2, granted: 4, staff_reserved: 0 }));
    expect(screen.getByText("6 cupos estimados · 2 sin confirmar")).toBeVisible();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "2 de 5");
    expect(screen.queryByText("Profes de la Escuela")).toBeNull();
    expect(screen.getByText("4 cupos")).toBeVisible();
  });

  it("permite avisar de un toque, informa qué datos se comparten y evita doble envío", async () => {
    const invalidate = vi.spyOn(client, "invalidateQueries");
    render(panel());
    const button = screen.getByRole("button", { name: /Sumar al equipo/ });
    expect(button).toHaveAccessibleDescription(/nombre, apellido, distancia y número de inscripción.*email/);
    fireEvent.click(button);
    fireEvent.click(button);
    await sent({ action: "report", distance: "", reference: "", consent: true });
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["my-event-benefits"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin-group-benefit"] });
  });

  it("corrige un aviso rechazado sin enviar identificadores del alumno y sin arrastrar datos a otra carrera", async () => {
    const view = render(panel({ my_status: "rechazada", my_distance: "80 km", my_reference: "ABC" }));
    expect(screen.getByLabelText("Distancia")).toHaveValue("80 km");
    fireEvent.change(screen.getByLabelText("Número de inscripción"), { target: { value: " DEF " } });
    click(/Volver a enviar/);
    await sent({ action: "report", distance: "80 km", reference: "DEF", consent: true });
    view.rerender(panel({ event_id: "otra" }));
    expect(screen.getByLabelText("Número de inscripción")).toHaveValue("");
  });

  it("permite retirar el aviso pendiente sin ofrecer el sorteo ni un segundo aviso", async () => {
    const view = render(panel({ my_status: "pendiente", granted: 2, draw_open: true }));
    expect(screen.getAllByRole("button")).toHaveLength(1);
    click(/Retirar mi aviso/);
    await sent({ action: "withdraw" });
    view.rerender(panel({ my_status: "validada", granted: 2, draw_open: true }));
    expect(screen.getByRole("status")).toHaveTextContent(/ya sumó/);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("separa el sorteo del aporte y solo permite entrar o salir con cupo y convocatoria abierta", async () => {
    const view = render(panel({ draw_open: true }));
    expect(screen.queryByRole("button", { name: /sorteo/ })).toBeNull();
    view.rerender(panel({ granted: 2, draw_open: true }));
    click(/participar del sorteo/);
    await sent({ action: "draw" });
    view.rerender(panel({ granted: 2, draw_open: true, my_status: "sorteo" }));
    expect(screen.getAllByRole("button")).toHaveLength(1);
    click(/Salir del sorteo/);
    await sent({ action: "leave_draw" });
    view.rerender(panel({ granted: 2, my_status: "sorteo" }));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("un error deja reintentar sin confirmar una inscripción inexistente", async () => {
    state.rpc.mockResolvedValueOnce({ error: new Error("Sin conexión") });
    render(panel());
    click(/Sumar al equipo/);
    await waitFor(() => expect(client.getMutationCache().getAll()[0]?.state.status).toBe("error"));
    expect(screen.queryByText(/Recibimos tu aviso/)).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: /Sumar al equipo/ })).toBeEnabled());
    click(/Sumar al equipo/);
    await waitFor(() => expect(state.rpc).toHaveBeenCalledTimes(2));
  });

  it("si cambia la sesión al avisar, no atribuye el aporte a otro alumno", async () => {
    state.session.mockResolvedValue({ data: { session: { user: { id: "otro" } } } });
    render(panel());
    click(/Sumar al equipo/);
    await waitFor(() => expect(client.getMutationCache().getAll()[0]?.state.status).toBe("error"));
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("en Ver como y en modo lectura inhabilita las acciones sin mostrar información personal", () => {
    const view = render(panel({ can_participate: false, granted: 2, draw_open: true }));
    expect(screen.queryByRole("button")).toBeNull();
    state.impersonating = true;
    view.rerender(panel({ my_status: "rechazada", my_reference: "privado" }));
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByDisplayValue("privado")).toBeNull();
    expect(state.session).not.toHaveBeenCalled();
  });
});
