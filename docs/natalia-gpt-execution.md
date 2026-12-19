# Natalia Ejecución App — auditoría e integración (fase 1)

**Estado: código en rama de revisión; NO desplegado ni conectado a ChatGPT.** El repositorio contiene una app React/Vite/TypeScript con Supabase Auth, PostgreSQL, funciones Edge y RPCs SECURITY DEFINER. También contiene un asistente interno `admin-ai-assistant` que usa Lovable AI Gateway: **no se utiliza** para esta integración.

## Implementación disponible
- Edge Function `natalia-gpt-execution`: POST con bearer **JWT de sesión personal de Supabase**. No acepta SQL ni nombres de RPC arbitrarios.
- Herramientas determinísticas: `preview_add_bike_transfer` y `confirm_add_bike_transfer` (modalidad `full` o `mini`; nombre completo exacto; token de simulación).
- Usa `admin_list_trip_camp_extras`, `get_my_trip_camp_prep`, `admin_get_trip_extras_summary` y `admin_add_trip_camp_extra`, con identidad del usuario, privilegios existentes, precios vigentes y control de repetición en la transacción SQL.
- Simulación firmada HMAC, duración 5 minutos. Confirma identidad, reserva, precio y desglose antes de escribir. Tras escribir relee el estado; solo informa éxito con verificación independiente.
- Registra la operación mediante el RPC SQL existente (`audit_log` y registro del extra). No crea pagos, no recalcula importes ni vencimientos de las cuotas; **los extras tienen saldo separado** según `drizzle/migrations/0170_trip_camp_extra_single_action.sql`.

## Auditoría de alcance
- Camp: `src/lib/tripCampPrep.ts`, `src/components/admin/TripCampPrepAdminSummary.tsx`, `TripCampExtrasAdminPanel.tsx`, `drizzle/migrations/0147_...`, `0170_...`.
- Alumnos: componentes Student*, base alumnos y circuitos administrativos existentes. Aún **no expuestos** como herramientas.
- Pagos y liquidaciones: existen paneles administrativos, políticas de conciliación, auditoría y RPCs. Aún **no expuestos**.
- Roles: `has_role` y `is_super_admin`; las RPC del camp controlan además `_trip_camp_admin()`.
- Reportes: la vista de extras deriva datos del servidor; necesita verificación de refresco en ambiente real.
- **Riesgo independiente a revisar:** el árbol de `main` incluye un archivo `.env` versionado en un repositorio público. Revisar rotación/retirada de cualquier secreto que pueda contener, sin copiar valores al chat o al PR.

## Activación pendiente — puertas obligatorias
1. Revisar el código y el modelo de identidad individual de Natalia. La función actual autoriza el mismo rol administrativo que el circuito web, no restringe a una sola persona. Si se requiere Natalia exclusivamente, añadir una allowlist de usuario controlada por servidor antes de desplegar.
2. Configurar `NATALIA_EXECUTION_SIGNING_KEY` con un valor aleatorio de al menos 32 caracteres **solo en secrets del runtime**. No incluirlo en GitHub ni en un archivo de frontend.
3. Establecer un **broker MCP/OAuth** que emita o intercambie credenciales de sesión de Natalia por credenciales restringidas de la app. El endpoint de esta fase **no es un servidor MCP ni implementa OAuth**; ChatGPT no se conecta por sí solo a la función. Evitar claves fijas compartidas.
4. Confirmar que el plan/cuenta de Natalia admite conexiones MCP personalizadas y permisos de escritura. Esta capacidad no se deduce del plan del propietario del repositorio.
5. Crear entorno de staging aislado con datos ficticios; aplicar migraciones existentes y verificar que están desplegadas. Ejecutar pruebas de JWT inválido, rol insuficiente, homónimos, extra ausente, precio cambiado, solicitud duplicada, token vencido, confirmación ausente, rollback y verificación de reportes.
6. Revisar la semántica comercial: el usuario pidió “recalcular cuotas pendientes”, pero la regla vigente del camp conserva las cuotas y factura el extra por separado. No cambiar esa regla sin aprobación comercial.
7. Solicitar aprobación humana para merge y despliegue. No usar claves service-role en acciones invocadas por GPT.

## Contrato HTTP de fase 1 (para integrador, no para Natalia)
```json
{"action":"preview_add_bike_transfer","modalidad":"full","participante":"Gustavo Occhiuzo"}
```
El resultado incluye `preview_token`, precio, moneda y advertencias. Luego de comprobar la simulación:
```json
{"action":"confirm_add_bike_transfer","modalidad":"full","participante":"Gustavo Occhiuzo","preview_token":"<token devuelto>","confirmacion_explicita":true,"consentimiento_participante":true}
```
La bandera de consentimiento corresponde a una afirmación humana real; **GPT nunca debe suponerla**. Si falla la relectura luego de una escritura, indicar `error_verificacion` y revisar antes de reintentar.

## Instrucciones permanentes del proyecto para Natalia
> Operá únicamente con herramientas conectadas y autorizadas. Interpretá el pedido y solicitá simulación antes de cualquier escritura. En la simulación mostrale a Natalia persona, evento, modalidad, extra, precio, moneda, impacto sobre total/saldo/cuotas y posibles duplicados. Exigí confirmación expresa antes de modificar dinero, pagos, reservas o datos personales. Nunca supongas consentimiento del participante. No ejecutes SQL ni edites GitHub para cada tarea. Si la herramienta no está conectada, respondé “operación no disponible”; si no hay verificación posterior, respondé “error de verificación” en vez de “listo”. Distinguilos: pedido recibido, pendiente de confirmación, ejecutada y verificada, rechazada y error. Evitá exponer DNI o datos personales innecesarios.

## Manual breve
Natalia escribe: “Simulá agregar traslado de bicicleta para Gustavo Occhiuzo, San Luis Camp Completo, enero 2027”. GPT consulta la herramienta y muestra precio y saldo. Natalia confirma que la persona pidió el servicio y acepta su precio; GPT manda la confirmación por el mismo canal autenticado. La app responde con el resultado auditado y la lectura de verificación.

## Costos
- Crédito de Lovable **por operación vía esta función: 0**; no invoca Lovable ni modelos pagos externos.
- Supabase Edge/DB: consumo según cuota del plan existente, **no necesariamente costo cero**.
- Broker OAuth/MCP: alojamiento y mantenimiento según implementación elegida; todavía sin presupuesto verificado.
- ChatGPT: sujeto a plan, límites y disponibilidad de conectores; no se garantiza cero consumo de tokens de ChatGPT.
- GitHub: sin despliegues ni commits por operación administrativa.

## Estado funcional
| Capacidad | Estado |
|---|---|
| Auditoría parcial y reutilización RPC camp | Identificada |
| Código de simulación/confirmación traslado | Implementado en rama, sin despliegue |
| Pruebas automatizadas end-to-end | Pendientes |
| Autorización de Natalia mediante OAuth/MCP | Pendiente |
| Acceso a producción | No habilitado |
| Extras de otro tipo, alumnos, pagos, liquidaciones | Pendientes |
| Modificar cuotas del camp | No implementado, requiere decisión de negocio |
