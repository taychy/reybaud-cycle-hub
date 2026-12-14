import { useEffect, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  BILLING_PERIOD_MAX_DAYS, currentMonth, customPeriod, monthPeriod, previousMonth,
  type BillingPeriod, type BillingPeriodMode,
} from "@/lib/billingPeriod";

const MONTH_NAMES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const FIRST_YEAR = 2024;

/** Período global de Facturación. Solo aplica un período válido; uno inválido muestra el motivo y conserva el anterior. */
export function BillingPeriodSelect({ period, onChange }: { period: BillingPeriod; onChange: (p: BillingPeriod) => void }) {
  const [mode, setMode] = useState<BillingPeriodMode>(period.mode);
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);
  const [error, setError] = useState("");
  useEffect(() => { setMode(period.mode); setFrom(period.from); setTo(period.to); setError(""); }, [period.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const [year, month] = period.from.split("-");
  const thisYear = Number(currentMonth().slice(0, 4));
  const years = Array.from({ length: thisYear - FIRST_YEAR + 1 }, (_, i) => String(thisYear - i));
  if (!years.includes(year)) years.push(year);

  const pickMode = (next: BillingPeriodMode) => {
    setMode(next); setError("");
    if (next === "actual") onChange(monthPeriod(currentMonth(), "actual")!);
    if (next === "anterior") onChange(monthPeriod(previousMonth(), "anterior")!);
    if (next === "mes") onChange(monthPeriod(period.from.slice(0, 7))!);
    if (next === "rango") applyRange(period.from, period.to);
  };
  const applyRange = (a: string, b: string) => {
    setFrom(a); setTo(b);
    const result = customPeriod(a, b);
    if ("error" in result) { setError(result.error); return; }
    setError(""); onChange(result.period);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-full sm:w-52">
          <Label htmlFor="billing-period" className="text-xs text-muted-foreground">Período</Label>
          <Select value={mode} onValueChange={(v) => pickMode(v as BillingPeriodMode)}>
            <SelectTrigger id="billing-period" aria-label="Período de facturación"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="actual">Mes actual</SelectItem>
              <SelectItem value="anterior">Mes anterior</SelectItem>
              <SelectItem value="mes">Elegir mes y año</SelectItem>
              <SelectItem value="rango">Personalizado</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {mode === "mes" && <>
          <div className="w-[calc(50%-0.25rem)] sm:w-40">
            <Label className="text-xs text-muted-foreground">Mes</Label>
            <Select value={month} onValueChange={(m) => onChange(monthPeriod(`${year}-${m}`)!)}>
              <SelectTrigger aria-label="Mes"><SelectValue /></SelectTrigger>
              <SelectContent>{MONTH_NAMES.map((name, i) => <SelectItem key={name} value={String(i + 1).padStart(2, "0")}>{name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="w-[calc(50%-0.25rem)] sm:w-28">
            <Label className="text-xs text-muted-foreground">Año</Label>
            <Select value={year} onValueChange={(y) => onChange(monthPeriod(`${y}-${month}`)!)}>
              <SelectTrigger aria-label="Año"><SelectValue /></SelectTrigger>
              <SelectContent>{years.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </>}
        {mode === "rango" && <>
          <div className="w-[calc(50%-0.25rem)] sm:w-44">
            <Label htmlFor="billing-from" className="text-xs text-muted-foreground">Desde</Label>
            <Input id="billing-from" type="date" value={from} max={to || undefined} aria-invalid={!!error} aria-describedby={error ? "billing-period-error" : undefined}
              onChange={(e) => applyRange(e.target.value, to)} />
          </div>
          <div className="w-[calc(50%-0.25rem)] sm:w-44">
            <Label htmlFor="billing-to" className="text-xs text-muted-foreground">Hasta</Label>
            <Input id="billing-to" type="date" value={to} min={from || undefined} aria-invalid={!!error} aria-describedby={error ? "billing-period-error" : undefined}
              onChange={(e) => applyRange(from, e.target.value)} />
          </div>
        </>}
      </div>
      {error
        ? <p id="billing-period-error" role="alert" className="text-xs text-destructive">{error} Se sigue mostrando {period.label}.</p>
        : <p className="text-xs text-muted-foreground">Mostrando {period.label}{mode === "rango" ? ` · hasta ${BILLING_PERIOD_MAX_DAYS} días` : ""}. Días de Argentina.</p>}
    </div>
  );
}
