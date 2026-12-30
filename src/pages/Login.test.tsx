import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Login from "./Login";
import AuthCallback from "./AuthCallback";
import { publicDestination } from "@/lib/accountEntry";
import { getSafeReturnTo, savePendingOtpState } from "@/lib/pendingOtp";

const navigate = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => ({
  session: null as any, student: null as any, roles: [] as string[], fail: false,
  otp: vi.fn(), google: vi.fn(), save: vi.fn(), request: vi.fn(), matches: [] as any[],
  authChange: null as any, reads: [] as string[], link: vi.fn(),
  user: () => ({ id: "fixture", email: "luz@example.com", email_confirmed_at: "2026-01-01", user_metadata: {} as any }),
  signIn(google = false) {
    const user = this.user();
    if (google) user.user_metadata = { full_name: "Luz De Río" };
    this.session = { user };
    this.authChange?.("SIGNED_IN", this.session);
  },
}));
vi.mock("react-router-dom", async orig => ({ ...(await orig<typeof import("react-router-dom")>()), useNavigate: () => navigate }));
vi.mock("@/components/LanguageSelector", () => ({ default: () => null }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (s: string) => s }) }));
vi.mock("@/integrations/lovable/index", () => ({ lovable: { auth: { signInWithOAuth: db.google } } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: db.session } }),
      getUser: async () => ({ data: { user: db.session?.user } }),
      signInWithOtp: db.otp, updateUser: db.save,
      verifyOtp: async () => { db.signIn(); return { error: null }; },
      onAuthStateChange: (cb: any) => {
        db.authChange = cb;
        return { data: { subscription: { unsubscribe: () => { db.authChange = null; } } } };
      },
    },
    functions: { invoke: db.request },
    rpc: async (name: string, args?: any) => {
      if (name === "has_role") return { data: db.roles.includes(args._role) };
      if (name === "current_alumno_id") return { data: db.student?.id ?? null, error: db.fail ? {} : null };
      if (name === "lookup_alumno_duplicate") return { data: db.matches };
      if (name === "register_current_auth_alias") { db.link(); return { data: db.student?.id }; }
      throw new Error(name);
    },
    from: (table: string) => {
      db.reads.push(table);
      return { select: () => ({ eq: (_: string, id: string) => ({
        maybeSingle: async () => ({ data: id === db.student?.id ? db.student : null }),
      }) }) };
    },
  },
}));

const open = (route = "/") => render(<MemoryRouter initialEntries={[route]}><Login /></MemoryRouter>);
const student = { id: "canonical", estado: "activo", grupo: "G2" };
const google = async () => {
  const button = await screen.findByRole("button", { name: "Continuar con Google" });
  await act(async () => { fireEvent.click(button); });
};
const mail = async () => {
  fireEvent.change(await screen.findByLabelText("Tu mail"), { target: { value: "LUZ@example.com" } });
  fireEvent.click(screen.getByText("Continuar con mail"));
  await screen.findByText("Revisá tu mail");
  expect(db.otp).toHaveBeenCalledWith(expect.objectContaining({
    email: "luz@example.com", options: expect.objectContaining({ shouldCreateUser: true }),
  }));
  fireEvent.change(screen.getByLabelText("Código de acceso"), { target: { value: "12345678" } });
  await act(async () => { fireEvent.click(screen.getByText("Ingresar")); });
};
beforeEach(() => {
  localStorage.clear(); vi.resetAllMocks();
  db.student = db.session = db.authChange = null; db.fail = false; db.reads = []; db.roles = []; db.matches = [];
  db.otp.mockResolvedValue({ error: null });
  db.google.mockImplementation(async () => { db.signIn(true); return { redirected: false }; });
  db.save.mockImplementation(async ({data}) => {
    Object.assign(db.session.user.user_metadata, data);
    return { data: { user: db.session.user } };
  });
});

describe("Ingreso único", () => {
  for (const via of [mail, google]) {
    it(via.name + " · primer acceso, solo perfil y retorno a la reserva", async () => {
      open("/?returnTo=" + encodeURIComponent("/mis-reservas/test?action=pago"));
      await via();
      await screen.findByText("Completá tu cuenta");
      expect(screen.getByText("luz@example.com")).toBeTruthy();
      const first = screen.getByLabelText("Nombre"), last = screen.getByLabelText("Apellido");
      if (via === google) {
        expect((first as HTMLInputElement).value).toBe("Luz");
        expect((last as HTMLInputElement).value).toBe("De Río");
      } else {
        fireEvent.change(first, { target: { value: "Luz" } });
        fireEvent.change(last, { target: { value: "De Río" } });
      }
      const button = screen.getByText("Crear cuenta y continuar");
      fireEvent.click(button); fireEvent.click(button);
      await waitFor(() => expect(navigate).toHaveBeenCalledWith("/mis-reservas/test?action=pago", { replace: true }));
      expect(db.save).toHaveBeenCalledTimes(1);
      expect(db.save).toHaveBeenCalledWith({ data: { reybaud_profile: { nombre: "Luz", apellido: "De Río", completed: true } } });
      expect(db.reads).toEqual([]); expect(db.link).not.toHaveBeenCalled();
    });
    it(via.name + " · alumno existente, incluso por alias, llega al panel", async () => {
      db.student = student; open(); await via();
      await waitFor(() => expect(navigate).toHaveBeenCalledWith("/alumno", { replace: true }));
      expect(db.save).not.toHaveBeenCalled();
      expect(new Set(db.reads)).toEqual(new Set(["alumnos"]));
    });
  }
  it("cuenta básica que vuelve sin plan, sin pedirle los datos de nuevo", async () => {
    db.signIn(); db.session.user.user_metadata.reybaud_profile = { nombre:"Luz", apellido:"Ríos", completed:true };
    open("/registro");
    await screen.findByText("Entrar a la tienda");
    expect(screen.getByText("Reservar una evaluatoria").getAttribute("href")).toBe("/reservar/clase-evaluatoria");
    expect(screen.getByText("Ver viajes y eventos").getAttribute("href")).toBe("/eventos");
    expect(navigate).not.toHaveBeenCalled();
  });
  it("una solicitud de vinculación requiere una sola ficha y confirmación", async () => {
    db.signIn(); open();
    fireEvent.click(await screen.findByText("Ya usaba otro mail en Reybaud"));
    fireEvent.change(screen.getByLabelText("Documento de tu ficha"), {target:{value:"12345678"}});
    db.matches = [{motivo:"documento"},{motivo:"documento"}];
    fireEvent.click(screen.getByText("Enviar enlace de confirmación"));
    await screen.findByRole("alert");
    expect(db.request).not.toHaveBeenCalled();
    db.matches.pop(); db.request.mockResolvedValue({data:{ok:true}});
    fireEvent.click(screen.getByText("Enviar enlace de confirmación"));
    const done = await screen.findByText("Ya confirmé el enlace");
    expect(db.request).toHaveBeenCalledTimes(1); expect(navigate).not.toHaveBeenCalled();
    db.student = student; fireEvent.click(done);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/alumno",{replace:true}));
    expect(db.save).not.toHaveBeenCalled();
  });
  it("conserva el destino en el enlace del mail", async () => {
    db.signIn(); savePendingOtpState({ context:"main",email:db.user().email,returnTo:"/eventos/camp?paquete=1" });
    render(<MemoryRouter><AuthCallback /></MemoryRouter>);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/?returnTo=%2Feventos%2Fcamp%3Fpaquete%3D1",{replace:true}));
  });
  it("no reenvía a planes al reingresar ni activa la ficha", async () => {
    db.signIn(); db.student = { ...student, estado:"inactivo" }; open();
    await screen.findByText("Continuar con mi entrenamiento");
    expect(navigate).not.toHaveBeenCalled(); expect(db.save).not.toHaveBeenCalled();
  });
  it("no habilita bloqueados ni los trata como altas nuevas", async () => {
    db.signIn(); db.student = { ...student, estado:"bloqueado" }; open();
    await screen.findByRole("alert"); expect(db.link).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
  it("si falla la consulta, muestra reintento en vez de registrar", async () => {
    db.signIn(); db.fail = true; open();
    await screen.findByText("Reintentar"); expect(screen.queryByText("Completá tu cuenta")).toBeNull();
  });
  it("en el regreso de Google con redirect recupera el destino guardado", async () => {
    db.signIn(true);
    localStorage.setItem("oauth_return_to", "/eventos/test?paquete=2");
    open();
    fireEvent.click(await screen.findByText("Crear cuenta y continuar"));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/eventos/test?paquete=2", {replace:true}));
    expect(db.save).toHaveBeenCalledTimes(1);
  });
  it("retoma la ficha que apareció en otra pestaña durante el registro", async () => {
    db.signIn(true); open();
    const submit = await screen.findByText("Crear cuenta y continuar");
    db.student = student; fireEvent.click(submit);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/alumno", {replace:true}));
    expect(db.save).not.toHaveBeenCalled();
  });
  it("conserva el portal de administración", async () => {
    db.signIn(); db.roles = ["admin"]; open();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/admin", {replace:true}));
  });
  it("rechaza destinos externos, paneles privados y vueltas al login", () => {
    for (const path of ["//example.org","/\\example.org","/auth/callback","/login","/registro","/../"]) expect(getSafeReturnTo(path)).toBeNull();
    for (const path of ["/alumno","/admin","/planes","/portal"]) expect(publicDestination(path)).toBeNull();
  });
});
