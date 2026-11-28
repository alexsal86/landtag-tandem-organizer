-- Sofortiger Anstoß für kritische Meldungen.
--
-- Bisher hing jede Zustellung am Minutenriss des Cron-Laufs: Eine Frist, ein
-- Rückzug oder ein Alarm konnte bis zu 60 Sekunden in der Outbox liegen, obwohl
-- genau diese Meldungen sofort ankommen sollen.
--
-- Ab jetzt gilt:
--   1. Der Insert einer kritischen Meldung (Frist, Friständerung, Rückzug,
--      Alarm) stößt den Zustell-Worker direkt an, sobald die Outbox-Zeilen
--      stehen. Der Aufruf geht über pg_net und blockiert die Transaktion nicht;
--      gesendet wird erst nach dem Commit.
--   2. Der Cron-Lauf bleibt unverändert das Sicherheitsnetz: Fehlt pg_net, Vault
--      oder die Verbindung, holt ihn der nächste Minutenlauf.
--   3. Doppelzustellungen sind ausgeschlossen: Beide Wege beanspruchen dieselbe
--      Zeile über claim_notification_deliveries. Eine Zeile in `processing`
--      fällt aus der Kandidatenmenge, und FOR UPDATE SKIP LOCKED lässt einen
--      parallelen Lauf an ihr vorbeilaufen. Ein zweiter Anstoß für dieselbe
--      Meldung findet keine offene Zeile mehr und schickt deshalb nichts.
--
-- Nicht kritisch bleiben bewusst alle übrigen Meldungen (Kommentar, Erwähnung,
-- Digest, Einladung, Fach-Trigger): Sie dürfen bis zu einer Minute warten.

ALTER TABLE public.notification_deliveries
  ADD COLUMN IF NOT EXISTS dispatch_requested_at timestamptz;

COMMENT ON COLUMN public.notification_deliveries.dispatch_requested_at IS
  'Zeitpunkt, zu dem der Insert den Sofort-Anstoß für eine kritische Meldung angefordert hat. Belegt nicht die Zustellung; der Kanal bestätigt sie über status/sent_at.';

-- ── Kritikalität ──────────────────────────────────────────────────────────
-- Dieselben Typen, die auch von Ruhezeiten und Zustellfrequenz ausgenommen sind
-- (decision_push_allowed): Sie dürfen niemanden erst am Morgen erreichen.

CREATE OR REPLACE FUNCTION public.notification_delivery_is_urgent(_type_name text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT coalesce(_type_name IN (
    'task_decision_deadline_reminder',
    'task_decision_deadline_changed',
    'task_decision_withdrawn',
    'task_decision_trigger_alert'
  ), false);
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_is_urgent(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_is_urgent(text) TO authenticated, service_role;

-- ── Anstoß-Bedarf ─────────────────────────────────────────────────────────
-- Der Aufruf ist nur sinnvoll, solange die Meldung kritisch ist und noch eine
-- offene Zeile hat. Nach dem Beanspruchen oder Versand liefert die Funktion
-- NULL; ein wiederholter oder verspäteter Anstoß schickt dann nichts.

CREATE OR REPLACE FUNCTION public.notification_dispatch_payload(_notification_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT jsonb_build_object('notification_id', n.id, 'limit', 50)
  FROM public.notifications n
  JOIN public.notification_types t ON t.id = n.notification_type_id
  WHERE n.id = _notification_id
    AND public.notification_delivery_is_urgent(t.name)
    AND EXISTS (
      SELECT 1 FROM public.notification_deliveries d
      WHERE d.notification_id = n.id
        AND d.status = 'pending'
    );
$$;
REVOKE ALL ON FUNCTION public.notification_dispatch_payload(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_dispatch_payload(uuid) TO authenticated, service_role;

-- ── Anstoß ────────────────────────────────────────────────────────────────
-- Queued den HTTP-Aufruf bei pg_net; die Anfrage wird erst nach dem Commit der
-- einstellenden Transaktion ausgeliefert. Jeder Fehler bleibt eine Warnung: Die
-- Meldung selbst und die Outbox-Zeile dürfen darunter nicht leiden, der
-- Cron-Lauf übernimmt.

CREATE OR REPLACE FUNCTION public.request_notification_delivery_dispatch(_notification_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_url text;
  v_key text;
  v_payload jsonb;
BEGIN
  v_payload := public.notification_dispatch_payload(_notification_id);
  IF v_payload IS NULL THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pg_net') THEN
    RAISE WARNING 'Sofort-Anstoß nicht möglich (pg_net fehlt, Meldung %); der Cron-Lauf holt sie.', _notification_id;
    RETURN false;
  END IF;

  SELECT decrypted_secret INTO v_url
  FROM vault.decrypted_secrets WHERE name = 'supabase_url' LIMIT 1;
  IF v_url IS NULL THEN
    SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets WHERE name = 'project_url' LIMIT 1;
  END IF;
  SELECT decrypted_secret INTO v_key
  FROM vault.decrypted_secrets WHERE name = 'service_role_key' LIMIT 1;

  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE WARNING 'Sofort-Anstoß ohne Vault-Konfiguration nicht möglich (Meldung %); der Cron-Lauf holt sie.', _notification_id;
    RETURN false;
  END IF;

  PERFORM net.http_post(
    url := v_url || '/functions/v1/dispatch-notification-deliveries',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key
    ),
    body := v_payload
  );

  RETURN true;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Sofort-Anstoß fehlgeschlagen (Meldung %): %', _notification_id, SQLERRM;
  RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION public.request_notification_delivery_dispatch(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_notification_delivery_dispatch(uuid) TO service_role;

-- ── Einstellen mit Sofort-Anstoß ──────────────────────────────────────────
-- Unverändert in Prüfung, Ruhezeiten und Zielauswahl. Zusätzlich: Bei einer
-- kritischen Meldung wird der Anstoß verbucht und ausgelöst, sobald mindestens
-- eine Zustellzeile entstanden ist.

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

COMMENT ON FUNCTION public.notification_delivery_is_urgent(text) IS
  'Kritische Meldungstypen (Frist, Friständerung, Rückzug, Alarm) werden sofort angestoßen und sind von Ruhezeiten ausgenommen.';
