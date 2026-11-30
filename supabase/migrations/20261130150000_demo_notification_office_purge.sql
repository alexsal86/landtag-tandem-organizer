-- Büroweiter Aufräumweg für Demo-Benachrichtigungen, Trockenlauf und Nachkontrolle.
--
-- Demo-Entscheidungen mit `visible_to_all` legen über
-- notify_decision_visible_to_all für jedes andere aktive Büro-Mitglied eine
-- Meldung an. Der kontobegrenzte Weg aus 20261130120000_demo_notification_cleanup.sql
-- erreicht diese Postfächer nicht; sie blieben nach dem Aufräumen als Verweis
-- auf gelöschte Entscheidungen zurück.
--
-- Deshalb:
--   * `demo_notification_ids` – eine Prüfung für alle Wege (Büro, optional
--     büroweit statt nur eigenes Konto, IDs des Laufs).
--   * `purge_demo_notifications` – unverändert kontobegrenzt (Bestandsschutz).
--   * `purge_demo_notifications_office` – löscht die Meldungen aller Konten im
--     angegebenen Büro, die auf IDs genau dieses Laufs verweisen.
--   * `count_demo_notifications` – Trockenlauf vor und Nachkontrolle nach dem
--     Löschen mit derselben Prüfung.
--
-- Grenzen: Anmeldung erforderlich, nur Büro-Admins (oder Superadmins), immer
-- auf ein Büro begrenzt, und ausschließlich Meldungen, deren `data` eine
-- übergebene ID enthält. Ohne passende ID bleibt jede Meldung unangetastet –
-- auch die eines Kollegen.

CREATE OR REPLACE FUNCTION public.assert_demo_notification_admin(
  p_tenant_id uuid,
  p_entity_ids uuid[],
  p_max_ids integer DEFAULT 2000
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user uuid := auth.uid();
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

  IF p_entity_ids IS NOT NULL AND cardinality(p_entity_ids) > p_max_ids THEN
    RAISE EXCEPTION 'Zu viele Datensatz-IDs für einen Aufräumlauf'
      USING ERRCODE = '22023';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.assert_demo_notification_admin(uuid, uuid[], integer) IS
  'Gemeinsame Grenze für den Demo-Aufräumweg: Anmeldung, Büro-Admin und höchstens 2.000 IDs.';

CREATE OR REPLACE FUNCTION public.demo_notification_ids(
  p_tenant_id uuid,
  p_entity_ids uuid[],
  p_office_wide boolean
)
RETURNS TABLE(notification_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT n.id
  FROM public.notifications AS n
  WHERE (p_office_wide OR n.user_id = auth.uid())
    -- Ältere Meldungen ohne Büro-Stempel bleiben erreichbar; der Bezug auf eine
    -- ID des Laufs begrenzt sie weiterhin auf diese Testdaten.
    AND (n.tenant_id = p_tenant_id OR n.tenant_id IS NULL)
    AND jsonb_typeof(n.data) = 'object'
    AND EXISTS (
      SELECT 1
      FROM jsonb_each_text(n.data) AS field(key, value)
      WHERE lower(field.value) = ANY (
        ARRAY(
          SELECT DISTINCT lower(candidate::text)
          FROM unnest(p_entity_ids) AS ids(candidate)
        )
      )
    );
$$;

COMMENT ON FUNCTION public.demo_notification_ids(uuid, uuid[], boolean) IS
  'Eine Prüfung für Aufräumen, Trockenlauf und Nachkontrolle: Meldungen des Büros (optional aller Konten), deren data eine ID des Laufs enthält.';

-- Kontobegrenzter Weg: unverändertes Verhalten, jetzt mit gemeinsamer Prüfung.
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
  v_deleted integer := 0;
BEGIN
  PERFORM public.assert_demo_notification_admin(p_tenant_id, p_entity_ids);

  DELETE FROM public.notifications AS n
  WHERE n.id IN (
    SELECT target.notification_id
    FROM public.demo_notification_ids(p_tenant_id, p_entity_ids, false) AS target
  );

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

COMMENT ON FUNCTION public.purge_demo_notifications(uuid, uuid[]) IS
  'Löscht trigger-erzeugte In-App-Benachrichtigungen des angemeldeten Kontos, die auf IDs eines Demo-Laufs verweisen; nur für Büro-Admins und auf das angegebene Büro begrenzt.';

-- Büroweiter Weg: erreicht auch die Postfächer der Kolleginnen und Kollegen.
CREATE OR REPLACE FUNCTION public.purge_demo_notifications_office(
  p_tenant_id uuid,
  p_entity_ids uuid[]
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  PERFORM public.assert_demo_notification_admin(p_tenant_id, p_entity_ids);

  DELETE FROM public.notifications AS n
  WHERE n.id IN (
    SELECT target.notification_id
    FROM public.demo_notification_ids(p_tenant_id, p_entity_ids, true) AS target
  );

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

COMMENT ON FUNCTION public.purge_demo_notifications_office(uuid, uuid[]) IS
  'Löscht Demo-Benachrichtigungen aller Konten im angegebenen Büro, deren data auf IDs des Laufs verweist; nur für Büro-Admins, bürogebunden und ohne Freibrief für andere Meldungen.';

-- Trockenlauf und Nachkontrolle mit derselben Prüfung wie das Löschen.
CREATE OR REPLACE FUNCTION public.count_demo_notifications(
  p_tenant_id uuid,
  p_entity_ids uuid[],
  p_office_wide boolean DEFAULT true
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  PERFORM public.assert_demo_notification_admin(p_tenant_id, p_entity_ids);

  SELECT count(*) INTO v_count
  FROM public.demo_notification_ids(p_tenant_id, p_entity_ids, coalesce(p_office_wide, true)) AS target;

  RETURN v_count;
END;
$$;

COMMENT ON FUNCTION public.count_demo_notifications(uuid, uuid[], boolean) IS
  'Zählt die Meldungen, die der Aufräumweg entfernen würde (Trockenlauf) bzw. noch nicht entfernt hat (Nachkontrolle).';

-- Interne Helfer: nur aus den SECURITY-DEFINER-Funktionen erreichbar.
REVOKE ALL ON FUNCTION public.assert_demo_notification_admin(uuid, uuid[], integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.demo_notification_ids(uuid, uuid[], boolean) FROM PUBLIC, anon, authenticated;

-- Öffentliche Wege: nur angemeldete Konten, service_role hat keine Anmeldung.
REVOKE ALL ON FUNCTION public.purge_demo_notifications(uuid, uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.purge_demo_notifications(uuid, uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION public.purge_demo_notifications_office(uuid, uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.purge_demo_notifications_office(uuid, uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION public.count_demo_notifications(uuid, uuid[], boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.count_demo_notifications(uuid, uuid[], boolean) TO authenticated;
