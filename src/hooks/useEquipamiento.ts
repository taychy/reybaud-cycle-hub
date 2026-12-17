import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { EquipEstado, EquipEstados, EquipItem } from "@/lib/equipamiento";

export interface EquipData { items: EquipItem[]; estados: EquipEstados }

async function loadEquip(alumnoId: string): Promise<EquipData> {
  const [cat, est] = await Promise.all([
    supabase.from("equipamiento_items").select("id, etapa, orden, nombre, prioridad, descripcion, marcas, obligatorio").eq("activo", true).order("etapa").order("orden"),
    supabase.from("alumno_equipamiento").select("item_id, estado").eq("alumno_id", alumnoId),
  ]);
  if (cat.error) throw cat.error;
  if (est.error) throw est.error;
  const estados: EquipEstados = {};
  for (const r of est.data ?? []) estados[r.item_id] = r.estado as EquipEstado;
  return { items: (cat.data ?? []) as EquipItem[], estados };
}

/** Catálogo + progreso de un alumno. La clave incluye al alumno: nunca se mezcla entre cuentas. */
export function useEquipamiento(alumnoId: string | null | undefined) {
  return useQuery({ queryKey: ["equipamiento", alumnoId], queryFn: () => loadEquip(alumnoId!), enabled: !!alumnoId });
}

export function useSetEquipEstado(alumnoId: string | null | undefined) {
  const qc = useQueryClient();
  const key = ["equipamiento", alumnoId];
  return useMutation({
    mutationFn: async ({ itemId, estado }: { itemId: string; estado: EquipEstado }) => {
      const { error } = await supabase.from("alumno_equipamiento")
        .upsert({ alumno_id: alumnoId!, item_id: itemId, estado }, { onConflict: "alumno_id,item_id" });
      if (error) throw error;
    },
    onMutate: async ({ itemId, estado }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<EquipData>(key);
      if (prev) qc.setQueryData<EquipData>(key, { ...prev, estados: { ...prev.estados, [itemId]: estado } });
      return { prev };
    },
    onError: (_e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(key, ctx.prev); },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}
