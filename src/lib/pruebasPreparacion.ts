import { formatVariante } from "@/lib/productQr";
import { esPruebaActiva, type PruebaLike } from "@/lib/pruebas";

export interface PruebaPreparacion extends PruebaLike {
  id: string;
  alumno_id?: string | null;
  estado?: string | null;
  comentario?: string | null;
  cerrado_at?: string | null;
  prueba_cierre_at?: string | null;
  preparado_at?: string | null;
  preparado_por?: string | null;
  order_id?: string | null;
  compra_id?: string | null;
  preorder_id?: string | null;
  producto?: { name?: string | null } | null;
  alumnos?: { nombre?: string | null; apellido?: string | null } | null;
  variante_origen?: Record<string, unknown> | null;
}

export interface PruebaLabelData {
  id: string;
  alumno_nombre: string;
  producto: string;
  variante: string;
}

export interface PruebasAlumnoGroup {
  key: string;
  alumnoId: string | null;
  alumnoNombre: string;
  items: PruebaPreparacion[];
}

const ESTADOS_CERRADOS = new Set([
  "entregado",
  "cancelado",
  "rechazado",
  "devuelto",
  "devuelta",
  "vendido",
  "vendida",
  "cerrado",
  "cerrada",
]);

/** Sólo pruebas activas: nunca cambios, devoluciones, ventas ni prendas entregadas. */
export const esPruebaParaPreparar = (row: PruebaPreparacion | null | undefined): boolean =>
  Boolean(
    row &&
      esPruebaActiva(row) &&
      !row.cerrado_at &&
      !row.prueba_cierre_at &&
      !ESTADOS_CERRADOS.has(String(row.estado || "").toLowerCase()),
  );

export const puedeMarcarPruebaPreparada = (row: PruebaPreparacion | null | undefined): boolean =>
  Boolean(row && esPruebaParaPreparar(row) && !row.preparado_at);

export const nombreAlumnoPrueba = (row: PruebaPreparacion): string =>
  [row.alumnos?.nombre, row.alumnos?.apellido].filter(Boolean).join(" ").trim() || "Alumno sin nombre";

export interface PruebaNombre {
  prueba_id: string;
  nombre?: string | null;
  apellido?: string | null;
}

/** Completa el nombre de cada prueba con la respuesta mínima del servidor (id + nombre). */
export const conNombresDePrueba = (
  rows: PruebaPreparacion[],
  nombres: PruebaNombre[],
): PruebaPreparacion[] => {
  const byId = new Map(nombres.map((n) => [n.prueba_id, n]));
  return rows.map((row) => {
    const found = byId.get(row.id);
    return found ? { ...row, alumnos: { nombre: found.nombre, apellido: found.apellido } } : row;
  });
};

export const nombreProductoPrueba = (row: PruebaPreparacion): string =>
  row.producto?.name?.trim() || "Producto sin nombre";

const normalizar = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

export const deduplicarPruebasPorId = <T extends { id: string }>(rows: T[]): T[] => {
  const byId = new Map<string, T>();
  rows.forEach((row) => {
    if (!byId.has(row.id)) byId.set(row.id, row);
  });
  return Array.from(byId.values());
};

/** El filtro es por alumno o producto; no interviene ningún filtro de ventas. */
export const filtrarPruebasPreparacion = (
  rows: PruebaPreparacion[],
  search = "",
): PruebaPreparacion[] => {
  const needle = normalizar(search);
  return deduplicarPruebasPorId(rows).filter((row) => {
    if (!esPruebaParaPreparar(row)) return false;
    if (!needle) return true;
    return (
      normalizar(nombreAlumnoPrueba(row)).includes(needle) ||
      normalizar(nombreProductoPrueba(row)).includes(needle)
    );
  });
};

/** Agrupa por titular, manteniendo cada producto como una prenda independiente. */
export const agruparPruebasPorAlumno = (rows: PruebaPreparacion[]): PruebasAlumnoGroup[] => {
  const groups = new Map<string, PruebasAlumnoGroup>();
  deduplicarPruebasPorId(rows).forEach((row) => {
    const alumnoNombre = nombreAlumnoPrueba(row);
    const key = row.alumno_id || `nombre:${normalizar(alumnoNombre)}`;
    const current = groups.get(key) || {
      key,
      alumnoId: row.alumno_id || null,
      alumnoNombre,
      items: [],
    };
    current.items.push(row);
    groups.set(key, current);
  });
  return Array.from(groups.values())
    .map((group) => ({
      ...group,
      items: [...group.items].sort((a, b) =>
        nombreProductoPrueba(a).localeCompare(nombreProductoPrueba(b), "es") ||
        String(a.created_at || "").localeCompare(String(b.created_at || "")) ||
        a.id.localeCompare(b.id),
      ),
    }))
    .sort((a, b) => a.alumnoNombre.localeCompare(b.alumnoNombre, "es"));
};

/** Datos de una etiqueta por prenda. No contiene QR, enlaces ni información de pago. */
export const pruebaPreparacionLabelData = (row: PruebaPreparacion): PruebaLabelData => ({
  id: row.id,
  alumno_nombre: nombreAlumnoPrueba(row),
  producto: nombreProductoPrueba(row),
  variante: formatVariante(row.variante_origen),
});
