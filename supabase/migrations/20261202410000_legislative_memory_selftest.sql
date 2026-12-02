-- Vollständiger, zurückgerollter Integrationsselbsttest für das
-- Gesetzesgedächtnis. Die Funktion prüft den echten Ablauf über die
-- bestehenden RPCs und schreibt keine dauerhaften Prüfdaten.
CREATE OR REPLACE FUNCTION public.legislative_memory_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'LM-ST-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_law public.laws;
  v_second_law public.laws;
  v_question public.knowledge_questions;
  v_open_question public.knowledge_questions;
  v_unanswered public.knowledge_questions;
  v_link public.knowledge_law_links;
  v_second_link public.knowledge_law_links;
  v_assignment jsonb;
  v_list_items jsonb;
  v_list_total bigint;
  v_page_items jsonb;
  v_page_total bigint;
  v_page_open bigint;
  v_page_visible bigint;
  v_second_page_items jsonb;
  v_law_link_count integer := 0;
  v_archive_link_count integer := 0;
  v_archive_was_set boolean := false;
  v_before_answer_revision integer;
  v_before_question_revision integer;
  v_checks jsonb := '{}'::jsonb;
  v_duplicate_blocked boolean := false;
  v_stale_answer_blocked boolean := false;
  v_stale_remove_blocked boolean := false;
  v_open_link_blocked boolean := false;
  v_archived_link_blocked boolean := false;
  v_foreign_law_blocked boolean := false;
  v_foreign_tenant_blocked boolean := false;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write')
     OR NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.manage') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Fehlende knowledge.write- oder knowledge.manage-Berechtigung – der vollständige Gesetzesgedächtnis-Ablauf wird nicht ausgeführt.'
    );
  END IF;

  BEGIN
    -- 1. Gesetz anlegen.
    v_law := public.laws_create(
      p_tenant,
      '  [SELFTEST] Gesetzesgedächtnis  ',
      '  ' || v_key || '  ',
      'land',
      'https://example.test/gesetzesgedaechtnis',
      'Vollständiger Ablauf für den Gesetzesgedächtnis-Selbsttest.'
    );
    v_checks := v_checks || jsonb_build_object(
      'law_created', v_law.id IS NOT NULL
        AND v_law.title = '[SELFTEST] Gesetzesgedächtnis'
        AND v_law.short_title = v_key
        AND v_law.archived_at IS NULL
        AND v_law.revision = 1,
      'law_identity_from_session', v_law.created_by = v_actor
        AND v_law.updated_by = v_actor
    );

    -- 2. Gesetz suchen.
    SELECT l.items, l.total_count
      INTO v_list_items, v_list_total
      FROM public.laws_list(p_tenant, v_key, 'all', 10, 0) AS l;
    v_checks := v_checks || jsonb_build_object(
      'law_search_finds_created', jsonb_array_length(v_list_items) = 1
        AND v_list_items->0->>'id' = v_law.id::text
        AND v_list_items->0->>'short_title' = v_key
        AND v_list_total = 1
    );

    -- 3. Bestehenden Wissenseintrag anlegen und per Sammelzuordnung zuordnen.
    v_question := public.knowledge_qa_create_question(
      p_tenant,
      '[SELFTEST] Bestehendes Wissen für Gesetzesakte'
    );
    v_question := public.knowledge_qa_save_answer(
      v_question.id,
      v_question.revision,
      jsonb_build_object(
        'root', jsonb_build_object(
          'type', 'root',
          'children', jsonb_build_array(
            jsonb_build_object(
              'type', 'paragraph',
              'children', jsonb_build_array(
                jsonb_build_object('type', 'text', 'text', 'Antwort vor der Bearbeitung.')
              )
            )
          )
        )
      ),
      'Kurzantwort vor Bearbeitung.'
    );
    v_before_answer_revision := v_question.answer_revision;

    v_assignment := public.knowledge_law_link_assign_many(
      v_law.id,
      ARRAY[v_question.id],
      '  § 23 Abs. 2  ',
      DATE '2026-01-01'
    );
    SELECT * INTO v_link
    FROM public.knowledge_law_links
    WHERE tenant_id = p_tenant
      AND question_id = v_question.id
      AND law_id = v_law.id
    ORDER BY created_at DESC, id
    LIMIT 1;
    SELECT * INTO v_question
    FROM public.knowledge_questions
    WHERE id = v_question.id;

    v_checks := v_checks || jsonb_build_object(
      'existing_knowledge_assigned', jsonb_array_length(v_assignment->'assigned') = 1
        AND jsonb_array_length(v_assignment->'skipped') = 0,
      'provision_and_legal_as_of_stored', v_link.id IS NOT NULL
        AND v_link.provision_reference = '§ 23 Abs. 2'
        AND v_link.legal_as_of = DATE '2026-01-01',
      'assignment_does_not_change_answer', v_question.answer_revision = v_before_answer_revision,
      'assignment_increments_question_revision', v_question.revision >= 3
    );

    -- Doppelte Zuordnung wird auch bei getrimmter Eingabe abgewiesen.
    BEGIN
      PERFORM public.knowledge_law_link_create(
        v_question.id,
        v_law.id,
        v_question.revision,
        '§ 23 Abs. 2',
        DATE '2026-01-01'
      );
    EXCEPTION WHEN unique_violation THEN
      v_duplicate_blocked := true;
    END;

    -- 4. Dasselbe Wissen einem zweiten Gesetz zuordnen.
    v_second_law := public.laws_create(
      p_tenant,
      '[SELFTEST] Zweites Gesetz',
      v_key || '-2',
      'bund',
      NULL,
      'Zweites Gesetz für die Mehrfachzuordnung.'
    );
    v_second_link := public.knowledge_law_link_create(
      v_question.id,
      v_second_law.id,
      v_question.revision,
      'Art. 5',
      DATE '2026-02-01'
    );
    SELECT * INTO v_question
    FROM public.knowledge_questions
    WHERE id = v_question.id;
    SELECT count(DISTINCT law_id) INTO v_law_link_count
    FROM public.knowledge_law_links
    WHERE tenant_id = p_tenant AND question_id = v_question.id;
    v_checks := v_checks || jsonb_build_object(
      'same_knowledge_multiple_laws', v_second_link.id IS NOT NULL
        AND v_second_link.law_id = v_second_law.id
        AND v_law_link_count = 2,
      'duplicate_assignment_blocked', v_duplicate_blocked
    );

    -- 5. Wissenseintrag in der Gesetzesakte anzeigen.
    SELECT k.items, k.total_count, k.open_count, k.visible_count
      INTO v_page_items, v_page_total, v_page_open, v_page_visible
      FROM public.law_knowledge_list(
        p_tenant, v_law.id, 20, 0, 'all', NULL, ''
      ) AS k;
    v_checks := v_checks || jsonb_build_object(
      'law_detail_lists_assigned_knowledge', EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_page_items) AS item
        WHERE item->>'id' = v_question.id::text
          AND item->>'answer_short' = 'Kurzantwort vor Bearbeitung.'
          AND item->'links' @> jsonb_build_array(
            jsonb_build_object(
              'law_id', v_law.id,
              'provision_reference', '§ 23 Abs. 2'
            )
          )
      ),
      'law_detail_counts_are_finite', v_page_total = 1
        AND v_page_open = 0
        AND v_page_visible = 1
    );

    -- 6. Wissensfrage direkt aus der Gesetzesakte erstellen.
    v_open_question := public.knowledge_qa_create_question_with_law(
      p_tenant,
      '[SELFTEST] Frage direkt aus der Gesetzesakte',
      'Die Frage bleibt bis zur Antwort im bestehenden Wissensmodul offen.',
      NULL,
      v_law.id,
      '  § 24  ',
      DATE '2026-03-01'
    );
    v_checks := v_checks || jsonb_build_object(
      'atomic_law_question_created', v_open_question.id IS NOT NULL
        AND v_open_question.answered_at IS NULL
        AND v_open_question.tenant_id = p_tenant,
      'atomic_law_question_link', EXISTS (
        SELECT 1
        FROM public.knowledge_law_links
        WHERE tenant_id = p_tenant
          AND question_id = v_open_question.id
          AND law_id = v_law.id
          AND provision_reference = '§ 24'
          AND legal_as_of = DATE '2026-03-01'
      )
    );

    -- 7. Mehrfachzuordnung auch in der zweiten Gesetzesakte anzeigen.
    SELECT k.items
      INTO v_second_page_items
      FROM public.law_knowledge_list(
        p_tenant, v_second_law.id, 20, 0, 'all', NULL, ''
      ) AS k;
    v_checks := v_checks || jsonb_build_object(
      'second_law_lists_same_knowledge', EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_second_page_items) AS item
        WHERE item->>'id' = v_question.id::text
          AND item->'links' @> jsonb_build_array(
            jsonb_build_object('law_id', v_second_law.id, 'provision_reference', 'Art. 5')
          )
      )
    );

    -- 8. Wissensantwort im ursprünglichen Wissensmodul bearbeiten.
    BEGIN
      PERFORM public.knowledge_qa_save_answer(
        v_question.id,
        v_question.revision - 1,
        jsonb_build_object(
          'root', jsonb_build_object(
            'type', 'root',
            'children', jsonb_build_array(
              jsonb_build_object(
                'type', 'paragraph',
                'children', jsonb_build_array(
                  jsonb_build_object('type', 'text', 'text', 'Veraltete Antwort.')
                )
              )
            )
          )
        ),
        'Veraltete Kurzantwort.'
      );
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_answer_blocked := true;
    END;

    v_before_question_revision := v_question.revision;
    v_question := public.knowledge_qa_save_answer(
      v_question.id,
      v_question.revision,
      jsonb_build_object(
        'root', jsonb_build_object(
          'type', 'root',
          'children', jsonb_build_array(
            jsonb_build_object(
              'type', 'paragraph',
              'children', jsonb_build_array(
                jsonb_build_object('type', 'text', 'text', 'Antwort nach der Bearbeitung.')
              )
            )
          )
        )
      ),
      'Kurzantwort nach Bearbeitung.'
    );
    v_checks := v_checks || jsonb_build_object(
      'answer_edited_in_knowledge_module', v_question.revision = v_before_question_revision + 1
        AND v_question.answer_revision > v_before_answer_revision
        AND v_question.answer_short = 'Kurzantwort nach Bearbeitung.',
      'stale_answer_revision_blocked', v_stale_answer_blocked,
      'answer_edit_history_retained', EXISTS (
        SELECT 1
        FROM public.knowledge_question_events
        WHERE tenant_id = p_tenant
          AND question_id = v_question.id
          AND revision = v_question.revision
      )
    );

    -- 9. Änderung in der Gesetzesakte nachvollziehen.
    SELECT k.items, k.total_count, k.open_count, k.visible_count
      INTO v_page_items, v_page_total, v_page_open, v_page_visible
      FROM public.law_knowledge_list(
        p_tenant, v_law.id, 20, 0, 'all', NULL, ''
      ) AS k;
    v_checks := v_checks || jsonb_build_object(
      'law_detail_sees_updated_answer', EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_page_items) AS item
        WHERE item->>'id' = v_question.id::text
          AND item->>'answer_short' = 'Kurzantwort nach Bearbeitung.'
          AND (item->>'revision')::integer = v_question.revision
      ),
      'law_detail_sees_open_question', EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_page_items) AS item
        WHERE item->>'id' = v_open_question.id::text
          AND item->>'answered_at' IS NULL
      ),
      'aggregate_counts_follow_visible_rows', v_page_total = 2
        AND v_page_open = 1
        AND v_page_visible = 2
    );

    -- 10. Zuordnung entfernen und Verlauf prüfen.
    v_before_question_revision := v_question.revision;
    BEGIN
      PERFORM public.knowledge_law_link_remove(
        v_second_link.id,
        v_before_question_revision - 1
      );
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_remove_blocked := true;
    END;

    PERFORM public.knowledge_law_link_remove(
      v_second_link.id,
      v_question.revision
    );
    SELECT * INTO v_question
    FROM public.knowledge_questions
    WHERE id = v_question.id;
    v_checks := v_checks || jsonb_build_object(
      'stale_remove_blocked', v_stale_remove_blocked,
      'assignment_removed', NOT EXISTS (
        SELECT 1
        FROM public.knowledge_law_links
        WHERE id = v_second_link.id
      ),
      'other_assignment_retained', EXISTS (
        SELECT 1
        FROM public.knowledge_law_links
        WHERE id = v_link.id
          AND tenant_id = p_tenant
      ),
      'removed_assignment_in_history', EXISTS (
        SELECT 1
        FROM public.knowledge_question_events
        WHERE tenant_id = p_tenant
          AND question_id = v_question.id
          AND snapshot->'law_links' @> jsonb_build_array(
            jsonb_build_object('id', v_second_link.id)
          )
      ),
      'answer_and_review_survive_removal', v_question.answer_revision > v_before_answer_revision
        AND v_question.answer_short = 'Kurzantwort nach Bearbeitung.'
        AND v_question.review_status = 'unverified'
    );

    -- Zusätzliche Negativfälle: offene Frage und archiviertes Gesetz.
    v_unanswered := public.knowledge_qa_create_question(
      p_tenant,
      '[SELFTEST] Offene Frage ohne Antwort'
    );
    BEGIN
      PERFORM public.knowledge_law_link_create(
        v_unanswered.id,
        v_law.id,
        v_unanswered.revision,
        '§ 25',
        NULL
      );
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_open_link_blocked := true;
    END;

    -- 11. Gesetz archivieren und wiederherstellen.
    v_law := public.laws_archive(v_law.id, v_law.revision);
    v_archive_was_set := v_law.archived_at IS NOT NULL;
    SELECT count(*) INTO v_archive_link_count
    FROM public.knowledge_law_links
    WHERE tenant_id = p_tenant AND law_id = v_law.id;
    BEGIN
      PERFORM public.knowledge_law_link_create(
        v_question.id,
        v_law.id,
        v_question.revision,
        '§ 25',
        NULL
      );
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_archived_link_blocked := true;
    END;
    v_law := public.laws_restore(v_law.id, v_law.revision);
    v_checks := v_checks || jsonb_build_object(
      'open_question_link_blocked', v_open_link_blocked,
      'archive_preserves_links', v_archive_was_set
        AND v_archive_link_count = 2,
      'archived_law_link_blocked', v_archived_link_blocked,
      'law_restored', v_law.archived_at IS NULL
        AND v_law.archived_by IS NULL
        AND v_law.revision >= 3
    );

    -- Unzulässige Leseversuche und direkte Schreibpfade.
    BEGIN
      PERFORM 1
      FROM public.law_knowledge_list(
        p_tenant, gen_random_uuid(), 5, 0, 'all', NULL, ''
      );
    EXCEPTION WHEN SQLSTATE '42501' THEN
      v_foreign_law_blocked := true;
    END;
    BEGIN
      PERFORM 1
      FROM public.laws_list(gen_random_uuid(), '', 'all', 5, 0);
    EXCEPTION WHEN SQLSTATE '42501' THEN
      v_foreign_tenant_blocked := true;
    END;
    v_checks := v_checks || jsonb_build_object(
      'foreign_law_not_visible', v_foreign_law_blocked,
      'foreign_tenant_not_visible', v_foreign_tenant_blocked,
      'direct_writes_revoked',
        NOT has_table_privilege('authenticated', 'public.laws', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.laws', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.laws', 'DELETE')
        AND NOT has_table_privilege('authenticated', 'public.knowledge_law_links', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.knowledge_law_links', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.knowledge_law_links', 'DELETE')
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX026';
  EXCEPTION
    WHEN SQLSTATE 'ZX026' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT coalesce(bool_and(value::boolean), false) INTO v_ok
  FROM jsonb_each_text(v_checks);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'mode', 'rollback',
    'checks', v_checks,
    'unverified', jsonb_build_array(
      'mandantenübergreifende Schreibversuche mit zwei Konten',
      'fehlende knowledge.write-/knowledge.manage-Berechtigung mit einem zweiten Konto',
      'Sichtbarkeit geschützter Wissenseinträge für Nicht-Pflegeberechtigte',
      'echte gleichzeitige Schreibvorgänge',
      'Browser-Navigation, mobile Darstellung und Dark Mode'
    )
  );
END $$;

ALTER FUNCTION public.legislative_memory_selftest(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.legislative_memory_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legislative_memory_selftest(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.legislative_memory_selftest(uuid) IS
  'Prüft den vollständigen Gesetzesgedächtnis-Ablauf über die echten RPCs in einer zurückgerollten Untertransaktion.';
