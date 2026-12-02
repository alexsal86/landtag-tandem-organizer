-- Chronik eines Gesetzes: öffentliche PARLIS-Vorgänge und internes Wissen in
-- einer serverseitig paginierten, filterbaren Leseansicht.
--
-- Es entsteht keine eigene Timeline-Tabelle. Die Funktion liest die
-- bestehenden Zuordnungen und Historien und trennt ausdrücklich:
--   event_at/event_date  tatsächliches Ereignis- bzw. Dokumentationsdatum
--   knowledge_as_of      dokumentierter Wissensstand
--   legal_as_of          Rechtsstand der Zuordnung
--   recorded_at          technisches Erfassungsdatum
-- Wahlperioden stammen ausschließlich aus den expliziten PARLIS-Angaben;
-- interne Einträge werden nie aus ihrem Erfassungsdatum einer Wahlperiode
-- zugeordnet.
CREATE OR REPLACE FUNCTION public.law_chronology(
  p_tenant uuid,
  p_law uuid,
  p_kind text DEFAULT 'all',
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_provision text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
) RETURNS TABLE(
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
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für die Gesetzeschronik.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.laws l
    WHERE l.id = p_law AND l.tenant_id = p_tenant
  ) THEN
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
      AND lp.law_id = p_law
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
      kl.created_at AS link_created_at
    FROM public.knowledge_law_links kl
    JOIN public.knowledge_questions q
      ON q.id = kl.question_id
     AND q.tenant_id = kl.tenant_id
    WHERE kl.tenant_id = p_tenant
      AND kl.law_id = p_law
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
      coalesce(
        (
          SELECT (entry ->> 'legal_as_of')::date
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(e.snapshot -> 'law_links') = 'array'
              THEN e.snapshot -> 'law_links' ELSE '[]'::jsonb END
          ) AS entry
          WHERE entry ->> 'law_id' = p_law::text
          LIMIT 1
        ),
        links.legal_as_of
      ) AS legal_as_of,
      e.created_at AS recorded_at,
      NULL::smallint AS legislature,
      NULL::text AS relation_type,
      links.provision_reference,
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
          e.event_type IN ('law_link_created', 'law_link_updated')
          AND coalesce(e.snapshot -> 'law_links', '[]'::jsonb)
            @> jsonb_build_array(jsonb_build_object('law_id', p_law))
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
          'answer_short', page.answer_short,
          'law', jsonb_build_object(
            'id', l.id,
            'title', l.title,
            'short_title', l.short_title
          )
        )
        ORDER BY page.event_at DESC NULLS LAST, page.kind, page.id
      )
      FROM page
      CROSS JOIN (
        SELECT id, title, short_title
        FROM public.laws
        WHERE id = p_law AND tenant_id = p_tenant
      ) l
    ), '[]'::jsonb),
    (SELECT count(*) FROM filtered)
  ;
END $$;

ALTER FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer)
  OWNER TO postgres;

REVOKE ALL ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer) IS
  'Liefert die chronologische Gesetzesakte aus öffentlichen PARLIS-Zuordnungen und internem Wissen samt ausgewählten Wissensereignissen. Trennt Ereignis-, Wissensstand-, Rechtsstand- und Erfassungsdatum; Wahlperioden stammen nur aus expliziten PARLIS-Daten.';
