-- Delivery and acknowledgement of home feedback, independent of subscription.
CREATE TABLE IF NOT EXISTS public.coach_feedback_delivery (
  feedback_id uuid PRIMARY KEY REFERENCES public.feedback_coach(id) ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now(),
  email_message_id text,
  read_at timestamptz
);
ALTER TABLE public.coach_feedback_delivery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coach_feedback_delivery FROM anon, authenticated;
GRANT SELECT, UPDATE (read_at) ON public.coach_feedback_delivery TO authenticated;
GRANT ALL ON public.coach_feedback_delivery TO service_role;

-- Use a non-recursive lookup: feedback access policy consults receipts, so the
-- receipt policies must not query feedback_coach. Store the canonical owner.
ALTER TABLE public.coach_feedback_delivery ADD COLUMN IF NOT EXISTS alumno_id uuid NOT NULL REFERENCES public.alumnos(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS coach_feedback_delivery_alumno_sent_idx ON public.coach_feedback_delivery(alumno_id, sent_at DESC);

CREATE POLICY "Alumno can read own feedback receipts" ON public.coach_feedback_delivery
  FOR SELECT TO authenticated USING (alumno_id = (SELECT public.current_alumno_id()));
CREATE POLICY "Admin can preview feedback receipts" ON public.coach_feedback_delivery
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Alumno can acknowledge own pending feedback" ON public.coach_feedback_delivery
  FOR UPDATE TO authenticated
  USING (alumno_id = (SELECT public.current_alumno_id()) AND read_at IS NULL AND sent_at > now() - interval '72 hours')
  WITH CHECK (alumno_id = (SELECT public.current_alumno_id()) AND read_at IS NOT NULL AND sent_at > now() - interval '72 hours');

CREATE OR REPLACE FUNCTION public.stamp_coach_feedback_read()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.read_at IS NULL AND NEW.read_at IS NOT NULL THEN NEW.read_at := now(); END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER coach_feedback_read_stamp BEFORE UPDATE OF read_at ON public.coach_feedback_delivery
FOR EACH ROW EXECUTE FUNCTION public.stamp_coach_feedback_read();

-- Keep the exception limited to the one unread feedback item during its window.
CREATE POLICY "Alumno can read pending emailed feedback" ON public.feedback_coach
  FOR SELECT TO authenticated USING (
    alumno_id = (SELECT public.current_alumno_id())
    AND EXISTS (
      SELECT 1 FROM public.coach_feedback_delivery d
      WHERE d.feedback_id = feedback_coach.id AND d.alumno_id = feedback_coach.alumno_id
        AND d.read_at IS NULL AND d.sent_at > now() - interval '72 hours'
    )
  );

-- Backfill recent successful emails only when recipient, timestamp and content
-- identify exactly one feedback and each feedback matches exactly one email.
WITH matches AS (
  SELECT f.id AS feedback_id, f.alumno_id, e.id AS log_id,
         e.created_at AS sent_at, e.message_id AS email_message_id,
         count(*) OVER (PARTITION BY e.id) AS per_email,
         count(*) OVER (PARTITION BY f.id) AS per_feedback
  FROM public.email_send_log e
  JOIN public.alumnos a ON lower(btrim(a.email)) = lower(btrim(e.recipient_email))
  JOIN public.feedback_coach f ON f.alumno_id = a.id
    AND f.created_at <= e.created_at
    AND f.created_at >= e.created_at - interval '10 minutes'
  WHERE e.template_name = 'coach-feedback' AND e.status = 'sent'
    AND e.created_at > now() - interval '72 hours'
    AND length(btrim(split_part(f.comentario, '---DETALLE---', 1))) > 0
    AND strpos(coalesce(e.metadata->'snapshot'->>'text',''), btrim(split_part(f.comentario, '---DETALLE---', 1))) > 0
    AND NOT EXISTS (SELECT 1 FROM public.email_send_log b WHERE b.message_id = e.message_id AND b.status = 'bounced')
)
INSERT INTO public.coach_feedback_delivery(feedback_id, alumno_id, sent_at, email_message_id)
SELECT feedback_id, alumno_id, sent_at, email_message_id FROM matches
WHERE per_email = 1 AND per_feedback = 1
ON CONFLICT (feedback_id) DO NOTHING;
