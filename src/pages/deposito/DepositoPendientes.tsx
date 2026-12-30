import { useState } from "react";
import { RefreshCw, Shirt, ShoppingBag, Search, SlidersHorizontal, ChevronDown, MapPin, ClipboardList, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { coincide, fases, tipos, type Tipo } from "@/lib/depositoPendientes";
import { useDepositoPendientes } from "@/hooks/useDepositoPendientes";
import CambiosPreparacionSection from "@/components/deposito/CambiosPreparacionSection";
import PruebasPreparacionSection from "@/components/deposito/PruebasPreparacionSection";
import RevisionHistorica from "@/components/deposito/RevisionHistorica";
import DepositoPedidos from "./DepositoPedidos";
import DepositoPreventas from "./DepositoPreventas";

const categorias = {
  venta: { icon: ShoppingBag, label:"Venta", color:"text-cyan" },
  cambio: { icon: RefreshCw, label:"Cambio", color:"text-primary" },
  prueba: { icon: Shirt, label:"Prueba", color:"text-emerald-400" },
  preventa: { icon: ClipboardList, label:"Preventa", color:"text-violet-300" },
};
const tones = {
  stock:"bg-amber-500/15 text-amber-300", revisar:"bg-violet-500/15 text-violet-300",
  pendiente:"bg-muted text-foreground", preparando:"bg-cyan/15 text-cyan",
  listo:"bg-emerald-500/15 text-emerald-400", retorno:"bg-amber-500/15 text-amber-300",
  transito:"bg-muted text-foreground",
};

export default function DepositoPendientes({params}:{params:URLSearchParams}) {
  const {data:rows=[],isFetching,isLoading,isError,refetch} = useDepositoPendientes();
  const [q,setQ] = useState(params.get("q") || "");
  const preset = params.get("tipo") || "";
  const [tipo,setTipo] = useState(Object.keys(tipos).includes(preset) ? preset : "todos");
  const status = params.get("estado") || "";
  const [fase,setFase] = useState(Object.keys(fases).includes(status) ? status : "todos");
  const [expanded,setExpanded] = useState<string | undefined>();
  const filtered = rows.filter(r=>coincide(r,q) && (fase==="todos" || fase===r.fase));
  const list = filtered.filter(r=>tipo==="todos" || tipo===r.tipo);
  const cats = (Object.keys(tipos) as Tipo[]).filter(t=>t!=="preventa" || tipo===t || rows.some(r=>r.tipo===t));
  const refresh = () => { void refetch(); };
  const reset = () => {setQ("");setTipo("todos");setFase("todos");setExpanded(undefined);};
  return <div className="space-y-3 min-w-0">
    <div className="flex items-center gap-3">
      <h1 className="font-heading text-2xl font-bold">Pendientes</h1>
      {!isLoading && !isError && <span aria-live="polite" className="bg-muted rounded-md py-1 px-2 text-sm font-semibold">{list.length===rows.length ? rows.length : list.length+" de "+rows.length}</span>}
      <Button className="ml-auto" size="icon" variant="ghost" onClick={refresh} disabled={isFetching} aria-label="Actualizar pendientes">
        <RefreshCw className={isFetching?"w-4 h-4 animate-spin":"w-4 h-4"}/>
      </Button>
    </div>
    <div className="flex flex-wrap gap-2">
      <div className="relative flex-1 min-w-[180px]">
        <Search className="absolute left-3 top-3 w-4 h-4 text-muted-foreground"/>
        <Input value={q} onChange={e=>{setQ(e.target.value);setExpanded(undefined);}}
          className="px-9 h-10" aria-label="Buscar pendientes" placeholder="Pedido, nombre o producto"/>
        {q && <button aria-label="Borrar búsqueda" className="absolute top-0 right-0 h-10 w-10 grid place-items-center" onClick={()=>{setQ("");setExpanded(undefined);}}><X className="h-4 w-4"/></button>}
      </div>
      <Select value={fase} onValueChange={v=>{setFase(v);setExpanded(undefined);}}>
        <SelectTrigger aria-label="Filtrar por estado" className={fase==="todos"?"w-auto gap-1":"w-auto gap-2 border-primary text-primary"}>
          <SlidersHorizontal className="w-4 h-4"/><span className={fase==="todos"?"sr-only sm:not-sr-only":""}><SelectValue/></span>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="todos">Todos los estados</SelectItem>
          {Object.entries(fases).map(([v,t])=><SelectItem value={v} key={v}>{t}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
    <div className="flex gap-x-2 sm:gap-x-5 flex-wrap border-b border-border justify-between sm:justify-start">
      {(["todos" as const,...cats]).map(t=><button key={t} aria-pressed={tipo===t} onClick={()=>{setTipo(t);setExpanded(undefined);}}
        className={"text-[13px] sm:text-sm py-2 min-h-10 border-b-2 "+(tipo===t?"border-primary text-primary font-semibold":"border-transparent text-foreground/75")}>
        {t==="todos"?"Todo":tipos[t]} <span className="tabular-nums">{t==="todos"?filtered.length:filtered.filter(r=>r.tipo===t).length}</span>
      </button>)}
    </div>
    {isLoading ? <p role="status" className="text-sm animate-pulse">Cargando pendientes…</p>
    : isError ? <div role="alert" className="text-sm text-amber-300">No se pudo verificar la lista completa. <Button variant="outline" onClick={refresh}>Reintentar</Button></div>
    : !list.length ? <p className="text-sm text-muted-foreground py-3">{rows.length?"Sin coincidencias para estos filtros.":"No quedan pendientes."}</p>
    : <div className="space-y-3">
      {list.length>1 && <p className="text-sm text-muted-foreground">Primero los más antiguos</p>}
      {list.map(r=>{
        const id=r.tipo+":"+r.id;
        const open = expanded===id || (expanded===undefined && list.length===1 && !!q.trim());
        const {icon:Icon,label,color}=categorias[r.tipo];
        return <article key={id} className="rounded-xl bg-card border border-border min-w-0">
          <button type="button" aria-expanded={open} onClick={()=>setExpanded(open?"":id)} className="w-full text-left p-3 sm:p-4 block space-y-1.5">
            <span className="flex items-center justify-between gap-2 flex-wrap">
              <span className={"flex items-center gap-2 uppercase font-heading font-bold tracking-wide "+color}><Icon className="w-4 h-4"/>{label}{r.ref?" #"+r.ref:""}</span>
              <span className={"rounded-md px-2 py-1 text-xs font-semibold "+tones[r.fase]}>{fases[r.fase]}</span>
            </span>
            <span className="font-semibold text-base block break-words">{r.nombre}</span>
            <span className="text-sm block break-words">{r.articulo}</span>
            <span className="flex items-center flex-wrap text-[13px] text-foreground/75 gap-2">
              {new Date(r.fecha).toLocaleDateString("es-AR",{day:"numeric",month:"short",year:"numeric",timeZone:"America/Argentina/Buenos_Aires"})}
              {r.sede && <span className="flex gap-1 items-center"><MapPin className="size-3.5"/>{r.sede}</span>}
              <span>{r.detalle}</span>
              <ChevronDown className={"w-4 h-4 ml-auto shrink-0 "+(open?"rotate-180":"")}/>
            </span>
          </button>
          {open && <div className="min-w-0 border-t border-border p-1 sm:p-3">
            {r.tipo==="cambio" ? <CambiosPreparacionSection focusId={r.id} onUpdated={refresh}/>
            :r.tipo==="prueba" ? <PruebasPreparacionSection focusId={r.id} onUpdated={refresh}/>
            :r.tipo==="venta" ? <DepositoPedidos focusId={r.id} onUpdated={refresh}/>
            : <DepositoPreventas focusId={r.id} onUpdated={refresh}/>}
          </div>}
        </article>;
      })}
    </div>}
    {(q || tipo!=="todos" || fase!=="todos") && <Button variant="outline" className="w-full" onClick={reset}>Ver todos los pendientes</Button>}
    <RevisionHistorica/>
  </div>;
}
