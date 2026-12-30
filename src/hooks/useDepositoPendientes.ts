import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { conNombresDePrueba, esPruebaParaPreparar } from "@/lib/pruebasPreparacion";
import { estadosDeCambio, estadosDeVenta, prepararLista, resolverDestino } from "@/lib/depositoPendientes";

const db = supabase as any;
async function all(build: () => any): Promise<any[]> {
  const rows: any[] = [];
  for (let start = 0; ; start += 250) {
    const {data, error} = await build().order("id").range(start, start+249);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 250) return rows;
  }
}
async function related(ids: string[], build:(chunk: string[])=>any) {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const rows: any[] = [];
  for(let n=0;n<unique.length;n+=60){
    const batch = unique.slice(n,n+60);
    rows.push(...await all(()=>build(batch)));
  }
  return rows;
}

// Sólo lecturas bajo el rol actual. Las referencias pueden ser ventas ya entregadas.
export async function cargarPendientes() {
  const [ventas,cambios,pruebasRaw,nombres,sedes,preventas] = await Promise.all([
    all(()=>db.from("store_orders").select("id,order_number,status,pagado_at,metodo_pago,created_at,customer_name,sede_retiro_id,notes")
      .in("status",estadosDeVenta).is("cancelled_at",null).is("delivered_at",null)),
    all(()=>db.from("store_cambios").select("id,tipo,order_id,compra_id,order_item_id,producto_id,producto_reemplazo_id,variante_origen,variante_destino,correccion_administrativa,estado,created_at,cerrado_at,recibido_en,stock_devuelto_at,stock_descontado_at,preparado_at,reemplazo_estado,reemplazo_entregado_at,reemplazo_despachado_at,alumnos(nombre,apellido)")
      .in("estado",estadosDeCambio).in("tipo",["cambio","sustitucion_falta_stock"]).is("cerrado_at",null)),
    all(()=>db.from("store_cambios").select("id,tipo,order_id,compra_id,producto_id,variante_origen,estado,created_at,prueba_resultado,prueba_cierre_at,prueba_salida_at,cerrado_at,preparado_at,stock_descontado_at")
      .eq("tipo","prueba").is("cerrado_at",null).is("prueba_cierre_at",null)),
    db.rpc("deposito_pruebas_activas_nombres"),
    all(()=>db.from("sedes").select("id,nombre")),
    all(()=>db.from("store_preorders").select("id,alumno_nombre,producto_nombre,estado,created_at,sede_retiro_id,variante")
      .in("estado",["pendiente_pago_sena","reservada"]).is("cancelada_at",null).is("entregada_at",null).is("delivered_at",null)),
  ]);
  const pruebas = conNombresDePrueba(pruebasRaw.filter(esPruebaParaPreparar),nombres?.data || []);
  const refs = [...cambios,...pruebas];
  const [items,referencias,productos,cajas] = await Promise.all([
    related(ventas.map(o=>o.id), batch=>db.from("store_order_items").select("id,order_id,product_name,quantity,variant_selection").in("order_id",batch)),
    related(refs.flatMap(c=>[c.order_id,c.compra_id]), batch=>db.from("store_orders").select("id,customer_name,order_number,sede_retiro_id").in("id",batch)),
    related(refs.flatMap(c=>[c.producto_id,resolverDestino(c).id]),batch=>db.from("store_products").select("id,name,stock,variants,variant_stock").in("id",batch)),
    related(cambios.map(c=>c.id),batch=>db.from("vehiculo_carga_items").select("id,source_id")
      .eq("source_table","store_cambios").eq("estado","cargado").in("source_id",batch)),
  ]);
  const byId = new Map(ventas.map(o=>[o.id,o]));
  for(const it of items) {
    const o=byId.get(it.order_id);
    if (o) (o.store_order_items ||= []).push(it);
  }
  return prepararLista({ventas,referencias,cambios,pruebas,productos,sedes,preventas,enCaja:new Set(cajas.map(c=>c.source_id))});
}

export function useDepositoPendientes(enabled=true) {
  return useQuery({
    queryKey:["deposito","pendientes","v1"], queryFn:cargarPendientes, enabled,
    refetchOnMount:"always", refetchOnWindowFocus:true, gcTime:0, retry:1,
  });
}
