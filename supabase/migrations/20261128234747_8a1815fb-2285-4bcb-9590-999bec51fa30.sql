-- Selbsttest der Zustell-Outbox: Zeile je Kanal und Zielgerät, Status erst nach
-- Bestätigung, Backoff und Mobile-Receipt. Läuft vollständig in einer
-- zurückgerollten Transaktion und stößt keinen echten HTTP-Aufruf an.

CREATE OR REPLACE FUNCTION public.notification_delivery_outbox_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_subscription uuid;
  v_token uuid;
  v_first uuid;
  v_web uuid;
  v_mobile uuid;
  v_second uuid;
  v_second_web uuid;
  v_third uuid;
  v_claimed integer;
  v_receipts integer;
  v_attempt integer;
  v_next timestamptz;
  v_status text;
  v_checks jsonb;
  v_ok boolean;
BEGIN
  IF v_actor IS NULL OR NOT public.is_tenant_member(p_tenant, v_actor) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  SELECT t.id INTO v_type
  FROM public.notification_types t
  WHERE t.tenant_id = p_tenant
    AND t.is_active
    AND t.name NOT LIKE 'task_decision_%'
  ORDER BY t.name
  LIMIT 1;

  IF v_type IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Kein aktiver Nicht-Entscheidungs-Meldungstyp im Büro – Outbox nicht prüfbar.'
    );
  END IF;

  BEGIN
    -- Ein Web-Abo und ein Mobile-Gerät, damit beide Kanäle je eine Zeile erhalten.
    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh_key, auth_key, is_active)
    VALUES (
      v_actor,
      'https://selftest.invalid/outbox-' || v_actor::text || '-' || clock_timestamp()::text,
      'selftest-p256dh', 'selftest-auth', true
    )
    RETURNING id INTO v_subscription;

    INSERT INTO public.mobile_push_tokens (user_id, token, platform, is_active)
    VALUES (
      v_actor,
      'selftest-token-' || v_actor::text || '-' || clock_timestamp()::text,
      'android', true
    )
    RETURNING id INTO v_token;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (
      p_tenant, v_actor, v_type,
      '[SELFTEST] Outbox', '[SELFTEST] Zustellung über die Outbox',
      jsonb_build_object('selftest', 'notification-delivery-outbox'), 'medium'
    )
    RETURNING id INTO v_first;

    SELECT d.id INTO v_web
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_first AND d.channel = 'web_push' AND d.target_id = v_subscription;

    SELECT d.id INTO v_mobile
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_first AND d.channel = 'mobile_push' AND d.target_id = v_token;

    -- Vor dem Versand: Zeilen existieren, Status ist offen, die Meldung gilt
    -- ausdrücklich noch nicht als gepusht.
    v_checks := jsonb_build_object(
      'web_row_enqueued', v_web IS NOT NULL,
      'mobile_row_enqueued', v_mobile IS NOT NULL,
      'pending_before_send',
        coalesce((SELECT bool_and(d.status = 'pending' AND d.attempts = 0)
                  FROM public.notification_deliveries d
                  WHERE d.id IN (v_web, v_mobile)), false),
      'not_pushed_before_send',
        coalesce((SELECT NOT n.is_pushed FROM public.notifications n WHERE n.id = v_first), false)
    );

    -- Beanspruchen: attempts steigt, Status wird processing.
    SELECT count(*) INTO v_claimed
    FROM public.claim_notification_deliveries(10, v_first);

    SELECT d.status, d.attempts INTO v_status, v_attempt
    FROM public.notification_deliveries d WHERE d.id = v_web;

    v_checks := v_checks || jsonb_build_object(
      'claimed_both', v_claimed >= 2,
      'processing_after_claim', v_status = 'processing',
      'attempt_counted', v_attempt = 1
    );

    -- Bestätigter Web-Versand setzt den Status und erst jetzt is_pushed.
    PERFORM public.finish_notification_delivery(v_web, 'sent', NULL, '201');

    v_checks := v_checks || jsonb_build_object(
      'web_sent',
        coalesce((SELECT d.status = 'sent' AND d.sent_at IS NOT NULL
                  FROM public.notification_deliveries d WHERE d.id = v_web), false),
      'notification_pushed_after_confirm',
        coalesce((SELECT n.is_pushed AND n.push_sent_at IS NOT NULL
                  FROM public.notifications n WHERE n.id = v_first), false)
    );

    -- Mobile: Ticket angenommen, Receipt noch offen.
    PERFORM public.finish_notification_delivery(
      v_mobile, 'sent', NULL, 'ok', 'selftest-ticket-' || v_mobile::text
    );

    v_checks := v_checks || jsonb_build_object(
      'mobile_sent_ticket',
        coalesce((SELECT d.status = 'sent'
                         AND d.receipt_status = 'pending'
                         AND d.provider_message_id IS NOT NULL
                  FROM public.notification_deliveries d WHERE d.id = v_mobile), false)
    );

    -- Receipt abholen: erst nach einem Versand bestätigt es die Gerätezustellung.
    UPDATE public.notification_deliveries
    SET sent_at = now() - interval '2 minutes'
    WHERE id = v_mobile;

    SELECT count(*) INTO v_receipts
    FROM public.claim_notification_delivery_receipts(10, v_mobile);

    PERFORM public.finish_notification_delivery_receipt(
      v_mobile, 'error', 'DeviceNotRegistered', true
    );

    v_checks := v_checks || jsonb_build_object(
      'receipt_claimed', v_receipts = 1,
      'receipt_error_fails_delivery',
        coalesce((SELECT d.status = 'failed' AND d.receipt_status = 'error'
                  FROM public.notification_deliveries d WHERE d.id = v_mobile), false),
      'invalid_token_deactivated',
        coalesce((SELECT NOT mt.is_active FROM public.mobile_push_tokens mt WHERE mt.id = v_token), false)
    );

    -- Retry mit Backoff: Der zweite Versuch wartet, der fünfte gibt endgültig auf.
    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (
      p_tenant, v_actor, v_type,
      '[SELFTEST] Outbox-Retry', '[SELFTEST] Wiederholung mit Wartezeit',
      jsonb_build_object('selftest', 'notification-delivery-outbox'), 'medium'
    )
    RETURNING id INTO v_second;

    SELECT d.id INTO v_second_web
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_second
      AND d.channel = 'web_push'
      AND d.target_id = v_subscription;

    PERFORM public.claim_notification_deliveries(10, v_second);
    PERFORM public.finish_notification_delivery(v_second_web, 'retry', 'HTTP 503');

    SELECT d.status, d.next_attempt_at INTO v_status, v_next
    FROM public.notification_deliveries d WHERE d.id = v_second_web;

    SELECT count(*) INTO v_claimed
    FROM public.claim_notification_deliveries(10, v_second);

    v_checks := v_checks || jsonb_build_object(
      'retry_pending', v_status = 'pending',
      'retry_backoff_future', v_next > now(),
      'retry_not_claimed_early', v_claimed = 0
    );

    FOR v_attempt IN 2..5 LOOP
      UPDATE public.notification_deliveries
      SET next_attempt_at = now()
      WHERE id = v_second_web;
      PERFORM public.claim_notification_deliveries(10, v_second);
      PERFORM public.finish_notification_delivery(v_second_web, 'retry', 'HTTP 503');
    END LOOP;

    SELECT d.status, d.attempts INTO v_status, v_attempt
    FROM public.notification_deliveries d WHERE d.id = v_second_web;

    v_checks := v_checks || jsonb_build_object(
      'failed_after_max_attempts', v_status = 'failed',
      'attempt_limit_respected', v_attempt = 5
    );

    -- Gelesene Meldungen werden nicht mehr gepusht, sondern übersprungen.
    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority, is_read)
    VALUES (
      p_tenant, v_actor, v_type,
      '[SELFTEST] Outbox gelesen', '[SELFTEST] Bereits gelesen',
      jsonb_build_object('selftest', 'notification-delivery-outbox'), 'low', true
    )
    RETURNING id INTO v_third;

    PERFORM public.skip_stale_notification_deliveries();

    v_checks := v_checks || jsonb_build_object(
      'read_notification_skipped',
        coalesce((SELECT bool_and(d.status = 'skipped')
                  FROM public.notification_deliveries d
                  WHERE d.notification_id = v_third), true)
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX060';
  EXCEPTION
    WHEN SQLSTATE 'ZX060' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM);
  END;

  v_ok := coalesce((v_checks->>'web_row_enqueued')::boolean, false)
      AND coalesce((v_checks->>'mobile_row_enqueued')::boolean, false)
      AND coalesce((v_checks->>'pending_before_send')::boolean, false)
      AND coalesce((v_checks->>'not_pushed_before_send')::boolean, false)
      AND coalesce((v_checks->>'claimed_both')::boolean, false)
      AND coalesce((v_checks->>'processing_after_claim')::boolean, false)
      AND coalesce((v_checks->>'attempt_counted')::boolean, false)
      AND coalesce((v_checks->>'web_sent')::boolean, false)
      AND coalesce((v_checks->>'notification_pushed_after_confirm')::boolean, false)
      AND coalesce((v_checks->>'mobile_sent_ticket')::boolean, false)
      AND coalesce((v_checks->>'receipt_claimed')::boolean, false)
      AND coalesce((v_checks->>'receipt_error_fails_delivery')::boolean, false)
      AND coalesce((v_checks->>'invalid_token_deactivated')::boolean, false)
      AND coalesce((v_checks->>'retry_pending')::boolean, false)
      AND coalesce((v_checks->>'retry_backoff_future')::boolean, false)
      AND coalesce((v_checks->>'retry_not_claimed_early')::boolean, false)
      AND coalesce((v_checks->>'failed_after_max_attempts')::boolean, false)
      AND coalesce((v_checks->>'attempt_limit_respected')::boolean, false)
      AND coalesce((v_checks->>'read_notification_skipped')::boolean, false);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'checks', v_checks,
    'message', CASE WHEN v_ok THEN NULL ELSE 'Mindestens eine Outbox-Prüfung ist fehlgeschlagen.' END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_outbox_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_outbox_selftest(uuid) TO authenticated;

-- Sofortiger Anstoß für kritische Meldungen.
--
-- Bisher hing jede Zustellung am Minutenriss des Cron-Laufs: Eine Frist, ein
-- Rückzug oder ein Alarm konnte bis zu 60 Sekunden in der Outbox liegen, obwohl
-- genau diese Meldungen sofort ankommen sollen.
--
-- Ab jetzt gilt:
--   1. Der Insert einer kritischen Meldung (Frist, Friständerung, Rückzug,
--      Alarm) stößt den Zustell-Worker direkt an, sobald die Outbox-Zeilen
--      stehen. Der Aufruf geht über pg_net und blockiert die Transaktion nicht;
--      gesendet wird erst nach dem Commit.
--   2. Der Cron-Lauf bleibt unverändert das Sicherheitsnetz: Fehlt pg_net, Vault
--      oder die Verbindung, holt ihn der nächste Minutenlauf.
--   3. Doppelzustellungen sind ausgeschlossen: Beide Wege beanspruchen dieselbe
--      Zeile über claim_notification_deliveries. Eine Zeile in `processing`
--      fällt aus der Kandidatenmenge, und FOR UPDATE SKIP LOCKED lässt einen
--      parallelen Lauf an ihr vorbeilaufen. Ein zweiter Anstoß für dieselbe
--      Meldung findet keine offene Zeile mehr und schickt deshalb nichts.
--
-- Nicht kritisch bleiben bewusst alle übrigen Meldungen (Kommentar, Erwähnung,
-- Digest, Einladung, Fach-Trigger): Sie dürfen bis zu einer Minute warten.

ALTER TABLE public.notification_deliveries
  ADD COLUMN IF NOT EXISTS dispatch_requested_at timestamptz;

COMMENT ON COLUMN public.notification_deliveries.dispatch_requested_at IS
  'Zeitpunkt, zu dem der Insert den Sofort-Anstoß für eine kritische Meldung angefordert hat. Belegt nicht die Zustellung; der Kanal bestätigt sie über status/sent_at.';

-- ── Kritikalität ──────────────────────────────────────────────────────────
-- Dieselben Typen, die auch von Ruhezeiten und Zustellfrequenz ausgenommen sind
-- (decision_push_allowed): Sie dürfen niemanden erst am Morgen erreichen.

CREATE OR REPLACE FUNCTION public.notification_delivery_is_urgent(_type_name text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT coalesce(_type_name IN (
    'task_decision_deadline_reminder',
    'task_decision_deadline_changed',
    'task_decision_withdrawn',
    'task_decision_trigger_alert'
  ), false);
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_is_urgent(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_is_urgent(text) TO authenticated, service_role;

-- ── Anstoß-Bedarf ─────────────────────────────────────────────────────────
-- Der Aufruf ist nur sinnvoll, solange die Meldung kritisch ist und noch eine
-- offene Zeile hat. Nach dem Beanspruchen oder Versand liefert die Funktion
-- NULL; ein wiederholter oder verspäteter Anstoß schickt dann nichts.

CREATE OR REPLACE FUNCTION public.notification_dispatch_payload(_notification_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT jsonb_build_object('notification_id', n.id, 'limit', 50)
  FROM public.notifications n
  JOIN public.notification_types t ON t.id = n.notification_type_id
  WHERE n.id = _notification_id
    AND public.notification_delivery_is_urgent(t.name)
    AND EXISTS (
      SELECT 1 FROM public.notification_deliveries d
      WHERE d.notification_id = n.id
        AND d.status = 'pending'
    );
$$;
REVOKE ALL ON FUNCTION public.notification_dispatch_payload(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_dispatch_payload(uuid) TO authenticated, service_role;

-- ── Anstoß ────────────────────────────────────────────────────────────────
-- Queued den HTTP-Aufruf bei pg_net; die Anfrage wird erst nach dem Commit der
-- einstellenden Transaktion ausgeliefert. Jeder Fehler bleibt eine Warnung: Die
-- Meldung selbst und die Outbox-Zeile dürfen darunter nicht leiden, der
-- Cron-Lauf übernimmt.

CREATE OR REPLACE FUNCTION public.request_notification_delivery_dispatch(_notification_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_url text;
  v_key text;
  v_payload jsonb;
BEGIN
  v_payload := public.notification_dispatch_payload(_notification_id);
  IF v_payload IS NULL THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pg_net') THEN
    RAISE WARNING 'Sofort-Anstoß nicht möglich (pg_net fehlt, Meldung %); der Cron-Lauf holt sie.', _notification_id;
    RETURN false;
  END IF;

  SELECT decrypted_secret INTO v_url
  FROM vault.decrypted_secrets WHERE name = 'supabase_url' LIMIT 1;
  IF v_url IS NULL THEN
    SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets WHERE name = 'project_url' LIMIT 1;
  END IF;
  SELECT decrypted_secret INTO v_key
  FROM vault.decrypted_secrets WHERE name = 'service_role_key' LIMIT 1;

  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE WARNING 'Sofort-Anstoß ohne Vault-Konfiguration nicht möglich (Meldung %); der Cron-Lauf holt sie.', _notification_id;
    RETURN false;
  END IF;

  PERFORM net.http_post(
    url := v_url || '/functions/v1/dispatch-notification-deliveries',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key
    ),
    body := v_payload
  );

  RETURN true;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Sofort-Anstoß fehlgeschlagen (Meldung %): %', _notification_id, SQLERRM;
  RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION public.request_notification_delivery_dispatch(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_notification_delivery_dispatch(uuid) TO service_role;

-- ── Einstellen mit Sofort-Anstoß ──────────────────────────────────────────
-- Unverändert in Prüfung, Ruhezeiten und Zielauswahl. Zusätzlich: Bei einer
-- kritischen Meldung wird der Anstoß verbucht und ausgelöst, sobald mindestens
-- eine Zustellzeile entstanden ist.

CREATE OR REPLACE FUNCTION public.enqueue_notification_deliveries()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_type_name text;
  v_tenant uuid;
  v_mode text;
  v_push_enabled boolean;
  v_is_enabled boolean;
  v_until timestamptz;
  v_has_web boolean;
  v_has_mobile boolean;
  v_web_rows integer := 0;
  v_mobile_rows integer := 0;
BEGIN
  SELECT nt.name, nt.tenant_id
    INTO v_type_name, v_tenant
  FROM public.notification_types nt
  WHERE nt.id = NEW.notification_type_id;

  v_tenant := coalesce(v_tenant, NEW.tenant_id);

  IF v_tenant IS NULL THEN
    RETURN NEW;
  END IF;

  -- Entscheidungs-Meldungen behalten ihre persönlichen Einstellungen, die
  -- Zustellfrequenz und die Ruhezeiten. Hier wird nur entschieden, ob eine
  -- Zustellzeile entsteht; gesendet wird später.
  IF v_type_name LIKE 'task_decision_%' THEN
    SELECT s.push_enabled, s.is_enabled
      INTO v_push_enabled, v_is_enabled
    FROM public.user_notification_settings s
    WHERE s.user_id = NEW.user_id
      AND s.notification_type_id = NEW.notification_type_id
    LIMIT 1;

    IF coalesce(v_push_enabled, false) = false OR coalesce(v_is_enabled, false) = false THEN
      RETURN NEW;
    END IF;

    IF NOT public.decision_push_allowed(NEW.user_id, v_tenant, v_type_name, now()) THEN
      -- Nur echte Ruhezeit-Fälle zurückstellen. Bei "gebündelt"/"aus" werden
      -- Einzelmeldungen absichtlich nicht gepusht; der Digest übernimmt das.
      IF public.decision_quiet_hours_active(NEW.user_id, v_tenant, v_type_name, now()) THEN
        SELECT p.delivery_mode INTO v_mode
        FROM public.decision_notification_preferences p
        WHERE p.user_id = NEW.user_id AND p.tenant_id = v_tenant;

        IF v_type_name IN (
             'task_decision_digest',
             'task_decision_mention',
             'task_decision_deadline_reminder',
             'task_decision_daily_digest',
             'task_decision_deadline_changed',
             'task_decision_withdrawn',
             'task_decision_trigger_alert'
           )
           OR coalesce(v_mode, 'immediate') = 'immediate' THEN
          SELECT EXISTS (
            SELECT 1 FROM public.push_subscriptions ps
            WHERE ps.user_id = NEW.user_id AND ps.is_active
          ) INTO v_has_web;
          SELECT EXISTS (
            SELECT 1 FROM public.mobile_push_tokens mt
            WHERE mt.user_id = NEW.user_id AND mt.is_active
          ) INTO v_has_mobile;

          IF v_has_web OR v_has_mobile THEN
            v_until := public.decision_quiet_hours_end_at(NEW.user_id, v_tenant, v_type_name, now());
            IF v_until IS NOT NULL THEN
              UPDATE public.notifications
              SET push_deferred_until = v_until
              WHERE id = NEW.id;
            END IF;
          END IF;
        END IF;
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  INSERT INTO public.notification_deliveries (notification_id, tenant_id, user_id, channel, target_id)
  SELECT NEW.id, v_tenant, NEW.user_id, 'web_push', ps.id
  FROM public.push_subscriptions ps
  WHERE ps.user_id = NEW.user_id AND ps.is_active
  ON CONFLICT (notification_id, channel, target_id) DO NOTHING;
  GET DIAGNOSTICS v_web_rows = ROW_COUNT;

  INSERT INTO public.notification_deliveries (notification_id, tenant_id, user_id, channel, target_id)
  SELECT NEW.id, v_tenant, NEW.user_id, 'mobile_push', mt.id
  FROM public.mobile_push_tokens mt
  WHERE mt.user_id = NEW.user_id AND mt.is_active
  ON CONFLICT (notification_id, channel, target_id) DO NOTHING;
  GET DIAGNOSTICS v_mobile_rows = ROW_COUNT;

  -- Kritische Meldung: sofort anstoßen statt auf den Minutenlauf zu warten.
  IF public.notification_delivery_is_urgent(v_type_name)
     AND (v_web_rows + v_mobile_rows) > 0 THEN
    UPDATE public.notification_deliveries d
    SET dispatch_requested_at = now()
    WHERE d.notification_id = NEW.id
      AND d.dispatch_requested_at IS NULL;

    PERFORM public.request_notification_delivery_dispatch(NEW.id);
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Eine Störung der Outbox darf die Meldung selbst nicht verhindern; sie bleibt
  -- in der Inbox sichtbar und wird im Postgres-Log gemeldet.
  RAISE WARNING 'Zustell-Outbox (%) fehlgeschlagen: %', TG_NAME, SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_notification_deliveries() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.notification_delivery_is_urgent(text) IS
  'Kritische Meldungstypen (Frist, Friständerung, Rückzug, Alarm) werden sofort angestoßen und sind von Ruhezeiten ausgenommen.';

-- Selbsttest des Sofort-Anstoßes für kritische Meldungen.
--
-- Ersetzt notification_delivery_outbox_selftest um die Prüfungen des direkten
-- Anstoßes: Frist, Friständerung, Rückzug und Alarm werden erkannt, der Insert
-- verbucht den Anstoß, nicht-kritische Meldungen warten weiter auf den Cron,
-- und ein zweiter Anstoß beansprucht keine Zeile mehr (keine Doppelzustellung).
--
-- Ein echter HTTP-Aufruf entsteht dabei nicht: Der Anstoß queued nur bei pg_net
-- und die Transaktion wird am Ende zurückgerollt. Geprüft wird die Entscheidung,
-- die der Trigger trifft, nicht die Zustellung selbst.

CREATE OR REPLACE FUNCTION public.notification_delivery_outbox_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_subscription uuid;
  v_token uuid;
  v_first uuid;
  v_web uuid;
  v_mobile uuid;
  v_second uuid;
  v_second_web uuid;
  v_third uuid;
  v_urgent_type uuid;
  v_urgent uuid;
  v_urgent_web uuid;
  v_urgent_rows integer;
  v_urgent_claimed integer;
  v_urgent_claimed_again integer;
  v_claimed integer;
  v_receipts integer;
  v_attempt integer;
  v_next timestamptz;
  v_status text;
  v_checks jsonb;
  v_ok boolean;
BEGIN
  IF v_actor IS NULL OR NOT public.is_tenant_member(p_tenant, v_actor) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  SELECT t.id INTO v_type
  FROM public.notification_types t
  WHERE t.tenant_id = p_tenant
    AND t.is_active
    AND t.name NOT LIKE 'task_decision_%'
  ORDER BY t.name
  LIMIT 1;

  IF v_type IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Kein aktiver Nicht-Entscheidungs-Meldungstyp im Büro – Outbox nicht prüfbar.'
    );
  END IF;

  BEGIN
    -- Ein Web-Abo und ein Mobile-Gerät, damit beide Kanäle je eine Zeile erhalten.
    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh_key, auth_key, is_active)
    VALUES (
      v_actor,
      'https://selftest.invalid/outbox-' || v_actor::text || '-' || clock_timestamp()::text,
      'selftest-p256dh', 'selftest-auth', true
    )
    RETURNING id INTO v_subscription;

    INSERT INTO public.mobile_push_tokens (user_id, token, platform, is_active)
    VALUES (
      v_actor,
      'selftest-token-' || v_actor::text || '-' || clock_timestamp()::text,
      'android', true
    )
    RETURNING id INTO v_token;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (
      p_tenant, v_actor, v_type,
      '[SELFTEST] Outbox', '[SELFTEST] Zustellung über die Outbox',
      jsonb_build_object('selftest', 'notification-delivery-outbox'), 'medium'
    )
    RETURNING id INTO v_first;

    SELECT d.id INTO v_web
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_first AND d.channel = 'web_push' AND d.target_id = v_subscription;

    SELECT d.id INTO v_mobile
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_first AND d.channel = 'mobile_push' AND d.target_id = v_token;

    -- Vor dem Versand: Zeilen existieren, Status ist offen, die Meldung gilt
    -- ausdrücklich noch nicht als gepusht.
    v_checks := jsonb_build_object(
      'web_row_enqueued', v_web IS NOT NULL,
      'mobile_row_enqueued', v_mobile IS NOT NULL,
      'pending_before_send',
        coalesce((SELECT bool_and(d.status = 'pending' AND d.attempts = 0)
                  FROM public.notification_deliveries d
                  WHERE d.id IN (v_web, v_mobile)), false),
      'not_pushed_before_send',
        coalesce((SELECT NOT n.is_pushed FROM public.notifications n WHERE n.id = v_first), false)
    );

    -- Beanspruchen: attempts steigt, Status wird processing.
    SELECT count(*) INTO v_claimed
    FROM public.claim_notification_deliveries(10, v_first);

    SELECT d.status, d.attempts INTO v_status, v_attempt
    FROM public.notification_deliveries d WHERE d.id = v_web;

    v_checks := v_checks || jsonb_build_object(
      'claimed_both', v_claimed >= 2,
      'processing_after_claim', v_status = 'processing',
      'attempt_counted', v_attempt = 1
    );

    -- Bestätigter Web-Versand setzt den Status und erst jetzt is_pushed.
    PERFORM public.finish_notification_delivery(v_web, 'sent', NULL, '201');

    v_checks := v_checks || jsonb_build_object(
      'web_sent',
        coalesce((SELECT d.status = 'sent' AND d.sent_at IS NOT NULL
                  FROM public.notification_deliveries d WHERE d.id = v_web), false),
      'notification_pushed_after_confirm',
        coalesce((SELECT n.is_pushed AND n.push_sent_at IS NOT NULL
                  FROM public.notifications n WHERE n.id = v_first), false)
    );

    -- Mobile: Ticket angenommen, Receipt noch offen.
    PERFORM public.finish_notification_delivery(
      v_mobile, 'sent', NULL, 'ok', 'selftest-ticket-' || v_mobile::text
    );

    v_checks := v_checks || jsonb_build_object(
      'mobile_sent_ticket',
        coalesce((SELECT d.status = 'sent'
                         AND d.receipt_status = 'pending'
                         AND d.provider_message_id IS NOT NULL
                  FROM public.notification_deliveries d WHERE d.id = v_mobile), false)
    );

    -- Receipt abholen: erst nach einem Versand bestätigt es die Gerätezustellung.
    UPDATE public.notification_deliveries
    SET sent_at = now() - interval '2 minutes'
    WHERE id = v_mobile;

    SELECT count(*) INTO v_receipts
    FROM public.claim_notification_delivery_receipts(10, v_mobile);

    PERFORM public.finish_notification_delivery_receipt(
      v_mobile, 'error', 'DeviceNotRegistered', true
    );

    v_checks := v_checks || jsonb_build_object(
      'receipt_claimed', v_receipts = 1,
      'receipt_error_fails_delivery',
        coalesce((SELECT d.status = 'failed' AND d.receipt_status = 'error'
                  FROM public.notification_deliveries d WHERE d.id = v_mobile), false),
      'invalid_token_deactivated',
        coalesce((SELECT NOT mt.is_active FROM public.mobile_push_tokens mt WHERE mt.id = v_token), false)
    );

    -- Retry mit Backoff: Der zweite Versuch wartet, der fünfte gibt endgültig auf.
    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (
      p_tenant, v_actor, v_type,
      '[SELFTEST] Outbox-Retry', '[SELFTEST] Wiederholung mit Wartezeit',
      jsonb_build_object('selftest', 'notification-delivery-outbox'), 'medium'
    )
    RETURNING id INTO v_second;

    SELECT d.id INTO v_second_web
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_second
      AND d.channel = 'web_push'
      AND d.target_id = v_subscription;

    PERFORM public.claim_notification_deliveries(10, v_second);
    PERFORM public.finish_notification_delivery(v_second_web, 'retry', 'HTTP 503');

    SELECT d.status, d.next_attempt_at INTO v_status, v_next
    FROM public.notification_deliveries d WHERE d.id = v_second_web;

    SELECT count(*) INTO v_claimed
    FROM public.claim_notification_deliveries(10, v_second);

    v_checks := v_checks || jsonb_build_object(
      'retry_pending', v_status = 'pending',
      'retry_backoff_future', v_next > now(),
      'retry_not_claimed_early', v_claimed = 0
    );

    FOR v_attempt IN 2..5 LOOP
      UPDATE public.notification_deliveries
      SET next_attempt_at = now()
      WHERE id = v_second_web;
      PERFORM public.claim_notification_deliveries(10, v_second);
      PERFORM public.finish_notification_delivery(v_second_web, 'retry', 'HTTP 503');
    END LOOP;

    SELECT d.status, d.attempts INTO v_status, v_attempt
    FROM public.notification_deliveries d WHERE d.id = v_second_web;

    v_checks := v_checks || jsonb_build_object(
      'failed_after_max_attempts', v_status = 'failed',
      'attempt_limit_respected', v_attempt = 5
    );

    -- Gelesene Meldungen werden nicht mehr gepusht, sondern übersprungen.
    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority, is_read)
    VALUES (
      p_tenant, v_actor, v_type,
      '[SELFTEST] Outbox gelesen', '[SELFTEST] Bereits gelesen',
      jsonb_build_object('selftest', 'notification-delivery-outbox'), 'low', true
    )
    RETURNING id INTO v_third;

    PERFORM public.skip_stale_notification_deliveries();

    v_checks := v_checks || jsonb_build_object(
      'read_notification_skipped',
        coalesce((SELECT bool_and(d.status = 'skipped')
                  FROM public.notification_deliveries d
                  WHERE d.notification_id = v_third), true)
    );

    -- ── Sofort-Anstoß kritischer Meldungen ────────────────────────────────
    -- Der Typ wird bei Bedarf in dieser Transaktion angelegt; der Rollback
    -- entfernt ihn wieder.
    SELECT t.id INTO v_urgent_type
    FROM public.notification_types t
    WHERE t.tenant_id = p_tenant AND t.name = 'task_decision_withdrawn';

    IF v_urgent_type IS NULL THEN
      INSERT INTO public.notification_types (tenant_id, name, label, description, category, is_active)
      VALUES (p_tenant, 'task_decision_withdrawn', 'Entscheidung zurückgezogen',
              '[SELFTEST] Sofort-Anstoß', 'decisions', true)
      RETURNING id INTO v_urgent_type;
    END IF;

    INSERT INTO public.user_notification_settings
      (user_id, notification_type_id, is_enabled, push_enabled)
    VALUES (v_actor, v_urgent_type, true, true)
    ON CONFLICT (user_id, notification_type_id) DO UPDATE
      SET is_enabled = true, push_enabled = true;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (
      p_tenant, v_actor, v_urgent_type,
      '[SELFTEST] Frist', '[SELFTEST] Kritische Meldung',
      jsonb_build_object('selftest', 'notification-delivery-outbox'), 'urgent'
    )
    RETURNING id INTO v_urgent;

    -- Nur das eigene Ziel prüfen: Weitere echte Abos des Kontos dürfen die
    -- Erwartung nicht verschieben.
    SELECT count(*) INTO v_urgent_rows
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_urgent
      AND d.channel = 'web_push'
      AND d.target_id = v_subscription;

    SELECT d.id INTO v_urgent_web
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_urgent
      AND d.channel = 'web_push'
      AND d.target_id = v_subscription;

    v_checks := v_checks || jsonb_build_object(
      'urgent_types_recognized',
        public.notification_delivery_is_urgent('task_decision_withdrawn')
        AND public.notification_delivery_is_urgent('task_decision_deadline_reminder')
        AND public.notification_delivery_is_urgent('task_decision_deadline_changed')
        AND public.notification_delivery_is_urgent('task_decision_trigger_alert')
        AND NOT public.notification_delivery_is_urgent('task_decision_comment_received')
        AND NOT public.notification_delivery_is_urgent('task_decision_digest'),
      'urgent_target_row', v_urgent_rows = 1,
      'urgent_dispatch_marked',
        coalesce((SELECT d.dispatch_requested_at IS NOT NULL
                  FROM public.notification_deliveries d WHERE d.id = v_urgent_web), false),
      'quiet_dispatch_not_marked',
        coalesce((SELECT bool_and(d.dispatch_requested_at IS NULL)
                  FROM public.notification_deliveries d
                  WHERE d.notification_id IN (v_first, v_second)), true),
      'quiet_type_has_no_immediate_payload',
        public.notification_dispatch_payload(v_first) IS NULL,
      'urgent_payload_ready',
        coalesce((public.notification_dispatch_payload(v_urgent)->>'notification_id') = v_urgent::text, false)
    );

    -- Zwei Anstöße hintereinander dürfen dieselbe Zustellung nicht zweimal
    -- senden: Der zweite Lauf findet keine offene Zeile mehr.
    SELECT count(*) INTO v_urgent_claimed
    FROM public.claim_notification_deliveries(10, v_urgent);
    SELECT count(*) INTO v_urgent_claimed_again
    FROM public.claim_notification_deliveries(10, v_urgent);

    v_checks := v_checks || jsonb_build_object(
      'urgent_claimed_once', v_urgent_claimed >= 1,
      'second_dispatch_blocked', v_urgent_claimed_again = 0,
      'no_payload_while_processing', public.notification_dispatch_payload(v_urgent) IS NULL
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX060';
  EXCEPTION
    WHEN SQLSTATE 'ZX060' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM);
  END;

  v_ok := coalesce((v_checks->>'web_row_enqueued')::boolean, false)
      AND coalesce((v_checks->>'mobile_row_enqueued')::boolean, false)
      AND coalesce((v_checks->>'pending_before_send')::boolean, false)
      AND coalesce((v_checks->>'not_pushed_before_send')::boolean, false)
      AND coalesce((v_checks->>'claimed_both')::boolean, false)
      AND coalesce((v_checks->>'processing_after_claim')::boolean, false)
      AND coalesce((v_checks->>'attempt_counted')::boolean, false)
      AND coalesce((v_checks->>'web_sent')::boolean, false)
      AND coalesce((v_checks->>'notification_pushed_after_confirm')::boolean, false)
      AND coalesce((v_checks->>'mobile_sent_ticket')::boolean, false)
      AND coalesce((v_checks->>'receipt_claimed')::boolean, false)
      AND coalesce((v_checks->>'receipt_error_fails_delivery')::boolean, false)
      AND coalesce((v_checks->>'invalid_token_deactivated')::boolean, false)
      AND coalesce((v_checks->>'retry_pending')::boolean, false)
      AND coalesce((v_checks->>'retry_backoff_future')::boolean, false)
      AND coalesce((v_checks->>'retry_not_claimed_early')::boolean, false)
      AND coalesce((v_checks->>'failed_after_max_attempts')::boolean, false)
      AND coalesce((v_checks->>'attempt_limit_respected')::boolean, false)
      AND coalesce((v_checks->>'read_notification_skipped')::boolean, false)
      AND coalesce((v_checks->>'urgent_types_recognized')::boolean, false)
      AND coalesce((v_checks->>'urgent_target_row')::boolean, false)
      AND coalesce((v_checks->>'urgent_dispatch_marked')::boolean, false)
      AND coalesce((v_checks->>'quiet_dispatch_not_marked')::boolean, false)
      AND coalesce((v_checks->>'quiet_type_has_no_immediate_payload')::boolean, false)
      AND coalesce((v_checks->>'urgent_payload_ready')::boolean, false)
      AND coalesce((v_checks->>'urgent_claimed_once')::boolean, false)
      AND coalesce((v_checks->>'second_dispatch_blocked')::boolean, false)
      AND coalesce((v_checks->>'no_payload_while_processing')::boolean, false);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'checks', v_checks,
    'message', CASE WHEN v_ok THEN NULL ELSE 'Mindestens eine Outbox-Prüfung ist fehlgeschlagen.' END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_outbox_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_outbox_selftest(uuid) TO authenticated;

-- Kennzahlen-Sicht auf die Zustell-Outbox.
--
-- Die Outbox (`notification_deliveries`) ist service-role-only: Clients dürfen
-- sie weder lesen noch schreiben. Für Betrieb und System-Puls braucht es
-- trotzdem eine Sicht auf den Zustand der Zustellungen. Diese Sicht
-- aggregiert je Mandant und filtert über `is_tenant_member(auth.uid(), …)`;
-- die Tabellenrechte bleiben unverändert.
--
-- Die Sicht ersetzt keine Zustellbestätigung: „offen“ heißt `pending`,
-- „in Zustellung“ heißt `processing` (vom Worker beansprucht), „fehlgeschlagen“
-- heißt `failed` (endgültig, nach fünf Versuchen oder 4xx/Receipt-Fehler).
-- Eine Meldung gilt erst als bestätigt, wenn der Kanal sie über `sent_at`
-- gemeldet hat – bei Mobile zusätzlich über `receipt_status = 'ok'`.
--
-- Bewusst ohne Zeilen für Mandanten ohne Zustellungen: Wer keine Zeile liest,
-- hat keine offenen Zustellungen (die Oberfläche zeigt dann Nullen).

CREATE OR REPLACE VIEW public.notification_delivery_health AS
SELECT
  d.tenant_id,
  count(*) FILTER (WHERE d.status = 'pending')::integer AS open_count,
  count(*) FILTER (WHERE d.status = 'processing')::integer AS processing_count,
  count(*) FILTER (WHERE d.status = 'failed')::integer AS failed_count,
  min(d.created_at) FILTER (WHERE d.status IN ('pending', 'processing')) AS oldest_open_at,
  (extract(epoch FROM (
    now() - min(d.created_at) FILTER (WHERE d.status IN ('pending', 'processing'))
  )))::integer AS oldest_open_age_seconds,
  count(*) FILTER (WHERE
    d.urgent
    AND (
      d.status IN ('pending', 'processing', 'failed')
      -- Mobile ist erst mit dem Receipt auf dem Gerät bestätigt.
      OR (d.channel = 'mobile_push' AND d.status = 'sent' AND d.receipt_status = 'pending')
    )
  )::integer AS urgent_unconfirmed_count,
  min(d.created_at) FILTER (WHERE
    d.urgent
    AND (
      d.status IN ('pending', 'processing', 'failed')
      OR (d.channel = 'mobile_push' AND d.status = 'sent' AND d.receipt_status = 'pending')
    )
  ) AS urgent_unconfirmed_since
FROM (
  SELECT
    dl.*,
    coalesce(public.notification_delivery_is_urgent(t.name), false) AS urgent
  FROM public.notification_deliveries dl
  LEFT JOIN public.notifications n ON n.id = dl.notification_id
  LEFT JOIN public.notification_types t ON t.id = n.notification_type_id
) d
WHERE public.is_tenant_member(d.tenant_id, auth.uid())
GROUP BY d.tenant_id;

REVOKE ALL ON public.notification_delivery_health FROM PUBLIC, anon;
GRANT SELECT ON public.notification_delivery_health TO authenticated;

COMMENT ON VIEW public.notification_delivery_health IS
  'Zustelllage je Mandant: offene, in Zustellung befindliche und endgültig fehlgeschlagene Zustellungen, Alter der ältesten offenen Zustellung sowie unbestätigte kritische Meldungen. Nur für Mitglieder des Mandanten lesbar; die Outbox-Tabelle selbst bleibt service-role-only.';

-- Selbsttest der Kennzahlen-Sicht `notification_delivery_health`.
--
-- Geprüft wird in einer zurückgerollten Transaktion, dass die Sicht den
-- Zustand der Outbox richtig zusammenfasst: offene Zeilen zählen, „in
-- Zustellung“ nach dem Beanspruchen, „fehlgeschlagen“ nach einem endgültigen
-- Fehler, das Alter der ältesten offenen Zustellung und unbestätigte kritische
-- Meldungen samt Zeitpunkt. Vorhandene echte Zustellungen des Mandanten
-- verschieben die Erwartung nicht, weil der Test mit Differenzen zum Zustand
-- vor dem Eingriff arbeitet.
--
-- Ein echter Push-Versand entsteht nicht; die Sicht zählt nur, was in der
-- Outbox steht.

CREATE OR REPLACE FUNCTION public.notification_delivery_health_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_urgent_type uuid;
  v_subscription uuid;
  v_quiet uuid;
  v_urgent uuid;
  v_quiet_delivery uuid;
  v_urgent_delivery uuid;
  v_before jsonb;
  v_health jsonb;
  v_claimed jsonb;
  v_failed jsonb;
  v_checks jsonb;
  v_ok boolean;
BEGIN
  IF v_actor IS NULL OR NOT public.is_tenant_member(p_tenant, v_actor) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  SELECT t.id INTO v_type
  FROM public.notification_types t
  WHERE t.tenant_id = p_tenant
    AND t.is_active
    AND t.name NOT LIKE 'task_decision_%'
  ORDER BY t.name
  LIMIT 1;

  IF v_type IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Kein aktiver Nicht-Entscheidungs-Meldungstyp im Büro – Zustelllage nicht prüfbar.'
    );
  END IF;

  BEGIN
    -- Ausgangsstand des Mandanten, damit echte Zustellungen die Prüfung nicht
    -- verschieben.
    SELECT to_jsonb(h) INTO v_before
    FROM public.notification_delivery_health h
    WHERE h.tenant_id = p_tenant;

    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh_key, auth_key, is_active)
    VALUES (
      v_actor,
      'https://selftest.invalid/health-' || v_actor::text || '-' || clock_timestamp()::text,
      'selftest-p256dh', 'selftest-auth', true
    )
    RETURNING id INTO v_subscription;

    -- Eine unkritische und eine kritische Meldung, beide offen.
    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (
      p_tenant, v_actor, v_type,
      '[SELFTEST] Zustelllage', '[SELFTEST] Unkritische Meldung',
      jsonb_build_object('selftest', 'notification-delivery-health'), 'medium'
    )
    RETURNING id INTO v_quiet;

    SELECT t.id INTO v_urgent_type
    FROM public.notification_types t
    WHERE t.tenant_id = p_tenant AND t.name = 'task_decision_deadline_reminder';

    IF v_urgent_type IS NULL THEN
      INSERT INTO public.notification_types (tenant_id, name, label, description, category, is_active)
      VALUES (p_tenant, 'task_decision_deadline_reminder', 'Frist-Erinnerung',
              '[SELFTEST] Zustelllage', 'decisions', true)
      RETURNING id INTO v_urgent_type;
    END IF;

    INSERT INTO public.user_notification_settings
      (user_id, notification_type_id, is_enabled, push_enabled)
    VALUES (v_actor, v_urgent_type, true, true)
    ON CONFLICT (user_id, notification_type_id) DO UPDATE
      SET is_enabled = true, push_enabled = true;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (
      p_tenant, v_actor, v_urgent_type,
      '[SELFTEST] Frist-Erinnerung', '[SELFTEST] Kritische Meldung ohne Bestätigung',
      jsonb_build_object('selftest', 'notification-delivery-health'), 'urgent'
    )
    RETURNING id INTO v_urgent;

    SELECT d.id INTO v_quiet_delivery
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_quiet
      AND d.channel = 'web_push'
      AND d.target_id = v_subscription;

    SELECT d.id INTO v_urgent_delivery
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_urgent
      AND d.channel = 'web_push'
      AND d.target_id = v_subscription;

    -- Zehn Minuten alt: Das Alter der ältesten offenen Zustellung ist damit
    -- eindeutig messbar, unabhängig von der Laufzeit des Tests.
    UPDATE public.notification_deliveries
    SET created_at = now() - interval '10 minutes'
    WHERE notification_id IN (v_quiet, v_urgent);

    SELECT to_jsonb(h) INTO v_health
    FROM public.notification_delivery_health h
    WHERE h.tenant_id = p_tenant;

    v_checks := jsonb_build_object(
      'health_row_visible', v_health IS NOT NULL,
      -- Der Mitgliedsfilter greift: genau der eigene Mandant, nie ein fremder.
      'only_own_tenant_rows', (SELECT count(*) FROM public.notification_delivery_health) = 1,
      'open_counted',
        coalesce((v_health->>'open_count')::integer, 0)
          >= coalesce((v_before->>'open_count')::integer, 0) + 2,
      'oldest_open_at_set', (v_health->>'oldest_open_at') IS NOT NULL,
      'oldest_open_age_seconds',
        coalesce((v_health->>'oldest_open_age_seconds')::integer, 0) >= 600,
      'urgent_unconfirmed_counted',
        coalesce((v_health->>'urgent_unconfirmed_count')::integer, 0)
          >= coalesce((v_before->>'urgent_unconfirmed_count')::integer, 0) + 1,
      'urgent_unconfirmed_since_backdated',
        coalesce((v_health->>'urgent_unconfirmed_since')::timestamptz <= now() - interval '9 minutes', false)
    );

    -- Beansprucht: die Zeile ist in Zustellung, gilt aber noch nicht als
    -- bestätigt und bleibt damit in der Warnkennzahl.
    PERFORM public.claim_notification_deliveries(10, v_urgent);

    SELECT to_jsonb(h) INTO v_claimed
    FROM public.notification_delivery_health h
    WHERE h.tenant_id = p_tenant;

    v_checks := v_checks || jsonb_build_object(
      'processing_counted', coalesce((v_claimed->>'processing_count')::integer, 0) >= 1,
      'urgent_unconfirmed_while_processing',
        (v_claimed->>'urgent_unconfirmed_count') = (v_health->>'urgent_unconfirmed_count')
    );

    -- Endgültiger Fehler: zählt als fehlgeschlagen und verlässt die offenen
    -- Zustellungen.
    PERFORM public.finish_notification_delivery(v_quiet_delivery, 'failed', 'HTTP 410');

    SELECT to_jsonb(h) INTO v_failed
    FROM public.notification_delivery_health h
    WHERE h.tenant_id = p_tenant;

    v_checks := v_checks || jsonb_build_object(
      'failed_counted',
        coalesce((v_failed->>'failed_count')::integer, 0)
          >= coalesce((v_before->>'failed_count')::integer, 0) + 1,
      'failed_row_leaves_open',
        coalesce((v_failed->>'open_count')::integer, 0)
          = coalesce((v_claimed->>'open_count')::integer, 0) - 1
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX061';
  EXCEPTION
    WHEN SQLSTATE 'ZX061' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM);
  END;

  v_ok := coalesce((v_checks->>'health_row_visible')::boolean, false)
      AND coalesce((v_checks->>'only_own_tenant_rows')::boolean, false)
      AND coalesce((v_checks->>'open_counted')::boolean, false)
      AND coalesce((v_checks->>'oldest_open_at_set')::boolean, false)
      AND coalesce((v_checks->>'oldest_open_age_seconds')::boolean, false)
      AND coalesce((v_checks->>'urgent_unconfirmed_counted')::boolean, false)
      AND coalesce((v_checks->>'urgent_unconfirmed_since_backdated')::boolean, false)
      AND coalesce((v_checks->>'processing_counted')::boolean, false)
      AND coalesce((v_checks->>'urgent_unconfirmed_while_processing')::boolean, false)
      AND coalesce((v_checks->>'failed_counted')::boolean, false)
      AND coalesce((v_checks->>'failed_row_leaves_open')::boolean, false);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'checks', v_checks,
    'message', CASE WHEN v_ok THEN NULL ELSE 'Mindestens eine Prüfung der Zustelllage ist fehlgeschlagen.' END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_health_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_health_selftest(uuid) TO authenticated;
