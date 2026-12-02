-- Keep details out of shared appointment tables, feeds, invitations and Realtime.
CREATE SCHEMA IF NOT EXISTS calendar_private;
REVOKE ALL ON SCHEMA calendar_private FROM PUBLIC, anon, authenticated;

CREATE TABLE calendar_private.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (btrim(title) <> ''),
  description text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  starts_at timestamp NOT NULL CHECK (isfinite(starts_at)),
  ends_at timestamp NOT NULL CHECK (isfinite(ends_at) AND ends_at > starts_at),
  all_day boolean NOT NULL DEFAULT false,
  frequency text NOT NULL CHECK (frequency IN ('once', 'daily', 'weekly', 'biweekly', 'monthly', 'yearly')),
  repeat_until date,
  CHECK (NOT all_day OR (starts_at::time = time '00:00' AND ends_at::time = time '00:00')),
  CHECK (repeat_until IS NULL OR (isfinite(repeat_until) AND frequency <> 'once' AND repeat_until >= starts_at::date))
);

CREATE INDEX private_appointments_tenant_start_idx ON calendar_private.appointments (tenant_id, starts_at);
ALTER TABLE calendar_private.appointments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON calendar_private.appointments FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.save_private_calendar_appointment(
  p_tenant_id uuid, p_id uuid, p_title text, p_description text, p_location text,
  p_starts_at timestamp, p_ends_at timestamp, p_all_day boolean, p_frequency text, p_repeat_until date
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.has_active_tenant_role(auth.uid(), p_tenant_id, ARRAY['abgeordneter']::text[]) THEN
    RAISE EXCEPTION 'Keine Berechtigung für private Termine' USING ERRCODE = '42501';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO calendar_private.appointments (
      tenant_id, owner_id, title, description, location, starts_at, ends_at, all_day, frequency, repeat_until
    ) VALUES (
      p_tenant_id, auth.uid(), btrim(p_title), p_description, p_location,
      p_starts_at, p_ends_at, p_all_day, p_frequency, p_repeat_until
    ) RETURNING id INTO v_id;
  ELSE
    UPDATE calendar_private.appointments
    SET title = btrim(p_title), description = p_description, location = p_location,
        starts_at = p_starts_at, ends_at = p_ends_at, all_day = p_all_day,
        frequency = p_frequency, repeat_until = p_repeat_until
    WHERE id = p_id AND tenant_id = p_tenant_id AND owner_id = auth.uid()
    RETURNING id INTO v_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Privater Termin nicht verfügbar' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN v_id;
END;
$$;

CREATE FUNCTION public.delete_private_calendar_appointment(p_tenant_id uuid, p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.has_active_tenant_role(auth.uid(), p_tenant_id, ARRAY['abgeordneter']::text[]) THEN
    RAISE EXCEPTION 'Keine Berechtigung für private Termine' USING ERRCODE = '42501';
  END IF;
  DELETE FROM calendar_private.appointments
  WHERE id = p_id AND tenant_id = p_tenant_id AND owner_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Privater Termin nicht verfügbar' USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE FUNCTION public.list_private_calendar_appointments(
  p_tenant_id uuid, p_from timestamptz, p_to timestamptz
) RETURNS TABLE (start_time timestamptz, end_time timestamptz, all_day boolean, owner_details jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_tenant_member(p_tenant_id, auth.uid()) THEN
    RAISE EXCEPTION 'Kein Zugriff auf diesen Kalender' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_to) THEN
    RAISE EXCEPTION 'Ungültiger Kalenderzeitraum' USING ERRCODE = '22023';
  END IF;
  IF p_to < p_from OR p_to - p_from > interval '100 days' THEN
    RAISE EXCEPTION 'Ungültiger Kalenderzeitraum' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    occurrence.starts_at AT TIME ZONE 'Europe/Berlin',
    occurrence.ends_at AT TIME ZONE 'Europe/Berlin',
    a.all_day,
    CASE WHEN a.owner_id = auth.uid()
      AND public.has_active_tenant_role(auth.uid(), p_tenant_id, ARRAY['abgeordneter']::text[])
    THEN jsonb_build_object(
      'id', a.id, 'title', a.title, 'description', a.description, 'location', a.location,
      'startsAt', to_char(a.starts_at, 'YYYY-MM-DD"T"HH24:MI'), 'endsAt', to_char(a.ends_at, 'YYYY-MM-DD"T"HH24:MI'),
      'allDay', a.all_day, 'frequency', a.frequency, 'repeatUntil', a.repeat_until
    ) END
  FROM calendar_private.appointments a
  CROSS JOIN LATERAL (
    SELECT (p_from AT TIME ZONE 'Europe/Berlin') - (a.ends_at - a.starts_at) - interval '1 day' AS lower_bound,
           least((p_to AT TIME ZONE 'Europe/Berlin') + interval '1 day', (a.repeat_until + 1)::timestamp) AS upper_bound
  ) bounds
  CROSS JOIN LATERAL (
    SELECT CASE a.frequency
      WHEN 'daily' THEN interval '1 day'
      WHEN 'weekly' THEN interval '7 days'
      WHEN 'biweekly' THEN interval '14 days'
      WHEN 'monthly' THEN interval '1 month'
      WHEN 'yearly' THEN interval '1 year'
      ELSE interval '0 days'
    END AS step,
    CASE a.frequency WHEN 'weekly' THEN 7 WHEN 'biweekly' THEN 14 ELSE 1 END AS day_step,
    CASE a.frequency WHEN 'yearly' THEN 12 ELSE 1 END AS month_step
  ) rule
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN a.frequency = 'once' THEN 0
      WHEN a.frequency IN ('monthly', 'yearly') THEN
        ((extract(year FROM bounds.lower_bound)::int - extract(year FROM a.starts_at)::int) * 12
          + extract(month FROM bounds.lower_bound)::int - extract(month FROM a.starts_at)::int) / rule.month_step
      ELSE (bounds.lower_bound::date - a.starts_at::date) / rule.day_step
    END AS lower_index,
    CASE
      WHEN a.frequency = 'once' THEN 0
      WHEN a.frequency IN ('monthly', 'yearly') THEN
        ((extract(year FROM bounds.upper_bound)::int - extract(year FROM a.starts_at)::int) * 12
          + extract(month FROM bounds.upper_bound)::int - extract(month FROM a.starts_at)::int) / rule.month_step
      ELSE (bounds.upper_bound::date - a.starts_at::date) / rule.day_step
    END AS upper_index
  ) indexes
  CROSS JOIN LATERAL generate_series(greatest(0, indexes.lower_index), indexes.upper_index) AS series(n)
  CROSS JOIN LATERAL (
    SELECT a.starts_at + series.n * rule.step AS starts_at,
           a.starts_at + series.n * rule.step + (a.ends_at - a.starts_at) AS ends_at
  ) occurrence
  WHERE a.tenant_id = p_tenant_id
    AND (a.repeat_until IS NULL OR occurrence.starts_at::date <= a.repeat_until)
    AND (occurrence.starts_at AT TIME ZONE 'Europe/Berlin') < (occurrence.ends_at AT TIME ZONE 'Europe/Berlin')
    AND (occurrence.starts_at AT TIME ZONE 'Europe/Berlin') <= p_to
    AND (occurrence.ends_at AT TIME ZONE 'Europe/Berlin') > p_from
  ORDER BY 1, 2;
END;
$$;

REVOKE ALL ON FUNCTION public.save_private_calendar_appointment(uuid, uuid, text, text, text, timestamp, timestamp, boolean, text, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_private_calendar_appointment(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_private_calendar_appointments(uuid, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_private_calendar_appointment(uuid, uuid, text, text, text, timestamp, timestamp, boolean, text, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_private_calendar_appointment(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_private_calendar_appointments(uuid, timestamptz, timestamptz) TO authenticated;
