-- Resturlaub verfällt am 31.03.: Konto, Jahresstatistik und Übertrag müssen
-- danach dieselbe Zahl zeigen.
--
-- Bisher rechnete nur die App den Verfall (und zwar mit Zeitanteil, sodass der
-- Resturlaub am 31.03. mittags schon weg war), während
-- `employee_settings.carry_over_days` und `employee_yearly_stats.carry_over_days`
-- unverändert weiterliefen. Der Aufräumjob `expire_carry_over_vacation` kannte
-- nur Zeilen mit ausdrücklichem `carry_over_expires_at` und ließ Statistik und
-- Historie unangetastet; `execute_expire_carry_over` löschte sogar jeden
-- Übertrag unabhängig vom Stichtag.
--
-- Diese Migration legt den Stichtag einmal in der Datenbank ab:
--   * gültig bis einschließlich 31.03. des Jahres, in das übertragen wurde
--     (oder bis `employee_settings.carry_over_expires_at`)
--   * verfallen ab dem 01.04.; die Zahl bleibt als „davon verfallen“ erhalten
--   * Statistik und Übertrag schreiben nur noch die gültige Zahl, damit sie
--     nicht von der Konto-Anzeige abweichen
-- Die App spiegelt dieselbe Regel in `src/features/timetracking/leaveDays.ts`;
-- beide Seiten prüfen dasselbe Fixture (`__fixtures__/vacationScenario.json`,
-- Abschnitt `carryOverExpiry`).

ALTER TABLE public.employee_yearly_stats
  ADD COLUMN IF NOT EXISTS carry_over_expires_at date,
  ADD COLUMN IF NOT EXISTS carry_over_expired_days integer NOT NULL DEFAULT 0;

-- Stichtag des Übertrags in das angegebene Jahr.
CREATE OR REPLACE FUNCTION public.leave_carry_over_expiry(_user_id uuid, _year integer)
RETURNS date
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT coalesce(
    (SELECT es.carry_over_expires_at FROM public.employee_settings es WHERE es.user_id = _user_id),
    make_date(_year, 3, 31)
  );
$$;

-- Gültiger Resturlaub am Stichtag `_on`; 0 ab dem 01.04.
CREATE OR REPLACE FUNCTION public.leave_carry_over_valid_days(
  _user_id uuid,
  _year integer,
  _on date DEFAULT CURRENT_DATE
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT CASE
    WHEN es.carry_over_days IS NULL OR es.carry_over_days <= 0 THEN 0
    WHEN coalesce(_on, CURRENT_DATE) > public.leave_carry_over_expiry(_user_id, _year) THEN 0
    ELSE es.carry_over_days
  END
  FROM public.employee_settings es
  WHERE es.user_id = _user_id;
$$;

-- Davon verfallen; vor dem Stichtag 0.
CREATE OR REPLACE FUNCTION public.leave_carry_over_expired_days(
  _user_id uuid,
  _year integer,
  _on date DEFAULT CURRENT_DATE
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT greatest(coalesce(es.carry_over_days, 0), 0)
       - public.leave_carry_over_valid_days(_user_id, _year, _on)
  FROM public.employee_settings es
  WHERE es.user_id = _user_id;
$$;

REVOKE ALL ON FUNCTION public.leave_carry_over_expiry(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.leave_carry_over_valid_days(uuid, integer, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.leave_carry_over_expired_days(uuid, integer, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.leave_carry_over_expiry(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.leave_carry_over_valid_days(uuid, integer, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.leave_carry_over_expired_days(uuid, integer, date) TO service_role;

-- Laufende Jahresstatistik: Statistik und Übertrag mit der gültigen Zahl.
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
    public.leave_counted_days_in_year(es.user_id, v_year),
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

-- Statistik eines Jahres: der Übertrag in dieses Jahr verfällt am 31.03.;
-- für vergangene Jahre ist er deshalb vollständig als verfallen ausgewiesen.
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
      public.leave_counted_days_in_year(es.user_id, p_year) AS used_vacation,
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

  -- Resturlaub für das Folgejahr aus derselben Zahl wie die Statistik.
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

-- Verfall: Historie, Übertrag und Statistik in einem Schritt. Auch ohne
-- ausdrückliches `carry_over_expires_at` gilt der 31.03.
CREATE OR REPLACE FUNCTION public.expire_carry_over_vacation()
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
      public.leave_counted_days_in_year(es.user_id, v_year),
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

-- Administrierbarer Lauf: nur tatsächlich abgelaufene Übertrage, nie der
-- Resturlaub, der noch bis zum 31.03. gilt.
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
      public.leave_counted_days_in_year(es.user_id, v_year),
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
