-- Sicherheitskorrekturen im Gesetzesbereich.
--
-- 1. legal_act_version_read sperrt unveröffentlichte Fassungen zusätzlich zur
--    RLS ausdrücklich selbst. Der Guard greift auch dann, wenn die Funktion aus
--    einer SECURITY-DEFINER-Funktion aufgerufen wird; nur der administrative
--    Schreibzugang (Superadmin/Service-Role) darf Entwürfe lesen.
-- 2. Ein Rechtsstand (knowledge_law_links.legal_as_of) muss im halboffenen
--    Gültigkeitsintervall [valid_from, valid_to) der ausgewählten Normfassung
--    liegen. Die Prüfung erweitert den bestehenden Trigger, der bereits
--    Rechtsakt, dauerhafte Norm und veröffentlichte Fassung prüft.
-- 3. Der Purge-Hinweis zählt auch private Norm-Notizen und Fraktionsvermerke
--    und verlangt bei deren Bestand dieselbe ausdrückliche Bestätigung. Beide
--    werden beim Purge über die bestehenden Fremdschlüssel kaskadierend
--    entfernt; Wissensfragen und Anmerkungen bleiben erhalten.
--
-- Bereits angewendete Migrationen werden nicht verändert.

-- ---------------------------------------------------------------------------
-- 1. Unveröffentlichte Fassungen auch in der Read-RPC sperren
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.legal_act_version_read(p_version uuid)
RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT jsonb_build_object(
    'act', to_jsonb(a),
    'version', to_jsonb(v),
    'is_complete', v.completeness = 'complete'
      AND EXISTS (
        SELECT 1 FROM public.legal_provision_versions pv
        WHERE pv.act_version_id = v.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.legal_provision_versions pv
        WHERE pv.act_version_id = v.id AND pv.completeness <> 'complete'
      ),
    'completeness_notice', CASE
      WHEN v.completeness <> 'complete'
        THEN 'Unvollständige Fassung: Es liegen nicht alle Normen oder nicht alle erforderlichen Metadaten vor.'
      WHEN NOT EXISTS (
        SELECT 1 FROM public.legal_provision_versions pv
        WHERE pv.act_version_id = v.id
      ) THEN 'Unvollständige Fassung: Es sind keine Normen vorhanden.'
      WHEN EXISTS (
        SELECT 1 FROM public.legal_provision_versions pv
        WHERE pv.act_version_id = v.id AND pv.completeness <> 'complete'
      ) THEN 'Unvollständige Fassung: Mindestens eine Normfassung ist unvollständig.'
      ELSE NULL
    END,
    'provisions', coalesce((
      SELECT jsonb_agg(
        to_jsonb(pv) || jsonb_build_object(
          'canonical_key', p.canonical_key,
          'provision_type', p.provision_type
        )
        ORDER BY pv.sort_order, pv.label, pv.id
      )
      FROM public.legal_provision_versions pv
      JOIN public.legal_provisions p
        ON p.id = pv.provision_id AND p.act_id = pv.act_id
      WHERE pv.act_version_id = v.id
    ), '[]'::jsonb)
  )
  FROM public.legal_act_versions v
  JOIN public.legal_acts a ON a.id = v.act_id
  WHERE v.id = p_version
    -- Die RLS bleibt die erste Verteidigungslinie. Dieser Guard schützt
    -- zusätzlich den Aufruf aus einer SECURITY-DEFINER-Funktion, in der RLS
    -- für den Eigentümer nicht greift.
    AND (v.is_published OR public.legal_corpus_can_write());
$$;

ALTER FUNCTION public.legal_act_version_read(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_act_version_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_act_version_read(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_act_version_read(uuid) IS
  'Liest eine veröffentlichte Fassung mit flacher Normliste, Hierarchieverweisen, Vollständigkeitsstatus und Warnung bei unvollständigen Daten; Entwürfe nur für Superadmin/Service-Role.';

-- ---------------------------------------------------------------------------
-- 2. Rechtsstand gegen das Gültigkeitsintervall der gewählten Fassung prüfen
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.knowledge_law_link_validate_provision()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_provision public.legal_provisions;
  v_version public.legal_provision_versions;
  v_act_version public.legal_act_versions;
BEGIN
  IF NEW.legal_act_id IS NULL THEN
    RAISE EXCEPTION 'Wissensbezug ohne Gesetz.'
      USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.legal_acts a WHERE a.id = NEW.legal_act_id) THEN
    RAISE EXCEPTION 'Rechtsakt nicht verfügbar.' USING ERRCODE = '42501';
  END IF;

  IF NEW.legal_provision_version_id IS NOT NULL
     AND NEW.legal_provision_id IS NULL THEN
    SELECT provision_id INTO NEW.legal_provision_id
    FROM public.legal_provision_versions
    WHERE id = NEW.legal_provision_version_id;
  END IF;

  -- Reine Freitextbezüge brauchen keine Normauflösung.
  IF NEW.legal_provision_id IS NULL THEN
    IF NEW.legal_provision_version_id IS NOT NULL THEN
      RAISE EXCEPTION 'Die Normfassung gehört zu keiner dauerhaften Norm.'
        USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;

  -- Ein Rechtsstand ist nur zusammen mit einer konkreten Fassung prüfbar.
  -- Ohne diese Pflicht könnte ein strukturierter Normbezug mit Datum die
  -- Intervallprüfung umgehen, obwohl die Oberfläche beide Felder unabhängig
  -- anbietet.
  IF NEW.legal_as_of IS NOT NULL
     AND NEW.legal_provision_version_id IS NULL THEN
    RAISE EXCEPTION
      'Für einen Rechtsstand muss eine konkrete Normfassung gewählt sein.'
      USING ERRCODE = '22023';
  END IF;

  IF NEW.legal_provision_version_id IS NOT NULL THEN
    SELECT pv.* INTO v_version
    FROM public.legal_provision_versions pv
    WHERE pv.id = NEW.legal_provision_version_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Die Normfassung existiert nicht.' USING ERRCODE = '23503';
    END IF;
    IF v_version.provision_id <> NEW.legal_provision_id THEN
      RAISE EXCEPTION 'Norm und Normfassung gehören nicht zusammen.'
        USING ERRCODE = '22023';
    END IF;
    IF v_version.act_id <> NEW.legal_act_id THEN
      RAISE EXCEPTION 'Normfassung und Gesetz gehören nicht zum selben Rechtsakt.'
        USING ERRCODE = '22023';
    END IF;
    SELECT av.* INTO v_act_version
    FROM public.legal_act_versions av
    WHERE av.id = v_version.act_version_id
      AND av.act_id = NEW.legal_act_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Die Normfassung gehört zu keiner Fassung dieses Rechtsakts.'
        USING ERRCODE = '22023';
    END IF;
    IF NOT v_act_version.is_published THEN
      RAISE EXCEPTION 'Nur veröffentlichte Normfassungen dürfen referenziert werden.'
        USING ERRCODE = '22023';
    END IF;

    -- Der Rechtsstand ist ein Kalendertag im halboffenen Intervall der
    -- gewählten Normfassung. Ohne Datum bleibt der Bezug ein reiner Verweis
    -- auf die Fassung; mit Datum muss er fachlich zu ihr passen. Zusätzlich
    -- muss der Tag in die gewählte Fassung des Rechtsakts fallen, damit eine
    -- dateninkonsistente, zu breite Normfassung kein Datum außerhalb der
    -- Fassung durchlässt.
    IF NEW.legal_as_of IS NOT NULL
       AND NOT (
         v_version.valid_from <= NEW.legal_as_of
         AND (v_version.valid_to IS NULL OR NEW.legal_as_of < v_version.valid_to)
       ) THEN
      RAISE EXCEPTION
        'Der Rechtsstand % liegt außerhalb der Gültigkeit der gewählten Normfassung (% bis %).',
        NEW.legal_as_of,
        v_version.valid_from,
        coalesce(v_version.valid_to::text, 'offen')
        USING ERRCODE = '22023';
    END IF;
    IF NEW.legal_as_of IS NOT NULL
       AND NOT (
         v_act_version.valid_from <= NEW.legal_as_of
         AND (v_act_version.valid_to IS NULL OR NEW.legal_as_of < v_act_version.valid_to)
       ) THEN
      RAISE EXCEPTION
        'Der Rechtsstand % liegt außerhalb der Gültigkeit der gewählten Fassung (% bis %).',
        NEW.legal_as_of,
        v_act_version.valid_from,
        coalesce(v_act_version.valid_to::text, 'offen')
        USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT p.* INTO v_provision
  FROM public.legal_provisions p
  WHERE p.id = NEW.legal_provision_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die dauerhafte Normidentität existiert nicht.'
      USING ERRCODE = '23503';
  END IF;
  IF v_provision.act_id <> NEW.legal_act_id THEN
    RAISE EXCEPTION 'Norm und Gesetz gehören nicht zum selben Rechtsakt.'
      USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END $$;

ALTER FUNCTION public.knowledge_law_link_validate_provision() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_law_link_validate_provision() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.knowledge_law_link_validate_provision() IS
  'Prüft Normbezug, veröffentlichte Fassung und – bei gesetztem Rechtsstand – die Pflicht zu einer konkreten Fassung sowie das halboffene Gültigkeitsintervall von Normfassung und Rechtsaktfassung.';

-- ---------------------------------------------------------------------------
-- 3. Purge-Hinweis um Notizen und Fraktionsvermerke ergänzen
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_usage(p_act uuid)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_links integer := 0;
  v_tenants integer := 0;
  v_questions integer := 0;
  v_comments integer := 0;
  v_proceedings integer := 0;
  v_provision_notes integer := 0;
  v_faction_notes integer := 0;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.legal_acts WHERE id = p_act) THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift existiert nicht.' USING ERRCODE = '23503';
  END IF;

  SELECT count(DISTINCT l.id)::integer,
         count(DISTINCT l.tenant_id)::integer,
         count(DISTINCT l.question_id)::integer
  INTO v_links, v_tenants, v_questions
  FROM public.knowledge_law_links l
  WHERE l.legal_act_id = p_act;

  SELECT count(DISTINCT c.id)::integer INTO v_comments
  FROM public.knowledge_law_links l
  JOIN public.knowledge_question_comments c
    ON c.question_id = l.question_id AND c.tenant_id = l.tenant_id
  WHERE l.legal_act_id = p_act;

  SELECT count(*)::integer INTO v_proceedings
  FROM public.law_proceedings lp
  WHERE lp.legal_act_id = p_act;

  SELECT count(*)::integer INTO v_provision_notes
  FROM public.law_provision_notes n
  WHERE n.act_id = p_act;

  SELECT count(*)::integer INTO v_faction_notes
  FROM public.law_fraktion_notes n
  WHERE n.act_id = p_act;

  RETURN jsonb_build_object(
    'links', v_links,
    'tenants', v_tenants,
    'questions', v_questions,
    'comments', v_comments,
    'proceedings', v_proceedings,
    'provision_notes', v_provision_notes,
    'faction_notes', v_faction_notes
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_usage(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_usage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_usage(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_usage(uuid) IS
  'Zählt Wissensbezüge, betroffene Büros, Anmerkungen, Vorgänge, private Norm-Notizen und Fraktionsvermerke eines zentralen Rechtsakts.';

CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_purge(
  p_act uuid,
  p_revision integer,
  p_acknowledge_usage boolean DEFAULT false
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
  v_usage jsonb;
  v_versions integer := 0;
  v_provisions integer := 0;
  v_provision_versions integer := 0;
  v_links_released integer := 0;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_act
  FROM public.legal_acts
  WHERE id = p_act
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift existiert nicht.' USING ERRCODE = '23503';
  END IF;
  IF v_act.revision IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift wurde inzwischen geändert. Bitte neu laden.'
      USING ERRCODE = 'PT409';
  END IF;

  IF v_act.archived_at IS NULL
     AND v_act.ever_published THEN
    RAISE EXCEPTION 'Endgültiges Löschen ist nur für archivierte oder nie veröffentlichte Rechtsvorschriften zulässig. Bitte die Akte zuerst archivieren.'
      USING ERRCODE = '55000';
  END IF;

  v_usage := public.legal_corpus_admin_act_usage(p_act);
  IF (
    (v_usage ->> 'links')::integer > 0
    OR (v_usage ->> 'questions')::integer > 0
    OR (v_usage ->> 'comments')::integer > 0
    OR (v_usage ->> 'proceedings')::integer > 0
    OR (v_usage ->> 'provision_notes')::integer > 0
    OR (v_usage ->> 'faction_notes')::integer > 0
  ) AND NOT coalesce(p_acknowledge_usage, false) THEN
    RAISE EXCEPTION 'Zu dieser Rechtsvorschrift bestehen Wissensbezüge, Anmerkungen, Notizen, Fraktionsvermerke oder Vorgänge. Bitte die Warnung ausdrücklich bestätigen.'
      USING ERRCODE = '55000';
  END IF;

  SELECT count(*)::integer INTO v_versions
  FROM public.legal_act_versions WHERE act_id = p_act;
  SELECT count(*)::integer INTO v_provisions
  FROM public.legal_provisions WHERE act_id = p_act;
  SELECT count(*)::integer INTO v_provision_versions
  FROM public.legal_provision_versions WHERE act_id = p_act;

  PERFORM set_config('legal.admin_purge', 'on', true);

  -- Fragen und Antworten der Büros bleiben erhalten; nur der Gesetzesbezug
  -- entfällt mit dem endgültig gelöschten Text. Die betroffenen Fragen
  -- erhalten dieselbe Revisions- und Metadatenspur wie beim einzelnen Entfernen.
  UPDATE public.knowledge_questions AS question
  SET revision = question.revision + 1,
      metadata_revision = question.metadata_revision + 1,
      metadata_event = 'law_link_removed',
      metadata_note = NULL,
      updated_at = now(),
      updated_by = coalesce(auth.uid(), question.updated_by)
  WHERE EXISTS (
    SELECT 1 FROM public.knowledge_law_links AS link
    WHERE link.question_id = question.id
      AND link.tenant_id = question.tenant_id
      AND link.legal_act_id = p_act
      AND link.superseded_at IS NULL
  );

  DELETE FROM public.knowledge_law_links WHERE legal_act_id = p_act;
  GET DIAGNOSTICS v_links_released = ROW_COUNT;

  DELETE FROM public.legal_provision_versions WHERE act_id = p_act;
  DELETE FROM public.legal_provisions WHERE act_id = p_act;
  DELETE FROM public.legal_act_versions WHERE act_id = p_act;
  DELETE FROM public.legal_acts WHERE id = p_act;

  PERFORM set_config('legal.admin_purge', 'off', true);

  RETURN jsonb_build_object(
    'id', v_act.id,
    'canonical_key', v_act.canonical_key,
    'title', v_act.title,
    'versions', v_versions,
    'provisions', v_provisions,
    'provision_versions', v_provision_versions,
    'links_released', v_links_released,
    'questions', (v_usage ->> 'questions')::integer,
    'comments', (v_usage ->> 'comments')::integer,
    'proceedings', (v_usage ->> 'proceedings')::integer,
    'provision_notes', (v_usage ->> 'provision_notes')::integer,
    'faction_notes', (v_usage ->> 'faction_notes')::integer
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) IS
  'Entfernt eine archivierte oder nie veröffentlichte Rechtsvorschrift endgültig; bestehende Wissensbezüge, Notizen und Fraktionsvermerke werden bestätigt und gelöscht, Fragen bleiben erhalten; nur Superadmin.';

-- ---------------------------------------------------------------------------
-- 4. Definer-Lesepfad für Norm-Notizen auf veröffentlichte Fassungen begrenzen
-- ---------------------------------------------------------------------------

-- Die Notiz-RPCs sind SECURITY DEFINER und umgehen damit die Lesepolicies aus
-- 20261204001600. Ohne die folgenden Guards könnte ein Mitglied mit einer
-- bekannten Entwurfs-UUID die Fassungsbezeichnung eines Entwurfs auslesen oder
-- eine Notiz an einen Entwurf binden. Der Schreibpfad wird zusätzlich durch
-- einen Trigger geschützt, damit auch direkte Einfügungen nicht an Entwürfen
-- hängen bleiben.

CREATE OR REPLACE FUNCTION public.law_provision_notes_list(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid DEFAULT NULL
) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_items jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für die Notizen dieses Büros.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.legal_provisions
    WHERE id = p_provision AND act_id = p_act
  ) THEN
    RAISE EXCEPTION 'Die Norm gehört nicht zur angegebenen Rechtsvorschrift.'
      USING ERRCODE = '22023';
  END IF;
  IF p_version IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.legal_provision_versions pv
    WHERE pv.provision_id = p_provision
      AND pv.act_id = p_act
      AND pv.act_version_id = p_version
  ) THEN
    RAISE EXCEPTION 'Die Fassung enthält diese Norm nicht.'
      USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(jsonb_agg(item ORDER BY created_at DESC, id), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT
      n.id,
      n.provision_id,
      n.version_id,
      n.question_id,
      n.body,
      n.revision,
      n.created_by,
      n.created_at,
      n.updated_at,
      coalesce(nullif(btrim(pr.display_name), ''), 'Unbekannt') AS author_name,
      v.version_label,
      q.title AS question_title,
      (n.created_by = auth.uid()
        AND (n.version_id IS NULL OR v.id IS NOT NULL)) AS can_edit,
      (n.created_by = auth.uid()) AS can_delete,
      n.created_at AS sort_created_at
    FROM public.law_provision_notes n
    LEFT JOIN public.profiles pr
      ON pr.user_id = n.created_by AND pr.tenant_id = n.tenant_id
    LEFT JOIN public.legal_act_versions v
      ON v.id = n.version_id AND v.is_published
    LEFT JOIN public.knowledge_questions q
      ON q.id = n.question_id AND q.tenant_id = n.tenant_id
    WHERE n.tenant_id = p_tenant
      AND n.act_id = p_act
      AND n.provision_id = p_provision
      AND (p_version IS NULL OR n.version_id = p_version)
  ) item;

  RETURN jsonb_build_object('items', v_items, 'total', jsonb_array_length(v_items));
END $$;

ALTER FUNCTION public.law_provision_notes_list(uuid, uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_notes_list(uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_notes_list(uuid, uuid, uuid, uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_provision_notes_list(uuid, uuid, uuid, uuid) IS
  'Listet ausschließlich die Notizen des angegebenen Büros zu einer Norm; Fassungsbezeichnungen nur für veröffentlichte Fassungen.';

CREATE OR REPLACE FUNCTION public.law_provision_notes_guard_published_version()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.version_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.legal_act_versions av
    WHERE av.id = NEW.version_id
      AND av.is_published
  ) THEN
    RAISE EXCEPTION 'Notizen dürfen nur an veröffentlichte Fassungen gebunden werden.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION public.law_provision_notes_guard_published_version() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_notes_guard_published_version() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS law_provision_notes_guard_published_version ON public.law_provision_notes;
CREATE TRIGGER law_provision_notes_guard_published_version
  BEFORE INSERT OR UPDATE ON public.law_provision_notes
  FOR EACH ROW EXECUTE FUNCTION public.law_provision_notes_guard_published_version();

COMMENT ON FUNCTION public.law_provision_notes_guard_published_version() IS
  'Verhindert Norm-Notizen an unveröffentlichten Fassungen, auch über SECURITY-DEFINER-RPCs.';

COMMENT ON TABLE public.law_provision_notes IS
  'Mandantenprivate Notizen zu einer Norm/Fassung; kein Bestandteil der Wissenssuche; werden beim Purge der Akte kaskadierend gelöscht.';

COMMENT ON TABLE public.law_fraktion_notes IS
  'Offizieller Fraktions-Fachvermerk je dauerhafter Norm; kein Wissensbestand; wird beim Purge der Akte kaskadierend gelöscht.';

-- ---------------------------------------------------------------------------
-- 5. Bestandsdaten sichtbar machen, ohne den Deploy zu blockieren
-- ---------------------------------------------------------------------------

-- Die Prüfung im Trigger gilt für neue und geänderte Bezüge. Bereits
-- vorhandene, fachlich ungültige Rechtsstände werden nicht stillschweigend
-- verändert; sie werden beim nächsten Schreibzugriff abgewiesen. Damit die
-- Migration den Deploy nicht an Altdaten scheitern lässt, meldet sie die
-- Anzahl nur als Warnung. Die Prüfquery steht in
-- docs/legal-security-hardening.md.
DO $$
DECLARE
  v_invalid_dates integer;
  v_unversioned_dates integer;
  v_draft_links integer;
BEGIN
  SELECT count(*) INTO v_invalid_dates
  FROM public.knowledge_law_links l
  JOIN public.legal_provision_versions pv
    ON pv.id = l.legal_provision_version_id
  JOIN public.legal_act_versions av
    ON av.id = pv.act_version_id
  WHERE l.legal_as_of IS NOT NULL
    AND NOT (
      pv.valid_from <= l.legal_as_of
      AND (pv.valid_to IS NULL OR l.legal_as_of < pv.valid_to)
      AND av.valid_from <= l.legal_as_of
      AND (av.valid_to IS NULL OR l.legal_as_of < av.valid_to)
    );
  IF v_invalid_dates > 0 THEN
    RAISE WARNING
      'legal_as_of: % bestehende Wissensbezüge liegen außerhalb der Gültigkeit ihrer Fassung und werden bei der nächsten Änderung abgewiesen. Prüfquery: docs/legal-security-hardening.md.',
      v_invalid_dates;
  END IF;

  SELECT count(*) INTO v_unversioned_dates
  FROM public.knowledge_law_links l
  WHERE l.legal_provision_id IS NOT NULL
    AND l.legal_as_of IS NOT NULL
    AND l.legal_provision_version_id IS NULL;
  IF v_unversioned_dates > 0 THEN
    RAISE WARNING
      'legal_as_of: % bestehende strukturierte Wissensbezüge tragen einen Rechtsstand ohne konkrete Normfassung und werden bei der nächsten Änderung abgewiesen.',
      v_unversioned_dates;
  END IF;

  SELECT count(*) INTO v_draft_links
  FROM public.knowledge_law_links l
  JOIN public.legal_provision_versions pv
    ON pv.id = l.legal_provision_version_id
  JOIN public.legal_act_versions av
    ON av.id = pv.act_version_id
  WHERE NOT av.is_published;
  IF v_draft_links > 0 THEN
    RAISE WARNING
      'legal_as_of: % bestehende Wissensbezüge verweisen auf unveröffentlichte Fassungen und werden bei der nächsten Änderung abgewiesen.',
      v_draft_links;
  END IF;
END $$;
