-- Jeder Zustellversuch bekommt eine eigene Kennung.
--
-- Der Claim ist atomar, aber Zustellung selbst ist es nicht: Ein Worker kann die
-- Push-Annahme beim Dienst erhalten und danach abstürzen, bevor er das Ergebnis
-- verbucht. Dann bleibt die Zeile `processing`, wird nach Ablauf der Lease neu
-- beansprucht und derselbe Push geht ein zweites Mal raus. Das ist bei
-- mindestens einmal zugestellten Kanälen nicht zu vermeiden – es soll aber
-- nicht unbemerkt und nicht mehrfach passieren.
--
-- Deshalb:
--   1. `notification_deliveries.claim_token` ist die Kennung des laufenden
--      Versuchs. Jeder Claim würfelt eine neue UUID.
--   2. `finish_notification_delivery(..., _claim_token)` verbucht nur, wenn die
--      Kennung zum laufenden Versuch gehört, die Zeile noch `processing` ist und
--      die Kennung noch nicht verbraucht wurde. Verspätete Rückmeldungen eines
--      älteren Workers werden abgewiesen (Rückgabe `false`) und ändern nichts –
--      sie können eine neuere Zustellung also weder überschreiben noch als
--      gesendet markieren.
--   3. Wird ein Versuch abgeschlossen (gesendet, wiederholt, fehlgeschlagen,
--      übersprungen), oder räumt die Bereinigung eine verwaiste Zeile ab, wird
--      die Kennung geleert. Ein zweiter Abschluss mit derselben Kennung ist
--      damit wirkungslos.
--   4. Ohne Kennung (`NULL`) verhält sich das Verbuchen wie bisher. Diesen Weg
--      nutzen nur interne Aufrufe; die Zustellkette (Worker → Kanal) reicht die
--      Kennung immer mit.
--
-- Was auch die Kennung nicht verhindert: Ein Push, den der Kanal bereits
-- angenommen hat, bevor der Worker abstürzt, kann beim nächsten Versuch erneut
-- angenommen werden. Die Outbox liefert **mindestens einmal**; sie behauptet
-- keine garantierte Einmalzustellung.

ALTER TABLE public.notification_deliveries
  ADD COLUMN IF NOT EXISTS claim_token uuid;

COMMENT ON COLUMN public.notification_deliveries.claim_token IS
  'Kennung des laufenden Zustellversuchs. Eine Rückmeldung mit abweichender Kennung wird abgewiesen, damit ein abgestürzter älterer Worker keinen neueren Versuch überschreibt.';

-- ── Bereinigung: Kennung mit freigeben ────────────────────────────────────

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
      claim_token = NULL,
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

-- ── Beanspruchen: Kennung würfeln ─────────────────────────────────────────
-- Rückgabe um `claim_token` erweitert; die Signatur der Funktion bleibt
-- (Argumente) gleich, die Ergebnisspalten ändern sich – daher Neuanlage.

DROP FUNCTION IF EXISTS public.claim_notification_deliveries(integer, uuid);

CREATE FUNCTION public.claim_notification_deliveries(
  _limit integer DEFAULT 50,
  _notification_id uuid DEFAULT NULL
)
RETURNS TABLE (
  delivery_id uuid,
  notification_id uuid,
  tenant_id uuid,
  user_id uuid,
  channel text,
  target_id uuid,
  attempts integer,
  title text,
  message text,
  priority text,
  data jsonb,
  claim_token uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  -- Jeder Versuch prüft die Berechtigung neu, nicht nur das Einstellen.
  PERFORM public.settle_notification_deliveries(now());

  RETURN QUERY
  WITH candidate AS (
    SELECT d.id
    FROM public.notification_deliveries d
    WHERE d.attempts < 5
      AND (_notification_id IS NULL OR d.notification_id = _notification_id)
      AND (
        (d.status = 'pending' AND d.next_attempt_at <= now())
        OR (d.status = 'processing' AND d.claimed_at < now() - interval '10 minutes')
      )
    ORDER BY d.next_attempt_at, d.created_at
    LIMIT greatest(_limit, 1)
    FOR UPDATE OF d SKIP LOCKED
  ), claimed AS (
    UPDATE public.notification_deliveries d
    SET status = 'processing',
        attempts = d.attempts + 1,
        claimed_at = now(),
        claim_token = gen_random_uuid(),
        updated_at = now()
    FROM candidate c
    WHERE d.id = c.id
    RETURNING d.*
  )
  SELECT c.id, c.notification_id, c.tenant_id, c.user_id, c.channel, c.target_id,
         c.attempts, n.title, n.message, n.priority, coalesce(n.data, '{}'::jsonb),
         c.claim_token
  FROM claimed c
  JOIN public.notifications n ON n.id = c.notification_id;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_notification_deliveries(integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notification_deliveries(integer, uuid) TO service_role;

-- ── Verbuchen: nur für den laufenden Versuch ──────────────────────────────
-- Rückgabe `true`, wenn das Ergebnis verbucht wurde, `false`, wenn es zu einem
-- älteren, bereits abgelösten oder schon abgeschlossenen Versuch gehört.

DROP FUNCTION IF EXISTS public.finish_notification_delivery(uuid, text, text, text, text);

CREATE FUNCTION public.finish_notification_delivery(
  _delivery_id uuid,
  _outcome text,
  _error text DEFAULT NULL,
  _provider_status text DEFAULT NULL,
  _provider_message_id text DEFAULT NULL,
  _claim_token uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row public.notification_deliveries%ROWTYPE;
  v_backoff integer;
  v_written boolean := false;
BEGIN
  IF _outcome NOT IN ('sent', 'retry', 'failed', 'skipped') THEN
    RAISE EXCEPTION 'Ungültiges Ergebnis: %', _outcome USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row
  FROM public.notification_deliveries d
  WHERE d.id = _delivery_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Verspätete Rückmeldung eines älteren Workers: Die Kennung gehört nicht mehr
  -- zum laufenden Versuch, ist verbraucht oder die Zeile wurde inzwischen
  -- abgeschlossen. Nichts wird überschrieben.
  IF _claim_token IS NOT NULL
     AND (
       v_row.status <> 'processing'
       OR v_row.claim_token IS NULL
       OR v_row.claim_token <> _claim_token
     )
  THEN
    RETURN false;
  END IF;

  IF _outcome = 'sent' THEN
    UPDATE public.notification_deliveries d
    SET status = 'sent',
        sent_at = coalesce(d.sent_at, now()),
        claimed_at = NULL,
        claim_token = NULL,
        last_error = NULL,
        failed_at = NULL,
        provider_status = left(_provider_status, 120),
        provider_message_id = coalesce(_provider_message_id, d.provider_message_id),
        receipt_status = CASE WHEN d.channel = 'mobile_push' THEN 'pending' ELSE d.receipt_status END,
        receipt_checked_at = CASE WHEN d.channel = 'mobile_push' THEN NULL ELSE d.receipt_checked_at END,
        updated_at = now()
    WHERE d.id = _delivery_id;

    UPDATE public.notifications n
    SET is_pushed = true,
        push_sent_at = coalesce(n.push_sent_at, now())
    WHERE n.id = v_row.notification_id
      AND NOT n.is_pushed;

    v_written := true;
  ELSIF _outcome = 'retry' THEN
    IF v_row.attempts >= 5 THEN
      UPDATE public.notification_deliveries d
      SET status = 'failed',
          failed_at = now(),
          claimed_at = NULL,
          claim_token = NULL,
          last_error = left(coalesce(_error, 'Versuche erschöpft'), 500),
          updated_at = now()
      WHERE d.id = _delivery_id;
    ELSE
      v_backoff := least(3600, (30 * power(2, greatest(v_row.attempts, 1)))::integer);
      UPDATE public.notification_deliveries d
      SET status = 'pending',
          next_attempt_at = now() + make_interval(secs => v_backoff),
          claimed_at = NULL,
          claim_token = NULL,
          last_error = left(_error, 500),
          updated_at = now()
      WHERE d.id = _delivery_id;
    END IF;
    v_written := true;
  ELSIF _outcome = 'failed' THEN
    UPDATE public.notification_deliveries d
    SET status = 'failed',
        failed_at = now(),
        claimed_at = NULL,
        claim_token = NULL,
        last_error = left(coalesce(_error, 'endgültig fehlgeschlagen'), 500),
        provider_status = coalesce(left(_provider_status, 120), d.provider_status),
        updated_at = now()
    WHERE d.id = _delivery_id;
    v_written := true;
  ELSE
    UPDATE public.notification_deliveries d
    SET status = 'skipped',
        claimed_at = NULL,
        claim_token = NULL,
        last_error = left(coalesce(_error, 'übersprungen'), 500),
        updated_at = now()
    WHERE d.id = _delivery_id;
    v_written := true;
  END IF;

  RETURN v_written;
END;
$$;
REVOKE ALL ON FUNCTION public.finish_notification_delivery(uuid, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_notification_delivery(uuid, text, text, text, text, uuid) TO service_role;

COMMENT ON FUNCTION public.finish_notification_delivery(uuid, text, text, text, text, uuid) IS
  'Verbucht das Ergebnis eines Zustellversuchs. Mit _claim_token wird eine verspätete Rückmeldung eines älteren Workers abgewiesen; Rückgabe false bedeutet „nichts verbucht“.';

-- ── Bereinigung: Kennung auch beim Überspringen/Zurückstellen leeren ─────

CREATE OR REPLACE FUNCTION public.settle_notification_deliveries(
  _at timestamptz DEFAULT now(),
  _limit integer DEFAULT 500
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_candidate record;
  v_verdict record;
  v_checked integer := 0;
  v_skipped integer := 0;
  v_deferred integer := 0;
BEGIN
  FOR v_candidate IN
    SELECT d.id
    FROM public.notification_deliveries d
    WHERE (
        d.status = 'pending'
        AND d.next_attempt_at <= _at
      )
      OR (
        d.status = 'processing'
        AND d.attempts < 5
        AND coalesce(d.claimed_at, d.updated_at) < _at - interval '10 minutes'
      )
    ORDER BY d.next_attempt_at, d.created_at
    LIMIT greatest(_limit, 1)
    FOR UPDATE OF d SKIP LOCKED
  LOOP
    v_checked := v_checked + 1;

    SELECT * INTO v_verdict
    FROM public.notification_delivery_verdict(v_candidate.id, _at);

    IF v_verdict.verdict = 'skip' THEN
      UPDATE public.notification_deliveries d
      SET status = 'skipped',
          claimed_at = NULL,
          claim_token = NULL,
          last_error = left(coalesce(v_verdict.reason, 'nicht mehr berechtigt'), 500),
          updated_at = now()
      WHERE d.id = v_candidate.id
        AND d.status IN ('pending', 'processing');
      v_skipped := v_skipped + 1;
    ELSIF v_verdict.verdict = 'defer' THEN
      UPDATE public.notification_deliveries d
      SET status = 'pending',
          next_attempt_at = greatest(coalesce(v_verdict.defer_until, _at + interval '1 hour'), _at + interval '1 minute'),
          claimed_at = NULL,
          claim_token = NULL,
          last_error = left(coalesce(v_verdict.reason, 'zurückgestellt'), 500),
          updated_at = now()
      WHERE d.id = v_candidate.id
        AND d.status IN ('pending', 'processing');
      v_deferred := v_deferred + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('checked', v_checked, 'skipped', v_skipped, 'deferred', v_deferred);
END;
$$;
REVOKE ALL ON FUNCTION public.settle_notification_deliveries(timestamptz, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_notification_deliveries(timestamptz, integer) TO service_role;
