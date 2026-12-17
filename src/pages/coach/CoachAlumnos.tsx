import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Users, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { Tables } from "@/integrations/supabase/types";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EquipmentSummary } from "@/components/equipment/EquipmentSummary";
import { coachGroupOptions, filterCoachStudents } from "@/lib/coachStudentFilters";

type Alumno = Tables<"alumnos">;

const CoachAlumnos = () => {
  const navigate = useNavigate();
  const [alumnos, setAlumnos] = useState<Alumno[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [coachGrupos, setCoachGrupos] = useState<string[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [equipAlumno, setEquipAlumno] = useState<Alumno | null>(null);

  useEffect(() => {
    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return; // ProtectedRoute handles redirect

      const { data: coach } = await supabase
        .from("coaches")
        .select("grupos")
        .eq("user_id", session.user.id)
        .single();

      const grupos = coach?.grupos || [];
      setCoachGrupos(grupos);

      if (grupos.length > 0) {
        const { data } = await supabase
          .from("alumnos")
          .select("*")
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
              <CardContent className="p-3 flex items-center justify-between">
                <div className="min-w-0 flex-1 pr-3">
                  <p className="font-medium text-foreground">{a.nombre} {a.apellido || ""}</p>
                  <p className="text-sm text-muted-foreground break-words">{a.email}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Badge variant="outline">{a.grupo}</Badge>
                  <Button variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={() => setEquipAlumno(a)}>Equipamiento</Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!equipAlumno} onOpenChange={(o) => { if (!o) setEquipAlumno(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{equipAlumno?.nombre} {equipAlumno?.apellido || ""}</DialogTitle>
            <DialogDescription>Lo que el alumno marcó en «Mi equipamiento». Solo lectura.</DialogDescription>
          </DialogHeader>
          {equipAlumno && <EquipmentSummary alumnoId={equipAlumno.id} />}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CoachAlumnos;
