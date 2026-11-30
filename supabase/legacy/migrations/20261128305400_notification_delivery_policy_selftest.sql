-- Selbsttest der zentralen Zustellrichtlinie.
--
-- Geprüft wird, dass Ruhezeiten und die persönliche Push-Einstellung in jedem
-- Fachbereich gleich wirken und nur die begründeten kritischen Typen ausgenommen
-- sind:
--   * eine typgenaue Ruhezeit stellt eine Meldung zurück (keine Zustellzeile,
--     `push_deferred_until` gesetzt),
--   * eine nur an einem anderen Typ gespeicherte Ruhezeit wirkt auch für diesen
--     Fachbereich (personenweite Auflösung),
--   * eine kritische Meldung (Rückzug) geht trotz Ruhezeit sofort raus und wird
--     niemals zurückgestellt,
--   * abgeschaltetes Push verhindert die Zustellzeile in jedem Fachbereich,
--   * das Urteil vor dem Versuch stellt fremde Fachbereiche zurück und sendet
--     kritische Meldungen,
--   * der Nachhol-Lauf stellt nach dem Ende der Ruhezeit die Zustellzeilen ein.
--
-- Alle Testzeilen und Änderungen an Einstellungen werden am Ende zurückgerollt.

CREATE OR REPLACE FUNCTION public.notification_delivery_policy_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_type_name text;
  v_other_type uuid;
  v_other_name text;
  v_critical_type uuid;
  v_subscription uuid;
  v_quiet_start time;
  v_quiet_end time;
  v_quiet_until timestamptz;
  v_window_source text;
  v_first uuid;
  v_second uuid;
  v_critical uuid;
  v_muted uuid;
  v_critical_delivery uuid;
  v_muted_delivery uuid;
  v_verdict record;
  v_rows integer;
  v_until timestamptz;
  v_catchup integer;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean;
BEGIN
  IF v_actor IS NULL OR NOT public.is_tenant_member(p_tenant, v_actor) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  SELECT t.id, t.name INTO v_type, v_type_name
  FROM public.notification_types t
  WHERE t.tenant_id = p_tenant
    AND t.is_active
    AND t.name NOT LIKE 'task_decision_%'
  ORDER BY t.name
  LIMIT 1;

  IF v_type IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Kein aktiver Meldungstyp außerhalb der Entscheidungen im Büro – die fachübergreifende Richtlinie ist nicht prüfbar.'
    );
  END IF;

  SELECT t.id, t.name INTO v_other_type, v_other_name
  FROM public.notification_types t
  WHERE t.tenant_id = p_tenant
    AND t.is_active
    AND t.id <> v_type
  ORDER BY t.name
  LIMIT 1;

  IF v_other_type IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Im Büro ist nur ein Meldungstyp aktiv – die fachübergreifende Ruhezeit ist nicht prüfbar.'
    );
  END IF;

  BEGIN
    -- Kritischer Typ: vorhandenen nutzen oder in dieser Transaktion anlegen.
    SELECT t.id INTO v_critical_type
    FROM public.notification_types t
    WHERE t.tenant_id = p_tenant AND t.name = 'task_decision_withdrawn';

    IF v_critical_type IS NULL THEN
      INSERT INTO public.notification_types (tenant_id, name, label, description, category, is_active)
      VALUES (p_tenant, 'task_decision_withdrawn', 'Entscheidung zurückgezogen',
              '[SELFTEST] kritische Ausnahme der Zustellrichtlinie', 'decisions', true)
      RETURNING id INTO v_critical_type;
    END IF;

    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh_key, auth_key, is_active)
    VALUES (
      v_actor,
      'https://selftest.invalid/policy-' || v_actor::text || '-' || clock_timestamp()::text,
      'selftest-p256dh', 'selftest-auth', true
    )
    RETURNING id INTO v_subscription;

    -- Ausgangslage: keine Ruhezeit gespeichert, damit nur die geprüfte Zeile wirkt.
    UPDATE public.user_notification_settings s
    SET quiet_hours_start = NULL,
        quiet_hours_end = NULL
    FROM public.notification_types t
    WHERE t.id = s.notification_type_id
      AND s.user_id = v_actor
      AND t.tenant_id = p_tenant;

    v_quiet_start := ((now() AT TIME ZONE 'Europe/Berlin') - interval '1 hour')::time;
    v_quiet_end := ((now() AT TIME ZONE 'Europe/Berlin') + interval '2 hours')::time;

    -- ── A) Ruhezeit am eigenen Meldungstyp ────────────────────────────────
    INSERT INTO public.user_notification_settings
      (user_id, notification_type_id, is_enabled, push_enabled, quiet_hours_start, quiet_hours_end)
    VALUES (v_actor, v_type, true, true, v_quiet_start, v_quiet_end)
    ON CONFLICT (user_id, notification_type_id) DO UPDATE
      SET is_enabled = true,
          push_enabled = true,
          quiet_hours_start = excluded.quiet_hours_start,
          quiet_hours_end = excluded.quiet_hours_end;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (
      p_tenant, v_actor, v_type,
      '[SELFTEST] Ruhezeit', '[SELFTEST] Meldung während der Ruhezeit',
      jsonb_build_object('selftest', 'notification-delivery-policy'), 'medium'
    )
    RETURNING id INTO v_first;

    SELECT count(*) INTO v_rows
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_first;

    SELECT n.push_deferred_until INTO v_until
    FROM public.notifications n
    WHERE n.id = v_first;

    SELECT w.resolved_from INTO v_window_source
    FROM public.notification_quiet_hours_window(v_actor, p_tenant, v_type_name) w;

    v_checks := v_checks || jsonb_build_object(
      'type_window_defers', v_rows = 0 AND v_until IS NOT NULL,
      'type_window_source', v_window_source = 'type',
      'quiet_hours_active_inside', public.notification_quiet_hours_active(v_actor, p_tenant, v_type_name, now()),
      'quiet_hours_end_known', public.notification_quiet_hours_end_at(v_actor, p_tenant, v_type_name, now()) IS NOT NULL
    );

    v_quiet_until := public.notification_quiet_hours_end_at(v_actor, p_tenant, v_type_name, now());

    v_checks := v_checks || jsonb_build_object(
      'quiet_hours_clear_after_end',
        v_quiet_until IS NOT NULL
        AND NOT public.notification_quiet_hours_active(v_actor, p_tenant, v_type_name, v_quiet_until + interval '5 minutes')
    );

    -- ── B) Nur an einem anderen Typ gespeicherte Ruhezeit wirkt auch hier ─
    UPDATE public.user_notification_settings
    SET quiet_hours_start = NULL,
        quiet_hours_end = NULL
    WHERE user_id = v_actor
      AND notification_type_id = v_type;

    INSERT INTO public.user_notification_settings
      (user_id, notification_type_id, is_enabled, push_enabled, quiet_hours_start, quiet_hours_end)
    VALUES (v_actor, v_other_type, true, true, v_quiet_start, v_quiet_end)
    ON CONFLICT (user_id, notification_type_id) DO UPDATE
      SET is_enabled = true,
          push_enabled = true,
          quiet_hours_start = excluded.quiet_hours_start,
          quiet_hours_end = excluded.quiet_hours_end;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (
      p_tenant, v_actor, v_type,
      '[SELFTEST] Ruhezeit fachübergreifend', '[SELFTEST] Ruhezeit aus einem anderen Bereich',
      jsonb_build_object('selftest', 'notification-delivery-policy'), 'medium'
    )
    RETURNING id INTO v_second;

    SELECT count(*) INTO v_rows
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_second;

    SELECT n.push_deferred_until INTO v_until
    FROM public.notifications n
    WHERE n.id = v_second;

    SELECT w.resolved_from INTO v_window_source
    FROM public.notification_quiet_hours_window(v_actor, p_tenant, v_type_name) w;

    v_checks := v_checks || jsonb_build_object(
      'person_window_defers_other_domain', v_rows = 0 AND v_until IS NOT NULL,
      'person_window_source', v_window_source = 'person'
    );

    -- ── C) Kritische Meldung umgeht die Ruhezeit ──────────────────────────
    INSERT INTO public.user_notification_settings
      (user_id, notification_type_id, is_enabled, push_enabled, quiet_hours_start, quiet_hours_end)
    VALUES (v_actor, v_critical_type, true, true, v_quiet_start, v_quiet_end)
    ON CONFLICT (user_id, notification_type_id) DO UPDATE
      SET is_enabled = true,
          push_enabled = true,
          quiet_hours_start = excluded.quiet_hours_start,
          quiet_hours_end = excluded.quiet_hours_end;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (
      p_tenant, v_actor, v_critical_type,
      '[SELFTEST] Rückzug', '[SELFTEST] Kritische Meldung während der Ruhezeit',
      jsonb_build_object('selftest', 'notification-delivery-policy'), 'urgent'
    )
    RETURNING id INTO v_critical;

    SELECT count(*) INTO v_rows
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_critical
      AND d.channel = 'web_push'
      AND d.target_id = v_subscription;

    SELECT d.id INTO v_critical_delivery
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_critical
      AND d.channel = 'web_push'
      AND d.target_id = v_subscription;

    v_checks := v_checks || jsonb_build_object(
      'critical_bypasses_quiet_hours', v_rows = 1,
      'critical_not_deferred',
        coalesce((SELECT n.push_deferred_until IS NULL FROM public.notifications n WHERE n.id = v_critical), false),
      'critical_window_empty',
        NOT EXISTS (SELECT 1 FROM public.notification_quiet_hours_window(v_actor, p_tenant, 'task_decision_withdrawn') w)
    );

    -- ── D) Abgeschaltetes Push wirkt in jedem Fachbereich ─────────────────
    UPDATE public.user_notification_settings
    SET push_enabled = false,
        quiet_hours_start = NULL,
        quiet_hours_end = NULL
    WHERE user_id = v_actor
      AND notification_type_id = v_type;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES (
      p_tenant, v_actor, v_type,
      '[SELFTEST] Push aus', '[SELFTEST] Kein Push für diesen Typ',
      jsonb_build_object('selftest', 'notification-delivery-policy'), 'medium'
    )
    RETURNING id INTO v_muted;

    SELECT count(*) INTO v_rows
    FROM public.notification_deliveries d
    WHERE d.notification_id = v_muted;

    v_checks := v_checks || jsonb_build_object(
      'push_disabled_blocks_foreign_domain', v_rows = 0,
      'push_disabled_not_deferred',
        coalesce((SELECT n.push_deferred_until IS NULL FROM public.notifications n WHERE n.id = v_muted), false)
    );

    -- ── E) Urteil vor dem Versuch ─────────────────────────────────────────
    UPDATE public.user_notification_settings
    SET push_enabled = true,
        quiet_hours_start = v_quiet_start,
        quiet_hours_end = v_quiet_end
    WHERE user_id = v_actor
      AND notification_type_id = v_type;

    INSERT INTO public.notification_deliveries
      (notification_id, tenant_id, user_id, channel, target_id)
    VALUES (v_muted, p_tenant, v_actor, 'web_push', v_subscription)
    RETURNING id INTO v_muted_delivery;

    SELECT * INTO v_verdict
    FROM public.notification_delivery_verdict(v_muted_delivery, now());

    v_checks := v_checks || jsonb_build_object(
      'verdict_defers_foreign_domain', v_verdict.verdict = 'defer' AND v_verdict.defer_until IS NOT NULL
    );

    SELECT * INTO v_verdict
    FROM public.notification_delivery_verdict(v_critical_delivery, now());

    v_checks := v_checks || jsonb_build_object(
      'verdict_sends_critical', v_verdict.verdict = 'send'
    );

    -- ── F) Nachholen nach dem Ende der Ruhezeit ───────────────────────────
    v_catchup := public.dispatch_deferred_notification_pushes(v_quiet_until + interval '5 minutes', true);

    SELECT count(*) INTO v_rows
    FROM public.notification_deliveries d
    WHERE d.notification_id IN (v_first, v_second)
      AND d.channel = 'web_push'
      AND d.target_id = v_subscription;

    v_checks := v_checks || jsonb_build_object(
      'catchup_enqueues_foreign_domain', v_catchup >= 2 AND v_rows >= 2,
      'catchup_clears_deferral',
        coalesce((SELECT bool_and(n.push_deferred_until IS NULL AND n.push_catchup_sent_at IS NOT NULL)
                  FROM public.notifications n WHERE n.id IN (v_first, v_second)), false)
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX073';
  EXCEPTION
    WHEN SQLSTATE 'ZX073' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM);
  END;

  v_ok := coalesce((v_checks->>'type_window_defers')::boolean, false)
      AND coalesce((v_checks->>'type_window_source')::boolean, false)
      AND coalesce((v_checks->>'quiet_hours_active_inside')::boolean, false)
      AND coalesce((v_checks->>'quiet_hours_end_known')::boolean, false)
      AND coalesce((v_checks->>'quiet_hours_clear_after_end')::boolean, false)
      AND coalesce((v_checks->>'person_window_defers_other_domain')::boolean, false)
      AND coalesce((v_checks->>'person_window_source')::boolean, false)
      AND coalesce((v_checks->>'critical_bypasses_quiet_hours')::boolean, false)
      AND coalesce((v_checks->>'critical_not_deferred')::boolean, false)
      AND coalesce((v_checks->>'critical_window_empty')::boolean, false)
      AND coalesce((v_checks->>'push_disabled_blocks_foreign_domain')::boolean, false)
      AND coalesce((v_checks->>'push_disabled_not_deferred')::boolean, false)
      AND coalesce((v_checks->>'verdict_defers_foreign_domain')::boolean, false)
      AND coalesce((v_checks->>'verdict_sends_critical')::boolean, false)
      AND coalesce((v_checks->>'catchup_enqueues_foreign_domain')::boolean, false)
      AND coalesce((v_checks->>'catchup_clears_deferral')::boolean, false);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'checks', v_checks,
    'message', CASE WHEN v_ok THEN NULL ELSE 'Mindestens eine Prüfung der Zustellrichtlinie ist fehlgeschlagen.' END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_policy_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_policy_selftest(uuid) TO authenticated;

COMMENT ON FUNCTION public.notification_delivery_policy_selftest(uuid) IS
  'Prüft die zentrale Zustellrichtlinie: Ruhezeit je Typ und personenweit fachübergreifend, kritische Ausnahmen, abgeschaltetes Push, Urteil vor dem Versuch und Nachholen nach der Ruhezeit.';
