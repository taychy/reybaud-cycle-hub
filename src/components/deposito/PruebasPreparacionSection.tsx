import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, PackageCheck, Tag } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { formatVariante } from "@/lib/productQr";
import { estadoCambioLabel } from "@/lib/cambios";
import {
  agruparPruebasPorAlumno,
  conNombresDePrueba,
  esPruebaParaPreparar,
  filtrarPruebasPreparacion,
  nombreProductoPrueba,
  puedeMarcarPruebaPreparada,
  pruebaPreparacionLabelData,
  type PruebaLabelData,
  type PruebaNombre,
  type PruebaPreparacion,
} from "@/lib/pruebasPreparacion";
import PruebaLabelsDialog from "@/components/deposito/PruebaLabelsDialog";

const salidaRegistrada = (p: PruebaPreparacion & { stock_descontado_at?: string | null }) =>
  Boolean(p.prueba_salida_at || p.stock_descontado_at);

interface Props {
  search?: string;
  focusId?: string;
  onUpdated?: () => void;
}

const PruebasPreparacionSection = ({ search = "", focusId, onUpdated }: Props) => {
  const [items, setItems] = useState<PruebaPreparacion[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [labelTargets, setLabelTargets] = useState<PruebaLabelData[] | null>(null);
  const { toast } = useToast();

  const load = async () => {
    setLoading(true);
    // El rol depósito no lee fichas de alumnos: el nombre llega por una
    // función de solo lectura que devuelve únicamente id de prueba + nombre.
    setFailed(false);
    const query = supabase.from("store_cambios" as any)
      .select("*, producto:store_products!store_cambios_producto_id_fkey(name)")
      .eq("tipo", "prueba")
      .order("created_at", { ascending: true });
    const [{ data, error }, { data: nombres, error: nombresError }] = await Promise.all([
      focusId ? query.eq("id", focusId) : query,
      supabase.rpc("deposito_pruebas_activas_nombres" as any),
    ]);
    if (error) {
      setLoading(false);
      setFailed(true);
      toast({ title: "No se pudieron cargar las pruebas", description: error.message, variant: "destructive" });
      return;
    }
    if (nombresError) {
      toast({ title: "No se pudieron cargar los nombres", description: "Las pruebas se muestran sin nombre. Actualizá la página para reintentar.", variant: "destructive" });
    }
    const rows = conNombresDePrueba(
      ((data as unknown as PruebaPreparacion[]) || []).filter(esPruebaParaPreparar),
      (nombres as unknown as PruebaNombre[] | null) || [],
    );
    setItems(rows);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const visibleItems = useMemo(() => focusId ? items.filter(p => p.id === focusId) : filtrarPruebasPreparacion(items, search), [items, search, focusId]);
  const groups = useMemo(() => agruparPruebasPorAlumno(visibleItems), [visibleItems]);

  const marcarPreparada = async (prueba: PruebaPreparacion) => {
    if (salidaRegistrada(prueba) || !puedeMarcarPruebaPreparada(prueba)) {
      toast({ title: "Esta prueba ya fue preparada o cerrada", variant: "destructive" });
      return;
    }
    setBusy(prueba.id);
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      setBusy(null);
      toast({ title: "No se pudo verificar tu sesión", description: "Volvé a iniciar sesión e intentá otra vez.", variant: "destructive" });
      return;
    }
    const preparadoAt = new Date().toISOString();
    const { data, error } = await supabase
      .from("store_cambios" as any)
      .update({ preparado_at: preparadoAt, preparado_por: authData.user.id } as any)
      .eq("id", prueba.id)
      .eq("tipo", "prueba")
      .or("prueba_resultado.is.null,prueba_resultado.eq.pendiente")
      .is("preparado_at", null)
      .is("prueba_salida_at", null)
      .is("stock_descontado_at", null)
      .is("prueba_cierre_at", null)
      .is("cerrado_at", null)
      .not("estado", "in", "(entregado,cancelado,rechazado,devolucion_solicitada)")
      .select("id, preparado_at, preparado_por");
    setBusy(null);
    if (error) {
      toast({ title: "No se pudo marcar la prueba", description: error.message, variant: "destructive" });
      return;
    }
    const updated = (data as Partial<PruebaPreparacion>[] | null)?.[0];
    if (!updated) {
      toast({ title: "La prueba cambió mientras la preparabas", description: "No se modificó nada. La lista se actualizó.", variant: "destructive" });
      await load();
      onUpdated?.();
      return;
    }
    setItems((previous) => previous.map((row) => row.id === prueba.id ? { ...row, ...updated } : row));
    onUpdated?.();
    toast({ title: "Prueba preparada", description: "Sólo se registró la preparación de esta prenda. No se cobró ni se descontó stock." });
  };

  if (loading) {
    return (
      <section className="rounded-xl border border-border bg-card p-4">
        <p className="text-sm text-muted-foreground">Cargando pruebas para preparar...</p>
      </section>
    );
  }
  if (failed) return <Button variant="outline" onClick={() => void load()}>Volver a cargar pruebas</Button>;
  if (focusId && !visibleItems.length) return <p className="p-3 text-sm text-muted-foreground">Esta prueba ya no está activa.</p>;
  if (!items.length) return null;

  return (
    <>
      <section className="rounded-xl border border-amber-500/30 bg-amber-500/5 overflow-hidden">
        {!focusId && <div className="p-4 border-b border-border flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-heading font-bold uppercase tracking-wider">Pruebas para preparar</h2>
              <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/40">PRUEBA · NO COBRAR</Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Prendas directas o vinculadas, agrupadas por alumno. No generan pedidos, cobros ni movimientos de stock.
            </p>
          </div>
          <Badge variant="outline">{visibleItems.length} prenda{visibleItems.length === 1 ? "" : "s"}</Badge>
        </div>}

        {!groups.length ? (
          <p className="p-4 text-sm text-muted-foreground">No hay pruebas que coincidan con la búsqueda.</p>
        ) : (
          <div className="p-3 space-y-3">
            {groups.map((group) => (
              <div key={group.key} className="rounded-lg border border-border bg-background/50 overflow-hidden">
                <div className="p-3 border-b border-border flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <p className="font-semibold text-sm">{group.alumnoNombre}</p>
                    <p className="text-[11px] text-muted-foreground">{group.items.length} prenda{group.items.length === 1 ? "" : "s"} en prueba</p>
                  </div>
                  {!focusId && <Button size="sm" variant="outline" onClick={() => setLabelTargets(group.items.map(pruebaPreparacionLabelData))}>
                    <Tag className="w-4 h-4 mr-1" /> Generar todas ({group.items.length})
                  </Button>}
                </div>

                <div className="divide-y divide-border">
                  {group.items.map((prueba) => {
                    const preparada = Boolean(prueba.preparado_at);
                    const revisarSalida = !preparada && salidaRegistrada(prueba);
                    const vinculada = Boolean(prueba.order_id || prueba.compra_id || prueba.preorder_id);
                    return (
                      <div key={prueba.id} className="p-3 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-medium text-sm break-words">{nombreProductoPrueba(prueba)}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">{formatVariante(prueba.variante_origen)}</p>
                            {prueba.comentario && (
                              <p className="text-xs text-muted-foreground mt-1"><span className="font-medium">Nota logística:</span> {prueba.comentario}</p>
                            )}
                          </div>
                          <Badge className="bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">NO COBRAR</Badge>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {!revisarSalida && <Badge variant="outline">{estadoCambioLabel(prueba.estado as any)}</Badge>}
                          <Badge variant="outline" className={preparada ? "border-green-500/40 text-green-400" : "border-amber-500/40 text-amber-400"}>
                            {preparada ? "Preparada" : revisarSalida ? "A confirmar" : "Pendiente de preparar"}
                          </Badge>
                          <Badge variant="outline">{vinculada ? "Vinculada" : "Directa"}</Badge>
                        </div>
                        {revisarSalida && <p className="text-sm text-amber-400">
                          Hay una salida de prueba sin registro de armado. Verificá dónde está la prenda antes de volver a separarla.
                        </p>}
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" variant="outline" onClick={() => setLabelTargets([pruebaPreparacionLabelData(prueba)])}>
                            <Tag className="w-4 h-4 mr-1" /> {preparada ? "Reimprimir etiqueta" : "Etiqueta individual"}
                          </Button>
                          {!revisarSalida && puedeMarcarPruebaPreparada(prueba) && (
                            <Button size="sm" disabled={busy === prueba.id} onClick={() => marcarPreparada(prueba)}>
                              {busy === prueba.id ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <PackageCheck className="w-4 h-4 mr-1" />}
                              Marcar preparada
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <PruebaLabelsDialog
        open={Boolean(labelTargets?.length)}
        onOpenChange={(open) => { if (!open) setLabelTargets(null); }}
        labels={labelTargets || []}
      />
    </>
  );
};

export default function PruebasPreparacion(props: Props) {
  return <PruebasPreparacionSection key={props.focusId || "all"} {...props} />;
}
