import StudentContinuityNotice from "@/components/continuity/StudentContinuityNotice";
import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { applyTrainingScope } from "@/lib/weeklyTraining";
import { puedeVerEntrenamientos, SUB_ACCESS_COLUMNS } from "@/lib/trainingAccess";
import { Button } from "@/components/ui/button";
import { LogOut, Calendar, ExternalLink, Download, X, CheckCircle2, Home, Trophy, CreditCard, User, ChevronRight, TrendingUp, ShoppingCart, MoreHorizontal, AlertTriangle, Lock, Bike, Mountain } from "lucide-react";
import TiendaSection from "@/components/TiendaSection";
import { MedicalCertificateStudent } from "@/components/student/MedicalCertificateStudent";
import { EmergencyMedicalSelfSection } from "@/components/student/EmergencyMedicalSelfSection";
import ClassSchedulesDialog from "@/components/student/ClassSchedulesDialog";
import { BillingDataSelfSection } from "@/components/student/BillingDataSelfSection";
import BottomNav from "@/components/BottomNav";
import { EventosContent } from "@/pages/Eventos";
import { StudentProgressContent } from "@/pages/StudentProgress";
import TrainingDetailView from "@/components/TrainingDetailView";
import VacationDashboard from "@/components/VacationDashboard";
import WeatherBar from "@/components/WeatherBar";
import FontSizeToggle from "@/components/FontSizeToggle";
import PaymentStatusCard from "@/components/PaymentStatusCard";
import LanguageSelector from "@/components/LanguageSelector";
import ImpersonationBanner from "@/components/ImpersonationBanner";
import SwitchPortalButton from "@/components/SwitchPortalButton";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { useToast } from "@/hooks/use-toast";
import { getAccessPermissions, type SubStatusInput, type AccessPermissions } from "@/lib/subscriptionStatus";
import HomeNewsCarousel from "@/components/HomeNewsCarousel";
import HomePendingResultBanner from "@/components/HomePendingResultBanner";
import FailedRenewalBanner from "@/components/FailedRenewalBanner";
import PendingAutoRenewalBanner from "@/components/PendingAutoRenewalBanner";
import HomeTrainingExtras from "@/components/HomeTrainingExtras";
import logo from "@/assets/logo.png";
import type { Tables } from "@/integrations/supabase/types";
import { subscriptionAmount } from "@/lib/subscriptionAmount";

type Alumno = Tables<"alumnos">;
type Entrenamiento = Tables<"entrenamientos">;

interface PendingPaymentInfo {
  id: string;
  estado: string;
  planName: string;
  precio: number;
  fechaPago: string;
  medioPago: string;
}

const StudentDashboard = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { isImpersonating, targetAlumno } = useImpersonation();
  const readOnly = isImpersonating;
  const searchParams = new URLSearchParams(location.search);
  const sectionParam = searchParams.get("section");

  // Map URL pathname → tab. Keeps deep links + back button + refresh in sync.
  const pathToTab = (pathname: string): "hoy" | "eventos" | "tienda" | "progreso" | "mas" => {
    if (pathname.startsWith("/alumno/eventos")) return "eventos";
    if (pathname.startsWith("/alumno/tienda")) return "tienda";
    if (pathname.startsWith("/alumno/progreso")) return "progreso";
    if (pathname.startsWith("/alumno/mas")) return "mas";
    return "hoy";
  };

  // Fallback to legacy state.tab or section query param for backward compatibility
  const initialTab = (() => {
    const fromPath = pathToTab(location.pathname);
    if (fromPath !== "hoy") return fromPath;
    if (sectionParam === "apto-fisico") return "mas" as const;
    return ((location.state as any)?.tab || "hoy") as "hoy" | "eventos" | "tienda" | "progreso" | "mas";
  })();

  const [alumno, setAlumno] = useState<Alumno | null>(null);
  const [entrenamiento, setEntrenamiento] = useState<Entrenamiento | null>(null);
  const [weekTrainings, setWeekTrainings] = useState<(Entrenamiento | null)[]>([null, null, null, null, null, null, null]);
  const [loading, setLoading] = useState(true);
  const [realizado, setRealizado] = useState(false);
  const [markingDone, setMarkingDone] = useState(false);
  const [schedulesOpen, setSchedulesOpen] = useState(false);
  const [pendingPayments, setPendingPayments] = useState<PendingPaymentInfo[]>([]);
  const [activeTab, setActiveTab] = useState<"hoy" | "eventos" | "tienda" | "progreso" | "mas">(initialTab);
  const [accessPerms, setAccessPerms] = useState<AccessPermissions | null>(null);
  const [bestFechaFin, setBestFechaFin] = useState<string | null>(null);
  const { toast } = useToast();
  const [showInstallBanner, setShowInstallBanner] = useState(
    () => localStorage.getItem("hide_install_banner") !== "1"
  );
  
  const getGreeting = () => {
    const h = new Date().getHours();
    if (h < 12) return t("greeting.morning");
    if (h < 19) return t("greeting.afternoon");
    return t("greeting.evening");
  };

  // Day index: 0=Mon, 6=Sun
  const todayDayIndex = (() => {
    const d = new Date().getDay(); // 0=Sun
    return d === 0 ? 6 : d - 1;
  })();
  const [selectedDay, setSelectedDay] = useState(todayDayIndex);

  // Load alumno from Supabase Auth session or impersonation context
  useEffect(() => {
    let cancelled = false;

    const resolveAlumno = async (session: { user: { email?: string; id: string } } | null) => {
      if (cancelled) return;
      let alumnoData: Alumno | null = null;

      if (isImpersonating && targetAlumno) {
        alumnoData = targetAlumno;
      } else {
        if (!session?.user?.email) {
          navigate("/");
          return;
        }

        // 1) Canonical record by auth user_id (not merged)
        const { data: byUserId } = await supabase
          .from("alumnos")
          .select("*")
          .eq("user_id", session.user.id)
          .is("fusionada_en", null)
          .maybeSingle();

        if (byUserId) {
          alumnoData = byUserId;
        } else {
          // 2) Fallback: resolve canonical ID from email/aliases/merged chain
          const { data: lookup } = await supabase
            .rpc("lookup_alumno_by_email", { p_email: session.user.email.toLowerCase().trim() })
            .maybeSingle();

          if (lookup?.id) {
            const { data: canonical } = await supabase
              .from("alumnos")
              .select("*")
              .eq("id", lookup.id)
              .maybeSingle();
            alumnoData = canonical || null;
          }
        }

        if (!alumnoData) {
          navigate("/");
          return;
        }
      }

      if (cancelled) return;
      setAlumno(alumnoData);

      // Fetch ALL subscriptions for access permissions
      const { data: allSubs } = await supabase
        .from("suscripciones")
        .select(`id, created_at, plan_id, ${SUB_ACCESS_COLUMNS}, precio_base, precio_final, planes(nombre, precio)`)
        .eq("alumno_id", alumnoData.id)
        .order("created_at", { ascending: false });

      // Staff por rol real (admin/coach) del usuario dueño de la ficha: la deuda de su
      // ficha de alumno no restringe su acceso (la base aplica la misma excepción).
      let esStaff = false;
      if ((alumnoData as any).user_id) {
        const uid = (alumnoData as any).user_id as string;
        const [{ data: isAdm }, { data: isCoach }] = await Promise.all([
          supabase.rpc("has_role", { _user_id: uid, _role: "admin" }),
          supabase.rpc("has_role", { _user_id: uid, _role: "coach" }),
        ]);
        esStaff = !!isAdm || !!isCoach;
      }
      if (cancelled) return;

      if (allSubs) {
        const subInputs: SubStatusInput[] = allSubs.map((s: any) => ({
          estado: s.estado,
          fecha_inicio: s.fecha_inicio,
          fecha_fin: s.fecha_fin,
          cancelada_at: s.cancelada_at,
          cancelada_motivo: s.cancelada_motivo,
          mp_status: s.mp_status,
          origen_registro: s.origen_registro,
        }));
        const perms = getAccessPermissions(subInputs);
        setAccessPerms(
          esStaff && perms.bannerType
            ? {
                ...perms,
                canViewEvents: true, canViewProgress: true, canViewStore: true,
                canMarkTraining: true, canReserveActivities: true,
                bannerType: "warning",
                bannerMessage: "Tu ficha de alumno/a tiene una mensualidad pendiente. Por tu rol de staff, tu acceso no se restringe.",
                status: "activa",
              }
            : perms,
        );

        // Store best fecha_fin for news carousel
        const activeSub = allSubs.find((s: any) => s.estado === "activa" && s.fecha_fin);
        setBestFechaFin(activeSub ? (activeSub as any).fecha_fin : null);

        // Also set pending payment cards (excluding cancelled subs)
        const pending = allSubs.filter((s: any) =>
          !s.cancelada_at &&
          (s.estado === "pendiente_verificacion" || s.estado === "rechazada")
        );
        if (pending.length > 0) {
          setPendingPayments(pending.map((sub: any) => ({
            id: sub.id,
            estado: sub.estado,
            planName: sub.planes?.nombre || "Plan",
            precio: subscriptionAmount(sub, sub.planes?.precio),
            fechaPago: sub.created_at,
            medioPago: "pendiente_verificacion",
          })));
        } else {
          setPendingPayments([]);
        }
      }

      // Get Monday of current week
      const now = new Date();
      const dayOfWeek = now.getDay(); // 0=Sun
      const monday = new Date(now);
      monday.setDate(now.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));

      const weekDates: string[] = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        weekDates.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
      }

      // El grupo no otorga acceso por sí solo: alumno inactivo/bloqueado o sin
      // mensualidad no cancelada no ve entrenamientos (la base aplica lo mismo).
      if (!puedeVerEntrenamientos(alumnoData.estado, (allSubs as any) || [], { esStaff })) {
        setWeekTrainings(Array(7).fill(null));
        setEntrenamiento(null);
        setLoading(false);
        return;
      }

      // For "Personalizado" students, fetch personal trainings by alumno_id
      // For group students, fetch by grupo
      let trainingsQuery = supabase
        .from("entrenamientos")
        .select("*")
        .in("fecha", weekDates)
        .eq("visible", true)
        .order("fecha", { ascending: true });

      trainingsQuery = applyTrainingScope(trainingsQuery, alumnoData.grupo, alumnoData.id);


      const { data: trainings, error } = await trainingsQuery;

      if (error) {
        setLoading(false);
        return;
      }

      const mapped: (Entrenamiento | null)[] = weekDates.map(
        (date) => trainings?.find((e) => e.fecha === date) ?? null
      );
      setWeekTrainings(mapped);

      const todayIdx = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const todayTraining = mapped[todayIdx] ?? null;
      setEntrenamiento(todayTraining);
      setLoading(false);

      if (todayTraining) {
        const [{ data: done1 }, { data: done2 }] = await Promise.all([
          supabase
            .from("entrenamientos_realizados")
            .select("id")
            .eq("alumno_id", alumnoData.id)
            .eq("entrenamiento_id", todayTraining.id)
            .maybeSingle(),
          supabase
            .from("registro_sesiones")
            .select("id")
            .eq("alumno_id", alumnoData.id)
            .eq("entrenamiento_id", todayTraining.id)
            .eq("estado", "realizada")
            .maybeSingle(),
        ]);
        if (done1 || done2) setRealizado(true);
      }
    };

    // Listen for auth state changes (handles token refresh on app reopen)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      resolveAlumno(session);
    });

    // Also check current session immediately
    supabase.auth.getSession().then(({ data: { session } }) => {
      resolveAlumno(session);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [navigate, isImpersonating, targetAlumno]);

  // Auto-scroll to section when linked from email
  useEffect(() => {
    if (sectionParam && activeTab === "mas" && !loading) {
      setTimeout(() => {
        document.getElementById(sectionParam)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 300);
    }
  }, [sectionParam, activeTab, loading]);

  // Sync activeTab with URL pathname (browser back/forward, deep links, refresh)
  useEffect(() => {
    const tabFromPath = pathToTab(location.pathname);
    setActiveTab((prev) => (prev !== tabFromPath ? tabFromPath : prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // When user selects a different day
  useEffect(() => {
    const training = weekTrainings[selectedDay] ?? null;
    setEntrenamiento(training);
    setRealizado(false);
    if (training && alumno) {
      Promise.all([
        supabase
          .from("entrenamientos_realizados")
          .select("id")
          .eq("alumno_id", alumno.id)
          .eq("entrenamiento_id", training.id)
          .maybeSingle(),
        supabase
          .from("registro_sesiones")
          .select("id")
          .eq("alumno_id", alumno.id)
          .eq("entrenamiento_id", training.id)
          .eq("estado", "realizada")
          .maybeSingle(),
      ]).then(([{ data: done1 }, { data: done2 }]) => {
        if (done1 || done2) setRealizado(true);
      });
    }
  }, [selectedDay, weekTrainings, alumno]);

  const handleLogout = async () => {
    localStorage.removeItem("alumno");
    await supabase.auth.signOut();
    navigate("/");
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">{t("dashboard.loading")}</div>
      </div>
    );
  }

  // Vacation mode: render limited dashboard
  if (alumno?.estado === "vacaciones") {
    return (
      <>
        <ImpersonationBanner />
        <div className={isImpersonating ? "pt-12" : ""}>
          <VacationDashboard alumno={alumno} onLogout={isImpersonating ? () => {} : handleLogout} />
        </div>
      </>
    );
  }

  const firstName = alumno?.nombre?.split(" ")[0] || "";
  const todayFormatted = new Date().toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  // Restricted tab handler — also pushes to URL so back button + refresh work
  const tabToPath: Record<"hoy" | "eventos" | "tienda" | "progreso" | "mas", string> = {
    hoy: "/alumno",
    eventos: "/alumno/eventos",
    tienda: "/alumno/tienda",
    progreso: "/alumno/progreso",
    mas: "/alumno/mas",
  };

  const handleTabChange = (tab: "hoy" | "eventos" | "tienda" | "progreso" | "mas") => {
    if (accessPerms) {
      if (tab === "progreso" && !accessPerms.canViewProgress) {
        toast({ title: "Acceso restringido", description: "Regularizá tu pago para acceder a tu progreso.", variant: "destructive" });
        return;
      }
      if (tab === "eventos" && !accessPerms.canViewEvents) {
        toast({ title: "Acceso restringido", description: "Regularizá tu pago para acceder a eventos.", variant: "destructive" });
        return;
      }
    }
    const target = tabToPath[tab];
    if (location.pathname !== target) {
      navigate(target);
    } else {
      setActiveTab(tab);
    }
  };

  const renderAccessBanner = () => {
    if (!accessPerms?.bannerMessage) return null;
    const isError = accessPerms.bannerType === "error";
    const status = accessPerms.status;
    const isSinPlan = status === "sin_plan" || status === "cancelada" || status === "vencida";

    let title = "Pago pendiente";
    if (status === "acceso_pausado") title = "Acceso pausado por pago pendiente";
    else if (isSinPlan) title = "Sin plan activo";

    return (
      <div className={`rounded-xl border p-4 space-y-3 ${
        isError
          ? "border-destructive/30 bg-destructive/5"
          : "border-amber-500/30 bg-amber-500/5"
      }`}>
        <div className="flex items-start gap-3">
          {isError ? (
            <Lock className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          )}
          <div className="space-y-2">
            <p className={`text-sm font-medium ${isError ? "text-destructive" : "text-amber-500"}`}>
              {title}
            </p>
            <p className="text-xs text-muted-foreground">{accessPerms.bannerMessage}</p>
          </div>
        </div>
        <div className="flex gap-2">
          {isSinPlan ? (
            <Button variant="gold" size="sm" onClick={() => navigate("/planes?returnTo=/alumno")} className="flex-1">
              Elegir plan
            </Button>
          ) : (
            <>
              <Button variant="gold" size="sm" onClick={() => navigate("/alumno/pagos")} className="flex-1">
                Pagar ahora
              </Button>
              <Button variant="outline" size="sm" onClick={() => navigate("/alumno/pagos")} className="flex-1">
                Informar pago
              </Button>
            </>
          )}
        </div>
        <a
          href="https://wa.me/5491140312299?text=Hola%2C%20necesito%20ayuda%20con%20mi%20pago"
          target="_blank"
          rel="noopener noreferrer"
          className="block text-center text-xs text-muted-foreground hover:text-foreground underline"
        >
          Contactar administración
        </a>
      </div>
    );
  };

  const renderContent = () => {
    switch (activeTab) {
      case "eventos":
        return accessPerms?.canViewEvents ? <EventosContent /> : null;
      case "progreso":
        return accessPerms?.canViewProgress ? <StudentProgressContent /> : null;
      case "tienda":
        return <TiendaSection />;
      case "mas":
        return (
          <div className="w-full max-w-md space-y-6 animate-fade-in pt-4">
            {/* Profile header */}
            <div className="text-center space-y-3">
              <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-muted">
                <User className="w-10 h-10 text-muted-foreground" />
              </div>
              <div>
                <h2 className="text-xl font-heading font-semibold text-foreground">{alumno?.nombre}</h2>
                <p className="text-sm text-muted-foreground">{alumno?.email}</p>
              </div>
              <div className="flex items-center justify-center gap-2">
                <span className="text-xs px-3 py-1 rounded-full bg-primary/10 text-primary font-medium">
                  {t("dashboard.peloton")} {alumno?.grupo}
                </span>
              </div>
            </div>

            {/* Cuenta section */}
            <div className="space-y-3">
              <h3 className="text-sm font-heading font-semibold uppercase tracking-wider text-muted-foreground px-1">
                {t("more.account")}
              </h3>
              <div className="rounded-xl border border-border bg-card/80 backdrop-blur-sm overflow-hidden">
                <button
                  onClick={() => navigate("/alumno/pagos")}
                  className="w-full flex items-center gap-3 px-4 py-4 hover:bg-accent/50 transition-colors"
                >
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <CreditCard className="w-5 h-5 text-primary" />
                  </div>
                  <div className="flex-1 text-left">
                    <p className="font-medium text-foreground">{t("more.paymentsSubscription")}</p>
                    <p className="text-xs text-muted-foreground">{t("more.paymentsDesc")}</p>
                  </div>
                  <ChevronRight className="w-5 h-5 text-muted-foreground" />
                </button>
              </div>
            </div>



            {/* Datos de facturación (debajo de Pagos y suscripción) */}
            {alumno && (
              <BillingDataSelfSection
                alumno={alumno}
                onUpdate={(a) => setAlumno(a)}
                readOnly={readOnly}
              />
            )}


            {/* Mis datos personales (emergencia + obra social) */}
            {alumno && (
              <EmergencyMedicalSelfSection
                alumno={alumno}
                onUpdate={(a) => setAlumno(a)}
                readOnly={readOnly}
              />
            )}

            {/* Trámites */}
            <div id="apto-fisico" className="space-y-3">
              <h3 className="text-sm font-heading font-semibold uppercase tracking-wider text-muted-foreground px-1">
                Trámites
              </h3>
              {alumno && (
                <MedicalCertificateStudent
                  alumno={alumno}
                  onUpdate={(a) => setAlumno(a)}
                  readOnly={readOnly}
                />
              )}
            </div>

            {/* Logout */}
            <div className="pt-4 space-y-2">
              <SwitchPortalButton variant="outline" fullWidth />
              <Button
                variant="outline"
                className="w-full"
                onClick={handleLogout}
              >
                <LogOut className="w-4 h-4 mr-2" />
                {t("more.logout")}
              </Button>
            </div>
          </div>
        );
      default: // "hoy"
        return (
          <div className="w-full max-w-md space-y-5 animate-fade-in">
            {/* Access restriction banner */}
            {renderAccessBanner()}
            <StudentContinuityNotice />
            {/* Install banner */}
            {showInstallBanner && !window.matchMedia("(display-mode: standalone)").matches && (
              <div className="flex items-center gap-3 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-primary">
                <Download className="w-5 h-5 shrink-0" />
                <a href="/instalar" className="font-medium flex-1 hover:underline">
                  {t("dashboard.installApp")}
                </a>
                <button
                  onClick={() => {
                    setShowInstallBanner(false);
                    localStorage.setItem("hide_install_banner", "1");
                  }}
                  className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Greeting */}
            <div className="text-center space-y-1 pt-2">
              <h1 className="text-xl font-heading font-semibold text-foreground break-words">
                {getGreeting()}, <span className="gold-text-gradient">{firstName}</span>
              </h1>
              <p className="text-xs text-muted-foreground">
                {t("dashboard.peloton")} {alumno?.grupo} · <span className="capitalize">{todayFormatted}</span>
              </p>
            </div>

            {/* Weather */}
            <WeatherBar />

            {/* News carousel */}
            {alumno && (
              <HomeNewsCarousel
                alumnoId={alumno.id}
                subscriptionStatus={accessPerms?.status}
                subscriptionDaysLeft={accessPerms?.status === "pago_pendiente" ? 5 - new Date().getDate() : undefined}
                fechaFin={bestFechaFin}
              />
            )}

            {/* CTA: resultado pendiente de eventos tipo Record */}
            {alumno && <HomePendingResultBanner alumnoEmail={alumno.email} />}

            {/* Failed auto-renewal banner */}
            {alumno && <FailedRenewalBanner alumnoId={alumno.id} />}

            {/* Pending auto-renewal authorization banner */}
            {alumno && <PendingAutoRenewalBanner alumnoId={alumno.id} />}

            {/* Banner: completar datos de facturación */}
            {alumno && !alumno.documento && !localStorage.getItem(`hide_billing_banner_${alumno.id}`) && (
              <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm">
                <AlertTriangle className="w-5 h-5 shrink-0 text-amber-500 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-foreground">Completá tus datos de facturación</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Necesitamos tu DNI o CUIT para que las facturas salgan a tu nombre.
                  </p>
                  <button
                    onClick={() => navigate("/alumno/mas?section=datos-facturacion")}
                    className="text-xs font-medium text-amber-500 hover:underline mt-1"
                  >
                    Cargar ahora →
                  </button>
                </div>
                <button
                  onClick={() => {
                    localStorage.setItem(`hide_billing_banner_${alumno.id}`, "1");
                    setAlumno({ ...alumno });
                  }}
                  className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}


            {/* Payment status - show all pending */}
            {pendingPayments.map((pp) => (
              <PaymentStatusCard
                key={pp.id}
                estado={pp.estado}
                planName={pp.planName}
                precio={pp.precio}
                fechaPago={pp.fechaPago}
                medioPago={pp.medioPago}
              />
            ))}

            {/* Accesos del inicio: reutilizan destinos y permisos existentes. */}
            {alumno && (
              <section aria-label="Accesos rápidos" className="space-y-2.5">
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: "Entrenamientos", detail: "Clases y pelotones", Icon: Bike, tone: "bg-primary/10", enabled: true, action: () => document.getElementById("inicio-entrenamiento")?.scrollIntoView({ behavior: "auto", block: "start" }) },
                    { label: "Training Camps", detail: "Conocé los camps", Icon: Mountain, tone: "bg-sky-500/10", enabled: accessPerms?.canViewEvents === true, action: () => navigate("/alumno/eventos?categoria=camps") },
                    { label: "Carreras", detail: "GF · UCI", Icon: Trophy, tone: "bg-violet-500/10", enabled: accessPerms?.canViewEvents === true, action: () => navigate("/alumno/eventos?categoria=carreras") },
                  ].map(({ label, detail, Icon, tone, enabled, action }) => (
                    <button key={label} type="button" disabled={!enabled} onClick={action} className={`min-w-0 min-h-28 rounded-2xl border border-border/60 ${tone} p-2.5 text-left flex flex-col gap-1.5 hover:border-primary/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 disabled:cursor-not-allowed`}>
                      <Icon className="w-7 h-7 text-primary" aria-hidden="true" />
                      <span className="font-heading font-semibold text-xs leading-tight break-words">{label}</span>
                      <span className="text-[11px] leading-tight text-muted-foreground break-words">{detail}</span>
                      {!enabled && <span className="text-[10px] text-muted-foreground">Acceso restringido</span>}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" disabled={accessPerms?.canViewEvents !== true} onClick={() => navigate("/alumno/eventos?categoria=escuela")} className="flex items-center gap-2 min-h-12 rounded-xl bg-card border border-border p-3 text-left disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><Calendar className="w-5 h-5 shrink-0" aria-hidden="true" /><span className="text-xs font-medium">Eventos</span></button>
                  <button type="button" disabled={accessPerms?.canViewStore !== true} onClick={() => handleTabChange("tienda")} className="flex items-center gap-2 min-h-12 rounded-xl bg-card border border-border p-3 text-left disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><ShoppingCart className="w-5 h-5 shrink-0" aria-hidden="true" /><span className="text-xs font-medium">Tienda</span></button>
                </div>
                <button type="button" onClick={() => navigate("/alumno/pagos")} className="w-full flex items-center gap-3 min-h-14 rounded-xl border border-border bg-card px-3 py-2.5 text-left hover:border-primary/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                  <CreditCard className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="flex-1 min-w-0"><span className="block font-medium text-sm">Mi cuenta</span><span className="block text-xs text-muted-foreground">Suscripción, cuenta corriente y pagos</span></span>
                  <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </section>
            )}
            <div id="inicio-entrenamiento" className="scroll-mt-4 space-y-5">
            {/* Training detail view */}
            {entrenamiento ? (
              <>
                <TrainingDetailView
                  entrenamiento={entrenamiento}
                  alumnoName={firstName}
                  selectedDayIndex={selectedDay}
                  onDayChange={setSelectedDay}
                />

                {/* Actions */}
                <div className="space-y-2">
                  <Button
                    variant={realizado ? "success" : "gold"}
                    className="w-full"
                    disabled={realizado || markingDone || readOnly || !accessPerms?.canMarkTraining}
                    onClick={async () => {
                      if (!alumno || !entrenamiento) return;
                      setMarkingDone(true);
                      // Insert into both tables so progress tracking picks it up
                      const [res1, res2] = await Promise.all([
                        supabase.from("entrenamientos_realizados").insert({
                          alumno_id: alumno.id,
                          entrenamiento_id: entrenamiento.id,
                        }),
                        supabase.from("registro_sesiones").upsert({
                          alumno_id: alumno.id,
                          entrenamiento_id: entrenamiento.id,
                          estado: "realizada",
                        }, { onConflict: "alumno_id,entrenamiento_id" }),
                      ]);
                      setMarkingDone(false);
                      if (res1.error && res2.error) {
                        toast({ title: t("dashboard.errorTitle"), description: t("dashboard.errorDesc"), variant: "destructive" });
                        return;
                      }
                      setRealizado(true);
                      toast({ title: t("dashboard.successTitle"), description: t("dashboard.successDesc") });
                    }}
                  >
                    {realizado ? (
                      <><CheckCircle2 className="w-4 h-4" /> {t("dashboard.done")}</>
                    ) : markingDone ? (
                      t("dashboard.saving")
                    ) : (
                      t("dashboard.markDone")
                    )}
                  </Button>
                  <Button
                    variant="cyan"
                    className="w-full"
                    onClick={() => setSchedulesOpen(true)}
                  >
                    <Calendar className="w-4 h-4" />
                    Horarios de clases
                  </Button>
                  {entrenamiento.link_archivo && (
                    <a
                      href={entrenamiento.link_archivo}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 w-full rounded-md border border-border px-4 py-2.5 text-sm font-heading uppercase tracking-wider text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" />
                      {t("dashboard.viewAttachment")}
                    </a>
                  )}
                </div>

                {/* Training metrics */}
                {entrenamiento.resistencia + entrenamiento.tecnica + entrenamiento.intensidad > 0 && (
                  <div className="rounded-xl border border-border bg-card/80 backdrop-blur-sm p-5 space-y-4 shadow-lg shadow-black/20">
                    <MetricBar label={t("dashboard.resistance")} value={entrenamiento.resistencia ?? 0} />
                    <MetricBar label={t("dashboard.technique")} value={entrenamiento.tecnica ?? 0} />
                    <MetricBar label={t("dashboard.intensity")} value={entrenamiento.intensidad ?? 0} />
                  </div>
                )}

                {/* Feedback del entrenador + objetivos + destacados tienda */}
                {alumno && (
                  <HomeTrainingExtras
                    alumnoId={alumno.id}
                    onGoToTienda={() => handleTabChange("tienda")}
                  />
                )}
              </>

            ) : (
              <>
                {/* Day header + selector even when no training */}
                <TrainingDetailView
                  entrenamiento={{ id: "", fecha: (() => {
                    const now = new Date();
                    const dow = now.getDay();
                    const monday = new Date(now);
                    monday.setDate(now.getDate() - (dow === 0 ? 6 : dow - 1) + selectedDay);
                    return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
                  })(), grupo: alumno?.grupo || "G1", titulo: "", descripcion: "", tipo: null, visible: true, created_at: "", updated_at: "", intensidad: 0, resistencia: 0, tecnica: 0, link_archivo: null, origen_importacion_id: null } as Entrenamiento}
                  alumnoName={firstName}
                  selectedDayIndex={selectedDay}
                  onDayChange={setSelectedDay}
                />
                <div className="rounded-xl border border-border bg-card/80 backdrop-blur-sm p-8 text-center space-y-3 shadow-lg shadow-black/20">
                  <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-muted">
                    <Calendar className="w-6 h-6 text-muted-foreground" />
                  </div>
                  <p className="text-muted-foreground text-sm">
                    {t("dashboard.noTraining")}
                  </p>
                </div>
                <Button
                  variant="cyan"
                  className="w-full"
                  onClick={() => setSchedulesOpen(true)}
                >
                  <Calendar className="w-4 h-4" />
                  Horarios de clases
                </Button>
              </>
            )}
            </div>
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Impersonation banner */}
      <ImpersonationBanner />

      {/* Top bar */}
      <header className={`flex items-center justify-between px-5 pt-5 pb-2 ${isImpersonating ? "mt-12" : ""}`}>
        <img src={logo} alt="Ciclismo Reybaud" className="w-9 h-9" />
        <div className="flex items-center gap-2">
          {!isImpersonating && <LanguageSelector />}
          {activeTab === "hoy" && <FontSizeToggle />}
          <span className="text-xs text-muted-foreground font-heading max-w-[80px] truncate">{firstName}</span>
          {activeTab !== "mas" && !isImpersonating && (
            <Button variant="ghost" size="icon" onClick={handleLogout} className="text-muted-foreground">
              <LogOut className="w-4 h-4" />
            </Button>
          )}
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center px-4 pb-6">
        {renderContent()}
      </main>

      {/* Bottom navigation */}
      <BottomNav activeTab={activeTab} onTabChange={handleTabChange} />

      {/* Horarios de diciembre 2026, por sede */}
      <ClassSchedulesDialog open={schedulesOpen} onOpenChange={setSchedulesOpen} />
    </div>
  );
};

const MetricBar = ({ label, value }: { label: string; value: number }) => {
  const max = 5;
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs font-heading font-semibold text-muted-foreground w-24 shrink-0">{label}</span>
      <div className="flex gap-1 flex-1">
        {Array.from({ length: max }).map((_, i) => (
          <div
            key={i}
            className={`h-4 flex-1 rounded-sm transition-colors ${
              i < value
                ? "bg-gradient-to-b from-primary to-primary/70"
                : "bg-muted/60"
            }`}
          />
        ))}
      </div>
    </div>
  );
};

export default StudentDashboard;
