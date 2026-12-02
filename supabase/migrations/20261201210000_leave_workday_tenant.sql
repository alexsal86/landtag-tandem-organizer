-- Tageszählung mit explizitem Mandanten.
--
-- `is_leave_workday`, `leave_workdays` und `leave_counted_days_in_year` haben
-- den Mandanten bisher selbst geraten: erste aktive Mitgliedschaft, sortiert
-- nach `tenant_id`. Für Menschen in mehreren Büros konnte damit ein anderer
-- Feiertagskalender gelten als in der App, die den aktiven Mandanten kennt.
--
-- Jetzt ist der Mandant Pflichtparameter; die Funktionen lesen nur noch die
-- Feiertage dieses Mandanten. Aufrufer sind ausschließlich serverseitig:
--   * `generate_current_year_stats`, `generate_yearly_stats_for_year`,
--     `execute_reset_vacation_days`, `expire_carry_over_vacation` und
--     `execute_expire_carry_over` haben den Mandanten bereits als Parameter,
--   * `sync_leave_appointment` gibt den Mandanten des Kalendereintrags weiter.
-- `leave_requests` trägt weiterhin keine `tenant_id`; die Zählung beschränkt
-- sich deshalb auf die Feiertage, nicht auf die Anträge anderer Büros.

DROP FUNCTION IF EXISTS public.leave_workdays(uuid, date, date);
DROP FUNCTION IF EXISTS public.leave_counted_days_in_year(uuid, integer);
DROP FUNCTION IF EXISTS public.is_leave_workday(uuid, date) CASCADE;
DROP FUNCTION IF EXISTS public.expire_carry_over_vacation();

CREATE OR REPLACE FUNCTION public.is_leave_workday(_tenant_id uuid, _user_id uuid, _day date)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_workdays boolean[];
  v_index integer := CASE EXTRACT(DOW FROM _day)::integer
                       WHEN 0 THEN 7
                       ELSE EXTRACT(DOW FROM _day)::integer
                     END;
BEGIN
  IF _tenant_id IS NULL THEN
    RAISE EXCEPTION 'Mandant fehlt' USING ERRCODE = '22023';
  END IF;

  SELECT es.workdays INTO v_workdays
  FROM public.employee_settings es
  WHERE es.user_id = _user_id;

  IF v_workdays IS NULL OR array_length(v_workdays, 1) <> 7 THEN
    v_workdays := ARRAY[true, true, true, true, true, false, false];
  END IF;

  IF NOT COALESCE(v_workdays[v_index], false) THEN
    RETURN false;
  END IF;

  RETURN NOT EXISTS (
    SELECT 1
    FROM public.public_holidays h
    WHERE h.holiday_date = _day
      AND h.tenant_id = _tenant_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_workdays(_tenant_id uuid, _user_id uuid, _start date, _end date)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT CASE
    WHEN _start IS NULL OR _end IS NULL OR _end < _start THEN 0
    ELSE (
      SELECT COUNT(*)::integer
      FROM generate_series(_start::timestamp, _end::timestamp, interval '1 day') AS day
      WHERE public.is_leave_workday(_tenant_id, _user_id, day::date)
    )
  END;
$$;

-- Verbrauchte Urlaubstage eines Jahres (genehmigt und stornobehaftet),
-- beschnitten auf das Jahr, ohne Doppelzählung überlappender Anträge.
CREATE OR REPLACE FUNCTION public.leave_counted_days_in_year(_tenant_id uuid, _user_id uuid, _year integer)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT CASE
    WHEN _year IS NULL THEN 0
    ELSE (
      SELECT COUNT(DISTINCT day::date)::integer
      FROM public.leave_requests lr
      CROSS JOIN LATERAL generate_series(
        GREATEST(lr.start_date, make_date(_year, 1, 1))::timestamp,
        LEAST(lr.end_date, make_date(_year, 12, 31))::timestamp,
        interval '1 day'
      ) AS day
      WHERE lr.user_id = _user_id
        AND lr.type = 'vacation'
        AND lr.status IN ('approved', 'cancel_requested')
        AND lr.start_date <= make_date(_year, 12, 31)
        AND lr.end_date >= make_date(_year, 1, 1)
        AND public.is_leave_workday(_tenant_id, _user_id, day::date)
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.is_leave_workday(uuid, uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.leave_workdays(uuid, uuid, date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.leave_counted_days_in_year(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_leave_workday(uuid, uuid, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.leave_workdays(uuid, uuid, date, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.leave_counted_days_in_year(uuid, uuid, integer) TO service_role;

-- Jahresabschluss: Statistik und Übertrag aus der Zählung des übergebenen Mandanten.
CREATE OR REPLACE FUNCTION public.execute_reset_vacation_days(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_affected_count INTEGER := 0;
  v_year INTEGER := EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER;
  v_prev_year INTEGER := v_year - 1;
BEGIN
  INSERT INTO employee_yearly_stats (user_id, year, annual_vacation_days, used_vacation_days, carry_over_days, sick_days_count)
  SELECT
    es.user_id,
    v_prev_year,
    es.annual_vacation_days,
    public.leave_counted_days_in_year(p_tenant_id, es.user_id, v_prev_year),
    es.carry_over_days,
    COALESCE((SELECT COUNT(*) FROM sick_days sd
              WHERE sd.user_id = es.user_id
              AND EXTRACT(YEAR FROM sd.sick_date) = v_prev_year), 0)::INTEGER
  FROM employee_settings es
  WHERE es.admin_id IN (
    SELECT user_id FROM user_tenant_memberships
    WHERE tenant_id = p_tenant_id AND is_active = true
  )
  ON CONFLICT (user_id, year) DO UPDATE SET
    used_vacation_days = EXCLUDED.used_vacation_days,
    sick_days_count = EXCLUDED.sick_days_count,
    updated_at = now();

  GET DIAGNOSTICS v_affected_count = ROW_COUNT;

  UPDATE employee_settings es
  SET carry_over_days = GREATEST(0,
      es.annual_vacation_days - public.leave_counted_days_in_year(p_tenant_id, es.user_id, v_prev_year)
    ),
    updated_at = now()
  WHERE es.admin_id IN (
    SELECT user_id FROM user_tenant_memberships
    WHERE tenant_id = p_tenant_id
  );

  RETURN jsonb_build_object(
    'success', true,
    'affected_employees', v_affected_count,
    'archived_year', v_prev_year,
    'new_year', v_year,
    'message', 'Urlaubstage wurden zurückgesetzt und archiviert'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_current_year_stats(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_affected_count INTEGER := 0;
  v_year INTEGER := EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER;
BEGIN
  INSERT INTO employee_yearly_stats (
    user_id, year, annual_vacation_days, used_vacation_days,
    carry_over_days, carry_over_expired_days, carry_over_expires_at, sick_days_count
  )
  SELECT
    es.user_id,
    v_year,
    es.annual_vacation_days,
    public.leave_counted_days_in_year(p_tenant_id, es.user_id, v_year),
    public.leave_carry_over_valid_days(es.user_id, v_year, CURRENT_DATE),
    public.leave_carry_over_expired_days(es.user_id, v_year, CURRENT_DATE),
    public.leave_carry_over_expiry(es.user_id, v_year),
    COALESCE((SELECT COUNT(*) FROM sick_days sd
              WHERE sd.user_id = es.user_id
              AND EXTRACT(YEAR FROM sd.sick_date) = v_year), 0)::INTEGER
  FROM employee_settings es
  WHERE es.admin_id IN (
    SELECT user_id FROM user_tenant_memberships
    WHERE tenant_id = p_tenant_id AND is_active = true
  )
  ON CONFLICT (user_id, year) DO UPDATE SET
    annual_vacation_days = EXCLUDED.annual_vacation_days,
    used_vacation_days = EXCLUDED.used_vacation_days,
    carry_over_days = EXCLUDED.carry_over_days,
    carry_over_expired_days = EXCLUDED.carry_over_expired_days,
    carry_over_expires_at = EXCLUDED.carry_over_expires_at,
    sick_days_count = EXCLUDED.sick_days_count,
    updated_at = now();

  GET DIAGNOSTICS v_affected_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', true,
    'affected_employees', v_affected_count,
    'year', v_year,
    'message', 'Jahresstatistik wurde erstellt'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_yearly_stats_for_year(p_tenant_id uuid, p_year integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_affected INTEGER := 0;
  v_start_date DATE;
  v_end_date DATE;
  v_as_of DATE;
  v_carry_over_updated INTEGER := 0;
BEGIN
  IF p_year IS NULL THEN
    RAISE EXCEPTION 'Jahr fehlt' USING ERRCODE = '22023';
  END IF;

  v_start_date := make_date(p_year, 1, 1);
  v_end_date := make_date(p_year, 12, 31);
  v_as_of := LEAST(CURRENT_DATE, v_end_date);

  WITH tenant_users AS (
    SELECT utm.user_id
    FROM user_tenant_memberships utm
    WHERE utm.tenant_id = p_tenant_id
      AND utm.is_active = true
  ),
  employee_data AS (
    SELECT
      es.user_id,
      es.annual_vacation_days,
      public.leave_counted_days_in_year(p_tenant_id, es.user_id, p_year) AS used_vacation,
      public.leave_carry_over_valid_days(es.user_id, p_year, v_as_of) AS valid_carry_over,
      public.leave_carry_over_expired_days(es.user_id, p_year, v_as_of) AS expired_carry_over,
      public.leave_carry_over_expiry(es.user_id, p_year) AS carry_over_expiry,
      COALESCE((
        SELECT COUNT(*)
        FROM sick_days sd
        WHERE sd.user_id = es.user_id
          AND sd.sick_date >= v_start_date
          AND sd.sick_date <= v_end_date
      ), 0)::INTEGER AS sick_count
    FROM employee_settings es
    WHERE es.user_id IN (SELECT user_id FROM tenant_users)
  )
  INSERT INTO employee_yearly_stats (
    user_id,
    year,
    annual_vacation_days,
    used_vacation_days,
    carry_over_days,
    carry_over_expired_days,
    carry_over_expires_at,
    sick_days_count
  )
  SELECT
    ed.user_id,
    p_year,
    ed.annual_vacation_days,
    ed.used_vacation,
    ed.valid_carry_over,
    ed.expired_carry_over,
    ed.carry_over_expiry,
    ed.sick_count
  FROM employee_data ed
  ON CONFLICT (user_id, year) DO UPDATE SET
    annual_vacation_days = EXCLUDED.annual_vacation_days,
    used_vacation_days = EXCLUDED.used_vacation_days,
    carry_over_days = EXCLUDED.carry_over_days,
    carry_over_expired_days = EXCLUDED.carry_over_expired_days,
    carry_over_expires_at = EXCLUDED.carry_over_expires_at,
    sick_days_count = EXCLUDED.sick_days_count,
    updated_at = now();

  GET DIAGNOSTICS v_affected = ROW_COUNT;

  UPDATE employee_settings es
  SET carry_over_days = GREATEST(0, eys.annual_vacation_days - eys.used_vacation_days)
  FROM employee_yearly_stats eys
  WHERE eys.user_id = es.user_id
    AND eys.year = p_year
    AND es.user_id IN (
      SELECT user_id FROM user_tenant_memberships
      WHERE tenant_id = p_tenant_id AND is_active = true
    );

  GET DIAGNOSTICS v_carry_over_updated = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', true,
    'year', p_year,
    'affected_employees', v_affected,
    'carry_over_updated', v_carry_over_updated
  );
END;
$$;

-- Verfall: p_tenant_id begrenzt den Lauf und liefert den Feiertagskalender.
-- Der frühere Aufruf ohne Argument entfällt; ein Mandant wird nie geraten.
CREATE OR REPLACE FUNCTION public.expire_carry_over_vacation(p_tenant_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_year INTEGER := EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER;
  emp RECORD;
BEGIN
  FOR emp IN
    SELECT es.user_id,
           es.carry_over_days,
           public.leave_carry_over_expiry(es.user_id, v_year) AS expiry
    FROM employee_settings es
    WHERE es.carry_over_days > 0
      AND es.admin_id IN (
        SELECT user_id FROM user_tenant_memberships
        WHERE tenant_id = p_tenant_id AND is_active = true
      )
  LOOP
    CONTINUE WHEN CURRENT_DATE <= emp.expiry;

    INSERT INTO vacation_history (user_id, year, expired_days, notes)
    VALUES (emp.user_id, v_year - 1, emp.carry_over_days,
            'Automatisch verfallen am ' || to_char(emp.expiry + 1, 'DD.MM.YYYY') || '.')
    ON CONFLICT (user_id, year)
    DO UPDATE SET
      expired_days = vacation_history.expired_days + EXCLUDED.expired_days,
      updated_at = now();

    UPDATE employee_settings
    SET carry_over_days = 0,
        carry_over_expires_at = NULL,
        updated_at = now()
    WHERE user_id = emp.user_id;

    INSERT INTO employee_yearly_stats (
      user_id, year, annual_vacation_days, used_vacation_days,
      carry_over_days, carry_over_expired_days, carry_over_expires_at, sick_days_count
    )
    SELECT
      es.user_id,
      v_year,
      es.annual_vacation_days,
      public.leave_counted_days_in_year(p_tenant_id, es.user_id, v_year),
      0,
      emp.carry_over_days,
      emp.expiry,
      COALESCE((SELECT COUNT(*) FROM sick_days sd
                WHERE sd.user_id = es.user_id
                AND EXTRACT(YEAR FROM sd.sick_date) = v_year), 0)::INTEGER
    FROM employee_settings es
    WHERE es.user_id = emp.user_id
    ON CONFLICT (user_id, year) DO UPDATE SET
      carry_over_days = 0,
      carry_over_expired_days = GREATEST(employee_yearly_stats.carry_over_expired_days, EXCLUDED.carry_over_expired_days),
      carry_over_expires_at = EXCLUDED.carry_over_expires_at,
      updated_at = now();
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.execute_expire_carry_over(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_affected_count INTEGER := 0;
  v_year INTEGER := EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER;
  emp RECORD;
BEGIN
  FOR emp IN
    SELECT es.user_id,
           es.carry_over_days,
           public.leave_carry_over_expiry(es.user_id, v_year) AS expiry
    FROM employee_settings es
    WHERE es.carry_over_days > 0
      AND es.admin_id IN (
        SELECT user_id FROM user_tenant_memberships
        WHERE tenant_id = p_tenant_id AND is_active = true
      )
  LOOP
    CONTINUE WHEN CURRENT_DATE <= emp.expiry;

    INSERT INTO vacation_history (user_id, year, expired_days, notes)
    VALUES (emp.user_id, v_year - 1, emp.carry_over_days,
            'Resturlaub verfallen am ' || to_char(emp.expiry + 1, 'DD.MM.YYYY') || '.')
    ON CONFLICT (user_id, year)
    DO UPDATE SET
      expired_days = vacation_history.expired_days + EXCLUDED.expired_days,
      updated_at = now();

    UPDATE employee_settings
    SET carry_over_days = 0,
        carry_over_expires_at = NULL,
        updated_at = now()
    WHERE user_id = emp.user_id;

    INSERT INTO employee_yearly_stats (
      user_id, year, annual_vacation_days, used_vacation_days,
      carry_over_days, carry_over_expired_days, carry_over_expires_at, sick_days_count
    )
    SELECT
      es.user_id,
      v_year,
      es.annual_vacation_days,
      public.leave_counted_days_in_year(p_tenant_id, es.user_id, v_year),
      0,
      emp.carry_over_days,
      emp.expiry,
      COALESCE((SELECT COUNT(*) FROM sick_days sd
                WHERE sd.user_id = es.user_id
                AND EXTRACT(YEAR FROM sd.sick_date) = v_year), 0)::INTEGER
    FROM employee_settings es
    WHERE es.user_id = emp.user_id
    ON CONFLICT (user_id, year) DO UPDATE SET
      carry_over_days = 0,
      carry_over_expired_days = GREATEST(employee_yearly_stats.carry_over_expired_days, EXCLUDED.carry_over_expired_days),
      carry_over_expires_at = EXCLUDED.carry_over_expires_at,
      updated_at = now();

    v_affected_count := v_affected_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'affected_employees', v_affected_count,
    'message', 'Abgelaufener Resturlaub wurde übertragen'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.expire_carry_over_vacation(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_carry_over_vacation(uuid) TO service_role;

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

REVOKE ALL ON FUNCTION public.sync_leave_appointment(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_leave_appointment(uuid) TO service_role;
