# San Luis enero · Integración acotada (29/11/2026)

## Contraste real de solo lectura

| Evento | Fechas efectivas | Reservas | Pagos | Habitaciones |
|---|---|---:|---:|---:|
| Octubre reprogramado (`67b4e85d…`) | 5–9/11/2026 | 41 | 162 | 18 |
| Enero completo (`408a8eb8…`) | 18–24/01/2027 | 0 | 0 | 0 |
| Enero Mini (`5380df24…`) | 21–24/01/2027 | 0 | 0 | 0 |

Consultas antes/después: cero operaciones enero, cero retenciones; mismos registros completos por huella en reservas/pagos/habitaciones de octubre, alumnos y suscripciones. No se exportaron ni copiaron filas de clientes.

## Qué se reutiliza

- Reservas por persona: `event_reservations`; cuotas: `reservation_installments`; ingresos reales: `reservation_payments`.
- Cálculo vigente: `build_payment_plan_snapshot`, `materialize_reservation_installments`, `recalculate_reservation_payment_totals`. No nuevo ledger ni tablas.
- Ficha: `StudentEventsSection` consulta por `alumno_id`; cuenta: `StudentCuentaCorrienteSection` consume `vw_cuenta_corriente_movimientos`, con cargo_reserva/pago_reserva y filtro de eventos separado de suscripciones. La vista desplegada ya usa `COALESCE(rp.alumno_id, er.alumno_id)`.
- Cliente: `Eventos` → `MisReservas` → `get_my_reservation` → `EventDetail`. Para reservas asistidas se muestra el recibo ya existente, con lectura individual, sin secreto del grupo y sin montar pagos automáticos de la tarjeta estándar.
- Admin: `EventsList` → `AdminEventReservations`, `EventLodgingManager`, `EventTripReports`. Se agrega el MISMO `TripAssistedSalesPanel` existente a Gestión; validación/acreditación conservan sus RPC actuales, no se habilitan escrituras genéricas.

Referencias del contraste: `ReservationDrawer.tsx:495`, `Eventos.tsx:448–461`, `EventDetail.tsx:259–267` (numeración previa), `StudentEventsSection.tsx:54–59`, `StudentCuentaCorrienteSection.tsx:230–242`, `AdminEventReservations.tsx:495–496`, `EventLodgingManager.tsx:192–248`, `EventTripReports.tsx:89–147`; migraciones 0138/0139 y definición SQL desplegada de cuenta corriente.

## Cambio aplicado

Migración 0141, sin backfill: solo el primer participante autenticado, cuya ficha resuelve `current_alumno_id` y cuyo email coincide con el canónico, obtiene `alumno_id`. No cliente externo duplicado para ese titular. Invitados o email cambiado siguen externos; no asociación por nombre/email declarado. El snapshot registra identidad verificada sin reescribir el texto contractual ni aceptar por otra persona.

Los nuevos pagos administrativos heredan el dueño de la reserva y la guarda comprueba esa atribución. RPC de lectura personal limita el recibo a una reserva propia; políticas SELECT adicionales solo para filas asistidas. Funciones internas nuevas y trigger de pagos sin ejecución visitante. La RPC general conserva exactamente su autorización para eventos no asistidos; el agregado solo reconoce sesiones canónicas/alias de reservas asistidas.

Las ocho descripciones públicas de paquetes se sustituyeron por modalidad/fechas/desayuno confirmado; originales preservados en ocho entradas de audit_log privado (RLS superadmin). Precios, paquetes, condiciones y flags sin cambios.

## Validación y límites

- 66 Vitest dirigidos: lectura privada, respuesta tardía, identidad, formulario, ocho tarifas, cuenta y alojamiento.
- PostgreSQL descartable: migración exacta, titulares/invitados/alias/terceros/anónimo, RLS, seña585000 y saldo1365000 para doble1950000, pagos idempotentes, guardas de cuotas/condiciones, concurrencia39 global/30 Full/15 Mini/20 dobles. Ninguna reserva/pago de prueba en Lovable Cloud.
- Navegador con sesión propia: precarga real; Mis Reservas → detalle con reserva ficticia interceptada y saldo visible sin MP; admin enero, alojamiento y reportes reales vacíos, sin guardar/exportar. Acciones de escritura incidental bloqueadas. No equivale a verificar una reserva comercial real, inexistente y prohibida en este pedido.
- Compilación automática comprobada; no publicación ni despliegue de funciones externas.

## Pendientes y bloqueos fuera del mínimo seguro

1. Cargar distribución física autorizada: enero tiene cero habitaciones. El rooming existente es por evento; no se creó inventario duplicado ni se afirmó validada una asignación compartida Full/Mini. Capacidad comercial sigue en el pool39, independiente del rooming. Probar asignación física compartida requerirá fixture de esa operación y definición explícita, nunca copiar octubre.
2. Invitados: conservan enlace secreto actual; recuperar acceso/asociarlos luego a una ficha requiere verificación individual auditada, no confiar en el email declarado. No se agregó una migración de clientes.
3. `resolve_alumno_for_enrollment(text,text,text,text)` sigue ejecutable por anon/authenticated: hallazgo global de privacidad, usado por inscripción de programas en servidor. No se revocó aquí porque cambiaría permisos fuera de enero; requiere corrección separada y pruebas de programas. No declarar seguridad global resuelta.
4. Roadbook/encuesta de fechas de enero conservan contenido antiguo observado en admin. No se reescribió itinerario ni fechas históricas; revisión de contenido separada.
5. Flujo comercial real alumno→seña→cuenta→rooming: no ejecutado por prohibición de escrituras de prueba. Validado con SQL descartable y navegador con recibo interceptado, no con operación real.

Estado: migración aplicada en Lovable Cloud compartido y limpieza descriptiva auditada ya vigentes; pantallas solo en código/vista previa, pendientes de publicación explícita.