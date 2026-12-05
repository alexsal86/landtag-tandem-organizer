-- Unbeantwortete Wissensfragen einheitlich behandeln.
--
-- Bisher datierte die Chronik interne Wissenseinträge ausschließlich auf
-- knowledge_questions.answered_at. Eine noch offene Frage hatte damit kein
-- Datum: Sie erschien am Ende der Liste ("Ohne Datum") und fiel aus jedem
-- Zeitraumfilter heraus, obwohl Wissensliste und Kennzahlen dieselbe Frage als
-- offen zählten und nach ihrem Fragedatum einordneten.
--
-- Diese Migration legt eine Regel für alle drei Sichten fest:
--   * Offen heißt: answered_at IS NULL (keine Antwort vorhanden).
--   * Das Chronikdatum einer offenen Frage ist der Tag der Frage in
--     Europe/Berlin, nicht ein Metadaten- oder Erfassungsdatum.
--   * Zeitraumfilter gelten für dieses Datum; offene Fragen im Zeitraum
--     erscheinen, statt stillschweigend zu fehlen.
--   * Der Wissensstand (knowledge_as_of) bleibt leer, solange keine Antwort
--     existiert; es wird kein Stand erfunden.
--   * Archivierte Fragen sind kein offenes Wissen und erscheinen wie in Listen
--     und Kennzahlen nicht in der Chronik.
--   * Das neue Feld `open` macht die Einordnung in der Oberfläche sichtbar.
--
-- Signatur, Sortierung und Cursor der Chronik bleiben unverändert.

CREATE OR REPLACE FUNCTION public.law_chronology(
  p_tenant uuid,
  p_law uuid,
  p_kind text DEFAULT 'all',
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_provision text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_cursor jsonb DEFAULT NULL
) RETURNS TABLE (
  items jsonb,
  total_count bigint,
  next_cursor jsonb,
  limit_cap integer
)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_kind text := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), 'all');
  v_provision text := nullif(btrim(coalesce(p_provision, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_cap integer := 50;
  v_cursor_at timestamptz;
  v_cursor_kind text;
  v_cursor_id text;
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
  IF p_cursor IS NOT NULL THEN
    IF jsonb_typeof(p_cursor) <> 'object'
       OR coalesce(jsonb_typeof(p_cursor -> 'at'), '') <> 'string'
       OR coalesce(p_cursor ->> 'at', '') !~ '^(-infinity|[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2})'
       OR coalesce(p_cursor ->> 'kind', '') NOT IN ('proceeding', 'knowledge', 'event')
       OR length(coalesce(p_cursor ->> 'id', '')) = 0
       OR length(coalesce(p_cursor ->> 'id', '')) > 100
    THEN
      RAISE EXCEPTION 'Ungültiger Seitenzeiger.' USING ERRCODE = '22023';
    END IF;
    v_cursor_at := (p_cursor ->> 'at')::timestamptz;
    v_cursor_kind := p_cursor ->> 'kind';
    v_cursor_id := p_cursor ->> 'id';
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
      NULL::text AS answer_short,
      false AS open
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
      -- Archivierte Fragen sind kein offenes Wissen: Chronik, Listen und
      -- Kennzahlen zeigen dieselbe Menge aktiver Fragen.
      AND q.archived_at IS NULL
  ),
  knowledge AS (
    SELECT
      'knowledge'::text AS kind,
      links.link_id::text AS id,
      -- Eine noch unbeantwortete Frage hat keinen Antwortzeitpunkt. Ihr
      -- Chronikdatum ist der Tag der Frage, damit Zeitraumfilter und
      -- Kennzahlen dieselbe offene Frage nicht unterschiedlich behandeln.
      coalesce(links.answered_at, links.question_created_at) AS event_at,
      (coalesce(links.answered_at, links.question_created_at) AT TIME ZONE 'Europe/Berlin')::date AS event_date,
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
      links.answer_short,
      links.answered_at IS NULL AS open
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
      coalesce(e.snapshot ->> 'answer_short', links.answer_short) AS answer_short,
      false AS open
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
    SELECT
      merged.*,
      -- Fehlende Zeitpunkte sortieren wie bisher zuletzt; -infinity macht
      -- dieselbe Reihenfolge über einen Cursor vergleichbar.
      coalesce(merged.event_at, '-infinity'::timestamptz) AS sort_at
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
  paged AS (
    -- Keyset auf (Ereigniszeit DESC, Art, ID). Ein Ereignis erscheint nie
    -- doppelt, auch wenn während des Blätterns ein neues Ereignis hinzukommt.
    SELECT filtered.*
    FROM filtered
    WHERE p_cursor IS NULL
       OR filtered.sort_at < v_cursor_at
       OR (
         filtered.sort_at = v_cursor_at
         AND (
           filtered.kind > v_cursor_kind
           OR (filtered.kind = v_cursor_kind AND filtered.id > v_cursor_id)
         )
       )
  ),
  numbered AS (
    SELECT
      paged.*,
      row_number() OVER (ORDER BY paged.sort_at DESC, paged.kind, paged.id) AS position
    FROM paged
  ),
  kept AS (
    SELECT * FROM numbered WHERE position <= v_limit
  )
  SELECT
    coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'kind', kept.kind,
            'id', kept.id,
            'event_at', kept.event_at,
            'event_date', kept.event_date,
            'knowledge_as_of', kept.knowledge_as_of,
            'legal_as_of', kept.legal_as_of,
            'recorded_at', kept.recorded_at,
            'legislature', kept.legislature,
            'relation_type', kept.relation_type,
            'provision_reference', kept.provision_reference,
            'note', kept.note,
            'title', kept.title,
            'drucksache', kept.drucksache,
            'vorgangs_id', kept.vorgangs_id,
            'vorgangstyp', kept.vorgangstyp,
            'source_url', kept.source_url,
            'question_id', kept.question_id,
            'event_type', kept.event_type,
            'answer_short', kept.answer_short,
            'open', kept.open
          )
          ORDER BY kept.position
        )
        FROM kept
      ),
      '[]'::jsonb
    ),
    (SELECT count(*) FROM filtered),
    CASE WHEN (SELECT count(*) FROM numbered) > v_limit THEN
      (
        SELECT jsonb_build_object(
          'at', kept.sort_at,
          'kind', kept.kind,
          'id', kept.id
        )
        FROM kept
        WHERE kept.position = v_limit
      )
    END,
    v_cap;
END $$;

ALTER FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, jsonb) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, jsonb) IS
  'Chronik eines zentralen Rechtsakts; offene Wissensfragen zählen mit dem Tag der Frage, Zeitraumfilter und Kennzahlen verwenden dieselbe Menge, und das Feld open kennzeichnet fehlende Antworten.';
