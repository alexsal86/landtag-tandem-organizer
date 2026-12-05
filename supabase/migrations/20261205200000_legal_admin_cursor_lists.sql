-- Die fünf veränderlichen Verwaltungslisten blättern nicht mehr über einen
-- Offset. Ein neuer Eintrag, eine Statusänderung oder eine neue Importzeile
-- verschiebt sonst alle folgenden Seiten. Jede Liste liefert deshalb einen
-- undurchsichtigen Keyset-Cursor auf ihrer tatsächlichen Sortierung und die
-- harte serverseitige Seitengrenze `limit_cap`.
--
-- `p_offset` entfällt. Die bisherigen Positionsargumente bleiben in ihrer
-- Reihenfolge erhalten; der Cursor steht am Ende. Ohne Cursor wird die erste
-- Seite geliefert. Unbekannte, unvollständige oder typfremde Cursor werden mit
-- 22023 abgelehnt statt still auf Seite 1 zu springen.

DROP FUNCTION IF EXISTS public.legal_corpus_admin_acts(text, integer, integer);
DROP FUNCTION IF EXISTS public.legal_corpus_admin_imports(date, date, text, text, text, integer, integer);
DROP FUNCTION IF EXISTS public.legal_import_conflicts_list(text, integer, integer);
DROP FUNCTION IF EXISTS public.legal_corpus_hyphenation_scan(integer, integer, boolean, text);
DROP FUNCTION IF EXISTS public.legal_corpus_hyphenation_history(integer, integer);
DROP FUNCTION IF EXISTS public.legal_corpus_hyphenation_selftest();

-- Rechtsakte: Sortierung Titel, ID. Der Cursor enthält den exakten Titel und
-- die ID des zuletzt gelieferten Eintrags.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_acts(
  p_query text DEFAULT '',
  p_limit integer DEFAULT 25,
  p_cursor jsonb DEFAULT NULL
)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_cap integer := 50;
  v_offset_free text;
  v_pattern text;
  v_total integer;
  v_cursor_title text;
  v_cursor_id uuid;
  v_result jsonb;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den Rechtsdatenbestand verwalten.'
      USING ERRCODE = '42501';
  END IF;
  IF length(v_query) > 100 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Suche darf höchstens 100 Zeichen lang sein und keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF p_cursor IS NOT NULL THEN
    IF jsonb_typeof(p_cursor) <> 'object'
       OR coalesce(jsonb_typeof(p_cursor -> 'title'), '') <> 'string'
       OR length(coalesce(p_cursor ->> 'title', '')) > 500
       OR coalesce(p_cursor ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger für die Rechtsakte.' USING ERRCODE = '22023';
    END IF;
    v_cursor_title := p_cursor ->> 'title';
    v_cursor_id := (p_cursor ->> 'id')::uuid;
  END IF;

  v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  SELECT count(*) INTO v_total
  FROM public.legal_acts a
  WHERE v_query = ''
     OR a.title ILIKE v_pattern ESCAPE '\'
     OR a.short_title ILIKE v_pattern ESCAPE '\'
     OR coalesce(a.official_abbreviation, '') ILIKE v_pattern ESCAPE '\'
     OR a.canonical_key ILIKE v_pattern ESCAPE '\';

  WITH numbered AS (
    SELECT filtered.*, row_number() OVER (ORDER BY filtered.title, filtered.id) AS position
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
    ) filtered
    WHERE p_cursor IS NULL
       OR filtered.title > v_cursor_title
       OR (filtered.title = v_cursor_title AND filtered.id > v_cursor_id)
    ORDER BY filtered.title, filtered.id
    LIMIT v_limit + 1
  ), next_row AS (
    SELECT * FROM numbered n2 WHERE n2.position = v_limit
  ), has_more AS (
    SELECT EXISTS (SELECT 1 FROM numbered n2 WHERE n2.position = v_limit + 1) AS flag
  ), kept AS (
    SELECT * FROM numbered n2 WHERE n2.position <= v_limit
  )
  SELECT jsonb_build_object(
    'total', v_total,
    'limit', v_limit,
    'limit_cap', v_cap,
    'next_cursor', CASE WHEN NOT has_more.flag THEN NULL ELSE
      jsonb_build_object('title', next_row.title, 'id', next_row.id) END,
    'items', coalesce((
      SELECT jsonb_agg(to_jsonb(k) - 'position' ORDER BY k.position)
      FROM kept k
    ), '[]'::jsonb)
  )
  INTO v_result
  FROM (SELECT 1) anchor
  LEFT JOIN next_row ON true
  LEFT JOIN has_more ON true;

  IF v_result IS NULL THEN
    v_result := jsonb_build_object(
      'total', v_total, 'limit', v_limit, 'limit_cap', v_cap,
      'next_cursor', NULL, 'items', '[]'::jsonb
    );
  END IF;
  RETURN v_result;
END $$;

ALTER FUNCTION public.legal_corpus_admin_acts(text, integer, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_acts(text, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_acts(text, integer, jsonb) TO authenticated, service_role;
COMMENT ON FUNCTION public.legal_corpus_admin_acts(text, integer, jsonb) IS
  'Durchsuchbare Rechtsakte über Keyset-Cursor (Titel, ID); limit_cap nennt die harte Seitengrenze, p_cursor die letzte gelieferte Position.';

-- Importe: Sortierung created_at DESC, ID DESC. Der Cursor enthält Zeitpunkt
-- und ID des zuletzt gelieferten Laufs.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_imports(
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_source text DEFAULT NULL,
  p_act text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_limit integer DEFAULT 25,
  p_cursor jsonb DEFAULT NULL
)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_cap integer := 50;
  v_source text := nullif(btrim(coalesce(p_source, '')), '');
  v_act text := nullif(btrim(coalesce(p_act, '')), '');
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_pattern_source text;
  v_pattern_act text;
  v_total integer;
  v_cursor_created_at timestamptz;
  v_cursor_id uuid;
  v_result jsonb;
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
  IF p_cursor IS NOT NULL THEN
    IF jsonb_typeof(p_cursor) <> 'object'
       OR coalesce(jsonb_typeof(p_cursor -> 'created_at'), '') <> 'string'
       OR coalesce(jsonb_typeof(p_cursor -> 'id'), '') <> 'string'
       OR coalesce(p_cursor ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger für die Importe.' USING ERRCODE = '22023';
    END IF;
    BEGIN
      v_cursor_created_at := (p_cursor ->> 'created_at')::timestamptz;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger für die Importe.' USING ERRCODE = '22023';
    END;
    IF v_cursor_created_at IS NULL THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger für die Importe.' USING ERRCODE = '22023';
    END IF;
    v_cursor_id := (p_cursor ->> 'id')::uuid;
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

  WITH numbered AS (
    SELECT filtered.*, row_number() OVER (ORDER BY filtered.created_at DESC, filtered.id DESC) AS position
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
    ) filtered
    WHERE p_cursor IS NULL
       OR filtered.created_at < v_cursor_created_at
       OR (filtered.created_at = v_cursor_created_at AND filtered.id < v_cursor_id)
    ORDER BY filtered.created_at DESC, filtered.id DESC
    LIMIT v_limit + 1
  ), next_row AS (
    SELECT * FROM numbered n2 WHERE n2.position = v_limit
  ), has_more AS (
    SELECT EXISTS (SELECT 1 FROM numbered n2 WHERE n2.position = v_limit + 1) AS flag
  ), kept AS (
    SELECT * FROM numbered n2 WHERE n2.position <= v_limit
  )
  SELECT jsonb_build_object(
    'total', v_total,
    'limit', v_limit,
    'limit_cap', v_cap,
    'next_cursor', CASE WHEN NOT has_more.flag THEN NULL ELSE
      jsonb_build_object('created_at', next_row.created_at, 'id', next_row.id) END,
    'items', coalesce((
      SELECT jsonb_agg(to_jsonb(k) - 'position' ORDER BY k.position)
      FROM kept k
    ), '[]'::jsonb)
  )
  INTO v_result
  FROM (SELECT 1) anchor
  LEFT JOIN next_row ON true
  LEFT JOIN has_more ON true;

  IF v_result IS NULL THEN
    v_result := jsonb_build_object(
      'total', v_total, 'limit', v_limit, 'limit_cap', v_cap,
      'next_cursor', NULL, 'items', '[]'::jsonb
    );
  END IF;
  RETURN v_result;
END $$;

ALTER FUNCTION public.legal_corpus_admin_imports(date, date, text, text, text, integer, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_imports(date, date, text, text, text, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_imports(date, date, text, text, text, integer, jsonb) TO authenticated, service_role;
COMMENT ON FUNCTION public.legal_corpus_admin_imports(date, date, text, text, text, integer, jsonb) IS
  'Importläufe über Keyset-Cursor (created_at DESC, ID DESC); limit_cap nennt die harte Seitengrenze.';

-- Prüffälle: Sortierung Status-Rang, updated_at DESC, ID. Der Cursor hält den
-- Rang fest, damit eine Statusänderung zwischen zwei Seiten nicht dupliziert.
CREATE OR REPLACE FUNCTION public.legal_import_conflicts_list(
  p_status text DEFAULT NULL,
  p_limit integer DEFAULT 25,
  p_cursor jsonb DEFAULT NULL
) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_cap integer := 100;
  v_total integer;
  v_cursor_rank integer;
  v_cursor_updated timestamptz;
  v_cursor_id uuid;
  v_result jsonb;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen Importkonflikte sehen.'
      USING ERRCODE = '42501';
  END IF;
  IF v_status IS NOT NULL
     AND v_status NOT IN ('open', 'in_review', 'resolved', 'dismissed') THEN
    RAISE EXCEPTION 'Unbekannter Konfliktstatus.' USING ERRCODE = '22023';
  END IF;
  IF p_cursor IS NOT NULL THEN
    IF jsonb_typeof(p_cursor) <> 'object'
       OR coalesce(jsonb_typeof(p_cursor -> 'rank'), '') <> 'number'
       OR coalesce(jsonb_typeof(p_cursor -> 'updated_at'), '') <> 'string'
       OR coalesce(jsonb_typeof(p_cursor -> 'id'), '') <> 'string'
       OR coalesce(p_cursor ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR (p_cursor ->> 'rank') !~ '^[0-2]$'
    THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger für die Prüffälle.' USING ERRCODE = '22023';
    END IF;
    v_cursor_rank := (p_cursor ->> 'rank')::integer;
    BEGIN
      v_cursor_updated := (p_cursor ->> 'updated_at')::timestamptz;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger für die Prüffälle.' USING ERRCODE = '22023';
    END;
    v_cursor_id := (p_cursor ->> 'id')::uuid;
  END IF;

  SELECT count(*)::integer INTO v_total
  FROM public.legal_import_conflicts c
  WHERE v_status IS NULL OR c.status = v_status;

  WITH numbered AS (
    SELECT filtered.*, row_number() OVER (
      ORDER BY filtered.sort_rank, filtered.updated_at DESC, filtered.id
    ) AS position
    FROM (
      SELECT
        c.id,
        c.kind,
        c.severity,
        c.status,
        c.act_id,
        a.title AS act_title,
        a.short_title AS act_short_title,
        a.canonical_key,
        c.version_id,
        v.version_label,
        v.version_kind,
        v.valid_from,
        v.valid_to,
        c.candidate_version_id,
        cv.version_label AS candidate_version_label,
        c.run_id,
        c.title,
        c.summary,
        c.details,
        c.assigned_to,
        (
          SELECT pr.display_name FROM public.profiles pr
          WHERE pr.user_id = c.assigned_to
          ORDER BY pr.display_name
          LIMIT 1
        ) AS assignee_name,
        c.resolution_note,
        c.resolved_at,
        c.created_at,
        c.updated_at,
        c.revision,
        coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', e.id,
            'event', e.event,
            'from_status', e.from_status,
            'to_status', e.to_status,
            'note', e.note,
            'actor', e.actor,
            'created_at', e.created_at
          ) ORDER BY e.created_at DESC, e.id)
          FROM (
            SELECT * FROM public.legal_import_conflict_events ev
            WHERE ev.conflict_id = c.id
            ORDER BY ev.created_at DESC, ev.id
            LIMIT 20
          ) e
        ), '[]'::jsonb) AS events,
        CASE c.status WHEN 'open' THEN 0 WHEN 'in_review' THEN 1 ELSE 2 END AS sort_rank
      FROM public.legal_import_conflicts c
      JOIN public.legal_acts a ON a.id = c.act_id
      JOIN public.legal_act_versions v ON v.id = c.version_id
      LEFT JOIN public.legal_act_versions cv ON cv.id = c.candidate_version_id
      WHERE v_status IS NULL OR c.status = v_status
    ) filtered
    WHERE p_cursor IS NULL
       OR filtered.sort_rank > v_cursor_rank
       OR (filtered.sort_rank = v_cursor_rank AND filtered.updated_at < v_cursor_updated)
       OR (
         filtered.sort_rank = v_cursor_rank
         AND filtered.updated_at = v_cursor_updated
         AND filtered.id > v_cursor_id
       )
    ORDER BY filtered.sort_rank, filtered.updated_at DESC, filtered.id
    LIMIT v_limit + 1
  ), next_row AS (
    SELECT * FROM numbered n2 WHERE n2.position = v_limit
  ), has_more AS (
    SELECT EXISTS (SELECT 1 FROM numbered n2 WHERE n2.position = v_limit + 1) AS flag
  ), kept AS (
    SELECT * FROM numbered n2 WHERE n2.position <= v_limit
  )
  SELECT jsonb_build_object(
    'total', v_total,
    'limit', v_limit,
    'limit_cap', v_cap,
    'next_cursor', CASE WHEN NOT has_more.flag THEN NULL ELSE
      jsonb_build_object(
        'rank', next_row.sort_rank,
        'updated_at', next_row.updated_at,
        'id', next_row.id
      ) END,
    'items', coalesce((
      SELECT jsonb_agg(to_jsonb(k) - 'position' ORDER BY k.position)
      FROM kept k
    ), '[]'::jsonb)
  )
  INTO v_result
  FROM (SELECT 1) anchor
  LEFT JOIN next_row ON true
  LEFT JOIN has_more ON true;

  IF v_result IS NULL THEN
    v_result := jsonb_build_object(
      'total', v_total, 'limit', v_limit, 'limit_cap', v_cap,
      'next_cursor', NULL, 'items', '[]'::jsonb
    );
  END IF;
  RETURN v_result;
END $$;

ALTER FUNCTION public.legal_import_conflicts_list(text, integer, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_import_conflicts_list(text, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_import_conflicts_list(text, integer, jsonb) TO authenticated, service_role;
COMMENT ON FUNCTION public.legal_import_conflicts_list(text, integer, jsonb) IS
  'Prüffälle über Keyset-Cursor (Status-Rang, updated_at DESC, ID); limit_cap nennt die harte Seitengrenze.';

-- Worttrennungssuche: Sortierung Akte, Fassung, Norm, Normfassung, Prüffall.
-- Die Suche verändert nichts und liefert ausschließlich Prüffälle.
CREATE OR REPLACE FUNCTION public.legal_corpus_hyphenation_scan(
  p_limit integer DEFAULT 50,
  p_include_unpublished boolean DEFAULT true,
  p_reason text DEFAULT NULL,
  p_cursor jsonb DEFAULT NULL
)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_cap integer := 200;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_cursor_act_title text;
  v_cursor_version_label text;
  v_cursor_label text;
  v_cursor_provision_version_id uuid;
  v_cursor_issue text;
  v_result jsonb;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den Rechtsbestand auf Trennfehler prüfen.'
      USING ERRCODE = '42501';
  END IF;
  IF v_reason IS NOT NULL AND v_reason NOT IN (
    'hyphenation_space',
    'hyphenation_missing',
    'hyphenation_split_word',
    'hyphenation_dangling'
  ) THEN
    RAISE EXCEPTION 'Unbekannte Trennfehlerart.' USING ERRCODE = '22023';
  END IF;
  IF p_cursor IS NOT NULL THEN
    IF jsonb_typeof(p_cursor) <> 'object'
       OR coalesce(jsonb_typeof(p_cursor -> 'act_title'), '') <> 'string'
       OR coalesce(jsonb_typeof(p_cursor -> 'version_label'), '') <> 'string'
       OR coalesce(jsonb_typeof(p_cursor -> 'label'), '') <> 'string'
       OR coalesce(jsonb_typeof(p_cursor -> 'provision_version_id'), '') <> 'string'
       OR coalesce(jsonb_typeof(p_cursor -> 'issue'), '') <> 'string'
       OR coalesce(p_cursor ->> 'provision_version_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR coalesce(p_cursor ->> 'issue', '') NOT IN (
         'hyphenation_space',
         'hyphenation_missing',
         'hyphenation_split_word',
         'hyphenation_dangling'
       )
    THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger für die Trennfehlersuche.' USING ERRCODE = '22023';
    END IF;
    v_cursor_act_title := p_cursor ->> 'act_title';
    v_cursor_version_label := p_cursor ->> 'version_label';
    v_cursor_label := p_cursor ->> 'label';
    v_cursor_provision_version_id := (p_cursor ->> 'provision_version_id')::uuid;
    v_cursor_issue := p_cursor ->> 'issue';
  END IF;

  WITH numbered AS (
    SELECT filtered.*, row_number() OVER (
      ORDER BY filtered.act_title, filtered.version_label, filtered.label,
        filtered.provision_version_id, filtered.issue
    ) AS position
    FROM (
      SELECT
        located.version_id,
        located.act_id,
        located.act_title,
        located.act_short_title,
        located.version_label,
        located.is_published,
        located.provision_version_id,
        located.provision_id,
        located.canonical_key,
        located.label,
        located.heading,
        located.issue,
        coalesce(located.hit, '') AS matched,
        substring(
          located.text_content,
          greatest(coalesce(strpos(located.text_content, located.hit), 1) - 60, 1),
          160
        ) AS snippet
      FROM (
        SELECT
          candidates.*,
          hits.issue,
          CASE hits.issue
            WHEN 'hyphenation_space'
              THEN substring(text_content from '[a-zA-ZäöüÄÖÜß]+-[[:space:]]+[a-zA-ZäöüÄÖÜ]')
            WHEN 'hyphenation_split_word'
              THEN substring(text_content from '[a-zA-ZäöüÄÖÜß]{5,}[[:space:]]+(derung|keit|heit|ung|schaft|lich|isch|tion|sion|ierung|weise|barkeit|fähigkeit|mäßig|lichen|licher|isches|ischen|jahre|jährig)')
            WHEN 'hyphenation_missing'
              THEN substring(text_content from '[a-zäöüß][A-ZÄÖÜ][a-zäöüß]{2,}')
            WHEN 'hyphenation_dangling'
              THEN substring(text_content from '[a-zA-ZäöüÄÖÜß]-[[:space:]]*$')
          END AS hit
        FROM (
          SELECT
            av.id AS version_id,
            av.act_id,
            a.title AS act_title,
            a.short_title AS act_short_title,
            av.version_label,
            av.is_published,
            pv.id AS provision_version_id,
            pv.provision_id,
            p.canonical_key,
            pv.label,
            pv.heading,
            pv.text_content,
            pv.text_content ~ '[a-zA-ZäöüÄÖÜß]+-[[:space:]]+[a-zA-ZäöüÄÖÜ]' AS is_space,
            pv.text_content ~ '[a-zA-ZäöüÄÖÜß]{5,}[[:space:]]+(derung|keit|heit|ung|schaft|lich|isch|tion|sion|ierung|weise|barkeit|fähigkeit|mäßig|lichen|licher|isches|ischen|jahre|jährig)' AS is_split,
            pv.text_content ~ '[a-zäöüß][A-ZÄÖÜ][a-zäöüß]{2,}' AS is_missing,
            pv.text_content ~ '[a-zA-ZäöüÄÖÜß]-[[:space:]]*$' AS is_dangling
          FROM public.legal_provision_versions pv
          JOIN public.legal_act_versions av ON av.id = pv.act_version_id
          JOIN public.legal_acts a ON a.id = av.act_id
          JOIN public.legal_provisions p ON p.id = pv.provision_id
          WHERE (av.is_published OR coalesce(p_include_unpublished, true))
        ) candidates
        CROSS JOIN LATERAL (
          SELECT cases.issue
          FROM (VALUES
            ('hyphenation_space'),
            ('hyphenation_split_word'),
            ('hyphenation_missing'),
            ('hyphenation_dangling')
          ) AS cases(issue)
          WHERE CASE cases.issue
            WHEN 'hyphenation_space' THEN candidates.is_space
            WHEN 'hyphenation_split_word' THEN candidates.is_split
            WHEN 'hyphenation_missing' THEN candidates.is_missing
            WHEN 'hyphenation_dangling' THEN candidates.is_dangling
            ELSE false
          END
            AND (v_reason IS NULL OR cases.issue = v_reason)
        ) AS hits
      ) located
      WHERE p_cursor IS NULL
         OR (located.act_title, located.version_label, located.label,
             located.provision_version_id, located.issue)
            > (v_cursor_act_title, v_cursor_version_label, v_cursor_label,
               v_cursor_provision_version_id, v_cursor_issue)
    ) filtered
    ORDER BY filtered.act_title, filtered.version_label, filtered.label,
      filtered.provision_version_id, filtered.issue
    LIMIT v_limit + 1
  ), next_row AS (
    SELECT * FROM numbered n2 WHERE n2.position = v_limit
  ), has_more AS (
    SELECT EXISTS (SELECT 1 FROM numbered n2 WHERE n2.position = v_limit + 1) AS flag
  ), kept AS (
    SELECT * FROM numbered n2 WHERE n2.position <= v_limit
  )
  SELECT jsonb_build_object(
    'limit_cap', v_cap,
    'next_cursor', CASE WHEN NOT has_more.flag THEN NULL ELSE
      jsonb_build_object(
        'act_title', next_row.act_title,
        'version_label', next_row.version_label,
        'label', next_row.label,
        'provision_version_id', next_row.provision_version_id,
        'issue', next_row.issue
      ) END,
    'items', coalesce((
      SELECT jsonb_agg(to_jsonb(k) - 'position' ORDER BY k.position)
      FROM kept k
    ), '[]'::jsonb)
  )
  INTO v_result
  FROM (SELECT 1) anchor
  LEFT JOIN next_row ON true
  LEFT JOIN has_more ON true;

  IF v_result IS NULL THEN
    v_result := jsonb_build_object(
      'limit_cap', v_cap, 'next_cursor', NULL, 'items', '[]'::jsonb
    );
  END IF;
  RETURN v_result;
END $$;

ALTER FUNCTION public.legal_corpus_hyphenation_scan(integer, boolean, text, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_hyphenation_scan(integer, boolean, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_hyphenation_scan(integer, boolean, text, jsonb) TO authenticated, service_role;
COMMENT ON FUNCTION public.legal_corpus_hyphenation_scan(integer, boolean, text, jsonb) IS
  'Sucht Trennfehler über Keyset-Cursor (Akte, Fassung, Norm, Normfassung, Prüffall); limit_cap nennt die harte Seitengrenze.';

-- Korrekturverlauf: append-only, Sortierung created_at DESC, ID DESC.
CREATE OR REPLACE FUNCTION public.legal_corpus_hyphenation_history(
  p_limit integer DEFAULT 50,
  p_cursor jsonb DEFAULT NULL
)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_cap integer := 200;
  v_cursor_created_at timestamptz;
  v_cursor_id uuid;
  v_result jsonb;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den Korrekturverlauf lesen.'
      USING ERRCODE = '42501';
  END IF;
  IF p_cursor IS NOT NULL THEN
    IF jsonb_typeof(p_cursor) <> 'object'
       OR coalesce(jsonb_typeof(p_cursor -> 'created_at'), '') <> 'string'
       OR coalesce(jsonb_typeof(p_cursor -> 'id'), '') <> 'string'
       OR coalesce(p_cursor ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger für den Korrekturverlauf.' USING ERRCODE = '22023';
    END IF;
    BEGIN
      v_cursor_created_at := (p_cursor ->> 'created_at')::timestamptz;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger für den Korrekturverlauf.' USING ERRCODE = '22023';
    END;
    v_cursor_id := (p_cursor ->> 'id')::uuid;
  END IF;

  WITH numbered AS (
    SELECT filtered.*, row_number() OVER (ORDER BY filtered.created_at DESC, filtered.report_id DESC) AS position
    FROM (
      SELECT
        r.id AS report_id,
        a.title AS act_title,
        a.short_title AS act_short_title,
        pv.label AS provision_label,
        r.note,
        r.correction_version_id,
        r.actor,
        r.created_at
      FROM public.legal_hyphenation_reports r
      JOIN public.legal_acts a ON a.id = r.act_id
      JOIN public.legal_provision_versions pv ON pv.id = r.provision_version_id
    ) filtered
    WHERE p_cursor IS NULL
       OR filtered.created_at < v_cursor_created_at
       OR (filtered.created_at = v_cursor_created_at AND filtered.report_id < v_cursor_id)
    ORDER BY filtered.created_at DESC, filtered.report_id DESC
    LIMIT v_limit + 1
  ), next_row AS (
    SELECT * FROM numbered n2 WHERE n2.position = v_limit
  ), has_more AS (
    SELECT EXISTS (SELECT 1 FROM numbered n2 WHERE n2.position = v_limit + 1) AS flag
  ), kept AS (
    SELECT * FROM numbered n2 WHERE n2.position <= v_limit
  )
  SELECT jsonb_build_object(
    'limit_cap', v_cap,
    'next_cursor', CASE WHEN NOT has_more.flag THEN NULL ELSE
      jsonb_build_object('created_at', next_row.created_at, 'id', next_row.report_id) END,
    'items', coalesce((
      SELECT jsonb_agg(to_jsonb(k) - 'position' ORDER BY k.position)
      FROM kept k
    ), '[]'::jsonb)
  )
  INTO v_result
  FROM (SELECT 1) anchor
  LEFT JOIN next_row ON true
  LEFT JOIN has_more ON true;

  IF v_result IS NULL THEN
    v_result := jsonb_build_object(
      'limit_cap', v_cap, 'next_cursor', NULL, 'items', '[]'::jsonb
    );
  END IF;
  RETURN v_result;
END $$;

ALTER FUNCTION public.legal_corpus_hyphenation_history(integer, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_hyphenation_history(integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_hyphenation_history(integer, jsonb) TO authenticated, service_role;
COMMENT ON FUNCTION public.legal_corpus_hyphenation_history(integer, jsonb) IS
  'Append-only-Verlauf der Worttrennungskorrekturen über Keyset-Cursor (created_at DESC, ID DESC); limit_cap nennt die harte Seitengrenze.';

-- Der bisherige Selbsttest rief die entfernten Offset-Signaturen auf. Er prüft
-- jetzt die Cursor-Verträge und die gemeldeten Grenzen, ohne Daten zu ändern.
CREATE OR REPLACE FUNCTION public.legal_corpus_hyphenation_selftest()
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_scan jsonb;
  v_history jsonb;
  v_scan_cap integer;
  v_history_cap integer;
  v_invalid_scan boolean := false;
  v_invalid_history boolean := false;
  v_items_are_array boolean;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den Trennungs-Selbsttest ausführen.'
      USING ERRCODE = '42501';
  END IF;

  v_scan := public.legal_corpus_hyphenation_scan(1, true, NULL, NULL);
  v_history := public.legal_corpus_hyphenation_history(1, NULL);
  v_scan_cap := (v_scan ->> 'limit_cap')::integer;
  v_history_cap := (v_history ->> 'limit_cap')::integer;
  v_items_are_array := jsonb_typeof(v_scan -> 'items') = 'array'
    AND jsonb_typeof(v_history -> 'items') = 'array';

  BEGIN
    PERFORM public.legal_corpus_hyphenation_scan(1, true, NULL, '{"act_title":1}'::jsonb);
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_invalid_scan := true;
  END;
  BEGIN
    PERFORM public.legal_corpus_hyphenation_history(1, '{"created_at":"keine-zeit"}'::jsonb);
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_invalid_history := true;
  END;

  RETURN jsonb_build_object(
    'ok', v_scan_cap = 200 AND v_history_cap = 200
      AND v_items_are_array AND v_invalid_scan AND v_invalid_history,
    'mode', 'cursor-contract',
    'message', CASE
      WHEN v_scan_cap = 200 AND v_history_cap = 200
        AND v_items_are_array AND v_invalid_scan AND v_invalid_history
        THEN 'Seitengrenzen und Cursor-Ablehnung von Suche und Verlauf sind geprüft; es wurden keine Daten geändert.'
      ELSE 'Cursor-Vertrag von Suche oder Verlauf ist nicht erfüllt.'
    END,
    'checks', jsonb_build_object(
      'scan_limit_cap', v_scan_cap = 200,
      'history_limit_cap', v_history_cap = 200,
      'items_are_arrays', v_items_are_array,
      'invalid_scan_cursor_rejected', v_invalid_scan,
      'invalid_history_cursor_rejected', v_invalid_history
    )
  );
END $$;

ALTER FUNCTION public.legal_corpus_hyphenation_selftest() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_hyphenation_selftest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_hyphenation_selftest() TO authenticated, service_role;
COMMENT ON FUNCTION public.legal_corpus_hyphenation_selftest() IS
  'Prüft die Seitengrenzen und die Ablehnung ungültiger Cursor von Trennfehlersuche und Korrekturverlauf, ohne Daten zu ändern.';
