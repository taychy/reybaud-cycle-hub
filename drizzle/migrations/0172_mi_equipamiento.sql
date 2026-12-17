CREATE TABLE IF NOT EXISTS public.equipamiento_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  etapa smallint NOT NULL CHECK (etapa BETWEEN 1 AND 4),
  orden smallint NOT NULL DEFAULT 0,
  nombre text NOT NULL,
  prioridad text NOT NULL CHECK (prioridad IN ('alta','media','opcional')),
  descripcion text NOT NULL DEFAULT '',
  marcas text[] NOT NULL DEFAULT '{}',
  obligatorio boolean NOT NULL DEFAULT false,
  activo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.alumno_equipamiento (
  alumno_id uuid NOT NULL REFERENCES public.alumnos(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.equipamiento_items(id) ON DELETE CASCADE,
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('tengo','pendiente','no_aplica')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (alumno_id, item_id)
);
CREATE INDEX IF NOT EXISTS alumno_equipamiento_item_id_idx ON public.alumno_equipamiento (item_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.equipamiento_items TO authenticated;
GRANT ALL ON public.equipamiento_items TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.alumno_equipamiento TO authenticated;
GRANT ALL ON public.alumno_equipamiento TO service_role;

ALTER TABLE public.equipamiento_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alumno_equipamiento ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS equipamiento_items_select ON public.equipamiento_items;
CREATE POLICY equipamiento_items_select ON public.equipamiento_items FOR SELECT TO authenticated
  USING (activo OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
DROP POLICY IF EXISTS equipamiento_items_admin_insert ON public.equipamiento_items;
CREATE POLICY equipamiento_items_admin_insert ON public.equipamiento_items FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
DROP POLICY IF EXISTS equipamiento_items_admin_update ON public.equipamiento_items;
CREATE POLICY equipamiento_items_admin_update ON public.equipamiento_items FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
DROP POLICY IF EXISTS equipamiento_items_admin_delete ON public.equipamiento_items;
CREATE POLICY equipamiento_items_admin_delete ON public.equipamiento_items FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

-- Lectura: el propio alumno, y profesores/administración solo sobre las fichas que ya pueden ver (RLS de alumnos).
DROP POLICY IF EXISTS alumno_equipamiento_select ON public.alumno_equipamiento;
CREATE POLICY alumno_equipamiento_select ON public.alumno_equipamiento FOR SELECT TO authenticated
  USING ((select public.student_portal_data_allowed())
         AND (alumno_id = (select public.current_alumno_id()) OR alumno_id IN (SELECT a.id FROM public.alumnos a)));
DROP POLICY IF EXISTS alumno_equipamiento_insert ON public.alumno_equipamiento;
CREATE POLICY alumno_equipamiento_insert ON public.alumno_equipamiento FOR INSERT TO authenticated
  WITH CHECK ((select public.student_portal_data_allowed()) AND alumno_id = (select public.current_alumno_id()));
DROP POLICY IF EXISTS alumno_equipamiento_update ON public.alumno_equipamiento;
CREATE POLICY alumno_equipamiento_update ON public.alumno_equipamiento FOR UPDATE TO authenticated
  USING ((select public.student_portal_data_allowed()) AND alumno_id = (select public.current_alumno_id()))
  WITH CHECK ((select public.student_portal_data_allowed()) AND alumno_id = (select public.current_alumno_id()));

CREATE OR REPLACE FUNCTION public._alumno_equipamiento_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.estado = 'no_aplica' AND EXISTS (SELECT 1 FROM public.equipamiento_items i WHERE i.id = NEW.item_id AND i.obligatorio) THEN
    RAISE EXCEPTION 'Este material es obligatorio y no puede marcarse como «no aplica».' USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._alumno_equipamiento_guard() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS alumno_equipamiento_guard ON public.alumno_equipamiento;
CREATE TRIGGER alumno_equipamiento_guard BEFORE INSERT OR UPDATE ON public.alumno_equipamiento
  FOR EACH ROW EXECUTE FUNCTION public._alumno_equipamiento_guard();

INSERT INTO public.equipamiento_items (codigo, etapa, orden, nombre, prioridad, descripcion, marcas, obligatorio) VALUES
 ('bicicleta',1,1,'Bicicleta en buen estado','alta','Revisá frenos, transmisión, presión y ruedas antes de cada salida.','{SCOTT}',false),
 ('casco',1,2,'Casco','alta','Obligatorio. Certificado, del talle correcto y bien ajustado. Reemplazalo después de un impacto.','{SCOTT,Giro,MET}',true),
 ('anteojos',1,3,'Anteojos','alta','Protección contra rayos UV, viento e insectos.','{SCOTT,Oakley,"Rudy Project"}',false),
 ('luces',1,4,'Luces delantera y trasera','alta','Blanca adelante y roja atrás. Salí siempre con carga.','{CatEye,Lezyne}',false),
 ('caramanola',1,5,'Caramañola','alta','Con agua y bien ajustada en el portacaramañola.','{Elite,Tacx}',false),
 ('calza_corta',1,6,'Calza corta','media','Con badana; se usa sin ropa interior.','{Santini,SCOTT}',false),
 ('jersey',1,7,'Jersey','media','Respirable y con bolsillos traseros.','{Santini,SCOTT}',false),
 ('guantes_cortos',1,8,'Guantes cortos','media','Mejoran el agarre y protegen las manos.','{Santini,SCOTT}',false),
 ('medias_cortas',1,9,'Medias cortas','media','Transpirables.','{Santini,SCOTT}',false),
 ('bolsito',2,1,'Bolsito','alta','Bien firme, sin interferir con ruedas, cables ni pedaleo.','{Syncros,Topeak,Lezyne}',false),
 ('camara_repuesto',2,2,'Cámara de repuesto','alta','Del rodado, ancho y válvula de tu bicicleta.','{Continental,Schwalbe,Vittoria}',false),
 ('palancas',2,3,'Palancas desmontables','alta','4 palancas plásticas reforzadas.','{"Park Tool","Pedro’s",Topeak}',false),
 ('inflador',2,4,'Inflador portátil','alta','Compatible con tu válvula.','{Lezyne,Topeak,SKS}',false),
 ('multiherramienta',2,5,'Multiherramienta','alta','Con llaves Allen y Torx.','{Syncros,Topeak,Crankbrothers}',false),
 ('parches',2,6,'Parches','media','Como respaldo de la cámara de repuesto.','{"Park Tool","Tip Top"}',false),
 ('kit_tubeless',2,7,'Kit tubeless (si corresponde)','media','Mechas y una cámara compatible.','{Dynaplug,Lezyne}',false),
 ('primera_piel',3,1,'Primera piel','media','Primera de las capas: transpirable.','{Santini,SCOTT}',false),
 ('sudadera',3,2,'Sudadera o capa intermedia','media','Capa de aislamiento.','{Santini,SCOTT}',false),
 ('chaleco',3,3,'Chaleco','media','Cortaviento.','{Santini,SCOTT}',false),
 ('campera_invierno',3,4,'Campera de invierno','media','Que ajuste bien en posición de pedaleo.','{Santini,SCOTT}',false),
 ('calza_larga',3,5,'Calza larga','media','Con badana, térmica.','{Santini,SCOTT}',false),
 ('guantes_largos',3,6,'Guantes largos','media','Que permitan manejar bien los frenos.','{Santini,SCOTT}',false),
 ('cuellito',3,7,'Cuellito','opcional','Protege cuello y cara.','{Santini,Buff}',false),
 ('punteras',3,8,'Punteras','opcional','Cortan el viento; con más frío, cubrezapatillas.','{Santini,SCOTT}',false),
 ('calzado',4,1,'Calzado de ciclismo','media','Buen ajuste y compatibilidad con las calas.','{SCOTT,Shimano}',false),
 ('calas',4,2,'Calas','media','SPD-SL para ruta o SPD de dos tornillos. Practicá el desenganche.','{Shimano}',false),
 ('ciclocomputador',4,3,'Ciclocomputador GPS','opcional','Velocidad, distancia y tiempo; sensores y navegación.','{Garmin,iGPSPORT}',false),
 ('banda_fc',4,4,'Banda de frecuencia cardíaca','opcional','Para entrenar por zonas. ANT+ o Bluetooth.','{Garmin,iGPSPORT}',false),
 ('segunda_caramanola',4,5,'Segunda caramañola','opcional','Para fondos y días de calor.','{Elite,Tacx}',false)
ON CONFLICT (codigo) DO NOTHING;