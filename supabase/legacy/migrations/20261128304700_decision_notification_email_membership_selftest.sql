-- Selbsttest der Mitgliedschaftsprüfung beim E-Mail-Versand.
--
-- Der Test stellt den Fall nach, der bisher offen war: Eine E-Mail-Zeile ist
-- eingeplant, die Person verlässt danach das Büro. Geprüft wird, dass die
-- Bereinigung die Zeile als `skipped` mit derselben Begründung wie bei Push
-- abschließt, dass zurückgestellte Zeilen ebenso enden, dass abgeschlossene
-- Zeilen und ein gerade laufender Versuch unberührt bleiben, dass ein Claim die
-- Zeile nicht mehr ausliefert und dass eine wiederhergestellte Mitgliedschaft
-- neue Zeilen wie gewohnt offen lässt. Die Transaktion wird zurückgerollt.

CREATE OR REPLACE FUNCTION public.decision_notification_email_membership_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_notification_open uuid;
  v_notification_deferred uuid;
  v_notification_done uuid;
  v_notification_running uuid;
  v_notification_restored uuid;
  v_notification_claim uuid;
  v_open uuid;
  v_deferred uuid;
  v_done uuid;
  v_running uuid;
  v_restored uuid;
  v_claim uuid;
  v_claimed integer := 0;
  v_claim_returned boolean := false;
  v_checked integer;
  v_skipped integer;
  v_result jsonb;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean;
  r record;
BEGIN
  IF v_actor IS NULL OR NOT public.is_tenant_member(p_tenant, v_actor) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  SELECT t.id INTO v_type
  FROM public.notification_types t
  WHERE t.tenant_id = p_tenant
    AND t.is_active
    AND t.name LIKE 'task_decision_%'
  ORDER BY (t.name = 'task_decision_request') DESC, t.name
  LIMIT 1;

  IF v_type IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Kein Entscheidungs-Meldungstyp im Büro – Mitgliedschaftsprüfung der E-Mail nicht prüfbar.'
    );
  END IF;

  BEGIN
    -- E-Mail für diesen Typ abschalten, damit der Enqueue-Trigger keine
    -- zusätzlichen Zeilen erzeugt.
    INSERT INTO public.user_notification_settings AS s
      (user_id, notification_type_id, is_enabled, push_enabled, email_enabled)
    VALUES (v_actor, v_type, false, false, false)
    ON CONFLICT (user_id, notification_type_id) DO UPDATE
      SET is_enabled = false,
          push_enabled = false,
          email_enabled = false;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Mitglied A', '[SELFTEST] Offen',
       jsonb_build_object('selftest', 'decision-notification-email-membership'), 'medium')
    RETURNING id INTO v_notification_open;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Mitglied B', '[SELFTEST] Zurückgestellt',
       jsonb_build_object('selftest', 'decision-notification-email-membership'), 'medium')
    RETURNING id INTO v_notification_deferred;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Mitglied C', '[SELFTEST] Abgeschlossen',
       jsonb_build_object('selftest', 'decision-notification-email-membership'), 'medium')
    RETURNING id INTO v_notification_done;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Mitglied D', '[SELFTEST] Laufender Versuch',
       jsonb_build_object('selftest', 'decision-notification-email-membership'), 'medium')
    RETURNING id INTO v_notification_running;

    INSERT INTO public.decision_notification_email_dispatches
      (notification_id, tenant_id, user_id, status, attempts, created_at, defer_until, processed_at)
    VALUES
      (v_notification_open, p_tenant, v_actor, 'pending', 0, now() - interval '1 hour', NULL, NULL),
      (v_notification_deferred, p_tenant, v_actor, 'pending', 1, now() - interval '1 hour',
       now() + interval '1 hour', NULL),
      (v_notification_done, p_tenant, v_actor, 'sent', 1, now() - interval '1 hour', NULL,
       now() - interval '30 minutes'),
      (v_notification_running, p_tenant, v_actor, 'processing', 1, now() - interval '1 hour',
       NULL, NULL)
    ON CONFLICT (notification_id) DO NOTHING;

    SELECT d.id INTO v_open FROM public.decision_notification_email_dispatches d
    WHERE d.notification_id = v_notification_open;
    SELECT d.id INTO v_deferred FROM public.decision_notification_email_dispatches d
    WHERE d.notification_id = v_notification_deferred;
    SELECT d.id INTO v_done FROM public.decision_notification_email_dispatches d
    WHERE d.notification_id = v_notification_done;
    SELECT d.id INTO v_running FROM public.decision_notification_email_dispatches d
    WHERE d.notification_id = v_notification_running;

    -- Der laufende Versuch ist gerade erst beansprucht: Lease läuft noch.
    UPDATE public.decision_notification_email_dispatches d
    SET claimed_at = now() - interval '1 minute',
        claim_token = gen_random_uuid()
    WHERE d.id = v_running;

    -- Ausgangslage: mit Mitgliedschaft bleibt alles offen.
    v_result := public.settle_decision_notification_email_dispatches();

    v_checks := v_checks || jsonb_build_object(
      'authorized_stays_open',
        coalesce((SELECT d.status = 'pending' AND d.processed_at IS NULL
                  FROM public.decision_notification_email_dispatches d WHERE d.id = v_open), false)
    );

    -- Austritt aus dem Büro.
    UPDATE public.user_tenant_memberships
    SET is_active = false
    WHERE tenant_id = p_tenant AND user_id = v_actor;

    v_result := public.settle_decision_notification_email_dispatches();
    v_checked := coalesce((v_result->>'checked')::integer, 0);
    v_skipped := coalesce((v_result->>'skipped')::integer, 0);

    v_checks := v_checks || jsonb_build_object(
      'membership_revoked_skips',
        v_skipped >= 2
        AND coalesce((SELECT d.status = 'skipped'
                        AND d.processed_at IS NOT NULL
                        AND d.claimed_at IS NULL
                        AND d.claim_token IS NULL
                        AND d.last_error LIKE '%Büromitglied%'
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_open), false)
    );

    -- Auch eine zurückgestellte Zeile endet: Die Ruhezeit ist kein Aufschub
    -- für jemanden, der nicht mehr im Büro ist.
    v_checks := v_checks || jsonb_build_object(
      'deferred_row_skipped',
        coalesce((SELECT d.status = 'skipped' AND d.last_error LIKE '%Büromitglied%'
                  FROM public.decision_notification_email_dispatches d WHERE d.id = v_deferred), false)
    );

    -- Abgeschlossenes bleibt abgeschlossen.
    v_checks := v_checks || jsonb_build_object(
      'finished_row_untouched',
        coalesce((SELECT d.status = 'sent' AND d.last_error IS NULL
                  FROM public.decision_notification_email_dispatches d WHERE d.id = v_done), false)
    );

    -- Ein gerade laufender Versuch wird nicht weggenommen.
    v_checks := v_checks || jsonb_build_object(
      'running_attempt_untouched',
        coalesce((SELECT d.status = 'processing' AND d.claim_token IS NOT NULL
                  FROM public.decision_notification_email_dispatches d WHERE d.id = v_running), false)
    );

    -- Mitgliedschaft wieder da: neue Zeilen bleiben offen.
    UPDATE public.user_tenant_memberships
    SET is_active = true
    WHERE tenant_id = p_tenant AND user_id = v_actor;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Mitglied E', '[SELFTEST] Wieder Mitglied',
       jsonb_build_object('selftest', 'decision-notification-email-membership'), 'medium')
    RETURNING id INTO v_notification_restored;

    INSERT INTO public.decision_notification_email_dispatches
      (notification_id, tenant_id, user_id, status, attempts, created_at)
    VALUES (v_notification_restored, p_tenant, v_actor, 'pending', 0, now() - interval '5 minutes')
    ON CONFLICT (notification_id) DO NOTHING;

    SELECT d.id INTO v_restored FROM public.decision_notification_email_dispatches d
    WHERE d.notification_id = v_notification_restored;

    v_result := public.settle_decision_notification_email_dispatches();

    v_checks := v_checks || jsonb_build_object(
      'membership_restored_stays_open',
        coalesce((SELECT d.status = 'pending' AND d.processed_at IS NULL
                  FROM public.decision_notification_email_dispatches d WHERE d.id = v_restored), false)
    );

    -- Der Claim selbst prüft ebenfalls: eingeplante Zeile, danach Austritt.
    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Mitglied F', '[SELFTEST] Beim Claim ausgetreten',
       jsonb_build_object('selftest', 'decision-notification-email-membership'), 'medium')
    RETURNING id INTO v_notification_claim;

    INSERT INTO public.decision_notification_email_dispatches
      (notification_id, tenant_id, user_id, status, attempts, created_at)
    VALUES (v_notification_claim, p_tenant, v_actor, 'pending', 0, now() - interval '5 minutes')
    ON CONFLICT (notification_id) DO NOTHING;

    SELECT d.id INTO v_claim FROM public.decision_notification_email_dispatches d
    WHERE d.notification_id = v_notification_claim;

    UPDATE public.user_tenant_memberships
    SET is_active = false
    WHERE tenant_id = p_tenant AND user_id = v_actor;

    FOR r IN SELECT * FROM public.claim_decision_notification_email_dispatches(100) LOOP
      IF r.dispatch_id = v_claim THEN
        v_claim_returned := true;
        v_claimed := v_claimed + 1;
      END IF;
    END LOOP;

    UPDATE public.user_tenant_memberships
    SET is_active = true
    WHERE tenant_id = p_tenant AND user_id = v_actor;

    v_checks := v_checks || jsonb_build_object(
      'claim_skips_revoked',
        v_claim_returned = false
        AND v_claimed = 0
        AND coalesce((SELECT d.status = 'skipped' AND d.last_error LIKE '%Büromitglied%'
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_claim), false)
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX070';
  EXCEPTION
    WHEN SQLSTATE 'ZX070' THEN NULL;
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
      ELSE 'Mindestens eine Prüfung der E-Mail-Mitgliedschaft ist fehlgeschlagen.'
    END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.decision_notification_email_membership_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decision_notification_email_membership_selftest(uuid) TO authenticated;
