import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, Plus, Trash2, Package } from "lucide-react";
import { formatPrice } from "@/lib/currency";
import { addonActivationError } from "@/lib/eventAddonDraft";

interface Addon {
  id: string;
  event_id: string;
  nombre: string;
  descripcion: string | null;
  precio: number;
  currency: string;
  tipo: string;
  categoria: string;
  aplica_a_paquetes: string[];
  max_por_participante: number | null;
  stock_total: number | null;
  activo: boolean;
  sort_order: number;
}

interface PackageOption {
  id: string;
  nombre: string;
  activo: boolean;
}

interface Props {
  eventId: string;
  eventCurrency: string;
}

const emptyDraft = (currency: string) => ({
  nombre: "",
  descripcion: "",
  precio: "",
  currency,
  tipo: "opcional",
  categoria: "general",
  aplica_a_paquetes: [] as string[],
  max_por_participante: "1",
  stock_total: "",
});

export const EventAddonsEditor = ({ eventId, eventCurrency }: Props) => {
  const [items, setItems] = useState<Addon[]>([]);
  const [packages, setPackages] = useState<PackageOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(emptyDraft(eventCurrency));
  const [editing, setEditing] = useState<{ id: string; nombre: string; descripcion: string; precio: string; max: string; stock: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data, error }, { data: pkgData }] = await Promise.all([
      supabase
        .from("event_addons" as any)
        .select("*")
        .eq("event_id", eventId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("event_packages" as any)
        .select("id, nombre, activo")
        .eq("event_id", eventId)
        .order("sort_order", { ascending: true }),
    ]);
    if (error) toast.error("Error al cargar extras");
    setItems(((data as unknown as Addon[]) || []).map((a) => ({ ...a, aplica_a_paquetes: a.aplica_a_paquetes || [] })));
    setPackages((pkgData as unknown as PackageOption[]) || []);
    setLoading(false);
  }, [eventId]);

  useEffect(() => { load(); }, [load]);

  const addAddon = async () => {
    if (!draft.nombre.trim()) {
      toast.error("Nombre obligatorio");
      return;
    }
    const precio = parseFloat(draft.precio || "0");
    if (isNaN(precio) || precio < 0) {
      toast.error("Precio inválido");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("event_addons" as any).insert({
      event_id: eventId,
      nombre: draft.nombre.trim(),
      descripcion: draft.descripcion.trim() || null,
      precio,
      currency: draft.currency,
      tipo: draft.tipo,
      categoria: draft.categoria,
      aplica_a_paquetes: draft.aplica_a_paquetes,
      max_por_participante: draft.max_por_participante ? parseInt(draft.max_por_participante) : 1,
      stock_total: draft.stock_total ? parseInt(draft.stock_total) : null,
      sort_order: items.length,
      // Always created inactive: activation is a separate, confirmed step with a positive sale price.
      activo: false,
    });
    setSaving(false);
    if (error) { toast.error("Error: " + error.message); return; }
    toast.success("Extra creado como inactivo");
    setDraft(emptyDraft(eventCurrency));
    load();
  };

  const saveEdit = async () => {
    if (!editing) return;
    const precio = parseFloat(editing.precio || "0");
    if (!editing.nombre.trim() || isNaN(precio) || precio < 0) { toast.error("Revisá nombre y precio"); return; }
    const current = items.find((x) => x.id === editing.id);
    if (current?.activo && current.tipo === "opcional" && precio <= 0) { toast.error("Un extra activo necesita precio de venta mayor a cero. Desactivalo primero."); return; }
    const patch = {
      nombre: editing.nombre.trim(), descripcion: editing.descripcion.trim() || null, precio,
      max_por_participante: editing.max ? parseInt(editing.max) : 1, stock_total: editing.stock ? parseInt(editing.stock) : null,
    };
    const { error } = await supabase.from("event_addons" as any).update(patch).eq("id", editing.id);
    if (error) { toast.error("Error: " + error.message); return; }
    setEditing(null);
    load();
  };

  const patchAddon = async (a: Addon, patch: Partial<Pick<Addon, "categoria" | "aplica_a_paquetes">>) => {
    const { error } = await supabase.from("event_addons" as any).update(patch).eq("id", a.id);
    if (error) { toast.error("Error: " + error.message); return; }
    setItems((old) => old.map((x) => x.id === a.id ? { ...x, ...patch } : x));
  };

  const toggleAddonPackage = (a: Addon, packageId: string) => {
    const current = a.aplica_a_paquetes || [];
    const next = current.includes(packageId)
      ? current.filter((id) => id !== packageId)
      : [...current, packageId];
    patchAddon(a, { aplica_a_paquetes: next });
  };

  const toggleDraftPackage = (packageId: string) => {
    setDraft((prev) => ({
      ...prev,
      aplica_a_paquetes: prev.aplica_a_paquetes.includes(packageId)
        ? prev.aplica_a_paquetes.filter((id) => id !== packageId)
        : [...prev.aplica_a_paquetes, packageId],
    }));
  };

  const toggleActive = async (a: Addon) => {
    if (!a.activo) {
      const reason = addonActivationError(a);
      if (reason) { toast.error(reason); return; }
      if (!confirm(`¿Activar "${a.nombre}" a ${formatPrice(a.precio, a.currency as any)} por unidad? Quedará visible con ese precio de venta.`)) return;
    }
    const { error } = await supabase.from("event_addons" as any)
      .update({ activo: !a.activo }).eq("id", a.id);
    if (error) { toast.error("Error: " + error.message); return; }
    load();
  };

  const remove = async (a: Addon) => {
    if (!confirm(`¿Eliminar "${a.nombre}"? Si ya hay participantes que lo contrataron no podrás eliminarlo.`)) return;
    const { error } = await supabase.from("event_addons" as any).delete().eq("id", a.id);
    if (error) { toast.error("No se puede eliminar: ya hay reservas con este extra."); return; }
    toast.success("Extra eliminado");
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Package className="w-4 h-4 text-violet-400" />
        <h4 className="text-sm font-heading uppercase tracking-wider">Extras del viaje</h4>
      </div>
      <p className="text-xs text-muted-foreground">
        Adicionales contratables por participante (habitación individual, alquiler de bicicleta, etc.).
        Se crean inactivos; activalos solo con un precio de venta aprobado. Sin precio, el participante lo ve "A cotizar" y puede marcar interés sin cargo.
      </p>

      {loading ? (
        <div className="flex justify-center py-4"><Loader2 className="w-4 h-4 animate-spin" /></div>
      ) : items.length === 0 ? (
        <p className="text-xs text-muted-foreground italic py-2">Sin extras configurados.</p>
      ) : (
        <div className="space-y-2">
          {items.map((a) => (
            <div key={a.id} className={`flex items-center gap-2 p-2 rounded-lg border border-border/50 ${a.activo ? "" : "opacity-50"}`}>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium">{a.nombre}</span>
                  <Badge variant="outline" className="text-[10px] h-5">{a.tipo}</Badge>
                  <Badge variant="outline" className="text-[10px] h-5 capitalize">{a.categoria || "general"}</Badge>
                  <span className="text-xs text-muted-foreground">{a.precio > 0 ? formatPrice(a.precio, a.currency as any) : "Precio pendiente"}</span>
                  {!a.activo && <Badge variant="outline" className="text-[10px] h-5">Inactivo</Badge>}
                  {a.stock_total != null && <span className="text-[10px] text-muted-foreground">stock: {a.stock_total}</span>}
                  {a.max_por_participante && a.max_por_participante > 1 && (
                    <span className="text-[10px] text-muted-foreground">máx/persona: {a.max_por_participante}</span>
                  )}
                </div>
                {a.descripcion && (
                  <details className="mt-1 text-xs text-muted-foreground">
                    <summary className="cursor-pointer">Descripción y condiciones</summary>
                    <p className="mt-2 whitespace-pre-line break-words">{a.descripcion}</p>
                  </details>
                )}
                {editing?.id === a.id ? (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Input aria-label="Nombre" className="col-span-2 h-8" value={editing.nombre} onChange={(e) => setEditing({ ...editing, nombre: e.target.value })} />
                    <Textarea aria-label="Descripción" className="col-span-2" rows={2} value={editing.descripcion} onChange={(e) => setEditing({ ...editing, descripcion: e.target.value })} />
                    <Input aria-label="Precio de venta al participante" type="number" className="h-8" value={editing.precio} onChange={(e) => setEditing({ ...editing, precio: e.target.value })} placeholder="Precio de venta" />
                    <Input aria-label="Máximo por persona" type="number" className="h-8" value={editing.max} onChange={(e) => setEditing({ ...editing, max: e.target.value })} />
                    <Input aria-label="Stock total" type="number" className="h-8" value={editing.stock} onChange={(e) => setEditing({ ...editing, stock: e.target.value })} placeholder="Sin límite" />
                    <div className="flex gap-1"><Button size="sm" onClick={saveEdit}>Guardar</Button><Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button></div>
                  </div>
                ) : (
                  <Button size="sm" variant="ghost" className="h-6 px-1 text-[11px]" onClick={() => setEditing({ id: a.id, nombre: a.nombre, descripcion: a.descripcion ?? "", precio: a.precio ? String(a.precio) : "", max: String(a.max_por_participante ?? 1), stock: a.stock_total != null ? String(a.stock_total) : "" })}>Editar</Button>
                )}
                <div className="mt-2 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-muted-foreground">Categoría:</span>
                    <Select value={a.categoria || "general"} onValueChange={(v) => patchAddon(a, { categoria: v })}>
                      <SelectTrigger className="h-7 w-36 text-[11px]"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="general">General</SelectItem>
                        <SelectItem value="gastronomia">Gastronomía</SelectItem>
                        <SelectItem value="alojamiento">Alojamiento</SelectItem>
                        <SelectItem value="transporte">Transporte</SelectItem>
                        <SelectItem value="servicio">Servicio</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground mb-1">
                      Paquetes: {a.aplica_a_paquetes?.length ? "sólo seleccionados" : "todos"}
                    </p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      {packages.map((p) => (
                        <label key={p.id} className="flex items-center gap-1 text-[10px] text-muted-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            checked={(a.aplica_a_paquetes || []).includes(p.id)}
                            onChange={() => toggleAddonPackage(a, p.id)}
                          />
                          {p.nombre}{!p.activo ? " (inactivo)" : ""}
                        </label>
                      ))}
                    </div>
                    <p className="text-[9px] text-muted-foreground mt-1">
                      Si no marcás ninguno, el extra queda disponible para todos los paquetes.
                    </p>
                  </div>
                </div>
              </div>
              <Switch checked={a.activo} onCheckedChange={() => toggleActive(a)} />
              <Button size="icon" variant="ghost" onClick={() => remove(a)} className="h-7 w-7">
                <Trash2 className="w-3.5 h-3.5 text-destructive" />
              </Button>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-lg border border-border/50 p-3 space-y-2 bg-muted/20">
        <p className="text-xs font-medium">Agregar extra</p>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1 col-span-2">
            <Label className="text-xs">Nombre *</Label>
            <Input value={draft.nombre} onChange={(e) => setDraft({ ...draft, nombre: e.target.value })} placeholder="Ej: Habitación individual" />
          </div>
          <div className="space-y-1 col-span-2">
            <Label className="text-xs">Descripción</Label>
            <Textarea rows={2} value={draft.descripcion} onChange={(e) => setDraft({ ...draft, descripcion: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Precio de venta al participante</Label>
            <Input type="number" value={draft.precio} onChange={(e) => setDraft({ ...draft, precio: e.target.value })} placeholder="Vacío = pendiente" />
            <p className="text-[10px] text-muted-foreground">No cargues acá el costo del proveedor.</p>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Moneda</Label>
            <Select value={draft.currency} onValueChange={(v) => setDraft({ ...draft, currency: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ARS">ARS</SelectItem>
                <SelectItem value="USD">USD</SelectItem>
                <SelectItem value="EUR">EUR</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Tipo</Label>
            <Select value={draft.tipo} onValueChange={(v) => setDraft({ ...draft, tipo: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="opcional">Opcional</SelectItem>
                <SelectItem value="incluido">Incluido</SelectItem>
                <SelectItem value="obligatorio">Obligatorio</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Categoría</Label>
            <Select value={draft.categoria} onValueChange={(v) => setDraft({ ...draft, categoria: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="general">General</SelectItem>
                <SelectItem value="gastronomia">Gastronomía</SelectItem>
                <SelectItem value="alojamiento">Alojamiento</SelectItem>
                <SelectItem value="transporte">Transporte</SelectItem>
                <SelectItem value="servicio">Servicio</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Máx. por persona</Label>
            <Input type="number" value={draft.max_por_participante} onChange={(e) => setDraft({ ...draft, max_por_participante: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Stock total (opcional)</Label>
            <Input type="number" value={draft.stock_total} onChange={(e) => setDraft({ ...draft, stock_total: e.target.value })} placeholder="Sin límite" />
          </div>
          <div className="space-y-1 col-span-2 rounded-md border border-border/40 p-2">
            <Label className="text-xs">Disponible para paquetes</Label>
            <p className="text-[10px] text-muted-foreground">Sin selección = todos los paquetes.</p>
            <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1">
              {packages.map((p) => (
                <label key={p.id} className="flex items-center gap-1 text-[10px] text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.aplica_a_paquetes.includes(p.id)}
                    onChange={() => toggleDraftPackage(p.id)}
                  />
                  {p.nombre}{!p.activo ? " (inactivo)" : ""}
                </label>
              ))}
            </div>
          </div>
        </div>
        <Button size="sm" onClick={addAddon} disabled={saving} className="gap-1 w-full">
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          Agregar extra
        </Button>
      </div>
    </div>
  );
};

export default EventAddonsEditor;
