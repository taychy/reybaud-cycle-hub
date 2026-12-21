# drizzle

- Standard-flow reservation confirmation: `_reservation_confirm_on_deposit_terms` (opt-in `events.metadata.auto_confirm_deposit_terms`) confirms a live request once the Seña is fully paid by validated money (never condoned) and terms are accepted, in either order; it sends no notice and never bypasses booking guards. Why: one idempotent transition without weakening who may confirm.
