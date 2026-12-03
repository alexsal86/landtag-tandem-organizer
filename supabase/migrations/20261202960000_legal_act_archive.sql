-- Zentrale Rechtsvorschriften werden archiviert statt gelöscht.
--
-- Die Akte bleibt mit allen Fassungen, Normen, Wissensbezügen und dem
-- append-only-Verknüpfungsprotokoll bestehen. Archivierte Akten verschwinden
-- aus dem öffentlichen Katalog und aus der Auswahl für neue Verknüpfungen;
-- bestehende lokale Gesetzesakten und Fragen behalten ihre Bezüge. Eine
-- Wiederherstellung macht die Akte erneut sichtbar, ohne Inhalte zu verändern.

ALTER TABLE public.legal_acts
  ADD COLUMN IF NOT EXISTS archived_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS archived_by uuid,
  ADD COLUMN IF NOT EXISTS archive_reason text;

ALTER TABLE public.legal_acts
  ADD CONSTRAINT legal_acts_archive_pair_check
    CHECK ((archived_at IS NULL) = (archived_by IS NULL)),
  ADD CONSTRAINT legal_acts_archive_reason_check
    CHECK (
      archived_at IS NULL
      OR (
        archive_reason IS NOT NULL
        AND archive_reason = btrim(archive_reason)
        AND length(archive_reason) BETWEEN 3 AND 500
        AND archive_reason !~ '[[:cntrl:]]'
      )
    );

CREATE INDEX IF NOT EXISTS legal_acts_archived_idx
  ON public.legal_acts (archived_at)
  WHERE archived_at IS NOT NULL;

COMMENT ON COLUMN public.legal_acts.archived_at IS
  'Zeitpunkt der Archivierung; archivierte Akten bleiben vollständig erhalten.';
COMMENT ON COLUMN public.legal_acts.archive_reason IS
  'Begründung der Archivierung; beim Wiederherstellen wird sie geleert.';

CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_archive(
  p_act uuid,
  p_revision integer,
  p_reason text
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
  v_reason text := btrim(coalesce(p_reason, ''));
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;
  IF length(v_reason) NOT BETWEEN 3 AND 500 OR v_reason ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Bitte eine Begründung mit 3–500 Zeichen ohne Steuerzeichen angeben.'
      USING ERRCODE = '22023';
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
  IF v_act.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift ist bereits archiviert.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.legal_acts
  SET archived_at = now(),
      archived_by = auth.uid(),
      archive_reason = v_reason,
      updated_at = now(),
      updated_by = auth.uid(),
      revision = revision + 1
  WHERE id = p_act
  RETURNING * INTO v_act;

  RETURN jsonb_build_object(
    'id', v_act.id,
    'archived_at', v_act.archived_at,
    'archived_by', v_act.archived_by,
    'archive_reason', v_act.archive_reason,
    'revision', v_act.revision
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_archive(uuid, integer, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_archive(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_archive(uuid, integer, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_archive(uuid, integer, text) IS
  'Archiviert eine zentrale Rechtsvorschrift ohne Fassungen, Normen, Fragen oder Protokolle zu verändern; nur Superadmin.';

CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_restore(
  p_act uuid,
  p_revision integer
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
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
  IF v_act.archived_at IS NULL THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift ist nicht archiviert.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.legal_acts
  SET archived_at = NULL,
      archived_by = NULL,
      archive_reason = NULL,
      updated_at = now(),
      updated_by = auth.uid(),
      revision = revision + 1
  WHERE id = p_act
  RETURNING * INTO v_act;

  RETURN jsonb_build_object(
    'id', v_act.id,
    'archived_at', v_act.archived_at,
    'archived_by', v_act.archived_by,
    'archive_reason', v_act.archive_reason,
    'revision', v_act.revision
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_restore(uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_restore(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_restore(uuid, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_restore(uuid, integer) IS
  'Stellt eine archivierte zentrale Rechtsvorschrift wieder her, ohne Fassungen oder Prüfstatus zu verändern; nur Superadmin.';

-- Änderungen an Fassungen und Importe werden für archivierte Akten gesperrt.
-- Die Archivierung selbst ändert nur die Aktenzeile.
CREATE OR REPLACE FUNCTION public.legal_act_version_archived_guard()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_archived_at timestamp with time zone;
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT archived_at INTO v_archived_at
    FROM public.legal_acts
    WHERE id = NEW.act_id;
    IF v_archived_at IS NOT NULL THEN
      RAISE EXCEPTION 'Archivierte Rechtsvorschriften können keine neuen oder geänderten Fassungen erhalten. Bitte zuerst wiederherstellen.'
        USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION public.legal_act_version_archived_guard() OWNER TO postgres;
DROP TRIGGER IF EXISTS trg_legal_act_version_archived_guard ON public.legal_act_versions;
CREATE TRIGGER trg_legal_act_version_archived_guard
  BEFORE INSERT OR UPDATE ON public.legal_act_versions
  FOR EACH ROW EXECUTE FUNCTION public.legal_act_version_archived_guard();

-- Der öffentliche Katalog blendet archivierte zentrale Akten immer aus.
CREATE OR REPLACE FUNCTION public.laws_list(
  p_tenant uuid,
  p_query text DEFAULT '',
  p_archived text DEFAULT 'active',
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0,
  p_scope text DEFAULT 'tenant'
) RETURNS TABLE(items jsonb, total_count bigint)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_scope text := coalesce(nullif(btrim(p_scope), ''), 'tenant');
  v_pattern text;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF p_archived IS NULL OR p_archived NOT IN ('active', 'archived', 'all') THEN
    RAISE EXCEPTION 'Ungültiger Archivfilter.' USING ERRCODE = '22023';
  END IF;
  IF v_scope NOT IN ('all', 'pinned', 'central', 'tenant') THEN
    RAISE EXCEPTION 'Ungültiger Katalogbereich.' USING ERRCODE = '22023';
  END IF;
  IF length(v_query) > 100 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Suche darf höchstens 100 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF v_query <> '' THEN
    v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  END IF;

  RETURN QUERY
  WITH tenant_filtered AS (
    SELECT
      l.*,
      'tenant'::text AS catalog_kind
    FROM public.laws l
    WHERE l.tenant_id = p_tenant
      AND (
        p_archived = 'all'
        OR (p_archived = 'active' AND l.archived_at IS NULL)
        OR (p_archived = 'archived' AND l.archived_at IS NOT NULL)
      )
      AND v_scope IN ('all', 'pinned', 'tenant')
  ), central_filtered AS (
    SELECT
      a.id,
      p_tenant AS tenant_id,
      a.title,
      a.short_title,
      a.jurisdiction,
      a.source_url AS official_url,
      a.description,
      NULL::uuid AS created_by,
      NULL::uuid AS updated_by,
      a.created_at,
      a.updated_at,
      NULL::timestamp with time zone AS archived_at,
      NULL::uuid AS archived_by,
      NULL::uuid AS legal_act_id,
      a.revision,
      'central'::text AS catalog_kind
    FROM public.legal_acts a
    WHERE v_scope IN ('all', 'pinned', 'central')
      AND p_archived <> 'archived'
      AND a.archived_at IS NULL
      AND EXISTS (
        SELECT 1
        FROM public.legal_act_versions v
        WHERE v.act_id = a.id AND v.is_published
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.laws l
        WHERE l.tenant_id = p_tenant AND l.legal_act_id = a.id
      )
  ), combined AS (
    SELECT
      id, tenant_id, title, short_title, jurisdiction, official_url, description,
      created_by, updated_by, created_at, updated_at, archived_at, archived_by,
      legal_act_id, revision, catalog_kind
    FROM tenant_filtered
    UNION ALL
    SELECT
      id, tenant_id, title, short_title, jurisdiction, official_url, description,
      created_by, updated_by, created_at, updated_at, archived_at, archived_by,
      legal_act_id, revision, catalog_kind
    FROM central_filtered
  ), matched AS (
    SELECT c.*
    FROM combined c
    WHERE v_query = ''
      OR c.title ILIKE v_pattern
      OR c.short_title ILIKE v_pattern
      OR (
        c.catalog_kind = 'central'
        AND EXISTS (
          SELECT 1
          FROM public.legal_acts a
          WHERE a.id = c.id
            AND a.official_abbreviation ILIKE v_pattern
        )
      )
  ), pinned AS (
    SELECT
      m.*,
      EXISTS (
        SELECT 1
        FROM public.law_catalog_pins p
        WHERE p.tenant_id = p_tenant
          AND p.user_id = auth.uid()
          AND (
            (m.catalog_kind = 'tenant' AND p.law_id = m.id)
            OR (
              m.catalog_kind = 'tenant'
              AND m.legal_act_id IS NOT NULL
              AND p.legal_act_id = m.legal_act_id
            )
            OR (m.catalog_kind = 'central' AND p.legal_act_id = m.id)
          )
      ) AS pinned
    FROM matched m
  ), scoped AS (
    SELECT p.*
    FROM pinned p
    WHERE v_scope <> 'pinned' OR p.pinned
  ), page_base AS (
    SELECT *
    FROM scoped
    ORDER BY pinned DESC, updated_at DESC, id
    LIMIT v_limit OFFSET v_offset
  ), page AS (
    SELECT
      p.*,
      CASE WHEN p.catalog_kind = 'tenant' THEN coalesce(c.knowledge_count, 0) ELSE 0 END AS knowledge_count,
      CASE WHEN p.catalog_kind = 'tenant' THEN coalesce(c.open_count, 0) ELSE 0 END AS open_count
    FROM page_base p
    LEFT JOIN LATERAL (
      SELECT
        count(DISTINCT q.id) AS knowledge_count,
        count(DISTINCT q.id) FILTER (WHERE q.answered_at IS NULL) AS open_count
      FROM public.knowledge_law_links l
      JOIN public.knowledge_questions q
        ON q.id = l.question_id AND q.tenant_id = l.tenant_id
      WHERE p.catalog_kind = 'tenant'
        AND l.tenant_id = p_tenant
        AND l.law_id = p.id
        AND q.archived_at IS NULL
    ) c ON true
  )
  SELECT
    coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY pinned DESC, updated_at DESC, id) FROM page), '[]'::jsonb),
    (SELECT count(*) FROM scoped);
END $$;

ALTER FUNCTION public.laws_list(uuid, text, text, integer, integer, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.laws_list(uuid, text, text, integer, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laws_list(uuid, text, text, integer, integer, text) TO authenticated, service_role;

-- Die Auswahl für eine neue lokale Verknüpfung blendet archivierte Akten aus.
CREATE OR REPLACE FUNCTION public.laws_legal_act_search(
  p_tenant uuid,
  p_query text DEFAULT '',
  p_limit integer DEFAULT 20
) RETURNS TABLE(items jsonb, total_count bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_pattern text;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF length(v_query) > 100 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Suche darf höchstens 100 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  IF v_query <> '' THEN
    v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  END IF;

  RETURN QUERY
  WITH filtered AS (
    SELECT
      a.id,
      a.title,
      a.short_title,
      a.official_abbreviation,
      a.jurisdiction,
      a.official_reference,
      a.source_url,
      (
        SELECT count(*)::integer
        FROM public.legal_act_versions v
        WHERE v.act_id = a.id AND v.is_published
      ) AS published_version_count,
      linked.law_id AS linked_law_id,
      linked.law_title AS linked_law_title
    FROM public.legal_acts a
    LEFT JOIN LATERAL (
      SELECT l.id AS law_id, l.title AS law_title
      FROM public.laws l
      WHERE l.tenant_id = p_tenant
        AND l.legal_act_id = a.id
      ORDER BY l.archived_at NULLS FIRST, l.id
      LIMIT 1
    ) linked ON true
    WHERE a.archived_at IS NULL
      AND (
        v_query = ''
        OR a.title ILIKE v_pattern
        OR a.short_title ILIKE v_pattern
        OR coalesce(a.official_abbreviation, '') ILIKE v_pattern
        OR a.jurisdiction ILIKE v_pattern
        OR (CASE a.jurisdiction
          WHEN 'land' THEN 'Baden-Württemberg'
          WHEN 'bund' THEN 'Bund'
          WHEN 'eu' THEN 'Europäische Union'
          WHEN 'kommune' THEN 'Kommunal'
          ELSE 'Sonstige'
        END) ILIKE v_pattern
      )
  ), page AS (
    SELECT *
    FROM filtered
    ORDER BY
      CASE
        WHEN v_query = '' THEN 0
        WHEN lower(short_title) = lower(v_query)
          OR lower(coalesce(official_abbreviation, '')) = lower(v_query) THEN 0
        WHEN lower(title) = lower(v_query) THEN 1
        WHEN lower(short_title) LIKE lower(v_query) || '%' THEN 2
        WHEN lower(title) LIKE lower(v_query) || '%' THEN 3
        ELSE 4
      END,
      title,
      id
    LIMIT v_limit
  )
  SELECT
    coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY title, id) FROM page), '[]'::jsonb),
    (SELECT count(*) FROM filtered);
END $$;

ALTER FUNCTION public.laws_legal_act_search(uuid, text, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.laws_legal_act_search(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laws_legal_act_search(uuid, text, integer) TO authenticated, service_role;

-- Die Verwaltungsliste zeigt archivierte Akten weiterhin, damit sie
-- wiederhergestellt werden können, und liefert den Archivstatus mit.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_acts(
  p_query text DEFAULT '',
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_pattern text;
  v_total integer;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den Rechtsdatenbestand verwalten.'
      USING ERRCODE = '42501';
  END IF;
  IF length(v_query) > 100 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Suche darf höchstens 100 Zeichen lang sein und keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;

  v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  SELECT count(*) INTO v_total
  FROM public.legal_acts a
  WHERE v_query = ''
     OR a.title ILIKE v_pattern ESCAPE '\'
     OR a.short_title ILIKE v_pattern ESCAPE '\'
     OR coalesce(a.official_abbreviation, '') ILIKE v_pattern ESCAPE '\'
     OR a.canonical_key ILIKE v_pattern ESCAPE '\';

  RETURN jsonb_build_object(
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'items', coalesce((
      SELECT jsonb_agg(to_jsonb(item) ORDER BY item.title, item.id)
      FROM (
        SELECT
          a.id,
          a.canonical_key,
          a.title,
          a.short_title,
          a.official_abbreviation,
          a.jurisdiction,
          a.act_type,
          a.language,
          a.updated_at,
          a.archived_at,
          a.archived_by,
          a.archive_reason,
          coalesce(versions.version_count, 0) AS version_count,
          latest.id AS latest_version_id,
          latest.version_label AS latest_version_label,
          latest.valid_from AS latest_valid_from,
          latest.valid_to AS latest_valid_to,
          latest.status AS latest_status,
          latest.source_key AS latest_source_key,
          latest.verification_status AS latest_verification_status,
          latest.completeness AS latest_completeness,
          coalesce(latest.is_published, false) AS latest_published,
          coalesce(open_versions.has_unpublished, false) AS has_unpublished,
          coalesce(open_versions.has_draft, false) AS has_draft
        FROM public.legal_acts a
        LEFT JOIN LATERAL (
          SELECT count(*)::integer AS version_count
          FROM public.legal_act_versions v
          WHERE v.act_id = a.id
        ) versions ON true
        LEFT JOIN LATERAL (
          SELECT v.id, v.version_label, v.valid_from, v.valid_to, v.status,
                 v.source_key, v.verification_status, v.completeness, v.is_published
          FROM public.legal_act_versions v
          WHERE v.act_id = a.id
          ORDER BY v.valid_from DESC, v.created_at DESC, v.id DESC
          LIMIT 1
        ) latest ON true
        LEFT JOIN LATERAL (
          SELECT
            bool_or(NOT v.is_published) AS has_unpublished,
            bool_or(NOT v.is_published AND (v.status = 'draft' OR v.version_kind = 'parliamentary_draft')) AS has_draft
          FROM public.legal_act_versions v
          WHERE v.act_id = a.id
        ) open_versions ON true
        WHERE v_query = ''
           OR a.title ILIKE v_pattern ESCAPE '\'
           OR a.short_title ILIKE v_pattern ESCAPE '\'
           OR coalesce(a.official_abbreviation, '') ILIKE v_pattern ESCAPE '\'
           OR a.canonical_key ILIKE v_pattern ESCAPE '\'
        ORDER BY a.title, a.id
        LIMIT v_limit OFFSET v_offset
      ) item
    ), '[]'::jsonb)
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_acts(text, integer, integer) OWNER TO postgres;

-- Der harte Löschpfad wird durch die Archivierung ersetzt.
DROP FUNCTION IF EXISTS public.legal_corpus_delete_selftest();
DROP FUNCTION IF EXISTS public.legal_corpus_admin_act_delete(uuid, integer, boolean);
DROP FUNCTION IF EXISTS public.legal_corpus_admin_act_delete(uuid, integer);

CREATE OR REPLACE FUNCTION public.legal_corpus_archive_selftest()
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
  v_archived jsonb;
  v_restored jsonb;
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
      PERFORM public.legal_corpus_admin_act_archive(gen_random_uuid(), 1, 'Kein Zugriff');
      v_gate_enforced := false;
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;
    RETURN jsonb_build_object(
      'ok', false,
      'skipped', CASE WHEN v_gate_enforced
        THEN 'Kein Superadmin: nur das Schreibgate der Archivierungs-RPC wurde geprüft.'
        ELSE 'Kein Superadmin und das Schreibgate der Archivierungs-RPC ist nicht durchgesetzt.'
      END,
      'mode', 'rollback',
      'checks', jsonb_build_object('archive_gate_enforced', v_gate_enforced),
      'unverified', jsonb_build_array('Archivieren und Wiederherstellen einer Rechtsvorschrift')
    );
  END IF;

  BEGIN
    v_key := 'selftest/legal-archive/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    INSERT INTO public.legal_acts (
      jurisdiction, canonical_key, title, short_title, official_abbreviation,
      gliederungsnummer, official_reference, source_url, description,
      created_by, updated_by
    ) VALUES (
      'land', v_key, '[SELFTEST] Archivierbares Gesetz', 'LS-ARCH', 'LAR',
      '9995', 'GBl. 2026, 6', 'https://example.test/archive',
      'Rollback-Selbsttest für Archivierung.', v_actor, v_actor
    ) RETURNING * INTO v_act;

    INSERT INTO public.legal_act_versions (
      act_id, version_kind, version_label, status, completeness,
      valid_from, valid_to, promulgated_on, official_reference,
      source_key, source_url, source_document_id, source_retrieved_at,
      verification_status, verified_at, verified_by, content_hash,
      provenance, is_published, imported_by
    ) VALUES (
      v_act.id, 'consolidated', 'Gesamtausgabe 2026', 'in_force', 'complete',
      DATE '2026-01-01', NULL, DATE '2025-12-19', 'GBl. 2025 Nr. 152',
      'selftest', 'https://example.test/archive/2026', 'doc-archive-2026',
      now(), 'unverified', NULL, NULL, repeat('5', 64),
      jsonb_build_object('fixture', 'legal-archive'), false, v_actor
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
      'selftest', 'https://example.test/archive/2026', 'doc-archive-2026', 'unverified',
      NULL, NULL, repeat('6', 64), jsonb_build_object('fixture', 'legal-archive'), v_actor
    ) RETURNING * INTO v_pv;

    v_version := public.legal_act_version_publish(v_version.id);
    v_archived := public.legal_corpus_admin_act_archive(
      v_act.id, v_act.revision, 'Selbsttest: vorübergehend außer Katalog'
    );
    SELECT * INTO v_act FROM public.legal_acts WHERE id = v_act.id;
    v_checks := v_checks || jsonb_build_object(
      'archive_sets_marker', v_act.archived_at IS NOT NULL
        AND v_act.archived_by = v_actor
        AND v_act.archive_reason = 'Selbsttest: vorübergehend außer Katalog'
        AND (v_archived ->> 'archived_at') IS NOT NULL,
      'archive_keeps_version', EXISTS (
        SELECT 1 FROM public.legal_act_versions WHERE id = v_version.id AND is_published
      ),
      'archive_keeps_provision', EXISTS (
        SELECT 1 FROM public.legal_provisions WHERE id = v_provision.id
      ),
      'archive_keeps_provision_version', EXISTS (
        SELECT 1 FROM public.legal_provision_versions WHERE id = v_pv.id
      )
    );

    BEGIN
      PERFORM public.legal_corpus_admin_act_archive(
        v_act.id, v_act.revision - 1, 'Veraltete Revision'
      );
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_revision_guard := true;
    END;
    v_checks := v_checks || jsonb_build_object(
      'archive_revision_conflict', v_revision_guard
    );

    v_restored := public.legal_corpus_admin_act_restore(v_act.id, v_act.revision);
    SELECT * INTO v_act FROM public.legal_acts WHERE id = v_act.id;
    v_checks := v_checks || jsonb_build_object(
      'restore_clears_marker', v_act.archived_at IS NULL
        AND v_act.archived_by IS NULL
        AND v_act.archive_reason IS NULL
        AND (v_restored ->> 'archived_at') IS NULL,
      'restore_keeps_version', EXISTS (
        SELECT 1 FROM public.legal_act_versions WHERE id = v_version.id AND is_published
      )
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX064';
  EXCEPTION
    WHEN SQLSTATE 'ZX064' THEN NULL;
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

ALTER FUNCTION public.legal_corpus_archive_selftest() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_archive_selftest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_archive_selftest() TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_archive_selftest() IS
  'Prüft Archivierung und Wiederherstellung samt Erhalt von Fassungen und Normen in einer zurückgerollten Untertransaktion.';
