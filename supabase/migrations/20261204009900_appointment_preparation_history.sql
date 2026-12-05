CREATE TABLE IF NOT EXISTS public.appointment_preparation_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  preparation_id uuid NOT NULL REFERENCES public.appointment_preparations(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL,
  actor_id uuid,
  changed_at timestamptz NOT NULL DEFAULT now(),
  changed_fields text[] NOT NULL
);

CREATE INDEX IF NOT EXISTS appointment_preparation_history_preparation_changed_idx
  ON public.appointment_preparation_history(preparation_id, changed_at DESC);

ALTER TABLE public.appointment_preparation_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS preparation_history_read ON public.appointment_preparation_history;
CREATE POLICY preparation_history_read ON public.appointment_preparation_history
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.appointment_preparations p WHERE p.id = preparation_id)
  );

GRANT SELECT ON public.appointment_preparation_history TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.appointment_preparation_history FROM authenticated, anon;

CREATE OR REPLACE FUNCTION public.record_preparation_history()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE fields text[];
BEGIN
  SELECT array_agg(n.key ORDER BY n.key) INTO fields FROM jsonb_each(to_jsonb(NEW)) n
    WHERE n.key <> 'updated_at' AND n.value IS DISTINCT FROM to_jsonb(OLD)->n.key;
  IF fields IS NOT NULL THEN
    INSERT INTO public.appointment_preparation_history(preparation_id, tenant_id, actor_id, changed_fields)
    VALUES (NEW.id, NEW.tenant_id, auth.uid(), fields);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS record_preparation_history ON public.appointment_preparations;
CREATE TRIGGER record_preparation_history
  AFTER UPDATE ON public.appointment_preparations
  FOR EACH ROW EXECUTE FUNCTION public.record_preparation_history();
