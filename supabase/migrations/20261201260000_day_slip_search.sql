-- Die Tageszettel wachsen über Jahre. Die Suche darf deshalb weder alle Tage in den
-- Client laden noch den Klartext im Browser durchsuchen. `data->>'plainText'` ist der
-- eine, immer aus dem HTML abgeleitete Klartext des Dokuments; ein Trigramm-Index macht
-- Teilwort-Treffer schnell, auch mitten im Wort.
CREATE INDEX IF NOT EXISTS idx_day_slips_plain_text_trgm
  ON public.day_slips
  USING gin ((coalesce(data->>'plainText', '')) "extensions"."gin_trgm_ops");

-- Suche über alle gespeicherten Tage eines Kontos in genau einem Mandanten. Die Abfrage
-- zerlegt den Suchtext in Wörter; jedes Wort muss als Teilstring im Klartext vorkommen.
-- Der Zeitraum grenzt die Menge ein, die Seitenzahl hält die Antwort klein. Status- und
-- Entitätsfilter gelten je Zeile und werden im Client auf den geladenen Zeilen
-- angewendet, weil Erledigt-Zustand und Quell-Links pro Zeile im Dokument stehen.
CREATE OR REPLACE FUNCTION public.search_day_slips(
  p_tenant_id uuid,
  p_query text,
  p_from text DEFAULT NULL,
  p_to text DEFAULT NULL,
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0
) RETURNS TABLE (day_key text, data jsonb, revision bigint)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_tokens text[];
  v_token text;
  v_conditions text := '';
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Nicht angemeldet' USING ERRCODE = '42501';
  END IF;
  IF p_tenant_id IS NULL OR NOT public.is_tenant_member(p_tenant_id, v_user) THEN
    RAISE EXCEPTION 'Kein Zugriff auf diesen Mandanten' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NOT NULL AND p_from !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'Ungültiger Starttag: %', p_from USING ERRCODE = '22023';
  END IF;
  IF p_to IS NOT NULL AND p_to !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'Ungültiger Endtag: %', p_to USING ERRCODE = '22023';
  END IF;

  IF p_query IS NOT NULL AND btrim(p_query) <> '' THEN
    -- LIKE-Steuerzeichen fliegen aus den Wörtern, damit sie wörtlich gesucht werden.
    SELECT array_agg(token) INTO v_tokens
      FROM (
        SELECT regexp_replace(word, '[%_\\]', '', 'g') AS token
          FROM unnest(regexp_split_to_array(btrim(p_query), '\s+')) AS word
      ) words
     WHERE token <> '';
  END IF;

  IF v_tokens IS NOT NULL THEN
    FOREACH v_token IN ARRAY v_tokens LOOP
      v_conditions := v_conditions || format(' AND coalesce(d.data->>''plainText'', '''') ILIKE %L', '%' || v_token || '%');
    END LOOP;
  END IF;

  RETURN QUERY EXECUTE format(
    'SELECT d.day_key, d.data, d.revision
       FROM public.day_slips d
      WHERE d.user_id = $1
        AND d.tenant_id = $2
        AND ($3 IS NULL OR d.day_key >= $3)
        AND ($4 IS NULL OR d.day_key <= $4)
        %s
      ORDER BY d.day_key DESC
      LIMIT $5 OFFSET $6',
    v_conditions
  ) USING v_user, p_tenant_id, p_from, p_to, v_limit, v_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.search_day_slips(uuid, text, text, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.search_day_slips(uuid, text, text, text, integer, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.search_day_slips(uuid, text, text, text, integer, integer) TO authenticated;

COMMENT ON FUNCTION public.search_day_slips(uuid, text, text, text, integer, integer) IS
  'Volltextsuche über die Tageszettel eines Kontos in einem Mandanten, seitenweise und optional auf einen Zeitraum begrenzt.';
COMMENT ON INDEX public.idx_day_slips_plain_text_trgm IS
  'Tageszettel-Volltextsuche: Teilwort-Treffer im abgeleiteten Klartext.';
