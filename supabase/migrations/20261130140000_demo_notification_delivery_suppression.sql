-- Demo-Testdaten dürfen keine echten Push- oder E-Mail-Zustellungen auslösen.
--
-- Eine verschickte Nachricht lässt sich nicht zurückholen; das Aufräumen der
-- Testdaten kommt dafür immer zu spät. Die Zustell-Outboxen werden deshalb
-- bereits beim Einstellen übersprungen, wenn die Meldung auf eine Zeile aus dem
-- reservierten Demo-ID-Bereich verweist.
--
-- Der Marker liegt auf der Zeile selbst (ihre Primärschlüssel-ID), nicht auf der
-- Meldung: Demo-Zeilen werden im Client ausschließlich mit IDs der Domain
-- `de000000-0000-4000-8000-…` angelegt. `data` der Meldung enthält diese ID
-- (etwa `task_id`, `appointment_id`, `decision_id`), sodass die Prüfung ohne
-- Tabellenwissen auskommt und für jeden Trigger greift.
--
-- Wirkung:
--   * In-App-Meldung: bleibt bestehen und wird über den Aufräumweg entfernt.
--   * Push (notification_deliveries): wird nicht eingereiht.
--   * Entscheidungs-E-Mail (decision_notification_email_dispatches): nicht eingereiht.
-- Echte Meldungen sind nicht betroffen: Ihre IDs liegen außerhalb des
-- reservierten Bereichs, die Prüfung ist rein lesend und ändert keine Zeile.
--
-- Die beiden Trigger-Rümpfe sind unverändert aus dem Live-Schema übernommen
-- (supabase/migrations/20261130110000_live_schema_baseline.sql), damit diese
-- Migration die dort geltende Zustellpolitik nicht auf einen älteren Stand
-- zurücksetzt. Geändert ist ausschließlich der Demo-Vorlauf am Anfang.

CREATE OR REPLACE FUNCTION public.is_demo_entity_id(p_value text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT p_value ~* '^de000000-0000-4000-8000-[0-9a-f]{12}$';
$$;

COMMENT ON FUNCTION public.is_demo_entity_id(text) IS
  'Erkennt die reservierte Demo-ID-Domain der Testdaten-Verwaltung; dient der Zustellunterdrückung und dem Aufräumen.';

CREATE OR REPLACE FUNCTION public.notification_references_demo_data(p_data jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT coalesce(
    jsonb_typeof(p_data) = 'object'
    AND EXISTS (
      SELECT 1
      FROM jsonb_each_text(p_data) AS field(key, value)
      WHERE public.is_demo_entity_id(field.value)
    ),
    false
  );
$$;

COMMENT ON FUNCTION public.notification_references_demo_data(jsonb) IS
  'Meldet, ob die Meldungsdaten auf eine Zeile aus dem reservierten Demo-ID-Bereich verweisen.';

-- Nur intern für die Zustell-Trigger; keine Client-Aufrufe.
REVOKE ALL ON FUNCTION public.is_demo_entity_id(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notification_references_demo_data(jsonb) FROM PUBLIC, anon, authenticated;

-- ── Push-Outbox ───────────────────────────────────────────────────────────
-- Rumpf wie im Live-Schema (Entscheidungs-Meldungen nutzen die
-- decision_*-Politik, Sofortversand über notification_delivery_is_urgent).

CREATE OR REPLACE FUNCTION public.enqueue_notification_deliveries()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_type_name text;
  v_tenant uuid;
  v_mode text;
  v_push_enabled boolean;
  v_is_enabled boolean;
  v_until timestamptz;
  v_has_web boolean;
  v_has_mobile boolean;
  v_web_rows integer := 0;
  v_mobile_rows integer := 0;
BEGIN
  -- Demo-Testdaten: keine echten Push-Zustellungen einreihen.
  IF public.notification_references_demo_data(NEW.data) THEN
    RETURN NEW;
  END IF;

  SELECT nt.name, nt.tenant_id
    INTO v_type_name, v_tenant
  FROM public.notification_types nt
  WHERE nt.id = NEW.notification_type_id;

  v_tenant := coalesce(v_tenant, NEW.tenant_id);

  IF v_tenant IS NULL THEN
    RETURN NEW;
  END IF;

  -- Entscheidungs-Meldungen behalten ihre persönlichen Einstellungen, die
  -- Zustellfrequenz und die Ruhezeiten. Hier wird nur entschieden, ob eine
  -- Zustellzeile entsteht; gesendet wird später.
  IF v_type_name LIKE 'task_decision_%' THEN
    SELECT s.push_enabled, s.is_enabled
      INTO v_push_enabled, v_is_enabled
    FROM public.user_notification_settings s
    WHERE s.user_id = NEW.user_id
      AND s.notification_type_id = NEW.notification_type_id
    LIMIT 1;

    IF coalesce(v_push_enabled, false) = false OR coalesce(v_is_enabled, false) = false THEN
      RETURN NEW;
    END IF;

    IF NOT public.decision_push_allowed(NEW.user_id, v_tenant, v_type_name, now()) THEN
      -- Nur echte Ruhezeit-Fälle zurückstellen. Bei "gebündelt"/"aus" werden
      -- Einzelmeldungen absichtlich nicht gepusht; der Digest übernimmt das.
      IF public.decision_quiet_hours_active(NEW.user_id, v_tenant, v_type_name, now()) THEN
        SELECT p.delivery_mode INTO v_mode
        FROM public.decision_notification_preferences p
        WHERE p.user_id = NEW.user_id AND p.tenant_id = v_tenant;

        IF v_type_name IN (
             'task_decision_digest',
             'task_decision_mention',
             'task_decision_deadline_reminder',
             'task_decision_daily_digest',
             'task_decision_deadline_changed',
             'task_decision_withdrawn',
             'task_decision_trigger_alert'
           )
           OR coalesce(v_mode, 'immediate') = 'immediate' THEN
          SELECT EXISTS (
            SELECT 1 FROM public.push_subscriptions ps
            WHERE ps.user_id = NEW.user_id AND ps.is_active
          ) INTO v_has_web;
          SELECT EXISTS (
            SELECT 1 FROM public.mobile_push_tokens mt
            WHERE mt.user_id = NEW.user_id AND mt.is_active
          ) INTO v_has_mobile;

          IF v_has_web OR v_has_mobile THEN
            v_until := public.decision_quiet_hours_end_at(NEW.user_id, v_tenant, v_type_name, now());
            IF v_until IS NOT NULL THEN
              UPDATE public.notifications
              SET push_deferred_until = v_until
              WHERE id = NEW.id;
            END IF;
          END IF;
        END IF;
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  INSERT INTO public.notification_deliveries (notification_id, tenant_id, user_id, channel, target_id)
  SELECT NEW.id, v_tenant, NEW.user_id, 'web_push', ps.id
  FROM public.push_subscriptions ps
  WHERE ps.user_id = NEW.user_id AND ps.is_active
  ON CONFLICT (notification_id, channel, target_id) DO NOTHING;
  GET DIAGNOSTICS v_web_rows = ROW_COUNT;

  INSERT INTO public.notification_deliveries (notification_id, tenant_id, user_id, channel, target_id)
  SELECT NEW.id, v_tenant, NEW.user_id, 'mobile_push', mt.id
  FROM public.mobile_push_tokens mt
  WHERE mt.user_id = NEW.user_id AND mt.is_active
  ON CONFLICT (notification_id, channel, target_id) DO NOTHING;
  GET DIAGNOSTICS v_mobile_rows = ROW_COUNT;

  -- Kritische Meldung: sofort anstoßen statt auf den Minutenlauf zu warten.
  IF public.notification_delivery_is_urgent(v_type_name)
     AND (v_web_rows + v_mobile_rows) > 0 THEN
    UPDATE public.notification_deliveries d
    SET dispatch_requested_at = now()
    WHERE d.notification_id = NEW.id
      AND d.dispatch_requested_at IS NULL;

    PERFORM public.request_notification_delivery_dispatch(NEW.id);
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Eine Störung der Outbox darf die Meldung selbst nicht verhindern; sie bleibt
  -- in der Inbox sichtbar und wird im Postgres-Log gemeldet.
  RAISE WARNING 'Zustell-Outbox (%) fehlgeschlagen: %', TG_NAME, SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_notification_deliveries() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.enqueue_notification_deliveries() IS
  'Stellt Push-Zustellungen ein (Live-Politik inklusive Entscheidungs-Sonderregeln). Meldungen zu Demo-Testdaten werden nicht eingereiht.';

-- ── Entscheidungs-E-Mail ──────────────────────────────────────────────────
-- Rumpf wie im Live-Schema.

CREATE OR REPLACE FUNCTION public.enqueue_decision_notification_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_type text;
  v_email_enabled boolean;
  v_is_enabled boolean;
  v_mode text;
  v_decision uuid;
  v_creator_result boolean := false;
  v_defer timestamptz;
BEGIN
  -- Demo-Testdaten: keine echten E-Mails einreihen.
  IF public.notification_references_demo_data(NEW.data) THEN
    RETURN NEW;
  END IF;

  SELECT nt.name INTO v_type
  FROM public.notification_types nt
  WHERE nt.id = NEW.notification_type_id;

  IF v_type IS NULL OR v_type NOT LIKE 'task_decision_%' THEN
    RETURN NEW;
  END IF;

  SELECT s.email_enabled, s.is_enabled
    INTO v_email_enabled, v_is_enabled
  FROM public.user_notification_settings s
  WHERE s.user_id = NEW.user_id
    AND s.notification_type_id = NEW.notification_type_id
  LIMIT 1;

  IF coalesce(v_email_enabled, false) = false OR coalesce(v_is_enabled, false) = false THEN
    RETURN NEW;
  END IF;

  -- Gebündelte Typen folgen der Zustellfrequenz; Sofort-Typen (Frist, Rückzug,
  -- Erwähnung, Digest, Tagesüberblick) gehen unabhängig davon per E-Mail.
  IF v_type NOT IN (
       'task_decision_deadline_changed',
       'task_decision_withdrawn',
       'task_decision_trigger_alert',
       'task_decision_mention',
       'task_decision_deadline_reminder',
       'task_decision_daily_digest',
       'task_decision_digest'
     ) THEN
    IF v_type = 'task_decision_completed' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.task_decisions d
        WHERE d.id::text = NEW.data->>'decision_id'
          AND d.created_by = NEW.user_id
      ) INTO v_creator_result;
    END IF;

    SELECT p.delivery_mode INTO v_mode
    FROM public.decision_notification_preferences p
    WHERE p.user_id = NEW.user_id AND p.tenant_id = NEW.tenant_id;

    IF coalesce(v_mode, 'immediate') IN ('off', 'digest') AND NOT v_creator_result THEN
      RETURN NEW;
    END IF;
  END IF;

  BEGIN
    v_decision := nullif(NEW.data->>'decision_id', '')::uuid;
  EXCEPTION WHEN OTHERS THEN
    v_decision := NULL;
  END;

  v_defer := public.decision_quiet_hours_end_at(NEW.user_id, NEW.tenant_id, v_type, now());

  INSERT INTO public.decision_notification_email_dispatches
    (notification_id, decision_id, tenant_id, user_id, defer_until)
  VALUES (NEW.id, v_decision, NEW.tenant_id, NEW.user_id, v_defer)
  ON CONFLICT (notification_id) DO NOTHING;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'E-Mail-Versand für Meldung % konnte nicht eingestellt werden: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_decision_notification_email() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.enqueue_decision_notification_email() IS
  'Stellt E-Mail-Aufträge für Entscheidungs-Meldungen ein, wenn die Person E-Mail aktiviert hat. Meldungen zu Demo-Testdaten werden nicht eingereiht.';
