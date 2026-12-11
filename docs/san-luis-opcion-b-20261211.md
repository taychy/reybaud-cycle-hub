# San Luis enero 2027 — opción B (circuito de Eventos y Viajes)

Estado: probado solo en el borrador aislado. Nada aplicado ni publicado en la app.

## Qué se comparó
Referencia: Training Camp San Luis 2026 (`67b4e85d…`, 5–9/11). Full `408a8eb8…`, Mini `5380df24…`.
- Enero ya tiene la forma del circuito habitual: paquetes, planes 30/35/35 con fechas 15/12 y 10/01, cuotas por reserva, pagos y enlace privado. No hizo falta copiar datos de octubre ni crear eventos nuevos: se conservan los IDs.
- Lo que cerraba el circuito eran guardas del grupo de cupo compartido y la reserva asistida (pagos, intenciones de pago, cuotas y edición de reservas), más el bloqueo del enlace de Mercado Pago y las pantallas que derivaban al comprobante asistido.

## Qué cambia (migración 0154, apagada por defecto)
Interruptor por grupo `trip_capacity_pools.native_flow_enabled`, activado con `admin_set_trip_native_flow(pool, true, motivo)`.
Con el interruptor activo: pagos, cuotas, enlaces de pago, transferencia y cuenta corriente habituales; sin vencimiento de 48 h; sin validación previa.
Siempre: alta por el control de cupo y duplicados existente; identidad, paquete, moneda, plan y condiciones aceptadas inmutables; sin borrar reservas ni pagos; sin reactivar canceladas; importe pagado respaldado por pagos validados; confirmación por pago acreditado o decisión de Administración.

## Diferencias de configuración con octubre que quedan a decidir (no se tocaron)
1. Recordatorios de cuotas: resuelto, ver `san-luis-opcion-b-cierre-20261211.md` (enero vacío usaba los mismos valores por defecto que octubre; ahora explícito).
2. Extras: los 9 por viaje siguen inactivos; en enero se cargan por «Preparar mi camp» (pedido → confirmación → cargo), que requiere `financial_confirmation_enabled`. El alta directa de octubre sigue cerrada por la guarda de extras.
3. Textos de condiciones vigentes: mencionan 48 horas y validación previa; hace falta texto nuevo aprobado para reservas nuevas. Las ya aceptadas no se modifican.
4. Externos: acceden con el enlace privado de participante (`/mi-reserva/<token>`); hay que enviárselo.
5. Mercado Pago: el enlace ya no queda bloqueado por la guarda; falta probarlo con credenciales de prueba.

## Activación en la app (cuando se autorice)
1. Aceptar el borrador (aplica la migración, sin efecto por sí sola) y publicar pantallas + función `create-event-mp-preference`.
2. Conciliar antes: reservas, totales, pagado, saldo, cuotas, pagos.
3. `SELECT public.admin_set_trip_native_flow('07180718-2027-4027-8027-000000000039', true, '<motivo>');` y comparar `before`/`after`.
4. Decidir los cinco puntos anteriores.
Reversa: `sql/pending/trip_native_flow_rollback.sql`.

## Pruebas
`python3 tests/trip-native-flow/run.py` (46 verificaciones, solo contra el backend local del borrador).
