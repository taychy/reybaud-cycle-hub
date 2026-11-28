/**
 * Training Camp San Luis enero 2027 · borrador de condiciones y arquitectura de reserva.
 * SOLO ADMINISTRACIÓN. Nada de este módulo abre ventas, cobra, ni se publica.
 * San Luis 2026 aporta el circuito operativo; no tenía contrato formal separado.
 */
export const SAN_LUIS_2027_FULL_ID = '408a8eb8-fb62-4a50-ad6d-040bd5716797';
export const SAN_LUIS_2027_MINI_ID = '5380df24-6bbf-4d25-81cd-a1ab2b41bd94';
export const SAN_LUIS_2026_MODEL_ID = '67b4e85d-b00b-4b74-9644-99458d948c65';

export type DraftStatus = 'pendiente_validacion' | 'vigente';
export type Camp = 'full' | 'mini';
export type PhysicalGroup = 'hotel_doble' | 'hotel_individual' | 'cabana_3_plazas';

export interface CampStay { eventId: string; camp: Camp; label: string; checkIn: string; checkOut: string; nights: number; commercialCap: number }
export const SAN_LUIS_2027_STAYS: Record<Camp, CampStay> = {
  full: { eventId: SAN_LUIS_2027_FULL_ID, camp: 'full', label: 'Camp completo', checkIn: '2027-01-18', checkOut: '2027-01-24', nights: 6, commercialCap: 30 },
  mini: { eventId: SAN_LUIS_2027_MINI_ID, camp: 'mini', label: 'Mini Camp', checkIn: '2027-01-21', checkOut: '2027-01-24', nights: 3, commercialCap: 15 },
};

export interface ContractSection { key: string; title: string; body: string; status: 'pendiente_validacion' }

const P = 'pendiente_validacion' as const;
export function buildContractSections(camp: Camp): ContractSection[] {
  const s = SAN_LUIS_2027_STAYS[camp];
  const fechas = camp === 'full' ? 'del lunes 18 al domingo 24 de enero de 2027 (7 días, 6 noches, salida el domingo)' : 'del jueves 21 al domingo 24 de enero de 2027 (4 días, 3 noches, salida el domingo)';
  const extra = camp === 'full' ? ' La noche previa del domingo 17/01 puede solicitarse como opcional: su disponibilidad y precio se confirman aparte y no forman parte del paquete.' : '';
  return [
    { key: 'reserva_pagos', title: '1. Reserva y pagos', status: P, body: `El ${s.label} se realiza ${fechas}. La preinscripción no reserva cupo ni requiere pago. La plaza queda confirmada únicamente después de validar alojamiento, aceptar expresamente la versión final de condiciones y acreditar la seña, con constancia de Ciclismo Reybaud. Plan acordado: seña del 30% del paquete; cuota del 35% con vencimiento 15/12/2026 y cuota del 35% con vencimiento 10/01/2027. Al reservar después de un vencimiento, esas cuotas son exigibles en ese momento. No se cobra mientras no estén validados hotel, precio y condiciones finales.` },
    { key: 'precio_inclusiones', title: '2. Precio e inclusiones del paquete', status: P, body: `Las tarifas son ARS por ciclista; administración confirma el precio individual antes de aceptar y pagar. Cada paquete incluye solo el tipo de alojamiento y la gastronomía indicados: habitación doble o individual con desayuno, almuerzo y cena; cabaña de 3 plazas con desayuno, almuerzo y cena; o cabaña de 3 plazas con desayuno y sin almuerzo ni cena. El desayuno está incluido en todos los paquetes, también en cabañas. Todos incluyen jersey oficial con selección de talle, seguro de accidentes personales, entrenadores y guías, vehículo de apoyo, mecánico para asistencia básica, hidratación y nutrición en ruta, talleres técnicos y tecnología, entrenamientos, conectividad satelital y handys. No incluyen transporte a San Luis, traslado de bicicletas, bebidas adicionales, repuestos ni masajes.${extra}` },
    { key: 'habitaciones', title: '3. Habitaciones y distribución', status: P, body: 'No se ofrecen habitaciones triples de hotel; las únicas plazas de a tres son cabañas. Inventario único compartido confirmado por Los Paraísos: 10 individuales, 10 dobles (20 plazas), 3 cabañas de 3 (9 plazas), total 39; staff excluido. Topes completo 30 y mini 15, sin sumarlos como stock. Las cabañas con y sin comidas comparten las mismas 9 plazas. La asignación requiere validación individual; cambios de categoría o precio requieren consentimiento previo. Las solicitudes de compañero se consideran pero no se garantizan hasta la confirmación final del rooming.' },
    { key: 'cancelaciones', title: '4. Cancelaciones, cambios y transferencia de cupo', status: P, body: 'Condiciones de inscripción y reserva: respetar el arrepentimiento legal cuando corresponda. Las bajas voluntarias se evalúan por gastos reales, razonables, individualizados, documentados e irrecuperables, con detalle previo y posibilidad de reemplazo; si el cupo se revende, evitar recuperar costos dos veces. Por clima severo o imposibilidad ajena a Reybaud, traslado de reserva y pagos sin recargo a la nueva fecha con opción efectiva de rechazarla y pedir reintegro. Si la causa es atribuible a Reybaud o no se presta una alternativa aceptada, reintegro íntegro. No ejecutar automáticamente cambios ni deducciones; respeto de los derechos del consumidor y aprobación administrativa previa.' },
    { key: 'programa_clima', title: '5. Programa y clima', status: P, body: 'Recorridos, horarios y actividades pueden ajustarse por clima, seguridad, estado de caminos, decisiones de autoridades o disponibilidad de proveedores. Ciclismo Reybaud prioriza la seguridad y procura ofrecer una alternativa equivalente.' },
    { key: 'aptitud_equipo', title: '6. Aptitud física y equipo', status: P, body: 'Cada participante declara condiciones de salud adecuadas y presenta apto médico vigente cuando se solicite. Es obligatorio usar casco, contar con una bicicleta en condiciones seguras y respetar las indicaciones del staff y las normas de tránsito.' },
    { key: 'nivel', title: '7. Nivel ciclista', status: P, body: 'El camp incluye salidas de ruta acordes al nivel informado por la organización. Cada persona debe informar lesiones, limitaciones, medicación relevante o cualquier condición que afecte su participación.' },
    { key: 'dietas', title: '8. Alimentación y necesidades especiales', status: P, body: 'Las necesidades alimentarias y alergias deben informarse al reservar y actualizarse por canales oficiales. Se hará lo posible por contemplarlas, sin garantizar ausencia total de contaminación cruzada. En cabaña sin almuerzo ni cena, esas comidas quedan a cargo del participante.' },
    { key: 'seguros', title: '9. Seguro y pertenencias', status: P, body: 'Todos los paquetes incluyen seguro de accidentes personales. Antes del cobro se deben informar aseguradora, vigencia, riesgos cubiertos, límites y exclusiones; no atribuirlo a una empresa no verificada. Cada participante informa contacto de emergencia y cobertura sanitaria habitual. No se excluyen responsabilidades legales de la organización.' },
    { key: 'convivencia', title: '10. Convivencia y conducta', status: P, body: 'Se espera conducta respetuosa con participantes, staff, alojamiento, proveedores y comunidad local. La organización podrá limitar la participación de quien ponga en riesgo la seguridad o el normal desarrollo del camp.' },
    { key: 'imagen', title: '11. Uso de imagen', status: P, body: 'Aceptar la reserva no autoriza el uso promocional de imágenes. El consentimiento comercial se solicita por separado, opcional y revocable para usos futuros.' },
    { key: 'canales', title: '12. Canales oficiales', status: P, body: 'Antes de contratar deben informarse razón social, CUIT, domicilio y canal de atención del prestador, seguro y medios de pago. Condiciones de inscripción y reserva y botones de arrepentimiento y baja accesibles según Ley 24.240 y Disposición 954/2025. Guardar identidad, precio, paquete, servicios y versión íntegra aceptada con fecha/hora. Comunicaciones por canales oficiales.' },
  ];
}

/** Causales: solo la fuerza mayor probada habilita reprogramar por esta vía; un problema del organizador no es fuerza mayor. */
export type RescheduleCause = 'clima_riesgo_seguridad' | 'imposibilidad_sobrevenida' | 'operativo_organizador';
export const RESCHEDULE_CAUSES: Record<RescheduleCause, { label: string; forceMajeure: boolean; note: string }> = {
  clima_riesgo_seguridad: { label: 'Clima adverso con riesgo para la seguridad', forceMajeure: true, note: 'Requiere evidencia (pronóstico/alerta oficial) guardada con el aviso.' },
  imposibilidad_sobrevenida: { label: 'Imposibilidad sobrevenida ajena al organizador', forceMajeure: true, note: 'Requiere evidencia (autoridad, cierre, caso fortuito) guardada con el aviso.' },
  operativo_organizador: { label: 'Problema operativo del organizador', forceMajeure: false, note: 'No es fuerza mayor: reintegro íntegro y revisión legal de cualquier otra consecuencia.' },
};

export const RESCHEDULING_PROCEDURE = [
  'Admin registra causal, evidencia, fecha original y nueva fecha propuesta (borrador, sin ejecutar).',
  'Revisión y aprobación explícita de un admin para la ejecución en lote.',
  'Aviso a cada participante con fecha original, nueva fecha, motivo, opciones y canal de reintegro; se guarda la fecha del aviso.',
  'Cada participante responde: mantener lugar en la nueva fecha o solicitar reintegro. No se impone la fecha sin posibilidad de respuesta.',
  'El traslado mueve la misma reserva con sus pagos (sin pago adicional, sin duplicar reservas ni pagos), conservando historial.',
  'Los reintegros se calculan sin deducciones automáticas y se ejecutan solo con aprobación manual.',
] as const;

export const INTERNAL_PROPOSALS = [
  { key: 'descuento_15_reintegro_post_reprogramacion', status: 'propuesta_interna_bajo_validacion_legal', vigente: false, publicable: false, aplicaAutomaticamente: false,
    text: 'Tope comercial propuesto de 15% de lo efectivamente abonado, únicamente para costos reales, individualizados, documentados e irrecuperables y cuando la ley lo permita; nunca retención por defecto ni tiempo administrativo estimado.',
    legalNote: 'No vigente. Requiere revisión legal (Ley 24.240, arts. 10 bis y 37): podría ser abusiva, en especial si la causa es atribuible al organizador. Nunca aplicar a causales operativas del organizador.' },
] as const;

/** Reintegro por reprogramación: siempre el total acreditado, sin el 15% (propuesta no vigente). */
export function reschedulingRefundAmount(paidCredited: number): number {
  return Math.max(0, Math.round(Number(paidCredited) || 0));
}

export const RESERVATION_FLOW = [
  { key: 'solicitud_pendiente', label: 'Solicitud pendiente (preinscripción)' },
  { key: 'verificacion_alojamiento', label: 'Verificación manual de alojamiento, cupo y fechas superpuestas' },
  { key: 'terminos', label: 'Aceptación individual de condiciones y plan, con versión exacta y fecha/hora' },
  { key: 'sena', label: 'Seña acreditada al evento, nunca a mensualidades' },
  { key: 'reserva_confirmada', label: 'Reserva confirmada' },
  { key: 'cuotas', label: 'Cuotas del saldo' },
  { key: 'rooming', label: 'Rooming' },
] as const;

export const OPENING_BLOCKERS = [
  { key: 'inventario', label: 'Inventario confirmado por el hotel: dobles, individuales y cabañas de 3 plazas' },
  { key: 'simultaneo', label: 'Límite simultáneo de ciclistas 21–24/01 (camp completo + Mini) confirmado por hotel y vehículos' },
  { key: 'sena_cuotas', label: 'Conexión transaccional del plan acordado 30% / 35% al 15/12/2026 / 35% al 10/01/2027 con reserva y aceptación'  },
  { key: 'prestador', label: 'Identificación fiscal, domicilio y contacto del prestador antes de contratar' },
  { key: 'seguro', label: 'Aseguradora, vigencia, riesgos, límites y exclusiones antes del cobro' },
  { key: 'consumidor', label: 'Condiciones de inscripción y reserva y circuitos de arrepentimiento y baja verificados' },
  { key: 'reprogramacion', label: 'Política de reprogramación aprobada, con alternativa efectiva de reintegro' },
  { key: 'cancelacion', label: 'Texto de cancelación y transferencia validado' },
  { key: 'pago_integral', label: 'Recorrido financiero integral: seña, cuotas, saldo y cuenta corriente del evento verificados' },
] as const;

export function packageGroup(nombre: string): PhysicalGroup {
  const n = nombre.toLowerCase();
  if (n.includes('cabaña') || n.includes('cabana')) return 'cabana_3_plazas';
  if (n.includes('individual')) return 'hotel_individual';
  return 'hotel_doble';
}

function nightsOf(checkIn: string, checkOut: string): string[] {
  const [y, m, d] = checkIn.split('-').map(Number); const [y2, m2, d2] = checkOut.split('-').map(Number);
  const out: string[] = []; const end = Date.UTC(y2, m2 - 1, d2);
  for (let t = Date.UTC(y, m - 1, d); t < end; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

export interface Occupant { camp: Camp; group: PhysicalGroup; extraNight17?: boolean }
export interface CapacityInput {
  /** Plazas físicas confirmadas por el hotel por grupo; null = sin confirmar (cierra). */
  inventory: Partial<Record<PhysicalGroup, number | null>>;
  /** Máximo de ciclistas simultáneos confirmado (hotel + vehículos); null = sin confirmar (cierra). */
  simultaneousCap: number | null;
  occupants: Occupant[];
}

/** Plazas que puede confirmar manualmente un admin. Falla cerrado: sin inventario o límite confirmados devuelve 0. */
export function bookableSpots(input: CapacityInput, camp: Camp, group: PhysicalGroup): { spots: number; blockers: string[] } {
  const blockers: string[] = [];
  const inv = input.inventory[group];
  if (inv == null || !Number.isInteger(inv) || inv < 0) blockers.push('inventario');
  if (input.simultaneousCap == null || !Number.isInteger(input.simultaneousCap) || input.simultaneousCap < 0) blockers.push('simultaneo');
  if (blockers.length) return { spots: 0, blockers };
  const stay = SAN_LUIS_2027_STAYS[camp];
  const commercial = stay.commercialCap - input.occupants.filter(o => o.camp === camp).length;
  let spots = commercial;
  for (const night of nightsOf(stay.checkIn, stay.checkOut)) {
    const present = input.occupants.filter(o => nightsOf(SAN_LUIS_2027_STAYS[o.camp].checkIn, SAN_LUIS_2027_STAYS[o.camp].checkOut).includes(night));
    spots = Math.min(spots, (inv ?? 0) - present.filter(o => o.group === group).length, (input.simultaneousCap ?? 0) - present.length);
  }
  return { spots: Math.max(0, spots), blockers };
}
