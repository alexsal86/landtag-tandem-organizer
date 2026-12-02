-- Eine Tageszählung für Urlaub, Jahresstatistik und Jahresabschluss.
--
-- Bisher zählte die App Werktage (Mo–Fr), die Jahresstatistik und der
-- Jahresabschluss dagegen Kalendertage (`end_date - start_date + 1`) und nur
-- Anträge, die im jeweiligen Jahr *beginnen*. Damit wichen Urlaubskonto,
-- `employee_yearly_stats.used_vacation_days` und der übertragene Resturlaub
-- voneinander ab, Wochenenden und Feiertage verbrauchten Urlaub, und ein
-- Urlaub über den Jahreswechsel fiel aus beiden Jahren heraus.
--
-- Diese Migration legt die Regel einmal in der Datenbank ab:
--   * Arbeitstag laut `employee_settings.workdays` (Montag zuerst, Standard Mo–Fr)
--   * kein Feiertag des Mandanten (`public_holidays`)
--   * Zeiträume werden auf das Jahr beschnitten, überlappende Anträge zählen
--     denselben Tag nur einmal
--   * `approved` und `cancel_requested` sind verbraucht; erst `cancelled` gibt
--     die Tage wieder frei
-- Die App spiegelt dieselbe Regel in `src/features/timetracking/leaveDays.ts`;
-- beide Seiten prüfen dasselbe Fixture (siehe `scripts/test-vacation-balance.mjs`
-- und `src/features/timetracking/vacationBalanceParity.test.ts`).

CREATE OR REPLACE FUNCTION public.is_leave_workday(_user_id uuid, _day date)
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
  v_tenant uuid;
BEGIN
  SELECT es.workdays INTO v_workdays
  FROM public.employee_settings es
  WHERE es.user_id = _user_id;

  IF v_workdays IS NULL OR array_length(v_workdays, 1) <> 7 THEN
    v_workdays := ARRAY[true, true, true, true, true, false, false];
  END IF;

  IF NOT COALESCE(v_workdays[v_index], false) THEN
    RETURN false;
  END IF;

  SELECT m.tenant_id INTO v_tenant
  FROM public.user_tenant_memberships m
  WHERE m.user_id = _user_id AND m.is_active = true
  ORDER BY m.tenant_id
  LIMIT 1;

  IF v_tenant IS NULL THEN
    RETURN true;
  END IF;

  RETURN NOT EXISTS (
    SELECT 1
    FROM public.public_holidays h
    WHERE h.holiday_date = _day
      AND h.tenant_id = v_tenant
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_workdays(_user_id uuid, _start date, _end date)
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
      WHERE public.is_leave_workday(_user_id, day::date)
    )
  END;
$$;

-- Verbrauchte Urlaubstage eines Jahres (genehmigt und stornobehaftet),
-- beschnitten auf das Jahr, ohne Doppelzählung überlappender Anträge.
CREATE OR REPLACE FUNCTION public.leave_counted_days_in_year(_user_id uuid, _year integer)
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
        AND public.is_leave_workday(_user_id, day::date)
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.is_leave_workday(uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.leave_workdays(uuid, date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.leave_counted_days_in_year(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_leave_workday(uuid, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.leave_workdays(uuid, date, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.leave_counted_days_in_year(uuid, integer) TO service_role;

-- Jahresabschluss: Statistik und übertragener Resturlaub aus derselben Zählung.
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
  -- Statistik des Vorjahres mit der gemeinsamen Tageszählung archivieren.
  INSERT INTO employee_yearly_stats (user_id, year, annual_vacation_days, used_vacation_days, carry_over_days, sick_days_count)
  SELECT
    es.user_id,
    v_prev_year,
    es.annual_vacation_days,
    public.leave_counted_days_in_year(es.user_id, v_prev_year),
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

  -- Resturlaub aus derselben Zahl wie die Statistik (kein Kalendertage-Rest).
  UPDATE employee_settings es
  SET carry_over_days = GREATEST(0,
      es.annual_vacation_days - public.leave_counted_days_in_year(es.user_id, v_prev_year)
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
  INSERT INTO employee_yearly_stats (user_id, year, annual_vacation_days, used_vacation_days, carry_over_days, sick_days_count)
  SELECT
    es.user_id,
    v_year,
    es.annual_vacation_days,
    public.leave_counted_days_in_year(es.user_id, v_year),
    es.carry_over_days,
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
  v_carry_over_updated INTEGER := 0;
BEGIN
  IF p_year IS NULL THEN
    RAISE EXCEPTION 'Jahr fehlt' USING ERRCODE = '22023';
  END IF;

  v_start_date := make_date(p_year, 1, 1);
  v_end_date := make_date(p_year, 12, 31);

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
      public.leave_counted_days_in_year(es.user_id, p_year) AS used_vacation,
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
    sick_days_count
  )
  SELECT
    ed.user_id,
    p_year,
    ed.annual_vacation_days,
    ed.used_vacation,
    0, -- Resturlaub wird unten aus derselben Zahl fortgeschrieben
    ed.sick_count
  FROM employee_data ed
  ON CONFLICT (user_id, year) DO UPDATE SET
    annual_vacation_days = EXCLUDED.annual_vacation_days,
    used_vacation_days = EXCLUDED.used_vacation_days,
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
