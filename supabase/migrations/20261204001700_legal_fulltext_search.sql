-- Serverseitige Volltextsuche über den Wortlaut der heute geltenden
-- veröffentlichten Fassung je Rechtsakt.
--
-- Suchraum: genau eine Fassung pro Rechtsakt – die heute geltende, sonst die
-- jüngste veröffentlichte Fassung (dieselbe Auswahl wie defaultLawTextVersion
-- im Reader). Dadurch liefert jede Norm höchstens einen Treffer und
-- historische Fassungen überdecken die aktuelle Suche nicht.
--
-- Veröffentlichte Fassungen sind unveränderlich; der Vektor wird deshalb als
-- generierte Spalte gepflegt und kann nicht von den Normdaten abweichen.
-- Unveröffentlichte Fassungen sind bereits durch die Lesepolicies aus
-- 20261204001100 ausgeschlossen; die Funktion filtert is_published zusätzlich
-- ausdrücklich und läuft als SECURITY INVOKER.

-- 1. Textaufbereitung -------------------------------------------------------

-- Entfernt Auszeichnung und unsichtbare Trennzeichen, damit HTML-/XML-Normen
-- und importierte Markdown-Texte als Fließtext durchsucht und zitiert werden.
CREATE OR REPLACE FUNCTION public.legal_search_plain_text(
  p_text text,
  p_format text DEFAULT 'plain'
) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT btrim(regexp_replace(
    regexp_replace(
      CASE lower(coalesce(p_format, 'plain'))
        WHEN 'html' THEN regexp_replace(coalesce(p_text, ''), '<[^>]*>', ' ', 'g')
        WHEN 'xml' THEN regexp_replace(coalesce(p_text, ''), '<[^>]*>', ' ', 'g')
        WHEN 'markdown' THEN regexp_replace(
          regexp_replace(coalesce(p_text, ''), '[#*_>`]+', ' ', 'g'),
          '\[|\]|\(|\)', ' ', 'g'
        )
        ELSE coalesce(p_text, '')
      END,
      chr(173) || chr(8203) || chr(8204) || chr(8205),
      ''
    ),
    '[[:space:]]+', ' ', 'g'
  ))
$$;

-- Strukturierte Absätze ergänzen text_content; sie werden mitindexiert, damit
-- Importe ohne vollständigen text_content nicht unsichtbar bleiben.
CREATE OR REPLACE FUNCTION public.legal_search_paragraph_text(p_paragraphs jsonb)
RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(string_agg(
    concat_ws(' ', entry.item ->> 'label', entry.item ->> 'heading', entry.item ->> 'text'),
    ' ' ORDER BY entry.ordinality
  ), '')
  FROM jsonb_array_elements(coalesce(p_paragraphs, '[]'::jsonb))
    WITH ORDINALITY AS entry(item, ordinality)
$$;

CREATE OR REPLACE FUNCTION public.legal_search_vector(
  p_label text,
  p_heading text,
  p_text text,
  p_format text,
  p_paragraphs jsonb
) RETURNS tsvector
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT setweight(to_tsvector('german', coalesce(p_label, '')), 'A')
      || setweight(to_tsvector('german', coalesce(p_heading, '')), 'B')
      || setweight(to_tsvector('german', public.legal_search_plain_text(p_text, p_format)), 'C')
      || setweight(to_tsvector('german', public.legal_search_paragraph_text(p_paragraphs)), 'D')
$$;

-- 2. Suchvektor und Indizes ------------------------------------------------

ALTER TABLE public.legal_provision_versions
  ADD COLUMN IF NOT EXISTS search_vector tsvector
  GENERATED ALWAYS AS (
    public.legal_search_vector(label, heading, text_content, text_format, paragraphs)
  ) STORED;

CREATE INDEX IF NOT EXISTS legal_provision_versions_search_vector_idx
  ON public.legal_provision_versions USING gin (search_vector);

-- Beschleunigt die Auswahl der geltenden Fassung je Rechtsakt.
CREATE INDEX IF NOT EXISTS legal_act_versions_published_validity_idx
  ON public.legal_act_versions (act_id, valid_from DESC, valid_to)
  WHERE is_published;

-- 3. Such-RPC --------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.legal_fulltext_search(
  p_query text,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
) RETURNS TABLE(items jsonb, total_count bigint)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_expression text;
  v_tsquery tsquery;
BEGIN
  IF v_query = '' THEN
    RETURN QUERY SELECT '[]'::jsonb, 0::bigint;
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
    RETURN QUERY SELECT '[]'::jsonb, 0::bigint;
    RETURN;
  END IF;

  RETURN QUERY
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
  ), page AS (
    SELECT *
    FROM matches
    ORDER BY rank DESC, act_id, sort_order, provision_id
    LIMIT v_limit OFFSET v_offset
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
          'version_id', page.version_id,
          'version_label', page.version_label,
          'valid_from', page.valid_from,
          'valid_to', page.valid_to,
          'provision_id', page.provision_id,
          'canonical_key', page.canonical_key,
          'provision_type', page.provision_type,
          'label', page.label,
          'heading', page.heading,
          'snippet', coalesce(
            nullif(ts_headline(
              'german',
              public.legal_search_plain_text(page.text_content, page.text_format),
              v_tsquery,
              'StartSel=[[[,StopSel=]]],MaxWords=30,MinWords=12,MaxFragments=1'
            ), ''),
            page.heading,
            page.label
          )
        )
        ORDER BY page.rank DESC, page.act_id, page.sort_order, page.provision_id
      )
      FROM page
      JOIN public.legal_acts a ON a.id = page.act_id
    ), '[]'::jsonb),
    (SELECT count(*) FROM matches);
END $$;

ALTER FUNCTION public.legal_search_plain_text(text, text) OWNER TO postgres;
ALTER FUNCTION public.legal_search_paragraph_text(jsonb) OWNER TO postgres;
ALTER FUNCTION public.legal_search_vector(text, text, text, text, jsonb) OWNER TO postgres;
ALTER FUNCTION public.legal_fulltext_search(text, integer, integer) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.legal_search_plain_text(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_search_paragraph_text(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_search_vector(text, text, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_fulltext_search(text, integer, integer) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.legal_search_plain_text(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_search_paragraph_text(jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_search_vector(text, text, text, text, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_fulltext_search(text, integer, integer) TO authenticated, service_role;

COMMENT ON COLUMN public.legal_provision_versions.search_vector IS
  'Deutscher Suchvektor aus Bezeichnung, Überschrift, Wortlaut und strukturierten Absätzen; generiert, damit er nicht von den Normdaten abweicht.';
COMMENT ON FUNCTION public.legal_fulltext_search(text, integer, integer) IS
  'Durchsucht den Wortlaut der heute geltenden veröffentlichten Fassung je Rechtsakt und liefert Treffer mit Kontextausschnitt sowie Fassungs- und Normschlüssel für den Direktsprung.';
