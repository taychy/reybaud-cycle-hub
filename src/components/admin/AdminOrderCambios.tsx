import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeftRight, Package, Printer, RefreshCw, TriangleAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import CambioLabelDialog from "@/components/deposito/CambioLabelDialog";
import { estadoCambioLabel, ESTADOS_CERRADOS, ESTADOS_EN_CURSO } from "@/lib/cambios";
import { formatVariante } from "@/lib/productQr";
import { resolveSedeNombreEtiqueta } from "@/lib/camionetaSync";
import { resolverDestino, seleccion, stockDestino } from "@/lib/depositoPendientes";
import type { CambioLabelData } from "@/lib/cambioLabels";
import type { CambioVenta } from "./useOrderCambios";

type Props = {
  changes: CambioVenta[];
  order: { id: string; order_number: number; alumno_id: string | null; sede_retiro_id: string | null };
  customer: string;
  canOpenDeposit: boolean;
};

export default function AdminOrderCambios({ changes, order, customer, canOpenDeposit }: Props) {
  const [products, setProducts] = useState<Record<string, any> | null>(null);
  const [sede, setSede] = useState<string | null>(null);
  const [label, setLabel] = useState<CambioLabelData | null>(null);
  const rows = changes.filter(c => c.tipo === "cambio" && !ESTADOS_CERRADOS.includes(c.estado) && !c.cerrado_at);
  const ids = [...new Set(rows.flatMap(c => [c.producto_id, resolverDestino(c).id]).filter(Boolean))].sort().join(",");
  const { sede_retiro_id, alumno_id } = order;
  useEffect(() => {
    if (!ids) return;
    let stale = false;
    setProducts(null);
    supabase.from("store_products").select("id,name,stock,variants,variant_stock")
      .in("id", ids.split(",")).then(({data}) => {
        if (!stale) setProducts(Object.fromEntries((data || []).map(p => [p.id, p])));
      });
    return () => { stale = true; };
  }, [ids]);
  useEffect(() => {
    if (!ids) return;
    let stale = false;
    setSede(null);
    resolveSedeNombreEtiqueta({sede_retiro_id, alumno_id}).then(name => { if (!stale) setSede(name); });
    return () => { stale = true; };
  }, [ids, sede_retiro_id, alumno_id]);

  if (!rows.length) return null;
  return <>
    {rows.map(c => {
      const src = seleccion(c.variante_origen);
      const target = resolverDestino(c);
      const dst = seleccion(target.variante);
      const product = products?.[target.id || ""];
      const hasSizes = src.Talle && dst.Talle && c.motivo === "talle";
      const current = ESTADOS_EN_CURSO.includes(c.estado);
      const delivered = !!c.reemplazo_entregado_at || c.reemplazo_estado === "entregado";
      const sent = c.reemplazo_estado === "enviado" || !!c.reemplazo_despachado_at;
      const prepared = !!c.preparado_at || c.reemplazo_estado === "preparado" || sent || delivered;
      const stock = product ? stockDestino(product, dst) : null;
      const canLabel = current && !!product && stock !== null;
      const title = c.motivo === "talle" ? "Cambio de talle" : c.motivo === "color" ? "Cambio de color" : "Cambio de prenda";
      const toDeposit = canOpenDeposit && current;
      return (
        <section key={c.id} className="rounded-xl border border-border bg-card p-3 space-y-3 text-sm">
          <div className="flex flex-wrap gap-2 items-center justify-between">
            <h4 className="flex items-center gap-2 text-primary font-heading font-semibold text-lg"><RefreshCw className="w-4 h-4"/>{title}</h4>
            <b className={current ? "text-emerald-400" : "text-amber-400"}>{c.estado === "aprobado" ? "Aprobado" : estadoCambioLabel(c.estado)}</b>
          </div>
          <p className="text-muted-foreground">{new Date(c.created_at).toLocaleDateString("es-AR")}{sede && " · " + sede}</p>
          <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
            <div className="rounded-lg bg-muted p-2 min-w-0 break-words">
              <span className="text-muted-foreground">Devuelve</span>
              <div className="font-semibold">{products?.[c.producto_id || ""]?.name}</div>
              {hasSizes ? <><p>{src.Color}</p><strong className="font-heading text-3xl">{src.Talle}</strong></> : <div>{formatVariante(src)}</div>}
            </div>
            <ArrowLeftRight className="self-center w-4 h-4 text-muted-foreground"/>
            <div className="rounded-lg border border-primary/40 bg-primary/10 p-2 min-w-0 break-words">
              <span className="text-primary">Recibe</span>
              <div className="font-semibold">{product?.name}</div>
              {hasSizes ? <><p>{dst.Color}</p><strong className="font-heading text-3xl text-primary">{dst.Talle}</strong></> : <div className="font-semibold">{formatVariante(dst)}</div>}
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between gap-2"><span>Devolución</span><strong>{c.recibido_en ? "Recibida" : "Pendiente"}</strong></div>
            <div className="flex justify-between gap-2"><span>Reemplazo</span><strong>{delivered ? "Entregado" : sent ? "Enviado" : prepared ? "Preparado" : "Pendiente"}</strong></div>
          </div>
          {!prepared && (products === null ? <p>Cargando disponibilidad…</p> :
            stock === null || stock <= 0 ? <p className="rounded-lg bg-amber-500/10 p-2 text-amber-300 flex gap-2 items-center">
              <TriangleAlert className="w-4 h-4 shrink-0"/>
              {stock === null ? "Revisá la variante y el stock antes de preparar." : dst.Talle ? "Sin stock registrado en " + dst.Talle : "Sin stock registrado para el reemplazo"}
            </p> : <p className="text-emerald-400">Stock del reemplazo · {stock}</p>)}
          <Button asChild variant={toDeposit ? "default" : "outline"} className="w-full">
            <Link to={toDeposit ? "/deposito/ventas?tab=pendientes&q=" + order.order_number : "/admin/tienda/ventas?tab=cambios&cambiosTab=" + (current ? "seguimiento" : "nuevos")}>
              <Package className="mr-2 h-4 w-4"/>{toDeposit ? "Ver en Depósito" : current ? "Ver seguimiento" : "Ver solicitudes"}
            </Link>
          </Button>
          {canLabel && <Button className="w-full bg-cyan text-black hover:bg-cyan/90" onClick={() => setLabel({
            id: c.id, alumno_nombre: customer, producto: product.name, variante: formatVariante(dst),
            order_number: order.order_number, sede,
          })}>
            <Printer className="w-4 h-4 mr-2"/> Etiqueta NIIMBOT del cambio
          </Button>}
        </section>
      );
    })}
    {label && <CambioLabelDialog open data={label} onOpenChange={open => { if (!open) setLabel(null); }}/>}
  </>;
}
