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
