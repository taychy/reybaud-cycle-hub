import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const rpc = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: any[]) => rpc(...a) } }));
vi.mock("sonner", () => ({ toast: { success: (...a: any[]) => toastSuccess(...a), error: (...a: any[]) => toastError(...a) } }));
vi.mock("@/contexts/ImpersonationContext", () => ({ useImpersonation: () => ({ isImpersonating: false, targetAlumno: null }) }));
vi.mock("@/components/ImpersonationBanner", () => ({ default: () => null }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import StudentBenefits from "./StudentBenefits";
import BenefitsHomeCard from "@/components/student/BenefitsHomeCard";

// Fixtures ficticios.
const BENEFIT = {
  id: "b1", race_name: "Gran Fondo Ficticio", description: "Válido para categoría general.", discount_label: "15% OFF",
  valid_from: "2027-01-01", valid_until: "2027-03-31", registration_url: "https://example.com/inscripcion", image_url: null, event_id: null,
  codes: [{ id: "c1", distance_label: "100 km", code: "FICTICIO-100" }, { id: "c2", distance_label: "60 km", code: "FICTICIO-60" }],
};

const renderAt = (path = "/alumno/beneficios") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/alumno" element={<div><p>Pantalla de inicio</p><BenefitsHomeCard /></div>} />
          <Route path="/alumno/beneficios" element={<StudentBenefits />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  rpc.mockReset(); toastSuccess.mockReset(); toastError.mockReset();
});

describe("Mis beneficios y cupones", () => {
  it("el cartel de Inicio lleva a la pantalla y la flecha vuelve a Inicio", async () => {
    rpc.mockResolvedValue({ data: { access: true, reason: "ok", benefits: [] }, error: null });
    renderAt("/alumno");
    const card = screen.getByRole("link", { name: /Mis beneficios y cupones/ });
    expect(card).toHaveTextContent("Descuentos exclusivos para alumnos");
    fireEvent.click(card);
    expect(await screen.findByRole("heading", { name: "Mis beneficios y cupones" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Volver a Inicio" }));
    expect(await screen.findByText("Pantalla de inicio")).toBeInTheDocument();
  });

  it("alumno autorizado ve carrera, vigencia, códigos por distancia y enlace externo seguro", async () => {
    rpc.mockResolvedValue({ data: { access: true, reason: "ok", benefits: [BENEFIT] }, error: null });
    renderAt();
    expect(await screen.findByRole("heading", { name: "Gran Fondo Ficticio" })).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith("get_my_race_benefits");
    expect(screen.getByText("15% OFF")).toBeInTheDocument();
    expect(screen.getByText("Válido del 01/01/2027 al 31/03/2027")).toBeInTheDocument();
    expect(screen.getByText("FICTICIO-100")).toBeInTheDocument();
    expect(screen.getByText("FICTICIO-60")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Ir a la inscripción/ });
    expect(link).toHaveAttribute("href", "https://example.com/inscripcion");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("confirma «copiado» solo cuando el portapapeles realmente copió", async () => {
    rpc.mockResolvedValue({ data: { access: true, reason: "ok", benefits: [BENEFIT] }, error: null });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    renderAt();
    fireEvent.click(await screen.findByRole("button", { name: "Copiar código FICTICIO-60" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Código copiado"));
    expect(writeText).toHaveBeenCalledWith("FICTICIO-60");
    expect(screen.getByRole("button", { name: "Copiar código FICTICIO-60" })).toHaveTextContent("Copiado");
    expect(screen.getByRole("button", { name: "Copiar código FICTICIO-100" })).toHaveTextContent("Copiar");
  });

  it("si no se pudo copiar, avisa el error y no muestra «copiado»", async () => {
    rpc.mockResolvedValue({ data: { access: true, reason: "ok", benefits: [BENEFIT] }, error: null });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error("denegado")) } });
    (document as any).execCommand = vi.fn().mockReturnValue(false);
    renderAt();
    fireEvent.click(await screen.findByRole("button", { name: "Copiar código FICTICIO-100" }));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Copiar código FICTICIO-100" })).toHaveTextContent("Copiar");
  });

  it("no muestra como enlace una dirección que no es https", async () => {
    rpc.mockResolvedValue({ data: { access: true, reason: "ok", benefits: [{ ...BENEFIT, registration_url: "javascript:alert(1)" }] }, error: null });
    renderAt();
    await screen.findByRole("heading", { name: "Gran Fondo Ficticio" });
    expect(screen.queryByRole("link", { name: /Ir a la inscripción/ })).not.toBeInTheDocument();
  });

  it("alumno sin derecho no ve códigos aunque la respuesta los trajera", async () => {
    rpc.mockResolvedValue({ data: { access: false, reason: "sin_plan_con_beneficios", benefits: [BENEFIT] }, error: null });
    renderAt();
    expect(await screen.findByText("Tu plan actual no incluye beneficios")).toBeInTheDocument();
    expect(screen.queryByText("FICTICIO-100")).not.toBeInTheDocument();
    expect(screen.queryByText("Gran Fondo Ficticio")).not.toBeInTheDocument();
  });

  it("estado vacío cuando no hay cupones vigentes", async () => {
    rpc.mockResolvedValue({ data: { access: true, reason: "ok", benefits: [] }, error: null });
    renderAt();
    expect(await screen.findByText("Todavía no hay cupones disponibles")).toBeInTheDocument();
  });

  it("estado de error con reintento", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "fallo" } });
    renderAt();
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar tus beneficios");
    rpc.mockResolvedValueOnce({ data: { access: true, reason: "ok", benefits: [BENEFIT] }, error: null });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("FICTICIO-100")).toBeInTheDocument();
  });
});
