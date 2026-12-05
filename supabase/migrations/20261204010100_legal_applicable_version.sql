-- Vereinheitlicht die Auswahl der geltenden beziehungsweise ersatzweise
-- verfügbaren Fassung in Reader, Normensuche und Volltextsuche.
--
-- Die Auswahl prüft jetzt Status und Gültigkeitsintervall, nicht nur Datum:
-- geltend ist ausschließlich 'in_force' im Intervall, ersatzweise die jüngste
-- veröffentlichte Fassung ohne Entwurf oder Zukunft. Die Client-Auswahl in
-- src/features/knowledge/laws/reader.ts spiegelt dieselben Regeln.

-- Geltende beziehungsweise ersatzweise verfügbare Fassung an einer Stelle.
--
-- Reader, Normensuche und Volltextsuche wählen dieselbe Fassung je Rechtsakt:
--   * geltend: is_published, status = 'in_force' und das Gültigkeitsintervall
--     enthält den Stichtag,
--   * ersatzweise: die jüngste veröffentlichte Fassung, die weder Entwurf noch
--     zukünftige Fassung ist (in_force, repealed oder unknown), sortiert nach
--     valid_from DESC und id.
-- Entwürfe und zukünftige Fassungen sind damit nie Such- oder Standardtext.

CREATE OR REPLACE FUNCTION public.legal_version_is_current(
  p_status text,
  p_valid_from date,
  p_valid_to date,
  p_as_of date DEFAULT current_date
) RETURNS boolean
LANGUAGE sql IMMUTABLE
AS $$
  SELECT p_status = 'in_force'
     AND p_valid_from <= p_as_of
     AND (p_valid_to IS NULL OR p_valid_to > p_as_of)
$$;

ALTER FUNCTION public.legal_version_is_current(text, date, date, date) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_version_is_current(text, date, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_version_is_current(text, date, date, date) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_version_is_current(text, date, date, date) IS
  'Geltend ist nur eine veröffentlichte Fassung im Status in_force, deren Gültigkeitsintervall den Stichtag enthält; Entwürfe, zukünftige, aufgehobene und unbekannte Fassungen sind nicht geltend.';

DROP FUNCTION IF EXISTS public.legal_version_is_selectable(boolean, text);

CREATE OR REPLACE FUNCTION public.legal_version_is_selectable(
  p_is_published boolean,
  p_status text,
  p_valid_from date,
  p_as_of date DEFAULT current_date
) RETURNS boolean
LANGUAGE sql IMMUTABLE
AS $$
  SELECT p_is_published
     AND p_status NOT IN ('draft', 'future')
     AND p_valid_from <= p_as_of
$$;

ALTER FUNCTION public.legal_version_is_selectable(boolean, text, date, date) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_version_is_selectable(boolean, text, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_version_is_selectable(boolean, text, date, date) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_version_is_selectable(boolean, text, date, date) IS
  'Wählbar sind nur veröffentlichte, bereits begonnene Fassungen, die weder Entwurf noch zukünftige Fassung sind; ersatzweise ist die jüngste davon verfügbar.';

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
      WHERE public.legal_version_is_selectable(
        v.is_published, v.status, v.valid_from, current_date
      )
      ORDER BY
        v.act_id,
        public.legal_version_is_current(
          v.status, v.valid_from, v.valid_to, current_date
        ) DESC,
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
      v.status,
      v.valid_from,
      v.valid_to
    FROM public.legal_act_versions v
    JOIN public.legal_acts a
      ON a.id = v.act_id
     AND a.archived_at IS NULL
    WHERE public.legal_version_is_selectable(
        v.is_published, v.status, v.valid_from, current_date
      )
    ORDER BY
      v.act_id,
      public.legal_version_is_current(
        v.status, v.valid_from, v.valid_to, current_date
      ) DESC,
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
      cv.status AS version_status,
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
          'version_status', chosen.version_status,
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

CREATE OR REPLACE FUNCTION public.legal_norm_lookup(
  p_query text,
  p_limit integer DEFAULT 10
) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 10), 1), 25);
  v_norm jsonb;
  v_kind text;
  v_number text;
  v_absatz text;
  v_act text;
  v_act_fold text;
  v_items jsonb;
BEGIN
  IF length(v_query) > 100 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Normensuche darf höchstens 100 Zeichen lang sein und keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;

  v_norm := public.legal_search_parse_norm(v_query);
  IF v_norm IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  v_kind := v_norm ->> 'kind';
  v_number := v_norm ->> 'number';
  v_absatz := v_norm ->> 'absatz';
  v_act := coalesce(v_norm ->> 'act', '');
  v_act_fold := public.legal_search_fold(v_act);

  WITH current_versions AS (
    SELECT DISTINCT ON (v.act_id)
      v.id,
      v.act_id,
      v.version_label,
      v.status,
      v.valid_from,
      v.valid_to
    FROM public.legal_act_versions v
    JOIN public.legal_acts a
      ON a.id = v.act_id
     AND a.archived_at IS NULL
    WHERE public.legal_version_is_selectable(
        v.is_published, v.status, v.valid_from, current_date
      )
    ORDER BY
      v.act_id,
      public.legal_version_is_current(
        v.status, v.valid_from, v.valid_to, current_date
      ) DESC,
      v.valid_from DESC,
      v.id
  ), act_matches AS (
    SELECT
      a.id AS act_id,
      a.title,
      a.short_title,
      a.official_abbreviation,
      a.jurisdiction,
      greatest(
        CASE WHEN v_act_fold = '' THEN 0.6::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' AND public.legal_search_fold(a.official_abbreviation) = v_act_fold THEN 1::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' AND public.legal_search_fold(a.short_title) = v_act_fold THEN 0.98::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' AND public.legal_search_fold(a.title) = v_act_fold THEN 0.96::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' AND public.legal_search_fold(a.official_abbreviation) LIKE v_act_fold || '%' THEN 0.92::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' AND public.legal_search_fold(a.short_title) LIKE v_act_fold || '%' THEN 0.9::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' AND public.legal_search_fold(a.title) LIKE '%' || v_act_fold || '%' THEN 0.82::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' THEN extensions.similarity(public.legal_search_fold(a.official_abbreviation), v_act_fold) ELSE 0::real END,
        CASE WHEN v_act_fold <> '' THEN extensions.similarity(public.legal_search_fold(a.short_title), v_act_fold) ELSE 0::real END,
        CASE WHEN v_act_fold <> '' THEN extensions.similarity(public.legal_search_fold(a.title), v_act_fold) ELSE 0::real END
      )::double precision AS act_score
    FROM public.legal_acts a
    WHERE a.archived_at IS NULL
      AND EXISTS (
        SELECT 1 FROM public.legal_act_versions v
        WHERE v.act_id = a.id
        AND public.legal_version_is_selectable(
        v.is_published, v.status, v.valid_from, current_date
      )
      )
  ), resolved_acts AS (
    SELECT *
    FROM act_matches
    WHERE v_act_fold = '' OR act_score >= 0.45
  ), hits AS (
    SELECT
      pv.provision_id,
      pv.label,
      pv.heading,
      p.provision_type,
      pv.paragraphs,
      p.canonical_key,
      pv.sort_order,
      cv.id AS version_id,
      cv.version_label,
      cv.valid_from,
      cv.valid_to,
      cv.status AS version_status,
      ra.act_id,
      ra.title,
      ra.short_title,
      ra.official_abbreviation,
      ra.jurisdiction,
      ra.act_score,
      (ra.act_score + CASE WHEN p.provision_type = v_kind THEN 0.05 ELSE 0 END)::double precision AS score
    FROM resolved_acts ra
    JOIN current_versions cv
      ON cv.act_id = ra.act_id
    JOIN public.legal_provisions p
      ON p.act_id = ra.act_id
    JOIN public.legal_provision_versions pv
      ON pv.provision_id = p.id
     AND pv.act_version_id = cv.id
    WHERE public.legal_search_norm_number(pv.label) = v_number
      AND CASE
        WHEN v_kind = 'article' THEN pv.label ~* '^\s*art'
        ELSE pv.label !~* '^\s*art'
      END
  ), ranked AS (
    SELECT *
    FROM hits
    ORDER BY score DESC, act_score DESC, sort_order, lower(label), provision_id
    LIMIT v_limit
  )
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'kind', 'norm',
      'score', ranked.score,
      'label', ranked.label,
      'heading', ranked.heading,
      'detail', concat_ws(' · ', ranked.title, ranked.version_label),
      'query', btrim(ranked.label || ' ' || coalesce(nullif(ranked.official_abbreviation, ''), ranked.short_title, '')),
      'act_id', ranked.act_id,
      'act_title', ranked.title,
      'act_short_title', ranked.short_title,
      'act_abbreviation', ranked.official_abbreviation,
      'jurisdiction', ranked.jurisdiction,
      'version_id', ranked.version_id,
      'version_label', ranked.version_label,
      'valid_from', ranked.valid_from,
      'valid_to', ranked.valid_to,
      'version_status', ranked.version_status,
      'provision_id', ranked.provision_id,
      'canonical_key', ranked.canonical_key,
      'provision_type', ranked.provision_type,
      'absatz', v_absatz,
      'absatz_available', CASE
        WHEN v_absatz IS NULL THEN false
        ELSE EXISTS (
          SELECT 1
          FROM jsonb_array_elements(coalesce(ranked.paragraphs, '[]'::jsonb)) AS para(item)
          WHERE public.legal_search_norm_number(para.item ->> 'label') = v_absatz
        )
      END
    )
    ORDER BY ranked.score DESC, ranked.label
  ), '[]'::jsonb)
  INTO v_items
  FROM ranked;

  RETURN coalesce(v_items, '[]'::jsonb);
END $$;

ALTER FUNCTION public.legal_search_fold(text) OWNER TO postgres;
ALTER FUNCTION public.legal_search_norm_number(text) OWNER TO postgres;
ALTER FUNCTION public.legal_search_parse_norm(text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_search_suggest(
  p_query text,
  p_limit integer DEFAULT 8
) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 20);
  v_fold text;
  v_acts jsonb;
  v_terms jsonb;
  v_norms jsonb;
  v_items jsonb;
BEGIN
  IF length(v_query) > 100 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Suchvorschläge dürfen höchstens 100 Zeichen lang sein und keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF v_query = '' THEN
    RETURN jsonb_build_object('items', '[]'::jsonb);
  END IF;

  v_fold := public.legal_search_fold(v_query);

  SELECT coalesce(jsonb_agg(
      built.item
      ORDER BY (built.item ->> 'score')::double precision DESC,
               built.item ->> 'label'
    ), '[]'::jsonb)
  INTO v_acts
  FROM (
    SELECT jsonb_build_object(
      'kind', 'act',
      'label', act.title,
      'detail', concat_ws(' · ',
        nullif(act.short_title, ''),
        nullif(act.official_abbreviation, ''),
        act.jurisdiction),
      'query', coalesce(nullif(act.official_abbreviation, ''), nullif(act.short_title, ''), act.title),
      'act_id', act.id,
      'score', act.score
    ) AS item
    FROM (
    SELECT
      a.id,
      a.title,
      a.short_title,
      a.official_abbreviation,
      a.jurisdiction,
      greatest(
        extensions.similarity(public.legal_search_fold(a.official_abbreviation), v_fold),
        extensions.similarity(public.legal_search_fold(a.short_title), v_fold),
        extensions.similarity(public.legal_search_fold(a.title), v_fold),
        CASE WHEN public.legal_search_fold(a.official_abbreviation) = v_fold
               OR public.legal_search_fold(a.short_title) = v_fold THEN 1::real
             WHEN public.legal_search_fold(a.official_abbreviation) LIKE v_fold || '%'
               OR public.legal_search_fold(a.short_title) LIKE v_fold || '%' THEN 0.95::real
             WHEN public.legal_search_fold(a.title) LIKE v_fold || '%' THEN 0.9::real
             WHEN public.legal_search_fold(a.title) LIKE '%' || v_fold || '%' THEN 0.85::real
             ELSE 0::real END
      )::double precision AS score
    FROM public.legal_acts a
    WHERE a.archived_at IS NULL
      AND EXISTS (
        SELECT 1 FROM public.legal_act_versions v
        WHERE v.act_id = a.id
        AND public.legal_version_is_selectable(
        v.is_published, v.status, v.valid_from, current_date
      )
      )
    ) act
    WHERE act.score >= 0.3
    ORDER BY act.score DESC, lower(act.title)
    LIMIT v_limit
  ) built;

  SELECT coalesce(jsonb_agg(
      built.item
      ORDER BY (built.item ->> 'score')::double precision DESC,
               built.item ->> 'label'
    ), '[]'::jsonb)
  INTO v_terms
  FROM (
    SELECT jsonb_build_object(
      'kind', 'term',
      'label', term.canonical,
      'detail', format('Begriff zu „%s“', term.term),
      'query', term.canonical,
      'score', term.score
    ) AS item
    FROM (
    SELECT
      s.term,
      s.canonical,
      greatest(
        CASE WHEN public.legal_search_fold(s.term) = v_fold THEN 1::real
             WHEN public.legal_search_fold(s.term) LIKE v_fold || '%' THEN 0.9::real
             WHEN v_fold LIKE '%' || public.legal_search_fold(s.term) || '%' THEN 0.88::real
             ELSE 0::real END,
        extensions.similarity(public.legal_search_fold(s.term), v_fold)
      )::double precision AS score
    FROM public.legal_search_synonyms s
    ) term
    WHERE term.score >= 0.45
    ORDER BY term.score DESC, term.term
    LIMIT v_limit
  ) built;

  v_norms := public.legal_norm_lookup(v_query, v_limit);

  SELECT coalesce(jsonb_agg(
    ranked.item
    ORDER BY (ranked.item ->> 'score')::double precision DESC,
             ranked.item ->> 'label'
  ), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT
      combined.item,
      (combined.item ->> 'score')::double precision AS score,
      combined.item ->> 'label' AS label
    FROM (
      SELECT element.item FROM jsonb_array_elements(v_norms) AS element(item)
      UNION ALL
      SELECT element.item FROM jsonb_array_elements(v_acts) AS element(item)
      UNION ALL
      SELECT element.item FROM jsonb_array_elements(v_terms) AS element(item)
    ) combined
    ORDER BY 2 DESC NULLS LAST, 3
    LIMIT v_limit
  ) ranked;

  RETURN jsonb_build_object('items', coalesce(v_items, '[]'::jsonb));
END $$;

ALTER FUNCTION public.legal_fulltext_search(text, integer, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_fulltext_search(text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_fulltext_search(text, integer, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_fulltext_search(text, integer, text) IS
  'Durchsucht den Wortlaut der heute geltenden veröffentlichten Fassung (Status in_force, Gültigkeitsintervall enthält heute) je Rechtsakt und ersatzweise die jüngste verfügbare Fassung ohne Entwurf oder Zukunft; Treffer tragen Fassung, Status, Gültigkeitsintervall, Normschlüssel und Cursor.';

ALTER FUNCTION public.legal_norm_lookup(text, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_norm_lookup(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_norm_lookup(text, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_norm_lookup(text, integer) IS
  'Löst eine ausdrückliche Normangabe gegen dieselbe Fassung wie der Reader auf: die heute geltende (Status in_force, Intervall enthält heute), sonst die jüngste verfügbare Fassung ohne Entwurf oder Zukunft; Treffer nennen Status und Gültigkeitsintervall.';

ALTER FUNCTION public.legal_search_suggest(text, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_search_suggest(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_search_suggest(text, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_search_suggest(text, integer) IS
  'Liefert Suchvorschläge für Gesetze, aufgelöste Normen und juristische Begriffe; Gesetzesvorschläge verlangen eine wählbare Fassung ohne Entwurf oder Zukunft, Normvorschläge folgen derselben Fassungswahl wie Reader und Normensuche.';
