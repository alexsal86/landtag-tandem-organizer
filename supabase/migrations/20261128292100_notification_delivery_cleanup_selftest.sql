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
      PERFORM public.finish_notification_delivery(v_abandoned_delivery, 'retry', 'HTTP 503');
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
