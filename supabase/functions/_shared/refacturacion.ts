/**
 * Reglas puras de la refacturación en dos ítems (factura con nota de crédito total).
 * Sin dependencias de Deno: se usan en la pantalla, en el PDF y en las pruebas.
 * Espejo de la validación SQL `_refacturacion_items_validos`: mantener iguales.
 */

export interface RefacturacionItem {
  descripcion: string;
  importe_centavos: number;
}

export const REFACTURACION_DESC_MIN = 3;
export const REFACTURACION_DESC_MAX = 200;

/** Importe en pesos (máximo dos decimales) a centavos enteros. */
export function centavosDe(monto: number | string | null | undefined): number {
  return Math.round(Number(monto || 0) * 100);
}

/**
 * Texto escrito por la persona ("1.234,56", "1234,5", "700.000", "1234.56") a centavos.
 * Devuelve null si no es un importe válido con hasta dos decimales. Sin aritmética flotante.
 */
export function parseImporteCentavos(texto: string | null | undefined): number | null {
  let s = String(texto ?? "").replace(/\s|\$/g, "");
  if (!s || !/^[0-9.,]+$/.test(s)) return null;
  if (s.includes(",")) {
    if ((s.match(/,/g) || []).length > 1) return null;
    const [ent, dec] = s.split(",");
    if (ent.includes(".") && !/^\d{1,3}(\.\d{3})+$/.test(ent)) return null;
    s = `${ent.replace(/\./g, "")}.${dec}`;
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  const m = s.match(/^(\d+)(?:\.(\d{0,2}))?$/);
  if (!m) return null;
  const centavos = Number(m[1]) * 100 + Number((m[2] || "").padEnd(2, "0") || 0);
  return Number.isSafeInteger(centavos) ? centavos : null;
}

export function limpiarDescripcion(texto: string | null | undefined): string {
  return String(texto ?? "").trim().replace(/\s+/g, " ");
}

export interface ValidacionItems {
  ok: boolean;
  errores: string[];
  /** total original − suma de ítems (positivo = falta asignar). */
  diferenciaCentavos: number;
  items: RefacturacionItem[];
}

export function validarItemsRefacturacion(
  items: { descripcion: string; importe_centavos: number | null }[],
  totalCentavos: number,
): ValidacionItems {
  const errores: string[] = [];
  const limpios: RefacturacionItem[] = [];
  if (!Array.isArray(items) || items.length !== 2) {
    return { ok: false, errores: ["La nueva factura debe tener exactamente dos ítems"], diferenciaCentavos: totalCentavos, items: [] };
  }
  let suma = 0;
  items.forEach((it, i) => {
    const descripcion = limpiarDescripcion(it.descripcion);
    if (descripcion.length < REFACTURACION_DESC_MIN || descripcion.length > REFACTURACION_DESC_MAX) {
      errores.push(`Ítem ${i + 1}: escribí una descripción de entre ${REFACTURACION_DESC_MIN} y ${REFACTURACION_DESC_MAX} caracteres`);
    }
    const c = it.importe_centavos;
    if (c == null || !Number.isInteger(c) || c <= 0) {
      errores.push(`Ítem ${i + 1}: el importe debe ser mayor a cero, con hasta dos decimales`);
    } else {
      suma += c;
    }
    limpios.push({ descripcion, importe_centavos: Number.isInteger(c) ? (c as number) : 0 });
  });
  const diferenciaCentavos = totalCentavos - suma;
  if (errores.length === 0 && diferenciaCentavos !== 0) {
    errores.push("Los dos ítems deben sumar exactamente el total de la factura original");
  }
  return { ok: errores.length === 0, errores, diferenciaCentavos, items: limpios };
}

export interface LineaFactura {
  descripcion: string;
  importe: number;
}

/**
 * Renglones a mostrar en el PDF. Solo usa los dos ítems si son válidos y suman
 * exactamente el importe de la factura; si no, un único renglón con el concepto.
 */
export function lineasFactura(opts: { concepto: string; monto: number; items?: unknown }): LineaFactura[] {
  const unica = [{ descripcion: opts.concepto, importe: Number(opts.monto || 0) }];
  if (!Array.isArray(opts.items)) return unica;
  const v = validarItemsRefacturacion(opts.items as any, centavosDe(opts.monto));
  if (!v.ok) return unica;
  return v.items.map((it) => ({ descripcion: it.descripcion, importe: it.importe_centavos / 100 }));
}

export type PasoRefacturacion =
  | "bloqueada_parcial"
  | "preparar"
  | "emitir_nc"
  | "nc_en_proceso"
  | "emitir_reemplazo"
  | "reemplazo_en_proceso"
  | "completa";

const NC_ACTIVA = ["procesando", "enviando", "emitida"];

/** En qué paso está la refacturación. El reemplazo solo se habilita con NC total autorizada. */
export function pasoRefacturacion(input: {
  totalCentavos: number;
  planGuardado: boolean;
  notas: { monto: number; estado: string; cae?: string | null }[];
  reemplazo?: { estado: string; cae?: string | null } | null;
}): PasoRefacturacion {
  const r = input.reemplazo;
  if (r) {
    if (r.estado === "emitida" && r.cae) return "completa";
    return r.estado === "emitiendo" ? "reemplazo_en_proceso" : "emitir_reemplazo";
  }
  const activas = input.notas.filter((n) => NC_ACTIVA.includes(n.estado));
  if (activas.some((n) => centavosDe(n.monto) !== input.totalCentavos)) return "bloqueada_parcial";
  if (!input.planGuardado) return "preparar";
  const emitidas = activas.filter((n) => n.estado === "emitida");
  if (emitidas.length === 1 && emitidas[0].cae && activas.length === 1) return "emitir_reemplazo";
  if (activas.length > 0) return "nc_en_proceso";
  return "emitir_nc";
}
