-- Push-Zustellung endet mit der Sitzung des Geräts.
--
-- Ein Web-Push-Abo und ein mobiler Token gehörten bisher nur einem Konto. Auf
-- einem gemeinsam genutzten Rechner erhielt nach der Abmeldung weiterhin die
-- abgemeldete Person Meldungen, und ein Mobilgerät klingelte nach dem Abmelden
-- weiter. Jetzt tragen beide Zeilen zusätzlich die Gerätekennung
-- (`device_id`, dieselbe zufällige Kennung wie in `user_sessions`), und beim
-- Ende der Sitzung dieses Geräts werden genau seine Ziele deaktiviert.
--
-- Zwei Wege greifen:
-- 1. `deactivate_my_push_targets` – der Client ruft es vor dem Beenden seiner
--    Sitzung auf (prüft `auth.uid()`, betrifft nur das eigene Gerät).
-- 2. Ein Trigger auf `user_sessions` – endet die letzte Sitzungszeile eines
--    Geräts (Abmeldung, serverseitiger Entzug, Aufräumen), wird die Zustellung
--    freigegeben, auch wenn der Client nicht mehr dazu kommt.
--
-- Offene Zustellzeilen dieser Ziele werden als `skipped` markiert, damit eine
-- bereits eingestellte Meldung nicht nachgeliefert wird. Andere Geräte des
-- Kontos bleiben unberührt; erneutes Anmelden setzt `is_active` wieder auf true
-- (Upsert in `useNotifications`).

ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS device_id text;

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_device
  ON public.push_subscriptions (user_id, device_id);

-- ── Freigabe eines Geräts ─────────────────────────────────────────────────
-- Nur für den Trigger bzw. die geprüfte Hülle aufrufbar: Die Funktion nimmt
-- Konto und Gerät als Parameter und prüft selbst keine Anmeldung.
CREATE OR REPLACE FUNCTION public.deactivate_push_targets(
  p_user_id uuid,
  p_device_id text,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_web integer := 0;
  v_mobile integer := 0;
  v_skipped integer := 0;
BEGIN
  IF p_user_id IS NULL OR p_device_id IS NULL OR btrim(p_device_id) = '' THEN
    RAISE EXCEPTION 'Konto und Gerätekennung sind erforderlich' USING ERRCODE = '22023';
  END IF;

  UPDATE public.push_subscriptions ps
  SET is_active = false
  WHERE ps.user_id = p_user_id
    AND ps.device_id = p_device_id
    AND ps.is_active;
  GET DIAGNOSTICS v_web = ROW_COUNT;

  UPDATE public.mobile_push_tokens mt
  SET is_active = false
  WHERE mt.user_id = p_user_id
    AND mt.device_id = p_device_id
    AND mt.is_active;
  GET DIAGNOSTICS v_mobile = ROW_COUNT;

  UPDATE public.notification_deliveries d
  SET status = 'skipped',
      last_error = coalesce(nullif(btrim(p_reason), ''), 'device signed out'),
      updated_at = now()
  WHERE d.status = 'pending'
    AND d.user_id = p_user_id
    AND (
      (
        d.channel = 'web_push'
        AND EXISTS (
          SELECT 1 FROM public.push_subscriptions ps
          WHERE ps.id = d.target_id
            AND ps.user_id = p_user_id
            AND ps.device_id = p_device_id
        )
      )
      OR (
        d.channel = 'mobile_push'
        AND EXISTS (
          SELECT 1 FROM public.mobile_push_tokens mt
          WHERE mt.id = d.target_id
            AND mt.user_id = p_user_id
            AND mt.device_id = p_device_id
        )
      )
    );
  GET DIAGNOSTICS v_skipped = ROW_COUNT;

  RETURN jsonb_build_object(
    'subscriptions', v_web,
    'tokens', v_mobile,
    'deliveriesSkipped', v_skipped
  );
END;
$$;

REVOKE ALL ON FUNCTION public.deactivate_push_targets(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- ── Geprüfte Hülle für den Client ─────────────────────────────────────────
-- Ein Client kann nur die Ziele seines eigenen Kontos und nur für die von ihm
-- genannte Gerätekennung freigeben.
CREATE OR REPLACE FUNCTION public.deactivate_my_push_targets(p_device_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Keine Anmeldung' USING ERRCODE = '42501';
  END IF;

  RETURN public.deactivate_push_targets(v_user, p_device_id, 'signed out');
END;
$$;

REVOKE ALL ON FUNCTION public.deactivate_my_push_targets(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deactivate_my_push_targets(text) TO authenticated;

-- ── Sitzungsende gibt die Zustellung frei ─────────────────────────────────
-- Eine zweite Sitzungszeile desselben Geräts (etwa ein zweiter Tab mit eigener
-- Anmeldung) hält die Zustellung am Leben: Erst wenn keine Zeile mehr für das
-- Gerät existiert, ist das Gerät abgemeldet.
CREATE OR REPLACE FUNCTION public.release_push_targets_on_session_end()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.device_id IS NULL OR btrim(OLD.device_id) = '' THEN
    RETURN OLD;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_sessions s
    WHERE s.user_id = OLD.user_id
      AND s.device_id = OLD.device_id
  ) THEN
    RETURN OLD;
  END IF;

  PERFORM public.deactivate_push_targets(OLD.user_id, OLD.device_id, 'session ended');
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.release_push_targets_on_session_end() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS user_sessions_release_push_targets ON public.user_sessions;
CREATE TRIGGER user_sessions_release_push_targets
  AFTER DELETE ON public.user_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.release_push_targets_on_session_end();
