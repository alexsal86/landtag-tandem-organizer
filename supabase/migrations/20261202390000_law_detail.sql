-- Gesetzesdetail: Die bestehende, begrenzte Wissensliste eines Gesetzes erhält
-- optionale Norm- und Statusfilter sowie belastbare Kennzahlen. Die ersten vier
-- Parameter und die Bedeutung von total_count/open_count bleiben unverändert,
-- damit bestehende Aufrufer ohne Filter weiter funktionieren. Alle Zahlen werden
-- aus denselben RLS-sichtbaren Zeilen gebildet wie die Liste.
DROP FUNCTION IF EXISTS public.law_knowledge_list(uuid, uuid, integer, integer);

CREATE OR REPLACE FUNCTION public.law_knowledge_list(
  p_tenant uuid,
  p_law uuid,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0,
  p_provision_mode text DEFAULT 'all',
  p_provision text DEFAULT NULL,
  p_status text DEFAULT ''
) RETURNS TABLE(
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
  -- Nicht vorhandene und fremde Gesetze liefern denselben Fehler, damit die
  -- Abfrage keine Existenz fremder Katalogeinträge verrät.
  IF NOT EXISTS (
    SELECT 1
    FROM public.laws l
    WHERE l.id = p_law AND l.tenant_id = p_tenant
  ) THEN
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
            'law_id', l.law_id,
            'provision_reference', l.provision_reference,
            'legal_as_of', l.legal_as_of
          )
          ORDER BY l.created_at, l.id
        )
        FROM public.knowledge_law_links l
        WHERE l.tenant_id = s.tenant_id
          AND l.question_id = s.id
          AND l.law_id = p_law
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
          AND l.law_id = p_law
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
    ORDER BY updated_at DESC, id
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
        ORDER BY updated_at DESC, id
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

ALTER FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text)
  OWNER TO postgres;

REVOKE ALL ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text) IS
  'Liefert begrenzt sichtbare Wissensfragen eines Gesetzes mit Normverweisen und optionalen Norm-/Statusfiltern. visible_count, open_count, verified_count und needs_review_count werden aus denselben RLS-Zeilen gebildet; verified_count bezeichnet die fachliche Antwortprüfung, nicht eine Bestätigung des Rechtsstands.';
