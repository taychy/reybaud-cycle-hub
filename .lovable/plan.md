# Conciliación de egresos MP: auditoría y propuesta (sin cambios)

## 1. Qué se reutiliza
- Origen único: `mp_account_movements` (egreso approved, `mp_payment_id` único) cargado por `sync-mp-account-movements` / `backfill-mp-fees`. No hay segundo ledger.
- Imputación autorizada: RPC `mp_egreso_to_gasto` (gasto nuevo) y `mp_egreso_to_ejecucion` (obligación de período, con `_es_excedente`), ambas SECURITY DEFINER con control de rol admin; pagos en `gastos_ejecucion_pagos` vía `register_gasto_pago_v2` / `recalc_gasto_ejecucion`.
- Clasificación: trigger `classify_mp_movement_direccion`, `auto_categorizar_mp_movement`, `match_gasto_categoria`, `gasto_reglas_categoria` (1 activa), `set_gasto_categoria(_crear_regla)`.
- Casos especiales ya existentes: `vincular_egreso_mp_coach` (honorarios/salarios), `vincular_gasto_como_devolucion` (reembolsos), `reparar_egreso_capado_legacy`.
- UI: `MpEgresosTab.tsx` (runAI → `sugerir-categorias-gastos`, openDialog), `GastoCategoriasDialog`, `SuperAdminGastos`, `gastoPaymentMethods.ts`.

## 2. Colisiones / legacy que NO se apagan
- Triggers en `mp_account_movements`: `guard_mp_movement_single_target`, `guard_mp_movement_gasto_vs_devolucion`, `guard_mp_legacy_vs_imputations`, `guard_turnera_mp_not_subscription`. Protegen ingresos (suscripciones, turnera, reservas vía `reservation_payment_id`, alumno). Se mantienen siempre.
- `mp-webhook`, `event-ars-mp-webhook`, `mp-gastos-webhook` (`create_gasto_from_mp`, `apply_mp_payment_to_gasto`) y `sync-mp-account-movements` comparten la tabla: no tocarlos.
- Trigger `auto_categorizar_mp_movement` y `gastos_autocategorizar`: en sombra siguen activos; solo se evalúan para cutover después.
- Devoluciones a alumnos (`devoluciones`, `reservation_refund_obligations`) y conciliación de ingresos (`get_conciliacion_del_dia`, `vw_conciliacion_pagos`) quedan fuera del alcance.
- Observación lateral (no se corrige aquí): varias RPC de gastos son ejecutables por anon aunque validan rol internamente; revisar grants en tarea separada.

## 3. Estructura mínima aditiva
- Tabla `mp_egreso_match_proposals` (una fila vigente por movimiento: tipo propuesto gasto/ejecución/transferencia_propia/reembolso/salario/ignorar, destino, confianza, señales, estado propuesto/aplicado/descartado, run_id). Nada se imputa al crearla.
- `mp_egreso_match_runs` (auditoría por corrida y modo).
- Flag en `app_config.egresos_conciliacion`: `mode = off | shadow | assisted | auto`, `auto_min_confidence`, `legacy_ui_enabled`.
- Motor SQL `egresos_propose_matches(mes)`: confianza alta solo con ≥2 señales independientes (monto+contraparte/CUIT/alias, regla de categoría, período de ejecución, referencia). Monto solo nunca autovincula. Transferencias entre cuentas propias (`cuentas_mp`) se marcan, no se gastan.
- Parciales/agrupados: un movimiento → una ejecución (pago parcial vía `gastos_ejecucion_pagos`); varios movimientos → misma ejecución permitido; un movimiento → varias ejecuciones solo como fase 2 con splits explícitos.
- Aplicar = llamar las RPC existentes (`mp_egreso_to_ejecucion` / `mp_egreso_to_gasto` / devolución / coach); idempotencia por movimiento ya garantizada.
- Asistente: pantalla de una pregunta ("¿Esto es…?") con 2–4 opciones, siguiente ambiguo, saltar, deshacer última.
- Cutover: `shadow` (solo propone, se compara con manual) → `assisted` → `auto` para alta confianza; `legacy_ui_enabled=false` solo tras pruebas. Rollback: volver `mode=off` y reactivar UI; desvincular aplicados por run_id usando las RPC de borrado existentes.

## 4. Pruebas con noviembre (sin tocar historial)
- Read-only: correr el motor en modo sombra sobre los 122 egresos; verificar que los 6 ya vinculados reciben la misma propuesta (precisión) y que ninguno de ellos cambia.
- Distribución de los 116: auto / ambiguos / transferencias propias / reembolsos / salarios; ninguno auto solo por monto.
- Ejecuciones: los 49 con $0 reciben como máximo propuestas, sin pagos escritos.
- Base descartable: aplicar propuestas, idempotencia (doble aplicación = 1 pago), concurrencia, parcial + agrupado sin gasto duplicado, guards de ingresos rechazan cruces, RLS anon/authenticated rechazados, rollback por run_id.
- Huellas MD5 antes/después de movimientos, gastos, ejecuciones, pagos de reservas y suscripciones de noviembre.
