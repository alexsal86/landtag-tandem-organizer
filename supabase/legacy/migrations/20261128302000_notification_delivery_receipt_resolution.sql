-- Receipts: präzise Bedeutung und ein Ende für dauerhaft fehlende Receipts.
--
-- Zwei Missverständnisse steckten bisher im Modell:
--
--   1. Ein erfolgreiches Receipt belegt die **Übergabe an APNs bzw. FCM**, nicht
--      die Anzeige auf dem Gerät. Ob eine Meldung sichtbar wird, entscheidet das
--      Betriebssystem (Fokus, Stummschaltung, Energiesparmodus, gebündelte
--      Zustellung). Die Outbox darf deshalb nicht mehr behaupten, sie habe die
--      Anzeige bestätigt – sie belegt nur, dass der Push-Dienst die Meldung für
--      das Gerät angenommen hat.
--   2. Ohne Frist blieb eine Zeile mit `receipt_status = 'pending'` unbegrenzt
--      im Abruf: `claim_notification_delivery_receipts` fragt sie alle fünf
--      Minuten erneut, auch Wochen später. Ein Receipt, das innerhalb der
--      Aufbewahrung von Expo nicht auftaucht, kommt auch danach nicht – die
--      Zeile wäre für immer „unbestätigt“.
--
-- Ab jetzt gilt:
--   * `receipt_status = 'unknown'` ist ein regulärer Abschluss. Nach sechs
--     Stunden ohne Receipt wird die Zustellung als „ungeklärt“ beendet: Sie
--     bleibt `sent` (das Ticket war angenommen), aber die Gerätezustellung gilt
--     als nicht belegt und die Zeile wird nicht weiter abgefragt.
--   * Sechs Stunden sind bewusst großzügig: Expo stellt Receipts kurz nach dem
--     Versand bereit, der Abruf läuft im Fünf-Minuten-Riss. Wer die Frist
--     ändern will, ruft `resolve_stale_notification_delivery_receipts(..., Frist)`
--     selbst auf – die Frist unter einer Stunde wird abgewiesen.
--   * Die Kennzahlen-Sicht zählt `unknown` nicht mehr als unbestätigt: Die
--     Zustellung ist abgeschlossen, nur ihr Ergebnis ist unbekannt. Das ist
--     sichtbar an `receipt_status`, nicht als offene Warnung.

ALTER TABLE public.notification_deliveries
  DROP CONSTRAINT IF EXISTS notification_deliveries_receipt_status_check;

ALTER TABLE public.notification_deliveries
  ADD CONSTRAINT notification_deliveries_receipt_status_check
  CHECK (receipt_status IN ('pending', 'ok', 'error', 'unknown'));

COMMENT ON COLUMN public.notification_deliveries.receipt_status IS
  'Mobile-Receipt: ok = Übergabe an APNs/FCM belegt (nicht die Anzeige auf dem Gerät), error = Receipt-Fehler, pending = noch nicht abrufbar, unknown = nach Frist ohne Receipt abgeschlossen.';

COMMENT ON COLUMN public.notification_deliveries.receipt_checked_at IS
  'Zeitpunkt der letzten Receipt-Abfrage bzw. des Abschlusses als unknown.';

-- ── Frist für nicht verfügbare Receipts ───────────────────────────────────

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

COMMENT ON FUNCTION public.resolve_stale_notification_delivery_receipts(interval) IS
  'Schließt Mobile-Zustellungen ohne abrufbares Receipt nach Ablauf der Frist als receipt_status = unknown ab, damit sie nicht dauerhaft als „unbestätigt“ weiterlaufen.';

-- ── Abruf: Frist auch hier durchsetzen ────────────────────────────────────
-- Der Abruf schließt zuerst die überfälligen Zeilen ab; damit kann keine Zeile
-- endlos erneut beansprucht werden, selbst wenn der Minutenriss des
-- Receipt-Abrufs ausfällt.

CREATE OR REPLACE FUNCTION public.claim_notification_delivery_receipts(
  _limit integer DEFAULT 50,
  _delivery_id uuid DEFAULT NULL
)
RETURNS TABLE (
  delivery_id uuid,
  provider_message_id text,
  target_id uuid,
  user_id uuid,
  tenant_id uuid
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
    SET receipt_checked_at = now(), updated_at = now()
    FROM candidate c
    WHERE d.id = c.id
    RETURNING d.*
  )
  SELECT c.id, c.provider_message_id, c.target_id, c.user_id, c.tenant_id
  FROM claimed c;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_notification_delivery_receipts(integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notification_delivery_receipts(integer, uuid) TO service_role;

-- ── Minutenlauf des Abrufs ────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.dispatch_notification_receipts(_limit integer DEFAULT 50)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_url text;
  v_key text;
BEGIN
  -- Erst abschließen, was nicht mehr kommen kann – auch ohne Vault.
  PERFORM public.resolve_stale_notification_delivery_receipts();

  SELECT decrypted_secret INTO v_url
  FROM vault.decrypted_secrets WHERE name = 'supabase_url' LIMIT 1;
  IF v_url IS NULL THEN
    SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets WHERE name = 'project_url' LIMIT 1;
  END IF;
  SELECT decrypted_secret INTO v_key
  FROM vault.decrypted_secrets WHERE name = 'service_role_key' LIMIT 1;

  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE WARNING 'Receipt-Abruf nicht angestoßen: Vault-Konfiguration fehlt';
    RETURN false;
  END IF;

  PERFORM net.http_post(
    url := v_url || '/functions/v1/check-mobile-push-receipts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key
    ),
    body := jsonb_build_object('limit', greatest(_limit, 1))
  );

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.dispatch_notification_receipts(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_notification_receipts(integer) TO service_role;
