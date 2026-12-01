/** Mirror of SQL _event_addon_activation_guard: an optional extra needs a positive sale price to go active. */
export function addonActivationError(a: { tipo: string; precio: number | null }) {
  if (a.tipo === 'opcional' && !(Number(a.precio) > 0)) return 'Para activar este extra cargá primero un precio de venta mayor a cero.';
  return null;
}
