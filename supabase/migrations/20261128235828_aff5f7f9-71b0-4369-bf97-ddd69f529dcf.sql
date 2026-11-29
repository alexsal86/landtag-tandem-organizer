-- Vertraulichkeitsmodus für Push-Meldungen: standardmäßig datensparsam.

CREATE TABLE IF NOT EXISTS public.user_notification_privacy (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'generic'
    CHECK (mode IN ('full', 'generic', 'hidden')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE public.user_notification_privacy FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.user_notification_privacy TO authenticated;
GRANT ALL ON TABLE public.user_notification_privacy TO service_role;
ALTER TABLE public.user_notification_privacy ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_notification_privacy_select_own ON public.user_notification_privacy;
CREATE POLICY user_notification_privacy_select_own
  ON public.user_notification_privacy FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS user_notification_privacy_insert_own ON public.user_notification_privacy;
CREATE POLICY user_notification_privacy_insert_own
  ON public.user_notification_privacy FOR INSERT
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS user_notification_privacy_update_own ON public.user_notification_privacy;
CREATE POLICY user_notification_privacy_update_own
  ON public.user_notification_privacy FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

COMMENT ON TABLE public.user_notification_privacy IS
  'Vertraulichkeitsmodus je Person für Push-Meldungen außerhalb der angemeldeten Sitzung. Ohne Zeile gilt generic (kein Inhalt auf dem Sperrbildschirm).';

DROP TRIGGER IF EXISTS update_user_notification_privacy_updated_at ON public.user_notification_privacy;
CREATE TRIGGER update_user_notification_privacy_updated_at
  BEFORE UPDATE ON public.user_notification_privacy
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.notification_push_text(
  _user_id uuid,
  _title text,
  _message text
)
RETURNS TABLE (title text, message text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  WITH mode AS (
    SELECT coalesce(
      (SELECT p.mode FROM public.user_notification_privacy p WHERE p.user_id = _user_id),
      'generic'
    ) AS value
  )
  SELECT
    CASE WHEN mode.value = 'full' THEN _title ELSE 'Neue Benachrichtigung' END,
    CASE
      WHEN mode.value = 'full' THEN _message
      WHEN mode.value = 'hidden' THEN ''
      ELSE 'Details in der App – bitte nach der Anmeldung öffnen.'
    END
  FROM mode;
$$;
REVOKE ALL ON FUNCTION public.notification_push_text(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notification_push_text(uuid, text, text) TO service_role;

COMMENT ON FUNCTION public.notification_push_text(uuid, text, text) IS
  'Liefert Titel und Text einer Push-Meldung passend zum Vertraulichkeitsmodus der Person: full unverändert, generic neutral, hidden nur Titel. Ohne Einstellung gilt generic.';

CREATE OR REPLACE FUNCTION public.set_notification_privacy_mode(_mode text)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_mode text := lower(btrim(coalesce(_mode, '')));
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Nicht angemeldet' USING ERRCODE = '42501';
  END IF;

  IF v_mode NOT IN ('full', 'generic', 'hidden') THEN
    RAISE EXCEPTION 'Unbekannter Vertraulichkeitsmodus: %', _mode USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.user_notification_privacy AS p (user_id, mode, updated_at)
  VALUES (v_user, v_mode, now())
  ON CONFLICT (user_id) DO UPDATE
    SET mode = excluded.mode,
        updated_at = now();

  RETURN v_mode;
END;
$$;
REVOKE ALL ON FUNCTION public.set_notification_privacy_mode(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_notification_privacy_mode(text) TO authenticated;

COMMENT ON FUNCTION public.set_notification_privacy_mode(text) IS
  'Setzt den Vertraulichkeitsmodus der angemeldeten Person (full, generic, hidden). Jeder andere Wert wird mit 22023 abgewiesen.';

CREATE OR REPLACE FUNCTION public.claim_notification_deliveries(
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
         c.attempts, t.title, t.message, n.priority, coalesce(n.data, '{}'::jsonb),
         c.claim_token
  FROM claimed c
  JOIN public.notifications n ON n.id = c.notification_id
  CROSS JOIN LATERAL public.notification_push_text(c.user_id, n.title, n.message) t;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_notification_deliveries(integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notification_deliveries(integer, uuid) TO service_role;

COMMENT ON FUNCTION public.claim_notification_deliveries(integer, uuid) IS
  'Beansprucht fällige Zustellungen mit neuer Claim-Kennung und liefert Titel und Text bereits nach dem Vertraulichkeitsmodus der Person. Davor prüft sie die Berechtigung erneut.';

-- Selbsttest des Vertraulichkeitsmodus.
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

    v_finish_ok := public.finish_notification_delivery(v_hidden.delivery_id, v_hidden.claim_token, 'sent');
    v_finish_repeat := public.finish_notification_delivery(v_hidden.delivery_id, v_hidden.claim_token, 'sent');

    v_checks := v_checks || jsonb_build_object(
      'claim_token_bookable', v_finish_ok AND NOT v_finish_repeat
    );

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

DROP FUNCTION IF EXISTS private.notification_privacy_mode_selftest(uuid);
ALTER FUNCTION public.notification_privacy_mode_selftest(uuid) SET SCHEMA private;
CREATE FUNCTION public.notification_privacy_mode_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$ SELECT private.notification_privacy_mode_selftest(p_tenant); $$;
REVOKE ALL ON FUNCTION private.notification_privacy_mode_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.notification_privacy_mode_selftest(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.notification_privacy_mode_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_privacy_mode_selftest(uuid) TO authenticated, service_role;