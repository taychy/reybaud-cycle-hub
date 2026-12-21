import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Home, Trophy, ShoppingCart, TrendingUp, MoreHorizontal } from "lucide-react";

type Tab = "hoy" | "eventos" | "tienda" | "progreso" | "mas";

interface BottomNavProps {
  activeTab?: Tab;
  onTabChange?: (tab: Tab) => void;
  blockedTabs?: Tab[];
}

const NavItem = ({ icon, label, active, onClick, to, blocked }: { icon: React.ReactNode; label: string; active?: boolean; onClick?: () => void; to: string; blocked?: boolean }) => {
  const className = `flex flex-col items-center gap-0.5 px-3 py-1 transition-colors ${active ? "text-primary" : "text-muted-foreground"}`;
  const content = <>{icon}<span className="text-[10px] font-heading font-medium">{label}</span></>;
  if (blocked) return <button type="button" onClick={onClick} className={className}>{content}</button>;
  return <Link to={to} className={className} aria-current={active ? "page" : undefined} onClick={(e) => {
    if (onClick && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onClick();
    }
  }}>{content}</Link>;
};

const tabToPath: Record<Tab, string> = {
  hoy: "/alumno",
  eventos: "/alumno/eventos",
  tienda: "/alumno/tienda",
  progreso: "/alumno/progreso",
  mas: "/alumno/mas",
};

const pathToTab = (pathname: string): Tab => {
  if (pathname.startsWith("/alumno/eventos")) return "eventos";
  if (pathname.startsWith("/alumno/tienda")) return "tienda";
  if (pathname.startsWith("/alumno/progreso")) return "progreso";
  if (pathname.startsWith("/alumno/mas")) return "mas";
  return "hoy";
};

const BottomNav = ({ activeTab, onTabChange, blockedTabs = [] }: BottomNavProps) => {
  const location = useLocation();
  const { t } = useTranslation();

  // Active tab is derived from URL when no explicit prop is provided.
  const currentTab: Tab = activeTab ?? pathToTab(location.pathname);

  return (
    <nav className="sticky bottom-0 border-t border-border bg-card/95 backdrop-blur-md z-30">
      <div className="max-w-md mx-auto flex items-center justify-around py-2 relative">
        <NavItem
          icon={<Home className="w-5 h-5" />}
          label={t("nav.home")}
          active={currentTab === "hoy"}
          to={tabToPath.hoy}
          blocked={blockedTabs.includes("hoy")}
          onClick={onTabChange ? () => onTabChange("hoy") : undefined}
        />
        <NavItem
          icon={<Trophy className="w-5 h-5" />}
          label={t("nav.events")}
          active={currentTab === "eventos"}
          to={tabToPath.eventos}
          blocked={blockedTabs.includes("eventos")}
          onClick={onTabChange ? () => onTabChange("eventos") : undefined}
        />
        <NavItem
          icon={<ShoppingCart className="w-5 h-5" />}
          label={t("nav.store", "Tienda")}
          active={currentTab === "tienda"}
          to={tabToPath.tienda}
          blocked={blockedTabs.includes("tienda")}
          onClick={onTabChange ? () => onTabChange("tienda") : undefined}
        />
        <NavItem
          icon={<TrendingUp className="w-5 h-5" />}
          label={t("nav.progress")}
          active={currentTab === "progreso"}
          to={tabToPath.progreso}
          blocked={blockedTabs.includes("progreso")}
          onClick={onTabChange ? () => onTabChange("progreso") : undefined}
        />
        <NavItem
          icon={<MoreHorizontal className="w-5 h-5" />}
          label={t("nav.more")}
          active={currentTab === "mas"}
          to={tabToPath.mas}
          blocked={blockedTabs.includes("mas")}
          onClick={onTabChange ? () => onTabChange("mas") : undefined}
        />
      </div>
    </nav>
  );
};

export default BottomNav;
