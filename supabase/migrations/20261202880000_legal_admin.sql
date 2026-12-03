-- Verwaltung des zentralen Rechtsdatenbestands.
--
-- Alle Funktionen sind ausschließlich für Plattform-Superadmins bestimmt und
-- prüfen das serverseitig über legal_corpus_can_write(). Es gibt keine
-- Schreibpfade an der Import-RPC vorbei; Veröffentlichung bleibt
-- legal_act_version_publish, die Übernahme legal_corpus_import.
--
-- Enthalten sind nur lesende Verwaltungsfunktionen, die fachliche
-- Verifikation einer unveröffentlichten Fassung und der Identitätsabgleich
-- für den Import-Assistenten. Keine automatischen Jobs.

-- Kennzahlen und die letzten Vorgänge, serverseitig aggregiert und begrenzt.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_overview()
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den Rechtsdatenbestand verwalten.'
      USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'acts', (SELECT count(*) FROM public.legal_acts),
    'published_versions', (
      SELECT count(*) FROM public.legal_act_versions WHERE is_published
    ),
    'unpublished_versions', (
      SELECT count(*) FROM public.legal_act_versions WHERE NOT is_published
    ),
    'historical_versions', (
      SELECT count(*) FROM public.legal_act_versions
      WHERE valid_to IS NOT NULL AND valid_to <= current_date
    ),
    'future_versions', (
      SELECT count(*) FROM public.legal_act_versions
      WHERE status = 'future' OR valid_from > current_date
    ),
    'incomplete_versions', (
      SELECT count(*) FROM public.legal_act_versions WHERE completeness <> 'complete'
    ),
    'failed_imports', (
      SELECT count(*) FROM public.legal_import_runs WHERE status = 'failed'
    ),
    'recent_imports', coalesce((
      SELECT jsonb_agg(to_jsonb(recent) ORDER BY recent.created_at DESC)
      FROM (
        SELECT id, created_at, applied_at, source_key, act_canonical_key,
               version_label, status, mode, summary, error_message
        FROM public.legal_import_runs
        ORDER BY created_at DESC, id DESC
        LIMIT 8
      ) recent
    ), '[]'::jsonb),
    'unpublished', coalesce((
      SELECT jsonb_agg(to_jsonb(open_version) ORDER BY open_version.valid_from DESC, open_version.created_at DESC)
      FROM (
        SELECT v.id, v.act_id, v.version_label, v.version_kind, v.status,
               v.completeness, v.verification_status, v.valid_from, v.valid_to,
               v.source_key, v.created_at,
               a.canonical_key AS act_canonical_key, a.title AS act_title,
               a.short_title AS act_short_title
        FROM public.legal_act_versions v
        JOIN public.legal_acts a ON a.id = v.act_id
        WHERE NOT v.is_published
        ORDER BY v.valid_from DESC, v.created_at DESC, v.id
        LIMIT 8
      ) open_version
    ), '[]'::jsonb)
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_overview() OWNER TO postgres;

-- Durchsuchbare, serverseitig paginierte Liste aller Rechtsvorschriften.
-- Die Suche ist auf Titel, Kurzbezeichnung, Abkürzung und kanonischen
-- Schlüssel begrenzt; es gibt keine unbegrenzte Rückgabe.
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

-- Eine Rechtsvorschrift mit allen Fassungen und den Angaben, die für
-- Verwaltung, Vorschau und Veröffentlichungsentscheidung nötig sind.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act(p_act uuid)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
  v_versions jsonb;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den Rechtsdatenbestand verwalten.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_act FROM public.legal_acts WHERE id = p_act;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(version_row) ORDER BY version_row.valid_from DESC, version_row.created_at DESC, version_row.id), '[]'::jsonb)
  INTO v_versions
  FROM (
    SELECT
      v.id, v.version_kind, v.version_label, v.status, v.completeness,
      v.valid_from, v.valid_to, v.promulgated_on, v.official_reference,
      v.source_key, v.source_url, v.source_document_id, v.source_retrieved_at,
      v.verification_status, v.verified_at, v.verified_by,
      (SELECT p.display_name FROM public.profiles p WHERE p.user_id = v.verified_by ORDER BY p.updated_at DESC LIMIT 1) AS verified_by_name,
      v.is_published, v.published_at, v.published_by,
      (SELECT p.display_name FROM public.profiles p WHERE p.user_id = v.published_by ORDER BY p.updated_at DESC LIMIT 1) AS published_by_name,
      v.imported_at, v.imported_by,
      (SELECT p.display_name FROM public.profiles p WHERE p.user_id = v.imported_by ORDER BY p.updated_at DESC LIMIT 1) AS imported_by_name,
      v.change_kind, v.correction_reason, v.content_hash, v.notes,
      v.revision, v.created_at, v.updated_at,
      (SELECT count(*)::integer FROM public.legal_provision_versions pv WHERE pv.act_version_id = v.id) AS provision_count
    FROM public.legal_act_versions v
    WHERE v.act_id = v_act.id
  ) version_row;

  RETURN to_jsonb(v_act) || jsonb_build_object('versions', v_versions);
END $$;

ALTER FUNCTION public.legal_corpus_admin_act(uuid) OWNER TO postgres;

-- Vollständige Fassungsansicht für die administrative Vorschau, auch für
-- unveröffentlichte Fassungen. Die eigentliche Reader-Struktur kommt aus
-- legal_act_version_read; ergänzt werden nur Prüf- und Veröffentlichungsdaten.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_version(p_version uuid)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_document jsonb;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den Rechtsdatenbestand verwalten.'
      USING ERRCODE = '42501';
  END IF;

  SELECT public.legal_act_version_read(v.id) || jsonb_build_object(
    'is_published', v.is_published,
    'published_at', v.published_at,
    'published_by', v.published_by,
    'published_by_name', (
      SELECT p.display_name FROM public.profiles p WHERE p.user_id = v.published_by ORDER BY p.updated_at DESC LIMIT 1
    ),
    'verified_at', v.verified_at,
    'verified_by', v.verified_by,
    'verified_by_name', (
      SELECT p.display_name FROM public.profiles p WHERE p.user_id = v.verified_by ORDER BY p.updated_at DESC LIMIT 1
    ),
    'imported_at', v.imported_at,
    'imported_by', v.imported_by,
    'imported_by_name', (
      SELECT p.display_name FROM public.profiles p WHERE p.user_id = v.imported_by ORDER BY p.updated_at DESC LIMIT 1
    ),
    'provision_count', (
      SELECT count(*)::integer FROM public.legal_provision_versions pv WHERE pv.act_version_id = v.id
    )
  )
  INTO v_document
  FROM public.legal_act_versions v
  WHERE v.id = p_version;

  RETURN v_document;
END $$;

ALTER FUNCTION public.legal_corpus_admin_version(uuid) OWNER TO postgres;

-- Identitätsabgleich für den Import-Assistenten. Liefert genau die Form, die
-- matchExistingAct erwartet; Titel allein begründen keine Identität.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_identity(p_canonical_key text)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den Rechtsdatenbestand verwalten.'
      USING ERRCODE = '42501';
  END IF;
  IF p_canonical_key IS NULL OR btrim(p_canonical_key) = '' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_act FROM public.legal_acts WHERE canonical_key = p_canonical_key;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'canonicalKey', v_act.canonical_key,
    'jurisdiction', v_act.jurisdiction,
    'title', v_act.title,
    'shortTitle', v_act.short_title,
    'officialAbbreviation', v_act.official_abbreviation,
    'officialReference', v_act.official_reference,
    'externalIdentifiers', coalesce(v_act.external_identifiers, '[]'::jsonb),
    'versions', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'versionKind', v.version_kind,
        'versionLabel', v.version_label,
        'validFrom', v.valid_from,
        'validTo', v.valid_to,
        'contentHash', v.content_hash,
        'sourceKey', v.source_key,
        'sourceDocumentId', v.source_document_id,
        'isPublished', v.is_published
      ) ORDER BY v.valid_from DESC, v.created_at DESC)
      FROM public.legal_act_versions v
      WHERE v.act_id = v_act.id
    ), '[]'::jsonb)
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_identity(text) OWNER TO postgres;

-- Importhistorie: filterbar, paginiert, unveränderlich. Die Detailansicht
-- nutzt weiterhin legal_corpus_import_read für die Findungen.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_imports(
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_source text DEFAULT NULL,
  p_act text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_source text := nullif(btrim(coalesce(p_source, '')), '');
  v_act text := nullif(btrim(coalesce(p_act, '')), '');
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_pattern_source text;
  v_pattern_act text;
  v_total integer;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen Importprotokolle lesen.'
      USING ERRCODE = '42501';
  END IF;
  IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_to < p_from THEN
    RAISE EXCEPTION 'Der Zeitraum ist umgekehrt.' USING ERRCODE = '22023';
  END IF;
  IF v_status IS NOT NULL AND v_status NOT IN ('applied', 'unchanged', 'conflict', 'failed') THEN
    RAISE EXCEPTION 'Unbekannter Importstatus.' USING ERRCODE = '22023';
  END IF;
  IF length(v_source) > 100 OR length(v_act) > 200 THEN
    RAISE EXCEPTION 'Der Filter ist zu lang.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(v_source, '') ~ '[[:cntrl:]]' OR coalesce(v_act, '') ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Der Filter enthält Steuerzeichen.' USING ERRCODE = '22023';
  END IF;

  v_pattern_source := '%' || replace(replace(replace(coalesce(v_source, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_pattern_act := '%' || replace(replace(replace(coalesce(v_act, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';

  SELECT count(*) INTO v_total
  FROM public.legal_import_runs r
  WHERE (p_from IS NULL OR r.created_at >= p_from::timestamptz)
    AND (p_to IS NULL OR r.created_at < (p_to + 1)::timestamptz)
    AND (v_source IS NULL OR r.source_key ILIKE v_pattern_source ESCAPE '\')
    AND (v_act IS NULL OR coalesce(r.act_canonical_key, '') ILIKE v_pattern_act ESCAPE '\')
    AND (v_status IS NULL OR r.status = v_status);

  RETURN jsonb_build_object(
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'items', coalesce((
      SELECT jsonb_agg(to_jsonb(run_row) ORDER BY run_row.created_at DESC, run_row.id DESC)
      FROM (
        SELECT
          r.id, r.created_at, r.applied_at, r.created_by,
          (SELECT p.display_name FROM public.profiles p WHERE p.user_id = r.created_by ORDER BY p.updated_at DESC LIMIT 1) AS created_by_name,
          r.source_key, r.source_url, r.act_canonical_key, r.version_label,
          r.status, r.mode, r.change_kind, r.payload_hash, r.idempotency_key,
          r.summary, r.error_message, r.act_id, r.act_version_id,
          (SELECT count(*)::integer FROM public.legal_import_findings f WHERE f.run_id = r.id AND f.severity = 'warning') AS warning_count,
          (SELECT count(*)::integer FROM public.legal_import_findings f WHERE f.run_id = r.id AND f.severity = 'error') AS error_count
        FROM public.legal_import_runs r
        WHERE (p_from IS NULL OR r.created_at >= p_from::timestamptz)
          AND (p_to IS NULL OR r.created_at < (p_to + 1)::timestamptz)
          AND (v_source IS NULL OR r.source_key ILIKE v_pattern_source ESCAPE '\')
          AND (v_act IS NULL OR coalesce(r.act_canonical_key, '') ILIKE v_pattern_act ESCAPE '\')
          AND (v_status IS NULL OR r.status = v_status)
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT v_limit OFFSET v_offset
      ) run_row
    ), '[]'::jsonb)
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_imports(date, date, text, text, text, integer, integer) OWNER TO postgres;

-- Datenquellenübersicht. Die Tabelle ist bereits für angemeldete Personen
-- lesbar; für die Verwaltung wird der Zugriff dennoch serverseitig auf
-- Superadmins begrenzt.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_sources()
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen die Datenquellenübersicht lesen.'
      USING ERRCODE = '42501';
  END IF;

  RETURN coalesce((
    SELECT jsonb_agg(to_jsonb(source) ORDER BY source.label, source.source_key)
    FROM public.legal_sources source
  ), '[]'::jsonb);
END $$;

ALTER FUNCTION public.legal_corpus_admin_sources() OWNER TO postgres;

-- Fachliche Prüfung einer Fassung. Veröffentlichte Fassungen sind
-- unveränderlich; der Prüfer und der Zeitpunkt werden gespeichert, eine
-- Notiz wird an die bestehenden Fassungsnotizen angehängt.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_verify(
  p_version uuid,
  p_status text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_version public.legal_act_versions;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_line text;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen Fassungen prüfen.'
      USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('unverified', 'verified', 'disputed', 'rejected') THEN
    RAISE EXCEPTION 'Unbekannter Verifizierungsstatus.' USING ERRCODE = '22023';
  END IF;
  -- Mehrzeilige Notizen sind zulässig; andere Steuerzeichen werden abgewiesen.
  IF v_note IS NOT NULL
     AND (length(v_note) > 500 OR translate(v_note, E'\n\r\t', '') ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'Die Prüfnotiz ist ungültig.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_version
  FROM public.legal_act_versions
  WHERE id = p_version
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Fassung existiert nicht.' USING ERRCODE = '23503';
  END IF;
  IF v_version.is_published THEN
    RAISE EXCEPTION 'Veröffentlichte Fassungen sind unveränderlich.' USING ERRCODE = '22023';
  END IF;

  v_line := CASE
    WHEN v_note IS NULL THEN format('[Prüfung %s durch %s]', p_status, auth.uid())
    ELSE format('[Prüfung %s durch %s] %s', p_status, auth.uid(), v_note)
  END;

  UPDATE public.legal_act_versions
  SET verification_status = p_status,
      verified_at = CASE WHEN p_status = 'verified' THEN now() ELSE NULL END,
      verified_by = CASE WHEN p_status = 'unverified' THEN NULL ELSE auth.uid() END,
      notes = left(concat_ws(E'\n', nullif(notes, ''), v_line), 4000),
      updated_at = now(),
      revision = revision + 1
  WHERE id = v_version.id
  RETURNING * INTO v_version;

  RETURN to_jsonb(v_version);
END $$;

ALTER FUNCTION public.legal_corpus_admin_verify(uuid, text, text) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.legal_corpus_admin_overview() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_acts(text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_version(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_identity(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_imports(date, date, text, text, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_sources() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_verify(uuid, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_overview() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_acts(text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_version(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_identity(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_imports(date, date, text, text, text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_sources() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_verify(uuid, text, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_overview() IS
  'Serverseitig aggregierte Kennzahlen und letzte Importe/offene Fassungen; nur Superadmin.';
COMMENT ON FUNCTION public.legal_corpus_admin_acts(text, integer, integer) IS
  'Durchsuchbare, paginierte Liste aller Rechtsvorschriften mit Fassungsübersicht; nur Superadmin.';
COMMENT ON FUNCTION public.legal_corpus_admin_act(uuid) IS
  'Rechtsvorschrift mit allen Fassungen und Prüf-/Veröffentlichungsdaten; nur Superadmin.';
COMMENT ON FUNCTION public.legal_corpus_admin_version(uuid) IS
  'Vollständige Fassungsansicht für die administrative Vorschau, auch unveröffentlicht; nur Superadmin.';
COMMENT ON FUNCTION public.legal_corpus_admin_identity(text) IS
  'Identitätsabgleich für den Import-Assistenten; nur Superadmin.';
COMMENT ON FUNCTION public.legal_corpus_admin_imports(date, date, text, text, text, integer, integer) IS
  'Filterbare Importhistorie mit Warnungs- und Fehlerzählern; nur Superadmin.';
COMMENT ON FUNCTION public.legal_corpus_admin_sources() IS
  'Datenquellenübersicht aus legal_sources; nur Superadmin.';
COMMENT ON FUNCTION public.legal_corpus_admin_verify(uuid, text, text) IS
  'Fachliche Prüfung einer unveröffentlichten Fassung durch einen Superadmin; speichert Prüfer und Zeitpunkt.';
