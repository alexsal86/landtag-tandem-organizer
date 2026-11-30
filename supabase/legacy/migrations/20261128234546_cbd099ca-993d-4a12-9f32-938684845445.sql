-- lovable-cron-fallback-reviewed: Minutenversand und Fuenf-Minuten-Receipts sind als Sicherheitsnetz fuer Zustellungen und Wiederholungen erforderlich; 1728 Laeufe pro Tag wurden mit Ressourcen- und Kostenhinweis bestaetigt.
-- Generische Zustell-Outbox für Benachrichtigungen.
--
-- Bisher löste der Insert einer Meldung direkt einen HTTP-Aufruf aus und setzte
-- is_pushed/push_sent_at sofort, obwohl pg_net asynchron arbeitet: Der Status
-- behauptete eine Zustellung, die niemand bestätigt hatte, und ein Fehler blieb
-- als WARNING im Postgres-Log.
--
-- Ab jetzt gilt:
--   1. Je Meldung, Kanal und Zielgerät entsteht eine Zeile in
--      notification_deliveries. Eingestellt wird nur; gesendet wird außerhalb der
--      Transaktion.
--   2. Der Status wechselt erst nach Rückmeldung des Kanals auf sent/failed.
--      notifications.is_pushed wird erst dann gesetzt (erste bestätigte Zustellung).
--   3. Fehlversuche werden mit exponentiellem Backoff erneut versucht (max. 5).
--   4. Mobile-Zustellungen holen nach dem Expo-Ticket zusätzlich das Receipt ab;
--      erst das Receipt belegt die Zustellung auf dem Gerät.
--   5. Ruhezeiten, Zustellfrequenz und die kritischen Ausnahmen der
--      Entscheidungs-Meldungen bleiben unverändert: Sie verhindern weiterhin das
--      Einstellen einer Zeile, nicht die Zustellung.
--
-- Der bestehende E-Mail-Versand (decision_notification_email_dispatches) bleibt
-- unverändert; die Tabelle ist bewusst kanaloffen, nutzt aber vorerst nur
-- web_push und mobile_push.

CREATE TABLE IF NOT EXISTS public.notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('web_push', 'mobile_push')),
  -- push_subscriptions.id (web_push) bzw. mobile_push_tokens.id (mobile_push)
  target_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'skipped')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  failed_at timestamptz,
  last_error text,
  provider_status text,
  provider_message_id text,
  receipt_status text CHECK (receipt_status IN ('pending', 'ok', 'error')),
  receipt_checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (notification_id, channel, target_id)
);

CREATE INDEX IF NOT EXISTS idx_notification_deliveries_due
  ON public.notification_deliveries (next_attempt_at)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_notification_deliveries_processing
  ON public.notification_deliveries (claimed_at)
  WHERE status = 'processing';
CREATE INDEX IF NOT EXISTS idx_notification_deliveries_receipts
  ON public.notification_deliveries (sent_at)
  WHERE channel = 'mobile_push' AND receipt_status = 'pending';
CREATE INDEX IF NOT EXISTS idx_notification_deliveries_notification
  ON public.notification_deliveries (notification_id);

ALTER TABLE public.notification_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.notification_deliveries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.notification_deliveries TO service_role;

DROP TRIGGER IF EXISTS update_notification_deliveries_updated_at ON public.notification_deliveries;
CREATE TRIGGER update_notification_deliveries_updated_at
  BEFORE UPDATE ON public.notification_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ── Einstellen ────────────────────────────────────────────────────────────
-- Ersetzt notification_push_trigger (handle_notification_push) und
-- trg_dispatch_mobile_push (dispatch_mobile_push_on_notification). Beide haben
-- direkt gesendet und den Status vorweggenommen.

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

  INSERT INTO public.notification_deliveries (notification_id, tenant_id, user_id, channel, target_id)
  SELECT NEW.id, v_tenant, NEW.user_id, 'mobile_push', mt.id
  FROM public.mobile_push_tokens mt
  WHERE mt.user_id = NEW.user_id AND mt.is_active
  ON CONFLICT (notification_id, channel, target_id) DO NOTHING;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Eine Störung der Outbox darf die Meldung selbst nicht verhindern; sie bleibt
  -- in der Inbox sichtbar und wird im Postgres-Log gemeldet.
  RAISE WARNING 'Zustell-Outbox (%) fehlgeschlagen: %', TG_NAME, SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_notification_deliveries() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trigger_push_on_notification ON public.notifications;
DROP TRIGGER IF EXISTS push_notification_trigger ON public.notifications;
DROP TRIGGER IF EXISTS notification_push_trigger ON public.notifications;
DROP TRIGGER IF EXISTS trg_dispatch_mobile_push ON public.notifications;
CREATE TRIGGER notification_deliveries_enqueue
  AFTER INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_notification_deliveries();

-- Die beiden Direktversand-Funktionen sind ersetzt. Sie bleiben nicht als
-- toter, aber aufrufbarer Pfad stehen.
DROP FUNCTION IF EXISTS public.handle_notification_push();
DROP FUNCTION IF EXISTS public.dispatch_mobile_push_on_notification();

-- ── Beanspruchen ──────────────────────────────────────────────────────────
-- Zieht fällige Zeilen und gibt sie mit dem Meldungsinhalt zurück. Der Aufruf
-- erhöht attempts und setzt processing, damit parallele Läufe dieselbe Zeile
-- nicht doppelt senden. Abgebrochene Läufe (processing älter als 10 Minuten)
-- werden erneut übernommen.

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
  data jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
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
        updated_at = now()
    FROM candidate c
    WHERE d.id = c.id
    RETURNING d.*
  )
  SELECT c.id, c.notification_id, c.tenant_id, c.user_id, c.channel, c.target_id,
         c.attempts, n.title, n.message, n.priority, coalesce(n.data, '{}'::jsonb)
  FROM claimed c
  JOIN public.notifications n ON n.id = c.notification_id;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_notification_deliveries(integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notification_deliveries(integer, uuid) TO service_role;

-- ── Verbuchen ─────────────────────────────────────────────────────────────
-- outcome:
--   sent    – Kanal hat die Zustellung bestätigt (Web: 2xx, Mobile: Ticket ok)
--   retry   – temporärer Fehler; neuer Versuch mit Backoff (max. 5 Versuche)
--   failed  – endgültiger Fehler (ungültiges Abo, Gerät abgemeldet, 4xx)
--   skipped – bewusst nicht zugestellt (kein Ziel, Meldung veraltet)

CREATE OR REPLACE FUNCTION public.finish_notification_delivery(
  _delivery_id uuid,
  _outcome text,
  _error text DEFAULT NULL,
  _provider_status text DEFAULT NULL,
  _provider_message_id text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row public.notification_deliveries%ROWTYPE;
  v_backoff integer;
BEGIN
  IF _outcome NOT IN ('sent', 'retry', 'failed', 'skipped') THEN
    RAISE EXCEPTION 'Ungültiges Ergebnis: %', _outcome USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row
  FROM public.notification_deliveries d
  WHERE d.id = _delivery_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF _outcome = 'sent' THEN
    UPDATE public.notification_deliveries d
    SET status = 'sent',
        sent_at = coalesce(d.sent_at, now()),
        claimed_at = NULL,
        last_error = NULL,
        failed_at = NULL,
        provider_status = left(_provider_status, 120),
        provider_message_id = coalesce(_provider_message_id, d.provider_message_id),
        receipt_status = CASE WHEN d.channel = 'mobile_push' THEN 'pending' ELSE d.receipt_status END,
        receipt_checked_at = CASE WHEN d.channel = 'mobile_push' THEN NULL ELSE d.receipt_checked_at END,
        updated_at = now()
    WHERE d.id = _delivery_id;

    UPDATE public.notifications n
    SET is_pushed = true,
        push_sent_at = coalesce(n.push_sent_at, now())
    WHERE n.id = v_row.notification_id
      AND NOT n.is_pushed;
  ELSIF _outcome = 'retry' THEN
    IF v_row.attempts >= 5 THEN
      UPDATE public.notification_deliveries d
      SET status = 'failed',
          failed_at = now(),
          claimed_at = NULL,
          last_error = left(coalesce(_error, 'Versuche erschöpft'), 500),
          updated_at = now()
      WHERE d.id = _delivery_id;
    ELSE
      v_backoff := least(3600, (30 * power(2, greatest(v_row.attempts, 1)))::integer);
      UPDATE public.notification_deliveries d
      SET status = 'pending',
          next_attempt_at = now() + make_interval(secs => v_backoff),
          claimed_at = NULL,
          last_error = left(_error, 500),
          updated_at = now()
      WHERE d.id = _delivery_id;
    END IF;
  ELSIF _outcome = 'failed' THEN
    UPDATE public.notification_deliveries d
    SET status = 'failed',
        failed_at = now(),
        claimed_at = NULL,
        last_error = left(coalesce(_error, 'endgültig fehlgeschlagen'), 500),
        provider_status = coalesce(left(_provider_status, 120), d.provider_status),
        updated_at = now()
    WHERE d.id = _delivery_id;
  ELSE
    UPDATE public.notification_deliveries d
    SET status = 'skipped',
        claimed_at = NULL,
        last_error = left(coalesce(_error, 'übersprungen'), 500),
        updated_at = now()
    WHERE d.id = _delivery_id;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.finish_notification_delivery(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_notification_delivery(uuid, text, text, text, text) TO service_role;

-- ── Mobile-Receipts ───────────────────────────────────────────────────────
-- Expo bestätigt den Versand in zwei Stufen: das Ticket (angenommen) und das
-- Receipt (auf dem Gerät zugestellt). Nur das Receipt belegt die Zustellung.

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

-- _status: ok | error | pending (Receipt noch nicht bereit)
-- _invalidate_target deaktiviert das Gerät (z. B. DeviceNotRegistered).
CREATE OR REPLACE FUNCTION public.finish_notification_delivery_receipt(
  _delivery_id uuid,
  _status text,
  _error text DEFAULT NULL,
  _invalidate_target boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row public.notification_deliveries%ROWTYPE;
BEGIN
  IF _status NOT IN ('ok', 'error', 'pending') THEN
    RAISE EXCEPTION 'Ungültiges Receipt-Ergebnis: %', _status USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row
  FROM public.notification_deliveries d
  WHERE d.id = _delivery_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF _status = 'ok' THEN
    UPDATE public.notification_deliveries d
    SET receipt_status = 'ok',
        receipt_checked_at = now(),
        updated_at = now()
    WHERE d.id = _delivery_id;
  ELSIF _status = 'pending' THEN
    -- Receipt noch nicht abrufbar: pending lassen und später erneut fragen.
    UPDATE public.notification_deliveries d
    SET receipt_checked_at = now(), updated_at = now()
    WHERE d.id = _delivery_id;
  ELSE
    UPDATE public.notification_deliveries d
    SET receipt_status = 'error',
        receipt_checked_at = now(),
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
END;
$$;
REVOKE ALL ON FUNCTION public.finish_notification_delivery_receipt(uuid, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_notification_delivery_receipt(uuid, text, text, boolean) TO service_role;

-- ── Aufräumen ─────────────────────────────────────────────────────────────
-- Gelesene, abgelaufene oder zu alte Meldungen werden nicht mehr gepusht. Das
-- ersetzt die bisherige Prüfung des Nachhol-Laufs für alle Kanäle.

CREATE OR REPLACE FUNCTION public.skip_stale_notification_deliveries()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_count integer;
BEGIN
  UPDATE public.notification_deliveries d
  SET status = 'skipped',
      claimed_at = NULL,
      last_error = 'Meldung gelesen, abgelaufen oder älter als einen Tag',
      updated_at = now()
  FROM public.notifications n
  WHERE n.id = d.notification_id
    AND d.status = 'pending'
    AND (
      n.is_read
      OR coalesce(n.data->>'expired', 'false') = 'true'
      OR d.created_at < now() - interval '1 day'
    );

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.skip_stale_notification_deliveries() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.skip_stale_notification_deliveries() TO service_role;

-- ── Cron-Einstieg ─────────────────────────────────────────────────────────
-- Die Zustellung selbst passiert in der Edge Function; hier wird nur der Lauf
-- angestoßen. Fehlt Vault, bleibt die Zeile pending und der nächste Lauf holt sie.

CREATE OR REPLACE FUNCTION public.dispatch_notification_deliveries(_limit integer DEFAULT 50)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_url text;
  v_key text;
BEGIN
  PERFORM public.skip_stale_notification_deliveries();

  SELECT decrypted_secret INTO v_url
  FROM vault.decrypted_secrets WHERE name = 'supabase_url' LIMIT 1;
  IF v_url IS NULL THEN
    SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets WHERE name = 'project_url' LIMIT 1;
  END IF;
  SELECT decrypted_secret INTO v_key
  FROM vault.decrypted_secrets WHERE name = 'service_role_key' LIMIT 1;

  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE WARNING 'Zustell-Outbox nicht angestoßen: Vault-Konfiguration fehlt';
    RETURN false;
  END IF;

  PERFORM net.http_post(
    url := v_url || '/functions/v1/dispatch-notification-deliveries',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key
    ),
    body := jsonb_build_object('limit', greatest(_limit, 1))
  );

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.dispatch_notification_deliveries(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_notification_deliveries(integer) TO service_role;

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

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('dispatch-notification-deliveries')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'dispatch-notification-deliveries');
    PERFORM cron.schedule(
      'dispatch-notification-deliveries',
      '* * * * *',
      $job$SELECT public.dispatch_notification_deliveries();$job$
    );

    PERFORM cron.unschedule('check-mobile-push-receipts')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'check-mobile-push-receipts');
    PERFORM cron.schedule(
      'check-mobile-push-receipts',
      '*/5 * * * *',
      $job$SELECT public.dispatch_notification_receipts();$job$
    );
  END IF;
END $$;

-- ── Nachhol-Lauf nach Ruhezeiten ──────────────────────────────────────────
-- Unverändert in Auswahl und Verbuchung, aber ohne eigenen HTTP-Aufruf: Der
-- Nachhol-Lauf stellt nur die fälligen Zustellzeilen ein. Die Signatur und das
-- Verhalten für den Selbsttest (_deliver = false) bleiben erhalten.

CREATE OR REPLACE FUNCTION public.dispatch_deferred_decision_pushes(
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
  v_created integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('decision_deferred_push_dispatch'));

  -- Gelesene oder verfallene Meldungen brauchen keinen Nachhol-Push.
  UPDATE public.notifications n
  SET push_deferred_until = NULL
  WHERE n.push_deferred_until IS NOT NULL
    AND (n.is_read OR coalesce(n.data->>'expired', 'false') = 'true');

  FOR v_row IN
    SELECT n.id, n.user_id, n.tenant_id, n.title, n.message, n.priority, n.data,
           t.name AS type_name, t.tenant_id AS type_tenant
    FROM public.notifications n
    JOIN public.notification_types t ON t.id = n.notification_type_id
    WHERE n.push_deferred_until IS NOT NULL
      AND n.push_deferred_until <= _at
      AND NOT n.is_read
      AND coalesce(n.data->>'expired', 'false') <> 'true'
      AND t.name LIKE 'task_decision_%'
      AND EXISTS (
        SELECT 1 FROM public.user_tenant_memberships m
        WHERE m.user_id = n.user_id AND m.tenant_id = n.tenant_id AND m.is_active
      )
    ORDER BY n.push_deferred_until, n.created_at
    FOR UPDATE OF n SKIP LOCKED
  LOOP
    v_type_name := v_row.type_name;
    v_tenant := coalesce(v_row.type_tenant, v_row.tenant_id);

    IF NOT EXISTS (
      SELECT 1 FROM public.user_notification_settings s
      WHERE s.user_id = v_row.user_id
        AND s.notification_type_id = (
          SELECT id FROM public.notification_types
          WHERE tenant_id = v_tenant AND name = v_type_name LIMIT 1
        )
        AND s.is_enabled AND s.push_enabled
    ) THEN
      UPDATE public.notifications SET push_deferred_until = NULL WHERE id = v_row.id;
      CONTINUE;
    END IF;

    IF public.decision_quiet_hours_active(v_row.user_id, v_tenant, v_type_name, _at) THEN
      v_until := public.decision_quiet_hours_end_at(v_row.user_id, v_tenant, v_type_name, _at);
      UPDATE public.notifications
      SET push_deferred_until = coalesce(v_until, _at + interval '1 hour')
      WHERE id = v_row.id;
      CONTINUE;
    END IF;

    IF NOT public.decision_push_allowed(v_row.user_id, v_tenant, v_type_name, _at) THEN
      UPDATE public.notifications SET push_deferred_until = NULL WHERE id = v_row.id;
      CONTINUE;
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

    -- Vor dem externen Aufruf beanspruchen, damit parallele oder spätere Läufe
    -- dieselbe Meldung nicht erneut einstellen.
    UPDATE public.notifications
    SET push_deferred_until = NULL
    WHERE id = v_row.id;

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
    SET push_catchup_sent_at = _at
    WHERE id = v_row.id;

    v_created := v_created + 1;
  END LOOP;

  RETURN v_created;
END;
$$;
REVOKE ALL ON FUNCTION public.dispatch_deferred_decision_pushes(timestamptz, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_deferred_decision_pushes(timestamptz, boolean) TO service_role;

COMMENT ON TABLE public.notification_deliveries IS
  'Zustell-Outbox je Meldung, Kanal und Zielgerät. Status entsteht erst nach bestätigtem Versand; Retries mit Backoff, Mobile mit Receipt.';
