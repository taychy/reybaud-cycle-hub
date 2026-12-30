import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ProgramarPausaDialog from "./ProgramarPausaDialog";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const quote = {
  ok: true, alumno: "Alumno de prueba", precio: 36750, moneda: "ARS",
  periodo_inicio: "2027-01-01", periodo_fin: "2027-01-31",
  plan_pausa: "Plan reducido 50%", plan_retorno: { nombre: "Pase Libre" },
};

function show() {
  const onDone = vi.fn(), onClose = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <ProgramarPausaDialog open alumnoId="test" onDone={onDone} onClose={onClose} />
  </QueryClientProvider>);
  return { onDone, onClose };
}

afterEach(() => { cleanup(); rpc.mockReset(); });

describe("Programar pausa mensual", () => {
  it("no guarda al consultar ni al cancelar", async () => {
    rpc.mockResolvedValue({ data: quote });
    const { onClose } = show();
    await screen.findByText("Pase Libre");
    expect(rpc).toHaveBeenCalledWith("admin_programar_pausa_mensual", { p_alumno_id: "test" });
    expect((screen.getByRole("button", {name:"Programar pausa"}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", {name:"Cancelar"}));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("revalida período y precio y evita enviar dos veces", async () => {
    rpc.mockResolvedValueOnce({ data: quote }).mockResolvedValueOnce({ data: { ...quote, creada: true } });
    const { onDone } = show();
    fireEvent.click(await screen.findByRole("checkbox"));
    const confirm = screen.getByRole("button", {name:"Programar pausa"});
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenLastCalledWith("admin_programar_pausa_mensual", {
      p_alumno_id: "test", p_periodo: "2027-01-01", p_precio_esperado: 36750, p_confirmar: true,
    });
  });
  it("no ofrece repetir una pausa conciliada ni la muestra como deuda", async () => {
    rpc.mockResolvedValue({ data: { ...quote, ya_programada: true, estado:"conciliado" } });
    show();
    await screen.findByText(/Ya hay una pausa/);
    expect(screen.queryByText(/pendiente de pago/i)).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", {name:"Programar pausa"})).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
