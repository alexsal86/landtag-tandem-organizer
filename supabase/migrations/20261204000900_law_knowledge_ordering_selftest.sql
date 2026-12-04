-- Prüft die Sortierung der Wissensliste zum Gesetz: Die neueste Frage bzw. die
-- neueste Antwort führt, reine Metadatenänderungen (updated_at) verschieben
-- keinen Eintrag. Alle Prüfdaten entstehen in einer Untertransaktion und werden
-- zurückgerollt.
CREATE OR REPLACE FUNCTION public.law_knowledge_ordering_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'LKS-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_law private.legal_selftest_law;
  v_newest_open public.knowledge_questions;
  v_older_open public.knowledge_questions;
  v_answered public.knowledge_questions;
  v_checks jsonb := '{}'::jsonb;
  v_payload jsonb := jsonb_build_object(
    'root', jsonb_build_object(
      'type', 'root',
      'children', jsonb_build_array(
        jsonb_build_object(
          'type', 'paragraph',
          'children', jsonb_build_array(
            jsonb_build_object('type', 'text', 'text', 'Antwort im Sortier-Selbsttest.')
          )
        )
      )
    )
  );
  v_items jsonb;
  v_ids uuid[];
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für Bürowissen.' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Schreibberechtigung für Bürowissen – Sortierprüfung nicht ausführbar.'
    );
  END IF;

  BEGIN
    v_law := private.legal_selftest_create_act(
      p_tenant,
      '[SELFTEST] Gesetz für die Sortierung',
      v_key,
      'land',
      NULL,
      'Sortier-Selbsttest für die Wissensliste.'
    );

    v_newest_open := public.knowledge_qa_create_question_with_law(
      p_tenant, '[SELFTEST] Neueste offene Frage ' || v_key, '', NULL, v_law.id, 'Art. 2', NULL
    );
    v_older_open := public.knowledge_qa_create_question_with_law(
      p_tenant, '[SELFTEST] Ältere offene Frage ' || v_key, '', NULL, v_law.id, 'Art. 2', NULL
    );
    v_answered := public.knowledge_qa_create_question_with_law(
      p_tenant, '[SELFTEST] Beantwortete Frage ' || v_key, '', NULL, v_law.id, 'Art. 1', NULL
    );

    -- now() ist innerhalb einer Transaktion konstant. Die Prüfdaten brauchen
    -- deshalb feste, auseinanderliegende Zeitpunkte; die Revision wird erhöht,
    -- damit die Ereignisablage eindeutig bleibt.
    UPDATE public.knowledge_questions
      SET created_at = '2026-02-01T10:00:00Z',
          updated_at = '2026-02-01T10:00:00Z',
          revision = revision + 1
      WHERE id = v_newest_open.id
      RETURNING * INTO v_newest_open;

    UPDATE public.knowledge_questions
      SET created_at = '2026-01-15T10:00:00Z',
          updated_at = '2026-01-15T10:00:00Z',
          revision = revision + 1
      WHERE id = v_older_open.id
      RETURNING * INTO v_older_open;

    UPDATE public.knowledge_questions
      SET created_at = '2026-01-01T10:00:00Z',
          answered_at = '2026-04-01T10:00:00Z',
          answer_updated_at = '2026-04-01T10:00:00Z',
          answer_content = v_payload,
          answer_text = 'Antwort im Sortier-Selbsttest.',
          answer_short = 'Antwort im Sortier-Selbsttest.',
          answered_by = v_actor,
          updated_at = '2026-06-01T10:00:00Z',
          revision = revision + 1
      WHERE id = v_answered.id
      RETURNING * INTO v_answered;

    SELECT l.items INTO v_items
      FROM public.law_knowledge_list(p_tenant, v_law.id, 20, 0) AS l;
    SELECT array_agg((entry->>'id')::uuid ORDER BY ord)
      INTO v_ids
      FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(entry, ord);

    v_checks := v_checks || jsonb_build_object(
      'newestAnswerFirst',
      coalesce(v_ids[1] = v_answered.id AND v_ids[2] = v_newest_open.id AND v_ids[3] = v_older_open.id, false)
    );

    UPDATE public.knowledge_questions
      SET answered_at = '2026-05-01T10:00:00Z',
          answer_updated_at = '2026-05-01T10:00:00Z',
          answer_content = v_payload,
          answer_text = 'Neuere Antwort im Sortier-Selbsttest.',
          answer_short = 'Neuere Antwort im Sortier-Selbsttest.',
          answered_by = v_actor,
          updated_at = '2026-05-01T10:00:00Z',
          revision = revision + 1
      WHERE id = v_newest_open.id
      RETURNING * INTO v_newest_open;

    SELECT l.items INTO v_items
      FROM public.law_knowledge_list(p_tenant, v_law.id, 20, 0) AS l;
    SELECT array_agg((entry->>'id')::uuid ORDER BY ord)
      INTO v_ids
      FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(entry, ord);

    v_checks := v_checks || jsonb_build_object(
      'newestQuestionOrAnswerFirst',
      coalesce(v_ids[1] = v_newest_open.id AND v_ids[2] = v_answered.id AND v_ids[3] = v_older_open.id, false),
      'updatedAtIgnored',
      coalesce((SELECT updated_at FROM public.knowledge_questions WHERE id = v_answered.id)
        > (SELECT updated_at FROM public.knowledge_questions WHERE id = v_newest_open.id), false)
    );

    RAISE EXCEPTION 'rollback law knowledge ordering selftest' USING ERRCODE = 'ZX030';
  EXCEPTION
    WHEN SQLSTATE 'ZX030' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT coalesce(bool_and(value::boolean), false) INTO v_ok FROM jsonb_each_text(v_checks);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'mode', 'rollback',
    'checks', v_checks,
    'unverified', jsonb_build_array(
      'gleichzeitige Antworten',
      'Sortierung über mehrere Seiten bei identischen Zeitstempeln'
    )
  );
END $$;

ALTER FUNCTION public.law_knowledge_ordering_selftest(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_knowledge_ordering_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_knowledge_ordering_selftest(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_knowledge_ordering_selftest(uuid) IS
  'Prüft in einer zurückgerollten Untertransaktion, dass die Wissensliste nach der neuesten Frage bzw. Antwort sortiert und updated_at ignoriert.';
