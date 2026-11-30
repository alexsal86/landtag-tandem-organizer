-- Wiederverwendbare Terminvorlagen für die Angaben „Für den Abgeordneten“:
-- Beitrag, Redezeit, Dresscode, Darstellungsmodus und Abfahrtspuffer.
--
-- Bewusst eine eigene Tabelle statt appointment_preparation_templates:
-- deren template_data beschreibt den Aufbau eines Briefings und wird beim
-- Anlegen einer Vorbereitung ausgewertet, nicht beim Anlegen eines Termins.
CREATE TABLE IF NOT EXISTS public.appointment_focus_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (btrim(name) <> ''),
  dashboard_contribution text,
  dashboard_contribution_minutes integer
    CHECK (dashboard_contribution_minutes IS NULL OR dashboard_contribution_minutes BETWEEN 1 AND 1440),
  dashboard_dress_code text,
  dashboard_focus text
    CHECK (dashboard_focus IS NULL OR dashboard_focus IN ('auto', 'detailed', 'compact', 'hint')),
  departure_buffer_minutes integer
    CHECK (departure_buffer_minutes IS NULL OR departure_buffer_minutes BETWEEN 0 AND 60),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.appointment_focus_templates OWNER TO postgres;

-- Ein Name je Mandant, unabhängig von Groß-/Kleinschreibung.
CREATE UNIQUE INDEX IF NOT EXISTS appointment_focus_templates_tenant_name_key
  ON public.appointment_focus_templates (tenant_id, lower(name));
CREATE INDEX IF NOT EXISTS idx_appointment_focus_templates_tenant
  ON public.appointment_focus_templates (tenant_id);

CREATE OR REPLACE TRIGGER trg_appointment_focus_templates_updated_at
  BEFORE UPDATE ON public.appointment_focus_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.appointment_focus_templates ENABLE ROW LEVEL SECURITY;

-- Lesen: alle Mitglieder des Mandanten (nur aktive Vorlagen).
CREATE POLICY "Users can read appointment focus templates in their tenant"
  ON public.appointment_focus_templates FOR SELECT TO authenticated
  USING (tenant_id = ANY (public.get_user_tenant_ids(auth.uid())) AND is_active = true);

-- Verwalten: Mandanten-Admins, wie bei den Briefing-Vorlagen.
CREATE POLICY "Tenant admins manage appointment focus templates"
  ON public.appointment_focus_templates FOR ALL TO authenticated
  USING (public.is_tenant_admin(auth.uid(), tenant_id))
  WITH CHECK (public.is_tenant_admin(auth.uid(), tenant_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.appointment_focus_templates TO authenticated;

-- Optionaler Abfahrtspuffer am Termin; leer bedeutet: persönlicher Standard.
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS departure_buffer_minutes integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'appointments_departure_buffer_minutes_check'
  ) THEN
    ALTER TABLE public.appointments
      ADD CONSTRAINT appointments_departure_buffer_minutes_check
      CHECK (departure_buffer_minutes IS NULL OR departure_buffer_minutes BETWEEN 0 AND 60);
  END IF;
END $$;
