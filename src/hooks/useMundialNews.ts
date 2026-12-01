import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { MUNDIAL_SEED_NEWS, type MundialNewsItem } from "@/lib/mundialNews";

/** Lee noticias publicadas; mientras la tabla no exista usa el contenido base. */
export function useMundialNews() {
  return useQuery({
    queryKey: ["mundial-news-public"],
    staleTime: 60_000,
    queryFn: async (): Promise<{ items: MundialNewsItem[]; fromSeed: boolean }> => {
      const { data, error } = await (supabase as any)
        .from("mundial_news")
        .select("id,title,summary,body,category,published_on,source_name,source_url,image_url,image_credit,featured,status,deleted_at")
        .eq("status", "publicada").is("deleted_at", null)
        .order("published_on", { ascending: false });
      if (error || !data) return { items: MUNDIAL_SEED_NEWS, fromSeed: true };
      return { items: data as MundialNewsItem[], fromSeed: false };
    },
  });
}
