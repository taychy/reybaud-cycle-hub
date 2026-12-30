import { Outlet, useLocation, useNavigate, NavLink } from "react-router-dom";
import { Package, History, LogOut, TriangleAlert, RefreshCw, ShoppingBag, Truck, Camera, ClipboardList, Ellipsis, ListChecks, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import SwitchPortalButton from "@/components/SwitchPortalButton";

const DepositoLayout = () => {
  const navigate = useNavigate();

  const { pathname } = useLocation();
  const navItems = [
    { to: "/deposito/alertas", icon: TriangleAlert, label: "Alertas" },
    { to: "/deposito/ventas", icon: ShoppingBag, label: "Ventas" },
    { to: "/deposito/entregas", icon: Truck, label: "Entregas" },
    { to: "/deposito/camioneta", icon: Truck, label: "Camioneta" },
    { to: "/deposito/externos", icon: Camera, label: "Externos", more: "Externos" },
    { to: "/deposito/pedidos-proveedor", icon: Package, label: "Prov.", more: "Proveedores" },
    { to: "/deposito/cambios", icon: RefreshCw, label: "Cambios" },
    { to: "/deposito/movimientos", icon: History, label: "Movim.", more: "Movimientos" },
    { to: "/deposito/conteos", icon: ClipboardList, label: "Conteos", more: "Conteos" },
    { to: "/deposito/stock", icon: Package, label: "Stock", more: "Stock" },
  ];
  const moreItems = navItems.filter(item => item.more);
  const inMore = moreItems.some(({ to }) => pathname === to || pathname.startsWith(to + "/"));
  const mobileLink = "flex flex-col items-center justify-center min-h-[62px] gap-1 tracking-tight text-[clamp(10px,2.9vw,12px)] transition-colors";

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/admin/login?returnTo=/deposito", { replace: true });
  };

  return (
    <div className="min-h-screen bg-background md:flex">
      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-3 py-2 border-b border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/70">
        <div className="flex items-center gap-2">
          <Package className="w-5 h-5 text-primary" />
          <span className="font-heading font-bold uppercase tracking-wider text-sm">Depósito</span>
        </div>
        <div className="flex items-center gap-1">
          <SwitchPortalButton variant="ghost" size="sm" className="h-8 px-2 text-muted-foreground" />
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={handleLogout} aria-label="Cerrar sesión">
            <LogOut className="w-4 h-4" />
          </Button>
        </div>
      </header>

      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-56 border-r border-border bg-card flex-col md:sticky md:top-0 md:h-screen">
        <div className="p-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-primary" />
            <span className="font-heading font-bold uppercase tracking-wider text-sm">Depósito</span>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto p-2 space-y-1">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors ${
                  isActive
                    ? "bg-primary/10 text-primary font-medium"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                }`
              }
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="p-2 border-t border-border space-y-1">
          <SwitchPortalButton fullWidth />
          <Button variant="ghost" size="sm" className="w-full justify-start text-muted-foreground" onClick={handleLogout}>
            <LogOut className="w-4 h-4 mr-2" />
            Cerrar sesión
          </Button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 min-w-0 p-3 md:p-6 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-6 overflow-y-auto">
        <Outlet />
      </main>

      {/* Mobile bottom nav */}
      <nav
        aria-label="Navegación de Depósito"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/70"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="grid grid-cols-[1fr_1fr_1.15fr_1.32fr_1.15fr_0.88fr]">
          {navItems.filter(item => !item.more).map(item => {
            const Icon = item.to === "/deposito/entregas" ? ListChecks : item.icon;
            return (
              <NavLink key={item.to} to={item.to}
                className={({ isActive }) => `${mobileLink} ${isActive ? "text-primary font-semibold" : "text-foreground/75"}`}>
                <Icon className="size-[22px]" aria-hidden />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
          <Sheet key={pathname}>
            <SheetTrigger type="button" className={`${mobileLink} data-[state=open]:text-primary ${inMore ? "text-primary font-semibold" : "text-foreground/75"}`}>
              <Ellipsis className="size-[22px]" aria-hidden />
              <span>Más</span>
            </SheetTrigger>
            <SheetContent side="bottom" className="rounded-t-2xl max-h-[90dvh] overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <SheetHeader className="text-left mb-3">
                <SheetTitle>Más opciones</SheetTitle>
                <SheetDescription className="sr-only">Otras secciones de Depósito</SheetDescription>
              </SheetHeader>
              {moreItems.map(item => (
                <SheetClose key={item.to} asChild>
                  <NavLink to={item.to} className={({ isActive }) =>
                    `flex items-center gap-3 py-3.5 px-2 border-t border-border ${isActive ? "text-primary font-semibold" : ""}`}>
                    <item.icon className="size-5 text-primary" aria-hidden />
                    {item.more}
                    <ChevronRight className="size-4 ml-auto text-muted-foreground" aria-hidden />
                  </NavLink>
                </SheetClose>
              ))}
            </SheetContent>
          </Sheet>
        </div>
      </nav>
    </div>
  );
};

export default DepositoLayout;
