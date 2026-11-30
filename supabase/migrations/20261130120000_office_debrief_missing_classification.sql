-- Bisher verschwanden Termine mit einer Rückmeldung ohne Text (z. B. `completed` ohne Notiz)
-- stillschweigend aus „Nachfrage nötig“, obwohl nichts berichtet wurde. Jetzt zählt nur
-- Inhalt oder eine bewusste Entscheidung: Eine Rückmeldung mit Text schließt den Termin
-- unabhängig von ihrem Status; `skipped` liefert der Liste den Status „nicht erforderlich“,
-- damit Oberfläche und „Heute zuerst“ beides trennen können.
CREATE OR REPLACE FUNCTION public.list_office_debriefs(_tenant uuid, _deputy_view boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE result jsonb;
BEGIN
  IF NOT coalesce(public.has_active_tenant_role(auth.uid(), _tenant, CASE WHEN _deputy_view
    THEN ARRAY['abgeordneter'] ELSE ARRAY['mitarbeiter','bueroleitung','praktikant'] END), false)
  THEN RAISE EXCEPTION 'Keine Berechtigung' USING ERRCODE = '42501'; END IF;

  WITH reports AS (
    SELECT f.id, f.appointment_id, coalesce(a.title, CASE WHEN c.id IS NOT NULL THEN e.title END) AS title, coalesce(a.start_time, CASE WHEN c.id IS NOT NULL THEN e.start_time END) AS starts_at,
      f.completed_at AS received_at, f.notes, f.user_id, p.display_name AS deputy_name,
      s.source, author.display_name AS entered_by, s.confirmed_at, s.promise, s.due_on, s.spoken_seconds, s.question
    FROM public.appointment_feedback f
    LEFT JOIN public.appointments a ON a.id = f.appointment_id AND a.tenant_id = _tenant
    LEFT JOIN public.external_events e ON e.id = f.external_event_id
    LEFT JOIN public.external_calendars c ON c.id = e.external_calendar_id AND c.tenant_id = _tenant
    LEFT JOIN public.office_debrief_state s ON s.feedback_id = f.id
    LEFT JOIN public.profiles p ON p.user_id = f.user_id AND p.tenant_id = _tenant
    LEFT JOIN public.profiles author ON author.user_id = s.entered_by AND author.tenant_id = _tenant
    WHERE f.tenant_id = _tenant AND f.feedback_status = 'completed' AND nullif(btrim(f.notes),'') IS NOT NULL
      AND (a.user_id = f.user_id OR c.user_id = f.user_id)
      AND public.has_active_tenant_role(f.user_id, _tenant, ARRAY['abgeordneter'])
      AND CASE WHEN _deputy_view THEN f.user_id = auth.uid() AND ((s.source IS NOT NULL AND s.confirmed_at IS NULL) OR s.question IS NOT NULL)
        ELSE s.handled_at IS NULL END
    ORDER BY (s.promise IS NOT NULL AND s.due_on IS NULL) DESC, f.completed_at NULLS LAST, f.id
    LIMIT 100
  ), missing AS (
    SELECT item.id, item.title, item.starts_at, item.is_external, p.display_name AS deputy_name,
      latest.feedback_status
    FROM (
      SELECT a.id, a.title, a.start_time AS starts_at, a.end_time, a.user_id, false AS is_external
      FROM public.appointments a WHERE a.tenant_id = _tenant AND a.category IS DISTINCT FROM 'intern'
      UNION ALL
      SELECT e.id, e.title, e.start_time, e.end_time, c.user_id, true
      FROM public.external_events e JOIN public.external_calendars c ON c.id = e.external_calendar_id
      WHERE c.tenant_id = _tenant
    ) item
    LEFT JOIN public.profiles p ON p.user_id = item.user_id AND p.tenant_id = _tenant
    LEFT JOIN LATERAL (
      -- Ohne Text zählt nur die bewusste Entscheidung. Eine spätere bewusste Schließung
      -- bleibt erkennbar, auch wenn daneben eine leere Zeile angelegt wurde.
      SELECT f.feedback_status
      FROM public.appointment_feedback f
      WHERE f.tenant_id = _tenant AND f.user_id = item.user_id
        AND CASE WHEN item.is_external THEN f.external_event_id = item.id ELSE f.appointment_id = item.id END
        AND nullif(btrim(f.notes),'') IS NULL
      ORDER BY (f.feedback_status = 'skipped') DESC, f.created_at DESC, f.id
      LIMIT 1
    ) latest ON true
    WHERE NOT _deputy_view
      AND (item.end_time AT TIME ZONE 'Europe/Berlin')::date <= (now() AT TIME ZONE 'Europe/Berlin')::date - 2
      AND item.end_time > now() - interval '14 days'
      AND public.has_active_tenant_role(item.user_id, _tenant, ARRAY['abgeordneter'])
      AND NOT EXISTS (SELECT 1 FROM public.appointment_feedback f WHERE f.tenant_id = _tenant AND f.user_id = item.user_id
        AND CASE WHEN item.is_external THEN f.external_event_id = item.id ELSE f.appointment_id = item.id END
        AND nullif(btrim(f.notes),'') IS NOT NULL)
    ORDER BY item.end_time, item.id LIMIT 50
  )
  SELECT jsonb_build_object('reports', coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM reports r), '[]'::jsonb),
    'missing', coalesce((SELECT jsonb_agg(to_jsonb(m)) FROM missing m), '[]'::jsonb)) INTO result;
  RETURN result;
END;
$$;
