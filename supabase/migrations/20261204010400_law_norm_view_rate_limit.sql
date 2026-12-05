-- Missbrauchsschutz für anonyme Normaufrufstatistiken.
--
-- Die Statistik bleibt eine reine Aggregation aus Norm, Tag und Zähler. Es
-- werden weiterhin weder Konto noch Büro, Sitzung oder IP gespeichert. Gegen
-- künstliche Aufblähung gelten zwei Grenzen pro Norm und Tag:
--
--   1. höchstens eine Zählung je 30-Sekunden-Fenster,
--   2. höchstens 500 gezählte Aufrufe pro Tag.
--
-- Eine abgelehnte Zählung ist kein Lesefehler: Der Reader funktioniert
-- unverändert, die RPC meldet `recorded: false` samt Grund. Die Grenze ist
-- bewusst global je Norm, damit keine personenbezogene Dedupe-Kennung nötig
-- wird. Dadurch können viele gleichzeitige Leser in dasselbe 30-Sekunden-
-- Fenster fallen; die Statistik ist eine Aktivitätsuntergrenze, keine exakte
-- personenbezogene Reichweitenmessung.

ALTER TABLE public.legal_norm_daily_views
  ADD COLUMN IF NOT EXISTS last_counted_at timestamp with time zone
  NOT NULL DEFAULT '-infinity';

COMMENT ON COLUMN public.legal_norm_daily_views.last_counted_at IS
  'Zeitpunkt der letzten gezählten Normöffnung für das 30-Sekunden-Fenster; kein Konto, keine Sitzung und keine IP.';

COMMENT ON TABLE public.legal_norm_daily_views IS
  'Anonyme Tageszähler je Norm. Keine Person, kein Büro, keine Sitzung, keine IP; höchstens eine Zählung je 30 Sekunden und 500 pro Tag.';

-- Historische Werte oberhalb der neuen Obergrenze werden einmalig auf 500
-- begrenzt. Die Migration legt die Grenze dadurch ausdrücklich und validiert
-- sie anschließend; es gibt keine stille Fortschreibung alter Extremwerte.
ALTER TABLE public.legal_norm_daily_views
  DROP CONSTRAINT IF EXISTS legal_norm_daily_views_count_check;

UPDATE public.legal_norm_daily_views
SET view_count = 500
WHERE view_count > 500;

ALTER TABLE public.legal_norm_daily_views
  ADD CONSTRAINT legal_norm_daily_views_count_check
  CHECK (view_count BETWEEN 1 AND 500);

COMMENT ON CONSTRAINT legal_norm_daily_views_count_check
  ON public.legal_norm_daily_views IS
  'Harte Tagesobergrenze je Norm; verhindert unbegrenzte Aufblähung durch wiederholte Aufrufe.';

CREATE OR REPLACE FUNCTION public.legal_norm_view_record(
  p_provision uuid
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_today date := current_date;
  v_now timestamp with time zone := clock_timestamp();
  v_window constant interval := interval '30 seconds';
  v_daily_limit constant integer := 500;
  v_row public.legal_norm_daily_views;
  v_recorded boolean := false;
  v_reason text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Bitte anmelden.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.legal_provision_versions pv
    JOIN public.legal_act_versions v ON v.id = pv.act_version_id
    WHERE pv.provision_id = p_provision
      AND v.is_published
  ) THEN
    RAISE EXCEPTION 'Die Norm gehört zu keiner veröffentlichten Fassung.'
      USING ERRCODE = '23503';
  END IF;

  -- Der erste Aufruf legt den Tageszähler an. Bei parallelen Aufrufen gewinnt
  -- genau ein Insert; alle anderen lesen die Zeile anschließend gesperrt.
  INSERT INTO public.legal_norm_daily_views AS views (
    provision_id, view_date, view_count, last_counted_at
  ) VALUES (
    p_provision, v_today, 1, v_now
  )
  ON CONFLICT (provision_id, view_date) DO NOTHING
  RETURNING * INTO v_row;

  IF FOUND THEN
    v_recorded := true;
  ELSE
    SELECT * INTO v_row
    FROM public.legal_norm_daily_views
    WHERE provision_id = p_provision
      AND view_date = v_today
    FOR UPDATE;

    IF v_row.view_count >= v_daily_limit THEN
      v_reason := 'daily_limit';
    ELSIF v_row.last_counted_at > v_now - v_window THEN
      v_reason := 'rate_limited';
    ELSE
      UPDATE public.legal_norm_daily_views
      SET view_count = view_count + 1,
          last_counted_at = v_now
      WHERE provision_id = p_provision
        AND view_date = v_today
      RETURNING * INTO v_row;
      v_recorded := true;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'recorded', v_recorded,
    'view_date', v_today,
    'view_count', v_row.view_count,
    'reason', v_reason,
    'daily_limit', v_daily_limit,
    'rate_limit_seconds', 30,
    'next_count_at',
      CASE
        WHEN v_reason = 'rate_limited' THEN v_row.last_counted_at + v_window
        ELSE NULL
      END
  );
END $$;

ALTER FUNCTION public.legal_norm_view_record(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_norm_view_record(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_norm_view_record(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_norm_view_record(uuid) IS
  'Zählt eine gezielt geöffnete veröffentlichte Norm höchstens einmal je 30-Sekunden-Fenster und 500-mal pro Tag; speichert weder Konto noch Büro, Sitzung oder IP und meldet abgelehnte Zählungen mit recorded=false.';

-- Zurückgerollter Server-Selbsttest. Er prüft Fenster, Tagesgrenze, Erhalt des
-- Zählers und die Abwesenheit personenbezogener Spalten.
CREATE OR REPLACE FUNCTION public.legal_corpus_norm_view_selftest()
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_law private.legal_selftest_law;
  v_provision uuid;
  v_first jsonb;
  v_second jsonb;
  v_after_window jsonb;
  v_capped jsonb;
  v_count integer;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Keine Anmeldung' USING ERRCODE = '42501';
  END IF;

  BEGIN
    v_law := private.legal_selftest_create_act(
      gen_random_uuid(),
      '[SELFTEST] Normaufruf',
      'S-NA',
      'land'
    );
    SELECT id INTO v_provision
    FROM public.legal_provisions
    WHERE act_id = v_law.id
      AND canonical_key = 'selftest.paragraph-1';

    v_first := public.legal_norm_view_record(v_provision);
    v_second := public.legal_norm_view_record(v_provision);

    UPDATE public.legal_norm_daily_views
    SET last_counted_at = last_counted_at - interval '31 seconds'
    WHERE provision_id = v_provision
      AND view_date = current_date;

    v_after_window := public.legal_norm_view_record(v_provision);

    UPDATE public.legal_norm_daily_views
    SET view_count = 500,
        last_counted_at = now() - interval '31 seconds'
    WHERE provision_id = v_provision
      AND view_date = current_date;

    v_capped := public.legal_norm_view_record(v_provision);

    SELECT view_count INTO v_count
    FROM public.legal_norm_daily_views
    WHERE provision_id = v_provision
      AND view_date = current_date;

    v_checks := jsonb_build_object(
      'first_counted', (v_first ->> 'recorded')::boolean,
      'duplicate_suppressed',
        (v_second ->> 'recorded')::boolean = false
        AND v_second ->> 'reason' = 'rate_limited',
      'counted_after_window', (v_after_window ->> 'recorded')::boolean,
      'daily_cap_blocks',
        (v_capped ->> 'recorded')::boolean = false
        AND v_capped ->> 'reason' = 'daily_limit',
      'daily_cap_preserved', v_count = 500,
      'no_personal_columns', NOT EXISTS (
        SELECT 1
        FROM information_schema.columns c
        WHERE c.table_schema = 'public'
          AND c.table_name = 'legal_norm_daily_views'
          AND c.column_name IN ('user_id', 'tenant_id', 'session_id', 'ip')
      )
    );

    RAISE EXCEPTION 'rollback norm view selftest' USING ERRCODE = 'ZX051';
  EXCEPTION
    WHEN SQLSTATE 'ZX051' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object(
        'ok', false,
        'message', SQLERRM,
        'checks', v_checks
      );
  END;

  SELECT coalesce(bool_and(value::boolean), false)
  INTO v_ok
  FROM jsonb_each_text(v_checks);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'mode', 'rollback',
    'checks', v_checks,
    'unverified', jsonb_build_array(
      'gleichzeitige Normaufrufe im selben 30-Sekunden-Fenster',
      'produktive Verteilung über viele gleichzeitige Leser'
    )
  );
END $$;

ALTER FUNCTION public.legal_corpus_norm_view_selftest() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_norm_view_selftest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_norm_view_selftest() TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_norm_view_selftest() IS
  'Prüft in einer zurückgerollten Untertransaktion das 30-Sekunden-Fenster, die Tagesobergrenze und die Abwesenheit personenbezogener Spalten der Normaufrufstatistik.';
