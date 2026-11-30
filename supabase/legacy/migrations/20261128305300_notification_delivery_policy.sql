-- Eine zentrale Zustellrichtlinie für Push-Meldungen aller Fachbereiche.
--
-- Bisher galten Ruhezeiten und die Zustellfrequenz nur für Meldungen mit dem
-- Präfix `task_decision_`. Aufgaben-, Vorgangs-, Termin-, Personal- oder
-- Workflow-Meldungen gingen unabhängig von den gespeicherten Ruhezeiten raus,
-- und `push_enabled` wurde außerhalb der Entscheidungen gar nicht geprüft.
-- Zwei Personen mit derselben Einstellung bekamen damit je nach Fachbereich
-- unterschiedliches Verhalten.
--
-- Ab jetzt gilt:
--   1. `notification_delivery_type_is_critical` ist die einzige Liste der
--      begründeten Ausnahmen. Kritische Meldungen (Frist, Friständerung,
--      Rückzug, Alarm) werden sofort zugestellt und nie zurückgestellt.
--   2. `notification_quiet_hours_window` löst die Ruhezeit je Person und
--      Mandant auf: eine Einstellung am Meldungstyp gilt genau für ihn; fehlt
--      sie, gilt die zuletzt gespeicherte Ruhezeit der Person im Mandanten.
--      Ohne gespeicherte Ruhezeit gibt es keine Ruhezeit (die Oberfläche
--      speichert beim ersten Sichern 22:00–08:00).
--   3. `notification_push_allowed` beantwortet für jeden Typ, ob jetzt gepusht
--      werden darf: kritische Typen immer, Entscheidungs-Meldungen zusätzlich
--      nach ihrer Zustellfrequenz, alle übrigen nach der Ruhezeit.
--   4. Einstellen (`enqueue_notification_deliveries`), erneute Prüfung vor dem
--      Versuch (`notification_delivery_verdict`) und Nachholen
--      (`dispatch_deferred_notification_pushes`) nutzen ausschließlich diese
--      Funktionen. Ein Fachbereich kann die Regel damit nicht mehr umgehen.
--   5. Die bisherigen Namen `decision_quiet_hours_active`,
--      `decision_quiet_hours_end_at`, `decision_push_allowed` und
--      `notification_delivery_is_urgent` bleiben als Weiterleitungen erhalten,
--      damit bestehende Aufrufer und Selbsttests unverändert funktionieren.
--
-- Bewusst unverändert: Die Meldung in der Inbox entsteht weiterhin; die
-- Richtlinie entscheidet nur über die Zustellung an ein Gerät. Die
-- Zustellfrequenz (`immediate`/`digest`/`off`) bleibt eine Entscheidungs-
-- Einstellung, weil nur dort gebündelt wird.

-- ── Kritische Ausnahmen ───────────────────────────────────────────────────
-- Diese Liste ist die einzige Stelle, an der eine Meldung die Ruhezeit
-- umgehen darf. Ein weiterer Typ braucht eine Migration mit Begründung und
-- einen Selbsttest; er darf nicht implizit über Priorität oder Fachbereich
-- „kritisch“ werden.

CREATE OR REPLACE FUNCTION public.notification_delivery_type_is_critical(_type_name text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT coalesce(_type_name IN (
    'task_decision_deadline_reminder',  -- Frist läuft bald ab
    'task_decision_deadline_changed',   -- Frist wurde verschoben
    'task_decision_withdrawn',          -- Entscheidung zurückgezogen
    'task_decision_trigger_alert'       -- ausgelöster Alarm
  ), false);
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_type_is_critical(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_type_is_critical(text) TO authenticated, service_role;

COMMENT ON FUNCTION public.notification_delivery_type_is_critical(text) IS
  'Einzige Liste der begründeten Ausnahmen: Frist, Friständerung, Rückzug und Alarm werden sofort zugestellt und von keiner Ruhezeit zurückgestellt.';

-- Der bisherige Name bleibt als Weiterleitung bestehen (Dokumentation,
-- Zustelllage und Selbsttests nennen ihn).
CREATE OR REPLACE FUNCTION public.notification_delivery_is_urgent(_type_name text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT public.notification_delivery_type_is_critical(_type_name);
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_is_urgent(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_is_urgent(text) TO authenticated, service_role;

COMMENT ON FUNCTION public.notification_delivery_is_urgent(text) IS
  'Weiterleitung auf notification_delivery_type_is_critical: kritische Typen werden sofort angestoßen und von Ruhezeiten ausgenommen.';

-- ── Ruhezeit-Fenster ──────────────────────────────────────────────────────
-- Liefert höchstens eine Zeile. Keine Zeile heißt: keine Ruhezeit. Die
-- Einstellung am konkreten Typ hat Vorrang; sonst gilt die zuletzt geänderte
-- Ruhezeit derselben Person im Mandanten, damit eine einmal gespeicherte
-- Ruhezeit in jedem Fachbereich wirkt – auch für neu hinzugekommene Typen.

CREATE OR REPLACE FUNCTION public.notification_quiet_hours_window(
  _user_id uuid,
  _tenant_id uuid,
  _type_name text
)
RETURNS TABLE (starts_at time, ends_at time, resolved_from text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_start time;
  v_end time;
  v_source text;
BEGIN
  IF public.notification_delivery_type_is_critical(_type_name) THEN
    RETURN;
  END IF;

  SELECT s.quiet_hours_start, s.quiet_hours_end
    INTO v_start, v_end
  FROM public.user_notification_settings s
  JOIN public.notification_types t ON t.id = s.notification_type_id
  WHERE s.user_id = _user_id
    AND t.tenant_id = _tenant_id
    AND t.name = _type_name
    AND s.quiet_hours_start IS NOT NULL
    AND s.quiet_hours_end IS NOT NULL
  LIMIT 1;

  IF v_start IS NOT NULL AND v_end IS NOT NULL THEN
    v_source := 'type';
  ELSE
    SELECT s.quiet_hours_start, s.quiet_hours_end
      INTO v_start, v_end
    FROM public.user_notification_settings s
    JOIN public.notification_types t ON t.id = s.notification_type_id
    WHERE s.user_id = _user_id
      AND t.tenant_id = _tenant_id
      AND s.quiet_hours_start IS NOT NULL
      AND s.quiet_hours_end IS NOT NULL
    ORDER BY s.updated_at DESC
    LIMIT 1;
    v_source := 'person';
  END IF;

  IF v_start IS NULL OR v_end IS NULL OR v_start = v_end THEN
    RETURN;
  END IF;

  RETURN QUERY SELECT v_start, v_end, v_source;
END;
$$;
REVOKE ALL ON FUNCTION public.notification_quiet_hours_window(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_quiet_hours_window(uuid, uuid, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.notification_quiet_hours_window(uuid, uuid, text) IS
  'Löst die Ruhezeit je Person, Mandant und Meldungstyp auf: Typ-Einstellung vor der zuletzt gespeicherten Ruhezeit der Person. Kritische Typen haben keine Ruhezeit.';

CREATE OR REPLACE FUNCTION public.notification_quiet_hours_active(
  _user_id uuid,
  _tenant_id uuid,
  _type_name text,
  _at timestamptz DEFAULT now()
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_start time;
  v_end time;
  v_local time;
BEGIN
  SELECT w.starts_at, w.ends_at INTO v_start, v_end
  FROM public.notification_quiet_hours_window(_user_id, _tenant_id, _type_name) w;

  IF v_start IS NULL OR v_end IS NULL THEN
    RETURN false;
  END IF;

  v_local := (_at AT TIME ZONE 'Europe/Berlin')::time;
  IF v_start < v_end THEN
    RETURN v_local >= v_start AND v_local < v_end;
  END IF;
  RETURN v_local >= v_start OR v_local < v_end;
END;
$$;
REVOKE ALL ON FUNCTION public.notification_quiet_hours_active(uuid, uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_quiet_hours_active(uuid, uuid, text, timestamptz) TO authenticated, service_role;

COMMENT ON FUNCTION public.notification_quiet_hours_active(uuid, uuid, text, timestamptz) IS
  'Prüft in Berliner Zeit, ob für diese Person und diesen Meldungstyp gerade Ruhezeit gilt. Kritische Typen und Typen ohne gespeicherte Ruhezeit sind nie blockiert.';

CREATE OR REPLACE FUNCTION public.notification_quiet_hours_end_at(
  _user_id uuid,
  _tenant_id uuid,
  _type_name text,
  _at timestamptz DEFAULT now()
)
RETURNS timestamptz
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_start time;
  v_end time;
  v_local timestamp;
BEGIN
  SELECT w.starts_at, w.ends_at INTO v_start, v_end
  FROM public.notification_quiet_hours_window(_user_id, _tenant_id, _type_name) w;

  IF v_start IS NULL OR v_end IS NULL THEN
    RETURN NULL;
  END IF;

  v_local := _at AT TIME ZONE 'Europe/Berlin';
  IF v_start < v_end THEN
    IF v_local::time >= v_start AND v_local::time < v_end THEN
      RETURN (v_local::date + v_end) AT TIME ZONE 'Europe/Berlin';
    END IF;
  ELSE
    IF v_local::time >= v_start THEN
      RETURN ((v_local::date + 1) + v_end) AT TIME ZONE 'Europe/Berlin';
    ELSIF v_local::time < v_end THEN
      RETURN (v_local::date + v_end) AT TIME ZONE 'Europe/Berlin';
    END IF;
  END IF;

  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.notification_quiet_hours_end_at(uuid, uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_quiet_hours_end_at(uuid, uuid, text, timestamptz) TO authenticated, service_role;

COMMENT ON FUNCTION public.notification_quiet_hours_end_at(uuid, uuid, text, timestamptz) IS
  'Zeitpunkt des Endes der laufenden Ruhezeit in Berliner Zeit; NULL außerhalb einer Ruhezeit und für kritische Typen.';

-- ── Zustellentscheidung ───────────────────────────────────────────────────
-- Eine Funktion für alle Fachbereiche. Die Zustellfrequenz betrifft nur
-- Entscheidungs-Meldungen; Ruhezeiten gelten überall, außer für die
-- begründeten Ausnahmen.

CREATE OR REPLACE FUNCTION public.notification_delivery_mode(
  _user_id uuid,
  _tenant_id uuid,
  _type_name text
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_mode text;
BEGIN
  IF coalesce(_type_name, '') NOT LIKE 'task_decision_%' THEN
    RETURN 'immediate';
  END IF;

  SELECT p.delivery_mode INTO v_mode
  FROM public.decision_notification_preferences p
  WHERE p.user_id = _user_id
    AND p.tenant_id = _tenant_id;

  RETURN coalesce(v_mode, 'immediate');
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_mode(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_mode(uuid, uuid, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.notification_delivery_mode(uuid, uuid, text) IS
  'Zustellfrequenz je Person und Mandant. Nur Entscheidungs-Meldungen kennen digest/off; alle anderen Fachbereiche sind sofort.';

CREATE OR REPLACE FUNCTION public.notification_push_allowed(
  _user_id uuid,
  _tenant_id uuid,
  _type_name text,
  _at timestamptz DEFAULT now()
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  -- Begründete Ausnahme: Fristen, Änderungen, Rückzüge und Alarme dürfen nicht
  -- bis zum Morgen warten.
  IF public.notification_delivery_type_is_critical(_type_name) THEN
    RETURN true;
  END IF;

  -- Der Digest und direkte Erwähnungen sind von der Frequenz ausgenommen; die
  -- Ruhezeit gilt für sie weiterhin, weil sie nur einmal zugestellt werden.
  IF coalesce(_type_name, '') LIKE 'task_decision_%'
     AND _type_name NOT IN (
       'task_decision_digest',
       'task_decision_mention',
       'task_decision_deadline_reminder'
     ) THEN
    IF public.notification_delivery_mode(_user_id, _tenant_id, _type_name) IN ('off', 'digest') THEN
      RETURN false;
    END IF;
  END IF;

  RETURN NOT public.notification_quiet_hours_active(_user_id, _tenant_id, _type_name, _at);
END;
$$;
REVOKE ALL ON FUNCTION public.notification_push_allowed(uuid, uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_push_allowed(uuid, uuid, text, timestamptz) TO authenticated, service_role;

COMMENT ON FUNCTION public.notification_push_allowed(uuid, uuid, text, timestamptz) IS
  'Zentrale Zustellentscheidung für alle Fachbereiche: kritische Typen immer, Entscheidungs-Meldungen zusätzlich nach Zustellfrequenz, alle übrigen nach der Ruhezeit.';

-- ── Weiterleitungen der bisherigen Namen ─────────────────────────────────

CREATE OR REPLACE FUNCTION public.decision_quiet_hours_active(
  _user_id uuid, _tenant_id uuid, _type_name text, _at timestamptz DEFAULT now()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT public.notification_quiet_hours_active(_user_id, _tenant_id, _type_name, _at);
$$;
REVOKE ALL ON FUNCTION public.decision_quiet_hours_active(uuid, uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decision_quiet_hours_active(uuid, uuid, text, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.decision_quiet_hours_end_at(
  _user_id uuid, _tenant_id uuid, _type_name text, _at timestamptz DEFAULT now()
)
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT public.notification_quiet_hours_end_at(_user_id, _tenant_id, _type_name, _at);
$$;
REVOKE ALL ON FUNCTION public.decision_quiet_hours_end_at(uuid, uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decision_quiet_hours_end_at(uuid, uuid, text, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.decision_push_allowed(
  _user_id uuid, _tenant_id uuid, _type_name text, _at timestamptz DEFAULT now()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT public.notification_push_allowed(_user_id, _tenant_id, _type_name, _at);
$$;
REVOKE ALL ON FUNCTION public.decision_push_allowed(uuid, uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decision_push_allowed(uuid, uuid, text, timestamptz) TO authenticated;

-- ── Einstellen ────────────────────────────────────────────────────────────
-- Die Prüfung gilt jetzt für jeden Meldungstyp: persönliche Einstellungen,
-- Ruhezeit und (nur bei Entscheidungen) die Zustellfrequenz. Die Auswahl der
-- Zielgeräte und der Sofort-Anstoß für kritische Meldungen bleiben unverändert.

CREATE OR REPLACE FUNCTION public.enqueue_notification_deliveries()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_type_name text;
  v_tenant uuid;
  v_push_enabled boolean;
  v_is_enabled boolean;
  v_until timestamptz;
  v_has_targets boolean;
  v_web_rows integer := 0;
  v_mobile_rows integer := 0;
BEGIN
  SELECT nt.name, nt.tenant_id
    INTO v_type_name, v_tenant
  FROM public.notification_types nt
  WHERE nt.id = NEW.notification_type_id;

  v_tenant := coalesce(v_tenant, NEW.tenant_id);

  IF v_tenant IS NULL THEN
    RETURN NEW;
  END IF;

  -- Persönliche Einstellungen gelten in allen Fachbereichen. Fehlt eine Zeile,
  -- ist der Typ nicht eingerichtet und bleibt wie bisher zugestellt.
  SELECT s.push_enabled, s.is_enabled
    INTO v_push_enabled, v_is_enabled
  FROM public.user_notification_settings s
  WHERE s.user_id = NEW.user_id
    AND s.notification_type_id = NEW.notification_type_id
  LIMIT 1;

  IF FOUND AND (NOT coalesce(v_is_enabled, true) OR NOT coalesce(v_push_enabled, true)) THEN
    RETURN NEW;
  END IF;

  IF NOT public.notification_delivery_type_is_critical(v_type_name)
     AND NOT public.notification_push_allowed(NEW.user_id, v_tenant, v_type_name, now()) THEN
    -- Nur echte Ruhezeit-Fälle zurückstellen. Bei "gebündelt"/"aus" werden
    -- Einzelmeldungen absichtlich nicht gepusht; der Digest übernimmt das.
    IF public.notification_quiet_hours_active(NEW.user_id, v_tenant, v_type_name, now()) THEN
      IF v_type_name IN (
           'task_decision_digest',
           'task_decision_mention',
           'task_decision_deadline_reminder',
           'task_decision_daily_digest'
         )
         OR public.notification_delivery_mode(NEW.user_id, v_tenant, v_type_name) = 'immediate' THEN
        SELECT EXISTS (
          SELECT 1 FROM public.push_subscriptions ps
          WHERE ps.user_id = NEW.user_id AND ps.is_active
        ) OR EXISTS (
          SELECT 1 FROM public.mobile_push_tokens mt
          WHERE mt.user_id = NEW.user_id AND mt.is_active
        ) INTO v_has_targets;

        IF v_has_targets THEN
          v_until := coalesce(
            public.notification_quiet_hours_end_at(NEW.user_id, v_tenant, v_type_name, now()),
            now() + interval '1 hour'
          );
          UPDATE public.notifications
          SET push_deferred_until = v_until
          WHERE id = NEW.id;
        END IF;
      END IF;
    END IF;
    RETURN NEW;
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
  IF public.notification_delivery_type_is_critical(v_type_name)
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
  'Stellt Push-Zustellungen ein. Prüft für alle Fachbereiche persönliche Einstellungen und Ruhezeiten; nur die begründeten kritischen Typen werden sofort angestoßen.';

-- ── Erneute Prüfung vor jedem Versuch ─────────────────────────────────────
-- Unverändert in Mitgliedschaft, Gerät, Lesestatus und Entscheidungszustand.
-- Ruhezeit und Zustellfrequenz kommen jetzt aus der zentralen Richtlinie und
-- gelten damit auch für Meldungen außerhalb der Entscheidungen.

CREATE OR REPLACE FUNCTION public.notification_delivery_verdict(
  _delivery_id uuid,
  _at timestamptz DEFAULT now()
)
RETURNS TABLE (verdict text, reason text, defer_until timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row record;
  v_settings record;
  v_decision_id uuid;
  v_decision_status text;
  v_until timestamptz;
  v_is_decision boolean;
BEGIN
  SELECT d.id, d.user_id, d.tenant_id, d.channel, d.target_id,
         n.id AS notification_id, n.notification_type_id,
         n.is_read, coalesce(n.data->>'expired', 'false') = 'true' AS expired,
         coalesce(n.data, '{}'::jsonb) AS data,
         t.name AS type_name
    INTO v_row
  FROM public.notification_deliveries d
  JOIN public.notifications n ON n.id = d.notification_id
  LEFT JOIN public.notification_types t ON t.id = n.notification_type_id
  WHERE d.id = _delivery_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'skip'::text, 'Zustellung existiert nicht mehr'::text, NULL::timestamptz;
    RETURN;
  END IF;

  IF v_row.is_read THEN
    RETURN QUERY SELECT 'skip'::text, 'Meldung wurde inzwischen gelesen'::text, NULL::timestamptz;
    RETURN;
  END IF;

  IF v_row.expired THEN
    RETURN QUERY SELECT 'skip'::text, 'Meldung ist abgelaufen'::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- Mitgliedschaft: Wer das Büro verlassen hat, bekommt keine Meldung mehr.
  IF NOT public.is_tenant_member(v_row.tenant_id, v_row.user_id) THEN
    RETURN QUERY SELECT 'skip'::text, 'Empfänger ist kein aktives Büromitglied mehr'::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- Zielgerät: Ein abgemeldetes Abo oder Gerät wird nicht mehr beliefert.
  IF v_row.channel = 'web_push' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.push_subscriptions ps
      WHERE ps.id = v_row.target_id AND ps.is_active
    ) THEN
      RETURN QUERY SELECT 'skip'::text, 'Web-Abo ist nicht mehr aktiv'::text, NULL::timestamptz;
      RETURN;
    END IF;
  ELSIF v_row.channel = 'mobile_push' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.mobile_push_tokens mt
      WHERE mt.id = v_row.target_id AND mt.is_active
    ) THEN
      RETURN QUERY SELECT 'skip'::text, 'Mobilgerät ist nicht mehr aktiv'::text, NULL::timestamptz;
      RETURN;
    END IF;
  ELSE
    RETURN QUERY SELECT 'skip'::text, 'Unbekannter Kanal'::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- Persönliche Einstellungen zu diesem Meldungstyp.
  SELECT s.is_enabled, s.push_enabled
    INTO v_settings
  FROM public.user_notification_settings s
  WHERE s.user_id = v_row.user_id
    AND s.notification_type_id = v_row.notification_type_id
  LIMIT 1;

  IF FOUND THEN
    IF NOT coalesce(v_settings.push_enabled, true) THEN
      RETURN QUERY SELECT 'skip'::text, 'Push für diesen Meldungstyp ist ausgeschaltet'::text, NULL::timestamptz;
      RETURN;
    END IF;
    IF NOT coalesce(v_settings.is_enabled, true) THEN
      RETURN QUERY SELECT 'skip'::text, 'Meldungstyp ist für diesen Empfänger abgeschaltet'::text, NULL::timestamptz;
      RETURN;
    END IF;
  END IF;

  v_is_decision := coalesce(v_row.type_name, '') LIKE 'task_decision_%';

  -- Entscheidung: zurückgezogen oder abgeschlossen heißt archiviert. Nur die
  -- Meldungen, die genau das ankündigen, dürfen dann noch raus.
  IF v_is_decision
     AND (v_row.data->>'decision_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  THEN
    v_decision_id := (v_row.data->>'decision_id')::uuid;

    SELECT td.status INTO v_decision_status
    FROM public.task_decisions td
    WHERE td.id = v_decision_id;

    IF v_decision_status IS NULL THEN
      RETURN QUERY SELECT 'skip'::text, 'Entscheidung existiert nicht mehr'::text, NULL::timestamptz;
      RETURN;
    END IF;

    IF v_decision_status = 'archived'
       AND v_row.type_name NOT IN ('task_decision_withdrawn', 'task_decision_completed')
    THEN
      RETURN QUERY SELECT 'skip'::text, 'Entscheidung ist zurückgezogen oder abgeschlossen'::text, NULL::timestamptz;
      RETURN;
    END IF;
  END IF;

  -- Ruhezeit und Zustellfrequenz: Dieselben Funktionen wie beim Einstellen,
  -- aber mit dem jetzigen Zeitpunkt und für jeden Fachbereich.
  IF NOT public.notification_delivery_type_is_critical(v_row.type_name) THEN
    IF public.notification_quiet_hours_active(v_row.user_id, v_row.tenant_id, v_row.type_name, _at) THEN
      v_until := coalesce(
        public.notification_quiet_hours_end_at(v_row.user_id, v_row.tenant_id, v_row.type_name, _at),
        _at + interval '1 hour'
      );
      RETURN QUERY SELECT
        'defer'::text,
        'Ruhezeit aktiv – Weitersendung ab ' || to_char(v_until AT TIME ZONE 'Europe/Berlin', 'DD.MM.YYYY HH24:MI')::text,
        v_until;
      RETURN;
    END IF;

    IF NOT public.notification_push_allowed(v_row.user_id, v_row.tenant_id, v_row.type_name, _at) THEN
      RETURN QUERY SELECT
        'skip'::text,
        'Zustellung ist für diesen Empfänger ausgeschaltet oder gebündelt'::text,
        NULL::timestamptz;
      RETURN;
    END IF;
  END IF;

  RETURN QUERY SELECT 'send'::text, NULL::text, NULL::timestamptz;
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_verdict(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notification_delivery_verdict(uuid, timestamptz) TO service_role;

COMMENT ON FUNCTION public.notification_delivery_verdict(uuid, timestamptz) IS
  'Prüft vor jedem Versuch erneut, ob die Zustellung noch berechtigt ist (Mitgliedschaft, Gerät, Einstellungen, Ruhezeit in allen Fachbereichen, Entscheidungszustand). Ergebnis: send, skip oder defer.';

-- ── Nachholen nach der Ruhezeit ───────────────────────────────────────────
-- Bisher betraf der Nachhol-Lauf nur Entscheidungs-Meldungen. Er gilt jetzt für
-- jeden zurückgestellten Typ und stellt nur Zustellzeilen ein; gesendet wird
-- weiterhin ausschließlich über die Outbox.

CREATE OR REPLACE FUNCTION public.dispatch_deferred_notification_pushes(
  _at timestamptz DEFAULT now(),
  _deliver boolean DEFAULT true
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row RECORD;
  v_type_name text;
  v_tenant uuid;
  v_until timestamptz;
  v_has_web boolean;
  v_has_mobile boolean;
  v_push_enabled boolean;
  v_is_enabled boolean;
  v_created integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('notification_deferred_push_dispatch'));

  -- Gelesene oder verfallene Meldungen brauchen keinen Nachhol-Push.
  UPDATE public.notifications n
  SET push_deferred_until = NULL
  WHERE n.push_deferred_until IS NOT NULL
    AND (n.is_read OR coalesce(n.data->>'expired', 'false') = 'true');

  FOR v_row IN
    SELECT n.id, n.user_id, n.tenant_id, n.notification_type_id,
           t.name AS type_name, t.tenant_id AS type_tenant
    FROM public.notifications n
    JOIN public.notification_types t ON t.id = n.notification_type_id
    WHERE n.push_deferred_until IS NOT NULL
      AND n.push_deferred_until <= _at
      AND NOT n.is_read
      AND coalesce(n.data->>'expired', 'false') <> 'true'
      AND EXISTS (
        SELECT 1 FROM public.user_tenant_memberships m
        WHERE m.user_id = n.user_id AND m.tenant_id = n.tenant_id AND m.is_active
      )
    ORDER BY n.push_deferred_until, n.created_at
    FOR UPDATE OF n SKIP LOCKED
  LOOP
    v_type_name := v_row.type_name;
    v_tenant := coalesce(v_row.type_tenant, v_row.tenant_id);

    SELECT s.push_enabled, s.is_enabled
      INTO v_push_enabled, v_is_enabled
    FROM public.user_notification_settings s
    WHERE s.user_id = v_row.user_id
      AND s.notification_type_id = v_row.notification_type_id
    LIMIT 1;

    IF FOUND AND (NOT coalesce(v_is_enabled, true) OR NOT coalesce(v_push_enabled, true)) THEN
      UPDATE public.notifications SET push_deferred_until = NULL WHERE id = v_row.id;
      CONTINUE;
    END IF;

    IF NOT public.notification_delivery_type_is_critical(v_type_name) THEN
      IF public.notification_quiet_hours_active(v_row.user_id, v_tenant, v_type_name, _at) THEN
        v_until := coalesce(
          public.notification_quiet_hours_end_at(v_row.user_id, v_tenant, v_type_name, _at),
          _at + interval '1 hour'
        );
        UPDATE public.notifications
        SET push_deferred_until = v_until
        WHERE id = v_row.id;
        CONTINUE;
      END IF;

      IF NOT public.notification_push_allowed(v_row.user_id, v_tenant, v_type_name, _at) THEN
        UPDATE public.notifications SET push_deferred_until = NULL WHERE id = v_row.id;
        CONTINUE;
      END IF;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM public.push_subscriptions ps
      WHERE ps.user_id = v_row.user_id AND ps.is_active
    ) INTO v_has_web;
    SELECT EXISTS (
      SELECT 1 FROM public.mobile_push_tokens mt
      WHERE mt.user_id = v_row.user_id AND mt.is_active
    ) INTO v_has_mobile;

    IF NOT v_has_web AND NOT v_has_mobile THEN
      UPDATE public.notifications SET push_deferred_until = NULL WHERE id = v_row.id;
      CONTINUE;
    END IF;

    IF _deliver THEN
      IF v_has_web THEN
        INSERT INTO public.notification_deliveries (notification_id, tenant_id, user_id, channel, target_id)
        SELECT v_row.id, v_tenant, v_row.user_id, 'web_push', ps.id
        FROM public.push_subscriptions ps
        WHERE ps.user_id = v_row.user_id AND ps.is_active
        ON CONFLICT (notification_id, channel, target_id) DO NOTHING;
      END IF;

      IF v_has_mobile THEN
        INSERT INTO public.notification_deliveries (notification_id, tenant_id, user_id, channel, target_id)
        SELECT v_row.id, v_tenant, v_row.user_id, 'mobile_push', mt.id
        FROM public.mobile_push_tokens mt
        WHERE mt.user_id = v_row.user_id AND mt.is_active
        ON CONFLICT (notification_id, channel, target_id) DO NOTHING;
      END IF;
    END IF;

    UPDATE public.notifications
    SET push_deferred_until = NULL,
        push_catchup_sent_at = _at
    WHERE id = v_row.id;

    v_created := v_created + 1;
  END LOOP;

  RETURN v_created;
END;
$$;
REVOKE ALL ON FUNCTION public.dispatch_deferred_notification_pushes(timestamptz, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_deferred_notification_pushes(timestamptz, boolean) TO service_role;

COMMENT ON FUNCTION public.dispatch_deferred_notification_pushes(timestamptz, boolean) IS
  'Stellt nach Ende der Ruhezeit die Zustellzeilen aller zurückgestellten Meldungen ein, unabhängig vom Fachbereich. Gesendet wird über die Outbox.';

-- Der bisherige Name bleibt als Weiterleitung bestehen (bestehende Aufrufer,
-- Selbsttests und der bisherige Cron-Eintrag funktionieren unverändert).
CREATE OR REPLACE FUNCTION public.dispatch_deferred_decision_pushes(
  _at timestamptz DEFAULT now(),
  _deliver boolean DEFAULT true
)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT public.dispatch_deferred_notification_pushes(_at, _deliver);
$$;
REVOKE ALL ON FUNCTION public.dispatch_deferred_decision_pushes(timestamptz, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_deferred_decision_pushes(timestamptz, boolean) TO service_role;

-- Der Nachhol-Lauf heißt jetzt nach seiner Aufgabe, nicht nach einem
-- Fachbereich. Der alte Auftrag wird ersetzt, damit nicht zwei Läufe dasselbe
-- tun.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('dispatch-deferred-decision-pushes')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'dispatch-deferred-decision-pushes');

    PERFORM cron.unschedule('dispatch-deferred-notification-pushes')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'dispatch-deferred-notification-pushes');
    PERFORM cron.schedule(
      'dispatch-deferred-notification-pushes',
      '*/5 * * * *',
      $job$SELECT public.dispatch_deferred_notification_pushes();$job$
    );
  END IF;
END $$;
