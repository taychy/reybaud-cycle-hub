/**
 * Datos de la etiqueta de un pedido/preventa y enlace de cobro de su QR.
 * La única salida de impresión es «Etiquetas NIIMBOT» (orderNiimbotLabels.ts).
 */
export interface PreorderLabelData {
  id: string;
  alumno_id?: string | null;
  short_number?: string | number;
  producto_nombre: string;
  cantidad: number;
  variante?: Record<string, any> | null;
  items?: any[] | null;
  precio_total: number;
  sena_monto: number;
  saldo_pendiente: number;
  moneda: string;
  estado_pago_sena?: string | null;
  entrega_metodo?: string | null;
  sede_nombre?: string | null;
  envio_direccion?: string | null;
  envio_contacto?: string | null;
  envio_notas?: string | null;
  alumno_nombre?: string | null;
  alumno_email?: string | null;
  alumno_telefono?: string | null;
  created_at?: string;
}

export const buildPreorderPayUrl = (p: PreorderLabelData): string => {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://reybaud-app.com";
  // Si tenemos alumno_id, el QR cobra el TOTAL pendiente de TODAS las preventas
  // abiertas del cliente (no sólo esta etiqueta). Caso contrario, fallback a la individual.
  if (p.alumno_id) return `${origin}/pagar-preventas-alumno/${p.alumno_id}`;
  return `${origin}/pagar-preventa/${p.id}`;
};
