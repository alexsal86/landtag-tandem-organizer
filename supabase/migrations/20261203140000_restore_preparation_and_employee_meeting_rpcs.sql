-- Beim Konsolidieren der Live-Migrationen fehlten diese beiden Funktionen in der
-- aktiven Baseline, obwohl der Client sie aufruft. Sie kommen hier zurück; die
-- Termin-Nachbereitung legt ihre Aufgabe über den kanonischen Weg
-- create_briefing_follow_up_task an (Stafette, Quelle, Timeline).

CREATE OR REPLACE FUNCTION public.create_preparation_followup(_preparation_id uuid, _point_id text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  p public.appointment_preparations;
  point jsonb;
  v_task uuid;
  v_assignee uuid;
  v_due timestamptz;
  v_title text;
  v_points jsonb;
BEGIN
  SELECT * INTO p FROM public.appointment_preparations WHERE id = _preparation_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Vorbereitung nicht verfügbar'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.user_tenant_memberships
    WHERE tenant_id = p.tenant_id AND user_id = auth.uid() AND is_active
  ) THEN RAISE EXCEPTION 'Keine Berechtigung'; END IF;

  IF _point_id IS NULL THEN
    -- Der Erfolgs-Check bleibt idempotent: Ein bereits angelegter Task wird zurückgegeben.
    IF p.preparation_data->>'debrief_followup_task_id' IS NOT NULL THEN
      RETURN (p.preparation_data->>'debrief_followup_task_id')::uuid;
    END IF;
    SELECT start_time + interval '28 days' INTO v_due FROM public.appointments WHERE id = p.appointment_id;
    IF v_due IS NULL THEN RAISE EXCEPTION 'Für den Erfolgs-Check ist ein verknüpfter Termin erforderlich'; END IF;
    v_title := 'Erfolgs-Check: ' || p.title;
    v_assignee := auth.uid();
  ELSE
    SELECT item INTO point
    FROM jsonb_array_elements(COALESCE(p.preparation_data->'debrief_open_points', '[]')) item
    WHERE item->>'id' = _point_id;
    IF point IS NULL OR NULLIF(btrim(point->>'text'), '') IS NULL THEN RAISE EXCEPTION 'Offener Punkt fehlt'; END IF;
    IF point->>'task_id' IS NOT NULL THEN RETURN (point->>'task_id')::uuid; END IF;
    IF point->>'task_created' = 'true' THEN RAISE EXCEPTION 'Für diesen Punkt wurde bereits eine Aufgabe angelegt'; END IF;
    v_assignee := COALESCE(NULLIF(point->>'assignee', '')::uuid, auth.uid());
    v_title := left(point->>'text', 200);
    v_due := NULLIF(point->>'due_date', '')::timestamptz;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_tenant_memberships
    WHERE tenant_id = p.tenant_id AND user_id = v_assignee AND is_active
  ) THEN RAISE EXCEPTION 'Person gehört nicht zum Büro'; END IF;

  -- Eine Aufgabe, ein Weg: Der Termin-Follow-up trägt Stafette, Quelle und Timeline.
  v_task := public.create_briefing_follow_up_task(
    p.appointment_id,
    v_title,
    v_assignee,
    v_due::date,
    'Aus Nachbereitung: ' || p.title,
    'medium',
    NULL
  );

  IF _point_id IS NULL THEN
    UPDATE public.appointment_preparations
    SET preparation_data = preparation_data || jsonb_build_object(
      'debrief_followup_scheduled', true,
      'debrief_followup_task_id', v_task
    )
    WHERE id = p.id;
  ELSE
    SELECT jsonb_agg(
      CASE WHEN item->>'id' = _point_id
        THEN item || jsonb_build_object('task_created', true, 'task_id', v_task)
        ELSE item END
      ORDER BY ord
    ) INTO v_points
    FROM jsonb_array_elements(p.preparation_data->'debrief_open_points') WITH ORDINALITY AS x(item, ord);
    UPDATE public.appointment_preparations
    SET preparation_data = preparation_data || jsonb_build_object('debrief_open_points', v_points)
    WHERE id = p.id;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vorbereitung konnte nicht aktualisiert werden'; END IF;
  RETURN v_task;
END $$;

REVOKE ALL ON FUNCTION public.create_preparation_followup(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_preparation_followup(uuid, text) TO authenticated;

-- Die Abfrage bleibt SECURITY INVOKER: Die RLS-Regeln von employee_meetings
-- entscheiden, welche Gespräche die aufrufende Person sehen darf.
CREATE OR REPLACE FUNCTION public.get_latest_employee_meetings(p_employee_ids uuid[])
RETURNS TABLE (
  employee_id uuid,
  meeting_id uuid,
  meeting_date date
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT DISTINCT ON (em.employee_id)
    em.employee_id,
    em.id AS meeting_id,
    em.meeting_date::date
  FROM public.employee_meetings em
  WHERE em.employee_id = ANY(COALESCE(p_employee_ids, ARRAY[]::uuid[]))
  ORDER BY em.employee_id, em.meeting_date DESC, em.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_latest_employee_meetings(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_latest_employee_meetings(uuid[]) TO authenticated;
