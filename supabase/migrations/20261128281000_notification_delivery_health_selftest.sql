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
