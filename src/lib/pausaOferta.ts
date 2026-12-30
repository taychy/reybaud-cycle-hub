// Oferta individual de pausa para el próximo mes (enlace personal). El mes, el precio, el destinatario y
// los bloqueos los resuelve el servidor: admin_pausa_oferta_enlace, get_my_pausa_oferta y accept_my_pausa_oferta.
// El enlace solo identifica la oferta: no autoriza a nadie. Autoriza la sesión del propio alumno.

/** Dominio de la app para enlaces que se comparten por WhatsApp. */
export const PAUSA_OFERTA_ORIGIN = "https://reybaud-app.com";
/** Parámetro con el que Mis planes y pagos abre el pago normal de la cuota aceptada. */
export const PAGAR_CUOTA_PARAM = "pagarCuota";

export type PausaOfertaEstado = "disponible" | "pendiente_pago" | "en_verificacion" | "pagada" | "vencida" | "bloqueada" | "no_disponible";

export interface PausaOferta {
  ok: boolean;
  oferta_estado: PausaOfertaEstado;
  bloqueo?: string | null;
  alumno?: string;
  periodo_inicio?: string;
  periodo_fin?: string;
  plan_pausa?: string;
  precio?: number;
  moneda?: string;
  plan_retorno?: string | null;
  suscripcion_id?: string;
  creada?: boolean;
}

export interface PausaOfertaEnlace extends PausaOferta {
  token?: string;
  reutilizada?: boolean;
  detalle?: string | null;
}

export const isPausaOfertaToken = (token: string | null | undefined): token is string => !!token && /^[0-9a-f]{64}$/.test(token);
export const pausaOfertaPath = (token: string) => `/alumno/pausa/${token}`;
export const pausaOfertaUrl = (token: string) => `${PAUSA_OFERTA_ORIGIN}${pausaOfertaPath(token)}`;
export const pagarCuotaPath = (suscripcionId: string) => `/alumno/pagos?${PAGAR_CUOTA_PARAM}=${encodeURIComponent(suscripcionId)}`;

/** Motivo por el que el alumno no puede aceptar, en sus palabras. Nunca se resuelve solo: lo revisa la escuela. */
export function pausaOfertaBloqueoCopy(code: string | null | undefined): string {
  switch (code) {
    case "baja":
      return "Tenés una baja en trámite. La pausa no la reemplaza sola: escribinos y lo revisamos con vos antes de hacer cualquier cambio.";
    case "cobro_automatico":
      return "Tenés el cobro automático activo. Escribinos para revisarlo antes de pausar, así no se te debita ese mes.";
    case "debito_externo":
      return "Antes de tomar tu pausa, Administración tiene que revisar un débito de Mercado Pago asociado a tu cuenta. Escribinos y lo vemos.";
    case "cuota_existente":
      return "Ya hay otra cuota registrada para ese mes. Escribinos y lo revisamos juntos.";
    case "tope_dos_meses":
      return "Ya llevás dos meses seguidos de pausa, que es el máximo. Escribinos para ver cómo seguir.";
    case "periodo_cambio":
      return "Cambió el mes de la oferta. Revisá los datos y volvé a aceptar.";
    case "precio_cambio":
      return "Cambió el importe de la pausa. Revisá el nuevo importe y volvé a aceptar.";
    default:
      return "No podemos tomar tu pausa desde acá en este momento. Escribinos y lo revisamos.";
  }
}
