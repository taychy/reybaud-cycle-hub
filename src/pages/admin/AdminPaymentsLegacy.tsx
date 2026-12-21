import ContinuityReviewsPanel from "@/components/admin/ContinuityReviewsPanel";
import { useState, useEffect, useMemo, Fragment } from "react";
import { formatPrice } from "@/lib/currency";
import { PAYMENT_METHODS, getPaymentMethodLabel } from "@/lib/paymentMethods";
import { useSearchParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Search, Filter, CheckCircle, Eye, Pencil, Send, CreditCard,
  FileText, Bell, RefreshCw, X, DollarSign, Clock, AlertTriangle, CheckCheck,
  ChevronDown, ChevronUp, ArrowUp, ArrowDown, ArrowUpDown, FlaskConical, XCircle
} from "lucide-react";
import { RegisterPaymentModal } from "@/components/admin/RegisterPaymentModal";
import { BillingInvoiceLauncher } from "@/components/admin/BillingInvoiceLauncher";
import { getEffectiveSubStatus } from "@/lib/subscriptionStatus";
import { endOfCalendarMonth, startOfCalendarMonth } from "@/lib/subscriptionPeriod";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import EventPaymentsTab from "@/components/admin/EventPaymentsTab";
import MpMovementsTab from "@/components/admin/MpMovementsTab";
import MpPreapprovalsTab from "@/components/admin/MpPreapprovalsTab";
import DeudoresTab from "@/components/admin/DeudoresTab";
import StorePaymentsTab from "@/components/admin/StorePaymentsTab";
import TurneraPaymentsTab from "@/components/admin/TurneraPaymentsTab";
import InconsistenciasTab from "@/components/admin/InconsistenciasTab";
import { subscriptionAmount } from "@/lib/subscriptionAmount";



type Suscripcion = {
  id: string;
  alumno_id: string;
  plan_id: string;
  estado: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  mp_status: string | null;
  mp_payment_id: string | null;
  metodo_pago: string;
  origen_registro: string;
  notas: string | null;
  created_at: string;
  updated_at: string;
  auto_renovacion: boolean;
  auto_cobro_activo?: boolean | null;
  mp_preapproval_id?: string | null;
  mp_preapproval_status?: string | null;
  chequeado_admin?: boolean;
  chequeado_admin_at?: string | null;
  cancelada_at?: string | null;
  cancelada_motivo?: string | null;

  alumnos: {
    id: string;
    nombre: string;
    apellido: string | null;
    email: string;
    telefono: string | null;
    sede_id: string | null;
  } | null;
  planes: {
    id: string;
    nombre: string;
    precio: number;
    moneda: string;
    frecuencia: string;
  } | null;
};

type ManualPaymentData = {
  observaciones: string;
  metodo: string;
  fecha_pago: string;
  fecha_fin: string;
};

const ESTADO_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  activa: { label: "Pagado", variant: "default" },
  pendiente: { label: "Por cobrar", variant: "secondary" },
  pendiente_verificacion: { label: "Informado", variant: "outline" },
  conciliado: { label: "Conciliado", variant: "default" },
  vencida: { label: "Vencido", variant: "destructive" },
  cancelada: { label: "Cancelado", variant: "destructive" },
};

const PAID_ORIGEN = ["automatico", "cargado_admin"];



const getPaymentStatus = (sub: Suscripcion): string => {
  // 1) Cancelada → cancelado (independiente del cálculo efectivo)
  if (sub.estado === "cancelada") return "cancelado";
  if (sub.estado === "conciliado") return "conciliado";

  // 2) Caso especial: vencida con origen "pagado" (cobro confirmado pero período vencido)
  //    se sigue contando como pagado dentro de su período. La aplicación del período
  //    se hace por separado en el KPI.
  if (sub.estado === "vencida" && PAID_ORIGEN.includes(sub.origen_registro)) return "pagado";

  // 3) Para el resto, usamos getEffectiveSubStatus (mismo motor que ve el alumno)
  const eff = getEffectiveSubStatus({
    estado: sub.estado,
    fecha_fin: sub.fecha_fin,
    cancelada_at: null, // ya manejamos cancelada arriba
  });

  switch (eff) {
    case "activa": return "pagado";
    case "pendiente_verificacion": return "informado";
    case "pendiente": return "por_cobrar";
    case "pago_pendiente": return "por_cobrar"; // día 1-5 del mes siguiente: gracia
    case "acceso_pausado": return "vencido";    // después del día 5 sin pago
    case "vencida": return "vencido";
    case "cancelada": return "cancelado";
    case "pausa": return "cancelado";
    default: return eff;
  }
};

// "YYYY-MM" del mes actual para default del filtro de período
const currentPeriodKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

// Devuelve true si la sub pertenece al período (mes) elegido. "all" = sin filtro.
// Una sub pertenece al período si su cobertura (fecha_fin/fecha_inicio) cae ahí,
// O si fue creada/registrada ese mes (cubre pagos adelantados del próximo período).
const subInPeriod = (sub: Suscripcion, periodo: string): boolean => {
  if (periodo === "all") return true;
  const coverage = sub.fecha_fin || sub.fecha_inicio;
  if (coverage && coverage.substring(0, 7) === periodo) return true;
  const created = sub.created_at ? sub.created_at.substring(0, 7) : null;
  if (created && created === periodo) return true;
  return false;
};

const getStatusBadge = (status: string) => {
  const map: Record<string, { label: string; className: string }> = {
    pagado: { label: "Pagado", className: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30" },
    por_cobrar: { label: "Por cobrar", className: "bg-amber-500/15 text-amber-700 border-amber-500/30" },
    informado: { label: "Informado", className: "bg-blue-500/15 text-blue-700 border-blue-500/30" },
    conciliado: { label: "Conciliado", className: "bg-teal-500/15 text-teal-700 border-teal-500/30" },
    vencido: { label: "Vencido", className: "bg-red-500/15 text-red-700 border-red-500/30" },
    cancelado: { label: "Cancelado", className: "bg-muted text-muted-foreground border-border" },
  };
  const info = map[status] || { label: status, className: "" };
  return <Badge variant="outline" className={info.className}>{info.label}</Badge>;
};

const getMethodDisplay = (sub: Suscripcion) => {
  const methodLabel = getPaymentMethodLabel(sub.metodo_pago);

  // "Otro" detail: extract free text from notas if present
  const isOtro = (sub.metodo_pago || "").toLowerCase() === "otro";
  const otherDetail = (() => {
    if (!isOtro || !sub.notas) return null;
    const m = sub.notas.match(/Otro medio informado por alumno:\s*(.+)/i);
    return m ? m[1].trim() : sub.notas.trim();
  })();

  // Detect auto-renewal pending charge (created by cron, no payment yet)
  const isAutoRenewalPending =
    sub.origen_registro === "automatico" &&
    sub.estado === "pendiente" &&
    !(sub as any).mp_payment_id &&
    ((sub.metodo_pago || "").toLowerCase() === "pendiente" ||
      (sub.metodo_pago || "").toLowerCase() === "efectivo");

  if (isAutoRenewalPending) {
    // Honest label: only "Renovación automática" if MP preapproval is actually authorized.
    const preapprovalAuthorized =
      !!sub.mp_preapproval_id &&
      (sub.mp_preapproval_status || "").toLowerCase() === "authorized";
    if (preapprovalAuthorized) {
      return { method: "Renovación automática", origin: "Pendiente de cobro" };
    }
    return { method: "Pendiente de cobro manual", origin: "Sin autorización de MP — avisar al alumno" };
  }

  // Primary line: WHO reported the payment (= origin)
  const originPrimaryMap: Record<string, string> = {
    automatico: "Mercado Pago (automático)",
    informado_alumno: "Informado por alumno",
    cargado_admin: "Cargado por admin",
  };
  const primary = originPrimaryMap[sub.origen_registro] || methodLabel;

  // Secondary line: HOW (the actual medium)
  let secondary: string;
  if (sub.origen_registro === "automatico") {
    secondary = "Pasarela MP";
  } else if (isOtro && otherDetail) {
    secondary = `Otro: ${otherDetail}`;
  } else {
    secondary = methodLabel;
  }

  return { method: primary, origin: secondary };
};

// formatPrice imported from @/lib/currency

const formatDate = (d: string | null) => {
  if (!d) return "—";
  // Fechas planas "YYYY-MM-DD" se parsean sin drift de zona horaria.
  // Timestamps ISO con "T" se formatean en TZ Argentina.
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const [y, m, day] = d.split("-").map(Number);
    return new Date(y, m - 1, day).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
  }
  return new Date(d).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" });
};

const AdminPayments = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [suscripciones, setSuscripciones] = useState<Suscripcion[]>([]);
  const [sedes, setSedes] = useState<{ id: string; nombre: string }[]>([]);
  const [planes, setPlanes] = useState<{ id: string; nombre: string }[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters - initialize from URL params
  const [filterEstado, setFilterEstado] = useState(searchParams.get("estado") || "todos");
  const [filterPlan, setFilterPlan] = useState("todos");
  const [filterSede, setFilterSede] = useState("todos");
  const [filterMetodo, setFilterMetodo] = useState("todos");
  const [filterAlumno, setFilterAlumno] = useState("");
  const [filterFechaDesde, setFilterFechaDesde] = useState("");
  const [filterFechaHasta, setFilterFechaHasta] = useState("");
  const [filterPeriodo, setFilterPeriodo] = useState<string>(currentPeriodKey());
  const [filterChequeo, setFilterChequeo] = useState<string>(searchParams.get("chequeo") || "todos");


  // Expandable rows
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  // Sorting
  type SortKey = "alumno" | "plan" | "vencimiento" | "estado" | "metodo" | "operacion";
  const [sortKey, setSortKey] = useState<SortKey>("operacion");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir(key === "vencimiento" || key === "operacion" ? "desc" : "asc"); }
  };
  const SortIcon = ({ k }: { k: SortKey }) => {
    if (sortKey !== k) return <ArrowUpDown className="w-3 h-3 inline ml-1 opacity-50" />;
    return sortDir === "asc"
      ? <ArrowUp className="w-3 h-3 inline ml-1" />
      : <ArrowDown className="w-3 h-3 inline ml-1" />;
  };

  // Dialogs
  const [confirmAction, setConfirmAction] = useState<{ type: string; sub: Suscripcion } | null>(null);
  const [editFechaDialog, setEditFechaDialog] = useState<Suscripcion | null>(null);
  const [editFechaValue, setEditFechaValue] = useState("");
  const [manualPayDialog, setManualPayDialog] = useState<Suscripcion | null>(null);
  const [manualPayData, setManualPayData] = useState<ManualPaymentData>({ observaciones: "", metodo: "efectivo", fecha_pago: new Date().toISOString().split("T")[0], fecha_fin: "" });
  const [recordatorioDialog, setRecordatorioDialog] = useState<Suscripcion | null>(null);
  const [recordatorioMsg, setRecordatorioMsg] = useState("");
  const [showRegisterPayment, setShowRegisterPayment] = useState(false);
  // Correct method dialog (for student-reported payments)
  const [correctMethodDialog, setCorrectMethodDialog] = useState<Suscripcion | null>(null);
  const [correctMethodValue, setCorrectMethodValue] = useState("efectivo");
  // Reject pending payment dialog
  const [rejectDialog, setRejectDialog] = useState<Suscripcion | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  // Simulate auto-renewal failure (super admin only)
  const [simulateDialog, setSimulateDialog] = useState<Suscripcion | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { data } = await supabase.from("admin_profiles").select("role").eq("user_id", session.user.id).maybeSingle();
      setIsSuperAdmin(data?.role === "super_admin");
    })();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    const [subsRes, sedesRes, planesRes] = await Promise.all([
      supabase
        .from("suscripciones")
        .select("*, alumnos(id, nombre, apellido, email, telefono, sede_id), planes(id, nombre, precio, moneda, frecuencia)")
        .order("created_at", { ascending: false }),
      supabase.from("sedes").select("id, nombre").eq("activa", true),
      supabase.from("planes").select("id, nombre"),
    ]);
    if (subsRes.data) setSuscripciones(subsRes.data as unknown as Suscripcion[]);
    if (sedesRes.data) setSedes(sedesRes.data);
    if (planesRes.data) setPlanes(planesRes.data);
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  // Precarga datos al abrir el modal de pago manual: fecha de pago = hoy,
  // fecha de vencimiento = vencimiento actual de la suscripción (si existe).
  useEffect(() => {
    if (!manualPayDialog) return;
    const today = new Date().toISOString().split("T")[0];
    setManualPayData({
      observaciones: manualPayDialog.notas || "",
      metodo: manualPayDialog.metodo_pago || "efectivo",
      fecha_pago: today,
      fecha_fin: endOfCalendarMonth(today),
    });
  }, [manualPayDialog]);

  const filtered = useMemo(() => {
    const list = suscripciones.filter((s) => {
      if (!subInPeriod(s, filterPeriodo)) return false;
      const status = getPaymentStatus(s);
      if (filterEstado !== "todos" && status !== filterEstado) return false;
      if (filterPlan !== "todos" && s.plan_id !== filterPlan) return false;
      if (filterSede !== "todos" && s.alumnos?.sede_id !== filterSede) return false;
      if (filterAlumno && ![s.alumnos?.nombre, s.alumnos?.apellido].filter(Boolean).join(" ").toLowerCase().includes(filterAlumno.toLowerCase())) return false;
      if (filterMetodo !== "todos") {
        if (s.metodo_pago !== filterMetodo) return false;
      }
      if (filterFechaDesde && s.created_at < filterFechaDesde) return false;
      if (filterFechaHasta && s.created_at > filterFechaHasta + "T23:59:59") return false;
      if (filterChequeo === "pendientes" && s.chequeado_admin) return false;
      if (filterChequeo === "chequeados" && !s.chequeado_admin) return false;
      return true;
    });


    const dir = sortDir === "asc" ? 1 : -1;
    const cmp = (a: string | number | null | undefined, b: string | number | null | undefined) => {
      const av = a ?? "";
      const bv = b ?? "";
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    };
    const getOperacion = (s: Suscripcion) => s.updated_at || s.created_at;

    list.sort((a, b) => {
      switch (sortKey) {
        case "alumno":
          return cmp(
            [a.alumnos?.nombre, a.alumnos?.apellido].filter(Boolean).join(" ").toLowerCase(),
            [b.alumnos?.nombre, b.alumnos?.apellido].filter(Boolean).join(" ").toLowerCase()
          );
        case "plan": return cmp(a.planes?.nombre?.toLowerCase(), b.planes?.nombre?.toLowerCase());
        case "vencimiento": return cmp(a.fecha_fin, b.fecha_fin);
        case "estado": return cmp(getPaymentStatus(a), getPaymentStatus(b));
        case "metodo": return cmp(a.metodo_pago, b.metodo_pago);
        case "operacion": return cmp(getOperacion(a), getOperacion(b));
        default: return 0;
      }
    });
    return list;
  }, [suscripciones, filterEstado, filterPlan, filterSede, filterAlumno, filterMetodo, filterFechaDesde, filterFechaHasta, filterPeriodo, filterChequeo, sortKey, sortDir]);

  const handleToggleChequeado = async (sub: Suscripcion) => {
    const next = !sub.chequeado_admin;
    const { data: { session } } = await supabase.auth.getSession();
    const { error } = await supabase.from("suscripciones").update({
      chequeado_admin: next,
      chequeado_admin_at: next ? new Date().toISOString() : null,
      chequeado_admin_by: next ? session?.user?.id ?? null : null,
    } as any).eq("id", sub.id);
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }
    await logAudit(next ? "pago_chequeado" : "pago_descheckado", sub.id, { alumno: sub.alumnos?.nombre });
    setSuscripciones(prev => prev.map(x => x.id === sub.id ? { ...x, chequeado_admin: next } : x));
    toast({ title: next ? "Pago chequeado" : "Chequeo removido" });
  };


  const logAudit = async (action: string, entityId: string, details: Record<string, string | number | boolean | null | undefined>) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const { data: adminProfile } = await supabase.from("admin_profiles").select("email, role").eq("user_id", session.user.id).single();
    await supabase.from("audit_log").insert([{
      user_id: session.user.id,
      user_email: adminProfile?.email || session.user.email || "",
      user_role: adminProfile?.role || "admin",
      action,
      entity_type: "suscripcion",
      entity_id: entityId,
      details,
    }]);
  };

  const handleMarcarPagado = async (sub: Suscripcion) => {
    const todayStr = new Date().toISOString().split("T")[0];
    const fechaFinStr = endOfCalendarMonth(todayStr);
    const { error } = await supabase.from("suscripciones").update({
      estado: "activa",
      fecha_inicio: startOfCalendarMonth(todayStr),
      fecha_fin: fechaFinStr,
      mp_status: sub.mp_status || "manual",
      origen_registro: "cargado_admin",
    } as any).eq("id", sub.id);
    if (!error) {
      await supabase.from("alumnos").update({ estado: "activo" }).eq("id", sub.alumno_id);
      await logAudit("marcar_pagado", sub.id, { alumno: sub.alumnos?.nombre });
      
      // Auto-facturar
      if (sub.planes) {
        supabase.functions.invoke("auto-facturar", {
          body: {
            alumno_id: sub.alumno_id,
            concepto: `Suscripción ${sub.planes.nombre}`,
            monto: subscriptionAmount(sub as any, sub.planes.precio),
            referencia_tipo: "suscripcion",
            referencia_id: sub.id,
            segmento: "escuela",
          },
        }).then(({ data }) => {
          if (data?.emitted) {
            toast({ title: "Factura AFIP emitida", description: `N° ${data.numero_comprobante}` });
          }
        }).catch(() => {});
      }

      toast({ title: "Pago registrado", description: `Se marcó como pagado para ${sub.alumnos?.nombre}` });
      fetchData();
    } else {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    }
    setConfirmAction(null);
  };

  // Nota: las acciones "Conciliar" y "Suspender acceso" se removieron de esta vista
  // para simplificar la operatoria diaria y evitar ruido visual.

  const callSubAction = async (sub: Suscripcion, action: "approve" | "reject" | "simulate_fail", extra: Record<string, unknown> = {}) => {
    const { data, error } = await supabase.functions.invoke("admin-subscription-action", {
      body: { sub_id: sub.id, action, ...extra },
    });
    if (error || (data as any)?.error) {
      toast({ title: "Error", description: error?.message || (data as any)?.error || "No se pudo procesar", variant: "destructive" });
      return false;
    }
    return true;
  };

  const handleApprovePending = async (sub: Suscripcion) => {
    if (await callSubAction(sub, "approve")) {
      toast({ title: "Pago validado", description: `${sub.alumnos?.nombre} — ${sub.planes?.nombre}` });
      fetchData();
    }
  };

  const handleRejectPending = async () => {
    if (!rejectDialog) return;
    if (await callSubAction(rejectDialog, "reject", { reason: rejectReason })) {
      toast({ title: "Pago rechazado", description: "Se notificó al alumno por email." });
      setRejectDialog(null);
      setRejectReason("");
      fetchData();
    }
  };

  const handleSimulateFail = async () => {
    if (!simulateDialog) return;
    if (await callSubAction(simulateDialog, "simulate_fail")) {
      toast({ title: "Fallo simulado", description: "Se envió el email y se desactivó el auto-cobro." });
      setSimulateDialog(null);
      fetchData();
    }
  };

  const [bulkNotifyPreview, setBulkNotifyPreview] = useState<{ count: number; preview: any[] } | null>(null);
  const [bulkNotifyLoading, setBulkNotifyLoading] = useState(false);
  const [bulkOnlyAutoRenewal, setBulkOnlyAutoRenewal] = useState(false);

  const fetchBulkPreview = async (onlyAuto: boolean) => {
    setBulkNotifyLoading(true);
    const { data, error } = await supabase.functions.invoke("admin-subscription-action", {
      body: { action: "bulk_notify_failed_renewals", dry_run: true, only_auto_renewal: onlyAuto },
    });
    setBulkNotifyLoading(false);
    if (error || (data as any)?.error) {
      toast({ title: "Error", description: error?.message || (data as any)?.error, variant: "destructive" });
      return;
    }
    setBulkNotifyPreview({ count: (data as any).count, preview: (data as any).preview || [] });
  };

  const openBulkNotify = async () => {
    setBulkOnlyAutoRenewal(false);
    await fetchBulkPreview(false);
  };

  const toggleBulkOnlyAuto = async (checked: boolean) => {
    setBulkOnlyAutoRenewal(checked);
    await fetchBulkPreview(checked);
  };

  const confirmBulkNotify = async () => {
    setBulkNotifyLoading(true);
    const { data, error } = await supabase.functions.invoke("admin-subscription-action", {
      body: { action: "bulk_notify_failed_renewals", dry_run: false, only_auto_renewal: bulkOnlyAutoRenewal },
    });
    setBulkNotifyLoading(false);
    if (error || (data as any)?.error) {
      toast({ title: "Error", description: error?.message || (data as any)?.error, variant: "destructive" });
      return;
    }
    toast({ title: "Notificación masiva enviada", description: `${(data as any).sent} / ${(data as any).total} mails encolados.` });
    setBulkNotifyPreview(null);
  };





  const handleEditFecha = async () => {
    if (!editFechaDialog || !editFechaValue) return;
    // Forzamos siempre fin de mes calendario, no se permite vencimiento rolling.
    const normalized = endOfCalendarMonth(editFechaValue);
    const { error } = await supabase.from("suscripciones").update({ fecha_fin: normalized }).eq("id", editFechaDialog.id);
    if (!error) {
      await logAudit("editar_vencimiento", editFechaDialog.id, { alumno: editFechaDialog.alumnos?.nombre, nueva_fecha: normalized });
      toast({ title: "Fecha actualizada", description: `Vence el ${normalized} (fin de mes calendario).` });
      fetchData();
    }
    setEditFechaDialog(null);
  };

  const handleRegistrarManual = async () => {
    if (!manualPayDialog) return;

    // Validaciones
    if (!manualPayData.metodo) {
      toast({ title: "Falta método de pago", variant: "destructive" });
      return;
    }
    if (!manualPayData.fecha_pago) {
      toast({ title: "Falta fecha de pago", variant: "destructive" });
      return;
    }
    // fecha_fin se fuerza a fin de mes calendario de la fecha de pago. No es editable.
    const fechaFinNorm = endOfCalendarMonth(manualPayData.fecha_pago);

    const { error } = await supabase.from("suscripciones").update({
      estado: "activa",
      fecha_inicio: startOfCalendarMonth(manualPayData.fecha_pago),
      fecha_fin: fechaFinNorm,
      mp_status: manualPayData.metodo,
      metodo_pago: manualPayData.metodo,
      origen_registro: "cargado_admin",
      notas: manualPayData.observaciones || null,
    } as any).eq("id", manualPayDialog.id);
    if (!error) {
      await supabase.from("alumnos").update({ estado: "activo" }).eq("id", manualPayDialog.alumno_id);
      await logAudit("pago_manual", manualPayDialog.id, {
        alumno: manualPayDialog.alumnos?.nombre,
        metodo: manualPayData.metodo,
        fecha_pago: manualPayData.fecha_pago,
        fecha_fin: fechaFinNorm,
        observaciones: manualPayData.observaciones,
      });

      // Auto-facturar
      if (manualPayDialog.planes) {
        supabase.functions.invoke("auto-facturar", {
          body: {
            alumno_id: manualPayDialog.alumno_id,
            concepto: `Suscripción ${manualPayDialog.planes.nombre}`,
            monto: subscriptionAmount(manualPayDialog as any, manualPayDialog.planes.precio),
            referencia_tipo: "suscripcion",
            referencia_id: manualPayDialog.id,
            segmento: "escuela",
          },
        }).then(({ data }) => {
          if (data?.emitted) {
            toast({ title: "Factura AFIP emitida", description: `N° ${data.numero_comprobante}` });
          }
        }).catch(() => {});
      }

      toast({ title: "Pago manual registrado" });
      setManualPayDialog(null);
      fetchData();
    } else {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    }
  };

  const handleCorrectMethod = async () => {
    if (!correctMethodDialog) return;
    const oldMethod = correctMethodDialog.metodo_pago;
    const { error } = await supabase
      .from("suscripciones")
      .update({ metodo_pago: correctMethodValue } as any)
      .eq("id", correctMethodDialog.id);
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }
    await logAudit("corregir_metodo_pago", correctMethodDialog.id, {
      alumno: correctMethodDialog.alumnos?.nombre,
      metodo_anterior: oldMethod,
      metodo_nuevo: correctMethodValue,
    });
    toast({ title: "Método corregido", description: `Se actualizó el método de pago a ${getPaymentMethodLabel(correctMethodValue)}.` });
    setCorrectMethodDialog(null);
    fetchData();
  };

  const handleRecordatorio = (sub: Suscripcion) => {
    const tel = sub.alumnos?.telefono;
    if (!tel) {
      toast({ title: "Sin teléfono", description: "Este alumno no tiene teléfono registrado", variant: "destructive" });
      return;
    }
    const msg = recordatorioMsg || `Hola ${sub.alumnos?.nombre}, te recordamos que tu pago de ${sub.planes?.nombre} está pendiente. ¡Gracias!`;
    let clean = tel.replace(/\D/g, "");
    // Asegurar formato internacional para Argentina
    if (clean.startsWith("15")) clean = "549" + clean.slice(2);
    else if (clean.startsWith("11") || clean.startsWith("0")) {
      if (clean.startsWith("0")) clean = clean.slice(1);
      clean = "549" + clean;
    } else if (!clean.startsWith("54")) {
      clean = "549" + clean;
    }
    window.open(`https://wa.me/${clean}?text=${encodeURIComponent(msg)}`, "_blank");
    logAudit("enviar_recordatorio", sub.id, { alumno: sub.alumnos?.nombre });
    setRecordatorioDialog(null);
    setRecordatorioMsg("");
  };

  const handleNotifyFailedRenewal = async (sub: Suscripcion) => {
    if (!sub.alumnos?.email) {
      toast({ title: "Sin email", description: "El alumno no tiene email registrado", variant: "destructive" });
      return;
    }
    const { data, error } = await supabase.functions.invoke("admin-subscription-action", {
      body: { action: "notify_failed_renewal", sub_id: sub.id },
    });
    if (error || (data as any)?.error) {
      toast({ title: "Error", description: error?.message || (data as any)?.error || "No se pudo enviar el aviso", variant: "destructive" });
      return;
    }
    toast({ title: "Aviso enviado", description: `Le avisamos a ${sub.alumnos?.nombre} por mail que tiene que pagar.` });
  };

  const clearFilters = () => {
    setFilterEstado("todos");
    setFilterPlan("todos");
    setFilterSede("todos");
    setFilterMetodo("todos");
    setFilterAlumno("");
    setFilterFechaDesde("");
    setFilterFechaHasta("");
  };

  // Summary counts + montos (scoped to selected period), coherente con Tienda/Eventos
  const AUTO_METODOS_SUB = ["mercadopago", "mp", "tarjeta"];
  const subMonto = (s: Suscripcion) =>
    Number((s as any).precio_final ?? (s as any).precio_base ?? s.planes?.precio ?? 0) || 0;

  const summary = useMemo(() => {
    const counts = { pagado: 0, por_cobrar: 0, informado: 0, conciliado: 0, vencido: 0 };
    const cobrado: Record<string, number> = {};
    const pendiente: Record<string, number> = {};
    let porVerificar = 0;
    suscripciones.forEach((s) => {
      if (!subInPeriod(s, filterPeriodo)) return;
      const st = getPaymentStatus(s);
      if (st in counts) counts[st as keyof typeof counts]++;
      const moneda = s.planes?.moneda || "ARS";
      const monto = subMonto(s);
      if (st === "pagado" || st === "conciliado") {
        cobrado[moneda] = (cobrado[moneda] || 0) + monto;
        const metodo = (s.metodo_pago || "").toLowerCase();
        if (!AUTO_METODOS_SUB.includes(metodo) && !s.chequeado_admin) porVerificar++;
      } else if (st === "por_cobrar" || st === "vencido" || st === "informado") {
        pendiente[moneda] = (pendiente[moneda] || 0) + monto;
        if (st === "informado" && !s.chequeado_admin) porVerificar++;
      }
    });
    return { ...counts, cobrado, pendiente, porVerificar };
  }, [suscripciones, filterPeriodo]);

  // Period selector options: last 12 months + "all"
  const periodOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [{ value: "all", label: "Todos los meses" }];
    const monthNames = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
    const now = new Date();
    for (let i = 0; i < 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = `${monthNames[d.getMonth()]} ${d.getFullYear()}`;
      opts.push({ value: key, label: i === 0 ? `${label} (actual)` : label });
    }
    return opts;
  }, []);

  if (loading) {
    return <div className="flex items-center justify-center py-20 text-muted-foreground">Cargando pagos...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-heading font-bold text-foreground">Pagos y Cobranzas</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Gestión integral de pagos, conciliación y cobranza · <span className="text-foreground font-medium">{periodOptions.find(o => o.value === filterPeriodo)?.label || filterPeriodo}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={filterPeriodo} onValueChange={setFilterPeriodo}>
            <SelectTrigger className="h-9 text-sm w-[180px]"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-[300px]">
              {periodOptions.map(o => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={() => setShowRegisterPayment(true)} className="gap-1.5">
            <DollarSign className="w-4 h-4" />
            Registrar pago
          </Button>
        </div>
      </div>

      <Tabs navigation={{ param: "pagosTab", values: ["deudores","inconsistencias","mp","recurrentes","suscripciones","eventos","tienda","turnera"] }} defaultValue="deudores" className="space-y-6">
        <TabsList>
          <TabsTrigger value="deudores">Deudores</TabsTrigger>
          <TabsTrigger value="inconsistencias">Inconsistencias</TabsTrigger>
          <TabsTrigger value="mp">Cuentas MP sin vincular</TabsTrigger>
          <TabsTrigger value="recurrentes">Recurrentes MP</TabsTrigger>
          <TabsTrigger value="suscripciones">Suscripciones</TabsTrigger>
          <TabsTrigger value="eventos">Pagos de eventos</TabsTrigger>
          <TabsTrigger value="tienda">Tienda</TabsTrigger>
          <TabsTrigger value="turnera">Turnera</TabsTrigger>
        </TabsList>

        <TabsContent value="deudores" className="space-y-6">
          <ContinuityReviewsPanel />
          <DeudoresTab />
        </TabsContent>

        <TabsContent value="inconsistencias" className="space-y-6">
          <InconsistenciasTab />
        </TabsContent>


        <TabsContent value="tienda" className="space-y-6">
          <StorePaymentsTab />
        </TabsContent>

        <TabsContent value="turnera" className="space-y-6">
          <TurneraPaymentsTab />
        </TabsContent>

        <TabsContent value="eventos" className="space-y-6">
          <EventPaymentsTab />
        </TabsContent>


        <TabsContent value="mp" className="space-y-6">
          <MpMovementsTab periodo={filterPeriodo} />
        </TabsContent>

        <TabsContent value="recurrentes" className="space-y-6">
          <MpPreapprovalsTab />
        </TabsContent>



        <TabsContent value="suscripciones" className="space-y-6">

      {/* KPIs (misma lógica que Tienda / Eventos / Turnera) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4">
            <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
              <CheckCircle className="w-3.5 h-3.5 text-emerald-500" /> Cobrado
            </span>
            {Object.entries(summary.cobrado).length === 0
              ? <p className="text-2xl font-bold mt-1">—</p>
              : Object.entries(summary.cobrado).map(([m, v]) => (
                <p key={m} className="text-lg font-bold font-mono text-emerald-500 leading-tight mt-1">{formatPrice(v, m)}</p>
              ))}
            <p className="text-[10px] text-muted-foreground">{summary.pagado + summary.conciliado} mensualidades</p>
          </CardContent>
        </Card>
        <Card className="cursor-pointer hover:border-destructive/50 transition-colors" onClick={() => setFilterEstado("por_cobrar")}>
          <CardContent className="p-4">
            <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-destructive" /> Pendiente de cobro
            </span>
            {Object.entries(summary.pendiente).length === 0
              ? <p className="text-2xl font-bold mt-1">—</p>
              : Object.entries(summary.pendiente).map(([m, v]) => (
                <p key={m} className="text-lg font-bold font-mono text-destructive leading-tight mt-1">{formatPrice(v, m)}</p>
              ))}
            <p className="text-[10px] text-muted-foreground">
              {summary.por_cobrar} por cobrar · {summary.vencido} vencidas · {summary.informado} informadas
            </p>
          </CardContent>
        </Card>
        <Card className="cursor-pointer hover:border-amber-500/50 transition-colors" onClick={() => setFilterChequeo("pendientes")}>
          <CardContent className="p-4">
            <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
              <CheckCheck className="w-3.5 h-3.5 text-amber-500" /> Por verificar
            </span>
            <p className="text-2xl font-bold mt-1 text-amber-500">{summary.porVerificar}</p>
            <p className="text-[10px] text-muted-foreground">Efectivo y transferencia</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2"><Filter className="w-4 h-4" /> Filtros</CardTitle>
            <Button variant="ghost" size="sm" onClick={clearFilters} className="text-xs"><X className="w-3 h-3 mr-1" />Limpiar</Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <Label className="text-xs mb-1 block">Alumno</Label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Buscar alumno..." value={filterAlumno} onChange={(e) => setFilterAlumno(e.target.value)} className="pl-8 h-9 text-sm" />
              </div>
            </div>
            <div>
              <Label className="text-xs mb-1 block">Estado</Label>
              <Select value={filterEstado} onValueChange={setFilterEstado}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos</SelectItem>
                  <SelectItem value="pagado">Pagado</SelectItem>
                  <SelectItem value="por_cobrar">Por cobrar</SelectItem>
                  <SelectItem value="informado">Informado</SelectItem>
                  <SelectItem value="conciliado">Conciliado</SelectItem>
                  <SelectItem value="vencido">Vencido</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs mb-1 block">Plan</Label>
              <Select value={filterPlan} onValueChange={setFilterPlan}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos</SelectItem>
                  {planes.map((p) => <SelectItem key={p.id} value={p.id}>{p.nombre}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs mb-1 block">Sede</Label>
              <Select value={filterSede} onValueChange={setFilterSede}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todas</SelectItem>
                  {sedes.map((s) => <SelectItem key={s.id} value={s.id}>{s.nombre}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs mb-1 block">Método de pago</Label>
              <Select value={filterMetodo} onValueChange={setFilterMetodo}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos</SelectItem>
                  {PAYMENT_METHODS.map((m) => (
                    <SelectItem key={m.key} value={m.key}>{m.label}</SelectItem>
                  ))}
                  
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs mb-1 block">Chequeo admin</Label>
              <Select value={filterChequeo} onValueChange={setFilterChequeo}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos</SelectItem>
                  <SelectItem value="pendientes">Pendientes de chequeo</SelectItem>
                  <SelectItem value="chequeados">Chequeados</SelectItem>
                </SelectContent>
              </Select>
            </div>


            <div>
              <Label className="text-xs mb-1 block">Fecha desde</Label>
              <Input type="date" value={filterFechaDesde} onChange={(e) => setFilterFechaDesde(e.target.value)} className="h-9 text-sm" />
            </div>
            <div>
              <Label className="text-xs mb-1 block">Fecha hasta</Label>
              <Input type="date" value={filterFechaHasta} onChange={(e) => setFilterFechaHasta(e.target.value)} className="h-9 text-sm" />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Payments table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Pagos ({filtered.length})</CardTitle>
            <Button variant="ghost" size="sm" onClick={fetchData}><RefreshCw className="w-4 h-4 mr-1" />Actualizar</Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8"></TableHead>
                  <TableHead className="cursor-pointer select-none" onClick={() => toggleSort("alumno")}>Alumno<SortIcon k="alumno" /></TableHead>
                  <TableHead className="cursor-pointer select-none" onClick={() => toggleSort("plan")}>Plan<SortIcon k="plan" /></TableHead>
                  <TableHead className="cursor-pointer select-none" onClick={() => toggleSort("operacion")}>F. operación<SortIcon k="operacion" /></TableHead>
                  <TableHead className="cursor-pointer select-none" onClick={() => toggleSort("vencimiento")}>Vencimiento<SortIcon k="vencimiento" /></TableHead>
                  <TableHead className="cursor-pointer select-none" onClick={() => toggleSort("estado")}>Estado<SortIcon k="estado" /></TableHead>
                  <TableHead className="cursor-pointer select-none" onClick={() => toggleSort("metodo")}>Método<SortIcon k="metodo" /></TableHead>
                  <TableHead>Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">No se encontraron pagos con los filtros seleccionados</TableCell></TableRow>
                ) : (
                  filtered.map((sub) => {
                    const status = getPaymentStatus(sub);
                    const isExpanded = expandedRow === sub.id;
                    return (
                      <Fragment key={sub.id}>
                        <TableRow 
                          className={`cursor-pointer transition-colors ${sub.chequeado_admin ? "bg-emerald-500/10 hover:bg-emerald-500/15" : "hover:bg-muted/50"}`}
                          onClick={() => setExpandedRow(isExpanded ? null : sub.id)}
                        >

                          <TableCell className="px-2">
                            {isExpanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                          </TableCell>
                          <TableCell className="font-medium text-sm">
                            <span
                              className="cursor-pointer hover:text-primary hover:underline transition-colors"
                              onClick={(e) => { e.stopPropagation(); navigate(`/admin/alumnos?buscar=${encodeURIComponent([sub.alumnos?.nombre, sub.alumnos?.apellido].filter(Boolean).join(" "))}`) }}
                            >
                              {[sub.alumnos?.nombre, sub.alumnos?.apellido].filter(Boolean).join(" ") || "—"}
                            </span>
                          </TableCell>
                          <TableCell className="text-sm">{sub.planes?.nombre || "—"}</TableCell>
                          <TableCell className="text-sm">{formatDate(sub.updated_at || sub.created_at)}</TableCell>
                          <TableCell className="text-sm">{formatDate(sub.fecha_fin)}</TableCell>
                          <TableCell>{getStatusBadge(status)}</TableCell>
                          <TableCell>
                            {(() => {
                              const rp = getMethodDisplay(sub);
                              return (
                                <div className="leading-tight">
                                  <span className="text-sm font-medium">{rp.method}</span>
                                  {rp.origin !== "—" && (
                                    <span className="block text-[11px] text-muted-foreground">{rp.origin}</span>
                                  )}
                                </div>
                              );
                            })()}
                          </TableCell>
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <TooltipProvider delayDuration={200}>
                              <div className="flex items-center gap-1 flex-wrap">
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      variant={sub.chequeado_admin ? "default" : "outline"}
                                      size="sm"
                                      className={`h-7 px-2 text-[11px] ${sub.chequeado_admin ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600" : ""}`}
                                      onClick={() => handleToggleChequeado(sub)}
                                    >
                                      <CheckCheck className="w-3 h-3 mr-1" />
                                      {sub.chequeado_admin ? "Chequeado" : "Chequear"}
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>{sub.chequeado_admin ? "Quitar marca de chequeado" : "Marcar como chequeado (conciliado con MP/transferencia/efectivo)"}</TooltipContent>
                                </Tooltip>

                                {status === "informado" && (
                                  <>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <Button variant="default" size="sm" className="h-7 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => handleApprovePending(sub)}>
                                          <CheckCircle className="w-3 h-3 mr-1" />Validar
                                        </Button>
                                      </TooltipTrigger>
                                      <TooltipContent>Validar pago informado y activar suscripción</TooltipContent>
                                    </Tooltip>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <Button variant="outline" size="sm" className="h-7 px-2 text-[11px] border-destructive/40 text-destructive hover:bg-destructive/10" onClick={() => { setRejectDialog(sub); setRejectReason(""); }}>
                                          <XCircle className="w-3 h-3 mr-1" />Rechazar
                                        </Button>
                                      </TooltipTrigger>
                                      <TooltipContent>Rechazar pago, vencer suscripción y notificar al alumno</TooltipContent>
                                    </Tooltip>
                                  </>
                                )}

                                {(status === "pendiente" || status === "vencido") && (
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setConfirmAction({ type: "pagar", sub })}>
                                        <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent>Marcar como pagado</TooltipContent>
                                  </Tooltip>
                                )}

                                {isSuperAdmin && (
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setSimulateDialog(sub)}>
                                        <FlaskConical className="w-3.5 h-3.5 text-purple-500" />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent>
                                      🧪 Simular fallo de renovación (envía email de prueba)
                                      {!sub.auto_cobro_activo && " — forzará el estado aunque no haya auto-cobro real"}
                                    </TooltipContent>
                                  </Tooltip>
                                )}

                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setEditFechaDialog(sub); setEditFechaValue(sub.fecha_fin || ""); }}>
                                      <Pencil className="w-3.5 h-3.5 text-foreground/70" />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Editar vencimiento</TooltipContent>
                                </Tooltip>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setManualPayDialog(sub)}>
                                      <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Registrar pago manual</TooltipContent>
                                </Tooltip>
                                {sub.origen_registro === "informado_alumno" && (
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setCorrectMethodDialog(sub); setCorrectMethodValue(sub.metodo_pago || "efectivo"); }}>
                                        <Pencil className="w-3.5 h-3.5 text-blue-500" />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent>Corregir método informado</TooltipContent>
                                  </Tooltip>
                                )}
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setRecordatorioDialog(sub)}>
                                      <Bell className="w-3.5 h-3.5 text-amber-600" />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Enviar recordatorio</TooltipContent>
                                </Tooltip>
                                {sub.origen_registro === "automatico" && sub.estado === "pendiente" && !sub.mp_payment_id && (sub.mp_preapproval_status || "").toLowerCase() !== "authorized" && (
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleNotifyFailedRenewal(sub)}>
                                        <Send className="w-3.5 h-3.5 text-red-600" />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent>Avisar al alumno por mail (renovación no autorizada)</TooltipContent>
                                  </Tooltip>
                                )}
                                {status === "pagado" && sub.planes && (
                                  <BillingInvoiceLauncher
                                    source={{
                                      alumno_id: sub.alumno_id,
                                      cliente_nombre: [sub.alumnos?.nombre, sub.alumnos?.apellido].filter(Boolean).join(" "),
                                      concepto: `Suscripción ${sub.planes.nombre}`,
                                      monto: subscriptionAmount(sub as any, sub.planes.precio),
                                      referencia_tipo: "suscripcion",
                                      referencia_id: sub.id,
                                      segmento: "escuela",
                                      metodo_pago: sub.metodo_pago,
                                      origen_registro: sub.origen_registro,
                                    }}
                                    variant="icon"
                                    onEmitted={fetchData}
                                  />
                                )}
                              </div>
                            </TooltipProvider>
                          </TableCell>
                        </TableRow>
                        {isExpanded && (
                          <TableRow className="bg-muted/30 hover:bg-muted/30">
                            <TableCell colSpan={8} className="p-0">
                              {(() => {
                                const hasMpError = !!sub.mp_status && ["400", "rejected", "cancelled", "in_process"].includes(String(sub.mp_status).toLowerCase());
                                const everPaid = !!sub.mp_payment_id || sub.estado === "activa" || sub.estado === "conciliado";
                                const isFailedAttempt = sub.estado === "cancelada" && !sub.cancelada_at && !everPaid && (hasMpError || !sub.mp_payment_id);
                                const isCancelledByUser = (sub.estado === "cancelada" || !!sub.cancelada_at) && !isFailedAttempt;
                                const isRejected = sub.estado === "rechazada";
                                const isPending = sub.estado === "pendiente_verificacion";
                                const wasPaid = sub.estado === "activa" || sub.estado === "conciliado" || (sub.cancelada_at && sub.fecha_inicio && everPaid);
                                let title = "";
                                let detail = "";
                                let tone = "bg-muted/40 text-muted-foreground border-border";
                                if (isFailedAttempt) {
                                  title = "Intento de pago fallido — no se cobró";
                                  detail = `El cobro por Mercado Pago no se completó${sub.mp_status ? ` (estado: ${sub.mp_status})` : ""}. No hay payment_id, así que no se debitó dinero. Normalmente el alumno reintenta y queda otra fila acreditada.`;
                                  tone = "bg-muted/40 text-muted-foreground border-border";
                                } else if (isCancelledByUser) {
                                  title = wasPaid ? "Pago cobrado y luego cancelado" : "Suscripción cancelada antes del cobro";
                                  detail = wasPaid
                                    ? `El alumno pagó el ${formatDate(sub.fecha_inicio)} y luego canceló la renovación automática el ${formatDate(sub.cancelada_at)}. Conserva acceso hasta el vencimiento (${formatDate(sub.fecha_fin)}).`
                                    : `Cancelada el ${formatDate(sub.cancelada_at)} sin cobro registrado.`;
                                  if (sub.cancelada_motivo) detail += ` Motivo: "${sub.cancelada_motivo}".`;
                                  tone = "bg-amber-500/10 text-amber-200 border-amber-500/30";
                                } else if (isRejected) {
                                  title = "Pago rechazado";
                                  detail = `El intento de cobro fue rechazado${sub.mp_status ? ` (${sub.mp_status})` : ""}. La suscripción sigue sin acreditar.`;
                                  tone = "bg-destructive/10 text-destructive border-destructive/30";
                                } else if (isPending) {
                                  title = "Pago informado, pendiente de verificación";
                                  detail = "El alumno reportó haber pagado. Verificá el comprobante o el movimiento bancario y luego confirmá o rechazá.";
                                  tone = "bg-yellow-500/10 text-yellow-200 border-yellow-500/30";
                                } else if (wasPaid) {
                                  title = "Pago acreditado";
                                  // Para MP usamos el timestamp real del cobro (updated_at); para otros métodos, fecha_inicio.
                                  const fechaCobro = sub.mp_payment_id ? formatDate((sub as any).updated_at || sub.fecha_inicio) : formatDate(sub.fecha_inicio);
                                  detail = `Cobrado el ${fechaCobro}${sub.mp_payment_id ? ` (MP #${sub.mp_payment_id})` : ""}. Vigente hasta ${formatDate(sub.fecha_fin)}.`;
                                  tone = "bg-emerald-500/10 text-emerald-200 border-emerald-500/30";
                                }
                                return title ? (
                                  <div className={`mx-6 mt-4 rounded-md border px-3 py-2 text-xs ${tone}`}>
                                    <p className="font-semibold mb-0.5">{title}</p>
                                    <p className="opacity-90">{detail}</p>
                                  </div>
                                ) : null;
                              })()}
                              <div className="px-6 py-4 grid grid-cols-2 md:grid-cols-4 gap-4 text-sm border-b border-border/50">
                                <div>
                                  <p className="text-xs text-muted-foreground mb-0.5">Monto</p>
                                  <p className="font-semibold">{sub.planes ? formatPrice(subscriptionAmount(sub as any, sub.planes.precio), sub.planes.moneda) : "—"}</p>
                                </div>
                                <div>
                                  <p className="text-xs text-muted-foreground mb-0.5">F. Emisión</p>
                                  <p className="font-medium">{formatDate(sub.created_at)}</p>
                                </div>
                                <div>
                                  <p className="text-xs text-muted-foreground mb-0.5">F. Inicio</p>
                                  <p className="font-medium">{formatDate(sub.fecha_inicio)}</p>
                                </div>
                                <div>
                                  <p className="text-xs text-muted-foreground mb-0.5">F. Pago</p>
                                  <p className="font-medium">{sub.estado === "activa" || sub.estado === "conciliado" ? formatDate(sub.fecha_inicio) : "—"}</p>
                                </div>
                                <div>
                                  <p className="text-xs text-muted-foreground mb-0.5">F. Vencimiento</p>
                                  <p className="font-medium">{formatDate(sub.fecha_fin)}</p>
                                </div>
                                <div>
                                  <p className="text-xs text-muted-foreground mb-0.5">Email</p>
                                  <p className="font-medium truncate">{sub.alumnos?.email || "—"}</p>
                                </div>
                                <div>
                                  <p className="text-xs text-muted-foreground mb-0.5">Teléfono</p>
                                  <p className="font-medium">{sub.alumnos?.telefono || "—"}</p>
                                </div>
                                <div>
                                  <p className="text-xs text-muted-foreground mb-0.5">Cobro automático</p>
                                  <p className="font-medium">
                                    {sub.auto_cobro_activo && sub.mp_preapproval_id
                                      ? "Autorizado MP"
                                      : sub.mp_preapproval_id
                                        ? `Pendiente (${sub.mp_preapproval_status || "MP"})`
                                        : sub.auto_renovacion
                                          ? "Marcado sin autorización"
                                          : "No"}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-xs text-muted-foreground mb-0.5">Frecuencia</p>
                                  <p className="font-medium">{sub.planes?.frecuencia || "—"}</p>
                                </div>
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
        </TabsContent>
      </Tabs>



      {/* Confirm action dialog */}
      <AlertDialog open={!!confirmAction} onOpenChange={(open) => !open && setConfirmAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction?.type === "pagar" && "¿Marcar como pagado?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction?.type === "pagar" && `Se marcará como pagado el plan ${confirmAction.sub.planes?.nombre} de ${confirmAction.sub.alumnos?.nombre}. Se activará el acceso del alumno.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!confirmAction) return;
                if (confirmAction.type === "pagar") handleMarcarPagado(confirmAction.sub);
              }}
            >
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reject payment dialog */}
      <Dialog open={!!rejectDialog} onOpenChange={(open) => { if (!open) { setRejectDialog(null); setRejectReason(""); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Rechazar pago informado</DialogTitle>
            <DialogDescription>
              {rejectDialog?.alumnos?.nombre} — {rejectDialog?.planes?.nombre}. La suscripción vuelve a "vencida" y el alumno recibe un email para reintentar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label className="text-xs">Motivo (opcional, se incluye en el email)</Label>
            <Textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Ej: no encontramos el depósito en la cuenta, o el comprobante adjunto no corresponde."
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setRejectDialog(null); setRejectReason(""); }}>Cancelar</Button>
            <Button variant="destructive" onClick={handleRejectPending}>
              <XCircle className="w-4 h-4 mr-1" />Rechazar y notificar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Simulate auto-renewal failure */}
      <AlertDialog open={!!simulateDialog} onOpenChange={(open) => !open && setSimulateDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>🧪 Simular fallo de renovación</AlertDialogTitle>
            <AlertDialogDescription>
              Esto va a: marcar 3 intentos fallidos en la suscripción de <strong>{simulateDialog?.alumnos?.nombre}</strong> ({simulateDialog?.planes?.nombre}),
              desactivar el auto-cobro, y enviarle un email <strong>[SIMULACIÓN]</strong> con CTA para pagar. También aparecerá el banner rojo en su dashboard.
              <br /><br />
              Para revertir, reactivá el auto-cobro desde el perfil del alumno o pisá el conteo de fallidos con un pago manual.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleSimulateFail}>Simular fallo</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk notify failed renewals */}
      <AlertDialog open={!!bulkNotifyPreview} onOpenChange={(open) => !open && setBulkNotifyPreview(null)}>
        <AlertDialogContent className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>📣 Notificar fallos de renovación</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  Se enviará el email "No pudimos cobrar tu renovación automática" a <strong>{bulkNotifyPreview?.count ?? 0}</strong> alumno(s)
                  cuya suscripción vence este mes y figura <strong>vencida</strong> o <strong>pendiente de verificación</strong>.
                </p>
                <label className="flex items-center gap-2 text-sm border rounded-md px-3 py-2 cursor-pointer hover:bg-muted/50">
                  <input
                    type="checkbox"
                    checked={bulkOnlyAutoRenewal}
                    onChange={(e) => toggleBulkOnlyAuto(e.target.checked)}
                    disabled={bulkNotifyLoading}
                    className="rounded"
                  />
                  <span>Solo a los que tienen renovación automática configurada (MP preapproval)</span>
                </label>
                {bulkNotifyPreview && bulkNotifyPreview.count > 0 && (
                  <div className="border rounded-md max-h-60 overflow-y-auto text-xs">
                    <table className="w-full">
                      <thead className="bg-muted sticky top-0">
                        <tr><th className="text-left p-2">Alumno</th><th className="text-left p-2">Plan</th><th className="text-left p-2">Vence</th></tr>
                      </thead>
                      <tbody>
                        {bulkNotifyPreview.preview.map((p, i) => (
                          <tr key={i} className="border-t"><td className="p-2">{p.alumno}</td><td className="p-2">{p.plan}</td><td className="p-2">{p.fecha_fin}</td></tr>
                        ))}
                      </tbody>
                    </table>
                    {bulkNotifyPreview.count > bulkNotifyPreview.preview.length && (
                      <p className="p-2 text-muted-foreground">…y {bulkNotifyPreview.count - bulkNotifyPreview.preview.length} más</p>
                    )}
                  </div>
                )}
                <p className="text-xs text-muted-foreground">Idempotente por mes: si reenvías, el sistema evita duplicados con la misma clave del periodo.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkNotifyLoading}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmBulkNotify} disabled={bulkNotifyLoading || !bulkNotifyPreview?.count}>
              Enviar a {bulkNotifyPreview?.count ?? 0} alumno(s)
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>



      {/* Edit fecha dialog */}
      <Dialog open={!!editFechaDialog} onOpenChange={(open) => !open && setEditFechaDialog(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Editar fecha de vencimiento</DialogTitle>
            <DialogDescription>Cambiar la fecha de vencimiento para {editFechaDialog?.alumnos?.nombre}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Nueva fecha de vencimiento</Label>
              <Input type="date" value={editFechaValue} onChange={(e) => setEditFechaValue(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditFechaDialog(null)}>Cancelar</Button>
            <Button onClick={handleEditFecha}>Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manual payment dialog */}
      <Dialog open={!!manualPayDialog} onOpenChange={(open) => !open && setManualPayDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Registrar pago manual</DialogTitle>
            <DialogDescription>Registrar pago manual para {manualPayDialog?.alumnos?.nombre} — {manualPayDialog?.planes?.nombre}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Método de pago</Label>
              <Select value={manualPayData.metodo} onValueChange={(v) => setManualPayData((p) => ({ ...p, metodo: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((m) => (
                    <SelectItem key={m.key} value={m.key}>{m.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Fecha de pago</Label>
              <Input
                type="date"
                value={manualPayData.fecha_pago}
                onChange={(e) => setManualPayData((p) => ({
                  ...p,
                  fecha_pago: e.target.value,
                  fecha_fin: e.target.value ? endOfCalendarMonth(e.target.value) : "",
                }))}
              />
            </div>
            <div>
              <Label>Vence (fin de mes calendario)</Label>
              <Input type="date" value={manualPayData.fecha_fin} readOnly className="bg-muted/40 cursor-not-allowed" />
              <p className="text-xs text-muted-foreground mt-1">
                Todas las mensualidades cierran el último día del mes. No se permite vencimiento "rolling" a 30 días.
              </p>
            </div>
            <div>
              <Label>Observaciones</Label>
              <Textarea placeholder="Notas sobre el pago..." value={manualPayData.observaciones} onChange={(e) => setManualPayData((p) => ({ ...p, observaciones: e.target.value }))} rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManualPayDialog(null)}>Cancelar</Button>
            <Button onClick={handleRegistrarManual}>Registrar pago</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Recordatorio dialog */}
      <Dialog open={!!recordatorioDialog} onOpenChange={(open) => !open && setRecordatorioDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Enviar recordatorio por WhatsApp</DialogTitle>
            <DialogDescription>Se abrirá WhatsApp Web con el mensaje para {recordatorioDialog?.alumnos?.nombre}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Mensaje</Label>
              <Textarea
                value={recordatorioMsg || `Hola ${recordatorioDialog?.alumnos?.nombre}, te recordamos que tu pago de ${recordatorioDialog?.planes?.nombre} está pendiente. ¡Gracias!`}
                onChange={(e) => setRecordatorioMsg(e.target.value)}
                rows={4}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecordatorioDialog(null)}>Cancelar</Button>
            <Button onClick={() => recordatorioDialog && handleRecordatorio(recordatorioDialog)}>
              <Send className="w-4 h-4 mr-1" />Enviar por WhatsApp
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Correct method dialog (for student-reported payments) */}
      <Dialog open={!!correctMethodDialog} onOpenChange={(open) => !open && setCorrectMethodDialog(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Corregir método de pago</DialogTitle>
            <DialogDescription>
              {correctMethodDialog?.alumnos?.nombre} informó este pago como{" "}
              <strong>{getPaymentMethodLabel(correctMethodDialog?.metodo_pago)}</strong>.
              Si el medio real fue otro, corregilo acá.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Método real</Label>
              <Select value={correctMethodValue} onValueChange={setCorrectMethodValue}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((m) => (
                    <SelectItem key={m.key} value={m.key}>{m.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCorrectMethodDialog(null)}>Cancelar</Button>
            <Button onClick={handleCorrectMethod}>Guardar corrección</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Register Payment Modal */}
      <RegisterPaymentModal
        open={showRegisterPayment}
        onOpenChange={setShowRegisterPayment}
        onSuccess={fetchData}
      />
    </div>
  );
};

export default AdminPayments;
