# Medición publicitaria de viajes

Los pasos 1 a 4 documentan la instalación inicial. No volver a ejecutar el paso 3 en viajes activos porque reemplaza la fecha de inicio. La tarea horaria se crea apagada.

1. Validar el píxel en el Administrador de eventos de Meta (ID sin cambios, el de `src/lib/metaPixel.ts`).
2. Aplicar `trip_ad_measurement.sql` como migración (reversión: `trip_ad_measurement_rollback.sql`).
   Prueba sintética en base local descartable: `psql -f sql/pending/trip_ad_measurement.test.sql` (debe imprimir `TRIP_AD_SQL_OK`).
3. Encender por viaje (fecha de `since` = momento de activación; las reservas anteriores nunca cuentan):
   ```sql
   UPDATE events SET metadata = jsonb_set(coalesce(metadata,'{}'), '{ad_measurement}',
     jsonb_build_object('enabled',true,'modality','full','since',now(),'public_url','https://reybaud-app.com/san-luis-2027?camp=full'))
    WHERE id='408a8eb8-fb62-4a50-ad6d-040bd5716797';  -- Full
   -- Mini: id 5380df24-6bbf-4d25-81cd-a1ab2b41bd94, modality 'mini', public_url …?camp=mini
   ```
4. Publicar la app (eventos del navegador).
5. Salida de servidor (`meta-capi-dispatch`), en este orden. Mantener el envío apagado hasta completar la validación.
   a. Incorporar `trip_ad_capi_dispatch.sql` mediante una migración del proyecto (toma, revisión de la seña y retiro del permiso). Usar la prueba local
      `trip_ad_capi_dispatch.test.sql` y verificar `TRIP_AD_CAPI_SQL_OK` antes de publicar. Para revertir, usar `trip_ad_capi_dispatch_rollback.sql`.
   b. Secretos del backend, nunca en el cliente: `META_CAPI_ACCESS_TOKEN`, `META_CAPI_START_AT` (fecha y hora ISO del
      encendido; nada anterior se envía nunca) y `META_CAPI_ENABLED=true` solo después de configurar el código de prueba. El píxel es fijo (862321973574316) y la versión
      de la API es v27.0 (`META_GRAPH_API_VERSION` solo si hay que cambiarla). Sin los tres la función responde `enabled:false`.
   c. Validación: agregar `META_CAPI_TEST_EVENT_CODE` e invocar una vez. En ese modo sale un único `PageView` sintético
      con el código de prueba y la cola real no se lee; la respuesta debe traer `received:true` y verse en «Probar eventos».
      Quitar ese secreto para pasar a envíos reales.
   d. Programación: `trip_ad_capi_schedule.sql` crea la tarea apagada al minuto cero de cada hora y conserva la existente.
      Guardar una clave aleatoria exclusiva de al menos 32 caracteres en `META_CAPI_CRON_SECRET` y en Vault con
      el nombre `meta_capi_cron_secret`. No reutilizar otras claves. Con la prueba confirmada y el código retirado,
      habilitar con `SELECT cron.alter_job((SELECT jobid FROM cron.job WHERE jobname='meta-capi-dispatch'), active := true);`.
      Comprobar `cron.job` y la recepción en Meta. Para detenerla usar `active := false` y apagar `META_CAPI_ENABLED`.
      Solo se invoca el servidor si hay candidatos de las últimas 46 horas. El plazo se cuenta desde la acreditación
      para las ventas. Las acreditaciones tardías cuentan aunque la reserva sea anterior al pago por varios días.

Eventos: `InitiateCheckout` (primer contacto con el formulario, una vez por sesión y modalidad), `CompleteRegistration`
(reserva creada, id `reserva.<booking>`), `Purchase` (seña íntegramente acreditada, id `purchase.<reserva>`, valor = seña en moneda del contrato).
