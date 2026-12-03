-- Depublizieren und erweitertes Löschen zentraler Rechtsvorschriften.
--
-- Veröffentlichte Fassungen können durch einen Superadmin wieder
-- depubliziert werden. Das Löschen einer Akte ist nun auch mit
-- veröffentlichten Fassungen möglich, verlangt aber eine ausdrückliche
-- Bestätigung, wenn Fragen, Anmerkungen oder Mandantenverknüpfungen bestehen.
-- Die bestehenden Trigger bleiben für normale Schreibwege aktiv; nur die
-- beiden Verwaltungs-RPCs setzen für ihre Transaktion eine lokale Ausnahme.

-- Bestehende Wissensbezüge und Anmerkungen zu einer Akte zählen, ohne Inhalte
-- oder Mandantenzuordnungen offenzulegen.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_usage(p_act uuid)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_linked_laws integer := 0;
  v_links integer := 0;
  v_questions integer := 0;
  v_comments integer := 0;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.legal_acts WHERE id = p_act) THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift existiert nicht.' USING ERRCODE = '23503';
  END IF;

  SELECT count(*)::integer INTO v_linked_laws
  FROM public.laws
  WHERE legal_act_id = p_act;

  SELECT
    count(DISTINCT l.id)::integer,
    count(DISTINCT l.question_id)::integer,
    count(DISTINCT c.id)::integer
  INTO v_links, v_questions, v_comments
  FROM public.laws law
  JOIN public.knowledge_law_links l
    ON l.law_id = law.id AND l.tenant_id = law.tenant_id
  LEFT JOIN public.knowledge_question_comments c
    ON c.question_id = l.question_id AND c.tenant_id = l.tenant_id
  WHERE law.legal_act_id = p_act;

  RETURN jsonb_build_object(
    'linked_laws', v_linked_laws,
    'links', v_links,
    'questions', v_questions,
    'comments', v_comments
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_usage(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_usage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_usage(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_usage(uuid) IS
  'Zählt verknüpfte Mandantenakten, Wissensbezüge, Fragen und Anmerkungen einer zentralen Rechtsvorschrift; nur Superadmin.';

-- Beim endgültigen Löschen einer zentralen Akte werden ihre append-only
-- Verknüpfungsereignisse nicht verworfen, sondern unverändert in dieses Archiv
-- übernommen. Die historischen IDs bleiben ohne Fremdschlüssel erhalten, damit
-- die Audit-Historie auch nach dem Löschen der Akte und einer späteren
-- Entkopplung der Mandantenakte nachvollziehbar bleibt.
CREATE TABLE IF NOT EXISTS public.law_legal_act_link_event_archive (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id uuid NOT NULL UNIQUE,
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    law_id uuid NOT NULL,
    previous_legal_act_id uuid,
    legal_act_id uuid,
    action text NOT NULL,
    changed_by uuid,
    changed_at timestamp with time zone NOT NULL,
    archived_at timestamp with time zone NOT NULL DEFAULT now(),
    archived_by uuid,
    archive_reason text NOT NULL,
    CONSTRAINT law_legal_act_link_event_archive_action_check
      CHECK (action IN ('linked', 'changed', 'unlinked')),
    CONSTRAINT law_legal_act_link_event_archive_change_check
      CHECK (
        (action = 'linked' AND previous_legal_act_id IS NULL AND legal_act_id IS NOT NULL)
        OR (action = 'changed' AND previous_legal_act_id IS NOT NULL
          AND legal_act_id IS NOT NULL AND previous_legal_act_id <> legal_act_id)
        OR (action = 'unlinked' AND previous_legal_act_id IS NOT NULL AND legal_act_id IS NULL)
      ),
    CONSTRAINT law_legal_act_link_event_archive_reason_check
      CHECK (length(btrim(archive_reason)) BETWEEN 1 AND 500)
);

ALTER TABLE public.law_legal_act_link_event_archive OWNER TO postgres;

CREATE INDEX IF NOT EXISTS law_legal_act_link_event_archive_law_idx
  ON public.law_legal_act_link_event_archive (tenant_id, law_id, changed_at DESC, id DESC);

ALTER TABLE public.law_legal_act_link_event_archive ENABLE ROW LEVEL SECURITY;

CREATE POLICY law_legal_act_link_event_archive_read
  ON public.law_legal_act_link_event_archive
  FOR SELECT TO authenticated
  USING (public.knowledge_qa_can_access(tenant_id));

REVOKE ALL ON TABLE public.law_legal_act_link_event_archive FROM anon, authenticated;
GRANT SELECT ON TABLE public.law_legal_act_link_event_archive TO authenticated;
GRANT ALL ON TABLE public.law_legal_act_link_event_archive TO service_role;

COMMENT ON TABLE public.law_legal_act_link_event_archive IS
  'Unveränderliches Archiv der append-only-Verknüpfungsereignisse, die beim Löschen einer zentralen Rechtsvorschrift aus dem aktiven Protokoll ausscheiden.';

-- Eine veröffentlichte Fassung wird wieder unveröffentlicht. Der Inhalt bleibt
-- unverändert; die Fassung wird dadurch erneut bearbeitbar und verschwindet aus
-- dem öffentlichen Katalog, bis sie erneut geprüft und veröffentlicht wird.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_version_unpublish(
  p_version uuid,
  p_revision integer
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_version public.legal_act_versions;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_version
  FROM public.legal_act_versions
  WHERE id = p_version
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Fassung existiert nicht.' USING ERRCODE = '23503';
  END IF;
  IF v_version.revision IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION 'Die Fassung wurde inzwischen geändert. Bitte neu laden.'
      USING ERRCODE = 'PT409';
  END IF;
  IF NOT v_version.is_published THEN
    RAISE EXCEPTION 'Die Fassung ist nicht veröffentlicht.' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('legal.admin_unpublish', 'on', true);
  UPDATE public.legal_act_versions
  SET is_published = false,
      published_at = NULL,
      published_by = NULL,
      updated_at = now(),
      revision = revision + 1
  WHERE id = v_version.id
  RETURNING * INTO v_version;
  PERFORM set_config('legal.admin_unpublish', 'off', true);

  RETURN to_jsonb(v_version);
END $$;

ALTER FUNCTION public.legal_corpus_admin_version_unpublish(uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_version_unpublish(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_version_unpublish(uuid, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_version_unpublish(uuid, integer) IS
  'Nimmt eine veröffentlichte Fassung aus dem öffentlichen Katalog, ohne ihren Inhalt zu verändern; nur Superadmin.';

-- Die Guard-Funktionen erhalten nur für die beiden Verwaltungs-RPCs eine
-- transaktionslokale Ausnahme. Direkte Tabellenänderungen bleiben gesperrt.
CREATE OR REPLACE FUNCTION public.legal_act_version_guard()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_admin_purge boolean := coalesce(current_setting('legal.admin_purge', true), '') = 'on';
  v_admin_unpublish boolean := coalesce(current_setting('legal.admin_unpublish', true), '') = 'on';
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_published THEN
      RAISE EXCEPTION 'Fassungen werden ausschließlich über legal_act_version_publish veröffentlicht.'
        USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.is_published AND NOT v_admin_purge THEN
      RAISE EXCEPTION 'Veröffentlichte Fassungen dürfen nur über die Verwaltung gelöscht werden.'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.is_published THEN
    IF v_admin_unpublish
       AND NOT NEW.is_published
       AND NEW.published_at IS NULL
       AND NEW.published_by IS NULL THEN
      v_old := to_jsonb(OLD)
        - 'is_published' - 'published_at' - 'published_by' - 'updated_at' - 'revision' - 'validity';
      v_new := to_jsonb(NEW)
        - 'is_published' - 'published_at' - 'published_by' - 'updated_at' - 'revision' - 'validity';
      IF v_new IS DISTINCT FROM v_old THEN
        RAISE EXCEPTION 'Beim Depublizieren dürfen keine fachlichen Felder geändert werden.'
          USING ERRCODE = '55000';
      END IF;
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Veröffentlichte Fassungen sind unveränderlich.'
      USING ERRCODE = '55000';
  END IF;

  IF NEW.act_id IS DISTINCT FROM OLD.act_id
     OR NEW.version_kind IS DISTINCT FROM OLD.version_kind THEN
    RAISE EXCEPTION 'Die Identität einer Fassung darf nicht geändert werden.'
      USING ERRCODE = '55000';
  END IF;

  IF NEW.is_published AND NOT OLD.is_published THEN
    -- validity ist eine generierte Spalte. PostgreSQL berechnet sie erst nach
    -- den BEFORE-Triggern; sie darf deshalb nicht in den Vergleich einfließen.
    v_old := to_jsonb(OLD)
      - 'is_published' - 'published_at' - 'published_by' - 'updated_at' - 'revision' - 'validity';
    v_new := to_jsonb(NEW)
      - 'is_published' - 'published_at' - 'published_by' - 'updated_at' - 'revision' - 'validity';
    IF v_new IS DISTINCT FROM v_old THEN
      RAISE EXCEPTION 'Beim Veröffentlichen dürfen keine fachlichen Felder geändert werden.'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  RETURN NEW;
END $$;

ALTER FUNCTION public.legal_act_version_guard() OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_provision_version_guard()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_published boolean;
  v_cycle boolean := false;
  v_admin_purge boolean := coalesce(current_setting('legal.admin_purge', true), '') = 'on';
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT is_published INTO v_published
    FROM public.legal_act_versions
    WHERE id = NEW.act_version_id;
    IF coalesce(v_published, false) THEN
      RAISE EXCEPTION 'Eine veröffentlichte Fassung darf keine neuen Normfassungen erhalten.'
        USING ERRCODE = '55000';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    SELECT is_published INTO v_published
    FROM public.legal_act_versions
    WHERE id = OLD.act_version_id;
    IF coalesce(v_published, false) THEN
      RAISE EXCEPTION 'Normfassungen einer veröffentlichten Fassung sind unveränderlich.'
        USING ERRCODE = '55000';
    END IF;
    IF NEW.act_id IS DISTINCT FROM OLD.act_id
       OR NEW.act_version_id IS DISTINCT FROM OLD.act_version_id
       OR NEW.provision_id IS DISTINCT FROM OLD.provision_id THEN
      RAISE EXCEPTION 'Die Identität einer Normfassung darf nicht geändert werden.'
        USING ERRCODE = '55000';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT is_published INTO v_published
    FROM public.legal_act_versions
    WHERE id = OLD.act_version_id;
    IF coalesce(v_published, false) AND NOT v_admin_purge THEN
      RAISE EXCEPTION 'Normfassungen einer veröffentlichten Fassung dürfen nur über die Verwaltung gelöscht werden.'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.parent_provision_id IS NOT NULL THEN
    WITH RECURSIVE ancestors AS (
      SELECT pv.provision_id, pv.parent_provision_id
      FROM public.legal_provision_versions pv
      WHERE pv.act_version_id = NEW.act_version_id
        AND pv.provision_id = NEW.parent_provision_id
      UNION ALL
      SELECT pv.provision_id, pv.parent_provision_id
      FROM public.legal_provision_versions pv
      JOIN ancestors a ON pv.provision_id = a.parent_provision_id
      WHERE pv.act_version_id = NEW.act_version_id
    )
    SELECT EXISTS (
      SELECT 1 FROM ancestors WHERE provision_id = NEW.provision_id
    ) INTO v_cycle;
    IF v_cycle THEN
      RAISE EXCEPTION 'Die Normhierarchie darf keinen Zyklus enthalten.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END $$;

ALTER FUNCTION public.legal_provision_version_guard() OWNER TO postgres;

-- Das Verknüpfungsprotokoll bleibt append-only; nur die Verwaltungs-RPC darf
-- beim endgültigen Löschen einer Akte die zugehörigen Protokollzeilen aus dem
-- aktiven Protokoll nehmen, nachdem sie in das separate Archiv übernommen
-- wurden. Die Fremdschlüssel blockieren den Löschvorgang daher nicht mehr.
CREATE OR REPLACE FUNCTION public.laws_legal_act_link_guard()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.legal_act_id IS DISTINCT FROM OLD.legal_act_id
     AND current_setting('legal.admin_purge', true) IS DISTINCT FROM 'on'
     AND EXISTS (
       SELECT 1
       FROM public.knowledge_law_links l
       WHERE l.tenant_id = NEW.tenant_id
         AND l.law_id = NEW.id
         AND l.legal_provision_id IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'Die zentrale Rechtsvorschrift kann nicht geändert werden, solange strukturierte Normbezüge bestehen. Bitte zuerst die Normbezüge entfernen.'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION public.laws_legal_act_link_guard() OWNER TO postgres;

-- Ersetzt die revisionsgebundene Lösch-RPC um die ausdrückliche Bestätigung
-- bestehender Fragen, Anmerkungen und Mandantenverknüpfungen.
DROP FUNCTION IF EXISTS public.legal_corpus_admin_act_delete(uuid, integer);

CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_delete(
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
  v_events_archived integer := 0;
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

  v_usage := public.legal_corpus_admin_act_usage(p_act);
  IF (
    (v_usage ->> 'linked_laws')::integer > 0
    OR (v_usage ->> 'questions')::integer > 0
    OR (v_usage ->> 'comments')::integer > 0
  ) AND NOT coalesce(p_acknowledge_usage, false) THEN
    RAISE EXCEPTION 'Zu dieser Rechtsvorschrift bestehen Fragen, Anmerkungen oder Mandantenverknüpfungen. Bitte die Warnung ausdrücklich bestätigen.'
      USING ERRCODE = '55000';
  END IF;

  SELECT count(*)::integer INTO v_versions
  FROM public.legal_act_versions WHERE act_id = p_act;
  SELECT count(*)::integer INTO v_provisions
  FROM public.legal_provisions WHERE act_id = p_act;
  SELECT count(*)::integer INTO v_provision_versions
  FROM public.legal_provision_versions WHERE act_id = p_act;

  PERFORM set_config('legal.admin_purge', 'on', true);

  -- Strukturierte Normbezüge lösen; die Fragen und ihre Anmerkungen bleiben
  -- erhalten und behalten ihren Freitextbezug sowie den Rechtsstand.
  UPDATE public.knowledge_law_links
  SET legal_provision_id = NULL,
      legal_provision_version_id = NULL
  WHERE legal_provision_id IN (
    SELECT id FROM public.legal_provisions WHERE act_id = p_act
  ) OR legal_provision_version_id IN (
    SELECT id FROM public.legal_provision_versions WHERE act_id = p_act
  );

  UPDATE public.laws
  SET legal_act_id = NULL,
      updated_at = now(),
      updated_by = auth.uid(),
      revision = revision + 1
  WHERE legal_act_id = p_act;
  GET DIAGNOSTICS v_links_released = ROW_COUNT;

  -- Die Protokollzeilen verlassen das aktive append-only-Protokoll nur, weil
  -- sie zuvor vollständig in das Archiv übernommen wurden. Scheitert die
  -- Archivierung, schlägt die gesamte Löschung fehl und nichts wird entfernt.
  INSERT INTO public.law_legal_act_link_event_archive (
    event_id, tenant_id, law_id, previous_legal_act_id, legal_act_id,
    action, changed_by, changed_at, archived_by, archive_reason
  )
  SELECT
    e.id, e.tenant_id, e.law_id, e.previous_legal_act_id, e.legal_act_id,
    e.action, e.changed_by, e.changed_at, auth.uid(),
    'Zentrale Rechtsvorschrift gelöscht: ' || p_act::text
  FROM public.law_legal_act_link_events e
  WHERE e.legal_act_id = p_act OR e.previous_legal_act_id = p_act
  ON CONFLICT (event_id) DO NOTHING;
  GET DIAGNOSTICS v_events_archived = ROW_COUNT;

  DELETE FROM public.law_legal_act_link_events
  WHERE legal_act_id = p_act OR previous_legal_act_id = p_act;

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
    'events_archived', v_events_archived,
    'questions', (v_usage ->> 'questions')::integer,
    'comments', (v_usage ->> 'comments')::integer
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_delete(uuid, integer, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_delete(uuid, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_delete(uuid, integer, boolean) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_delete(uuid, integer, boolean) IS
  'Löscht eine zentrale Rechtsvorschrift samt veröffentlichten Fassungen und Normen; bestehende Fragen, Anmerkungen und Verknüpfungen müssen bestätigt werden; Verknüpfungsereignisse werden zuvor archiviert; nur Superadmin.';

-- Zurückgerollter Selbsttest für Depublikation und Löschen.
CREATE OR REPLACE FUNCTION public.legal_corpus_delete_selftest()
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text;
  v_act public.legal_acts;
  v_version public.legal_act_versions;
  v_provision public.legal_provisions;
  v_pv public.legal_provision_versions;
  v_result jsonb;
  v_checks jsonb := '{}'::jsonb;
  v_gate_enforced boolean := false;
  v_revision_guard boolean := false;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Keine Anmeldung' USING ERRCODE = '42501';
  END IF;

  IF NOT public.legal_corpus_can_write() THEN
    v_gate_enforced := true;
    BEGIN
      PERFORM public.legal_corpus_admin_act_delete(gen_random_uuid(), 1, true);
      v_gate_enforced := false;
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;

    RETURN jsonb_build_object(
      'ok', false,
      'skipped', CASE WHEN v_gate_enforced
        THEN 'Kein Superadmin: nur das Schreibgate der Lösch- und Depublikations-RPCs wurde geprüft.'
        ELSE 'Kein Superadmin und das Schreibgate der Lösch- und Depublikations-RPCs ist nicht durchgesetzt.'
      END,
      'mode', 'rollback',
      'checks', jsonb_build_object('delete_gate_enforced', v_gate_enforced),
      'unverified', jsonb_build_array('Depublizieren und Löschen einer Rechtsvorschrift')
    );
  END IF;

  BEGIN
    v_key := 'selftest/legal-delete/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    INSERT INTO public.legal_acts (
      jurisdiction, canonical_key, title, short_title, official_abbreviation,
      gliederungsnummer, official_reference, source_url, description,
      created_by, updated_by
    ) VALUES (
      'land', v_key, '[SELFTEST] Depublizierbares Gesetz', 'LS-DEP', 'LDP',
      '9996', 'GBl. 2026, 5', 'https://example.test/unpublish',
      'Rollback-Selbsttest für Depublikation.', v_actor, v_actor
    ) RETURNING * INTO v_act;

    INSERT INTO public.legal_act_versions (
      act_id, version_kind, version_label, status, completeness,
      valid_from, valid_to, promulgated_on, official_reference,
      source_key, source_url, source_document_id, source_retrieved_at,
      verification_status, verified_at, verified_by, content_hash,
      provenance, is_published, imported_by
    ) VALUES (
      v_act.id, 'consolidated', 'Gesamtausgabe 2026', 'in_force', 'complete',
      DATE '2026-01-01', NULL, DATE '2025-12-19', 'GBl. 2025 Nr. 151',
      'selftest', 'https://example.test/unpublish/2026', 'doc-unpublish-2026',
      now(), 'unverified', NULL, NULL, repeat('7', 64),
      jsonb_build_object('fixture', 'legal-unpublish'), false, v_actor
    ) RETURNING * INTO v_version;

    INSERT INTO public.legal_provisions (act_id, canonical_key, provision_type, created_by)
    VALUES (v_act.id, v_key || '/paragraph-1', 'paragraph', v_actor)
    RETURNING * INTO v_provision;

    INSERT INTO public.legal_provision_versions (
      act_id, act_version_id, provision_id, parent_provision_id,
      label, heading, text_content, text_format, sort_order,
      status, change_type, completeness, valid_from, valid_to,
      source_key, source_url, source_document_id, verification_status,
      verified_at, verified_by, content_hash, provenance, imported_by
    ) VALUES (
      v_act.id, v_version.id, v_provision.id, NULL,
      '§ 1', 'Anwendungsbereich', 'Synthetischer Normtext.', 'plain', 0,
      'in_force', 'original', 'complete', DATE '2026-01-01', NULL,
      'selftest', 'https://example.test/unpublish/2026', 'doc-unpublish-2026', 'unverified',
      NULL, NULL, repeat('8', 64), jsonb_build_object('fixture', 'legal-unpublish'), v_actor
    ) RETURNING * INTO v_pv;

    v_version := public.legal_act_version_publish(v_version.id);
    v_result := public.legal_corpus_admin_version_unpublish(v_version.id, v_version.revision);
    SELECT * INTO v_version FROM public.legal_act_versions WHERE id = v_version.id;
    v_checks := v_checks || jsonb_build_object(
      'unpublish_clears_publication', v_version.is_published = false
        AND v_version.published_at IS NULL
        AND v_version.published_by IS NULL,
      'unpublish_keeps_content', v_version.content_hash = repeat('7', 64)
        AND (SELECT count(*) FROM public.legal_provision_versions WHERE act_version_id = v_version.id) = 1
        AND (SELECT text_content FROM public.legal_provision_versions WHERE id = v_pv.id) = 'Synthetischer Normtext.',
      'unpublish_increments_revision', v_version.revision = (v_result ->> 'revision')::integer
    );

    -- Nach der Depublikation ist die Fassung wieder bearbeitbar.
    v_result := public.legal_corpus_admin_version_edit(
      v_version.id, v_version.revision, 'Gesamtausgabe 2026 (nach Depublikation)',
      'in_force', 'complete', DATE '2026-01-01', NULL, DATE '2025-12-19',
      'GBl. 2025 Nr. 151', 'https://example.test/unpublish/2026', NULL,
      jsonb_build_array(jsonb_build_object(
        'id', v_pv.id, 'label', '§ 1', 'heading', 'Anwendungsbereich',
        'text_content', 'Nach der Depublikation berichtigter Normtext.'
      ))
    );
    v_checks := v_checks || jsonb_build_object(
      'unpublish_allows_edit', (v_result ->> 'version_label') = 'Gesamtausgabe 2026 (nach Depublikation)'
    );

    -- Veröffentlichen und ohne bestehende Fragen direkt löschen: Auch die
    -- veröffentlichte Akte wird samt Fassungen und Normen entfernt.
    v_version := public.legal_act_version_publish(v_version.id);
    v_result := public.legal_corpus_admin_act_delete(v_act.id, v_act.revision, false);
    v_checks := v_checks || jsonb_build_object(
      'published_delete_removes_act', NOT EXISTS (
        SELECT 1 FROM public.legal_acts WHERE id = v_act.id
      ),
      'published_delete_removes_versions', NOT EXISTS (
        SELECT 1 FROM public.legal_act_versions WHERE act_id = v_act.id
      ),
      'published_delete_removes_provisions', NOT EXISTS (
        SELECT 1 FROM public.legal_provisions WHERE act_id = v_act.id
      ),
      'published_delete_removes_provision_versions', NOT EXISTS (
        SELECT 1 FROM public.legal_provision_versions WHERE act_id = v_act.id
      ),
      'delete_reports_published_counts', (v_result ->> 'versions')::integer = 1,
      'delete_reports_archived_events', (v_result ->> 'events_archived')::integer = 0
    );

    -- Revision bleibt auch beim Löschen geschützt.
    v_key := 'selftest/legal-delete-revision/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    INSERT INTO public.legal_acts (jurisdiction, canonical_key, title, short_title, created_by, updated_by)
    VALUES ('land', v_key, '[SELFTEST] Revisionsgeschützt', 'LS-REV', v_actor, v_actor)
    RETURNING * INTO v_act;
    BEGIN
      PERFORM public.legal_corpus_admin_act_delete(v_act.id, v_act.revision + 1, true);
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_revision_guard := true;
    END;
    v_checks := v_checks || jsonb_build_object(
      'delete_revision_conflict', v_revision_guard
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX063';
  EXCEPTION
    WHEN SQLSTATE 'ZX063' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT coalesce(bool_and(value::boolean), false)
  INTO v_ok
  FROM jsonb_each_text(v_checks);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'mode', 'rollback',
    'checks', v_checks,
    'unverified', jsonb_build_array(
      'Oberflächenklicktest und Barrierefreiheit im Browser'
    )
  );
END $$;

ALTER FUNCTION public.legal_corpus_delete_selftest() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_delete_selftest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_delete_selftest() TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_delete_selftest() IS
  'Prüft Depublikation, erneute Bearbeitung, Bestätigungswarnung und Löschen veröffentlichter Akten in einer zurückgerollten Untertransaktion.';
