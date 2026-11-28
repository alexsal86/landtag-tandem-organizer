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
