import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowLeft, Search, Star, ClipboardCheck, Loader2, AlertTriangle, MessageSquarePlus, Check, Eye, Bike, Info, ChevronDown, Shirt } from "lucide-react";
import { toast } from "sonner";
import { calcularEdad } from "@/lib/dates";
import {
  defaultScope,
  isScopeAvailable,
  scopeLabel,
  visiblePrograms,
  type StaffProgram,
  type StaffScope,
} from "@/lib/staffScope";
import { isWhatsappSynced, whatsappSyncLabel } from "@/lib/whatsappGroupSync";


type AlumnoRow = {
  id: string;
  nombre: string;
  apellido: string | null;
  grupo: string | null;
  fecha_nacimiento: string | null;
  es_staff?: boolean | null;
};

type Evaluacion = {
  id?: string;
  alumno_id: string;
  postura: number | null;
  cadencia: number | null;
  manejo: number | null;
  potencia: number | null;
  fisico: number | null;
  constancia: number | null;
  actitud: number | null;
  progreso: number | null;
  postura_nota: string | null;
  cadencia_nota: string | null;
  manejo_nota: string | null;
  potencia_nota: string | null;
  fisico_nota: string | null;
  constancia_nota: string | null;
  actitud_nota: string | null;
  progreso_nota: string | null;
  promedio_tecnico: number | null;
  promedio_rendimiento: number | null;
  updated_at?: string;
};

const TECH_DIMS = [
  { key: "postura", label: "Postura sobre la bici" },
  { key: "cadencia", label: "Cadencia / pedaleo" },
  { key: "manejo", label: "Manejo y trazada" },
  { key: "potencia", label: "Potencia / fuerza" },
] as const;

const RENDI_DIMS = [
  { key: "fisico", label: "Estado físico general" },
  { key: "constancia", label: "Constancia / asistencia" },
  { key: "actitud", label: "Actitud y compromiso" },
  { key: "progreso", label: "Progreso vs. último chequeo" },
] as const;

const emptyEval = (alumno_id: string): Evaluacion => ({
  alumno_id,
  postura: null, cadencia: null, manejo: null, potencia: null,
  fisico: null, constancia: null, actitud: null, progreso: null,
  postura_nota: null, cadencia_nota: null, manejo_nota: null, potencia_nota: null,
  fisico_nota: null, constancia_nota: null, actitud_nota: null, progreso_nota: null,
  promedio_tecnico: null, promedio_rendimiento: null,
});

const levelColor = (n: number | null | undefined) => {
  if (!n) return "bg-muted text-muted-foreground";
  if (n <= 1.5) return "bg-red-500/20 text-red-400 border-red-500/30";
  if (n <= 2.5) return "bg-orange-500/20 text-orange-400 border-orange-500/30";
  if (n <= 3.5) return "bg-yellow-500/20 text-yellow-400 border-yellow-500/30";
  if (n <= 4.5) return "bg-lime-500/20 text-lime-400 border-lime-500/30";
  return "bg-emerald-500/20 text-emerald-400 border-emerald-500/30";
};

function StarPicker({ value, onChange }: { value: number | null; onChange: (n: number | null) => void }) {
  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map(n => {
        const filled = (value ?? 0) >= n;
        return (
          <button
            type="button"
            key={n}
            onClick={() => onChange(value === n ? null : n)}
            className="p-1 rounded hover:bg-secondary transition"
            aria-label={`${n} estrellas`}
          >
            <Star className={`w-5 h-5 ${filled ? "fill-primary text-primary" : "text-muted-foreground"}`} />
          </button>
        );
      })}
      {value != null && (
        <span className="ml-2 text-xs text-muted-foreground">{value}/5</span>
      )}
    </div>
  );
}

type Nota = {
  id: string;
  nota: string;
  autor_nombre: string | null;
  snapshot_scores: any;
  created_at: string;
  feedback_id: string | null;
};

type CoachOpt = { id: string; nombre: string };

const BIKE_DIMS = [
  { key: "limpieza_general", label: "Limpieza general", help: "Cuadro, ruedas y componentes." },
  { key: "limpieza_transmision", label: "Limpieza de la transmisión", help: "Suciedad en cadena, platos, piñones y roldanas; independiente de la lubricación." },
  { key: "lubricacion_cadena", label: "Lubricación de la cadena", help: "Cadena seca, exceso de lubricante o aplicación adecuada." },
  { key: "cubiertas", label: "Cubiertas", help: "Presión adecuada, desgaste y cortes visibles." },
  { key: "frenos", label: "Frenos", help: "Funcionamiento y desgaste visible." },
  { key: "cambios", label: "Cambios", help: "Precisión y funcionamiento." },
  { key: "calas_pedales", label: "Calas y pedales", help: "Desgaste, fijación, tornillos y funcionamiento del anclaje y desanclaje. No aplica si no usa pedales automáticos." },
  { key: "estado_estructural", label: "Estado estructural", help: "Daños visibles, ruidos anormales y holguras." },
  { key: "autonomia", label: "Autonomía en mantenimiento", help: "Conocimientos y hábitos de cuidado y controles básicos." },
] as const;
type BikeKey = typeof BIKE_DIMS[number]["key"];
type BikeStatus = "correcto" | "mejorar" | "atencion" | "no_evaluado" | "no_aplica";
type BikeSnapshot = Partial<Record<BikeKey, { estado: BikeStatus; pendiente: boolean }>>;
const BIKE_TYPES = ["Ruta", "Gravel", "MTB", "Pista"] as const;
type BikeIdentity = { tipo: typeof BIKE_TYPES[number] | ""; marca: string; modelo: string };
const emptyBikeIdentity = (): BikeIdentity => ({ tipo: "", marca: "", modelo: "" });
type GearDraft = {
  cascoMarca: string; cascoModelo: string; cascoVigencia: "" | "vigente" | "vencido" | "sin_verificar";
  cascoDesgaste: number | null; cascoNota: string;
  lentes: "" | "si" | "no"; lentesNota: string;
  indumentaria: "" | "si" | "parcial" | "no"; indumentariaNota: string;
};
const emptyGear = (): GearDraft => ({
  cascoMarca: "", cascoModelo: "", cascoVigencia: "", cascoDesgaste: null, cascoNota: "",
  lentes: "", lentesNota: "", indumentaria: "", indumentariaNota: "",
});
const answerLabel = { si: "Sí", no: "No", parcial: "Parcialmente", vigente: "Vigente", vencido: "Vencido", sin_verificar: "Sin verificar" } as const;

function CheckOptions<T extends string>({ label, value, options, disabled, onChange }: {
  label: string; value: T | ""; options: readonly { value: T; label: string }[];
  disabled?: boolean; onChange: (value: T | "") => void;
}) {
  return <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
    {options.map(o => <button key={o.value} type="button" aria-pressed={value === o.value} disabled={disabled}
      onClick={() => onChange(value === o.value ? "" : o.value)}
      className={"rounded-md border px-3 py-1.5 text-xs min-h-8 " + (value === o.value ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-secondary")}>
      {o.label}
    </button>)}
  </div>;
}

const BIKE_STATES: { value: BikeStatus; label: string; active: string }[] = [
  { value: "correcto", label: "Correcto", active: "border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  { value: "mejorar", label: "A mejorar", active: "border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  { value: "atencion", label: "Requiere atención", active: "border-red-500 bg-red-500/10 text-red-600 dark:text-red-400" },
  { value: "no_evaluado", label: "No evaluado", active: "border-muted-foreground/50 bg-muted text-muted-foreground" },
  { value: "no_aplica", label: "No aplica", active: "border-muted-foreground/50 bg-muted text-muted-foreground" },
];
const bikeLabel = (s: BikeStatus) => BIKE_STATES.find(x => x.value === s)?.label ?? s;


export default function CoachChequeoAlumnos({ adminMode = false }: { adminMode?: boolean }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [coachId, setCoachId] = useState<string | null>(null);
  const [coachNombre, setCoachNombre] = useState<string>("");
  const [grupos, setGrupos] = useState<string[]>([]);
  const [programas, setProgramas] = useState<StaffProgram[]>([]);
  const [scope, setScope] = useState<StaffScope | null>(null);
  const [alumnos, setAlumnos] = useState<AlumnoRow[]>([]);
  const [evalsMap, setEvalsMap] = useState<Record<string, Evaluacion>>({});
  /** alumno_id → grupo de WhatsApp ya confirmado (null = nunca sincronizado). */
  const [waSync, setWaSync] = useState<Record<string, string | null>>({});

  const [search, setSearch] = useState("");

  // Panel state
  const [openAlumno, setOpenAlumno] = useState<AlumnoRow | null>(null);
  const [form, setForm] = useState<Evaluacion | null>(null);
  const [notaNueva, setNotaNueva] = useState("");
  const [notaEnviarFeedback, setNotaEnviarFeedback] = useState(false);
  const [notaCoachSec, setNotaCoachSec] = useState<string>("");
  const [notas, setNotas] = useState<Nota[]>([]);
  const [showAlertList, setShowAlertList] = useState(false);
  const [otherCoaches, setOtherCoaches] = useState<CoachOpt[]>([]);
  const [convertingNotaId, setConvertingNotaId] = useState<string | null>(null);
  const [convertCoachSec, setConvertCoachSec] = useState<Record<string, string>>({});
  const [previewOpen, setPreviewOpen] = useState(false);
  const [techOpen, setTechOpen] = useState(false);
  const [bikeOpen, setBikeOpen] = useState(false);
  const [gearOpen, setGearOpen] = useState(false);
  const [gearDraft, setGearDraft] = useState<GearDraft>(emptyGear);
  const [gearLastAt, setGearLastAt] = useState<string | null>(null);
  const [gearPrev, setGearPrev] = useState<Partial<GearDraft>>({});
  const [helmetPrevPending, setHelmetPrevPending] = useState({ vigencia: false, desgaste: false });
  const [gearLoading, setGearLoading] = useState(false);
  const [gearError, setGearError] = useState(false);
  const [bikeIdentity, setBikeIdentity] = useState<BikeIdentity>(emptyBikeIdentity);
  const [bikeIdentityPrev, setBikeIdentityPrev] = useState<BikeIdentity>(emptyBikeIdentity);
  const [techConfirmed, setTechConfirmed] = useState(false);
  const [bikePrev, setBikePrev] = useState<BikeSnapshot>({});
  const [bikeDraft, setBikeDraft] = useState<Partial<Record<BikeKey, BikeStatus>>>({});
  const [bikeFollow, setBikeFollow] = useState<Partial<Record<BikeKey, boolean>>>({});
  const [bikeObs, setBikeObs] = useState("");
  const [bikeLoading, setBikeLoading] = useState(false);
  const [bikeError, setBikeError] = useState(false);
  const [bikeLastAt, setBikeLastAt] = useState<string | null>(null);
  const panelRequest = useRef(0);

  const techDims = [...TECH_DIMS, ...RENDI_DIMS];
  const techBase = form ? (evalsMap[form.alumno_id] ?? emptyEval(form.alumno_id)) : null;
  const changedTechDims = form && techBase ? techDims.filter(d =>
    form[d.key] !== techBase[d.key] ||
    (form[`${d.key}_nota`] ?? "") !== (techBase[`${d.key}_nota`] ?? "")
  ) : [];
  const techHasValues = !!form && techDims.some(d => form[d.key] != null || !!form[`${d.key}_nota`]?.trim());
  const techChanged = changedTechDims.length > 0 || (techConfirmed && techHasValues);
  const cleanBikeIdentity = { tipo: bikeIdentity.tipo, marca: bikeIdentity.marca.trim(), modelo: bikeIdentity.modelo.trim() };
  const bikeIdentityChanged = Object.keys(cleanBikeIdentity).some(k => cleanBikeIdentity[k as keyof BikeIdentity] !== bikeIdentityPrev[k as keyof BikeIdentity]);
  const bikeChanged = Object.values(bikeDraft).some(v => v !== "no_evaluado") || !!bikeObs.trim() || bikeIdentityChanged;
  const gear = { ...gearDraft, cascoMarca: gearDraft.cascoMarca.trim(), cascoModelo: gearDraft.cascoModelo.trim(),
    cascoNota: gearDraft.cascoNota.trim(), lentesNota: gearDraft.lentesNota.trim(), indumentariaNota: gearDraft.indumentariaNota.trim() };
  const gearChanged = Object.values(gear).some(v => v !== "" && v !== null);
  // Conservar la última información conocida sin presentar datos anteriores como evaluados hoy.
  const gearNext: Partial<GearDraft> = { ...gearPrev };
  for (const key of Object.keys(gear) as (keyof GearDraft)[]) {
    const value = gear[key];
    if (value !== "" && value !== null) Object.assign(gearNext, { [key]: value });
  }
  const helmetAlert = gear.cascoVigencia === "vencido" || gear.cascoDesgaste === 1;
  const helmetPending = {
    vigencia: gear.cascoVigencia === "vencido" || (helmetPrevPending.vigencia && gear.cascoVigencia !== "vigente"),
    desgaste: gear.cascoDesgaste === 1 || (helmetPrevPending.desgaste && !(gear.cascoDesgaste != null && gear.cascoDesgaste >= 4)),
  };
  const gearLines = [
    gear.cascoMarca && "Marca del casco: " + gear.cascoMarca,
    gear.cascoModelo && "Modelo del casco: " + gear.cascoModelo,
    gear.cascoVigencia && "Vigencia del casco: " + answerLabel[gear.cascoVigencia],
    gear.cascoDesgaste != null && "Estado y desgaste del casco: " + gear.cascoDesgaste + "/5",
    gear.cascoNota && "Casco: " + gear.cascoNota,
    helmetAlert && "Casco: requiere reemplazo antes de continuar pedaleando.",
    gear.lentes && "Utiliza lentes: " + answerLabel[gear.lentes],
    gear.lentesNota && "Lentes: " + gear.lentesNota,
    gear.indumentaria && "Utiliza indumentaria de la Escuela: " + answerLabel[gear.indumentaria],
    gear.indumentariaNota && "Indumentaria: " + gear.indumentariaNota,
  ].filter(Boolean);
  const gearText = gearChanged ? ["Indumentaria y equipamiento", ...gearLines].join("\n") : "";
  const bikeNeedsObs = BIKE_DIMS.some(d => bikeDraft[d.key] === "atencion" ||
    (bikeDraft[d.key] === "no_aplica" && bikePrev[d.key]?.pendiente));
  const bikeNext: BikeSnapshot = { ...bikePrev };
  const bikeLines: string[] = [];
  for (const d of BIKE_DIMS) {
    const estado = bikeDraft[d.key];
    if (!estado || estado === "no_evaluado") continue;
    const pendiente = estado === "atencion" ||
      (estado === "mejorar" && (!!bikePrev[d.key]?.pendiente || !!bikeFollow[d.key]));
    bikeNext[d.key] = { estado, pendiente };
    const cerrado = !!bikePrev[d.key]?.pendiente && !pendiente;
    bikeLines.push(d.label + ": " + bikeLabel(estado) +
      (pendiente ? " (seguimiento pendiente)" : cerrado ? " (seguimiento resuelto)" : ""));
  }
  const bikeIdentification = [cleanBikeIdentity.tipo, cleanBikeIdentity.marca, cleanBikeIdentity.modelo].filter(Boolean).join(" · ");
  const bikeText = bikeChanged ? ["Estado y mantenimiento de la bicicleta", bikeIdentification && "Bicicleta: " + bikeIdentification,
    bikeIdentityChanged && !bikeIdentification && "Identificación de la bicicleta: sin datos", ...bikeLines,
    bikeObs.trim() ? "Observaciones: " + bikeObs.trim() : ""].filter(Boolean).join("\n") : "";
  const techLines = form && techChanged ? (techConfirmed ? techDims : changedTechDims).flatMap(d => {
    const score = form[d.key];
    const note = form[`${d.key}_nota`]?.trim();
    if (score == null && !note) return changedTechDims.some(x => x.key === d.key) ? [d.label + ": Sin evaluación"] : [];
    return [d.label + (score != null ? ": " + score + "/5" : "") + (note ? " · " + note : "")];
  }) : [];
  const techText = techChanged ? ["Nivel técnico y rendimiento", ...techLines].join("\n") : "";
  const combinedNote = [notaNueva.trim(), techText, bikeText, gearText].filter(Boolean).join("\n\n");
  const checkCount = Number(techChanged) + Number(bikeChanged) + Number(gearChanged);
  const saveLabel = checkCount > 1 ? "Guardar " + checkCount + " chequeos" :
    techChanged ? "Guardar chequeo técnico" : bikeChanged ? "Guardar chequeo de bicicleta" :
    gearChanged ? "Guardar chequeo de indumentaria" : "Guardar nota";
  const canSave = !!combinedNote && (!bikeChanged || (!bikeLoading && !bikeError && (!bikeNeedsObs || !!bikeObs.trim()))) &&
    (!gearChanged || (!gearLoading && !gearError));

  const bikePendingCount = Object.values(bikeNext).filter(v => v?.pendiente).length;


  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      let gruposDisponibles: string[] = [];

      if (adminMode) {
        // admin: todos los grupos existentes en alumnos
        const { data: gs } = await supabase
          .from("alumnos")
          .select("grupo")
          .not("grupo", "is", null);
        gruposDisponibles = Array.from(new Set((gs || []).map((r: any) => r.grupo).filter(Boolean))).sort();
      } else {
        const { data: coach } = await supabase
          .from("coaches")
          .select("id, nombre, grupos")
          .eq("user_id", session.user.id)
          .single();
        if (coach) {
          setCoachId((coach as any).id);
          setCoachNombre((coach as any).nombre || "");
          gruposDisponibles = ((coach as any).grupos || []) as string[];
        }
      }

      setGrupos(gruposDisponibles);

      // Programas cerrados/comerciales activos con alumnos activos (RPC segura)
      const { data: progs } = await (supabase as any).rpc("get_staff_programs");
      const progList = visiblePrograms(
        ((progs || []) as any[]).map((p) => ({
          plan_id: p.plan_id,
          nombre: p.nombre,
          alumnos_activos: Number(p.alumnos_activos) || 0,
        })),
      );
      setProgramas(progList);

      setScope((prev) =>
        isScopeAvailable(prev, gruposDisponibles, progList)
          ? prev
          : defaultScope(gruposDisponibles, progList),
      );

      // Otros coaches para asignar co-feedback al convertir
      const { data: cs } = await supabase.from("coaches").select("id, nombre").order("nombre");
      setOtherCoaches(((cs || []) as any[]).map(c => ({ id: c.id, nombre: c.nombre })));

      setLoading(false);
    })();
  }, [adminMode]);

  useEffect(() => {
    if (!scope) return;
    (async () => {
      let list: AlumnoRow[] = [];

      if (scope.tipo === "grupo") {
        const { data: al } = await supabase
          .from("alumnos")
          .select("id, nombre, apellido, grupo, fecha_nacimiento, es_staff")
          .eq("grupo", scope.value as any)
          .eq("estado", "activo")
          .or("es_staff.is.null,es_staff.eq.false")
          .order("nombre");
        list = (al || []) as AlumnoRow[];
      } else {
        // Programa: la lista sale de suscripciones ACTIVAS del plan (RPC segura).
        const { data: al, error } = await (supabase as any).rpc("get_staff_program_students", {
          _plan_id: scope.value,
        });
        if (error) toast.error("No se pudieron cargar los alumnos del programa");
        list = ((al || []) as any[]) as AlumnoRow[];
      }

      setAlumnos(list);

      if (list.length > 0) {
        const ids = list.map(a => a.id);
        const { data: evs } = await supabase
          .from("alumno_evaluaciones_coach")
          .select("*")
          .in("alumno_id", ids);
        const m: Record<string, Evaluacion> = {};
        (evs || []).forEach((e: any) => { m[e.alumno_id] = e; });
        setEvalsMap(m);

        // Estado de sincronización de grupos de WhatsApp (sólo lectura)
        const { data: wa } = await (supabase as any)
          .from("alumnos")
          .select("id, whatsapp_grupo_confirmado")
          .in("id", ids);
        const w: Record<string, string | null> = {};
        ((wa || []) as any[]).forEach(r => { w[r.id] = r.whatsapp_grupo_confirmado ?? null; });
        setWaSync(w);
      } else {
        setEvalsMap({});
        setWaSync({});
      }

    })();
  }, [scope]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const base = q
      ? alumnos.filter(a => `${a.nombre} ${a.apellido ?? ""}`.toLowerCase().includes(q))
      : alumnos;
    // no chequeados primero, luego chequeados por fecha desc
    return [...base].sort((a, b) => {
      const ea = evalsMap[a.id]?.updated_at;
      const eb = evalsMap[b.id]?.updated_at;
      if (!ea && eb) return -1;
      if (ea && !eb) return 1;
      if (!ea && !eb) return a.nombre.localeCompare(b.nombre);
      return new Date(eb!).getTime() - new Date(ea!).getTime();
    });
  }, [alumnos, search, evalsMap]);

  const totalContables = alumnos.length;
  const chequeados = alumnos.filter(a => !!evalsMap[a.id]?.updated_at).length;
  const pendientes = totalContables - chequeados;
  const pctHecho = totalContables > 0 ? Math.round((chequeados / totalContables) * 100) : 0;

  // Alumnos "a abordar": alguna dimensión evaluada < 3 estrellas
  const DIM_KEYS = ["postura","cadencia","manejo","potencia","fisico","constancia","actitud","progreso"] as const;
  const alumnosAbordar = useMemo(() => {
    return alumnos.filter(a => {
      const ev = evalsMap[a.id];
      if (!ev) return false;
      return DIM_KEYS.some(k => {
        const v = (ev as any)[k];
        return typeof v === "number" && v > 0 && v < 3;
      });
    }).map(a => {
      const ev = evalsMap[a.id]!;
      const lows = DIM_KEYS.filter(k => {
        const v = (ev as any)[k];
        return typeof v === "number" && v > 0 && v < 3;
      });
      return { alumno: a, lowDims: lows, ev };
    });
  }, [alumnos, evalsMap]);

  const handleConvertirNota = async (nota: Nota) => {
    if (!openAlumno) return;
    setConvertingNotaId(nota.id);
    try {
      const coachSec = convertCoachSec[nota.id] || null;
      const { data: fb, error } = await supabase.from("feedback_coach").insert({
        alumno_id: openAlumno.id,
        coach_id: coachId,
        coach_id_secundario: coachSec,
        comentario: nota.nota,
        tipo: "general",
        fecha: (nota.created_at || new Date().toISOString()).split("T")[0],
        origen: "chequeo",
        origen_nota_id: nota.id,
      } as any).select("id").single();
      if (error || !fb) throw error || new Error("insert feedback failed");

      await supabase
        .from("alumno_evaluaciones_coach_notas")
        .update({ feedback_id: (fb as any).id } as any)
        .eq("id", nota.id);

      supabase.functions.invoke("notify-coach-feedback", { body: { feedback_id: (fb as any).id } }).catch(() => {});

      setNotas(prev => prev.map(n => n.id === nota.id ? { ...n, feedback_id: (fb as any).id } : n));
      toast.success("Convertido en feedback y enviado al alumno");
    } catch (e: any) {
      toast.error(e.message || "No se pudo convertir");
    } finally {
      setConvertingNotaId(null);
    }
  };

  const openPanel = async (a: AlumnoRow) => {
    setOpenAlumno(a);
    setForm(evalsMap[a.id] ? { ...evalsMap[a.id] } : emptyEval(a.id));
    setNotaNueva("");
    setNotaEnviarFeedback(false);
    setNotaCoachSec("");
    setPreviewOpen(false);
    setTechOpen(false);
    setBikeOpen(false);
    setGearOpen(false);
    setGearDraft(emptyGear());
    setGearPrev({});
    setHelmetPrevPending({ vigencia: false, desgaste: false });
    setGearLastAt(null);
    setGearError(false);
    setGearLoading(true);
    setBikeIdentity(emptyBikeIdentity());
    setBikeIdentityPrev(emptyBikeIdentity());
    setTechConfirmed(false);
    setNotas([]);
    setBikePrev({});
    setBikeDraft({});
    setBikeFollow({});
    setBikeObs("");
    setBikeError(false);
    setBikeLastAt(null);
    setBikeLoading(true);
    const request = ++panelRequest.current;
    const [history, lastBike, lastGear] = await Promise.all([
      supabase.from("alumno_evaluaciones_coach_notas").select("*")
        .eq("alumno_id", a.id).order("created_at", { ascending: false }).limit(20),
      supabase.from("alumno_evaluaciones_coach_notas").select("snapshot_scores, created_at")
        .eq("alumno_id", a.id).contains("snapshot_scores", { bicicleta_version: 1 })
        .order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("alumno_evaluaciones_coach_notas").select("snapshot_scores, created_at")
        .eq("alumno_id", a.id).contains("snapshot_scores", { equipamiento_version: 1 })
        .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (request !== panelRequest.current) return;
    setNotas((history.data || []) as Nota[]);
    if (lastBike.error) {
      setBikeError(true);
      toast.error("No se pudo cargar el último chequeo de bicicleta");
    } else {
      const snapshot = (lastBike.data?.snapshot_scores as any)?.bicicleta;
      if (snapshot && typeof snapshot === "object") setBikePrev(snapshot as BikeSnapshot);
      setBikeLastAt(lastBike.data?.created_at ?? null);
      const raw = (lastBike.data?.snapshot_scores as any)?.bicicleta_identificacion;
      const identity: BikeIdentity = {
        tipo: BIKE_TYPES.includes(raw?.tipo) ? raw.tipo : "",
        marca: typeof raw?.marca === "string" ? raw.marca : "",
        modelo: typeof raw?.modelo === "string" ? raw.modelo : "",
      };
      setBikeIdentity(identity);
      setBikeIdentityPrev(identity);
    }
    setBikeLoading(false);
    if (lastGear.error) {
      setGearError(true);
      toast.error("No se pudo cargar el último chequeo de indumentaria");
    } else {
      const previous = (lastGear.data?.snapshot_scores as any)?.equipamiento;
      if (previous && typeof previous === "object") setGearPrev(previous);
      const pending = (lastGear.data?.snapshot_scores as any)?.casco_pendiente;
      setHelmetPrevPending({ vigencia: pending?.vigencia === true || previous?.cascoVigencia === "vencido", desgaste: pending?.desgaste === true || previous?.cascoDesgaste === 1 });
      setGearLastAt(lastGear.data?.created_at ?? null);
    }
    setGearLoading(false);
  };

  const setField = (k: keyof Evaluacion, v: any) => {
    setForm(prev => prev ? { ...prev, [k]: v } : prev);
  };

  const handleSave = async () => {
    if (!form || !openAlumno || !canSave || saving) return;
    setSaving(true);
    try {
      let savedTech: Evaluacion | null = null;
      if (techChanged) {
      const payload: any = {
        alumno_id: form.alumno_id,
        coach_id_ultimo: coachId,
        postura: form.postura, cadencia: form.cadencia, manejo: form.manejo, potencia: form.potencia,
        fisico: form.fisico, constancia: form.constancia, actitud: form.actitud, progreso: form.progreso,
        postura_nota: form.postura_nota || null,
        cadencia_nota: form.cadencia_nota || null,
        manejo_nota: form.manejo_nota || null,
        potencia_nota: form.potencia_nota || null,
        fisico_nota: form.fisico_nota || null,
        constancia_nota: form.constancia_nota || null,
        actitud_nota: form.actitud_nota || null,
        progreso_nota: form.progreso_nota || null,
      };

      const { data: upserted, error } = await supabase
        .from("alumno_evaluaciones_coach")
        .upsert(payload, { onConflict: "alumno_id" })
        .select("*")
        .single();
      if (error) throw error;
      savedTech = upserted as Evaluacion;
      }

      // Timeline nota
      if (combinedNote.length > 0) {
        const snap = {
          ...(techChanged ? {
            postura: form.postura, cadencia: form.cadencia, manejo: form.manejo, potencia: form.potencia,
            fisico: form.fisico, constancia: form.constancia, actitud: form.actitud, progreso: form.progreso,
            tecnico_version: 1,
          } : {}),
          ...(bikeChanged ? { bicicleta_version: 1, bicicleta: bikeNext, bicicleta_identificacion: cleanBikeIdentity } : {}),
          ...(gearChanged ? { equipamiento_version: 1, equipamiento: gearNext, equipamiento_evaluado: gear, casco_pendiente: helmetPending } : {}),
        };
        const { data: notaIns, error: nErr } = await supabase
          .from("alumno_evaluaciones_coach_notas")
          .insert({
            alumno_id: form.alumno_id,
            coach_id: coachId,
            autor_nombre: coachNombre || (adminMode ? "Admin" : null),
            nota: combinedNote,
            snapshot_scores: snap,
          } as any)
          .select("id, created_at")
          .single();
        if (nErr) throw nErr;

        // Convertir en feedback + enviar al alumno si el coach lo pidió
        if (notaEnviarFeedback && notaIns) {
          const { data: fb, error: fbErr } = await supabase.from("feedback_coach").insert({
            alumno_id: form.alumno_id,
            coach_id: coachId,
            coach_id_secundario: notaCoachSec || null,
            comentario: combinedNote,
            tipo: "general",
            fecha: ((notaIns as any).created_at || new Date().toISOString()).split("T")[0],
            origen: "chequeo",
            origen_nota_id: (notaIns as any).id,
          } as any).select("id").single();
          if (fbErr) throw fbErr;

          await supabase
            .from("alumno_evaluaciones_coach_notas")
            .update({ feedback_id: (fb as any).id } as any)
            .eq("id", (notaIns as any).id);

          supabase.functions.invoke("notify-coach-feedback", { body: { feedback_id: (fb as any).id } }).catch(() => {});
        }
      }

      if (savedTech) setEvalsMap(prev => ({ ...prev, [form.alumno_id]: savedTech! }));
      toast.success(checkCount > 1 ? checkCount + " chequeos guardados" :
        techChanged ? "Chequeo técnico guardado" : bikeChanged ? "Chequeo de bicicleta guardado" : gearChanged ? "Chequeo de indumentaria guardado" : "Nota guardada");
      setOpenAlumno(null);
    } catch (e: any) {
      toast.error(e.message || "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  const handleMarkStaff = async () => {
    if (!openAlumno) return;
    if (!confirm(`Marcar a ${openAlumno.nombre} como staff? Va a salir del listado de chequeo y no contará en el porcentaje.`)) return;
    try {
      const { error } = await supabase
        .from("alumnos")
        .update({ es_staff: true } as any)
        .eq("id", openAlumno.id);
      if (error) throw error;
      setAlumnos(prev => prev.filter(a => a.id !== openAlumno.id));
      toast.success("Marcado como staff. Excluido del chequeo.");
      setOpenAlumno(null);
    } catch (e: any) {
      toast.error(e.message || "No se pudo marcar");
    }
  };

  const renderStars = (n: number | null | undefined) => {
    if (!n) return null;
    return (
      <div className="flex items-center gap-0.5">
        {[1,2,3,4,5].map(i => (
          <Star key={i} className={`w-3 h-3 ${i <= n ? "fill-primary text-primary" : "text-muted-foreground/30"}`} />
        ))}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-2xl mx-auto px-4 py-4 flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(adminMode ? "/admin" : "/coach")}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-primary" />
            <h1 className="text-lg font-heading font-bold text-foreground uppercase tracking-wider">
              Chequeo de alumnos
            </h1>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        <p className="text-xs text-muted-foreground">
          Uso interno del staff. El alumno no ve esta información.
        </p>

        {/* Selector de alcance: Grupos y Programas */}
        <div className="space-y-3">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Ver alumnos de:
            </span>
            <span className="text-sm font-medium text-foreground">
              {scopeLabel(scope, programas)}
            </span>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground/70">Grupos</p>
            <div className="flex gap-2 flex-wrap">
              {grupos.length === 0 && (
                <p className="text-sm text-muted-foreground">No tenés grupos asignados.</p>
              )}
              {grupos.map(g => {
                const active = scope?.tipo === "grupo" && scope.value === g;
                return (
                  <button
                    key={g}
                    onClick={() => setScope({ tipo: "grupo", value: g })}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                      active
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-card text-muted-foreground border-border hover:border-primary/50"
                    }`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </div>

          {programas.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-border/60">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground/70 pt-2">Programas</p>
              <div className="flex gap-2 flex-wrap">
                {programas.map(p => {
                  const active = scope?.tipo === "programa" && scope.value === p.plan_id;
                  return (
                    <button
                      key={p.plan_id}
                      onClick={() => setScope({ tipo: "programa", value: p.plan_id })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition text-left ${
                        active
                          ? "bg-primary/15 text-primary border-primary"
                          : "bg-card text-muted-foreground border-border hover:border-primary/50"
                      }`}
                    >
                      {p.nombre}
                      <span className="opacity-70"> · {p.alumnos_activos} alumnos</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {scope && (
          <>
            {/* Alerta: alumnos a abordar (con dimensiones < 3) */}
            {alumnosAbordar.length > 0 && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 overflow-hidden">
                <button
                  onClick={() => setShowAlertList(v => !v)}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-red-500/15 transition"
                >
                  <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-red-300">
                      {alumnosAbordar.length} {alumnosAbordar.length === 1 ? "alumno a abordar" : "alumnos a abordar"}
                    </p>
                    <p className="text-[11px] text-red-300/80">
                      Tienen alguna dimensión por debajo de 3 estrellas. Tocá para ver.
                    </p>
                  </div>
                  <span className="text-[11px] text-red-300 font-medium">
                    {showAlertList ? "Ocultar" : "Ver"}
                  </span>
                </button>
                {showAlertList && (
                  <div className="border-t border-red-500/30 divide-y divide-red-500/20">
                    {alumnosAbordar.map(({ alumno, lowDims, ev }) => (
                      <button
                        key={alumno.id}
                        onClick={() => openPanel(alumno)}
                        className="w-full text-left px-4 py-2.5 hover:bg-red-500/10 transition flex items-center gap-3"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">
                            {alumno.nombre} {alumno.apellido ?? ""}
                            {calcularEdad(alumno.fecha_nacimiento) !== null && (
                              <span className="text-muted-foreground/80 font-normal"> · {calcularEdad(alumno.fecha_nacimiento)}</span>
                            )}
                          </p>
                          <p className="text-[11px] text-red-300/90 truncate">
                            {lowDims.map(k => `${k} ${(ev as any)[k]}★`).join(" · ")}
                          </p>
                        </div>
                        <Badge variant="outline" className="text-[10px] border-red-500/40 text-red-300">
                          Abordar
                        </Badge>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Stats de avance */}
            {totalContables > 0 && (
              <div className="rounded-lg border border-border bg-card/60 px-3 py-2 flex items-center justify-between text-[12px]">
                <div className="text-muted-foreground">
                  <span className="text-foreground font-semibold">{chequeados}</span> chequeados (técnico)
                  {" · "}
                  <span className="text-foreground font-semibold">{pendientes}</span> pendientes
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-20 h-1.5 rounded-full bg-secondary overflow-hidden">
                    <div className="h-full bg-primary" style={{ width: `${pctHecho}%` }} />
                  </div>
                  <span className="text-foreground font-semibold">{pctHecho}%</span>
                </div>
              </div>
            )}

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Buscar alumno..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="space-y-2">
              {filtered.length === 0 && (
                <p className="text-center text-muted-foreground text-sm py-8">Sin alumnos.</p>
              )}
              {filtered.map(a => {
                const ev = evalsMap[a.id];
                return (
                  <Card
                    key={a.id}
                    className="cursor-pointer hover:border-primary/50 transition"
                    onClick={() => openPanel(a)}
                  >
                    <CardContent className="p-3 flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-foreground truncate">
                          {a.nombre} {a.apellido ?? ""}
                          {calcularEdad(a.fecha_nacimiento) !== null && (
                            <span className="text-muted-foreground font-normal"> · {calcularEdad(a.fecha_nacimiento)}</span>
                          )}
                        </p>
                        {ev?.updated_at ? (
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            Últ. chequeo técnico: {new Date(ev.updated_at).toLocaleDateString("es-AR")}
                          </p>
                        ) : (
                          <p className="text-[11px] text-muted-foreground/60 mt-0.5">
                            Sin chequeo técnico
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${levelColor(ev?.promedio_tecnico ? Number(ev.promedio_tecnico) : null)}`}
                        >
                          T {ev?.promedio_tecnico ? Number(ev.promedio_tecnico).toFixed(1) : "—"}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${levelColor(ev?.promedio_rendimiento ? Number(ev.promedio_rendimiento) : null)}`}
                        >
                          R {ev?.promedio_rendimiento ? Number(ev.promedio_rendimiento).toFixed(1) : "—"}
                        </Badge>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </>
        )}
      </main>

      <Sheet open={!!openAlumno} onOpenChange={o => !o && setOpenAlumno(null)}>
        <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
          <SheetHeader>
            <SheetTitle>
              {openAlumno ? `${openAlumno.nombre} ${openAlumno.apellido ?? ""}` : ""}
            </SheetTitle>
            {openAlumno && (
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                <span className="text-xs text-muted-foreground">Grupo:</span>
                <select
                  className="text-xs bg-background border border-border rounded-md px-2 py-1 focus:outline-none focus:ring-1 focus:ring-primary"
                  value={openAlumno.grupo ?? ""}
                  onChange={async (e) => {
                    const nuevoGrupo = e.target.value || null;
                    const prevGrupo = openAlumno.grupo;
                    if (nuevoGrupo === prevGrupo) return;
                    const { data, error } = await (supabase as any).rpc("registrar_cambio_grupo_alumno", {
                      p_alumno_id: openAlumno.id,
                      p_nuevo_grupo: nuevoGrupo,
                      p_contexto: "chequeo_alumnos",
                    });
                    if (error) {
                      toast.error("No se pudo actualizar el grupo");
                      return;
                    }
                    const accion = (data as any)?.accion as string | undefined;
                    const grad = (data as any)?.graduacion_detalle as any;
                    setOpenAlumno({ ...openAlumno, grupo: nuevoGrupo });
                    setAlumnos(prev =>
                      scope?.tipo !== "grupo" || nuevoGrupo === scope.value
                        ? prev.map(a => a.id === openAlumno.id ? { ...a, grupo: nuevoGrupo } : a)
                        : prev.filter(a => a.id !== openAlumno.id)
                    );
                    setWaSync(prev => ({
                      ...prev,
                      [openAlumno.id]: accion === "cancelada" || accion === "sin_cambio"
                        ? nuevoGrupo
                        : ((data as any)?.grupo_origen ?? prev[openAlumno.id] ?? prevGrupo),
                    }));
                    const tipoCambio = (data as any)?.comunicacion?.tipo_cambio as string | undefined;
                    if (tipoCambio === "graduacion") {
                      toast.success(`🎓 Graduación registrada: ${prevGrupo ?? "sin grupo"} → ${nuevoGrupo}`, {
                        description: "Tenés una tarea en Mis tareas para felicitar al alumno por WhatsApp.",
                      });
                      return;
                    }
                    if (tipoCambio === "descenso" || tipoCambio === "cambio_grupo") {
                      toast.success(`Grupo actualizado: ${prevGrupo ?? "sin grupo"} → ${nuevoGrupo}`, {
                        description: "Tenés una tarea en Mis tareas para comunicárselo al alumno.",
                      });
                      return;
                    }
                    if (tipoCambio === "corregido" || grad?.revertida) {
                      toast.success("Grupo actualizado en la ficha", {
                        description: "Se canceló la comunicación pendiente: volvió al grupo original.",
                      });
                      return;
                    }

                    toast.success("Grupo actualizado en la ficha", {
                      description:
                        accion === "creada" || accion === "actualizada"
                          ? "Admin recibió la tarea de actualizar WhatsApp"
                          : accion === "cancelada"
                            ? "Se canceló la tarea de WhatsApp: volvió al grupo original"
                            : undefined,
                    });
                  }}


                >
                  {!openAlumno.grupo && <option value="">— sin grupo —</option>}
                  {grupos.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                  {openAlumno.grupo && !grupos.includes(openAlumno.grupo) && (
                    <option value={openAlumno.grupo}>{openAlumno.grupo}</option>
                  )}
                </select>
                {(() => {
                  const st = { confirmado: waSync[openAlumno.id] ?? null, actual: openAlumno.grupo };
                  return (
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${isWhatsappSynced(st)
                        ? "text-emerald-600 border-emerald-500/30 bg-emerald-500/10"
                        : "text-amber-600 border-amber-500/30 bg-amber-500/10"}`}
                    >
                      {whatsappSyncLabel(st)}
                    </Badge>
                  );
                })()}
              </div>

            )}
          </SheetHeader>

          {form && (
            <div className="space-y-6 mt-4">
              <p className="text-xs text-muted-foreground">Abrí los chequeos que quieras realizar. Podés hacer uno, dos o los tres; se guardarán solo los que hayas registrado.</p>
              <button type="button" aria-expanded={techOpen} aria-controls="chequeo-tecnico" onClick={() => setTechOpen(v => !v)}
                className="w-full flex items-center gap-3 rounded-lg border border-border bg-card p-3 text-left hover:border-primary/50">
                <ClipboardCheck className="w-5 h-5 text-primary shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold text-sm">Nivel técnico y rendimiento</span>
                  <span className="block text-xs text-muted-foreground">{techChanged ? "Cambios sin guardar" : techBase?.updated_at ? "Último: " + new Date(techBase.updated_at).toLocaleDateString("es-AR") : "Sin chequeo técnico"}</span>
                </span>
                <ChevronDown className={"w-4 h-4 transition-transform " + (techOpen ? "rotate-180" : "")} />
              </button>
              {techOpen && <div id="chequeo-tecnico" className="space-y-5 rounded-lg border border-border p-3">
              {/* Técnico */}
              <section>
                <h3 className="text-xs uppercase tracking-wider text-muted-foreground font-semibold mb-3">
                  Nivel técnico
                </h3>
                <div className="space-y-4">
                  {TECH_DIMS.map(d => (
                    <div key={d.key} className="space-y-1.5">
                      <label className="text-sm text-foreground">{d.label}</label>
                      <StarPicker
                        value={(form as any)[d.key]}
                        onChange={v => setField(d.key as any, v)}
                      />
                      <Input
                        placeholder="Comentario (opcional)"
                        value={(form as any)[`${d.key}_nota`] ?? ""}
                        onChange={e => setField(`${d.key}_nota` as any, e.target.value)}
                        className="text-xs h-8"
                      />
                    </div>
                  ))}
                </div>
              </section>

              {/* Rendimiento */}
              <section>
                <h3 className="text-xs uppercase tracking-wider text-muted-foreground font-semibold mb-3">
                  Rendimiento y actitud
                </h3>
                <div className="space-y-4">
                  {RENDI_DIMS.map(d => (
                    <div key={d.key} className="space-y-1.5">
                      <label className="text-sm text-foreground">{d.label}</label>
                      <StarPicker
                        value={(form as any)[d.key]}
                        onChange={v => setField(d.key as any, v)}
                      />
                      <Input
                        placeholder="Comentario (opcional)"
                        value={(form as any)[`${d.key}_nota`] ?? ""}
                        onChange={e => setField(`${d.key}_nota` as any, e.target.value)}
                        className="text-xs h-8"
                      />
                    </div>
                  ))}
                </div>
              </section>

              {techHasValues && <label className="flex items-start gap-2 text-xs text-muted-foreground">
                <input type="checkbox" className="accent-primary mt-0.5" checked={techConfirmed} onChange={e => setTechConfirmed(e.target.checked)} disabled={saving} />
                Confirmar los valores actuales como nuevo chequeo técnico, aunque no hayan cambiado.
              </label>}
              </div>}

              <button type="button" aria-expanded={bikeOpen} aria-controls="chequeo-bicicleta" onClick={() => setBikeOpen(v => !v)}
                className="w-full flex items-center gap-3 rounded-lg border border-border bg-card p-3 text-left hover:border-primary/50">
                <Bike className="w-5 h-5 text-primary shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold text-sm">Estado y mantenimiento de la bicicleta</span>
                  <span className="block text-xs text-muted-foreground">{bikeChanged ? "Cambios sin guardar" : bikeLoading ? "Cargando…" : bikeError ? "Historial no disponible" : bikeLastAt ? "Último: " + new Date(bikeLastAt).toLocaleDateString("es-AR") + (bikePendingCount ? " · " + bikePendingCount + " pendiente(s)" : " · Sin pendientes") : "Sin chequeo de bicicleta"}</span>
                </span>
                <ChevronDown className={"w-4 h-4 transition-transform " + (bikeOpen ? "rotate-180" : "")} />
              </button>
              {/* Estado de la bicicleta: mismo historial y feedback del chequeo */}
              {bikeOpen && <section id="chequeo-bicicleta" className="space-y-3 rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Chequeo visual y funcional básico, opcional. No reemplaza una revisión mecánica. Ningún criterio se presume correcto.</p>
                {bikeLoading ? <p className="text-xs text-muted-foreground">Cargando último chequeo…</p> : bikeError ? (
                  <p className="text-xs text-red-500">No se pudo cargar el historial de bicicleta. Cerrá y volvé a abrir la ficha para reintentar.</p>
                ) : (
                  <>
                    <div className="space-y-2 border-b border-border/60 pb-3">
                      <h4 className="text-sm font-medium">Identificación de la bicicleta (opcional)</h4>
                      <label className="text-xs text-muted-foreground">Tipo de bicicleta</label>
                      <CheckOptions label="Tipo de bicicleta" value={bikeIdentity.tipo} disabled={saving}
                        options={BIKE_TYPES.map(value => ({ value, label: value }))}
                        onChange={tipo => setBikeIdentity(prev => ({ ...prev, tipo }))} />
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1 text-xs text-muted-foreground">Marca (opcional)
                          <Input className="h-8 text-xs" value={bikeIdentity.marca} disabled={saving} onChange={e => setBikeIdentity(prev => ({ ...prev, marca: e.target.value }))} placeholder="Marca" />
                        </label>
                        <label className="space-y-1 text-xs text-muted-foreground">Modelo (opcional)
                          <Input className="h-8 text-xs" value={bikeIdentity.modelo} disabled={saving} onChange={e => setBikeIdentity(prev => ({ ...prev, modelo: e.target.value }))} placeholder="Modelo" />
                        </label>
                      </div>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {bikePendingCount > 0 ? <span className="font-medium text-amber-600 dark:text-amber-400">{bikePendingCount} seguimiento(s) pendiente(s)</span> : "Sin seguimientos pendientes"}
                    </div>
                    {BIKE_DIMS.map(d => {
                      const previous = bikePrev[d.key];
                      const selected = bikeDraft[d.key] ?? "no_evaluado";
                      return (
                        <div key={d.key} className="space-y-2 border-t border-border/60 pt-3">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium">{d.label}</span>
                            <details className="relative text-xs text-muted-foreground">
                              <summary className="list-none cursor-pointer rounded p-1" aria-label={"Qué observar: " + d.label}>
                                <Info className="w-4 h-4" />
                              </summary>
                              <div className="absolute right-0 z-20 w-48 max-w-[65vw] rounded-md border border-border bg-popover p-2 shadow-md text-popover-foreground">{d.help}</div>
                            </details>
                          </div>
                          {previous && <p className="text-[11px] text-muted-foreground">Último: {bikeLabel(previous.estado)}{previous.pendiente ? " · Seguimiento pendiente" : ""}</p>}
                          <div className="flex flex-wrap gap-1.5" role="group" aria-label={d.label}>
                            {BIKE_STATES.filter(s => s.value !== "no_aplica" || d.key === "calas_pedales").map(s => (
                              <button type="button" key={s.value}
                                aria-pressed={selected === s.value}
                                disabled={saving}
                                onClick={() => {
                                  setBikeDraft(prev => ({ ...prev, [d.key]: s.value }));
                                  if (s.value !== "mejorar") setBikeFollow(prev => ({ ...prev, [d.key]: false }));
                                }}
                                className={"min-h-8 px-2 py-1 text-xs rounded-md border transition " +
                                  (selected === s.value ? s.active : "border-border bg-background text-muted-foreground hover:bg-secondary")}>
                                {s.label}
                              </button>
                            ))}
                          </div>
                          {selected === "mejorar" && !previous?.pendiente && (
                            <label className="flex items-center gap-2 text-xs text-muted-foreground">
                              <input type="checkbox" className="accent-primary" disabled={saving}
                                checked={!!bikeFollow[d.key]}
                                onChange={e => setBikeFollow(prev => ({ ...prev, [d.key]: e.target.checked }))} />
                              Requiere seguimiento en la próxima clase
                            </label>
                          )}
                          {selected === "atencion" && <p className="text-xs text-red-600 dark:text-red-400">Seguimiento prioritario. Si compromete la seguridad, no continuar hasta la revisión correspondiente.</p>}
                          {previous?.pendiente && (selected === "correcto" || selected === "no_aplica") && <p className="text-xs text-emerald-600 dark:text-emerald-400">El seguimiento se cerrará al guardar.</p>}
                        </div>
                      );
                    })}
                    <div className="space-y-1.5">
                      <label htmlFor="bike-obs" className="text-xs font-medium">Observaciones y recomendaciones {bikeNeedsObs ? "(obligatorio)" : "(opcional)"}</label>
                      <Textarea id="bike-obs" value={bikeObs} disabled={saving} onChange={e => setBikeObs(e.target.value)} rows={3}
                        placeholder="Ej.: cadena lubricada pero sucia; revisar desgaste de calas." />
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                      <span>{Object.values(bikeDraft).filter(v => v && v !== "no_evaluado" && v !== "no_aplica").length}/9 evaluados</span>
                      <span>· {Object.values(bikeDraft).filter(v => v === "correcto").length} correctos</span>
                      <span>· {Object.values(bikeDraft).filter(v => v === "mejorar").length} a mejorar</span>
                      <span>· {Object.values(bikeDraft).filter(v => v === "atencion").length} requieren atención</span>
                    </div>
                  </>
                )}
              </section>}

              <button type="button" aria-expanded={gearOpen} aria-controls="chequeo-indumentaria" onClick={() => setGearOpen(v => !v)}
                className="w-full flex items-center gap-3 rounded-lg border border-border bg-card p-3 text-left hover:border-primary/50">
                <Shirt className="w-5 h-5 text-primary shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold text-sm">Indumentaria y equipamiento</span>
                  <span className="block text-xs text-muted-foreground">{gearChanged ? "Cambios sin guardar" : gearLoading ? "Cargando…" : gearError ? "Historial no disponible" : gearLastAt ? "Último: " + new Date(gearLastAt).toLocaleDateString("es-AR") + ((helmetPending.vigencia || helmetPending.desgaste) ? " · Casco pendiente" : "") : "Sin chequeo de indumentaria"}</span>
                </span>
                <ChevronDown className={"w-4 h-4 transition-transform " + (gearOpen ? "rotate-180" : "")} />
              </button>
              {gearOpen && <section id="chequeo-indumentaria" className="space-y-4 rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Todos los campos son opcionales. Seleccioná solo lo que hayas evaluado hoy.</p>
                {gearLoading ? <p className="text-xs text-muted-foreground">Cargando último chequeo…</p> : gearError ? (
                  <p className="text-xs text-red-500">No se pudo cargar el historial. Cerrá y volvé a abrir la ficha.</p>
                ) : <>
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold">Casco</h4>
                    {(gearPrev.cascoMarca || gearPrev.cascoModelo || gearPrev.cascoVigencia || gearPrev.cascoDesgaste) && (
                      <p className="text-[11px] text-muted-foreground">Último: {[gearPrev.cascoMarca, gearPrev.cascoModelo, gearPrev.cascoVigencia && answerLabel[gearPrev.cascoVigencia], gearPrev.cascoDesgaste && gearPrev.cascoDesgaste + "/5"].filter(Boolean).join(" · ")}</p>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs text-muted-foreground space-y-1">Marca (opcional)
                        <Input className="h-8 text-xs" value={gearDraft.cascoMarca} disabled={saving} onChange={e => setGearDraft(p => ({ ...p, cascoMarca: e.target.value }))} placeholder="Marca" />
                      </label>
                      <label className="text-xs text-muted-foreground space-y-1">Modelo (opcional)
                        <Input className="h-8 text-xs" value={gearDraft.cascoModelo} disabled={saving} onChange={e => setGearDraft(p => ({ ...p, cascoModelo: e.target.value }))} placeholder="Modelo" />
                      </label>
                    </div>
                    <label className="text-xs font-medium">Vigencia</label>
                    <CheckOptions label="Vigencia del casco" value={gearDraft.cascoVigencia} disabled={saving}
                      options={[{ value: "vigente", label: "Vigente" }, { value: "vencido", label: "Vencido" }, { value: "sin_verificar", label: "Sin verificar" }]}
                      onChange={cascoVigencia => setGearDraft(p => ({ ...p, cascoVigencia }))} />
                    <label className="text-sm">Estado y desgaste del casco</label>
                    <StarPicker value={gearDraft.cascoDesgaste} onChange={cascoDesgaste => { if (!saving) setGearDraft(p => ({ ...p, cascoDesgaste })); }} />
                    <p className="text-[11px] text-muted-foreground">1: reemplazar · 2: desgaste avanzado · 3: moderado · 4: buen estado · 5: excelente.</p>
                    <Input className="h-8 text-xs" aria-label="Comentario del casco" value={gearDraft.cascoNota} disabled={saving} onChange={e => setGearDraft(p => ({ ...p, cascoNota: e.target.value }))} placeholder="Comentario (opcional)" />
                    {helmetAlert && <p className="text-xs text-red-600 dark:text-red-400">Reemplazar el casco antes de continuar pedaleando.</p>}
                    {!helmetAlert && (helmetPending.vigencia || helmetPending.desgaste) && <p className="text-xs text-red-600 dark:text-red-400">Seguimiento de casco pendiente. Verificá que el problema se haya resuelto antes de continuar pedaleando.</p>}
                    <p className="text-[11px] text-muted-foreground">Un casco con impactos o daños que comprometan la seguridad debe reemplazarse independientemente de la puntuación.</p>
                  </div>
                  <div className="space-y-2 border-t border-border/60 pt-3">
                    <h4 className="text-sm font-semibold">Lentes</h4>
                    <label className="text-xs font-medium">¿Utiliza lentes?</label>
                    <CheckOptions label="¿Utiliza lentes?" value={gearDraft.lentes} disabled={saving}
                      options={[{ value: "si", label: "Sí" }, { value: "no", label: "No" }]}
                      onChange={lentes => setGearDraft(p => ({ ...p, lentes }))} />
                    <Input className="h-8 text-xs" aria-label="Comentario de lentes" value={gearDraft.lentesNota} disabled={saving} onChange={e => setGearDraft(p => ({ ...p, lentesNota: e.target.value }))} placeholder="Comentario (opcional)" />
                  </div>
                  <div className="space-y-2 border-t border-border/60 pt-3">
                    <h4 className="text-sm font-semibold">Indumentaria Reybaud</h4>
                    <label className="text-xs font-medium">¿Utiliza la indumentaria de la Escuela?</label>
                    <CheckOptions label="¿Utiliza la indumentaria de la Escuela?" value={gearDraft.indumentaria} disabled={saving}
                      options={[{ value: "si", label: "Sí" }, { value: "parcial", label: "Parcialmente" }, { value: "no", label: "No" }]}
                      onChange={indumentaria => setGearDraft(p => ({ ...p, indumentaria }))} />
                    <Input className="h-8 text-xs" aria-label="Comentario de indumentaria" value={gearDraft.indumentariaNota} disabled={saving} onChange={e => setGearDraft(p => ({ ...p, indumentariaNota: e.target.value }))} placeholder="Comentario (opcional)" />
                  </div>
                </>}
              </section>}

              {/* Nota timeline */}
              <section>
                <h3 className="text-xs uppercase tracking-wider text-muted-foreground font-semibold mb-2">
                  Nota general (opcional)
                </h3>
                <Textarea
                  placeholder="Ej: mejoró mucho la postura; hoy le costó la cadencia en subida..."
                  value={notaNueva}
                  onChange={e => setNotaNueva(e.target.value)}
                  rows={3}
                />
                <p className="text-[11px] text-muted-foreground mt-1">
                  Se guarda con fecha, autor y snapshot de los puntajes. Las observaciones de los tres chequeos se incorporan al historial.
                </p>

                <div className="mt-3 rounded-lg border border-border/60 bg-secondary/30 p-3 space-y-2">
                  <label className={`flex items-start gap-2 ${combinedNote.length > 0 ? "cursor-pointer" : "cursor-not-allowed opacity-70"}`}>
                    <input
                      type="checkbox"
                      checked={notaEnviarFeedback}
                      onChange={e => setNotaEnviarFeedback(e.target.checked)}
                      disabled={combinedNote.length === 0}
                      className="mt-0.5 accent-primary"
                    />
                    <span className="text-[13px] text-foreground leading-snug">
                      Convertir en feedback y enviárselo al alumno por mail
                      <span className="block text-[11px] text-muted-foreground mt-0.5">
                        {combinedNote.length === 0
                          ? "Registrá un chequeo o escribí una nota para habilitar el envío."
                          : "Se enviará un único feedback con los chequeos registrados en esta actualización y la nota general."}
                      </span>
                    </span>
                  </label>
                  {notaEnviarFeedback && combinedNote.length > 0 && (
                    <select
                      value={notaCoachSec}
                      onChange={e => setNotaCoachSec(e.target.value)}
                      className="w-full rounded border border-border bg-card px-2 py-1.5 text-[12px] text-foreground"
                    >
                      <option value="">Co-entrenador (opcional)</option>
                      {otherCoaches.filter(c => c.id !== coachId).map(c => (
                        <option key={c.id} value={c.id}>{c.nombre}</option>
                      ))}
                    </select>
                  )}
                  {notaEnviarFeedback && combinedNote.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPreviewOpen(true)}
                      className="inline-flex items-center gap-1.5 text-[12px] text-primary hover:underline"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Ver preview del mail
                    </button>
                  )}
                </div>
              </section>


              <Button className="w-full" onClick={handleSave} disabled={saving || !canSave}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saveLabel + (notaEnviarFeedback ? " y enviar feedback" : "")}
              </Button>

              <button
                type="button"
                onClick={handleMarkStaff}
                className="w-full text-[11px] text-muted-foreground hover:text-foreground underline underline-offset-2 py-1"
              >
                Marcar como staff (excluir del chequeo)
              </button>

              {/* Timeline */}
              {notas.length > 0 && (
                <section>
                  <h3 className="text-xs uppercase tracking-wider text-muted-foreground font-semibold mb-2">
                    Historial ({notas.length})
                  </h3>
                  <div className="space-y-3">
                    {notas.map(n => (
                      <div key={n.id} className="border-l-2 border-primary/40 pl-3 py-1">
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>{n.autor_nombre || "Staff"}</span>
                          <span>{new Date(n.created_at).toLocaleDateString("es-AR")}</span>
                        </div>
                        <p className="text-sm text-foreground mt-1 whitespace-pre-wrap">{n.nota}</p>
                        {n.snapshot_scores && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {Object.entries(n.snapshot_scores).filter(([k]) => !["bicicleta", "bicicleta_version", "bicicleta_identificacion", "tecnico_version", "equipamiento", "equipamiento_version", "equipamiento_evaluado", "casco_pendiente"].includes(k)).map(([k, v]) => (
                              v != null && (
                                <span key={k} className="text-[10px] bg-secondary text-muted-foreground px-1.5 py-0.5 rounded">
                                  {k} {String(v)}
                                </span>
                              )
                            ))}
                          </div>
                        )}

                        {/* Convertir en feedback */}
                        <div className="mt-2 pt-2 border-t border-border/40 space-y-1.5">
                          {n.feedback_id ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                              <Check className="w-3 h-3" /> Enviado como feedback al alumno
                            </span>
                          ) : (
                            <>
                              <select
                                value={convertCoachSec[n.id] || ""}
                                onChange={e => setConvertCoachSec(prev => ({ ...prev, [n.id]: e.target.value }))}
                                className="w-full rounded border border-border bg-card px-2 py-1 text-[11px] text-foreground"
                              >
                                <option value="">Co-entrenador (opcional)</option>
                                {otherCoaches.filter(c => c.id !== coachId).map(c => (
                                  <option key={c.id} value={c.id}>{c.nombre}</option>
                                ))}
                              </select>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] gap-1.5"
                                onClick={() => handleConvertirNota(n)}
                                disabled={convertingNotaId === n.id}
                              >
                                {convertingNotaId === n.id
                                  ? <Loader2 className="w-3 h-3 animate-spin" />
                                  : <MessageSquarePlus className="w-3 h-3" />}
                                Convertir en feedback + enviar al alumno
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Preview del mail de feedback */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto p-0">
          <DialogHeader className="px-4 pt-4 pb-2 border-b border-border">
            <DialogTitle className="text-sm">Preview del mail</DialogTitle>
            <p className="text-[11px] text-muted-foreground">
              Así lo va a recibir el alumno cuando guardes.
            </p>
          </DialogHeader>
          {(() => {
            const firstName = (openAlumno?.nombre || "").split(" ")[0] || "alumno";
            const secName = otherCoaches.find(c => c.id === notaCoachSec)?.nombre;
            const coachName = [coachNombre || "Tu entrenador", secName].filter(Boolean).join(" y ");
            const comentario = combinedNote.replace(/&/g, "&amp;").replace(/</g, "&lt;");
            const to = "alumno@ejemplo.com";
            const subject = `📝 Nuevo feedback de ${coachName}`;
            const detalleHint = "";
            const html = `
              <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background:#fff;">
                <h2 style="color: #d4820a; margin-bottom: 12px;">📝 Nuevo feedback</h2>
                <p style="color: #333; margin-bottom: 12px;">
                  Hola <strong>${firstName}</strong>, recibiste un feedback de <strong>${coachName}</strong>.
                </p>
                <div style="background:#f7f4ef;border-left:4px solid #d4820a;padding:14px 16px;border-radius:6px;margin:16px 0;">
                  <p style="margin:0 0 6px;color:#8a5a12;font-size:12px;text-transform:uppercase;letter-spacing:0.06em;">General</p>
                  <p style="margin:0;color:#222;white-space:pre-wrap;font-size:15px;line-height:1.5;">${comentario}</p>
                </div>
                ${detalleHint}
                <div style="text-align:center;margin-top:20px;">
                  <a href="https://reybaud-app.com" style="display:inline-block;padding:12px 24px;background:#d4820a;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">
                    Ver detalle en la app
                  </a>
                </div>
                <p style="color:#999;font-size:12px;margin-top:24px;text-align:center;">
                  Ciclismo Reybaud — Escuela de ciclismo
                </p>
              </div>
            `;
            return (
              <div>
                <div className="px-4 py-3 text-[11px] text-muted-foreground border-b border-border space-y-0.5 bg-secondary/30">
                  <div><span className="text-foreground/70">De:</span> Ciclismo Reybaud &lt;info@reybaud-app.com&gt;</div>
                  <div><span className="text-foreground/70">Para:</span> {openAlumno?.nombre} {openAlumno?.apellido || ""} &lt;{to}&gt;</div>
                  <div><span className="text-foreground/70">Asunto:</span> {subject}</div>
                </div>
                <div className="bg-white" dangerouslySetInnerHTML={{ __html: html }} />
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
