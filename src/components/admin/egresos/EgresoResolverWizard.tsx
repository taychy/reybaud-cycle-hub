import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FlaskConical, Loader2 } from "lucide-react";
import { getMpMovementDetail } from "@/lib/mpMovementDetails";
import { collectorIdDeMovimiento } from "@/lib/gastoReglas";
import {
  proposeEgreso, recipientKey, isAnswerComplete, learn, CATEGORIAS_EGRESO,
  type EgresoAnswer, type EgresoTipo, type HistEntry, type EjecCandidate,
} from "@/lib/egresoWizard";

export interface WizardMov {
  id: string; mp_payment_id?: string; amount: number; currency: string; fecha_movimiento: string; raw: any;
  description: string | null; payer_name: string | null; payer_email: string | null;
  payment_method: string | null; payment_type: string | null; external_reference: string | null;
  cuentas_mp?: { nombre: string } | null;
}

const OPCIONES: { value: EgresoTipo; label: string }[] = [
  { value: "obligacion", label: "Obligación del mes" },
  { value: "gasto", label: "Gasto nuevo" },
  { value: "transferencia_propia", label: "Transferencia propia" },
  { value: "devolucion", label: "Devolución / reintegro" },
  { value: "posponer", label: "Posponer" },
];

const CONF_CLS = { alta: "bg-emerald-500/15 text-emerald-400", media: "bg-amber-500/15 text-amber-400", baja: "bg-muted text-muted-foreground" };

/** Nunca usar payer_name/email como destinatario: son datos de quien paga. */
function destinatarioMp(raw: any, beneficiario: string | null): string | null {
  if (beneficiario) return beneficiario;
  const collector = raw?.collector;
  return typeof collector?.first_name === "string" && collector.first_name.trim()
    ? [collector.first_name, collector.last_name].filter(Boolean).join(" ").trim() : null;
}

export default function EgresoResolverWizard({
  open, onOpenChange, movimientos, ejecuciones, devolucionIds, aiSug, unidades,
}: {
  open: boolean; onOpenChange: (o: boolean) => void; movimientos: WizardMov[]; ejecuciones: any[];
  devolucionIds: Set<string>; aiSug: Record<string, any>; categorias: string[]; unidades: { value: string; label: string }[];
}) {
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, EgresoAnswer>>({});
  const [session, setSession] = useState<Record<string, EgresoAnswer>>({});
  const [historial, setHistorial] = useState<HistEntry[]>([]);
  const [cuentas, setCuentas] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [corregir, setCorregir] = useState(false);

  useEffect(() => {
    if (!open) return;
    setIdx(0); setLoading(true);
    setAnswers({}); setSession({}); setCorregir(false);
    // Solo lectura: historial de categorizaciones previas y nombres de cuentas propias.
    Promise.all([
      supabase.from("mp_account_movements")
        .select("description, raw, payer_name, gastos:gasto_id ( categoria, unidad_negocio )")
        .not("gasto_id", "is", null).order("categorizado_at", { ascending: false, nullsFirst: false }).limit(500),
      supabase.from("cuentas_mp").select("nombre"),
    ]).then(([h, c]) => {
      setHistorial((((h.data as any[]) ?? []).filter((r) => r.gastos)).map((r) => {
        const detalle = getMpMovementDetail(r);
        return {
          key: recipientKey(collectorIdDeMovimiento(r.raw), destinatarioMp(r.raw, detalle.beneficiario) ?? detalle.beneficiario_cuenta) ?? "",
          categoria: r.gastos.categoria, unidad: r.gastos.unidad_negocio,
        };
      }).filter((x) => x.key));
      setCuentas((((c.data as any[]) ?? []).map((x) => x.nombre)).filter(Boolean));
      setLoading(false);
    });
  }, [open]);

  useEffect(() => { setCorregir(false); }, [idx]);

  const ejecs: EjecCandidate[] = useMemo(() => ejecuciones.map((e) => ({
    id: e.id, mes: e.mes, estado: e.estado, proveedor: e.gastos_recurrentes?.proveedor ?? null, concepto: e.gastos_recurrentes?.concepto ?? null,
  })), [ejecuciones]);

  const total = movimientos.length;
  const m = movimientos[idx];
  const det = m ? getMpMovementDetail(m) : null;
  const destinatario = m ? destinatarioMp(m.raw, det?.beneficiario ?? null) : null;
  const key = m ? recipientKey(collectorIdDeMovimiento(m.raw), destinatario ?? det?.beneficiario_cuenta) : null;
  const proposal = useMemo(() => m ? proposeEgreso({ id: m.id, fecha: m.fecha_movimiento, operacion: det?.operacion }, key, destinatario, {
    historial, session, cuentasPropias: cuentas, devolucionIds, ejecuciones: ejecs, ai: aiSug[m.id] ?? null,
  }) : null, [m, key, destinatario, det?.operacion, historial, session, cuentas, devolucionIds, ejecs, aiSug]);

  const current: EgresoAnswer | null = m ? (answers[m.id] ?? proposal?.answer ?? null) : null;
  const setCurrent = (a: EgresoAnswer) => m && setAnswers((p) => ({ ...p, [m.id]: a }));
  const mes = m?.fecha_movimiento.slice(0, 7) ?? "";
  const done = idx >= total;
  const sugerenciaLista = proposal?.confianza === "alta" && isAnswerComplete(current) && !corregir
    && current?.tipo === proposal.answer?.tipo
    && current?.categoria === proposal.answer?.categoria
    && current?.unidad === proposal.answer?.unidad;
  const subcategorias = CATEGORIAS_EGRESO.find((c) => c.nombre === current?.categoria)?.subcategorias ?? [];

  const next = () => {
    if (!m || !current || !isAnswerComplete(current)) return;
    setAnswers((p) => ({ ...p, [m.id]: current }));
    setSession((s) => learn(s, key, current));
    setIdx((i) => i + 1);
  };

  const posponer = () => {
    if (!m) return;
    setAnswers((prev) => ({ ...prev, [m.id]: { tipo: "posponer" } }));
    setIdx((i) => i + 1);
  };

  const resumen = useMemo(() => {
    const r: Record<string, number> = {};
    Object.values(answers).forEach((a) => { r[a.tipo] = (r[a.tipo] ?? 0) + 1; });
    return r;
  }, [answers]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg w-[calc(100vw-1.5rem)] max-h-[92dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Resolver pendientes</DialogTitle></DialogHeader>
        <div className="flex items-center gap-2 rounded-md border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-300">
          <FlaskConical className="w-4 h-4 shrink-0" /> Prueba: no registra ni modifica pagos.
        </div>
        <div className="space-y-1">
          <Progress value={total ? (Math.min(idx, total) / total) * 100 : 0} />
          <p className="text-xs text-muted-foreground">{done ? total : idx + 1} de {total}</p>
        </div>

        {loading ? <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
        : done ? (
          <div className="space-y-2 text-sm">
            <p className="font-medium">Revisión terminada (sin cambios guardados).</p>
            {OPCIONES.map((o) => <div key={o.value} className="flex justify-between"><span>{o.label}</span><span>{resumen[o.value] ?? 0}</span></div>)}
            <div className="flex gap-2 pt-2">
              <Button variant="outline" onClick={() => setIdx(Math.max(0, total - 1))}>Atrás</Button>
              <Button onClick={() => onOpenChange(false)}>Cerrar</Button>
            </div>
          </div>
        ) : m && det && proposal ? (
          <div className="space-y-4">
            <div className="rounded-md border p-3 text-sm space-y-1">
              <div className="flex justify-between gap-2"><span className="text-muted-foreground">Monto</span><span className="font-mono font-semibold">{m.currency} {Number(m.amount).toLocaleString("es-AR")}</span></div>
              <div className="flex justify-between gap-2"><span className="text-muted-foreground">Fecha</span><span>{m.fecha_movimiento.slice(0, 10).split("-").reverse().join("/")}</span></div>
              <div className="flex justify-between gap-2"><span className="text-muted-foreground">Cuenta</span><span>{m.cuentas_mp?.nombre ?? "—"}</span></div>
              {det.operacion && (
                <div className="rounded-md bg-emerald-500/10 px-2 py-2 my-2">
                  <p className="font-medium">{det.operacion}</p>
                  <p className="text-xs text-muted-foreground">Tipo de operación informado por Mercado Pago</p>
                </div>
              )}
              <div className="flex justify-between gap-2"><span className="text-muted-foreground">Destinatario</span><span className="text-right">{destinatario ?? "MP no informa el nombre"}</span></div>
              {det.concepto && <div className="flex justify-between gap-2"><span className="text-muted-foreground">Concepto</span><span className="text-right">{det.concepto}</span></div>}
              {det.beneficiario_cuenta && <div className="flex justify-between gap-2"><span className="text-muted-foreground">Cuenta destino</span><span className="text-right break-all">{det.beneficiario_cuenta}</span></div>}
              {det.referencia && <div className="flex justify-between gap-2"><span className="text-muted-foreground">Referencia</span><span className="text-right break-all font-mono text-xs select-all">{det.referencia}</span></div>}
              {m.mp_payment_id && <div className="flex justify-between gap-2"><span className="text-muted-foreground">ID en Mercado Pago</span><span className="text-right font-mono text-xs select-all">{m.mp_payment_id}</span></div>}
            </div>
            <div className="text-xs space-y-1">
              <Badge className={CONF_CLS[proposal.confianza]}>Confianza de la sugerencia: {proposal.confianza}</Badge>
              <p className="text-muted-foreground">{proposal.explicacion}</p>
            </div>

            {sugerenciaLista ? (
              <div className="space-y-3 rounded-md border border-emerald-500/40 bg-emerald-500/5 p-3">
                <div className="text-sm">
                  <p className="font-medium">¿Confirmás esta clasificación?</p>
                  <p className="mt-1">{current?.categoria ?? OPCIONES.find((o) => o.value === current?.tipo)?.label}
                    {current?.subcategoria ? ` · ${current.subcategoria}` : ""}</p>
                  {current?.unidad && <p className="text-muted-foreground text-xs">Unidad: {unidades.find((u) => u.value === current.unidad)?.label ?? current.unidad} (según historial)</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={next}>Confirmar y seguir</Button>
                  <Button variant="outline" onClick={() => setCorregir(true)}>Corregir</Button>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label>¿Qué es este egreso?</Label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {OPCIONES.filter((o) => o.value !== "posponer").map((o) => (
                      <Button key={o.value} type="button" variant={current?.tipo === o.value ? "default" : "outline"} className="justify-start"
                        onClick={() => setCurrent(current?.tipo === o.value ? current : { tipo: o.value, ...(o.value === "obligacion" ? { periodo: mes } : {}) })}>{o.label}</Button>
                    ))}
                  </div>
                </div>

                {current?.tipo === "obligacion" && (
                  <div className="space-y-2">
                    <Label>Obligación</Label>
                    <Select value={current.ejecucionId ?? ""} onValueChange={(v) => setCurrent({ ...current, ejecucionId: v })}>
                      <SelectTrigger><SelectValue placeholder="Elegí la obligación" /></SelectTrigger>
                      <SelectContent>
                        {ejecs.filter((e) => e.estado !== "pagado").map((e) => <SelectItem key={e.id} value={e.id}>{e.concepto ?? "—"} · {e.proveedor ?? "—"} · {e.mes}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Label>Período</Label>
                    <Input type="month" value={current.periodo ?? ""} onChange={(e) => setCurrent({ ...current, periodo: e.target.value })} />
                  </div>
                )}
                {current?.tipo === "gasto" && (
                  <div className="space-y-3">
                    <div className="space-y-1"><Label>Categoría</Label>
                      <Select value={current.categoria ?? ""} onValueChange={(v) => setCurrent({ ...current, categoria: v, subcategoria: null })}>
                        <SelectTrigger><SelectValue placeholder="Elegí el rubro" /></SelectTrigger>
                        <SelectContent>{CATEGORIAS_EGRESO.map((c) => <SelectItem key={c.nombre} value={c.nombre}>{c.nombre}</SelectItem>)}</SelectContent>
                      </Select></div>
                    {current.categoria && <div className="space-y-1"><Label>Subcategoría (opcional)</Label>
                      <Select value={current.subcategoria ?? "ninguna"} onValueChange={(v) => setCurrent({ ...current, subcategoria: v === "ninguna" ? null : v })}>
                        <SelectTrigger><SelectValue placeholder="Detalle" /></SelectTrigger>
                        <SelectContent><SelectItem value="ninguna">Sin especificar</SelectItem>{subcategorias.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                      </Select></div>}
                    <div className="space-y-1"><Label>¿A qué unidad corresponde?</Label>
                      <Select value={current.unidad ?? ""} onValueChange={(v) => setCurrent({ ...current, unidad: v })}>
                        <SelectTrigger><SelectValue placeholder="Elegí la unidad" /></SelectTrigger>
                        <SelectContent>{unidades.map((u) => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}</SelectContent>
                      </Select></div>
                  </div>
                )}
              </>
            )}

            <div className="flex justify-between gap-2 pt-1">
              <Button variant="outline" disabled={idx === 0} onClick={() => setIdx((i) => i - 1)}>Atrás</Button>
              <div className="flex gap-2">
                <Button variant="outline" onClick={posponer}>Posponer</Button>
                {!sugerenciaLista && <Button disabled={!isAnswerComplete(current)} onClick={next}>Siguiente</Button>}
              </div>
            </div>
          </div>
        ) : <p className="text-sm text-muted-foreground">No hay pendientes.</p>}
      </DialogContent>
    </Dialog>
  );
}
