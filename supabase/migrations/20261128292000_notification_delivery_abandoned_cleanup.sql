-- Abschluss für Zustellungen, deren letzter Versuch abgebrochen ist.
--
-- Die Outbox erlaubt höchstens fünf Versuche. `claim_notification_deliveries`
-- nimmt nur Zeilen mit `attempts < 5`; eine abgebrochene Zeile wird nach zehn
-- Minuten erneut übernommen. Genau dieser Wiederaufnahme-Pfad fehlt aber für
-- den fünften Versuch: Steigt der Worker nach dem Beanspruchen aus (Crash,
-- Timeout, Deployment), steht die Zeile mit `attempts = 5` und
-- `status = 'processing'` da. Kein Claim greift sie mehr an, der Cron-Lauf
-- überspringt sie, und die Meldung bleibt für immer „in Zustellung“.
--
-- Ab jetzt gilt:
--   1. `fail_abandoned_notification_deliveries` beendet solche Zeilen
--      endgültig als `failed`, sobald die Lease (Standard: zehn Minuten)
--      abgelaufen ist. Die Zeile verlässt damit `processing` und wird nicht
--      wieder versucht; der Fehlertext nennt den Abbruch.
--   2. Die Lease schützt einen noch laufenden fünften Versuch: Solange
--      `claimed_at` jung ist, fasst die Bereinigung die Zeile nicht an.
--   3. Zeilen mit Restbudget (`attempts < 5`) bleiben unangetastet – sie
--      übernimmt weiterhin der Claim nach Ablauf der Lease, mit normalem
--      Backoff.
--   4. Der Minutenlauf `dispatch_notification_deliveries` ruft die Bereinigung
--      vor dem Zustellaufruf auf, damit eine hängende Zeile spätestens eine
--      Minute nach Ablauf der Lease abgeschlossen ist.

CREATE OR REPLACE FUNCTION public.fail_abandoned_notification_deliveries(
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

  UPDATE public.notification_deliveries d
  SET status = 'failed',
      failed_at = now(),
      claimed_at = NULL,
      last_error = left(
        coalesce(nullif(d.last_error, '') || ' · ', '')
          || 'Worker hat den letzten Versuch nicht abgeschlossen',
        500
      ),
      updated_at = now()
  WHERE d.status = 'processing'
    AND d.attempts >= 5
    AND coalesce(d.claimed_at, d.updated_at) < now() - _lease;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.fail_abandoned_notification_deliveries(interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_abandoned_notification_deliveries(interval) TO service_role;

COMMENT ON FUNCTION public.fail_abandoned_notification_deliveries(interval) IS
  'Beendet hängende Zustellungen (processing, attempts >= 5) nach Ablauf der Lease endgültig als failed. Ohne sie bliebe ein im letzten Versuch abgebrochener Worker-Eintrag dauerhaft in Zustellung.';

-- Minutenlauf: hängende Zeilen abschließen, bevor der Zustell-Worker angestoßen
-- wird. Die Bereinigung läuft auch ohne Vault-Konfiguration.
CREATE OR REPLACE FUNCTION public.dispatch_notification_deliveries(_limit integer DEFAULT 50)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_url text;
  v_key text;
BEGIN
  PERFORM public.skip_stale_notification_deliveries();
  PERFORM public.fail_abandoned_notification_deliveries();

  SELECT decrypted_secret INTO v_url
  FROM vault.decrypted_secrets WHERE name = 'supabase_url' LIMIT 1;
  IF v_url IS NULL THEN
    SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets WHERE name = 'project_url' LIMIT 1;
  END IF;
  SELECT decrypted_secret INTO v_key
  FROM vault.decrypted_secrets WHERE name = 'service_role_key' LIMIT 1;

  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE WARNING 'Zustell-Outbox nicht angestoßen: Vault-Konfiguration fehlt';
    RETURN false;
  END IF;

  PERFORM net.http_post(
    url := v_url || '/functions/v1/dispatch-notification-deliveries',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key
    ),
    body := jsonb_build_object('limit', greatest(_limit, 1))
  );

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.dispatch_notification_deliveries(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_notification_deliveries(integer) TO service_role;
