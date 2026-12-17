import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  calls: [] as string[],
  events: [] as any[],
  products: [] as any[],
  userId: "user-a",
  authCb: null as null | ((e: string, s: any) => void),
  impersonation: { isImpersonating: false, targetAlumno: null as any },
}));

vi.mock("@/contexts/ImpersonationContext", () => ({ useImpersonation: () => h.impersonation }));
vi.mock("@/integrations/supabase/client", () => {
  const builder = (table: string) => {
    const b: any = {};
    for (const m of ["select", "eq", "in", "order", "limit"]) b[m] = () => b;
    b.then = (ok: any, ko: any) => {
      h.calls.push(table);
      const data = table === "events" ? h.events : table === "store_products" ? h.products : [];
      return Promise.resolve({ data, error: null }).then(ok, ko);
    };
    return b;
  };
  return {
    supabase: {
      from: (t: string) => builder(t),
      auth: {
        getSession: () => Promise.resolve({ data: { session: { user: { id: h.userId } } } }),
        onAuthStateChange: (cb: any) => { h.authCb = cb; return { data: { subscription: { unsubscribe: () => {} } } }; },
      },
    },
  };
});

import HomeSearch from "./HomeSearch";

const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
const handlers = { onOpenSchedules: vi.fn(), onGoToTab: vi.fn(), onGoToTraining: vi.fn() };
const future = "2999-01-10";

function setup(props: Partial<{ canViewEvents: boolean; canViewProgress: boolean }> = {}) {
  const client = new QueryClient();
  const ui = (p = props) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/alumno"]}>
        <Routes>
          <Route path="*" element={<><HomeSearch canViewEvents canViewProgress canViewBenefits {...handlers} {...p} /><Where /></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(ui());
  return { ...view, rerenderWith: (p: typeof props) => view.rerender(ui(p)) };
}
const box = () => screen.getByRole("combobox");
const optionNames = () => screen.queryAllByRole("option").map((o) => o.textContent ?? "");

beforeEach(() => {
  h.calls.length = 0;
  h.userId = "user-a";
  h.impersonation = { isImpersonating: false, targetAlumno: null };
  h.events = [{ id: "e1", title: "Camp San Luis", type: "camp", date: future, end_date: null, location: null, estado_publicacion: "publicado" }];
  h.products = [{ id: "p1", name: "Jersey Verano", marca: null }];
  Object.values(handlers).forEach((f) => f.mockClear());
  Element.prototype.scrollIntoView = vi.fn();
});

describe("HomeSearch", () => {
  it("Enter inmediatamente después de escribir elige el resultado actual, no la sugerencia previa", async () => {
    setup();
    fireEvent.focus(box());
    expect(optionNames()[0]).toContain("Horarios de clases");
    fireEvent.change(box(), { target: { value: "cupones" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(handlers.onOpenSchedules).not.toHaveBeenCalled();
    expect(screen.getByTestId("where").textContent).toBe("/alumno/beneficios");
  });

  it("un clic rápido tras cambiar el texto abre el resultado visible", async () => {
    setup();
    fireEvent.focus(box());
    fireEvent.change(box(), { target: { value: "pagos" } });
    const opts = screen.getAllByRole("option");
    expect(opts).toHaveLength(1);
    fireEvent.click(opts[0]);
    expect(screen.getByTestId("where").textContent).toBe("/alumno/pagos");
  });

  it("vuelve a consultar en cada apertura y deja de mostrar lo despublicado", async () => {
    setup();
    fireEvent.focus(box());
    fireEvent.change(box(), { target: { value: "san luis" } });
    await waitFor(() => expect(optionNames().join()).toContain("Camp San Luis"));
    fireEvent.keyDown(box(), { key: "Escape" });
    h.events = []; // despublicado entre aperturas
    const before = h.calls.filter((t) => t === "events").length;
    fireEvent.click(box());
    expect(optionNames().join()).not.toContain("Camp San Luis"); // sin datos viejos mientras refresca
    await waitFor(() => expect(h.calls.filter((t) => t === "events").length).toBe(before + 1));
    await waitFor(() => expect(screen.getByText(/No encontramos resultados/)).toBeTruthy());
  });

  it("sin permiso de eventos no consulta eventos ni ofrece Eventos/Progreso", async () => {
    setup({ canViewEvents: false, canViewProgress: false });
    fireEvent.focus(box());
    fireEvent.change(box(), { target: { value: "san luis" } });
    await waitFor(() => expect(screen.getByText(/No encontramos resultados/)).toBeTruthy());
    expect(h.calls).not.toContain("events");
    fireEvent.change(box(), { target: { value: "" } });
    const names = optionNames().join("|");
    expect(names).not.toMatch(/Eventos|Carreras|Training Camps|Progreso/);
  });

  it("al perder permisos con el buscador abierto deja de mostrar eventos ya cargados", async () => {
    const { rerenderWith } = setup();
    fireEvent.focus(box());
    fireEvent.change(box(), { target: { value: "san luis" } });
    await waitFor(() => expect(optionNames().join()).toContain("Camp San Luis"));
    rerenderWith({ canViewEvents: false, canViewProgress: false });
    await waitFor(() => expect(optionNames().join()).not.toContain("Camp San Luis"));
  });

  it("al cambiar la sesión se cierra, se limpia y no reutiliza resultados del perfil anterior", async () => {
    setup();
    fireEvent.focus(box());
    fireEvent.change(box(), { target: { value: "san luis" } });
    await waitFor(() => expect(optionNames().join()).toContain("Camp San Luis"));
    h.authCb?.("TOKEN_REFRESHED", { user: { id: "user-a" } });
    expect((box() as HTMLInputElement).value).toBe("san luis"); // una renovación de sesión no interrumpe
    h.events = [];
    h.authCb?.("SIGNED_IN", { user: { id: "user-b" } });
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect((box() as HTMLInputElement).value).toBe("");
    const before = h.calls.filter((t) => t === "events").length;
    fireEvent.click(box());
    fireEvent.change(box(), { target: { value: "san luis" } });
    expect(optionNames().join()).not.toContain("Camp San Luis");
    await waitFor(() => expect(h.calls.filter((t) => t === "events").length).toBe(before + 1));
    h.authCb?.("SIGNED_OUT", null);
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    fireEvent.click(box());
    fireEvent.change(box(), { target: { value: "jersey" } });
    expect(optionNames().join()).not.toContain("Jersey");
  });
});
