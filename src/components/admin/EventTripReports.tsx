/**
 * Reportes agregados a nivel evento (sincronizados con el módulo Alojamiento):
 *   • Distribución de habitaciones: usa event_rooms + event_room_assignments
 *     como fuente de verdad (mismo dato que ve el admin en Alojamiento).
 *   • Lista para seguro: nombre, documento, obra social y contactos de
 *     emergencia leídos directo de `alumnos` (autogestionados por el alumno).
 * Ambos exportables a CSV.
 */
import { useEffect, useState, useMemo } from "react";
import { foodSurveyStatus, describeFoodSurvey, FOOD_STATUS_LABELS, MEAL_TYPE_LABELS, formatMealDate, stayMealCoverage, dedupeMeals, MEAL_INTEREST_LABELS, normalizeMealInterest } from "@/lib/foodSurvey";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Download, Loader2, BedDouble, ShieldCheck, AlertCircle, ShoppingBag, Utensils } from "lucide-react";
import { tipoLabel, inferTipoFromCapacidad } from "./EventLodgingManager";
import { nocheTimingShortLabel, isNocheExtra } from "@/lib/nocheExtra";
import { formatPrice } from "@/lib/currency";
import EventChoiceSurveyReport, { useChoiceSurveys } from "./EventChoiceSurveyReport";
import { Shirt } from "lucide-react";
import EventFoodProgramEditor from "./EventFoodProgramEditor";
import EventAdditionalDayReport from "./EventAdditionalDayReport";
import EventExtraMealSurveyReport from "./EventExtraMealSurveyReport";
import SharedTripRooming from "./SharedTripRooming";
import TripCampExtrasReport from "./TripCampExtrasReport";



interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  eventTitle: string;
}

interface Row {
  reservation_id: string;
  package_id: string | null;
  nombre: string;
  apellido: string;
  email: string;
  telefono: string;
  documento: string | null;
  obra_social: string | null;
  contacto_emergencia_nombre: string | null;
  contacto_emergencia_telefono: string | null;
  contacto_emergencia_nombre_2: string | null;
  contacto_emergencia_telefono_2: string | null;
  reservation_status: string;
  is_external: boolean;
  // Asignación real de habitación (fuente: event_room_assignments / event_rooms)
  room_id: string | null;
  room_nombre: string | null;
  room_genero: string | null;
  room_capacidad: number | null;
  room_tipo: string | null;
  package_nombre: string | null;
  pension_incluida: boolean | null;
}


const csvEscape = (v: any) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const downloadCSV = (rows: string[][], filename: string) => {
  const csv = rows.map(r => r.map(csvEscape).join(",")).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
};

const EventTripReports = ({ open, onOpenChange, eventId, eventTitle }: Props) => {
  const [loading, setLoading] = useState(false);
  const [sharedPool, setSharedPool] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const choiceSurveys = useChoiceSurveys(eventId, open);
  const [addonRows, setAddonRows] = useState<any[]>([]);
  const [foodRows, setFoodRows] = useState<any[]>([]);
  const [nightSurveyRows, setNightSurveyRows] = useState<any[]>([]);


  useEffect(() => {
    if (!open) return;
    setLoading(true);
    (async () => {
      const { data: sharedScope } = await supabase.from("trip_capacity_events").select("pool_id").eq("event_id", eventId).maybeSingle();
      setSharedPool(!!sharedScope);
      const { data: scopeEvents } = sharedScope ? await supabase.from("trip_capacity_events").select("event_id").eq("pool_id", sharedScope.pool_id) : { data: null };
      const { data: reservations } = await supabase
        .from("event_reservations")
        .select("id, alumno_id, external_participant_id, package_id, reservation_status")
        .eq("event_id", eventId)
        .neq("reservation_status", "cancelada");

      const list = reservations || [];
      const resIds = list.map(r => r.id);
      const alumnoIds = list.map(r => r.alumno_id).filter(Boolean) as string[];
      const extIds = list.map(r => r.external_participant_id).filter(Boolean) as string[];
      const pkgIds = Array.from(new Set(list.map(r => r.package_id).filter(Boolean))) as string[];

      const [aluR, extR, pkgR, roomR, asgR] = await Promise.all([
        alumnoIds.length
          ? supabase.from("alumnos").select(
              "id, nombre, apellido, email, telefono, documento, obra_social_nombre, " +
              "contacto_emergencia_nombre, contacto_emergencia_telefono, " +
              "contacto_emergencia_nombre_2, contacto_emergencia_telefono_2"
            ).in("id", alumnoIds)
          : Promise.resolve({ data: [] as any[] }),
        extIds.length
          ? supabase.from("event_external_participants").select("id, nombre, apellido, email, telefono").in("id", extIds)
          : Promise.resolve({ data: [] as any[] }),
        pkgIds.length
          ? supabase.from("event_packages").select("id, nombre, personas_por_habitacion, incluye_gastronomia").in("id", pkgIds)
          : Promise.resolve({ data: [] as any[] }),
        (supabase as any).from("event_rooms").select("id, nombre, genero, capacidad, tipo, package_id").in("event_id", scopeEvents?.map(e => e.event_id) ?? [eventId]),
        resIds.length
          ? (supabase as any).from("event_room_assignments").select("room_id, reservation_id").in("reservation_id", resIds)
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const aluMap = new Map((aluR.data || []).map((a: any) => [a.id, a]));
      const extMap = new Map((extR.data || []).map((e: any) => [e.id, e]));
      const pkgMap = new Map((pkgR.data || []).map((p: any) => [p.id, p]));
      const roomMap = new Map(((roomR as any).data || []).map((r: any) => [r.id, r]));
      const asgMap = new Map<string, string>(((asgR as any).data || []).map((a: any) => [a.reservation_id as string, a.room_id as string]));

      const built: Row[] = list.map(r => {
        const a: any = r.alumno_id ? aluMap.get(r.alumno_id) : null;
        const e: any = r.external_participant_id ? extMap.get(r.external_participant_id) : null;
        const p: any = a || e || {};
        const roomId = asgMap.get(r.id) || null;
        const room: any = roomId ? roomMap.get(roomId) : null;
        const pkg: any = r.package_id ? pkgMap.get(r.package_id) : null;
        return {
          reservation_id: r.id,
          package_id: r.package_id || null,
          nombre: p.nombre || "",
          apellido: p.apellido || "",
          email: p.email || "",
          telefono: p.telefono || "",
          documento: a?.documento ?? null,
          obra_social: a?.obra_social_nombre ?? null,
          contacto_emergencia_nombre: a?.contacto_emergencia_nombre ?? null,
          contacto_emergencia_telefono: a?.contacto_emergencia_telefono ?? null,
          contacto_emergencia_nombre_2: a?.contacto_emergencia_nombre_2 ?? null,
          contacto_emergencia_telefono_2: a?.contacto_emergencia_telefono_2 ?? null,
          reservation_status: r.reservation_status,
          is_external: !!e && !a,
          room_id: roomId,
          room_nombre: room?.nombre ?? null,
          room_genero: room?.genero ?? null,
          room_capacidad: room?.capacidad ?? null,
          room_tipo: room?.tipo ?? null,
          package_nombre: pkg?.nombre ?? null,
          pension_incluida: pkg ? pkg.incluye_gastronomia === true : null,
        };

      });

      setRows(built);

      // Extras contratados (visión agregada para proveedores / logística)
      const { data: addonsData } = resIds.length
        ? await (supabase as any)
            .from("reservation_addons")
            .select("id, reservation_id, cantidad, precio_unitario, subtotal, currency, notas, noche_timing, addon:event_addons(id, nombre, tipo, categoria, aplica_a_paquetes, sort_order)")
            .in("reservation_id", resIds)
        : { data: [] as any[] };
      setAddonRows((addonsData as any[]) || []);

      const { data: foodData } = resIds.length
          ? await (supabase as any)
              .from("reservation_checklist_data")
              .select("reservation_id, completed, data, step_key, updated_at")
              .in("reservation_id", resIds)
              .in("step_key", ["alimentacion", "gastronomia"])
          : { data: [] as any[] };
      setFoodRows((foodData as any[]) || []);

      // Solicitudes por encuesta; independientes de noches efectivamente contratadas.
      const { data: nightSurveyData } = resIds.length
        ? await (supabase as any)
            .from("reservation_checklist_data")
            .select("reservation_id, data, updated_at")
            .in("reservation_id", resIds)
            .eq("step_key", "encuesta_noches_extra_san_luis")
        : { data: [] as any[] };
      setNightSurveyRows((nightSurveyData as any[]) || []);


      setLoading(false);
    })();
  }, [open, eventId]);


  // Agrupación de habitaciones por asignación real
  const habitaciones = useMemo(() => {
    const grouped: Record<string, { label: string; genero: string; capacidad: number | null; tipo: string; rows: Row[] }> = {};
    rows.forEach(r => {
      if (!r.room_id) return;
      const key = r.room_id;
      const inferred = r.room_tipo || (r.room_capacidad != null ? inferTipoFromCapacidad(r.room_capacidad) : "");
      grouped[key] ??= {
        label: r.room_nombre || "Sin nombre",
        genero: r.room_genero || "sin_definir",
        capacidad: r.room_capacidad,
        tipo: inferred,
        rows: [],
      };
      grouped[key].rows.push(r);
    });
    return grouped;
  }, [rows]);


  const sinAsignar = useMemo(() => rows.filter(r => !r.room_id), [rows]);

  const exportSeguro = () => {
    const header = ["Nombre", "Apellido", "Documento", "Email", "Teléfono", "Obra social",
      "Contacto emergencia 1", "Tel emergencia 1", "Contacto emergencia 2", "Tel emergencia 2"];
    const body = rows.map(r => [
      r.nombre, r.apellido, r.documento ?? "",
      r.email, r.telefono,
      r.obra_social ?? "",
      r.contacto_emergencia_nombre ?? "", r.contacto_emergencia_telefono ?? "",
      r.contacto_emergencia_nombre_2 ?? "", r.contacto_emergencia_telefono_2 ?? "",
    ]);
    downloadCSV([header, ...body], `seguro_${eventTitle.replace(/\s+/g, "_")}.csv`);
  };

  const exportHabitaciones = () => {
    const header = ["Habitación", "Tipo", "Género", "Capacidad", "Ocupación", "Nombre", "Apellido", "Paquete"];
    const body: string[][] = [];
    Object.values(habitaciones).forEach(g => {
      g.rows.forEach(r => {
        body.push([
          g.label, tipoLabel(g.tipo), g.genero, String(g.capacidad ?? ""), `${g.rows.length}/${g.capacidad ?? "?"}`,
          r.nombre, r.apellido, r.package_nombre ?? "",
        ]);
      });
    });
    sinAsignar.forEach(r => {
      body.push(["(sin asignar)", "", "", "", "", r.nombre, r.apellido, r.package_nombre ?? ""]);
    });
    downloadCSV([header, ...body], `habitaciones_${eventTitle.replace(/\s+/g, "_")}.csv`);
  };


  // ---- Extras contratados: resumen por extra (para proveedores) + detalle por persona
  const extrasResumen = useMemo(() => {
    const rowMap = new Map(rows.map(r => [r.reservation_id, r]));
    const grouped: Record<string, {
      nombre: string; tipo: string; sort: number; cantidad: number;
      montos: Record<string, number>;
      participantes: { nombre: string; cantidad: number; notas: string | null; nocheTiming: string | null }[];
    }> = {};
    addonRows.forEach((a: any) => {
      const r = rowMap.get(a.reservation_id);
      if (!r) return; // reserva cancelada / fuera del listado
      const key = a.addon?.id || a.addon_id || "sin_extra";
      grouped[key] ??= {
        nombre: a.addon?.nombre || "Extra",
        tipo: a.addon?.tipo || "",
        sort: a.addon?.sort_order ?? 0,
        cantidad: 0,
        montos: {},
        participantes: [],
      };
      const g = grouped[key];
      const qty = Number(a.cantidad) || 0;
      g.cantidad += qty;
      const cur = a.currency || "ARS";
      g.montos[cur] = (g.montos[cur] || 0) + (Number(a.subtotal) || 0);
      g.participantes.push({ nombre: `${r.nombre} ${r.apellido}`.trim(), cantidad: qty, notas: a.notas || null, nocheTiming: a.noche_timing || null });
    });
    return Object.values(grouped).sort((a, b) => a.sort - b.sort || a.nombre.localeCompare(b.nombre));
  }, [addonRows, rows]);

  const extrasTotalUnidades = extrasResumen.reduce((s, g) => s + g.cantidad, 0);
  const extrasTotalMontos = extrasResumen.reduce((acc: Record<string, number>, g) => {
    Object.entries(g.montos).forEach(([c, v]) => { acc[c] = (acc[c] || 0) + v; });
    return acc;
  }, {});

  const exportExtras = () => {
    const header = ["Extra", "Tipo", "Participante", "Momento", "Cantidad", "Notas"];
    const body: string[][] = [];
    extrasResumen.forEach(g => {
      g.participantes
        .sort((a, b) => a.nombre.localeCompare(b.nombre))
        .forEach(p => body.push([g.nombre, g.tipo, p.nombre, nocheTimingShortLabel(p.nocheTiming), String(p.cantidad), p.notas ?? ""]));
      body.push([`TOTAL ${g.nombre}`, "", "", "", String(g.cantidad), ""]);
    });
    downloadCSV([header, ...body], `extras_${eventTitle.replace(/\s+/g, "_")}.csv`);
  };

  const gastronomyRows = useMemo(() => {
    const foodMap = new Map(foodRows.map((f: any) => [f.reservation_id, f]));
    const addonByReservation = new Map<string, string[]>();
    addonRows.forEach((a: any) => {
      if (a.addon?.categoria !== "gastronomia") return;
      const arr = addonByReservation.get(a.reservation_id) || [];
      arr.push(`${a.addon?.nombre || "Gastronomía"} x${Number(a.cantidad) || 0}`);
      addonByReservation.set(a.reservation_id, arr);
    });

    return rows.map((r) => {
      const food: any = foodMap.get(r.reservation_id);
      const survey: any = (foodRows as any[]).find((f: any) => f.reservation_id === r.reservation_id && f.step_key === "gastronomia");
      const sd = survey?.data || null;
      const data = food?.data || {};
      const coverage = stayMealCoverage(r.pension_incluida);
      return {
        ...r,
        gastronomia_base: `${coverage.breakfast} ${coverage.meals}`,
        comidas_extra: (addonByReservation.get(r.reservation_id) || []).join(" · "),
        dieta: data.dieta || "",
        alergias: data.alergias || "",
        restricciones: data.restricciones || "",
        alimentacion_completada: !!food?.completed,
        encuesta_estado: FOOD_STATUS_LABELS[foodSurveyStatus(sd)],
        encuesta_detalle: describeFoodSurvey(sd),
        encuesta_obs: sd?.observaciones || "",
        encuesta_actualizada: sd?.actualizado_at ? new Date(sd.actualizado_at).toLocaleString("es-AR") : "",
        pension_solicitud: [
          r.pension_incluida !== true && normalizeMealInterest(sd?.comidas_interes_modo) ? MEAL_INTEREST_LABELS[normalizeMealInterest(sd?.comidas_interes_modo) as keyof typeof MEAL_INTEREST_LABELS] : "",
          sd?.pension_interes ? "Solicitó almuerzos y cenas / pensión completa (encuesta anterior)" : "",
          Array.isArray(sd?.comidas_solicitadas) && sd.comidas_solicitadas.length && r.pension_incluida !== true
            ? `Solicita almuerzos y cenas: ${dedupeMeals(sd.comidas_solicitadas).map((m) => `${MEAL_TYPE_LABELS[m.tipo]} ${formatMealDate(m.fecha)}`).join(", ")}`
            : "",
        ].filter(Boolean).join(" · "),
      };
    });
  }, [rows, foodRows, addonRows]);

  const exportGastronomia = () => {
    const header = ["Nombre", "Apellido", "Paquete", "Gastronomía base", "Comidas extra", "Dieta", "Alergias", "Restricciones", "Ficha alimentación", "Encuesta", "Detalle encuesta", "Observaciones", "Solicitud comidas", "Actualizada"];
    const body = gastronomyRows.map((r) => [
      r.nombre, r.apellido, r.package_nombre ?? "", r.gastronomia_base, r.comidas_extra,
      r.dieta, r.alergias, r.restricciones, r.alimentacion_completada ? "Completa" : "Pendiente",
      r.encuesta_estado, r.encuesta_detalle, r.encuesta_obs, r.pension_solicitud, r.encuesta_actualizada,
    ]);
    downloadCSV([header, ...body], `gastronomia_${eventTitle.replace(/\s+/g, "_")}.csv`);
  };

  const missingFood = gastronomyRows.filter((r) => !r.alimentacion_completada);
  const missingSeguro = rows.filter(r => !r.is_external && (!r.documento || !r.contacto_emergencia_telefono));


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto min-w-0 [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle>Reportes del viaje — {eventTitle}</DialogTitle>
          <DialogDescription>Habitaciones, extras contratados y lista consolidada para seguro.</DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
        ) : (
          <Tabs defaultValue="habitaciones">
            <TabsList className="w-full h-auto flex-wrap sm:flex-nowrap justify-start gap-1">
              <TabsTrigger value="habitaciones" className="flex-1"><BedDouble className="w-3.5 h-3.5 mr-1.5" />Habitaciones</TabsTrigger>
              <TabsTrigger value="extras" className="flex-1"><ShoppingBag className="w-3.5 h-3.5 mr-1.5" />Extras</TabsTrigger>
              <TabsTrigger value="gastronomia" className="flex-1"><Utensils className="w-3.5 h-3.5 mr-1.5" />Gastronomía</TabsTrigger>
              {choiceSurveys.map((sv) => (
                <TabsTrigger key={sv.key} value={`encuesta_${sv.key}`} className="flex-1"><Shirt className="w-3.5 h-3.5 mr-1.5" />{sv.report_label || "Encuesta"}</TabsTrigger>
              ))}
              <TabsTrigger value="seguro" className="flex-1"><ShieldCheck className="w-3.5 h-3.5 mr-1.5" />Seguro</TabsTrigger>
            </TabsList>


            {choiceSurveys.map((sv) => (
              <TabsContent key={sv.key} value={`encuesta_${sv.key}`} className="mt-4">
                <EventChoiceSurveyReport eventId={eventId} survey={sv} rows={rows} eventTitle={eventTitle} />
              </TabsContent>
            ))}

            <TabsContent value="habitaciones" className="space-y-3 mt-4">
              {sharedPool && <SharedTripRooming eventId={eventId} readOnly />}
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">
                  {rows.length} participante(s) · {Object.keys(habitaciones).length} habitación(es) asignada(s)
                </p>
                <Button size="sm" variant="outline" onClick={exportHabitaciones}>
                  <Download className="w-3.5 h-3.5 mr-1.5" /> CSV
                </Button>
              </div>
              {sinAsignar.length > 0 && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5 text-xs flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  <span>{sinAsignar.length} participante(s) sin habitación asignada. Gestioná desde el módulo Alojamiento.</span>
                </div>
              )}
              <div className="space-y-3">
                {Object.entries(habitaciones).map(([roomId, g]) => (
                  <div key={roomId} className="rounded-lg border border-border p-3">
                    <div className="flex items-center gap-2 mb-2 flex-wrap">
                      <span className="font-medium text-sm">{g.label}</span>
                      {g.tipo && (
                        <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/30">
                          {tipoLabel(g.tipo)}
                        </Badge>
                      )}
                      <Badge variant="outline" className="text-[10px] capitalize">{g.genero.replace(/_/g, " ")}</Badge>
                      <Badge variant="outline" className="text-[10px]">{g.rows.length}/{g.capacidad ?? "?"}</Badge>
                    </div>

                    <div className="space-y-1">
                      {g.rows.map(r => (
                        <div key={r.reservation_id} className="flex items-center justify-between text-xs">
                          <span className="font-medium">{r.nombre} {r.apellido}</span>
                          {r.package_nombre && <span className="text-[10px] text-muted-foreground">{r.package_nombre}</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {sinAsignar.length > 0 && (
                  <div className="rounded-lg border border-dashed border-border p-3">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="font-medium text-sm text-muted-foreground">Sin asignar</span>
                      <Badge variant="outline" className="text-[10px]">{sinAsignar.length}</Badge>
                    </div>
                    <div className="space-y-1">
                      {sinAsignar.map(r => (
                        <div key={r.reservation_id} className="flex items-center justify-between text-xs">
                          <span>{r.nombre} {r.apellido}</span>
                          {r.package_nombre && <span className="text-[10px] text-muted-foreground">{r.package_nombre}</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="extras" className="space-y-3 mt-4">
              <EventAdditionalDayReport eventId={eventId} />
              {eventId === "67b4e85d-b00b-4b74-9644-99458d948c65" && (
                <div className="rounded-lg border border-border p-3 space-y-2">
                  <h3 className="text-sm font-medium">Encuesta · noches extras de alojamiento</h3>
                  <p className="text-xs text-muted-foreground">
                    {nightSurveyRows.length} respuesta(s), independientes de las noches ya agregadas a la reserva.
                    Las solicitudes no generan cargos ni reservas automáticas.
                  </p>
                  {nightSurveyRows.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Todavía no hay respuestas.</p>
                  ) : nightSurveyRows.map((survey: any) => {
                    const participant = rows.find((row) => row.reservation_id === survey.reservation_id);
                    const choice = survey.data?.respuesta;
                    const label = choice === "antes" ? "Una noche antes" :
                      choice === "despues" ? "Una noche después" :
                      choice === "ambas" ? "Antes y después" :
                      choice === "ninguna" ? "No necesita noches extras" : "Respuesta por revisar";
                    return (
                      <div key={survey.reservation_id} className="flex flex-wrap gap-2 items-center justify-between rounded-md bg-muted/30 p-2 text-xs">
                        <span>{participant ? `${participant.nombre} ${participant.apellido}`.trim() : "Participante"}</span>
                        <span className="text-muted-foreground">{label}</span>
                        <Badge variant="outline">
                          {choice === "ninguna" ? "No solicitada" : "Pendiente de Administración"}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              )}

              <TripCampExtrasReport eventId={eventId} eventTitle={eventTitle}>
              <div className="space-y-1">
                <h3 className="text-sm font-medium">Extras contratados · servicios independientes</h3>
                <p className="text-xs text-muted-foreground">Alojamiento extra: {extrasResumen.filter((g) => isNocheExtra(g.nombre)).reduce((sum, g) => sum + g.cantidad, 0)} noche(s) registrada(s). Este conteo no incluye respuestas de extensión del programa.</p>
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs text-muted-foreground">
                  {extrasResumen.length} extra(s) · {extrasTotalUnidades} unidad(es)
                  {Object.keys(extrasTotalMontos).length > 0 && (
                    <> · {Object.entries(extrasTotalMontos).map(([c, v]) => formatPrice(v, c)).join(" + ")}</>
                  )}
                </p>
                <Button size="sm" variant="outline" onClick={exportExtras} disabled={extrasResumen.length === 0}>
                  <Download className="w-3.5 h-3.5 mr-1.5" /> CSV
                </Button>
              </div>

              {extrasResumen.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                  Todavía no hay extras contratados en este viaje.
                </div>
              ) : (
                <div className="space-y-3">
                  {extrasResumen.map(g => (
                    <div key={g.nombre} className="rounded-lg border border-border p-3">
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <span className="font-medium text-sm">{g.nombre}</span>
                        {g.tipo && <Badge variant="outline" className="text-[10px] capitalize">{g.tipo}</Badge>}
                        <Badge className="text-[10px] bg-primary/15 text-primary border-primary/30" variant="outline">
                          {g.cantidad} unidad(es)
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">{g.participantes.length} persona(s)</Badge>
                        <span className="ml-auto text-xs font-semibold">
                          {Object.entries(g.montos).map(([c, v]) => formatPrice(v, c)).join(" + ")}
                        </span>
                      </div>
                      {isNocheExtra(g.nombre) && <p className="text-xs text-muted-foreground mb-2">Noche extra de alojamiento: solo antes/después del paquete, sin ampliar actividades del camp.</p>}
                      <div className="space-y-1">
                        {[...g.participantes].sort((a, b) => a.nombre.localeCompare(b.nombre)).map((p, i) => (
                          <div key={i} className="flex items-start justify-between gap-2 text-xs">
                            <span>
                              {p.nombre}
                              {nocheTimingShortLabel(p.nocheTiming) && (
                                <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-300">
                                  {nocheTimingShortLabel(p.nocheTiming)}
                                </span>
                              )}
                              {p.notas && <span className="ml-1.5 text-[10px] text-muted-foreground italic">({p.notas})</span>}
                            </span>
                            <span className="text-muted-foreground shrink-0">x{p.cantidad}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              </TripCampExtrasReport>
            </TabsContent>


            <TabsContent value="gastronomia" className="space-y-3 mt-4">
              <EventFoodProgramEditor eventId={eventId} />
              <EventExtraMealSurveyReport eventId={eventId} />
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <p className="text-xs text-muted-foreground">{gastronomyRows.length} participante(s)</p>
                  {missingFood.length > 0 && (
                    <p className="text-[10px] text-amber-500">{missingFood.length} sin completar dieta / alergias / restricciones.</p>
                  )}
                </div>
                <Button size="sm" variant="outline" onClick={exportGastronomia}>
                  <Download className="w-3.5 h-3.5 mr-1.5" /> CSV
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left py-1.5 px-2">Participante</th>
                      <th className="text-left py-1.5 px-2">Paquete</th>
                      <th className="text-left py-1.5 px-2">Gastronomía</th>
                      <th className="text-left py-1.5 px-2">Dieta / alergias</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gastronomyRows.map((r) => (
                      <tr key={r.reservation_id} className="border-b border-border/50 align-top">
                        <td className="py-1.5 px-2 font-medium">{r.nombre} {r.apellido}</td>
                        <td className="py-1.5 px-2">{r.package_nombre || "—"}</td>
                        <td className="py-1.5 px-2">
                          <div>{r.gastronomia_base}</div>
                          {r.comidas_extra && <div className="text-[10px] text-muted-foreground">{r.comidas_extra}</div>}
                        </td>
                        <td className="py-1.5 px-2">
                          {r.alimentacion_completada ? (
                            <>
                              <div>{r.dieta || "Sin especificar"}</div>
                              {r.alergias && <div className="text-[10px] text-amber-500">Alergias: {r.alergias}</div>}
                              {r.restricciones && <div className="text-[10px] text-muted-foreground">Restricciones: {r.restricciones}</div>}
                            </>
                          ) : <span className="text-muted-foreground">Ficha anterior: sin datos</span>}
                          <div className="mt-1"><Badge variant="outline" className="text-[10px]">Encuesta: {r.encuesta_estado}</Badge></div>
                          {r.encuesta_estado !== "Sin respuesta" && <div className="text-[10px]">{r.encuesta_detalle}</div>}
                          {r.encuesta_obs && <div className="text-[10px] text-muted-foreground">Obs: {r.encuesta_obs}</div>}
                          {r.pension_solicitud && <div className="text-[10px] text-primary">{r.pension_solicitud} (solicitud, no compra)</div>}
                          {r.encuesta_actualizada && <div className="text-[10px] text-muted-foreground">Actualizada {r.encuesta_actualizada}</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </TabsContent>


            <TabsContent value="seguro" className="space-y-3 mt-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">{rows.length} participante(s)</p>
                <Button size="sm" variant="outline" onClick={exportSeguro}>
                  <Download className="w-3.5 h-3.5 mr-1.5" /> CSV
                </Button>
              </div>
              {missingSeguro.length > 0 && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5 text-xs flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  <span>{missingSeguro.length} participante(s) sin documento o contacto de emergencia.</span>
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left py-1.5 px-2">Nombre</th>
                      <th className="text-left py-1.5 px-2">Documento</th>
                      <th className="text-left py-1.5 px-2">Obra social</th>
                      <th className="text-left py-1.5 px-2">Tel. emergencia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(r => (
                      <tr key={r.reservation_id} className="border-b border-border/50">
                        <td className="py-1.5 px-2 font-medium">
                          {r.nombre} {r.apellido}
                          {r.is_external && <Badge variant="outline" className="ml-1 text-[9px]">externo</Badge>}
                        </td>
                        <td className="py-1.5 px-2">{r.documento || <span className="text-amber-500">falta</span>}</td>
                        <td className="py-1.5 px-2">{r.obra_social || <span className="text-muted-foreground italic">—</span>}</td>
                        <td className="py-1.5 px-2">{r.contacto_emergencia_telefono || <span className="text-amber-500">falta</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default EventTripReports;
