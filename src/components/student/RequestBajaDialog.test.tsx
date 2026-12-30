import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RequestBajaDialog from "./RequestBajaDialog";
import { PausaAlternativaPendiente } from "./PausaAlternativaBaja";

const rpc = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("sonner", () => ({ toast }));

const ALUMNO = "alumno-ficticio";
const BAJA = "baja-ficticia";
const oferta = { ok: true, oferta_estado: "disponible", alumno: "Alumno de prueba", periodo_inicio: "2027-01-01", periodo_fin: "2027-01-31",
  precio: 36750, moneda: "ARS", plan_pausa: "Plan reducido 50%" };
const calls = (name: string) => rpc.mock.calls.filter((c) => c[0] === name);
const writes = () => rpc.mock.calls.filter((c) => c[0] !== "get_my_pausa_alternativa_baja");
const wrap = (ui: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const onAccepted = vi.fn();
const onSubmitted = vi.fn();
const onOpenChange = vi.fn();
const open = () => wrap(<RequestBajaDialog open onOpenChange={onOpenChange} alumnoId={ALUMNO} onSubmitted={onSubmitted} onPausaAccepted={onAccepted} />);
const serve = (alt: unknown, accept?: unknown) => rpc.mockImplementation((name: string) =>
  name === "get_my_pausa_alternativa_baja" ? Promise.resolve(alt)
  : name === "accept_my_pausa_alternativa_baja" ? Promise.resolve(accept)
  : Promise.resolve({ data: "baja-nueva", error: null }));

afterEach(() => { cleanup(); rpc.mockReset(); [onAccepted, onSubmitted, onOpenChange, toast.success, toast.error].forEach((f) => f.mockReset()); });

describe("Pedido de baja de la escuela con la pausa de un mes como alternativa", () => {
  it("si es elegible, el primer paso ofrece la pausa con mes y precio vigentes, y la baja sigue a la vista", async () => {
    serve({ data: oferta, error: null });
    open();
    expect(await screen.findByText("Pausá enero por $ 36.750. Conservás tu lugar y tus grupos, sin clases ese mes.", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pausar un mes" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Seguir con la baja" })).toBeEnabled();
    expect(rpc).toHaveBeenCalledWith("get_my_pausa_alternativa_baja", { p_alumno_id: ALUMNO });
    expect(writes()).toHaveLength(0);
  });

  it("abrir, ver las condiciones, volver atrás y cerrar no escribe nada", async () => {
    serve({ data: oferta, error: null });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Pausar un mes" }));
    expect(screen.getByText("1–31 de enero de 2027")).toBeInTheDocument();
    expect(screen.getByText("Durante ese mes no tomás clases.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aceptar y pagar mi pausa" })).toBeEnabled();
    expect(screen.queryByText(/reemplazás tu baja/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Atrás" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(writes()).toHaveLength(0);
  });

  it("«Seguir con la baja» hace el mismo recorrido de siempre y no toca la pausa", async () => {
    serve({ data: oferta, error: null });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Seguir con la baja" }));
    expect(screen.getByText("Contanos el motivo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar solicitud" })).toBeDisabled();
    expect(calls("accept_my_pausa_alternativa_baja")).toHaveLength(0);
    expect(calls("request_baja_alumno")).toHaveLength(0);
  });

  it.each([
    ["no es elegible", { data: { ok: true, oferta_estado: "no_disponible" }, error: null }],
    ["está bloqueada", { data: { ...oferta, oferta_estado: "bloqueada", bloqueo: "debito_externo" }, error: null }],
    ["falla la consulta", { data: null, error: { message: "sin conexión" } }],
  ])("si la alternativa %s, la baja se pide igual que siempre, sin avisos ni desvíos", async (_n, alt) => {
    serve(alt);
    open();
    await waitFor(() => expect(calls("get_my_pausa_alternativa_baja")).toHaveLength(1));
    expect(await screen.findByRole("button", { name: "Continuar" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Pausar un mes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByText("Contanos el motivo")).toBeInTheDocument();
  });

  it("aceptar pide la pausa con el mes y el importe vistos, sin registrar baja; doble clic = un solo pedido", async () => {
    let done: (v: unknown) => void = () => {};
    rpc.mockImplementation((name: string) => name === "get_my_pausa_alternativa_baja" ? Promise.resolve({ data: oferta, error: null })
      : new Promise((res) => { done = res; }));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Pausar un mes" }));
    const b = screen.getByRole("button", { name: "Aceptar y pagar mi pausa" });
    fireEvent.click(b); fireEvent.click(b);
    done({ data: { ...oferta, ok: true, creada: true, oferta_estado: "pendiente_pago", suscripcion_id: "cuota-1" }, error: null });
    await waitFor(() => expect(onAccepted).toHaveBeenCalledWith("cuota-1"));
    expect(calls("accept_my_pausa_alternativa_baja")).toEqual([["accept_my_pausa_alternativa_baja",
      { p_alumno_id: ALUMNO, p_periodo: "2027-01-01", p_precio: 36750, p_baja_solicitud_id: null, p_consiente: false }]]);
    expect(calls("request_baja_alumno")).toHaveLength(0);
    expect(onSubmitted).not.toHaveBeenCalled();
  });

  it("si el servidor rechaza o falla, lo dice y deja seguir con la baja", async () => {
    serve({ data: oferta, error: null }, { data: { ...oferta, ok: false, creada: false, oferta_estado: "bloqueada", bloqueo: "debito_externo" }, error: null });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Pausar un mes" }));
    fireEvent.click(screen.getByRole("button", { name: "Aceptar y pagar mi pausa" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Administración tiene que revisar");
    expect(onAccepted).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Atrás" }));
    expect(screen.getByRole("button", { name: "Seguir con la baja" })).toBeEnabled();
  });
});

describe("Solicitud de baja en revisión: la misma alternativa", () => {
  const conBaja = { ...oferta, baja_solicitud_id: BAJA, reemplaza_baja: true };

  it("no muestra nada si no es elegible o si la consulta falla", async () => {
    serve({ data: null, error: { message: "sin conexión" } });
    const { container } = wrap(<PausaAlternativaPendiente alumnoId={ALUMNO} onAccepted={onAccepted} />);
    await waitFor(() => expect(calls("get_my_pausa_alternativa_baja")).toHaveLength(1));
    expect(container).toBeEmptyDOMElement();
  });

  it("muestra el aviso de reemplazo y, si no acepta, la baja sigue igual (ninguna escritura)", async () => {
    serve({ data: conBaja, error: null });
    wrap(<PausaAlternativaPendiente alumnoId={ALUMNO} onAccepted={onAccepted} />);
    fireEvent.click(await screen.findByRole("button", { name: "Pausar un mes" }));
    expect(screen.getByRole("note")).toHaveTextContent("Al aceptar, reemplazás tu baja por la pausa de enero y queda una cuota de $ 36.750 para pagar.");
    expect(screen.getByText("Si no aceptás, tu baja sigue igual.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ahora no" }));
    expect(writes()).toHaveLength(0);
  });

  it("solo al aceptar envía el consentimiento para esa solicitud exacta y abre el pago de la cuota", async () => {
    serve({ data: conBaja, error: null }, { data: { ...conBaja, ok: true, creada: true, baja_reemplazada: true, oferta_estado: "pendiente_pago", suscripcion_id: "cuota-2" }, error: null });
    wrap(<PausaAlternativaPendiente alumnoId={ALUMNO} onAccepted={onAccepted} />);
    fireEvent.click(await screen.findByRole("button", { name: "Pausar un mes" }));
    fireEvent.click(screen.getByRole("button", { name: "Aceptar y pagar mi pausa" }));
    await waitFor(() => expect(onAccepted).toHaveBeenCalledWith("cuota-2"));
    expect(calls("accept_my_pausa_alternativa_baja")).toEqual([["accept_my_pausa_alternativa_baja",
      { p_alumno_id: ALUMNO, p_periodo: "2027-01-01", p_precio: 36750, p_baja_solicitud_id: BAJA, p_consiente: true }]]);
    expect(calls("cancelar_solicitud_baja")).toHaveLength(0);
  });

  it("si la baja cambió mientras tanto, lo informa y no abre ningún pago", async () => {
    serve({ data: conBaja, error: null }, { data: { ok: false, creada: false, oferta_estado: "bloqueada", bloqueo: "baja_cambio" }, error: null });
    wrap(<PausaAlternativaPendiente alumnoId={ALUMNO} onAccepted={onAccepted} />);
    fireEvent.click(await screen.findByRole("button", { name: "Pausar un mes" }));
    fireEvent.click(screen.getByRole("button", { name: "Aceptar y pagar mi pausa" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tu solicitud de baja cambió");
    expect(onAccepted).not.toHaveBeenCalled();
  });
});
