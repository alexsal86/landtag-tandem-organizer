-- Aufräumen der durch Demo-Daten ausgelösten In-App-Benachrichtigungen.
--
-- Aufgaben- und Termin-Trigger legen beim Anlegen Benachrichtigungen an. Diese
-- Zeilen tragen die auslösende ID in `data` (etwa `task_id` oder
-- `appointment_id`), gehören aber nicht zur lokalen Laufakte des Browsers.
-- Ein direkter DELETE ist für Clients nicht erlaubt.
--
-- Die Funktion löscht deshalb serverseitig ausschließlich Meldungen
--   * desselben Büros,
--   * des angemeldeten Kontos und
--   * mit einem Bezug auf eine übergebene ID aus genau diesem Demo-Lauf.
--
-- Die Rollenprüfung verhindert, dass ein normales Konto den Aufräumweg benutzt.
-- Die Begrenzung auf `auth.uid()` verhindert, dass fremde Postfächer bereinigt
-- werden: Meldungen anderer Konten (etwa zugewiesener Kolleginnen und Kollegen)
-- bleiben bestehen, weil ein Client deren Postfach nicht verifizieren kann.
-- Zustellungen und E-Mail-Aufträge hängen per ON DELETE CASCADE an der Meldung
-- und verschwinden mit ihr. Audit-Einträge werden nicht berührt.
--
-- Hinweis: 20261130150000_demo_notification_office_purge.sql ersetzt diese
-- Funktion durch dieselbe gemeinsame Prüfung, die auch der büroweite Weg und
-- der Trockenlauf nutzen. Diese Datei bleibt als Nachweis des ersten Schritts.

CREATE OR REPLACE FUNCTION public.purge_demo_notifications(
  p_tenant_id uuid,
  p_entity_ids uuid[]
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_ids text[];
  v_deleted integer := 0;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Keine Anmeldung' USING ERRCODE = '42501';
  END IF;

  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Büro ist erforderlich' USING ERRCODE = '22023';
  END IF;

  IF NOT (
    public.is_superadmin(v_user)
    OR public.is_tenant_admin(v_user, p_tenant_id)
  ) THEN
    RAISE EXCEPTION 'Keine Berechtigung zum Aufräumen der Testdaten'
      USING ERRCODE = '42501';
  END IF;

  IF p_entity_ids IS NULL OR cardinality(p_entity_ids) = 0 THEN
    RETURN 0;
  END IF;

  IF cardinality(p_entity_ids) > 2000 THEN
    RAISE EXCEPTION 'Zu viele Datensatz-IDs für einen Aufräumlauf'
      USING ERRCODE = '22023';
  END IF;

  -- Einmal auf Text normalisieren: `jsonb_each_text` liefert Text, UUIDs werden
  -- kleingeschrieben verglichen. Danach genügt je Meldung eine Array-Suche
  -- statt einer Unterabfrage je Feld.
  v_ids := ARRAY(
    SELECT DISTINCT lower(candidate::text)
    FROM unnest(p_entity_ids) AS ids(candidate)
  );

  DELETE FROM public.notifications AS n
  WHERE n.user_id = v_user
    -- Ältere Meldungen ohne Büro-Stempel bleiben für ihr Konto erreichbar; der
    -- Bezug auf eine ID des Laufs begrenzt sie weiterhin auf diese Testdaten.
    AND (n.tenant_id = p_tenant_id OR n.tenant_id IS NULL)
    AND jsonb_typeof(n.data) = 'object'
    AND EXISTS (
      SELECT 1
      FROM jsonb_each_text(n.data) AS field(key, value)
      WHERE lower(field.value) = ANY (v_ids)
    );

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

COMMENT ON FUNCTION public.purge_demo_notifications(uuid, uuid[]) IS
  'Löscht trigger-erzeugte In-App-Benachrichtigungen des angemeldeten Kontos, die auf IDs eines Demo-Laufs verweisen; nur für Büro-Admins und auf das angegebene Büro begrenzt.';

-- Nur angemeldete Konten: `service_role` hat keine Anmeldung und würde die
-- Funktion ohnehin mit „Keine Anmeldung“ verlassen.
REVOKE ALL ON FUNCTION public.purge_demo_notifications(uuid, uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.purge_demo_notifications(uuid, uuid[]) TO authenticated;
