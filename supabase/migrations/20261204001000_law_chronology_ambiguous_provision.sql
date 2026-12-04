-- Bei mehreren Gesetzesbezügen derselben Frage zur selben Akte lässt sich
-- aus einem law_link_updated-Ereignis nicht ableiten, welche Norm geändert
-- wurde: Das Ereignis ist auf die Frage bezogen, sein Snapshot enthält alle
-- Bezüge. Die Chronik nennt in diesem Fall bewusst keine Norm, statt die erste
-- Bezugsnorm als geändert auszugeben. Bei genau einem Bezug (oder einem
-- eindeutigen Snapshot-Eintrag) bleibt die Norm sichtbar.

CREATE OR REPLACE FUNCTION public.law_chronology(
  p_tenant uuid,
  p_law uuid,
  p_kind text DEFAULT 'all',
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_provision text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
) RETURNS TABLE (
  items jsonb,
  total_count bigint
)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_kind text := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), 'all');
  v_provision text := nullif(btrim(coalesce(p_provision, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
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
    SELECT *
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
  page AS (
    SELECT *
    FROM filtered
    ORDER BY event_at DESC NULLS LAST, kind, id
    LIMIT v_limit OFFSET v_offset
  )
  SELECT
    coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'kind', page.kind,
          'id', page.id,
          'event_at', page.event_at,
          'event_date', page.event_date,
          'knowledge_as_of', page.knowledge_as_of,
          'legal_as_of', page.legal_as_of,
          'recorded_at', page.recorded_at,
          'legislature', page.legislature,
          'relation_type', page.relation_type,
          'provision_reference', page.provision_reference,
          'note', page.note,
          'title', page.title,
          'drucksache', page.drucksache,
          'vorgangs_id', page.vorgangs_id,
          'vorgangstyp', page.vorgangstyp,
          'source_url', page.source_url,
          'question_id', page.question_id,
          'event_type', page.event_type,
          'answer_short', page.answer_short
        )
        ORDER BY page.event_at DESC NULLS LAST, page.kind, page.id
      )
      FROM page
    ), '[]'::jsonb),
    (SELECT count(*) FROM filtered);
END $$;

ALTER FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer) IS
  'Chronik eines zentralen Rechtsakts aus mandantenbezogenen PARLIS-Zuordnungen und Wissensereignissen.';
