-- Fehlertolerante bestandsweite Suche und typotolerante Katalogsuche.
--
-- Die exakte Wortsuche bleibt unverändert: Suchvektor, Ranking und Cursor
-- folgen weiterhin `20261204002200_legal_fulltext_search_cursor.sql`. Neu ist
-- nur der Rückfall, wenn die exakte Suche keinen einzigen Treffer liefert:
-- dann werden Suchwörter mit mindestens vier Zeichen über einen kurzen
-- Tsvector-Präfix (GIN) vorgeschwommen und mit `word_similarity` (pg_trgm,
-- GIN auf dem gefalteten Klartext) geprüft. Dadurch treffen Tippfehler am
-- Wortende und in der Wortmitte, ohne die schnelle exakte Suche zu belasten.
--
-- Zusätzlich erweitern redaktionelle Synonyme und gebräuchliche
-- Gesetzesabkürzungen die Anfrage („Kita“ findet „Kindertageseinrichtung“).
-- Der Cursor bleibt an den eingegebenen Begriff gebunden und merkt sich, ob
-- die Seite exakt oder fehlertolerant gebildet wurde; ein Wechsel zwischen
-- beiden Modi wird abgewiesen, statt Ranks zu vermischen.

DROP FUNCTION IF EXISTS public.legal_fulltext_search(text, integer, text);

CREATE OR REPLACE FUNCTION public.legal_fulltext_search(
  p_query text,
  p_limit integer DEFAULT 20,
  p_cursor text DEFAULT NULL
) RETURNS TABLE(items jsonb, total_count bigint, next_cursor text, fuzzy boolean)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_effective_query text;
  v_synonyms text;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_expression text;
  v_loose_expression text;
  v_tsquery tsquery;
  v_loose_query tsquery;
  v_words text[];
  v_exact_found boolean;
  v_fuzzy boolean := false;
  v_cursor jsonb;
  v_cursor_rank double precision;
  v_cursor_act_id uuid;
  v_cursor_sort_order integer;
  v_cursor_provision_id uuid;
  v_cursor_fuzzy boolean;
  v_items jsonb;
  v_total_count bigint;
  v_next_cursor text;
BEGIN
  IF v_query = '' THEN
    RETURN QUERY SELECT '[]'::jsonb, 0::bigint, NULL::text, false;
    RETURN;
  END IF;
  IF length(v_query) > 200 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Volltextsuche darf höchstens 200 Zeichen lang sein und keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;

  -- Synonyme und alternative Abkürzungen erweitern nur die Anfrage; in der
  -- Antwort und im Cursor bleibt der eingegebene Begriff maßgeblich.
  SELECT coalesce(string_agg(s.canonical, ' '), '')
    INTO v_synonyms
  FROM public.legal_search_synonyms s
  WHERE public.legal_search_fold(v_query) LIKE '%' || public.legal_search_fold(s.term) || '%';
  v_effective_query := btrim(v_query || ' ' || v_synonyms);

  -- Prefix-Suche, damit ein Wortanfang auch Komposita trifft
  -- (Schul -> Schulgesetz). Reine Stoppwortanfragen fallen auf
  -- websearch_to_tsquery zurück und ergeben danach kein Ergebnis.
  SELECT string_agg(quote_literal(word) || ':*', ' & ')
    INTO v_expression
  FROM unnest(tsvector_to_array(to_tsvector('german', v_effective_query))) AS word;

  v_tsquery := CASE
    WHEN v_expression IS NOT NULL THEN to_tsquery('german', v_expression)
    ELSE websearch_to_tsquery('german', v_effective_query)
  END;

  IF v_tsquery IS NULL OR v_tsquery::text = '' THEN
    RETURN QUERY SELECT '[]'::jsonb, 0::bigint, NULL::text, false;
    RETURN;
  END IF;

  -- Tippfehler-Kandidaten: Wörter ab vier Zeichen, begrenzt auf sechs.
  SELECT coalesce(array_agg(word), '{}')
    INTO v_words
  FROM (
    SELECT DISTINCT word
    FROM unnest(regexp_split_to_array(public.legal_search_fold(v_query), '\s+')) AS word
    WHERE length(word) >= 4
    ORDER BY word
    LIMIT 6
  ) words;

  -- Vorwärmender Präfix für den GIN-Suchvektor; die eigentliche Prüfung
  -- übernimmt die Trigramm-Ähnlichkeit je Wort.
  IF cardinality(v_words) > 0 THEN
    SELECT string_agg(quote_literal(left(word, 3)) || ':*', ' & ')
      INTO v_loose_expression
    FROM unnest(v_words) AS word;
    BEGIN
      v_loose_query := to_tsquery('german', v_loose_expression);
    EXCEPTION WHEN others THEN
      v_loose_query := NULL;
    END;
  END IF;

  -- Gibt es im Suchraum (eine Fassung je Rechtsakt) mindestens einen exakten
  -- Treffer, bleibt es bei der exakten Suche.
  SELECT EXISTS (
    WITH current_versions AS (
      SELECT DISTINCT ON (v.act_id) v.id
      FROM public.legal_act_versions v
      JOIN public.legal_acts a
        ON a.id = v.act_id
       AND a.archived_at IS NULL
      WHERE v.is_published
      ORDER BY
        v.act_id,
        (v.valid_from <= current_date
          AND (v.valid_to IS NULL OR v.valid_to > current_date)) DESC,
        v.valid_from DESC,
        v.id
    )
    SELECT 1
    FROM current_versions cv
    JOIN public.legal_provision_versions pv ON pv.act_version_id = cv.id
    WHERE pv.search_vector @@ v_tsquery
  ) INTO v_exact_found;

  v_fuzzy := NOT coalesce(v_exact_found, false)
    AND v_loose_query IS NOT NULL
    AND cardinality(v_words) > 0;

  IF nullif(btrim(coalesce(p_cursor, '')), '') IS NOT NULL THEN
    BEGIN
      v_cursor := convert_from(decode(btrim(p_cursor), 'base64'), 'UTF8')::jsonb;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Ungültiger Volltextsuche-Cursor.' USING ERRCODE = '22023';
    END;

    -- Der Cursor gehört genau zu dieser Suche. Ein Cursor aus einer anderen
    -- Anfrage würde sonst scheinbar gültige, aber falsche Folgeseiten liefern.
    IF coalesce(v_cursor->>'v', '') <> '1'
       OR coalesce(v_cursor->>'q', '') <> v_query THEN
      RAISE EXCEPTION 'Der Volltextsuche-Cursor gehört nicht zu dieser Abfrage.'
        USING ERRCODE = '22023';
    END IF;

    BEGIN
      v_cursor_rank := (v_cursor->>'rank')::double precision;
      v_cursor_act_id := (v_cursor->>'act_id')::uuid;
      v_cursor_sort_order := (v_cursor->>'sort_order')::integer;
      v_cursor_provision_id := (v_cursor->>'provision_id')::uuid;
      v_cursor_fuzzy := coalesce((v_cursor->>'fuzzy')::boolean, false);
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Ungültiger Volltextsuche-Cursor.' USING ERRCODE = '22023';
    END;

    IF v_cursor_rank IS NULL
       OR v_cursor_act_id IS NULL
       OR v_cursor_sort_order IS NULL
       OR v_cursor_provision_id IS NULL
       OR v_cursor_rank < 0
       OR v_cursor_rank > 1
       OR v_cursor_rank::text IN ('NaN', 'Infinity', '-Infinity') THEN
      RAISE EXCEPTION 'Ungültiger Volltextsuche-Cursor.' USING ERRCODE = '22023';
    END IF;

    -- Zwischen exakter und fehlertoleranter Suche sind Ranks nicht
    -- vergleichbar; eine Folgeseite muss im selben Modus bleiben.
    IF v_cursor_fuzzy <> v_fuzzy THEN
      RAISE EXCEPTION 'Der Volltextsuche-Cursor gehört nicht zu dieser Abfrage.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  WITH current_versions AS (
    SELECT DISTINCT ON (v.act_id)
      v.id,
      v.act_id,
      v.version_label,
      v.valid_from,
      v.valid_to
    FROM public.legal_act_versions v
    JOIN public.legal_acts a
      ON a.id = v.act_id
     AND a.archived_at IS NULL
    WHERE v.is_published
    ORDER BY
      v.act_id,
      (v.valid_from <= current_date
        AND (v.valid_to IS NULL OR v.valid_to > current_date)) DESC,
      v.valid_from DESC,
      v.id
  ), matches AS (
    SELECT
      pv.provision_id,
      pv.label,
      pv.heading,
      pv.text_content,
      pv.text_format,
      pv.sort_order,
      p.canonical_key,
      p.provision_type,
      cv.id AS version_id,
      cv.version_label,
      cv.valid_from,
      cv.valid_to,
      cv.act_id,
      CASE
        WHEN pv.search_vector @@ v_tsquery
          THEN ts_rank_cd(pv.search_vector, v_tsquery, 32)::double precision
        ELSE (
          SELECT max(extensions.word_similarity(word, pv.search_text))
          FROM unnest(v_words) AS word
        )::double precision
      END AS rank
    FROM current_versions cv
    JOIN public.legal_provision_versions pv
      ON pv.act_version_id = cv.id
    JOIN public.legal_provisions p
      ON p.id = pv.provision_id
     AND p.act_id = pv.act_id
    WHERE pv.search_vector @@ v_tsquery
       OR (
         v_fuzzy
         AND pv.search_vector @@ v_loose_query
         AND (SELECT bool_and(word <% pv.search_text) FROM unnest(v_words) AS word)
       )
  ), eligible AS (
    SELECT *
    FROM matches
    WHERE v_cursor_provision_id IS NULL
       OR rank < v_cursor_rank
       OR (rank = v_cursor_rank AND act_id > v_cursor_act_id)
       OR (rank = v_cursor_rank AND act_id = v_cursor_act_id
           AND sort_order > v_cursor_sort_order)
       OR (rank = v_cursor_rank AND act_id = v_cursor_act_id
           AND sort_order = v_cursor_sort_order
           AND provision_id > v_cursor_provision_id)
  ), page AS (
    SELECT *
    FROM eligible
    ORDER BY rank DESC, act_id, sort_order, provision_id
    LIMIT v_limit + 1
  ), chosen AS (
    SELECT *
    FROM page
    ORDER BY rank DESC, act_id, sort_order, provision_id
    LIMIT v_limit
  )
  SELECT
    coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'act_id', a.id,
          'act_title', a.title,
          'act_short_title', a.short_title,
          'act_abbreviation', a.official_abbreviation,
          'jurisdiction', a.jurisdiction,
          'version_id', chosen.version_id,
          'version_label', chosen.version_label,
          'valid_from', chosen.valid_from,
          'valid_to', chosen.valid_to,
          'provision_id', chosen.provision_id,
          'canonical_key', chosen.canonical_key,
          'provision_type', chosen.provision_type,
          'label', chosen.label,
          'heading', chosen.heading,
          'snippet', coalesce(
            nullif(ts_headline(
              'german',
              public.legal_search_plain_text(chosen.text_content, chosen.text_format),
              v_tsquery,
              'StartSel=[[[,StopSel=]]],MaxWords=30,MinWords=12,MaxFragments=1'
            ), ''),
            chosen.heading,
            chosen.label
          )
        )
        ORDER BY chosen.rank DESC, chosen.act_id, chosen.sort_order, chosen.provision_id
      )
      FROM chosen
      JOIN public.legal_acts a ON a.id = chosen.act_id
    ), '[]'::jsonb),
    (SELECT count(*) FROM matches),
    CASE
      WHEN (SELECT count(*) FROM page) > v_limit THEN (
        SELECT encode(
          convert_to(
            jsonb_build_object(
              'v', 1,
              'q', v_query,
              'fuzzy', v_fuzzy,
              'rank', last_chosen.rank,
              'act_id', last_chosen.act_id,
              'sort_order', last_chosen.sort_order,
              'provision_id', last_chosen.provision_id
            )::text,
            'UTF8'
          ),
          'base64'
        )
        FROM chosen AS last_chosen
        ORDER BY last_chosen.rank ASC, last_chosen.act_id DESC,
                 last_chosen.sort_order DESC, last_chosen.provision_id DESC
        LIMIT 1
      )
    END,
    v_fuzzy
  INTO v_items, v_total_count, v_next_cursor;

  RETURN QUERY SELECT v_items, v_total_count, v_next_cursor, v_fuzzy;
END $$;

ALTER FUNCTION public.legal_fulltext_search(text, integer, text) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.legal_fulltext_search(text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_fulltext_search(text, integer, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_fulltext_search(text, integer, text) IS
  'Durchsucht den Wortlaut der heute geltenden veröffentlichten Fassung je Rechtsakt, erweitert Synonyme und fällt bei null exakten Treffern auf fehlertolerante Wortähnlichkeit zurück; Treffer tragen Fassung, Normschlüssel und Cursor.';

-- Katalogsuche: Umlaute/Schreibvarianten und Tippfehler werden auch in
-- Titel, Kurzbezeichnung und Abkürzung erkannt, ohne die exakte
-- Teiltreffer-Suche zu verlieren.
CREATE OR REPLACE FUNCTION public.law_catalog_list(
  p_tenant uuid,
  p_query text DEFAULT '',
  p_pinned boolean DEFAULT false,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
) RETURNS TABLE(items jsonb, total_count bigint)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_fold text;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF length(v_query) > 100 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Suche darf höchstens 100 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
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
      ) AS pinned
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
  ), counted AS (
    SELECT
      visible.*,
      (
        SELECT count(DISTINCT q.id)
        FROM public.knowledge_law_links l
        JOIN public.knowledge_questions q
          ON q.id = l.question_id AND q.tenant_id = l.tenant_id
        WHERE l.tenant_id = p_tenant
          AND l.legal_act_id = visible.id
          AND l.superseded_at IS NULL
          AND q.archived_at IS NULL
      ) AS knowledge_count,
      (
        SELECT count(DISTINCT q.id)
        FROM public.knowledge_law_links l
        JOIN public.knowledge_questions q
          ON q.id = l.question_id AND q.tenant_id = l.tenant_id
        WHERE l.tenant_id = p_tenant
          AND l.legal_act_id = visible.id
          AND l.superseded_at IS NULL
          AND q.archived_at IS NULL
          AND q.answered_at IS NULL
      ) AS open_count
    FROM visible
  ), scoped AS (
    SELECT counted.*
    FROM counted
    WHERE NOT coalesce(p_pinned, false) OR counted.pinned
  ), page AS (
    SELECT scoped.*
    FROM scoped
    ORDER BY pinned DESC, lower(title), id
    LIMIT v_limit OFFSET v_offset
  )
  SELECT
    coalesce((
      SELECT jsonb_agg(to_jsonb(page) ORDER BY pinned DESC, lower(title), id)
      FROM page
    ), '[]'::jsonb),
    (SELECT count(*) FROM scoped);
END $$;

ALTER FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer) IS
  'Listet veröffentlichte zentrale Rechtsakte mit mandantenbezogenen Wissens- und Offen-Zählern; die Titelsuche erkennt Rechtschreibvarianten und Tippfehler.';
