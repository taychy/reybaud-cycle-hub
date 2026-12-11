# San Luis enero 2027 — opción B: cierre de pruebas y criterio GO/NO-GO (11/12/2026)

Todo lo de este documento se hizo en el borrador aislado. Nada aplicado, publicado ni enviado en la app.
Full `408a8eb8…` y Mini `5380df24…` **conservan sus IDs**: no corresponde borrar esos eventos, ni reservas, pagos, cuotas, históricos u octubre.

## 1. Pruebas nuevas (no repite las anteriores)
`python3 tests/trip-native-flow/admin_sheet.py` — 26 verificaciones correctas, 0 fallidas. Usa el mismo camino que la ficha admin (pago validado + recálculo).
- Reserva nueva: pendiente de seña, sin vencimiento, sin validación previa (`validated_by` vacío), plan 30/35/35 con 15/12 y 10/01.
- Seña: se imputa a la cuota de seña; saldo correcto. El pago **no confirma solo**: confirma Administración (`confirm_reservation`), igual que octubre; repetir no duplica.
- Pago parcial: cuota queda «parcial» con su saldo. Pago total: tres cuotas saldadas, saldo 0.
- Pago en exceso: queda como pagado de más (pagado > total, saldo 0); **no se convierte solo en saldo a favor**. Es el comportamiento del motor de octubre; el traspaso a crédito es una acción administrativa aparte, no probada aquí.
- Conciliación: pagado = suma de pagos validados; cuotas imputadas ≤ pagado; una entrada de facturación por pago, ninguna emitida; pagos no se borran.
- Permisos: quien no es Administración no acredita ni confirma.
`deno test supabase/functions/process-installment-reminders/eligibility.test.ts` — 4 correctas.

## 2. Correcciones hechas en el borrador
1. Regla de confirmación (migración 0155): reconoce también el estado de confirmación del circuito habitual (`reserva_confirmada`). Antes solo cubría el del circuito anterior.
2. Pantallas: las reservas ya confirmadas por el circuito anterior conservan su estado guardado y se muestran como confirmadas en la ficha admin y en la tarjeta del participante.
3. Recordatorios (`process-installment-reminders`): **no excluía reservas canceladas** (sus cuotas quedan «pendiente»). Ahora omite canceladas, rechazadas, vencidas y lista de espera, en todos los viajes. Participantes sin ficha reciben aviso solo en viajes con el circuito habilitado.
4. Días de recordatorio: enero sin configuración ya caía en los mismos valores que octubre; se dejó explícito en los planes del borrador: cuotas 7 y 2 días antes, el día, 3 y 7 después; última cuota además 14 días antes (así está octubre). Seña: el día, +1 y +3. Un aviso no se repite (clave única).
5. Enlace de Mercado Pago (`create-event-mp-preference`): en viajes de cupo compartido rechaza reservas canceladas. No se llamó a Mercado Pago.

## 3. Condiciones sin 48 horas — PROPUESTA, pendiente de aprobación (no aplicada)
Versión vigente `san-luis-asistida-20261129-v2`. Solo cambia este párrafo; el resto queda igual. Las condiciones ya aceptadas no se tocan.
- Actual: «La reserva identifica cada participante y retiene sus plazas por 48 horas, pendiente de seña. Administración valida identidad, autorización y distribución del alojamiento antes de habilitar instrucciones reales de transferencia de Eventos y Viajes. El efectivo se acredita solo por administración con constancia. No hay cobro automático ni confirmación por adjuntar un comprobante. Una reserva sin pagos acreditados puede caducar al vencer su vigencia. No transferir después del vencimiento sin consultar primero.»
- Propuesto: «La reserva identifica cada participante y retiene sus plazas, pendiente de seña, sin vencimiento automático. Al registrarla con estas condiciones aceptadas y el cupo comprobado quedan disponibles de inmediato, en el enlace privado de la reserva, los medios de pago de Eventos y Viajes. Un pago informado o un comprobante adjunto no confirman la reserva: queda confirmada cuando Administración acredita el ingreso real.»
- A definir por Scarlett: si se mantiene la frase de efectivo y si se menciona Mercado Pago (hoy sin constancias de seguro/prestador: no se inventan).

## 4. Retiro del circuito anterior — criterio GO/NO-GO
### Qué referencia cada pieza (evidencia en el borrador)
| Pieza del circuito anterior | Qué guarda / quién depende | ¿Se puede retirar? |
|---|---|---|
| `trip_assisted_bookings` | Enlace privado de la reserva, **condiciones aceptadas** (`terms_snapshot`, `accepted_at`), asistentes; 4 tablas dependen | NO. Se conserva |
| `trip_assisted_reservations` | Vínculo solicitud ↔ reserva y recuperación de acceso | NO. Se conserva |
| `trip_assisted_history`, `…_reopen_authorizations` | Auditoría (altas, bajas, reaperturas de Tamara y Pablo, activación) | NO. Se conserva |
| `trip_assisted_receipts`, `…_receipt_allocations` | Constancias de ingresos ya acreditados, ligadas a pagos reales | NO. Se conserva |
| `submit_trip_assisted_booking`, `get_trip_assisted_offer` | Alta con control de cupo y duplicados: B la sigue usando | NO. En uso |
| `admin_cancel_trip_assisted_booking`, `get_*` de lectura | Baja auditada y lectura de la solicitud | NO. En uso |
| `admin_validate_trip_assisted_booking` | Validación previa | Queda sin uso con B; no se borra (reversa) |
| `admin_register_trip_assisted_payment` | Acreditación manual del circuito anterior | Queda sin uso con B; no se borra (reversa) |
| Vencimiento de 48 h | Vigencia de solicitudes | Con B queda sin efecto para activas |
| Comprobante asistido (pantallas) | Vista del participante y panel admin | Ya se ocultan solas con B activo |
| `sql/pending/san_luis_assisted_manual_step1.sql`, `trip_assisted_direct_payment.sql` | Nunca aplicados | SÍ: archivar (no ejecutar) |
| Borrador A (97ec0273) | Alternativa no elegida | SÍ: archivar sin aceptar |

Conclusión: «retirar el circuito anterior» = **dejar de usarlo y archivar lo no aplicado**, no borrar tablas ni funciones. Nada con datos se elimina; la reversa es apagar el interruptor.

### GO solo si se cumple todo
1. Borrador B aceptado y publicado (pantallas + las dos funciones tocadas), con interruptor aún apagado.
2. Conciliación «antes» guardada de la app real: por reserva de Full/Mini, estado, total, pagado, saldo, cuotas, pagos, condiciones aceptadas, entradas de facturación, cupo libre.
3. `admin_set_trip_native_flow(…, true, motivo)` devuelve `before` = `after`; segunda ejecución sin cambios.
4. Conciliación «después» idéntica a la de «antes» (mismos IDs e importes; 0 pagos, cuotas o facturas nuevas).
5. Cada reserva activa abre su ficha admin y su enlace privado; las canceladas siguen canceladas.
6. Ningún pago en curso por el circuito anterior (constancias sin imputar = 0).
7. Texto de condiciones nuevo aprobado y cargado para reservas nuevas.
8. Decidido cómo recibe su enlace cada participante sin ficha.
9. Mercado Pago: probado con credenciales de prueba **o** enlaces no ofrecidos todavía (solo transferencia y registro manual).
10. Una semana sin incidentes con B activo → recién ahí archivar borrador A y los dos SQL pendientes.

### NO-GO (cualquiera)
- Diferencia en la conciliación antes/después.
- Alguna reserva activa sin acceso por su enlace.
- Recordatorio a una reserva cancelada o repetido.
- Enlace de Mercado Pago ofrecido sin prueba previa.

### Reversa
`admin_set_trip_native_flow(…, false, motivo)` (probado: no altera reservas, cuotas ni pagos; vuelve la vigencia a las impagas). `sql/pending/trip_native_flow_rollback.sql` solo si hubiera que quitar la migración.

## 5. Bloqueos que quedan
- No verificado en pantalla en esta tanda: ficha admin y tarjeta del participante (sí el camino de datos que usan).
- No verificado contra la app real: la conciliación de las 9 reservas reales (este borrador no las tiene).
- Mercado Pago sin probar; saldo a favor entre viajes sin probar; noche extra previa del Mini con desayuno: los extras siguen inactivos y su regla no se revisó aquí.
- `SanLuisAdditionalSurveys` tiene una prueba que falla en un archivo no modificado por B (`ExtraMealsSurveyCard`).

---
# Segunda tanda (11/12, 03:15 UTC) — navegador, app real en solo lectura, Mercado Pago cerrado, saldo a favor

## A. Navegador (borrador, datos de ejemplo)
`/tmp/browser/ficha/check.py`: ficha admin de Mini → reserva externa pendiente → «Registrar pago» $321.000 sin notificar → base y pantalla: parcial, seña pagada, saldo $749.000. Enlace privado sin sesión (390 px): mismo saldo y cuotas, datos de transferencia y «Enviar comprobante», sin 48 h, sin Mercado Pago. Sin correos ni llamadas externas.
Corregido al probar: etiqueta «Pendiente de seña» (se veía `pendiente_pago`); panel de solicitudes sin «Invalid Date» ni botón de validación previa; el enlace privado seguía diciendo «No transfieras» y ocultaba la transferencia.

## B. App real, SOLO LECTURA (11/12 03:07 UTC) — conciliación previa
Repetible con `sql/pending/trip_native_flow_conciliation.sql`.
| Reserva | Viaje | Estado | Total | Pagado | Saldo | Cuotas (seña / 15-12 / 10-01) | Vigencia (ART) |
|---|---|---|---|---|---|---|---|
| e8f61ef6 | Full | cancelada | 1.420.000 | 0 | 1.420.000 | pend / pend / pend | — |
| ff6f2663 | Mini | cancelada | 1.340.000 | 0 | 1.340.000 | pend / pend / pend | — |
| 595487c2 | Full | pendiente de seña | 1.420.000 | 0 | 1.420.000 | pend / pend / pend | **11/12 16:36** |
| 4d692d21 | Full (externo) | pendiente de seña | 1.420.000 | 0 | 1.420.000 | pend / pend / pend | **11/12 17:34** |
| 4246f916 | Mini | pendiente de seña (sin validar) | 830.000 | 0 | 830.000 | pend / pend / pend | **12/12 17:31** |
| 1f6bd169 | Full | confirmada | 1.950.000 | 684.860 | 1.265.140 | pagada / parcial 99.860 / pend | — |
| d05e3ab8 | Full | confirmada | 2.480.000 | 1.129.000 | 1.351.000 | pagada / parcial 385.000 / pend | — |
| 8de7d9b1 | Mini (externo) | confirmada | 1.070.000 | 454.715 | 615.285 | pagada / parcial 133.715 / pend | — |
| f56d9e62 | Mini | confirmada | 1.070.000 | 454.715 | 615.285 | pagada / parcial 133.715 / pend | — |
Totales: 9 reservas (7 activas: Full 4 de 30, Mini 3 de 15). Pagado 2.723.290 = 3 constancias (2.723.290), 0 sin imputar; 4 pagos validados, 4 entradas de facturación; 0 extras, 0 extras activos, 0 retenciones; créditos entre viajes pendientes: 0. Condiciones aceptadas en las 9 (v2).
Hallazgos:
1. **Vencen hoy 11/12 16:36 y 17:34 y mañana 17:31 (ART)** tres reservas sin pago; se cancelarían solas.
2. **La reserva cancelada e8f61ef6 recibió 3 recordatorios de pago (1/12, 3/12, 8/12)** y recibiría otros el 13/12 y 15/12. La corrección está en este borrador, no en la app.
3. La app aún no tiene los interruptores (0154–0156 sin aplicar), como corresponde.

## C. Mercado Pago cerrado por defecto (migración 0156)
Interruptor aparte `native_mp_enabled`, apagado, sin pantalla ni función que lo encienda. Verificado sin llamar a Mercado Pago: la función de enlace responde 409 «todavía no está habilitado» antes de contactar a Mercado Pago; crear un intento de pago directo es rechazado por la base; la tarjeta del participante no muestra el botón. Transferencia y registro manual no cambian. Otros viajes no cambian.

## D. Saldo a favor entre viajes
`python3 tests/trip-native-flow/credit.py` — 11 correctas. Con el mecanismo existente (conciliación aprobada, solo super administración): origen cancelado con pago → crédito aplicado al destino como pago, seña saldada, sin facturación, sin duplicar, el mismo saldo no se usa dos veces, no se puede cargar a mano. Límite: no hay pantalla para crear la conciliación; hoy se prepara caso por caso.

## E. Preparado para después de la aprobación (no aplicado)
`sql/pending/trip_native_flow_config_after_approval.sql`: recordatorios explícitos y condiciones v3 (exige pegar el texto aprobado; sin probar aún).

## F. Seguridad e integración frente a la versión actual
- La versión actual del proyecto no cambió desde que se abrió el borrador: las migraciones 0154–0156 siguen en orden, sin conflicto.
- Ambos interruptores nacen apagados; el grupo de cupo solo admite lectura de administración desde las pantallas; activar exige administración, motivo y deja historial.
- Cambios que rigen para todos los viajes: recordatorios omiten canceladas/rechazadas/vencidas/lista de espera; etiqueta «Pendiente de seña». El resto solo aplica a Full/Mini.
- Regresión `run.py` repetida sobre datos ya usados: 40 correctas; las 6 restantes son precondiciones de datos frescos (interruptor ya encendido, extra ya cargado), no fallas nuevas. Pantallas: 118 pruebas correctas.

## G. GO/NO-GO — integración separada con interruptor apagado
**GO** para aceptar el borrador y publicar con ambos interruptores apagados: no cambia cobros ni reservas de enero; sí corrige los recordatorios a canceladas.
**NO-GO** todavía para encender el circuito. Pasos mínimos, en orden:
1. Decidir hoy las tres reservas que vencen (extender por el mecanismo vigente o dejar caducar).
2. Aceptar el borrador; publicar pantallas y las funciones `create-event-mp-preference` y `process-installment-reminders`. La publicación lleva todo lo que haya pendiente en el proyecto en ese momento.
3. Guardar la conciliación «antes» (archivo de la sección B).
4. Aprobar y cargar condiciones v3.
5. Encender el circuito con motivo; comprobar `before` = `after`; repetir la conciliación.
6. Enviar el enlace privado a los 2 participantes sin ficha.
7. Mercado Pago sigue cerrado hasta probar con credenciales de prueba.
Alcance de publicación: 3 migraciones, 2 funciones, pantallas de reserva (ficha admin, tarjeta del participante, enlace privado, panel de solicitudes). Extras: sin cambios, inactivos, precios y noche extra del Mini intactos.

## H. Reservas sin vencimiento automático (como octubre) — cierre del 11/12

Decisión de Scarlett: en Full/Mini las reservas no caducan solas, tampoco las activas previas; las cuotas sí vencen y quedan como deuda.

**Cómo funciona.** La caducidad de 48 h no es un proceso programado: al entrar una reserva nueva, se cancelan las pendientes vencidas sin pago acreditado. Al encender el circuito, todas las activas pasan a «sin vencimiento» y las nuevas nacen así; ese barrido no encuentra nada que cancelar. No existe ningún proceso que cancele una reserva por cuota vencida.

**Pruebas (datos de ejemplo, borrador aislado).**
- `python3 tests/trip-native-flow/run.py` sobre datos limpios: 48 correctas, 0 fallidas (incluye las 6 que habían fallado por datos ya usados; ahora la prueba limpia sola antes de empezar, cancelando con motivo, sin borrar).
- `python3 tests/trip-native-flow/no_expiry.py`: 35 correctas. Control del régimen actual (la vencida se cancela al entrar otra reserva); con el circuito encendido: activas previas —incluida una ya pasada de sus 48 h— y nuevas quedan sin vencimiento, siguen activas 30 días después y al entrar otra reserva, conservan su plaza; la cuota vencida queda como deuda íntegra y no cancela; la cancelación manual libera el cupo; las canceladas no se reactivan (ni a mano, ni apagando y encendiendo, ni por reapertura sin autorización individual).
- Pantallas en navegador con el circuito encendido (página pública Full y Mini a 390 px, enlace privado de una reserva previa pendiente, listado y solicitud en administración): ninguna menciona 48 h, caducidad ni fecha de vigencia. Se corrigieron tres textos fijos de la página pública del camp y el aviso de capacidad, que seguían diciendo «48 horas» (con el circuito apagado siguen mostrando el texto actual). 62 pruebas de pantallas correctas.
- Nota: la constancia de condiciones ya aceptadas (v2) conserva su texto original, que sí menciona 48 h; no se modifica.
- Al apagar el circuito (reversa), las impagas vuelven a tener 48 h desde ese momento: apagar no es inocuo para ellas.

**Condiciones v3 — texto final propuesto (sin aplicar, pendiente de aprobación).** Solo reemplaza el párrafo de vigencia; el resto queda igual (seña 30/35/35, cupo, seguro, bajas, reprogramación, identidad):

> La reserva identifica a cada participante y retiene sus plazas, pendiente de seña, sin vencimiento automático: solo se cancela a pedido de la persona o por decisión de Administración, que queda registrada. Al registrarla, con estas condiciones aceptadas y el cupo comprobado, quedan disponibles en el enlace privado de la reserva los medios de pago de Eventos y Viajes. Administración puede verificar en cualquier momento la identidad y la autorización declaradas y la distribución del alojamiento. El efectivo se acredita solo por administración con constancia. No hay cobro automático ni confirmación por informar un pago o adjuntar un comprobante: la reserva queda confirmada cuando Administración acredita el ingreso real de la seña. Las cuotas mantienen sus vencimientos; una cuota vencida queda como saldo adeudado y no cancela la reserva.

`python3 tests/trip-native-flow/terms_v3.py`: 24 correctas. El script `sql/pending/trip_native_flow_config_after_approval.sql` no aplica nada sin marcar la aprobación; con ella cambia solo ese párrafo en Full y Mini, archiva la v2 íntegra, no toca otros viajes, y una segunda ejecución se detiene. Cargado en los viajes de ejemplo del borrador: condiciones y constancias ya aceptadas intactas; una reserva nueva guarda la v3 íntegra y ya no puede aceptar la v2. Recordatorios: 7 y 2 días antes, el día, 3 y 7 después (última cuota suma 14 antes).

**Protección transitoria de las 3 reservas reales pendientes (solo lectura hoy; nada aplicado).**
- Estado real leído el 11/12 00:30 ART: `595487c2` (Full, vence 11/12 16:36), `4d692d21` (Full, sin ficha, vence 11/12 17:34), `4246f916` (Mini, vence 12/12 17:31); las tres pendientes de seña, sin pagos, ya validadas. Las 4 confirmadas con pago acreditado no corren riesgo: el barrido excluye reservas con pago validado.
- Qué pasa al vencer: la persona deja de ver los datos de transferencia y administración no puede registrar el ingreso; la cancelación ocurre recién cuando entra otra reserva al grupo.
- El botón «Validar y habilitar transferencia» de la app publicada prorroga 48 h, pero solo aparece en reservas sin validar: para estas tres no está disponible.
- Mecanismo autorizado ya usado: la prórroga administrativa del 09/12 sobre `4d692d21` (constancia «prórroga administrativa» en el historial de la reserva, con autoridad, motivo, fecha anterior y nueva). Queda preparado lo mismo para las tres en `sql/pending/trip_assisted_extension_20261211.sql`: una sola sentencia, hasta el 31/12/2026 23:59 ART, solo mueve la vigencia y deja constancia; no toca pagos, cuotas ni cupo; excluye canceladas; repetirla no hace nada. Probado sobre copias en el borrador: `python3 tests/trip-native-flow/extension.py`, 6 correctas. Las funciones de reserva, validación y cancelación de la app real son idénticas a las del borrador (misma huella).
- Cómo aplicarlo: con autorización expresa de Scarlett, en el chat principal del proyecto (no en este borrador), pedir «aplicar la prórroga preparada en `sql/pending/trip_assisted_extension_20261211.sql`» **antes de las 16:36 ART del 11/12**; después, leer las tres vigencias y el historial. Si se pasa la hora, sigue sirviendo mientras no haya entrado otra reserva. Fecha finita a propósito: la app publicada todavía no muestra bien una reserva «sin fecha»; al encender el circuito pasan a no vencer.

**GO/NO-GO.** GO para integrar con ambos interruptores apagados (sin cambios para reservas ni cobros actuales). NO-GO para encender hasta: prórroga aplicada, borrador aceptado y publicado, conciliación «antes», condiciones v3 aprobadas y cargadas.
