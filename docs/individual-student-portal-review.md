# Revisión individual de acceso · 03/12/2026

## Implementación y alcance

- Migración aplicada: `drizzle/migrations/0146_individual_student_portal_review.sql`.
- Exactamente 55 IDs, contrastados contra `tests/sql/portal_access_authorized_ids.json`; todos existen, ninguno fusionado, uno tiene rol legítimo de staff.
- Nuevas tablas privadas `alumno_portal_access_reviews` y `alumno_portal_access_audit`. No se modificó `alumnos.estado` ni ningún dato comercial; las marcas no son bajas.
- Identidad mediante el resolvedor canónico existente `current_alumno_id`, incluyendo aliases activos y fusiones, sin cambios al resolvedor.
- Las políticas permisivas existentes mantienen sus condiciones y agregan el control de sesión: 54 expresiones USING y 27 WITH CHECK. Administración/coach/depósito conservan sus accesos por roles reales.
- `check_student_portal_request`, configurado como `pgrst.db_pre_request` de authenticator, bloquea llamadas privadas de Data API (incluidas vistas y RPC SECURITY DEFINER). Allowlist explícita de catálogos públicos, consultas e inscripciones públicas existentes y enlaces con token. No confía en URL de navegador o encabezados del cliente para conceder acceso privado.
- `alumno_puede_ver_entrenamientos` revalida la marca del alumno destino, conservando roles de staff.
- `ProtectedRoute`: control servidor antes de montar portal de alumno; revalidación al cambiar ruta, refrescar sesión, recuperar foco/visibilidad y cada 30 segundos. La marca afecta la vista de alumno, no su portal legítimo de staff.
- Pantalla neutral exacta solicitada, contacto por mail a Natalia, retorno público; no muestra motivo interno.

## Administración

Ruta: `/admin/alumnos?tab=revision-acceso`.

Listado con búsqueda y filtro Pendientes/Liberados/Todos. Revisión individual con suscripciones y movimientos de la vista actual de cuenta corriente; no crea un segundo saldo ni altera obligaciones. La fecha real disponible en suscripciones es `pago_confirmado_at` (no existe `suscripciones.pagado_at`); no se inventó ni añadió un campo financiero.

Liberación exclusivamente por `admin_release_portal_access`: rol real admin, revisión de ambas fuentes, motivo de al menos 10 caracteres y confirmación individual. Bloquea la fila del caso, contrasta revisión y huella del snapshot actual, rechaza datos desactualizados/doble liberación y registra actor/fecha/motivo/snapshot en historial inmutable. No hay liberación automática por pago ni cambio de plan. Natalia tiene rol real admin verificado.

Las primeras 55 auditorías guardan la autorización textual de Dirección; no se inventó un actor autenticado para la ejecución de la herramienta. Cada liberación registra `auth.uid()` real.

## Pruebas ejecutadas

- `PGLITE_TEST_MODULE=/tmp/access-review/deps/node_modules/@electric-sql/pglite/dist/index.js bun tests/sql/portal_access_review_pglite.mjs`: 50 verificaciones en PostgreSQL descartable, ejecutadas contra la migración registrada.
- `bunx vitest run src/components/ProtectedRoute.test.tsx src/lib/studentPortalAccess.test.ts --maxWorkers=2`: 10 pruebas aprobadas.
- SQL aislado: 55 exactos, 81 pendientes ajenos sin marcas, RLS de perfil/suscripciones/entrenamientos, RPC y vistas privadas bloqueadas, aliases de user_id/email, staff, no incluido, público/anónimo, rechazo a auto-liberación/listados ajenos, motivo y confirmaciones obligatorias, snapshot desactualizado, pago sin desbloqueo, liberación individual y auditoría inmutable.
- Navegador con sesión propia real: Admin muestra 55 pendientes, carga suscripción/cuenta corriente de un caso, botón de liberación deshabilitado sin constancias; no se liberó ninguno. Portal propio no bloqueado visible.
- Navegador 390px: pantalla bloqueada mediante respuesta de RPC interceptada (simulación de interfaz, no cuenta real), contacto/cierre público correctos. Colonia anónima en localhost y producción HTTP200 y tres opciones; San Luis público HTTP200.
- Compilación automática: build OK.
- Producción: 55 marcas activas, 55 auditorías iniciales, 0 liberados; configuración del control previo presente.

### Huellas antes/después idénticas

| Datos | Filas | MD5 |
|---|---:|---|
| Alumnos |251|77a81d8060bb35b4bccb05e439467d36|
| Suscripciones |1511|d63d3f79ac39ff580ae8dd1432fea2bc|
| Ajustes de cuenta |209|03dbd7ba28e9f196510ac0961784a4b7|
| Imputaciones de pagos |27|d165ccc2a72abca6dada1c52b862abb7|

## Publicación y límites verificables

- No se publicó la web ni desplegaron funciones, ni enviaron correos ni generaron cargos.
- Las marcas y protecciones SQL/Data API están aplicadas en la base compartida; la pantalla neutral y la bandeja nueva solo están en el código/vista previa hasta publicación explícita aislada.
- No se autorizó la emisión de una sesión de un alumno real incluido; por tanto el bloqueo HTTP con su token productivo no fue verificado. La liberación individual solo se ejecutó en fixtures, no en clientes reales.
- El control previo de Data API no cubre llamadas Edge Functions con cliente privilegiado ni Storage/enlaces firmados previamente emitidos. No se cambiaron facturación, pagos o archivos para evitar alterar módulos fuera del alcance; esa cobertura requiere revisión específica si se exige revocar también esos accesos independientes.
- Una app antigua ya abierta puede seguir mostrando contenido previamente cargado hasta renovación/recarga. Sin publicar la nueva compuerta y verificar una sesión productiva, no se afirma que el portal esté integralmente bloqueado en producción.
- No se republicó trabajo ajeno. La publicación permanece como paso separado que requiere autorización e aislamiento.