import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Users, Search, Phone } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { Tables } from "@/integrations/supabase/types";
import { coachGroupOptions, filterCoachStudents } from "@/lib/coachStudentFilters";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type Alumno = Pick<Tables<"alumnos">, "id" | "nombre" | "apellido" | "grupo" | "email">;

const emergencyFields = "contacto_emergencia_nombre,contacto_emergencia_relacion,contacto_emergencia_telefono,contacto_emergencia_nombre_2,contacto_emergencia_relacion_2,contacto_emergencia_telefono_2,obra_social_nombre,obra_social_plan,obra_social_numero_socio,condicion_medica" as const;

async function loadEmergency(student: Alumno, signal: AbortSignal) {
  if (!student.grupo) throw new Error("Sin grupo");
  const { data, error } = await supabase.from("alumnos")
    .select(emergencyFields)
    .eq("id", student.id)
    .eq("grupo", student.grupo)
    .eq("estado", "activo")
    .abortSignal(signal)
    .maybeSingle();
  if (error || !data) throw new Error("Ficha no disponible");
  return data;
}

function dialNumber(phone?: string | null) {
  const value = phone?.trim() || "";
  if (!/^\+?[\d\s().-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, "");
  return digits.length >= 6 && digits.length <= 15 ? (value.startsWith("+") ? "+" : "") + digits : null;
}

function EmergencyDetails({ student }: { student: Alumno }) {
  const [details, setDetails] = useState<Awaited<ReturnType<typeof loadEmergency>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      controller.abort();
      setFailed(true);
    }, 10000);
    loadEmergency(student, controller.signal)
      .then(data => { if (!controller.signal.aborted) setDetails(data); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => window.clearTimeout(timeout));
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [student, attempt]);

  if (failed) return <div role="alert" className="space-y-2">
    <p>No pudimos consultar la ficha. Pedí ayuda al personal del parque o a coordinación.</p>
    <Button onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Reintentar</Button>
  </div>;
  if (!details) return <p role="status">Consultando contactos…</p>;

  const contacts = [
    [details.contacto_emergencia_nombre, details.contacto_emergencia_relacion, details.contacto_emergencia_telefono],
    [details.contacto_emergencia_nombre_2, details.contacto_emergencia_relacion_2, details.contacto_emergencia_telefono_2],
  ];
  const coverage = [details.obra_social_nombre, details.obra_social_plan].filter(Boolean).join(" · ");
  return <div className="space-y-3 break-words">
    {!contacts.some(([, , phone]) => dialNumber(phone)) && (
      <p role="status" className="font-medium">Sin teléfono de emergencia disponible para llamar. Consultá a coordinación.</p>
    )}
    {contacts.map(([name, relationship, phone], index) => {
      if (!name?.trim() && !relationship?.trim() && !phone?.trim()) return null;
      const number = dialNumber(phone);
      return <div key={index} className="rounded-lg border p-3 space-y-2">
        <p className="font-semibold">{name?.trim() || "Contacto " + (index + 1)}{relationship && " · " + relationship}</p>
        {number ? <Button asChild className="min-h-12 w-full whitespace-normal h-auto">
          <a href={"tel:" + number}><Phone aria-hidden="true" className="mr-2 h-4 w-4 shrink-0" />Llamar al {phone}</a>
        </Button> : <p>{phone?.trim() || "Sin teléfono registrado"}</p>}
      </div>;
    })}
    <dl className="space-y-1 text-sm">
      <dt className="font-semibold">Cobertura médica</dt>
      <dd>{coverage || "Sin informar"}</dd>
      {details.obra_social_numero_socio && <><dt className="font-semibold">N.º de afiliado</dt><dd>{details.obra_social_numero_socio}</dd></>}
      <dt className="font-semibold">Información médica declarada</dt>
      <dd className="whitespace-pre-wrap">{details.condicion_medica?.trim() || "Sin informar"}</dd>
    </dl>
  </div>;
}

function EmergencyButton({ student }: { student: Alumno }) {
  const fullName = [student.nombre, student.apellido].filter(Boolean).join(" ");
  return <Dialog>
    <DialogTrigger asChild>
      <Button variant="outline" className="min-h-11 border-destructive/50 text-foreground" aria-label={"Emergencia de " + fullName}>
        <Phone aria-hidden="true" className="mr-2 h-4 w-4 text-destructive" />Emergencia
      </Button>
    </DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto w-[94vw] max-w-md">
      <DialogHeader>
        <DialogTitle className="pr-5 break-words">{fullName} · {student.grupo}</DialogTitle>
        <DialogDescription>Solo para emergencias. Compartí los datos necesarios con el personal de salud.</DialogDescription>
      </DialogHeader>
      <p className="text-sm font-medium">En pista, pedí asistencia a la unidad de salud del parque.</p>
      <EmergencyDetails student={student} />
    </DialogContent>
  </Dialog>;
}

const CoachAlumnos = () => {
  const navigate = useNavigate();
  const [alumnos, setAlumnos] = useState<Alumno[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [coachGrupos, setCoachGrupos] = useState<string[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);

  useEffect(() => {
    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return; // ProtectedRoute handles redirect

      const { data: coach } = await supabase
        .from("coaches")
        .select("grupos")
        .eq("user_id", session.user.id)
        .eq("estado", "activo")
        .single();

      const grupos = coach?.grupos || [];
      setCoachGrupos(grupos);

      if (grupos.length > 0) {
        const { data } = await supabase
          .from("alumnos")
          .select("id,nombre,apellido,grupo,email")
          .in("grupo", grupos)
          .eq("estado", "activo")
          .order("nombre");
        setAlumnos(data || []);
      }
      setLoading(false);
    };
    init();
  }, [navigate]);

  const groups = coachGroupOptions(coachGrupos);
  const filtered = filterCoachStudents(alumnos, selectedGroup, search);

  return (
    <div className="min-h-screen bg-background p-4 max-w-lg mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Button variant="ghost" size="icon" onClick={() => navigate("/coach")}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <h1 className="text-xl font-heading font-bold text-foreground">Mis Alumnos</h1>
      </div>

      {coachGrupos.length > 0 && (
        <div className="flex gap-2 mb-4 flex-wrap" role="group" aria-label="Filtrar por grupo">
          <Button
            size="sm"
            variant={selectedGroup === null ? "default" : "secondary"}
            aria-pressed={selectedGroup === null}
            onClick={() => setSelectedGroup(null)}
          >Todos</Button>
          {groups.map(([key, label]) => (
            <Button
              key={key}
              size="sm"
              variant={selectedGroup === key ? "default" : "secondary"}
              aria-pressed={selectedGroup === key}
              onClick={() => setSelectedGroup(current => current === key ? null : key)}
            >{label}</Button>
          ))}
        </div>
      )}

      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Buscar alumno..."
          aria-label="Buscar alumno por nombre o email"
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {!loading && (
        <p className="text-sm text-muted-foreground mb-2" role="status">
          {filtered.length} alumno{filtered.length !== 1 ? "s" : ""}
        </p>
      )}

      {loading ? (
        <p className="text-center text-muted-foreground py-8">Cargando...</p>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <Users className="w-12 h-12 mx-auto mb-3 opacity-50" />
          <p>No se encontraron alumnos</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(a => (
            <Card key={a.id}>
              <CardContent className="p-3 flex flex-wrap gap-2 items-center justify-between">
                <div className="min-w-0 basis-36 flex-grow break-words">
                  <p className="font-medium text-foreground">{a.nombre} {a.apellido || ""}</p>
                  <p className="text-sm text-muted-foreground break-words">{a.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="shrink-0">{a.grupo}</Badge>
                  <EmergencyButton student={a} />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default CoachAlumnos;
