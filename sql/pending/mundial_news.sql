-- Hub editorial Mundial UCI 2027. PENDIENTE: no aplicado. Tabla aislada, idempotente.
CREATE TABLE IF NOT EXISTS public.mundial_news (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 200),
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 10 AND 600),
  body text CHECK (body IS NULL OR char_length(body) <= 4000),
  category text NOT NULL CHECK (category IN ('mundial_2027','clasificacion','resultados','reybaud')),
  published_on date NOT NULL,
  source_name text,
  source_url text CHECK (source_url IS NULL OR source_url ~ '^https?://'),
  image_url text CHECK (image_url IS NULL OR image_url ~ '^https?://'),
  image_credit text,
  featured boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'borrador' CHECK (status IN ('borrador','publicada')),
  deleted_at timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.mundial_news TO anon;
GRANT SELECT, INSERT, UPDATE ON public.mundial_news TO authenticated;
GRANT ALL ON public.mundial_news TO service_role;
ALTER TABLE public.mundial_news ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mundial_news public published" ON public.mundial_news;
CREATE POLICY "mundial_news public published" ON public.mundial_news FOR SELECT TO anon, authenticated
  USING (status = 'publicada' AND deleted_at IS NULL);
DROP POLICY IF EXISTS "mundial_news admin read" ON public.mundial_news;
CREATE POLICY "mundial_news admin read" ON public.mundial_news FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "mundial_news admin insert" ON public.mundial_news;
CREATE POLICY "mundial_news admin insert" ON public.mundial_news FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "mundial_news admin update" ON public.mundial_news;
CREATE POLICY "mundial_news admin update" ON public.mundial_news FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
-- Sin política DELETE: el borrado es lógico (deleted_at), recuperable.

CREATE OR REPLACE FUNCTION public.mundial_news_touch() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS mundial_news_touch ON public.mundial_news;
CREATE TRIGGER mundial_news_touch BEFORE UPDATE ON public.mundial_news FOR EACH ROW EXECUTE FUNCTION public.mundial_news_touch();

INSERT INTO public.mundial_news (title, summary, category, published_on, source_name, source_url, featured, status)
SELECT * FROM (VALUES
 ('Gran Fondo Colombia en Medellín: Montoya y Beltrán ganan','La fecha colombiana de la UCI Gran Fondo World Series cerró con victorias de Montoya y Beltrán. Los resultados de carrera no equivalen a la clasificación oficial: esa la confirma la UCI.','resultados','2026-11-30'::date,'UCI Gran Fondo World Series','https://ucigranfondoworldseries.com/en/montoya-and-beltran-take-victory-at-uci-gran-fondo-colombia-in-medellin/',true,'publicada'),
 ('La UCI actualizó el documento de clasificación 2027','El documento oficial que regula la clasificación al Mundial 2027 forma parte del Reglamento UCI, Parte XV. Ante cualquier duda, manda siempre el texto oficial.','clasificacion','2026-11-26','Reglamento UCI','https://www.uci.org/regulations/3MyLDDrwJCJJ0BGGOFzOat',false,'publicada'),
 ('Siete Lagos: primera fecha de la World Series en Argentina','Duque y Bocchino se impusieron al sprint en un Gran Fondo Siete Lagos histórico en la Patagonia, la primera fecha del circuito disputada en el país.','resultados','2026-11-23','UCI Gran Fondo World Series','https://ucigranfondoworldseries.com/en/duque-and-bocchino-sprint-to-victory-at-historic-gran-fondo-siete-lagos-in-patagonia/',false,'publicada'),
 ('Estado al 1/12/2026: invitaciones e inscripción','A esta fecha, las invitaciones oficiales no se emiten antes del nuevo año, la inscripción requiere licencia 2027 y la plataforma todavía no está abierta. Puede cambiar: revisá la fuente oficial.','reybaud','2026-12-01','UCI Gran Fondo World Series','https://ucigranfondoworldseries.com/en/qualified-riders/',false,'publicada'),
 ('Se presentaron los circuitos del Mundial 2027','Haute-Savoie Mont-Blanc mostró los recorridos: contrarreloj de 12,7 km el 22 de agosto y Gran Fondo de 115 km o Medio Fondo de 80 km el 24 de agosto.','mundial_2027','2026-10-01','UCI Gran Fondo World Series','https://ucigranfondoworldseries.com/en/haute-savoie-mont-blanc-2027-reveals-gran-fondo-world-championship-courses/',false,'publicada')
) v WHERE NOT EXISTS (SELECT 1 FROM public.mundial_news);
