import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProtectedRoute from "./ProtectedRoute";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), role: "alumno", alumnoId: "canonical-alumno" as string | null, callback: null as null | ((event: string, session: unknown) => void) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  rpc: mocks.rpc,
  auth: {
    getSession: vi.fn(async () => ({ data: { session: { user: { id: "own-session" } } } })),
    onAuthStateChange: vi.fn((callback) => { mocks.callback = callback; return { data: { subscription: { unsubscribe: vi.fn() } } }; }),
    signOut: vi.fn(),
  },
} }));
beforeEach(() => {
  mocks.role = "alumno"; mocks.alumnoId = "canonical-alumno"; mocks.rpc.mockReset();
  mocks.rpc.mockImplementation(async (name: string, args?: { _role: string }) => {
    if (name === "has_role") return { data: args?._role === mocks.role, error: null };
    if (name === "current_alumno_id") return { data: mocks.alumnoId, error: null };
    throw new Error("Unexpected RPC: " + name);
  });
});
const mount = (roles: ("alumno" | "admin" | "coach")[] = ["alumno", "admin"]) => render(<MemoryRouter><ProtectedRoute allowedRoles={roles}><div data-testid="private-data">private</div></ProtectedRoute></MemoryRouter>);
describe("Acceso ordinario del portal tras retirar el bloqueo extraordinario", () => {
  it("permite al alumno canónico sin llamar al bloqueo retirado", async () => {
    mount(); expect(await screen.findByTestId("private-data")).toBeInTheDocument();
    expect(mocks.rpc).not.toHaveBeenCalledWith("student_portal_is_blocked");
  });
  it("rechaza sesión sin ficha canónica ni rol permitido", async () => {
    mocks.alumnoId = null; mocks.role = ""; mount();
    expect(await screen.findByText("Acceso no permitido")).toBeInTheDocument();
    expect(screen.queryByTestId("private-data")).not.toBeInTheDocument();
  });
  it("revalida el permiso ordinario al recuperar foco", async () => {
    mount(); await screen.findByTestId("private-data"); mocks.alumnoId = null;
    act(() => window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(screen.queryByTestId("private-data")).not.toBeInTheDocument());
  });
  it("conserva acceso legítimo administrativo", async () => {
    mocks.alumnoId = null; mocks.role = "admin"; mount(["admin"]);
    expect(await screen.findByTestId("private-data")).toBeInTheDocument();
  });
  it("conserva acceso legítimo coach", async () => {
    mocks.alumnoId = null; mocks.role = "coach"; mount(["coach"]);
    expect(await screen.findByTestId("private-data")).toBeInTheDocument();
  });
  it("no permite entrar al portal admin a un alumno", async () => {
    mount(["admin"]); expect(await screen.findByText("Acceso no permitido")).toBeInTheDocument();
    expect(screen.queryByTestId("private-data")).not.toBeInTheDocument();
  });
});
