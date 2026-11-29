-- Zu alte E-Mail-Zeilen bekommen einen Abschluss statt still zu verfallen.
--
-- Der Claim filterte Zeilen mit `created_at > now() - interval '7 days'`
-- stillschweigend weg. Diese Zeilen blieben für immer `pending`: kein Versand,
-- kein Fehlerbild, kein Abschluss – eine Meldung, die nie zugestellt wurde und
-- das auch nie zugibt.
--
-- Ab jetzt gilt dasselbe Muster wie bei Push (`skip_stale_notification_deliveries`
-- setzt alte Zeilen auf `skipped`):
--   1. `skip_stale_decision_notification_email_dispatches(_max_age)` schließt
--      offene Zeilen (`pending`, `processing`) endgültig als `skipped` ab, sobald
--      sie älter als die Frist sind (Standard: sieben Tage). Die Begründung steht
--      in `last_error`, `processed_at` ist gesetzt, Kennung und Lease sind leer.
--   2. Der Claim ruft die Bereinigung selbst auf, bevor er Kandidaten auswählt.
--      Damit ist die Frist Teil des Claims und nicht mehr nur ein Filter: Was zu
--      alt ist, wird abgeschlossen und nicht mehr angefasst – auch bei direkten
--      Aufrufen ohne den 5-Minuten-Lauf.
--   3. Der Claim filtert nicht mehr nach Alter. Ein alter Datensatz kann damit
--      nicht versehentlich spät versendet werden; er ist vorher `skipped`.
--   4. Der 5-Minuten-Lauf ruft die Bereinigung ebenfalls auf – vor dem
--      Abschluss hängender letzter Versuche und vor dem Weckruf.
--   5. Eine Frist unter einem Tag wird mit `22023` abgewiesen, damit niemand
--      versehentlich frische Zeilen abschreibt.

CREATE OR REPLACE FUNCTION public.skip_stale_decision_notification_email_dispatches(
  _max_age interval DEFAULT interval '7 days'
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_count integer;
  v_days integer;
BEGIN
  IF _max_age IS NULL OR _max_age < interval '1 day' THEN
    RAISE EXCEPTION 'Frist zu kurz: %', _max_age USING ERRCODE = '22023';
  END IF;

  -- Begründung in Tagen, damit der Text deutsch bleibt (interval::text wäre „7 days“).
  v_days := greatest(extract(day from _max_age)::integer, 1);

  UPDATE public.decision_notification_email_dispatches d
  SET status = 'skipped',
      processed_at = now(),
      claimed_at = NULL,
      claim_token = NULL,
      last_error = left(
        coalesce(nullif(d.last_error, '') || ' · ', '')
          || 'Nicht mehr versendet: älter als ' || v_days || ' Tage',
        500
      )
  WHERE d.status IN ('pending', 'processing')
    AND d.created_at < now() - _max_age;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.skip_stale_decision_notification_email_dispatches(interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.skip_stale_decision_notification_email_dispatches(interval) TO service_role;

COMMENT ON FUNCTION public.skip_stale_decision_notification_email_dispatches(interval) IS
  'Schließt offene E-Mail-Zeilen, die älter als die Frist sind, endgültig als skipped ab und nennt den Grund. Ohne sie blieben sie dauerhaft pending, ohne je versendet zu werden.';

-- ── Claim: erst abschließen, dann beanspruchen; kein Altersfilter mehr ────

CREATE OR REPLACE FUNCTION public.claim_decision_notification_email_dispatches(_limit integer DEFAULT 100)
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
  -- Zu alte Zeilen abschließen, damit sie nicht als Kandidaten auftauchen und
  -- nicht dauerhaft offen bleiben.
  PERFORM public.skip_stale_decision_notification_email_dispatches();

  RETURN QUERY
  WITH candidate AS (
    SELECT d.id
    FROM public.decision_notification_email_dispatches d
    WHERE d.attempts < 3
      AND (d.defer_until IS NULL OR d.defer_until <= now())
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

-- ── 5-Minuten-Lauf: Frist, hängende letzte Versuche, dann Weckruf ─────────

DROP FUNCTION IF EXISTS public.dispatch_decision_notification_email_dispatches(interval, integer);

CREATE FUNCTION public.dispatch_decision_notification_email_dispatches(
  _lease interval DEFAULT interval '10 minutes',
  _limit integer DEFAULT 100,
  _max_age interval DEFAULT interval '7 days'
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
  -- Beide Bereinigungen laufen auch dann, wenn kein Weckruf möglich ist.
  PERFORM public.skip_stale_decision_notification_email_dispatches(_max_age);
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
REVOKE ALL ON FUNCTION public.dispatch_decision_notification_email_dispatches(interval, integer, interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_decision_notification_email_dispatches(interval, integer, interval) TO service_role;

COMMENT ON FUNCTION public.dispatch_decision_notification_email_dispatches(interval, integer, interval) IS
  '5-Minuten-Lauf der Entscheidungs-E-Mails: schließt zu alte Zeilen und hängende letzte Versuche ab und stößt danach den Worker an.';

-- Selbsttest des Abschlusses zu alter E-Mail-Zeilen.
--
-- Der Test stellt nach, was vorher still verfiel: eine offene Zeile, die älter
-- als die Frist ist. Geprüft wird, dass sie als `skipped` abgeschlossen wird
-- (mit Begründung, Zeitpunkt und ohne Kennung), dass frische Zeilen offen
-- bleiben, dass abgeschlossene Zeilen unberührt bleiben, dass der Claim die
-- Frist selbst anwendet und die Zeile nicht mehr ausliefert und dass eine zu
-- kurze Frist abgewiesen wird. Die Transaktion wird zurückgerollt.

CREATE OR REPLACE FUNCTION public.decision_notification_email_expiry_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_notification_old uuid;
  v_notification_fresh uuid;
  v_notification_processing uuid;
  v_notification_done uuid;
  v_notification_claim uuid;
  v_old uuid;
  v_fresh uuid;
  v_processing uuid;
  v_done uuid;
  v_claim uuid;
  v_rows integer;
  v_claimed_count integer := 0;
  v_claim_returned_old boolean := false;
  v_guard boolean := false;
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
      'skipped', 'Kein Entscheidungs-Meldungstyp im Büro – E-Mail-Verfall nicht prüfbar.'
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
      (p_tenant, v_actor, v_type, '[SELFTEST] Alt 1', '[SELFTEST] Alt offen',
       jsonb_build_object('selftest', 'decision-notification-email-expiry'), 'medium')
    RETURNING id INTO v_notification_old;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Frisch', '[SELFTEST] Frisch offen',
       jsonb_build_object('selftest', 'decision-notification-email-expiry'), 'medium')
    RETURNING id INTO v_notification_fresh;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Alt 2', '[SELFTEST] Alt in Bearbeitung',
       jsonb_build_object('selftest', 'decision-notification-email-expiry'), 'medium')
    RETURNING id INTO v_notification_processing;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Alt 3', '[SELFTEST] Alt abgeschlossen',
       jsonb_build_object('selftest', 'decision-notification-email-expiry'), 'medium')
    RETURNING id INTO v_notification_done;

    INSERT INTO public.decision_notification_email_dispatches
      (notification_id, tenant_id, user_id, status, attempts, created_at, claimed_at, processed_at)
    VALUES
      (v_notification_old, p_tenant, v_actor, 'pending', 0, now() - interval '8 days', NULL, NULL),
      (v_notification_fresh, p_tenant, v_actor, 'pending', 0, now() - interval '1 day', NULL, NULL),
      (v_notification_processing, p_tenant, v_actor, 'processing', 1,
       now() - interval '8 days', now() - interval '8 days', NULL),
      (v_notification_done, p_tenant, v_actor, 'sent', 1, now() - interval '8 days',
       now() - interval '8 days', now() - interval '9 days')
    ON CONFLICT (notification_id) DO NOTHING;

    SELECT d.id INTO v_old FROM public.decision_notification_email_dispatches d
    WHERE d.notification_id = v_notification_old;
    SELECT d.id INTO v_fresh FROM public.decision_notification_email_dispatches d
    WHERE d.notification_id = v_notification_fresh;
    SELECT d.id INTO v_processing FROM public.decision_notification_email_dispatches d
    WHERE d.notification_id = v_notification_processing;
    SELECT d.id INTO v_done FROM public.decision_notification_email_dispatches d
    WHERE d.notification_id = v_notification_done;

    v_rows := public.skip_stale_decision_notification_email_dispatches();
    v_checks := v_checks || jsonb_build_object(
      'stale_pending_skipped',
        v_rows >= 2
        AND coalesce((SELECT d.status = 'skipped'
                        AND d.processed_at IS NOT NULL
                        AND d.claim_token IS NULL
                        AND d.claimed_at IS NULL
                        AND d.last_error LIKE '%Nicht mehr versendet%'
                        AND d.last_error LIKE '%7 Tage%'
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_old), false)
    );

    v_checks := v_checks || jsonb_build_object(
      'stale_processing_skipped',
        coalesce((SELECT d.status = 'skipped' AND d.claim_token IS NULL
                  FROM public.decision_notification_email_dispatches d WHERE d.id = v_processing), false)
    );

    v_checks := v_checks || jsonb_build_object(
      'fresh_row_stays_open',
        coalesce((SELECT d.status = 'pending'
                  FROM public.decision_notification_email_dispatches d WHERE d.id = v_fresh), false)
    );

    v_checks := v_checks || jsonb_build_object(
      'finished_row_untouched',
        coalesce((SELECT d.status = 'sent'
                    AND d.processed_at < now() - interval '8 days'
                    AND d.last_error IS NULL
                  FROM public.decision_notification_email_dispatches d WHERE d.id = v_done), false)
    );

    -- Der Claim wendet die Frist selbst an: eine alte Zeile wird abgeschlossen
    -- und nicht mehr ausgeliefert.
    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Alt 4', '[SELFTEST] Alt beim Claim',
       jsonb_build_object('selftest', 'decision-notification-email-expiry'), 'medium')
    RETURNING id INTO v_notification_claim;

    INSERT INTO public.decision_notification_email_dispatches
      (notification_id, tenant_id, user_id, status, attempts, created_at)
    VALUES (v_notification_claim, p_tenant, v_actor, 'pending', 0, now() - interval '8 days')
    ON CONFLICT (notification_id) DO NOTHING;

    SELECT d.id INTO v_claim FROM public.decision_notification_email_dispatches d
    WHERE d.notification_id = v_notification_claim;

    FOR r IN SELECT * FROM public.claim_decision_notification_email_dispatches(100) LOOP
      IF r.dispatch_id = v_claim THEN v_claim_returned_old := true; END IF;
      IF r.dispatch_id = v_fresh THEN v_claimed_count := v_claimed_count + 1; END IF;
    END LOOP;

    v_checks := v_checks || jsonb_build_object(
      'claim_expires_instead_of_ignoring',
        v_claim_returned_old = false
        AND v_claimed_count = 1
        AND coalesce((SELECT d.status = 'processing' AND d.claim_token IS NOT NULL
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_fresh), false)
        AND coalesce((SELECT d.status = 'skipped'
                        AND d.last_error LIKE '%Nicht mehr versendet%'
                      FROM public.decision_notification_email_dispatches d WHERE d.id = v_claim), false)
    );

    -- Eine zu kurze Frist wird abgewiesen.
    BEGIN
      PERFORM public.skip_stale_decision_notification_email_dispatches(interval '1 hour');
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_guard := true;
    END;

    v_checks := v_checks || jsonb_build_object('short_max_age_rejected', v_guard);

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX069';
  EXCEPTION
    WHEN SQLSTATE 'ZX069' THEN NULL;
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
      ELSE 'Mindestens eine Prüfung des E-Mail-Verfalls ist fehlgeschlagen.'
    END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.decision_notification_email_expiry_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decision_notification_email_expiry_selftest(uuid) TO authenticated;

DROP FUNCTION IF EXISTS private.decision_notification_email_expiry_selftest(uuid);
ALTER FUNCTION public.decision_notification_email_expiry_selftest(uuid) SET SCHEMA private;
CREATE FUNCTION public.decision_notification_email_expiry_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$ SELECT private.decision_notification_email_expiry_selftest(p_tenant); $$;
REVOKE ALL ON FUNCTION private.decision_notification_email_expiry_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.decision_notification_email_expiry_selftest(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.decision_notification_email_expiry_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decision_notification_email_expiry_selftest(uuid) TO authenticated, service_role;