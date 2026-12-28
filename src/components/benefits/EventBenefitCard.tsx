import GroupBenefitPanel from "@/components/benefits/GroupBenefitPanel";
import scottLogo from "@/assets/email/scott-sports-logo-white.png.asset.json";
import scottPhoto from "@/assets/events/scott-marathon-edicion-2026.jpg.asset.json";
import { ChevronDown, MapPin, Mountain } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Check, Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import StudentTokenPanel from "@/components/benefits/StudentTokenPanel";
import { copyExact, formatBenefitDate, isOpenEndedBenefit, isSafeHttpsUrl, type EventBenefit } from "@/lib/eventBenefits";

interface Props {
  benefit: EventBenefit;
  /** En la ficha de la carrera no se repiten imagen, título ni «Ver carrera». */
  embedded?: boolean;
}

/** Tarjeta compartida del beneficio de una carrera: lista de Inicio y ficha del evento. */
const EventBenefitCard = ({ benefit, embedded = false }: Props) => {
  const [copied, setCopied] = useState<string | null>(null);
  const [manual, setManual] = useState<string | null>(null);
  const codeRefs = useRef<Record<string, HTMLElement | null>>({});
  const link = isSafeHttpsUrl(benefit.registration_url) ? benefit.registration_url : null;
  const image = !embedded && isSafeHttpsUrl(benefit.event_image_url) ? benefit.event_image_url : null;
  const eventDate = formatBenefitDate(benefit.event_date);
  const key = (c: { distance_label: string | null; code: string }) => `${c.distance_label ?? ""}|${c.code}`;

  const onCopy = async (c: { distance_label: string | null; code: string }) => {
    const k = key(c);
    if (await copyExact(c.code)) {
      setManual(null);
      setCopied(k);
      window.setTimeout(() => setCopied((cur) => (cur === k ? null : cur)), 3000);
      return;
    }
    // Sin portapapeles (por ejemplo en algunas apps instaladas): dejamos el código seleccionado para copiarlo a mano.
    setCopied(null);
    setManual(k);
    const el = codeRefs.current[k];
    const sel = typeof window !== "undefined" ? window.getSelection?.() : null;
    if (el && sel) {
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };

  const tokenMode = benefit.access_mode === "token_alumno";
  const groupOnly = benefit.access_mode === "grupo";
  const title = embedded ? "Tu beneficio de alumno" : benefit.event_title;

  // Fall back to the standard card if the admin changes the offer structure.
  const scott = benefit.id === "8a933075-5559-496a-a067-5683b9668743" && tokenMode
    ? benefit.conditions?.trim().replace(/\r/g, "").match(/^Para alumnos Reybaud\n• Bicicletas y accesorios con (\d+%) de descuento en efectivo o por transferencia\.\n• Repuestos durante el service con (\d+%) de descuento en efectivo o (\d+%) de descuento y (\d+) cuotas sin interés\.\n\nTodas las carreras objetivo de la escuela\n• 2x1 en service de bicicleta, uno antes y otro después de cada carrera\. (.+)\n\nScott Marathon 2027\n• Diagnóstico gratuito de la bicicleta para alumnos Reybaud\.\n\n([\s\S]+)$/)
    : null;

  if (scott) {
    const [, bikes, cash, card, payments, service, race] = scott;
    const rows = [
      [bikes, "Bicicletas y accesorios", "Efectivo o transferencia"],
      [cash, "Repuestos en el service", "En efectivo"],
      [card, "Repuestos en el service", "+ " + payments + " cuotas sin interés"],
    ];
    const figure = "w-[4.5rem] shrink-0 font-heading text-3xl italic font-bold text-primary border-r border-border";
    const arrow = <ChevronDown aria-hidden className="size-5 shrink-0 group-open:rotate-180" />;
    return (
      <article aria-label={embedded ? "Beneficio de alumno: " + benefit.event_title : benefit.event_title} className="space-y-3 text-foreground">
        <header className="relative isolate overflow-hidden rounded-xl bg-black px-5 py-7 text-white">
          <img src={scottPhoto.url} alt="" className="absolute inset-0 -z-20 size-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black via-black/75 to-transparent" />
          <img src={scottLogo.url} alt="SCOTT" className="w-36 max-h-14 object-contain object-left" />
          <p className="mt-2 flex items-center gap-1 text-sm font-semibold"><MapPin aria-hidden className="size-4" /> Pilar y San Isidro</p>
        </header>
        {!isOpenEndedBenefit(benefit.valid_until) && <p>Usalo hasta el {formatBenefitDate(benefit.valid_until)} inclusive</p>}
        <h2 className="font-heading text-xl font-semibold">Para alumnos Reybaud</h2>
        <div className="divide-y divide-border rounded-xl border border-border bg-card px-3">
          {rows.map(([amount, label, detail]) => (
            <div key={detail} className="flex items-center gap-3 py-3">
              <strong className={figure}>{amount}</strong>
              <div><p className="font-heading text-lg leading-tight">{label}</p><p className="text-sm text-muted-foreground">{detail}</p></div>
            </div>
          ))}
        </div>
        <h3 className="font-heading text-xl font-semibold">Carreras objetivo</h3>
        <details className="group rounded-xl border border-border bg-card">
          <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
            <strong className={figure}>2×1</strong>
            <span className="flex-1"><span className="block font-heading text-lg">Service de bicicleta</span><span className="block text-sm text-muted-foreground">Antes y después de cada carrera</span></span>{arrow}
          </summary>
          <p className="px-3 pb-3 text-sm">Un service antes y otro después de cada carrera objetivo de la escuela. {service}</p>
        </details>
        <details className="group rounded-xl border border-primary bg-card">
          <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
            <Mountain aria-hidden className="size-8 shrink-0 text-primary" />
            <span className="flex-1"><span className="block font-heading text-lg">{benefit.event_title}</span><span className="block text-sm text-muted-foreground">Diagnóstico gratis y más beneficios</span></span>{arrow}
          </summary>
          <div className="space-y-3 px-3 pb-3 text-sm">
            {!embedded && eventDate && <p>{eventDate} · {benefit.event_location}</p>}
            <p>Diagnóstico gratuito de la bicicleta para alumnos Reybaud.</p>
            <p className="whitespace-pre-line break-words">{race}</p>
            {!embedded && <Button asChild variant="outline" className="min-h-11 w-full"><Link to={`/eventos/${benefit.event_id}`}>Ver carrera</Link></Button>}
          </div>
        </details>
        <StudentTokenPanel benefitId={benefit.id} />
        {benefit.group && <GroupBenefitPanel group={benefit.group} />}
      </article>
    );
  }

  return (
    <article className="overflow-hidden rounded-xl border border-border bg-card" aria-label={embedded ? `Beneficio de alumno: ${benefit.event_title}` : benefit.event_title}>
      {image && <img src={image} alt="" loading="lazy" className="h-32 w-full object-cover" />}
      <div className="space-y-3 p-4">
        <div className="space-y-1">
          {!groupOnly && <p className="text-sm font-semibold uppercase tracking-wider text-primary break-words">{benefit.discount_label}</p>}
          <h2 className="font-heading text-lg font-semibold leading-tight text-foreground break-words">{title}</h2>
          {!embedded && eventDate && (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Carrera: {eventDate}{benefit.event_location ? ` · ${benefit.event_location}` : ""}</span>
            </p>
          )}
          {!groupOnly && !isOpenEndedBenefit(benefit.valid_until) && <p className="text-sm font-medium text-foreground">Usalo hasta el {formatBenefitDate(benefit.valid_until)} inclusive</p>}
        </div>

        {benefit.conditions && <p className="whitespace-pre-line text-sm text-muted-foreground break-words">{benefit.conditions}</p>}

        {tokenMode && <StudentTokenPanel benefitId={benefit.id} />}

        {!tokenMode && !groupOnly && <ul className="space-y-2" aria-label="Códigos de descuento">
          {benefit.codes.map((c) => {
            const k = key(c);
            const isCopied = copied === k;
            return (
              <li key={k} className="rounded-lg border border-dashed border-border bg-background px-3 py-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="min-w-0 flex-1 basis-32">
                    {c.distance_label && <p className="text-xs uppercase tracking-wider text-muted-foreground">{c.distance_label}</p>}
                    <p ref={(el) => { codeRefs.current[k] = el; }} className="select-all break-all font-mono text-lg font-semibold text-foreground">{c.code}</p>
                  </div>
                  <Button
                    type="button"
                    variant={isCopied ? "success" : "cyan"}
                    className="min-h-[44px] min-w-[120px] shrink-0 gap-2 text-base"
                    onClick={() => onCopy(c)}
                    aria-label={`Copiar código ${c.code}${c.distance_label ? ` (${c.distance_label})` : ""}`}
                  >
                    {isCopied ? <Check className="h-5 w-5" aria-hidden="true" /> : <Copy className="h-5 w-5" aria-hidden="true" />}
                    {isCopied ? "Copiado" : "Copiar"}
                  </Button>
                </div>
                {manual === k && (
                  <p role="alert" className="mt-2 text-sm text-foreground">
                    No pudimos copiarlo automáticamente. Dejamos el código seleccionado: mantenelo presionado y elegí «Copiar».
                  </p>
                )}
              </li>
            );
          })}
        </ul>}

        {benefit.group && <GroupBenefitPanel group={benefit.group} />}

        <p role="status" aria-live="polite" className={copied ? "text-sm font-medium text-foreground" : "sr-only"}>{copied ? "Código copiado" : ""}</p>

        <div className="flex flex-col gap-2">
          {tokenMode ? null : link ? (
            <Button asChild variant="gold" className="min-h-[48px] w-full gap-2">
              <a href={link} target="_blank" rel="noopener noreferrer">
                Ir a la inscripción <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">(abre en una nueva pestaña)</span>
              </a>
            </Button>
          ) : groupOnly ? null : (
            <p className="rounded-lg border border-border px-3 py-3 text-center text-sm text-muted-foreground">
              Inscripción no disponible por el momento. Consultá la ficha de la carrera.
            </p>
          )}
          {!embedded && (
            <Button asChild variant="outline" className="min-h-[44px] w-full">
              <Link to={`/eventos/${benefit.event_id}`}>Ver carrera</Link>
            </Button>
          )}
        </div>
      </div>
    </article>
  );
};

export default EventBenefitCard;
