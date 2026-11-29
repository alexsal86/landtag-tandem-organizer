-- Selbsttest der Pflichtkennung beim Verbuchen.
-- Geprüft wird, dass die drei Verbuchungsfunktionen die Kennung als zweiten
-- Pflichtparameter führen, dass ein Aufruf mit `NULL` mit `22023` abgewiesen
-- wird und die Zeile unverändert bleibt, dass eine fremde Kennung `false`
-- liefert und ebenfalls nichts ändert – und dass der laufende Versuch mit
-- seiner Kennung weiterhin normal verbucht. Die Transaktion wird zurückgerollt.

CREATE OR REPLACE FUNCTION public.notification_delivery_token_required_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_subscription uuid;
  v_token uuid;
  v_notification uuid;
  v_email_notification uuid;
  v_web_delivery uuid;
  v_mobile_delivery uuid;
  v_email_dispatch uuid;
  v_delivery_token uuid;
  v_mobile_token uuid;
  v_email_token uuid;
  v_receipt_token uuid;
  v_written boolean;
  v_rejected boolean;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean;
BEGIN
  IF v_actor IS NULL OR NOT public.is_tenant_member(p_tenant, v_actor) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  SELECT t.id INTO v_type
  FROM public.notification_types t
  WHERE t.tenant_id = p_tenant
    AND t.is_active
    AND t.name NOT LIKE 'task_decision_%'
  ORDER BY t.name
  LIMIT 1;

  IF v_type IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Kein aktiver Meldungstyp im Büro – Pflichtkennung nicht prüfbar.'
    );
  END IF;

  v_checks := v_checks || jsonb_build_object(
    'delivery_token_is_required_parameter',
      coalesce((
        SELECT p.proargnames[2] = '_claim_token' AND p.proargnames[1] = '_delivery_id'
        FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace
          AND p.proname = 'finish_notification_delivery'
          AND p.pronargs = 6
      ), false),
    'email_token_is_required_parameter',
      coalesce((
        SELECT p.proargnames[2] = '_claim_token' AND p.proargnames[1] = '_dispatch_id'
        FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace
          AND p.proname = 'finish_decision_notification_email_dispatch'
          AND p.pronargs = 4
      ), false),
    'receipt_token_is_required_parameter',
      coalesce((
        SELECT p.proargnames[2] = '_receipt_token' AND p.proargnames[1] = '_delivery_id'
        FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace
          AND p.proname = 'finish_notification_delivery_receipt'
          AND p.pronargs = 5
      ), false)
  );

  BEGIN
    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh_key, auth_key, is_active)
    VALUES (
      v_actor,
      'https://selftest.invalid/token-' || v_actor::text || '-' || clock_timestamp()::text,
      'selftest-p256dh', 'selftest-auth', true
    )
    RETURNING id INTO v_subscription;

    INSERT INTO public.mobile_push_tokens (user_id, token, platform, is_active)
    VALUES (v_actor, 'selftest-token-' || v_actor::text || '-' || clock_timestamp()::text, 'android', true)
    RETURNING id INTO v_token;

    INSERT INTO public.user_notification_settings (user_id, notification_type_id, is_enabled, push_enabled)
    VALUES (v_actor, v_type, true, true)
    ON CONFLICT (user_id, notification_type_id) DO UPDATE
      SET is_enabled = true, push_enabled = true;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Pflichtkennung', '[SELFTEST] Zustellung',
       jsonb_build_object('selftest', 'notification-delivery-token-required'), 'medium')
    RETURNING id INTO v_notification;

    INSERT INTO public.notification_deliveries
      (notification_id, tenant_id, user_id, channel, target_id, status, next_attempt_at)
    VALUES
      (v_notification, p_tenant, v_actor, 'web_push', v_subscription, 'pending', now()),
      (v_notification, p_tenant, v_actor, 'mobile_push', v_token, 'pending', now())
    ON CONFLICT (notification_id, channel, target_id) DO NOTHING;

    SELECT c.delivery_id, c.claim_token INTO v_web_delivery, v_delivery_token
    FROM public.claim_notification_deliveries(10, v_notification) c
    WHERE c.channel = 'web_push';

    SELECT c.id INTO v_mobile_delivery
    FROM public.notification_deliveries c
    WHERE c.notification_id = v_notification AND c.channel = 'mobile_push';

    v_checks := v_checks || jsonb_build_object(
      'claimed_with_token',
        v_web_delivery IS NOT NULL AND v_delivery_token IS NOT NULL
    );

    v_rejected := false;
    BEGIN
      PERFORM public.finish_notification_delivery(v_web_delivery, NULL, 'sent');
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_rejected := true;
    END;

    v_checks := v_checks || jsonb_build_object(
      'missing_token_rejected',
        v_rejected
        AND coalesce((SELECT d.status = 'processing' AND d.claim_token = v_delivery_token
                        AND d.sent_at IS NULL
                      FROM public.notification_deliveries d WHERE d.id = v_web_delivery), false)
    );

    v_written := public.finish_notification_delivery(v_web_delivery, gen_random_uuid(), 'sent');

    v_checks := v_checks || jsonb_build_object(
      'wrong_token_rejected',
        v_written = false
        AND coalesce((SELECT d.status = 'processing' AND d.claim_token = v_delivery_token
                      FROM public.notification_deliveries d WHERE d.id = v_web_delivery), false)
    );

    v_written := public.finish_notification_delivery(v_web_delivery, v_delivery_token, 'sent');

    v_checks := v_checks || jsonb_build_object(
      'own_token_books',
        v_written
        AND coalesce((SELECT d.status = 'sent' AND d.claim_token IS NULL
                      FROM public.notification_deliveries d WHERE d.id = v_web_delivery), false)
    );

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, '[SELFTEST] Pflichtkennung Mail', '[SELFTEST] E-Mail offen',
       jsonb_build_object('selftest', 'notification-delivery-token-required'), 'medium')
    RETURNING id INTO v_email_notification;

    INSERT INTO public.decision_notification_email_dispatches
      (notification_id, tenant_id, user_id, status, attempts)
    VALUES (v_email_notification, p_tenant, v_actor, 'pending', 0)
    ON CONFLICT (notification_id) DO NOTHING;

    SELECT c.dispatch_id, c.claim_token INTO v_email_dispatch, v_email_token
    FROM public.claim_decision_notification_email_dispatches(50) c
    WHERE c.notification_id = v_email_notification;

    v_rejected := false;
    BEGIN
      PERFORM public.finish_decision_notification_email_dispatch(v_email_dispatch, NULL, 'sent');
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_rejected := true;
    END;

    v_checks := v_checks || jsonb_build_object(
      'missing_token_rejected_email',
        v_email_dispatch IS NOT NULL
        AND v_rejected
        AND coalesce((SELECT d.status = 'processing' AND d.claim_token = v_email_token
                      FROM public.decision_notification_email_dispatches d
                      WHERE d.id = v_email_dispatch), false)
    );

    SELECT d.claim_token INTO v_mobile_token
    FROM public.notification_deliveries d
    WHERE d.id = v_mobile_delivery;

    PERFORM public.finish_notification_delivery(
      v_mobile_delivery, v_mobile_token, 'sent', NULL, 'ok', 'ticket-token-required'
    );

    UPDATE public.notification_deliveries
    SET sent_at = now() - interval '2 minutes'
    WHERE id = v_mobile_delivery;

    SELECT c.receipt_claim_token INTO v_receipt_token
    FROM public.claim_notification_delivery_receipts(10, v_mobile_delivery) c;

    v_rejected := false;
    BEGIN
      PERFORM public.finish_notification_delivery_receipt(v_mobile_delivery, NULL, 'ok');
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_rejected := true;
    END;

    v_checks := v_checks || jsonb_build_object(
      'missing_token_rejected_receipt',
        v_receipt_token IS NOT NULL
        AND v_rejected
        AND coalesce((SELECT d.receipt_status = 'pending' AND d.receipt_claim_token = v_receipt_token
                      FROM public.notification_deliveries d WHERE d.id = v_mobile_delivery), false)
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX071';
  EXCEPTION
    WHEN SQLSTATE 'ZX071' THEN NULL;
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
      ELSE 'Mindestens eine Prüfung der Pflichtkennung ist fehlgeschlagen.'
    END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_token_required_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_token_required_selftest(uuid) TO authenticated;

DROP FUNCTION IF EXISTS private.notification_delivery_token_required_selftest(uuid);
ALTER FUNCTION public.notification_delivery_token_required_selftest(uuid) SET SCHEMA private;
CREATE FUNCTION public.notification_delivery_token_required_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$ SELECT private.notification_delivery_token_required_selftest(p_tenant); $$;
REVOKE ALL ON FUNCTION private.notification_delivery_token_required_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.notification_delivery_token_required_selftest(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.notification_delivery_token_required_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_token_required_selftest(uuid) TO authenticated, service_role;