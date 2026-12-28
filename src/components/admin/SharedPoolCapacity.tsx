import { onlineInventory } from "@/lib/sl27Availability";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, RefreshCw, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export type SharedPoolCap =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ok"; remaining: number; groupCapacity: number };

const LOADING: SharedPoolCap = { status: "loading" };
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Solo acepta una respuesta completa del servidor; cualquier duda queda como «no disponible». */
export function parseSharedPoolCap(data: unknown, error: unknown): SharedPoolCap {
  const r = data as { ok?: unknown; remaining?: unknown; group_capacity?: unknown } | null;
  if (error || !r || r.ok !== true || !isCount(r.remaining) || !isCount(r.group_capacity)) return { status: "error" };
  return { status: "ok", remaining: r.remaining, groupCapacity: r.group_capacity };
}

/**
 * Cupo comercial del pool compartido (misma lectura que la venta asistida), por paquete.
 * Solo lectura: se refresca al volver a la pestaña y cada minuto, y nunca muestra datos de otro evento.
 */
export function useSharedPoolCapacity(eventId: string, packageIds: string[], enabled: boolean) {
  const idsKey = packageIds.join(",");
  const key = enabled && idsKey ? `${eventId}|${idsKey}` : "";
  const [state, setState] = useState<{ key: string; map: Record<string, SharedPoolCap> }>({ key: "", map: {} });
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    if (!key) return;
    const mine = ++seq.current;
    const entries = await Promise.all(
      idsKey.split(",").map(async (id) => {
        try {
          const { data, error } = await supabase.rpc("get_trip_request_capacity", { p_event_id: eventId, p_package_id: id });
          return [id, parseSharedPoolCap(onlineInventory(eventId, id, data), error)] as const;
        } catch {
          return [id, { status: "error" } as SharedPoolCap] as const;
        }
      }),
    );
    if (mine !== seq.current) return;
    setState({ key, map: Object.fromEntries(entries) });
  }, [key, eventId, idsKey]);

  useEffect(() => {
    if (!key) return;
    void refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(onVisible, 60000);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      seq.current++;
      window.clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [key, refresh]);

  const get = (packageId: string): SharedPoolCap => (key && state.key === key ? state.map[packageId] ?? LOADING : LOADING);
  const retry = () => {
    setState((s) => ({
      key: s.key,
      map: Object.fromEntries(Object.entries(s.map).map(([k, v]) => [k, v.status === "error" ? LOADING : v])),
    }));
    void refresh();
  };
  return { get, retry };
}

const TITLE = "Cupo compartido Full y Mini";

export function SharedPoolCapacityLine({ cap, onRetry, variant = "badge" }: { cap: SharedPoolCap; onRetry: () => void; variant?: "badge" | "detail" }) {
  const base = variant === "badge" ? "text-[10px] px-1.5 py-0.5 rounded border inline-flex items-center gap-1 flex-wrap" : "flex items-center gap-1.5 flex-wrap";
  if (cap.status === "loading") {
    return (
      <span className={`${base} ${variant === "badge" ? "bg-muted text-muted-foreground border-border/50" : "text-muted-foreground"}`}>
        <Loader2 className="w-3 h-3 animate-spin" /> {TITLE} · consultando…
      </span>
    );
  }
  if (cap.status === "error") {
    const retry = (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      onRetry();
    };
    return (
      <span className={`${base} ${variant === "badge" ? "bg-muted text-muted-foreground border-border/50" : "text-muted-foreground"}`}>
        {TITLE} · no disponible
        <span
          role="button"
          tabIndex={0}
          onClick={retry}
          onKeyDown={(e) => {
            if (e.key === "Enter") retry(e);
          }}
          className="inline-flex items-center gap-1 underline cursor-pointer text-foreground"
        >
          <RefreshCw className="w-3 h-3" /> Reintentar
        </span>
      </span>
    );
  }
  const none = cap.remaining === 0;
  const tone = variant === "badge" ? (none ? "bg-destructive/15 text-destructive border-destructive/30" : "bg-primary/10 text-primary border-primary/30") : none ? "text-destructive" : "";
  return (
    <span className={`${base} ${tone}`}>
      <Users className="w-3 h-3" /> {TITLE} ·{" "}
      {none ? (
        <strong>Sin cupo disponible</strong>
      ) : (
        <>
          <strong>{cap.remaining}</strong> {cap.remaining === 1 ? "plaza disponible" : "plazas disponibles"}
        </>
      )}{" "}
      · capacidad del tipo: <strong>{cap.groupCapacity}</strong>
    </span>
  );
}
