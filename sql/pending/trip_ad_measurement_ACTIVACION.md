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
5. Salida de servidor (`meta-capi-dispatch`), recién con píxel y credenciales validados. Secretos del backend, nunca en el cliente:
   `META_PIXEL_ID`, `META_CAPI_ACCESS_TOKEN`, `META_CAPI_ENABLED=true` y, para la validación, `META_CAPI_TEST_EVENT_CODE`.
   Sin los tres primeros la función responde `enabled:false` y no lee ni envía nada. Falta además programar quién la invoca (tarea periódica con la clave de servicio).

Eventos: `InitiateCheckout` (primer contacto con el formulario, una vez por sesión y modalidad), `CompleteRegistration`
(reserva creada, id `reserva.<booking>`), `Purchase` (seña íntegramente acreditada, id `purchase.<reserva>`, valor = seña en moneda del contrato).
