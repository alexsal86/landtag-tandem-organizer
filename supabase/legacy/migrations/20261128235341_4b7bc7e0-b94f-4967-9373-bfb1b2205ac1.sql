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

-- Selbsttest der Receipt-Versuchskennung.
--
-- Der Test stellt die Fälle nach, in denen bisher ein verspäteter Receipt-Abruf
-- eine abgeschlossene Zustellung überschreiben konnte: doppeltes Verbuchen,
-- abgelöster Abruf, spätes `ok` nach der Frist und spätes `error` nach einem
-- bestätigten Receipt. Geprüft wird, dass nur der laufende Abruf einer offenen
-- Zeile etwas ändert. Die Transaktion wird zurückgerollt.

CREATE OR REPLACE FUNCTION public.notification_delivery_receipt_token_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_token uuid;
  v_notification uuid;
  v_delivery uuid;
  v_notification_b uuid;
  v_delivery_b uuid;
  v_notification_c uuid;
  v_delivery_c uuid;
  v_notification_d uuid;
  v_delivery_d uuid;
  v_notification_e uuid;
  v_delivery_e uuid;
  v_first uuid;
  v_second uuid;
  v_written boolean;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean;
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
      'skipped', 'Kein aktiver Nicht-Entscheidungs-Meldungstyp im Büro – Receipt-Kennung nicht prüfbar.'
    );
  END IF;

  BEGIN
    INSERT INTO public.mobile_push_tokens (user_id, token, platform, is_active)
    VALUES (v_actor, 'selftest-receipt-' || clock_timestamp()::text, 'ios', true)
    RETURNING id INTO v_token;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] RToken A', '[SELFTEST] Doppeltes Receipt',
       jsonb_build_object('selftest', 'notification-delivery-receipt-token'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] RToken B', '[SELFTEST] Abgelöster Abruf',
       jsonb_build_object('selftest', 'notification-delivery-receipt-token'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] RToken C', '[SELFTEST] Spätes ok nach Frist',
       jsonb_build_object('selftest', 'notification-delivery-receipt-token'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] RToken D', '[SELFTEST] Später error nach ok',
       jsonb_build_object('selftest', 'notification-delivery-receipt-token'), 'medium'),
      (p_tenant, v_actor, v_type, '[SELFTEST] RToken E', '[SELFTEST] Noch kein Receipt',
       jsonb_build_object('selftest', 'notification-delivery-receipt-token'), 'medium');

    SELECT n.id INTO v_notification FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] RToken A';
    SELECT n.id INTO v_notification_b FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] RToken B';
    SELECT n.id INTO v_notification_c FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] RToken C';
    SELECT n.id INTO v_notification_d FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] RToken D';
    SELECT n.id INTO v_notification_e FROM public.notifications n
    WHERE n.tenant_id = p_tenant AND n.title = '[SELFTEST] RToken E';

    SELECT d.id INTO v_delivery FROM public.notification_deliveries d
    WHERE d.notification_id = v_notification AND d.target_id = v_token;
    SELECT d.id INTO v_delivery_b FROM public.notification_deliveries d
    WHERE d.notification_id = v_notification_b AND d.target_id = v_token;
    SELECT d.id INTO v_delivery_c FROM public.notification_deliveries d
    WHERE d.notification_id = v_notification_c AND d.target_id = v_token;
    SELECT d.id INTO v_delivery_d FROM public.notification_deliveries d
    WHERE d.notification_id = v_notification_d AND d.target_id = v_token;
    SELECT d.id INTO v_delivery_e FROM public.notification_deliveries d
    WHERE d.notification_id = v_notification_e AND d.target_id = v_token;

    IF v_delivery IS NULL OR v_delivery_b IS NULL OR v_delivery_c IS NULL
       OR v_delivery_d IS NULL OR v_delivery_e IS NULL THEN
      RETURN jsonb_build_object(
        'ok', false,
        'message', 'Für den Testtoken entstanden nicht alle Mobile-Zustellungen.'
      );
    END IF;

    -- Alle fünf werden angenommen (Ticket) und sind damit receipt-offen.
    PERFORM public.claim_notification_deliveries(10, v_notification);
    PERFORM public.finish_notification_delivery(v_delivery, 'sent', NULL, 'ok', 'ticket-a');
    PERFORM public.claim_notification_deliveries(10, v_notification_b);
    PERFORM public.finish_notification_delivery(v_delivery_b, 'sent', NULL, 'ok', 'ticket-b');
    PERFORM public.claim_notification_deliveries(10, v_notification_c);
    PERFORM public.finish_notification_delivery(v_delivery_c, 'sent', NULL, 'ok', 'ticket-c');
    PERFORM public.claim_notification_deliveries(10, v_notification_d);
    PERFORM public.finish_notification_delivery(v_delivery_d, 'sent', NULL, 'ok', 'ticket-d');
    PERFORM public.claim_notification_deliveries(10, v_notification_e);
    PERFORM public.finish_notification_delivery(v_delivery_e, 'sent', NULL, 'ok', 'ticket-e');

    -- Der Abruf wartet eine Minute nach dem Versand; hier wird das Ticket
    -- rückdatiert, damit der Test nicht warten muss.
    UPDATE public.notification_deliveries
    SET sent_at = now() - interval '2 minutes'
    WHERE target_id = v_token
      AND status = 'sent';

    -- A: ein Abruf, ein Ergebnis – und ein zweiter Abschluss ändert nichts.
    SELECT c.receipt_claim_token INTO v_first
    FROM public.claim_notification_delivery_receipts(10, v_delivery) c;

    v_checks := v_checks || jsonb_build_object('claim_returns_receipt_token', v_first IS NOT NULL);

    v_written := public.finish_notification_delivery_receipt(v_delivery, 'ok', NULL, false, v_first);

    v_checks := v_checks || jsonb_build_object(
      'receipt_token_applies',
        v_written
        AND coalesce((SELECT d.receipt_status = 'ok'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery), false)
    );

    v_written := public.finish_notification_delivery_receipt(v_delivery, 'error', 'HTTP 500', false, v_first);

    v_checks := v_checks || jsonb_build_object(
      'receipt_token_consumed',
        v_written = false
        AND coalesce((SELECT d.receipt_status = 'ok'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery), false)
    );

    -- B: der Abruf wird abgelöst; nur die neue Kennung verbucht.
    SELECT c.receipt_claim_token INTO v_first
    FROM public.claim_notification_delivery_receipts(10, v_delivery_b) c;

    UPDATE public.notification_deliveries
    SET receipt_checked_at = now() - interval '10 minutes'
    WHERE id = v_delivery_b;

    SELECT c.receipt_claim_token INTO v_second
    FROM public.claim_notification_delivery_receipts(10, v_delivery_b) c;

    v_checks := v_checks || jsonb_build_object(
      'receipt_token_rotated', v_second IS NOT NULL AND v_second IS DISTINCT FROM v_first
    );

    v_written := public.finish_notification_delivery_receipt(v_delivery_b, 'ok', NULL, false, v_first);

    v_checks := v_checks || jsonb_build_object(
      'stale_receipt_token_rejected',
        v_written = false
        AND coalesce((SELECT d.receipt_status = 'pending' AND d.receipt_claim_token = v_second
                      FROM public.notification_deliveries d WHERE d.id = v_delivery_b), false)
    );

    v_written := public.finish_notification_delivery_receipt(v_delivery_b, 'ok', NULL, false, v_second);

    v_checks := v_checks || jsonb_build_object(
      'current_receipt_token_applies',
        v_written
        AND coalesce((SELECT d.receipt_status = 'ok'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery_b), false)
    );

    -- C: verspätetes ok nach der Frist darf „unknown“ nicht zurücksetzen.
    SELECT c.receipt_claim_token INTO v_first
    FROM public.claim_notification_delivery_receipts(10, v_delivery_c) c;

    UPDATE public.notification_deliveries
    SET sent_at = now() - interval '7 hours'
    WHERE id = v_delivery_c;

    PERFORM public.resolve_stale_notification_delivery_receipts();

    v_written := public.finish_notification_delivery_receipt(v_delivery_c, 'ok', NULL, false, v_first);

    v_checks := v_checks || jsonb_build_object(
      'late_ok_after_unknown_rejected',
        v_written = false
        AND coalesce((SELECT d.receipt_status = 'unknown' AND d.status = 'sent'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery_c), false),
      'unknown_clears_receipt_token',
        coalesce((SELECT d.receipt_claim_token IS NULL
                  FROM public.notification_deliveries d WHERE d.id = v_delivery_c), false)
    );

    -- D: ein später error darf ein bestätigtes Receipt nicht kippen und das
    -- Gerät nicht deaktivieren.
    SELECT c.receipt_claim_token INTO v_first
    FROM public.claim_notification_delivery_receipts(10, v_delivery_d) c;

    PERFORM public.finish_notification_delivery_receipt(v_delivery_d, 'ok', NULL, false, v_first);

    v_written := public.finish_notification_delivery_receipt(
      v_delivery_d, 'error', 'DeviceNotRegistered', true, v_first
    );

    v_checks := v_checks || jsonb_build_object(
      'late_error_after_ok_rejected',
        v_written = false
        AND coalesce((SELECT d.receipt_status = 'ok' AND d.status = 'sent'
                      FROM public.notification_deliveries d WHERE d.id = v_delivery_d), false),
      'rejected_result_keeps_device',
        coalesce((SELECT mt.is_active FROM public.mobile_push_tokens mt WHERE mt.id = v_token), false)
    );

    -- E: „noch kein Receipt“ gilt als verbucht und gibt die Kennung frei.
    SELECT c.receipt_claim_token INTO v_first
    FROM public.claim_notification_delivery_receipts(10, v_delivery_e) c;

    v_written := public.finish_notification_delivery_receipt(v_delivery_e, 'pending', NULL, false, v_first);

    v_checks := v_checks || jsonb_build_object(
      'pending_answer_clears_token',
        v_written
        AND coalesce((SELECT d.receipt_status = 'pending' AND d.receipt_claim_token IS NULL
                      FROM public.notification_deliveries d WHERE d.id = v_delivery_e), false)
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX066';
  EXCEPTION
    WHEN SQLSTATE 'ZX066' THEN NULL;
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
      ELSE 'Mindestens eine Prüfung der Receipt-Kennung ist fehlgeschlagen.'
    END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_receipt_token_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_receipt_token_selftest(uuid) TO authenticated;

DROP FUNCTION IF EXISTS private.notification_delivery_receipt_token_selftest(uuid);
ALTER FUNCTION public.notification_delivery_receipt_token_selftest(uuid) SET SCHEMA private;
CREATE FUNCTION public.notification_delivery_receipt_token_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$ SELECT private.notification_delivery_receipt_token_selftest(p_tenant); $$;
REVOKE ALL ON FUNCTION private.notification_delivery_receipt_token_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.notification_delivery_receipt_token_selftest(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.notification_delivery_receipt_token_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_receipt_token_selftest(uuid) TO authenticated, service_role;