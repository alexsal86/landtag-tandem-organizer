-- lovable-cron-fallback-reviewed: User was told this five-minute email job adds 288 runs/day (2,016/day together with push); event-only processing would save idle work but could miss retries and abandoned-worker cleanup.
-- E-Mail-Versand von Entscheidungs-Meldungen bekommt Versuchskennung und Lease.
--
-- Die Outbox für Entscheidungs-E-Mails lief bisher ohne Versuchsschutz: Der
-- Claim setzte `processing`, aber
--   1. `finish_decision_notification_email_dispatch` gab `void` zurück und
--      aktualisierte die Zeile ohne Prüfung von `status` oder einer Kennung.
--      Ein verspäteter Worker konnte damit eine bereits verbuchte Zeile wieder
--      auf `pending` setzen (Doppelmail) und erfuhr nie, ob überhaupt etwas
--      verbucht wurde.
--   2. Ein abgestürzter Lauf hinterließ `status = 'processing'`; der Claim nahm
--      nur `pending`, also blieb die Zeile für immer liegen – keine Mail, kein
--      Fehlerbild, kein Retry.
--
-- Ab jetzt gilt dasselbe Muster wie in der Push-Outbox:
--   1. Jeder Claim würfelt `claim_token`. `finish_...` verbucht nur, wenn die
--      Zeile noch `processing` ist und die Kennung zum laufenden Versuch gehört;
--      Rückgabe ist `boolean` (`false` = nichts verbucht).
--   2. Jede Beendigung (gesendet, übersprungen, wiederholt, fehlgeschlagen, von
--      der Bereinigung abgeschlossen) leert die Kennung. Ein zweiter Abschluss
--      mit derselben Kennung ist wirkungslos.
--   3. Ein hängender Versuch mit Restbudget (`attempts < 3`) wird nach Ablauf
--      der Lease erneut beansprucht – mit neuer Kennung.
--   4. Ein hängender letzter Versuch (`attempts >= 3`) kann von keinem Claim
--      mehr übernommen werden. `fail_abandoned_decision_notification_email_dispatches`
--      beendet ihn endgültig als `failed`; der 5-Minuten-Lauf ruft die
--      Bereinigung vor dem Claim auf.
--   5. Ohne Kennung (`NULL`) bleibt der interne Aufruf möglich; verbucht wird
--      trotzdem nur eine Zeile in `processing`.

ALTER TABLE public.decision_notification_email_dispatches
  ADD COLUMN IF NOT EXISTS claim_token uuid;

COMMENT ON COLUMN public.decision_notification_email_dispatches.claim_token IS
  'Kennung des laufenden Versandversuchs. Eine Rückmeldung mit abweichender Kennung wird abgewiesen, damit ein abgestürzter älterer Worker keinen neueren Versuch überschreibt.';

-- ── Bereinigung: abgebrochenen letzten Versuch abschließen ────────────────

CREATE OR REPLACE FUNCTION public.fail_abandoned_decision_notification_email_dispatches(
  _lease interval DEFAULT interval '10 minutes'
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF _lease IS NULL OR _lease < interval '1 minute' THEN
    RAISE EXCEPTION 'Lease zu kurz: %', _lease USING ERRCODE = '22023';
  END IF;

  UPDATE public.decision_notification_email_dispatches d
  SET status = 'failed',
      processed_at = now(),
      claimed_at = NULL,
      claim_token = NULL,
      last_error = left(
        coalesce(nullif(d.last_error, '') || ' · ', '')
          || 'Worker hat den letzten Versuch nicht abgeschlossen',
        500
      )
  WHERE d.status = 'processing'
    AND d.attempts >= 3
    AND coalesce(d.claimed_at, d.created_at) < now() - _lease;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.fail_abandoned_decision_notification_email_dispatches(interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_abandoned_decision_notification_email_dispatches(interval) TO service_role;

COMMENT ON FUNCTION public.fail_abandoned_decision_notification_email_dispatches(interval) IS
  'Beendet hängende E-Mail-Zeilen (processing, attempts >= 3) nach Ablauf der Lease endgültig als failed. Ohne sie bliebe ein im letzten Versuch abgebrochener Worker-Eintrag dauerhaft in Zustellung.';

-- ── Beanspruchen: Kennung würfeln, hängende Versuche wiederaufnehmen ──────
-- Die Ergebnisspalten ändern sich (claim_token), die Argumente nicht – daher
-- Neuanlage statt CREATE OR REPLACE.

DROP FUNCTION IF EXISTS public.claim_decision_notification_email_dispatches(integer);

CREATE FUNCTION public.claim_decision_notification_email_dispatches(_limit integer DEFAULT 100)
RETURNS TABLE (
  dispatch_id uuid,
  notification_id uuid,
  notification_type_id uuid,
  tenant_id uuid,
  user_id uuid,
  type_name text,
  title text,
  message text,
  priority text,
  decision_id uuid,
  claim_token uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  RETURN QUERY
  WITH candidate AS (
    SELECT d.id
    FROM public.decision_notification_email_dispatches d
    WHERE d.attempts < 3
      AND (d.defer_until IS NULL OR d.defer_until <= now())
      AND d.created_at > now() - interval '7 days'
      AND (
        d.status = 'pending'
        -- Abgestürzter Lauf mit Restbudget: nach Ablauf der Lease übernehmen.
        OR (d.status = 'processing' AND d.claimed_at < now() - interval '10 minutes')
      )
    ORDER BY d.created_at
    LIMIT greatest(_limit, 1)
    FOR UPDATE OF d SKIP LOCKED
  ), claimed AS (
    UPDATE public.decision_notification_email_dispatches d
    SET status = 'processing',
        attempts = d.attempts + 1,
        claimed_at = now(),
        claim_token = gen_random_uuid()
    FROM candidate c
    WHERE d.id = c.id
    RETURNING d.*
  )
  SELECT c.id, c.notification_id, n.notification_type_id, c.tenant_id, c.user_id,
         nt.name, n.title, n.message, n.priority, c.decision_id, c.claim_token
  FROM claimed c
  JOIN public.notifications n ON n.id = c.notification_id
  JOIN public.notification_types nt ON nt.id = n.notification_type_id;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_decision_notification_email_dispatches(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_decision_notification_email_dispatches(integer) TO service_role;

-- ── Verbuchen: nur der laufende Versuch, mit Rückmeldung ──────────────────

DROP FUNCTION IF EXISTS public.finish_decision_notification_email_dispatch(uuid, text, text);

CREATE FUNCTION public.finish_decision_notification_email_dispatch(
  _dispatch_id uuid,
  _outcome text,
  _error text DEFAULT NULL,
  _claim_token uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row public.decision_notification_email_dispatches%ROWTYPE;
BEGIN
  IF _outcome NOT IN ('sent', 'skipped', 'retry') THEN
    RAISE EXCEPTION 'Ungültiges Ergebnis: %', _outcome USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row
  FROM public.decision_notification_email_dispatches d
  WHERE d.id = _dispatch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Nur die laufende Beanspruchung darf verbuchen.
  IF v_row.status <> 'processing' THEN
    RETURN false;
  END IF;

  IF _claim_token IS NOT NULL
     AND (
       v_row.claim_token IS NULL
       OR v_row.claim_token <> _claim_token
     )
  THEN
    RETURN false;
  END IF;

  UPDATE public.decision_notification_email_dispatches d
  SET status = CASE
        WHEN _outcome = 'sent' THEN 'sent'
        WHEN _outcome = 'skipped' THEN 'skipped'
        WHEN d.attempts >= 3 THEN 'failed'
        ELSE 'pending'
      END,
      last_error = left(_error, 500),
      processed_at = CASE
        WHEN _outcome = 'retry' AND d.attempts < 3 THEN NULL
        ELSE now()
      END,
      claimed_at = NULL,
      claim_token = NULL
  WHERE d.id = _dispatch_id;

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.finish_decision_notification_email_dispatch(uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_decision_notification_email_dispatch(uuid, text, text, uuid) TO service_role;

COMMENT ON FUNCTION public.finish_decision_notification_email_dispatch(uuid, text, text, uuid) IS
  'Verbucht das Ergebnis eines E-Mail-Versands. Nur eine Zeile in processing mit passender _claim_token wird geändert; Rückgabe false bedeutet „nichts verbucht“.';

-- ── 5-Minuten-Lauf: erst aufräumen, dann den Worker anstoßen ──────────────

CREATE OR REPLACE FUNCTION public.dispatch_decision_notification_email_dispatches(
  _lease interval DEFAULT interval '10 minutes',
  _limit integer DEFAULT 100
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_url text;
  v_key text;
BEGIN
  -- Die Bereinigung läuft auch dann, wenn kein Weckruf möglich ist.
  PERFORM public.fail_abandoned_decision_notification_email_dispatches(_lease);

  SELECT decrypted_secret INTO v_url
  FROM vault.decrypted_secrets WHERE name = 'supabase_url' LIMIT 1;
  IF v_url IS NULL THEN
    SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets WHERE name = 'project_url' LIMIT 1;
  END IF;
  SELECT decrypted_secret INTO v_key
  FROM vault.decrypted_secrets WHERE name = 'service_role_key' LIMIT 1;

  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE WARNING 'E-Mail-Versand der Entscheidungs-Meldungen nicht angestoßen: Vault-Konfiguration fehlt';
    RETURN false;
  END IF;

  PERFORM net.http_post(
    url := v_url || '/functions/v1/dispatch-decision-notification-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key
    ),
    body := jsonb_build_object('limit', greatest(_limit, 1))
  );

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.dispatch_decision_notification_email_dispatches(interval, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_decision_notification_email_dispatches(interval, integer) TO service_role;

COMMENT ON FUNCTION public.dispatch_decision_notification_email_dispatches(interval, integer) IS
  '5-Minuten-Lauf der Entscheidungs-E-Mails: schließt hängende letzte Versuche ab und stößt danach den Worker an.';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RAISE NOTICE 'pg_cron/pg_net fehlen – der 5-Minuten-Lauf der Entscheidungs-E-Mails bleibt eingerichtet, sobald sie vorhanden sind';
    RETURN;
  END IF;

  PERFORM cron.unschedule('dispatch-decision-notification-emails')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'dispatch-decision-notification-emails');

  PERFORM cron.schedule(
    'dispatch-decision-notification-emails',
    '*/5 * * * *',
    $job$SELECT public.dispatch_decision_notification_email_dispatches();$job$
  );
END $$;

-- Selbsttest der E-Mail-Versuchskennung und der Lease-Bereinigung.
--
-- Der Test stellt die Fälle nach, in denen der E-Mail-Versand bisher falsch
-- verbuchen konnte: doppeltes Verbuchen, abgelöste Kennung, abgestürzter Lauf
-- mit Restbudget und abgestürzter letzter Versuch. Geprüft wird, dass nur der
-- laufende Versuch einer Zeile in `processing` etwas ändert, dass ein hängender
-- Versuch mit Restbudget wiederaufgenommen und ein hängender letzter Versuch
-- von der Bereinigung endgültig abgeschlossen wird. Die Transaktion wird
-- zurückgerollt.

CREATE OR REPLACE FUNCTION public.decision_notification_email_claim_token_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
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
      v_dispatch_a, 'sent', NULL, gen_random_uuid()
    );

    v_checks := v_checks || jsonb_build_object(
      'wrong_token_rejected',
        v_written = false
        AND coalesce((SELECT d.status = 'processing' AND d.claim_token = v_token_a
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_a), false)
    );

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_a, 'sent', NULL, v_token_a);

    v_checks := v_checks || jsonb_build_object(
      'current_token_books',
        v_written
        AND coalesce((SELECT d.status = 'sent' AND d.claim_token IS NULL AND d.processed_at IS NOT NULL
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_a), false)
    );

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_a, 'sent', NULL, v_token_a);

    v_checks := v_checks || jsonb_build_object(
      'second_finish_rejected',
        v_written = false
        AND coalesce((SELECT d.status = 'sent'
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_a), false)
    );

    -- 3. B: „retry“ gibt die Zeile frei und verbraucht die Kennung.
    v_written := public.finish_decision_notification_email_dispatch(
      v_dispatch_b, 'retry', 'Resend 500', v_token_b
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

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_b, 'sent', NULL, v_token_b);

    v_checks := v_checks || jsonb_build_object(
      'stale_token_after_reclaim_rejected',
        v_token_b2 IS NOT NULL
        AND v_token_b2 IS DISTINCT FROM v_token_b
        AND v_written = false
        AND coalesce((SELECT d.status = 'processing' AND d.claim_token = v_token_b2
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_b), false)
    );

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_b, 'sent', NULL, v_token_b2);

    v_checks := v_checks || jsonb_build_object(
      'reclaimed_token_books',
        v_written
        AND coalesce((SELECT d.status = 'sent'
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_b), false)
    );

    -- 4. C: dritter (letzter) Versuch bricht ab – die Bereinigung schließt ihn ab.
    -- Zweiter Versuch: freigeben und erneut beanspruchen.
    PERFORM public.finish_decision_notification_email_dispatch(
      v_dispatch_c, 'retry', 'Resend 503', v_token_c
    );

    FOR r IN SELECT * FROM public.claim_decision_notification_email_dispatches(100) LOOP
      IF r.dispatch_id = v_dispatch_c THEN v_token_c2 := r.claim_token;
      END IF;
    END LOOP;

    -- Dritter Versuch: noch einmal freigeben und erneut beanspruchen.
    PERFORM public.finish_decision_notification_email_dispatch(
      v_dispatch_c, 'retry', 'Resend 503', v_token_c2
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

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_c, 'sent', NULL, v_token_c3);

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

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_d, 'sent', NULL, v_token_d);

    v_checks := v_checks || jsonb_build_object(
      'stale_processing_reclaimed',
        v_token_d2 IS NOT NULL
        AND v_token_d2 IS DISTINCT FROM v_token_d
        AND coalesce((SELECT d.status = 'processing' AND d.attempts = 2
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_dispatch_d), false)
        AND v_written = false
    );

    v_written := public.finish_decision_notification_email_dispatch(v_dispatch_d, 'sent', NULL, v_token_d2);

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
REVOKE ALL ON FUNCTION public.decision_notification_email_claim_token_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decision_notification_email_claim_token_selftest(uuid) TO authenticated;

DROP FUNCTION IF EXISTS private.decision_notification_email_claim_token_selftest(uuid);
ALTER FUNCTION public.decision_notification_email_claim_token_selftest(uuid) SET SCHEMA private;
CREATE FUNCTION public.decision_notification_email_claim_token_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$ SELECT private.decision_notification_email_claim_token_selftest(p_tenant); $$;
REVOKE ALL ON FUNCTION private.decision_notification_email_claim_token_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.decision_notification_email_claim_token_selftest(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.decision_notification_email_claim_token_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decision_notification_email_claim_token_selftest(uuid) TO authenticated, service_role;