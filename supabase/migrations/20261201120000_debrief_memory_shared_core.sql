-- Zusagen aus dem Abgeordneten-Dialog „Zusage festhalten“ und aus dem
-- Nachbereitungseingang laufen über dieselbe Schreibfunktion: Aufgabe und Eintrag im
-- Kontaktgedächtnis entstehen in einer Transaktion und werden wiedererkannt. Ein
-- fehlgeschlagener Eintrag hinterlässt dadurch keine Aufgabe, die ein erneuter Klick
-- doppelt anlegt. Die gemeinsame Funktion ist für Clients gesperrt; die beiden
-- öffentlichen Einstiegspunkte prüfen Rollen und Zugriff.
CREATE OR REPLACE FUNCTION public.write_debrief_memory(
  _tenant uuid, _appointment_id uuid, _contact_id uuid, _content text,
  _task_title text DEFAULT NULL, _task_description text DEFAULT NULL, _due date DEFAULT NULL,
  _feedback_id uuid DEFAULT NULL, _source_preparation_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  content text := nullif(btrim(_content), '');
  task_title text := nullif(btrim(_task_title), '');
  task_description text := nullif(btrim(_task_description), '');
  task_id uuid;
  memory_id uuid;
BEGIN
  IF content IS NULL THEN RAISE EXCEPTION 'Bitte einen Text angeben'; END IF;
  IF length(content) > 4000 OR length(task_title) > 200 THEN RAISE EXCEPTION 'Eintrag zu lang'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.id = _appointment_id AND a.tenant_id = _tenant)
    THEN RAISE EXCEPTION 'Termin nicht zugänglich' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.contacts c WHERE c.id = _contact_id AND c.tenant_id = _tenant)
    THEN RAISE EXCEPTION 'Kontakt nicht gefunden' USING ERRCODE = '42501'; END IF;

  IF task_title IS NOT NULL THEN
    SELECT t.id INTO task_id FROM public.tasks t
      WHERE t.tenant_id = _tenant AND t.source_type = 'appointment_briefing_followup'
        AND t.source_id = _appointment_id AND t.title = task_title
        AND coalesce(t.description, '') = coalesce(task_description, '')
      LIMIT 1;
    IF task_id IS NULL THEN
      task_id := public.create_briefing_follow_up_task(_appointment_id, task_title, actor, _due,
        coalesce(task_description, content), 'high', _feedback_id);
    END IF;
  END IF;

  SELECT m.id INTO memory_id FROM public.contact_briefing_memory m
    WHERE m.tenant_id = _tenant AND m.contact_id = _contact_id AND m.kind = 'role_note'
      AND m.source_appointment_id = _appointment_id AND btrim(m.content) = content
    LIMIT 1;
  IF memory_id IS NULL THEN
    INSERT INTO public.contact_briefing_memory(tenant_id, contact_id, kind, content, source_preparation_id,
      source_appointment_id, pinned_by)
      VALUES (_tenant, _contact_id, 'role_note', content, _source_preparation_id, _appointment_id, actor)
      RETURNING id INTO memory_id;
  END IF;

  RETURN jsonb_build_object('task_id', task_id, 'memory_id', memory_id);
END;
$$;
REVOKE ALL ON FUNCTION public.write_debrief_memory(uuid, uuid, uuid, text, text, text, date, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Nachbereitungseingang: Rollenprüfung bleibt hier, geschrieben wird über den gemeinsamen Kern.
CREATE OR REPLACE FUNCTION public.save_office_debrief_memory(
  _tenant uuid, _feedback_id uuid, _contact_id uuid, _content text,
  _task_title text DEFAULT NULL, _task_description text DEFAULT NULL, _due date DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  feedback public.appointment_feedback;
BEGIN
  IF NOT coalesce(public.has_active_tenant_role(auth.uid(), _tenant, ARRAY['mitarbeiter','bueroleitung','praktikant']), false)
    THEN RAISE EXCEPTION 'Keine Berechtigung' USING ERRCODE = '42501'; END IF;

  SELECT f.* INTO feedback FROM public.appointment_feedback f
    WHERE f.id = _feedback_id AND f.tenant_id = _tenant
      AND f.feedback_status = 'completed' AND nullif(btrim(f.notes), '') IS NOT NULL
    FOR UPDATE;
  IF NOT FOUND OR feedback.appointment_id IS NULL
    OR NOT coalesce(public.has_active_tenant_role(feedback.user_id, _tenant, ARRAY['abgeordneter']), false)
    THEN RAISE EXCEPTION 'Nachbereitung nicht zugänglich' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.id = feedback.appointment_id
      AND a.tenant_id = _tenant AND a.user_id = feedback.user_id)
    THEN RAISE EXCEPTION 'Termin nicht zugänglich' USING ERRCODE = '42501'; END IF;

  RETURN public.write_debrief_memory(_tenant, feedback.appointment_id, _contact_id, _content,
    _task_title, _task_description, _due, feedback.id, NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.save_office_debrief_memory(uuid, uuid, uuid, text, text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_office_debrief_memory(uuid, uuid, uuid, text, text, text, date) TO authenticated;

-- Abgeordneten-Dialog: Abgeordnete schreiben nur am eigenen Termin, Mitarbeitende im eigenen Büro.
CREATE OR REPLACE FUNCTION public.save_appointment_debrief_memory(
  _tenant uuid, _appointment_id uuid, _contact_id uuid, _content text,
  _task_title text DEFAULT NULL, _task_description text DEFAULT NULL, _due date DEFAULT NULL,
  _source_preparation_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  appointment public.appointments;
  employee boolean := coalesce(public.has_active_tenant_role(auth.uid(), _tenant,
    ARRAY['mitarbeiter','bueroleitung','praktikant']), false);
  deputy boolean := coalesce(public.has_active_tenant_role(auth.uid(), _tenant, ARRAY['abgeordneter']), false);
BEGIN
  IF NOT (employee OR deputy) THEN RAISE EXCEPTION 'Keine Berechtigung' USING ERRCODE = '42501'; END IF;

  SELECT a.* INTO appointment FROM public.appointments a
    WHERE a.id = _appointment_id AND a.tenant_id = _tenant;
  IF NOT FOUND THEN RAISE EXCEPTION 'Termin nicht zugänglich' USING ERRCODE = '42501'; END IF;
  IF NOT employee AND (appointment.user_id <> auth.uid()
    OR NOT coalesce(public.has_active_tenant_role(appointment.user_id, _tenant, ARRAY['abgeordneter']), false))
    THEN RAISE EXCEPTION 'Termin nicht zugänglich' USING ERRCODE = '42501'; END IF;

  RETURN public.write_debrief_memory(_tenant, appointment.id, _contact_id, _content,
    _task_title, _task_description, _due, NULL, _source_preparation_id);
END;
$$;
REVOKE ALL ON FUNCTION public.save_appointment_debrief_memory(uuid, uuid, uuid, text, text, text, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_appointment_debrief_memory(uuid, uuid, uuid, text, text, text, date, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
