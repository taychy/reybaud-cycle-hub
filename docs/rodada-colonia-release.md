# Rodada Colonia · preparación privada (30/11/2026)

## Estado y vista previa
- Inicio: HEAD `2a8257006a525ff18686db1996c67e0f1bb13046`, sin cambios sin guardar. Su único cambio sobre la restauración fue almacenamiento de sesión generado; no se modificó.
- Continuación autorizada desde HEAD `fc697b858fc1417bb60e02f7c863046e20f627ae`, limpio y sin concurrencia.
- Evento: `0775a681-6c79-4b63-901a-f87a25591081`. Borrador, inactivo, oculto, recepción deshabilitada; tres modalidades: Solo rodadaUSD43, Rodada+brunchUSD65 y Rodada+brunch+duchaUSD100. Paquete original conservado como modalidad100; sin cupo, alojamiento nocturno ni cuotas.
- Beneficio20%OFF inscripción21/02/2027, nunca automático. Proveedores confirmados: abastecimiento conjunto TourUruguay, mecánica/asistencia Scott Store San Isidro, coordinación Reybaud; higiene Hotel Costa Colonia solo modalidad100. Brunch solo65/100. Sin amenities,spa,piscina ni estadía.
- Seña externaUSD20 a Valentín Carsillo; aliasNULL, confirmación manual apagada. Solicitud≠lugar confirmado; no invitación bancaria ni datos de transferencia disponibles.
- Vista previa privada: `/eventos/0775a681-6c79-4b63-901a-f87a25591081` en la vista previa Lovable, con sesión admin. Catálogo admin: buscar «Rodada de reconocimiento» y abrir Gestión.
- Fecha literal domingo13/12/2026, Colonia del Sacramento,130km/660m,1día/0noches. Carrera relacionada21/02/2027 intacta.

## Circuito y seguridad
- Opt-in `metadata.booking_mode=contact_only`, no comparación por ID. El detalle y Gestión montan únicamente la jornada/solicitudes, no checkout ni rooming/preparación/pagos.
- Reutiliza `event_enrollment_requests` y su historial;43/65/100 son snapshots contractuales informativos, no cargos/deuda. Cada solicitud identifica un ciclista; la sesión propia prevalece sobre nombre/email declarados. Invitados no se enlazan a alumnos por email.
- Deduplicación serializada por evento/email/WhatsApp normalizado/alumno verificado. Respuesta pública uniforme sin revelar identidad/estado/referencia de un registro previo.
- Migraciones0143/0144 aplicadas: RPC de oferta y envío bloquean borradores; triggers rechazan reservas nativas, habitaciones, Extras y planes de pago incluso por RPC/acceso directo. Sin reservas, no hay fuente para intenciones/pagos/cuotas/ledger del evento.
- Costos conocidos en `event_contact_private_costs`: brunchUSD22/persona; duchaUSD35 por habitación/bloque5. Solo lectura administrativa, RLS y GRANT explícitos. No están en metadata/oferta pública. No se estima rentabilidad final ni otros costos.
- Solicitudes/historial solo lectura admin por RLS existente; escritura pública solo RPC validada. Revisión admin motivada/auditada, limitada a recibida/en_revision/rechazada.
-0145 aplicada: snapshots de modalidad/seña externa/titular; selección y precio exclusivamente servidor. Nueva constancia inmutable en `event_contact_external_confirmations`, admin-only, sin escrituras navegador directas. RPC manual exige evento habilitado/alias/compuerta final y recepción exactaUSD20 por Valentín, motivo y referencia opcional; unicidad por solicitud y referencia externa, reintento idempotente. La constancia deriva «Lugar confirmado», no cambia a estado de pago ni crea event_reservations. Saldos23/45/80 son informativos off-ledger.
-Trigger impide activar evento, recepción o verificación cuando falta alias/titular. Guards de reservas/MP/rooming/Extras/cuotas permanecen vigentes. No confirmación ni cancelación automática; no reembolsos.
- Administración abre WhatsApp individualmente y decide/envía manualmente; no mensajes automáticos ni apertura de WhatsApp al participante. No emails de recepción ni de cobro.
- Los RPC y fuentes compartidas de San Luis/mensualidades/egresos/continuidad no se reescribieron. Solo se agregaron guards opt-in; probado legacy sin modo contact_only.

## Pruebas
-56 controlesSQL en PGlite descartable: tres precios/modalidades,señaUSD20,titular,remainders23/45/80,alias gates,20%OFF,privacidad/RLS, identidad verificada,duplicados,confirmación/ref idempotentes,inmutabilidad,bloqueos financieros y regresión legacy.
-41 pruebasVitest en7 archivos: selector/modalidades,formulario,verificación manual externa,UI/lib,SanLuis,mensualidades,egresos,continuidad.
-Build automático OK. No builds/typechecks manuales según reglas de la plataforma.
-Playwright: sesión propia admin,borrador real, tres modalidades/precios y gestión0 solicitudes, alias/confirmación apagados, portada oficial TourUruguay/eSport y dos fotos oficiales hotel cargadas; desktop/móvil390 sin desbordes ni errores. Anónimo no ve borrador. Tres envíos y verificaciónUSD20 externa totalmente interceptados, releídos «Lugar confirmado»/saldo80 sin escritura real.
-Fotografías suministradas por Scarlett desde eSport/hotel: copias inmutables en assets Lovable con fuentes oficiales y fallback; atribución ilustrativa sin afirmar ediciónColonia ni habitación específica. No GFNY.
-Consulta final:3paquetes,0solicitudes,0reservas,0pagos,0intenciones,0constancias externas,0habitaciones,0planes de pago. No operaciones permanentes de QA.
-Huella costos privados `fa67edccde45e1e3fb41d59e1651c7b8`; carrera febrero `88707c401d37349983c3ce842d86d999`, intactas. Cambios de mensualidades/egresos/SanLuis/continuidad intactos por diff.

## Pendientes de lanzamiento
-Validación de la dueña antes de habilitar recepción y visibilidad. Cupo, hora,encuentro,transporte/ferry,staff,seguro,GPX no confirmados ni inventados.
-Falta alias real proporcionado por Scarlett. No habilitar recepción/evento/verificación hasta recibirlo y autorizar lanzamiento aislado. Confirmación manual preparada, permanece cerrada; no contabilidad Reybaud, pasarelas, cuotas ni cargos.
-Publicación requiere aislamiento/restauración como releaseSanLuis: Lovable publica el frontend completo, no un commit/archivos elegidos. No se publicó ni desplegó ninguna función; Cloud comparte las migraciones aplicadas pero el evento permanece cerrado.