import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger, useNavigationTab } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Plus, Package, Undo2 } from "lucide-react";
import { Link } from "react-router-dom";
import { esPruebaParaPreparar } from "@/lib/pruebasPreparacion";
import CambiosPreparacionSection from "@/components/deposito/CambiosPreparacionSection";
import RegistrarCambioPresencialDialog from "@/components/deposito/RegistrarCambioPresencialDialog";
import { formatVariante } from "@/lib/productQr";
import { estadoCambioClass, estadoCambioLabel } from "@/lib/cambios";
import {
  alertaAntiguedad, diasAfuera, esPrueba,
  resultadoClass, resultadoLabel, tipoRegistro,
} from "@/lib/pruebas";
import { esSustitucionFaltaStock } from "@/lib/faltaStock";
import { CambioCorrectionAccess } from "@/components/deposito/CorrectCambioDialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";


const DepositoCambios = () => {
  const [items, setItems] = useState<any[]>([]);
  const [detail, setDetail] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useNavigationTab<"pendientes" | "esperando" | "listos" | "pruebas" | "cerrados">("tab", "pendientes", ["pendientes","esperando","listos","pruebas","cerrados"]);
  const [presencialOpen, setPresencialOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const { toast } = useToast();

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    // Misma fuente que Admin: traemos todos los estados y separamos por bucket
    // para que Depósito no parezca que "le faltan casos".
    const { data, error } = await supabase
      .from("store_cambios" as any)
      .select("*, producto:store_products!store_cambios_producto_id_fkey(name, image_url), alumnos(nombre, apellido)")
      .order("created_at", { ascending: false });
    if (error) {
      toast({ title: "No se pudo actualizar el seguimiento", description: error.message, variant: "destructive" });
    } else {
      const rows = (data as any[]) || [];
      setItems(rows);
      setDetail((current: any) => current ? rows.find((c) => c.id === current.id) || null : null);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const buckets = useMemo(() => {
    const cambios = items.filter((c) => tipoRegistro(c) !== "prueba");
    const abiertos = cambios.filter((c) => !c.cerrado_at && ["aprobado", "en_deposito", "listo_retiro"].includes(c.estado));
    const preparo = (c: any) => !!c.preparado_at || !!c.reemplazo_entregado_at || ["preparado", "enviado", "entregado"].includes(c.reemplazo_estado);
    const devolvio = (c: any) => esSustitucionFaltaStock(c) || !!c.recibido_en;
    return {
      pendientes: abiertos.filter((c) => !esSustitucionFaltaStock(c) && !devolvio(c)),
      sustituciones: abiertos.filter((c) => esSustitucionFaltaStock(c) && !preparo(c)),
      esperando: abiertos.filter((c) => devolvio(c) && !preparo(c) && !esSustitucionFaltaStock(c)),
      listoRetiro: abiertos.filter((c) => devolvio(c) && preparo(c)),
      cerrados: cambios.filter((c) => c.cerrado_at || ["entregado", "rechazado", "cancelado"].includes(c.estado)),
      pruebasActivas: items.filter(esPruebaParaPreparar),
      pruebasCerradas: items.filter((c) => esPrueba(c) && !esPruebaParaPreparar(c)),
    };
  }, [items]);

  const recibirPrueba = async (id: string) => {
    if (!window.confirm("Confirmás que recibiste físicamente la prenda de prueba?")) return;
    setBusy(id);
    const { error } = await supabase.rpc("prueba_devolver" as any, { p_cambio_id: id, p_nota: null });
    setBusy(null);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Prueba devuelta · stock reingresado" });
    load();
  };

  const renderItem = (c: any) => {
    const esSust = esSustitucionFaltaStock(c);
    const devuelta = esSust || !!c.recibido_en;
    const preparado = !!c.preparado_at || !!c.reemplazo_entregado_at || ["preparado","enviado","entregado"].includes(c.reemplazo_estado);
    return (
    <div key={c.id} className="rounded-xl border border-border bg-card p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-sm truncate">{c.producto?.name}</p>
          <p className="text-[11px] text-muted-foreground">
            {c.alumnos?.nombre} {c.alumnos?.apellido} · {new Date(c.created_at).toLocaleDateString("es-AR")}
            {c.origen_solicitud === "presencial" && <Badge variant="outline" className="ml-1 text-[9px]">Presencial</Badge>}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Badge className={`text-[10px] uppercase ${estadoCambioClass(c.estado)}`}>{c.estado === "en_deposito" && !c.recibido_en ? "Pendiente de recepción" : estadoCambioLabel(c.estado)}</Badge>
          {esSust && (
            <Badge variant="outline" className="text-[9px] border-amber-500/40 text-amber-400">Sustitución por falta de stock</Badge>
          )}
        </div>
      </div>
      <div className="text-xs text-muted-foreground space-y-0.5">
        {esSust ? (
          <>
            <p><b>Original no entregado:</b> {formatVariante(c.variante_origen)}</p>
            <p><b>Entregar:</b> {c.variante_destino ? formatVariante(c.variante_destino) : <span className="text-amber-400">Sin definir</span>}</p>
            <p className="text-[10px]">No hay devolución física: el cliente nunca recibió el original.</p>
          </>
        ) : (
          <>
            <p><b>Devuelve:</b> {formatVariante(c.variante_origen)}</p>
            <p><b>Recibe:</b> {c.variante_destino ? formatVariante(c.variante_destino) : <span className="text-amber-400">Sin definir</span>}</p>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2 pt-1">
        <Badge variant="outline" className={devuelta ? "text-green-400 border-green-500/40" : "text-amber-400 border-amber-500/40"}>
          {esSust ? "No requiere devolución" : devuelta ? "Devolución recibida" : "Devolución pendiente"}
        </Badge>
        <Badge variant="outline" className={preparado ? "text-green-400 border-green-500/40" : "text-amber-400 border-amber-500/40"}>
          {c.reemplazo_entregado_at || c.reemplazo_estado === "entregado" ? "Reemplazo entregado" : preparado ? "Reemplazo preparado" : "Reemplazo pendiente"}
        </Badge>
        {!devuelta && c.stock_devuelto_at && !esSust && (
          <Badge variant="destructive">Verificar stock: ingreso sin recepción</Badge>
        )}
      </div>
      <Button size="sm" variant="outline" onClick={() => setDetail(c)}>Ver detalle</Button>
      {c.correccion_revision > 0 && <Badge variant="outline">Datos administrativos corregidos · {c.correccion_revision}</Badge>}
    </div>
    );
  };


  const renderPrueba = (c: any) => {
    const activa = esPruebaParaPreparar(c);
    const dias = diasAfuera(c);
    const alerta = alertaAntiguedad(dias);
    return (
      <div key={c.id} className="rounded-xl border border-border bg-card p-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold text-sm truncate">{c.producto?.name}</p>
            <p className="text-[11px] text-muted-foreground">
              {c.alumnos?.nombre} {c.alumnos?.apellido} · {formatVariante(c.variante_origen)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {c.prueba_salida_at ? "Salida" : "Registro"} · {new Date(c.prueba_salida_at || c.created_at).toLocaleDateString("es-AR")}
              {activa && c.prueba_salida_at && (
                <span className={alerta === "critico" ? " text-destructive font-semibold" : alerta === "atencion" ? " text-amber-400" : ""}>
                  {" "}· {dias}d afuera
                </span>
              )}
            </p>
          </div>
          <Badge className={`text-[10px] uppercase ${resultadoClass(c)}`}>{resultadoLabel(c)}</Badge>
        </div>
        {activa && (
          <Button size="sm" variant="outline" disabled={busy === c.id} onClick={() => recibirPrueba(c.id)}>
            {busy === c.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <><Undo2 className="w-3.5 h-3.5 mr-1" /> Recibir devolución</>}
          </Button>
        )}
      </div>
    );
  };

  if (loading) return <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>;

  const vacio = (txt: string) => <p className="text-sm text-muted-foreground py-8 text-center">{txt}</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-heading font-bold uppercase tracking-wider">Cambios</h1>
          <p className="text-sm text-muted-foreground">Seguimiento, devoluciones e historial.</p>
        </div>
        <Button size="sm" onClick={() => setPresencialOpen(true)}>
          <Plus className="w-4 h-4 mr-1" /> Recibir presencial
        </Button>
      </div>

      <div className="flex flex-wrap gap-3 items-center justify-between rounded-lg border border-primary/30 bg-primary/5 p-3">
        <p className="text-sm flex-1 min-w-[195px]">
          Abrí el detalle para recibir una devolución. En Pendientes podés preparar los reemplazos junto con las ventas y las pruebas.
        </p>
        <Button asChild variant="outline">
          <Link to="/deposito/ventas?tab=pendientes"><Package className="w-4 h-4 mr-2" /> Ver pendientes</Link>
        </Button>
      </div>

      <Tabs navigation={{ param: "tab", defaultValue: "pendientes" }} value={tab} onValueChange={(v) => setTab(v as any)}>
        <TabsList className="flex flex-wrap justify-start h-auto w-full gap-1">
          <TabsTrigger value="pendientes" className="text-[11px]">
            A recibir <span className="ml-1 opacity-70">({buckets.pendientes.length + buckets.sustituciones.length})</span>
          </TabsTrigger>
          <TabsTrigger value="esperando" className="text-[11px]">
            En depósito <span className="ml-1 opacity-70">({buckets.esperando.length})</span>
          </TabsTrigger>
          <TabsTrigger value="listos" className="text-[11px]">
            Listos <span className="ml-1 opacity-70">({buckets.listoRetiro.length})</span>
          </TabsTrigger>
          <TabsTrigger value="pruebas" className="text-[11px]">
            En prueba <span className="ml-1 opacity-70">({buckets.pruebasActivas.length})</span>
          </TabsTrigger>
          <TabsTrigger value="cerrados" className="text-[11px]">
            Cerrados <span className="ml-1 opacity-70">({buckets.cerrados.length + buckets.pruebasCerradas.length})</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pendientes" className="mt-3 space-y-2">
          {buckets.pendientes.length === 0 && buckets.sustituciones.length === 0
            ? vacio("No hay cambios para recibir")
            : (
              <>
                {buckets.pendientes.map(renderItem)}
                {buckets.sustituciones.map(renderItem)}
              </>
            )}

        </TabsContent>
        <TabsContent value="esperando" className="mt-3 space-y-2">
          {buckets.esperando.length === 0 ? vacio("No hay cambios esperando reemplazo") : buckets.esperando.map(renderItem)}
        </TabsContent>
        <TabsContent value="listos" className="mt-3 space-y-2">
          {buckets.listoRetiro.length === 0 ? vacio("Sin cambios listos para retirar") : buckets.listoRetiro.map(renderItem)}
        </TabsContent>
        <TabsContent value="pruebas" className="mt-3 space-y-2">
          <p className="text-[11px] text-muted-foreground">
            Las pruebas se preparan desde Pendientes. Registrá la devolución solo al recibir físicamente la prenda.
          </p>
          {buckets.pruebasActivas.length === 0 ? vacio("No hay prendas en prueba") : buckets.pruebasActivas.map(renderPrueba)}
        </TabsContent>
        <TabsContent value="cerrados" className="mt-3 space-y-2">
          <p className="text-[11px] text-muted-foreground">Casos cerrados · historial y correcciones administrativas autorizadas.</p>
          {buckets.cerrados.length === 0 && buckets.pruebasCerradas.length === 0
            ? vacio("Sin casos cerrados")
            : (
              <>
                {buckets.cerrados.map(renderItem)}
                {buckets.pruebasCerradas.map(renderPrueba)}
              </>
            )}
        </TabsContent>
      </Tabs>

      <Sheet open={!!detail} onOpenChange={v => { if (!v) setDetail(null); }}><SheetContent className="overflow-y-auto">
        {detail && <><SheetHeader><SheetTitle>Cambio #{detail.id.slice(0, 8)}</SheetTitle></SheetHeader><div className="space-y-4 mt-4 text-sm">
          <p>{detail.alumnos?.nombre} {detail.alumnos?.apellido} · {estadoCambioLabel(detail.estado)}</p>
          {!detail.cerrado_at && ["aprobado","en_deposito","listo_retiro"].includes(detail.estado) && ["cambio","sustitucion_falta_stock"].includes(detail.tipo) && (
            <CambiosPreparacionSection focusId={detail.id} onUpdated={() => void load(true)} />
          )}
          <p>Original histórico: {detail.producto?.name} · {formatVariante(detail.variante_origen)}</p>
          <p>Reemplazo histórico: {formatVariante(detail.variante_destino)}</p>
          <p>Pedido: {detail.order_id || detail.compra_id || "Sin referencia"}</p>
          <p>Recepción histórica: {detail.recibido_en ? new Date(detail.recibido_en).toLocaleString("es-AR") : "Pendiente"}</p>
          <p>Stock ingresado: {detail.stock_devuelto_at || "No registrado"}</p>
          <CambioCorrectionAccess cambio={detail} onSaved={() => { setDetail(null); void load(); }} />
          {(detail.historial || []).map((h: any, i: number) => <p key={i} className="text-xs text-muted-foreground">{h.evento || h.estado} · {h.at} · {h.nota}</p>)}
        </div></>}
      </SheetContent></Sheet>

      <RegistrarCambioPresencialDialog
        open={presencialOpen}
        onOpenChange={setPresencialOpen}
        onCreated={() => void load()}
      />
    </div>
  );
};

export default DepositoCambios;
