import { useSearchParams } from "react-router-dom";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Receipt, Wallet } from "lucide-react";
import AdminPayments from "./AdminPayments";
import AdminCierreCaja from "./AdminCierreCaja";
import MonthlyBillingControl from "./MonthlyBillingControl";

/** Pagos + Cierre de caja unificados. La tab "cierre" se resuelve acá;
 *  cualquier otro valor de ?tab= lo maneja AdminPayments internamente. */
const AdminPagosHub = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedTab = searchParams.get("tab");
  const isCierre = selectedTab === "cierre";
  const isControlMensual = selectedTab === "control-mensual";

  const onChange = (value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value === "cierre" || value === "control-mensual") next.set("tab", value);
    else next.delete("tab");
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="space-y-4">
      <Tabs value={isCierre ? "cierre" : isControlMensual ? "control-mensual" : "pagos"} onValueChange={onChange}>
        <TabsList className="bg-secondary">
          <TabsTrigger value="pagos" className="gap-1.5">
            <Receipt className="w-4 h-4" /> Pagos
          </TabsTrigger>
          <TabsTrigger value="cierre" className="gap-1.5">
            <Wallet className="w-4 h-4" /> Cierre
          </TabsTrigger>
          <TabsTrigger value="control-mensual" className="gap-1.5">
            <Receipt className="w-4 h-4" /> Control mensual
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {isCierre ? <AdminCierreCaja /> : isControlMensual ? <MonthlyBillingControl /> : <AdminPayments />}
    </div>
  );
};

export default AdminPagosHub;
