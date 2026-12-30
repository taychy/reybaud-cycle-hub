import { useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import DepositoPedidos from "./DepositoPedidos";
import DepositoPreventas from "./DepositoPreventas";
import DepositoPendientes from "./DepositoPendientes";

export default function DepositoVentas() {
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab");
  const tab = raw === "pedidos" || raw === "preventas" ? raw : "pendientes";
  return (
    <Tabs navigation={{}} value={tab} onValueChange={v=>setParams({tab:v},{replace:true})} className="min-w-0">
      <TabsList className="grid grid-cols-3 w-full max-w-2xl">
        <TabsTrigger value="pendientes" className="px-1">Pendientes</TabsTrigger>
        <TabsTrigger value="pedidos" className="px-1">Pedidos</TabsTrigger>
        <TabsTrigger value="preventas" className="px-1">Preventas</TabsTrigger>
      </TabsList>
      <TabsContent value="pendientes" className="mt-4">
        <DepositoPendientes params={params} key={params.toString()}/>
      </TabsContent>
      <TabsContent value="pedidos" className="mt-4">
        <DepositoPedidos title="Pedidos de tienda"/>
      </TabsContent>
      <TabsContent value="preventas" className="mt-4">
        <DepositoPreventas/>
      </TabsContent>
    </Tabs>
  );
}
