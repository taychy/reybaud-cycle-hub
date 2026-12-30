import { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { ChevronRight, MailCheck, ArrowLeft, Loader2, KeyRound } from "lucide-react";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import logo from "@/assets/logo.png";
import LanguageSelector from "@/components/LanguageSelector";
import Register from "./Register";
import { resolveEntry, type Account } from "@/lib/accountEntry";
import { lovable } from "@/integrations/lovable/index";
import { canRequestOtpAgain, clearPendingOtpState, finishOtpRequest, getOtpErrorMessage, getSafeReturnTo, loadPendingOtpState, normalizeOtpCode, OTP_LENGTH, savePendingOtpState, startOtpRequest, saveOAuthReturnTo, loadOAuthReturnTo, clearOAuthReturnTo } from "@/lib/pendingOtp";
const Login = () => {
  const [email, setEmail] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const verifyingOtpRef = useRef(false);

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnTo = getSafeReturnTo(searchParams.get("returnTo"));
  const [otpReturnTo, setOtpReturnTo] = useState<string | null>(returnTo);
  const { t } = useTranslation();
  const [account, setAccount] = useState<Account | null>(null);
  const [accessError, setAccessError] = useState("");
  const [retry, setRetry] = useState(0);
  const link = searchParams.get("vincular") === "1";
  const targetRef = useRef(returnTo);
  const refresh = () => { setCheckingSession(true); setRetry(i => i + 1); };

  useEffect(() => {
    let disposed = false;
    let generation = 0;
    let timer: number | undefined;
    const checkSession = async () => {
      const check = ++generation;
      const stale = () => disposed || generation !== check;
      try {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (stale()) return;
        if (error) throw error;
        if (!session) {
          setAccount(null);
          setAccessError("");
          const pending = loadPendingOtpState("main");
          if (pending) {
            setEmail(pending.email);
            setOtpReturnTo(pending.returnTo);
            setMagicLinkSent(true);
          }
          localStorage.removeItem("alumno");
          setCheckingSession(false);
          return;
        }

        const verified = await supabase.auth.getUser();
        if (stale()) return;
        const user = verified.data.user;
        if (verified.error || !user?.email || !user.email_confirmed_at || user.id !== session.user.id) throw new Error();
        const pending = loadPendingOtpState("main");
        const ownPending = pending?.email === user.email.toLowerCase() ? pending : null;
        const target = returnTo || getSafeReturnTo(ownPending?.returnTo) || targetRef.current || loadOAuthReturnTo();
        targetRef.current = target;
        const result = await resolveEntry(user, target, link);
        if (stale()) return;
        clearPendingOtpState();
        clearOAuthReturnTo();
        setMagicLinkSent(false);
        setLoginError(null);
        setAccount(null);
        setAccessError("");
        if ("to" in result) {
          if (result.to.startsWith("/alumno")) {
            ["alumno_renewal", "alumno_from_vacation", "upgrade_from_sub_id", "upgrade_preselect_plan_id"]
              .forEach(key => localStorage.removeItem(key));
          }
          navigate(result.to, { replace: true });
          return;
        }
        if ("account" in result) {
          localStorage.removeItem("registro_alumno_id");
          setAccount(result.account);
        } else {
          setAccessError(result.error);
        }
        setCheckingSession(false);
      } catch {
        if (stale()) return;
        setAccessError("No pudimos verificar tu cuenta. Volvé a intentarlo.");
        setCheckingSession(false);
      }
    };
    // Defer calls to Auth until the event handler releases its session lock.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === "SIGNED_IN" && session) || event === "SIGNED_OUT") {
        ++generation;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => { if (!disposed) void checkSession(); }, 0);
      }
    });
    void checkSession();
    return () => { disposed = true; window.clearTimeout(timer); subscription.unsubscribe(); };
  }, [navigate, returnTo, link, retry]);

  const changeAccount = async () => {
    setCheckingSession(true);
    clearPendingOtpState();
    clearOAuthReturnTo();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      setAccessError("No pudimos cerrar tu sesión. Volvé a intentarlo.");
      setCheckingSession(false);
      return;
    }
    setAccount(null);
    setAccessError("");
    setLoginError(null);
    setEmail("");
    setOtpCode("");
    setOtpReturnTo(returnTo);
    setGoogleLoading(false);
    setMagicLinkSent(false);
    setVerifyingOtp(false);
    verifyingOtpRef.current = false;
    setCheckingSession(false);
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startOtpRequest()) return;
    setLoginError(null);
    setLoading(true);
    try {
      const trimmedEmail = email.toLowerCase().trim();
      if (!trimmedEmail) { setLoginError(t("login.enterEmail")); setLoading(false); return; }

      if (!canRequestOtpAgain("main", trimmedEmail)) {
        setLoginError("Esperá unos segundos para volver a pedir el mail.");
        setLoading(false);
        return;
      }

      // Verify ownership before deciding whether this is a new account.
      const safeReturnTo = getSafeReturnTo(returnTo || otpReturnTo);
      const callback = new URL("https://reybaud-app.com/auth/callback");
      if (safeReturnTo) callback.searchParams.set("returnTo", safeReturnTo);
      clearOAuthReturnTo();
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: trimmedEmail,
        options: { shouldCreateUser: true, emailRedirectTo: callback.toString() },
      });
      if (otpError) {
        setLoginError(otpError.status === 429 ? "Esperá un momento antes de pedir otro mail." : "No pudimos enviar el mail. Revisá la dirección e intentá de nuevo.");
        return;
      }
      savePendingOtpState({ email: trimmedEmail, returnTo: safeReturnTo, context: "main" });
      setOtpReturnTo(safeReturnTo);
      setMagicLinkSent(true);
    } catch {
      setLoginError("No pudimos enviar el mail. Revisá tu conexión e intentá de nuevo.");
    } finally {
      setLoading(false);
      finishOtpRequest();
    }
  };

  const handleGoogleLogin = async () => {
    setLoginError(null);
    setGoogleLoading(true);
    try {
      const safeReturnTo = getSafeReturnTo(returnTo || otpReturnTo);
      clearPendingOtpState();
      saveOAuthReturnTo(safeReturnTo);
      const redirectUri = safeReturnTo
        ? `${window.location.origin}/?returnTo=${encodeURIComponent(safeReturnTo)}`
        : window.location.origin;
      const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: redirectUri, extraParams: { prompt: "select_account" } });
      if (result.error) { setLoginError(result.error.message || "Error al iniciar sesión con Google"); setGoogleLoading(false); return; }
      if (result.redirected) return;
      setGoogleLoading(false);
      // Popup mode should set the session and emit SIGNED_IN.
      const { data } = await supabase.auth.getSession();
      if (!data.session) setLoginError("No pudimos validar Google. Reintentá o usá tu mail.");
    } catch (err: any) {
      setLoginError(err.message || "Error al iniciar sesión con Google");
      setGoogleLoading(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4 animate-fade-in">
          <img src={logo} alt="Ciclismo Reybaud" className="w-16 h-16" />
          <div className="animate-pulse text-muted-foreground text-sm">{t("dashboard.loading")}</div>
        </div>
      </div>
    );
  }

  if (accessError) return (
    <main className="min-h-screen px-6 flex flex-col gap-5 items-center justify-center text-center">
      <p role="alert">{accessError}</p>
      <Button onClick={refresh}>Reintentar</Button>
      <Button variant="ghost" onClick={changeAccount}>Usar otra cuenta</Button>
    </main>
  );
  if (account) return <Register key={account.user.id} account={account} refresh={refresh} changeAccount={changeAccount} />;

  const handleVerifyOtp = async () => {
    // Guard sincrónico: el estado de React no se actualiza a tiempo para
    // frenar un doble toque rápido, y el código OTP es de un solo uso.
    if (verifyingOtpRef.current) return;
    const normalizedCode = normalizeOtpCode(otpCode);
    if (normalizedCode.length < OTP_LENGTH) return;
    verifyingOtpRef.current = true;
    setVerifyingOtp(true);
    setLoginError(null);

    const { error: verifyError } = await supabase.auth.verifyOtp({
      email: email.toLowerCase().trim(),
      token: normalizedCode,
      type: "email",
    }).catch(() => ({ error: { message: "No se pudo validar el código." } }));

    if (verifyError) {
      // Si el código ya fue consumido por un intento anterior exitoso, la sesión
      // existe: no es un error real, sólo falta que termine el redirect.
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        refresh();
        return; // seguimos en "Ingresando..." hasta que navegue
      }
      verifyingOtpRef.current = false;
      setVerifyingOtp(false);
      setLoginError(getOtpErrorMessage(verifyError));
      setOtpCode("");
      return;
    }
    // SIGNED_IN resolves the verified session, including the pending destination.
  };

  if (magicLinkSent) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background px-6 safe-area-inset">
        <div className="absolute top-4 right-4"><LanguageSelector /></div>
        <div className="w-full max-w-sm space-y-8 animate-fade-in text-center">
          <img src={logo} alt="Ciclismo Reybaud" className="w-20 h-20 mx-auto" />
          <MailCheck className="w-12 h-12 text-primary mx-auto" />
          <div className="space-y-2">
            <h1 className="text-2xl font-heading font-bold uppercase tracking-wider text-foreground">
              Revisá tu mail
            </h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Te escribimos a <strong className="text-foreground break-all">{email}</strong>.
            <br />Si recibiste un enlace, abrilo para confirmar tu cuenta. Si recibiste un código, ingresalo acá.
          </p>
        </div>
          <div className="glass-card rounded-xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <KeyRound className="w-4 h-4" />
              <span>Código de acceso</span>
            </div>
            <div className="flex justify-center">
              <InputOTP
                aria-label="Código de acceso"
                maxLength={OTP_LENGTH}
                value={otpCode}
                onChange={(value) => {
                  setOtpCode(normalizeOtpCode(value));
                  setLoginError(null);
                }}
              >
                <InputOTPGroup>
                  {Array.from({ length: OTP_LENGTH }, (_, i) => (
                    <InputOTPSlot key={i} index={i} className="h-9 w-7 text-base sm:h-10 sm:w-10" />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            </div>

            {loginError && (
              <div className="text-sm text-destructive bg-destructive/10 rounded-xl p-3">
                {loginError}
              </div>
            )}

            <Button
              variant="gold"
              className="w-full h-12 rounded-xl"
              size="lg"
              disabled={verifyingOtp || otpCode.length < OTP_LENGTH}
              onClick={handleVerifyOtp}
            >
              {verifyingOtp ? "Ingresando…" : "Ingresar"}
            </Button>
          </div>

          <div className="space-y-3 pt-2">
            <Button
              variant="outline"
              onClick={() => {
                clearPendingOtpState();
                setMagicLinkSent(false);
                setLoginError(null);
                setOtpCode("");
                setOtpReturnTo(returnTo);
              }}
              className="w-full h-12 rounded-xl"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Cambiar email
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setOtpCode("");
                handleSendOtp({ preventDefault: () => {} } as React.FormEvent);
              }}
              className="w-full text-xs"
              disabled={loading}
            >
              {loading ? "Reenviando…" : "Reenviar mail"}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-background px-6 py-12 safe-area-inset">
      <div className="absolute top-4 right-4"><LanguageSelector /></div>
      <div className="w-full max-w-sm space-y-6 animate-fade-in">
        <div className="text-center space-y-3">
          <img src={logo} alt="Ciclismo Reybaud" className="w-20 h-20 mx-auto" />
          <h1 className="text-2xl font-heading font-bold text-foreground">Bienvenido a Ciclismo Reybaud</h1>
          <p className="text-muted-foreground text-sm">Si es tu primera vez, te guiamos para crear tu cuenta.</p>
        </div>
          <Button
            type="button"
            variant="outline"
            className="w-full h-12 rounded-xl text-base"
            onClick={handleGoogleLogin}
            disabled={googleLoading || loading}
          >
            {googleLoading ? (
              <Loader2 className="w-4 h-4 animate-spin mr-2" />
            ) : (
              <svg className="w-5 h-5 mr-2" viewBox="0 0 24 24">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
            )}
            Continuar con Google
          </Button>
        <div className="flex gap-3 items-center text-sm text-muted-foreground">
          <span className="flex-1 border-t border-border" />o con mail<span className="flex-1 border-t border-border" />
        </div>
        <form onSubmit={handleSendOtp} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="email" className="text-sm font-medium text-foreground">
              Tu mail
            </label>
            <Input
              id="email"
              type="email"
              name="email"
              autoComplete="username"
              placeholder="nombre@email.com"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setLoginError(null); }}
              required
              className="h-12 rounded-xl bg-secondary border-border text-foreground placeholder:text-muted-foreground text-base"
            />
          </div>

          {loginError && (
            <div className="text-sm text-destructive bg-destructive/10 rounded-xl p-3">
              {loginError}
            </div>
          )}

          <Button type="submit" variant="gold" className="w-full h-12 rounded-xl text-base" disabled={loading || googleLoading}>
            {loading ? "Enviando…" : "Continuar con mail"}
            {!loading && <ChevronRight className="w-4 h-4" />}
          </Button>
          <p className="text-center text-sm text-muted-foreground">Te enviamos un código o un enlace de confirmación.</p>
        </form>
        <div className="text-center">
          <button
            onClick={() => navigate("/asesoria")}
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            Ver planes y valores
          </button>
        </div>

        <div className="text-center pb-6 pt-4">
          <button
            onClick={() => navigate("/admin/login")}
            className="text-[11px] text-muted-foreground/60 hover:text-muted-foreground transition-colors"
          >
            Acceso staff
          </button>
        </div>
      </div>
    </main>
  );
};

export default Login;
