import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { businessToday } from "@/lib/businessTime";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Issue = { key: string; kind: string; student: string; plan: string; detail: string };
type Plan = { nombre: string; categoria: string | null; frecuencia: string | null; renovacion_auto_permitida: boolean | null; es_programa_cerrado: boolean | null; precio: number | null; moneda: string | null };
type Sub = {
  id: string; alumno_id: string; plan_id: string; estado: string; fecha_inicio: string | null; fecha_fin: string | null;
  cancelada_at: string | null; cancelada_motivo: string | null; mp_status: string | null; origen_registro: string | null;
  precio_final: number | null; planes: Plan | Plan[] | null;
};
const PAGE = 500;
const planOf = (s: Sub) => Array.isArray(s.planes) ? s.planes[0] || null : s.planes;
const renewable = (p: Plan | null) => !!p && p.renovacion_auto_permitida !== false && p.frecuencia !== "unico" &&
  p.es_programa_cerrado !== true && p.categoria !== "pausa" && p.categoria !== "asesoria";
const paid = (s: Sub) => s.mp_status === "approved" || s.origen_registro === "automatico" || s.origen_registro === "cargado_admin";
const start = (m: string) => m + "-01";
const next = (m: string) => { const [y, n] = m.split("-").map(Number); return new Date(Date.UTC(y, n, 1)).toISOString().slice(0, 7); };
const prev = (m: string) => { const [y, n] = m.split("-").map(Number); return new Date(Date.UTC(y, n - 2, 1)).toISOString().slice(0, 7); };
const end = (m: string) => { const [y, n] = m.split("-").map(Number); return new Date(Date.UTC(y, n, 0)).toISOString().slice(0, 10); };
const label = (m: string) => new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(m + "-01T00:00:00Z"));
async function readSubs(): Promise<Sub[]> {
  const out: Sub[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase.from("suscripciones")
      .select("id, alumno_id, plan_id, estado, fecha_inicio, fecha_fin, cancelada_at, cancelada_motivo, mp_status, origen_registro, precio_final, planes(nombre, categoria, frecuencia, renovacion_auto_permitida, es_programa_cerrado, precio, moneda)")
      .order("fecha_inicio", { ascending: false }).order("id", { ascending: true }).range(offset, offset + PAGE - 1);
    if (error) throw error;
    const page = (data || []) as unknown as Sub[];
    out.push(...page);
    if (page.length < PAGE) return out;
  }
}

export default function MonthlyBillingControl() {
  const currentMonth = businessToday().slice(0, 7);
  const months = useMemo(() => {
    const [y, m] = currentMonth.split("-").map(Number);
    return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
  }, [currentMonth]);
  const [month, setMonth] = useState(currentMonth);
  const [refresh, setRefresh] = useState(0);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [checked, setChecked] = useState(0);
  const [periodSubs, setPeriodSubs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    const load = async () => {
      setLoading(true); setError(null);
      try {
        const first = start(month), nextFirst = next(month), last = end(month), priorFirst = start(prev(month));
        const { data: people, error: peopleError } = await supabase.from("alumnos")
          .select("id, nombre, apellido, es_staff").eq("estado", "activo");
        if (peopleError) throw peopleError;
        const students = people || [];
        const ids = students.map((s: any) => s.id as string);
        const [subs, bajasResult, ledgerResult] = await Promise.all([
          readSubs(),
          ids.length ? supabase.from("bajas_solicitudes").select("alumno_id").in("alumno_id", ids).eq("estado", "solicitada") : Promise.resolve({ data: [], error: null }),
          supabase.from("vw_cuenta_corriente_movimientos" as any).select("fuente_id, tipo")
            .eq("fuente_tabla", "suscripciones").eq("tipo", "cargo_suscripcion").gte("fecha", first).lt("fecha", nextFirst),
        ]);
        if (bajasResult.error) throw bajasResult.error;
        if (ledgerResult.error) throw ledgerResult.error;
        const bajas = new Set((bajasResult.data || []).map((r: any) => r.alumno_id));
        const ledger = (ledgerResult.data || []) as any[];
        const activeSubs = subs.filter((s) => s.fecha_inicio && s.fecha_inicio <= last && (!s.fecha_fin || s.fecha_fin >= first) &&
          s.estado !== "cancelada" && !s.cancelada_at && renewable(planOf(s)));
        const found: Issue[] = [];
        const checkedIds = new Set<string>();

        for (const student of students as any[]) {
          if (student.es_staff || bajas.has(student.id)) continue;
          const own = subs.filter((s) => s.alumno_id === student.id && s.fecha_inicio && s.fecha_inicio <= last);
          const paused = own.some((s) => planOf(s)?.categoria === "pausa" && s.estado === "activa" &&
            s.fecha_inicio <= last && (!s.fecha_fin || s.fecha_fin >= first) && !s.cancelada_at);
          if (paused) continue;
          checkedIds.add(student.id);
          const name = [student.nombre, student.apellido].filter(Boolean).join(" ") || "Sin nombre";
          const current = activeSubs.filter((s) => s.alumno_id === student.id);

          if (current.length) {
            const groups = new Map<string, Sub[]>();
            current.forEach((s) => groups.set(s.plan_id, [...(groups.get(s.plan_id) || []), s]));
            for (const [planId, samePlan] of groups) {
              const plan = planOf(samePlan[0]);
              if (samePlan.length > 1) found.push({ key: "dup-sub-" + student.id + planId, kind: "Posible duplicado", student: name, plan: plan?.nombre || "Plan", detail: "Hay más de una suscripción del mismo plan en el período." });
              for (const sub of samePlan) {
                const amount = Number(sub.precio_final ?? plan?.precio ?? 0);
                if (amount <= 0) continue;
                const count = ledger.filter((x) => x.fuente_id === sub.id).length;
                if (count === 0) found.push({ key: "ledger-" + sub.id, kind: "Falta cargo en cuenta corriente", student: name, plan: plan?.nombre || "Plan", detail: "La suscripción existe, pero no aparece su cargo en la cuenta corriente." });
                if (count > 1) found.push({ key: "dup-ledger-" + sub.id, kind: "Posible duplicado", student: name, plan: plan?.nombre || "Plan", detail: "El cargo de esta suscripción aparece más de una vez." });
              }
            }
            continue;
          }

          const canceledThisMonth = own.find((s) => renewable(planOf(s)) && s.fecha_inicio! >= first && s.fecha_inicio! < nextFirst &&
            (s.estado === "cancelada" || !!s.cancelada_at));
          if (canceledThisMonth) {
            found.push({ key: "cancel-" + canceledThisMonth.id, kind: "Renovación cancelada", student: name, plan: planOf(canceledThisMonth)?.nombre || "Plan", detail: canceledThisMonth.cancelada_motivo || "Confirmar si la cancelación correspondía." });
            continue;
          }

          const latestAny = own[0];
          if (!latestAny) {
            found.push({ key: "no-plan-" + student.id, kind: "Sin plan mensual", student: name, plan: "Sin plan registrado", detail: "La ficha está activa y no tiene historial de un plan mensual renovable. Confirmar si está exenta o si falta cargar su plan." });
            continue;
          }
          if (latestAny.estado === "cancelada" || latestAny.cancelada_at) {
            if (renewable(planOf(latestAny))) {
              found.push({ key: "old-cancel-" + latestAny.id, kind: "Plan cancelado", student: name, plan: planOf(latestAny)?.nombre || "Plan", detail: latestAny.cancelada_motivo || "El último plan mensual figura cancelado; confirmar si el alumno continúa activo." });
            }
            continue;
          }
          if (!renewable(planOf(latestAny))) continue;
          const latest = latestAny;
          const hadPaidPriorMonth = !!latest.fecha_fin && latest.fecha_fin >= priorFirst && latest.fecha_fin < first && paid(latest);
          const lastPeriod = latest.fecha_inicio + " al " + (latest.fecha_fin || "sin fecha de fin");
          found.push({
            key: "missing-" + student.id, kind: "Falta suscripción", student: name, plan: planOf(latest)?.nombre || "Plan",
            detail: hadPaidPriorMonth
              ? "El período anterior estaba pagado y terminó el " + latest.fecha_fin + "; falta la renovación."
              : "No hay suscripción vigente. Último período registrado: " + lastPeriod + (paid(latest) ? " (pagado)." : " (pago no confirmado)."),
          });
        }
        if (!stopped) { setIssues(found); setChecked(checkedIds.size); setPeriodSubs(activeSubs.filter((sub) => checkedIds.has(sub.alumno_id)).length); }
      } catch (e) {
        if (!stopped) setError(e instanceof Error ? e.message : "No se pudo cargar la revisión.");
      } finally { if (!stopped) setLoading(false); }
    };
    void load();
    return () => { stopped = true; };
  }, [month, refresh]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-heading font-bold text-foreground">Control mensual de cobros</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Compara alumnos activos, suscripciones renovables y cargos de cuenta corriente. Es de solo lectura: no genera deudas ni modifica pagos.</p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={month} onValueChange={setMonth}>
            <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
            <SelectContent>{months.map((m) => <SelectItem key={m} value={m}>{label(m)}</SelectItem>)}</SelectContent>
          </Select>
          <Button variant="outline" size="icon" aria-label="Actualizar control mensual" onClick={() => setRefresh((n) => n + 1)} disabled={loading}>
            <RefreshCw className={"h-4 w-4 " + (loading ? "animate-spin" : "")} />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Alumnos activos revisados</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{loading ? "…" : checked}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Suscripciones del período</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{loading ? "…" : periodSubs}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Casos para revisar</CardTitle></CardHeader><CardContent><p className={"text-2xl font-bold " + (issues.length ? "text-amber-500" : "text-emerald-500")}>{loading ? "…" : issues.length}</p></CardContent></Card>
      </div>

      {error && <Card className="border-destructive/40"><CardContent className="flex items-center gap-2 p-4 text-sm text-destructive"><AlertTriangle className="h-4 w-4" />No se pudo completar el control: {error}</CardContent></Card>}
      <Card>
        <CardHeader><CardTitle className="flex flex-wrap items-center gap-2 text-base"><AlertTriangle className="h-4 w-4 text-amber-500" />Diferencias de {label(month)} {!loading && <Badge variant="outline">{issues.length} caso(s)</Badge>}</CardTitle></CardHeader>
        <CardContent className="p-0">
          {loading ? <p className="p-4 text-sm text-muted-foreground">Revisando alumnos, períodos y cargos…</p> : error ? null : issues.length === 0
            ? <div className="flex items-center gap-2 p-5 text-sm text-emerald-500"><CheckCircle2 className="h-4 w-4" />No se encontraron diferencias para este período.</div>
            : <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Situación</TableHead><TableHead>Alumno</TableHead><TableHead>Plan</TableHead><TableHead>Detalle</TableHead></TableRow></TableHeader>
              <TableBody>{issues.map((i) => <TableRow key={i.key}><TableCell className="whitespace-nowrap"><Badge variant={i.kind.includes("cargo") || i.kind.includes("duplicado") ? "destructive" : "outline"}>{i.kind}</Badge></TableCell><TableCell className="min-w-[180px] font-medium">{i.student}</TableCell><TableCell className="min-w-[160px]">{i.plan}</TableCell><TableCell className="min-w-[300px] text-sm text-muted-foreground">{i.detail}</TableCell></TableRow>)}</TableBody></Table></div>}
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">Se actualiza al abrir esta pestaña o presionar Actualizar. Los casos requieren revisión administrativa; esta pantalla no acredita ni cancela suscripciones.</p>
    </div>
  );
}
