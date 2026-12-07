# San Luis enero 2027 — Paso 1 manual

## Estado
Implementación preparada para revisión; **ningún SQL aplicado en Lovable Cloud, ninguna migración registrada/aplicada por la herramienta, ninguna publicación web ni despliegue de funciones**. No se operaron reservas reales ni se enviaron mensajes, cobros o facturas. SQL versionado pendiente: `sql/pending/san_luis_assisted_manual_step1.sql`; después de aprobación debe registrarse/aplicarse mediante la herramienta de migraciones, no copiándolo al historial a mano.

## Causas comprobadas
- El panel ofrecía «Validar y acreditar seña» sin distinguir canceladas/vencidas. El servidor las rechaza; no deben ofrecer la acción.
- La función vigente `_trip_native_due_amount` usa GROUP BY y excluye cuotas pagadas: cuando todas están pagadas no devuelve fila (NULL). Reproducción PostgreSQL17: ARS1.950.000 acreditados, saldo0, estado pendiente_pago, confirmed_at NULL y due_now NULL. La condición due<=0 no confirma; Zod rechaza el recibo. Las pruebas anteriores tenían otro cálculo simplificado y no cubrían ese caso.
- `enqueue_reservation_payment_facturacion` marca también un ingreso administrativo como automatico. La función claim exige auto_estado pendiente/error_reintentable: la corrección deja SOLO los recibos nuevos Full/Mini en auto_estado manual dentro de la misma transacción. Conserva pago real/pagado_at, la fila fiscal, emisor, trigger y demás eventos. No excluye ni borra facturación; una emisión manual futura requiere otro acto administrativo.
- La validación vigente extendía automáticamente 48h; para Full/Mini la corrección conserva exactamente expires_at, y un reintento de validación no duplica ni reemplaza la constancia original.

No se comprobó qué error específico vio Natalia: no hay intento de validación en historial que permita atribuirlo. No se afirma que la seña vigente fallara por el error del pago total.

## Cambios
- `src/lib/tripAssistedSale.ts`: clasificación administrativa y errores humanos; cálculo financiero sigue en servidor.
- `src/components/admin/TripAssistedSalesPanel.tsx`: vigentes/historial, estados explícitos, validar identidad/disponibilidad sin ingreso separado de registrar dinero, precarga exigible y relectura tras acciones; vencidas/canceladas solo consulta. Panel móvil sin corte horizontal.
- `src/components/admin/AdminEventReservations.tsx`: exclusivamente public_assisted Full/Mini: deshabilita cambios genéricos de estado/pago y registro/revisión/edición/anulación de pagos incompatibles; enlace al flujo asistido. No cambia filtros generales ni otros viajes.
- SQL pendiente: nuevo cálculo exigible asistido que devuelve0 con cuotas pagadas pero falla sin cuotas; parches con verificación de definición, conservando roles, locks, idempotencia, triggers y controles contractuales. No redefine cálculo global, precios, cuotas ni inventario. No habilita Mercado Pago.
- `src/lib/tripAssistedSale.test.ts`, `src/components/admin/TripAssistedSalesPanel.test.tsx`.
- `tests/sql/run_trip_assisted_step1_local.sh`, `trip_assisted_step1_fixture.sql`, `trip_assisted_step1_current_functions.sql`, `trip_assisted_step1_current_triggers.sql`, `trip_assisted_step1_regression.sql`: estructura vigente capturada en lectura, datos inventados, base eliminada al terminar.
- `roadmap.md` e informe actual. Root AGENTS.md ya excede presupuesto, no modificado.

## Verificación
- 19 Vitest aprobados: abrir no muta; cancelada/vencida sin ingreso; validación sin pago/precarga; estados y regresiones de precios/distribución.
- PostgreSQL17 real aislado: suite anterior de reservas/señas/parcial/reintento/referencia duplicada/rollback/cancelación; identidad alumno/invitado/alias y permisos; nuevos casos Mini1.340.000, seña402.000, dos469.000, parcial100.000+302.000, saldo938.000, pago total Full/Mini, caducidad, validación idempotente sin extender vigencia, cuenta fiscal manual y otros eventos intactos.
- Concurrencia: una sola reserva/recibo con doble clic, singles10, cabañas9, dobles20, global39 y topes Full30/Mini15.
- Navegador con sesión administrativa propia (no Natalia), pantalla real y llamadas de lectura/autorización Cloud; **las tres RPCs asistidas y el listado se adaptaron a PostgreSQL local**. Operación financiera local con rol admin de public.user_roles: pendiente→validación ($0)→seña402.000→confirmada, saldo938.000, releído en UI; móvil390 y desktop1280 sin desborde, sin errores de página. Escrituras no esenciales de sesión bloqueadas. No prueba financiera en producción.
- Compilación automática: build OK. No build manual ejecutado.

## Límites
La base local reproduce las funciones financieras y guards vigentes pertinentes, no todos los triggers históricos de la app ni el worker de emisión fiscal real; no se emitió factura. Cron/worker productivo, sesión de Natalia y aplicación productiva quedan sin verificar. No se modificó el último estado real de las reservas. Producción sigue sin esta reparación hasta revisión y aplicación/publicación explícitas.
