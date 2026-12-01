-- Kalendereintrag: Text und Einzahl/Mehrzahl je Antragstyp.
--
-- `sync_leave_appointment` schrieb bisher für jede Abwesenheit
-- „Urlaubsantrag genehmigt (n Arbeitstage)“ – auch für Krankmeldung,
-- Überstundenabbau und sonstige Abwesenheiten, und bei einem einzelnen Tag
-- stand „1 Arbeitstage“. Der Text folgt jetzt dem Antragstyp, die Einzahl gilt
-- nur bei genau einem Arbeitstag. Die Zählung bleibt `leave_workdays` mit
-- explizitem Mandanten.

-- Kalendereintrag: Arbeitstage aus dem Mandanten des Eintrags, nicht aus einer
-- geratenen Mitgliedschaft.
CREATE OR REPLACE FUNCTION public.sync_leave_appointment(_leave_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_leave public.leave_requests%ROWTYPE;
  v_tenant uuid;
  v_name text;
  v_days integer;
  v_title text;
  v_description text;
  v_appointment uuid;
BEGIN
  SELECT * INTO v_leave FROM public.leave_requests WHERE id = _leave_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('action', 'none', 'reason', 'missing');
  END IF;

  IF v_leave.status NOT IN ('approved', 'cancel_requested') THEN
    DELETE FROM public.appointments WHERE leave_request_id = _leave_id;
    IF FOUND THEN
      RETURN jsonb_build_object('action', 'deleted');
    END IF;
    RETURN jsonb_build_object('action', 'none', 'reason', 'status');
  END IF;

  v_tenant := public.get_user_primary_tenant_id(v_leave.user_id);
  IF v_tenant IS NULL THEN
    RETURN jsonb_build_object('action', 'none', 'reason', 'no_tenant');
  END IF;

  SELECT display_name INTO v_name
  FROM public.profiles
  WHERE user_id = v_leave.user_id
  LIMIT 1;
  v_name := coalesce(nullif(btrim(v_name), ''), 'Mitarbeiter');

  v_days := public.leave_workdays(v_tenant, v_leave.user_id, v_leave.start_date, v_leave.end_date);

  v_title := CASE v_leave.type
    WHEN 'vacation' THEN 'Urlaub von ' || v_name
    WHEN 'sick' THEN 'Krankheit: ' || v_name
    WHEN 'medical' THEN 'Arzttermin: ' || v_name
    WHEN 'overtime_reduction' THEN 'Überstundenabbau: ' || v_name
    ELSE 'Abwesenheit: ' || v_name
  END;

  -- Text je Antragstyp; Einzahl bei genau einem Arbeitstag, „kein Arbeitstag“
  -- wenn der Zeitraum nur auf arbeitsfreie Tage fällt.
  v_description := CASE
    WHEN v_leave.status = 'cancel_requested' THEN 'Stornierung beantragt'
    WHEN v_leave.type = 'vacation' THEN 'Urlaubsantrag genehmigt'
    WHEN v_leave.type = 'sick' THEN 'Krankmeldung genehmigt'
    WHEN v_leave.type = 'medical' THEN 'Arzttermin genehmigt'
    WHEN v_leave.type = 'overtime_reduction' THEN 'Überstundenabbau genehmigt'
    ELSE 'Abwesenheit genehmigt'
  END || CASE
    WHEN v_days = 0 THEN ' (kein Arbeitstag)'
    WHEN v_days = 1 THEN ' (1 Arbeitstag)'
    ELSE ' (' || v_days || ' Arbeitstage)'
  END;

  INSERT INTO public.appointments (
    user_id, tenant_id, leave_request_id, title, description,
    start_time, end_time, category, priority, status, is_all_day
  ) VALUES (
    v_leave.user_id,
    v_tenant,
    v_leave.id,
    v_title,
    v_description,
    (v_leave.start_date::timestamp AT TIME ZONE 'Europe/Berlin'),
    ((v_leave.end_date + time '23:59:59') AT TIME ZONE 'Europe/Berlin'),
    public.leave_appointment_category(v_leave.type),
    'medium',
    'confirmed',
    true
  )
  ON CONFLICT (leave_request_id) WHERE leave_request_id IS NOT NULL
  DO UPDATE SET
    user_id = EXCLUDED.user_id,
    tenant_id = EXCLUDED.tenant_id,
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    start_time = EXCLUDED.start_time,
    end_time = EXCLUDED.end_time,
    category = EXCLUDED.category,
    status = 'confirmed',
    is_all_day = true,
    updated_at = now()
  RETURNING id INTO v_appointment;

  RETURN jsonb_build_object('action', 'upserted', 'appointment_id', v_appointment);
END;
$$;

REVOKE ALL ON FUNCTION public.sync_leave_appointment(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_leave_appointment(uuid) TO service_role;
