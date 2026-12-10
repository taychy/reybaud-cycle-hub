import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

type Kind = "previo" | "faltante" | "incorrecto" | "danado";
const reasons: Record<Kind, string> = {
  previo: "Cambio antes de la entrega",
  faltante: "Me faltó un producto",
  incorrecto: "Recibí otra prenda o variante",
  danado: "La prenda llegó dañada",
};
const outcomes: Record<string, string> = {
  pedido_cancelado: "Pedido cancelado",
  variante_confirmada: "Nueva variante confirmada",
  entrega_solicitada: "Se entregó la variante solicitada",
  entrega_original: "El alumno aceptó la original",
  entrega_completada: "Entrega completada",
  reintegro_registrado: "Reintegro registrado",
};
type Line = {
  id: string;
  product_name: string;
  quantity: number;
  variant_selection: Record<string, string>;
  product: { variants: { name: string; options: string[] }[] };
};
type DeliveryCase = {
  id: string;
  kind: Kind;
  quantity: number;
  outcome: string | null;
  requested: Record<string, string> | null;
  note: string | null;
  line: { product_name: string };
  order: { order_number: number; customer_name: string };
};
const db = supabase as any;
const variantText = (v: Record<string, string> | null) =>
  Object.values(v || {}).join(" · ");

export function DeliveryCaseAction({
  orderId,
  itemId,
  initialKind,
  exchangeId,
  onSaved,
}: {
  orderId: string;
  itemId?: string;
  initialKind: Kind;
  exchangeId?: string;
  onSaved?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [selected, setSelected] = useState("");
  const [kind, setKind] = useState(initialKind);
  const [quantity, setQuantity] = useState(1);
  const [variant, setVariant] = useState<Record<string, string>>({});
  const [requestId, setRequestId] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const selectLine = (line?: Line) => {
    setSelected(line?.id || "");
    setQuantity(1);
    setVariant(exchangeId ? {} : { ...line?.variant_selection });
  };
  useEffect(() => {
    if (!open) return;
    let active = true;
    setLines([]);
    selectLine();
    setKind(initialKind);
    setRequestId(crypto.randomUUID());
    db.from("store_order_items")
      .select(
        "id,product_name,quantity,variant_selection,product:store_products(variants)",
      )
      .eq("order_id", orderId)
      .then(({ data, error }: { data: Line[]; error: Error }) => {
        if (!active) return;
        if (error) {
          toast({
            title: "No se pudieron cargar las prendas",
            description: error.message,
          });
          return;
        }
        setLines(data);
        selectLine(
          data.find((l) => l.id === itemId) ||
            (data.length === 1 ? data[0] : undefined),
        );
      });
    return () => {
      active = false;
    };
  }, [open, orderId, itemId, exchangeId, initialKind]);
  const line = lines.find((l) => l.id === selected);
  const specs = line?.product?.variants || [];
  const incomplete =
    kind === "previo" &&
    (!specs.length ||
      specs.some((s) => !s.options.includes(variant[s.name])) ||
      specs.every(
        (s) => variant[s.name] === line?.variant_selection?.[s.name],
      ));
  const save = async () => {
    if (!line || busy || incomplete) return;
    setBusy(true);
    try {
      const { error } = await db.rpc("store_open_delivery_case", {
        p_item: line.id,
        p_quantity: kind === "previo" ? line.quantity : quantity,
        p_kind: kind,
        p_variant: kind === "previo" ? variant : null,
        p_exchange: exchangeId || null,
        p_request: requestId,
      });
      if (error) throw error;
      toast({
        title: "Solicitud registrada",
        description: "Podés ver su estado en el detalle del pedido.",
      });
      setOpen(false);
      onSaved?.();
      window.dispatchEvent(new Event("store-delivery-case-updated"));
    } catch (err) {
      toast({
        title: "Revisá la solicitud",
        description: /stock insuficiente/i.test((err as Error).message)
          ? "No hay stock de esa variante. Podés elegir otra o mantener el pedido original."
          : (err as Error).message,
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };
  const label = exchangeId
    ? "Reclasificar cambio"
    : initialKind === "previo"
      ? "Cambiar talle o color"
      : "Informar un problema con la entrega";
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>{label}</DialogTitle>
          {(!itemId || lines.length === 1) && (
            <label>
              Prenda del pedido
              <select
                className="w-full bg-background"
                value={selected}
                onChange={(e) =>
                  selectLine(lines.find((l) => l.id === e.target.value))
                }
              >
                <option value="">Elegí la prenda</option>
                {lines.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.product_name} · {variantText(l.variant_selection)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {itemId && line && (
            <p>
              {line.product_name} · {variantText(line.variant_selection)}
            </p>
          )}
          {(exchangeId || initialKind !== "previo") && (
            <label>
              ¿Qué pasó?
              <select
                className="w-full bg-background"
                value={kind}
                onChange={(e) => setKind(e.target.value as Kind)}
              >
                {(exchangeId
                  ? ["faltante", "previo"]
                  : ["faltante", "incorrecto", "danado"]
                ).map((k) => (
                  <option key={k} value={k}>
                    {reasons[k as Kind]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {line &&
            (kind === "previo" ? (
              <>
                {specs.map((s) => (
                  <label key={s.name}>
                    {s.name}
                    <select
                      className="w-full bg-background"
                      value={variant[s.name] || ""}
                      onChange={(e) =>
                        setVariant({ ...variant, [s.name]: e.target.value })
                      }
                    >
                      <option value="">Elegí {s.name}</option>
                      {s.options.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                ))}
                <p>
                  {exchangeId ? "Variante entregada" : "Variante solicitada"} ·{" "}
                  {variantText(variant)} · {line.quantity} unidad(es)
                </p>
              </>
            ) : (
              <label>
                Cantidad afectada
                <input
                  className="w-full bg-background"
                  type="number"
                  min={1}
                  max={line.quantity}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                />
              </label>
            ))}
          <Button
            disabled={
              busy ||
              !line ||
              incomplete ||
              !Number.isInteger(quantity) ||
              quantity < 1 ||
              quantity > line.quantity
            }
            onClick={save}
          >
            {exchangeId ? "Confirmar corrección" : "Confirmar solicitud"}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function DeliveryCaseList({
  orderId,
  transitOnly = false,
  revision = 0,
  staffOrder = false,
}: {
  orderId?: string;
  transitOnly?: boolean;
  revision?: number;
  staffOrder?: boolean;
}) {
  const [rows, setRows] = useState<DeliveryCase[]>([]);
  const [version, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const { toast } = useToast();
  useEffect(() => {
    const update = () => refresh((v) => v + 1);
    window.addEventListener("store-delivery-case-updated", update);
    return () =>
      window.removeEventListener("store-delivery-case-updated", update);
  }, []);
  useEffect(() => {
    let active = true;
    let query = db
      .from("store_delivery_cases")
      .select(
        "id,kind,quantity,outcome,requested,note,line:store_order_items(product_name),order:store_orders(order_number,customer_name)",
      )
      .order("created_at", { ascending: false });
    if (orderId) query = query.eq("order_id", orderId);
    if (!orderId || staffOrder) query = query.is("outcome", null);
    if (transitOnly) query = query.eq("kind", "previo");
    query.then(({ data, error }: { data: DeliveryCase[]; error: Error }) => {
      if (active) {
        setRows(data || []);
        setFailure(error?.message || "");
      }
    });
    return () => {
      active = false;
    };
  }, [orderId, transitOnly, version, revision, staffOrder]);
  async function resolve(c: DeliveryCase, outcome: string) {
    let note = null;
    if (outcome === "reintegro_registrado") {
      note = window.prompt("Referencia del reintegro ya realizado");
      if (!note?.trim()) return;
    } else if (
      !window.confirm("¿Confirmás la entrega física? " + outcomes[outcome])
    )
      return;
    setBusy(true);
    try {
      const { error } = await db.rpc("store_resolve_delivery_case", {
        p_case: c.id,
        p_outcome: outcome,
        p_note: note,
      });
      if (error) throw error;
      window.dispatchEvent(new Event("store-delivery-case-updated"));
    } catch (err) {
      toast({
        title: "No se pudo confirmar",
        description: (err as Error).message,
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }
  if (failure)
    return (
      <p role="alert">
        No se pudieron cargar las solicitudes de entrega.{" "}
        <button onClick={() => refresh((v) => v + 1)}>Reintentar</button>
      </p>
    );
  if (!rows.length) return null;
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">
        {orderId
          ? "Seguimiento de la entrega"
          : "Solicitudes pendientes de entrega"}
      </h3>
      {rows.map((c) => (
        <div key={c.id} className="border rounded-lg p-3 space-y-2">
          <p>
            #{c.order?.order_number} · {c.order?.customer_name} ·{" "}
            {c.line?.product_name} × {c.quantity}
          </p>
          <p>
            {reasons[c.kind]} {variantText(c.requested)} ·{" "}
            {c.outcome ? outcomes[c.outcome] : "Pendiente"} {c.note}
          </p>
          {(!orderId || staffOrder) && (
            <div className="flex gap-2 flex-wrap">
              {(c.kind === "previo"
                ? ["entrega_solicitada", "entrega_original"]
                : ["entrega_completada", "reintegro_registrado"]
              ).map((outcome) => (
                <Button
                  key={outcome}
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => resolve(c, outcome)}
                >
                  {outcomes[outcome]}
                </Button>
              ))}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
