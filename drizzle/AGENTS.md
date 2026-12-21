# drizzle

- Standard-flow reservation confirmation: `_reservation_confirm_on_deposit_terms` (opt-in `events.metadata.auto_confirm_deposit_terms`) confirms a live request once the Seña is fully paid by validated money (never condoned) and terms are accepted, in either order; it sends no notice and never bypasses booking guards. Why: one idempotent transition without weakening who may confirm.
- Cuenta corriente FX de entregas: `vw_cuenta_corriente_movimientos` reconoce un pago de entrega en la moneda del cargo solo vía `delivery_payment_cc_equivalence` (ARS↔USD, `delivery_lists.tc_usd`, equivalencia exacta); el resto queda sin convertir con `requiere_revision_moneda`. Recrear la vista siempre `WITH (security_invoker = true)`. Why: no inventar saldos ni tocar caja.
