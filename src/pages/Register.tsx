import { useState, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Bike, CalendarDays, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { profileName, type Account } from "@/lib/accountEntry";
import logo from "@/assets/logo.png";

type Props = {
  account: Account;
  refresh: () => void;
  changeAccount: () => void;
};

export default function Register({ account, refresh, changeAccount }: Props) {
  const { user, student, complete } = account;
  const navigate = useNavigate();
  const [name, setName] = useState(() => profileName(user));
  const [linking, setLinking] = useState(account.link);
  const [method, setMethod] = useState<"documento" | "telefono">("documento");
  const [value, setValue] = useState("");
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const email = user.email!.trim().toLowerCase();
  const attempt = async (fn: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const current = await supabase.auth.getUser();
      if (current.error || current.data.user?.id !== user.id || current.data.user.email?.trim().toLowerCase() !== email) {
        refresh();
        return;
      }
      const existing = await supabase.rpc("current_alumno_id");
      if (existing.error) throw existing.error;
      if ((existing.data || null) !== (student?.id || null)) { refresh(); return; }
      await fn();
    } catch {
      setError("No pudimos completar este paso. Volvé a intentarlo.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  const save = async () => {
    const nombre = name.nombre.trim(), apellido = name.apellido.trim();
    if (!nombre || !apellido) { setError("Completá tu nombre y apellido."); return; }
    // Identity already verified by email or Google. This is not a school enrollment.
    const result = await supabase.auth.updateUser({
      data: { reybaud_profile: { nombre, apellido, completed: true } },
    });
    if (result.error || !result.data.user?.user_metadata?.reybaud_profile?.completed) {
      throw new Error("No se pudo guardar el perfil.");
    }
    refresh();
  };

  const requestLink = async () => {
    const digits = value.replace(/\D/g, "");
    if (digits.length < (method === "telefono" ? 10 : 7)) {
      setError(method === "telefono" ? "Incluí el código de área." : "Revisá el número de documento.");
      return;
    }
    const telefono = method === "telefono" ? digits.slice(-10) : null;
    const documento = method === "documento" ? digits : null;
    const hits = await supabase.rpc("lookup_alumno_duplicate", {
      p_email: email, p_telefono: telefono, p_documento: documento,
    });
    if (hits.error) throw hits.error;
    if (hits.data?.length !== 1 || hits.data[0].motivo !== method) {
      setError("No pudimos identificar una única ficha. Revisá el dato o consultá con Administración.");
      return;
    }
    const result = await supabase.functions.invoke("request-email-link", {
      body: { email, telefono, documento },
    });
    if (result.error || !result.data?.ok) throw new Error("No se pudo enviar el enlace.");
    setSent(result.data.destino_enmascarado || "tu mail anterior");
  };

  // Retain renewal and debt checks, only after the user chooses to train.
  const training = async () => {
    if (!student) return;
    localStorage.removeItem("alumno_renewal");
    if (student.estado === "inactivo" && student.grupo !== "Sin grupo") {
      const { data, error } = await supabase.rpc("get_reingreso_status", { p_alumno_id: student.id });
      const info = data as unknown as { found: boolean; puede_reingresar: boolean };
      if (error || !info?.found) throw new Error("No se pudo consultar el reingreso.");
      if (!info.puede_reingresar) {
        localStorage.setItem("reingreso_alumno_id", student.id);
        navigate("/reingreso");
        return;
      }
      localStorage.setItem("alumno_renewal", "1");
    }
    localStorage.setItem("registro_alumno_id", student.id);
    navigate("/planes");
  };

  const offerTraining = student?.estado === "inactivo" ||
    (student?.estado === "pendiente" && student.grupo !== "Sin grupo");
  const switchLink = () => { setLinking(!linking); setError(""); setSent(""); setValue(""); };
  const options = [
    { to: "/reservar/clase-evaluatoria", label: "Reservar una evaluatoria", Icon: Bike },
    { to: "/eventos", label: "Ver viajes y eventos", Icon: CalendarDays },
    { to: "/tienda", label: "Entrar a la tienda", Icon: ShoppingBag },
  ];

  return (
    <main className="min-h-screen flex items-center justify-center bg-background px-5 py-8">
      <div className="w-full max-w-sm space-y-5">
        <img src={logo} alt="Ciclismo Reybaud" className="h-16 w-16 mx-auto" />
        <h1 className="font-heading text-center font-bold text-2xl text-foreground">
          {linking ? "Vinculá tu ficha" : complete ? "Qué querés hacer hoy?" : "Completá tu cuenta"}
        </h1>
        <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground break-all">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" aria-label="Mail verificado" />{email}
        </p>
        {linking ? sent ? (
          <div className="space-y-4">
            <p>Confirmá el enlace que enviamos a {sent}. Después volvé acá.</p>
            <Button className="w-full" variant="gold" onClick={refresh}>Ya confirmé el enlace</Button>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={e => { e.preventDefault(); void attempt(requestLink); }}>
            <p className="text-sm">Usá el dato de tu ficha. Te enviaremos un enlace al mail original para confirmar que es tuya.</p>
            <div className="flex gap-2">
              {(["documento", "telefono"] as const).map(m => (
                <Button type="button" key={m} disabled={busy} aria-pressed={method === m}
                  variant={method === m ? "default" : "outline"}
                  onClick={() => { setMethod(m); setValue(""); setError(""); }}>
                  {m === "documento" ? "Documento" : "Teléfono"}
                </Button>
              ))}
            </div>
            <Input required inputMode="numeric" value={value} maxLength={24} disabled={busy}
              aria-label={method === "documento" ? "Documento de tu ficha" : "Teléfono de tu ficha"}
              placeholder={method === "documento" ? "Número de documento" : "Teléfono con código de área"}
              onChange={e => setValue(e.target.value)} />
            <Button variant="gold" disabled={busy} className="w-full">Enviar enlace de confirmación</Button>
          </form>
        ) : !complete ? (
          <form className="space-y-4" onSubmit={e => { e.preventDefault(); void attempt(save); }}>
            {(["nombre", "apellido"] as const).map(k => (
              <label key={k} className="block text-sm font-medium">
                {k === "nombre" ? "Nombre" : "Apellido"}
                <Input required autoComplete={k === "nombre" ? "given-name" : "family-name"}
                  value={name[k]} name={k} maxLength={100} className="mt-2 h-12 text-base"
                  onChange={e => setName({ ...name, [k]: e.target.value })} />
              </label>
            ))}
            <p className="text-sm text-muted-foreground">Crear tu cuenta es gratis. Podés elegir un plan más adelante.</p>
            <Button variant="gold" className="w-full h-12" disabled={busy}>
              {busy ? "Guardando…" : "Crear cuenta y continuar"}
            </Button>
          </form>
        ) : (
          <div className="space-y-3">
            {student && !offerTraining && <p className="text-sm">Tu acceso a entrenamientos está pendiente. Mientras tanto podés usar estas opciones.</p>}
            {options.map(({ to, label, Icon }) => (
              <Link key={to} to={to} className="flex items-center gap-3 p-4 bg-secondary rounded-xl font-medium">
                <Icon className="w-5 h-5 text-primary" />{label}<ArrowRight className="ml-auto w-4 h-4" />
              </Link>
            ))}
            {offerTraining && <Button className="w-full h-12" variant="outline" disabled={busy}
              onClick={() => void attempt(training)}>{student?.grupo === "Sin grupo" ? "Elegir un plan" : "Continuar con mi entrenamiento"}</Button>}
            <Link to="/asesoria" className="block text-center text-sm py-2 text-primary">Ver planes y valores</Link>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="text-center space-y-2">
          {!student && <button disabled={busy} className="block mx-auto py-2 text-sm text-accent font-semibold" onClick={switchLink}>
            {linking ? "Volver" : "Ya usaba otro mail en Reybaud"}
          </button>}
          <button disabled={busy} className="text-sm text-muted-foreground underline" onClick={changeAccount}>Usar otra cuenta</button>
        </div>
      </div>
    </main>
  );
}
