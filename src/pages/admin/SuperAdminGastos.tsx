import { useEffect, useState, useCallback, useMemo } from "react";
import { formatPrice } from "@/lib/currency";
import { PeriodBadge } from "@/components/admin/PeriodBadge";

import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger, useNavigationTab } from "@/components/ui/tabs";
import {
  Plus, Receipt, Wallet, Trash2, Edit2, AlertTriangle, Calendar,
  CheckCircle2, Clock, RefreshCw, Building2, Home, Boxes, CreditCard, TrendingDown, Link2,
  ChevronDown, ChevronUp, Archive, ArchiveRestore, History, Eye, EyeOff,
  Tags, RotateCcw, Link2Off,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import AgendaMes from "@/components/admin/gastos/AgendaMes";
import MpEgresosTab from "@/components/admin/MpEgresosTab";
import VincularGastoDevolucionDialog, { type GastoParaDevolucion } from "@/components/admin/VincularGastoDevolucionDialog";

type Ambito = "personal" | "emprendimiento" | "mixto";
type Frecuencia = "mensual" | "bimestral" | "trimestral" | "semestral" | "anual" | "variable";
type TipoGasto = "fijo" | "variable";
type EstadoEjec = "pendiente" | "pagado" | "vencido" | "omitido" | "parcial";

// Unidad de negocio para poder ver el global y también Escuela/Tienda/Viajes por separado.
// "compartido" es el default: cae en el prorrateo automático en vez de asignarse mal por accidente.
type UnidadNegocio = "escuela" | "tienda" | "viajes" | "compartido" | "personal";
const UNIDADES_NEGOCIO: { value: UnidadNegocio; label: string }[] = [
  { value: "compartido", label: "Compartido (se prorratea)" },
  { value: "escuela", label: "Escuela" },
  { value: "tienda", label: "Tienda" },
  { value: "viajes", label: "Viajes / Eventos" },
  { value: "personal", label: "Personal" },
];

type ModalidadPago = "anticipado" | "vencido";

interface Recurrente {
  id: string;
  concepto: string;
  categoria: string;
  ambito: Ambito;
  responsable: string | null;
  monto_estimado: number;
  moneda: string;
  frecuencia: Frecuencia;
  dia_vencimiento: number | null;
  forma_pago_default: string | null;
  proveedor: string | null;
  notas: string | null;
  activo: boolean;
  tipo: TipoGasto;
  modalidad_pago: ModalidadPago;
  archivado_at?: string | null;
  archivado_por?: string | null;
  unidad_negocio: UnidadNegocio;
}

interface Ejecucion {
  id: string;
  recurrente_id: string;
  mes: string;
  fecha_vencimiento: string | null;
  monto_previsto: number;
  moneda: string;
  estado: EstadoEjec;
  monto_pagado: number | null;
  fecha_pago: string | null;
  forma_pago: string | null;
  notas: string | null;
}

interface GastoRow {
  id: string;
  categoria: string;
  subcategoria: string | null;
  descripcion: string;
  monto: number;
  moneda: string;
  fecha: string;
  recurrente: boolean;
  frecuencia: string | null;
  proveedor: string | null;
  notas: string | null;
  forma_pago: string;
  created_at: string;
  mp_payment_id?: string | null;
  mp_status?: string | null;
  mp_external_reference?: string | null;
  origen_registro?: string | null;
  estado_conciliacion?: string | null;
  unidad_negocio?: UnidadNegocio | null;
  event_id?: string | null;
  alumno_id?: string | null;
  reservation_id?: string | null;
  tipo_egreso?: string | null;
}

interface DevolucionVinculada {
  gasto_id: string;
  devolucion_id: string;
  alumno_nombre: string;
  evento_nombre: string | null;
  reservation_id: string | null;
}

const CATEGORIAS = ["Sueldos","Sueldos Variables","Vehiculo","Oficina","Servicios","Software","Honorarios","Marketing","Impuestos","Tarjetas","Educacion","Extras","Inversiones","Personal","Otros"];
import { GASTO_PAYMENT_METHODS, GASTO_PAYMENT_LABELS } from "@/lib/gastoPaymentMethods";
const FORMA_PAGO_OPTS = GASTO_PAYMENT_METHODS.map(m => ({ v: m.value, l: m.label }));

const FORMA_PAGO_LABELS = GASTO_PAYMENT_LABELS;


const fmt = (n: number, m: string = "ARS") => formatPrice(n || 0, m);
const monthLabel = (m: string) => {
  const [y, mm] = m.split("-");
  return new Date(Number(y), Number(mm) - 1, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" });
};
const nowMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const parseDate = (s: string | null) => {
  if (!s) return null;
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const daysTo = (s: string | null) => {
  const d = parseDate(s);
  if (!d) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
};

const ambitoBadge = (a: Ambito) => {
  const map: Record<Ambito, { l: string; cn: string; Icon: typeof Building2 }> = {
    emprendimiento: { l: "Empresa", cn: "bg-primary/15 text-primary border-primary/30", Icon: Building2 },
    personal: { l: "Personal", cn: "bg-accent/15 text-accent border-accent/30", Icon: Home },
    mixto: { l: "Mixto", cn: "bg-muted text-foreground border-border", Icon: Boxes },
  };
  const { l, cn, Icon } = map[a];
  return <Badge variant="outline" className={`gap-1 ${cn}`}><Icon className="w-3 h-3" />{l}</Badge>;
};

const estadoBadge = (e: EstadoEjec, dias: number | null) => {
  if (e === "pagado") return <Badge className="bg-green-500/15 text-green-500 border-green-500/30 gap-1"><CheckCircle2 className="w-3 h-3" />Pagado</Badge>;
  if (e === "vencido") return <Badge variant="destructive" className="gap-1"><AlertTriangle className="w-3 h-3" />Vencido</Badge>;
  if (e === "omitido") return <Badge variant="outline">Omitido</Badge>;
  if (e === "parcial") return <Badge className="bg-yellow-500/15 text-yellow-500 border-yellow-500/30">Parcial</Badge>;
  if (dias !== null && dias <= 3) return <Badge className="bg-orange-500/15 text-orange-500 border-orange-500/30 gap-1"><Clock className="w-3 h-3" />Vence en {dias}d</Badge>;
  return <Badge variant="outline" className="gap-1"><Clock className="w-3 h-3" />Pendiente</Badge>;
};

import GastoCategoriasDialog from "@/components/admin/GastoCategoriasDialog";

const SuperAdminGastos = () => {
  const [categoriasOpen, setCategoriasOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mes, setMes] = useState(nowMonth());
  const [activeTab, setActiveTab] = useNavigationTab<string>("tab", "mp", ["mp","agenda","matriz","catalogo","historico"]);

  const [recurrentes, setRecurrentes] = useState<Recurrente[]>([]);
  const [ejecuciones, setEjecuciones] = useState<Ejecucion[]>([]);
  const [gastos, setGastos] = useState<GastoRow[]>([]);

  // Buscadores por pestaña
  const [searchAgenda, setSearchAgenda] = useState("");
  const [searchMatriz, setSearchMatriz] = useState("");
  const [searchCatalogo, setSearchCatalogo] = useState("");
  const [searchHistorico, setSearchHistorico] = useState("");
  const [searchConciliar, setSearchConciliar] = useState("");

  // Catálogo dialog
  const [catDialogOpen, setCatDialogOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<Recurrente | null>(null);
  const [recForm, setRecForm] = useState({
    concepto: "", categoria: "Otros", ambito: "emprendimiento" as Ambito,
    responsable: "Tay", monto_estimado: "", moneda: "ARS",
    frecuencia: "mensual" as Frecuencia, dia_vencimiento: "10",
    forma_pago_default: "transferencia", proveedor: "", notas: "", activo: true,
    tipo: "fijo" as TipoGasto,
    modalidad_pago: "anticipado" as ModalidadPago,
    unidad_negocio: "compartido" as UnidadNegocio,
  });
  const [catalogoTipoTab, setCatalogoTipoTab] = useState<TipoGasto>("fijo");
  const [showArchivados, setShowArchivados] = useState(false);
  const [catAmbitoFilter, setCatAmbitoFilter] = useState<"todos" | Ambito>("todos");
  const [catCategoriaFilter, setCatCategoriaFilter] = useState<string>("todas");
  const [histYearFilter, setHistYearFilter] = useState<string>("todos");
  const [histMonthFilter, setHistMonthFilter] = useState<string>("todos");
  const [histCategoriaFilter, setHistCategoriaFilter] = useState<string>("todas");
  const [histLimit, setHistLimit] = useState<number>(50);
  const [deudaExpanded, setDeudaExpanded] = useState(false);

  // Historial / auditoría
  type AuditRow = { id: string; created_at: string; user_email: string | null; user_role: string; action: string; entity_type: string; entity_id: string | null; details: any };
  const [historial, setHistorial] = useState<AuditRow[]>([]);
  const [historialLoading, setHistorialLoading] = useState(false);
  const [historialSearch, setHistorialSearch] = useState("");

  // Nueva deuda rápida
  const [quickDeudaOpen, setQuickDeudaOpen] = useState(false);
  const [quickDeudaRecId, setQuickDeudaRecId] = useState<string>("");
  const [quickDeudaTipo, setQuickDeudaTipo] = useState<"cargo" | "pago" | "ajuste">("cargo");


  // Pago dialog
  const [pagoDialogOpen, setPagoDialogOpen] = useState(false);
  const [payingEjec, setPayingEjec] = useState<{ ejec: Ejecucion; rec: Recurrente } | null>(null);
  const [pagos, setPagos] = useState<Array<{ id: string; monto: number; fecha: string; forma_pago: string; notas: string | null; es_excedente?: boolean; motivo_excedente?: string | null }>>([]);
  const [prevPeriodInfo, setPrevPeriodInfo] = useState<{ mes: string; total: number } | null>(null);
  const [editingPagoId, setEditingPagoId] = useState<string | null>(null);
  const [pagoForm, setPagoForm] = useState({
    monto: "", fecha: new Date().toISOString().split("T")[0],
    forma_pago: "transferencia", notas: "",
    nuevo_previsto: "", // si != original, ajusta previsto en el mismo paso
    es_excedente: false,
    motivo_excedente: "",
    sync_catalogo: true, // si se ajusta previsto, actualiza también el catálogo
  });


  // Deuda
  const [deudaSaldos, setDeudaSaldos] = useState<Record<string, { saldo: number; moneda: string }>>({});
  const [deudaDialogOpen, setDeudaDialogOpen] = useState(false);
  const [deudaRec, setDeudaRec] = useState<Recurrente | null>(null);
  const [deudaMovs, setDeudaMovs] = useState<Array<{ id: string; tipo: string; monto: number; fecha: string; concepto: string | null; forma_pago: string | null; notas: string | null; gasto_id: string | null }>>([]);
  const [deudaDetalle, setDeudaDetalle] = useState<{ automatica: number; cargos: number; ajustes: number; pagos: number; saldo: number; moneda: string } | null>(null);
  const [editingDeudaMovId, setEditingDeudaMovId] = useState<string | null>(null);
  const [deudaForm, setDeudaForm] = useState({
    tipo: "pago" as "pago" | "cargo" | "ajuste",
    monto: "", fecha: new Date().toISOString().split("T")[0],
    forma_pago: "transferencia", concepto: "", notas: "",
  });

  // Devoluciones a participantes vinculadas a un gasto
  const [devolucionesPorGasto, setDevolucionesPorGasto] = useState<Record<string, DevolucionVinculada>>({});
  const [devDialogOpen, setDevDialogOpen] = useState(false);
  const [devGasto, setDevGasto] = useState<GastoParaDevolucion | null>(null);

  const loadDeudaSaldos = useCallback(async () => {
    const { data } = await supabase.rpc("get_all_gastos_saldo_deuda" as any);
    const map: Record<string, { saldo: number; moneda: string }> = {};
    for (const row of (data || []) as any[]) {
      map[row.recurrente_id] = { saldo: Number(row.saldo_total || 0), moneda: row.moneda || "ARS" };
    }
    setDeudaSaldos(map);
  }, []);

  // Devoluciones a participantes: proyección semántica de un gasto ya registrado.
  const loadDevoluciones = useCallback(async () => {
    const { data } = await supabase
      .from("devoluciones")
      .select("id, gasto_id, reservation_id, alumnos(nombre, apellido), event_reservations(events(title))")
      .not("gasto_id", "is", null);
    const map: Record<string, DevolucionVinculada> = {};
    for (const row of ((data as any[]) || [])) {
      map[row.gasto_id] = {
        gasto_id: row.gasto_id,
        devolucion_id: row.id,
        alumno_nombre: [row.alumnos?.nombre, row.alumnos?.apellido].filter(Boolean).join(" ") || "Participante",
        evento_nombre: row.event_reservations?.events?.title ?? null,
        reservation_id: row.reservation_id ?? null,
      };
    }
    setDevolucionesPorGasto(map);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [recRes, ejecRes, gastosRes] = await Promise.all([
      supabase.from("gastos_recurrentes").select("*").order("categoria").order("concepto"),
      supabase.from("gastos_ejecuciones").select("*").eq("mes", mes),
      supabase.from("gastos").select("*").order("fecha", { ascending: false }).limit(200),
    ]);
    setRecurrentes((recRes.data || []) as any);
    setEjecuciones((ejecRes.data || []) as any);
    setGastos((gastosRes.data || []) as any);
    await Promise.all([loadDeudaSaldos(), loadDevoluciones()]);
    setLoading(false);
  }, [mes, loadDeudaSaldos, loadDevoluciones]);

  useEffect(() => { loadData(); }, [loadData]);

  // Auto-generar ejecuciones si el mes está vacío y no es un mes pasado lejano
  useEffect(() => {
    if (loading) return;
    if (ejecuciones.length > 0) return;
    // Solo auto-genera para el mes actual o futuros (evita ensuciar histórico)
    if (mes < nowMonth()) return;
    (async () => {
      await supabase.rpc("generate_gastos_ejecuciones_month", { p_mes: mes });
      loadData();
    })();
  }, [loading, ejecuciones.length, mes, loadData]);

  const generarMes = async () => {
    const { error } = await supabase.rpc("generate_gastos_ejecuciones_month", { p_mes: mes });
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Mes generado", description: `Ejecuciones de ${monthLabel(mes)} actualizadas` });
    loadData();
  };

  // -------- KPIs ----------
  const kpis = useMemo(() => {
    const k = {
      total: 0, pagado: 0, pendiente: 0, vencido: 0,
      personal: 0, empresa: 0, mixto: 0, vencidoCount: 0, proximosCount: 0,
    };
    for (const e of ejecuciones) {
      const rec = recurrentes.find(r => r.id === e.recurrente_id);
      if (!rec) continue;
      k.total += e.monto_previsto || 0;
      if (e.estado === "pagado") k.pagado += e.monto_pagado || e.monto_previsto || 0;
      else k.pendiente += e.monto_previsto || 0;
      if (e.estado === "vencido") { k.vencido += e.monto_previsto || 0; k.vencidoCount++; }
      const d = daysTo(e.fecha_vencimiento);
      if (e.estado === "pendiente" && d !== null && d >= 0 && d <= 7) k.proximosCount++;
      if (rec.ambito === "personal") k.personal += e.monto_previsto || 0;
      else if (rec.ambito === "emprendimiento") k.empresa += e.monto_previsto || 0;
      else k.mixto += e.monto_previsto || 0;
    }
    return k;
  }, [ejecuciones, recurrentes]);

  // Agenda (pendientes + parciales ordenados por fecha). Pagadas se gestionan desde matriz o histórico.
  const agenda = useMemo(() => {
    return ejecuciones
      .filter(e => e.estado === "pendiente" || e.estado === "vencido" || e.estado === "parcial")
      .map(e => ({ e, rec: recurrentes.find(r => r.id === e.recurrente_id)! }))
      .filter(x => x.rec)
      .sort((a, b) => (a.e.fecha_vencimiento || "").localeCompare(b.e.fecha_vencimiento || ""));
  }, [ejecuciones, recurrentes]);


  // -------- Acciones ----------
  const loadPagosEjec = async (ejecId: string) => {
    const { data } = await supabase
      .from("gastos_ejecucion_pagos" as any)
      .select("id,monto,fecha,forma_pago,notas,es_excedente,motivo_excedente")
      .eq("ejecucion_id", ejecId)
      .order("fecha", { ascending: true });
    setPagos((data || []) as any);
  };

  const openPagar = async (e: Ejecucion, rec: Recurrente) => {
    setPayingEjec({ ejec: e, rec });
    setEditingPagoId(null);
    await loadPagosEjec(e.id);
    const totalPagado = (await supabase
      .from("gastos_ejecucion_pagos" as any)
      .select("monto").eq("ejecucion_id", e.id)).data?.reduce((s: number, p: any) => s + Number(p.monto || 0), 0) || 0;

    // "Previsto" dinámico = sumatoria de pagos de la última ejecución anterior pagada/parcial
    let previstoBase = e.monto_previsto || rec.monto_estimado || 0;
    let prevInfo: { mes: string; total: number } | null = null;
    const { data: prevEjecs } = await supabase
      .from("gastos_ejecuciones")
      .select("id, mes, estado")
      .eq("recurrente_id", rec.id)
      .lt("mes", e.mes)
      .in("estado", ["pagado", "parcial"])
      .order("mes", { ascending: false })
      .limit(1);
    const prevEjec = prevEjecs?.[0];
    if (prevEjec) {
      const { data: prevPagos } = await supabase
        .from("gastos_ejecucion_pagos" as any)
        .select("monto")
        .eq("ejecucion_id", prevEjec.id);
      const sum = (prevPagos || []).reduce((s: number, p: any) => s + Number(p.monto || 0), 0);
      if (sum > 0) {
        previstoBase = sum;
        prevInfo = { mes: prevEjec.mes, total: sum };
      }
    }
    setPrevPeriodInfo(prevInfo);

    const restante = Math.max(previstoBase - totalPagado, 0);
    setPagoForm({
      monto: String(restante || previstoBase),
      fecha: new Date().toISOString().split("T")[0],
      forma_pago: rec.forma_pago_default || "transferencia",
      notas: "",
      nuevo_previsto: String(previstoBase),
      es_excedente: false,
      motivo_excedente: "",
      sync_catalogo: true,
    });
    setPagoDialogOpen(true);
  };

  const confirmarPago = async () => {
    if (!payingEjec) return;
    const monto = Number(pagoForm.monto);
    if (!monto || monto <= 0) { toast({ title: "Monto inválido", variant: "destructive" }); return; }

    if (editingPagoId) {
      const { error } = await supabase.rpc("update_gasto_pago" as any, {
        p_pago_id: editingPagoId, p_monto: monto, p_fecha: pagoForm.fecha,
        p_forma_pago: pagoForm.forma_pago, p_notas: pagoForm.notas || null,
      });
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
      toast({ title: "Pago actualizado" });
    } else {
      const previstoOriginal = payingEjec.ejec.monto_previsto || 0;
      const nuevoPrev = Number(pagoForm.nuevo_previsto);
      const ajustaPrev = !pagoForm.es_excedente && nuevoPrev > 0 && nuevoPrev !== previstoOriginal;
      const { error } = await supabase.rpc("register_gasto_pago_v2" as any, {
        p_ejec_id: payingEjec.ejec.id,
        p_monto: monto,
        p_fecha: pagoForm.fecha,
        p_forma_pago: pagoForm.forma_pago,
        p_notas: pagoForm.notas || null,
        p_es_excedente: pagoForm.es_excedente,
        p_motivo_excedente: pagoForm.es_excedente ? (pagoForm.motivo_excedente || null) : null,
        p_nuevo_previsto: ajustaPrev ? nuevoPrev : null,
        p_sync_catalogo: ajustaPrev ? pagoForm.sync_catalogo : false,
      });
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
      toast({ title: pagoForm.es_excedente ? "Excedente registrado" : "Pago registrado", description: payingEjec.rec.concepto });
    }

    await loadPagosEjec(payingEjec.ejec.id);
    // Re-fetch de la ejecución y del recurrente para refrescar el header sin cerrar el diálogo
    const { data: freshEjec } = await supabase.from("gastos_ejecuciones").select("*").eq("id", payingEjec.ejec.id).maybeSingle();
    const { data: freshRec } = await supabase.from("gastos_recurrentes").select("*").eq("id", payingEjec.ejec.recurrente_id).maybeSingle();
    if (freshEjec && freshRec) {
      setPayingEjec({ ejec: freshEjec as any, rec: freshRec as any });
      // Recalcular prevPeriodInfo con datos frescos del mes anterior
      const { data: prevEjecs } = await supabase
        .from("gastos_ejecuciones")
        .select("id, mes, estado")
        .eq("recurrente_id", (freshRec as any).id)
        .lt("mes", (freshEjec as any).mes)
        .in("estado", ["pagado", "parcial"])
        .order("mes", { ascending: false })
        .limit(1);
      const prevEjec = prevEjecs?.[0];
      if (prevEjec) {
        const { data: prevPagos } = await supabase
          .from("gastos_ejecucion_pagos" as any)
          .select("monto").eq("ejecucion_id", prevEjec.id);
        const sum = (prevPagos || []).reduce((s: number, p: any) => s + Number(p.monto || 0), 0);
        setPrevPeriodInfo(sum > 0 ? { mes: prevEjec.mes, total: sum } : null);
      } else {
        setPrevPeriodInfo(null);
      }
    }
    setEditingPagoId(null);
    setPagoForm(f => ({ ...f, monto: "", notas: "", es_excedente: false, motivo_excedente: "", nuevo_previsto: String((freshEjec as any)?.monto_previsto ?? f.nuevo_previsto) }));
    loadData();
  };

  const startEditPago = (p: { id: string; monto: number; fecha: string; forma_pago: string; notas: string | null }) => {
    setEditingPagoId(p.id);
    setPagoForm({ monto: String(p.monto), fecha: p.fecha, forma_pago: p.forma_pago, notas: p.notas || "", nuevo_previsto: "", es_excedente: false, motivo_excedente: "", sync_catalogo: true });
  };

  const cancelEditPago = () => {
    setEditingPagoId(null);
    setPagoForm(f => ({ ...f, monto: "", notas: "" }));
  };
  const openHistoricoEdit = async (g: GastoRow) => {
    const { data: pago } = await supabase
      .from("gastos_ejecucion_pagos" as any)
      .select("id,ejecucion_id,monto,fecha,forma_pago,notas")
      .eq("gasto_id", g.id).maybeSingle();
    if (!pago) {
      toast({ title: "Pago no vinculado", description: "Este movimiento es histórico libre. Eliminalo y recargalo desde la agenda.", variant: "destructive" });
      return;
    }
    const p: any = pago;
    const { data: ejec } = await supabase.from("gastos_ejecuciones").select("*").eq("id", p.ejecucion_id).maybeSingle();
    if (!ejec) { toast({ title: "Cuota no encontrada", variant: "destructive" }); return; }
    const rec = recurrentes.find(r => r.id === ejec.recurrente_id);
    if (!rec) { toast({ title: "Concepto no encontrado", variant: "destructive" }); return; }
    setPayingEjec({ ejec: ejec as any, rec });
    await loadPagosEjec(ejec.id);
    setEditingPagoId(p.id);
    setPagoForm({ monto: String(p.monto), fecha: p.fecha, forma_pago: p.forma_pago, notas: p.notas || "", nuevo_previsto: "", es_excedente: false, motivo_excedente: "", sync_catalogo: true });
    setPagoDialogOpen(true);
  };

  const deleteHistorico = async (g: GastoRow) => {
    const { data: pago } = await supabase
      .from("gastos_ejecucion_pagos" as any)
      .select("id").eq("gasto_id", g.id).maybeSingle();
    if (!confirm("¿Eliminar este movimiento del histórico? También se ajusta el estado de la cuota.")) return;
    if (pago) {
      const { error } = await supabase.rpc("delete_gasto_pago" as any, { p_pago_id: (pago as any).id });
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    } else {
      const { error } = await supabase.from("gastos").delete().eq("id", g.id);
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    }
    toast({ title: "Movimiento eliminado" });
    loadData();
  };

  const confirmarConciliacion = async (g: GastoRow) => {
    const { error } = await supabase.from("gastos")
      .update({ estado_conciliacion: "conciliado" })
      .eq("id", g.id);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Gasto conciliado" });
    loadData();
  };

  // Reclasificar la unidad de negocio de un gasto ya cargado (default queda en "compartido"
  // hasta que alguien lo tag; esto permite corregirlo sin tener que borrar y recargar).
  const updateUnidadNegocio = async (g: GastoRow, unidad: UnidadNegocio) => {
    const { error } = await supabase.from("gastos")
      .update({ unidad_negocio: unidad } as any)
      .eq("id", g.id);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Unidad de negocio actualizada" });
    loadData();
  };

  const abrirVincularDevolucion = (g: GastoRow) => {
    setDevGasto({
      id: g.id, descripcion: g.descripcion, monto: Number(g.monto), moneda: g.moneda,
      fecha: g.fecha, forma_pago: g.forma_pago, mp_payment_id: g.mp_payment_id ?? null,
      event_id: g.event_id ?? null, alumno_id: g.alumno_id ?? null, reservation_id: g.reservation_id ?? null,
    });
    setDevDialogOpen(true);
  };

  const desvincularDevolucion = async (g: GastoRow) => {
    if (!confirm("¿Desvincular esta devolución? El gasto se conserva; sólo deja de contarse como devolución del participante.")) return;
    const { error } = await supabase.rpc("desvincular_gasto_devolucion" as any, { p_gasto_id: g.id });
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Devolución desvinculada" });
    loadData();
  };



  const deletePago = async (id: string) => {
    if (!confirm("¿Eliminar este pago? El estado de la cuota se va a recalcular.")) return;
    const { error } = await supabase.rpc("delete_gasto_pago" as any, { p_pago_id: id });
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Pago eliminado" });
    if (payingEjec) await loadPagosEjec(payingEjec.ejec.id);
    if (editingPagoId === id) cancelEditPago();
    loadData();
  };


  const omitirEjec = async (id: string) => {
    const { error } = await supabase.from("gastos_ejecuciones").update({ estado: "omitido" as EstadoEjec }).eq("id", id);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Marcado como omitido" });
    loadData();
  };

  // -------- Deuda ----------
  const loadDeudaMovs = async (recId: string) => {
    const { data } = await supabase
      .from("gastos_deuda_movimientos" as any)
      .select("id,tipo,monto,fecha,concepto,forma_pago,notas,gasto_id")
      .eq("recurrente_id", recId)
      .order("fecha", { ascending: false });
    setDeudaMovs((data || []) as any);
  };

  const loadDeudaDetalle = async (recId: string) => {
    const { data } = await supabase.rpc("get_gasto_recurrente_saldo_deuda" as any, { p_rec_id: recId });
    const row: any = (data && (data as any[])[0]) || null;
    if (row) {
      setDeudaDetalle({
        automatica: Number(row.deuda_automatica || 0),
        cargos: Number(row.cargos_manuales || 0),
        ajustes: Number(row.ajustes || 0),
        pagos: Number(row.pagos_deuda || 0),
        saldo: Number(row.saldo_total || 0),
        moneda: row.moneda || "ARS",
      });
    } else setDeudaDetalle(null);
  };

  const openDeuda = async (rec: Recurrente) => {
    setDeudaRec(rec);
    setEditingDeudaMovId(null);
    setDeudaForm({
      tipo: "pago", monto: "", fecha: new Date().toISOString().split("T")[0],
      forma_pago: rec.forma_pago_default || "transferencia", concepto: "", notas: "",
    });
    await Promise.all([loadDeudaMovs(rec.id), loadDeudaDetalle(rec.id)]);
    setDeudaDialogOpen(true);
  };

  const confirmarDeudaMov = async () => {
    if (!deudaRec) return;
    const monto = Number(deudaForm.monto);
    if (!monto || monto <= 0) { toast({ title: "Monto inválido", variant: "destructive" }); return; }

    if (editingDeudaMovId) {
      const { error } = await supabase.rpc("update_gasto_deuda_mov" as any, {
        p_id: editingDeudaMovId, p_monto: monto, p_fecha: deudaForm.fecha,
        p_forma_pago: deudaForm.forma_pago || null,
        p_concepto: deudaForm.concepto || null,
        p_notas: deudaForm.notas || null,
      });
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
      toast({ title: "Movimiento actualizado" });
    } else if (deudaForm.tipo === "pago") {
      const { error } = await supabase.rpc("register_gasto_deuda_pago" as any, {
        p_rec_id: deudaRec.id, p_monto: monto, p_fecha: deudaForm.fecha,
        p_forma_pago: deudaForm.forma_pago, p_notas: deudaForm.notas || null,
      });
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
      toast({ title: "Pago a deuda registrado" });
    } else {
      const { error } = await supabase.rpc("register_gasto_deuda_cargo" as any, {
        p_rec_id: deudaRec.id, p_tipo: deudaForm.tipo, p_monto: monto, p_fecha: deudaForm.fecha,
        p_concepto: deudaForm.concepto || null, p_notas: deudaForm.notas || null,
      });
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
      toast({ title: deudaForm.tipo === "cargo" ? "Cargo agregado" : "Ajuste registrado" });
    }

    setEditingDeudaMovId(null);
    setDeudaForm(f => ({ ...f, monto: "", notas: "", concepto: "" }));
    await Promise.all([loadDeudaMovs(deudaRec.id), loadDeudaDetalle(deudaRec.id)]);
    loadData();
  };

  const startEditDeudaMov = (m: any) => {
    setEditingDeudaMovId(m.id);
    setDeudaForm({
      tipo: m.tipo, monto: String(m.monto), fecha: m.fecha,
      forma_pago: m.forma_pago || "transferencia",
      concepto: m.concepto || "", notas: m.notas || "",
    });
  };

  const cancelEditDeudaMov = () => {
    setEditingDeudaMovId(null);
    setDeudaForm(f => ({ ...f, monto: "", notas: "", concepto: "" }));
  };

  const deleteDeudaMov = async (id: string) => {
    if (!confirm("¿Eliminar este movimiento de deuda?")) return;
    const { error } = await supabase.rpc("delete_gasto_deuda_mov" as any, { p_id: id });
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Movimiento eliminado" });
    if (deudaRec) await Promise.all([loadDeudaMovs(deudaRec.id), loadDeudaDetalle(deudaRec.id)]);
    if (editingDeudaMovId === id) cancelEditDeudaMov();
    loadData();
  };


  // -------- Catálogo ----------
  const resetRecForm = () => setRecForm({
    concepto: "", categoria: "Otros", ambito: "emprendimiento",
    responsable: "Tay", monto_estimado: "", moneda: "ARS",
    frecuencia: "mensual", dia_vencimiento: "10",
    forma_pago_default: "transferencia", proveedor: "", notas: "", activo: true,
    tipo: catalogoTipoTab,
    modalidad_pago: "anticipado",
    unidad_negocio: "compartido",
  });

  const openEditRec = (r: Recurrente) => {
    setEditingRec(r);
    setRecForm({
      concepto: r.concepto, categoria: r.categoria, ambito: r.ambito,
      responsable: r.responsable || "Tay", monto_estimado: String(r.monto_estimado),
      moneda: r.moneda, frecuencia: r.frecuencia,
      dia_vencimiento: String(r.dia_vencimiento || 10),
      forma_pago_default: r.forma_pago_default || "transferencia",
      proveedor: r.proveedor || "", notas: r.notas || "", activo: r.activo,
      tipo: r.tipo || "fijo",
      modalidad_pago: r.modalidad_pago || "anticipado",
      unidad_negocio: r.unidad_negocio || "compartido",
    });
    setCatDialogOpen(true);
  };

  const saveRec = async () => {
    if (!recForm.concepto.trim()) { toast({ title: "Falta el concepto", variant: "destructive" }); return; }
    const payload = {
      concepto: recForm.concepto.trim(),
      categoria: recForm.categoria,
      ambito: recForm.ambito,
      responsable: recForm.responsable || null,
      monto_estimado: Number(recForm.monto_estimado) || 0,
      moneda: recForm.moneda,
      frecuencia: recForm.frecuencia,
      dia_vencimiento: recForm.dia_vencimiento ? Number(recForm.dia_vencimiento) : null,
      forma_pago_default: recForm.forma_pago_default,
      proveedor: recForm.proveedor || null,
      notas: recForm.notas || null,
      activo: recForm.activo,
      tipo: recForm.tipo,
      modalidad_pago: recForm.modalidad_pago,
      unidad_negocio: recForm.unidad_negocio,
    };
    if (editingRec) {
      const { error } = await supabase.from("gastos_recurrentes").update(payload as any).eq("id", editingRec.id);
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
      toast({ title: "Actualizado" });
    } else {
      const { error } = await supabase.from("gastos_recurrentes").insert(payload as any);
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
      toast({ title: "Concepto agregado" });
    }
    setCatDialogOpen(false); setEditingRec(null); resetRecForm();
    // Si el concepto quedó activo, regenerar el mes visible para que aparezca
    // la ejecución recién habilitada (respeta la frecuencia configurada gracias
    // al RPC + ON CONFLICT DO NOTHING para no duplicar existentes).
    if (payload.activo) {
      const { error: genErr } = await supabase.rpc("generate_gastos_ejecuciones_month", { p_mes: mes });
      if (genErr) {
        toast({ title: "Concepto guardado", description: `No se pudo regenerar ${monthLabel(mes)}: ${genErr.message}`, variant: "destructive" });
      }
    }
    loadData();
  };

  const archiveRec = async (r: Recurrente) => {
    const accion = r.archivado_at ? "desarchivar" : "archivar";
    if (!confirm(`¿${accion === "archivar" ? "Archivar" : "Reactivar"} "${r.concepto}"?\n\n${accion === "archivar" ? "No aparecerá en el catálogo activo pero el historial completo se conserva. Podés reactivarlo cuando quieras." : "Volverá a aparecer en el catálogo activo."}`)) return;
    const { data: { session } } = await supabase.auth.getSession();
    const uid = session?.user?.id || null;
    const patch = accion === "archivar"
      ? { archivado_at: new Date().toISOString(), archivado_por: uid, activo: false }
      : { archivado_at: null, archivado_por: null, activo: true };
    const { error } = await supabase.from("gastos_recurrentes").update(patch as any).eq("id", r.id);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: accion === "archivar" ? "Archivado" : "Reactivado", description: r.concepto });
    loadData();
  };

  const hardDeleteRec = async (r: Recurrente) => {
    // Verificar que no tenga ejecuciones ni movimientos de deuda
    const [ejecCount, movCount] = await Promise.all([
      supabase.from("gastos_ejecuciones").select("id", { count: "exact", head: true }).eq("recurrente_id", r.id),
      supabase.from("gastos_deuda_movimientos" as any).select("id", { count: "exact", head: true }).eq("recurrente_id", r.id),
    ]);
    const ej = ejecCount.count || 0;
    const mv = movCount.count || 0;
    if (ej > 0 || mv > 0) {
      toast({
        title: "No se puede eliminar",
        description: `Tiene ${ej} ejecución(es) y ${mv} movimiento(s) de deuda en el historial. Archívalo en su lugar para conservar la trazabilidad.`,
        variant: "destructive",
      });
      return;
    }
    if (!confirm(`Eliminar definitivamente "${r.concepto}".\n\nNo tiene historial asociado, así que es seguro borrar.\n\n¿Continuar?`)) return;
    const { error } = await supabase.from("gastos_recurrentes").delete().eq("id", r.id);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Eliminado" });
    loadData();
  };

  // -------- Historial / auditoría ----------
  const loadHistorial = useCallback(async () => {
    setHistorialLoading(true);
    const { data, error } = await supabase
      .from("audit_log")
      .select("id, created_at, user_email, user_role, action, entity_type, entity_id, details")
      .in("entity_type", ["gastos", "gastos_recurrentes", "gastos_ejecuciones", "gastos_deuda_movimientos"])
      .order("created_at", { ascending: false })
      .limit(500);
    if (!error) setHistorial((data || []) as any);
    setHistorialLoading(false);
  }, []);

  // -------- Export CSV ----------
  const downloadCSV = (filename: string, rows: (string | number | null | undefined)[][], headers: string[]) => {
    const escape = (v: any) => {
      if (v == null) return "";
      const s = String(v).replace(/"/g, '""');
      return /[",\n;]/.test(s) ? `"${s}"` : s;
    };
    const content = [headers, ...rows].map(r => r.map(escape).join(",")).join("\n");
    // BOM para que Excel detecte UTF-8
    const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
  };

  const exportGastosCSV = async () => {
    // Trae TODO el histórico (no solo los 200 cargados)
    const { data, error } = await supabase
      .from("gastos")
      .select("fecha, descripcion, categoria, subcategoria, proveedor, monto, moneda, forma_pago, recurrente, frecuencia, estado_conciliacion, origen_registro, mp_payment_id, notas, created_at")
      .order("fecha", { ascending: false });
    if (error) { toast({ title: "Error al exportar", description: error.message, variant: "destructive" }); return; }
    const headers = ["Fecha","Descripción","Categoría","Subcategoría","Proveedor","Monto","Moneda","Forma de pago","Recurrente","Frecuencia","Conciliación","Origen","MP Payment ID","Notas","Cargado el"];
    const rows = (data || []).map((g: any) => [
      g.fecha, g.descripcion, g.categoria, g.subcategoria, g.proveedor,
      g.monto, g.moneda, g.forma_pago, g.recurrente ? "sí" : "no", g.frecuencia,
      g.estado_conciliacion, g.origen_registro, g.mp_payment_id, g.notas,
      g.created_at ? new Date(g.created_at).toISOString() : "",
    ]);
    const today = new Date().toISOString().slice(0, 10);
    downloadCSV(`gastos_${today}.csv`, rows, headers);
    toast({ title: "Exportado", description: `${rows.length} gastos descargados` });
  };

  const exportHistorialCSV = () => {
    const headers = ["Fecha","Usuario","Rol","Acción","Entidad","Concepto/Descripción","Monto","Moneda"];
    const rows = historial.map(h => {
      const obj = h.details?.after || h.details?.before || {};
      const label = obj?.concepto || obj?.descripcion || obj?.proveedor || h.entity_id;
      const monto = obj?.monto ?? obj?.monto_estimado ?? obj?.monto_previsto ?? "";
      return [
        new Date(h.created_at).toISOString(),
        h.user_email || "Sistema", h.user_role, h.action, h.entity_type, label, monto, obj?.moneda || "",
      ];
    });
    const today = new Date().toISOString().slice(0, 10);
    downloadCSV(`historial_gastos_${today}.csv`, rows, headers);
    toast({ title: "Exportado", description: `${rows.length} eventos descargados` });
  };

  // Abrir deuda rápida desde el header
  const openQuickDeuda = () => {
    setQuickDeudaRecId("");
    setQuickDeudaTipo("cargo");
    setQuickDeudaOpen(true);
  };

  const confirmQuickDeuda = async () => {
    if (!quickDeudaRecId) { toast({ title: "Elegí un concepto", variant: "destructive" }); return; }
    const rec = recurrentes.find(r => r.id === quickDeudaRecId);
    if (!rec) return;
    await openDeuda(rec);
    setDeudaForm(f => ({ ...f, tipo: quickDeudaTipo }));
    setQuickDeudaOpen(false);
  };



  // -------- Matriz (concepto × mes) ----------
  const [matrizYear, setMatrizYear] = useState(new Date().getFullYear());
  const [matrizData, setMatrizData] = useState<Record<string, Record<number, Ejecucion | null>>>({});
  // Gastos sueltos (categorizados fuera del catálogo, ej. egresos MP → "Gasto nuevo")
  const [matrizSueltos, setMatrizSueltos] = useState<
    { key: string; categoria: string; descripcion: string; moneda: string; meses: Record<number, number> }[]
  >([]);

  const loadMatriz = useCallback(async () => {
    const ini = `${matrizYear}-01`; const fin = `${matrizYear}-12`;
    const { data } = await supabase.from("gastos_ejecuciones").select("*").gte("mes", ini).lte("mes", fin);
    const grid: Record<string, Record<number, Ejecucion | null>> = {};
    for (const e of (data || []) as Ejecucion[]) {
      const m = Number(e.mes.split("-")[1]);
      if (!grid[e.recurrente_id]) grid[e.recurrente_id] = {};
      grid[e.recurrente_id][m] = e;
    }
    setMatrizData(grid);

    // Gastos del año que NO provienen de una ejecución del catálogo
    const [{ data: gastosYear }, { data: pagosLink }] = await Promise.all([
      supabase
        .from("gastos")
        .select("id, fecha, categoria, descripcion, monto, moneda")
        .gte("fecha", `${matrizYear}-01-01`)
        .lte("fecha", `${matrizYear}-12-31`),
      supabase.from("gastos_ejecucion_pagos" as any).select("gasto_id").not("gasto_id", "is", null),
    ]);
    const linked = new Set(((pagosLink || []) as any[]).map((p) => p.gasto_id));
    const acc: Record<string, { key: string; categoria: string; descripcion: string; moneda: string; meses: Record<number, number> }> = {};
    for (const g of (gastosYear || []) as any[]) {
      if (linked.has(g.id)) continue;
      const cat = g.categoria || "Otros";
      const desc = (g.descripcion || "Sin descripción").trim();
      const key = `${cat}||${desc.toLowerCase()}`;
      const mes = Number(String(g.fecha).slice(5, 7));
      if (!acc[key]) acc[key] = { key, categoria: cat, descripcion: desc, moneda: g.moneda || "ARS", meses: {} };
      acc[key].meses[mes] = (acc[key].meses[mes] || 0) + Number(g.monto || 0);
    }
    setMatrizSueltos(Object.values(acc).sort((a, b) => a.categoria.localeCompare(b.categoria) || a.descripcion.localeCompare(b.descripcion)));
  }, [matrizYear]);

  useEffect(() => { loadMatriz(); }, [loadMatriz, ejecuciones, gastos]);


  if (loading) return <div className="animate-pulse text-muted-foreground text-center py-12">Cargando gastos...</div>;

  const recByCategoria = recurrentes.reduce((acc, r) => {
    (acc[r.categoria] = acc[r.categoria] || []).push(r);
    return acc;
  }, {} as Record<string, Recurrente[]>);
  const categoriaOrden = ["Sueldos", "Impuestos", "Sueldos variables", "Servicios", "Vehiculo"];
  const recByCategoriaOrdenado = Object.entries(recByCategoria).sort(([a], [b]) => {
    const ia = categoriaOrden.findIndex(c => c.toLowerCase() === a.toLowerCase());
    const ib = categoriaOrden.findIndex(c => c.toLowerCase() === b.toLowerCase());
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });

  return (
    <div className="space-y-6">
      <GastoCategoriasDialog open={categoriasOpen} onOpenChange={setCategoriasOpen} />
      <VincularGastoDevolucionDialog
        open={devDialogOpen}
        onOpenChange={(o) => { setDevDialogOpen(o); if (!o) setDevGasto(null); }}
        gasto={devGasto}
        onDone={loadData}
      />
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-heading font-bold uppercase tracking-wider">Gastos</h1>
          <p className="text-sm text-muted-foreground">Catálogo recurrente, agenda de pagos y control mensual</p>
      </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Input type="month" value={mes} onChange={(e) => setMes(e.target.value)} className="w-56 pr-3 text-foreground [color-scheme:dark]" />
          <Button variant="outline" size="sm" onClick={generarMes} className="gap-1">
            <RefreshCw className="w-4 h-4" /> Generar mes
          </Button>
          <Button variant="outline" size="sm" onClick={openQuickDeuda} className="gap-1">
            <Plus className="w-4 h-4" /> Nueva deuda
          </Button>
          <Button variant="outline" size="sm" onClick={exportGastosCSV} className="gap-1">
            <Receipt className="w-4 h-4" /> Exportar gastos
          </Button>
          <Button variant="outline" size="sm" onClick={() => setCategoriasOpen(true)} className="gap-1">
            <Tags className="w-4 h-4" /> Categorías
          </Button>
          <Button variant="outline" size="sm" onClick={() => setActiveTab("catalogo")} className="gap-1">
            <Wallet className="w-4 h-4" /> Catálogo
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => { setActiveTab("historico"); }}
            className="gap-1"
          >
            <History className="w-4 h-4" /> Histórico
          </Button>
        </div>

      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card><CardContent className="p-4">
          <div className="flex items-center gap-2">
            <div className="text-xs text-muted-foreground uppercase tracking-wider">Total previsto</div>
            <PeriodBadge scope="mes" label={monthLabel(mes)} className="ml-auto" />
          </div>
          <div className="text-xl font-heading font-bold mt-1">{fmt(kpis.total)}</div>
          <div className="text-[11px] text-muted-foreground mt-1">{monthLabel(mes)}</div>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <div className="flex items-center gap-2">
            <div className="text-xs text-muted-foreground uppercase tracking-wider">Pagado</div>
            <PeriodBadge scope="mes" label={monthLabel(mes)} className="ml-auto" />
          </div>
          <div className="text-xl font-heading font-bold mt-1 text-green-500">{fmt(kpis.pagado)}</div>
          <div className="text-[11px] text-muted-foreground mt-1">{kpis.total > 0 ? Math.round((kpis.pagado / kpis.total) * 100) : 0}% del mes</div>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <div className="flex items-center gap-2">
            <div className="text-xs text-muted-foreground uppercase tracking-wider">Pendiente</div>
            <PeriodBadge scope="mes" label={monthLabel(mes)} className="ml-auto" />
          </div>
          <div className="text-xl font-heading font-bold mt-1 text-orange-500">{fmt(kpis.pendiente)}</div>
          <div className="text-[11px] text-muted-foreground mt-1">{kpis.proximosCount} vencen en 7 días</div>
        </CardContent></Card>
        <Card className={kpis.vencidoCount > 0 ? "border-destructive" : ""}>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <div className="text-xs text-muted-foreground uppercase tracking-wider">Vencido</div>
              <PeriodBadge scope="acumulado" label="Arrastre" className="ml-auto" />
            </div>
            <div className="text-xl font-heading font-bold mt-1 text-destructive">{fmt(kpis.vencido)}</div>
            <div className="text-[11px] text-muted-foreground mt-1">{kpis.vencidoCount} item{kpis.vencidoCount !== 1 ? "s" : ""} · incluye meses anteriores</div>
          </CardContent>
        </Card>

      </div>

      {/* Personal vs Empresa */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-heading font-bold uppercase tracking-wider">Distribución del mes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {[
            { l: "Emprendimiento", v: kpis.empresa, Icon: Building2, cn: "bg-primary" },
            { l: "Personal", v: kpis.personal, Icon: Home, cn: "bg-accent" },
            { l: "Mixto", v: kpis.mixto, Icon: Boxes, cn: "bg-muted-foreground" },
          ].map(({ l, v, Icon, cn }) => (
            <div key={l} className="space-y-1">
              <div className="flex justify-between text-sm">
                <span className="flex items-center gap-1.5 text-muted-foreground"><Icon className="w-3.5 h-3.5" />{l}</span>
                <span className="font-heading font-bold">{fmt(v)}</span>
              </div>
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                <div className={`h-full ${cn} rounded-full`} style={{ width: `${kpis.total > 0 ? (v / kpis.total) * 100 : 0}%` }} />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Tabs navigation={{ param: "tab", defaultValue: "mp" }} value={activeTab} onValueChange={(v) => { setActiveTab(v); }}>
        <TabsList>
          <TabsTrigger value="mp" className="gap-1"><CreditCard className="w-4 h-4" />MP</TabsTrigger>
          <TabsTrigger value="agenda" className="gap-1"><Calendar className="w-4 h-4" />Agenda</TabsTrigger>
          <TabsTrigger value="matriz" className="gap-1"><Boxes className="w-4 h-4" />Matriz anual</TabsTrigger>
          <TabsTrigger value="catalogo" className="gap-1"><Wallet className="w-4 h-4" />Catálogo</TabsTrigger>
          <TabsTrigger value="historico" className="gap-1"><Receipt className="w-4 h-4" />Histórico</TabsTrigger>
        </TabsList>

        {/* MP EGRESOS + RESERVAS TÉCNICAS */}
        <TabsContent value="mp" className="mt-4">
          <MpEgresosTab mes={mes} />
        </TabsContent>

        {/* AGENDA */}
        <TabsContent value="agenda" className="mt-4 space-y-4">
          <AgendaMes
            ejecuciones={ejecuciones as any}
            recurrentes={recurrentes as any}
            deudaSaldos={deudaSaldos}
            onChanged={loadData}
            onOpenDeuda={(rec) => openDeuda(rec as any)}
          />
        </TabsContent>


        {/* MATRIZ */}
        <TabsContent value="matriz" className="mt-4">
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-3 flex-wrap">
              <CardTitle className="text-sm font-heading font-bold uppercase tracking-wider">Matriz anual</CardTitle>
              <div className="flex items-center gap-2">
                <Input
                  placeholder="Buscar concepto o categoría..."
                  value={searchMatriz}
                  onChange={(e) => setSearchMatriz(e.target.value)}
                  className="h-8 w-full sm:w-64 text-xs"
                />
                <Select value={String(matrizYear)} onValueChange={(v) => setMatrizYear(Number(v))}>
                  <SelectTrigger className="w-28 h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[2024, 2025, 2026, 2027].map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="sticky left-0 bg-card min-w-[200px]">Concepto</TableHead>
                      {["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"].map((m, i) => (
                        <TableHead key={i} className="text-center text-xs">{m}</TableHead>
                      ))}
                      <TableHead className="text-right text-xs font-heading uppercase tracking-wider bg-muted/40 sticky right-0">Total año</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(() => {
                      const q = searchMatriz.trim().toLowerCase();
                      const matrizFiltered = q
                        ? recByCategoriaOrdenado
                            .map(([cat, items]) => [cat, items.filter(r =>
                              [r.concepto, r.categoria, r.proveedor, r.responsable]
                                .filter(Boolean).join(" ").toLowerCase().includes(q)
                            )] as [string, typeof items])
                            .filter(([, items]) => items.length > 0)
                        : recByCategoriaOrdenado;
                      return matrizFiltered.map(([cat, items]) => (
                      <>
                        <TableRow key={`h-${cat}`} className="bg-muted/40">
                          <TableCell colSpan={14} className="font-heading font-bold uppercase text-xs tracking-wider">{cat}</TableCell>
                        </TableRow>
                        {items.map(r => {
                          const deuda = deudaSaldos[r.id];
                          const hasDeuda = !!deuda && deuda.saldo > 0;
                          let totalAnual = 0;
                          let monedaRow = r.moneda;
                          for (let mm = 1; mm <= 12; mm++) {
                            const ej = matrizData[r.id]?.[mm];
                            if (ej) {
                              totalAnual += Number(ej.monto_pagado || ej.monto_previsto || 0);
                              if (ej.moneda) monedaRow = ej.moneda;
                            }
                          }
                          return (
                          <TableRow key={r.id} className={hasDeuda ? "border-l-2 border-l-destructive" : ""}>
                            <TableCell className="sticky left-0 bg-card text-sm font-medium">
                              <div className="flex flex-col gap-1">
                                <div className="flex items-center gap-2">
                                  {ambitoBadge(r.ambito)}
                                  <span>{r.concepto}</span>
                                </div>
                                {hasDeuda && (
                                  <button
                                    onClick={() => openDeuda(r)}
                                    className="inline-flex items-center gap-1 text-[11px] text-destructive hover:underline self-start"
                                    title="Ver y gestionar deuda"
                                  >
                                    <CreditCard className="w-3 h-3" />
                                    Debe {fmt(deuda.saldo, deuda.moneda)}
                                  </button>
                                )}
                              </div>
                            </TableCell>
                            {Array.from({ length: 12 }, (_, i) => i + 1).map(mm => {
                              const ej = matrizData[r.id]?.[mm];
                              const monto = ej?.monto_pagado || ej?.monto_previsto || 0;
                              let cls = "text-muted-foreground/40";
                              if (ej?.estado === "pagado") cls = "text-green-500 bg-green-500/5";
                              else if (ej?.estado === "vencido") cls = "text-destructive bg-destructive/5 font-bold";
                              else if (ej?.estado === "parcial") cls = "text-yellow-500 bg-yellow-500/5";
                              else if (ej?.estado === "pendiente") cls = "text-orange-500";
                              const clickable = !!ej && ej.estado !== "omitido";
                              return (
                                <TableCell
                                  key={mm}
                                  className={`text-center text-xs ${cls} ${clickable ? "cursor-pointer hover:bg-primary/10" : ""}`}
                                  onClick={() => { if (clickable && ej) openPagar(ej, r); }}
                                  title={clickable ? "Marcar pago" : undefined}
                                >
                                  {monto > 0 ? Math.round(monto / 1000) + "k" : "—"}
                                </TableCell>
                              );
                            })}
                            <TableCell className="text-right text-xs font-heading font-bold bg-muted/30 sticky right-0">
                              {totalAnual > 0 ? fmt(totalAnual, monedaRow) : "—"}
                            </TableCell>
                          </TableRow>
                        );})}
                      </>
                    ));
                    })()}
                    {(() => {
                      const q = searchMatriz.trim().toLowerCase();
                      const rows = q
                        ? matrizSueltos.filter(s => `${s.categoria} ${s.descripcion}`.toLowerCase().includes(q))
                        : matrizSueltos;
                      if (rows.length === 0) return null;
                      return (
                        <>
                          <TableRow className="bg-muted/40">
                            <TableCell colSpan={14} className="font-heading font-bold uppercase text-xs tracking-wider">
                              Sin catálogo (gastos categorizados sueltos)
                            </TableCell>
                          </TableRow>
                          {rows.map(s => {
                            const total = Object.values(s.meses).reduce((a, b) => a + b, 0);
                            return (
                              <TableRow key={s.key}>
                                <TableCell className="sticky left-0 bg-card text-sm font-medium">
                                  <div className="flex flex-col">
                                    <span>{s.descripcion}</span>
                                    <span className="text-[11px] text-muted-foreground">{s.categoria}</span>
                                  </div>
                                </TableCell>
                                {Array.from({ length: 12 }, (_, i) => i + 1).map(mm => {
                                  const monto = s.meses[mm] || 0;
                                  return (
                                    <TableCell key={mm} className={`text-center text-xs ${monto > 0 ? "text-green-500 bg-green-500/5" : "text-muted-foreground/40"}`}>
                                      {monto > 0 ? Math.round(monto / 1000) + "k" : "—"}
                                    </TableCell>
                                  );
                                })}
                                <TableCell className="text-right text-xs font-heading font-bold bg-muted/30 sticky right-0">
                                  {total > 0 ? fmt(total, s.moneda) : "—"}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </>
                      );
                    })()}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* CATALOGO */}
        <TabsContent value="catalogo" className="mt-4">
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-3 flex-wrap">
              <CardTitle className="text-sm font-heading font-bold uppercase tracking-wider">Catálogo de gastos recurrentes</CardTitle>
              <div className="flex items-center gap-2 flex-wrap">
                <Input
                  placeholder="Buscar concepto, categoría o proveedor..."
                  value={searchCatalogo}
                  onChange={(e) => setSearchCatalogo(e.target.value)}
                  className="h-8 w-full sm:w-72 text-xs"
                />
                <Button size="sm" variant={showArchivados ? "default" : "outline"} className="gap-1 h-8" onClick={() => setShowArchivados(v => !v)} title={showArchivados ? "Ocultar archivados" : "Ver archivados"}>
                  {showArchivados ? <EyeOff className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
                  {showArchivados ? "Ocultar archivados" : `Archivados (${recurrentes.filter(r => !!r.archivado_at).length})`}
                </Button>
                <Button size="sm" variant="gold" className="gap-1" onClick={() => { setEditingRec(null); setRecForm(f => ({ ...f, concepto: "", categoria: "Otros", ambito: "emprendimiento", responsable: "Tay", monto_estimado: "", moneda: "ARS", frecuencia: catalogoTipoTab === "variable" ? "variable" : "mensual", dia_vencimiento: "10", forma_pago_default: "transferencia", proveedor: "", notas: "", activo: true, tipo: catalogoTipoTab, unidad_negocio: "compartido" })); setCatDialogOpen(true); }}>
                  <Plus className="w-4 h-4" /> Nuevo
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Tabs value={catalogoTipoTab} onValueChange={(v) => setCatalogoTipoTab(v as TipoGasto)}>
                <div className="px-4 pt-2">
                  <TabsList>
                    <TabsTrigger value="fijo">
                      Fijos ({recurrentes.filter(r => (r.tipo || "fijo") === "fijo").length})
                    </TabsTrigger>
                    <TabsTrigger value="variable">
                      Variables ({recurrentes.filter(r => r.tipo === "variable").length})
                    </TabsTrigger>
                  </TabsList>
                </div>
                <TabsContent value={catalogoTipoTab} className="mt-2">
                  {(() => {
                    const baseRows = recurrentes
                      .filter(r => (r.tipo || "fijo") === catalogoTipoTab)
                      .filter(r => showArchivados ? !!r.archivado_at : !r.archivado_at);
                    const cats = Array.from(new Set(baseRows.map(r => r.categoria).filter(Boolean))).sort();
                    const filtered = baseRows
                      .filter(r => catAmbitoFilter === "todos" ? true : r.ambito === catAmbitoFilter)
                      .filter(r => catCategoriaFilter === "todas" ? true : r.categoria === catCategoriaFilter)
                      .filter(r => {
                        const q = searchCatalogo.trim().toLowerCase();
                        if (!q) return true;
                        return [r.concepto, r.categoria, r.proveedor, r.responsable]
                          .filter(Boolean).join(" ").toLowerCase().includes(q);
                      });
                    const totalsByAmbito = filtered.reduce((acc, r) => {
                      const key = r.ambito;
                      const monto = Number(r.monto_estimado) || 0;
                      const factor = r.frecuencia === "bimestral" ? 0.5 : r.frecuencia === "trimestral" ? 1/3 : r.frecuencia === "semestral" ? 1/6 : r.frecuencia === "anual" ? 1/12 : 1;
                      acc[key] = (acc[key] || 0) + monto * factor;
                      return acc;
                    }, {} as Record<string, number>);
                    const totalMensual = Object.values(totalsByAmbito).reduce((a, b) => a + b, 0);
                    return (
                      <>
                        <div className="px-4 pb-3 flex flex-wrap items-center gap-2 border-b">
                          <div className="flex gap-1">
                            {(["todos","emprendimiento","personal","mixto"] as const).map(a => (
                              <Button key={a} size="sm" variant={catAmbitoFilter === a ? "default" : "outline"} className="h-7 text-xs capitalize" onClick={() => setCatAmbitoFilter(a)}>
                                {a === "todos" ? "Todos" : a === "emprendimiento" ? "Empresa" : a === "personal" ? "Personal" : "Mixto"}
                              </Button>
                            ))}
                          </div>
                          <div className="flex flex-wrap gap-1">
                            <Button size="sm" variant={catCategoriaFilter === "todas" ? "default" : "outline"} className="h-7 text-xs" onClick={() => setCatCategoriaFilter("todas")}>Todas categorías</Button>
                            {cats.map(c => (
                              <Button key={c} size="sm" variant={catCategoriaFilter === c ? "default" : "outline"} className="h-7 text-xs" onClick={() => setCatCategoriaFilter(c)}>{c}</Button>
                            ))}
                          </div>
                        </div>
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Concepto</TableHead>
                              <TableHead>Categoría</TableHead>
                              <TableHead>Ámbito</TableHead>
                              <TableHead>Frec.</TableHead>
                              <TableHead>Vence día</TableHead>
                              <TableHead>Resp.</TableHead>
                              <TableHead className="text-right">Estimado</TableHead>
                              <TableHead>Activo</TableHead>
                              <TableHead className="w-20">Acción</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filtered.length === 0 && (
                              <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground text-sm py-8">Sin resultados con los filtros aplicados.</TableCell></TableRow>
                            )}
                            {filtered.map(r => (
                              <TableRow key={r.id} className={r.archivado_at ? "opacity-60 bg-muted/30" : (!r.activo ? "opacity-50" : "")}>
                                <TableCell className="font-medium text-sm">
                                  {r.concepto}
                                  {r.archivado_at && <Badge variant="outline" className="ml-2 text-[10px] gap-1"><Archive className="w-3 h-3" />Archivado</Badge>}
                                </TableCell>
                                <TableCell><Badge variant="outline" className="text-xs">{r.categoria}</Badge></TableCell>
                                <TableCell>{ambitoBadge(r.ambito)}</TableCell>
                                <TableCell className="text-xs">{r.frecuencia}</TableCell>
                                <TableCell className="text-xs">{r.dia_vencimiento || "—"}</TableCell>
                                <TableCell className="text-xs text-muted-foreground">{r.responsable || "—"}</TableCell>
                                <TableCell className="text-right text-sm">{fmt(r.monto_estimado, r.moneda)}</TableCell>
                                <TableCell>{r.activo && !r.archivado_at ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : "—"}</TableCell>
                                <TableCell>
                                  <div className="flex gap-1">
                                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEditRec(r)} title="Editar"><Edit2 className="w-3 h-3" /></Button>
                                    {r.archivado_at ? (
                                      <>
                                        <Button size="icon" variant="ghost" className="h-7 w-7 text-green-600" onClick={() => archiveRec(r)} title="Reactivar"><ArchiveRestore className="w-3 h-3" /></Button>
                                        <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => hardDeleteRec(r)} title="Eliminar definitivamente (solo si no tiene historial)"><Trash2 className="w-3 h-3" /></Button>
                                      </>
                                    ) : (
                                      <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground" onClick={() => archiveRec(r)} title="Archivar (conserva historial)"><Archive className="w-3 h-3" /></Button>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                        {filtered.length > 0 && (
                          <div className="px-4 py-3 border-t bg-muted/30 flex flex-wrap items-center justify-between gap-3 text-xs">
                            <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                              <span>{filtered.length} concepto{filtered.length !== 1 ? "s" : ""}</span>
                              {(["emprendimiento","personal","mixto"] as const).map(a => totalsByAmbito[a] ? (
                                <span key={a} className="flex items-center gap-1">{ambitoBadge(a)}<span className="font-mono">{fmt(totalsByAmbito[a])}</span></span>
                              ) : null)}
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-muted-foreground">Total mensual estimado:</span>
                              <span className="font-heading font-bold text-sm">{fmt(totalMensual)}</span>
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </TabsContent>


        {/* HISTORICO (Contable + Cambios) */}
        <TabsContent value="historico" className="mt-4">
          <Tabs defaultValue="contable" onValueChange={(v) => { if (v === "cambios") loadHistorial(); }}>
            <TabsList>
              <TabsTrigger value="contable" className="gap-1"><Receipt className="w-4 h-4" />Contable</TabsTrigger>
              <TabsTrigger value="cambios" className="gap-1"><History className="w-4 h-4" />Cambios</TabsTrigger>
            </TabsList>
            <TabsContent value="contable" className="mt-4">
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-3 flex-wrap">
              <CardTitle className="text-sm font-heading font-bold uppercase tracking-wider">Histórico contable</CardTitle>
              <div className="flex items-center gap-2 flex-wrap">
                <Input
                  placeholder="Buscar descripción, categoría o forma de pago..."
                  value={searchHistorico}
                  onChange={(e) => setSearchHistorico(e.target.value)}
                  className="h-8 w-full sm:w-80 text-xs"
                />
                <Button size="sm" variant="outline" className="h-8 gap-1" onClick={exportGastosCSV}>
                  <Receipt className="w-3 h-3" /> Exportar CSV
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {(() => {
                const q = searchHistorico.trim().toLowerCase();
                const years = Array.from(new Set(gastos.map(g => g.fecha?.slice(0, 4)).filter(Boolean))).sort().reverse();
                const cats = Array.from(new Set(gastos.map(g => g.categoria).filter(Boolean))).sort();
                const filteredG = gastos
                  .filter(g => histYearFilter === "todos" ? true : g.fecha?.startsWith(histYearFilter))
                  .filter(g => histMonthFilter === "todos" ? true : g.fecha?.slice(5, 7) === histMonthFilter)
                  .filter(g => histCategoriaFilter === "todas" ? true : g.categoria === histCategoriaFilter)
                  .filter(g => !q ? true : [g.descripcion, g.categoria, g.subcategoria, g.proveedor, FORMA_PAGO_LABELS[g.forma_pago] || g.forma_pago, g.notas]
                    .filter(Boolean).join(" ").toLowerCase().includes(q));
                const totalMonto = filteredG.reduce((a, g) => a + (Number(g.monto) || 0), 0);
                const visible = filteredG.slice(0, histLimit);
                return (
                  <>
                    <div className="px-4 py-3 flex flex-wrap items-center gap-2 border-b">
                      <Select value={histYearFilter} onValueChange={(v) => { setHistYearFilter(v); setHistLimit(50); }}>
                        <SelectTrigger className="h-8 w-32 text-xs"><SelectValue placeholder="Año" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="todos">Todos los años</SelectItem>
                          {years.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Select value={histMonthFilter} onValueChange={(v) => { setHistMonthFilter(v); setHistLimit(50); }}>
                        <SelectTrigger className="h-8 w-36 text-xs"><SelectValue placeholder="Mes" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="todos">Todos los meses</SelectItem>
                          {["01","02","03","04","05","06","07","08","09","10","11","12"].map(m => (
                            <SelectItem key={m} value={m}>{new Date(2000, Number(m) - 1, 1).toLocaleDateString("es-AR", { month: "long" })}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select value={histCategoriaFilter} onValueChange={(v) => { setHistCategoriaFilter(v); setHistLimit(50); }}>
                        <SelectTrigger className="h-8 w-44 text-xs"><SelectValue placeholder="Categoría" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="todas">Todas las categorías</SelectItem>
                          {cats.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      {(histYearFilter !== "todos" || histMonthFilter !== "todos" || histCategoriaFilter !== "todas") && (
                        <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => { setHistYearFilter("todos"); setHistMonthFilter("todos"); setHistCategoriaFilter("todas"); setHistLimit(50); }}>
                          Limpiar filtros
                        </Button>
                      )}
                    </div>
                    {filteredG.length === 0 ? (
                      <div className="py-12 text-center text-muted-foreground text-sm">No hay movimientos con los filtros aplicados.</div>
                    ) : (
                      <>
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Fecha</TableHead>
                              <TableHead>Categoría</TableHead>
                              <TableHead>Descripción</TableHead>
                              <TableHead>Forma de pago</TableHead>
                              <TableHead>Unidad de negocio</TableHead>
                              <TableHead className="text-right">Monto</TableHead>
                              <TableHead className="w-20">Acción</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {visible.map(g => (
                              <TableRow key={g.id}>
                                <TableCell className="text-xs">{parseDate(g.fecha)!.toLocaleDateString("es-AR")}</TableCell>
                                <TableCell><Badge variant="outline" className="text-xs">{g.categoria}</Badge></TableCell>
                                <TableCell className="text-sm max-w-[300px] truncate">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate">{g.descripcion}</span>
                                    {g.mp_payment_id && (
                                      <Badge variant="secondary" className="text-[10px] h-5 px-1.5 shrink-0" title={`MP ${g.mp_payment_id} · ${g.mp_status ?? ""}`}>MP</Badge>
                                    )}
                                    {g.estado_conciliacion === "pendiente_conciliar" && (
                                      <Badge variant="destructive" className="text-[10px] h-5 px-1.5 shrink-0" title="Pendiente de conciliar">⚠</Badge>
                                    )}
                                    {devolucionesPorGasto[g.id] && (
                                      <Badge className="text-[10px] h-5 px-1.5 shrink-0 bg-orange-500/15 text-orange-500 border-orange-500/30">Devolución</Badge>
                                    )}
                                  </div>
                                  {devolucionesPorGasto[g.id] && (
                                    <div className="flex items-center gap-1 flex-wrap mt-1">
                                      <Badge variant="outline" className="text-[10px] h-5 px-1.5">{devolucionesPorGasto[g.id].alumno_nombre}</Badge>
                                      {devolucionesPorGasto[g.id].evento_nombre && (
                                        <Badge variant="outline" className="text-[10px] h-5 px-1.5">{devolucionesPorGasto[g.id].evento_nombre}</Badge>
                                      )}
                                      {devolucionesPorGasto[g.id].reservation_id && (
                                        <Badge variant="outline" className="text-[10px] h-5 px-1.5">Reserva vinculada</Badge>
                                      )}
                                      <Badge variant="outline" className="text-[10px] h-5 px-1.5">
                                        {g.estado_conciliacion === "conciliado" ? "Conciliado" : "Sin conciliar"}
                                      </Badge>
                                    </div>
                                  )}
                                </TableCell>
                                <TableCell className="text-xs">{FORMA_PAGO_LABELS[g.forma_pago] || g.forma_pago}</TableCell>
                                <TableCell>
                                  <Select value={g.unidad_negocio || "compartido"} onValueChange={(v) => updateUnidadNegocio(g, v as UnidadNegocio)}>
                                    <SelectTrigger className="h-7 text-xs w-[170px]"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                      {UNIDADES_NEGOCIO.map(u => <SelectItem key={u.value} value={u.value} className="text-xs">{u.label}</SelectItem>)}
                                    </SelectContent>
                                  </Select>
                                </TableCell>
                                <TableCell className="text-right font-heading font-bold">{fmt(g.monto, g.moneda)}</TableCell>
                                <TableCell>
                                  <div className="flex gap-1">
                                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openHistoricoEdit(g)} title="Editar"><Edit2 className="w-3 h-3" /></Button>
                                    {devolucionesPorGasto[g.id] ? (
                                      <Button size="icon" variant="ghost" className="h-7 w-7 text-orange-500" onClick={() => desvincularDevolucion(g)} title="Desvincular devolución (el gasto se conserva)"><Link2Off className="w-3 h-3" /></Button>
                                    ) : (
                                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => abrirVincularDevolucion(g)} title="Vincular como devolución de un participante"><RotateCcw className="w-3 h-3" /></Button>
                                    )}
                                    <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => deleteHistorico(g)} title="Eliminar"><Trash2 className="w-3 h-3" /></Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                        <div className="px-4 py-3 border-t bg-muted/30 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="text-muted-foreground">
                            Mostrando <span className="font-semibold text-foreground">{visible.length}</span> de <span className="font-semibold text-foreground">{filteredG.length}</span> movimiento{filteredG.length !== 1 ? "s" : ""}
                          </div>
                          <div className="flex items-center gap-3">
                            {visible.length < filteredG.length && (
                              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setHistLimit(l => l + 50)}>Cargar 50 más</Button>
                            )}
                            <div className="flex items-center gap-2">
                              <span className="text-muted-foreground">Total filtrado:</span>
                              <span className="font-heading font-bold text-sm">{fmt(totalMonto)}</span>
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </>
                );
              })()}
            </CardContent>
          </Card>
            </TabsContent>

            <TabsContent value="cambios" className="mt-4">
              <Card>
                <CardHeader className="pb-3 flex flex-row items-center justify-between gap-3 flex-wrap">
                  <div>
                    <CardTitle className="text-sm font-heading font-bold uppercase tracking-wider flex items-center gap-2">
                      <History className="w-4 h-4" /> Historial de cambios
                    </CardTitle>
                    <p className="text-xs text-muted-foreground mt-1">
                      Toda creación, edición, archivado, pago y eliminación sobre gastos, deudas y catálogo queda registrada acá.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      placeholder="Buscar usuario, acción, concepto..."
                      value={historialSearch}
                      onChange={(e) => setHistorialSearch(e.target.value)}
                      className="h-8 w-full sm:w-80 text-xs"
                    />
                    <Button size="sm" variant="outline" className="h-8 gap-1" onClick={loadHistorial}>
                      <RefreshCw className="w-3 h-3" /> Refrescar
                    </Button>
                    <Button size="sm" variant="outline" className="h-8 gap-1" onClick={exportHistorialCSV} disabled={historial.length === 0}>
                      <Receipt className="w-3 h-3" /> Exportar CSV
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {historialLoading ? (
                    <div className="text-center py-10 text-muted-foreground text-sm animate-pulse">Cargando historial...</div>
                  ) : historial.length === 0 ? (
                    <div className="text-center py-10 text-muted-foreground text-sm">
                      Sin registros. A partir de ahora todas las acciones nuevas quedan acá.
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-40">Fecha</TableHead>
                          <TableHead>Usuario</TableHead>
                          <TableHead>Acción</TableHead>
                          <TableHead>Entidad</TableHead>
                          <TableHead>Detalle</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {historial
                          .filter(h => {
                            const q = historialSearch.trim().toLowerCase();
                            if (!q) return true;
                            const det = JSON.stringify(h.details || {}).toLowerCase();
                            return [h.user_email, h.action, h.entity_type, det].filter(Boolean).join(" ").toLowerCase().includes(q);
                          })
                          .map(h => {
                            const after = h.details?.after || {};
                            const before = h.details?.before || {};
                            const obj = after || before;
                            const label = obj?.concepto || obj?.descripcion || obj?.proveedor || h.entity_id?.slice(0, 8) || "—";
                            const monto = obj?.monto ?? obj?.monto_estimado ?? obj?.monto_previsto;
                            const moneda = obj?.moneda || "ARS";
                            const actionColor =
                              h.action.startsWith("eliminar") ? "bg-destructive/15 text-destructive border-destructive/30" :
                              h.action.startsWith("archivar") ? "bg-orange-500/15 text-orange-500 border-orange-500/30" :
                              h.action.startsWith("crear") ? "bg-green-500/15 text-green-500 border-green-500/30" :
                              "bg-blue-500/15 text-blue-500 border-blue-500/30";
                            return (
                              <TableRow key={h.id}>
                                <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                                  {new Date(h.created_at).toLocaleString("es-AR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                                </TableCell>
                                <TableCell className="text-xs">
                                  <div className="font-medium">{h.user_email || "Sistema"}</div>
                                  <div className="text-[10px] text-muted-foreground">{h.user_role}</div>
                                </TableCell>
                                <TableCell><Badge variant="outline" className={`text-[10px] ${actionColor}`}>{h.action.replace(/_/g, " ")}</Badge></TableCell>
                                <TableCell className="text-xs text-muted-foreground">{h.entity_type.replace("gastos_", "")}</TableCell>
                                <TableCell className="text-xs">
                                  <div className="font-medium">{label}</div>
                                  {monto != null && <div className="text-muted-foreground">{fmt(Number(monto), moneda)}</div>}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </TabsContent>

      </Tabs>

      {/* DIALOG: Catálogo */}
      <Dialog open={catDialogOpen} onOpenChange={(o) => { setCatDialogOpen(o); if (!o) { setEditingRec(null); resetRecForm(); } }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editingRec ? "Editar concepto" : "Nuevo concepto recurrente"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Concepto</Label>
              <Input value={recForm.concepto} onChange={(e) => setRecForm(f => ({ ...f, concepto: e.target.value }))} placeholder="Ej: Alquiler Oficina" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Tipo de gasto (pestaña)</Label>
              <Select value={recForm.tipo} onValueChange={(v) => setRecForm(f => ({ ...f, tipo: v as TipoGasto }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="fijo">Fijo (importe y frecuencia conocidos)</SelectItem>
                  <SelectItem value="variable">Variable (monto/frecuencia cambian)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Categoría</Label>
                <Select value={recForm.categoria} onValueChange={(v) => setRecForm(f => ({ ...f, categoria: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIAS.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Ámbito</Label>
                <Select value={recForm.ambito} onValueChange={(v) => setRecForm(f => ({ ...f, ambito: v as Ambito }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="emprendimiento">Emprendimiento</SelectItem>
                    <SelectItem value="personal">Personal</SelectItem>
                    <SelectItem value="mixto">Mixto</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Unidad de negocio</Label>
                <Select value={recForm.unidad_negocio} onValueChange={(v) => setRecForm(f => ({ ...f, unidad_negocio: v as UnidadNegocio }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {UNIDADES_NEGOCIO.map(u => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Moneda</Label>
                <Select value={recForm.moneda} onValueChange={(v) => setRecForm(f => ({ ...f, moneda: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ARS">$ ARS</SelectItem>
                    <SelectItem value="USD">US$ USD</SelectItem>
                    <SelectItem value="EUR">€ EUR</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Monto estimado</Label>
                <Input type="number" value={recForm.monto_estimado} onChange={(e) => setRecForm(f => ({ ...f, monto_estimado: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Día venc.</Label>
                <Input type="number" min={1} max={31} value={recForm.dia_vencimiento} onChange={(e) => setRecForm(f => ({ ...f, dia_vencimiento: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Frecuencia</Label>
                <Select value={recForm.frecuencia} onValueChange={(v) => setRecForm(f => ({ ...f, frecuencia: v as Frecuencia }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mensual">Mensual</SelectItem>
                    <SelectItem value="bimestral">Bimestral</SelectItem>
                    <SelectItem value="trimestral">Trimestral</SelectItem>
                    <SelectItem value="semestral">Semestral</SelectItem>
                    <SelectItem value="anual">Anual</SelectItem>
                    <SelectItem value="variable">Variable</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Responsable</Label>
                <Select value={recForm.responsable} onValueChange={(v) => setRecForm(f => ({ ...f, responsable: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Tay">Tay</SelectItem>
                    <SelectItem value="Clau">Clau</SelectItem>
                    <SelectItem value="Ambos">Ambos</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Forma de pago habitual</Label>
              <Select value={recForm.forma_pago_default} onValueChange={(v) => setRecForm(f => ({ ...f, forma_pago_default: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{FORMA_PAGO_OPTS.map(o => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Modalidad de pago</Label>
              <Select value={recForm.modalidad_pago} onValueChange={(v) => setRecForm(f => ({ ...f, modalidad_pago: v as ModalidadPago }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="anticipado">Anticipado (se paga dentro del mismo mes)</SelectItem>
                  <SelectItem value="vencido">Vencido (se paga el mes siguiente)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Proveedor (opcional)</Label>
              <Input value={recForm.proveedor} onChange={(e) => setRecForm(f => ({ ...f, proveedor: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Notas</Label>
              <Textarea rows={2} value={recForm.notas} onChange={(e) => setRecForm(f => ({ ...f, notas: e.target.value }))} />
            </div>
            <div className="flex items-start gap-3">
              <Switch checked={recForm.activo} onCheckedChange={(v) => setRecForm(f => ({ ...f, activo: v }))} />
              <div className="space-y-0.5">
                <Label className="text-xs">Activo</Label>
                <p className="text-[11px] text-muted-foreground">
                  Genera ejecuciones automáticamente según la frecuencia configurada
                  ({recForm.frecuencia === "variable" ? "todos los meses en que corresponda" : recForm.frecuencia}).
                  Si lo apagás, deja de generar nuevas ejecuciones pero conserva el historial.
                </p>
              </div>
            </div>
            <Button onClick={saveRec} className="w-full" variant="gold">{editingRec ? "Guardar" : "Crear concepto"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* DIALOG: Pagar */}
      <Dialog open={pagoDialogOpen} onOpenChange={(o) => { setPagoDialogOpen(o); if (!o) { setEditingPagoId(null); setPagos([]); } }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editingPagoId ? "Editar pago" : "Registrar pago"}</DialogTitle></DialogHeader>
          {payingEjec && (() => {
            const totalPagado = pagos.reduce((s, p) => s + Number(p.monto || 0), 0);
            const previstoOriginal = payingEjec.ejec.monto_previsto || 0;
            const previsto = prevPeriodInfo?.total ?? previstoOriginal;
            const restante = Math.max(previsto - totalPagado, 0);
            return (
              <div className="space-y-3">
                <div className="p-3 rounded-md bg-muted/40 space-y-1">
                  <div className="font-heading font-bold">{payingEjec.rec.concepto}</div>
                  <div className="text-xs text-muted-foreground">
                    {payingEjec.rec.categoria} · {monthLabel(payingEjec.ejec.mes)} · vence {payingEjec.ejec.fecha_vencimiento ? parseDate(payingEjec.ejec.fecha_vencimiento)!.toLocaleDateString("es-AR") : "—"}
                  </div>
                  <div className="flex gap-3 text-xs pt-1 flex-wrap">
                    <span>Previsto: <b>{fmt(previsto, payingEjec.ejec.moneda)}</b></span>
                    <span className="text-green-500">Pagado: <b>{fmt(totalPagado, payingEjec.ejec.moneda)}</b></span>
                    <span className={restante > 0 ? "text-orange-500" : "text-muted-foreground"}>Resta: <b>{fmt(restante, payingEjec.ejec.moneda)}</b></span>
                  </div>
                  {prevPeriodInfo ? (
                    <div className="text-[11px] text-muted-foreground italic pt-0.5">
                      Basado en lo pagado en {monthLabel(prevPeriodInfo.mes)} ({fmt(prevPeriodInfo.total, payingEjec.ejec.moneda)}). Estimado original: {fmt(previstoOriginal, payingEjec.ejec.moneda)}.
                    </div>
                  ) : (
                    <div className="text-[11px] text-muted-foreground italic pt-0.5">
                      Sin pagos previos: se usa el monto estimado del concepto.
                    </div>
                  )}
                </div>

                {pagos.length > 0 && (
                  <div className="border rounded-md divide-y">
                    <div className="px-3 py-2 text-xs font-heading font-bold uppercase tracking-wider text-muted-foreground bg-muted/30">Pagos registrados</div>
                    {pagos.map(p => (
                      <div key={p.id} className={`p-2.5 flex items-center justify-between gap-2 text-sm ${editingPagoId === p.id ? "bg-primary/5" : ""}`}>
                        <div className="min-w-0 flex-1">
                          <div className="font-medium flex items-center gap-2">
                            {fmt(p.monto, payingEjec.ejec.moneda)}
                            <span className="text-xs text-muted-foreground font-normal">· {FORMA_PAGO_LABELS[p.forma_pago] || p.forma_pago}</span>
                            {p.es_excedente && <Badge variant="outline" className="text-[10px] border-yellow-500/40 text-yellow-500">Excedente</Badge>}
                          </div>
                          <div className="text-xs text-muted-foreground">{parseDate(p.fecha)!.toLocaleDateString("es-AR")}{p.motivo_excedente ? ` · ${p.motivo_excedente}` : ""}{p.notas ? ` · ${p.notas}` : ""}</div>
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => startEditPago(p)} title="Editar"><Edit2 className="w-3 h-3" /></Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => deletePago(p.id)} title="Eliminar"><Trash2 className="w-3 h-3" /></Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="border rounded-md p-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-heading font-bold uppercase tracking-wider text-muted-foreground">
                      {editingPagoId ? "Editando pago" : pagoForm.es_excedente ? "Pagado de más" : (pagos.length > 0 ? "Agregar otro pago" : "Nuevo pago")}
                    </div>
                    {!editingPagoId && (
                      <Button
                        type="button"
                        size="sm"
                        variant={pagoForm.es_excedente ? "default" : "outline"}
                        className="h-7 text-[11px]"
                        onClick={() => setPagoForm(f => ({ ...f, es_excedente: !f.es_excedente, motivo_excedente: "" }))}
                      >
                        {pagoForm.es_excedente ? "Cancelar excedente" : "+ Pagado de más"}
                      </Button>
                    )}
                  </div>

                  {!editingPagoId && !pagoForm.es_excedente && (
                    <div className="space-y-1">
                      <Label className="text-xs">Ajustar monto previsto (opcional)</Label>
                      <Input
                        type="number"
                        value={pagoForm.nuevo_previsto}
                        onChange={(e) => setPagoForm(f => ({ ...f, nuevo_previsto: e.target.value }))}
                        placeholder={`Actual: ${previstoOriginal}`}
                      />
                      <p className="text-[10px] text-muted-foreground">Si el costo real cambió este mes, ajustá el previsto antes de confirmar el pago.</p>
                      {Number(pagoForm.nuevo_previsto) > 0 && Number(pagoForm.nuevo_previsto) !== previstoOriginal && (
                        <label className="flex items-start gap-2 pt-2 cursor-pointer">
                          <input
                            type="checkbox"
                            className="mt-0.5 accent-primary"
                            checked={pagoForm.sync_catalogo}
                            onChange={(e) => setPagoForm(f => ({ ...f, sync_catalogo: e.target.checked }))}
                          />
                          <span className="text-[11px] leading-snug">
                            Actualizar también el <b>catálogo</b> (próximas cuotas heredarán <b>{fmt(Number(pagoForm.nuevo_previsto), payingEjec.ejec.moneda)}</b>).
                            <br/>
                            <span className="text-muted-foreground">Desactivá si es un cambio excepcional de este mes.</span>
                          </span>
                        </label>
                      )}
                    </div>
                  )}

                  {pagoForm.es_excedente && (
                    <div className="space-y-1">
                      <Label className="text-xs">Motivo del excedente</Label>
                      <Input
                        value={pagoForm.motivo_excedente}
                        onChange={(e) => setPagoForm(f => ({ ...f, motivo_excedente: e.target.value }))}
                        placeholder="Ej: Aumento valor hora"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Monto {pagoForm.es_excedente && "extra"}</Label>
                      <Input type="number" value={pagoForm.monto} onChange={(e) => setPagoForm(f => ({ ...f, monto: e.target.value }))} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Fecha</Label>
                      <Input type="date" value={pagoForm.fecha} onChange={(e) => setPagoForm(f => ({ ...f, fecha: e.target.value }))} />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Forma de pago</Label>
                    <Select value={pagoForm.forma_pago} onValueChange={(v) => setPagoForm(f => ({ ...f, forma_pago: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{FORMA_PAGO_OPTS.map(o => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Notas (opcional)</Label>
                    <Textarea rows={2} value={pagoForm.notas} onChange={(e) => setPagoForm(f => ({ ...f, notas: e.target.value }))} />
                  </div>
                  <div className="flex gap-2">
                    {editingPagoId && <Button variant="outline" className="flex-1" onClick={cancelEditPago}>Cancelar</Button>}
                    <Button onClick={confirmarPago} variant="gold" className="flex-1">
                      {editingPagoId ? "Guardar cambios" : pagoForm.es_excedente ? "Registrar excedente" : "Confirmar pago"}
                    </Button>
                  </div>
                </div>

                <Button variant="ghost" className="w-full" onClick={() => setPagoDialogOpen(false)}>Cerrar</Button>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* DIALOG: Deuda */}
      {/* DIALOG: Nueva deuda rápida */}
      <Dialog open={quickDeudaOpen} onOpenChange={setQuickDeudaOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading uppercase tracking-wider">Nueva deuda</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            <div>
              <Label className="text-xs">Concepto del catálogo</Label>
              <Select value={quickDeudaRecId} onValueChange={setQuickDeudaRecId}>
                <SelectTrigger><SelectValue placeholder="Elegí un concepto..." /></SelectTrigger>
                <SelectContent>
                  {recurrentes
                    .filter(r => !r.archivado_at)
                    .sort((a, b) => a.concepto.localeCompare(b.concepto))
                    .map(r => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.concepto} <span className="text-muted-foreground text-xs">— {r.categoria}</span>
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground mt-1">
                Si no está en la lista, primero agregalo en <b>Catálogo → Nuevo</b>.
              </p>
            </div>
            <div>
              <Label className="text-xs">Tipo de movimiento</Label>
              <Select value={quickDeudaTipo} onValueChange={(v) => setQuickDeudaTipo(v as any)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cargo">Cargo (suma a la deuda)</SelectItem>
                  <SelectItem value="pago">Pago (resta de la deuda)</SelectItem>
                  <SelectItem value="ajuste">Ajuste manual</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setQuickDeudaOpen(false)}>Cancelar</Button>
              <Button variant="gold" onClick={confirmQuickDeuda} disabled={!quickDeudaRecId}>Continuar</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={deudaDialogOpen} onOpenChange={(o) => { setDeudaDialogOpen(o); if (!o) { setDeudaRec(null); setEditingDeudaMovId(null); } }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-destructive" />
              Deuda — {deudaRec?.concepto}
            </DialogTitle>
          </DialogHeader>
          {deudaRec && (
            <div className="space-y-3">
              {/* Resumen */}
              {deudaDetalle && (
                <div className="p-3 rounded-md bg-muted/40 space-y-1.5">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Saldo actual</span>
                    <span className={`font-heading font-bold text-lg ${deudaDetalle.saldo > 0 ? "text-destructive" : "text-green-500"}`}>
                      {fmt(deudaDetalle.saldo, deudaDetalle.moneda)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[11px] text-muted-foreground pt-1 border-t border-border/50">
                    <div>Auto (cuotas vencidas): <b className="text-foreground">{fmt(deudaDetalle.automatica, deudaDetalle.moneda)}</b></div>
                    <div>+ Cargos manuales: <b className="text-foreground">{fmt(deudaDetalle.cargos, deudaDetalle.moneda)}</b></div>
                    <div>± Ajustes: <b className="text-foreground">{fmt(deudaDetalle.ajustes, deudaDetalle.moneda)}</b></div>
                    <div>− Pagos a deuda: <b className="text-green-500">{fmt(deudaDetalle.pagos, deudaDetalle.moneda)}</b></div>
                  </div>
                </div>
              )}

              {/* Historial movimientos manuales */}
              {deudaMovs.length > 0 && (
                <div className="border rounded-md divide-y">
                  <div className="px-3 py-2 text-xs font-heading font-bold uppercase tracking-wider text-muted-foreground bg-muted/30">
                    Movimientos manuales
                  </div>
                  {deudaMovs.map(m => {
                    const tipoLabel = m.tipo === "pago" ? "Pago" : m.tipo === "cargo" ? "Cargo" : "Ajuste";
                    const color = m.tipo === "pago" ? "text-green-500" : m.tipo === "cargo" ? "text-destructive" : "text-yellow-500";
                    return (
                      <div key={m.id} className={`p-2.5 flex items-center justify-between gap-2 text-sm ${editingDeudaMovId === m.id ? "bg-primary/5" : ""}`}>
                        <div className="min-w-0 flex-1">
                          <div className="font-medium flex items-center gap-2">
                            <Badge variant="outline" className={`text-[10px] ${color}`}>{tipoLabel}</Badge>
                            <span className={color}>{m.tipo === "pago" ? "−" : "+"}{fmt(m.monto, deudaDetalle?.moneda || "ARS")}</span>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {parseDate(m.fecha)!.toLocaleDateString("es-AR")}
                            {m.forma_pago ? ` · ${FORMA_PAGO_LABELS[m.forma_pago] || m.forma_pago}` : ""}
                            {m.concepto ? ` · ${m.concepto}` : ""}
                            {m.notas ? ` · ${m.notas}` : ""}
                          </div>
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => startEditDeudaMov(m)} title="Editar"><Edit2 className="w-3 h-3" /></Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => deleteDeudaMov(m.id)} title="Eliminar"><Trash2 className="w-3 h-3" /></Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Formulario */}
              <div className="border rounded-md p-3 space-y-3">
                <div className="text-xs font-heading font-bold uppercase tracking-wider text-muted-foreground">
                  {editingDeudaMovId ? "Editando movimiento" : "Nuevo movimiento"}
                </div>
                {!editingDeudaMovId && (
                  <div className="space-y-1">
                    <Label className="text-xs">Tipo</Label>
                    <Select value={deudaForm.tipo} onValueChange={(v) => setDeudaForm(f => ({ ...f, tipo: v as any }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pago">Pago a deuda (resta saldo, genera asiento)</SelectItem>
                        <SelectItem value="cargo">Cargo (suma deuda: intereses, deuda inicial)</SelectItem>
                        <SelectItem value="ajuste">Ajuste (corregir diferencia con el banco)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Monto</Label>
                    <Input type="number" value={deudaForm.monto} onChange={(e) => setDeudaForm(f => ({ ...f, monto: e.target.value }))} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Fecha</Label>
                    <Input type="date" value={deudaForm.fecha} onChange={(e) => setDeudaForm(f => ({ ...f, fecha: e.target.value }))} className="text-foreground [color-scheme:dark]" />
                  </div>
                </div>
                {deudaForm.tipo === "pago" && (
                  <div className="space-y-1">
                    <Label className="text-xs">Forma de pago</Label>
                    <Select value={deudaForm.forma_pago} onValueChange={(v) => setDeudaForm(f => ({ ...f, forma_pago: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{FORMA_PAGO_OPTS.map(o => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                )}
                {deudaForm.tipo !== "pago" && (
                  <div className="space-y-1">
                    <Label className="text-xs">Concepto (opcional)</Label>
                    <Input value={deudaForm.concepto} onChange={(e) => setDeudaForm(f => ({ ...f, concepto: e.target.value }))} placeholder="Ej: Intereses mes 10" />
                  </div>
                )}
                <div className="space-y-1">
                  <Label className="text-xs">Notas (opcional)</Label>
                  <Textarea rows={2} value={deudaForm.notas} onChange={(e) => setDeudaForm(f => ({ ...f, notas: e.target.value }))} />
                </div>
                <div className="flex gap-2">
                  {editingDeudaMovId && <Button variant="outline" className="flex-1" onClick={cancelEditDeudaMov}>Cancelar</Button>}
                  <Button onClick={confirmarDeudaMov} variant="gold" className="flex-1">
                    {editingDeudaMovId ? "Guardar cambios" : "Confirmar"}
                  </Button>
                </div>
              </div>

              <Button variant="ghost" className="w-full" onClick={() => setDeudaDialogOpen(false)}>Cerrar</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default SuperAdminGastos;
