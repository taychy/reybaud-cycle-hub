# Cierre mensualidades diciembre 2026 — auditoría y Go/No-Go

## Evidencia ya verificada (solo lectura, 30/11 ~18:00 UTC)
1. Publicación: producción sirve `20261130.1730` (build 17:30:37 UTC) = HEAD `ec653aad`. Los commits e4b64be3, a61f7e18, ab55009a, b844974c, 37fb989b, 52eca772 y 47eb1906 son ancestros de ese HEAD, así que los arreglos ya están publicados. El código servido contiene `expected_amount`, "Mis planes y pagos" y la lógica de tarifas programadas.
2. Tarifas: hay 10 tarifas programadas con vigencia 01/12, para nuevos: Grupal 1x 73.500, Grupal 2x 80.000, Pase Libre 94.000, Pista 1x 123.500, Pista 2x 140.500, Distancia 73.500, Reducido 50% 36.750, Clase 90 75.750, Personalizada 50.500 y Asesoría Team 82.500.
3. Funciones de pago: create-mp-preference, process-card-payment y create-mp-preapproval están desplegadas. Ante un cuerpo vacío responden 400 «Solicitud inválida», que es la validación nueva. No puedo confirmar que la versión desplegada sea la de `expected_amount`, porque no veo la versión desplegada.
4. Suscripciones de diciembre (11): todas tienen precio_base = precio_final y coinciden con la tarifa nueva. Son 1 Grupal 1x a 73.500, 2 Grupal 2x a 80.000 (una pendiente) y 7 Pase Libre a 94.000 (4 pendientes). La de Lourdes (61483a6f) está activa a 68.775 y el pago MP 191105697729 figura approved por 68.775, protegida. No hay becas ni descuentos en estas 11.
5. Continuidad: la tabla y las RPC no existen. El aviso queda inactivo y debe seguir así.

## Pasos pendientes (solo lectura, al aprobar)
1. Prueba de las funciones con un pedido cuyo importe no coincide (`expected_amount` distinto) para una suscripción de prueba sin alumno real. Se espera un rechazo 409/400 sin crear preferencia. Si se acepta, es No-Go.
2. Smoke Playwright con la cuenta de prueba de doble rol, interceptando y bloqueando toda escritura y todo pago:
   - `/planes`: la tarjeta Grupal muestra 73.500 en diciembre, sin planes internos ni de prueba.
   - `/alumno/pagos`: aviso de noviembre impago y CTA de diciembre.
   - Staff: el cambio de plan cotiza el período elegido.
   - Anónimo: redirige al ingreso.
3. Revisar los 4–5 pendientes de diciembre: que cada uno tenga una sola suscripción y ningún pago duplicado.

## Go/No-Go
- GO si: las funciones rechazan un importe que no coincide, el smoke test muestra las cifras de diciembre, Lourdes sigue intacta y no aparece ningún aviso de continuidad.
- NO-GO si: alguna función acepta un importe que no coincide, aparece un plan interno o de prueba a alumnos nuevos, o noviembre se recotiza.
- Fuera de alcance: San Luis, egresos y la migración de continuidad (sigue pendiente por los falsos candidatos). No se republica.
