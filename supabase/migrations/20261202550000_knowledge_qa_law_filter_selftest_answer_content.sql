-- Selbsttest des Gesetzesfilters legt beantwortete Wissensfragen regelkonform an.
--
-- Befund aus dem Selbsttest (Szenario Gesetzeszuordnungen, Schritt
-- "Wissensliste nach Gesetz filtern, durchsuchen und zählen"):
--   new row for relation "knowledge_questions" violates check constraint
--   "knowledge_questions_check"
--
-- Ursache: Der Server-Selbsttest legt zwei beantwortete Wissensfragen mit
-- answer_text und answered_at an, aber ohne answer_content. Der CHECK
-- knowledge_questions_check erlaubt entweder gar keine Antwort (Inhalt NULL,
-- answer_text leer, answered_at NULL) oder eine vollständige Antwort
-- (answer_content NOT NULL, answer_text 1..50000 Zeichen, answered_at gesetzt).
-- Der zweite Zweig greift hier nicht, also bricht schon die erste Zeile ab.
--
-- Diese Migration liefert denselben Selbsttest unter neuer Version erneut aus
-- und übergibt beiden beantworteten Zeilen einen Antwortinhalt. Geprüft werden
-- unverändert Gesetzesfilter, kombinierte Filter, Kennzahlen, Suche, Rangfolge
-- und die Abweisung fremder Gesetze; alle Prüfdaten werden zurückgerollt.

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
  -- Antwortinhalt: Der CHECK knowledge_questions_check verlangt zu einer
  -- beantworteten Frage (answer_text, answered_at) einen Inhalt.
  v_doc jsonb := jsonb_build_object(
    'root', jsonb_build_object(
      'type', 'root', 'format', '', 'indent', 0, 'version', 1, 'direction', 'ltr',
      'children', jsonb_build_array()
    )
  );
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
        answer_content, answer_text, answer_short, answered_by, answered_at
      ) VALUES (
        p_tenant, '[SELFTEST] Inhaltstreffer ' || v_suffix, '',
        v_actor, v_actor,
        v_doc,
        'Die Marke ' || v_token || ' steht im eigentlichen Wissensinhalt.',
        'Inhaltstreffer', v_actor, now()
      ) RETURNING id INTO v_content;

      INSERT INTO public.knowledge_questions(
        tenant_id, title, description, created_by, updated_by,
        answer_content, answer_text, answer_short, answered_by, answered_at
      ) VALUES (
        p_tenant, '[SELFTEST] Normtreffer ' || v_suffix, '',
        v_actor, v_actor,
        v_doc,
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
