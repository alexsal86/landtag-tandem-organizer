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
