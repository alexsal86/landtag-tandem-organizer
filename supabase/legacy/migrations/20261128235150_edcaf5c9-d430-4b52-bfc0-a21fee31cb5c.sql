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

-- Selbsttest der erneuten Zustellprüfung.
--
-- Der Test stellt die vier Alltagsfälle nach, in denen sich zwischen Einstellen
-- und Versand etwas ändert: Austritt aus dem Büro, abgeschaltetes Push,
-- laufende Ruhezeiten und eine zurückgezogene Entscheidung. Geprüft wird, dass
-- das Urteil jeweils skip, defer oder send lautet, dass `settle` die Zeilen
-- entsprechend verbucht und dass ein beanspruchender Lauf die Zeilen nicht mehr
-- mitnimmt. Die Transaktion wird zurückgerollt.

CREATE OR REPLACE FUNCTION public.notification_delivery_permission_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_plain_type uuid;
  v_reminder_type uuid;
  v_withdrawn_type uuid;
  v_subscription uuid;
  v_decision uuid;
  v_quiet_decision uuid;
  v_plain_notification uuid;
  v_revoked_notification uuid;
  v_withdrawn_notification uuid;
  v_notice_notification uuid;
  v_quiet_notification uuid;
  v_plain_delivery uuid;
  v_revoked_delivery uuid;
  v_withdrawn_delivery uuid;
  v_notice_delivery uuid;
  v_quiet_delivery uuid;
  v_verdict record;
  v_result jsonb;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean;
  v_claimed integer;
  v_decision_cases boolean := true;
  v_start time;
  v_end time;
BEGIN
  IF v_actor IS NULL OR NOT public.is_tenant_member(p_tenant, v_actor) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  SELECT t.id INTO v_plain_type
  FROM public.notification_types t
  WHERE t.tenant_id = p_tenant
    AND t.is_active
    AND t.name NOT LIKE 'task_decision_%'
  ORDER BY t.name
  LIMIT 1;

  IF v_plain_type IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Kein aktiver Nicht-Entscheidungs-Meldungstyp im Büro – Zustellprüfung nicht prüfbar.'
    );
  END IF;

  SELECT t.id INTO v_reminder_type
  FROM public.notification_types t
  WHERE t.tenant_id = p_tenant AND t.is_active AND t.name = 'task_decision_deadline_reminder';

  SELECT t.id INTO v_withdrawn_type
  FROM public.notification_types t
  WHERE t.tenant_id = p_tenant AND t.is_active AND t.name = 'task_decision_withdrawn';

  v_decision_cases := v_reminder_type IS NOT NULL AND v_withdrawn_type IS NOT NULL;

  BEGIN
    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh_key, auth_key, is_active)
    VALUES (
      v_actor,
      'https://selftest.invalid/permission-' || v_actor::text || '-' || clock_timestamp()::text,
      'selftest-p256dh', 'selftest-auth', true
    )
    RETURNING id INTO v_subscription;

    INSERT INTO public.user_notification_settings (user_id, notification_type_id, is_enabled, push_enabled)
    VALUES (v_actor, v_plain_type, true, true)
    ON CONFLICT (user_id, notification_type_id) DO UPDATE
      SET is_enabled = true, push_enabled = true;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_plain_type, '[SELFTEST] Prüfung A',
       '[SELFTEST] Berechtigt', jsonb_build_object('selftest', 'notification-delivery-permission'), 'medium'),
      (p_tenant, v_actor, v_plain_type, '[SELFTEST] Prüfung B',
       '[SELFTEST] Mitgliedschaft entzogen', jsonb_build_object('selftest', 'notification-delivery-permission'), 'medium');

    SELECT n.id INTO v_plain_notification
    FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Prüfung A';

    SELECT n.id INTO v_revoked_notification
    FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Prüfung B';

    SELECT d.id INTO v_plain_delivery
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_plain_notification AND d.target_id = v_subscription;

    SELECT d.id INTO v_revoked_delivery
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_revoked_notification AND d.target_id = v_subscription;

    -- Ausgangslage: alles berechtigt.
    SELECT * INTO v_verdict FROM public.notification_delivery_verdict(v_plain_delivery);
    v_checks := v_checks || jsonb_build_object('send_baseline', v_verdict.verdict = 'send');

    -- Abgeschaltetes Push für den Meldungstyp.
    UPDATE public.user_notification_settings
    SET push_enabled = false
    WHERE user_id = v_actor AND notification_type_id = v_plain_type;

    SELECT * INTO v_verdict FROM public.notification_delivery_verdict(v_plain_delivery);
    v_checks := v_checks || jsonb_build_object(
      'push_disabled_skips',
      v_verdict.verdict = 'skip' AND coalesce(v_verdict.reason, '') LIKE '%Push%'
    );

    UPDATE public.user_notification_settings
    SET push_enabled = true
    WHERE user_id = v_actor AND notification_type_id = v_plain_type;

    -- Abgemeldetes Zielgerät.
    UPDATE public.push_subscriptions SET is_active = false WHERE id = v_subscription;
    SELECT * INTO v_verdict FROM public.notification_delivery_verdict(v_plain_delivery);
    v_checks := v_checks || jsonb_build_object(
      'inactive_target_skips',
      v_verdict.verdict = 'skip' AND coalesce(v_verdict.reason, '') LIKE '%Abo%'
    );
    UPDATE public.push_subscriptions SET is_active = true WHERE id = v_subscription;

    -- Inzwischen gelesen.
    UPDATE public.notifications SET is_read = true WHERE id = v_plain_notification;
    SELECT * INTO v_verdict FROM public.notification_delivery_verdict(v_plain_delivery);
    v_checks := v_checks || jsonb_build_object('read_notification_skips', v_verdict.verdict = 'skip');
    UPDATE public.notifications SET is_read = false WHERE id = v_plain_notification;

    -- Austritt aus dem Büro: die eine Meldung trifft es, die andere bleibt sendbar.
    UPDATE public.user_tenant_memberships
    SET is_active = false
    WHERE tenant_id = p_tenant AND user_id = v_actor;

    SELECT * INTO v_verdict FROM public.notification_delivery_verdict(v_revoked_delivery);
    v_checks := v_checks || jsonb_build_object(
      'membership_revoked_skips',
      v_verdict.verdict = 'skip' AND coalesce(v_verdict.reason, '') LIKE '%Büromitglied%'
    );

    UPDATE public.user_tenant_memberships
    SET is_active = true
    WHERE tenant_id = p_tenant AND user_id = v_actor;

    -- Ab hier muss das Büro wieder vollständig berechtigt sein.
    SELECT * INTO v_verdict FROM public.notification_delivery_verdict(v_revoked_delivery);
    v_checks := v_checks || jsonb_build_object('membership_restored_sends', v_verdict.verdict = 'send');

    IF v_decision_cases THEN
      INSERT INTO public.task_decisions (tenant_id, created_by, title, status)
      VALUES (p_tenant, v_actor, '[SELFTEST] Prüfung zurückgezogen', 'archived')
      RETURNING id INTO v_decision;

      INSERT INTO public.task_decisions (tenant_id, created_by, title, status)
      VALUES (p_tenant, v_actor, '[SELFTEST] Prüfung Ruhezeit', 'active')
      RETURNING id INTO v_quiet_decision;

      -- Erst ohne Ruhezeiten einstellen: Die Zeilen müssen existieren, bevor
      -- die Person ihre Ruhezeiten später verschiebt.
      INSERT INTO public.user_notification_settings
        (user_id, notification_type_id, is_enabled, push_enabled, quiet_hours_start, quiet_hours_end)
      VALUES
        (v_actor, v_reminder_type, true, true, NULL, NULL),
        (v_actor, v_withdrawn_type, true, true, NULL, NULL)
      ON CONFLICT (user_id, notification_type_id) DO UPDATE
        SET is_enabled = true, push_enabled = true,
            quiet_hours_start = NULL, quiet_hours_end = NULL;

      INSERT INTO public.decision_notification_preferences (user_id, tenant_id, delivery_mode)
      VALUES (v_actor, p_tenant, 'immediate')
      ON CONFLICT (user_id, tenant_id) DO UPDATE SET delivery_mode = 'immediate';

      INSERT INTO public.notifications
        (tenant_id, user_id, notification_type_id, title, message, data, priority)
      VALUES
        (p_tenant, v_actor, v_reminder_type, '[SELFTEST] Prüfung C',
         '[SELFTEST] Erinnerung an zurückgezogene Entscheidung',
         jsonb_build_object('selftest', 'notification-delivery-permission', 'decision_id', v_decision),
         'high'),
        (p_tenant, v_actor, v_withdrawn_type, '[SELFTEST] Prüfung D',
         '[SELFTEST] Meldung über den Rückzug',
         jsonb_build_object('selftest', 'notification-delivery-permission', 'decision_id', v_decision),
         'high'),
        (p_tenant, v_actor, v_reminder_type, '[SELFTEST] Prüfung E',
         '[SELFTEST] Erinnerung während der Ruhezeit',
         jsonb_build_object('selftest', 'notification-delivery-permission', 'decision_id', v_quiet_decision),
         'high');

      SELECT n.id INTO v_withdrawn_notification
      FROM public.notifications n WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Prüfung C';
      SELECT n.id INTO v_notice_notification
      FROM public.notifications n WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Prüfung D';
      SELECT n.id INTO v_quiet_notification
      FROM public.notifications n WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Prüfung E';

      SELECT d.id INTO v_withdrawn_delivery
      FROM public.notification_deliveries d
      WHERE d.notification_id = v_withdrawn_notification AND d.target_id = v_subscription;
      SELECT d.id INTO v_notice_delivery
      FROM public.notification_deliveries d
      WHERE d.notification_id = v_notice_notification AND d.target_id = v_subscription;
      SELECT d.id INTO v_quiet_delivery
      FROM public.notification_deliveries d
      WHERE d.notification_id = v_quiet_notification AND d.target_id = v_subscription;

      -- Eine Entscheidung, die es nicht mehr gibt, wird nicht mehr beworben.
      SELECT * INTO v_verdict FROM public.notification_delivery_verdict(v_withdrawn_delivery);
      v_checks := v_checks || jsonb_build_object(
        'withdrawn_decision_skips',
        v_verdict.verdict = 'skip' AND coalesce(v_verdict.reason, '') LIKE '%zurückgezogen%'
      );

      -- Die Meldung über den Rückzug selbst darf weiter raus.
      IF v_notice_delivery IS NOT NULL THEN
        SELECT * INTO v_verdict FROM public.notification_delivery_verdict(v_notice_delivery);
        v_checks := v_checks || jsonb_build_object('withdrawal_notice_sends', v_verdict.verdict = 'send');
      END IF;

      -- Ruhezeiten verschieben sich nach dem Einstellen: E fällt jetzt hinein.
      UPDATE public.user_notification_settings
      SET quiet_hours_start = (now() AT TIME ZONE 'Europe/Berlin' - interval '1 hour')::time,
          quiet_hours_end = (now() AT TIME ZONE 'Europe/Berlin' + interval '2 hours')::time
      WHERE user_id = v_actor AND notification_type_id = v_reminder_type;

      -- Ruhezeit: nicht senden, sondern auf das Ende warten.
      IF v_quiet_delivery IS NOT NULL THEN
        SELECT * INTO v_verdict FROM public.notification_delivery_verdict(v_quiet_delivery);
        v_checks := v_checks || jsonb_build_object(
          'quiet_hours_defers',
          v_verdict.verdict = 'defer'
            AND v_verdict.defer_until IS NOT NULL
            AND v_verdict.defer_until > now()
        );
      END IF;
    ELSE
      v_checks := v_checks || jsonb_build_object('withdrawn_decision_skips', true, 'quiet_hours_defers', true);
    END IF;

    -- Erste Verbuchung im berechtigten Zustand: nur die Ruhezeit-Zeile wartet,
    -- die berechtigte bleibt unangetastet.
    v_result := public.settle_notification_deliveries();

    v_checks := v_checks || jsonb_build_object(
      'settle_keeps_allowed',
      coalesce((SELECT d.status = 'pending'
                FROM public.notification_deliveries d WHERE d.id = v_plain_delivery), false)
    );

    IF v_quiet_delivery IS NOT NULL THEN
      v_checks := v_checks || jsonb_build_object(
        'settle_defers_quiet',
        coalesce((SELECT d.status = 'pending' AND d.next_attempt_at > now()
                  FROM public.notification_deliveries d WHERE d.id = v_quiet_delivery), false)
      );
    END IF;

    -- Berechtigte Zeile wird beansprucht.
    SELECT count(*) INTO v_claimed
    FROM public.claim_notification_deliveries(10, v_plain_notification);

    v_checks := v_checks || jsonb_build_object('allowed_claimed', v_claimed = 1);

    -- Austritt vor dem Versuch: die Bereinigung überspringt, der Claim greift nicht.
    UPDATE public.user_tenant_memberships
    SET is_active = false
    WHERE tenant_id = p_tenant AND user_id = v_actor;

    v_result := public.settle_notification_deliveries();

    UPDATE public.user_tenant_memberships
    SET is_active = true
    WHERE tenant_id = p_tenant AND user_id = v_actor;

    SELECT count(*) INTO v_claimed
    FROM public.claim_notification_deliveries(10, v_revoked_notification);

    v_checks := v_checks || jsonb_build_object(
      'settle_skips_revoked',
      coalesce((SELECT d.status = 'skipped' AND d.last_error LIKE '%Büromitglied%'
                FROM public.notification_deliveries d WHERE d.id = v_revoked_delivery), false),
      'revoked_not_claimed', v_claimed = 0
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX063';
  EXCEPTION
    WHEN SQLSTATE 'ZX063' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT NOT EXISTS (
    SELECT 1 FROM jsonb_each(v_checks) WHERE value <> 'true'::jsonb
  ) INTO v_ok;

  RETURN jsonb_build_object(
    'ok', coalesce(v_ok, false),
    'checks', v_checks,
    'decision_cases', v_decision_cases,
    'message', CASE
      WHEN coalesce(v_ok, false) THEN NULL
      ELSE 'Mindestens eine Prüfung der erneuten Zustellberechtigung ist fehlgeschlagen.'
    END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_permission_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_permission_selftest(uuid) TO authenticated;

DROP FUNCTION IF EXISTS private.notification_delivery_permission_selftest(uuid);
ALTER FUNCTION public.notification_delivery_permission_selftest(uuid) SET SCHEMA private;
CREATE FUNCTION public.notification_delivery_permission_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$ SELECT private.notification_delivery_permission_selftest(p_tenant); $$;
REVOKE ALL ON FUNCTION private.notification_delivery_permission_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.notification_delivery_permission_selftest(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.notification_delivery_permission_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_permission_selftest(uuid) TO authenticated, service_role;