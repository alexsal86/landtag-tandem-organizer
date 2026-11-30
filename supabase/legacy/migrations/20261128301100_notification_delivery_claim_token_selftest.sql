-- Selbsttest der Versuchskennung.
--
-- Der Test stellt den Fall nach, den der atomare Claim nicht abdeckt: Ein
-- Worker nimmt denselben Push zweimal in Angriff (Absturz nach der Annahme),
-- und die verspätete Rückmeldung des ersten Laufs trifft nach dem zweiten ein.
-- Geprüft wird, dass sie abgewiesen wird, dass nur die Kennung des laufenden
-- Versuchs verbucht und dass jede Beendigung die Kennung verbraucht.
-- Die Transaktion wird zurückgerollt.

CREATE OR REPLACE FUNCTION public.notification_delivery_claim_token_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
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
    v_written := public.finish_notification_delivery(v_delivery, 'sent', NULL, '201', NULL, v_first);

    v_checks := v_checks || jsonb_build_object(
      'late_result_rejected', v_written = false,
      'late_result_changed_nothing',
        coalesce((SELECT d.status = 'processing' AND d.claim_token = v_second
                  FROM public.notification_deliveries d WHERE d.id = v_delivery), false)
    );

    -- Der laufende Versuch verbucht normal …
    v_written := public.finish_notification_delivery(v_delivery, 'sent', NULL, '201', NULL, v_second);

    v_checks := v_checks || jsonb_build_object(
      'current_result_applied',
        v_written
        AND coalesce((SELECT d.status = 'sent'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery), false)
    );

    -- … und verbraucht dabei seine Kennung: ein zweiter Abschluss ist wirkungslos.
    v_written := public.finish_notification_delivery(v_delivery, 'retry', 'HTTP 503', NULL, NULL, v_second);

    v_checks := v_checks || jsonb_build_object(
      'token_consumed',
        v_written = false
        AND coalesce((SELECT d.status = 'sent'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery), false)
    );

    -- Wiederholung gibt die Kennung frei.
    SELECT c.claim_token INTO v_first
    FROM public.claim_notification_deliveries(10, v_retry_notification) c;

    v_written := public.finish_notification_delivery(v_retry_delivery, 'retry', 'HTTP 503', NULL, NULL, v_first);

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
REVOKE ALL ON FUNCTION public.notification_delivery_claim_token_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_claim_token_selftest(uuid) TO authenticated;
