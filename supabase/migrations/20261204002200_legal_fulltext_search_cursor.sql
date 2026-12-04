-- Cursor-Pagination für die bestandsweite Volltextsuche.
--
-- Die bisherige RPC las mit LIMIT/OFFSET. Bei einer wachsenden Treffermenge
-- oder einer Änderung des Rankings zwischen zwei Aufrufen konnten dadurch
-- Treffer doppelt erscheinen oder übersprungen werden. Diese Migration
-- ersetzt den Offset durch einen opaken Cursor aus der zuletzt ausgelieferten
-- Zeile. Der Cursor enthält die vollständige Sortierposition (Rank plus
-- Gesetz, Position und Norm-ID) und den Suchbegriff, an den er gebunden ist.
--
-- Sortierung: rank DESC, act_id ASC, sort_order ASC, provision_id ASC.
-- Rank allein ist nicht eindeutig; die drei Tie-Breaker machen die Reihenfolge
-- deterministisch. Es werden p_limit + 1 Zeilen gelesen; die zusätzliche Zeile
-- setzt nur next_cursor und wird nicht ausgeliefert.

DROP FUNCTION IF EXISTS public.legal_fulltext_search(text, integer, integer);

CREATE OR REPLACE FUNCTION public.legal_fulltext_search(
  p_query text,
  p_limit integer DEFAULT 20,
  p_cursor text DEFAULT NULL
) RETURNS TABLE(items jsonb, total_count bigint, next_cursor text)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_expression text;
  v_tsquery tsquery;
  v_cursor jsonb;
  v_cursor_rank double precision;
  v_cursor_act_id uuid;
  v_cursor_sort_order integer;
  v_cursor_provision_id uuid;
  v_items jsonb;
  v_total_count bigint;
  v_next_cursor text;
BEGIN
  IF v_query = '' THEN
    RETURN QUERY SELECT '[]'::jsonb, 0::bigint, NULL::text;
    RETURN;
  END IF;
  IF length(v_query) > 200 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Volltextsuche darf höchstens 200 Zeichen lang sein und keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;

  -- Prefix-Suche, damit ein Wortanfang auch Komposita trifft
  -- (Schul -> Schulgesetz). Reine Stoppwortanfragen fallen auf
  -- websearch_to_tsquery zurück und ergeben danach kein Ergebnis.
  SELECT string_agg(quote_literal(word) || ':*', ' & ')
    INTO v_expression
  FROM unnest(tsvector_to_array(to_tsvector('german', v_query))) AS word;

  v_tsquery := CASE
    WHEN v_expression IS NOT NULL THEN to_tsquery('german', v_expression)
    ELSE websearch_to_tsquery('german', v_query)
  END;

  IF v_tsquery IS NULL OR v_tsquery::text = '' THEN
    RETURN QUERY SELECT '[]'::jsonb, 0::bigint, NULL::text;
    RETURN;
  END IF;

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
      ts_rank_cd(pv.search_vector, v_tsquery, 32)::double precision AS rank
    FROM current_versions cv
    JOIN public.legal_provision_versions pv
      ON pv.act_version_id = cv.id
    JOIN public.legal_provisions p
      ON p.id = pv.provision_id
     AND p.act_id = pv.act_id
    WHERE pv.search_vector @@ v_tsquery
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
    END
  INTO v_items, v_total_count, v_next_cursor;

  RETURN QUERY SELECT v_items, v_total_count, v_next_cursor;
END $$;

ALTER FUNCTION public.legal_fulltext_search(text, integer, text) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.legal_fulltext_search(text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_fulltext_search(text, integer, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_fulltext_search(text, integer, text) IS
  'Durchsucht den Wortlaut der heute geltenden veröffentlichten Fassung je Rechtsakt und liefert Treffer mit Kontextausschnitt sowie einem an Suchbegriff und stabile Sortierung gebundenen Cursor.';
