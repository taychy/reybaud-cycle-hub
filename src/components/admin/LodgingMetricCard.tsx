import type { ReactNode } from "react";

/** Compact metric tile shared by the classic lodging manager and the shared-pool rooming panel. */
const MetricCard = ({
  label,
  value,
  color,
  icon,
}: {
  label: string;
  value: number | string;
  color?: string;
  icon?: ReactNode;
}) => (
  <div className="rounded-lg border border-border bg-card p-2.5 text-center">
    <div className={`flex items-center justify-center gap-1 ${color || "text-foreground"}`}>
      {icon}
      <span className="text-lg font-bold font-heading">{value}</span>
    </div>
    <div className="text-[10px] text-muted-foreground uppercase tracking-wide">{label}</div>
  </div>
);

export default MetricCard;
