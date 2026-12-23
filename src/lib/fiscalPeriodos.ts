/** Presentación de los períodos del control fiscal por emisor (vista `emisor_facturado_anual`). */

/** Importe en pesos siempre con centavos. */
export const formatArsCentavos = (monto: number | null | undefined): string =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.round(Number(monto ?? 0) * 100) / 100);

/** Fecha literal AAAA-MM-DD → DD/MM/AAAA, sin pasar por `Date` (evita corrimientos de zona horaria). */
export const formatFechaFiscal = (fecha: string | null | undefined): string => {
  const [y, m, d] = String(fecha ?? "").slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : "—";
};

export const rangoFiscal = (desde?: string | null, hasta?: string | null): string =>
  `${formatFechaFiscal(desde)} al ${formatFechaFiscal(hasta)}`;

export const anioFiscal = (desde?: string | null): string => String(desde ?? "").slice(0, 4);
