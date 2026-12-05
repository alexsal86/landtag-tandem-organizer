-- Veränderliche Gesetzeslisten dürfen nicht über einen Offset blättern: Wird
-- zwischen zwei Seiten ein Eintrag angelegt, geändert, angepinnt oder
-- beobachtet, verschiebt sich jede folgende Seite, und Einträge werden doppelt
-- oder gar nicht ausgeliefert. Diese Migration ersetzt den Offset in den vier
-- veränderlichen Listen durch einen Keyset-Cursor auf der tatsächlichen
-- Sortierung. Der Cursor ist ein undurchsichtiges JSONB-Objekt des Servers; der
-- Client gibt nur den zuletzt erhaltenen Wert zurück.
--
-- Zusätzlich meldet jede Liste `limit_cap`: die harte Obergrenze der Seite, auf
-- die der Server `p_limit` begrenzt. Oberflächen können damit ihre Grenze
-- anzeigen, statt still abgeschnitten zu werden.
--
-- Die bisherigen Positionsargumente bleiben in ihrer Reihenfolge erhalten; der
-- neue Cursor steht am Ende. Aufrufe ohne Cursor erhalten wie bisher die erste
-- Seite. `p_offset` entfällt ersatzlos.

DROP FUNCTION IF EXISTS public.law_catalog_list(uuid, text, boolean, integer, integer, boolean);
DROP FUNCTION IF EXISTS public.law_catalog_list(uuid, text, boolean, integer, integer);
DROP FUNCTION IF EXISTS public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text);
DROP FUNCTION IF EXISTS public.law_knowledge_list(uuid, uuid, integer, integer);
DROP FUNCTION IF EXISTS public.law_chronology(uuid, uuid, text, date, date, text, integer, integer);
DROP FUNCTION IF EXISTS public.law_chronology(uuid, uuid, integer, integer);
DROP FUNCTION IF EXISTS public.law_proceeding_list(uuid, uuid, smallint, text, integer, integer);

CREATE OR REPLACE FUNCTION public.law_catalog_list(
  p_tenant uuid,
  p_query text DEFAULT '',
  p_pinned boolean DEFAULT false,
  p_limit integer DEFAULT 20,
  p_watched boolean DEFAULT false,
  p_cursor jsonb DEFAULT NULL
) RETURNS TABLE(
  items jsonb,
  total_count bigint,
  next_cursor jsonb,
  limit_cap integer
)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_fold text;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_cap integer := 50;
  v_cursor_pinned boolean;
  v_cursor_title text;
  v_cursor_id uuid;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF length(v_query) > 100 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Suche darf höchstens 100 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF p_cursor IS NOT NULL THEN
    -- Ein Cursor gehört zu genau dieser Sortierung. Unbekannte oder
    -- unvollständige Zeiger werden abgelehnt statt still auf Seite 1 zu
    -- springen.
    IF jsonb_typeof(p_cursor) <> 'object'
       OR coalesce(jsonb_typeof(p_cursor -> 'pinned'), '') <> 'boolean'
       OR coalesce(jsonb_typeof(p_cursor -> 'title'), '') <> 'string'
       OR length(coalesce(p_cursor ->> 'title', '')) > 500
       OR coalesce(p_cursor ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger.' USING ERRCODE = '22023';
    END IF;
    v_cursor_pinned := (p_cursor ->> 'pinned')::boolean;
    v_cursor_title := p_cursor ->> 'title';
    v_cursor_id := (p_cursor ->> 'id')::uuid;
  END IF;
  v_fold := public.legal_search_fold(v_query);

  RETURN QUERY
  WITH visible AS (
    SELECT
      a.id,
      p_tenant AS tenant_id,
      a.title,
      a.short_title,
      a.official_abbreviation,
      a.jurisdiction,
      a.source_url AS official_url,
      a.official_reference,
      a.description,
      a.created_at,
      a.updated_at,
      a.revision,
      'central'::text AS catalog_kind,
      a.id AS legal_act_id,
      EXISTS (
        SELECT 1
        FROM public.law_catalog_pins pin
        WHERE pin.tenant_id = p_tenant
          AND pin.user_id = auth.uid()
          AND pin.legal_act_id = a.id
      ) AS pinned,
      EXISTS (
        SELECT 1
        FROM public.legal_watchlist watch
        WHERE watch.tenant_id = p_tenant
          AND watch.user_id = auth.uid()
          AND watch.legal_act_id = a.id
      ) AS watched
    FROM public.legal_acts a
    WHERE a.archived_at IS NULL
      AND EXISTS (
        SELECT 1
        FROM public.legal_act_versions v
        WHERE v.act_id = a.id AND v.is_published
      )
      AND (
        v_query = ''
        OR (
          length(v_fold) >= 2
          AND (
            public.legal_search_fold(a.title) LIKE '%' || v_fold || '%'
            OR public.legal_search_fold(a.short_title) LIKE '%' || v_fold || '%'
            OR public.legal_search_fold(a.official_abbreviation) LIKE '%' || v_fold || '%'
            OR extensions.similarity(public.legal_search_fold(a.title), v_fold) >= 0.35
            OR extensions.similarity(public.legal_search_fold(a.short_title), v_fold) >= 0.5
            OR extensions.similarity(public.legal_search_fold(a.official_abbreviation), v_fold) >= 0.5
          )
        )
      )
  ), scoped AS (
    -- Erst filtern, dann zählen: Ausgeblendete Akten lösen keine
    -- Wissens- und Offen-Zähler aus.
    SELECT visible.*
    FROM visible
    WHERE (NOT coalesce(p_pinned, false) OR visible.pinned)
      AND (NOT coalesce(p_watched, false) OR visible.watched)
  ), counted AS (
    SELECT
      scoped.*,
      (
        SELECT count(DISTINCT q.id)
        FROM public.knowledge_law_links l
        JOIN public.knowledge_questions q
          ON q.id = l.question_id AND q.tenant_id = l.tenant_id
        WHERE l.tenant_id = p_tenant
          AND l.legal_act_id = scoped.id
          AND l.superseded_at IS NULL
          AND q.archived_at IS NULL
      ) AS knowledge_count,
      (
        SELECT count(DISTINCT q.id)
        FROM public.knowledge_law_links l
        JOIN public.knowledge_questions q
          ON q.id = l.question_id AND q.tenant_id = l.tenant_id
        WHERE l.tenant_id = p_tenant
          AND l.legal_act_id = scoped.id
          AND l.superseded_at IS NULL
          AND q.archived_at IS NULL
          AND q.answered_at IS NULL
      ) AS open_count
    FROM scoped
  ), paged AS (
    -- Keyset auf der tatsächlichen Sortierung (pinned DESC, Titel, ID).
    -- Ein geänderter Titel oder eine Änderung der Anpinnung verschiebt nur
    -- diesen einen Eintrag, nicht die bereits gelieferte Seite.
    SELECT counted.*
    FROM counted
    WHERE p_cursor IS NULL
       OR counted.pinned < v_cursor_pinned
       OR (
         counted.pinned = v_cursor_pinned
         AND (
           lower(counted.title) > v_cursor_title
           OR (lower(counted.title) = v_cursor_title AND counted.id > v_cursor_id)
         )
       )
  ), numbered AS (
    SELECT
      paged.*,
      row_number() OVER (ORDER BY paged.pinned DESC, lower(paged.title), paged.id) AS position
    FROM paged
  ), kept AS (
    SELECT * FROM numbered WHERE position <= v_limit
  )
  SELECT
    coalesce(
      (
        SELECT jsonb_agg(to_jsonb(kept) - 'position' ORDER BY kept.position)
        FROM kept
      ),
      '[]'::jsonb
    ),
    (SELECT count(*) FROM counted),
    CASE WHEN (SELECT count(*) FROM numbered) > v_limit THEN
      (
        SELECT jsonb_build_object(
          'pinned', kept.pinned,
          'title', lower(kept.title),
          'id', kept.id
        )
        FROM kept
        WHERE kept.position = v_limit
      )
    END,
    v_cap;
END $$;

ALTER FUNCTION public.law_catalog_list(uuid, text, boolean, integer, boolean, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, boolean, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, boolean, jsonb) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, boolean, jsonb) IS
  'Listet veröffentlichte zentrale Rechtsakte mit Wissens- und Offen-Zählern, persönlicher Anpinn- und Beobachtungsmarkierung sowie Angepinnt-/Beobachtet-Filter über einen Keyset-Cursor (pinned, Titel, ID); limit_cap nennt die harte Seitengrenze.';

CREATE OR REPLACE FUNCTION public.law_knowledge_list(
  p_tenant uuid,
  p_law uuid,
  p_limit integer DEFAULT 20,
  p_provision_mode text DEFAULT 'all',
  p_provision text DEFAULT NULL,
  p_status text DEFAULT '',
  p_cursor jsonb DEFAULT NULL
) RETURNS TABLE(
  items jsonb,
  total_count bigint,
  visible_count bigint,
  open_count bigint,
  verified_count bigint,
  needs_review_count bigint,
  provisions jsonb,
  next_cursor jsonb,
  limit_cap integer
)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_cap integer := 50;
  v_provision text := nullif(btrim(coalesce(p_provision, '')), '');
  v_cursor_at timestamptz;
  v_cursor_id uuid;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.legal_acts a WHERE a.id = p_law) THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF p_provision_mode IS NULL
     OR p_provision_mode NOT IN ('all', 'none', 'exact') THEN
    RAISE EXCEPTION 'Ungültiger Normfilter.' USING ERRCODE = '22023';
  END IF;
  IF p_status IS NULL
     OR p_status NOT IN ('', 'open', 'unverified', 'verified', 'needs_review') THEN
    RAISE EXCEPTION 'Ungültiger Wissensstatus.' USING ERRCODE = '22023';
  END IF;
  IF p_provision_mode = 'exact' AND v_provision IS NULL THEN
    RAISE EXCEPTION 'Für den Normfilter fehlt die Normangabe.' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL
     AND (length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'Ungültige Normangabe.' USING ERRCODE = '22023';
  END IF;
  IF p_cursor IS NOT NULL THEN
    IF jsonb_typeof(p_cursor) <> 'object'
       OR coalesce(jsonb_typeof(p_cursor -> 'at'), '') <> 'string'
       OR coalesce(p_cursor ->> 'at', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}'
       OR coalesce(p_cursor ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger.' USING ERRCODE = '22023';
    END IF;
    v_cursor_at := (p_cursor ->> 'at')::timestamptz;
    v_cursor_id := (p_cursor ->> 'id')::uuid;
  END IF;

  RETURN QUERY
  WITH visible AS (
    SELECT
      s.*,
      greatest(
        s.created_at,
        coalesce(s.answer_updated_at, s.answered_at, s.created_at)
      ) AS sort_at,
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', l.id,
            'legal_act_id', l.legal_act_id,
            'provision_reference', l.provision_reference,
            'legal_as_of', l.legal_as_of,
            'legal_provision_id', l.legal_provision_id,
            'legal_provision_version_id', l.legal_provision_version_id,
            'provision_label', coalesce(pv.label, p.canonical_key),
            'provision_heading', pv.heading,
            'version_label', av.version_label,
            'version_valid_from', av.valid_from,
            'version_valid_to', av.valid_to
          )
          ORDER BY l.created_at, l.id
        )
        FROM public.knowledge_law_links l
        LEFT JOIN public.legal_provisions p ON p.id = l.legal_provision_id
        LEFT JOIN public.legal_provision_versions pv ON pv.id = l.legal_provision_version_id
        LEFT JOIN public.legal_act_versions av ON av.id = pv.act_version_id
        WHERE l.tenant_id = s.tenant_id
          AND l.question_id = s.id
          AND l.legal_act_id = p_law
      ) AS links,
      CASE
        WHEN s.answered_at IS NULL THEN 'open'
        WHEN s.review_status = 'needs_review'
          OR (s.review_due_at IS NOT NULL AND s.review_due_at <= now())
          THEN 'needs_review'
        WHEN s.review_status = 'verified' THEN 'verified'
        ELSE 'unverified'
      END AS effective_status
    FROM public.knowledge_question_summaries s
    JOIN public.knowledge_questions q
      ON q.id = s.id AND q.tenant_id = s.tenant_id
    WHERE s.tenant_id = p_tenant
      AND q.archived_at IS NULL
      AND EXISTS (
        SELECT 1
        FROM public.knowledge_law_links l
        WHERE l.tenant_id = s.tenant_id
          AND l.question_id = s.id
          AND l.legal_act_id = p_law
      )
  ), filtered AS (
    SELECT *
    FROM visible
    WHERE (
      p_provision_mode = 'all'
      OR (
        p_provision_mode = 'none'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(visible.links) link
          WHERE link ->> 'provision_reference' IS NULL
            AND link ->> 'legal_provision_id' IS NULL
        )
      )
      OR (
        p_provision_mode = 'exact'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(visible.links) link
          WHERE link ->> 'provision_reference' = v_provision
        )
      )
    )
    AND (p_status = '' OR visible.effective_status = p_status)
  ), paged AS (
    -- Keyset auf dem tatsächlichen Sortierzeitpunkt (neueste Frage/Antwort).
    -- Eine spätere Zuweisung oder Prüfung verschiebt nur den geänderten
    -- Eintrag, nicht die bereits gelieferte Seite.
    SELECT filtered.*
    FROM filtered
    WHERE p_cursor IS NULL
       OR filtered.sort_at < v_cursor_at
       OR (filtered.sort_at = v_cursor_at AND filtered.id > v_cursor_id)
  ), numbered AS (
    SELECT
      paged.*,
      row_number() OVER (ORDER BY paged.sort_at DESC, paged.id) AS position
    FROM paged
  ), kept AS (
    SELECT * FROM numbered WHERE position <= v_limit
  )
  SELECT
    coalesce(
      (
        SELECT jsonb_agg(
          (to_jsonb(kept) - 'effective_status' - 'links' - 'sort_at' - 'position')
          || jsonb_build_object(
            'topics',
            (
              SELECT coalesce(
                jsonb_agg(
                  jsonb_build_object('id', topic.id, 'name', topic.label)
                  ORDER BY lower(topic.label), topic.id
                ),
                '[]'::jsonb
              )
              FROM public.knowledge_question_topics qt
              JOIN public.topics topic
                ON topic.id = qt.topic_id AND topic.tenant_id = qt.tenant_id
              WHERE qt.question_id = kept.id
                AND qt.tenant_id = kept.tenant_id
            ),
            'links', kept.links
          )
          ORDER BY kept.position
        )
        FROM kept
      ),
      '[]'::jsonb
    ),
    (SELECT count(*) FROM filtered),
    (SELECT count(*) FROM visible),
    (SELECT count(*) FROM visible WHERE effective_status = 'open'),
    (SELECT count(*) FROM visible WHERE effective_status = 'verified'),
    (SELECT count(*) FROM visible WHERE effective_status = 'needs_review'),
    (
      SELECT coalesce(jsonb_agg(provision ORDER BY provision), '[]'::jsonb)
      FROM (
        SELECT DISTINCT link ->> 'provision_reference' AS provision
        FROM visible, jsonb_array_elements(visible.links) link
        WHERE link ->> 'provision_reference' IS NOT NULL
      ) distinct_provisions
    ),
    CASE WHEN (SELECT count(*) FROM numbered) > v_limit THEN
      (
        SELECT jsonb_build_object('at', kept.sort_at, 'id', kept.id)
        FROM kept
        WHERE kept.position = v_limit
      )
    END,
    v_cap;
END $$;

ALTER FUNCTION public.law_knowledge_list(uuid, uuid, integer, text, text, text, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, text, text, text, jsonb) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, text, text, text, jsonb) IS
  'Sichtbares Bürowissen zu einem zentralen Rechtsakt, serverseitig gefiltert, mit Keyset-Cursor auf dem neuesten Frage-/Antwortstand; limit_cap nennt die harte Seitengrenze.';

CREATE OR REPLACE FUNCTION public.law_chronology(
  p_tenant uuid,
  p_law uuid,
  p_kind text DEFAULT 'all',
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_provision text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_cursor jsonb DEFAULT NULL
) RETURNS TABLE (
  items jsonb,
  total_count bigint,
  next_cursor jsonb,
  limit_cap integer
)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_kind text := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), 'all');
  v_provision text := nullif(btrim(coalesce(p_provision, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_cap integer := 50;
  v_cursor_at timestamptz;
  v_cursor_kind text;
  v_cursor_id text;
  v_act public.legal_acts;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für die Gesetzeschronik.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_act FROM public.legal_acts WHERE id = p_law;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF v_kind NOT IN ('all', 'proceeding', 'knowledge', 'event') THEN
    RAISE EXCEPTION 'Unbekannte Informationsart.' USING ERRCODE = '22023';
  END IF;
  IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN
    RAISE EXCEPTION 'Ungültiger Zeitraum.' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Ungültiger Paragraphenbezug.' USING ERRCODE = '22023';
  END IF;
  IF p_cursor IS NOT NULL THEN
    IF jsonb_typeof(p_cursor) <> 'object'
       OR coalesce(jsonb_typeof(p_cursor -> 'at'), '') <> 'string'
       OR coalesce(p_cursor ->> 'at', '') !~ '^(-infinity|[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2})'
       OR coalesce(p_cursor ->> 'kind', '') NOT IN ('proceeding', 'knowledge', 'event')
       OR length(coalesce(p_cursor ->> 'id', '')) = 0
       OR length(coalesce(p_cursor ->> 'id', '')) > 100
    THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger.' USING ERRCODE = '22023';
    END IF;
    v_cursor_at := (p_cursor ->> 'at')::timestamptz;
    v_cursor_kind := p_cursor ->> 'kind';
    v_cursor_id := p_cursor ->> 'id';
  END IF;

  RETURN QUERY
  WITH proceeding AS (
    SELECT
      'proceeding'::text AS kind,
      lp.id::text AS id,
      p.datum::timestamptz AS event_at,
      p.datum AS event_date,
      NULL::timestamptz AS knowledge_as_of,
      NULL::date AS legal_as_of,
      lp.created_at AS recorded_at,
      lp.legislature,
      lp.relation_type,
      lp.provision_reference,
      lp.note,
      p.titel AS title,
      p.drucksache,
      p.vorgangs_id,
      p.vorgangstyp,
      CASE
        WHEN p.pdf_url ~* '^https://www\.landtag-bw\.de/' THEN p.pdf_url
        WHEN p.dokument_url ~* '^https://www\.landtag-bw\.de/' THEN p.dokument_url
        ELSE NULL
      END AS source_url,
      NULL::uuid AS question_id,
      NULL::text AS event_type,
      NULL::text AS answer_short
    FROM public.law_proceedings lp
    JOIN public.parlis_proceedings p
      ON p.legislature = lp.legislature
     AND p.vorgangs_id = lp.vorgangs_id
    WHERE lp.tenant_id = p_tenant
      AND lp.legal_act_id = p_law
  ),
  links AS (
    SELECT
      kl.id AS link_id,
      q.id AS question_id,
      q.title,
      q.answer_short,
      q.answered_at,
      q.answer_updated_at,
      q.created_at AS question_created_at,
      kl.provision_reference,
      kl.legal_as_of,
      kl.created_at AS link_created_at,
      count(*) OVER (PARTITION BY q.id) AS link_count
    FROM public.knowledge_law_links kl
    JOIN public.knowledge_questions q
      ON q.id = kl.question_id
     AND q.tenant_id = kl.tenant_id
    WHERE kl.tenant_id = p_tenant
      AND kl.legal_act_id = p_law
  ),
  knowledge AS (
    SELECT
      'knowledge'::text AS kind,
      links.link_id::text AS id,
      links.answered_at AS event_at,
      (links.answered_at AT TIME ZONE 'Europe/Berlin')::date AS event_date,
      coalesce(links.answer_updated_at, links.answered_at) AS knowledge_as_of,
      links.legal_as_of,
      links.question_created_at AS recorded_at,
      NULL::smallint AS legislature,
      NULL::text AS relation_type,
      links.provision_reference,
      NULL::text AS note,
      links.title,
      NULL::text AS drucksache,
      NULL::text AS vorgangs_id,
      NULL::text AS vorgangstyp,
      NULL::text AS source_url,
      links.question_id,
      NULL::text AS event_type,
      links.answer_short
    FROM links
  ),
  events AS (
    SELECT DISTINCT ON (e.id)
      'event'::text AS kind,
      e.id::text AS id,
      e.created_at AS event_at,
      (e.created_at AT TIME ZONE 'Europe/Berlin')::date AS event_date,
      coalesce(
        (e.snapshot ->> 'answer_updated_at')::timestamptz,
        (e.snapshot ->> 'answered_at')::timestamptz
      ) AS knowledge_as_of,
      CASE
        WHEN (
          SELECT count(*)
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(e.snapshot -> 'law_links') = 'array'
              THEN e.snapshot -> 'law_links' ELSE '[]'::jsonb END
          ) AS entry
          WHERE entry ->> 'legal_act_id' = p_law::text
        ) = 1 THEN (
          SELECT (entry ->> 'legal_as_of')::date
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(e.snapshot -> 'law_links') = 'array'
              THEN e.snapshot -> 'law_links' ELSE '[]'::jsonb END
          ) AS entry
          WHERE entry ->> 'legal_act_id' = p_law::text
          LIMIT 1
        )
        WHEN NOT EXISTS (
          SELECT 1
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(e.snapshot -> 'law_links') = 'array'
              THEN e.snapshot -> 'law_links' ELSE '[]'::jsonb END
          ) AS entry
          WHERE entry ->> 'legal_act_id' = p_law::text
        ) AND links.link_count = 1 THEN links.legal_as_of
      END AS legal_as_of,
      e.created_at AS recorded_at,
      NULL::smallint AS legislature,
      NULL::text AS relation_type,
      CASE
        WHEN (
          SELECT count(*)
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(e.snapshot -> 'law_links') = 'array'
              THEN e.snapshot -> 'law_links' ELSE '[]'::jsonb END
          ) AS entry
          WHERE entry ->> 'legal_act_id' = p_law::text
        ) = 1 THEN (
          SELECT entry ->> 'provision_reference'
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(e.snapshot -> 'law_links') = 'array'
              THEN e.snapshot -> 'law_links' ELSE '[]'::jsonb END
          ) AS entry
          WHERE entry ->> 'legal_act_id' = p_law::text
          LIMIT 1
        )
        WHEN NOT EXISTS (
          SELECT 1
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(e.snapshot -> 'law_links') = 'array'
              THEN e.snapshot -> 'law_links' ELSE '[]'::jsonb END
          ) AS entry
          WHERE entry ->> 'legal_act_id' = p_law::text
        ) AND links.link_count = 1 THEN links.provision_reference
      END AS provision_reference,
      NULL::text AS note,
      coalesce(e.snapshot ->> 'title', links.title) AS title,
      NULL::text AS drucksache,
      NULL::text AS vorgangs_id,
      NULL::text AS vorgangstyp,
      NULL::text AS source_url,
      links.question_id,
      e.event_type,
      coalesce(e.snapshot ->> 'answer_short', links.answer_short) AS answer_short
    FROM public.knowledge_question_events e
    JOIN links
      ON links.question_id = e.question_id
    WHERE e.tenant_id = p_tenant
      AND (
        e.event_type IN ('verified', 'review_requested')
        OR (
          e.event_type = 'law_link_updated'
          AND coalesce(e.snapshot -> 'law_links', '[]'::jsonb)
            @> jsonb_build_array(jsonb_build_object('legal_act_id', p_law))
        )
      )
    ORDER BY e.id, links.link_id
  ),
  merged AS (
    SELECT * FROM proceeding
    UNION ALL
    SELECT * FROM knowledge
    UNION ALL
    SELECT * FROM events
  ),
  filtered AS (
    SELECT
      merged.*,
      -- Fehlende Zeitpunkte sortieren wie bisher zuletzt; -infinity macht
      -- dieselbe Reihenfolge über einen Cursor vergleichbar.
      coalesce(merged.event_at, '-infinity'::timestamptz) AS sort_at
    FROM merged
    WHERE (v_kind = 'all' OR merged.kind = v_kind)
      AND (p_from IS NULL OR merged.event_date >= p_from)
      AND (p_to IS NULL OR merged.event_date <= p_to)
      AND (
        v_provision IS NULL
        OR position(
          lower(v_provision) IN lower(coalesce(merged.provision_reference, ''))
        ) > 0
      )
  ),
  paged AS (
    -- Keyset auf (Ereigniszeit DESC, Art, ID). Ein Ereignis erscheint nie
    -- doppelt, auch wenn während des Blätterns ein neues Ereignis hinzukommt.
    SELECT filtered.*
    FROM filtered
    WHERE p_cursor IS NULL
       OR filtered.sort_at < v_cursor_at
       OR (
         filtered.sort_at = v_cursor_at
         AND (
           filtered.kind > v_cursor_kind
           OR (filtered.kind = v_cursor_kind AND filtered.id > v_cursor_id)
         )
       )
  ),
  numbered AS (
    SELECT
      paged.*,
      row_number() OVER (ORDER BY paged.sort_at DESC, paged.kind, paged.id) AS position
    FROM paged
  ),
  kept AS (
    SELECT * FROM numbered WHERE position <= v_limit
  )
  SELECT
    coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'kind', kept.kind,
            'id', kept.id,
            'event_at', kept.event_at,
            'event_date', kept.event_date,
            'knowledge_as_of', kept.knowledge_as_of,
            'legal_as_of', kept.legal_as_of,
            'recorded_at', kept.recorded_at,
            'legislature', kept.legislature,
            'relation_type', kept.relation_type,
            'provision_reference', kept.provision_reference,
            'note', kept.note,
            'title', kept.title,
            'drucksache', kept.drucksache,
            'vorgangs_id', kept.vorgangs_id,
            'vorgangstyp', kept.vorgangstyp,
            'source_url', kept.source_url,
            'question_id', kept.question_id,
            'event_type', kept.event_type,
            'answer_short', kept.answer_short
          )
          ORDER BY kept.position
        )
        FROM kept
      ),
      '[]'::jsonb
    ),
    (SELECT count(*) FROM filtered),
    CASE WHEN (SELECT count(*) FROM numbered) > v_limit THEN
      (
        SELECT jsonb_build_object(
          'at', kept.sort_at,
          'kind', kept.kind,
          'id', kept.id
        )
        FROM kept
        WHERE kept.position = v_limit
      )
    END,
    v_cap;
END $$;

ALTER FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, jsonb) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, jsonb) IS
  'Chronik eines zentralen Rechtsakts aus mandantenbezogenen PARLIS-Zuordnungen und Wissensereignissen über einen Keyset-Cursor auf Ereigniszeit, Art und ID; limit_cap nennt die harte Seitengrenze.';

CREATE OR REPLACE FUNCTION public.law_proceeding_list(
  p_tenant uuid,
  p_law uuid,
  p_legislature smallint DEFAULT NULL,
  p_relation_type text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_cursor jsonb DEFAULT NULL
) RETURNS TABLE(
  items jsonb,
  total_count bigint,
  visible_count bigint,
  legislature_counts jsonb,
  relation_counts jsonb,
  next_cursor jsonb,
  limit_cap integer
)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_cap integer := 50;
  v_relation text := nullif(btrim(coalesce(p_relation_type, '')), '');
  v_cursor_datum date;
  v_cursor_legislature smallint;
  v_cursor_vorgangs text;
  v_cursor_id uuid;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  -- Nicht vorhandene Gesetze liefern denselben Fehler wie fremde Einträge.
  IF NOT EXISTS (
    SELECT 1 FROM public.legal_acts a WHERE a.id = p_law
  ) THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF p_legislature IS NOT NULL AND (p_legislature <= 0 OR p_legislature > 999) THEN
    RAISE EXCEPTION 'Ungültige Wahlperiode.' USING ERRCODE = '22023';
  END IF;
  IF v_relation IS NOT NULL AND v_relation NOT IN (
    'gesetzentwurf',
    'aenderungsantrag',
    'parlamentarische_anfrage',
    'antrag',
    'stellungnahme',
    'umsetzung_evaluation',
    'sonstiger_bezug'
  ) THEN
    RAISE EXCEPTION 'Unbekannter Beziehungstyp.' USING ERRCODE = '22023';
  END IF;
  IF p_cursor IS NOT NULL THEN
    IF jsonb_typeof(p_cursor) <> 'object'
       OR coalesce(jsonb_typeof(p_cursor -> 'datum'), '') <> 'string'
       OR coalesce(p_cursor ->> 'datum', '') !~ '^(-infinity|[0-9]{4}-[0-9]{2}-[0-9]{2})'
       OR coalesce(jsonb_typeof(p_cursor -> 'legislature'), '') <> 'number'
       OR coalesce(p_cursor ->> 'legislature', '') !~ '^[1-9][0-9]{0,2}$'
       OR coalesce(p_cursor ->> 'vorgangs_id', '') = ''
       OR length(coalesce(p_cursor ->> 'vorgangs_id', '')) > 100
       OR coalesce(p_cursor ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger.' USING ERRCODE = '22023';
    END IF;
    v_cursor_datum := (p_cursor ->> 'datum')::date;
    v_cursor_legislature := (p_cursor ->> 'legislature')::smallint;
    v_cursor_vorgangs := p_cursor ->> 'vorgangs_id';
    v_cursor_id := (p_cursor ->> 'id')::uuid;
  END IF;

  RETURN QUERY
  WITH visible AS (
    SELECT
      lp.id,
      lp.tenant_id,
      lp.legal_act_id,
      lp.legislature,
      lp.vorgangs_id,
      lp.relation_type,
      lp.provision_reference,
      lp.note,
      lp.created_by,
      lp.updated_by,
      lp.created_at,
      lp.updated_at,
      lp.revision,
      p.titel,
      p.drucksache,
      p.vorgangstyp,
      p.datum,
      p.urheber,
      p.ressort,
      p.deskriptoren,
      p.pdf_url,
      p.dokument_url
    FROM public.law_proceedings lp
    JOIN public.parlis_proceedings p
      ON p.legislature = lp.legislature
     AND p.vorgangs_id = lp.vorgangs_id
    WHERE lp.tenant_id = p_tenant
      AND lp.legal_act_id = p_law
  ), filtered AS (
    SELECT
      visible.*,
      -- Fehlende Vorgangsdaten sortieren wie bisher zuletzt; -infinity macht
      -- dieselbe Reihenfolge über einen Cursor vergleichbar.
      coalesce(visible.datum, '-infinity'::date) AS sort_datum
    FROM visible
    WHERE (p_legislature IS NULL OR visible.legislature = p_legislature)
      AND (v_relation IS NULL OR visible.relation_type = v_relation)
  ), paged AS (
    -- Keyset auf (Vorgangsdatum DESC, Wahlperiode DESC, Vorgangs-ID, ID).
    SELECT filtered.*
    FROM filtered
    WHERE p_cursor IS NULL
       OR filtered.sort_datum < v_cursor_datum
       OR (
         filtered.sort_datum = v_cursor_datum
         AND (
           filtered.legislature < v_cursor_legislature
           OR (
             filtered.legislature = v_cursor_legislature
             AND (
               filtered.vorgangs_id > v_cursor_vorgangs
               OR (
                 filtered.vorgangs_id = v_cursor_vorgangs
                 AND filtered.id > v_cursor_id
               )
             )
           )
         )
       )
  ), numbered AS (
    SELECT
      paged.*,
      row_number() OVER (
        ORDER BY paged.sort_datum DESC, paged.legislature DESC, paged.vorgangs_id, paged.id
      ) AS position
    FROM paged
  ), kept AS (
    SELECT * FROM numbered WHERE position <= v_limit
  )
  SELECT
    coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', kept.id,
            'tenant_id', kept.tenant_id,
            'legal_act_id', kept.legal_act_id,
            'legislature', kept.legislature,
            'vorgangs_id', kept.vorgangs_id,
            'relation_type', kept.relation_type,
            'provision_reference', kept.provision_reference,
            'note', kept.note,
            'created_by', kept.created_by,
            'updated_by', kept.updated_by,
            'created_at', kept.created_at,
            'updated_at', kept.updated_at,
            'revision', kept.revision,
            'proceeding', jsonb_build_object(
              'vorgangs_id', kept.vorgangs_id,
              'legislature', kept.legislature,
              'drucksache', kept.drucksache,
              'titel', kept.titel,
              'vorgangstyp', kept.vorgangstyp,
              'datum', kept.datum,
              'urheber', kept.urheber,
              'ressort', kept.ressort,
              'deskriptoren', kept.deskriptoren,
              'url', CASE
                WHEN kept.pdf_url ~* '^https://www\.landtag-bw\.de/' THEN kept.pdf_url
                WHEN kept.dokument_url ~* '^https://www\.landtag-bw\.de/' THEN kept.dokument_url
              END,
              'deputies', coalesce((
                SELECT jsonb_agg(DISTINCT jsonb_build_array(d.profile_key, d.deputy_name))
                FROM public.parlis_deputy_profiles d
                WHERE d.legislature = kept.legislature
                  AND d.vorgangs_id = kept.vorgangs_id
                  AND d.profile_key IS NOT NULL
                  AND d.deputy_name IS NOT NULL
              ), '[]'::jsonb)
            )
          )
          ORDER BY kept.position
        )
        FROM kept
      ),
      '[]'::jsonb
    ),
    (SELECT count(*) FROM filtered),
    (SELECT count(*) FROM visible),
    (
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object('legislature', grouped.legislature, 'count', grouped.amount)
          ORDER BY grouped.legislature DESC
        ),
        '[]'::jsonb
      )
      FROM (
        SELECT visible.legislature, count(*) AS amount
        FROM visible
        GROUP BY visible.legislature
      ) grouped
    ),
    (
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object('relation_type', grouped.relation_type, 'count', grouped.amount)
          ORDER BY grouped.relation_type
        ),
        '[]'::jsonb
      )
      FROM (
        SELECT visible.relation_type, count(*) AS amount
        FROM visible
        GROUP BY visible.relation_type
      ) grouped
    ),
    CASE WHEN (SELECT count(*) FROM numbered) > v_limit THEN
      (
        SELECT jsonb_build_object(
          'datum', kept.sort_datum,
          'legislature', kept.legislature,
          'vorgangs_id', kept.vorgangs_id,
          'id', kept.id
        )
        FROM kept
        WHERE kept.position = v_limit
      )
    END,
    v_cap;
END $$;

ALTER FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, jsonb) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, jsonb) IS
  'Vorgangszuordnungen eines Gesetzes mit Wahlperioden- und Beziehungsfiltern über einen Keyset-Cursor auf Vorgangsdatum, Wahlperiode, Vorgangs-ID und ID; limit_cap nennt die harte Seitengrenze.';

-- ---------------------------------------------------------------------------
-- Kompatibilität für bereits ausgelieferte Selbsttestfunktionen.
--
-- Die folgenden Alt-Signaturen stammen aus früheren Migrationen. Die dort
-- gespeicherten Selbsttestfunktionen rufen sie weiterhin auf, und ein Austausch
-- ihrer Körper wäre eine zweite, fehleranfällige Kopie derselben Prüfungen.
-- Die Alt-Signaturen liefern deshalb ausschließlich die erste Seite über den
-- neuen Cursor und lehnen jede Offset-Pagination mit SQLSTATE 22023 ab: Ein
-- Offset ungleich 0 kann eine veränderliche Liste nicht stabil adressieren.
-- Neue Aufrufer verwenden ausschließlich `p_cursor`.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.law_catalog_list(
  p_tenant uuid,
  p_query text,
  p_pinned boolean,
  p_limit integer,
  p_offset integer
) RETURNS TABLE(items jsonb, total_count bigint, next_cursor jsonb, limit_cap integer)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
BEGIN
  IF p_offset IS NOT NULL AND p_offset <> 0 THEN
    RAISE EXCEPTION 'Offset-Pagination ist für veränderliche Gesetzeslisten entfernt; nutze p_cursor.' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT * FROM public.law_catalog_list(p_tenant, p_query, p_pinned, p_limit, false, NULL::jsonb);
END $$;

ALTER FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer) IS
  'Nur für ausgelieferte Selbsttests: liefert die erste Seite ohne Offset-Pagination; ein Offset ungleich 0 wird abgelehnt (22023).';

CREATE OR REPLACE FUNCTION public.law_catalog_list(
  p_tenant uuid,
  p_query text,
  p_pinned boolean,
  p_limit integer,
  p_offset integer,
  p_watched boolean
) RETURNS TABLE(items jsonb, total_count bigint, next_cursor jsonb, limit_cap integer)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
BEGIN
  IF p_offset IS NOT NULL AND p_offset <> 0 THEN
    RAISE EXCEPTION 'Offset-Pagination ist für veränderliche Gesetzeslisten entfernt; nutze p_cursor.' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT * FROM public.law_catalog_list(p_tenant, p_query, p_pinned, p_limit, coalesce(p_watched, false), NULL::jsonb);
END $$;

ALTER FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer, boolean) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer, boolean) IS
  'Nur für ausgelieferte Selbsttests: liefert die erste Seite ohne Offset-Pagination; ein Offset ungleich 0 wird abgelehnt (22023).';

CREATE OR REPLACE FUNCTION public.law_knowledge_list(
  p_tenant uuid,
  p_law uuid,
  p_limit integer,
  p_offset integer
) RETURNS TABLE(
  items jsonb, total_count bigint, visible_count bigint, open_count bigint,
  verified_count bigint, needs_review_count bigint, provisions jsonb,
  next_cursor jsonb, limit_cap integer
)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF p_offset IS NOT NULL AND p_offset <> 0 THEN
    RAISE EXCEPTION 'Offset-Pagination ist für veränderliche Gesetzeslisten entfernt; nutze p_cursor.' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT * FROM public.law_knowledge_list(p_tenant, p_law, p_limit, 'all', NULL::text, '', NULL::jsonb);
END $$;

ALTER FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer) IS
  'Nur für ausgelieferte Selbsttests: liefert die erste Seite ohne Offset-Pagination; ein Offset ungleich 0 wird abgelehnt (22023).';

CREATE OR REPLACE FUNCTION public.law_knowledge_list(
  p_tenant uuid,
  p_law uuid,
  p_limit integer,
  p_offset integer,
  p_provision_mode text,
  p_provision text,
  p_status text
) RETURNS TABLE(
  items jsonb, total_count bigint, visible_count bigint, open_count bigint,
  verified_count bigint, needs_review_count bigint, provisions jsonb,
  next_cursor jsonb, limit_cap integer
)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF p_offset IS NOT NULL AND p_offset <> 0 THEN
    RAISE EXCEPTION 'Offset-Pagination ist für veränderliche Gesetzeslisten entfernt; nutze p_cursor.' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT * FROM public.law_knowledge_list(
    p_tenant, p_law, p_limit, p_provision_mode, p_provision, p_status, NULL::jsonb
  );
END $$;

ALTER FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text) IS
  'Nur für ausgelieferte Selbsttests: liefert die erste Seite ohne Offset-Pagination; ein Offset ungleich 0 wird abgelehnt (22023).';

CREATE OR REPLACE FUNCTION public.law_chronology(
  p_tenant uuid,
  p_law uuid,
  p_kind text,
  p_from date,
  p_to date,
  p_provision text,
  p_limit integer,
  p_offset integer
) RETURNS TABLE(items jsonb, total_count bigint, next_cursor jsonb, limit_cap integer)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF p_offset IS NOT NULL AND p_offset <> 0 THEN
    RAISE EXCEPTION 'Offset-Pagination ist für veränderliche Gesetzeslisten entfernt; nutze p_cursor.' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT * FROM public.law_chronology(
    p_tenant, p_law, p_kind, p_from, p_to, p_provision, p_limit, NULL::jsonb
  );
END $$;

ALTER FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer) IS
  'Nur für ausgelieferte Selbsttests: liefert die erste Seite ohne Offset-Pagination; ein Offset ungleich 0 wird abgelehnt (22023).';

CREATE OR REPLACE FUNCTION public.law_proceeding_list(
  p_tenant uuid,
  p_law uuid,
  p_legislature smallint,
  p_relation_type text,
  p_limit integer,
  p_offset integer
) RETURNS TABLE(
  items jsonb, total_count bigint, visible_count bigint,
  legislature_counts jsonb, relation_counts jsonb,
  next_cursor jsonb, limit_cap integer
)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF p_offset IS NOT NULL AND p_offset <> 0 THEN
    RAISE EXCEPTION 'Offset-Pagination ist für veränderliche Gesetzeslisten entfernt; nutze p_cursor.' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT * FROM public.law_proceeding_list(
    p_tenant, p_law, p_legislature, p_relation_type, p_limit, NULL::jsonb
  );
END $$;

ALTER FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, integer) IS
  'Nur für ausgelieferte Selbsttests: liefert die erste Seite ohne Offset-Pagination; ein Offset ungleich 0 wird abgelehnt (22023).';
