import { useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dumbbell, FileSpreadsheet } from "lucide-react";
import { ImportPlanContent } from "./ImportPlan";
import MonthOverview from "@/components/admin/trainings/MonthOverview";
import MonthDetail from "@/components/admin/trainings/MonthDetail";

const Trainings = () => {
  const [params, setParams] = useSearchParams();
  const monthParam = params.get("month");
  const selectedMonth = monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam) ? monthParam : null;
  const setSelectedMonth = (month: string | null) => setParams((current) => { const next = new URLSearchParams(current); next.delete("trainingId"); next.delete("trainingView"); if (month) next.set("month", month); else next.delete("month"); return next; }, { replace: true });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-heading font-bold uppercase tracking-wider text-foreground">
          Entrenamientos
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Planificación y gestión de entrenamientos
        </p>
      </div>

      <Tabs navigation={{ param: "tab", values: ["planificacion","importar"] }} defaultValue="planificacion" className="w-full">
        <TabsList className="bg-secondary">
          <TabsTrigger value="planificacion" className="gap-1.5">
            <Dumbbell className="w-4 h-4" />
            Planificación
          </TabsTrigger>
          <TabsTrigger value="importar" className="gap-1.5">
            <FileSpreadsheet className="w-4 h-4" />
            Importar Plan
          </TabsTrigger>
        </TabsList>

        <TabsContent value="planificacion" className="mt-4">
          {selectedMonth ? (
            <MonthDetail month={selectedMonth} onBack={() => setSelectedMonth(null)} />
          ) : (
            <MonthOverview onSelectMonth={setSelectedMonth} />
          )}
        </TabsContent>

        <TabsContent value="importar" className="mt-4">
          <ImportPlanContent />
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default Trainings;
