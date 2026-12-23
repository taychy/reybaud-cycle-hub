import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Pencil, ShieldCheck, ShieldAlert, Zap, GraduationCap, Plane, ShoppingBag, AlertTriangle, Smartphone, Banknote, ArrowLeftRight, Hand } from "lucide-react";
import { toast } from "sonner";
import { formatPrice } from "@/lib/currency";
import { anioFiscal, formatArsCentavos, rangoFiscal } from "@/lib/fiscalPeriodos";
import { MONOTRIBUTO_CATEGORIAS, getTopeByCategoria } from "@/lib/monotributo";

interface Emisor {
  id: string;
  nombre_fiscal: string;
  cuit: string;
  punto_venta: number;
  activo: boolean;
  tiene_credenciales?: boolean;
  es_predeterminado?: boolean;
  facturacion_automatica?: boolean;
  limite_anual_ars?: number | null;
  categoria_monotributo?: string | null;
  auto_facturar_origenes?: string[] | null;
  logo_url?: string | null;
  domicilio_comercial?: string | null;
  condicion_iva?: string | null;
  inicio_actividades?: string | null;
  email_contacto?: string | null;
  telefono_contacto?: string | null;
  website?: string | null;
  ingresos_brutos?: string | null;
}


export type OrigenAuto = "app_online" | "manual_admin" | "efectivo" | "transferencia";

const ORIGENES: { key: OrigenAuto; label: string; desc: string; icon: typeof Smartphone }[] = [
  { key: "app_online", label: "Pagos online por la app", desc: "Mercado Pago / tarjeta desde el checkout del alumno", icon: Smartphone },
  { key: "manual_admin", label: "Cargas manuales del admin", desc: "Pagos que vos registrás desde el panel", icon: Hand },
  { key: "efectivo", label: "Efectivo confirmado", desc: "Pagos en efectivo informados y validados", icon: Banknote },
  { key: "transferencia", label: "Transferencias informadas", desc: "Transferencias bancarias validadas", icon: ArrowLeftRight },
];

const DEFAULT_ORIGENES: OrigenAuto[] = ["app_online", "manual_admin", "efectivo", "transferencia"];

interface Facturado {
  emisor_id: string;
  facturado_anual: number;
  porcentaje_uso: number | null;
  cupo_disponible: number | null;
  limite_anual_ars: number | null;
  facturado_calendario?: number | null;
  calendario_desde?: string | null;
  periodo_12m_desde?: string | null;
  periodo_hasta?: string | null;
}

type Segmento = "escuela" | "viajes" | "tienda";

interface SegmentoConfig {
  emisor_id: string;
  segmento: Segmento;
  habilitado: boolean;
}

const SEGMENTOS: { key: Segmento; label: string; icon: typeof GraduationCap }[] = [
  { key: "escuela", label: "Escuela", icon: GraduationCap },
  { key: "viajes", label: "Viajes", icon: Plane },
  { key: "tienda", label: "Tienda", icon: ShoppingBag },
];

interface BillingEmisoresProps {
  onDataChange?: () => void;
}

export function BillingEmisores({ onDataChange }: BillingEmisoresProps = {}) {
  const [emisores, setEmisores] = useState<Emisor[]>([]);
  const [facturados, setFacturados] = useState<Map<string, Facturado>>(new Map());
  const [configs, setConfigs] = useState<SegmentoConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Emisor | null>(null);
  const [form, setForm] = useState({
    nombre_fiscal: "",
    cuit: "",
    punto_venta: "1",
    cert_pem: "",
    key_pem: "",
    limite_anual_ars: "",
    categoria_monotributo: "",
    logo_url: "",
    domicilio_comercial: "",
    condicion_iva: "Monotributista",
    inicio_actividades: "",
    email_contacto: "",
    telefono_contacto: "",
    website: "",
    ingresos_brutos: "",
  });
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    const [emisoresRes, facturadosRes, configsRes] = await Promise.all([
      supabase.from("emisores_fiscales").select("id, nombre_fiscal, cuit, punto_venta, activo, tiene_credenciales, es_predeterminado, facturacion_automatica, limite_anual_ars, categoria_monotributo, auto_facturar_origenes, logo_url, domicilio_comercial, condicion_iva, inicio_actividades, email_contacto, telefono_contacto, website, ingresos_brutos").order("created_at", { ascending: true }),
      supabase.from("emisor_facturado_anual" as any).select("*"),
      supabase.from("emisor_segmento_config" as any).select("emisor_id, segmento, habilitado"),
    ]);

    setEmisores((emisoresRes.data as any[]) || []);

    const map = new Map<string, Facturado>();
    ((facturadosRes.data as any[]) || []).forEach((f) => map.set(f.emisor_id, f));
    setFacturados(map);

    setConfigs(((configsRes.data as any[]) || []) as SegmentoConfig[]);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const emptyForm = {
    nombre_fiscal: "", cuit: "", punto_venta: "1", cert_pem: "", key_pem: "",
    limite_anual_ars: "", categoria_monotributo: "",
    logo_url: "", domicilio_comercial: "", condicion_iva: "Monotributista",
    inicio_actividades: "", email_contacto: "", telefono_contacto: "",
    website: "", ingresos_brutos: "",
  };

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (e: Emisor) => {
    setEditing(e);
    setForm({
      nombre_fiscal: e.nombre_fiscal,
      cuit: e.cuit,
      punto_venta: String(e.punto_venta),
      cert_pem: "",
      key_pem: "",

      limite_anual_ars: e.limite_anual_ars ? String(e.limite_anual_ars) : "",
      categoria_monotributo: e.categoria_monotributo || "",
      logo_url: e.logo_url || "",
      domicilio_comercial: e.domicilio_comercial || "",
      condicion_iva: e.condicion_iva || "Monotributista",
      inicio_actividades: e.inicio_actividades || "",
      email_contacto: e.email_contacto || "",
      telefono_contacto: e.telefono_contacto || "",
      website: e.website || "",
      ingresos_brutos: e.ingresos_brutos || "",
    });
    setDialogOpen(true);
  };

  const handleCategoriaChange = (cat: string) => {
    const tope = getTopeByCategoria(cat);
    setForm((prev) => ({
      ...prev,
      categoria_monotributo: cat,
      limite_anual_ars: tope && !prev.limite_anual_ars ? String(tope) : prev.limite_anual_ars,
    }));
  };

  const handleLogoUpload = async (file: File) => {
    const ext = file.name.split(".").pop();
    const path = `${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("emisor-logos").upload(path, file, { upsert: true });
    if (error) { toast.error("Error al subir logo"); return; }
    const { data } = supabase.storage.from("emisor-logos").getPublicUrl(path);
    setForm((prev) => ({ ...prev, logo_url: data.publicUrl }));
    toast.success("Logo subido");
  };

  const handleSave = async () => {
    if (!form.nombre_fiscal.trim() || !form.cuit.trim()) {
      toast.error("Completá nombre fiscal y CUIT");
      return;
    }
    setSubmitting(true);
    try {
      const payload: any = {
        nombre_fiscal: form.nombre_fiscal.trim(),
        cuit: form.cuit.trim(),
        punto_venta: parseInt(form.punto_venta) || 1,
        limite_anual_ars: form.limite_anual_ars.trim() ? Number(form.limite_anual_ars) : null,
        categoria_monotributo: form.categoria_monotributo || null,
        logo_url: form.logo_url.trim() || null,
        domicilio_comercial: form.domicilio_comercial.trim() || null,
        condicion_iva: form.condicion_iva.trim() || null,
        inicio_actividades: form.inicio_actividades || null,
        email_contacto: form.email_contacto.trim() || null,
        telefono_contacto: form.telefono_contacto.trim() || null,
        website: form.website.trim() || null,
        ingresos_brutos: form.ingresos_brutos.trim() || null,
      };
      // Solo escribir cert/key si el admin pegó valores nuevos (no se leen del server).
      if (form.cert_pem.trim()) payload.cert_pem = form.cert_pem.trim();
      if (form.key_pem.trim()) payload.key_pem = form.key_pem.trim();


      let emisorId = editing?.id;
      if (editing) {
        const { error } = await supabase
          .from("emisores_fiscales")
          .update(payload as any)
          .eq("id", editing.id);
        if (error) throw error;
        toast.success("Emisor actualizado");
      } else {
        const { data, error } = await supabase
          .from("emisores_fiscales")
          .insert(payload as any)
          .select("id")
          .single();
        if (error) throw error;
        emisorId = (data as any)?.id;
        // Sembrar las 3 configuraciones de segmento (deshabilitadas por defecto)
        if (emisorId) {
          await supabase.from("emisor_segmento_config" as any).insert(
            SEGMENTOS.map((s) => ({ emisor_id: emisorId, segmento: s.key, habilitado: false })) as any
          );
        }
        toast.success("Emisor creado");
      }

      setDialogOpen(false);
      await load();
      onDataChange?.();
    } catch (err) {
      console.error(err);
      toast.error("Error al guardar");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (emisor: Emisor) => {
    await supabase
      .from("emisores_fiscales")
      .update({ activo: !emisor.activo } as any)
      .eq("id", emisor.id);
    await load();
    onDataChange?.();
  };

  // Dialog para elegir orígenes al activar facturación automática
  const [autoDialogEmisor, setAutoDialogEmisor] = useState<Emisor | null>(null);
  const [autoOrigenes, setAutoOrigenes] = useState<OrigenAuto[]>(DEFAULT_ORIGENES);

  const handleAutoToggle = (emisor: Emisor) => {
    if (emisor.facturacion_automatica) {
      // Desactivar: directo, sin diálogo
      supabase
        .from("emisores_fiscales")
        .update({ facturacion_automatica: false } as any)
        .eq("id", emisor.id)
        .then(() => {
          toast.success("Facturación automática desactivada");
          load();
          onDataChange?.();
        });
      return;
    }
    // Activar: abrir diálogo con orígenes
    const current = (emisor.auto_facturar_origenes && emisor.auto_facturar_origenes.length > 0
      ? emisor.auto_facturar_origenes
      : DEFAULT_ORIGENES) as OrigenAuto[];
    setAutoOrigenes(current);
    setAutoDialogEmisor(emisor);
  };

  const confirmAutoActivacion = async () => {
    if (!autoDialogEmisor) return;
    if (autoOrigenes.length === 0) {
      toast.error("Elegí al menos un tipo de pago a facturar");
      return;
    }
    const { error } = await supabase
      .from("emisores_fiscales")
      .update({
        facturacion_automatica: true,
        auto_facturar_origenes: autoOrigenes,
      } as any)
      .eq("id", autoDialogEmisor.id);
    if (error) {
      toast.error("Error al activar");
      return;
    }
    toast.success("Facturación automática activada");
    setAutoDialogEmisor(null);
    await load();
    onDataChange?.();
  };

  const editAutoOrigenes = (emisor: Emisor) => {
    const current = (emisor.auto_facturar_origenes && emisor.auto_facturar_origenes.length > 0
      ? emisor.auto_facturar_origenes
      : DEFAULT_ORIGENES) as OrigenAuto[];
    setAutoOrigenes(current);
    setAutoDialogEmisor(emisor);
  };


  const toggleSegmento = async (emisorId: string, segmento: Segmento, current: boolean) => {
    const existing = configs.find((c) => c.emisor_id === emisorId && c.segmento === segmento);
    if (existing) {
      await supabase
        .from("emisor_segmento_config" as any)
        .update({ habilitado: !current } as any)
        .eq("emisor_id", emisorId)
        .eq("segmento", segmento);
    } else {
      await supabase.from("emisor_segmento_config" as any).insert({
        emisor_id: emisorId,
        segmento,
        habilitado: !current,
      } as any);
    }
    await load();
    onDataChange?.();
  };

  const isHabilitado = (emisorId: string, segmento: Segmento) =>
    configs.find((c) => c.emisor_id === emisorId && c.segmento === segmento)?.habilitado ?? false;

  const hasCerts = (e: Emisor) => !!e.tiene_credenciales;

  // Alertas: segmentos sin emisor habilitado
  const segmentosSinEmisor = SEGMENTOS.filter(
    (s) => !configs.some((c) => c.segmento === s.key && c.habilitado)
  );

  if (loading) return <div className="text-muted-foreground text-center py-8">Cargando...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-heading font-semibold text-muted-foreground uppercase tracking-wider">
          Emisores fiscales ({emisores.length})
        </h3>
        <Button size="sm" onClick={openNew}>
          <Plus className="w-4 h-4 mr-1" /> Nuevo emisor
        </Button>
      </div>

      {/* Alertas de segmentos sin cobertura */}
      {emisores.length > 0 && segmentosSinEmisor.length > 0 && (
        <div className="rounded-xl border border-orange-500/30 bg-orange-500/5 p-3 flex gap-2">
          <AlertTriangle className="w-4 h-4 text-orange-500 mt-0.5 shrink-0" />
          <div className="text-xs">
            <p className="font-semibold text-orange-500">Segmentos sin emisor habilitado:</p>
            <p className="text-muted-foreground mt-0.5">
              {segmentosSinEmisor.map((s) => s.label).join(", ")}. Las facturas de estos segmentos quedarán pendientes.
            </p>
          </div>
        </div>
      )}

      {emisores.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">
          No hay emisores configurados. Agregá al menos uno para poder facturar.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {emisores.map((e) => {
            const fact = facturados.get(e.id);
            const usoPct = fact?.porcentaje_uso ?? null;
            const overLimit = usoPct !== null && usoPct >= 90;
            const warnLimit = usoPct !== null && usoPct >= 75 && usoPct < 90;

            return (
              <div
                key={e.id}
                className={`rounded-xl border p-4 space-y-3 transition-colors ${
                  e.activo ? "border-border bg-card" : "border-border/50 bg-card/50 opacity-60"
                }`}
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground truncate">{e.nombre_fiscal}</p>
                    <p className="text-xs text-muted-foreground">CUIT: {e.cuit} · PV: {e.punto_venta}</p>
                    <div className="flex items-center gap-1 mt-1">
                      {hasCerts(e) ? (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5 text-green-500" />
                          <span className="text-xs text-green-500">Certificado AFIP cargado</span>
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="w-3.5 h-3.5 text-yellow-500" />
                          <span className="text-xs text-yellow-500">Sin certificado AFIP</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(e)}>
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Switch checked={e.activo} onCheckedChange={() => toggleActive(e)} />
                  </div>
                </div>

                {/* Cupo anual */}
                {e.limite_anual_ars ? (
                  <div className="space-y-1 pt-2 border-t border-border">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Cupo · últimos 12 meses</span>
                      <span className={`font-semibold ${overLimit ? "text-destructive" : warnLimit ? "text-orange-500" : "text-foreground"}`}>
                        {usoPct?.toFixed(1) ?? "0"}%
                      </span>
                    </div>
                    <Progress
                      value={Math.min(usoPct ?? 0, 100)}
                      className={overLimit ? "[&>div]:bg-destructive" : warnLimit ? "[&>div]:bg-orange-500" : ""}
                    />
                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                      <span>{formatArsCentavos(fact?.facturado_anual)}</span>
                      <span>de {formatArsCentavos(e.limite_anual_ars)} (tope)</span>
                    </div>
                    {fact?.cupo_disponible !== null && fact?.cupo_disponible !== undefined && (
                      <p className="text-[10px] text-muted-foreground">
                        Disponible: <span className="font-medium text-foreground">{formatArsCentavos(fact.cupo_disponible)}</span>
                      </p>
                    )}
                    {fact && (
                      <div className="pt-1 text-[10px] text-muted-foreground space-y-0.5">
                        <p>Neto últimos 12 meses: {rangoFiscal(fact.periodo_12m_desde, fact.periodo_hasta)}</p>
                        <p>
                          Neto año calendario {anioFiscal(fact.calendario_desde)} ({rangoFiscal(fact.calendario_desde, fact.periodo_hasta)}):{" "}
                          <span className="font-medium text-foreground">{formatArsCentavos(fact.facturado_calendario)}</span>
                          {" "}· informativo, no define el cupo
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="pt-2 border-t border-border">
                    <p className="text-[11px] text-muted-foreground">
                      Sin límite anual configurado. Editá el emisor para agregar el tope de tu categoría monotributo.
                    </p>
                  </div>
                )}

                {/* Auto-facturación */}
                {e.activo && (
                  <div className="space-y-1.5 pt-2 border-t border-border">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-muted-foreground" />
                        <span className="text-xs text-muted-foreground">Facturación automática</span>
                      </div>
                      <Switch
                        checked={!!e.facturacion_automatica}
                        onCheckedChange={() => handleAutoToggle(e)}
                        disabled={!hasCerts(e)}
                      />
                    </div>
                    {e.facturacion_automatica && (
                      <div className="flex flex-wrap items-center gap-1">
                        {((e.auto_facturar_origenes || DEFAULT_ORIGENES) as OrigenAuto[]).map((o) => {
                          const def = ORIGENES.find((x) => x.key === o);
                          if (!def) return null;
                          const Icon = def.icon;
                          return (
                            <span key={o} className="inline-flex items-center gap-1 rounded-md bg-primary/10 text-primary px-1.5 py-0.5 text-[10px]">
                              <Icon className="w-3 h-3" />
                              {def.label}
                            </span>
                          );
                        })}
                        <button
                          onClick={() => editAutoOrigenes(e)}
                          className="text-[10px] text-muted-foreground hover:text-primary underline ml-1"
                        >
                          editar
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {!hasCerts(e) && e.activo && (
                  <p className="text-[10px] text-yellow-500">
                    Cargá el certificado AFIP para habilitar facturación automática
                  </p>
                )}


                {/* Segmentos habilitados */}
                {e.activo && (
                  <div className="pt-2 border-t border-border space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Segmentos habilitados
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {SEGMENTOS.map((seg) => {
                        const Icon = seg.icon;
                        const enabled = isHabilitado(e.id, seg.key);
                        return (
                          <button
                            key={seg.key}
                            onClick={() => toggleSegmento(e.id, seg.key, enabled)}
                            disabled={overLimit}
                            className={`flex flex-col items-center gap-0.5 py-2 px-1 rounded-lg border text-[10px] font-medium transition-colors ${
                              enabled
                                ? "border-primary/40 bg-primary/10 text-primary"
                                : "border-border bg-background text-muted-foreground hover:border-border/80"
                            } ${overLimit ? "opacity-40 cursor-not-allowed" : "cursor-pointer"}`}
                            title={overLimit ? "Cupo anual al límite" : enabled ? `Deshabilitar ${seg.label}` : `Habilitar ${seg.label}`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{seg.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    {overLimit && (
                      <p className="text-[10px] text-destructive">
                        Este emisor superó el 90% del cupo. Deshabilitá segmentos o aumentá el límite.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-heading">
              {editing ? "Editar emisor" : "Nuevo emisor fiscal"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Nombre fiscal</label>
              <Input
                placeholder="Ej: Juan Pérez"
                value={form.nombre_fiscal}
                onChange={(e) => setForm({ ...form, nombre_fiscal: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">CUIT</label>
              <Input
                placeholder="Ej: 20-12345678-9"
                value={form.cuit}
                onChange={(e) => setForm({ ...form, cuit: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Punto de venta</label>
                <Input
                  type="number"
                  min={1}
                  value={form.punto_venta}
                  onChange={(e) => setForm({ ...form, punto_venta: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Categoría monotributo</label>
                <Select value={form.categoria_monotributo || "none"} onValueChange={(v) => handleCategoriaChange(v === "none" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sin categoría</SelectItem>
                    {MONOTRIBUTO_CATEGORIAS.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.label}{c.tope_anual_ars > 0 ? ` · ${formatPrice(c.tope_anual_ars, "ARS")}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Tope anual (ARS) · override manual</label>
              <Input
                type="number"
                min={0}
                placeholder="Se autocompleta con la categoría"
                value={form.limite_anual_ars}
                onChange={(e) => setForm({ ...form, limite_anual_ars: e.target.value })}
              />
              <p className="text-[10px] text-muted-foreground">
                Si elegís categoría, el tope se carga solo. Podés sobrescribirlo manualmente (ej: Responsable Inscripto sin tope = vacío).
              </p>
            </div>


            <div className="border-t border-border pt-4 space-y-3">
              <h4 className="text-sm font-semibold text-foreground">Branding y contacto (para PDF + email)</h4>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Logo</label>
                {form.logo_url && <img src={form.logo_url} alt="logo" className="h-12 object-contain bg-muted rounded p-1" />}
                <Input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleLogoUpload(f); }} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Condición IVA</label>
                  <Input value={form.condicion_iva} onChange={(e) => setForm({ ...form, condicion_iva: e.target.value })} placeholder="Monotributista" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Inicio actividades</label>
                  <Input type="date" value={form.inicio_actividades} onChange={(e) => setForm({ ...form, inicio_actividades: e.target.value })} />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Domicilio comercial</label>
                <Input value={form.domicilio_comercial} onChange={(e) => setForm({ ...form, domicilio_comercial: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Ingresos brutos</label>
                  <Input value={form.ingresos_brutos} onChange={(e) => setForm({ ...form, ingresos_brutos: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Web</label>
                  <Input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Email contacto</label>
                  <Input type="email" value={form.email_contacto} onChange={(e) => setForm({ ...form, email_contacto: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">WhatsApp (con cód. país)</label>
                  <Input value={form.telefono_contacto} onChange={(e) => setForm({ ...form, telefono_contacto: e.target.value })} placeholder="5491122334455" />
                </div>
              </div>
            </div>

            <div className="border-t border-border pt-4 space-y-1">
              <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                Certificado digital AFIP
              </h4>
              <p className="text-xs text-muted-foreground">
                Pegá el contenido del certificado (.pem/.crt) y la clave privada (.key) para emitir facturas reales contra AFIP.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Certificado (.pem / .crt)</label>
              <Textarea
                placeholder="-----BEGIN CERTIFICATE-----&#10;...&#10;-----END CERTIFICATE-----"
                rows={4}
                className="font-mono text-xs"
                value={form.cert_pem}
                onChange={(e) => setForm({ ...form, cert_pem: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Clave privada (.key)</label>
              <Textarea
                placeholder="-----BEGIN PRIVATE KEY-----&#10;...&#10;-----END PRIVATE KEY-----"
                rows={4}
                className="font-mono text-xs"
                value={form.key_pem}
                onChange={(e) => setForm({ ...form, key_pem: e.target.value })}
              />
            </div>

            <Button className="w-full" disabled={submitting} onClick={handleSave}>
              {submitting ? "Guardando..." : editing ? "Actualizar" : "Crear emisor"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Diálogo: elegir qué pagos se facturan automáticamente */}
      <Dialog open={!!autoDialogEmisor} onOpenChange={(o) => !o && setAutoDialogEmisor(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <Zap className="w-4 h-4 text-primary" /> Facturación automática
            </DialogTitle>
            <DialogDescription>
              Elegí qué tipos de pago se facturan automáticamente con <span className="font-semibold text-foreground">{autoDialogEmisor?.nombre_fiscal}</span>. Los que dejes desactivados quedarán pendientes para facturar a mano.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 pt-2">
            {ORIGENES.map((o) => {
              const Icon = o.icon;
              const checked = autoOrigenes.includes(o.key);
              return (
                <label
                  key={o.key}
                  className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                    checked ? "border-primary/40 bg-primary/5" : "border-border bg-card hover:border-border/80"
                  }`}
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(c) => {
                      setAutoOrigenes((prev) =>
                        c ? [...prev, o.key] : prev.filter((x) => x !== o.key)
                      );
                    }}
                    className="mt-0.5"
                  />
                  <Icon className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">{o.label}</p>
                    <p className="text-xs text-muted-foreground">{o.desc}</p>
                  </div>
                </label>
              );
            })}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setAutoDialogEmisor(null)}>Cancelar</Button>
            <Button onClick={confirmAutoActivacion}>
              {autoDialogEmisor?.facturacion_automatica ? "Guardar cambios" : "Activar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
