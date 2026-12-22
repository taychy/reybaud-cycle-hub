# Medición publicitaria de viajes — activación (pendiente de autorización)

Nada de esto está aplicado en la base real. Orden:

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
5. Salida de servidor (`meta-capi-dispatch`), en este orden. Hoy no existe ningún secreto de Meta en el backend.
   a. Aplicar `trip_ad_capi_dispatch.sql` (columna de toma + retiro de permiso; idempotente; prueba local
      `trip_ad_capi_dispatch.test.sql` → `TRIP_AD_CAPI_SQL_OK`; reversión `trip_ad_capi_dispatch_rollback.sql`) y publicar la app.
   b. Secretos del backend, nunca en el cliente: `META_CAPI_ACCESS_TOKEN`, `META_CAPI_START_AT` (fecha y hora ISO del
      encendido; nada anterior se envía nunca) y `META_CAPI_ENABLED=true`. El píxel es fijo (862321973574316) y la versión
      de la API es v27.0 (`META_GRAPH_API_VERSION` solo si hay que cambiarla). Sin los tres la función responde `enabled:false`.
   c. Validación: agregar `META_CAPI_TEST_EVENT_CODE` e invocar una vez. En ese modo sale un único `PageView` sintético
      con el código de prueba y la cola real no se lee; la respuesta debe traer `received:true` y verse en «Probar eventos».
      Quitar ese secreto para pasar a envíos reales.
   d. Programación: `trip_ad_capi_schedule.sql` crea la tarea cada 15 minutos, desactivada, autenticada con `x-cron-secret`.
      Encenderla recién con b y c resueltos.

Eventos: `InitiateCheckout` (primer contacto con el formulario, una vez por sesión y modalidad), `CompleteRegistration`
(reserva creada, id `reserva.<booking>`), `Purchase` (seña íntegramente acreditada, id `purchase.<reserva>`, valor = seña en moneda del contrato).
