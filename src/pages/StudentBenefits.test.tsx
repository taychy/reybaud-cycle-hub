import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const rpc = vi.fn();
const getSession = vi.fn();
let authListener: ((event: string, session: any) => void) | null = null;
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: any[]) => rpc(...a), auth: {
  getSession: () => getSession(),
  onAuthStateChange: (cb: any) => { authListener = cb; return { data: { subscription: { unsubscribe: () => { authListener = null; } } } }; },
} } }));
vi.mock("qrcode", () => ({ default: { toDataURL: vi.fn().mockResolvedValue("data:image/png;base64,QR") } }));
vi.mock("@/contexts/ImpersonationContext", () => ({ useImpersonation: () => ({ isImpersonating: false, targetAlumno: null }) }));
vi.mock("@/components/ImpersonationBanner", () => ({ default: () => null }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import StudentBenefits from "./StudentBenefits";
import BenefitsHomeCard from "@/components/student/BenefitsHomeCard";
import EventBenefitSection from "@/components/benefits/EventBenefitSection";

// Fixtures ficticios.
const BENEFIT = {
  id: "b1", event_id: "ev-1", event_title: "Gran Fondo Ficticio", event_date: "2027-04-10", event_end_date: null, event_location: "Ciudad Ficticia",
  event_image_url: "https://example.com/foto.jpg", discount_label: "15% OFF", conditions: "Válido para categoría general.",
  valid_from: "2027-01-01", valid_until: "2027-03-31", registration_url: "https://example.com/inscripcion",
  codes: [{ id: "c1", distance_label: "100 km", code: "FICTICIO-100" }, { id: "c2", distance_label: "60 km", code: "FICTICIO-60" }, { id: "c3", distance_label: null, code: "FICTICIO-GRAL" }],
};
const ok = (benefits: any[]) => ({ data: { access: true, reason: "ok", benefits }, error: null });

const renderAt = (path = "/alumno/beneficios") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/alumno" element={<div><p>Pantalla de inicio</p><BenefitsHomeCard /></div>} />
          <Route path="/alumno/beneficios" element={<StudentBenefits />} />
          <Route path="/eventos/:id" element={<div><p>Ficha de la carrera</p><EventBenefitSection eventId="ev-1" /></div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

const setClipboard = (value: any) => Object.defineProperty(navigator, "clipboard", { configurable: true, value });

beforeEach(() => {
  rpc.mockReset(); getSession.mockReset();
  getSession.mockResolvedValue({ data: { session: { user: { id: "u1" } } } });
  (document as any).execCommand = vi.fn().mockReturnValue(false);
});

describe("Mis beneficios y cupones", () => {
  it("el cartel de Inicio lleva a la pantalla y la flecha vuelve a Inicio", async () => {
    rpc.mockResolvedValue(ok([]));
    renderAt("/alumno");
    const card = await screen.findByRole("link", { name: /Mis beneficios y cupones/ });
    expect(card).toHaveTextContent("Descuentos y beneficios para alumnos");
    fireEvent.click(card);
    expect(await screen.findByRole("heading", { name: "Mis beneficios y cupones" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Volver a Inicio" }));
    expect(await screen.findByText("Pantalla de inicio")).toBeInTheDocument();
  });

  it("una tarjeta por carrera con datos del evento, descuento, fecha límite y todos los códigos a la vista", async () => {
    rpc.mockResolvedValue(ok([BENEFIT, { ...BENEFIT, id: "b2", event_id: "ev-2", event_title: "Otra Carrera Ficticia", codes: [{ id: "c9", distance_label: null, code: "FICTICIO-OTRA" }] }]));
    renderAt();
    const card = await screen.findByRole("article", { name: "Gran Fondo Ficticio" });
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(rpc).toHaveBeenCalledWith("get_my_event_benefits", {});
    expect(within(card).getByText("15% OFF")).toBeInTheDocument();
    expect(within(card).getByText("Usalo hasta el 31/03/2027 inclusive")).toBeInTheDocument();
    expect(within(card).getByText(/Carrera: 10\/04\/2027 · Ciudad Ficticia/)).toBeInTheDocument();
    for (const code of ["FICTICIO-100", "FICTICIO-60", "FICTICIO-GRAL"]) expect(within(card).getByText(code)).toBeVisible();
    const link = within(card).getByRole("link", { name: /Ir a la inscripción/ });
    expect(link).toHaveAttribute("href", "https://example.com/inscripcion");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(within(card).getByRole("link", { name: "Ver carrera" })).toHaveAttribute("href", "/eventos/ev-1");
  });

  it("un toque copia exactamente el código de cada distancia y solo entonces anuncia «Código copiado»", async () => {
    rpc.mockResolvedValue(ok([BENEFIT]));
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    renderAt();
    await screen.findByRole("article", { name: "Gran Fondo Ficticio" });
    expect(screen.getByRole("status")).toHaveTextContent("");
    for (const [name, code] of [["Copiar código FICTICIO-100 (100 km)", "FICTICIO-100"], ["Copiar código FICTICIO-60 (60 km)", "FICTICIO-60"], ["Copiar código FICTICIO-GRAL", "FICTICIO-GRAL"]]) {
      fireEvent.click(screen.getByRole("button", { name }));
      await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(code));
      await waitFor(() => expect(screen.getByRole("button", { name })).toHaveTextContent("Copiado"));
      expect(screen.getByRole("status")).toHaveTextContent("Código copiado");
    }
    expect(writeText).toHaveBeenCalledTimes(3);
    expect(screen.getAllByText("Copiado")).toHaveLength(1);
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("si el portapapeles falla o no existe, no dice «copiado» y ofrece copiarlo a mano", async () => {
    rpc.mockResolvedValue(ok([BENEFIT]));
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error("denegado")) });
    renderAt();
    fireEvent.click(await screen.findByRole("button", { name: "Copiar código FICTICIO-100 (100 km)" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos copiarlo automáticamente");
    expect(screen.getByRole("status")).toHaveTextContent("");
    expect(screen.queryByText("Copiado")).not.toBeInTheDocument();
    expect(window.getSelection()?.toString()).toBe("FICTICIO-100");

    setClipboard(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Copiar código FICTICIO-60 (60 km)" }));
    await waitFor(() => expect(window.getSelection()?.toString()).toBe("FICTICIO-60"));
    expect(screen.queryByText("Copiado")).not.toBeInTheDocument();
  });

  it("«Ir a la inscripción» es un enlace real a la URL https exacta, en pestaña nueva y con aviso accesible", async () => {
    rpc.mockResolvedValue(ok([{ ...BENEFIT, registration_url: "https://example.com/inscripcion?categoria=general#form" }]));
    setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
    renderAt();
    const card = await screen.findByRole("article", { name: "Gran Fondo Ficticio" });
    const link = within(card).getByRole("link", { name: "Ir a la inscripción (abre en una nueva pestaña)" });
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("https://example.com/inscripcion?categoria=general#form");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link.querySelector("svg")).not.toBeNull();
    // Copiar no cambia el enlace ni le agrega el código.
    fireEvent.click(within(card).getByRole("button", { name: "Copiar código FICTICIO-100 (100 km)" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Código copiado"));
    expect(link.getAttribute("href")).toBe("https://example.com/inscripcion?categoria=general#form");
    expect(link.getAttribute("href")).not.toContain("FICTICIO");
  });

  it.each([
    ["javascript:alert(1)"], ["http://example.com/inscripcion"], ["//example.com/inscripcion"], ["/inscripcion"], ["example.com/inscripcion"],
    ["https://exa mple.com"], ["data:text/html,x"], [""], [null],
  ])("sin enlace https absoluto válido (%s) no hay CTA activo y se avisa que no está disponible", async (url) => {
    rpc.mockResolvedValue(ok([{ ...BENEFIT, registration_url: url }]));
    renderAt();
    const card = await screen.findByRole("article", { name: "Gran Fondo Ficticio" });
    expect(within(card).queryByRole("link", { name: /Ir a la inscripción/ })).not.toBeInTheDocument();
    expect(within(card).getByText(/Inscripción no disponible por el momento/)).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "Ver carrera" })).toBeInTheDocument();
    expect(within(card).getByText("FICTICIO-100")).toBeVisible();
  });

  it("alumno sin derecho no ve códigos aunque la respuesta los trajera", async () => {
    rpc.mockResolvedValue({ data: { access: false, reason: "sin_plan_con_beneficios", benefits: [BENEFIT] }, error: null });
    renderAt();
    expect(await screen.findByText("Tu plan actual no incluye beneficios")).toBeInTheDocument();
    expect(screen.queryByText("FICTICIO-100")).not.toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });

  it("estado vacío y estado de error con reintento", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "fallo" } });
    renderAt();
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar tus beneficios");
    rpc.mockResolvedValueOnce(ok([]));
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Todavía no hay beneficios disponibles")).toBeInTheDocument();
  });
});

describe("Beneficio en la ficha de la carrera", () => {
  it("alumno autorizado ve el mismo beneficio, pedido para esa carrera", async () => {
    rpc.mockResolvedValue(ok([BENEFIT]));
    renderAt("/eventos/ev-1");
    const card = await screen.findByRole("article", { name: "Beneficio de alumno: Gran Fondo Ficticio" });
    expect(rpc).toHaveBeenCalledWith("get_my_event_benefits", { p_event_id: "ev-1" });
    expect(within(card).getByText("FICTICIO-60")).toBeVisible();
    const link = within(card).getByRole("link", { name: "Ir a la inscripción (abre en una nueva pestaña)" });
    expect(link.getAttribute("href")).toBe("https://example.com/inscripcion");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(within(card).queryByRole("link", { name: "Ver carrera" })).not.toBeInTheDocument();
  });

  it("visitante sin sesión: no consulta ni muestra nada", async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    renderAt("/eventos/ev-1");
    await screen.findByText("Ficha de la carrera");
    await waitFor(() => expect(getSession).toHaveBeenCalled());
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });

  it("alumno sin derecho o beneficio de otra carrera: no se muestra nada", async () => {
    rpc.mockResolvedValue({ data: { access: false, reason: "sin_plan_con_beneficios", benefits: [BENEFIT] }, error: null });
    const first = renderAt("/eventos/ev-1");
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(screen.queryByText("FICTICIO-100")).not.toBeInTheDocument();
    first.unmount();
    rpc.mockResolvedValue(ok([{ ...BENEFIT, event_id: "otra" }]));
    renderAt("/eventos/ev-1");
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("FICTICIO-100")).not.toBeInTheDocument();
  });
});

describe("Acceso a beneficios en Inicio", () => {
  it("sin derecho, con error o mientras carga, el acceso de Inicio no aparece", async () => {
    rpc.mockResolvedValue({ data: { access: false, reason: "sin_plan_con_beneficios", benefits: [] }, error: null });
    const denied = renderAt("/alumno");
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("link", { name: /Mis beneficios y cupones/ })).not.toBeInTheDocument();
    denied.unmount();

    rpc.mockResolvedValue({ data: null, error: { message: "fallo" } });
    const failed = renderAt("/alumno");
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("link", { name: /Mis beneficios y cupones/ })).not.toBeInTheDocument();
    failed.unmount();

    rpc.mockReturnValue(new Promise(() => {}));
    renderAt("/alumno");
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(3));
    expect(screen.queryByRole("link", { name: /Mis beneficios y cupones/ })).not.toBeInTheDocument();
  });

  it("administración conserva el acceso", async () => {
    rpc.mockResolvedValue({ data: { access: true, reason: "admin", benefits: [] }, error: null });
    renderAt("/alumno");
    expect(await screen.findByRole("link", { name: /Mis beneficios y cupones/ })).toBeInTheDocument();
  });

  it("al cambiar de cuenta no se reutiliza la respuesta anterior: se oculta y se vuelve a consultar", async () => {
    rpc.mockResolvedValue(ok([]));
    renderAt("/alumno");
    expect(await screen.findByRole("link", { name: /Mis beneficios y cupones/ })).toBeInTheDocument();
    rpc.mockResolvedValue({ data: { access: false, reason: "sin_plan_con_beneficios", benefits: [] }, error: null });
    getSession.mockResolvedValue({ data: { session: { user: { id: "u2" } } } });
    act(() => authListener?.("SIGNED_IN", { user: { id: "u2" } }));
    // Inmediatamente oculto: la respuesta de la cuenta anterior no se muestra ni un instante.
    expect(screen.queryByRole("link", { name: /Mis beneficios y cupones/ })).not.toBeInTheDocument();
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("link", { name: /Mis beneficios y cupones/ })).not.toBeInTheDocument();
  });

  it("al cerrar sesión se oculta sin volver a consultar", async () => {
    rpc.mockResolvedValue(ok([]));
    renderAt("/alumno");
    expect(await screen.findByRole("link", { name: /Mis beneficios y cupones/ })).toBeInTheDocument();
    getSession.mockResolvedValue({ data: { session: null } });
    act(() => authListener?.("SIGNED_OUT", null));
    expect(screen.queryByRole("link", { name: /Mis beneficios y cupones/ })).not.toBeInTheDocument();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe("Beneficio con token de alumno activo", () => {
  const TOKEN_BENEFIT = { ...BENEFIT, access_mode: "token_alumno", registration_url: null, codes: [{ id: "x", distance_label: null, code: "NO-DEBE-VERSE" }] };
  const byName = (name: string, value: any) => rpc.mockImplementation((fn: string) => Promise.resolve(fn === name ? value : ok([TOKEN_BENEFIT])));

  it("no muestra códigos ni inscripción; el token aparece solo al pedirlo, con QR y vencimiento", async () => {
    byName("issue_student_benefit_token", { data: { ok: true, code: "ABCDEFGH23", expires_at: new Date(Date.now() + 600_000).toISOString() }, error: null });
    renderAt();
    const card = await screen.findByRole("article", { name: "Gran Fondo Ficticio" });
    expect(within(card).queryByText("NO-DEBE-VERSE")).not.toBeInTheDocument();
    expect(within(card).getByText("Usalo hasta el 31/03/2027 inclusive")).toBeInTheDocument();
    expect(within(card).queryByText(/Inscripción no disponible/)).not.toBeInTheDocument();
    expect(within(card).queryByLabelText("Código del token")).not.toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Mostrar token de alumno activo" }));
    expect(await within(card).findByLabelText("Código del token")).toHaveTextContent("ABCDE-FGH23");
    expect(rpc).toHaveBeenCalledWith("issue_student_benefit_token", { p_benefit_id: "b1" });
    expect(await within(card).findByRole("img", { name: "Código QR para verificar el token" })).toBeInTheDocument();
    expect(within(card).getByRole("timer")).toHaveTextContent(/Vence en (10:00|9:5\d)/);
    expect(within(card).getByText(/solo acredita que sos alumno activo/)).toBeInTheDocument();
  });

  it("si el servidor no lo emite (por ejemplo, administración), no hay token y se explica", async () => {
    byName("issue_student_benefit_token", { data: { ok: false, reason: "admin" }, error: null });
    renderAt();
    const card = await screen.findByRole("article", { name: "Gran Fondo Ficticio" });
    fireEvent.click(within(card).getByRole("button", { name: "Mostrar token de alumno activo" }));
    expect(await within(card).findByRole("alert")).toHaveTextContent("El token solo se genera para alumnos con plan vigente");
    expect(within(card).queryByLabelText("Código del token")).not.toBeInTheDocument();
  });

  it("con el reloj del teléfono adelantado igual muestra el token con sus 10 minutos", async () => {
    byName("issue_student_benefit_token", { data: { ok: true, code: "ABCDEFGH23", expires_at: new Date(Date.now() - 3_600_000).toISOString() }, error: null });
    renderAt();
    const card = await screen.findByRole("article", { name: "Gran Fondo Ficticio" });
    fireEvent.click(within(card).getByRole("button", { name: "Mostrar token de alumno activo" }));
    expect(await within(card).findByLabelText("Código del token")).toHaveTextContent("ABCDE-FGH23");
    expect(within(card).getByRole("timer")).toHaveTextContent(/Vence en (10:00|9:5\d)/);
  });

  it("sin vencimiento: no se muestra ninguna fecha límite", async () => {
    rpc.mockResolvedValue(ok([{ ...TOKEN_BENEFIT, valid_until: "9999-12-31" }]));
    renderAt();
    const card = await screen.findByRole("article", { name: "Gran Fondo Ficticio" });
    expect(within(card).queryByText(/Usalo hasta/)).not.toBeInTheDocument();
    expect(within(card).queryByText(/9999/)).not.toBeInTheDocument();
  });
});

describe("Participación colectiva por carrera", () => {
  const group = {
    event_id: BENEFIT.event_id, status: "activo", valid_from: "2027-01-01", valid_until: "2027-04-01",
    paid_per_block: 9, spots_per_block: 1, reported: 8, validated: 8, staff_reserved: 1, granted: 0,
    my_status: null, can_participate: true, draw_open: false, conditions: "",
  };
  it("Inicio muestra el aviso y desde ahí se llega al beneficio sin requerir un cupón", async () => {
    rpc.mockResolvedValue(ok([{ ...BENEFIT, access_mode: "grupo", conditions: null, group }]));
    renderAt("/alumno");
    fireEvent.click(await screen.findByRole("link", { name: /Falta una inscripción validada en Gran Fondo Ficticio/ }));
    expect(await screen.findByRole("button", { name: /Sumar al equipo/ })).toBeVisible();
    expect(screen.queryByText("FICTICIO-100")).toBeNull();
    expect(screen.queryByText("15% OFF")).toBeNull();
    expect(screen.getAllByText(/01\/04\/2027/)).toHaveLength(1);
    expect(screen.queryByText(/31\/03\/2027/)).toBeNull();
  });
  it("una sola tarjeta combina el beneficio colectivo y el cupón en la ficha de la carrera", async () => {
    rpc.mockResolvedValue(ok([{ ...BENEFIT, group }]));
    renderAt("/eventos/ev-1");
    expect(await screen.findByRole("button", { name: /Sumar al equipo/ })).toBeVisible();
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByText("FICTICIO-100")).toBeVisible();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "8 de 9");
    expect(screen.queryByRole("link", { name: "Ver carrera" })).toBeNull();
  });
});
