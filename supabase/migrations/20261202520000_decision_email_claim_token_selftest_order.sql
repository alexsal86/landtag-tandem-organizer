-- Selbsttest der E-Mail-Versuchskennung ruft das Verbuchen in der richtigen
-- Reihenfolge auf.
--
-- Befund aus dem Selbsttest (Szenario notification-inbox, Schritt
-- "Entscheidungs-E-Mail: verspäteter Versand wird abgewiesen"):
--   function public.finish_decision_notification_email_dispatch(uuid, unknown,
--   unknown, uuid) does not exist
--
-- Ursache: `finish_decision_notification_email_dispatch` hat seit der
-- Kennungspflicht die Signatur (_dispatch_id, _claim_token, _outcome, _error).
-- Der Selbsttest in `private.decision_notification_email_claim_token_selftest`
-- übergibt die Werte noch in der alten Reihenfolge (_dispatch_id, _outcome,
-- _error, _claim_token). Damit passt kein Kandidat: 'sent' lässt sich nicht als
-- uuid lesen, die Kennung nicht als text. Der Block fängt den Fehler mit
-- WHEN OTHERS und meldet ihn als fehlgeschlagene Prüfung.
--
-- Diese Migration stellt dieselbe Prüfung mit getauschten Argumenten wieder
-- her. Die geprüften Fälle bleiben unverändert: falsche Kennung wird
-- abgewiesen, die laufende verbucht einmalig, ein Wiederholen gibt die Zeile
-- frei und verbraucht die Kennung, ein abgelöster oder abgebrochener Versuch
-- verbucht nichts, eine zu kurze Lease wird abgewiesen. Öffentliche Hülle,
-- Rechte und Kommentar bleiben, wie sie sind.

create or replace function private.decision_notification_email_claim_token_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_notification_a uuid;
  v_notification_b uuid;
  v_notification_c uuid;
  v_notification_d uuid;
  v_dispatch_a uuid;
  v_dispatch_b uuid;
  v_dispatch_c uuid;
  v_dispatch_d uuid;
  v_token_a uuid;
  v_token_b uuid;
  v_token_b2 uuid;
  v_token_c uuid;
  v_token_c2 uuid;
  v_token_c3 uuid;
  v_token_d uuid;
  v_token_d2 uuid;
  v_written boolean;
  v_rows integer;
  v_lease_guard boolean := false;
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
      'skipped', 'Kein Entscheidungs-Meldungstyp im Büro – E-Mail-Versuchskennung nicht prüfbar.'
    );
  END IF;

  BEGIN
    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] EToken A', '[SELFTEST] Doppeltes Verbuchen',
       jsonb_build_object('selftest', 'decision-notification-email-claim-token'), 'medium')
    RETURNING id INTO v_notification_a;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] EToken B', '[SELFTEST] Abgelöste Kennung',
       jsonb_build_object('selftest', 'decision-notification-email-claim-token'), 'medium')
    RETURNING id INTO v_notification_b;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] EToken C', '[SELFTEST] Abgebrochener letzter Versuch',
       jsonb_build_object('selftest', 'decision-notification-email-claim-token'), 'medium')
    RETURNING id INTO v_notification_c;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] EToken D', '[SELFTEST] Hängender Versuch mit Restbudget',
       jsonb_build_object('selftest', 'decision-notification-email-claim-token'), 'medium')
    RETURNING id INTO v_notification_d;

    INSERT INTO public.decision_notification_email_dispatches
      (notification_id, tenant_id, user_id, defer_until)
    VALUES
      (v_notification_a, p_tenant, v_actor, NULL),
      (v_notification_b, p_tenant, v_actor, NULL),
      (v_notification_c, p_tenant, v_actor, NULL),
      (v_notification_d, p_tenant, v_actor, NULL)
    ON CONFLICT (notification_id) DO NOTHING;

    -- Ausgangslage unabhängig davon, ob der Trigger bereits Zeilen angelegt hat.
    UPDATE public.decision_notification_email_dispatches d
    SET status = 'pending',
        attempts = 0,
        defer_until = NULL,
        last_error = NULL,
        claimed_at = NULL,
        claim_token = NULL,
        processed_at = NULL
    WHERE d.notification_id IN (v_notification_a, v_notification_b, v_notification_c, v_notification_d);

    -- IDs einzeln lesen: RETURNING ... INTO mit mehreren Zeilen ist ein Fehler.
    SELECT d.id INTO v_dispatch_a FROM public.decision_notification_email_dispatches d WHERE d.notification_id = v_notification_a;
    SELECT d.id INTO v_dispatch_b FROM public.decision_notification_email_dispatches d WHERE d.notification_id = v_notification_b;
    SELECT d.id INTO v_dispatch_c FROM public.decision_notification_email_dispatches d WHERE d.notification_id = v_notification_c;
    SELECT d.id INTO v_dispatch_d FROM public.decision_notification_email_dispatches d WHERE d.notification_id = v_notification_d;

    -- 1. Claim vergibt je Zeile eine Kennung.
    FOR r IN SELECT * FROM public.claim_decision_notification_email_dispatches(100) LOOP
      IF r.dispatch_id = v_dispatch_a THEN v_token_a := r.claim_token;
      ELSIF r.dispatch_id = v_dispatch_b THEN v_token_b := r.claim_token;
      ELSIF r.dispatch_id = v_dispatch_c THEN v_token_c := r.claim_token;
      ELSIF r.dispatch_id = v_dispatch_d THEN v_token_d := r.claim_token;
      END IF;
    END LOOP;

    v_checks := v_checks || jsonb_build_object(
      'claim_sets_token',
        v_token_a IS NOT NULL
        AND coalesce((SELECT d.status = 'processing' AND d.attempts = 1 AND d.claim_token = v_token_a
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_a), false)
    );

    -- 2. A: falsche Kennung wird abgewiesen, die richtige verbucht einmalig.
    v_written := public.finish_decision_notification_email_dispatch(
      v_dispatch_a, gen_random_uuid(), 'sent', NULL
    );

    v_checks := v_checks || jsonb_build_object(
      'wrong_token_rejected',
        v_written = false
        AND coalesce((SELECT d.status = 'processing' AND d.claim_token = v_token_a
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_a), false)
    );

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_a, v_token_a, 'sent', NULL);

    v_checks := v_checks || jsonb_build_object(
      'current_token_books',
        v_written
        AND coalesce((SELECT d.status = 'sent' AND d.claim_token IS NULL AND d.processed_at IS NOT NULL
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_a), false)
    );

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_a, v_token_a, 'sent', NULL);

    v_checks := v_checks || jsonb_build_object(
      'second_finish_rejected',
        v_written = false
        AND coalesce((SELECT d.status = 'sent'
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_a), false)
    );

    -- 3. B: „retry“ gibt die Zeile frei und verbraucht die Kennung.
    v_written := public.finish_decision_notification_email_dispatch(
      v_dispatch_b, v_token_b, 'retry', 'Resend 500'
    );

    v_checks := v_checks || jsonb_build_object(
      'retry_returns_to_pending',
        v_written
        AND coalesce((SELECT d.status = 'pending' AND d.claim_token IS NULL AND d.processed_at IS NULL
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_b), false)
    );

    FOR r IN SELECT * FROM public.claim_decision_notification_email_dispatches(100) LOOP
      IF r.dispatch_id = v_dispatch_b THEN v_token_b2 := r.claim_token;
      ELSIF r.dispatch_id = v_dispatch_c THEN v_token_c2 := r.claim_token;
      END IF;
    END LOOP;

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_b, v_token_b, 'sent', NULL);

    v_checks := v_checks || jsonb_build_object(
      'stale_token_after_reclaim_rejected',
        v_token_b2 IS NOT NULL
        AND v_token_b2 IS DISTINCT FROM v_token_b
        AND v_written = false
        AND coalesce((SELECT d.status = 'processing' AND d.claim_token = v_token_b2
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_b), false)
    );

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_b, v_token_b2, 'sent', NULL);

    v_checks := v_checks || jsonb_build_object(
      'reclaimed_token_books',
        v_written
        AND coalesce((SELECT d.status = 'sent'
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_b), false)
    );

    -- 4. C: dritter (letzter) Versuch bricht ab – die Bereinigung schließt ihn ab.
    -- Zweiter Versuch: freigeben und erneut beanspruchen.
    PERFORM public.finish_decision_notification_email_dispatch(
      v_dispatch_c, v_token_c, 'retry', 'Resend 503'
    );

    FOR r IN SELECT * FROM public.claim_decision_notification_email_dispatches(100) LOOP
      IF r.dispatch_id = v_dispatch_c THEN v_token_c2 := r.claim_token;
      END IF;
    END LOOP;

    -- Dritter Versuch: noch einmal freigeben und erneut beanspruchen.
    PERFORM public.finish_decision_notification_email_dispatch(
      v_dispatch_c, v_token_c2, 'retry', 'Resend 503'
    );

    FOR r IN SELECT * FROM public.claim_decision_notification_email_dispatches(100) LOOP
      IF r.dispatch_id = v_dispatch_c THEN v_token_c3 := r.claim_token;
      END IF;
    END LOOP;

    v_rows := public.fail_abandoned_decision_notification_email_dispatches();

    v_checks := v_checks || jsonb_build_object(
      'fresh_lease_is_respected',
        v_token_c3 IS NOT NULL
        AND coalesce((SELECT d.status = 'processing' AND d.attempts = 3 AND d.claim_token = v_token_c3
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_c), false)
    );

    UPDATE public.decision_notification_email_dispatches
    SET claimed_at = now() - interval '20 minutes'
    WHERE id = v_dispatch_c;

    v_rows := public.fail_abandoned_decision_notification_email_dispatches();

    v_checks := v_checks || jsonb_build_object(
      'abandoned_last_attempt_failed',
        v_rows >= 1
        AND coalesce((SELECT d.status = 'failed'
                        AND d.processed_at IS NOT NULL
                        AND d.claim_token IS NULL
                        AND d.last_error LIKE '%nicht abgeschlossen%'
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_c), false)
    );

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_c, v_token_c3, 'sent', NULL);

    v_checks := v_checks || jsonb_build_object(
      'finish_after_cleanup_rejected',
        v_written = false
        AND coalesce((SELECT d.status = 'failed'
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_c), false)
    );

    -- 5. D: hängender Versuch mit Restbudget wird erneut beansprucht.
    UPDATE public.decision_notification_email_dispatches
    SET claimed_at = now() - interval '20 minutes'
    WHERE id = v_dispatch_d;

    FOR r IN SELECT * FROM public.claim_decision_notification_email_dispatches(100) LOOP
      IF r.dispatch_id = v_dispatch_d THEN v_token_d2 := r.claim_token;
      END IF;
    END LOOP;

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_d, v_token_d, 'sent', NULL);

    v_checks := v_checks || jsonb_build_object(
      'stale_processing_reclaimed',
        v_token_d2 IS NOT NULL
        AND v_token_d2 IS DISTINCT FROM v_token_d
        AND coalesce((SELECT d.status = 'processing' AND d.attempts = 2
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_d), false)
        AND v_written = false
    );

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_d, v_token_d2, 'sent', NULL);

    v_checks := v_checks || jsonb_build_object(
      'reclaimed_attempt_books',
        v_written
        AND coalesce((SELECT d.status = 'sent'
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_d), false)
    );

    -- 6. Eine zu kurze Lease wird abgewiesen.
    BEGIN
      PERFORM public.fail_abandoned_decision_notification_email_dispatches(interval '30 seconds');
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_lease_guard := true;
    END;

    v_checks := v_checks || jsonb_build_object('short_lease_rejected', v_lease_guard);

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX067';
  EXCEPTION
    WHEN SQLSTATE 'ZX067' THEN NULL;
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
      ELSE 'Mindestens eine Prüfung der E-Mail-Versuchskennung ist fehlgeschlagen.'
    END
  );
END;
$$;

alter function private.decision_notification_email_claim_token_selftest(uuid) owner to postgres;
revoke all on function private.decision_notification_email_claim_token_selftest(uuid) from public, anon, authenticated;
