-- Begrenzte Leseschnittstellen für die Frontend-Datenschicht des
-- Gesetzesgedächtnisses. Beide Funktionen laufen als SECURITY INVOKER, damit
-- die bestehenden RLS-Regeln von laws, knowledge_questions und
-- knowledge_law_links unverändert greifen. Aggregatzahlen werden ausschließlich
-- aus den für den Aufrufer sichtbaren Zeilen gebildet.
CREATE OR REPLACE FUNCTION public.laws_list(
  p_tenant uuid,
  p_query text DEFAULT '',
  p_archived text DEFAULT 'active',
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
) RETURNS TABLE(items jsonb, total_count bigint)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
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
  IF length(v_query) > 100 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Suche darf höchstens 100 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF v_query <> '' THEN
    -- ILIKE-Platzhalter aus der Eingabe neutralisieren; der Suchbegriff bleibt
    -- ein zusammenhängender, gebundener Parameter.
    v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  END IF;

  RETURN QUERY
  WITH filtered AS (
    SELECT l.*
    FROM public.laws l
    WHERE l.tenant_id = p_tenant
      AND (
        p_archived = 'all'
        OR (p_archived = 'active' AND l.archived_at IS NULL)
        OR (p_archived = 'archived' AND l.archived_at IS NOT NULL)
      )
      AND (
        v_query = ''
        OR l.title ILIKE v_pattern
        OR l.short_title ILIKE v_pattern
      )
  ), page_base AS (
    SELECT *
    FROM filtered
    ORDER BY updated_at DESC, id
    LIMIT v_limit OFFSET v_offset
  ), page AS (
    SELECT
      p.*,
      coalesce(c.knowledge_count, 0) AS knowledge_count,
      coalesce(c.open_count, 0) AS open_count
    FROM page_base p
    -- Zähler werden nur für die tatsächlich ausgelieferte Seite gebildet und
    -- folgen denselben RLS-Regeln wie law_knowledge_list. Mehrere Normen
    -- derselben Frage zählen dank DISTINCT nur einmal.
    LEFT JOIN LATERAL (
      SELECT
        count(DISTINCT q.id) AS knowledge_count,
        count(DISTINCT q.id) FILTER (WHERE q.answered_at IS NULL) AS open_count
      FROM public.knowledge_law_links l
      JOIN public.knowledge_questions q
        ON q.id = l.question_id AND q.tenant_id = l.tenant_id
      WHERE l.tenant_id = p.tenant_id
        AND l.law_id = p.id
        AND q.archived_at IS NULL
    ) c ON true
  )
  SELECT
    coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY updated_at DESC, id) FROM page), '[]'::jsonb),
    (SELECT count(*) FROM filtered);
END $$;

ALTER FUNCTION public.laws_list(uuid, text, text, integer, integer) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.law_knowledge_list(
  p_tenant uuid,
  p_law uuid,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
) RETURNS TABLE(items jsonb, total_count bigint, open_count bigint)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  -- Nicht vorhandene und fremde Gesetze liefern denselben Fehler, damit die
  -- Abfrage keine Existenz fremder Katalogeinträge verrät.
  IF NOT EXISTS (
    SELECT 1
    FROM public.laws l
    WHERE l.id = p_law AND l.tenant_id = p_tenant
  ) THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH visible AS (
    SELECT
      q.id,
      q.tenant_id,
      q.title,
      q.answer_short,
      q.answered_at,
      q.review_status,
      q.review_due_at,
      q.updated_at,
      q.revision,
      jsonb_agg(
        jsonb_build_object(
          'id', l.id,
          'law_id', l.law_id,
          'provision_reference', l.provision_reference,
          'legal_as_of', l.legal_as_of
        )
        ORDER BY l.created_at, l.id
      ) AS links
    FROM public.knowledge_questions q
    JOIN public.knowledge_law_links l
      ON l.question_id = q.id AND l.tenant_id = q.tenant_id
    WHERE q.tenant_id = p_tenant
      AND l.law_id = p_law
      AND q.archived_at IS NULL
    GROUP BY q.id
  ), page AS (
    SELECT *
    FROM visible
    ORDER BY updated_at DESC, id
    LIMIT v_limit OFFSET v_offset
  )
  SELECT
    coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY updated_at DESC, id) FROM page), '[]'::jsonb),
    (SELECT count(*) FROM visible),
    (SELECT count(*) FROM visible WHERE answered_at IS NULL);
END $$;

ALTER FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.laws_list(uuid, text, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.laws_list(uuid, text, text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.laws_list(uuid, text, text, integer, integer) IS
  'Liefert eine begrenzte, durchsuchbare und nach Aktiv-/Archivstatus gefilterte Gesetzesliste aus den sichtbaren RLS-Zeilen, inklusive sichtbarer Wissens- und Offen-Zähler.';
COMMENT ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer) IS
  'Liefert begrenzt sichtbare Wissensfragen eines Gesetzes mit Normverweisen sowie distinct Gesamt- und Offen-Zählern unter RLS.';
