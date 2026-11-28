-- Selbsttests an die Pflichtkennung beim Verbuchen angepasst.
--
-- Mit `20261128304800_notification_finish_token_required.sql` ist die
-- Versuchskennung der zweite Pflichtparameter der drei Verbuchungsfunktionen.
-- Die bestehenden Selbsttests riefen sie ohne Kennung auf – für sie war das ein
-- gültiger Aufruf, der die Zeile verbuchte. Sie holen die Kennung deshalb jetzt
-- aus der beanspruchten Zeile und geben sie mit. Inhaltlich prüfen sie
-- unverändert dasselbe; nur der Aufruf ist vollständig.
--
-- Neu angelegt werden: decision_notification_email_selftest,
-- notification_delivery_outbox_selftest,
-- notification_delivery_immediate_dispatch_selftest,
-- notification_delivery_health_selftest,
-- notification_delivery_cleanup_selftest,
-- notification_delivery_receipt_resolution_selftest.

CREATE OR REPLACE FUNCTION public.decision_notification_email_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim_token uuid;
  v_actor uuid := auth.uid();
  v_recipient uuid;
  v_decision uuid;
  v_creator_decision uuid;
  v_type_request uuid;
  v_type_digest uuid;
  v_type_mention uuid;
  v_type_completed uuid;
  v_local time;
  v_quiet_start time;
  v_quiet_end time;
  v_request_first uuid;
  v_request_second uuid;
  v_digest_notification uuid;
  v_mention_notification uuid;
  v_creator_result_notification uuid;
  v_quiet_notification uuid;
  v_quiet_defer timestamptz;
  v_immediate boolean := false;
  v_email_off boolean := false;
  v_digest_suppressed boolean := false;
  v_digest_email boolean := false;
  v_always boolean := false;
  v_off_suppressed boolean := false;
  v_creator_result boolean := false;
  v_quiet_deferred boolean := false;
  v_quiet_claimed boolean := false;
  v_claimed integer := 0;
  v_finished boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.is_tenant_member(p_tenant, v_actor) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  SELECT m.user_id INTO v_recipient
  FROM public.user_tenant_memberships m
  WHERE m.tenant_id = p_tenant AND m.user_id <> v_actor AND m.is_active
  ORDER BY m.user_id LIMIT 1;

  IF v_recipient IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – E-Mail-Kanal nicht prüfbar.');
  END IF;

  SELECT id INTO v_type_request FROM public.notification_types
  WHERE tenant_id = p_tenant AND name = 'task_decision_request' LIMIT 1;
  SELECT id INTO v_type_digest FROM public.notification_types
  WHERE tenant_id = p_tenant AND name = 'task_decision_digest' LIMIT 1;
  SELECT id INTO v_type_mention FROM public.notification_types
  WHERE tenant_id = p_tenant AND name = 'task_decision_mention' LIMIT 1;
  SELECT id INTO v_type_completed FROM public.notification_types
  WHERE tenant_id = p_tenant AND name = 'task_decision_completed' LIMIT 1;

  IF v_type_request IS NULL OR v_type_digest IS NULL OR v_type_mention IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Die Entscheidungs-Meldungstypen sind nicht vollständig angelegt.');
  END IF;

  BEGIN
    -- Ausgangslage: E-Mail für Anfragen, Erwähnungen und Digest aktiviert.
    INSERT INTO public.user_notification_settings AS s
      (user_id, notification_type_id, is_enabled, push_enabled, email_enabled,
       quiet_hours_start, quiet_hours_end)
    VALUES
      (v_recipient, v_type_request, true, false, true, NULL, NULL),
      (v_recipient, v_type_mention, true, false, true, NULL, NULL),
      (v_recipient, v_type_digest, true, false, true, NULL, NULL)
    ON CONFLICT (user_id, notification_type_id) DO UPDATE
      SET is_enabled = true,
          push_enabled = false,
          email_enabled = true,
          quiet_hours_start = NULL,
          quiet_hours_end = NULL;

    IF v_type_completed IS NOT NULL THEN
      INSERT INTO public.user_notification_settings AS s
        (user_id, notification_type_id, is_enabled, push_enabled, email_enabled,
         quiet_hours_start, quiet_hours_end)
      VALUES (v_recipient, v_type_completed, true, false, true, NULL, NULL)
      ON CONFLICT (user_id, notification_type_id) DO UPDATE
        SET is_enabled = true,
            push_enabled = false,
            email_enabled = true;
    END IF;

    INSERT INTO public.decision_notification_preferences AS p
      (user_id, tenant_id, delivery_mode, daily_digest_enabled, updated_at)
    VALUES (v_recipient, p_tenant, 'immediate', false, now())
    ON CONFLICT (user_id, tenant_id) DO UPDATE
      SET delivery_mode = 'immediate', daily_digest_enabled = false, updated_at = now();

    INSERT INTO public.task_decisions (title, description, created_by, tenant_id)
    VALUES ('[SELFTEST] E-Mail-Kanal', '[SELFTEST]', v_actor, p_tenant)
    RETURNING id INTO v_decision;

    -- 1. Sofort-Modus mit aktivierter E-Mail: Outbox-Zeile entsteht.
    INSERT INTO public.notifications (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (p_tenant, v_recipient, v_type_request, 'Neue Entscheidung',
            'Bitte antworte auf die Entscheidung.',
            jsonb_build_object('decision_id', v_decision, 'tenant_id', p_tenant), 'medium')
    RETURNING id INTO v_request_first;

    v_immediate := EXISTS (
      SELECT 1 FROM public.decision_notification_email_dispatches d
      WHERE d.notification_id = v_request_first AND d.status = 'pending'
        AND d.user_id = v_recipient AND d.tenant_id = p_tenant
    );

    -- 2. E-Mail abgeschaltet: keine Zeile.
    UPDATE public.user_notification_settings
    SET email_enabled = false
    WHERE user_id = v_recipient AND notification_type_id = v_type_request;

    INSERT INTO public.notifications (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (p_tenant, v_recipient, v_type_request, 'Neue Entscheidung',
            'Bitte antworte auf die Entscheidung.',
            jsonb_build_object('decision_id', v_decision, 'tenant_id', p_tenant), 'medium')
    RETURNING id INTO v_request_second;

    v_email_off := NOT EXISTS (
      SELECT 1 FROM public.decision_notification_email_dispatches d
      WHERE d.notification_id = v_request_second
    );

    -- 3. Gebündelter Modus: Einzelmeldung ohne Mail, Digest-Meldung mit Mail.
    UPDATE public.user_notification_settings
    SET email_enabled = true
    WHERE user_id = v_recipient AND notification_type_id = v_type_request;
    UPDATE public.decision_notification_preferences
    SET delivery_mode = 'digest', updated_at = now()
    WHERE user_id = v_recipient AND tenant_id = p_tenant;

    INSERT INTO public.notifications (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (p_tenant, v_recipient, v_type_request, 'Neue Entscheidung',
            'Bitte antworte auf die Entscheidung.',
            jsonb_build_object('decision_id', v_decision, 'tenant_id', p_tenant), 'medium')
    RETURNING id INTO v_request_second;

    v_digest_suppressed := NOT EXISTS (
      SELECT 1 FROM public.decision_notification_email_dispatches d
      WHERE d.notification_id = v_request_second
    );

    INSERT INTO public.notifications (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (p_tenant, v_recipient, v_type_digest, 'Neue Meldungen zu einer Entscheidung',
            '2 neue Meldungen zu einer Entscheidung.',
            jsonb_build_object('decision_id', v_decision, 'tenant_id', p_tenant, 'digest', true), 'medium')
    RETURNING id INTO v_digest_notification;

    v_digest_email := EXISTS (
      SELECT 1 FROM public.decision_notification_email_dispatches d
      WHERE d.notification_id = v_digest_notification AND d.status = 'pending'
    );

    -- 4. Ergebnis des Erstellers geht auch im Digest-Modus sofort per E-Mail.
    IF v_type_completed IS NOT NULL THEN
      INSERT INTO public.task_decisions (title, description, created_by, tenant_id)
      VALUES ('[SELFTEST] Eigenes Ergebnis', '[SELFTEST]', v_recipient, p_tenant)
      RETURNING id INTO v_creator_decision;

      INSERT INTO public.notifications (tenant_id, user_id, notification_type_id, title, message, data, priority)
      VALUES (p_tenant, v_recipient, v_type_completed, 'Ergebnis verfügbar',
              'Alle Antworten sind eingegangen.',
              jsonb_build_object('decision_id', v_creator_decision, 'tenant_id', p_tenant), 'medium')
      RETURNING id INTO v_creator_result_notification;

      v_creator_result := EXISTS (
        SELECT 1 FROM public.decision_notification_email_dispatches d
        WHERE d.notification_id = v_creator_result_notification
      );
    END IF;

    -- 5. Modus "aus": Anfrage ohne Mail, Erwähnung bleibt sofort.
    UPDATE public.decision_notification_preferences
    SET delivery_mode = 'off', updated_at = now()
    WHERE user_id = v_recipient AND tenant_id = p_tenant;

    INSERT INTO public.notifications (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (p_tenant, v_recipient, v_type_request, 'Neue Entscheidung',
            'Bitte antworte auf die Entscheidung.',
            jsonb_build_object('decision_id', v_decision, 'tenant_id', p_tenant), 'medium')
    RETURNING id INTO v_request_second;

    v_off_suppressed := NOT EXISTS (
      SELECT 1 FROM public.decision_notification_email_dispatches d
      WHERE d.notification_id = v_request_second
    );

    INSERT INTO public.notifications (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (p_tenant, v_recipient, v_type_mention, 'Du wurdest erwähnt',
            'Du wurdest in einer Entscheidung erwähnt.',
            jsonb_build_object('decision_id', v_decision, 'tenant_id', p_tenant), 'high')
    RETURNING id INTO v_mention_notification;

    v_always := EXISTS (
      SELECT 1 FROM public.decision_notification_email_dispatches d
      WHERE d.notification_id = v_mention_notification
    );

    -- 6. Ruhezeiten: Mail wird zurückgestellt und in diesem Lauf nicht übernommen.
    v_local := (now() AT TIME ZONE 'Europe/Berlin')::time;
    v_quiet_start := v_local - interval '1 hour';
    v_quiet_end := v_local + interval '1 hour';

    UPDATE public.user_notification_settings
    SET quiet_hours_start = v_quiet_start, quiet_hours_end = v_quiet_end
    WHERE user_id = v_recipient AND notification_type_id = v_type_mention;

    INSERT INTO public.notifications (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (p_tenant, v_recipient, v_type_mention, 'Du wurdest erwähnt',
            'Du wurdest in einer Entscheidung erwähnt (Ruhezeit).',
            jsonb_build_object('decision_id', v_decision, 'tenant_id', p_tenant), 'high')
    RETURNING id INTO v_quiet_notification;

    SELECT d.defer_until INTO v_quiet_defer
    FROM public.decision_notification_email_dispatches d
    WHERE d.notification_id = v_quiet_notification;

    v_quiet_deferred := v_quiet_defer IS NOT NULL AND v_quiet_defer > now();

    SELECT count(*) INTO v_claimed
    FROM public.claim_decision_notification_email_dispatches(100) c
    WHERE c.notification_id = v_request_first;

    SELECT EXISTS (
      SELECT 1 FROM public.decision_notification_email_dispatches d
      WHERE d.notification_id = v_quiet_notification AND d.status = 'processing'
    ) INTO v_quiet_claimed;

    SELECT d.claim_token INTO v_claim_token
    FROM public.decision_notification_email_dispatches d
    WHERE d.notification_id = v_request_first;

    PERFORM public.finish_decision_notification_email_dispatch(
      (SELECT d.id FROM public.decision_notification_email_dispatches d
       WHERE d.notification_id = v_request_first),
      v_claim_token,
      'sent',
      NULL
    );

    SELECT EXISTS (
      SELECT 1 FROM public.decision_notification_email_dispatches d
      WHERE d.notification_id = v_request_first AND d.status = 'sent' AND d.attempts = 1
    ) INTO v_finished;

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX054';
  EXCEPTION
    WHEN SQLSTATE 'ZX054' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM);
  END;

  RETURN jsonb_build_object(
    'ok', v_immediate
      AND v_email_off
      AND v_digest_suppressed
      AND v_digest_email
      AND (v_type_completed IS NULL OR v_creator_result)
      AND v_always
      AND v_off_suppressed
      AND v_quiet_deferred
      AND NOT v_quiet_claimed
      AND v_claimed = 1
      AND v_finished,
    'checks', jsonb_build_object(
      'immediate_mode_enqueues', v_immediate,
      'email_off_enqueues_nothing', v_email_off,
      'digest_mode_suppresses_single', v_digest_suppressed,
      'digest_notification_enqueues', v_digest_email,
      'creator_result_immediate', v_creator_result,
      'off_mode_suppresses_single', v_off_suppressed,
      'mention_always_enqueues', v_always,
      'quiet_hours_defer', v_quiet_deferred,
      'quiet_hours_not_claimed', NOT v_quiet_claimed,
      'claimed', v_claimed,
      'marked_sent', v_finished
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.decision_notification_email_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decision_notification_email_selftest(uuid) TO authenticated;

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
  v_claim_token uuid;
  v_receipt_token uuid;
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
    SELECT d.claim_token INTO v_claim_token
    FROM public.notification_deliveries d WHERE d.id = v_web;
    PERFORM public.finish_notification_delivery(v_web, v_claim_token, 'sent', NULL, '201');

    v_checks := v_checks || jsonb_build_object(
      'web_sent',
        coalesce((SELECT d.status = 'sent' AND d.sent_at IS NOT NULL
                  FROM public.notification_deliveries d WHERE d.id = v_web), false),
      'notification_pushed_after_confirm',
        coalesce((SELECT n.is_pushed AND n.push_sent_at IS NOT NULL
                  FROM public.notifications n WHERE n.id = v_first), false)
    );

    -- Mobile: Ticket angenommen, Receipt noch offen.
    SELECT d.claim_token INTO v_claim_token
    FROM public.notification_deliveries d WHERE d.id = v_mobile;
    PERFORM public.finish_notification_delivery(
      v_mobile, v_claim_token, 'sent', NULL, 'ok', 'selftest-ticket-' || v_mobile::text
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

    SELECT count(*), (array_agg(c.receipt_claim_token))[1] INTO v_receipts, v_receipt_token
    FROM public.claim_notification_delivery_receipts(10, v_mobile) c;

    PERFORM public.finish_notification_delivery_receipt(
      v_mobile, v_receipt_token, 'error', 'DeviceNotRegistered', true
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
    SELECT d.claim_token INTO v_claim_token
    FROM public.notification_deliveries d WHERE d.id = v_second_web;
    PERFORM public.finish_notification_delivery(v_second_web, v_claim_token, 'retry', 'HTTP 503');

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
      SELECT d.claim_token INTO v_claim_token
      FROM public.notification_deliveries d WHERE d.id = v_second_web;
      PERFORM public.finish_notification_delivery(v_second_web, v_claim_token, 'retry', 'HTTP 503');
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
  v_claim_token uuid;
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
    PERFORM public.claim_notification_deliveries(10, v_quiet);
    SELECT d.claim_token INTO v_claim_token
    FROM public.notification_deliveries d WHERE d.id = v_quiet_delivery;
    PERFORM public.finish_notification_delivery(v_quiet_delivery, v_claim_token, 'failed', 'HTTP 410');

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

-- Selbsttest der Bereinigung hängender Zustellungen.
--
-- Der Test stellt den Abbruch im fünften Versuch nach: fünf Beanspruchungen
-- ohne abschließende Verbuchung, danach die Bereinigung einmal mit junger und
-- einmal mit abgelaufener Lease. Geprüft wird, dass ein laufender Versuch
-- geschont, ein abgebrochener endgültig beendet und eine Zeile mit Restbudget
-- weiterhin wiederaufnehmbar bleibt. Die Transaktion wird zurückgerollt.

CREATE OR REPLACE FUNCTION public.notification_delivery_cleanup_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim_token uuid;
  v_actor uuid := auth.uid();
  v_type uuid;
  v_subscription uuid;
  v_retryable uuid;
  v_abandoned uuid;
  v_retryable_delivery uuid;
  v_abandoned_delivery uuid;
  v_attempt integer;
  v_status text;
  v_claimed integer;
  v_claimed_exhausted integer;
  v_cleaned integer;
  v_last_error text;
  v_claimed_at timestamptz;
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
      'skipped', 'Kein aktiver Nicht-Entscheidungs-Meldungstyp im Büro – Bereinigung nicht prüfbar.'
    );
  END IF;

  BEGIN
    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh_key, auth_key, is_active)
    VALUES (
      v_actor,
      'https://selftest.invalid/cleanup-' || v_actor::text || '-' || clock_timestamp()::text,
      'selftest-p256dh', 'selftest-auth', true
    )
    RETURNING id INTO v_subscription;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Bereinigung A',
       '[SELFTEST] Abgebrochener fünfter Versuch',
       jsonb_build_object('selftest', 'notification-delivery-cleanup'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] Bereinigung B',
       '[SELFTEST] Zeile mit Restbudget',
       jsonb_build_object('selftest', 'notification-delivery-cleanup'), 'medium');

    SELECT n.id INTO v_abandoned
    FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Bereinigung A';

    SELECT n.id INTO v_retryable
    FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Bereinigung B';

    SELECT d.id INTO v_abandoned_delivery
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_abandoned
      AND d.channel = 'web_push'
      AND d.target_id = v_subscription;

    SELECT d.id INTO v_retryable_delivery
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_retryable
      AND d.channel = 'web_push'
      AND d.target_id = v_subscription;

    -- A: vier verbuchte Fehlversuche, danach der fünfte ohne Verbuchung – der
    -- Worker ist nach dem Beanspruchen ausgestiegen.
    FOR v_attempt IN 1..4 LOOP
      UPDATE public.notification_deliveries
      SET next_attempt_at = now()
      WHERE id = v_abandoned_delivery;
      PERFORM public.claim_notification_deliveries(10, v_abandoned);
      SELECT d.claim_token INTO v_claim_token
      FROM public.notification_deliveries d WHERE d.id = v_abandoned_delivery;
      PERFORM public.finish_notification_delivery(v_abandoned_delivery, v_claim_token, 'retry', 'HTTP 503');
    END LOOP;

    UPDATE public.notification_deliveries
    SET next_attempt_at = now()
    WHERE id = v_abandoned_delivery;
    PERFORM public.claim_notification_deliveries(10, v_abandoned);

    -- B: ein Versuch, danach ebenfalls ohne Verbuchung, aber mit Restbudget.
    PERFORM public.claim_notification_deliveries(10, v_retryable);
    UPDATE public.notification_deliveries
    SET claimed_at = now() - interval '11 minutes'
    WHERE id IN (v_retryable_delivery);

    SELECT d.status, d.attempts INTO v_status, v_attempt
    FROM public.notification_deliveries d WHERE d.id = v_abandoned_delivery;

    -- Ausgangslage: der fünfte Versuch steht offen, das Budget ist erschöpft.
    v_checks := jsonb_build_object(
      'fifth_attempt_processing', v_status = 'processing' AND v_attempt = 5,
      'retryable_row_processing',
        coalesce((SELECT d.status = 'processing' AND d.attempts = 1
                  FROM public.notification_deliveries d WHERE d.id = v_retryable_delivery), false)
    );

    -- Junge Lease: ein noch laufender fünfter Versuch darf nicht abgeschrieben werden.
    v_cleaned := public.fail_abandoned_notification_deliveries();

    v_checks := v_checks || jsonb_build_object(
      'running_attempt_not_cleaned',
        coalesce((SELECT d.status = 'processing'
                  FROM public.notification_deliveries d WHERE d.id = v_abandoned_delivery), false)
    );

    -- Lease abgelaufen: die Zeile wird endgültig beendet.
    UPDATE public.notification_deliveries
    SET claimed_at = now() - interval '11 minutes'
    WHERE id = v_abandoned_delivery;

    v_cleaned := public.fail_abandoned_notification_deliveries();

    SELECT d.status, d.last_error, d.claimed_at INTO v_status, v_last_error, v_claimed_at
    FROM public.notification_deliveries d WHERE d.id = v_abandoned_delivery;

    v_checks := v_checks || jsonb_build_object(
      'abandoned_row_cleaned', v_cleaned >= 1,
      'abandoned_row_failed', v_status = 'failed',
      'abandon_reason_recorded', coalesce(v_last_error LIKE '%nicht abgeschlossen%', false),
      'claim_released', v_claimed_at IS NULL,
      'retryable_row_untouched',
        coalesce((SELECT d.status = 'processing'
                  FROM public.notification_deliveries d WHERE d.id = v_retryable_delivery), false)
    );

    -- Kein weiterer Versuch für die abgeschriebene Zeile …
    SELECT count(*) INTO v_claimed_exhausted
    FROM public.claim_notification_deliveries(10, v_abandoned);

    -- … aber die Zeile mit Restbudget wird weiterhin übernommen.
    SELECT count(*) INTO v_claimed
    FROM public.claim_notification_deliveries(10, v_retryable);

    v_checks := v_checks || jsonb_build_object(
      'exhausted_row_not_reclaimed', v_claimed_exhausted = 0,
      'retryable_row_reclaimed', v_claimed = 1,
      'retryable_attempt_counted',
        coalesce((SELECT d.attempts = 2 AND d.status = 'processing'
                  FROM public.notification_deliveries d WHERE d.id = v_retryable_delivery), false)
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX062';
  EXCEPTION
    WHEN SQLSTATE 'ZX062' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM);
  END;

  v_ok := coalesce((v_checks->>'fifth_attempt_processing')::boolean, false)
      AND coalesce((v_checks->>'retryable_row_processing')::boolean, false)
      AND coalesce((v_checks->>'running_attempt_not_cleaned')::boolean, false)
      AND coalesce((v_checks->>'abandoned_row_cleaned')::boolean, false)
      AND coalesce((v_checks->>'abandoned_row_failed')::boolean, false)
      AND coalesce((v_checks->>'abandon_reason_recorded')::boolean, false)
      AND coalesce((v_checks->>'claim_released')::boolean, false)
      AND coalesce((v_checks->>'retryable_row_untouched')::boolean, false)
      AND coalesce((v_checks->>'exhausted_row_not_reclaimed')::boolean, false)
      AND coalesce((v_checks->>'retryable_row_reclaimed')::boolean, false)
      AND coalesce((v_checks->>'retryable_attempt_counted')::boolean, false);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'checks', v_checks,
    'message', CASE WHEN v_ok THEN NULL ELSE 'Mindestens eine Prüfung der Bereinigung ist fehlgeschlagen.' END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_cleanup_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_cleanup_selftest(uuid) TO authenticated;

-- Selbsttest der Receipt-Frist.
--
-- Der Test stellt drei Mobile-Zustellungen nach: eine mit längst überfälligem
-- Receipt, eine frische und eine bereits bestätigte. Geprüft wird, dass nur die
-- überfällige als `unknown` abgeschlossen wird, danach nicht mehr abgefragt
-- wird und bestätigte Zeilen unberührt bleiben. Die Transaktion wird
-- zurückgerollt.

CREATE OR REPLACE FUNCTION public.notification_delivery_receipt_resolution_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_claim_token uuid;
  v_receipt_token uuid;
  v_actor uuid := auth.uid();
  v_type uuid;
  v_token uuid;
  v_stale_notification uuid;
  v_fresh_notification uuid;
  v_ok_notification uuid;
  v_stale uuid;
  v_fresh uuid;
  v_ok uuid;
  v_resolved integer;
  v_rejected boolean := false;
  v_claimed integer;
  v_claimed_stale integer;
  v_claimed_fresh integer;
  v_checks jsonb := '{}'::jsonb;
  v_ok_all boolean;
BEGIN
  IF v_actor IS NULL OR NOT public.is_tenant_member(p_tenant, v_actor) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  SELECT t.id INTO v_type
  FROM public.notification_types t
  WHERE t.tenant_id = p_tenant AND t.is_active AND t.name NOT LIKE 'task_decision_%'
  ORDER BY t.name
  LIMIT 1;

  IF v_type IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Kein aktiver Nicht-Entscheidungs-Meldungstyp im Büro – Receipt-Frist nicht prüfbar.'
    );
  END IF;

  BEGIN
    INSERT INTO public.mobile_push_tokens (user_id, token, platform, is_active)
    VALUES (v_actor, 'selftest-token-' || clock_timestamp()::text, 'ios', true)
    RETURNING id INTO v_token;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Receipt A', '[SELFTEST] Überfälliges Receipt',
       jsonb_build_object('selftest', 'notification-delivery-receipts'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] Receipt B', '[SELFTEST] Frisches Receipt',
       jsonb_build_object('selftest', 'notification-delivery-receipts'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] Receipt C', '[SELFTEST] Bestätigtes Receipt',
       jsonb_build_object('selftest', 'notification-delivery-receipts'), 'medium');

    SELECT n.id INTO v_stale_notification FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Receipt A';
    SELECT n.id INTO v_fresh_notification FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Receipt B';
    SELECT n.id INTO v_ok_notification FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Receipt C';

    SELECT d.id INTO v_stale FROM public.notification_deliveries d
    WHERE d.notification_id = v_stale_notification AND d.target_id = v_token;
    SELECT d.id INTO v_fresh FROM public.notification_deliveries d
    WHERE d.notification_id = v_fresh_notification AND d.target_id = v_token;
    SELECT d.id INTO v_ok FROM public.notification_deliveries d
    WHERE d.notification_id = v_ok_notification AND d.target_id = v_token;

    IF v_stale IS NULL OR v_fresh IS NULL OR v_ok IS NULL THEN
      RETURN jsonb_build_object(
        'ok', false,
        'message', 'Für den Testtoken entstanden keine Mobile-Zustellungen.'
      );
    END IF;

    -- Alle drei werden angenommen (Ticket) …
    PERFORM public.claim_notification_deliveries(10, v_stale_notification);
    SELECT d.claim_token INTO v_claim_token
    FROM public.notification_deliveries d WHERE d.id = v_stale;
    PERFORM public.finish_notification_delivery(v_stale, v_claim_token, 'sent', NULL, 'ok', 'ticket-stale');
    PERFORM public.claim_notification_deliveries(10, v_fresh_notification);
    SELECT d.claim_token INTO v_claim_token
    FROM public.notification_deliveries d WHERE d.id = v_fresh;
    PERFORM public.finish_notification_delivery(v_fresh, v_claim_token, 'sent', NULL, 'ok', 'ticket-fresh');
    PERFORM public.claim_notification_deliveries(10, v_ok_notification);
    SELECT d.claim_token INTO v_claim_token
    FROM public.notification_deliveries d WHERE d.id = v_ok;
    PERFORM public.finish_notification_delivery(v_ok, v_claim_token, 'sent', NULL, 'ok', 'ticket-ok');

    -- … danach erhält eine ihr Receipt, eine bleibt lange ohne, eine ist frisch.
    UPDATE public.notification_deliveries
    SET sent_at = now() - interval '2 minutes'
    WHERE id = v_ok;

    SELECT c.receipt_claim_token INTO v_receipt_token
    FROM public.claim_notification_delivery_receipts(10, v_ok) c;

    PERFORM public.finish_notification_delivery_receipt(v_ok, v_receipt_token, 'ok');

    UPDATE public.notification_deliveries
    SET sent_at = now() - interval '7 hours'
    WHERE id = v_stale;

    UPDATE public.notification_deliveries
    SET sent_at = now() - interval '2 minutes'
    WHERE id = v_fresh;

    -- Zu kurze Frist wird abgewiesen.
    BEGIN
      PERFORM public.resolve_stale_notification_delivery_receipts(interval '10 minutes');
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_rejected := true;
    END;

    v_checks := v_checks || jsonb_build_object('short_window_rejected', v_rejected);

    v_resolved := public.resolve_stale_notification_delivery_receipts();

    v_checks := v_checks || jsonb_build_object(
      'stale_receipt_resolved', v_resolved >= 1,
      'stale_receipt_unknown',
        coalesce((SELECT d.receipt_status = 'unknown' AND d.receipt_checked_at IS NOT NULL
                  FROM public.notification_deliveries d WHERE d.id = v_stale), false),
      'stale_delivery_stays_sent',
        coalesce((SELECT d.status = 'sent'
                  FROM public.notification_deliveries d WHERE d.id = v_stale), false),
      'fresh_receipt_untouched',
        coalesce((SELECT d.receipt_status = 'pending'
                  FROM public.notification_deliveries d WHERE d.id = v_fresh), false),
      'confirmed_receipt_untouched',
        coalesce((SELECT d.receipt_status = 'ok'
                  FROM public.notification_deliveries d WHERE d.id = v_ok), false)
    );

    -- Der Abruf nimmt die abgeschlossene Zeile nicht mehr mit, die frische schon.
    -- Beides in einem Lauf prüfen: Der Claim setzt receipt_checked_at, ein zweiter
    -- Lauf würde die frische Zeile deshalb ohnehin nicht mehr liefern.
    SELECT
      count(*) FILTER (WHERE r.delivery_id = v_stale),
      count(*) FILTER (WHERE r.delivery_id = v_fresh),
      count(*) FILTER (WHERE r.delivery_id = v_ok)
      INTO v_claimed_stale, v_claimed_fresh, v_claimed
    FROM public.claim_notification_delivery_receipts(100) r;

    v_checks := v_checks || jsonb_build_object(
      'resolved_receipt_not_reclaimed', v_claimed_stale = 0,
      'fresh_receipt_still_claimed', v_claimed_fresh = 1,
      'confirmed_receipt_not_reclaimed', v_claimed = 0
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX065';
  EXCEPTION
    WHEN SQLSTATE 'ZX065' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT NOT EXISTS (
    SELECT 1 FROM jsonb_each(v_checks) WHERE value <> 'true'::jsonb
  ) INTO v_ok_all;

  RETURN jsonb_build_object(
    'ok', coalesce(v_ok_all, false),
    'checks', v_checks,
    'message', CASE
      WHEN coalesce(v_ok_all, false) THEN NULL
      ELSE 'Mindestens eine Prüfung der Receipt-Frist ist fehlgeschlagen.'
    END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_receipt_resolution_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_receipt_resolution_selftest(uuid) TO authenticated;
