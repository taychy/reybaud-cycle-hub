import { render, screen, waitFor, cleanup, act, fireEvent } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import UpdatePrompt from "./UpdatePrompt";

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), reload: vi.fn(), attempt: vi.fn(), clear: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/appUpdate", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/appUpdate")>(), CLIENT_BUILD_ID: "client",
  fetchDeployedBuildId: mocks.fetch, forceAppHardReload: mocks.reload, recordAttempt: mocks.attempt,
  clearAttempts: mocks.clear, readAttempt: mocks.read, isServiceWorkerAllowed: () => false,
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
function AppContent() {
  const navigate = useNavigate();
  return <button onClick={() => { history.replaceState(null, "", "/viaje/encuesta-gastronomica?evento=e"); navigate("/viaje/encuesta-gastronomica?evento=e"); }}>open</button>;
}
function start(path = "/viaje/encuesta-gastronomica?evento=e") {
  history.replaceState(null, "", path);
  render(<MemoryRouter initialEntries={[path]}><UpdatePrompt><p>form-ready</p><AppContent /></UpdatePrompt></MemoryRouter>);
}
describe("comprobación global antes de abrir encuesta", () => {
  it("no monta el formulario mientras consulta y lo abre al confirmar misma versión", async () => {
    let resolve: ((v: string) => void) | undefined;
    mocks.fetch.mockImplementation(() => new Promise<string>((r) => { resolve = r; }));
    start();
    expect(screen.queryByText("form-ready")).toBeNull();
    await act(async () => { resolve?.("client"); });
    expect(await screen.findByText("form-ready")).toBeDefined();
    expect(mocks.reload).not.toHaveBeenCalled();
  });
  it("nueva versión usa una sola recarga global sin abrir formulario viejo", async () => {
    mocks.fetch.mockResolvedValue("server"); mocks.read.mockReturnValue(null); mocks.reload.mockResolvedValue(undefined);
    start();
    await waitFor(() => expect(mocks.reload).toHaveBeenCalledTimes(1));
    expect(mocks.attempt).toHaveBeenCalledWith("server");
    expect(screen.queryByText("form-ready")).toBeNull();
  });
  it("tras dos intentos no vuelve a recargar automáticamente", async () => {
    mocks.fetch.mockResolvedValue("server"); mocks.read.mockReturnValue({ target: "server", count: 2 });
    start();
    await screen.findByRole("alertdialog", { name: "Actualización requerida" });
    expect(mocks.reload).not.toHaveBeenCalled();
  });
  it("offline permite abrir sin bloqueo ni recarga", async () => {
    mocks.fetch.mockResolvedValue(null);
    start("/viaje/mi-reserva?token=fixture&step=gastronomia");
    await screen.findByText("form-ready");
    expect(mocks.reload).not.toHaveBeenCalled();
  });
  it("entrar desde otra pantalla y relanzar el mismo enlace evita debounce", async () => {
    mocks.fetch.mockResolvedValue("client");
    start("/eventos");
    await waitFor(() => expect(mocks.fetch).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "open" }));
    await waitFor(() => expect(mocks.fetch).toHaveBeenCalledTimes(2));
    await act(async () => { window.dispatchEvent(new Event("reybaud:survey-launch")); });
    await waitFor(() => expect(mocks.fetch).toHaveBeenCalledTimes(3));
    expect(mocks.reload).not.toHaveBeenCalled();
  });
  it("landing de evento muestra texto genérico y recarga una vez si el bundle es viejo", async () => {
    let resolve: ((v: string) => void) | undefined;
    mocks.fetch.mockImplementation(() => new Promise<string>((r) => { resolve = r; }));
    mocks.read.mockReturnValue(null); mocks.reload.mockResolvedValue(undefined);
    start("/eventos/0775a681-6c79-4b63-901a-f87a25591081");
    expect(screen.getByText("Comprobando la última versión del evento…")).toBeDefined();
    expect(screen.queryByText("form-ready")).toBeNull();
    await act(async () => { resolve?.("server"); });
    await waitFor(() => expect(mocks.reload).toHaveBeenCalledTimes(1));
  });
  it("misma versión en San Luis abre sin recargar y un ancla no vuelve a bloquear", async () => {
    mocks.fetch.mockResolvedValue("client");
    start("/san-luis-2027");
    await screen.findByText("form-ready");
    await act(async () => { history.replaceState(null, "", "/san-luis-2027#reserva"); window.dispatchEvent(new Event("focus")); });
    expect(screen.getByText("form-ready")).toBeDefined();
    expect(mocks.reload).not.toHaveBeenCalled();
  });
  it("con formulario empezado, un chequeo al volver al foco no recarga y ofrece actualizar", async () => {
    mocks.fetch.mockResolvedValueOnce("client").mockResolvedValue("server"); mocks.read.mockReturnValue(null);
    history.replaceState(null, "", "/jornada/colonia");
    render(<MemoryRouter initialEntries={["/jornada/colonia"]}><UpdatePrompt><form><input aria-label="Nombre" /></form></UpdatePrompt></MemoryRouter>);
    const input = await screen.findByLabelText("Nombre");
    fireEvent.input(input, { target: { value: "Ana" } });
    await act(async () => { window.dispatchEvent(new Event("vite:preloadError")); });
    await screen.findByRole("status", { name: "Versión nueva disponible" });
    expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("Ana");
    expect(mocks.reload).not.toHaveBeenCalled();
  });
});
