import { useEffect, useMemo, useState } from "react";
import AdminCreateCambioDialog from "@/components/admin/AdminCreateCambioDialog";
import AdminOrderCambios from "@/components/admin/AdminOrderCambios";
import { bloqueaCambio, CAMBIO_SALE_STATES, useOrderCambios } from "@/components/admin/useOrderCambios";
import { getAvailablePortals } from "@/lib/portalPreference";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import {
  Search, FileSpreadsheet, FileText, Eye, Truck, Store, Package, MapPin,
  Phone, User, QrCode, MessageCircle, Mail, DollarSign, Ban, PackageCheck, AlertTriangle, RotateCcw,
} from "lucide-react";
import RegistrarDevolucionDialog from "@/components/admin/RegistrarDevolucionDialog";
import { RegistrarCobranzaDialog } from "@/components/admin/RegistrarCobranzaDialog";
import ResolverFaltaStockDialog from "@/components/admin/ResolverFaltaStockDialog";
import { RESOLUCION_LABEL, type ResolucionEconomica } from "@/lib/faltaStock";


import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { formatPrice } from "@/lib/currency";
import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { PreorderLabelData } from "@/lib/preorderLabels";
import OrderLabelPrintDialog from "@/components/deposito/OrderLabelPrintDialog";
import { ConfirmFullPaymentDialog } from "@/components/store/ConfirmFullPaymentDialog";
import { getPaymentMethodLabel } from "@/lib/paymentMethods";
import { NewSinceDot } from "@/components/admin/NoveltyDot";
import PruebasSection from "@/components/store/PruebasSection";
import { CASH_BLOCK_MESSAGE, isOrderPaid } from "@/lib/storeCashPayment";
import { ensureOrderInCamioneta, markOrderItemsEntregados, listCargasActivas, resolveSedeNombreEtiqueta, type CargaActiva } from "@/lib/camionetaSync";
import ElegirCajaDialog from "@/components/deposito/ElegirCajaDialog";
import { normalizePhoneAR } from "@/lib/phoneNormalize";

import {
  distributeOrderTotal,
  isLegacyInitialStatus,
  needsPhysicalReturn,
  operationalBadgeClass,
  operationalLabel,
  operationalOptions,
} from "@/lib/storeOrderStatus";



interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  producto_nombre: string;
  variante: any;
  cantidad: number;
  precio_unitario: number;
}

interface Order {
  id: string;
  order_number: number;
  alumno_id: string | null;
  customer_name: string;
  customer_email: string | null;
  total: number;
  currency: string;
  status: string;
  notes: string | null;
  shipping_tracking: string | null;
  created_at: string;
  metodo_pago: string | null;
  pagado_at: string | null;
  entrega_metodo: string | null;
  sede_retiro_id: string | null;
  envio_direccion: string | null;
  envio_contacto: string | null;
  envio_notas: string | null;
  envio_costo: number | null;
  envio_estado: string | null;
  delivered_at: string | null;
  stock_restored_at?: string | null;

  customer_phone?: string | null;
  es_externo?: boolean | null;
  supplier_notified_at?: string | null;
  items?: OrderItem[];
}

interface Alumno {
  id: string;
  nombre?: string | null;
  apellido?: string | null;
  email?: string | null;
  telefono?: string | null;
  documento?: string | null;
}

interface Sede {
  id: string;
  nombre: string;
  direccion?: string | null;
  ciudad?: string | null;
}

const STATUSES = [
  "pendiente",
  "pendiente_pago",
  "pendiente_pago_efectivo",
  "pagado",
  "preparando",
  "en_camioneta",
  "enviado",
  "entregado",
  "cancelado",
];

const ENVIO_ESTADOS = ["a_cotizar", "cotizado", "pagado", "enviado", "entregado"];

const estadoColor = (e: string) => operationalBadgeClass(e);

// El pago es independiente del estado operativo: sólo `pagado_at` manda.
const isPagado = (o: Order) => !!o.pagado_at;


const isEntregado = (o: Order) => o.status === "entregado" || !!o.delivered_at;

// Estado de pago consolidado para la columna PAGO
const getPagoStatus = (o: Order) => {
  if (o.status === "cancelado") return "irrelevante" as const;
  if (isPagado(o)) return "pagado" as const;
  if (isEntregado(o)) return "deuda_entregada" as const;
  return "pendiente" as const;
};

const varianteToKey = (v: Record<string, any>) =>
  Object.entries(v || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, val]) => `${k}: ${val}`)
    .join(" · ") || "—";

// Aplana líneas para exports
const flattenLines = (orders: Order[], alumnos: Record<string, Alumno>) => {
  const lines: {
    order_id: string;
    alumno: Alumno | undefined;
    customer_name: string;
    producto: string;
    variante: Record<string, any>;
    cantidad: number;
    precio_unitario: number;
    moneda: string;
  }[] = [];
  orders.forEach((o) => {
    const al = o.alumno_id ? alumnos[o.alumno_id] : undefined;
    (o.items || []).forEach((it) => {
      lines.push({
        order_id: o.id,
        alumno: al,
        customer_name: o.customer_name,
        producto: it.producto_nombre,
        variante: it.variante || {},
        cantidad: Number(it.cantidad || 0),
        precio_unitario: Number(it.precio_unitario || 0),
        moneda: o.currency,
      });
    });
  });
  return lines;
};

interface StoreOrdersProps {
  /** Si se pasa, solo muestra pedidos con estos status y bloquea el filtro */
  restrictStatuses?: string[];
  title?: string;
  subtitle?: string;
}

const StoreOrders = ({ restrictStatuses, title = "Pedidos", subtitle }: StoreOrdersProps = {}) => {
  const [rows, setRows] = useState<Order[]>([]);
  const [alumnosMap, setAlumnosMap] = useState<Record<string, Alumno>>({});
  const [sedesMap, setSedesMap] = useState<Record<string, Sede>>({});
  // Por defecto ocultamos los cancelados: no se borran, sólo salen del operativo diario.
  const [filterEstado, setFilterEstado] = useState(restrictStatuses ? "all" : "activos");
  const [filterEntrega, setFilterEntrega] = useState("all");
  const [filterProducto, setFilterProducto] = useState("all");
  const [search, setSearch] = useState("");
  const [soloDeudores, setSoloDeudores] = useState(false);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<Order | null>(null);
  const [cambioItem, setCambioItem] = useState<{orderId: string; itemId: string} | null>(null);
  const cambios = useOrderCambios("compra", detail?.id);
  const [access, setAccess] = useState({admin: false, deposito: false});
  useEffect(() => {
    let stale = false;
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return;
      const roles = await getAvailablePortals(session.user.id);
      if (!stale) setAccess({admin: roles.includes("admin"), deposito: roles.includes("deposito")});
    });
    return () => { stale = true; };
  }, []);
  const [label, setLabel] = useState<PreorderLabelData | null>(null);
  const [loadingLabel, setLoadingLabel] = useState(false);
  const [supplier, setSupplier] = useState<{ id: string; nombre: string; email: string | null; email_cc: string | null } | null>(null);
  const [notifying, setNotifying] = useState(false);
  const [payOrder, setPayOrder] = useState<Order | null>(null);
  const [cancelOrder, setCancelOrder] = useState<Order | null>(null);
  const [cajaPicker, setCajaPicker] = useState<{ orderId: string; patch: Partial<Order>; cargas: CargaActiva[] } | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [refundsByOrder, setRefundsByOrder] = useState<Record<string, number>>({});
  const [devolucionOrder, setDevolucionOrder] = useState<Order | null>(null);
  const [faltaStockOrder, setFaltaStockOrder] = useState<Order | null>(null);
  /** Claves "productId|Talle:L" con stock negativo (mercadería vendida que no existe). */
  const [stockNegativo, setStockNegativo] = useState<Set<string>>(new Set());
  /** Sustituciones por falta de stock ya resueltas, por order_item_id. */
  const [sustituciones, setSustituciones] = useState<Record<string, any>>({});
  const { toast } = useToast();

  useEffect(() => {
    void (async () => {
      const [{ data: neg }, { data: sus }] = await Promise.all([
        supabase.from("vw_stock_negativo" as any).select("product_id, variante").limit(500),
        supabase
          .from("store_cambios" as any)
          .select("id, order_id, order_item_id, producto_reemplazo_id, variante_destino, resolucion_economica, diferencia_precio, monto_absorbido, estado, reemplazo_estado, moneda")
          .eq("tipo", "sustitucion_falta_stock"),
      ]);
      setStockNegativo(new Set(((neg as any[]) || []).map((r) => `${r.product_id}|${r.variante || ""}`)));
      const map: Record<string, any> = {};
      ((sus as any[]) || []).forEach((s) => { if (s.order_item_id) map[s.order_item_id] = s; });
      setSustituciones(map);
    })();
  }, []);

  /** true si esa línea del pedido apunta a stock negativo (no hay mercadería real). */
  const itemSinStock = (it: OrderItem) => {
    if (!it.product_id) return false;
    const entries = Object.entries(it.variante || {}).filter(([, v]) => !!v);
    const keySorted = entries.sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}:${v}`).join("|");
    const keyPlain = entries.map(([k, v]) => `${k}:${v}`).join("|");
    return (
      stockNegativo.has(`${it.product_id}|${keySorted}`) ||
      stockNegativo.has(`${it.product_id}|${keyPlain}`) ||
      stockNegativo.has(`${it.product_id}|`)
    );
  };

  const tieneCambio = (it: OrderItem) =>
    cambios.rows.some(c => bloqueaCambio(c, it.id, it.product_id, it.variante));

  const puedeResolverFaltaStock = (o: Order) =>
    !cambios.loading && !cambios.failed && !isEntregado(o) &&
    !["cancelado", "cancelada", "entregado"].includes(o.status) &&
    (o.items || []).some((it) => !!it.product_id && !sustituciones[it.id] && !tieneCambio(it));


  // Reembolso de un pedido cancelado que sí tuvo pago (pagado_at manda).
  const refundInfo = (o: Order) => {
    const devuelto = refundsByOrder[o.id] || 0;
    const total = Number(o.total || 0);
    const aplica = o.status === "cancelado" && !!o.pagado_at && !!o.alumno_id && total > 0;
    return { aplica, devuelto, pendiente: Math.max(total - devuelto, 0) };
  };

  const anularPedido = async () => {
    if (!cancelOrder) return;
    if (!cancelReason.trim()) {
      toast({ title: "Falta el motivo", description: "Indicá por qué se anula el pedido.", variant: "destructive" });
      return;
    }
    setCancelling(true);
    const { data, error } = await supabase.rpc("cancel_store_order", {
      _order_id: cancelOrder.id,
      _reason: cancelReason.trim(),
    });
    setCancelling(false);
    if (error) {
      toast({ title: "Error al anular", description: error.message, variant: "destructive" });
      return;
    }
    const res: any = Array.isArray(data) ? data[0] : data;
    toast({
      title: "Pedido anulado",
      description: res?.retorno_pendiente
        ? "La mercadería está fuera del depósito: el stock queda pendiente de retorno físico."
        : "Stock devuelto y movimiento registrado.",
    });
    const paidOrder = cancelOrder.pagado_at && cancelOrder.alumno_id ? cancelOrder : null;
    if (cancelOrder.pagado_at) {
      toast({
        title: "Pago registrado · reembolso pendiente",
        description: "Anular no devuelve el dinero: registrá la devolución cuando hagas el reintegro.",
      });
    }
    setCancelOrder(null);
    setCancelReason("");
    if (detail?.id === cancelOrder.id) setDetail(null);
    await load();
    if (paidOrder) setDevolucionOrder({ ...paidOrder, status: "cancelado" });
  };

  const [returnBusy, setReturnBusy] = useState<string | null>(null);

  const confirmarRetorno = async (o: Order) => {
    setReturnBusy(o.id);
    const { error } = await (supabase.rpc as any)("confirm_cancelled_store_order_return", {
      _order_id: o.id,
    });
    setReturnBusy(null);
    if (error) {
      toast({ title: "No se pudo confirmar el retorno", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Retorno confirmado", description: "La mercadería volvió al depósito y el stock quedó restituido." });
    if (detail?.id === o.id) setDetail(null);
    load();
  };


  useEffect(() => {
    const run = async () => {
      setSupplier(null);
      const pids = (detail?.items || []).map((i) => i.product_id).filter(Boolean) as string[];
      if (!pids.length) return;
      const { data: prods } = await supabase
        .from("store_products")
        .select("id, supplier_id")
        .in("id", pids);
      const sid = (prods || []).map((p: any) => p.supplier_id).find(Boolean);
      if (!sid) return;
      const { data: sup } = await supabase
        .from("store_suppliers")
        .select("id, nombre, email, email_cc")
        .eq("id", sid)
        .maybeSingle();
      setSupplier((sup as any) || null);
    };
    run();
  }, [detail?.id]);

  const notifySupplier = async () => {
    if (!detail || !supplier?.email) return;
    setNotifying(true);
    const items = (detail.items || []).map((i) => ({
      producto_nombre: i.producto_nombre,
      variante: i.variante || {},
      cantidad_pedida: Number(i.cantidad) || 1,
      precio_unitario: null,
      notas: null,
    }));
    const entregaTxt =
      detail.entrega_metodo === "moto"
        ? `Envío a domicilio del cliente: ${detail.envio_direccion || "(a confirmar)"}`
        : "Entrega en la escuela (retiro del cliente en clase).";
    const { error } = await supabase.functions.invoke("send-supplier-order-email", {
      body: {
        templateName: "supplier-order-created",
        recipientEmail: supplier.email,
        idempotencyKey: `store-order-${detail.id}-supplier`,
        templateData: {
          proveedorNombre: supplier.nombre,
          numero: `VENTA-${detail.order_number}`,
          fechaPedido: new Date().toLocaleDateString("es-AR"),
          fechaEta: null,
          moneda: detail.currency || "ARS",
          totalEstimado: 0,
          notas: `Venta confirmada de Ciclismo Reybaud. ${entregaTxt}${detail.envio_notas ? ` Obs: ${detail.envio_notas}` : ""}`,
          items,
          contactoNombre: "Ciclismo Reybaud",
        },
      },
    });
    setNotifying(false);
    if (error) {
      toast({ title: "No se pudo enviar", description: error.message, variant: "destructive" });
      return;
    }
    await updateField(detail.id, { supplier_notified_at: new Date().toISOString() } as any);
    toast({ title: "Pedido enviado al proveedor", description: supplier.email });
  };

  const load = async () => {
    const { data: orders } = await supabase
      .from("store_orders")
      .select("*")
      .order("created_at", { ascending: false });
    const list = (orders as any[]) || [];

    // Items
    const orderIds = list.map((o) => o.id);
    let itemsByOrder: Record<string, OrderItem[]> = {};
    if (orderIds.length) {
      const { data: items } = await supabase
        .from("store_order_items")
        .select("*")
        .in("order_id", orderIds);
      (items || []).forEach((raw: any) => {
        const it: OrderItem = {
          id: raw.id,
          order_id: raw.order_id,
          product_id: raw.product_id ?? null,
          producto_nombre: raw.producto_nombre ?? raw.product_name ?? "—",
          variante: raw.variante ?? raw.variant_selection ?? {},
          cantidad: Number(raw.cantidad ?? raw.quantity ?? 0),
          precio_unitario: Number(raw.precio_unitario ?? raw.unit_price ?? 0),
        };
        (itemsByOrder[it.order_id] = itemsByOrder[it.order_id] || []).push(it);
      });

    }
    const enriched: Order[] = list.map((o: any) => ({ ...o, items: itemsByOrder[o.id] || [] }));
    setRows(enriched);

    if (enriched.length) {
      const alIds = Array.from(new Set(enriched.map((o) => o.alumno_id).filter(Boolean))) as string[];
      const sedeIds = Array.from(new Set(enriched.map((o) => o.sede_retiro_id).filter(Boolean))) as string[];
      const [{ data: alus }, { data: sds }] = await Promise.all([
        alIds.length
          ? supabase.from("alumnos").select("id, nombre, apellido, email, telefono, documento").in("id", alIds)
          : Promise.resolve({ data: [] as any[] }),
        sedeIds.length
          ? supabase.from("sedes").select("id, nombre, direccion, ciudad").in("id", sedeIds)
          : Promise.resolve({ data: [] as any[] }),
      ]);
      const am: Record<string, Alumno> = {};
      (alus || []).forEach((a: any) => { am[a.id] = a; });
      setAlumnosMap(am);
      const sm: Record<string, Sede> = {};
      (sds || []).forEach((s: any) => { sm[s.id] = s; });
      setSedesMap(sm);
    }

    // Devoluciones ya registradas por pedido (para el estado de reembolso)
    const cancelIds = enriched.filter((o) => o.status === "cancelado").map((o) => o.id);
    if (cancelIds.length) {
      const { data: devs } = await (supabase.from("devoluciones") as any)
        .select("store_order_id, monto")
        .in("store_order_id", cancelIds);
      const acc: Record<string, number> = {};
      (devs || []).forEach((d: any) => {
        if (!d.store_order_id) return;
        acc[d.store_order_id] = (acc[d.store_order_id] || 0) + Number(d.monto || 0);
      });
      setRefundsByOrder(acc);
    } else {
      setRefundsByOrder({});
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const productosUnicos = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => (r.items || []).forEach((it) => set.add(it.producto_nombre)));
    return Array.from(set).sort();
  }, [rows]);

  const filtered = rows.filter((r) => {
    if (restrictStatuses && (!restrictStatuses.includes(r.status) || !!r.delivered_at)) return false;
    if (filterEstado === "activos" && r.status === "cancelado") return false;
    if (filterEstado === "cancelados" && r.status !== "cancelado") return false;
    if (!["all", "activos", "cancelados"].includes(filterEstado) && r.status !== filterEstado) return false;
    if (filterEntrega !== "all" && (r.entrega_metodo || "") !== filterEntrega) return false;
    if (filterProducto !== "all" && !(r.items || []).some((it) => it.producto_nombre === filterProducto)) return false;
    if (soloDeudores) {
      const s = getPagoStatus(r);
      if (s !== "deuda_entregada" && s !== "pendiente") return false;
    }
    if (search) {
      const s = search.trim().toLowerCase().replace(/^#\s*(?=\d)/, "#");
      const al = r.alumno_id ? alumnosMap[r.alumno_id] : null;
      const nombre = al ? `${al.nombre || ""} ${al.apellido || ""}` : r.customer_name;
      const email = al?.email || r.customer_email || "";
      const documento = al?.documento || "";
      const productos = (r.items || []).map((i) => i.producto_nombre).join(" ");
      const haystack = `${nombre} ${email} ${documento} ${productos} #${r.order_number}`.toLowerCase();
      if (/^#?\d{1,6}$/.test(s) ? String(r.order_number) !== s.replace(/^#/, "") : !haystack.includes(s)) return false;
    }
    return true;
  });

  const deudoresCount = useMemo(
    () => rows.filter((r) => {
      const s = getPagoStatus(r);
      return s === "deuda_entregada" || s === "pendiente";
    }).length,
    [rows],
  );
  const deudaEntregadaCount = useMemo(
    () => rows.filter((r) => getPagoStatus(r) === "deuda_entregada").length,
    [rows],
  );
  const canceladosCount = useMemo(
    () => rows.filter((r) => r.status === "cancelado").length,
    [rows],
  );

  const updateField = async (id: string, patch: Partial<Order>, cargaId?: string) => {
    // Marcar "en camioneta" = ya se cargó físicamente: registramos en qué caja.
    if ((patch as any).status === "en_camioneta") {
      const res = await ensureOrderInCamioneta(id, cargaId);
      if (!res.ok) {
        if (res.reason === "NEEDS_BOX") {
          const activas = await listCargasActivas();
          setCajaPicker({ orderId: id, patch, cargas: activas });
          return;
        }
        toast({ title: "No se puede marcar en camioneta", description: res.reason, variant: "destructive" });
        return;
      }
    }
    const { error } = await supabase.from("store_orders").update(patch as any).eq("id", id);
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }
    if ((patch as any).status === "entregado") await markOrderItemsEntregados(id);
    toast({ title: "Actualizado" });
    load();
    if (detail?.id === id) setDetail({ ...detail, ...patch } as Order);
  };


  const registrarPago = async (
    o: Order,
    value: { metodo_pago: string; referencia?: string | null; monto: number; partial: boolean },
  ) => {
    if (isOrderPaid(o as any)) {
      toast({ title: "No se puede cobrar", description: CASH_BLOCK_MESSAGE.ya_pagado, variant: "destructive" });
      return;
    }
    if (o.status === "cancelado") {
      toast({ title: "No se puede cobrar", description: CASH_BLOCK_MESSAGE.cancelado, variant: "destructive" });
      return;
    }
    const nowIso = new Date().toISOString();
    const traza = `[${new Date().toLocaleString("es-AR")}] Pago registrado por admin · ${getPaymentMethodLabel(value.metodo_pago)} · ${formatPrice(value.monto, o.currency)}${value.referencia ? ` · Ref: ${value.referencia}` : ""}`;
    const patch: any = {
      pagado_at: nowIso,
      metodo_pago: value.metodo_pago,
      notes: [o.notes, traza].filter(Boolean).join("\n"),
    };
    // El cobro no pisa el estado operativo: sólo mueve los status legacy iniciales.
    if (isLegacyInitialStatus(o.status)) patch.status = "pagado";

    // Sólo cobra si el pedido sigue sin pago registrado (evita duplicar el ingreso).
    const { data, error } = await supabase
      .from("store_orders")
      .update(patch)
      .eq("id", o.id)
      .is("pagado_at", null)
      .neq("status", "cancelado")
      .select("id");
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }
    if (!data || data.length === 0) {
      toast({ title: "Sin cambios", description: "El cobro ya estaba registrado.", variant: "destructive" });
      load();
      return;
    }
    toast({ title: "✓ Pago registrado", description: getPaymentMethodLabel(value.metodo_pago) });
    if (detail?.id === o.id) setDetail({ ...detail, ...patch });
    load();
  };


  const imprimirEtiqueta = async (o: Order) => {
    if (loadingLabel) return;
    const al = o.alumno_id ? alumnosMap[o.alumno_id] : null;
    // Sede: la del pedido o, si falta, la resuelta desde la ficha del alumno.
    setLoadingLabel(true);
    const sedeNombre = await resolveSedeNombreEtiqueta(o, sedesMap)
      .catch(() => null)
      .finally(() => setLoadingLabel(false));
    const firstItem = (o.items || [])[0];
    const productoNombre = (o.items || []).length > 1
      ? `${(o.items || []).length} productos`
      : firstItem?.producto_nombre || "Pedido";
    const total = Number(o.total || 0);
    const pagado = isPagado(o);
    setLabel({
      id: o.id,
      alumno_id: o.alumno_id || undefined,
      short_number: `#${o.order_number}`,
      producto_nombre: productoNombre,
      cantidad: (o.items || []).reduce((s, i) => s + Number(i.cantidad || 0), 0) || 1,
      variante: firstItem?.variante || {},
      items: (o.items || []).map((i) => ({
        nombre: i.producto_nombre,
        producto_nombre: i.producto_nombre,
        variante: i.variante,
        cantidad: Number(i.cantidad || 1) || 1,
        precio: i.precio_unitario,
      })),

      precio_total: total,
      sena_monto: pagado ? total : 0,
      saldo_pendiente: pagado ? 0 : total,
      moneda: o.currency,
      estado_pago_sena: pagado ? "confirmada" : "pendiente",
      entrega_metodo: o.entrega_metodo,
      sede_nombre: sedeNombre,
      envio_direccion: o.envio_direccion,
      envio_contacto: o.envio_contacto,
      envio_notas: o.envio_notas,
      alumno_nombre: `${al?.nombre || ""} ${al?.apellido || ""}`.trim() || o.customer_name,
      alumno_email: al?.email || o.customer_email,
      alumno_telefono: al?.telefono || null,
      created_at: o.created_at,
    });
  };

  const enviarWhatsApp = (o: Order) => {
    const al = o.alumno_id ? alumnosMap[o.alumno_id] : null;
    const telRaw = al?.telefono || o.customer_phone || "";
    const waTel = normalizePhoneAR(telRaw);
    if (!waTel) {
      toast({ title: "Sin teléfono", description: "El cliente no tiene WhatsApp cargado.", variant: "destructive" });
      return;
    }

    const nombre = al?.nombre || o.customer_name.split(" ")[0] || "";
    const total = Number(o.total || 0);
    const pagado = isPagado(o);

    const lines: string[] = [];
    lines.push(`Hola ${nombre}! 👋`);
    lines.push("");
    if (o.status === "en_camioneta") {
      if (pagado) {
        lines.push(`Te confirmo tu pedido *#${o.order_number}* (${formatPrice(total, o.currency)}) ya está en la camioneta.`);
      } else {
        lines.push(`Tu pedido *#${o.order_number}* ya está en la camioneta.`);
        lines.push(`Queda pendiente el pago de *${formatPrice(total, o.currency)}*.`);
        lines.push("");
        lines.push("¡Gracias!");
      }
    } else if (pagado) {
      lines.push(`Te confirmo tu pedido *#${o.order_number}* (${formatPrice(total, o.currency)}).`);
      if (o.entrega_metodo === "retiro_sede") {
        const sede = o.sede_retiro_id ? sedesMap[o.sede_retiro_id] : null;
        lines.push(`Lo podés retirar en: ${sede?.nombre || "nuestra sede"}.`);
      } else if (o.entrega_metodo === "envio_moto") {
        lines.push(`Te lo enviamos a: ${o.envio_direccion || "la dirección registrada"}.`);
      }
    } else {
      lines.push(`Te paso el recordatorio del pedido *#${o.order_number}*:`);
      lines.push(`Total: *${formatPrice(total, o.currency)}*`);
      lines.push(`Por favor confirmá el pago así lo preparamos. ¡Gracias!`);
    }
    lines.push("");
    lines.push("— Ciclismo Reybaud");
    const msg = encodeURIComponent(lines.join("\n"));
    window.open(`https://wa.me/${waTel}?text=${msg}`, "_blank");
  };

  // ─── Export: pedido al proveedor ───
  const exportarProveedor = async () => {
    if (filtered.length === 0) {
      toast({ title: "Nada para exportar", variant: "destructive" });
      return;
    }
    const lines = flattenLines(filtered, alumnosMap);
    const wb = new ExcelJS.Workbook();

    const sheet1 = wb.addWorksheet("Resumen por talle");
    sheet1.columns = [
      { header: "Producto", key: "producto", width: 40 },
      { header: "Variante", key: "variante", width: 28 },
      { header: "Cantidad", key: "cantidad", width: 12 },
    ];
    const grouped = new Map<string, { producto: string; variante: string; cantidad: number }>();
    lines.forEach((l) => {
      const v = varianteToKey(l.variante);
      const key = `${l.producto}__${v}`;
      const ex = grouped.get(key);
      if (ex) ex.cantidad += l.cantidad;
      else grouped.set(key, { producto: l.producto, variante: v, cantidad: l.cantidad });
    });
    Array.from(grouped.values())
      .sort((a, b) => a.producto.localeCompare(b.producto) || a.variante.localeCompare(b.variante))
      .forEach((g) => sheet1.addRow(g));
    sheet1.getRow(1).font = { bold: true };

    const sheet2 = wb.addWorksheet("Detalle por alumno");
    sheet2.columns = [
      { header: "Fecha", key: "fecha", width: 12 },
      { header: "#", key: "numero", width: 8 },
      { header: "Cliente", key: "alumno", width: 28 },
      { header: "DNI", key: "dni", width: 12 },
      { header: "Teléfono", key: "telefono", width: 16 },
      { header: "Producto", key: "producto", width: 40 },
      { header: "Variante", key: "variante", width: 24 },
      { header: "Cant", key: "cantidad", width: 8 },
      { header: "Entrega", key: "entrega", width: 14 },
      { header: "Sede / Dirección", key: "sede", width: 36 },
      { header: "Estado", key: "estado", width: 16 },
      { header: "Pago", key: "pago", width: 14 },
    ];
    filtered.forEach((r) => {
      const al = r.alumno_id ? alumnosMap[r.alumno_id] : null;
      const sede = r.sede_retiro_id ? sedesMap[r.sede_retiro_id]?.nombre : null;
      const entrega = r.entrega_metodo === "envio_moto" ? "Envío moto" : r.entrega_metodo === "retiro_sede" ? "Retiro sede" : "—";
      const destino = r.entrega_metodo === "envio_moto" ? (r.envio_direccion || "—") : (sede || "—");
      const itemList = (r.items || []).length > 0 ? r.items! : [{ producto_nombre: "—", variante: {}, cantidad: 1 } as any];
      itemList.forEach((it: any, idx: number) => {
        sheet2.addRow({
          fecha: idx === 0 ? new Date(r.created_at).toLocaleDateString("es-AR") : "",
          numero: idx === 0 ? r.order_number : "",
          alumno: idx === 0 ? (`${al?.nombre || ""} ${al?.apellido || ""}`.trim() || r.customer_name) : "",
          dni: idx === 0 ? (al?.documento || "") : "",
          telefono: idx === 0 ? (al?.telefono || "") : "",
          producto: it.producto_nombre,
          variante: varianteToKey(it.variante || {}),
          cantidad: it.cantidad,
          entrega: idx === 0 ? entrega : "",
          sede: idx === 0 ? destino : "",
          estado: idx === 0 ? operationalLabel(r.status) : "",
          pago: idx === 0 ? (isPagado(r) ? "PAGADO" : "PENDIENTE") : "",
        });
      });
    });
    sheet2.getRow(1).font = { bold: true };

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pedidos-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ─── Export: PDF resumen ───
  const exportarPDF = () => {
    if (filtered.length === 0) {
      toast({ title: "Nada para exportar", variant: "destructive" });
      return;
    }
    const lines = flattenLines(filtered, alumnosMap);
    const grouped = new Map<string, { producto: string; variante: string; cantidad: number }>();
    lines.forEach((l) => {
      const v = varianteToKey(l.variante);
      const key = `${l.producto}__${v}`;
      const ex = grouped.get(key);
      if (ex) ex.cantidad += l.cantidad;
      else grouped.set(key, { producto: l.producto, variante: v, cantidad: l.cantidad });
    });

    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text("Resumen de pedidos", 14, 16);
    doc.setFontSize(10);
    doc.text(`Generado: ${new Date().toLocaleString("es-AR")}`, 14, 22);
    doc.text(`Pedidos incluidos: ${filtered.length}`, 14, 28);

    autoTable(doc, {
      startY: 34,
      head: [["Producto", "Variante", "Cantidad"]],
      body: Array.from(grouped.values())
        .sort((a, b) => a.producto.localeCompare(b.producto) || a.variante.localeCompare(b.variante))
        .map((g) => [g.producto, g.variante, String(g.cantidad)]),
      styles: { fontSize: 9 },
      headStyles: { fillColor: [40, 40, 40] },
    });

    doc.save(`pedidos-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  // ─── Export: orden de venta individual ───
  const exportarOrdenVenta = (r: Order) => {
    const al = r.alumno_id ? alumnosMap[r.alumno_id] : null;
    const sede = r.sede_retiro_id ? sedesMap[r.sede_retiro_id] : null;
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text(`Orden de venta — Pedido #${r.order_number}`, 14, 18);
    doc.setFontSize(10);
    doc.text(`Fecha: ${new Date(r.created_at).toLocaleString("es-AR")}`, 14, 25);

    doc.setFontSize(11);
    doc.text("Cliente", 14, 36);
    doc.setFontSize(9);
    doc.text(`${al?.nombre || ""} ${al?.apellido || ""}`.trim() || r.customer_name, 14, 42);
    doc.text(`DNI: ${al?.documento || "—"}   ·   Tel: ${al?.telefono || "—"}`, 14, 47);
    doc.text(`Email: ${al?.email || r.customer_email || "—"}`, 14, 52);

    doc.setFontSize(11);
    doc.text("Entrega", 14, 62);
    doc.setFontSize(9);
    if (r.entrega_metodo === "envio_moto") {
      doc.text("Envío por moto", 14, 68);
      doc.text(`Dirección: ${r.envio_direccion || "—"}`, 14, 73);
      doc.text(`Contacto: ${r.envio_contacto || "—"}`, 14, 78);
      if (r.envio_notas) doc.text(`Notas: ${r.envio_notas}`, 14, 83);
    } else if (r.entrega_metodo === "retiro_sede") {
      doc.text(`Retiro en sede: ${sede?.nombre || "—"}`, 14, 68);
      if (sede?.direccion) doc.text(`${sede.direccion}${sede.ciudad ? `, ${sede.ciudad}` : ""}`, 14, 73);
    } else {
      doc.text("Sin método de entrega definido", 14, 68);
    }

    // Importes en la moneda del pedido: los precios base pueden ser legacy en otra moneda.
    const rawItems = r.items || [];
    const pdfAmounts = distributeOrderTotal(
      rawItems.map((it) => ({ unit_price: it.precio_unitario, quantity: it.cantidad })),
      Number(r.total || 0),
    );
    const items = rawItems.map((it, idx) => [
      it.producto_nombre,
      varianteToKey(it.variante || {}),
      String(it.cantidad),
      formatPrice(pdfAmounts[idx] ?? 0, r.currency),
    ]);


    autoTable(doc, {
      startY: 94,
      head: [["Producto", "Variante", "Cant", "Precio"]],
      body: items.length ? items : [["—", "—", "—", "—"]],
      styles: { fontSize: 9 },
      headStyles: { fillColor: [40, 40, 40] },
    });

    const afterY = (doc as any).lastAutoTable.finalY + 8;
    doc.setFontSize(10);
    doc.text(`Total: ${formatPrice(Number(r.total), r.currency)}`, 140, afterY);
    doc.text(`Estado: ${operationalLabel(r.status)}`, 140, afterY + 6);
    doc.text(`Pago: ${isPagado(r) ? "PAGADO" : "PENDIENTE"}`, 140, afterY + 12);

    doc.save(`pedido-${r.order_number}.pdf`);
  };

  if (loading) return <div className="animate-pulse text-muted-foreground">Cargando pedidos...</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-heading font-bold">{title}</h1>
          {subtitle && <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={exportarProveedor}>
            <FileSpreadsheet className="w-4 h-4 mr-1" /> Excel
          </Button>
          <Button variant="outline" size="sm" onClick={exportarPDF}>
            <FileText className="w-4 h-4 mr-1" /> PDF resumen
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por cliente, #, producto, DNI..."
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={filterProducto} onValueChange={setFilterProducto}>
          <SelectTrigger className="w-[200px]"><SelectValue placeholder="Producto" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los productos</SelectItem>
            {productosUnicos.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterEntrega} onValueChange={setFilterEntrega}>
          <SelectTrigger className="w-[160px]"><SelectValue placeholder="Entrega" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toda entrega</SelectItem>
            <SelectItem value="retiro_sede">Retiro en sede</SelectItem>
            <SelectItem value="envio_moto">Envío por moto</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterEstado} onValueChange={setFilterEstado}>
          <SelectTrigger className="w-[200px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            {!restrictStatuses && <SelectItem value="activos">Activos (sin cancelados)</SelectItem>}
            <SelectItem value="all">{restrictStatuses ? "Todos (nuevos)" : "Todos los estados"}</SelectItem>
            {!restrictStatuses && <SelectItem value="cancelados">Cancelados</SelectItem>}
            {(restrictStatuses || STATUSES).map((e) => (
              <SelectItem key={e} value={e}>{operationalLabel(e)}</SelectItem>
            ))}

          </SelectContent>
        </Select>
        <div className="flex items-center gap-3 self-center ml-auto text-xs">
          <button
            type="button"
            onClick={() => setSoloDeudores((v) => !v)}
            className={`px-2 py-1 rounded font-heading uppercase tracking-wider transition-colors ${
              soloDeudores
                ? "bg-destructive text-destructive-foreground"
                : "bg-destructive/15 text-destructive hover:bg-destructive/25"
            }`}
            title="Mostrar solo pedidos sin pagar"
          >
            {soloDeudores ? "✓ " : ""}Deudores: {deudoresCount}
            {deudaEntregadaCount > 0 && <span className="ml-1 opacity-80">({deudaEntregadaCount} entregados)</span>}
          </button>
          {!restrictStatuses && filterEstado === "activos" && canceladosCount > 0 && (
            <button
              type="button"
              onClick={() => setFilterEstado("cancelados")}
              className="text-muted-foreground hover:text-foreground underline underline-offset-2"
              title="Los cancelados no se borran, sólo se ocultan del operativo"
            >
              {canceladosCount} cancelado{canceladosCount === 1 ? "" : "s"} oculto{canceladosCount === 1 ? "" : "s"}
            </button>
          )}
          <span className="text-muted-foreground">{filtered.length} pedido(s)</span>
        </div>

      </div>

      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="px-3 py-3 text-left text-xs font-heading uppercase">Fecha</th>
              <th className="px-3 py-3 text-left text-xs font-heading uppercase">#</th>
              <th className="px-3 py-3 text-left text-xs font-heading uppercase">Cliente</th>
              <th className="px-3 py-3 text-left text-xs font-heading uppercase">Producto</th>
              <th className="px-3 py-3 text-center text-xs font-heading uppercase">Cant.</th>
              <th className="px-3 py-3 text-center text-xs font-heading uppercase">Entrega</th>
              <th className="px-3 py-3 text-right text-xs font-heading uppercase">Total</th>
              <th className="px-3 py-3 text-center text-xs font-heading uppercase">Pago</th>
              <th className="px-3 py-3 text-center text-xs font-heading uppercase">Estado</th>
              <th className="px-3 py-3 text-right text-xs font-heading uppercase"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.map((r) => {
              const al = r.alumno_id ? alumnosMap[r.alumno_id] : null;
              const items = r.items || [];
              const totalCant = items.reduce((s, i) => s + Number(i.cantidad || 0), 0);
              const pagoStatus = getPagoStatus(r);
              const isDeudaEntregada = pagoStatus === "deuda_entregada";
              const rowCls = isDeudaEntregada
                ? "hover:bg-destructive/10 cursor-pointer bg-destructive/5 border-l-2 border-destructive"
                : "hover:bg-muted/30 cursor-pointer";
              const productoLabel =
                items.length === 0
                  ? "—"
                  : items.length === 1
                  ? items[0].producto_nombre
                  : `${items.length} productos`;
              const productoSub =
                items.length === 1
                  ? varianteToKey(items[0].variante || {})
                  : items.length > 1
                  ? items.map((i) => i.producto_nombre).join(" · ")
                  : "";

              return (
                <tr key={r.id} className={rowCls} onClick={() => setDetail(r)}>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {new Date(r.created_at).toLocaleDateString("es-AR")}
                  </td>
                  <td className="px-3 py-2 text-xs font-mono">
                    <span className="inline-flex items-center gap-1.5">
                      <NewSinceDot createdAt={r.created_at} section="tienda_ventas" />
                      #{r.order_number}
                    </span>
                  </td>

                  <td className="px-3 py-2">
                    <div>{`${al?.nombre || ""} ${al?.apellido || ""}`.trim() || r.customer_name}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {al?.telefono || al?.email || r.customer_email || ""}
                    </div>
                  </td>
                  <td className="px-3 py-2 max-w-[260px]">
                    <div className="font-medium truncate">{productoLabel}</div>
                    {productoSub && (
                      <div className="text-[10px] text-muted-foreground truncate">{productoSub}</div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-center">{totalCant || "—"}</td>
                  <td className="px-3 py-2 text-center text-xs">
                    {r.entrega_metodo === "envio_moto" ? (
                      <span className="inline-flex items-center gap-1 text-primary"><Truck className="w-3 h-3" /> Moto</span>
                    ) : r.entrega_metodo === "retiro_sede" ? (
                      <span className="inline-flex items-center gap-1 text-cyan"><Store className="w-3 h-3" /> Sede</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-heading">{formatPrice(Number(r.total), r.currency)}</td>
                  <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                    {pagoStatus === "pagado" ? (
                      <span className="inline-block text-[10px] font-heading uppercase px-2 py-1 rounded bg-emerald-500/20 text-emerald-400" title="Pago registrado">
                        Pagado
                      </span>
                    ) : pagoStatus === "deuda_entregada" ? (
                      <span
                        className="inline-flex flex-col items-center gap-0.5 text-[10px] font-heading uppercase px-2 py-1 rounded bg-destructive text-destructive-foreground"
                        title="Producto entregado sin pago — cobrar"
                      >
                        <span>⚠ Debe</span>
                        <span className="font-mono normal-case">{formatPrice(Number(r.total), r.currency)}</span>
                      </span>
                    ) : pagoStatus === "irrelevante" ? (
                      <span className="inline-block text-[10px] font-heading uppercase px-2 py-1 rounded bg-muted text-muted-foreground">—</span>
                    ) : (
                      <span className="inline-block text-[10px] font-heading uppercase px-2 py-1 rounded bg-amber-500/20 text-amber-400" title="Sin pago registrado">
                        Pendiente
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                    <Select
                      value={r.status}
                      onValueChange={(v) => updateField(r.id, { status: v } as any)}
                      disabled={r.status === "cancelado"}
                    >
                      <SelectTrigger className={`h-7 text-xs w-[160px] mx-auto ${estadoColor(r.status)}`}>
                        <SelectValue>{operationalLabel(r.status)}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {operationalOptions(r.status).filter((e) => e.value !== "cancelado").map((e) => (
                          <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {needsPhysicalReturn(r) && (
                      <div className="text-[10px] text-destructive mt-1 flex items-center justify-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> Retorno pendiente
                      </div>
                    )}
                    {refundInfo(r).aplica && (
                      refundInfo(r).pendiente > 0 ? (
                        <div className="text-[10px] text-amber-500 mt-1 flex items-center justify-center gap-1">
                          <RotateCcw className="w-3 h-3" /> Reembolso pendiente
                        </div>
                      ) : (
                        <div className="text-[10px] text-emerald-500 mt-1">Devuelto</div>
                      )
                    )}
                  </td>

                  <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-1">
                      {!isPagado(r) && r.status !== "cancelado" && (
                        <Button size="sm" variant="ghost" title="Registrar pago" className="text-emerald-500 hover:text-emerald-400" onClick={() => setPayOrder(r)}>
                          <DollarSign className="w-4 h-4" />
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" title="Enviar mensaje por WhatsApp" className="text-green-500 hover:text-green-400" onClick={() => enviarWhatsApp(r)}>
                        <MessageCircle className="w-4 h-4" />
                      </Button>
                      <Button size="sm" variant="ghost" title="Etiquetas NIIMBOT" aria-label={`Etiquetas NIIMBOT del pedido #${r.order_number}`} disabled={loadingLabel} className="bg-cyan/10 hover:bg-cyan/20 text-cyan" onClick={() => imprimirEtiqueta(r)}>
                        <QrCode className="w-4 h-4" />
                      </Button>
                      <Button size="sm" variant="ghost" title="Ver detalle" onClick={() => setDetail(r)}>
                        <Eye className="w-4 h-4" />
                      </Button>
                      {needsPhysicalReturn(r) && (
                        <Button size="sm" variant="ghost" title="Confirmar retorno al depósito" className="text-destructive hover:text-destructive" disabled={returnBusy === r.id} onClick={() => confirmarRetorno(r)}>
                          <PackageCheck className="w-4 h-4" />
                        </Button>
                      )}
                      {r.status !== "cancelado" && (
                        <Button size="sm" variant="ghost" title="Anular pedido" className="text-destructive hover:text-destructive" onClick={() => { setCancelOrder(r); setCancelReason(""); }}>
                          <Ban className="w-4 h-4" />
                        </Button>
                      )}
                      {refundInfo(r).aplica && refundInfo(r).pendiente > 0 && (
                        <Button size="sm" variant="ghost" title="Registrar devolución" className="text-amber-500 hover:text-amber-400" onClick={() => setDevolucionOrder(r)}>
                          <RotateCcw className="w-4 h-4" />
                        </Button>
                      )}


                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {filtered.length === 0 && <div className="p-8 text-center text-muted-foreground">No hay pedidos con esos filtros.</div>}
      </div>

      {/* DETAIL DRAWER */}
      <Sheet open={!!detail} onOpenChange={(v) => !v && setDetail(null)}>
        <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
          {detail && (() => {
            const al = detail.alumno_id ? alumnosMap[detail.alumno_id] : null;
            const sede = detail.sede_retiro_id ? sedesMap[detail.sede_retiro_id] : null;
            const items = detail.items || [];
            return (
              <>
                <SheetHeader>
                  <SheetTitle className="font-heading">Pedido #{detail.order_number}</SheetTitle>
                  <SheetDescription>
                    {new Date(detail.created_at).toLocaleString("es-AR")}
                  </SheetDescription>
                </SheetHeader>

                <div className="mt-4 space-y-4 text-sm">
                  {/* Falta de stock: el original no se puede entregar */}
                  {items.some(itemSinStock) && !["cancelado", "cancelada", "entregado"].includes(detail.status) && (
                    <section className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
                      <div className="font-medium text-amber-400 flex items-center gap-1">
                        <AlertTriangle className="w-4 h-4" /> Falta de stock detectada · original no entregado
                      </div>
                      <p className="text-xs text-muted-foreground">Resolver sustitución.</p>
                      <Button size="sm" variant="outline" onClick={() => setFaltaStockOrder(detail)}>
                        Resolver falta de stock
                      </Button>
                    </section>
                  )}


                  {detail.status === "cancelado" && (
                    <section className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 space-y-2">
                      <div className="font-medium text-destructive">Compra cancelada</div>
                      {needsPhysicalReturn(detail) && (
                        <>
                          <p className="text-xs text-muted-foreground">
                            El stock todavía no se repuso: falta que la mercadería vuelva físicamente al depósito.
                          </p>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={returnBusy === detail.id}
                            onClick={() => confirmarRetorno(detail)}
                          >
                            Confirmar retorno al depósito
                          </Button>
                        </>
                      )}
                      {detail.pagado_at && !refundInfo(detail).aplica && (
                        <p className="text-xs text-muted-foreground">Pago registrado · reembolso a gestionar</p>
                      )}
                      {refundInfo(detail).aplica && (
                        refundInfo(detail).pendiente > 0 ? (
                          <div className="space-y-2">
                            <p className="text-xs text-amber-500">
                              Reembolso pendiente: {formatPrice(refundInfo(detail).pendiente, detail.currency)}
                              {refundInfo(detail).devuelto > 0
                                ? ` (ya devuelto ${formatPrice(refundInfo(detail).devuelto, detail.currency)})`
                                : ""}
                            </p>
                            <Button size="sm" variant="outline" onClick={() => setDevolucionOrder(detail)}>
                              <RotateCcw className="w-4 h-4 mr-1" /> Registrar devolución
                            </Button>
                          </div>
                        ) : (
                          <p className="text-xs text-emerald-500">
                            Devuelto · {formatPrice(refundInfo(detail).devuelto, detail.currency)}
                          </p>
                        )
                      )}
                    </section>
                  )}

                  {/* Cliente */}
                  <section className="rounded-lg border border-border p-3 space-y-1">
                    <h4 className="text-[11px] font-heading uppercase text-muted-foreground flex items-center gap-1"><User className="w-3 h-3" /> Cliente</h4>
                    <div className="font-medium">{`${al?.nombre || ""} ${al?.apellido || ""}`.trim() || detail.customer_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {al?.documento && <>DNI {al.documento} · </>}
                      {al?.telefono && <><Phone className="inline w-3 h-3" /> {al.telefono} · </>}
                      {al?.email || detail.customer_email}
                    </div>
                  </section>

                  {/* Pedido */}
                  <section className="rounded-lg border border-border p-3 space-y-2">
                    <h4 className="text-[11px] font-heading uppercase text-muted-foreground flex items-center gap-1"><Package className="w-3 h-3" /> Productos</h4>
                    {items.length === 0 ? (
                      <div className="text-xs text-muted-foreground italic">Sin items registrados.</div>
                    ) : (
                      <ul className="divide-y divide-border">
                        {(() => {
                          // Importes visuales en la moneda del pedido (precios base legacy aparte).
                          const amounts = distributeOrderTotal(
                            items.map((it) => ({ unit_price: it.precio_unitario, quantity: it.cantidad })),
                            Number(detail.total || 0),
                          );
                          return items.map((it, i) => {
                            const sus = sustituciones[it.id];
                            return (
                            <li key={it.id} className="py-2 space-y-1">
                              <div className="flex justify-between gap-2">
                                <div className="font-medium">{it.producto_nombre} <span className="text-muted-foreground">x{it.cantidad}</span></div>
                                <div className="text-xs text-muted-foreground">{formatPrice(amounts[i] ?? 0, detail.currency)}</div>
                              </div>
                              {Object.keys(it.variante || {}).length > 0 && (
                                <div className="text-[11px] text-muted-foreground">{varianteToKey(it.variante)}</div>
                              )}
                              {!isEntregado(detail) && itemSinStock(it) && !sus && (
                                <div className="text-[11px] text-amber-400 flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3" /> Sin stock real · original no entregado
                                </div>
                              )}
                              {sus && (
                                <div className="text-[11px] text-cyan">
                                  Sustitución por falta de stock ·{" "}
                                  {RESOLUCION_LABEL[sus.resolucion_economica as ResolucionEconomica] || "sin ajuste"}
                                  {Number(sus.diferencia_precio)
                                    ? ` · ${formatPrice(Math.abs(Number(sus.diferencia_precio)), sus.moneda || detail.currency)}`
                                    : ""}
                                  {" · "}reemplazo: {sus.reemplazo_estado}
                                </div>
                              )}
                              {access.admin && detail.alumno_id && CAMBIO_SALE_STATES.includes(detail.status) &&
                                it.product_id && !cambios.loading && !cambios.failed && !tieneCambio(it) && (
                                <Button size="sm" variant="outline" className="w-full mt-2 h-10" onClick={() => setCambioItem({orderId: detail.id, itemId: it.id})}>
                                  <RotateCcw className="w-4 h-4 mr-2"/> Agregar cambio
                                </Button>
                              )}
                            </li>
                            );
                          });
                        })()}
                      </ul>
                    )}
                    {cambios.loading && <p className="text-sm text-muted-foreground">Verificando cambios…</p>}
                    {cambios.failed && <Button variant="outline" onClick={cambios.refresh}>Reintentar consulta de cambios</Button>}
                    {puedeResolverFaltaStock(detail) && (
                      <Button size="sm" variant="ghost" className="text-amber-400 px-0" onClick={() => setFaltaStockOrder(detail)}>
                        Resolver falta de stock
                      </Button>
                    )}
                  </section>



                  <AdminOrderCambios key={detail.id} changes={cambios.rows} order={detail}
                    customer={`${al?.nombre || ""} ${al?.apellido || ""}`.trim() || detail.customer_name}
                    canOpenDeposit={access.deposito}
                  />

                  {/* Entrega */}
                  <section className="rounded-lg border border-border p-3 space-y-2">
                    <h4 className="text-[11px] font-heading uppercase text-muted-foreground flex items-center gap-1">
                      {detail.entrega_metodo === "envio_moto" ? <Truck className="w-3 h-3" /> : <Store className="w-3 h-3" />}
                      Entrega
                    </h4>
                    <Select
                      value={detail.entrega_metodo || "sin_definir"}
                      onValueChange={(v) => updateField(detail.id, { entrega_metodo: v === "sin_definir" ? null : v } as any)}
                    >
                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sin_definir">Sin definir</SelectItem>
                        <SelectItem value="retiro_sede">Retiro en sede</SelectItem>
                        <SelectItem value="envio_moto">Envío por moto</SelectItem>
                      </SelectContent>
                    </Select>

                    {detail.entrega_metodo === "envio_moto" ? (
                      <div className="space-y-2 text-xs">
                        <div>
                          <label className="text-[10px] uppercase text-muted-foreground">Dirección</label>
                          <Input
                            defaultValue={detail.envio_direccion || ""}
                            onBlur={(e) => {
                              if (e.target.value !== (detail.envio_direccion || "")) {
                                updateField(detail.id, { envio_direccion: e.target.value || null } as any);
                              }
                            }}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] uppercase text-muted-foreground">Contacto</label>
                          <Input
                            defaultValue={detail.envio_contacto || ""}
                            onBlur={(e) => {
                              if (e.target.value !== (detail.envio_contacto || "")) {
                                updateField(detail.id, { envio_contacto: e.target.value || null } as any);
                              }
                            }}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] uppercase text-muted-foreground">Notas envío</label>
                          <Textarea
                            rows={2}
                            defaultValue={detail.envio_notas || ""}
                            onBlur={(e) => {
                              if (e.target.value !== (detail.envio_notas || "")) {
                                updateField(detail.id, { envio_notas: e.target.value || null } as any);
                              }
                            }}
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[10px] uppercase text-muted-foreground">Costo envío</label>
                            <Input
                              type="number"
                              defaultValue={detail.envio_costo ?? ""}
                              onBlur={(e) => {
                                const v = e.target.value ? Number(e.target.value) : null;
                                if (v !== (detail.envio_costo ?? null)) updateField(detail.id, { envio_costo: v } as any);
                              }}
                            />
                          </div>
                          <div>
                            <label className="text-[10px] uppercase text-muted-foreground">Estado envío</label>
                            <Select
                              value={detail.envio_estado || "a_cotizar"}
                              onValueChange={(v) => updateField(detail.id, { envio_estado: v } as any)}
                            >
                              <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {ENVIO_ESTADOS.map((e) => <SelectItem key={e} value={e}>{e.replace(/_/g, " ")}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>
                    ) : detail.entrega_metodo === "retiro_sede" ? (
                      <div className="text-xs space-y-2">
                        {sede ? (
                          <div>
                            <div className="font-medium">{sede.nombre}</div>
                            {sede.direccion && (
                              <div className="text-muted-foreground">
                                {sede.direccion}{sede.ciudad ? `, ${sede.ciudad}` : ""}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="text-muted-foreground italic">Sede sin asignar.</div>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs text-muted-foreground italic">Elegí un método de entrega.</div>
                    )}
                  </section>

                  {/* Prendas de prueba (no son venta) */}
                  <PruebasSection
                    orderId={detail.id}
                    alumnoId={detail.alumno_id}
                    currency={detail.currency}
                    onChanged={load}
                  />



                  {/* Pago */}
                  <section className="rounded-lg border border-border p-3 space-y-1 text-xs">
                    <h4 className="text-[11px] font-heading uppercase text-muted-foreground">Pago</h4>
                    <div className="flex justify-between"><span className="text-muted-foreground">Total</span><b>{formatPrice(Number(detail.total), detail.currency)}</b></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Estado</span><b>{isPagado(detail) ? "Pagado" : "Pendiente"}</b></div>
                    {detail.metodo_pago && (
                      <div className="flex justify-between"><span className="text-muted-foreground">Método</span><b>{getPaymentMethodLabel(detail.metodo_pago)}</b></div>
                    )}
                    {detail.pagado_at && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Pagado el</span>
                        <b>{new Date(detail.pagado_at).toLocaleDateString("es-AR")}</b>
                      </div>
                    )}
                    {!isPagado(detail) && detail.status !== "cancelado" && (
                      <div className="pt-2">
                        <Button size="sm" className="w-full" onClick={() => setPayOrder(detail)}>
                          <DollarSign className="w-4 h-4 mr-1" />
                          Registrar pago ({formatPrice(Number(detail.total), detail.currency)})
                        </Button>
                      </div>
                    )}
                    {isPagado(detail) && (
                      <div className="pt-2 text-[11px] text-emerald-400 text-center font-medium">
                        ✓ Pago registrado
                      </div>
                    )}
                  </section>

                  {/* Proveedor */}
                  {supplier && (
                    <section className="rounded-lg border border-border p-3 space-y-2">
                      <h4 className="text-[11px] font-heading uppercase text-muted-foreground flex items-center gap-1">
                        <Truck className="w-3 h-3" /> Proveedor · {supplier.nombre}
                      </h4>
                      {detail.supplier_notified_at ? (
                        <p className="text-xs text-emerald-400">
                          ✓ Avisado el {new Date(detail.supplier_notified_at).toLocaleString("es-AR")}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          {supplier.email
                            ? "Todavía no le avisamos este pedido."
                            : "Cargá el email del proveedor en Tienda → Proveedores."}
                        </p>
                      )}
                      <Button
                        size="sm"
                        className="w-full"
                        variant="outline"
                        disabled={!supplier.email || notifying}
                        onClick={notifySupplier}
                      >
                        <Mail className="w-4 h-4 mr-1" />
                        {notifying ? "Enviando..." : detail.supplier_notified_at ? "Reenviar pedido al proveedor" : "Avisar solo este pedido"}
                      </Button>
                      <p className="text-[10px] text-muted-foreground">
                        Usalo solo para urgencias. Lo habitual es juntar las ventas en Ventas → Por pedir y armar un único
                        pedido al proveedor.
                      </p>
                    </section>

                  )}

                  {/* Tracking */}
                  <section className="rounded-lg border border-border p-3 space-y-1">
                    <label className="text-[11px] font-heading uppercase text-muted-foreground">Tracking envío</label>
                    <Input
                      defaultValue={detail.shipping_tracking || ""}
                      placeholder="Número de tracking / OCA / Andreani..."
                      onBlur={(e) => {
                        if (e.target.value !== (detail.shipping_tracking || "")) {
                          updateField(detail.id, { shipping_tracking: e.target.value || null } as any);
                        }
                      }}
                    />
                  </section>

                  {/* Notas */}
                  <section className="rounded-lg border border-border p-3 space-y-1">
                    <label className="text-[11px] font-heading uppercase text-muted-foreground">Notas internas</label>
                    <Textarea
                      rows={3}
                      defaultValue={detail.notes || ""}
                      onBlur={(e) => {
                        if (e.target.value !== (detail.notes || "")) updateField(detail.id, { notes: e.target.value || null } as any);
                      }}
                    />
                  </section>

                  <div className="grid grid-cols-2 items-stretch gap-2 pt-2">
                    <Button onClick={() => exportarOrdenVenta(detail)} variant="outline">
                      <FileText className="w-4 h-4 mr-1" /> Orden venta
                    </Button>
                    <Button onClick={() => imprimirEtiqueta(detail)} disabled={loadingLabel} variant="outline" className="h-auto min-h-11 gap-1 px-1 py-1">
                      <QrCode className="w-4 h-4" />
                      <span className="leading-tight">
                        Etiquetas
                        <span className="block text-[11px]">NIIMBOT</span>
                      </span>
                    </Button>
                    <Button onClick={() => enviarWhatsApp(detail)} variant="outline" className="border-green-500/30 text-green-500 hover:bg-green-500/10 col-span-2">
                      <MessageCircle className="w-4 h-4 mr-1" /> Enviar WhatsApp
                    </Button>
                  </div>
                </div>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>

      {label && (
        <OrderLabelPrintDialog
          open
          onOpenChange={(open) => { if (!open) setLabel(null); }}
          labels={[label]}
          title={`Pedido ${label.short_number}`}
        />
      )}

      {/* Registrar cobranza: mismo flujo que en cuenta corriente */}
      {payOrder?.alumno_id ? (
        <RegistrarCobranzaDialog
          open={!!payOrder}
          onOpenChange={(v) => !v && setPayOrder(null)}
          alumnoId={payOrder.alumno_id}
          preselect={{ type: "store_order", id: payOrder.id }}
          onSaved={() => {
            setPayOrder(null);
            load();
          }}
        />
      ) : payOrder ? (
        <ConfirmFullPaymentDialog
          open={!!payOrder}
          onOpenChange={(v) => !v && setPayOrder(null)}
          title={`Registrar pago — Pedido #${payOrder.order_number}`}
          description="Pedido sin alumno vinculado: se registra el pago directo sobre la orden."
          monto={Number(payOrder.total || 0)}
          moneda={payOrder.currency}
          defaultMethod={payOrder.metodo_pago || "efectivo"}
          allowPartial={false}
          onConfirm={async (val) => {
            await registrarPago(payOrder, val);
            setPayOrder(null);
          }}
        />
      ) : null}

      {access.admin && cambioItem && detail?.id === cambioItem.orderId && (
        <AdminCreateCambioDialog open initialOrderId={cambioItem.orderId} initialItemId={cambioItem.itemId}
          onOpenChange={v => { if (!v) { setCambioItem(null); cambios.refresh(); } }}
        />
      )}

      {/* Sustitución por falta de stock */}
      {faltaStockOrder && (
        <ResolverFaltaStockDialog
          open={!!faltaStockOrder}
          onOpenChange={(v) => { if (!v) setFaltaStockOrder(null); }}
          orderNumber={faltaStockOrder.order_number}
          currency={faltaStockOrder.currency || "ARS"}
          items={(faltaStockOrder.items || [])
            .filter((it) => !!it.product_id && !sustituciones[it.id] && !tieneCambio(it))
            .map((it) => ({
              id: it.id,
              product_id: it.product_id,
              producto_nombre: it.producto_nombre,
              variante: it.variante || {},
              cantidad: Number(it.cantidad) || 1,
              precio_unitario: Number(it.precio_unitario) || 0,
            }))}
          onDone={() => { setFaltaStockOrder(null); setDetail(null); load(); }}
        />
      )}

      {/* Devolución de un pedido cancelado que estaba pagado */}

      <RegistrarDevolucionDialog
        open={!!devolucionOrder}
        onOpenChange={(v) => { if (!v) setDevolucionOrder(null); }}
        initialAlumnoId={devolucionOrder?.alumno_id || undefined}
        storeOrder={devolucionOrder && devolucionOrder.alumno_id ? {
          id: devolucionOrder.id,
          order_number: devolucionOrder.order_number,
          alumno_id: devolucionOrder.alumno_id,
          total: Number(devolucionOrder.total || 0),
          currency: devolucionOrder.currency || "ARS",
          ya_devuelto: refundsByOrder[devolucionOrder.id] || 0,
        } : null}
        onDone={() => { setDevolucionOrder(null); load(); }}
      />

      {/* Anular pedido */}
      <ElegirCajaDialog
        open={!!cajaPicker}
        cargas={cajaPicker?.cargas || []}
        onClose={() => setCajaPicker(null)}
        onSelect={(cargaId) => {
          const p = cajaPicker;
          setCajaPicker(null);
          if (p) updateField(p.orderId, p.patch, cargaId);
        }}
      />

      <AlertDialog open={!!cancelOrder} onOpenChange={(v) => { if (!v) { setCancelOrder(null); setCancelReason(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Anular pedido #{cancelOrder?.order_number}</AlertDialogTitle>
            <AlertDialogDescription>
              El pedido quedará marcado como <b>cancelado</b> y los productos volverán al stock automáticamente. Esta acción queda registrada en el historial de movimientos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="cancel-reason">Motivo de la anulación *</Label>
            <Textarea
              id="cancel-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Ej: cliente arrepentido, error de carga, sin stock real…"
              rows={3}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>Volver</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); anularPedido(); }}
              disabled={cancelling || !cancelReason.trim()}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {cancelling ? "Anulando…" : "Anular y devolver stock"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default StoreOrders;
