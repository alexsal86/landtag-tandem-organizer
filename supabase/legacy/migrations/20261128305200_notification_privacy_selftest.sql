-- Selbsttest des Vertraulichkeitsmodus.
--
-- Der Test stellt die drei Stufen an derselben Übergabe nach, an der die Kanäle
-- ihre Texte bekommen: ohne Einstellung ist die Anzeige neutral, `full` gibt
-- Titel und Text weiter, `hidden` lässt den Text ganz weg – und die Meldung in
-- der App bleibt in allen Fällen vollständig. Die Transaktion wird
-- zurückgerollt.

CREATE OR REPLACE FUNCTION public.notification_privacy_mode_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_subscription uuid;
  v_notification_default uuid;
  v_notification_full uuid;
  v_notification_hidden uuid;
  v_default record;
  v_full record;
  v_hidden record;
  v_in_app_title text;
  v_in_app_message text;
  v_rejected boolean := false;
  v_finish_ok boolean := false;
  v_finish_repeat boolean := true;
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
      'skipped', 'Kein aktiver Meldungstyp im Büro – Vertraulichkeitsmodus nicht prüfbar.'
    );
  END IF;

  BEGIN
    -- Ausgangslage: keine Einstellung vorhanden (Standardfall).
    DELETE FROM public.user_notification_privacy WHERE user_id = v_actor;

    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh_key, auth_key, is_active)
    VALUES (
      v_actor,
      'https://selftest.invalid/privacy-' || v_actor::text || '-' || clock_timestamp()::text,
      'selftest-p256dh', 'selftest-auth', true
    )
    RETURNING id INTO v_subscription;

    INSERT INTO public.user_notification_settings (user_id, notification_type_id, is_enabled, push_enabled)
    VALUES (v_actor, v_type, true, true)
    ON CONFLICT (user_id, notification_type_id) DO UPDATE
      SET is_enabled = true, push_enabled = true;

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, 'Vertraulich: Kreistagsfraktion', 'Termin mit Frau Meier am Freitag',
       jsonb_build_object('selftest', 'notification-privacy'), 'high')
    RETURNING id INTO v_notification_default;

    INSERT INTO public.notification_deliveries
      (notification_id, tenant_id, user_id, channel, target_id, status, next_attempt_at)
    VALUES (v_notification_default, p_tenant, v_actor, 'web_push', v_subscription, 'pending', now())
    ON CONFLICT (notification_id, channel, target_id) DO NOTHING;

    SELECT c.* INTO v_default
    FROM public.claim_notification_deliveries(10, v_notification_default) c;

    v_checks := v_checks || jsonb_build_object(
      'default_is_neutral',
        v_default.title = 'Neue Benachrichtigung'
        AND coalesce(v_default.message, '') NOT LIKE '%Meier%'
        AND coalesce(v_default.message, '') LIKE '%Anmeldung%',
      'in_app_keeps_content',
        coalesce((SELECT n.title = 'Vertraulich: Kreistagsfraktion'
                    AND n.message = 'Termin mit Frau Meier am Freitag'
                  FROM public.notifications n WHERE n.id = v_notification_default), false)
    );

    -- Bewusste Entscheidung für vollen Text.
    PERFORM public.set_notification_privacy_mode('full');

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, 'Vertraulich: Fraktionssitzung', 'Vorbereitung bis Donnerstag',
       jsonb_build_object('selftest', 'notification-privacy'), 'medium')
    RETURNING id INTO v_notification_full;

    INSERT INTO public.notification_deliveries
      (notification_id, tenant_id, user_id, channel, target_id, status, next_attempt_at)
    VALUES (v_notification_full, p_tenant, v_actor, 'web_push', v_subscription, 'pending', now())
    ON CONFLICT (notification_id, channel, target_id) DO NOTHING;

    SELECT c.* INTO v_full
    FROM public.claim_notification_deliveries(10, v_notification_full) c;

    v_checks := v_checks || jsonb_build_object(
      'full_shows_content',
        v_full.title = 'Vertraulich: Fraktionssitzung'
        AND v_full.message = 'Vorbereitung bis Donnerstag'
    );

    -- Strengster Modus: kein Text.
    PERFORM public.set_notification_privacy_mode('hidden');

    INSERT INTO public.notifications
      (tenant_id, user_id, notification_type_id, title, message, data, priority)
    VALUES
      (p_tenant, v_actor, v_type, 'Vertraulich: Personalie', 'Beförderung von Herrn Schmidt',
       jsonb_build_object('selftest', 'notification-privacy'), 'medium')
    RETURNING id INTO v_notification_hidden;

    INSERT INTO public.notification_deliveries
      (notification_id, tenant_id, user_id, channel, target_id, status, next_attempt_at)
    VALUES (v_notification_hidden, p_tenant, v_actor, 'web_push', v_subscription, 'pending', now())
    ON CONFLICT (notification_id, channel, target_id) DO NOTHING;

    SELECT c.* INTO v_hidden
    FROM public.claim_notification_deliveries(10, v_notification_hidden) c;

    v_checks := v_checks || jsonb_build_object(
      'hidden_without_content',
        v_hidden.title = 'Neue Benachrichtigung'
        AND coalesce(v_hidden.message, '') = ''
        AND coalesce((SELECT n.is_read = false AND n.title = 'Vertraulich: Personalie'
                      FROM public.notifications n WHERE n.id = v_notification_hidden), false)
    );

    -- Die Maskierung darf die Kennung des Zustellversuchs nicht verdrängen:
    -- Ohne sie könnten die Worker ihr Ergebnis nicht mehr verbuchen.
    v_checks := v_checks || jsonb_build_object(
      'claim_token_returned',
        v_default.claim_token IS NOT NULL
        AND v_full.claim_token IS NOT NULL
        AND v_hidden.claim_token IS NOT NULL
        AND v_default.claim_token <> v_full.claim_token
        AND v_full.claim_token <> v_hidden.claim_token,
      'claim_token_stored',
        coalesce((SELECT d.claim_token = v_hidden.claim_token AND d.status = 'processing'
                  FROM public.notification_deliveries d
                  WHERE d.id = v_hidden.delivery_id), false)
    );

    -- Mit der gelieferten Kennung lässt sich das Ergebnis verbuchen, mit einer
    -- bereits verbrauchten nicht mehr.
    v_finish_ok := public.finish_notification_delivery(v_hidden.delivery_id, v_hidden.claim_token, 'sent');
    v_finish_repeat := public.finish_notification_delivery(v_hidden.delivery_id, v_hidden.claim_token, 'sent');

    v_checks := v_checks || jsonb_build_object(
      'claim_token_bookable', v_finish_ok AND NOT v_finish_repeat
    );

    -- Unbekannter Modus wird abgewiesen und ändert nichts.
    BEGIN
      PERFORM public.set_notification_privacy_mode('silent');
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_rejected := true;
    END;

    v_checks := v_checks || jsonb_build_object(
      'invalid_mode_rejected',
        v_rejected
        AND coalesce((SELECT p.mode = 'hidden' AND p.user_id = v_actor
                      FROM public.user_notification_privacy p
                      WHERE p.user_id = v_actor), false)
    );

    SELECT n.title, n.message INTO v_in_app_title, v_in_app_message
    FROM public.notifications n WHERE n.id = v_notification_hidden;

    v_checks := v_checks || jsonb_build_object(
      'in_app_title_intact', v_in_app_title = 'Vertraulich: Personalie',
      'in_app_message_intact', v_in_app_message = 'Beförderung von Herrn Schmidt'
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX072';
  EXCEPTION
    WHEN SQLSTATE 'ZX072' THEN NULL;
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
      ELSE 'Mindestens eine Prüfung des Vertraulichkeitsmodus ist fehlgeschlagen.'
    END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.notification_privacy_mode_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_privacy_mode_selftest(uuid) TO authenticated;
