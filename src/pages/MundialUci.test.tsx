import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/integrations/supabase/client", () => {
  const chain: any = { select: () => chain, eq: () => chain, is: () => chain, order: async () => ({ data: null, error: { message: "missing" } }) };
  return { supabase: { from: () => chain } };
});
import MundialUci from "./MundialUci";

describe("MundialUci", () => {
  it("renderiza público con contenido base y filtra", async () => {
    window.innerWidth = 390;
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/mundial-uci"]}><MundialUci /></MemoryRouter></QueryClientProvider>);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("El camino");
    expect((await screen.findAllByText(/Montoya y Beltrán/)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Clasificación" }));
    expect(screen.queryAllByText(/Montoya y Beltrán/)).toHaveLength(0);
    expect(screen.getByText(/documento de clasificación 2027/)).toBeInTheDocument();
    expect(screen.getByText(/No es un canal oficial de la UCI/)).toBeInTheDocument();
  });
});
