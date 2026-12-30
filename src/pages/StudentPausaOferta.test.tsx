import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import StudentPausaOferta from "./StudentPausaOferta";

const rpc = vi.hoisted(() => vi.fn());
const imp = vi.hoisted(() => ({ isImpersonating: false }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/contexts/ImpersonationContext", () => ({ useImpersonation: () => imp }));
vi.mock("@/components/ImpersonationBanner", () => ({ default: () => null }));
vi.mock("@/assets/logo.png", () => ({ default: "logo.png" }));

const TOKEN = "c".repeat(64);
const base = { ok: true, alumno: "Alumno de prueba", periodo_inicio: "2027-01-01", periodo_fin: "2027-01-31",
  precio: 36750, moneda: "ARS", plan_pausa: "Plan reducido 50%", plan_retorno: "Grupal 2x" };
const oferta = (extra: Record<string, unknown>) => ({ data: { ...base, ...extra }, error: null });
const Where = () => { const l = useLocation(); return <div data-testid="where">{l.pathname + l.search}</div>; };

function show(token = TOKEN) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`/alumno/pausa/${token}`]}>
        <Routes>
          <Route path="/alumno/pausa/:token" element={<StudentPausaOferta />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const accepts = () => rpc.mock.calls.filter((c) => c[0] === "accept_my_pausa_oferta");

afterEach(() => { cleanup(); rpc.mockReset(); imp.isImpersonating = false; });

describe("Oferta personal de pausa (portal del alumno)", () => {
  it("abrir el enlace solo lee: muestra mes, precio vigente, condiciones y el botón exacto", async () => {
    rpc.mockResolvedValue(oferta({ oferta_estado: "disponible" }));
    show();
    expect(await screen.findByRole("button", { name: "Aceptar y pagar mi pausa" })).toBeEnabled();
    expect(screen.getByText("1–31 de enero de 2027")).toBeInTheDocument();
    expect(screen.getByText(/36\.750/)).toBeInTheDocument();
    expect(screen.getByText("Durante ese mes no tomás clases.")).toBeInTheDocument();
    expect(screen.getByText("Conservás tu lugar y tus grupos para la vuelta.")).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith("get_my_pausa_oferta", { p_token: TOKEN });
    expect(accepts()).toHaveLength(0);
  });

  it("rechazar («Ahora no») no llama al servidor ni cambia nada", async () => {
    rpc.mockResolvedValue(oferta({ oferta_estado: "disponible" }));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Ahora no" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/alumno");
    expect(accepts()).toHaveLength(0);
  });

  it("aceptar valida mes e importe vistos y abre el pago normal de esa cuota; doble clic = un solo pedido", async () => {
    let done: (v: unknown) => void = () => {};
    rpc.mockImplementation((name: string) => name === "accept_my_pausa_oferta"
      ? new Promise((res) => { done = res; })
      : Promise.resolve(oferta({ oferta_estado: "disponible" })));
    show();
    const b = await screen.findByRole("button", { name: "Aceptar y pagar mi pausa" });
    fireEvent.click(b); fireEvent.click(b);
    done(oferta({ oferta_estado: "pendiente_pago", creada: true, suscripcion_id: "cuota-pausa-1" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/alumno/pagos?pagarCuota=cuota-pausa-1");
    expect(accepts()).toHaveLength(1);
    expect(accepts()[0][1]).toEqual({ p_token: TOKEN, p_periodo: "2027-01-01", p_precio: 36750 });
  });

  it("reintento tras abandonar: reanuda la misma cuota", async () => {
    rpc.mockImplementation((name: string) => Promise.resolve(oferta(name === "accept_my_pausa_oferta"
      ? { oferta_estado: "pendiente_pago", creada: false, suscripcion_id: "cuota-pausa-1" }
      : { oferta_estado: "pendiente_pago", suscripcion_id: "cuota-pausa-1" })));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Aceptar y pagar mi pausa" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/alumno/pagos?pagarCuota=cuota-pausa-1");
  });

  it("ya pagada: lo informa y no ofrece cobrar de nuevo", async () => {
    rpc.mockResolvedValue(oferta({ oferta_estado: "pagada", suscripcion_id: "cuota-pausa-1" }));
    show();
    expect(await screen.findByText(/ya está paga/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aceptar y pagar mi pausa" })).not.toBeInTheDocument();
  });

  it.each([["baja", /baja en trámite/], ["cobro_automatico", /cobro automático/], ["cuota_existente", /otra cuota registrada/], ["inconsistente", /Escribinos/]])(
    "bloqueo %s: mensaje claro, sin botón de aceptar", async (bloqueo, texto) => {
      rpc.mockResolvedValue(oferta({ oferta_estado: "bloqueada", bloqueo }));
      show();
      expect(await screen.findByText(texto)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Aceptar y pagar mi pausa" })).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Escribir a la escuela" })).toBeInTheDocument();
    });

  it("si el servidor rechaza al aceptar (cambió el importe), no navega y pide revisar", async () => {
    rpc.mockImplementation((name: string) => Promise.resolve(name === "accept_my_pausa_oferta"
      ? oferta({ ok: false, oferta_estado: "disponible", bloqueo: "precio_cambio" })
      : oferta({ oferta_estado: "disponible" })));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Aceptar y pagar mi pausa" }));
    expect(await screen.findByText(/Cambió el importe/)).toBeInTheDocument();
    expect(screen.queryByTestId("where")).not.toBeInTheDocument();
  });

  it("otra cuenta o enlace ajeno: no muestra datos de la oferta", async () => {
    rpc.mockResolvedValue({ data: { ok: false, oferta_estado: "no_disponible" }, error: null });
    show();
    expect(await screen.findByText(/no está disponible para la cuenta/)).toBeInTheDocument();
    expect(screen.queryByText(/enero/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aceptar y pagar mi pausa" })).not.toBeInTheDocument();
  });

  it("un ID de alumno en la URL no consulta nada", async () => {
    show("3f0c6f0e-6a0b-4a51-9a44-0d8f2f1d9c11");
    expect(await screen.findByText(/no está disponible para la cuenta/)).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("error de consulta: reintentar, sin botón de aceptar", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "offline" } });
    show();
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aceptar y pagar mi pausa" })).not.toBeInTheDocument();
  });

  it("Ver como usuario: vista previa, sin poder aceptar por el alumno", async () => {
    imp.isImpersonating = true;
    rpc.mockResolvedValue(oferta({ oferta_estado: "disponible" }));
    show();
    const b = await screen.findByRole("button", { name: "Aceptar y pagar mi pausa" });
    expect(b).toBeDisabled();
    fireEvent.click(b);
    expect(accepts()).toHaveLength(0);
  });

  it("enlace atado a una baja: abrirlo solo lee y avisa del reemplazo; aceptar envía el consentimiento para esa solicitud", async () => {
    rpc.mockImplementation((name: string) => Promise.resolve(name === "get_my_pausa_oferta"
      ? oferta({ oferta_estado: "disponible", reemplaza_baja: true, baja_solicitud_id: "baja-ficticia" })
      : oferta({ oferta_estado: "pendiente_pago", creada: true, baja_reemplazada: true, suscripcion_id: "cuota-9" })));
    show();
    expect(await screen.findByRole("note")).toHaveTextContent("Al aceptar, reemplazás tu baja por la pausa de enero y queda una cuota de $ 36.750 para pagar.");
    expect(screen.getByText("Si no aceptás, no cambia nada: tu baja sigue igual.")).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Aceptar y pagar mi pausa" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/alumno/pagos?pagarCuota=cuota-9");
    expect(accepts()).toHaveLength(0);
    expect(rpc).toHaveBeenCalledWith("accept_my_pausa_oferta_baja",
      { p_token: TOKEN, p_periodo: "2027-01-01", p_precio: 36750, p_baja_solicitud_id: "baja-ficticia", p_consiente: true });
  });

  it("enlace atado a una baja: «Ahora no» deja la baja igual y si la baja cambió el enlace ya no sirve", async () => {
    rpc.mockResolvedValue(oferta({ oferta_estado: "disponible", reemplaza_baja: true, baja_solicitud_id: "baja-ficticia" }));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Ahora no" }));
    expect(rpc).toHaveBeenCalledTimes(1);
    cleanup(); rpc.mockReset();
    rpc.mockResolvedValue({ data: { ok: true, oferta_estado: "bloqueada", bloqueo: "baja_cambio" }, error: null });
    show();
    expect(await screen.findByText(/Tu solicitud de baja cambió/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aceptar y pagar mi pausa" })).not.toBeInTheDocument();
  });
});
