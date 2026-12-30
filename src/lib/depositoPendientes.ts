import { stockDeSeleccion, varianteTexto, type ProductoStockLike } from "@/lib/faltaStock";
import { LEGACY_INITIAL_STATUSES, paymentLabel } from "@/lib/storeOrderStatus";
import { esPruebaParaPreparar, nombreAlumnoPrueba } from "@/lib/pruebasPreparacion";

export const estadosDeVenta = [...LEGACY_INITIAL_STATUSES, "preparando", "listo_retiro"];
export const estadosDeCambio = ["aprobado", "en_deposito", "listo_retiro"];
export const tipos = { venta: "Ventas", cambio: "Cambios", prueba: "Pruebas", preventa: "Preventas" };
export const fases = {
  pendiente: "Por preparar", preparando: "En preparación", stock: "Sin stock",
  revisar: "A confirmar", listo: "Listo para entregar", retorno: "Falta devolución",
  transito: "En camino",
};
export type Fase = keyof typeof fases;
export type Tipo = keyof typeof tipos;
export type Pendiente = {
  id: string; tipo: Tipo; fecha: string; nombre: string; articulo: string;
  ref: string; sede: string; fase: Fase; detalle: string; buscar?: string;
};
export function seleccion(raw: unknown): Record<string,string> {
  if (typeof raw === "string") {
    try { raw = JSON.parse(raw); } catch {
      return Object.fromEntries(String(raw).split(/[|·,]/).map(s => s.split(":").map(v => v.trim())).filter(a => a.length === 2 && a[1]));
    }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([,v]) => typeof v === "string" || typeof v === "number").map(([k,v]) => [k, String(v).trim()]));
}

// No usar stock agregado cuando falta un talle o color del reemplazo.
export function stockDestino(product: ProductoStockLike | null | undefined, variant: unknown): number | null {
  if (!product) return null;
  const specs = Array.isArray(product.variants) ? product.variants.filter(s => s?.name) : [];
  const attrs = seleccion(variant);
  if (specs.some(s => !attrs[s.name] || (Array.isArray(s.options) && s.options.length && !s.options.includes(attrs[s.name])))) return null;
  if (!specs.length && !Object.keys(product.variant_stock || {}).length)
    return product.stock == null ? null : Number(product.stock);
  if (!Object.keys(attrs).length || product.variant_stock == null) return null;
  return stockDeSeleccion(product, attrs);
}
export const normalizar = (q: string) => q.trim().replace(/^#\s*/, "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export function coincide(p: Pendiente, q: string) {
  const s = normalizar(q);
  if (!s) return true;
  if (/^\d+$/.test(s)) return p.ref === s;
  return normalizar([p.nombre,p.articulo,p.sede,p.ref,p.buscar,tipos[p.tipo],fases[p.fase]].join(" ")).includes(s);
}
export function resolverDestino(c: any) {
  const a = c.correccion_administrativa;
  const editable = a?.producto_reemplazo_id && !c.preparado_at && !c.stock_descontado_at && !c.reemplazo_entregado_at && !["enviado","entregado"].includes(c.reemplazo_estado);
  return {
    id: (editable ? a.producto_reemplazo_id : c.producto_reemplazo_id) || c.producto_id,
    variante: editable ? a.variante_destino ?? c.variante_destino : c.variante_destino,
  };
}

const unir = (...s: (string | null | undefined)[]) => s.filter(Boolean).join(" · ");
const texto = (raw: unknown) => varianteTexto(seleccion(raw)) || (typeof raw === "string" ? raw : "");
export function prepararLista({ventas, referencias, cambios, pruebas, productos, sedes, preventas, enCaja}: {
  ventas: any[]; referencias: any[]; cambios: any[]; pruebas: any[]; productos: any[];
  sedes: any[]; preventas: any[]; enCaja: Set<string>;
}): Pendiente[] {
  const ventasPorId = new Map([...referencias,...ventas].map(v=>[v.id,v]));
  const producto = new Map(productos.map(p=>[p.id,p]));
  const sede = new Map(sedes.map(s=>[s.id,s.nombre]));
  const lista: Pendiente[] = [];
  const sustituidas = new Set<string>();
  for (const c of [...cambios,...pruebas]) {
    const prueba = c.tipo === "prueba";
    if (prueba ? !esPruebaParaPreparar(c) : (!["cambio","sustitucion_falta_stock"].includes(c.tipo) || !estadosDeCambio.includes(c.estado) || c.cerrado_at)) continue;
    const reemplazo = c.tipo === "sustitucion_falta_stock";
    const v = ventasPorId.get(c.order_id) || ventasPorId.get(c.compra_id);
    if (reemplazo && c.order_item_id) sustituidas.add(c.order_item_id);
    const destino = resolverDestino(c);
    const prod = producto.get(prueba ? c.producto_id : destino.id);
    const orig = producto.get(c.producto_id)?.name;
    const alumno = [c.alumnos?.nombre,c.alumnos?.apellido].filter(Boolean).join(" ");
    const nombre = alumno || v?.customer_name || nombreAlumnoPrueba(c);
    const recibido = !!c.recibido_en;
    const entregado = !!c.reemplazo_entregado_at || c.reemplazo_estado === "entregado";
    if (!prueba && entregado && (recibido || reemplazo)) continue;
    let fase: Fase;
    let mensaje = "";
    if (prueba) {
      fase = c.preparado_at ? "listo" : c.prueba_salida_at || c.stock_descontado_at ? "revisar" : "pendiente";
      mensaje = fase === "revisar" ? "Salida registrada. Verificá la ubicación antes de armar." : "Prenda de prueba · No cobrar";
    } else {
      const unidades = stockDestino(prod,destino.variante);
      if (entregado) fase="retorno";
      else if (enCaja.has(c.id) || c.reemplazo_estado==="enviado" || c.reemplazo_despachado_at) fase="transito";
      else if (c.preparado_at || c.reemplazo_estado==="preparado") fase="listo";
      else if (unidades == null || c.stock_descontado_at) fase="revisar";
      else fase = unidades > 0 ? "pendiente" : "stock";
      mensaje = reemplazo ? "Sustitución por faltante" : recibido ? "Devolución recibida" : "Devolución pendiente";
      if (!reemplazo && !recibido && c.stock_devuelto_at) mensaje = unir(mensaje, "Verificar ingreso sin recepción");
      if (fase === "revisar") mensaje = unir(mensaje, c.stock_descontado_at ? "Revisar salida" : "Verificar variante y stock");
    }
    lista.push({ id:c.id, tipo:prueba?"prueba":"cambio", fecha:c.created_at, nombre, fase,
      ref:String(v?.order_number ?? ""), sede:sede.get(v?.sede_retiro_id) || "",
      articulo:unir(prod?.name || orig || "Producto a verificar",texto(prueba?c.variante_origen:destino.variante)),
      buscar:unir(orig,texto(c.variante_origen)), detalle:mensaje });
  }
  for (const v of ventas) {
    if (!estadosDeVenta.includes(v.status) || v.delivered_at || v.cancelled_at) continue;
    const items = (v.store_order_items || []).filter((i:any)=>!sustituidas.has(i.id));
    if (v.store_order_items?.length && !items.length) continue;
    // La salida por venta puede haber dejado el stock en cero. Sólo señalar
    // faltantes anotados explícitamente, sin cambiar el estado ni la reserva.
    const anotado = /\b(no hay stock|sin stock|esperando (?:stock|reposici[oó]n))\b/i.test(v.notes || "");
    const fase = v.status==="listo_retiro" ? "listo" : v.status==="preparando" ? "preparando" : anotado ? "stock" : !items.length ? "revisar" : "pendiente";
    lista.push({id:v.id,tipo:"venta",nombre:v.customer_name || "Cliente a verificar",ref:String(v.order_number ?? ""),fecha:v.created_at,
      sede:sede.get(v.sede_retiro_id) || "",fase,detalle:unir(paymentLabel(v),fase==="stock"?"Según nota de la venta · verificar":null),
      articulo:items.map((i:any)=>unir(i.product_name,texto(i.variant_selection),i.quantity>1?"×"+i.quantity:"")).join(" / ") || "Revisar productos"});
  }
  for (const p of preventas) {
    if (p.cancelada_at || p.entregada_at || p.delivered_at || !["pendiente_pago_sena","reservada"].includes(p.estado)) continue;
    lista.push({id:p.id,tipo:"preventa",fecha:p.created_at,nombre:p.alumno_nombre||"Alumno a verificar",ref:"",sede:sede.get(p.sede_retiro_id)||"",
      articulo:unir(p.producto_nombre,texto(p.variante))||"Ver preventa",fase:"revisar",detalle:p.estado==="reservada"?"Reserva · Revisar ingreso":"Seña pendiente"});
  }
  return Array.from(new Map(lista.map(p=>[p.tipo+":"+p.id,p])).values())
    .sort((a,b)=>Date.parse(a.fecha)-Date.parse(b.fecha) || a.id.localeCompare(b.id));
}
