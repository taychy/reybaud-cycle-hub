// Ingresos: seguimiento de evaluatorias por origen. Solo lectura, solo administración y bajo demanda.
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { todayAR } from "@/lib/scheduledTariff";
import {
  ESTADOS, ESTADO_LABEL, IG_CANALES, IG_CANAL_LABEL, ORIGENES, ORIGEN_LABEL, VINCULO_LABEL, asIgCanal, canalOf, estadoGrupo, isMissingRpc, origenOf, summarize, summarizeInstagram,
  type IgCanal, type IngresosReport, type Origen,
} from "@/lib/turneraIngresos";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dmy = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const PAGE = 500;
type Row = { origen: Origen; canal?: IgCanal | null; estado_operativo: string | null };
type Loaded = { report: IngresosReport | null; rows: Row[] };

async function load(desde: string, hasta: string): Promise<Loaded> {
  const rpc = await supabase.rpc("admin_turnera_ingresos_report" as any, { p_desde: desde, p_hasta: hasta } as any);
  if (!rpc.error) {
    const report = rpc.data as unknown as IngresosReport;
    return { report, rows: report.evaluatorias };
  }
  if (!isMissingRpc(rpc.error)) throw rpc.error;
  // Cruce todavía no habilitado: resumen de reservas con los permisos actuales y campos mínimos, leyendo todas las páginas.
  const servs = await supabase.from("servicios_turnera").select("id").or("tipo_actividad.eq.evaluatoria,slug.eq.clase-evaluatoria");
  if (servs.error) throw servs.error;
  const ids = (servs.data ?? []).map((s) => s.id);
  const rows: Row[] = [];
  for (let from = 0; ids.length; from += PAGE) {
    const { data, error } = await supabase.from("reservas_turnera").select("id, estado_operativo, origen_link")
      .in("servicio_id", ids).gte("fecha", desde).lte("fecha", hasta).order("id").range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []).map((r) => ({ origen: origenOf(r.origen_link), canal: canalOf(r.origen_link), estado_operativo: r.estado_operativo })));
    if ((data ?? []).length === 0) break;
  }
  return { report: null, rows };
}

export default function TurneraIngresosTab() {
  const [params, setParams] = useSearchParams();
  const desde = params.get("ing_desde") ?? "", hasta = params.get("ing_hasta") ?? "";
  const today = todayAR();
  const [draft, setDraft] = useState({ desde: desde || `${today.slice(0, 8)}01`, hasta: hasta || today });
  const valid = ISO.test(desde) && ISO.test(hasta) && desde <= hasta;
  const draftValid = ISO.test(draft.desde) && ISO.test(draft.hasta) && draft.desde <= draft.hasta;
  const q = useQuery({ queryKey: ["turnera-ingresos", desde, hasta], queryFn: () => load(desde, hasta), enabled: valid, staleTime: 0, retry: false });
  const consultar = () => {
    if (draft.desde === desde && draft.hasta === hasta) { q.refetch(); return; }
    setParams((prev) => { const n = new URLSearchParams(prev); n.set("ing_desde", draft.desde); n.set("ing_hasta", draft.hasta); return n; });
  };
  const resumen = q.data ? summarize(q.data.rows) : null;
  const instagram = q.data ? summarizeInstagram(q.data.rows) : null;
  const report = q.data?.report ?? null;
  const count = <T,>(xs: T[], f: (x: T) => boolean) => xs.filter(f).length;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Evaluatorias por origen y estado, según la fecha de la clase (Argentina). Es una lectura de seguimiento: no modifica reservas ni atribuye ventas. Las filas de Instagram son parte de Encuesta de ingreso y no se suman aparte; las reservas anteriores a esta etiqueta quedan solo en Encuesta.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div><Label htmlFor="ing-desde">Desde</Label><Input id="ing-desde" type="date" value={draft.desde} onChange={(e) => setDraft({ ...draft, desde: e.target.value })} className="w-44" /></div>
        <div><Label htmlFor="ing-hasta">Hasta</Label><Input id="ing-hasta" type="date" value={draft.hasta} onChange={(e) => setDraft({ ...draft, hasta: e.target.value })} className="w-44" /></div>
        <Button onClick={consultar} disabled={!draftValid || q.isFetching}>{q.isFetching ? "Consultando…" : "Consultar"}</Button>
      </div>
      {!draftValid && <p className="text-sm text-destructive">Revisá el rango: la fecha «desde» no puede ser posterior a «hasta».</p>}
      {!valid && draftValid && <p className="text-sm text-muted-foreground">Elegí un rango y tocá Consultar.</p>}
      {q.isError && <p role="alert" className="text-sm text-destructive">No se pudo leer el seguimiento. Volvé a intentar con Consultar. ({(q.error as any)?.message ?? "error desconocido"})</p>}

      {q.data && resumen && (
        <>
          {!report && (
            <Card><CardContent className="p-4">
              <p className="font-medium">Cruce pendiente de habilitación</p>
              <p className="mt-1 text-sm text-muted-foreground">Este resumen cuenta solo reservas. El cruce con fichas de alumnos, planes y preinscriptos aparece cuando se habilite en la base.</p>
            </CardContent></Card>
          )}
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Origen · {dmy(desde)} al {dmy(hasta)}</TableHead>
                {ESTADOS.map((e) => <TableHead key={e} className="text-right">{ESTADO_LABEL[e]}</TableHead>)}
                <TableHead className="text-right">Total</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {ORIGENES.flatMap((o) => [
                  <TableRow key={o}>
                    <TableCell className="font-medium">{ORIGEN_LABEL[o]}</TableCell>
                    {ESTADOS.map((e) => <TableCell key={e} className="text-right tabular-nums">{resumen[o][e]}</TableCell>)}
                    <TableCell className="text-right font-medium tabular-nums">{resumen[o].total}</TableCell>
                  </TableRow>,
                  // Subconjunto de Encuesta: ya está contado en la fila de arriba.
                  ...(o === "encuesta" && instagram ? IG_CANALES.map((c) => (
                    <TableRow key={c} className="text-muted-foreground">
                      <TableCell className="pl-8">de las cuales Instagram · {IG_CANAL_LABEL[c]}</TableCell>
                      {ESTADOS.map((e) => <TableCell key={e} className="text-right tabular-nums">{instagram[c][e]}</TableCell>)}
                      <TableCell className="text-right tabular-nums">{instagram[c].total}</TableCell>
                    </TableRow>
                  )) : []),
                ])}
              </TableBody>
            </Table>
          </CardContent></Card>

          {report && (
            <>
              <p className="text-sm text-muted-foreground">
                Fichas: {count(report.evaluatorias, (r) => r.vinculo === "explicito")} vinculadas, {count(report.evaluatorias, (r) => r.vinculo === "sugerido")} sugeridas, {count(report.evaluatorias, (r) => r.vinculo === "revisar")} a revisar, {count(report.evaluatorias, (r) => r.vinculo === "sin_vinculo")} sin ficha.
                {" "}Con plan previo a la creación de la reserva: {count(report.evaluatorias, (r) => r.plan_previo)}. Con un primer registro de plan posterior a esa creación: {count(report.evaluatorias, (r) => !!r.primer_plan_posterior)}. La referencia es la fecha en que se creó la reserva, no la asistencia a la clase. Son señales, no ventas atribuidas a la evaluatoria.
              </p>
              <Card><CardContent className="p-0">
                <Table>
                  <TableHeader><TableRow><TableHead>Clase</TableHead><TableHead>Reserva</TableHead><TableHead>Origen</TableHead><TableHead>Estado</TableHead><TableHead>Ficha</TableHead><TableHead>Plan previo a crear la reserva</TableHead><TableHead>Primer plan posterior a crear la reserva</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {report.evaluatorias.length === 0 && <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground">Sin evaluatorias en el rango.</TableCell></TableRow>}
                    {report.evaluatorias.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="tabular-nums">{dmy(r.fecha)}</TableCell>
                        <TableCell>{r.nombre ?? "Sin nombre"}</TableCell>
                        <TableCell>{ORIGEN_LABEL[r.origen]}{r.origen === "encuesta" && asIgCanal(r.canal) ? ` · Instagram ${IG_CANAL_LABEL[asIgCanal(r.canal)!]}` : ""}</TableCell>
                        <TableCell>{ESTADO_LABEL[estadoGrupo(r.estado_operativo)]}</TableCell>
                        <TableCell><Badge variant={r.vinculo === "revisar" ? "destructive" : "outline"}>{VINCULO_LABEL[r.vinculo]}</Badge></TableCell>
                        <TableCell>{r.plan_previo ? "Sí" : "No"}</TableCell>
                        <TableCell>{r.primer_plan_posterior ? `${r.primer_plan_posterior.plan} · ${dmy(r.primer_plan_posterior.fecha)}` : "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent></Card>

              <h3 className="font-medium">Preinscriptos del período</h3>
              <Card><CardContent className="p-0">
                <Table>
                  <TableHeader><TableRow><TableHead>Alta</TableHead><TableHead>Nombre</TableHead><TableHead>Estado</TableHead><TableHead>Ficha</TableHead><TableHead>Plan</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {report.preinscriptos.length === 0 && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Sin preinscriptos en el rango.</TableCell></TableRow>}
                    {report.preinscriptos.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="tabular-nums">{dmy(p.fecha)}</TableCell>
                        <TableCell>{p.nombre ?? "Sin nombre"}</TableCell>
                        <TableCell>{p.estado ?? "—"}</TableCell>
                        <TableCell><Badge variant={p.vinculo === "revisar" ? "destructive" : "outline"}>{VINCULO_LABEL[p.vinculo]}</Badge></TableCell>
                        <TableCell>{p.plan_a_revisar ? "Tiene plan: revisar" : "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent></Card>
            </>
          )}
        </>
      )}
    </div>
  );
}
