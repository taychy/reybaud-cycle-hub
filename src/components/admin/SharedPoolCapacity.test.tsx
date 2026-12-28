import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
import { SharedPoolCapacityLine, useSharedPoolCapacity } from "./SharedPoolCapacity";

const FULL = "evento-full-ficticio";
const MINI = "evento-mini-ficticio";
const OTRO = "evento-ajeno-ficticio";

function Probe({ eventId, ids, enabled = true }: { eventId: string; ids: string[]; enabled?: boolean }) {
  const pool = useSharedPoolCapacity(eventId, ids, enabled);
  return (
    <div>
      {ids.map((id) => (
        <div key={id} data-testid={id}>
          <SharedPoolCapacityLine cap={pool.get(id)} onRetry={pool.retry} />
        </div>
      ))}
    </div>
  );
}
const ok = (remaining: number, group_capacity: number) => ({ data: { ok: true, remaining, group_capacity }, error: null });

describe("Cupo compartido Full y Mini en el editor de paquetes", () => {
  beforeEach(() => rpc.mockReset());

  it("Full y Mini muestran las mismas plazas del servidor, sin sumarlas", async () => {
    rpc.mockResolvedValue(ok(7, 20));
    const { rerender } = render(<Probe eventId={FULL} ids={["doble-full"]} />);
    expect(screen.getByTestId("doble-full")).toHaveTextContent("consultando");
    await waitFor(() => expect(screen.getByTestId("doble-full")).toHaveTextContent("Cupo compartido Full y Mini · 7 plazas disponibles · capacidad del tipo: 20"));
    expect(rpc).toHaveBeenCalledWith("get_trip_request_capacity", { p_event_id: FULL, p_package_id: "doble-full" });

    rerender(<Probe eventId={MINI} ids={["doble-mini"]} />);
    // al cambiar de evento no queda ningún número anterior
    expect(screen.getByTestId("doble-mini")).toHaveTextContent("consultando");
    await waitFor(() => expect(screen.getByTestId("doble-mini")).toHaveTextContent("7 plazas disponibles · capacidad del tipo: 20"));
    expect(rpc).toHaveBeenLastCalledWith("get_trip_request_capacity", { p_event_id: MINI, p_package_id: "doble-mini" });
  });

  it("sin plazas dice «Sin cupo disponible» y no habla de alojamiento faltante", async () => {
    rpc.mockResolvedValue(ok(0, 20));
    render(<Probe eventId={FULL} ids={["individual"]} />);
    await waitFor(() => expect(screen.getByTestId("individual")).toHaveTextContent("Sin cupo disponible · capacidad del tipo: 20"));
    expect(screen.queryByText(/Sin alojamiento cargado|no se puede vender/)).toBeNull();
  });

  it("las dos cabañas comparten las mismas plazas: cada una muestra el mismo valor", async () => {
    rpc.mockResolvedValue(ok(3, 8));
    render(<Probe eventId={FULL} ids={["cabana-pc", "cabana-sin-comidas"]} />);
    for (const id of ["cabana-pc", "cabana-sin-comidas"]) {
      await waitFor(() => expect(screen.getByTestId(id)).toHaveTextContent("3 plazas disponibles · capacidad del tipo: 8"));
    }
  });

  it("error u ok falso: «no disponible» sin números, y reintenta", async () => {
    rpc.mockImplementation((_fn: string, a: { p_package_id: string }) =>
      Promise.resolve(a.p_package_id === "falla" ? { data: null, error: { message: "x" } } : { data: { ok: false }, error: null }),
    );
    render(<Probe eventId={FULL} ids={["falla", "ok-falso"]} />);
    for (const id of ["falla", "ok-falso"]) {
      await waitFor(() => expect(screen.getByTestId(id)).toHaveTextContent("Cupo compartido Full y Mini · no disponible"));
      expect(screen.getByTestId(id).textContent).not.toMatch(/\d/);
    }
    rpc.mockResolvedValue(ok(2, 20));
    fireEvent.click(screen.getAllByRole("button", { name: /Reintentar/ })[0]);
    await waitFor(() => expect(screen.getByTestId("falla")).toHaveTextContent("2 plazas disponibles"));
  });

  it("respuesta incompleta no inventa capacidad", async () => {
    rpc.mockResolvedValue({ data: { ok: true, remaining: 4 }, error: null });
    render(<Probe eventId={FULL} ids={["doble"]} />);
    await waitFor(() => expect(screen.getByTestId("doble")).toHaveTextContent("no disponible"));
  });

  it("se actualiza al recuperar el foco", async () => {
    rpc.mockResolvedValue(ok(5, 20));
    render(<Probe eventId={FULL} ids={["doble"]} />);
    await waitFor(() => expect(screen.getByTestId("doble")).toHaveTextContent("5 plazas"));
    rpc.mockResolvedValue(ok(4, 20));
    fireEvent.focus(window);
    await waitFor(() => expect(screen.getByTestId("doble")).toHaveTextContent("4 plazas"));
  });

  it("otros eventos no consultan el cupo compartido", async () => {
    render(<Probe eventId={OTRO} ids={["paquete"]} enabled={false} />);
    await Promise.resolve();
    expect(rpc).not.toHaveBeenCalled();
  });
});
