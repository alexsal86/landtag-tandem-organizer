-- Zustellberechtigung unmittelbar vor jedem Versuch erneut prüfen.
--
-- Zwischen dem Einstellen einer Meldung und einem späteren Wiederholungsversuch
-- können sich die Verhältnisse ändern: Jemand verlässt das Büro, schaltet Push
-- für einen Meldungstyp ab, verschiebt seine Ruhezeiten, das Zielgerät wird
-- abgemeldet, oder die Entscheidung hinter der Meldung ist zurückgezogen.
-- `enqueue_notification_deliveries` prüft das alles beim Einstellen – ein
-- Versuch Minuten oder Stunden später hat diese Prüfung bisher nicht wiederholt.
--
-- Ab jetzt gilt:
--   1. `notification_delivery_verdict` beantwortet je Zustellzeile für einen
--      Zeitpunkt, ob gesendet, übersprungen oder zurückgestellt wird – mit
--      Begründung und, bei Ruhezeiten, dem Zeitpunkt des Weitersendens. Es sind
--      dieselben Regeln wie beim Einstellen (Mitgliedschaft, Einstellungen,
--      Ruhezeiten, Zustellfrequenz, Entscheidungszustand), nur mit dem heutigen
--      Stand.
--   2. `settle_notification_deliveries` wendet das Urteil auf alle fälligen und
--      auf verwaiste `processing`-Zeilen an: nicht mehr Berechtigtes wird
--      `skipped`, Zurückgestelltes bleibt `pending` mit neuem
--      `next_attempt_at`.
--   3. `claim_notification_deliveries` räumt zuerst auf und beansprucht dann.
--      Damit prüft jeder Versuch – auch der fünfte – die Berechtigung erneut.
--   4. Der Minutenlauf ruft die Prüfung ebenfalls auf, damit ein Widerruf auch
--      dann greift, wenn der Worker nicht erreichbar ist.
--
-- Bewusst nicht Teil der Prüfung: der Inhalt einer Meldung. Sie wird nicht
-- umgeschrieben; es wird nur entschieden, ob sie dieses Gerät noch erreichen darf.

-- ── Urteil je Zustellzeile ────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.notification_delivery_verdict(
  _delivery_id uuid,
  _at timestamptz DEFAULT now()
)
RETURNS TABLE (verdict text, reason text, defer_until timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row record;
  v_settings record;
  v_decision_id uuid;
  v_decision_status text;
  v_until timestamptz;
  v_is_decision boolean;
  v_allowed boolean;
BEGIN
  SELECT d.id, d.user_id, d.tenant_id, d.channel, d.target_id,
         n.id AS notification_id, n.notification_type_id,
         n.is_read, coalesce(n.data->>'expired', 'false') = 'true' AS expired,
         coalesce(n.data, '{}'::jsonb) AS data,
         t.name AS type_name
    INTO v_row
  FROM public.notification_deliveries d
  JOIN public.notifications n ON n.id = d.notification_id
  LEFT JOIN public.notification_types t ON t.id = n.notification_type_id
  WHERE d.id = _delivery_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'skip'::text, 'Zustellung existiert nicht mehr'::text, NULL::timestamptz;
    RETURN;
  END IF;

  IF v_row.is_read THEN
    RETURN QUERY SELECT 'skip'::text, 'Meldung wurde inzwischen gelesen'::text, NULL::timestamptz;
    RETURN;
  END IF;

  IF v_row.expired THEN
    RETURN QUERY SELECT 'skip'::text, 'Meldung ist abgelaufen'::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- Mitgliedschaft: Wer das Büro verlassen hat, bekommt keine Meldung mehr.
  IF NOT public.is_tenant_member(v_row.tenant_id, v_row.user_id) THEN
    RETURN QUERY SELECT 'skip'::text, 'Empfänger ist kein aktives Büromitglied mehr'::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- Zielgerät: Ein abgemeldetes Abo oder Gerät wird nicht mehr beliefert.
  IF v_row.channel = 'web_push' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.push_subscriptions ps
      WHERE ps.id = v_row.target_id AND ps.is_active
    ) THEN
      RETURN QUERY SELECT 'skip'::text, 'Web-Abo ist nicht mehr aktiv'::text, NULL::timestamptz;
      RETURN;
    END IF;
  ELSIF v_row.channel = 'mobile_push' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.mobile_push_tokens mt
      WHERE mt.id = v_row.target_id AND mt.is_active
    ) THEN
      RETURN QUERY SELECT 'skip'::text, 'Mobilgerät ist nicht mehr aktiv'::text, NULL::timestamptz;
      RETURN;
    END IF;
  ELSE
    RETURN QUERY SELECT 'skip'::text, 'Unbekannter Kanal'::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- Persönliche Einstellungen zu diesem Meldungstyp.
  SELECT s.is_enabled, s.push_enabled
    INTO v_settings
  FROM public.user_notification_settings s
  WHERE s.user_id = v_row.user_id
    AND s.notification_type_id = v_row.notification_type_id
  LIMIT 1;

  IF FOUND THEN
    IF NOT coalesce(v_settings.push_enabled, true) THEN
      RETURN QUERY SELECT 'skip'::text, 'Push für diesen Meldungstyp ist ausgeschaltet'::text, NULL::timestamptz;
      RETURN;
    END IF;
    IF NOT coalesce(v_settings.is_enabled, true) THEN
      RETURN QUERY SELECT 'skip'::text, 'Meldungstyp ist für diesen Empfänger abgeschaltet'::text, NULL::timestamptz;
      RETURN;
    END IF;
  END IF;

  v_is_decision := coalesce(v_row.type_name, '') LIKE 'task_decision_%';

  -- Entscheidung: zurückgezogen oder abgeschlossen heißt archiviert. Nur die
  -- Meldungen, die genau das ankündigen, dürfen dann noch raus.
  IF v_is_decision
     AND (v_row.data->>'decision_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  THEN
    v_decision_id := (v_row.data->>'decision_id')::uuid;

    SELECT td.status INTO v_decision_status
    FROM public.task_decisions td
    WHERE td.id = v_decision_id;

    IF v_decision_status IS NULL THEN
      RETURN QUERY SELECT 'skip'::text, 'Entscheidung existiert nicht mehr'::text, NULL::timestamptz;
      RETURN;
    END IF;

    IF v_decision_status = 'archived'
       AND v_row.type_name NOT IN ('task_decision_withdrawn', 'task_decision_completed')
    THEN
      RETURN QUERY SELECT 'skip'::text, 'Entscheidung ist zurückgezogen oder abgeschlossen'::text, NULL::timestamptz;
      RETURN;
    END IF;
  END IF;

  -- Ruhezeiten und Zustellfrequenz: Dieselben Funktionen wie beim Einstellen,
  -- aber mit dem jetzigen Zeitpunkt. Kritische Typen sind dort ausgenommen.
  IF v_is_decision THEN
    v_allowed := public.decision_push_allowed(v_row.user_id, v_row.tenant_id, v_row.type_name, _at);

    IF NOT v_allowed AND public.decision_quiet_hours_active(v_row.user_id, v_row.tenant_id, v_row.type_name, _at) THEN
      v_until := coalesce(
        public.decision_quiet_hours_end_at(v_row.user_id, v_row.tenant_id, v_row.type_name, _at),
        _at + interval '1 hour'
      );
      RETURN QUERY SELECT
        'defer'::text,
        'Ruhezeit aktiv – Weitersendung ab ' || to_char(v_until AT TIME ZONE 'Europe/Berlin', 'DD.MM.YYYY HH24:MI')::text,
        v_until;
      RETURN;
    END IF;

    IF NOT v_allowed THEN
      RETURN QUERY SELECT
        'skip'::text,
        'Zustellung ist für diesen Empfänger ausgeschaltet oder gebündelt'::text,
        NULL::timestamptz;
      RETURN;
    END IF;
  END IF;

  RETURN QUERY SELECT 'send'::text, NULL::text, NULL::timestamptz;
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_verdict(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notification_delivery_verdict(uuid, timestamptz) TO service_role;

-- ── Urteile anwenden ──────────────────────────────────────────────────────
-- Betrachtet werden nur Zeilen, die als Nächstes an der Reihe sind: fällige
-- `pending`-Zeilen und verwaiste `processing`-Zeilen (Lease abgelaufen). Ein
-- gerade laufender Versuch wird nicht angefasst.

CREATE OR REPLACE FUNCTION public.settle_notification_deliveries(
  _at timestamptz DEFAULT now(),
  _limit integer DEFAULT 500
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_candidate record;
  v_verdict record;
  v_checked integer := 0;
  v_skipped integer := 0;
  v_deferred integer := 0;
BEGIN
  FOR v_candidate IN
    SELECT d.id
    FROM public.notification_deliveries d
    WHERE (
        d.status = 'pending'
        AND d.next_attempt_at <= _at
      )
      OR (
        d.status = 'processing'
        AND d.attempts < 5
        AND coalesce(d.claimed_at, d.updated_at) < _at - interval '10 minutes'
      )
    ORDER BY d.next_attempt_at, d.created_at
    LIMIT greatest(_limit, 1)
    FOR UPDATE OF d SKIP LOCKED
  LOOP
    v_checked := v_checked + 1;

    SELECT * INTO v_verdict
    FROM public.notification_delivery_verdict(v_candidate.id, _at);

    IF v_verdict.verdict = 'skip' THEN
      UPDATE public.notification_deliveries d
      SET status = 'skipped',
          claimed_at = NULL,
          last_error = left(coalesce(v_verdict.reason, 'nicht mehr berechtigt'), 500),
          updated_at = now()
      WHERE d.id = v_candidate.id
        AND d.status IN ('pending', 'processing');
      v_skipped := v_skipped + 1;
    ELSIF v_verdict.verdict = 'defer' THEN
      UPDATE public.notification_deliveries d
      SET status = 'pending',
          next_attempt_at = greatest(coalesce(v_verdict.defer_until, _at + interval '1 hour'), _at + interval '1 minute'),
          claimed_at = NULL,
          last_error = left(coalesce(v_verdict.reason, 'zurückgestellt'), 500),
          updated_at = now()
      WHERE d.id = v_candidate.id
        AND d.status IN ('pending', 'processing');
      v_deferred := v_deferred + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('checked', v_checked, 'skipped', v_skipped, 'deferred', v_deferred);
END;
$$;
REVOKE ALL ON FUNCTION public.settle_notification_deliveries(timestamptz, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_notification_deliveries(timestamptz, integer) TO service_role;

-- ── Beanspruchen mit erneuter Prüfung ─────────────────────────────────────
-- Unverändert in Auswahl und Verbuchung, ergänzt um die Bereinigung davor:
-- Was nicht mehr berechtigt ist, wird übersprungen statt gesendet; was in eine
-- Ruhezeit fällt, wartet bis zu deren Ende.

CREATE OR REPLACE FUNCTION public.claim_notification_deliveries(
  _limit integer DEFAULT 50,
  _notification_id uuid DEFAULT NULL
)
RETURNS TABLE (
  delivery_id uuid,
  notification_id uuid,
  tenant_id uuid,
  user_id uuid,
  channel text,
  target_id uuid,
  attempts integer,
  title text,
  message text,
  priority text,
  data jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  -- Jeder Versuch prüft die Berechtigung neu, nicht nur das Einstellen.
  PERFORM public.settle_notification_deliveries(now());

  RETURN QUERY
  WITH candidate AS (
    SELECT d.id
    FROM public.notification_deliveries d
    WHERE d.attempts < 5
      AND (_notification_id IS NULL OR d.notification_id = _notification_id)
      AND (
        (d.status = 'pending' AND d.next_attempt_at <= now())
        OR (d.status = 'processing' AND d.claimed_at < now() - interval '10 minutes')
      )
    ORDER BY d.next_attempt_at, d.created_at
    LIMIT greatest(_limit, 1)
    FOR UPDATE OF d SKIP LOCKED
  ), claimed AS (
    UPDATE public.notification_deliveries d
    SET status = 'processing',
        attempts = d.attempts + 1,
        claimed_at = now(),
        updated_at = now()
    FROM candidate c
    WHERE d.id = c.id
    RETURNING d.*
  )
  SELECT c.id, c.notification_id, c.tenant_id, c.user_id, c.channel, c.target_id,
         c.attempts, n.title, n.message, n.priority, coalesce(n.data, '{}'::jsonb)
  FROM claimed c
  JOIN public.notifications n ON n.id = c.notification_id;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_notification_deliveries(integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notification_deliveries(integer, uuid) TO service_role;

-- ── Minutenlauf ───────────────────────────────────────────────────────────
-- Prüft die Berechtigung auch dann, wenn der Worker nicht erreichbar ist.

CREATE OR REPLACE FUNCTION public.dispatch_notification_deliveries(_limit integer DEFAULT 50)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_url text;
  v_key text;
BEGIN
  PERFORM public.skip_stale_notification_deliveries();
  PERFORM public.fail_abandoned_notification_deliveries();
  PERFORM public.settle_notification_deliveries();

  SELECT decrypted_secret INTO v_url
  FROM vault.decrypted_secrets WHERE name = 'supabase_url' LIMIT 1;
  IF v_url IS NULL THEN
    SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets WHERE name = 'project_url' LIMIT 1;
  END IF;
  SELECT decrypted_secret INTO v_key
  FROM vault.decrypted_secrets WHERE name = 'service_role_key' LIMIT 1;

  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE WARNING 'Zustell-Outbox nicht angestoßen: Vault-Konfiguration fehlt';
    RETURN false;
  END IF;

  PERFORM net.http_post(
    url := v_url || '/functions/v1/dispatch-notification-deliveries',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key
    ),
    body := jsonb_build_object('limit', greatest(_limit, 1))
  );

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.dispatch_notification_deliveries(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_notification_deliveries(integer) TO service_role;

COMMENT ON FUNCTION public.notification_delivery_verdict(uuid, timestamptz) IS
  'Prüft vor jedem Versuch erneut, ob die Zustellung noch berechtigt ist (Mitgliedschaft, Gerät, Einstellungen, Ruhezeiten, Entscheidungszustand). Ergebnis: send, skip oder defer.';
COMMENT ON FUNCTION public.settle_notification_deliveries(timestamptz, integer) IS
  'Wendet das Zustellurteil auf fällige und verwaiste Zeilen an: nicht mehr Berechtigtes wird skipped, Zurückgestelltes bleibt pending mit neuem next_attempt_at.';
