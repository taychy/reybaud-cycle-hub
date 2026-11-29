# Lanzamiento aislado San Luis enero 2027

## Diagnóstico (leído hoy, sin escribir)
- Base: Full 18–24/01/2027 y Mini 21–24/01/2027, 0 reservas. Precios activos Full 1.950.000 / 2.480.000 / 1.950.000 / 1.420.000 y Mini 1.070.000 / 1.340.000 / 1.070.000 / 830.000.
- La oferta pública ya responde abierta: `get_trip_assisted_offer` devuelve ok, precio 1.950.000, condiciones 30/35/35 y retención de 48 h. Visitantes pueden llamar `submit_trip_assisted_booking`.
- Sin bloqueo técnico para reservar desde `/san-luis-2027`: la página no depende de `show_public` ni de `pricing_mode`. Esos dos campos solo ocultan el camp del listado general y de sus precios. Dejarlos así es una decisión comercial, no un bloqueo.
- Producción tiene `801f6d9e` (la última confirmada). Ya trae formulario, condiciones, hold y panel de venta asistida. Le faltan la ficha/Mis Reservas (0141), el panel de habitaciones compartidas y la recuperación de acceso (`0d205576`, `4d7c3da1`). Su base (0141/0142) ya está aplicada.
- Bloqueo operativo real: 0 habitaciones. Una seña puede acreditarse, pero no se puede asignar alojamiento hasta preparar los códigos internos (admin, tras publicar).
- Pagos: la seña es solo manual, acreditada por un admin, y el cobro automático está apagado, como se aprobó.

## Plan (6 pasos)
1. Etiqueta de seguridad: anotar el SHA `31decc20` como punto de retorno de main.
2. Revertir temporalmente en main solo lo ajeno: `a61f7e18`, `ab55009a`, `b844974c`, `37fb989b`, `52eca772`, `47eb1906` (mensualidades), `af02dd85`, `e4feefc2` (egresos), `f8f6cb93`, `31decc20` (continuidad). Mantener `ccc7d80d` (build) y los commits San Luis (`0d205576`, `4d7c3da1`, `32a793e2`). Resolver los conflictos en `types.ts` o en archivos compartidos conservando la versión San Luis.
3. Comprobar: el diff `801f6d9e..HEAD` debe contener solo archivos de viajes/San Luis, más `vite.config.ts`. Después, tests San Luis, typecheck y build.
4. Verificar en la vista previa con un admin: Alojamiento muestra el panel compartido (39 plazas, 0 habitaciones). `/san-luis-2027` muestra las 8 tarifas y fechas exactas, que coinciden con la oferta del servidor. Sin crear reservas.
5. Publicar con autorización explícita y verificar la versión y el bundle de producción.
6. Restaurar main inmediatamente revirtiendo los reverts. HEAD vuelve al contenido de `31decc20`, sin publicar, y el diff contra `31decc20` queda vacío.

## Limitaciones de Lovable
- Publicar siempre sube el estado actual completo del proyecto. No se puede elegir un commit, una rama ni archivos sueltos.
- La base y las funciones de servidor son compartidas por la vista previa y producción, y se aplican al instante. Por eso el aislamiento es solo del frontend. La SQL de continuidad sigue sin aplicar y no se toca.
- Entre los pasos 2 y 6, la vista previa no muestra mensualidades ni egresos. El trabajo no se pierde: queda en el historial y vuelve en el paso 6.

## Opcional (decisión de la dueña)
- Mostrar el camp en el listado de eventos (`show_public`) y sus precios (`pricing_mode`).
- Preparar los códigos de habitaciones tras publicar.
