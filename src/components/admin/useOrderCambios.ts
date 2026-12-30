import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ESTADOS_CERRADOS } from "@/lib/cambios";
import { variantesEquivalentes } from "@/lib/productQr";
import { seleccion } from "@/lib/depositoPendientes";

export const CAMBIO_SALE_STATES = [
  "pagado", "pendiente_pago_efectivo", "preparando", "en_camioneta",
  "enviado", "listo_retiro", "entregado",
];

export interface CambioVenta {
  id: string;
  tipo: string;
  estado: string;
  motivo: string;
  created_at: string;
  order_item_id: string | null;
  producto_id: string | null;
  producto_reemplazo_id: string | null;
  variante_origen: unknown;
  variante_destino: unknown;
  recibido_en: string | null;
  preparado_at: string | null;
  reemplazo_estado: string | null;
  reemplazo_entregado_at: string | null;
  reemplazo_despachado_at: string | null;
  cerrado_at: string | null;
  stock_descontado_at: string | null;
  correccion_administrativa?: { producto_reemplazo_id?: string; variante_destino?: unknown } | null;
}

export function bloqueaCambio(c: CambioVenta, itemId: string, productId: string | null, variant: unknown) {
  if (c.cerrado_at || ESTADOS_CERRADOS.includes(c.estado) || c.tipo === "prueba") return false;
  // El hook ya restringió por venta. Algunos cambios antiguos no tienen línea.
  if (c.order_item_id) return c.order_item_id === itemId;
  if (!c.producto_id) return true;
  if (c.producto_id !== productId) return false;
  const original = seleccion(c.variante_origen);
  return !Object.keys(original).length || variantesEquivalentes(original, seleccion(variant));
}

export function useOrderCambios(origin: "compra" | "preorder", saleId?: string | null) {
  const [version, setVersion] = useState(0);
  const key = saleId ? origin + "/" + saleId + "/" + version : "";
  const [result, setResult] = useState<{key:string; rows:CambioVenta[]; failed:boolean} | null>(null);
  useEffect(() => {
    if (!saleId) { setResult(null); return; }
    let stale = false;
    const load = async () => {
      const query = supabase.from("store_cambios" as any)
        .select("id,tipo,estado,motivo,created_at,order_item_id,producto_id,producto_reemplazo_id,variante_origen,variante_destino,recibido_en,preparado_at,reemplazo_estado,reemplazo_entregado_at,reemplazo_despachado_at,cerrado_at,stock_descontado_at,correccion_administrativa")
        .in("tipo", ["cambio", "sustitucion_falta_stock"])
        .is("cerrado_at", null)
        .order("created_at", { ascending: false });
      const {data, error} = origin === "compra"
        ? await query.or("order_id.eq." + saleId + ",compra_id.eq." + saleId)
        : await query.eq("preorder_id", saleId);
      if (!stale) setResult({key, rows: (data || []) as unknown as CambioVenta[], failed: !!error});
    };
    void load().catch(() => {
      if (!stale) setResult({key, rows: [], failed: true});
    });
    return () => { stale = true; };
  }, [key, origin, saleId]);
  const current = result?.key === key ? result : null;
  return {
    rows: current?.rows || [],
    loading: !!saleId && !current,
    failed: !!current?.failed,
    refresh: () => setVersion(n => n + 1),
  };
}
