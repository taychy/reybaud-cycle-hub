import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { MUNDIAL_CATEGORY_LABEL, formatNewsDate, isSafeHttpUrl, type MundialNewsItem } from "@/lib/mundialNews";

export default function MundialNewsCard({ item, featured = false }: { item: MundialNewsItem; featured?: boolean }) {
  return (
    <article className={`rounded-2xl border border-border bg-card overflow-hidden ${featured ? "ring-1 ring-primary/40" : ""}`}>
      {item.image_url && isSafeHttpUrl(item.image_url) && (
        <figure>
          <img src={item.image_url} alt="" loading="lazy" className="w-full aspect-[16/9] object-cover" />
          {item.image_credit && <figcaption className="px-4 pt-1 text-[11px] text-muted-foreground">Foto: {item.image_credit}</figcaption>}
        </figure>
      )}
      <div className="p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary">{MUNDIAL_CATEGORY_LABEL[item.category]}</Badge>
          <time dateTime={item.published_on}>{formatNewsDate(item.published_on)}</time>
          {featured && <span className="text-primary font-semibold">Destacada</span>}
        </div>
        <h3 className={`font-heading font-bold text-foreground ${featured ? "text-xl" : "text-base"}`}>{item.title}</h3>
        <p className="text-sm text-muted-foreground">{item.summary}</p>
        {item.body && <p className="text-sm text-foreground/90 whitespace-pre-line">{item.body}</p>}
        {isSafeHttpUrl(item.source_url) && (
          <a href={item.source_url!} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
            Leer fuente{item.source_name ? ` · ${item.source_name}` : ""} <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    </article>
  );
}
