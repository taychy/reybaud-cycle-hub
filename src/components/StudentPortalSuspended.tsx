import { ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { STUDENT_PORTAL_SUSPENSION_MESSAGE } from "@/lib/studentPortalAccess";

export default function StudentPortalSuspended() {
  return (
    <main className="min-h-screen bg-background px-6 flex items-center justify-center">
      <section className="max-w-md space-y-6 text-center" aria-labelledby="access-review-title">
        <ShieldX className="mx-auto h-12 w-12 text-primary" aria-hidden="true" />
        <h1 id="access-review-title" className="text-2xl font-heading text-foreground">Acceso temporalmente suspendido</h1>
        <p className="text-muted-foreground">{STUDENT_PORTAL_SUSPENSION_MESSAGE}</p>
        <Button variant="gold" asChild><a href="mailto:natalia@ciclismoreybaud.com">Contactar a Natalia</a></Button>
        <div><Button variant="outline" asChild><a href="/">Volver al inicio público</a></Button></div>
      </section>
    </main>
  );
}