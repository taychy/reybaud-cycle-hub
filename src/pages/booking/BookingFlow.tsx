import { buildFechaNacimientoISO, toLocalISODate } from "@/lib/turneraDates";
import { useEffect, useMemo, useState } from "react";
import { useTarifasVigentes } from "@/hooks/useTarifasVigentes";
import { useParams, Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { resolveServicioSlug } from "@/lib/turneraSlug";
import {
  isSlotBooked,
  validateFormResponses,
  pickUniqueAlumnoMatch,
  availabilityAppliesOnDate,
  availabilitySlotPassesTiming,
  type FormFieldDef,
} from "@/lib/turneraAvailability";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Calendar } from "@/components/ui/calendar";
import { es } from "date-fns/locale";
import { toast } from "@/hooks/use-toast";
import {
  ArrowLeft, Clock, MapPin, DollarSign, CheckCircle,
  CalendarDays, User, AlertTriangle, Zap,
} from "lucide-react";
import logo from "@/assets/logo.png";

type Servicio = {
  id: string; slug: string; nombre: string; descripcion: string | null;
  duracion_minutos: number; precio: number | null; moneda: string;
  modalidad: string; politica_cancelacion: string | null; tipo_actividad?: string | null;
  pago_modo?: string | null; pago_monto_sena?: number | null;
  anticipacion_horas_minima?: number | null;
  form_fields?: FormFieldDef[] | null;

};

type Disponibilidad = {
  id: string; coach_id: string; dia_semana: number;
  hora_inicio: string; hora_fin: string; sede_id: string | null;
  fecha_excepcional?: string | null;
  omitir_anticipacion_minima?: boolean | null;
};

type Ausencia = {
  coach_id: string; fecha_inicio: string; fecha_fin: string;
  todo_el_dia: boolean; hora_inicio: string | null; hora_fin: string | null;
};

type Ajuste = {
  id: string;
  coach_id: string | null;
  fecha: string;
  tipo: "bloquear" | "reemplazar" | "agregar";
  hora_inicio: string | null;
  hora_fin: string | null;
};

type Coach = { id: string; nombre: string; sede_id: string | null };
type Sede = { id: string; nombre: string; ciudad: string | null };

type Slot = { time: string; coach_id: string; disponibilidad_id: string; sede_id: string | null };
type AlumnoLogged = { id: string; nombre: string; apellido: string; email: string; celular?: string; documento?: string };
type SessionLike = { user?: { id?: string; email?: string } } | null;

type Modo = "sede" | "fecha" | "coach" | "primer";

const MESES = [
  "Enero","Febrero","Marzo","Abril","Mayo","Junio",
  "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre",
];

const calcAge = (y: string, m: string, d: string): number | null => {
  if (!y || !m || !d) return null;
  const yy = Number(y), mm = Number(m), dd = Number(d);
  if (!yy || !mm || !dd) return null;
  const today = new Date();
  let age = today.getFullYear() - yy;
  const beforeBday =
    today.getMonth() + 1 < mm ||
    (today.getMonth() + 1 === mm && today.getDate() < dd);
  if (beforeBday) age--;
  return age;
};

// Nunca reinterpretamos la identidad guardada: nombre y apellido se usan tal
// cual figuran en la ficha del alumno (no se parten, ni se recortan, ni se infieren).
const normalizeAlumnoForBooking = (raw: any, fallbackEmail: string): AlumnoLogged => ({
  id: String(raw?.id || ""),
  nombre: String(raw?.nombre || "").trim(),
  apellido: String(raw?.apellido || "").trim(),
  email: String(raw?.email || fallbackEmail).toLowerCase().trim(),
  celular: raw?.telefono || "",
  documento: raw?.documento || "",
});


const BookingFlow = () => {
  const { slug } = useParams<{ slug: string }>();
  const [servicio, setServicio] = useState<Servicio | null>(null);
  const [disponibilidades, setDisponibilidades] = useState<Disponibilidad[]>([]);
  const [reservasExistentes, setReservasExistentes] = useState<any[]>([]);
  const [ausencias, setAusencias] = useState<Ausencia[]>([]);
  const [ajustes, setAjustes] = useState<Ajuste[]>([]);
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [sedes, setSedes] = useState<Sede[]>([]);

  const [step, setStep] = useState(1);
  const [modo, setModo] = useState<Modo | null>(null);
  const [selectedSede, setSelectedSede] = useState<string | "any" | null>(null);
  const [selectedCoach, setSelectedCoach] = useState<string | "any" | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  // Precio vigente según la fecha del turno (misma regla que aplica el servidor al reservar).
  const tarifaTurno = useTarifasVigentes("servicio_turnera", servicio ? [servicio.id] : [], selectedDate ? toLocalISODate(selectedDate) : null);
  const precioTurno = servicio ? (tarifaTurno[servicio.id] ?? servicio.precio) : null;
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [alumnoLogged, setAlumnoLogged] = useState<AlumnoLogged | null>(null);

  // Identificación de alumno existente sin login
  const [perfilTipo, setPerfilTipo] = useState<"nuevo" | "existente" | null>(null);
  const [lookup, setLookup] = useState({ email: "", documento: "" });
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [alumnoEncontrado, setAlumnoEncontrado] = useState<
    { alumno_id: string; nombre: string; apellido_inicial: string | null } | null
  >(null);

  // Respuestas a los campos configurables del servicio
  const [formResponses, setFormResponses] = useState<Record<string, string>>({});



  const [form, setForm] = useState({
    nombre: "", apellido: "", email: "", celular: "", documento: "",
    fnac_dia: "", fnac_mes: "", fnac_anio: "",
    nota: "", acepto_politica: false, acepto_tutor: false,
  });


  useEffect(() => {
    const load = async () => {
      if (!slug) return;
      const lookupSlug = resolveServicioSlug(slug);
      const { data: serv } = await supabase
        .from("servicios_turnera").select("*")
        .eq("slug", lookupSlug).eq("activo", true).single();
      if (!serv) { setLoading(false); return; }
      setServicio(serv as any);

      const { data: disps } = await supabase
        .from("disponibilidad_coaches").select("*")
        .eq("servicio_id", serv.id).eq("activo", true);
      let list = (disps as any[]) || [];

      // 1) Sedes: sólo las realmente referenciadas por la disponibilidad y activas.
      //    Si un bloque apunta a una sede inexistente/inactiva, el bloque no es
      //    válido y se descarta (no se "rescata" con la sede del perfil del coach).
      const sedeIds = Array.from(new Set(list.map(d => d.sede_id).filter(Boolean)));
      let sedesActivas: any[] = [];
      if (sedeIds.length) {
        const { data: ss } = await supabase
          .from("sedes").select("id, nombre, ciudad")
          .in("id", sedeIds as string[]).eq("activa", true);
        sedesActivas = (ss as any[]) || [];
      }
      setSedes(sedesActivas);
      const sedesOk = new Set(sedesActivas.map(s => s.id));
      list = list.filter(d => !d.sede_id || sedesOk.has(d.sede_id));

      // 2) Coaches: sólo los que quedan con al menos un bloque válido de este servicio.
      const coachIds = Array.from(new Set(list.map(d => d.coach_id)));
      if (coachIds.length) {
        const { data: cs } = await supabase.rpc("get_coaches_public" as any);
        const activos = ((cs as any[]) || []).filter(
          (c) => coachIds.includes(c.id) && c.estado === "activo"
        );
        setCoaches(activos);
        // Re-filtramos disponibilidades para excluir coaches inactivos
        const activosIds = new Set(activos.map(c => c.id));
        list = list.filter(d => activosIds.has(d.coach_id));
      } else {
        setCoaches([]);
      }
      setDisponibilidades(list);


      const today = new Date().toISOString().split("T")[0];
      const future = new Date(); future.setDate(future.getDate() + 60);
      const { data: res } = await supabase.rpc("get_reservas_turnera_ocupadas", {
        p_servicio_id: serv.id,
        p_desde: today,
        p_hasta: future.toISOString().split("T")[0],
      } as any);
      setReservasExistentes((res as any[]) || []);

      // Ausencias de coaches que afecten el rango visible
      if (coachIds.length) {
        const futureStr = future.toISOString().split("T")[0];
        const { data: aus } = await supabase
          .from("ausencias_coaches" as any)
          .select("coach_id, fecha_inicio, fecha_fin, todo_el_dia, hora_inicio, hora_fin")
          .in("coach_id", coachIds)
          .lte("fecha_inicio", futureStr)
          .gte("fecha_fin", today);
        setAusencias(((aus as any) || []) as Ausencia[]);
      }

      // Disponibilidad ajustada (global o por coach) en el rango visible
      {
        const futureStr = future.toISOString().split("T")[0];
        const { data: aj } = await supabase.rpc("get_disponibilidad_ajustada_publica" as any, {
          p_desde: today,
          p_hasta: futureStr,
        });
        setAjustes(((aj as any) || []) as Ajuste[]);
      }

      setLoading(false);
    };
    load();
  }, [slug]);

  // Detectar si hay un alumno logueado y precargar sus datos
  useEffect(() => {
    let cancelled = false;

    const applyAlumno = (raw: any, fallbackEmail: string) => {
      const alu = normalizeAlumnoForBooking(raw, fallbackEmail);
      setAlumnoLogged(alu);
      setForm(f => ({
        ...f,
        nombre: alu.nombre,
        apellido: alu.apellido,
        email: alu.email,
        celular: alu.celular || "",
        documento: alu.documento || "",
      }));
    };

    const detectAlumno = async (session: SessionLike) => {
      const email = session?.user?.email?.toLowerCase().trim();
      const userId = session?.user?.id;
      if (!email) {
        if (!cancelled) {
          setAlumnoLogged(null);
          setAuthChecking(false);
        }
        return;
      }

      try {
        let alu: any = null;

        if (userId) {
          const { data } = await supabase
            .from("alumnos")
            .select("id, nombre, apellido, email, documento, telefono")
            .eq("user_id", userId as string)
            .maybeSingle();
          alu = data;
        }

        if (!alu) {
          const { data } = await supabase
            .from("alumnos")
            .select("id, nombre, apellido, email, documento, telefono")
            .eq("email", email)
            .maybeSingle();
          alu = data;
        }

        if (!alu) {
          const { data } = await supabase
            .rpc("lookup_alumno_by_email", { p_email: email })
            .maybeSingle();
          alu = data;
        }

        if (cancelled) return;
        if (alu?.id) applyAlumno(alu, email);
        else setAlumnoLogged(null);
      } finally {
        if (!cancelled) setAuthChecking(false);
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthChecking(true);
      setTimeout(() => { void detectAlumno(session); }, 0);
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      void detectAlumno(session);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);


  const coachById = useMemo(() => {
    const m = new Map<string, Coach>();
    coaches.forEach(c => m.set(c.id, c));
    return m;
  }, [coaches]);

  const sedeById = useMemo(() => {
    const m = new Map<string, Sede>();
    sedes.forEach(s => m.set(s.id, s));
    return m;
  }, [sedes]);

  // Filtered availability per current selections
  const filteredDisps = useMemo(() => {
    return disponibilidades.filter(d => {
      if (selectedSede && selectedSede !== "any" && d.sede_id !== selectedSede) return false;
      if (selectedCoach && selectedCoach !== "any" && d.coach_id !== selectedCoach) return false;
      return true;
    });
  }, [disponibilidades, selectedSede, selectedCoach]);

  // Devuelve true si el coach está ausente ese día/hora
  const isCoachAusente = (coachId: string, dateStr: string, slotStart: string, slotEnd: string) => {
    return ausencias.some(a => {
      if (a.coach_id !== coachId) return false;
      if (dateStr < a.fecha_inicio || dateStr > a.fecha_fin) return false;
      if (a.todo_el_dia) return true;
      // Ausencia parcial: chequear solapamiento horario
      if (!a.hora_inicio || !a.hora_fin) return true;
      const aIni = a.hora_inicio.slice(0, 5);
      const aFin = a.hora_fin.slice(0, 5);
      return slotStart < aFin && slotEnd > aIni;
    });
  };

  // Ajustes para un coach + fecha (incluye los globales)
  const ajustesFor = (coachId: string, dateStr: string) =>
    ajustes.filter(a => a.fecha === dateStr && (a.coach_id === null || a.coach_id === coachId));

  // Construye los rangos efectivos [iniMin, finMin] de un coach para una fecha
  // a partir de la disponibilidad semanal + ajustes (bloquear/reemplazar/agregar)
  const rangosEfectivos = (coachId: string, sedeId: string | null, baseRanges: Disponibilidad[], dateStr: string): Array<{ ini: number; fin: number; sede_id: string | null; dispId: string; block: Disponibilidad | null }> => {
    const aj = ajustesFor(coachId, dateStr);
    if (aj.some(a => a.tipo === "bloquear")) return [];

    const reemplazos = aj.filter(a => a.tipo === "reemplazar" && a.hora_inicio && a.hora_fin);
    const extras = aj.filter(a => a.tipo === "agregar" && a.hora_inicio && a.hora_fin);

    const toMin = (hhmmss: string) => {
      const [h, m] = hhmmss.split(":").map(Number); return h * 60 + m;
    };

    const baseSinDispId = baseRanges.map(d => ({
      ini: toMin(d.hora_inicio),
      fin: toMin(d.hora_fin),
      sede_id: d.sede_id,
      dispId: d.id,
      block: d,
    }));

    // Si hay reemplazos, esos sustituyen el horario base de ese día
    const principales = reemplazos.length > 0
      ? reemplazos.map(a => ({ ini: toMin(a.hora_inicio!), fin: toMin(a.hora_fin!), sede_id: sedeId, dispId: `ajuste-${a.id}`, block: null }))
      : baseSinDispId;

    const extrasMap = extras.map(a => ({ ini: toMin(a.hora_inicio!), fin: toMin(a.hora_fin!), sede_id: sedeId, dispId: `ajuste-${a.id}`, block: null }));
    return [...principales, ...extrasMap];
  };


  const getAvailableSlots = (date: Date): Slot[] => {
    if (!servicio) return [];
    const dayOfWeek = date.getDay();
    const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const dayDisps = filteredDisps.filter(d => availabilityAppliesOnDate(d, dateStr, dayOfWeek));
    const duration = servicio.duracion_minutos;
    const anticipHoras = Number((servicio as any).anticipacion_horas_minima ?? 24);
    const now = new Date();
    const map = new Map<string, Slot>();

    // Agrupar por coach para aplicar bien los ajustes
    const coachIdsDelDia = Array.from(new Set([
      ...dayDisps.map(d => d.coach_id),
      ...ajustes.filter(a => a.fecha === dateStr && a.tipo !== "bloquear").map(a => a.coach_id).filter(Boolean) as string[],
    ]));

    for (const coachId of coachIdsDelDia) {
      // Respetar filtro de coach seleccionado
      if (selectedCoach && selectedCoach !== "any" && coachId !== selectedCoach) continue;

      const baseCoachRanges = dayDisps.filter(d => d.coach_id === coachId);
      const sedeBase = baseCoachRanges[0]?.sede_id ?? null;
      const ranges = rangosEfectivos(coachId, sedeBase, baseCoachRanges, dateStr);

      for (const r of ranges) {
        let cur = r.ini;
        while (cur + duration <= r.fin) {
          const h = String(Math.floor(cur / 60)).padStart(2, "0");
          const m = String(cur % 60).padStart(2, "0");
          
          const slotStart = `${h}:${m}`;
          const slotEndMin = cur + duration;
          const slotEnd = `${String(Math.floor(slotEndMin / 60)).padStart(2, "0")}:${String(slotEndMin % 60).padStart(2, "0")}`;
          // Bloquea por solapamiento real de intervalos del mismo coach
          // (cualquier servicio), no sólo por hora de inicio idéntica.
          const isBooked = isSlotBooked(reservasExistentes, dateStr, coachId, slotStart, slotEnd);

          const ausente = isCoachAusente(coachId, dateStr, slotStart, slotEnd);
          const [yy, mm2, dd] = dateStr.split("-").map(Number);
          const slotDate = new Date(yy, mm2 - 1, dd, Math.floor(cur / 60), cur % 60, 0);
          const timingOk = availabilitySlotPassesTiming(r.block, slotDate, now, anticipHoras);
          if (!isBooked && !ausente && timingOk) {
            const key = `${coachId}|${r.sede_id ?? "nosede"}|${h}:${m}`;
            if (!map.has(key)) {
              map.set(key, { time: `${h}:${m}`, coach_id: coachId, disponibilidad_id: r.dispId, sede_id: r.sede_id });
            }
          }
          cur += duration;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.time.localeCompare(b.time) ||
      a.coach_id.localeCompare(b.coach_id) ||
      String(a.sede_id ?? "").localeCompare(String(b.sede_id ?? ""))
    );
  };

  // Un día se habilita SÓLO si existe al menos un slot realmente reservable.
  // Misma función que alimenta los horarios visibles: una sola regla, sin duplicar.
  const disabledDay = (date: Date) => {
    if (date < new Date(new Date().setHours(0, 0, 0, 0))) return true;
    return getAvailableSlots(date).length === 0;
  };




  const slots = selectedDate ? getAvailableSlots(selectedDate) : [];

  const edad = calcAge(form.fnac_anio, form.fnac_mes, form.fnac_dia);
  const esMenor = edad !== null && edad < 18;

  const camposServicio: FormFieldDef[] = Array.isArray(servicio?.form_fields)
    ? (servicio!.form_fields as FormFieldDef[])
    : [];

  // Búsqueda server-side segura: exige email + DNI de una misma y única ficha.
  const buscarFicha = async () => {
    setLookupError(null);
    if (!lookup.email.trim() || lookup.documento.replace(/\D/g, "").length < 7) {
      setLookupError("Completá tu email y tu DNI para buscar tu ficha.");
      return;
    }
    setLookupLoading(true);
    const { data, error } = await supabase.rpc("find_alumno_for_turnera" as any, {
      p_email: lookup.email.trim(),
      p_documento: lookup.documento.trim(),
    });
    setLookupLoading(false);
    const match = pickUniqueAlumnoMatch<any>(data as any[]);
    if (error || !match) {
      setAlumnoEncontrado(null);
      setLookupError("No pudimos encontrar una ficha con esos datos. Revisalos o continuá como primera vez.");
      return;
    }
    setAlumnoEncontrado({
      alumno_id: match.alumno_id,
      nombre: match.nombre,
      apellido_inicial: match.apellido_inicial,
    });
    const nombreFull = String(match.nombre || "").trim();
    const partes = nombreFull.split(/\s+/).filter(Boolean);
    setForm(f => ({
      ...f,
      nombre: partes.length > 1 ? partes.slice(0, -1).join(" ") : nombreFull,
      apellido: partes.length > 1 ? partes[partes.length - 1] : (match.apellido_inicial || "—"),
      email: String(match.email || lookup.email).trim(),
      celular: match.celular || f.celular,
      documento: match.documento || lookup.documento,
      fnac_dia: match.fecha_nacimiento ? String(Number(String(match.fecha_nacimiento).split("-")[2])) : f.fnac_dia,
      fnac_mes: match.fecha_nacimiento ? String(Number(String(match.fecha_nacimiento).split("-")[1])) : f.fnac_mes,
      fnac_anio: match.fecha_nacimiento ? String(match.fecha_nacimiento).split("-")[0] : f.fnac_anio,
    }));
  };

  const validForm = () => {
    if (authChecking) return "Esperá un segundo mientras cargamos tus datos.";
    if (!alumnoLogged) {
      if (!perfilTipo) return "Contanos si ya sos alumno o si es tu primera vez.";
      if (perfilTipo === "existente" && !alumnoEncontrado) return "Buscá tu ficha con tu email y DNI, o continuá como primera vez.";
      if (!form.nombre.trim() || !form.apellido.trim() || !form.email.trim()) return "Completá nombre, apellido y email.";
      if (!form.celular.trim()) return "El celular es obligatorio.";
      if (!form.documento.trim() || form.documento.trim().length < 7) return "El DNI es obligatorio (mínimo 7 dígitos).";
      if (perfilTipo === "nuevo") {
        if (!form.fnac_dia || !form.fnac_mes || !form.fnac_anio) return "Completá tu fecha de nacimiento.";
        if (esMenor && !form.acepto_tutor) return "Como menor de edad, confirmá la autorización del tutor.";
      }
    }
    const errCampos = validateFormResponses(camposServicio, formResponses);
    if (errCampos) return errCampos;
    if (servicio?.politica_cancelacion && !form.acepto_politica) return "Debés aceptar la política de cancelación.";
    return null;
  };



  const handleSubmit = async (metodoPago?: "mp" | "transferencia") => {
    if (!servicio || !selectedDate || !selectedSlot) return;
    const err = validForm();
    if (err) { toast({ title: err, variant: "destructive" }); return; }

    setSubmitting(true);
    const dateStr = toLocalISODate(selectedDate);
    const duration = servicio.duracion_minutos;
    const [h, m] = selectedSlot.time.split(":").map(Number);
    const endMin = h * 60 + m + duration;
    const endTime = `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`;

    // Alumnos existentes pueden no tener fecha de nacimiento: enviar null, nunca "-00-00".
    const fechaNac = buildFechaNacimientoISO(form.fnac_anio, form.fnac_mes, form.fnac_dia);
    if (perfilTipo === "nuevo" && !fechaNac) {
      setSubmitting(false);
      toast({ title: "Revisá tu fecha de nacimiento", description: "Ingresá día, mes y año válidos.", variant: "destructive" });
      return;
    }

    // Identidad: sesión activa, o ficha confirmada server-side. Sin lecturas
    // públicas directas sobre alumnos; el trigger de la DB completa el resto.
    const alumnoId: string | null = alumnoLogged?.id || alumnoEncontrado?.alumno_id || null;

    const notaFinal = [
      form.nota?.trim() || "",
      esMenor ? `[Menor de edad: ${edad} años — autorización de tutor confirmada al reservar]` : "",
    ].filter(Boolean).join("\n");

    const reservationId = (crypto as any).randomUUID ? (crypto as any).randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    // Respuestas normalizadas por key estable, sólo campos configurados
    const respuestas: Record<string, string> = {};
    for (const f of camposServicio) {
      const v = (formResponses[f.key] ?? "").toString().trim();
      if (v) respuestas[f.key] = v;
    }

    const { error } = await supabase.rpc("create_turnera_reservation" as any, {
      p_reservation_id: reservationId,
      p_servicio_id: servicio.id,
      p_coach_id: selectedSlot.coach_id,
      p_sede_id: selectedSlot.sede_id || null,
      p_fecha: dateStr,
      p_hora_inicio: `${selectedSlot.time}:00`,
      p_hora_fin: `${endTime}:00`,
      p_nombre: form.nombre,
      p_apellido: form.apellido,
      p_email: form.email,
      p_celular: form.celular || null,
      p_documento: form.documento || null,
      p_fecha_nacimiento: fechaNac,
      p_nota: notaFinal || null,
      p_acepto_politica: form.acepto_politica,
      p_origen_link: window.location.href,
      p_form_responses: respuestas,
      p_alumno_id: alumnoId,
    });

    if (error) {
      const ocupado = /acaba de ocuparse/i.test(error.message || "");
      toast({
        title: ocupado ? "Ese horario acaba de ocuparse. Elegí otro turno." : "Error al reservar",
        description: ocupado
          ? "Actualizamos la disponibilidad para que elijas otro."
          : /invalid input syntax for type date/i.test(error.message || "")
            ? "Hay una fecha con formato inválido. Revisá tus datos e intentá de nuevo."
            : error.message,
        variant: "destructive",
      });
      if (ocupado) {
        // Refrescar disponibilidad y volver a la elección de horario
        const hoy = new Date().toISOString().split("T")[0];
        const fut = new Date(); fut.setDate(fut.getDate() + 60);
        const { data: res } = await supabase.rpc("get_reservas_turnera_ocupadas", {
          p_servicio_id: servicio.id,
          p_desde: hoy,
          p_hasta: fut.toISOString().split("T")[0],
        } as any);
        setReservasExistentes((res as any[]) || []);
        setSelectedSlot(null);
        setStep(3);
      }
      setSubmitting(false);
      return;
    }


    const requierePagoOnline = servicio.pago_modo && servicio.pago_modo !== "ninguno";

    // Movimiento de liquidación siempre (queda como pendiente_revision)
    await supabase.from("movimientos_liquidacion").insert({
      coach_id: selectedSlot.coach_id,
      fecha: dateStr,
      tipo_actividad: servicio.tipo_actividad || "personalizada",
      origen: "turnera_externa",
      nombre_externo: `${form.nombre} ${form.apellido}`,
      alumno_id: alumnoId,
      valor_base: precioTurno || 0,
      total: precioTurno || 0,
      estado_operativo: "reservada",
      estado_economico: "pendiente_revision",
    } as any);

    // Flujo con pago online
    if (requierePagoOnline && reservationId) {
      const metodo = metodoPago || "mp";
      try {
        if (metodo === "transferencia") {
          const { data, error: tErr } = await supabase.functions.invoke("create-turnera-transferencia", {
            body: { reservation_id: reservationId },
          });
          if (tErr || !data?.upload_token) {
            throw new Error(tErr?.message || "No se pudo iniciar el flujo de transferencia");
          }
          window.location.href = `/reservar/${reservationId}/transferencia?token=${data.upload_token}`;
          return;
        }
        // MP (default)
        const { data: mp, error: mpErr } = await supabase.functions.invoke("create-turnera-mp-preference", {
          body: { reservation_id: reservationId },
        });
        if (mpErr || !mp?.init_point) {
          throw new Error(mpErr?.message || "No se pudo iniciar el pago");
        }
        window.location.href = mp.init_point;
        return;
      } catch (e: any) {
        toast({
          title: "No pudimos iniciar el pago",
          description: `${e.message || "Intentá nuevamente."}`,
          variant: "destructive",
        });
        setSubmitting(false);
        return;
      }
    }

    // Sin pago online: email de confirmación directo + aviso al coach
    if (reservationId) {
      supabase.functions.invoke("send-turnera-email", {
        body: { reservation_id: reservationId, tipo: "confirmacion" },
      }).catch(() => { /* silent */ });
      supabase.functions.invoke("send-turnera-email", {
        body: { reservation_id: reservationId, tipo: "coach_aviso" },
      }).catch(() => { /* silent */ });
    }

    setStep(6);
    setSubmitting(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-muted-foreground">Cargando...</p>
      </div>
    );
  }
  if (!servicio) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center space-y-3">
          <img src={logo} alt="Ciclismo Reybaud" className="w-12 h-12 mx-auto" />
          <p className="text-muted-foreground">Servicio no encontrado.</p>
        </div>
      </div>
    );
  }

  // Reset downstream picks when modo changes
  const pickModo = (m: Modo) => {
    setModo(m);
    setSelectedSede(null);
    setSelectedCoach(null);
    setSelectedDate(undefined);
    setSelectedSlot(null);
    setStep(3);
  };

  // "Primer turno disponible": muestra una lista de los próximos turnos y el
  // usuario elige. Vamos a step 3 con modo="primer" y ahí renderizamos la lista.
  const pickPrimerTurno = () => {
    setSelectedSede(null);
    setSelectedCoach(null);
    setSelectedDate(undefined);
    setSelectedSlot(null);
    setModo("primer");
    setStep(3);
  };

  // Escanea los próximos 60 días y devuelve los primeros N turnos con fecha
  const getPrimerosTurnos = (max = 12): Array<{ date: Date; slot: Slot }> => {
    const out: Array<{ date: Date; slot: Slot }> = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = 0; i < 60 && out.length < max; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      if (disabledDay(d)) continue;
      const s = getAvailableSlots(d);
      for (const slot of s) {
        out.push({ date: d, slot });
        if (out.length >= max) break;
      }
    }
    return out;
  };


  // Helpers for sub-step rendering
  const sedesDisponibles = sedes.filter(s => disponibilidades.some(d => d.sede_id === s.id));

  // Un coach se ofrece sólo si tiene al menos un bloque válido para el servicio
  // (y la sede elegida, si ya se eligió una) Y además al menos un turno real
  // reservable en el horizonte público (60 días), ya aplicando ajustes,
  // ausencias, sedes activas, coach activo y anticipación mínima.
  // Nota: se calcula en render (no con useMemo) porque este bloque está
  // después de returns tempranos y un hook acá rompería el orden de hooks.
  const coachesConTurnos = (() => {
    const ids = new Set<string>();
    if (step < 2) return ids;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = 0; i < 60; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      for (const s of getAvailableSlots(d)) ids.add(s.coach_id);
    }
    return ids;
  })();

  const coachesDisponibles = coaches.filter(
    c => filteredDisps.some(d => d.coach_id === c.id) && coachesConTurnos.has(c.id),
  );


  // Sedes reales del coach según su disponibilidad vigente (nunca coach.sede_id)
  const sedesDeCoach = (coachId: string) =>
    Array.from(new Set(
      filteredDisps.filter(d => d.coach_id === coachId).map(d => d.sede_id).filter(Boolean) as string[],
    ))
      .map(id => sedeById.get(id)?.nombre)
      .filter(Boolean) as string[];

  // For modo=coach: only days that selected coach works
  const coachWorkDays = (coachId: string) =>
    new Set(disponibilidades.filter(d => d.coach_id === coachId).map(d => d.dia_semana));

  // Decide what sub-section to render inside step 3 based on modo + selections
  const renderStep3 = () => {
    // Primer turno disponible: lista de próximos turnos
    if (modo === "primer") {
      const opciones = getPrimerosTurnos(12);
      if (opciones.length === 0) {
        return (
          <div className="space-y-3">
            <h2 className="text-lg font-heading font-semibold text-foreground">Próximos turnos</h2>
            <p className="text-sm text-muted-foreground italic">
              No encontramos turnos disponibles en los próximos 60 días. Probá elegir por sede, fecha o coach.
            </p>
            <Button variant="outline" className="w-full" onClick={() => setStep(2)}>
              Volver a elegir modo
            </Button>
          </div>
        );
      }
      return (
        <div className="space-y-3">
          <div>
            <h2 className="text-lg font-heading font-semibold text-foreground">Próximos turnos disponibles</h2>
            <p className="text-sm text-muted-foreground mt-1">Elegí el que más te convenga.</p>
          </div>
          <div className="space-y-2">
            {opciones.map(({ date, slot }) => {
              const c = coachById.get(slot.coach_id);
              const sedeNombre = slot.sede_id ? sedeById.get(slot.sede_id)?.nombre : null;
              const fechaLabel = date.toLocaleDateString("es-AR", {
                weekday: "long", day: "numeric", month: "long",
              });
              return (
                <button
                  key={`${date.toISOString().slice(0, 10)}-${slot.coach_id}-${slot.sede_id ?? "nosede"}-${slot.time}`}
                  onClick={() => {
                    setSelectedDate(date);
                    setSelectedSlot(slot);
                    setStep(4);
                  }}
                  className="w-full text-left rounded-xl border border-border bg-card p-4 hover:border-primary/50 hover:bg-card/80 transition-colors flex items-center gap-3"
                >
                  <div className="flex flex-col items-center justify-center rounded-lg bg-primary/10 text-primary min-w-[56px] py-2">
                    <span className="text-[10px] uppercase tracking-wider opacity-80">
                      {date.toLocaleDateString("es-AR", { month: "short" }).replace(".", "")}
                    </span>
                    <span className="text-xl font-heading font-bold leading-none">{date.getDate()}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground capitalize">{fechaLabel}</p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-mono">{slot.time}</span>
                      {c && <> · {c.nombre}</>}
                      {sedeNombre && <> · {sedeNombre}</>}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      );
    }


    if (modo === "sede" && !selectedSede) {
      return (
        <SectionPick title="Elegí la sede">
          {sedesDisponibles.map(s => (
            <PickCard key={s.id} label={s.nombre} sub={s.ciudad || undefined}
              onClick={() => setSelectedSede(s.id)} />
          ))}
        </SectionPick>
      );
    }
    if (modo === "coach" && !selectedCoach) {
      return (
        <SectionPick title="Elegí el coach">
          {coachesDisponibles.length === 0 && (
            <p className="text-sm text-muted-foreground italic">
              No hay coaches con turnos disponibles para este servicio en los próximos 60 días.
            </p>
          )}
          {coachesDisponibles.map(c => {
            const sedesCoach = sedesDeCoach(c.id);
            return (
              <PickCard key={c.id} label={c.nombre}
                sub={sedesCoach.length ? sedesCoach.join(" · ") : undefined}
                onClick={() => setSelectedCoach(c.id)} />
            );
          })}
        </SectionPick>
      );
    }

    // Date picker (modo fecha empieza acá, o llega tras elegir sede/coach)
    if (!selectedDate) {
      return (
        <div className="space-y-3">
          <h2 className="text-lg font-heading font-semibold text-foreground">Elegí la fecha</h2>
          <Card className="bg-card border-border">
            <CardContent className="p-3 flex justify-center">
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={(d) => { setSelectedDate(d); setSelectedSlot(null); }}
                disabled={disabledDay}
                showOutsideDays={false}

                locale={es}
                weekStartsOn={1}
                className="pointer-events-auto"
                /* Iconos de navegación del calendario: buen contraste sobre fondo oscuro */
                classNames={{
                  nav_button: "inline-flex h-7 w-7 items-center justify-center rounded-md p-0 text-foreground transition-colors hover:bg-primary/15 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:pointer-events-none disabled:text-muted-foreground disabled:opacity-60",
                }}
              />
            </CardContent>
          </Card>
        </div>
      );
    }

    // After date: if modo=fecha and no coach picked, show coach chips (with "cualquiera")
    if (modo === "fecha" && !selectedCoach) {
      const dow = selectedDate.getDay();
      const dispsDelDia = disponibilidades.filter(d => availabilityAppliesOnDate(d, toLocalISODate(selectedDate), dow));
      const coachIdsDelDia = Array.from(new Set(dispsDelDia.map(d => d.coach_id)));
      return (
        <SectionPick title={`Coach para ${selectedDate.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" })}`}>
          <PickCard label="Cualquier coach disponible" sub="Te asignamos el mejor horario" onClick={() => setSelectedCoach("any")} />
          {coachIdsDelDia.map(cid => {
            const c = coachById.get(cid);
            if (!c) return null;
            const sedesCoachDia = Array.from(new Set(
              dispsDelDia.filter(d => d.coach_id === cid).map(d => d.sede_id).filter(Boolean) as string[]
            )).map(sid => sedeById.get(sid)?.nombre).filter(Boolean) as string[];
            const sub = sedesCoachDia.length ? sedesCoachDia.join(" · ") : undefined;
            return (
              <PickCard key={c.id} label={c.nombre} sub={sub} onClick={() => setSelectedCoach(c.id)} />
            );
          })}
        </SectionPick>
      );
    }

    // Slot grid
    return (
      <div className="space-y-3">
        <h2 className="text-lg font-heading font-semibold text-foreground">Elegí el horario</h2>
        <p className="text-sm text-muted-foreground">
          {selectedDate.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" })}
        </p>
        {slots.length === 0 ? (
          <p className="text-sm text-muted-foreground italic">No hay horarios disponibles. Probá otra fecha.</p>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {slots.map((s) => {
              const c = coachById.get(s.coach_id);
              const sedeNombre = s.sede_id ? sedeById.get(s.sede_id)?.nombre : null;
              const selected = selectedSlot?.time === s.time && selectedSlot?.coach_id === s.coach_id && selectedSlot?.sede_id === s.sede_id;
              return (
                <Button
                  key={`${s.coach_id}-${s.sede_id ?? "nosede"}-${s.time}`}
                  variant={selected ? "default" : "outline"}
                  size="sm"
                  className="text-sm font-mono h-auto py-2 flex flex-col gap-0.5"
                  onClick={() => setSelectedSlot(s)}
                >
                  <span>{s.time}</span>
                  {c && <span className="text-[10px] font-sans opacity-75 truncate w-full">{c.nombre}</span>}
                  {!selectedSede && sedeNombre && (
                    <span className="text-[9px] font-sans opacity-60 truncate w-full">{sedeNombre}</span>
                  )}
                </Button>
              );
            })}
          </div>
        )}
        <Button className="w-full" disabled={!selectedSlot} onClick={() => setStep(4)}>
          Continuar
        </Button>
      </div>
    );
  };

  const goBack = () => {
    // Smart back: undo last selection
    if (step === 6) return;
    if (step === 5) { setStep(4); return; }
    if (step === 4) {
      // En modo "primer turno", al volver limpiamos el slot para mostrar la lista otra vez
      if (modo === "primer") {
        setSelectedSlot(null);
        setSelectedDate(undefined);
      }
      setStep(3);
      return;
    }
    if (step === 3) {
      if (modo === "primer") { setStep(2); return; }
      if (selectedSlot) { setSelectedSlot(null); return; }
      if (selectedDate) { setSelectedDate(undefined); return; }
      if (modo === "fecha" && selectedCoach) { setSelectedCoach(null); return; }
      if (modo === "sede" && selectedSede) { setSelectedSede(null); return; }
      if (modo === "coach" && selectedCoach) { setSelectedCoach(null); return; }
      setStep(2); return;
    }
    if (step === 2) { setStep(1); return; }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-3">
          {step > 1 && step < 6 ? (
            <Button variant="ghost" size="icon" onClick={goBack}>
              <ArrowLeft className="w-5 h-5" />
            </Button>
          ) : (
            <Button variant="ghost" size="icon" asChild>
              <Link to="/reservar">
                <ArrowLeft className="w-5 h-5" />
              </Link>
            </Button>
          )}
          <img src={logo} alt="Ciclismo Reybaud" className="w-8 h-8" />
          <h1 className="font-heading font-bold text-foreground text-sm uppercase tracking-wider">
            Reservar turno
          </h1>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
        {step < 6 && (
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map(s => (
              <div key={s} className={`h-1 flex-1 rounded-full ${s <= step ? "bg-primary" : "bg-muted"}`} />
            ))}
          </div>
        )}

        {/* Step 1: Service info */}
        {step === 1 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-heading font-bold text-foreground">{servicio.nombre}</h2>
              {servicio.descripcion && <p className="text-sm text-muted-foreground mt-1">{servicio.descripcion}</p>}
            </div>
            <div className="flex flex-wrap gap-3">
              <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Clock className="w-4 h-4" /> {servicio.duracion_minutos} min
              </div>
              <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <MapPin className="w-4 h-4" /> {servicio.modalidad}
              </div>
              {servicio.precio && (
                <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <DollarSign className="w-4 h-4" /> ${Number(selectedDate && precioTurno ? precioTurno : servicio.precio).toLocaleString("es-AR")} {servicio.moneda}
                  <span className="text-xs">{selectedDate ? "· tarifa de la fecha elegida" : "· tarifa actual; importe definitivo según la fecha elegida"}</span>
                </div>
              )}
            </div>
            {servicio.politica_cancelacion && (
              <Card className="bg-muted/30 border-border">
                <CardContent className="p-3">
                  <p className="text-xs font-medium text-muted-foreground mb-1">Política de cancelación</p>
                  <p className="text-xs text-muted-foreground">{servicio.politica_cancelacion}</p>
                </CardContent>
              </Card>
            )}
            <Button className="w-full" onClick={() => setStep(2)}>Empezar reserva</Button>
            <Button variant="outline" className="w-full" asChild>
              <Link to="/reservar">Ver otros servicios</Link>
            </Button>
          </div>
        )}

        {/* Step 2: Modo */}
        {step === 2 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-heading font-semibold text-foreground">¿Cómo querés elegir tu turno?</h2>
              <p className="text-sm text-muted-foreground mt-1">Empezá por lo que más te importa.</p>
            </div>
            <div className="space-y-2">
              <ModeCard icon={<Zap className="w-5 h-5" />} label="Primer turno disponible"
                desc="Te asignamos el turno más cercano según la disponibilidad."
                onClick={pickPrimerTurno} />
              <ModeCard icon={<MapPin className="w-5 h-5" />} label="Por sede"
                desc="Elijo primero la ubicación, después la fecha y el horario."
                onClick={() => pickModo("sede")} disabled={sedesDisponibles.length === 0} />
              <ModeCard icon={<CalendarDays className="w-5 h-5" />} label="Por fecha"
                desc="Elijo el día que me viene bien, después el coach y el horario."
                onClick={() => pickModo("fecha")} />
              <ModeCard icon={<User className="w-5 h-5" />} label="Por coach"
                desc="Elijo el coach con el que quiero entrenar, después la fecha."
                onClick={() => pickModo("coach")} disabled={coachesDisponibles.length === 0} />
            </div>
          </div>
        )}

        {/* Step 3: filtros encadenados */}
        {step === 3 && renderStep3()}

        {/* Step 4: Datos personales */}
        {step === 4 && (
          <div className="space-y-4">
            <h2 className="text-lg font-heading font-semibold text-foreground">Tus datos</h2>
            <div className="space-y-3">
              {authChecking ? (
                <Card className="border-border bg-card">
                  <CardContent className="p-4 text-sm text-muted-foreground">
                    Cargando tus datos...
                  </CardContent>
                </Card>
              ) : alumnoLogged ? (
                <Card className="border-primary/40 bg-primary/5">
                  <CardContent className="p-4 flex items-start gap-3">
                    <CheckCircle className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                    <div className="space-y-1 text-sm">
                      <p className="font-medium text-foreground">
                        Reservando como {alumnoLogged.nombre} {alumnoLogged.apellido}
                      </p>
                      <p className="text-xs text-muted-foreground">{alumnoLogged.email}</p>
                      <p className="text-xs text-muted-foreground">Usamos los datos de tu cuenta automáticamente.</p>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <>
                  {!perfilTipo && (
                    <div className="space-y-2">
                      <p className="text-sm text-muted-foreground">Para agilizar, contanos quién sos:</p>
                      <PickCard
                        label="Ya soy o fui alumno"
                        sub="Buscamos tu ficha con tu email y DNI"
                        onClick={() => setPerfilTipo("existente")}
                      />
                      <PickCard
                        label="Es mi primera vez"
                        sub="Completás tus datos una sola vez"
                        onClick={() => setPerfilTipo("nuevo")}
                      />
                    </div>
                  )}

                  {perfilTipo === "existente" && !alumnoEncontrado && (
                    <Card className="border-border bg-card">
                      <CardContent className="p-4 space-y-3">
                        <div className="space-y-1">
                          <Label className="text-xs">Email *</Label>
                          <Input
                            type="email"
                            value={lookup.email}
                            onChange={e => setLookup(p => ({ ...p, email: e.target.value }))}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">DNI *</Label>
                          <Input
                            value={lookup.documento}
                            onChange={e => setLookup(p => ({ ...p, documento: e.target.value }))}
                          />
                        </div>
                        {lookupError && <p className="text-xs text-destructive">{lookupError}</p>}
                        <div className="flex gap-2">
                          <Button size="sm" onClick={buscarFicha} disabled={lookupLoading}>
                            {lookupLoading ? "Buscando..." : "Buscar mi ficha"}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => { setPerfilTipo("nuevo"); setLookupError(null); }}>
                            Continuar como primera vez
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  )}

                  {perfilTipo === "existente" && alumnoEncontrado && (
                    <>
                      <Card className="border-primary/40 bg-primary/5">
                        <CardContent className="p-4 flex items-start gap-3">
                          <CheckCircle className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                          <div className="space-y-1 text-sm flex-1">
                            <p className="font-medium text-foreground">
                              Encontramos tu ficha: {alumnoEncontrado.nombre} {alumnoEncontrado.apellido_inicial || ""}
                            </p>
                            <p className="text-xs text-muted-foreground">Usamos tus datos guardados.</p>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs"
                              onClick={() => { setAlumnoEncontrado(null); setPerfilTipo(null); }}
                            >
                              No soy yo
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                      <div className="space-y-1">
                        <Label className="text-xs">Celular *</Label>
                        <Input value={form.celular} onChange={e => setForm({ ...form, celular: e.target.value })} />
                      </div>
                    </>
                  )}

                  {perfilTipo === "nuevo" && (
                    <>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Nombre *</Label>
                      <Input value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Apellido *</Label>
                      <Input value={form.apellido} onChange={e => setForm({ ...form, apellido: e.target.value })} />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Email *</Label>
                    <Input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Celular *</Label>
                      <Input value={form.celular} onChange={e => setForm({ ...form, celular: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">DNI *</Label>
                      <Input value={form.documento} onChange={e => setForm({ ...form, documento: e.target.value })} />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">Fecha de nacimiento * <span className="text-muted-foreground font-normal">(para verificar mayoría de edad)</span></Label>
                    <div className="grid grid-cols-3 gap-2">
                      <select
                        className="h-10 rounded-md border border-input bg-background px-2 text-sm"
                        value={form.fnac_dia}
                        onChange={e => setForm({ ...form, fnac_dia: e.target.value })}
                      >
                        <option value="">Día</option>
                        {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
                          <option key={d} value={String(d)}>{d}</option>
                        ))}
                      </select>
                      <select
                        className="h-10 rounded-md border border-input bg-background px-2 text-sm"
                        value={form.fnac_mes}
                        onChange={e => setForm({ ...form, fnac_mes: e.target.value })}
                      >
                        <option value="">Mes</option>
                        {MESES.map((n, i) => <option key={n} value={String(i + 1)}>{n}</option>)}
                      </select>
                      <select
                        className="h-10 rounded-md border border-input bg-background px-2 text-sm"
                        value={form.fnac_anio}
                        onChange={e => setForm({ ...form, fnac_anio: e.target.value })}
                      >
                        <option value="">Año</option>
                        {Array.from({ length: 90 }, (_, i) => new Date().getFullYear() - 5 - i).map(y => (
                          <option key={y} value={String(y)}>{y}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {esMenor && (
                    <Card className="border-amber-500/40 bg-amber-500/5">
                      <CardContent className="p-3 flex gap-2">
                        <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                        <div className="space-y-2 flex-1">
                          <p className="text-sm font-medium text-foreground">Sos menor de edad ({edad} años)</p>
                          <p className="text-xs text-muted-foreground">
                            Necesitás venir acompañado/a por tu padre, madre o tutor legal, o presentar una autorización firmada al llegar.
                          </p>
                          <div className="flex items-start gap-2 pt-1">
                            <Checkbox
                              checked={form.acepto_tutor}
                              onCheckedChange={c => setForm({ ...form, acepto_tutor: c === true })}
                              className="mt-0.5"
                            />
                            <label className="text-xs text-foreground">
                              Confirmo que vendré con un tutor o llevaré la autorización firmada.
                            </label>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  )}
                    </>
                  )}
                </>
              )}

              {camposServicio.length > 0 && (
                <div className="space-y-3 pt-1">
                  {camposServicio.map(f => (
                    <div key={f.key} className="space-y-1">
                      <Label className="text-xs">{f.label}{f.required ? " *" : ""}</Label>
                      {f.type === "textarea" ? (
                        <Textarea
                          rows={3}
                          value={formResponses[f.key] || ""}
                          onChange={e => setFormResponses(p => ({ ...p, [f.key]: e.target.value }))}
                        />
                      ) : (
                        <Input
                          type={f.type === "number" ? "number" : f.type === "tel" ? "tel" : "text"}
                          value={formResponses[f.key] || ""}
                          onChange={e => setFormResponses(p => ({ ...p, [f.key]: e.target.value }))}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}




              <div className="space-y-1">
                <Label className="text-xs">Nota (opcional)</Label>
                <Textarea value={form.nota} onChange={e => setForm({ ...form, nota: e.target.value })} />
              </div>

              {servicio.politica_cancelacion && (
                <div className="flex items-start gap-2">
                  <Checkbox
                    checked={form.acepto_politica}
                    onCheckedChange={(c) => setForm({ ...form, acepto_politica: c === true })}
                    className="mt-0.5"
                  />
                  <label className="text-xs text-muted-foreground">
                    Acepto la política de cancelación
                  </label>
                </div>
              )}
            </div>
            <Button className="w-full" onClick={() => {
              const err = validForm();
              if (err) { toast({ title: err, variant: "destructive" }); return; }
              setStep(5);
            }}>
              Revisar reserva
            </Button>
          </div>
        )}

        {/* Step 5: Confirmation */}
        {step === 5 && selectedDate && selectedSlot && (
          <div className="space-y-4">
            <h2 className="text-lg font-heading font-semibold text-foreground">Confirmar reserva</h2>
            <Card className="bg-card border-border">
              <CardContent className="p-4 space-y-3">
                <Row label="Servicio" value={servicio.nombre} />
                {selectedSlot.sede_id && (
                  <Row label="Sede" value={sedeById.get(selectedSlot.sede_id)?.nombre || "—"} />
                )}
                <Row label="Coach" value={coachById.get(selectedSlot.coach_id)?.nombre || "—"} />
                <Row label="Fecha" value={selectedDate.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" })} />
                <Row label="Horario" value={selectedSlot.time} mono />
                <Row label="Duración" value={`${servicio.duracion_minutos} min`} />
                {precioTurno && (
                  <Row label="Precio" value={`$${Number(precioTurno).toLocaleString("es-AR")} ${servicio.moneda}`} />
                )}
                <div className="border-t border-border pt-3 space-y-1">
                  <Row label="Nombre" value={`${form.nombre} ${form.apellido}`} />
                  <Row label="Email" value={form.email} />
                  <Row label="Celular" value={form.celular} />
                  <Row label="DNI" value={form.documento} />
                </div>
              </CardContent>
            </Card>
            {(() => {
              const requierePago = !!servicio.pago_modo && servicio.pago_modo !== "ninguno";
              if (!requierePago) {
                return (
                  <Button className="w-full" onClick={() => handleSubmit()} disabled={submitting}>
                    {submitting ? "Reservando..." : "Confirmar reserva"}
                  </Button>
                );
              }
              return (
                <div className="space-y-3">
                  <Card className="bg-primary/5 border-primary/30">
                    <CardContent className="p-3 space-y-1">
                      <p className="text-xs font-medium text-foreground">Tu reserva se confirma con el pago</p>
                      <p className="text-xs text-muted-foreground">
                        Elegí cómo pagar. Si no completás el pago, el turno se libera automáticamente.
                      </p>
                    </CardContent>
                  </Card>
                  <Button
                    className="w-full h-12"
                    onClick={() => handleSubmit("mp")}
                    disabled={submitting}
                  >
                    {submitting ? "Procesando..." : "Pagar con tarjeta o Mercado Pago"}
                  </Button>
                  <p className="text-xs text-muted-foreground -mt-1 text-center">
                    Podés pagar con tarjeta de crédito o débito sin tener cuenta de Mercado Pago.
                  </p>
                  <Button
                    variant="outline"
                    className="w-full h-12"
                    onClick={() => handleSubmit("transferencia")}
                    disabled={submitting}
                  >
                    Transferencia bancaria
                  </Button>
                  <p className="text-xs text-muted-foreground -mt-1 text-center">
                    Tenés 2 horas para transferir y subir el comprobante.
                  </p>
                </div>
              );
            })()}
          </div>
        )}

        {/* Step 6: Success */}
        {step === 6 && (
          <div className="text-center space-y-4 py-8">
            <CheckCircle className="w-16 h-16 text-emerald-400 mx-auto" />
            <h2 className="text-xl font-heading font-bold text-foreground">¡Reserva confirmada!</h2>
            <p className="text-sm text-muted-foreground">
              Tu turno para <strong>{servicio.nombre}</strong> fue reservado exitosamente.
            </p>
            {selectedDate && selectedSlot && (
              <Card className="bg-card border-border inline-block">
                <CardContent className="p-4 text-left space-y-1">
                  <p className="text-sm text-foreground font-medium">
                    {selectedDate.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" })}
                  </p>
                  <p className="text-sm text-muted-foreground font-mono">{selectedSlot.time} hs</p>
                  {coachById.get(selectedSlot.coach_id) && (
                    <p className="text-xs text-muted-foreground">Coach: {coachById.get(selectedSlot.coach_id)!.nombre}</p>
                  )}
                </CardContent>
              </Card>
            )}
            <p className="text-xs text-muted-foreground">
              Guardá esta confirmación. Si necesitás cambiar o cancelar el turno, escribinos.
            </p>
          </div>
        )}
      </main>
    </div>
  );
};

const Row = ({ label, value, mono }: { label: string; value: string; mono?: boolean }) => (
  <div className="flex justify-between text-sm gap-3">
    <span className="text-muted-foreground">{label}</span>
    <span className={`font-medium text-foreground text-right ${mono ? "font-mono" : ""}`}>{value}</span>
  </div>
);

const SectionPick = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="space-y-3">
    <h2 className="text-lg font-heading font-semibold text-foreground">{title}</h2>
    <div className="space-y-2">{children}</div>
  </div>
);

const PickCard = ({ label, sub, onClick }: { label: string; sub?: string; onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full text-left rounded-lg border border-border bg-card hover:bg-accent hover:border-primary/50 transition px-4 py-3"
  >
    <div className="font-medium text-foreground">{label}</div>
    {sub && <div className="text-xs text-muted-foreground mt-0.5">{sub}</div>}
  </button>
);

const ModeCard = ({ icon, label, desc, onClick, disabled }: {
  icon: React.ReactNode; label: string; desc: string; onClick: () => void; disabled?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="w-full text-left rounded-lg border border-border bg-card hover:bg-accent hover:border-primary/50 transition px-4 py-3 flex items-start gap-3 disabled:opacity-40 disabled:cursor-not-allowed"
  >
    <div className="text-primary mt-0.5">{icon}</div>
    <div className="flex-1">
      <div className="font-medium text-foreground">{label}</div>
      <div className="text-xs text-muted-foreground mt-0.5">{desc}</div>
    </div>
  </button>
);

export default BookingFlow;
