# Actualización 28/11/2026 · Condiciones de inscripción y reserva

- Corrección Scarlett: San Luis octubre 2026 NO tenía contrato formal separado. Una sola casilla de aceptación expresa por participante; resumen y acceso a condiciones completas. Revisión por abogado recomendable, no firma obligatoria.
- Documento fuente actualizado y borrador administrativo v5 append-only, SHA256 `83035b3864857c9f5781663bd90f21d08f7da6d4fcf80f4bb6b904832646b93b`. No publicado ni vigente. Propuesta 15% excluida del texto para participantes, conservada solo internamente.
- Baja y arrepentimiento en primer acceso de la landing y espacio de reserva de enero; recepción sin login, motivo/referencia opcionales, constancia descargable, token/identidad verificados o bandeja privada pendiente. Revisión admin auditada; no cancela cupos ni ejecuta dinero.
- Nuevo cálculo privado de importe exigible suma seña y cuotas vencidas. Conversión administrativa/pool/cuotas existentes conservados; se exige póliza, documentación acreditada y prestador completo antes de aceptar/cobrar. No se activó nada.
- Prestador de viajes verificado: Scarlett Tayná Barros Silva, activo y con credenciales; domicilio y email comercial no cargados. Editor existente: `/admin/configuracion?tab=finanzas` → Emisores fiscales. No se inventó domicilio ni aseguradora.
- Bloqueos concretos: aseguradora/póliza/documentación 2027 no acreditadas; ficha de prestador incompleta; condiciones finales por aprobar en evento; seña y ledger completo aún no verificados en un único end-to-end integrado con guards. Pruebas separadas del core de cuotas/MP no equivalen a venta habilitada. Backend derechos preparado; interfaz pendiente de publicación.
- Verificación: 67 Vitest; SQL nativo descartable con última plaza y doble conversión concurrente, rollback, RLS, aceptación, derechos, cuotas vencidas; 31 regresiones SQL del core MP con cuatro webhooks concurrentes. Este último usa candidato existente 0112, sin aplicarlo en Cloud. Build OK. Navegador móvil anónimo con RPC interceptada (ninguna escritura real), admin propio con v5 real y editor fiscal.
- Inventario 39; preparación y cobro false; ocho paquetes y planes inactivos; cero reservas, pagos, holds, links y solicitudes de derechos reales. Eventos/paquetes con huella igual antes/después. Trabajo mensualidades e4b64be3 intacto.
- Sin deploy ni publicación: HEAD también contiene mensualidades pendientes fuera de esta autorización. Solo solicitudes públicas previas siguen en producción.

---
## Cierre anterior (histórico, sustituido en los puntos anteriores)

# San Luis enero 2027 · cierre solicitado, venta todavía bloqueada

## Resultado real
- No se publicó ni desplegó la aplicación. La autorización era condicional a un circuito completo seguro; no se cumple todavía.
- En producción sigue `/san-luis-2027` con solicitudes públicas, no compra nativa. Los nuevos servicios confirmados y pantallas están en preview.
- Inventario 39, límites 30/15, ocho tarifas y metadatos de preinscripción intactos. Preparación y pago siguen false; paquetes y planes inactivos; cero reservas, pagos, holds y enlaces de enero.

## Contrato
- Fuente: `docs/contratos/training-camp-san-luis-enero-2027.md`, última versión sincronizada. SHA256 `77e29d4d7194bc4d44fb296c265e681af9359f2819a87b55605015086545351c`.
- `event_contract_drafts` conserva versiones anteriores. Versión 4 contiene copia exacta verificada por SHA256 para ambos camps; versión 3 conserva la misma copia con salto final de serialización. Ninguna está vigente.
- Desayuno universal y servicios/exclusiones confirmados reconciliados en UI y propuesta administrativa. Sin imágenes nuevas ni cambios de precios.
- El 15% permanece solo interno, como tope propuesto de costos reales documentados, no descuento fijo. No publicación de políticas pendientes ni ejecución de reprogramaciones/devoluciones.

## Conexión nativa y protecciones
- Reutiliza conversión administrativa atómica 0130, cuotas nativas y aceptación por `/condiciones/:token`.
- 0132/0133 agregan lectura individual de precio, estadía, plan, prestador, seguro y fuente contractual, sin permisos públicos de tablas.
- Aceptación por núcleo existente; trigger específico conserva contrato individual dentro del snapshot auditado, impide aceptar con requisitos legales incompletos y comprueba suma de cuotas/precio.
- Bloqueo adicional sobre `reservation_payment_intents`: no iniciar una preferencia de pasarela si luego el evento no puede acreditar el pago. No se quitó CHECK(false) ni se habilitó cobro.
- No modifica comportamiento de otros eventos; pruebas comprueban respuesta legacy de condiciones e intenciones ajenas al pool.

## Bloqueos concretos
1. El documento fuente declara explícitamente que no es aprobación jurídica ni texto vigente. Falta validación jurídica de bajas/reprogramación y contrato final, sin convertir el 15% en condición pública.
2. Existe ruteo activo `viaje_camp`, cuenta Mercado Pago en modo producción y emisor fiscal activo con CUIT y credenciales; **domicilio comercial no cargado**. Falta completar ficha contractual del prestador. No se copió un CUIT, alias ni domicilio inventado.
3. Seguro incluido confirmado, pero no constan aseguradora, vigencia, riesgos, límites y exclusiones definitivas en las condiciones de enero.
4. Modelo contractual y circuitos accesibles de arrepentimiento/baja todavía deben validarse conforme a la norma; no se certifica cumplimiento por una bandera.
5. Seña/pasarela, validación y cuenta corriente del evento no están verificados end-to-end. No hubo fondos reales ni simulación de ingresos en producción; habilitación financiera/confirmación nativa sigue pendiente de completar y verificar tras los requisitos anteriores.

## Verificación
- 85 pruebas Vitest aprobadas de servicios, ocho tarifas/elecciones, formularios y aceptación individual.
- PostgreSQL descartable con migraciones 0129–0133 y funciones nativas: grupos, aceptación por token, contrato individual, cuotas 30/35/35 y vencidos, permisos, rollback, cancelación y dos compradores concurrentes por última plaza / doble handoff.
- Navegador: ocho opciones y mobile390 sin desborde; token desconocido rechazado; anónimo sin filas de contratos; sesión administrativa propia ve v4 real. Todas las escrituras de cliente interceptadas, no se enviaron solicitudes ni comunicaciones.
- Compilación automática revisada: `build OK`. No se ejecutó ni se declara typecheck manual separado.
- Huellas de todos los eventos y paquetes antes/después idénticas; auditoría final de cantidades y flags mediante lectura Cloud. Migraciones de protección aplicadas a Cloud compartido; no confundir esto con publicación de interfaz o activación de ventas.