import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import BottomNav from "@/components/BottomNav";
import ImpersonationBanner from "@/components/ImpersonationBanner";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { useAlumnoSession } from "@/hooks/useAlumnoSession";
import { useEquipamiento, useSetEquipEstado } from "@/hooks/useEquipamiento";
import {
  EQUIP_ETAPAS, ESTADO_LABEL, MARCA_LINKS, PRIORIDAD_LABEL, estadoDe, estadosPermitidos, pendientesPorPrioridad, progresoEquip,
  type EquipEstado, type EquipItem,
} from "@/lib/equipamiento";
import logo from "@/assets/logo.png";
import { cn } from "@/lib/utils";

const PRIORIDAD_CLASS: Record<EquipItem["prioridad"], string> = {
  alta: "border-primary/50 text-primary",
  media: "border-accent/50 text-accent",
  opcional: "border-border text-muted-foreground",
};

const StudentEquipment = () => {
  const navigate = useNavigate();
  const { isImpersonating } = useImpersonation();
  const session = useAlumnoSession();
  const alumnoId = session.alumno?.id ?? null;
  const q = useEquipamiento(alumnoId);
  const save = useSetEquipEstado(alumnoId);
  const [params, setParams] = useSearchParams();
  const vista = params.get("vista") ?? "1";
  const setVista = (v: string) => setParams((prev) => { const n = new URLSearchParams(prev); n.set("vista", v); return n; }, { replace: true });

  const items = q.data?.items ?? [];
  const estados = q.data?.estados ?? {};
  const total = progresoEquip(items, estados);
  const pendientes = pendientesPorPrioridad(items, estados);
  const etapa = EQUIP_ETAPAS.find((e) => String(e.etapa) === vista);
  const visibles = vista === "pendientes" ? pendientes : items.filter((i) => String(i.etapa) === vista);

  const marcar = (item: EquipItem, estado: EquipEstado) => {
    if (isImpersonating || estadoDe(estados, item.id) === estado) return;
    save.mutate({ itemId: item.id, estado }, { onError: () => toast.error("No pudimos guardar el cambio. Intentá de nuevo.") });
  };

  const tabs = [
    ...EQUIP_ETAPAS.map((e) => {
      const p = progresoEquip(items.filter((i) => i.etapa === e.etapa), estados);
      return { id: String(e.etapa), label: `${e.etapa}. ${e.titulo}`, sub: `${p.tengo}/${p.total}` };
    }),
    { id: "pendientes", label: "Pendientes", sub: String(pendientes.length) },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <ImpersonationBanner />
      <header className={`flex items-center gap-2 px-4 pt-5 pb-2 ${isImpersonating ? "mt-12" : ""}`}>
        <Button variant="ghost" size="icon" onClick={() => navigate("/alumno")} className="h-11 w-11 shrink-0 text-muted-foreground" aria-label="Volver a Inicio">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <img src={logo} alt="Ciclismo Reybaud" className="w-8 h-8 shrink-0" />
        <h1 className="min-w-0 text-base font-heading font-semibold text-foreground uppercase tracking-wider break-words">Mi equipamiento</h1>
      </header>

      <main className="flex-1 px-4 pb-24">
        <div className="w-full max-w-md mx-auto space-y-4 pt-2 animate-fade-in">
          {(session.loading || q.isLoading) && <p role="status" className="text-sm text-muted-foreground">Cargando tu equipamiento…</p>}

          {!session.loading && !alumnoId && (
            <p role="alert" className="text-sm text-foreground">{session.error ?? "No encontramos tu ficha de alumno."}</p>
          )}

          {q.isError && (
            <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 space-y-3">
              <p className="text-sm text-foreground">No pudimos cargar tu equipamiento. Revisá tu conexión e intentá de nuevo.</p>
              <Button variant="outline" className="min-h-[44px]" onClick={() => q.refetch()} disabled={q.isFetching}>Reintentar</Button>
            </div>
          )}

          {q.data && (
            <>
              <section className="rounded-xl border border-border bg-card p-4 space-y-2" aria-label="Progreso general">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-heading font-semibold text-foreground">Tenés {total.tengo} de {total.total}</p>
                  <p className="text-sm text-muted-foreground">{total.pct}%</p>
                </div>
                <Progress value={total.pct} className="h-2" aria-label="Progreso de equipamiento" />
                <p className="text-xs text-muted-foreground">Lo que marcás como «No aplica» no cuenta en tu progreso.</p>
              </section>

              <div role="tablist" aria-label="Etapas" className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4">
                {tabs.map((t) => (
                  <button
                    key={t.id} type="button" role="tab" aria-selected={vista === t.id} onClick={() => setVista(t.id)}
                    className={cn(
                      "shrink-0 min-h-[44px] rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      vista === t.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground",
                    )}
                  >
                    {t.label} <span className="opacity-70">· {t.sub}</span>
                  </button>
                ))}
              </div>

              {vista === "pendientes" && visibles.length === 0 && (
                <p className="rounded-xl border border-border bg-card p-5 text-center text-sm text-muted-foreground">No tenés pendientes. ¡Excelente!</p>
              )}

              <ul className="space-y-3">
                {visibles.map((item) => {
                  const actual = estadoDe(estados, item.id);
                  return (
                    <li key={item.id} className="rounded-xl border border-border bg-card p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 font-heading font-semibold text-foreground break-words">{item.nombre}</p>
                        <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-xs", PRIORIDAD_CLASS[item.prioridad])}>
                          {item.obligatorio ? "Obligatorio" : PRIORIDAD_LABEL[item.prioridad]}
                        </span>
                      </div>
                      {item.descripcion && <p className="text-sm text-muted-foreground">{item.descripcion}</p>}
                      {item.marcas.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          Marcas de referencia:{" "}
                          {item.marcas.map((m, i) => (
                            <span key={m}>
                              {i > 0 && " · "}
                              {MARCA_LINKS[m]
                                ? <a href={MARCA_LINKS[m]} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">{m}</a>
                                : m}
                            </span>
                          ))}
                        </p>
                      )}
                      {vista === "pendientes" && (
                        <p className="text-xs text-muted-foreground">Etapa {item.etapa} · {EQUIP_ETAPAS.find((e) => e.etapa === item.etapa)?.titulo}</p>
                      )}
                      <div role="radiogroup" aria-label={`Estado de ${item.nombre}`} className="flex gap-2">
                        {estadosPermitidos(item).map((e) => (
                          <button
                            key={e} type="button" role="radio" aria-checked={actual === e} disabled={isImpersonating}
                            onClick={() => marcar(item, e)}
                            className={cn(
                              "flex-1 min-h-[44px] rounded-lg border px-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                              actual === e ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground",
                            )}
                          >
                            {ESTADO_LABEL[e]}
                          </button>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {etapa && etapa.notas.length > 0 && (
                <div className="rounded-xl border border-border bg-card p-4 space-y-1">
                  {etapa.notas.map((n) => <p key={n} className="text-sm text-muted-foreground">{n}</p>)}
                </div>
              )}

              <p className="text-xs text-muted-foreground">
                SCOTT y Santini son nuestros sponsors y las marcas preferentes, no obligatorias. Las marcas son referencias, no compras obligatorias: ante la duda, consultá con tu entrenador.
              </p>
            </>
          )}
        </div>
      </main>

      <BottomNav />
    </div>
  );
};

export default StudentEquipment;
