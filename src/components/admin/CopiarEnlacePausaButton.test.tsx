import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CopiarEnlacePausaButton from "./CopiarEnlacePausaButton";

const rpc = vi.hoisted(() => vi.fn());
const bajaLookup = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), message: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => {
  const chain: any = { select: () => chain, eq: () => chain, in: () => chain, order: () => chain, limit: () => chain, maybeSingle: () => bajaLookup() };
  return { supabase: { rpc, from: () => chain } };
});
vi.mock("sonner", () => ({ toast }));

const token = "b".repeat(64);
const oferta = { ok: true, oferta_estado: "disponible", token, reutilizada: false, alumno: "Alumno de prueba",
  periodo_inicio: "2027-01-01", periodo_fin: "2027-01-31", precio: 36750, moneda: "ARS", plan_pausa: "Plan reducido 50%" };
const writeText = vi.fn();

beforeEach(() => {
  writeText.mockReset(); writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});
afterEach(() => { cleanup(); rpc.mockReset(); bajaLookup.mockReset(); Object.values(toast).forEach((f) => f.mockReset()); });

describe("Copiar enlace de pausa (ficha de Administración)", () => {
  it("copia el enlace personal del dominio de la app y solo pide el enlace de ese alumno", async () => {
    rpc.mockResolvedValue({ data: oferta, error: null });
    render(<CopiarEnlacePausaButton alumnoId="alumno-ficticio" />);
    fireEvent.click(screen.getByRole("button", { name: "Copiar enlace de pausa" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`https://reybaud-app.com/alumno/pausa/${token}`));
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("admin_pausa_oferta_enlace", { p_alumno_id: "alumno-ficticio" });
    expect(toast.success.mock.calls[0][0]).toContain("1–31 de enero de 2027");
    expect(toast.success.mock.calls[0][1].description).toContain("Todavía no se generó ninguna cuota");
    expect(writeText.mock.calls[0][0]).not.toContain("alumno-ficticio");
  });

  it("doble clic: un solo pedido", async () => {
    let done: (v: unknown) => void = () => {};
    rpc.mockReturnValue(new Promise((res) => { done = res; }));
    render(<CopiarEnlacePausaButton alumnoId="alumno-ficticio" />);
    const b = screen.getByRole("button");
    fireEvent.click(b); fireEvent.click(b);
    done({ data: oferta, error: null });
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("baja en trámite o débito automático: explica el motivo y no copia nada", async () => {
    rpc.mockResolvedValue({ data: { ok: false, oferta_estado: "bloqueada", bloqueo: "baja" }, error: null });
    render(<CopiarEnlacePausaButton alumnoId="alumno-ficticio" />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][1].description).toContain("baja en trámite");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("si falla el servidor no inventa un enlace", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "No autorizado" } });
    render(<CopiarEnlacePausaButton alumnoId="alumno-ficticio" />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Enlace de pausa")).not.toBeInTheDocument();
  });

  it("si el navegador no deja copiar, muestra el enlace para copiarlo a mano", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    rpc.mockResolvedValue({ data: oferta, error: null });
    render(<CopiarEnlacePausaButton alumnoId="alumno-ficticio" />);
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByLabelText("Enlace de pausa")).toHaveValue(`https://reybaud-app.com/alumno/pausa/${token}`);
  });

  it("desde la fila de la solicitud: el enlace queda atado a esa baja exacta y avisa que la baja no cambia", async () => {
    rpc.mockResolvedValue({ data: { ...oferta, reemplaza_baja: true, baja_solicitud_id: "baja-ficticia", baja_estado: "solicitada" }, error: null });
    render(<CopiarEnlacePausaButton alumnoId="alumno-ficticio" bajaSolicitudId="baja-ficticia" />);
    fireEvent.click(screen.getByRole("button", { name: "Copiar enlace de pausa" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`https://reybaud-app.com/alumno/pausa/${token}`));
    expect(rpc.mock.calls).toEqual([["admin_pausa_oferta_baja_enlace", { p_solicitud_id: "baja-ficticia" }]]);
    expect(toast.success.mock.calls[0][1].description).toContain("La baja no cambia");
    expect(writeText.mock.calls[0][0]).not.toContain("baja-ficticia");
  });

  it("desde la ficha con una baja abierta: usa la solicitud de ese alumno; si no es elegible, no copia nada", async () => {
    rpc.mockImplementation((name: string) => Promise.resolve(name === "admin_pausa_oferta_enlace"
      ? { data: { ok: false, oferta_estado: "bloqueada", bloqueo: "baja" }, error: null }
      : { data: { ok: false, oferta_estado: "bloqueada", bloqueo: "baja_no_elegible" }, error: null }));
    bajaLookup.mockResolvedValue({ data: { id: "baja-de-la-ficha" }, error: null });
    render(<CopiarEnlacePausaButton alumnoId="alumno-ficticio" />);
    fireEvent.click(screen.getByRole("button", { name: "Copiar enlace de pausa" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(rpc.mock.calls[1]).toEqual(["admin_pausa_oferta_baja_enlace", { p_solicitud_id: "baja-de-la-ficha" }]);
    expect(toast.error.mock.calls[0][1].description).toContain("no admite la pausa como alternativa");
    expect(writeText).not.toHaveBeenCalled();
  });
});
