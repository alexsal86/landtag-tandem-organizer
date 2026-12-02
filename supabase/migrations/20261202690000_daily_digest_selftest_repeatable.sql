-- Isolate delivery claims and inspect only the notification containing the test decision.
CREATE OR REPLACE FUNCTION "public"."decision_daily_digest_selftest"("p_tenant" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_recipient uuid;
  v_decision uuid;
  v_later_decision uuid;
  v_question_decision uuid;
  v_question_participant uuid;
  v_morning timestamptz := date_trunc('day', now() AT TIME ZONE 'Europe/Berlin') AT TIME ZONE 'Europe/Berlin' + interval '8 hours';
  v_next_morning timestamptz := v_morning + interval '1 day';
  v_sent integer := 0;
  v_notified boolean := false;
  v_repeat_deliveries integer := 0;
  v_after_disable_notified boolean := false;
  v_question_count integer;
  v_question_age text;
  v_question_included boolean := false;
  v_question_title text;
  v_question_message text;
BEGIN
  IF v_actor IS NULL OR NOT public.is_tenant_member(p_tenant, v_actor) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  SELECT m.user_id INTO v_recipient
  FROM public.user_tenant_memberships m
  WHERE m.tenant_id = p_tenant AND m.user_id <> v_actor AND m.is_active
  ORDER BY m.user_id LIMIT 1;

  IF v_recipient IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Tagesüberblick nicht prüfbar.');
  END IF;

  BEGIN
    -- Every change in this block is rolled back, including preferences and delivery claims.
    PERFORM pg_advisory_xact_lock(hashtext('decision_daily_digest_dispatch'));
    DELETE FROM public.decision_daily_digest_deliveries
    WHERE user_id = v_recipient AND tenant_id = p_tenant
      AND digest_date IN ((v_morning AT TIME ZONE 'Europe/Berlin')::date,
                          (v_next_morning AT TIME ZONE 'Europe/Berlin')::date);
    UPDATE public.user_notification_settings s
    SET quiet_hours_start = NULL, quiet_hours_end = NULL
    FROM public.notification_types t
    WHERE t.id = s.notification_type_id AND t.tenant_id = p_tenant
      AND t.name = 'task_decision_daily_digest' AND s.user_id = v_recipient;

    UPDATE public.decision_notification_preferences
    SET delivery_mode = 'digest', daily_digest_enabled = true, updated_at = now()
    WHERE user_id = v_recipient AND tenant_id = p_tenant;
    IF NOT FOUND THEN
      INSERT INTO public.decision_notification_preferences
        (user_id, tenant_id, delivery_mode, daily_digest_enabled)
      VALUES (v_recipient, p_tenant, 'digest', true);
    END IF;

    INSERT INTO public.task_decisions (title, description, created_by, tenant_id)
    VALUES ('[SELFTEST] Tagesüberblick', '[SELFTEST]', v_actor, p_tenant)
    RETURNING id INTO v_decision;
    INSERT INTO public.task_decision_participants (decision_id, user_id)
    VALUES (v_decision, v_recipient);

    -- Eigene Entscheidung mit einer offenen Rückfrage: Der Ersteller wird im
    -- Tagesüberblick an die unbeantwortete Rückfrage samt Alter erinnert.
    INSERT INTO public.task_decisions (title, description, created_by, tenant_id)
    VALUES ('[SELFTEST] Tagesüberblick Rückfrage', '[SELFTEST]', v_recipient, p_tenant)
    RETURNING id INTO v_question_decision;
    INSERT INTO public.task_decision_participants (decision_id, user_id)
    VALUES (v_question_decision, v_actor)
    RETURNING id INTO v_question_participant;
    INSERT INTO public.task_decision_responses (decision_id, participant_id, response_type, created_at)
    VALUES (v_question_decision, v_question_participant, 'question', v_morning - interval '2 days');

    v_sent := public.dispatch_decision_daily_digests(v_morning);
    SELECT EXISTS (
      SELECT 1 FROM public.notifications n
      JOIN public.notification_types t ON t.id = n.notification_type_id
      WHERE n.user_id = v_recipient AND n.tenant_id = p_tenant
        AND t.name = 'task_decision_daily_digest'
        AND n.data->>'daily_digest' = 'true'
        AND (n.data->>'decision_count')::integer >= 1
        AND n.data->'decision_ids' @> jsonb_build_array(v_decision::text)
    ) INTO v_notified;

    SELECT (max(n.data->>'open_question_count'))::integer,
           max(n.data->>'oldest_question_age_label'),
           max(n.title),
           max(n.message),
           coalesce(bool_or(n.data->'creator_question_decision_ids' @> jsonb_build_array(v_question_decision::text)), false)
      INTO v_question_count, v_question_age, v_question_title, v_question_message, v_question_included
    FROM public.notifications n
    JOIN public.notification_types t ON t.id = n.notification_type_id
    WHERE n.user_id = v_recipient AND n.tenant_id = p_tenant
      AND t.name = 'task_decision_daily_digest'
      AND n.data->>'daily_digest' = 'true'
      AND n.data->'decision_ids' @> jsonb_build_array(v_decision::text);

    PERFORM public.dispatch_decision_daily_digests(v_morning);
    SELECT count(*) INTO v_repeat_deliveries
    FROM public.decision_daily_digest_deliveries
    WHERE user_id = v_recipient AND tenant_id = p_tenant AND digest_date = v_morning::date;

    UPDATE public.decision_notification_preferences
    SET daily_digest_enabled = false
    WHERE user_id = v_recipient AND tenant_id = p_tenant;

    INSERT INTO public.task_decisions (title, description, created_by, tenant_id)
    VALUES ('[SELFTEST] Kein Tagesüberblick', '[SELFTEST]', v_actor, p_tenant)
    RETURNING id INTO v_later_decision;
    INSERT INTO public.task_decision_participants (decision_id, user_id)
    VALUES (v_later_decision, v_recipient);

    PERFORM public.dispatch_decision_daily_digests(v_next_morning);
    v_after_disable_notified := EXISTS (
      SELECT 1 FROM public.notifications n
      JOIN public.notification_types t ON t.id = n.notification_type_id
      WHERE n.user_id = v_recipient AND n.tenant_id = p_tenant
        AND t.name = 'task_decision_daily_digest'
        AND n.data->'decision_ids' @> jsonb_build_array(v_later_decision::text)
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX040';
  EXCEPTION
    WHEN SQLSTATE 'ZX040' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM);
  END;

  RETURN jsonb_build_object(
    'ok', v_notified
      AND v_repeat_deliveries = 1
      AND NOT v_after_disable_notified
      AND v_question_included
      AND v_question_count >= 1
      AND (v_question_count > 1 OR v_question_age = 'seit 2 Tagen')
      AND position('offene Rückfrage' IN coalesce(v_question_title, '')) > 0
      AND position('bitte beantworte sie' IN coalesce(v_question_message, '')) > 0,
    'checks', jsonb_build_object(
      'daily_overview_created', v_notified,
      'no_repeat_same_day', v_repeat_deliveries = 1,
      'disabled_sends_nothing', NOT v_after_disable_notified,
      'creator_question_included', v_question_included,
      'creator_question_count', v_question_count,
      'creator_question_age', v_question_age,
      'created_first_run', v_sent
    )
  );
END;
$$;


