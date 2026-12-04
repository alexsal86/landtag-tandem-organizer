-- Die Wissensliste eines Gesetzes sortiert nach der neuesten Frage bzw. der
-- neuesten Antwort, nicht nach beliebigen Metadatenänderungen. Zuweisung,
-- Prüfung oder Normänderung verschieben einen Eintrag daher nicht mehr nach
-- oben. Maßgeblich ist der spätere Zeitpunkt aus Anlage und Antwortstand.

CREATE OR REPLACE FUNCTION public.law_knowledge_list(
  p_tenant uuid,
  p_law uuid,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0,
  p_provision_mode text DEFAULT 'all',
  p_provision text DEFAULT NULL,
  p_status text DEFAULT ''
) RETURNS TABLE (
  items jsonb,
  total_count bigint,
  visible_count bigint,
  open_count bigint,
  verified_count bigint,
  needs_review_count bigint,
  provisions jsonb
)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_provision text := nullif(btrim(coalesce(p_provision, '')), '');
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

  RETURN QUERY
  WITH visible AS (
    SELECT
      s.*,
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
  ), page AS (
    SELECT *
    FROM filtered
    ORDER BY greatest(created_at, coalesce(answer_updated_at, answered_at, created_at)) DESC, id
    LIMIT v_limit OFFSET v_offset
  )
  SELECT
    coalesce((
      SELECT jsonb_agg(
        (to_jsonb(page) - 'effective_status' - 'links')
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
            WHERE qt.question_id = page.id
              AND qt.tenant_id = page.tenant_id
          ),
          'links', page.links
        )
        ORDER BY greatest(created_at, coalesce(answer_updated_at, answered_at, created_at)) DESC, id
      )
      FROM page
    ), '[]'::jsonb),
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
    );
END $$;

ALTER FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text) IS
  'Sichtbares Bürowissen zu einem zentralen Rechtsakt, serverseitig gefiltert und paginiert.';
