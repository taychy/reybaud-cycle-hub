import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const state = vi.hoisted(() => ({ alumnoByUser: null as null | { id: string; estado: string; grupo: string }, roles: [] as string[] }));
const navigate = vi.hoisted(() => vi.fn());

vi.mock("react-router-dom", async (orig) => ({ ...(await orig<typeof import("react-router-dom")>()), useNavigate: () => navigate }));
vi.mock("@/integrations/supabase/client", () => {
  const session = { user: { id: "user-1", email: "sin-ficha@example.com" } };
  const builder: any = {
    select: () => builder, update: () => builder, eq: () => builder, is: () => builder,
    maybeSingle: async () => ({ data: state.alumnoByUser, error: null }),
    then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
  };
  return {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session } }),
        getUser: async () => ({ data: { user: session.user }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
      rpc: (name: string, args: any) => {
        if (name === "has_role") return Promise.resolve({ data: state.roles.includes(args._role), error: null });
        // lookup_alumno_by_email: no ficha for this email
        return { maybeSingle: async () => ({ data: null, error: null }) };
      },
      from: () => builder,
    },
  };
});

import "@/i18n";
import Login from "./Login";

const renderLogin = () => render(<MemoryRouter initialEntries={["/"]}><Login /></MemoryRouter>);

describe("Login con sesión iniciada", () => {
  beforeEach(() => { state.alumnoByUser = null; state.roles = []; navigate.mockReset(); localStorage.clear(); });

  it("sale de «Cargando...» y avisa cuando la cuenta no tiene ficha ni rol, sin dar acceso", async () => {
    renderLogin();
    await waitFor(() => expect(screen.getByText(/todavía no tiene acceso a la app/i)).toBeInTheDocument());
    expect(screen.queryByText("Cargando...")).not.toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("sigue enviando al panel a quien sí tiene rol de administración", async () => {
    state.roles = ["admin"];
    renderLogin();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/admin", { replace: true }));
    expect(screen.queryByText(/todavía no tiene acceso/i)).not.toBeInTheDocument();
  });

  it("sigue enviando a Inicio a quien tiene ficha de alumno vinculada", async () => {
    state.alumnoByUser = { id: "a1", estado: "activo", grupo: "G2" };
    renderLogin();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/alumno", { replace: true }));
  });
});
