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
