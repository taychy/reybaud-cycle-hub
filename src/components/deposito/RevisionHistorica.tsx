import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight, History } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Review = { to: string; title: string; description: string; warning?: string };
type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;
type Group = {
  title: string;
  unlinked: number;
  linked: number;
  closed: number;
  cancelled: (string | number | null)[];
};

// No aplicar un límite de antigüedad ni depender de la primera página de PostgREST.
async function readAll<T>(fetchPage: (from: number, to: number) => Page<T>) {
  const rows: T[] = [];
  const size = 200;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await fetchPage(offset, offset + size - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < size) return rows;
  }
}

async function readLinked<T>(ids: (string | null)[], load: (batch: string[]) => Page<T>) {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const rows: T[] = [];
  for (let pos = 0; pos < unique.length; pos += 80) {
    const { data, error } = await load(unique.slice(pos, pos + 80));
    if (error) throw error;
    rows.push(...(data ?? []));
  }
  return rows;
}

const refs = (numbers: (string | number | null)[]) => {
  const orders = [...new Set(numbers.filter(n => n != null))];
  if (orders.length === 0) return "";
  return " · " + orders.slice(0, 6).map(n => "#" + n).join(", ") + (orders.length > 6 ? "…" : "");
};

async function readReview(): Promise<Review[]> {
  const [items, pickups, van] = await Promise.all([
    readAll((from, to) => supabase.from("delivery_list_items")
      .select("id,list_id,source_order_id,source_preorder_id,delivery_lists!inner(titulo,estado)")
      .eq("delivery_lists.estado", "abierta").eq("preparado", false)
      .order("created_at").order("id").range(from, to)),
    readAll((from, to) => supabase.from("store_preorders")
      .select("id").eq("estado", "lista_para_retirar")
      .is("entregada_at", null).is("delivered_at", null).order("id").range(from, to)),
    readAll((from, to) => supabase.from("store_orders")
      .select("id,order_number,delivered_at").eq("status", "en_camioneta")
      .order("order_number").order("id").range(from, to)),
  ]);
  const [orders, preorders] = await Promise.all([
    readLinked(items.map(i => i.source_order_id), ids => supabase.from("store_orders")
      .select("id,status,order_number,cancelled_at,delivered_at").in("id", ids)),
    readLinked(items.map(i => i.source_preorder_id), ids => supabase.from("store_preorders")
      .select("id,estado,cancelada_at,entregada_at,delivered_at").in("id", ids)),
  ]);
  const byOrder = new Map(orders.map(o => [o.id, o]));
  const byPreorder = new Map(preorders.map(p => [p.id, p]));
  const groups = new Map<string, Group>();

  // Una venta cancelada puede seguir figurando sin marcar en una lista abierta.
  // La revisión es informativa y nunca crea una segunda tarea de armado.
  for (const row of items) {
    const list = Array.isArray(row.delivery_lists) ? row.delivery_lists[0] : row.delivery_lists;
    const group: Group = groups.get(row.list_id) ?? {
      title: list?.titulo || "Lista de entrega", unlinked: 0, linked: 0, closed: 0, cancelled: [],
    };
    const sale = row.source_order_id ? byOrder.get(row.source_order_id) : null;
    const pre = row.source_preorder_id ? byPreorder.get(row.source_preorder_id) : null;
    if (sale?.status === "cancelado" || sale?.cancelled_at || pre?.estado === "cancelada" || pre?.cancelada_at) {
      group.cancelled.push(sale?.order_number ?? null);
    } else if (sale?.status === "entregado" || sale?.delivered_at || pre?.estado === "entregada" || pre?.entregada_at || pre?.delivered_at) {
      group.closed++;
    } else if (row.source_order_id || row.source_preorder_id) {
      group.linked++;
    } else {
      group.unlinked++;
    }
    groups.set(row.list_id, group);
  }

  const rows: Review[] = [];
  for (const [id, g] of groups) {
    rows.push({
      title: g.title,
      to: "/deposito/entregas/" + id,
      description: [
        g.unlinked && `${g.unlinked} sin marcar y sin venta vinculada`,
        g.linked && `${g.linked} con referencia de venta · verificar antes de armar`,
        g.closed && `${g.closed} con entrega registrada`,
      ].filter(Boolean).join(" · "),
      warning: g.cancelled.length
        ? `Vínculos con ventas canceladas · ${g.cancelled.length}${refs(g.cancelled)} · No armar`
        : undefined,
    });
  }
  if (pickups.length) rows.push({
    title: "Preventas listas para retirar",
    to: "/deposito/ventas?tab=preventas",
    description: `${pickups.length} sin entrega registrada · Verificar retiro`,
  });
  const delivered = van.filter(v => v.delivered_at);
  if (van.length) rows.push({
    title: "Camioneta",
    to: "/deposito/camioneta",
    description: `${van.length} con estado en camioneta · Revisar la carga antes de volver a preparar`,
    warning: delivered.length
      ? `Con entrega registrada · ${delivered.length}${refs(delivered.map(v => v.order_number))}`
      : undefined,
  });
  return rows;
}

export default function RevisionHistorica() {
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<Review[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setReview(null);
    setFailed(false);
    readReview().then(rows => { if (active) setReview(rows); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [open, attempt]);

  return (
    <section className="rounded-xl border border-border bg-card">
      <button type="button" className="flex w-full items-center gap-3 p-4 text-left" aria-expanded={open}
        onClick={() => setOpen(v => !v)}>
        <History className="size-5 shrink-0 text-primary" aria-hidden />
        <span className="flex-1">
          <span className="block font-heading text-base font-semibold">Revisar entregas anteriores</span>
          <span className="block text-sm text-muted-foreground">Listas abiertas, retiros y camioneta</span>
        </span>
        <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="border-t border-border px-4 pb-2 text-sm">
          <p className="py-3 text-muted-foreground">Verificá qué se entregó físicamente. Estos registros no se suman al armado.</p>
          {failed ? (
            <div role="alert" className="pb-2">
              No se pudo completar la revisión.{" "}
              <button type="button" className="text-primary underline" onClick={() => setAttempt(n => n + 1)}>Reintentar</button>
            </div>
          ) : review === null ? <p role="status" className="pb-3">Revisando registros…</p>
            : review.length === 0 ? <p className="pb-3">Sin registros para revisar.</p>
            : review.map(row => (
              <Link to={row.to} key={row.to} className="flex items-center gap-2 border-t border-border py-3 hover:text-primary">
                <span className="min-w-0 flex-1 break-words">
                  <strong className="block">{row.title}</strong>
                  {row.description && <span className="block mt-1 text-muted-foreground">{row.description}</span>}
                  {row.warning && <span className="block mt-1 text-amber-400">{row.warning}</span>}
                </span>
                <ChevronRight className="size-4 shrink-0" aria-hidden />
              </Link>
            ))}
        </div>
      )}
    </section>
  );
}
