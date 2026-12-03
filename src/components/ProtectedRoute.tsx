import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { ShieldX, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import StudentPortalSuspended from "@/components/StudentPortalSuspended";

type AllowedRole = "admin" | "coach" | "alumno" | "deposito";

interface ProtectedRouteProps {
  allowedRoles: AllowedRole[];
  children: React.ReactNode;
  /** Where to redirect if not authenticated at all */
  loginPath?: string;
}

/**
 * Server-validated role guard. Checks real DB roles via has_role RPC.
 * Shows access-denied UI instead of silent redirects.
 */
const ProtectedRoute = ({
  allowedRoles,
  children,
  loginPath = "/",
}: ProtectedRouteProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [status, setStatus] = useState<"loading" | "allowed" | "denied" | "unauthenticated" | "suspended">("loading");
  const [userRoles, setUserRoles] = useState<string[]>([]);
  const [validatedPath, setValidatedPath] = useState<string | null>(null);
  const rolesKey = useMemo(() => allowedRoles.slice().sort().join("|"), [allowedRoles]);

  useEffect(() => {
    let cancelled = false;
    let checkedUserId: string | null = null;
    let requestNumber = 0;

    const checkRoles = async (userId: string, force = false) => {
      if (checkedUserId === userId && !force) return;
      if (checkedUserId !== userId) setStatus("loading");
      checkedUserId = userId;
      const request = ++requestNumber;
      if (allowedRoles.includes("alumno")) {
        const { data: blocked, error } = await supabase.rpc("student_portal_is_blocked");
        if (cancelled || request !== requestNumber) return;
        if (error || blocked === true) {
          setStatus(blocked === true ? "suspended" : "denied");
          return;
        }
      }
      const foundRoles: string[] = [];
      for (const role of (["admin", "coach", "deposito"] as const)) {
        const { data } = await supabase.rpc("has_role", {
          _user_id: userId,
          _role: role as any,
        });
        if (data) foundRoles.push(role);
      }

      const { data: alumnoId } = await supabase.rpc("current_alumno_id");
      if (alumnoId) foundRoles.push("alumno");

      if (cancelled || request !== requestNumber) return;
      setUserRoles(foundRoles);

      const hasAccess = allowedRoles.some((r) => foundRoles.includes(r));
      setValidatedPath(location.pathname);
      setStatus(hasAccess ? "allowed" : "denied");
    };

    // Listen for auth state changes (handles token refresh on app reopen)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (cancelled) return;
      if (!session) {
        requestNumber++;
        checkedUserId = null;
        setStatus("unauthenticated");
      } else {
        window.setTimeout(() => {
          if (!cancelled) void checkRoles(session.user.id, true);
        }, 0);
      }
    });

    // Also check current session immediately
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (cancelled) return;
      if (!session) {
        setStatus("unauthenticated");
      } else {
        checkRoles(session.user.id);
      }
    });

    const refreshAccess = () => {
      if (document.visibilityState === "hidden") return;
      void supabase.auth.getSession().then(({ data: { session } }) => {
        if (!cancelled && session) void checkRoles(session.user.id, true);
      });
    };
    const interval = window.setInterval(refreshAccess, 30_000);
    window.addEventListener("focus", refreshAccess);
    document.addEventListener("visibilitychange", refreshAccess);
    return () => {
      cancelled = true;
      subscription.unsubscribe();
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshAccess);
      document.removeEventListener("visibilitychange", refreshAccess);
    };
  }, [rolesKey, loginPath, location.pathname]);

  useEffect(() => {
    if (status === "unauthenticated") {
      const current = window.location.pathname + window.location.search;
      const sep = loginPath.includes("?") ? "&" : "?";
      const target = current && current !== "/" && !current.startsWith("/admin/login")
        ? `${loginPath}${sep}returnTo=${encodeURIComponent(current)}`
        : loginPath;
      navigate(target, { replace: true });
    }
  }, [status, loginPath, navigate]);


  if (status === "loading" || status === "unauthenticated" || (status === "allowed" && validatedPath !== location.pathname)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground text-sm">Cargando...</div>
      </div>
    );
  }

  if (status === "suspended") return <StudentPortalSuspended />;

  if (status === "denied") {
    // Determine best portal for the user
    const suggestedPortal = userRoles.includes("admin")
      ? { label: "Panel Admin", path: "/admin" }
      : userRoles.includes("coach")
        ? { label: "Panel Coach", path: "/coach" }
        : userRoles.includes("alumno")
          ? { label: "Dashboard Alumno", path: "/alumno" }
          : null;

    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <div className="max-w-md w-full text-center space-y-6 animate-fade-in">
          <div className="mx-auto w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center">
            <ShieldX className="w-8 h-8 text-destructive" />
          </div>
          <h1 className="text-2xl font-heading font-bold text-foreground">
            Acceso no permitido
          </h1>
          <p className="text-muted-foreground text-sm">
            Tu cuenta no tiene permisos para ingresar a esta sección.
          </p>
          <div className="flex flex-col gap-3">
            {suggestedPortal && (
              <Button
                variant="gold"
                onClick={() => navigate(suggestedPortal.path, { replace: true })}
                className="w-full"
              >
                Ir a {suggestedPortal.label}
              </Button>
            )}
            <Button
              variant="outline"
              onClick={async () => {
                await supabase.auth.signOut();
                navigate("/", { replace: true });
              }}
              className="w-full"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Cerrar sesión e ir al inicio
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default ProtectedRoute;
