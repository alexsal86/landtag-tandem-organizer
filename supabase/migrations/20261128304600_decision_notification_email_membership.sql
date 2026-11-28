-- E-Mail-Versand prüft die Mandantenmitgliedschaft erneut – wie Push.
--
-- Der Worker prüft vor dem Versand nur die persönlichen Einstellungen
-- (`user_notification_settings`). Die Mitgliedschaft im Büro prüft er nicht:
-- Wer das Büro verlassen hat, bekam eine bereits eingeplante Meldung trotzdem
-- per E-Mail. Der Push-Kanal macht das seit
-- `20261128300000_notification_delivery_permission_recheck.sql` anders: Sein
-- Urteil (`notification_delivery_verdict`) prüft `is_tenant_member` bei jedem
-- Versuch, und `settle_notification_deliveries` verbucht das Ergebnis.
--
-- Ab jetzt gilt für E-Mail dieselbe Regel mit derselben Begründung:
--   1. `settle_decision_notification_email_dispatches(_limit)` schließt offene
--      Zeilen von Personen ohne aktive Mitgliedschaft als `skipped` ab, mit
--      `processed_at`, leerer Kennung und der Begründung „Empfänger ist kein
--      aktives Büromitglied mehr“ – derselbe Text wie bei Push, damit beide
--      Kanäle dasselbe sagen.
--   2. Der Claim ruft die Bereinigung selbst auf, bevor er Kandidaten auswählt.
--      Damit gilt die Prüfung für jeden Versuch, auch bei direktem Aufruf ohne
--      den 5-Minuten-Lauf.
--   3. Der 5-Minuten-Lauf ruft sie ebenfalls auf – nach dem Abschluss zu alter
--      Zeilen und hängender letzter Versuche, vor dem Weckruf.
--   4. Ein laufender Versuch (Lease noch nicht abgelaufen) wird nicht
--      angefasst, sonst würde die Bereinigung einem aktiven Worker die Zeile
--      unter den Händen wegnehmen.
--
-- Zurückgestellte Zeilen (Ruhezeiten) werden mit abgeschlossen: Wer kein
-- Büromitglied mehr ist, bekommt die Meldung auch nach der Ruhezeit nicht.
--
-- Bewusst nicht Teil der Prüfung: Einstellungen, Adresse und Inhalt. Die
-- Einstellungen prüft weiterhin der Worker (und der Enqueue-Trigger beim
-- Einstellen); hier geht es allein um die Berechtigung am Büro.

CREATE OR REPLACE FUNCTION public.settle_decision_notification_email_dispatches(
  _limit integer DEFAULT 500
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_candidate record;
  v_checked integer := 0;
  v_skipped integer := 0;
BEGIN
  FOR v_candidate IN
    SELECT d.id, d.tenant_id, d.user_id
    FROM public.decision_notification_email_dispatches d
    WHERE (
        d.status = 'pending'
        -- Ein laufender Versuch bleibt unangetastet; nur ein abgestürzter
        -- Versuch nach Ablauf der Lease ist wieder bereinigbar.
        OR (
          d.status = 'processing'
          AND coalesce(d.claimed_at, d.created_at) < now() - interval '10 minutes'
        )
      )
      AND NOT public.is_tenant_member(d.tenant_id, d.user_id)
    ORDER BY d.created_at
    LIMIT greatest(_limit, 1)
    FOR UPDATE OF d SKIP LOCKED
  LOOP
    v_checked := v_checked + 1;

    UPDATE public.decision_notification_email_dispatches d
    SET status = 'skipped',
        processed_at = now(),
        claimed_at = NULL,
        claim_token = NULL,
        last_error = left(
          coalesce(nullif(d.last_error, '') || ' · ', '')
            || 'Empfänger ist kein aktives Büromitglied mehr',
          500
        )
    WHERE d.id = v_candidate.id
      AND d.status IN ('pending', 'processing');

    IF FOUND THEN
      v_skipped := v_skipped + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('checked', v_checked, 'skipped', v_skipped);
END;
$$;
REVOKE ALL ON FUNCTION public.settle_decision_notification_email_dispatches(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_decision_notification_email_dispatches(integer) TO service_role;

COMMENT ON FUNCTION public.settle_decision_notification_email_dispatches(integer) IS
  'Schließt offene E-Mail-Zeilen ab, deren Empfänger kein aktives Büromitglied mehr ist (wie settle_notification_deliveries bei Push). Ein laufender Versuch innerhalb der Lease bleibt unberührt.';

-- ── Claim: erst abschließen, dann beanspruchen ────────────────────────────

CREATE OR REPLACE FUNCTION public.claim_decision_notification_email_dispatches(_limit integer DEFAULT 100)
RETURNS TABLE (
  dispatch_id uuid,
  notification_id uuid,
  notification_type_id uuid,
  tenant_id uuid,
  user_id uuid,
  type_name text,
  title text,
  message text,
  priority text,
  decision_id uuid,
  claim_token uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  -- Zu alte Zeilen abschließen, damit sie nicht als Kandidaten auftauchen und
  -- nicht dauerhaft offen bleiben.
  PERFORM public.skip_stale_decision_notification_email_dispatches();
  -- Mitgliedschaft prüfen: Wer das Büro verlassen hat, bekommt keine Meldung
  -- mehr – auch nicht, wenn sie schon eingeplant war.
  PERFORM public.settle_decision_notification_email_dispatches();

  RETURN QUERY
  WITH candidate AS (
    SELECT d.id
    FROM public.decision_notification_email_dispatches d
    WHERE d.attempts < 3
      AND (d.defer_until IS NULL OR d.defer_until <= now())
      AND (
        d.status = 'pending'
        -- Abgestürzter Lauf mit Restbudget: nach Ablauf der Lease übernehmen.
        OR (d.status = 'processing' AND d.claimed_at < now() - interval '10 minutes')
      )
    ORDER BY d.created_at
    LIMIT greatest(_limit, 1)
    FOR UPDATE OF d SKIP LOCKED
  ), claimed AS (
    UPDATE public.decision_notification_email_dispatches d
    SET status = 'processing',
        attempts = d.attempts + 1,
        claimed_at = now(),
        claim_token = gen_random_uuid()
    FROM candidate c
    WHERE d.id = c.id
    RETURNING d.*
  )
  SELECT c.id, c.notification_id, n.notification_type_id, c.tenant_id, c.user_id,
         nt.name, n.title, n.message, n.priority, c.decision_id, c.claim_token
  FROM claimed c
  JOIN public.notifications n ON n.id = c.notification_id
  JOIN public.notification_types nt ON nt.id = n.notification_type_id;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_decision_notification_email_dispatches(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_decision_notification_email_dispatches(integer) TO service_role;

COMMENT ON FUNCTION public.claim_decision_notification_email_dispatches(integer) IS
  'Beansprucht fällige E-Mail-Zeilen mit Versuchskennung. Davor schließt sie zu alte Zeilen und Zeilen ohne aktive Büromitgliedschaft ab, damit jeder Versuch die Berechtigung neu prüft.';

-- ── 5-Minuten-Lauf: Berechtigung prüfen, dann Weckruf ─────────────────────

CREATE OR REPLACE FUNCTION public.dispatch_decision_notification_email_dispatches(
  _lease interval DEFAULT interval '10 minutes',
  _limit integer DEFAULT 100,
  _max_age interval DEFAULT interval '7 days'
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_url text;
  v_key text;
BEGIN
  -- Alle Bereinigungen laufen auch dann, wenn kein Weckruf möglich ist.
  PERFORM public.skip_stale_decision_notification_email_dispatches(_max_age);
  PERFORM public.fail_abandoned_decision_notification_email_dispatches(_lease);
  PERFORM public.settle_decision_notification_email_dispatches();

  SELECT decrypted_secret INTO v_url
  FROM vault.decrypted_secrets WHERE name = 'supabase_url' LIMIT 1;
  IF v_url IS NULL THEN
    SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets WHERE name = 'project_url' LIMIT 1;
  END IF;
  SELECT decrypted_secret INTO v_key
  FROM vault.decrypted_secrets WHERE name = 'service_role_key' LIMIT 1;

  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE WARNING 'E-Mail-Versand der Entscheidungs-Meldungen nicht angestoßen: Vault-Konfiguration fehlt';
    RETURN false;
  END IF;

  PERFORM net.http_post(
    url := v_url || '/functions/v1/dispatch-decision-notification-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key
    ),
    body := jsonb_build_object('limit', greatest(_limit, 1))
  );

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.dispatch_decision_notification_email_dispatches(interval, integer, interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_decision_notification_email_dispatches(interval, integer, interval) TO service_role;

COMMENT ON FUNCTION public.dispatch_decision_notification_email_dispatches(interval, integer, interval) IS
  '5-Minuten-Lauf der Entscheidungs-E-Mails: schließt zu alte Zeilen, hängende letzte Versuche und Zeilen ohne aktive Büromitgliedschaft ab und stößt danach den Worker an.';
