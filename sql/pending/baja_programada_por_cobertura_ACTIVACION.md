# Baja de escuela con cobertura paga — orden de salida

Nada de esto está aplicado en producción. Respetar el orden:

1. **Desplegar funciones** `cancel-mp-preapproval`, `create-mp-preapproval`, `sync-mp-preapproval`,
   `mp-webhook`, `process-baja-confirmacion`, `renew-monthly-subscriptions` y
   `send-monthly-plan-changes-reminder` (todas usan `_shared/baja-guard.ts`). Son compatibles con la base
   actual: sin la migración, toda baja sigue siendo inmediata y el aviso al alumno lo dice así. Desde este
   paso `cancel-mp-preapproval` solo responde éxito si Mercado Pago confirma la cancelación; si no, deja la
   renovación detenida en la app y una tarea de administración «Mercado Pago: débito automático sin cancelar»
   (una por autorización; se cierra sola cuando Mercado Pago confirma).
2. **Aplicar** `baja_programada_por_cobertura.sql` como migración versionada. Crea la tarea diaria
   `finalizar-bajas-programadas-daily` (03:05 UTC = 00:05 Buenos Aires, solo SQL, sin llamadas salientes).
   No modifica solicitudes existentes: las pendientes se evalúan recién cuando administración las aprueba.
3. **Publicar el frontend** enseguida. Con la migración aplicada y el frontend anterior, administración
   vería «Baja procesada» aunque la baja haya quedado programada, y las programadas solo aparecerían en el
   filtro «Todas».

Verificación sin datos reales: `baja_programada_por_cobertura.test.sql` en una base local descartable
(debe imprimir `BAJA_PROGRAMADA_SQL_OK`). Reversión: `baja_programada_por_cobertura_rollback.sql`.

Regla: cobertura = último plan ya abonado o bonificado que da acceso a la escuela (entrenamientos o
comunidad) y sigue vigente, sea mensual o de pago único con vencimiento. No cuentan impagos, pagos sin
validar, planes de prueba, servicios sin ese acceso, packs/bonos de clases ni planes en cuotas (estos quedan
a criterio de administración). El alumno queda activo, con grupo y plan hasta el último día cubierto
inclusive; la baja rige desde el día siguiente. Renovación, cobro automático y cargos futuros impagos se
cortan al aprobar. La baja no borra deudas previas: los períodos ya terminados e impagos quedan como
`vencida` (antes se cancelaban junto con el resto).

Con la baja aprobada: el recordatorio mensual no se le envía; el portal no ofrece renovar, cambiar, pausar ni
pedir otra baja; no se crean autorizaciones nuevas en Mercado Pago y un aviso tardío no reactiva el cobro
(funciones y disparador `trg_suscripcion_sin_autocobro_con_baja`). Un alta posterior a la baja efectiva es
un plan nuevo y no se bloquea. Para revertir una baja aprobada antes de su fecha: «Dejar sin efecto».

Reversión completa: `baja_programada_por_cobertura_rollback.sql` (quita también ese disparador) y volver a
desplegar las funciones del commit anterior si se quiere el comportamiento previo de Mercado Pago.
