-- Kalendereintrag der Abwesenheit entsteht in derselben Transaktion wie die
-- Entscheidung.
--
-- Bisher legte die App den Eintrag nach `decide_leave_request` selbst an – mit
-- `user_id` der *genehmigenden* Person. Damit stand die Abwesenheit im Kalender
-- der Führungskraft statt bei der abwesenden Person, und ein fehlgeschlagener
-- zweiter Aufruf (oder ein zweiter Klick) konnte Genehmigung und Kalender
-- auseinanderlaufen lassen. Löschen geschah per Namenssuche (`ilike`), was
-- fremde Einträge treffen konnte.
--
-- Jetzt gilt:
--   * `sync_leave_appointment` hält genau einen Eintrag je Antrag
--     (`appointments.leave_request_id`, partiell eindeutig).
--   * `user_id` ist die abwesende Person, `tenant_id` ihr Mandant – der
--     Kalender liest ohnehin mandantenweit.
--   * `approved` und `cancel_requested` erzeugen/aktualisieren den Eintrag,
--     alle anderen Zustände entfernen ihn.
--   * `decide_leave_request` und `request_leave_cancellation` rufen die
--     Synchronisierung in derselben Transaktion auf.

ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS leave_request_id uuid
  REFERENCES public.leave_requests(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS appointments_leave_request_id_key
  ON public.appointments(leave_request_id)
  WHERE leave_request_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.leave_appointment_category(_type public.leave_type)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE _type
    WHEN 'vacation' THEN 'vacation'
    WHEN 'sick' THEN 'sick'
    WHEN 'medical' THEN 'medical'
    WHEN 'overtime_reduction' THEN 'overtime_reduction'
    ELSE 'other'
  END;
$$;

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

  v_days := public.leave_workdays(v_leave.user_id, v_leave.start_date, v_leave.end_date);

  v_title := CASE v_leave.type
    WHEN 'vacation' THEN 'Urlaub von ' || v_name
    WHEN 'sick' THEN 'Krankheit: ' || v_name
    WHEN 'medical' THEN 'Arzttermin: ' || v_name
    WHEN 'overtime_reduction' THEN 'Überstundenabbau: ' || v_name
    ELSE 'Abwesenheit: ' || v_name
  END;

  v_description := CASE
    WHEN v_leave.status = 'cancel_requested' THEN 'Stornierung beantragt'
    WHEN v_leave.type = 'medical' THEN 'Arzttermin genehmigt'
    ELSE 'Urlaubsantrag genehmigt'
  END || ' (' || v_days || ' Arbeitstage)';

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

-- Entscheidung: Kalender in derselben Transaktion nachziehen.
CREATE OR REPLACE FUNCTION public.decide_leave_request(
  _leave_id uuid,
  _decision text,
  _note text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_request public.leave_requests%ROWTYPE;
  v_status public.leave_status;
  v_calendar jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Anmeldung erforderlich' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_request FROM public.leave_requests WHERE id = _leave_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Antrag nicht gefunden' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.leave_request_decider_allowed(v_request) THEN
    RAISE EXCEPTION 'Keine Berechtigung für diesen Antrag' USING ERRCODE = '42501';
  END IF;

  IF v_request.status = 'pending' AND _decision IN ('approved', 'rejected') THEN
    v_status := _decision::public.leave_status;
  ELSIF v_request.status = 'cancel_requested' AND _decision IN ('cancelled', 'approved') THEN
    v_status := _decision::public.leave_status;
  ELSE
    RAISE EXCEPTION 'Entscheidung % ist bei Status % nicht zulässig', _decision, v_request.status
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.leave_requests
  SET status = v_status,
      decided_by = auth.uid(),
      decided_at = now(),
      decision_note = nullif(btrim(coalesce(_note, '')), '')
  WHERE id = _leave_id;

  IF v_status = 'approved' THEN
    PERFORM public.create_leave_handover_items(_leave_id);
  END IF;

  v_calendar := public.sync_leave_appointment(_leave_id);

  RETURN jsonb_build_object(
    'id', _leave_id,
    'status', v_status,
    'decided_by', auth.uid(),
    'decided_at', now(),
    'decision_note', nullif(btrim(coalesce(_note, '')), ''),
    'calendar', v_calendar
  );
END;
$$;

-- Stornierung: Selbst-Zurückziehen entfernt den Eintrag sofort, die Anfrage
-- markiert ihn als „Stornierung beantragt“.
CREATE OR REPLACE FUNCTION public.request_leave_cancellation(_leave_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_request public.leave_requests%ROWTYPE;
  v_status public.leave_status;
  v_note text;
  v_calendar jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Anmeldung erforderlich' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_request FROM public.leave_requests WHERE id = _leave_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Antrag nicht gefunden' USING ERRCODE = 'P0002';
  END IF;

  IF v_request.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Nur die anfragende Person kann stornieren' USING ERRCODE = '42501';
  END IF;

  IF v_request.status = 'pending' THEN
    v_status := 'cancelled';
    v_note := 'Selbst zurückgezogen';
  ELSIF v_request.status = 'approved' THEN
    v_status := 'cancel_requested';
    v_note := NULL;
  ELSE
    RAISE EXCEPTION 'Antrag im Status % ist nicht mehr stornierbar', v_request.status
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.leave_requests
  SET status = v_status,
      decided_by = CASE WHEN v_status = 'cancelled' THEN auth.uid() ELSE NULL END,
      decided_at = CASE WHEN v_status = 'cancelled' THEN now() ELSE NULL END,
      decision_note = v_note
  WHERE id = _leave_id;

  v_calendar := public.sync_leave_appointment(_leave_id);

  RETURN jsonb_build_object('id', _leave_id, 'status', v_status, 'calendar', v_calendar);
END;
$$;

REVOKE ALL ON FUNCTION public.sync_leave_appointment(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_leave_appointment(uuid) TO service_role;
