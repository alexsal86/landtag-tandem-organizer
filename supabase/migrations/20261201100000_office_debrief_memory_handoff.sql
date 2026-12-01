-- Zusagen und Erkenntnisse aus dem Nachbereitungseingang sollen zusammen mit dem
-- Kontaktgedächtnis gespeichert werden. Aufgabe und Eintrag entstehen deshalb in einer
-- Transaktion: Schlägt der Eintrag fehl, entsteht auch keine Aufgabe, und ein erneuter
-- Klick erkennt vorhandene Aufgabe und vorhandenen Eintrag wieder, statt sie zu doppeln.
CREATE OR REPLACE FUNCTION public.save_office_debrief_memory(
  _tenant uuid, _feedback_id uuid, _contact_id uuid, _content text,
  _task_title text DEFAULT NULL, _task_description text DEFAULT NULL, _due date DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  feedback public.appointment_feedback;
  content text := nullif(btrim(_content), '');
  task_title text := nullif(btrim(_task_title), '');
  task_description text := nullif(btrim(_task_description), '');
  task_id uuid;
  memory_id uuid;
BEGIN
  IF NOT coalesce(public.has_active_tenant_role(actor, _tenant, ARRAY['mitarbeiter','bueroleitung','praktikant']), false)
    THEN RAISE EXCEPTION 'Keine Berechtigung' USING ERRCODE = '42501'; END IF;
  IF content IS NULL THEN RAISE EXCEPTION 'Bitte einen Text angeben'; END IF;
  IF length(content) > 4000 OR length(task_title) > 200 THEN RAISE EXCEPTION 'Eintrag zu lang'; END IF;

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
  IF NOT EXISTS (SELECT 1 FROM public.contacts c WHERE c.id = _contact_id AND c.tenant_id = _tenant)
    THEN RAISE EXCEPTION 'Kontakt nicht gefunden' USING ERRCODE = '42501'; END IF;

  IF task_title IS NOT NULL THEN
    SELECT t.id INTO task_id FROM public.tasks t
      WHERE t.tenant_id = _tenant AND t.source_type = 'appointment_briefing_followup'
        AND t.source_id = feedback.appointment_id AND t.title = task_title
        AND coalesce(t.description, '') = coalesce(task_description, '')
      LIMIT 1;
    IF task_id IS NULL THEN
      task_id := public.create_briefing_follow_up_task(feedback.appointment_id, task_title, actor, _due,
        coalesce(task_description, content), 'high', feedback.id);
    END IF;
  END IF;

  SELECT m.id INTO memory_id FROM public.contact_briefing_memory m
    WHERE m.tenant_id = _tenant AND m.contact_id = _contact_id AND m.kind = 'role_note'
      AND m.source_appointment_id = feedback.appointment_id AND btrim(m.content) = content
    LIMIT 1;
  IF memory_id IS NULL THEN
    INSERT INTO public.contact_briefing_memory(tenant_id, contact_id, kind, content, source_appointment_id, pinned_by)
      VALUES (_tenant, _contact_id, 'role_note', content, feedback.appointment_id, actor)
      RETURNING id INTO memory_id;
  END IF;

  RETURN jsonb_build_object('task_id', task_id, 'memory_id', memory_id);
END;
$$;
REVOKE ALL ON FUNCTION public.save_office_debrief_memory(uuid, uuid, uuid, text, text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_office_debrief_memory(uuid, uuid, uuid, text, text, text, date) TO authenticated;

NOTIFY pgrst, 'reload schema';
