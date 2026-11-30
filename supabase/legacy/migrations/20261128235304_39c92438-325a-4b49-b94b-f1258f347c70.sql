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

-- Selbsttest der Receipt-Frist.
--
-- Der Test stellt drei Mobile-Zustellungen nach: eine mit längst überfälligem
-- Receipt, eine frische und eine bereits bestätigte. Geprüft wird, dass nur die
-- überfällige als `unknown` abgeschlossen wird, danach nicht mehr abgefragt
-- wird und bestätigte Zeilen unberührt bleiben. Die Transaktion wird
-- zurückgerollt.

CREATE OR REPLACE FUNCTION public.notification_delivery_receipt_resolution_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_token uuid;
  v_stale_notification uuid;
  v_fresh_notification uuid;
  v_ok_notification uuid;
  v_stale uuid;
  v_fresh uuid;
  v_ok uuid;
  v_resolved integer;
  v_rejected boolean := false;
  v_claimed integer;
  v_claimed_stale integer;
  v_claimed_fresh integer;
  v_checks jsonb := '{}'::jsonb;
  v_ok_all boolean;
BEGIN
  IF v_actor IS NULL OR NOT public.is_tenant_member(p_tenant, v_actor) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  SELECT t.id INTO v_type
  FROM public.notification_types t
  WHERE t.tenant_id = p_tenant AND t.is_active AND t.name NOT LIKE 'task_decision_%'
  ORDER BY t.name
  LIMIT 1;

  IF v_type IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Kein aktiver Nicht-Entscheidungs-Meldungstyp im Büro – Receipt-Frist nicht prüfbar.'
    );
  END IF;

  BEGIN
    INSERT INTO public.mobile_push_tokens (user_id, token, platform, is_active)
    VALUES (v_actor, 'selftest-token-' || clock_timestamp()::text, 'ios', true)
    RETURNING id INTO v_token;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Receipt A', '[SELFTEST] Überfälliges Receipt',
       jsonb_build_object('selftest', 'notification-delivery-receipts'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] Receipt B', '[SELFTEST] Frisches Receipt',
       jsonb_build_object('selftest', 'notification-delivery-receipts'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] Receipt C', '[SELFTEST] Bestätigtes Receipt',
       jsonb_build_object('selftest', 'notification-delivery-receipts'), 'medium');

    SELECT n.id INTO v_stale_notification FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Receipt A';
    SELECT n.id INTO v_fresh_notification FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Receipt B';
    SELECT n.id INTO v_ok_notification FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] Receipt C';

    SELECT d.id INTO v_stale FROM public.notification_deliveries d
    WHERE d.notification_id = v_stale_notification AND d.target_id = v_token;
    SELECT d.id INTO v_fresh FROM public.notification_deliveries d
    WHERE d.notification_id = v_fresh_notification AND d.target_id = v_token;
    SELECT d.id INTO v_ok FROM public.notification_deliveries d
    WHERE d.notification_id = v_ok_notification AND d.target_id = v_token;

    IF v_stale IS NULL OR v_fresh IS NULL OR v_ok IS NULL THEN
      RETURN jsonb_build_object(
        'ok', false,
        'message', 'Für den Testtoken entstanden keine Mobile-Zustellungen.'
      );
    END IF;

    -- Alle drei werden angenommen (Ticket) …
    PERFORM public.claim_notification_deliveries(10, v_stale_notification);
    PERFORM public.finish_notification_delivery(v_stale, 'sent', NULL, 'ok', 'ticket-stale');
    PERFORM public.claim_notification_deliveries(10, v_fresh_notification);
    PERFORM public.finish_notification_delivery(v_fresh, 'sent', NULL, 'ok', 'ticket-fresh');
    PERFORM public.claim_notification_deliveries(10, v_ok_notification);
    PERFORM public.finish_notification_delivery(v_ok, 'sent', NULL, 'ok', 'ticket-ok');

    -- … danach erhält eine ihr Receipt, eine bleibt lange ohne, eine ist frisch.
    PERFORM public.finish_notification_delivery_receipt(v_ok, 'ok');

    UPDATE public.notification_deliveries
    SET sent_at = now() - interval '7 hours'
    WHERE id = v_stale;

    UPDATE public.notification_deliveries
    SET sent_at = now() - interval '2 minutes'
    WHERE id = v_fresh;

    -- Zu kurze Frist wird abgewiesen.
    BEGIN
      PERFORM public.resolve_stale_notification_delivery_receipts(interval '10 minutes');
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_rejected := true;
    END;

    v_checks := v_checks || jsonb_build_object('short_window_rejected', v_rejected);

    v_resolved := public.resolve_stale_notification_delivery_receipts();

    v_checks := v_checks || jsonb_build_object(
      'stale_receipt_resolved', v_resolved >= 1,
      'stale_receipt_unknown',
        coalesce((SELECT d.receipt_status = 'unknown' AND d.receipt_checked_at IS NOT NULL
                  FROM public.notification_deliveries d WHERE d.id = v_stale), false),
      'stale_delivery_stays_sent',
        coalesce((SELECT d.status = 'sent'
                  FROM public.notification_deliveries d WHERE d.id = v_stale), false),
      'fresh_receipt_untouched',
        coalesce((SELECT d.receipt_status = 'pending'
                  FROM public.notification_deliveries d WHERE d.id = v_fresh), false),
      'confirmed_receipt_untouched',
        coalesce((SELECT d.receipt_status = 'ok'
                  FROM public.notification_deliveries d WHERE d.id = v_ok), false)
    );

    -- Der Abruf nimmt die abgeschlossene Zeile nicht mehr mit, die frische schon.
    -- Beides in einem Lauf prüfen: Der Claim setzt receipt_checked_at, ein zweiter
    -- Lauf würde die frische Zeile deshalb ohnehin nicht mehr liefern.
    SELECT
      count(*) FILTER (WHERE r.delivery_id = v_stale),
      count(*) FILTER (WHERE r.delivery_id = v_fresh),
      count(*) FILTER (WHERE r.delivery_id = v_ok)
      INTO v_claimed_stale, v_claimed_fresh, v_claimed
    FROM public.claim_notification_delivery_receipts(100) r;

    v_checks := v_checks || jsonb_build_object(
      'resolved_receipt_not_reclaimed', v_claimed_stale = 0,
      'fresh_receipt_still_claimed', v_claimed_fresh = 1,
      'confirmed_receipt_not_reclaimed', v_claimed = 0
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX065';
  EXCEPTION
    WHEN SQLSTATE 'ZX065' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT NOT EXISTS (
    SELECT 1 FROM jsonb_each(v_checks) WHERE value <> 'true'::jsonb
  ) INTO v_ok_all;

  RETURN jsonb_build_object(
    'ok', coalesce(v_ok_all, false),
    'checks', v_checks,
    'message', CASE
      WHEN coalesce(v_ok_all, false) THEN NULL
      ELSE 'Mindestens eine Prüfung der Receipt-Frist ist fehlgeschlagen.'
    END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_receipt_resolution_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_receipt_resolution_selftest(uuid) TO authenticated;

DROP FUNCTION IF EXISTS private.notification_delivery_receipt_resolution_selftest(uuid);
ALTER FUNCTION public.notification_delivery_receipt_resolution_selftest(uuid) SET SCHEMA private;
CREATE FUNCTION public.notification_delivery_receipt_resolution_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$ SELECT private.notification_delivery_receipt_resolution_selftest(p_tenant); $$;
REVOKE ALL ON FUNCTION private.notification_delivery_receipt_resolution_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.notification_delivery_receipt_resolution_selftest(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.notification_delivery_receipt_resolution_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_receipt_resolution_selftest(uuid) TO authenticated, service_role;