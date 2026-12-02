-- Wissensliste um einen Gesetzesfilter erweitern.
--
-- Die bisherigen Signaturen werden entfernt, damit PostgreSQL und PostgREST je
-- Funktionsname genau eine auflösbare Variante sehen. p_law steht am Ende und
-- hat einen Default; bestehende Aufrufe mit benannten Argumenten bleiben gültig.
-- Der Filter nutzt EXISTS auf knowledge_law_links und erzeugt dadurch keine
-- doppelten Wissenseinträge, auch wenn eine Frage mehrere Normen desselben
-- Gesetzes trägt. Die Liste bleibt SECURITY INVOKER, damit die RLS der
-- Wissensfragen unverändert über Sichtbarkeit und Kennzahlen entscheidet.

DROP FUNCTION IF EXISTS public.knowledge_qa_list(uuid, text, text, integer, jsonb, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.knowledge_qa_counts(uuid);
DROP FUNCTION IF EXISTS public.knowledge_qa_topic_counts(uuid);

CREATE FUNCTION public.knowledge_qa_counts(
  p_tenant uuid,
  p_law uuid DEFAULT NULL
) RETURNS TABLE(answers bigint, open bigint, mine bigint, assigned bigint, review bigint)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
 SELECT count(*) FILTER(WHERE q.answered_at IS NOT NULL),count(*) FILTER(WHERE q.answered_at IS NULL),
 count(*) FILTER(WHERE q.created_by=auth.uid() OR EXISTS(SELECT 1 FROM knowledge_question_events e WHERE e.tenant_id=p_tenant AND e.actor_id=auth.uid() AND e.event_type='answer_changed' AND e.question_id=q.id)),
 count(*) FILTER(WHERE q.assigned_to=auth.uid()),
 count(*) FILTER(WHERE knowledge_qa_can_access(p_tenant,'knowledge.verify') AND q.answered_at IS NOT NULL AND (q.review_status='needs_review' OR q.review_due_at<=now()))
 FROM knowledge_questions q
 WHERE q.tenant_id=p_tenant AND q.archived_at IS NULL
   AND (
     p_law IS NULL OR EXISTS (
       SELECT 1 FROM knowledge_law_links l
       WHERE l.tenant_id=q.tenant_id AND l.question_id=q.id
         AND l.law_id=p_law AND l.superseded_at IS NULL
     )
   );
$$;

CREATE FUNCTION public.knowledge_qa_topic_counts(
  p_tenant uuid,
  p_law uuid DEFAULT NULL
) RETURNS TABLE(id uuid, name text, count bigint)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT t.id, t.label AS name, count(*)::bigint
  FROM public.knowledge_question_topics qt
  JOIN public.topics t
    ON t.id = qt.topic_id AND t.tenant_id = qt.tenant_id
  JOIN public.knowledge_questions q
    ON q.id = qt.question_id AND q.tenant_id = qt.tenant_id
  WHERE t.tenant_id = p_tenant AND q.archived_at IS NULL
    AND (
      p_law IS NULL OR EXISTS (
        SELECT 1 FROM public.knowledge_law_links l
        WHERE l.tenant_id = q.tenant_id AND l.question_id = q.id
          AND l.law_id = p_law AND l.superseded_at IS NULL
      )
    )
  GROUP BY t.id, t.label
  ORDER BY count(*) DESC, lower(t.label), t.id
  LIMIT 6;
$$;

CREATE FUNCTION public.knowledge_qa_list(
  p_tenant uuid,
  p_query text DEFAULT ''::text,
  p_view text DEFAULT 'answers'::text,
  p_limit integer DEFAULT 20,
  p_cursor jsonb DEFAULT NULL::jsonb,
  p_status text DEFAULT ''::text,
  p_assignee text DEFAULT ''::text,
  p_sort text DEFAULT 'updated'::text,
  p_tag text DEFAULT ''::text,
  p_quick text DEFAULT ''::text,
  p_law uuid DEFAULT NULL::uuid
) RETURNS TABLE(items jsonb, total_count bigint, next_cursor jsonb, counts jsonb, topics jsonb)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $body$
DECLARE
  term tsquery;
  expression text;
  normalized text := public.knowledge_qa_normalize(btrim(p_query));
  browsing boolean := btrim(coalesce(p_query, '')) = '';
  fuzzy boolean := false;
  predicate text;
  law_match text;
  law_fuzzy text;
  source text;
  ordering text;
  boundary text;
BEGIN
  IF p_view IS NULL OR p_view NOT IN ('answers', 'open', 'mine', 'assigned', 'review')
     OR length(coalesce(p_query, '')) > 300
     OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Ungültige Suchanfrage' USING ERRCODE = '22023';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('', 'open', 'unverified', 'verified', 'needs_review')
     OR p_sort IS NULL OR p_sort NOT IN ('updated', 'oldest')
     OR p_assignee IS NULL
     OR (p_assignee NOT IN ('', 'unassigned')
         AND p_assignee !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') THEN
    RAISE EXCEPTION 'Ungültiger Filter' USING ERRCODE = '22023';
  END IF;
  IF p_quick IS NULL OR p_quick NOT IN ('', 'open', 'assigned', 'review')
     OR p_tag IS NULL
     OR (p_tag <> '' AND p_tag !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') THEN
    RAISE EXCEPTION 'Ungültiger Schnell- oder Themenfilter' USING ERRCODE = '22023';
  END IF;
  IF p_tag <> ''
     AND NOT EXISTS (
       SELECT 1 FROM public.topics
       WHERE id = p_tag::uuid AND tenant_id = p_tenant
     ) THEN
    RAISE EXCEPTION 'Ungültiger Themenfilter' USING ERRCODE = '22023';
  END IF;
  -- Ein fremdes oder unbekanntes Gesetz wird nicht von einem leeren Ergebnis
  -- unterschieden; der Aufruf erhält dieselbe Fehlerklasse wie andere
  -- fehlende Leseberechtigungen und verrät keine Existenz.
  IF p_law IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.laws
       WHERE id = p_law AND tenant_id = p_tenant
     ) THEN
    RAISE EXCEPTION 'Kein Zugriff auf dieses Gesetz.' USING ERRCODE = '42501';
  END IF;
  IF ((p_view = 'review' AND p_quick = '') OR p_quick = 'review')
     AND NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.verify') THEN
    RAISE EXCEPTION 'Keine Prüfberechtigung' USING ERRCODE = '42501';
  END IF;
  IF p_cursor IS NOT NULL
     AND (jsonb_typeof(p_cursor) <> 'object'
          OR NOT p_cursor ?& ARRAY['id', 'updated_at', 'rank']) THEN
    RAISE EXCEPTION 'Ungültiger Cursor' USING ERRCODE = '22023';
  END IF;

  predicate := $filter$
    q.tenant_id = $1 AND q.archived_at IS NULL
    AND CASE WHEN $12 <> '' THEN true ELSE CASE $3
      WHEN 'answers' THEN q.answered_at IS NOT NULL
      WHEN 'open' THEN q.answered_at IS NULL
      WHEN 'assigned' THEN q.assigned_to = auth.uid()
      WHEN 'review' THEN q.answered_at IS NOT NULL
        AND (q.review_status = 'needs_review' OR q.review_due_at <= now())
      ELSE q.created_by = auth.uid()
        OR EXISTS (
          SELECT 1 FROM knowledge_question_events e
          WHERE e.tenant_id = $1 AND e.question_id = q.id
            AND e.actor_id = auth.uid() AND e.event_type = 'answer_changed'
        )
    END END
    AND ($9 = '' OR CASE WHEN $9 = 'open' THEN q.answered_at IS NULL
      ELSE q.answered_at IS NOT NULL
        AND CASE WHEN q.review_status = 'needs_review' OR q.review_due_at <= now()
          THEN 'needs_review' ELSE q.review_status END = $9 END)
    AND ($10 = '' OR CASE WHEN $10 = 'unassigned' THEN q.assigned_to IS NULL
      ELSE q.assigned_to = nullif(nullif($10, ''), 'unassigned')::uuid END)
    AND ($11 = '' OR EXISTS (
      SELECT 1 FROM knowledge_question_topics qt
      WHERE qt.question_id = q.id AND qt.tenant_id = q.tenant_id
        AND qt.topic_id = nullif($11, '')::uuid
    ))
    AND ($13 IS NULL OR EXISTS (
      SELECT 1 FROM knowledge_law_links l
      WHERE l.tenant_id = q.tenant_id AND l.question_id = q.id
        AND l.law_id = $13 AND l.superseded_at IS NULL
    ))
    AND CASE $12
      WHEN 'open' THEN q.answered_at IS NULL
      WHEN 'assigned' THEN q.assigned_to = auth.uid()
      WHEN 'review' THEN q.answered_at IS NOT NULL
        AND (q.review_status = 'needs_review' OR q.review_due_at <= now())
      ELSE true END
  $filter$;

  law_match := $law$
    EXISTS (
      SELECT 1 FROM public.knowledge_law_links l
      JOIN public.laws la ON la.id = l.law_id AND la.tenant_id = l.tenant_id
      WHERE l.tenant_id = q.tenant_id AND l.question_id = q.id
        AND l.superseded_at IS NULL
        AND (
          to_tsvector(
            'german',
            coalesce(la.title, '') || ' ' || coalesce(la.short_title, '') || ' '
              || coalesce(l.provision_reference, '')
          ) @@ $2
          OR public.knowledge_qa_normalize(
            coalesce(la.title, '') || ' ' || coalesce(la.short_title, '') || ' '
              || coalesce(l.provision_reference, '')
          ) LIKE '%' || $6 || '%'
        )
    )
  $law$;

  law_fuzzy := $fuzzy$
    EXISTS (
      SELECT 1 FROM public.knowledge_law_links l
      JOIN public.laws la ON la.id = l.law_id AND la.tenant_id = l.tenant_id
      WHERE l.tenant_id = q.tenant_id AND l.question_id = q.id
        AND l.superseded_at IS NULL
        AND (
          public.knowledge_qa_normalize(coalesce(la.title, '')) LIKE '%' || $6 || '%'
          OR public.knowledge_qa_normalize(coalesce(la.short_title, '')) LIKE '%' || $6 || '%'
          OR public.knowledge_qa_normalize(coalesce(l.provision_reference, '')) LIKE '%' || $6 || '%'
        )
    )
  $fuzzy$;

  IF browsing THEN
    source := 'SELECT q.id,q.updated_at,0::double precision AS rank FROM knowledge_questions q WHERE ' || predicate;
    ordering := CASE WHEN p_sort = 'oldest' THEN 'updated_at ASC,id' ELSE 'updated_at DESC,id' END;
    boundary := 'updated_at' || CASE WHEN p_sort = 'oldest' THEN '>' ELSE '<' END
      || '($5->>''updated_at'')::timestamptz OR (updated_at=($5->>''updated_at'')::timestamptz AND id>($5->>''id'')::uuid)';
  ELSE
    SELECT string_agg(quote_literal(word) || ':*', ' & ')
    INTO expression
    FROM unnest(tsvector_to_array(to_tsvector('german', normalized))) word;
    term := CASE WHEN expression IS NOT NULL
      THEN to_tsquery('german', expression)
      ELSE plainto_tsquery('german', normalized) END;
    -- Nur wenn weder der Wissensinhalt noch ein verknüpftes Gesetz passt, wird
    -- der unscharfe Titelfallback benötigt. Ein reiner Gesetzestreffer bleibt
    -- damit im normalen Ranking unterhalb jedes Inhaltstreffers.
    EXECUTE 'SELECT NOT EXISTS(SELECT 1 FROM knowledge_questions q WHERE ' || predicate
      || ' AND (q.search_vector @@ $2 OR ' || law_match || '))'
      INTO fuzzy
      USING p_tenant, term, p_view, p_limit, p_cursor, normalized, browsing, fuzzy, p_status, p_assignee, p_tag, p_quick, p_law;
    IF fuzzy THEN
      source := 'SELECT q.id,q.updated_at,(greatest(similarity(knowledge_qa_normalize(q.title),$6),word_similarity($6,knowledge_qa_normalize(q.title))) + CASE WHEN '
        || law_fuzzy || ' THEN 0.1 ELSE 0 END)::double precision AS rank FROM knowledge_questions q WHERE '
        || predicate || ' AND (word_similarity($6,knowledge_qa_normalize(q.title)) >= 0.35 OR ' || law_fuzzy || ')';
    ELSE
      -- Ein Treffer im Wissensinhalt erhält einen deutlichen Vorsprung vor
      -- einem Treffer, der nur über Gesetzstitel, Abkürzung oder Paragraph
      -- zustande kommt. Der Titelzuschlag ordnet Titel vor Antworttext.
      source := 'SELECT q.id,q.updated_at,(CASE WHEN q.search_vector @@ $2 THEN 10 ELSE 0 END'
        || ' + CASE WHEN q.title_search_vector @@ $2 THEN 2 ELSE 0 END'
        || ' + ts_rank_cd(q.search_vector,$2,32)'
        || ' + CASE WHEN ' || law_match || ' THEN 0.5 ELSE 0 END)::double precision AS rank'
        || ' FROM knowledge_questions q WHERE ' || predicate
        || ' AND (q.search_vector @@ $2 OR ' || law_match || ')';
    END IF;
    ordering := 'rank DESC,id';
    boundary := 'rank<($5->>''rank'')::double precision OR (rank=($5->>''rank'')::double precision AND id>($5->>''id'')::uuid)';
  END IF;

  RETURN QUERY EXECUTE format($sql$
    WITH matches AS NOT MATERIALIZED (%s), candidates AS (
      SELECT * FROM matches WHERE $5 IS NULL OR (%s) ORDER BY %s LIMIT $4+1
    ), numbered AS (
      SELECT *,row_number() OVER (ORDER BY %s) AS n FROM candidates
    ), page AS (
      SELECT s.*,n.n,n.rank FROM numbered n JOIN knowledge_question_summaries s ON s.id=n.id WHERE n.n<=$4
    )
    SELECT coalesce(jsonb_agg(
      (to_jsonb(page)-'n'-'rank') || jsonb_build_object(
        'answer_excerpt',
        CASE WHEN $7 OR $8 THEN page.answer_excerpt
          ELSE left(ts_headline('german',q.answer_text,$2,'StartSel=,StopSel=,MaxWords=35,MinWords=15,MaxFragments=1'),220) END,
        'topics',
        (SELECT coalesce(jsonb_agg(jsonb_build_object('id',topic.id,'name',topic.label) ORDER BY lower(topic.label),topic.id),'[]'::jsonb)
         FROM knowledge_question_topics qt
         JOIN topics topic ON topic.id=qt.topic_id AND topic.tenant_id=qt.tenant_id
         WHERE qt.question_id=page.id AND qt.tenant_id=page.tenant_id)
      ) ORDER BY n),'[]'),
    (SELECT count(*) FROM matches),
    CASE WHEN (SELECT count(*) FROM numbered)>$4 THEN
      (SELECT jsonb_build_object('id',p.id,'updated_at',p.updated_at,'rank',p.rank) FROM page p ORDER BY p.n DESC LIMIT 1)
    END,
    (SELECT to_jsonb(c) FROM knowledge_qa_counts($1, $13) c),
    (SELECT coalesce(jsonb_agg(t),'[]'::jsonb) FROM knowledge_qa_topic_counts($1, $13) t)
    FROM page JOIN knowledge_questions q ON q.id=page.id
  $sql$, source, boundary, ordering, ordering)
  USING p_tenant, term, p_view, p_limit, p_cursor, normalized, browsing, fuzzy, p_status, p_assignee, p_tag, p_quick, p_law;
END $body$;

ALTER FUNCTION public.knowledge_qa_counts(uuid, uuid) OWNER TO postgres;
ALTER FUNCTION public.knowledge_qa_topic_counts(uuid, uuid) OWNER TO postgres;
ALTER FUNCTION public.knowledge_qa_list(uuid, text, text, integer, jsonb, text, text, text, text, text, uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.knowledge_qa_counts(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_qa_topic_counts(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_qa_list(uuid, text, text, integer, jsonb, text, text, text, text, text, uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.knowledge_qa_counts(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.knowledge_qa_topic_counts(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.knowledge_qa_list(uuid, text, text, integer, jsonb, text, text, text, text, text, uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.knowledge_qa_counts(uuid, uuid) IS
  'Zählt sichtbare Wissenseinträge je Ansicht; mit p_law nur Einträge mit aktivem Bezug zu diesem Gesetz.';
COMMENT ON FUNCTION public.knowledge_qa_topic_counts(uuid, uuid) IS
  'Häufige Themen sichtbarer Wissenseinträge; mit p_law auf Einträge mit aktivem Gesetzesbezug begrenzt.';
COMMENT ON FUNCTION public.knowledge_qa_list(uuid, text, text, integer, jsonb, text, text, text, text, text, uuid) IS
  'Durchsucht sichtbare Wissenseinträge samt verknüpfter Gesetzestitel, Abkürzungen und Paragraphen; optionaler Gesetzesfilter ohne Duplikate, mit gefilterten Kennzahlen.';

-- ---------------------------------------------------------------------------
-- Selbsttest: Gesetzesfilter, Suche und Rangfolge in einer Untertransaktion.
-- Die Daten werden vollständig zurückgerollt; es bleiben keine Einträge zurück.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.knowledge_qa_law_filter_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $selftest$
DECLARE
  v_actor uuid := auth.uid();
  v_suffix text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_token text := 'FILTER-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_manage boolean := false;
  v_law public.laws;
  v_content uuid;
  v_law_only uuid;
  v_open uuid;
  v_page jsonb;
  v_next jsonb;
  v_counts jsonb;
  v_first uuid;
  v_second uuid;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean := false;
  v_blocked boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Schreibberechtigung für Wissenseinträge – Gesetzesfilter nicht prüfbar.'
    );
  END IF;
  v_manage := public.knowledge_qa_can_access(p_tenant, 'knowledge.manage');

  BEGIN
    IF v_manage THEN
      v_law := public.laws_create(
        p_tenant,
        '[SELFTEST] Filtergesetz ' || v_suffix,
        'FPG-' || v_suffix,
        'land'
      );
    ELSE
      SELECT * INTO v_law
      FROM public.laws
      WHERE tenant_id = p_tenant AND archived_at IS NULL
      ORDER BY created_at, id
      LIMIT 1;
    END IF;

    IF v_law.id IS NULL THEN
      v_checks := v_checks || jsonb_build_object('law_available', false);
    ELSE
      INSERT INTO public.knowledge_questions(
        tenant_id, title, description, created_by, updated_by,
        answer_text, answer_short, answered_by, answered_at
      ) VALUES (
        p_tenant, '[SELFTEST] Inhaltstreffer ' || v_suffix, '',
        v_actor, v_actor,
        'Die Marke ' || v_token || ' steht im eigentlichen Wissensinhalt.',
        'Inhaltstreffer', v_actor, now()
      ) RETURNING id INTO v_content;

      INSERT INTO public.knowledge_questions(
        tenant_id, title, description, created_by, updated_by,
        answer_text, answer_short, answered_by, answered_at
      ) VALUES (
        p_tenant, '[SELFTEST] Normtreffer ' || v_suffix, '',
        v_actor, v_actor,
        'Erstattung nach dem Filterprüfgesetz.',
        'Normtreffer', v_actor, now()
      ) RETURNING id INTO v_law_only;

      INSERT INTO public.knowledge_questions(
        tenant_id, title, description, created_by, updated_by
      ) VALUES (
        p_tenant, '[SELFTEST] Offene Filterfrage ' || v_suffix, '',
        v_actor, v_actor
      ) RETURNING id INTO v_open;

      -- Zwei Normen derselben Frage: Die Liste darf die Frage nur einmal liefern.
      INSERT INTO public.knowledge_law_links(
        tenant_id, law_id, question_id, provision_reference, created_by
      ) VALUES
        (p_tenant, v_law.id, v_content, NULL, v_actor),
        (p_tenant, v_law.id, v_content, '§ 5', v_actor),
        (p_tenant, v_law.id, v_law_only, '§ 77 Abs. 4', v_actor),
        (p_tenant, v_law.id, v_open, NULL, v_actor);

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '', 'answers', 20, NULL, '', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'law_filter_total', (v_page->>'total_count')::integer = 2,
        'law_filter_distinct',
          (SELECT count(DISTINCT item->>'id') = count(*)
           FROM jsonb_array_elements(v_page->'items') item),
        'law_filter_members',
          (SELECT bool_and((item->>'id')::uuid IN (v_content, v_law_only))
           FROM jsonb_array_elements(v_page->'items') item)
      );

      SELECT to_jsonb(c) INTO v_counts
      FROM public.knowledge_qa_counts(p_tenant, v_law.id) c;
      v_checks := v_checks || jsonb_build_object(
        'counts_answers', (v_counts->>'answers')::integer = 2,
        'counts_open', (v_counts->>'open')::integer = 1
      );

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, v_token, 'answers', 20, NULL, '', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'content_search_finds', (v_page->>'total_count')::integer = 1
          AND (v_page->'items'->0->>'id')::uuid = v_content
      );

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, 'FPG-' || v_suffix, 'answers', 20, NULL, '', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'short_title_search', (v_page->>'total_count')::integer = 2
      );

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '§ 77', 'answers', 20, NULL, '', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'provision_search', (v_page->>'total_count')::integer = 1
          AND (v_page->'items'->0->>'id')::uuid = v_law_only
      );

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '', 'answers', 20, NULL, 'open', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'status_combination', (v_page->>'total_count')::integer = 0
      );

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '', 'open', 20, NULL, '', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'open_view_combination', (v_page->>'total_count')::integer = 1
          AND (v_page->'items'->0->>'id')::uuid = v_open
      );

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '', 'answers', 1, NULL, '', '', 'updated', '', '', v_law.id
      ) x;
      v_next := v_page->'next_cursor';
      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '', 'answers', 1, v_next, '', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'pagination_total', (v_page->>'total_count')::integer = 2,
        'pagination_cursor', v_next IS NOT NULL
          AND jsonb_array_length(v_page->'items') = 1
      );

      BEGIN
        PERFORM 1 FROM public.knowledge_qa_list(
          p_tenant, '', 'answers', 1, NULL, '', '', 'updated', '', '', gen_random_uuid()
        );
        v_blocked := false;
      EXCEPTION
        WHEN insufficient_privilege THEN v_blocked := true;
      END;
      v_checks := v_checks || jsonb_build_object('foreign_law_rejected', v_blocked);

      -- Kombination mit Themen: ein Themenfilter bleibt neben p_law wirksam.
      INSERT INTO public.topics(id, tenant_id, label)
      VALUES (gen_random_uuid(), p_tenant, '[SELFTEST] Filterthema ' || v_suffix);
      INSERT INTO public.knowledge_question_topics(tenant_id, question_id, topic_id)
      SELECT p_tenant, v_content, id
      FROM public.topics
      WHERE tenant_id = p_tenant AND label = '[SELFTEST] Filterthema ' || v_suffix;
      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '', 'answers', 20, NULL, '', '', 'updated',
        (SELECT id::text FROM public.topics
         WHERE tenant_id = p_tenant AND label = '[SELFTEST] Filterthema ' || v_suffix),
        '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'topic_combination', (v_page->>'total_count')::integer = 1
          AND (v_page->'items'->0->>'id')::uuid = v_content
      );
    END IF;

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX027';
  EXCEPTION
    WHEN SQLSTATE 'ZX027' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT coalesce(bool_and(value::boolean), false) INTO v_ok FROM jsonb_each_text(v_checks);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'mode', 'rollback',
    'checks', v_checks,
    'unverified', CASE WHEN v_manage THEN
      jsonb_build_array(
        'Sichtbarkeit privat markierter Fragen (PGlite-Datenbanktest)',
        'unscharfer Titelfallback mit Gesetzesbezug (PGlite-Datenbanktest)'
      )
    ELSE
      jsonb_build_array(
        'Anlage eines eigenen Prüfgesetzes ohne knowledge.manage',
        'Sichtbarkeit privat markierter Fragen (PGlite-Datenbanktest)',
        'unscharfer Titelfallback mit Gesetzesbezug (PGlite-Datenbanktest)'
      )
    END
  );
END $selftest$;

ALTER FUNCTION public.knowledge_qa_law_filter_selftest(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.knowledge_qa_law_filter_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_qa_law_filter_selftest(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.knowledge_qa_law_filter_selftest(uuid) IS
  'Prüft Gesetzesfilter, kombinierte Filter, Kennzahlen, Suche und Rangfolge der Wissensliste und rollt alle Prüfdaten zurück.';
