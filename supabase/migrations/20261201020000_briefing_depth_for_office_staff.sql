-- Mitarbeiter, die das Tagesbriefing schreiben, markieren die gewünschte
-- Ausführlichkeit eines Termins bereits in der Terminübersicht. Die Vergabe
-- (wer das Briefing schreibt) und die Freigabe bleiben unverändert
-- Abgeordneten und Büroleitung vorbehalten.
CREATE OR REPLACE FUNCTION public.set_appointment_briefing_depth(_appointment_id uuid, _depth text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE a public.appointments;
BEGIN
  IF _depth NOT IN ('compact','full') THEN RAISE EXCEPTION 'invalid depth'; END IF;
  SELECT * INTO a FROM public.appointments WHERE id = _appointment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not found'; END IF;
  IF NOT (
    public.has_active_tenant_role(auth.uid(), a.tenant_id, ARRAY['abgeordneter','bueroleitung','mitarbeiter'])
    OR a.briefing_assignee_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Keine Berechtigung';
  END IF;
  UPDATE public.appointments SET briefing_depth = _depth WHERE id = a.id;
END $$;

COMMENT ON FUNCTION public.set_appointment_briefing_depth(uuid, text) IS
  'Setzt Kurz-/Langbriefing; Abgeordnete, Büroleitung, Mitarbeiter und die beauftragte Person.';
