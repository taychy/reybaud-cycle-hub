# Rodada Colonia · preparación privada (30/11/2026)

## Estado y vista previa
- Inicio: HEAD `2a8257006a525ff18686db1996c67e0f1bb13046`, sin cambios sin guardar. Su único cambio sobre la restauración fue almacenamiento de sesión generado; no se modificó.
- Evento: `0775a681-6c79-4b63-901a-f87a25591081`. Borrador, inactivo, oculto, recepción deshabilitada; paquete único USD100, sin seña, cupo, alojamiento ni cuotas.
- Vista previa privada: `/eventos/0775a681-6c79-4b63-901a-f87a25591081` en la vista previa Lovable, con sesión admin. Catálogo admin: buscar «Rodada de reconocimiento» y abrir Gestión.
- Fecha literal domingo13/12/2026, Colonia del Sacramento,130km/660m,1día/0noches. Carrera relacionada21/02/2027 intacta.

## Circuito y seguridad
- Opt-in `metadata.booking_mode=contact_only`, no comparación por ID. El detalle y Gestión montan únicamente la jornada/solicitudes, no checkout ni rooming/preparación/pagos.
- Reutiliza `event_enrollment_requests` y su historial; USD100 es un snapshot informativo, no cargo/deuda. Cada solicitud identifica un ciclista; la sesión propia prevalece sobre nombre/email declarados. Invitados no se enlazan a alumnos por email.
- Deduplicación serializada por evento/email/WhatsApp normalizado/alumno verificado. Respuesta pública uniforme sin revelar identidad/estado/referencia de un registro previo.
- Migraciones0143/0144 aplicadas: RPC de oferta y envío bloquean borradores; triggers rechazan reservas nativas, habitaciones, Extras y planes de pago incluso por RPC/acceso directo. Sin reservas, no hay fuente para intenciones/pagos/cuotas/ledger del evento.
- Costos conocidos en `event_contact_private_costs`: brunchUSD22/persona; duchaUSD35 por habitación/bloque5. Solo lectura administrativa, RLS y GRANT explícitos. No están en metadata/oferta pública. No se estima rentabilidad final ni otros costos.
- Solicitudes/historial solo lectura admin por RLS existente; escritura pública solo RPC validada. Revisión admin motivada/auditada, limitada a recibida/en_revision/rechazada: no acredita pagos ni confirma plazas.
- Administración abre WhatsApp individualmente y decide/envía manualmente; no mensajes automáticos ni apertura de WhatsApp al participante. No emails de recepción ni de cobro.
- Los RPC y fuentes compartidas de San Luis/mensualidades/egresos/continuidad no se reescribieron. Solo se agregaron guards opt-in; probado legacy sin modo contact_only.

## Pruebas
-32 controlesSQL en PGlite descartable: precio/fecha/distancia, privacidad/RLS, invitados/identidad verificada, duplicados, estados no financieros, snapshot, bloqueos directos y regresión planes por paquete/eventos legacy.
-36 pruebasVitest en6 archivos: nueva UI/lib, SanLuis reserva asistida, importes mensualidades,egresos,continuidad.
-Build automático OK. No builds/typechecks manuales según reglas de la plataforma.
-Playwright: sesión propia en admin, borrador real y gestión con0 solicitudes, foto del destino cargada, desktop/móvil390 sin desbordes ni errores; anónimo no ve borrador. Envío futuro interceptado completo muestra recepción correcta y una sola llamada de solicitud, sin escritura real.
-Consulta final:1paquete,0solicitudes,0reservas,0habitaciones,0Extras,0planes de pago. No reservas/pagos de prueba permanentes.

## Pendientes de lanzamiento
-Validación de la dueña antes de habilitar recepción y visibilidad. Cupo, hora,encuentro,transporte/ferry,staff,seguro,GPX no confirmados ni inventados.
-La confirmación final y gestión financiera explícita posterior no se implementan aquí; los cobros permanecen bloqueados y no se crea contabilidad ficticia.
-Publicación requiere aislamiento/restauración como releaseSanLuis: Lovable publica el frontend completo, no un commit/archivos elegidos. No se publicó ni desplegó ninguna función; Cloud comparte las migraciones aplicadas pero el evento permanece cerrado.