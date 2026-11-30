ALTER TABLE public.appointments
  ADD COLUMN dashboard_contact_id uuid REFERENCES public.contacts (id) ON DELETE SET NULL;

CREATE INDEX appointments_dashboard_contact_id_idx
  ON public.appointments (dashboard_contact_id)
  WHERE dashboard_contact_id IS NOT NULL;

CREATE FUNCTION public.guard_appointment_dashboard_contact()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.dashboard_contact_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.contacts
    WHERE id = NEW.dashboard_contact_id AND tenant_id = NEW.tenant_id
  ) THEN
    RAISE EXCEPTION 'Ansprechperson gehört nicht zum Büro des Termins' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_appointment_dashboard_contact() FROM PUBLIC;

CREATE TRIGGER guard_appointment_dashboard_contact
BEFORE INSERT OR UPDATE OF dashboard_contact_id, tenant_id ON public.appointments
FOR EACH ROW EXECUTE FUNCTION public.guard_appointment_dashboard_contact();
