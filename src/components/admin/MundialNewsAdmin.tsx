import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import MundialNewsCard from "@/components/mundial/MundialNewsCard";
import { MUNDIAL_CATEGORIES, MUNDIAL_CATEGORY_LABEL, formatNewsDate, isSafeHttpUrl, type MundialNewsItem } from "@/lib/mundialNews";

type Draft = Omit<MundialNewsItem, "id"> & { id?: string };
const EMPTY: Draft = { title: "", summary: "", body: "", category: "mundial_2027", published_on: "", source_name: "", source_url: "", image_url: "", image_credit: "", featured: false, status: "borrador" };
const tbl = () => (supabase as any).from("mundial_news");

export function validateMundialDraft(d: Draft): string | null {
  if (d.title.trim().length < 3) return "Falta el título.";
  if (d.summary.trim().length < 10) return "El resumen es muy corto.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.published_on)) return "Elegí la fecha.";
  if (d.source_url && !isSafeHttpUrl(d.source_url)) return "El enlace de la fuente no es válido.";
  if (d.image_url && !isSafeHttpUrl(d.image_url)) return "El enlace de la imagen no es válido.";
  if (d.image_url && !d.image_credit?.trim()) return "Indicá el crédito de la imagen.";
  return null;
}

export default function MundialNewsAdmin() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [preview, setPreview] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);

  const q = useQuery({
    queryKey: ["mundial-news-admin"],
    queryFn: async () => {
      const { data, error } = await tbl().select("*").order("published_on", { ascending: false });
      if (error) throw error;
      return data as MundialNewsItem[];
    },
    retry: false,
  });

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const clean = { ...d, body: d.body || null, source_name: d.source_name || null, source_url: d.source_url || null, image_url: d.image_url || null, image_credit: d.image_credit || null };
      const { id, ...row } = clean;
      const res = id ? await tbl().update(row).eq("id", id) : await tbl().insert(row);
      if (res.error) throw res.error;
    },
    onSuccess: () => { toast.success("Noticia guardada"); setDraft(null); setPreview(false); qc.invalidateQueries({ queryKey: ["mundial-news-admin"] }); qc.invalidateQueries({ queryKey: ["mundial-news-public"] }); },
    onError: (e: any) => toast.error(e?.message ?? "No se pudo guardar"),
  });
  const patch = useMutation({
    mutationFn: async ({ id, values }: { id: string; values: Record<string, unknown> }) => {
      const { error } = await tbl().update(values).eq("id", id); if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["mundial-news-admin"] }); qc.invalidateQueries({ queryKey: ["mundial-news-public"] }); },
    onError: (e: any) => toast.error(e?.message ?? "No se pudo actualizar"),
  });

  const submit = (status: "borrador" | "publicada") => {
    if (!draft) return;
    const err = validateMundialDraft(draft); if (err) return toast.error(err);
    save.mutate({ ...draft, status });
  };
  const set = (k: keyof Draft, v: any) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  if (q.isError) {
    return <div className="rounded-xl border border-border p-4 text-sm space-y-1">
      <p className="font-semibold">La administración de noticias todavía no está activada.</p>
      <p className="text-muted-foreground">El sitio público muestra el contenido base. Falta habilitar el almacenamiento de noticias para poder crear y editar.</p>
    </div>;
  }

  const rows = (q.data ?? []).filter((n) => showDeleted ? !!n.deleted_at : !n.deleted_at);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <p className="text-sm text-muted-foreground">Noticias de <a className="underline" href="/mundial-uci" target="_blank" rel="noreferrer">/mundial-uci</a>. Solo las publicadas son visibles.</p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setShowDeleted((v) => !v)}>{showDeleted ? "Ver activas" : "Ver papelera"}</Button>
          <Button size="sm" onClick={() => { setDraft({ ...EMPTY }); setPreview(false); }}>Nueva noticia</Button>
        </div>
      </div>

      {draft && (
        <div className="rounded-xl border border-border p-4 space-y-3">
          {preview ? <MundialNewsCard item={{ ...draft, id: "preview" }} featured={draft.featured} /> : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><Label htmlFor="mn-title">Título</Label><Input id="mn-title" value={draft.title} onChange={(e) => set("title", e.target.value)} /></div>
              <div className="sm:col-span-2"><Label htmlFor="mn-summary">Resumen (propio, breve)</Label><Textarea id="mn-summary" maxLength={600} value={draft.summary} onChange={(e) => set("summary", e.target.value)} /></div>
              <div className="sm:col-span-2"><Label htmlFor="mn-body">Cuerpo (opcional)</Label><Textarea id="mn-body" maxLength={4000} value={draft.body ?? ""} onChange={(e) => set("body", e.target.value)} /></div>
              <div><Label htmlFor="mn-cat">Categoría</Label>
                <select id="mn-cat" className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm" value={draft.category} onChange={(e) => set("category", e.target.value)}>
                  {MUNDIAL_CATEGORIES.map((c) => <option key={c} value={c}>{MUNDIAL_CATEGORY_LABEL[c]}</option>)}
                </select></div>
              <div><Label htmlFor="mn-date">Fecha</Label><Input id="mn-date" type="date" value={draft.published_on} onChange={(e) => set("published_on", e.target.value)} /></div>
              <div><Label htmlFor="mn-sname">Fuente</Label><Input id="mn-sname" value={draft.source_name ?? ""} onChange={(e) => set("source_name", e.target.value)} /></div>
              <div><Label htmlFor="mn-surl">Enlace de la fuente</Label><Input id="mn-surl" value={draft.source_url ?? ""} onChange={(e) => set("source_url", e.target.value)} /></div>
              <div><Label htmlFor="mn-img">Imagen (enlace, opcional)</Label><Input id="mn-img" value={draft.image_url ?? ""} onChange={(e) => set("image_url", e.target.value)} /></div>
              <div><Label htmlFor="mn-credit">Crédito de imagen</Label><Input id="mn-credit" value={draft.image_credit ?? ""} onChange={(e) => set("image_credit", e.target.value)} /></div>
              <label className="flex items-center gap-2 text-sm"><Switch checked={!!draft.featured} onCheckedChange={(v) => set("featured", v)} />Destacada</label>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setPreview((p) => !p)}>{preview ? "Seguir editando" : "Vista previa"}</Button>
            <Button size="sm" variant="secondary" disabled={save.isPending} onClick={() => submit("borrador")}>Guardar borrador</Button>
            <Button size="sm" disabled={save.isPending} onClick={() => submit("publicada")}>Publicar</Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>Cancelar</Button>
          </div>
        </div>
      )}

      {q.isLoading ? <p className="text-sm text-muted-foreground">Cargando…</p> : rows.length === 0 ? <p className="text-sm text-muted-foreground">Sin noticias.</p> : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {rows.map((n) => (
            <li key={n.id} className="p-3 flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
              <div className="min-w-0">
                <p className="font-medium truncate">{n.title}</p>
                <p className="text-xs text-muted-foreground">{formatNewsDate(n.published_on)} · {MUNDIAL_CATEGORY_LABEL[n.category]} {n.featured && "· Destacada"}</p>
              </div>
              <div className="flex flex-wrap gap-1.5 items-center">
                <Badge variant={n.status === "publicada" ? "default" : "secondary"}>{n.status === "publicada" ? "Publicada" : "Borrador"}</Badge>
                {n.deleted_at ? (
                  <Button size="sm" variant="outline" onClick={() => patch.mutate({ id: n.id, values: { deleted_at: null } })}>Recuperar</Button>
                ) : (<>
                  <Button size="sm" variant="outline" onClick={() => { setDraft({ ...EMPTY, ...n }); setPreview(false); }}>Editar</Button>
                  <Button size="sm" variant="outline" onClick={() => patch.mutate({ id: n.id, values: { status: n.status === "publicada" ? "borrador" : "publicada" } })}>{n.status === "publicada" ? "Despublicar" : "Publicar"}</Button>
                  <Button size="sm" variant="ghost" onClick={() => { if (confirm("¿Mover a la papelera? Se puede recuperar.")) patch.mutate({ id: n.id, values: { deleted_at: new Date().toISOString(), status: "borrador" } }); }}>Borrar</Button>
                </>)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
