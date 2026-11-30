-- Vertraulichkeitsmodus für Push-Meldungen: standardmäßig datensparsam.
--
-- Push-Meldungen zeigen Titel und Text der Meldung auf dem Sperrbildschirm eines
-- Telefons oder Rechners – dort ohne Anmeldung lesbar. Im parlamentarischen
-- Umfeld genügt das, um Vorgänge, Namen oder Fristen sichtbar zu machen, bevor
-- sich jemand angemeldet hat.
--
-- Ab jetzt gilt:
--   1. `user_notification_privacy` hält je Person einen Modus:
--        full    – Titel und Text wie in der App (bewusste Entscheidung),
--        generic – fester neutraler Titel und Hinweis, kein Inhalt
--                  (**Standard**, auch ohne Zeile in der Tabelle),
--        hidden  – nur neutraler Titel, kein Text.
--   2. `notification_push_text` setzt den Modus an der Stelle durch, an der die
--      Zustellzeile an den Kanal geht (`claim_notification_deliveries`). Die
--      Kanäle selbst senden unverändert, was sie bekommen – Web-Push und Expo
--      erhalten also nie den vollen Text, wenn der Modus es nicht erlaubt.
--   3. Die Meldung in der App bleibt vollständig. Der Modus betrifft
--      ausschließlich die Anzeige außerhalb der angemeldeten Sitzung, nicht die
--      Inbox, die E-Mail oder die Daten in `notifications`.
--   4. `set_notification_privacy_mode(_mode)` ist der einzige Schreibweg. Er gilt
--      immer für die angemeldete Person selbst; ein unbekannter Modus wird mit
--      `22023` abgewiesen.
--
-- Bewusst nicht Teil davon: Inhalte in `data` (etwa IDs) und der Absendertext –
-- sie erscheinen nicht auf dem Sperrbildschirm. Wer den vollen Text will,
-- wählt `full`; ohne Wahl bleibt es beim neutralen Text.

CREATE TABLE IF NOT EXISTS public.user_notification_privacy (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'generic'
    CHECK (mode IN ('full', 'generic', 'hidden')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.user_notification_privacy IS
  'Vertraulichkeitsmodus je Person für Push-Meldungen außerhalb der angemeldeten Sitzung. Ohne Zeile gilt generic (kein Inhalt auf dem Sperrbildschirm).';

ALTER TABLE public.user_notification_privacy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_notification_privacy FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.user_notification_privacy TO authenticated;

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

DROP TRIGGER IF EXISTS update_user_notification_privacy_updated_at ON public.user_notification_privacy;
CREATE TRIGGER update_user_notification_privacy_updated_at
  BEFORE UPDATE ON public.user_notification_privacy
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ── Text für die Anzeige außerhalb der App ────────────────────────────────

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

-- ── Schreibweg ────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_notification_privacy_mode(_mode text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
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

-- ── Durchsetzung an der Übergabe an die Kanäle ────────────────────────────
-- Grundlage ist die Fassung aus `20261128301000_notification_delivery_claim_token`
-- (Neuanlage mit `claim_token`), nicht die ältere aus 20261128300000: Jeder
-- Beanspruchung würfelt weiterhin eine neue Kennung, und die Rückgabe enthält
-- sie. Sonst könnten die Worker ihr Ergebnis nicht mehr verbuchen, weil
-- `finish_notification_delivery` eine gültige Kennung verlangt. Auswahl,
-- Lease, Versuchszähler, Berechtigungsprüfung und Verbuchung bleiben
-- unverändert; nur Titel und Text kommen zusätzlich aus
-- `notification_push_text`. Die Meldung selbst bleibt vollständig.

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
  -- Jeder Versuch prüft die Berechtigung neu, nicht nur das Einstellen.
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
