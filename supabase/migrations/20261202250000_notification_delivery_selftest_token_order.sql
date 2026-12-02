-- Zustell-Selbsttests rufen finish_notification_delivery in der aktuellen Reihenfolge auf.
--
-- Befund aus dem Selbsttest (Szenario notification-inbox, Schritt
-- "Zustell-Outbox: verspätete Rückmeldung wird abgewiesen"):
--   function public.finish_notification_delivery(uuid, unknown, unknown,
--   unknown, unknown, uuid) does not exist
--
-- Ursache: Mit 20261128235638_legacy wurde die Versuchskennung zum zweiten
-- Pflichtparameter von finish_notification_delivery. Zwei Selbsttestfunktionen
-- aus dem Bestand rufen die Funktion weiterhin in der alten Reihenfolge auf
-- (Kennung zuletzt bzw. ohne Kennung), sodass die Auflösung fehlschlägt und der
-- ganze Schritt mit einem Datenbankfehler endet.
--
-- Diese Migration setzt beide Funktionen unverändert fort und stellt nur die
-- Aufrufe um:
--   * notification_delivery_claim_token_selftest: Kennung als zweiter Parameter.
--   * notification_delivery_receipt_token_selftest: Der Claim liefert die
--     Kennung, die der Abschluss als zweiten Parameter braucht; vorher wurde
--     der Claim ohne Kennung aufgerufen.

CREATE OR REPLACE FUNCTION "private"."notification_delivery_claim_token_selftest"("p_tenant" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_subscription uuid;
  v_notification uuid;
  v_delivery uuid;
  v_retry_notification uuid;
  v_retry_delivery uuid;
  v_abandoned_notification uuid;
  v_abandoned_delivery uuid;
  v_skip_notification uuid;
  v_skip_delivery uuid;
  v_first uuid;
  v_second uuid;
  v_written boolean;
  v_attempt integer;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean;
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
      'skipped', 'Kein aktiver Nicht-Entscheidungs-Meldungstyp im Büro – Versuchskennung nicht prüfbar.'
    );
  END IF;

  BEGIN
    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh_key, auth_key, is_active)
    VALUES (
      v_actor,
      'https://selftest.invalid/token-' || v_actor::text || '-' || clock_timestamp()::text,
      'selftest-p256dh', 'selftest-auth', true
    )
    RETURNING id INTO v_subscription;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Kennung A', '[SELFTEST] Doppelter Versuch',
       jsonb_build_object('selftest', 'notification-delivery-claim-token'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] Kennung B', '[SELFTEST] Wiederholung',
       jsonb_build_object('selftest', 'notification-delivery-claim-token'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] Kennung C', '[SELFTEST] Abgebrochener letzter Versuch',
       jsonb_build_object('selftest', 'notification-delivery-claim-token'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] Kennung D', '[SELFTEST] Übersprungene Zustellung',
       jsonb_build_object('selftest', 'notification-delivery-claim-token'), 'medium');

    SELECT n.id INTO v_notification FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Kennung A';
    SELECT n.id INTO v_retry_notification FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Kennung B';
    SELECT n.id INTO v_abandoned_notification FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Kennung C';
    SELECT n.id INTO v_skip_notification FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Kennung D';

    SELECT d.id INTO v_delivery FROM public.notification_deliveries d
    WHERE d.notification_id = v_notification AND d.target_id = v_subscription;
    SELECT d.id INTO v_retry_delivery FROM public.notification_deliveries d
    WHERE d.notification_id = v_retry_notification AND d.target_id = v_subscription;
    SELECT d.id INTO v_abandoned_delivery FROM public.notification_deliveries d
    WHERE d.notification_id = v_abandoned_notification AND d.target_id = v_subscription;
    SELECT d.id INTO v_skip_delivery FROM public.notification_deliveries d
    WHERE d.notification_id = v_skip_notification AND d.target_id = v_subscription;

    -- Erster Lauf: Claim liefert eine Kennung.
    SELECT c.claim_token INTO v_first
    FROM public.claim_notification_deliveries(10, v_notification) c;

    v_checks := v_checks || jsonb_build_object('claim_returns_token', v_first IS NOT NULL);

    -- Der Worker stürzt nach der Annahme ab: Lease abgelaufen, zweiter Lauf.
    UPDATE public.notification_deliveries
    SET claimed_at = now() - interval '11 minutes'
    WHERE id = v_delivery;

    SELECT c.claim_token INTO v_second
    FROM public.claim_notification_deliveries(10, v_notification) c;

    v_checks := v_checks || jsonb_build_object(
      'token_rotated', v_second IS NOT NULL AND v_second IS DISTINCT FROM v_first
    );

    -- Verspätete Rückmeldung des ersten Laufs: wird abgewiesen.
    v_written := public.finish_notification_delivery(v_delivery, v_first, 'sent', NULL, '201', NULL);

    v_checks := v_checks || jsonb_build_object(
      'late_result_rejected', v_written = false,
      'late_result_changed_nothing',
        coalesce((SELECT d.status = 'processing' AND d.claim_token = v_second
                  FROM public.notification_deliveries d WHERE d.id = v_delivery), false)
    );

    -- Der laufende Versuch verbucht normal …
    v_written := public.finish_notification_delivery(v_delivery, v_second, 'sent', NULL, '201', NULL);

    v_checks := v_checks || jsonb_build_object(
      'current_result_applied',
        v_written
        AND coalesce((SELECT d.status = 'sent'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery), false)
    );

    -- … und verbraucht dabei seine Kennung: ein zweiter Abschluss ist wirkungslos.
    v_written := public.finish_notification_delivery(v_delivery, v_second, 'retry', 'HTTP 503', NULL, NULL);

    v_checks := v_checks || jsonb_build_object(
      'token_consumed',
        v_written = false
        AND coalesce((SELECT d.status = 'sent'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery), false)
    );

    -- Wiederholung gibt die Kennung frei.
    SELECT c.claim_token INTO v_first
    FROM public.claim_notification_deliveries(10, v_retry_notification) c;

    v_written := public.finish_notification_delivery(v_retry_delivery, v_first, 'retry', 'HTTP 503', NULL, NULL);

    v_checks := v_checks || jsonb_build_object(
      'retry_releases_token',
        v_written
        AND coalesce((SELECT d.status = 'pending' AND d.claim_token IS NULL
                      FROM public.notification_deliveries d WHERE d.id = v_retry_delivery), false)
    );

    -- Abgebrochener fünfter Versuch: die Bereinigung beendet ihn und leert die Kennung.
    FOR v_attempt IN 1..5 LOOP
      UPDATE public.notification_deliveries
      SET next_attempt_at = now(), claimed_at = now() - interval '11 minutes'
      WHERE id = v_abandoned_delivery;
      PERFORM public.claim_notification_deliveries(10, v_abandoned_notification);
    END LOOP;

    UPDATE public.notification_deliveries
    SET claimed_at = now() - interval '11 minutes'
    WHERE id = v_abandoned_delivery;

    PERFORM public.fail_abandoned_notification_deliveries();

    v_checks := v_checks || jsonb_build_object(
      'abandoned_token_cleared',
        coalesce((SELECT d.status = 'failed' AND d.claim_token IS NULL
                  FROM public.notification_deliveries d WHERE d.id = v_abandoned_delivery), false)
    );

    -- Übersprungene Zustellung (Meldung inzwischen gelesen): Kennung wird geleert.
    PERFORM public.claim_notification_deliveries(10, v_skip_notification);

    UPDATE public.notification_deliveries
    SET claimed_at = now() - interval '11 minutes'
    WHERE id = v_skip_delivery;

    UPDATE public.notifications SET is_read = true WHERE id = v_skip_notification;

    PERFORM public.settle_notification_deliveries();

    v_checks := v_checks || jsonb_build_object(
      'skip_clears_token',
        coalesce((SELECT d.status = 'skipped' AND d.claim_token IS NULL
                  FROM public.notification_deliveries d WHERE d.id = v_skip_delivery), false)
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX064';
  EXCEPTION
    WHEN SQLSTATE 'ZX064' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT NOT EXISTS (
    SELECT 1 FROM jsonb_each(v_checks) WHERE value <> 'true'::jsonb
  ) INTO v_ok;

  RETURN jsonb_build_object(
    'ok', coalesce(v_ok, false),
    'checks', v_checks,
    'message', CASE
      WHEN coalesce(v_ok, false) THEN NULL
      ELSE 'Mindestens eine Prüfung der Versuchskennung ist fehlgeschlagen.'
    END
  );
END;
$$;

CREATE OR REPLACE FUNCTION "private"."notification_delivery_receipt_token_selftest"("p_tenant" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_token uuid;
  v_notification uuid;
  v_delivery uuid;
  v_notification_b uuid;
  v_delivery_b uuid;
  v_notification_c uuid;
  v_delivery_c uuid;
  v_notification_d uuid;
  v_delivery_d uuid;
  v_notification_e uuid;
  v_delivery_e uuid;
  v_first uuid;
  v_second uuid;
  v_written boolean;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean;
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
      'skipped', 'Kein aktiver Nicht-Entscheidungs-Meldungstyp im Büro – Receipt-Kennung nicht prüfbar.'
    );
  END IF;

  BEGIN
    INSERT INTO public.mobile_push_tokens (user_id, token, platform, is_active)
    VALUES (v_actor, 'selftest-receipt-' || clock_timestamp()::text, 'ios', true)
    RETURNING id INTO v_token;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] RToken A', '[SELFTEST] Doppeltes Receipt',
       jsonb_build_object('selftest', 'notification-delivery-receipt-token'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] RToken B', '[SELFTEST] Abgelöster Abruf',
       jsonb_build_object('selftest', 'notification-delivery-receipt-token'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] RToken C', '[SELFTEST] Spätes ok nach Frist',
       jsonb_build_object('selftest', 'notification-delivery-receipt-token'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] RToken D', '[SELFTEST] Später error nach ok',
       jsonb_build_object('selftest', 'notification-delivery-receipt-token'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] RToken E', '[SELFTEST] Noch kein Receipt',
       jsonb_build_object('selftest', 'notification-delivery-receipt-token'), 'medium');

    SELECT n.id INTO v_notification FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] RToken A';
    SELECT n.id INTO v_notification_b FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] RToken B';
    SELECT n.id INTO v_notification_c FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] RToken C';
    SELECT n.id INTO v_notification_d FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] RToken D';
    SELECT n.id INTO v_notification_e FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] RToken E';

    SELECT d.id INTO v_delivery FROM public.notification_deliveries d
    WHERE d.notification_id = v_notification AND d.target_id = v_token;
    SELECT d.id INTO v_delivery_b FROM public.notification_deliveries d
    WHERE d.notification_id = v_notification_b AND d.target_id = v_token;
    SELECT d.id INTO v_delivery_c FROM public.notification_deliveries d
    WHERE d.notification_id = v_notification_c AND d.target_id = v_token;
    SELECT d.id INTO v_delivery_d FROM public.notification_deliveries d
    WHERE d.notification_id = v_notification_d AND d.target_id = v_token;
    SELECT d.id INTO v_delivery_e FROM public.notification_deliveries d
    WHERE d.notification_id = v_notification_e AND d.target_id = v_token;

    IF v_delivery IS NULL OR v_delivery_b IS NULL OR v_delivery_c IS NULL
       OR v_delivery_d IS NULL OR v_delivery_e IS NULL THEN
      RETURN jsonb_build_object(
        'ok', false,
        'message', 'Für den Testtoken entstanden nicht alle Mobile-Zustellungen.'
      );
    END IF;

    -- Alle fünf werden angenommen (Ticket) und sind damit receipt-offen.
    SELECT c.claim_token INTO v_first FROM public.claim_notification_deliveries(10, v_notification) c;
    PERFORM public.finish_notification_delivery(v_delivery, v_first, 'sent', NULL, 'ok', 'ticket-a');
    SELECT c.claim_token INTO v_first FROM public.claim_notification_deliveries(10, v_notification_b) c;
    PERFORM public.finish_notification_delivery(v_delivery_b, v_first, 'sent', NULL, 'ok', 'ticket-b');
    SELECT c.claim_token INTO v_first FROM public.claim_notification_deliveries(10, v_notification_c) c;
    PERFORM public.finish_notification_delivery(v_delivery_c, v_first, 'sent', NULL, 'ok', 'ticket-c');
    SELECT c.claim_token INTO v_first FROM public.claim_notification_deliveries(10, v_notification_d) c;
    PERFORM public.finish_notification_delivery(v_delivery_d, v_first, 'sent', NULL, 'ok', 'ticket-d');
    SELECT c.claim_token INTO v_first FROM public.claim_notification_deliveries(10, v_notification_e) c;
    PERFORM public.finish_notification_delivery(v_delivery_e, v_first, 'sent', NULL, 'ok', 'ticket-e');

    -- Der Abruf wartet eine Minute nach dem Versand; hier wird das Ticket
    -- rückdatiert, damit der Test nicht warten muss.
    UPDATE public.notification_deliveries
    SET sent_at = now() - interval '2 minutes'
    WHERE target_id = v_token
      AND status = 'sent';

    -- A: ein Abruf, ein Ergebnis – und ein zweiter Abschluss ändert nichts.
    SELECT c.receipt_claim_token INTO v_first
    FROM public.claim_notification_delivery_receipts(10, v_delivery) c;

    v_checks := v_checks || jsonb_build_object('claim_returns_receipt_token', v_first IS NOT NULL);

    v_written := public.finish_notification_delivery_receipt(v_delivery, 'ok', NULL, false, v_first);

    v_checks := v_checks || jsonb_build_object(
      'receipt_token_applies',
        v_written
        AND coalesce((SELECT d.receipt_status = 'ok'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery), false)
    );

    v_written := public.finish_notification_delivery_receipt(v_delivery, 'error', 'HTTP 500', false, v_first);

    v_checks := v_checks || jsonb_build_object(
      'receipt_token_consumed',
        v_written = false
        AND coalesce((SELECT d.receipt_status = 'ok'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery), false)
    );

    -- B: der Abruf wird abgelöst; nur die neue Kennung verbucht.
    SELECT c.receipt_claim_token INTO v_first
    FROM public.claim_notification_delivery_receipts(10, v_delivery_b) c;

    UPDATE public.notification_deliveries
    SET receipt_checked_at = now() - interval '10 minutes'
    WHERE id = v_delivery_b;

    SELECT c.receipt_claim_token INTO v_second
    FROM public.claim_notification_delivery_receipts(10, v_delivery_b) c;

    v_checks := v_checks || jsonb_build_object(
      'receipt_token_rotated', v_second IS NOT NULL AND v_second IS DISTINCT FROM v_first
    );

    v_written := public.finish_notification_delivery_receipt(v_delivery_b, 'ok', NULL, false, v_first);

    v_checks := v_checks || jsonb_build_object(
      'stale_receipt_token_rejected',
        v_written = false
        AND coalesce((SELECT d.receipt_status = 'pending' AND d.receipt_claim_token = v_second
                      FROM public.notification_deliveries d WHERE d.id = v_delivery_b), false)
    );

    v_written := public.finish_notification_delivery_receipt(v_delivery_b, 'ok', NULL, false, v_second);

    v_checks := v_checks || jsonb_build_object(
      'current_receipt_token_applies',
        v_written
        AND coalesce((SELECT d.receipt_status = 'ok'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery_b), false)
    );

    -- C: verspätetes ok nach der Frist darf „unknown“ nicht zurücksetzen.
    SELECT c.receipt_claim_token INTO v_first
    FROM public.claim_notification_delivery_receipts(10, v_delivery_c) c;

    UPDATE public.notification_deliveries
    SET sent_at = now() - interval '7 hours'
    WHERE id = v_delivery_c;

    PERFORM public.resolve_stale_notification_delivery_receipts();

    v_written := public.finish_notification_delivery_receipt(v_delivery_c, 'ok', NULL, false, v_first);

    v_checks := v_checks || jsonb_build_object(
      'late_ok_after_unknown_rejected',
        v_written = false
        AND coalesce((SELECT d.receipt_status = 'unknown' AND d.status = 'sent'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery_c), false),
      'unknown_clears_receipt_token',
        coalesce((SELECT d.receipt_claim_token IS NULL
                  FROM public.notification_deliveries d WHERE d.id = v_delivery_c), false)
    );

    -- D: ein später error darf ein bestätigtes Receipt nicht kippen und das
    -- Gerät nicht deaktivieren.
    SELECT c.receipt_claim_token INTO v_first
    FROM public.claim_notification_delivery_receipts(10, v_delivery_d) c;

    PERFORM public.finish_notification_delivery_receipt(v_delivery_d, 'ok', NULL, false, v_first);

    v_written := public.finish_notification_delivery_receipt(
      v_delivery_d, 'error', 'DeviceNotRegistered', true, v_first
    );

    v_checks := v_checks || jsonb_build_object(
      'late_error_after_ok_rejected',
        v_written = false
        AND coalesce((SELECT d.receipt_status = 'ok' AND d.status = 'sent'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery_d), false),
      'rejected_result_keeps_device',
        coalesce((SELECT mt.is_active FROM public.mobile_push_tokens mt WHERE mt.id = v_token), false)
    );

    -- E: „noch kein Receipt“ gilt als verbucht und gibt die Kennung frei.
    SELECT c.receipt_claim_token INTO v_first
    FROM public.claim_notification_delivery_receipts(10, v_delivery_e) c;

    v_written := public.finish_notification_delivery_receipt(v_delivery_e, 'pending', NULL, false, v_first);

    v_checks := v_checks || jsonb_build_object(
      'pending_answer_clears_token',
        v_written
        AND coalesce((SELECT d.receipt_status = 'pending' AND d.receipt_claim_token IS NULL
                      FROM public.notification_deliveries d WHERE d.id = v_delivery_e), false)
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX066';
  EXCEPTION
    WHEN SQLSTATE 'ZX066' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT NOT EXISTS (
    SELECT 1 FROM jsonb_each(v_checks) WHERE value <> 'true'::jsonb
  ) INTO v_ok;

  RETURN jsonb_build_object(
    'ok', coalesce(v_ok, false),
    'checks', v_checks,
    'message', CASE
      WHEN coalesce(v_ok, false) THEN NULL
      ELSE 'Mindestens eine Prüfung der Receipt-Kennung ist fehlgeschlagen.'
    END
  );
END;
$$;
