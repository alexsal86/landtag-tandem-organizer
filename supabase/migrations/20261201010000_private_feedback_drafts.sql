-- Private Rückmeldungsentwürfe zum laufenden Termin.
--
-- Entwürfe gehören ausschließlich der verfassenden Person und werden nicht an
-- das Büro gespiegelt. Die Zeile trägt bewusst das vollständige Termin-Schlüssel-
-- paar (event_key), damit ein Upsert ohne Teilindex auskommt.
CREATE TABLE IF NOT EXISTS public.appointment_feedback_drafts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    event_key text NOT NULL,
    appointment_id uuid REFERENCES public.appointments(id) ON DELETE CASCADE,
    external_event_id uuid REFERENCES public.external_events(id) ON DELETE CASCADE,
    content text NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT appointment_feedback_drafts_key_check
      CHECK (event_key ~ '^(appointment|external_event):[0-9a-f-]{36}$'),
    CONSTRAINT appointment_feedback_drafts_target_check
      CHECK ((appointment_id IS NOT NULL) <> (external_event_id IS NOT NULL)),
    CONSTRAINT appointment_feedback_drafts_content_check
      CHECK (length(content) <= 12000)
);

CREATE UNIQUE INDEX IF NOT EXISTS appointment_feedback_drafts_owner_event_key
  ON public.appointment_feedback_drafts (tenant_id, user_id, event_key);

ALTER TABLE public.appointment_feedback_drafts ENABLE ROW LEVEL SECURITY;

-- Privat: ausschließlich die verfassende Person, keine Admin- oder Bürolesung.
CREATE POLICY drafts_select_own ON public.appointment_feedback_drafts
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND tenant_id IN (
    SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()
  ));

CREATE POLICY drafts_insert_own ON public.appointment_feedback_drafts
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND tenant_id IN (
    SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()
  ));

CREATE POLICY drafts_update_own ON public.appointment_feedback_drafts
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND tenant_id IN (
    SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()
  ))
  WITH CHECK (user_id = auth.uid() AND tenant_id IN (
    SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()
  ));

CREATE POLICY drafts_delete_own ON public.appointment_feedback_drafts
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND tenant_id IN (
    SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()
  ));

REVOKE ALL ON TABLE public.appointment_feedback_drafts FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.appointment_feedback_drafts TO authenticated;
GRANT ALL ON TABLE public.appointment_feedback_drafts TO service_role;

DROP TRIGGER IF EXISTS trg_appointment_feedback_drafts_updated_at ON public.appointment_feedback_drafts;
CREATE TRIGGER trg_appointment_feedback_drafts_updated_at
  BEFORE UPDATE ON public.appointment_feedback_drafts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Kontaktgedächtnis: Erkenntnisse und Zusagen lassen sich dem Termin zuordnen,
-- aus dem sie stammen. Bestehende Einträge bleiben ohne Terminbezug gültig.
ALTER TABLE public.contact_briefing_memory
  ADD COLUMN IF NOT EXISTS source_appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_cbm_source_appointment
  ON public.contact_briefing_memory (source_appointment_id);
