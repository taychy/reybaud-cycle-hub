import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const rpc = vi.fn();
const tables: Record<string, any[]> = { events: [], sedes: [] };
vi.mock("@/integrations/supabase/client", () => {
  const chain = (rows: any[]) => {
    const q: any = { select: () => q, eq: () => q, order: () => q, then: (r: any) => Promise.resolve({ data: rows, error: null }).then(r) };
    return q;
  };
  return { supabase: { rpc: (...a: any[]) => rpc(...a), from: (t: string) => chain(tables[t] ?? []) } };
});

import Conecta from "./Conecta";

const renderPage = (url = "/conecta") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}><Conecta /></MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  rpc.mockReset();
  tables.events = [];
  tables.sedes = [{ nombre: "KDT", direccion: "Dirección de prueba 123" }];
});

describe("Conectá con Reybaud", () => {
  it("muestra el encabezado, los accesos reales y no ofrece «Soy alumno»", async () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tu próxima evolución empieza acá.");
    expect(screen.getByText("Entrenamiento, formación, viajes y experiencias sobre dos ruedas.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Quiero ser alumno/ })).toHaveAttribute("href", "/registro");
    expect(screen.getByRole("link", { name: /Eventos y viajes/ })).toHaveAttribute("href", "/eventos");
    expect(screen.getByRole("link", { name: /Sedes y horarios/ })).toHaveAttribute("href", "#sedes");
    expect(screen.getByRole("link", { name: /Hablemos Escribinos/ })).toHaveAttribute("href", expect.stringContaining("https://wa.me/5491140312299"));
    expect(screen.getByRole("link", { name: /Instagram/ })).toHaveAttribute("href", "https://www.instagram.com/ciclismoreybaud1/");
    expect(screen.queryByText(/Soy alumno/i)).not.toBeInTheDocument();
    expect(await screen.findByText("Dirección de prueba 123")).toBeInTheDocument();
  });

  it("muestra los cuatro sponsors confirmados, con enlace solo si está verificado", () => {
    renderPage();
    const region = screen.getByRole("region", { name: "Nos acompañan" });
    const items = Array.from(region.querySelectorAll("li"));
    expect(items).toHaveLength(4);
    expect(screen.getByRole("link", { name: "Scott (sitio oficial)" })).toHaveAttribute("href", "https://www.scott-sports.com/");
    expect(screen.getByRole("link", { name: "Santini (sitio oficial)" })).toHaveAttribute("href", "https://santinicycling.com.ar/");
    expect(screen.getByRole("link", { name: "Bont Cycling (sitio oficial)" })).toHaveAttribute("href", "https://bontcycling.com/");
    expect(screen.getByAltText("Scott")).toBeInTheDocument();
    expect(screen.getByAltText("Santini")).toBeInTheDocument();
    expect(region).toHaveTextContent("Bont Cycling");
    expect(region).toHaveTextContent("Classique");
    expect(screen.queryByRole("link", { name: /Classique/ })).not.toBeInTheDocument();
  });

  it("no envía sin email válido ni sin consentimiento", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Suscribirme" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Ingresá tu email");
    fireEvent.change(screen.getByLabelText("Tu email"), { target: { value: "ana@" } });
    fireEvent.click(screen.getByRole("button", { name: "Suscribirme" }));
    expect(screen.getByRole("alert")).toHaveTextContent("no parece válido");
    fireEvent.change(screen.getByLabelText("Tu email"), { target: { value: "ana@ejemplo.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Suscribirme" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Marcá la casilla");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("confirma solo cuando el servidor guardó, con origen y UTM", async () => {
    rpc.mockResolvedValue({ data: { ok: true }, error: null });
    renderPage("/conecta?utm_source=qr&utm_medium=print&otra=1");
    fireEvent.change(screen.getByLabelText("Tu email"), { target: { value: " Ana@Ejemplo.com " } });
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.queryByText(/Registramos tu suscripción/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Suscribirme" }));
    expect(await screen.findByText(/Registramos tu suscripción/)).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("subscribe_marketing_newsletter", {
      p_email: "Ana@Ejemplo.com", p_consent: true, p_consent_version: "conecta-2026-12", p_source: "landing_conecta",
      p_utm: { utm_source: "qr", utm_medium: "print" }, p_website: "",
    });
  });

  it("si el servidor rechaza o falla, no muestra confirmación", async () => {
    rpc.mockResolvedValueOnce({ data: { ok: false, error: "invalid_email" }, error: null });
    renderPage();
    fireEvent.change(screen.getByLabelText("Tu email"), { target: { value: "ana@ejemplo.com" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Suscribirme" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("no parece válido"));
    rpc.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    fireEvent.click(screen.getByRole("button", { name: "Suscribirme" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No pudimos registrar"));
    expect(screen.queryByText(/Registramos tu suscripción/)).not.toBeInTheDocument();
  });

  it("destaca solo eventos publicados y vigentes, con enlace real", async () => {
    tables.events = [
      { id: "aaa", title: "Camp vigente", date: "2099-01-18", end_date: "2099-01-24", type: "camp", location: "San Luis", image_url: null, estado_publicacion: "publicado", is_active: true, visible_to_students: true, metadata: null },
      { id: "bbb", title: "Evento vencido", date: "2020-01-01", end_date: null, type: "carrera", location: null, image_url: null, estado_publicacion: "publicado", is_active: true, visible_to_students: true, metadata: null },
      { id: "ccc", title: "Evento borrador", date: "2099-02-01", end_date: null, type: "viaje", location: null, image_url: null, estado_publicacion: "borrador", is_active: true, visible_to_students: true, metadata: null },
    ];
    renderPage();
    expect(await screen.findByRole("link", { name: /Camp vigente/ })).toHaveAttribute("href", "/eventos/aaa");
    expect(screen.getByText("18–24 ene 2099")).toBeInTheDocument();
    expect(screen.queryByText("Evento vencido")).not.toBeInTheDocument();
    expect(screen.queryByText("Evento borrador")).not.toBeInTheDocument();
  });
});
