import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Settings2, Clock, AlertTriangle, CheckCircle2, Globe } from "lucide-react";
import { cn } from "@/lib/utils";
import { ManualInvoiceButton } from "./ManualInvoiceButton";
import { TrayPendientes } from "./TrayPendientes";
import { TrayProblemas } from "./TrayProblemas";
import { TrayHistorial } from "./TrayHistorial";
import { FiscalComprobantesLab } from "./FiscalComprobantesLab";
import { useBillingCounts } from "./useBillingCounts";
import { BillingPeriodSelect } from "./BillingPeriodSelect";
import { readBillingPeriod, writeBillingPeriod } from "@/lib/billingPeriod";
import { listenForBillingReturn, readBillingNavigation, updateBillingNavigation } from "@/lib/billingTrayNavigation";

interface Emisor {
  id: string;
  nombre_fiscal: string;
  cuit: string;
  punto_venta: number;
  activo: boolean;
  tiene_credenciales?: boolean;
  limite_anual_ars?: number | null;
}

function Indicator({
  label, value, loading, icon: Icon, tone,
}: { label: string; value: number; loading?: boolean; icon: any; tone: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 flex-1 min-w-[150px]">
      <span className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0", tone)}>
        <Icon className="w-4 h-4" />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground truncate">{label}</p>
        <p className="text-lg font-bold tabular-nums leading-tight">
          {loading ? "…" : new Intl.NumberFormat("es-AR").format(value)}
        </p>
      </div>
    </div>
  );
}

export default function AdminBilling() {
  const [params, setParams] = useSearchParams();
  const { tab } = readBillingNavigation(params);
  const [emisores, setEmisores] = useState<Emisor[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const period = readBillingPeriod(params);
  const counts = useBillingCounts(refreshKey, period);

  useEffect(() => {
    let active = true;
    // This read is independent of queue preparation or emission.
    void supabase.from("emisores_fiscales")
      .select("id, nombre_fiscal, cuit, punto_venta, activo, tiene_credenciales, limite_anual_ars")
      .order("created_at", { ascending: true })
      .then(({ data }) => { if (active) setEmisores((data as any[]) || []); });
    return () => { active = false; };
  }, [refreshKey]);

  useEffect(() => listenForBillingReturn(() => setRefreshKey((key) => key + 1)), []);

  const onChanged = () => setRefreshKey((k) => k + 1);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-xl font-heading font-bold text-foreground">Facturación</h1>
          <p className="text-sm text-muted-foreground">Qué cobramos, qué falta facturar y qué necesita atención.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/admin/configuracion?tab=finanzas"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <Settings2 className="w-3.5 h-3.5" /> Configuración fiscal
          </Link>
          <ManualInvoiceButton emisores={emisores} onCreated={onChanged} />
        </div>
      </div>

      <BillingPeriodSelect period={period} onChange={(next) => setParams((current) => writeBillingPeriod(current, next), { replace: true })} />

      <div className="flex flex-wrap gap-2">
        <Indicator label="Pendientes de facturar" value={counts.pendientes} loading={counts.loading} icon={Clock} tone="bg-orange-500/10 text-orange-500" />
        <Indicator label="Control moneda extranjera" value={counts.monedaExtranjera} loading={counts.loading} icon={Globe} tone="bg-yellow-500/10 text-yellow-600" />
        <Indicator label="Con problemas" value={counts.problemas} loading={counts.loading} icon={AlertTriangle} tone="bg-red-500/10 text-red-500" />
        <Indicator label="Emitidas del período" value={counts.emitidasPeriodo} loading={counts.loading} icon={CheckCircle2} tone="bg-emerald-500/10 text-emerald-500" />
      </div>

      <Tabs navigation={{ buildParams: (current, value) => updateBillingNavigation(current, "tab", value) }} value={tab} onValueChange={(v) => setParams((current) => updateBillingNavigation(current, "tab", v), { replace: true })} className="space-y-4">
        <TabsList className="bg-secondary flex-wrap h-auto">
          <TabsTrigger value="pendientes">Pendientes</TabsTrigger>
          <TabsTrigger value="problemas">Problemas</TabsTrigger>
          <TabsTrigger value="historial">Historial</TabsTrigger>
          <TabsTrigger value="fiscal-beta">Fiscal beta</TabsTrigger>
        </TabsList>

        <TabsContent value="pendientes" className="mt-0">
          {tab === "pendientes" && <TrayPendientes onChanged={onChanged} refreshKey={refreshKey} period={period} />}
        </TabsContent>
        <TabsContent value="problemas" className="mt-0">
          {tab === "problemas" && <TrayProblemas emisores={emisores} onChanged={onChanged} period={period} />}
        </TabsContent>
        <TabsContent value="historial" className="mt-0">
          {tab === "historial" && <TrayHistorial emisores={emisores} period={period} />}
        </TabsContent>
        <TabsContent value="fiscal-beta" className="mt-0">
          {tab === "fiscal-beta" && <FiscalComprobantesLab />}
        </TabsContent>
      </Tabs>
    </div>
  );
}
