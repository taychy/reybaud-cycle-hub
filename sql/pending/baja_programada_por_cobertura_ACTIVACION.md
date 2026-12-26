# Baja de escuela con cobertura paga — orden de salida

Nada de esto está aplicado en producción. Respetar el orden:

1. **Desplegar funciones** `process-baja-confirmacion`, `renew-monthly-subscriptions` y
   `send-monthly-plan-changes-reminder`. Son compatibles con la base actual: sin la migración, toda baja
   sigue siendo inmediata y el aviso al alumno lo dice así.
2. **Aplicar** `baja_programada_por_cobertura.sql` como migración versionada. Crea la tarea diaria
   `finalizar-bajas-programadas-daily` (03:05 UTC = 00:05 Buenos Aires, solo SQL, sin llamadas salientes).
   No modifica solicitudes existentes: las pendientes se evalúan recién cuando administración las aprueba.
3. **Publicar el frontend** enseguida. Con la migración aplicada y el frontend anterior, administración
   vería «Baja procesada» aunque la baja haya quedado programada, y las programadas solo aparecerían en el
   filtro «Todas».

Verificación sin datos reales: `baja_programada_por_cobertura.test.sql` en una base local descartable
(debe imprimir `BAJA_PROGRAMADA_SQL_OK`). Reversión: `baja_programada_por_cobertura_rollback.sql`.

Regla: cobertura = mensualidad real (no programa, clase suelta ni plan de prueba) vigente y abonada o
bonificada. El alumno queda activo, con grupo y plan hasta el último día cubierto inclusive; la baja rige
desde el día siguiente. Renovación, cobro automático y cargos futuros impagos se cortan al aprobar.
