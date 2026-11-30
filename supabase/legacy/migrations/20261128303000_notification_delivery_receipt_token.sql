-- Receipt-Rückmeldungen bekommen eine eigene Versuchskennung.
--
-- Die Zustellung selbst war bereits abgesichert: `claim_token` verhindert, dass
-- ein abgestürzter, älterer Worker ein Ergebnis verbucht. Der Receipt-Abruf lief
-- daneben ungeschützt: `finish_notification_delivery_receipt` schrieb
-- `receipt_status` ohne jede Bedingung. Ein verspäteter Abruf konnte deshalb
--
--   * eine als `unknown` abgeschlossene Zustellung wieder auf `ok` setzen,
--   * einen `error` mit `status = 'failed'` auf eine längst bestätigte Zeile
--     schreiben und sie damit nachträglich als fehlgeschlagen markieren,
--   * ein bereits verbuchtes Ergebnis erneut überschreiben.
--
-- Ab jetzt gilt (analog zum Zustellpfad):
--   1. `notification_deliveries.receipt_claim_token` ist die Kennung des
--      laufenden Receipt-Abrufs. Jeder `claim_notification_delivery_receipts`
--      würfelt eine neue UUID und gibt sie mit der Zeile zurück.
--   2. `finish_notification_delivery_receipt(..., _receipt_token)` verbucht nur,
--      wenn die Kennung zum laufenden Abruf gehört und die Zeile noch offen ist:
--      `status = 'sent'` und `receipt_status = 'pending'`. Sonst Rückgabe
--      `false` und keine Änderung – auch das Deaktivieren eines Geräts bleibt
--      dann aus.
--   3. Jede Verbuchung verbraucht die Kennung. Ein zweiter Abschluss mit
--      derselben Kennung ist wirkungslos, ein späterer Abruf bekommt eine neue.
--   4. Die Frist (`resolve_stale_notification_delivery_receipts`) leert die
--      Kennung mit: Ein überfälliger Abruf kann die Zeile danach nicht mehr
--      verändern.
--
-- Ohne Kennung (`_receipt_token` leer) prüft die Funktion weiterhin, dass die
-- Zeile offen ist. Diesen Weg nutzen nur interne Aufrufe; der Receipt-Worker
-- reicht die Kennung immer mit.

ALTER TABLE public.notification_deliveries
  ADD COLUMN IF NOT EXISTS receipt_claim_token uuid;

COMMENT ON COLUMN public.notification_deliveries.receipt_claim_token IS
  'Kennung des laufenden Receipt-Abrufs. Eine Rückmeldung mit abweichender Kennung wird abgewiesen, damit ein verspäteter Abruf keinen abgeschlossenen Receipt-Status überschreibt.';

-- ── Abruf: Kennung würfeln ────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.claim_notification_delivery_receipts(integer, uuid);

CREATE FUNCTION public.claim_notification_delivery_receipts(
  _limit integer DEFAULT 50,
  _delivery_id uuid DEFAULT NULL
)
RETURNS TABLE (
  delivery_id uuid,
  provider_message_id text,
  target_id uuid,
  user_id uuid,
  tenant_id uuid,
  receipt_claim_token uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  PERFORM public.resolve_stale_notification_delivery_receipts();

  RETURN QUERY
  WITH candidate AS (
    SELECT d.id
    FROM public.notification_deliveries d
    WHERE d.channel = 'mobile_push'
      AND d.status = 'sent'
      AND d.receipt_status = 'pending'
      AND d.provider_message_id IS NOT NULL
      AND d.sent_at <= now() - interval '1 minute'
      AND (d.receipt_checked_at IS NULL OR d.receipt_checked_at < now() - interval '5 minutes')
      AND (_delivery_id IS NULL OR d.id = _delivery_id)
    ORDER BY d.sent_at
    LIMIT greatest(_limit, 1)
    FOR UPDATE OF d SKIP LOCKED
  ), claimed AS (
    UPDATE public.notification_deliveries d
    SET receipt_checked_at = now(),
        receipt_claim_token = gen_random_uuid(),
        updated_at = now()
    FROM candidate c
    WHERE d.id = c.id
    RETURNING d.*
  )
  SELECT c.id, c.provider_message_id, c.target_id, c.user_id, c.tenant_id,
         c.receipt_claim_token
  FROM claimed c;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_notification_delivery_receipts(integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notification_delivery_receipts(integer, uuid) TO service_role;

-- ── Verbuchen: nur für den laufenden Abruf einer offenen Zeile ────────────

DROP FUNCTION IF EXISTS public.finish_notification_delivery_receipt(uuid, text, text, boolean);

CREATE FUNCTION public.finish_notification_delivery_receipt(
  _delivery_id uuid,
  _status text,
  _error text DEFAULT NULL,
  _invalidate_target boolean DEFAULT false,
  _receipt_token uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row public.notification_deliveries%ROWTYPE;
BEGIN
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
  IF _receipt_token IS NOT NULL
     AND (
       v_row.receipt_claim_token IS NULL
       OR v_row.receipt_claim_token <> _receipt_token
     )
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
REVOKE ALL ON FUNCTION public.finish_notification_delivery_receipt(uuid, text, text, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_notification_delivery_receipt(uuid, text, text, boolean, uuid) TO service_role;

COMMENT ON FUNCTION public.finish_notification_delivery_receipt(uuid, text, text, boolean, uuid) IS
  'Verbucht ein Receipt-Ergebnis. Mit _receipt_token wird ein verspäteter Abruf abgewiesen; abgeschlossene Receipts und nicht zugestellte Zeilen bleiben unverändert. Rückgabe false bedeutet „nichts verbucht“.';

-- ── Frist räumt die Kennung mit ab ────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.resolve_stale_notification_delivery_receipts(
  _max_age interval DEFAULT interval '6 hours'
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF _max_age IS NULL OR _max_age < interval '1 hour' THEN
    RAISE EXCEPTION 'Frist zu kurz: %', _max_age USING ERRCODE = '22023';
  END IF;

  UPDATE public.notification_deliveries d
  SET receipt_status = 'unknown',
      receipt_checked_at = now(),
      receipt_claim_token = NULL,
      updated_at = now()
  WHERE d.channel = 'mobile_push'
    AND d.status = 'sent'
    AND d.receipt_status = 'pending'
    AND d.sent_at IS NOT NULL
    AND d.sent_at < now() - _max_age;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.resolve_stale_notification_delivery_receipts(interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_stale_notification_delivery_receipts(interval) TO service_role;
