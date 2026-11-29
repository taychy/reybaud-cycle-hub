# San Luis enero 2027 · Continuación mínima

## Resultado y estado

Solo código y pruebas. El SQL completo está preparado en `sql/pending/trip_shared_rooming_access.sql`, **no aplicado**: el pedido limita SQL productivo a lectura. No hay nueva migración aplicada, habitación, reserva, pago, asociación, correo ni cambio de permiso productivo en este turno.

- Alojamiento reutiliza `EventLodgingManager`, `event_rooms` y `event_room_assignments`; añade scope pool/grupo sobre esas tablas, no inventario paralelo. Preparación admin explícita/idempotente genera 23 códigos internos provisionales del inventario confirmado (10×1, 10×2, 3×3), nunca números de hotel. No modifica cupos comerciales ni tarifas. Asignación manual auditada, bloqueo transaccional del pool, modalidad y capacidad comprobadas por noche, checkout exclusivo; cancelación libera asignación sin tocar dinero/ventas. La interfaz enero no expone los generadores automáticos del panel antiguo.
- Reportes reutiliza `EventTripReports`: seguros/listados/CSV siguen por evento, consulta habitaciones de ambos eventos del pool para no perder asignaciones Mini y muestra la misma distribución compartida en modo lectura. Octubre conserva sus consultas y reglas funcionales; no se copia ningún dato.
- Recuperación conserva recibo existente y acceso de sesión canónica; administración puede emitir credencial **individual**, 7 días, hash solamente, revocable por reemisión, sin compañeros ni código grupal. Entrega mediante copia privada manual, sin mostrar código en pantalla/URL/log/auditoría y sin enviar mensajes. Vincular a ficha existente exige cuenta confirmada, documento cotejado y constancia humana; no cambia identidad contractual declarada, pagos históricos ni crea alumnos. Externo original queda como evidencia histórica.
- `resolve_alumno_for_enrollment`: único consumidor runtime hallado es `enroll-programa`, con cliente privilegiado (`index.ts:209–213,299`). Se prepara revocación PUBLIC/anon/authenticated y permiso service_role, sin alterar resolución ni handler. **En producción sigue expuesto**; no afirmar hallazgo corregido hasta aplicar el SQL autorizado.

## Verificación

- 86 Vitest dirigidos en 12 archivos: alojamiento, identidad, formulario, ocho ofertas, contrato, programas.
- PostgreSQL descartable: SQL preparado completo con migraciones vigentes 0138/0139/0141 y fixtures ficticios; 23 unidades/39 plazas e idempotencia, Full/Mini por noche, tercera persona doble bloqueada, modalidad incompatible bloqueada, cancelación libera habitación. Asignaciones concurrentes Full/Mini admiten solo 2 en una doble; concurrencia comercial 39/30/15/20, singles10 y cabañas9 preservada.
- Recuperación: solo persona elegida, secreto incorrecto/reemitido/vencido bloqueados, sin secreto en auditoría; documento ajeno rechazado y vinculación correcta conserva contrato y todos los pagos existentes del fixture. Programa Formación: email principal/alias, teléfono+nombre, posible duplicado y cliente nuevo desde service_role; anon/authenticated rechazados.
- Build automático OK; ninguna compilación manual. Playwright: presentación aislada con RPC interceptadas, selección manual → lectura posterior muestra 1/2, escritorio/móvil390 sin desborde; recuperación visible y campo secreto enmascarado. Sesión propia accede a estructura admin, pero listado siguió cargando: **no verificado** el panel comercial productivo, ni operaciones reales prohibidas.
- SELECT antes/después: octubre41 reservas/162 pagos/18 habitaciones, alumnos250 y suscripciones1394 con huellas completas idénticas; enero0 reservas/0 habitaciones. No hay escrituras de esta implementación en producción.

## Publicación y pendientes

Publicación es global, no permite seleccionar solo ruta/commit. Estado publicado actualizado el 29/11/2026 02:04:24 UTC, cambios sin publicar=true; HEAD inicial0d205576 y su diferencia sobre801f6d9e pertenecen a integración San Luis. No se publicó porque el pedido exige detenerse si despliegue es global; no se afirma aislamiento de secretos/otras configuraciones por una comparación de Git.

Pendiente: autorizar aplicación del SQL preparado (con herramienta de migraciones, no ejecutar como datos), activar preparación interna desde administración y comprobar recuperación/rooming contra RPC desplegadas; después decidir una publicación global explícita. No copiar datos de octubre. La falta de reservas reales no se reemplaza con pruebas productivas ficticias.