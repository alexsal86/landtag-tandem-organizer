-- Versuchskennung ist beim Verbuchen Pflicht.
--
-- Die Kennungen aus Claim und Receipt-Abruf wurden beim Verbuchen nur geprüft,
-- *wenn* sie mitgegeben wurden (`_claim_token IS NOT NULL AND …`). Ein Aufruf
-- ohne Kennung – etwa ein älterer Worker, ein von Hand abgesetzter RPC oder ein
-- Aufruf, der das Feld vergessen hat – verbuchte deshalb weiterhin, sobald die
-- Zeile noch offen war. Genau das sollte die Kennung verhindern: Ein veralteter
-- Versuch darf keinen neueren Zustand überschreiben.
--
-- Ab jetzt gilt für alle drei Verbuchungswege:
--   1. Die Kennung ist der zweite Pflichtparameter, nicht mehr der letzte
--      optionale (`DEFAULT NULL` entfällt). Ein Aufruf ohne Kennung findet die
--      Funktion nicht mehr – das ist kein stiller Erfolg, sondern ein Fehler.
--   2. Eine mitgegebene `NULL`-Kennung wird mit `22023` abgewiesen
--      („Versuchskennung fehlt“). Damit kann auch ein Aufruf, der den Parameter
--      ausdrücklich leer lässt, nichts verbuchen.
--   3. Passt die Kennung nicht zum laufenden Versuch, bleibt es beim bisherigen
--      Verhalten: `false`, nichts wird geschrieben.
--   4. Betroffen sind `finish_notification_delivery` (Push-Outbox),
--      `finish_decision_notification_email_dispatch` (E-Mail-Outbox) und
--      `finish_notification_delivery_receipt` (Receipt-Abruf).
--
-- Die Reihenfolge der Parameter ändert sich, weil Postgres keine Pflichtparameter
-- nach solchen mit Vorgabewert erlaubt. Alle Aufrufer – Worker, Selbsttests –
-- setzen die Kennung jetzt an zweiter Stelle.

-- ── Push-Outbox ───────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.finish_notification_delivery(uuid, text, text, text, text, uuid);

CREATE FUNCTION public.finish_notification_delivery(
  _delivery_id uuid,
  _claim_token uuid,
  _outcome text,
  _error text DEFAULT NULL,
  _provider_status text DEFAULT NULL,
  _provider_message_id text DEFAULT NULL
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
  IF _claim_token IS NULL THEN
    RAISE EXCEPTION 'Versuchskennung fehlt: nur der laufende Versuch darf verbuchen'
      USING ERRCODE = '22023';
  END IF;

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
  IF v_row.status <> 'processing'
     OR v_row.claim_token IS NULL
     OR v_row.claim_token <> _claim_token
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
REVOKE ALL ON FUNCTION public.finish_notification_delivery(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_notification_delivery(uuid, uuid, text, text, text, text) TO service_role;

COMMENT ON FUNCTION public.finish_notification_delivery(uuid, uuid, text, text, text, text) IS
  'Verbucht das Ergebnis eines Zustellversuchs. Die Versuchskennung ist Pflicht (zweiter Parameter); eine fehlende oder nicht zum laufenden Versuch passende Kennung verbucht nichts.';

-- ── E-Mail-Outbox ─────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.finish_decision_notification_email_dispatch(uuid, text, text, uuid);

CREATE FUNCTION public.finish_decision_notification_email_dispatch(
  _dispatch_id uuid,
  _claim_token uuid,
  _outcome text,
  _error text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row public.decision_notification_email_dispatches%ROWTYPE;
BEGIN
  IF _claim_token IS NULL THEN
    RAISE EXCEPTION 'Versuchskennung fehlt: nur der laufende Versuch darf verbuchen'
      USING ERRCODE = '22023';
  END IF;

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

  IF v_row.claim_token IS NULL OR v_row.claim_token <> _claim_token THEN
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
REVOKE ALL ON FUNCTION public.finish_decision_notification_email_dispatch(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_decision_notification_email_dispatch(uuid, uuid, text, text) TO service_role;

COMMENT ON FUNCTION public.finish_decision_notification_email_dispatch(uuid, uuid, text, text) IS
  'Verbucht das Ergebnis eines E-Mail-Versands. Die Versuchskennung ist Pflicht (zweiter Parameter); fehlt sie oder passt sie nicht, wird nichts verbucht.';

-- ── Receipt-Abruf ─────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.finish_notification_delivery_receipt(uuid, text, text, boolean, uuid);

CREATE FUNCTION public.finish_notification_delivery_receipt(
  _delivery_id uuid,
  _receipt_token uuid,
  _status text,
  _error text DEFAULT NULL,
  _invalidate_target boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row public.notification_deliveries%ROWTYPE;
BEGIN
  IF _receipt_token IS NULL THEN
    RAISE EXCEPTION 'Receipt-Kennung fehlt: nur der laufende Abruf darf verbuchen'
      USING ERRCODE = '22023';
  END IF;

  IF _status NOT IN ('ok', 'error', 'pending', 'unknown') THEN
    RAISE EXCEPTION 'Ungültiges Receipt-Ergebnis: %', _status USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row
  FROM public.notification_deliveries d
  WHERE d.id = _delivery_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Verspäteter Abruf: Die Kennung gehört nicht mehr zum laufenden Versuch.
  IF v_row.receipt_claim_token IS NULL
     OR v_row.receipt_claim_token <> _receipt_token
  THEN
    RETURN false;
  END IF;

  -- Abgeschlossene Zeilen (ok, error, unknown) oder nicht mehr zugestellte
  -- Zeilen werden nicht mehr verändert – unabhängig von der Kennung.
  IF v_row.status <> 'sent' OR v_row.receipt_status IS DISTINCT FROM 'pending' THEN
    RETURN false;
  END IF;

  IF _status = 'ok' THEN
    UPDATE public.notification_deliveries d
    SET receipt_status = 'ok',
        receipt_checked_at = now(),
        receipt_claim_token = NULL,
        updated_at = now()
    WHERE d.id = _delivery_id;
  ELSIF _status = 'pending' THEN
    -- Receipt noch nicht abrufbar: offen lassen, später erneut fragen.
    UPDATE public.notification_deliveries d
    SET receipt_checked_at = now(),
        receipt_claim_token = NULL,
        updated_at = now()
    WHERE d.id = _delivery_id;
  ELSIF _status = 'unknown' THEN
    UPDATE public.notification_deliveries d
    SET receipt_status = 'unknown',
        receipt_checked_at = now(),
        receipt_claim_token = NULL,
        updated_at = now()
    WHERE d.id = _delivery_id;
  ELSE
    UPDATE public.notification_deliveries d
    SET receipt_status = 'error',
        receipt_checked_at = now(),
        receipt_claim_token = NULL,
        status = 'failed',
        failed_at = now(),
        last_error = left(coalesce(_error, 'Receipt-Fehler'), 500),
        updated_at = now()
    WHERE d.id = _delivery_id;
  END IF;

  IF _invalidate_target THEN
    IF v_row.channel = 'mobile_push' THEN
      UPDATE public.mobile_push_tokens mt
      SET is_active = false
      WHERE mt.id = v_row.target_id;
    ELSIF v_row.channel = 'web_push' THEN
      UPDATE public.push_subscriptions ps
      SET is_active = false
      WHERE ps.id = v_row.target_id;
    END IF;
  END IF;

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.finish_notification_delivery_receipt(uuid, uuid, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_notification_delivery_receipt(uuid, uuid, text, text, boolean) TO service_role;

COMMENT ON FUNCTION public.finish_notification_delivery_receipt(uuid, uuid, text, text, boolean) IS
  'Verbucht ein Receipt-Ergebnis. Die Receipt-Kennung ist Pflicht (zweiter Parameter); ein verspäteter oder kennungsloser Abruf verbucht nichts.';
