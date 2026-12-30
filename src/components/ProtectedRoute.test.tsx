import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProtectedRoute from "./ProtectedRoute";

const mocks = vi.hoisted(() => ({ blocked: false, error: false, rpc: vi.fn(), role: "alumno", callback: null as null | ((event: string, session: unknown) => void) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  rpc: mocks.rpc,
  auth: {
    getSession: vi.fn(async () => ({ data: { session: { user: { id: "own-session" } } } })),
    onAuthStateChange: vi.fn((callback) => { mocks.callback = callback; return { data: { subscription: { unsubscribe: vi.fn() } } }; }),
    signOut: vi.fn(),
  },
} }));
beforeEach(() => {
  mocks.blocked = false; mocks.error = false; mocks.role = "alumno"; mocks.rpc.mockReset();
  mocks.rpc.mockImplementation(async (name: string, args?: { _role: string }) => {
    if (name === "student_portal_is_blocked") return { data: mocks.blocked, error: mocks.error ? { message: "offline" } : null };
    if (name === "has_role") return { data: args?._role === mocks.role, error: null };
    return { data: "canonical-alumno", error: null };
  });
});
const LoginProbe = () => <div data-testid="login">{useLocation().search}</div>;
const mount = (roles: ("alumno" | "admin" | "coach")[] = ["alumno", "admin"]) => render(<MemoryRouter><ProtectedRoute allowedRoles={roles}><div data-testid="private-data">private</div></ProtectedRoute></MemoryRouter>);
describe("Control individual del portal", () => {
  it("no monta el portal para una sesión bloqueada", async () => {
    mocks.blocked = true; mount();
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("student_portal_is_blocked"));
    await waitFor(() => expect(screen.queryByTestId("private-data")).not.toBeInTheDocument());
    expect(mocks.rpc).not.toHaveBeenCalledWith("current_alumno_id");
  });
  it("permite alumno canónico no bloqueado", async () => {
    mount(); expect(await screen.findByTestId("private-data")).toBeInTheDocument();
  });
  it("revalida la misma sesión al recuperar foco", async () => {
    mount(); await screen.findByTestId("private-data");
    mocks.blocked = true;
    act(() => window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(screen.queryByTestId("private-data")).not.toBeInTheDocument());
  });
  it("no abre datos privados cuando falla el control servidor", async () => {
    mocks.error = true; mount();
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("student_portal_is_blocked"));
    expect(screen.queryByTestId("private-data")).not.toBeInTheDocument();
  });
  it("no aplica restricción de alumno al portal administrativo legítimo", async () => {
    mocks.blocked = true; mocks.role = "admin"; mount(["admin"]);
    expect(await screen.findByTestId("private-data")).toBeInTheDocument();
    expect(mocks.rpc).not.toHaveBeenCalledWith("student_portal_is_blocked");
  });
  it("sin sesión, el enlace de pausa lleva al ingreso conservando el destino", async () => {
    const { supabase } = await import("@/integrations/supabase/client");
    (supabase.auth.getSession as any).mockResolvedValueOnce({ data: { session: null } });
    const path = "/alumno/pausa/" + "d".repeat(64);
    window.history.pushState({}, "", path);
    render(<MemoryRouter initialEntries={[path]}><Routes>
      <Route path="/alumno/pausa/:token" element={<ProtectedRoute allowedRoles={["alumno", "admin"]} loginPath="/"><div data-testid="private-data">private</div></ProtectedRoute>} />
      <Route path="/" element={<LoginProbe />} />
    </Routes></MemoryRouter>);
    expect(await screen.findByTestId("login")).toHaveTextContent("?returnTo=" + encodeURIComponent(path));
    expect(screen.queryByTestId("private-data")).not.toBeInTheDocument();
    expect(mocks.rpc).not.toHaveBeenCalled();
    window.history.pushState({}, "", "/");
  });
  it("no aplica restricción de alumno al portal coach legítimo", async () => {
    mocks.blocked = true; mocks.role = "coach"; mount(["coach"]);
    expect(await screen.findByTestId("private-data")).toBeInTheDocument();
  });
});