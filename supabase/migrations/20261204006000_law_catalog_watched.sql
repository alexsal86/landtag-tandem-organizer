-- Beobachtete Akten im Gesetzeskatalog sichtbar machen.
--
-- Die Katalogliste markiert je Zeile, ob die aufrufende Person die Akte in
-- diesem Büro beobachtet, und kann die Liste auf genau diese Akten
-- einschränken. Beides bleibt persönlich: `auth.uid()` und `p_tenant` grenzen
-- die Markierung ein, fremde Beobachtungen sind weder sichtbar noch zählbar.
--
-- Der neue Parameter steht am Ende, damit bestehende Aufrufe mit fünf
-- Positionsargumenten unverändert weiterlaufen. Die Signatur ändert sich
-- dennoch, deshalb wird die bisherige Fünf-Argument-Funktion ersetzt.

DROP FUNCTION IF EXISTS public.law_catalog_list(uuid, text, boolean, integer, integer);

CREATE OR REPLACE FUNCTION public.law_catalog_list(
  p_tenant uuid,
  p_query text DEFAULT '',
  p_pinned boolean DEFAULT false,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0,
  p_watched boolean DEFAULT false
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
  ), page AS (
    SELECT counted.*
    FROM counted
    ORDER BY pinned DESC, lower(title), id
    LIMIT v_limit OFFSET v_offset
  )
  SELECT
    coalesce((
      SELECT jsonb_agg(to_jsonb(page) ORDER BY pinned DESC, lower(title), id)
      FROM page
    ), '[]'::jsonb),
    (SELECT count(*) FROM counted);
END $$;

ALTER FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer, boolean) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer, boolean) IS
  'Listet veröffentlichte zentrale Rechtsakte mit mandantenbezogenen Wissens- und Offen-Zählern, persönlicher Anpinn- und Beobachtungsmarkierung sowie optionalem Angepinnt- und Beobachtet-Filter; die Titelsuche erkennt Rechtschreibvarianten und Tippfehler.';
