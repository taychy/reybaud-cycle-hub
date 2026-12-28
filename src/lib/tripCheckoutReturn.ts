// El token del enlace privado nunca viaja a Mercado Pago ni se obtiene de un ID público.
const key = (id: string) => "trip-checkout:" + id;

export function rememberTripCheckout(id: string, token: string) {
  try {
    sessionStorage.setItem(key(id), JSON.stringify({ token, expires: Date.now() + 60 * 60 * 1000 }));
  } catch { /* El enlace original sigue disponible si el navegador bloquea el almacenamiento. */ }
}

export function tripCheckoutReturn(params: URLSearchParams) {
  const id = params.get("reservation");
  if (params.get("kind") !== "event" || !id) return null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key(id)) || "null");
    if (!saved || saved.expires <= Date.now() || !/^[a-f0-9]{32,128}$/i.test(saved.token)) return null;
    // La URL de vuelta no acredita pagos. La reserva consulta al servidor de nuevo.
    return "/viaje/mi-reserva?token=" + encodeURIComponent(saved.token) + "&retorno_mp=1#pagos";
  } catch { return null; }
}

export function forgetTripCheckout(id: string) {
  try { sessionStorage.removeItem(key(id)); } catch { /* Almacenamiento deshabilitado. */ }
}
