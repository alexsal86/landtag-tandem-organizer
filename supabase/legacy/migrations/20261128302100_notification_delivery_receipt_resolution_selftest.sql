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
