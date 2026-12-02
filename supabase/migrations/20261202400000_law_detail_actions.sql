-- Aktionen in der Gesetzesdetailansicht.
--
-- Eine neue Wissensfrage und ihr Gesetzesbezug entstehen in einer Transaktion.
-- Bestehende, beantwortete Wissenseinträge werden gesammelt zugeordnet; die
-- Funktion überspringt identische Zuordnungen und fremde/nicht verknüpfbare
-- Einträge, statt einen Teilzustand zu hinterlassen.
--
-- Die bestehenden RPCs knowledge_qa_create_question und
-- knowledge_law_link_create bleiben unverändert und weiter aufrufbar.

CREATE OR REPLACE FUNCTION public.knowledge_qa_create_question_with_law(
  p_tenant uuid,
  p_title text,
  p_description text DEFAULT '',
  p_assigned_to uuid DEFAULT NULL,
  p_law uuid DEFAULT NULL,
  p_provision_reference text DEFAULT NULL,
  p_legal_as_of date DEFAULT NULL
) RETURNS public.knowledge_questions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  result public.knowledge_questions;
  v_law public.laws;
  v_provision text := nullif(btrim(coalesce(p_provision_reference, '')), '');
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Wissensfragen.' USING ERRCODE = '42501';
  END IF;
  IF p_law IS NULL THEN
    RAISE EXCEPTION 'Bitte ein Gesetz für die Frage auswählen.' USING ERRCODE = '22023';
  END IF;
  IF p_title IS NULL OR length(btrim(p_title)) NOT BETWEEN 1 AND 300 THEN
    RAISE EXCEPTION 'Bitte eine Frage mit höchstens 300 Zeichen eingeben.' USING ERRCODE = '22023';
  END IF;
  IF p_description IS NOT NULL AND length(p_description) > 10000 THEN
    RAISE EXCEPTION 'Die Beschreibung darf höchstens 10.000 Zeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF p_assigned_to IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.user_tenant_memberships
    WHERE tenant_id = p_tenant AND user_id = p_assigned_to AND is_active
  ) THEN
    RAISE EXCEPTION 'Zuständige Person gehört nicht zum Büro' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Die Normangabe darf höchstens 200 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_law
  FROM public.laws
  WHERE id = p_law
  FOR SHARE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_law.tenant_id, 'knowledge.write') THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF v_law.tenant_id IS DISTINCT FROM p_tenant THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF v_law.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archivierte Gesetze können nicht neu zugeordnet werden.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.knowledge_questions (
    tenant_id, title, description, assigned_to, created_by, updated_by
  ) VALUES (
    p_tenant, btrim(p_title), coalesce(p_description, ''), p_assigned_to, auth.uid(), auth.uid()
  )
  RETURNING * INTO result;

  -- Der atomare Pfad darf eine noch offene Frage anlegen. Die bestehende
  -- Einzel-RPC knowledge_law_link_create bleibt bewusst auf beantwortete
  -- Fragen beschränkt; hier ist die Verknüpfung Teil der Fragenerstellung.
  INSERT INTO public.knowledge_law_links (
    tenant_id, law_id, question_id, provision_reference, legal_as_of, created_by
  ) VALUES (
    result.tenant_id, v_law.id, result.id, v_provision, p_legal_as_of, auth.uid()
  );

  UPDATE public.knowledge_questions
  SET revision = revision + 1,
      metadata_revision = metadata_revision + 1,
      metadata_event = 'law_link_created',
      metadata_note = NULL,
      updated_at = now(),
      updated_by = auth.uid()
  WHERE id = result.id
  RETURNING * INTO result;

  RETURN result;
END $$;

ALTER FUNCTION public.knowledge_qa_create_question_with_law(uuid, text, text, uuid, uuid, text, date) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.knowledge_law_link_assign_many(
  p_law uuid,
  p_question_ids uuid[],
  p_provision_reference text DEFAULT NULL,
  p_legal_as_of date DEFAULT NULL
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_law public.laws;
  v_question public.knowledge_questions;
  v_provision text := nullif(btrim(coalesce(p_provision_reference, '')), '');
  v_ids uuid[];
  v_id uuid;
  v_inserted integer := 0;
  v_assigned uuid[] := '{}';
  v_skipped uuid[] := '{}';
BEGIN
  IF p_question_ids IS NULL OR cardinality(p_question_ids) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Bitte zwischen 1 und 50 Wissenseinträge auswählen.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_question_ids) AS selected(id) WHERE id IS NULL) THEN
    RAISE EXCEPTION 'Ungültige Wissensauswahl.' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Die Normangabe darf höchstens 200 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_law
  FROM public.laws
  WHERE id = p_law
  FOR SHARE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_law.tenant_id, 'knowledge.write') THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF v_law.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archivierte Gesetze können nicht neu zugeordnet werden.' USING ERRCODE = '22023';
  END IF;

  SELECT array_agg(DISTINCT selected.id) INTO v_ids
  FROM unnest(p_question_ids) AS selected(id);

  FOREACH v_id IN ARRAY v_ids LOOP
    SELECT * INTO v_question
    FROM public.knowledge_questions
    WHERE id = v_id AND tenant_id = v_law.tenant_id
    FOR UPDATE;

    -- Fremde, offene, archivierte oder für den Nutzer unsichtbare Einträge
    -- werden nicht verknüpft. Die Prüfung entspricht der Lese-Policy; die
    -- konkrete ID wird nicht nach außen bestätigt.
    IF NOT FOUND
       OR v_question.answered_at IS NULL
       OR v_question.archived_at IS NOT NULL
       OR (v_question.title LIKE '[PRIVATE]%'
           AND NOT public.knowledge_qa_can_access(v_law.tenant_id, 'knowledge.manage')) THEN
      v_skipped := array_append(v_skipped, v_id);
      CONTINUE;
    END IF;

    INSERT INTO public.knowledge_law_links (
      tenant_id, law_id, question_id, provision_reference, legal_as_of, created_by
    ) VALUES (
      v_law.tenant_id, v_law.id, v_question.id, v_provision, p_legal_as_of, auth.uid()
    )
    ON CONFLICT DO NOTHING;

    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    IF v_inserted = 0 THEN
      v_skipped := array_append(v_skipped, v_id);
      CONTINUE;
    END IF;

    UPDATE public.knowledge_questions
    SET revision = revision + 1,
        metadata_revision = metadata_revision + 1,
        metadata_event = 'law_link_created',
        metadata_note = NULL,
        updated_at = now(),
        updated_by = auth.uid()
    WHERE id = v_question.id;

    v_assigned := array_append(v_assigned, v_id);
  END LOOP;

  RETURN jsonb_build_object(
    'requested', cardinality(v_ids),
    'assigned', to_jsonb(v_assigned),
    'skipped', to_jsonb(v_skipped)
  );
END $$;

ALTER FUNCTION public.knowledge_law_link_assign_many(uuid, uuid[], text, date) OWNER TO postgres;

-- Fokussierter Selbsttest für beide neuen Schreibpfade. Er läuft in einer
-- Untertransaktion und rollt alle Prüfdaten zurück.
CREATE OR REPLACE FUNCTION public.knowledge_law_detail_actions_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'LDA-ST-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_law public.laws;
  v_question public.knowledge_questions;
  v_existing public.knowledge_questions;
  v_link public.knowledge_law_links;
  v_assignment jsonb;
  v_repeat jsonb;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Schreibberechtigung für Gesetzesdetail-Aktionen – Schreibprüfungen nicht ausführbar.'
    );
  END IF;

  BEGIN
    IF public.knowledge_qa_can_access(p_tenant, 'knowledge.manage') THEN
      v_law := public.laws_create(
        p_tenant,
        '[SELFTEST] Gesetz für Detailaktionen',
        v_key,
        'land',
        'https://example.test/selftest-detailaktion',
        'Gesetz für den atomaren Frage-/Zuordnungsselbsttest.'
      );
    ELSE
      SELECT * INTO v_law
      FROM public.laws
      WHERE tenant_id = p_tenant AND archived_at IS NULL
      ORDER BY created_at, id
      LIMIT 1;
    END IF;

    IF v_law.id IS NULL THEN
      RETURN jsonb_build_object(
        'ok', true,
        'skipped', 'Kein aktives Gesetz im Büro – Detailaktionen nicht prüfbar.'
      );
    END IF;

    v_question := public.knowledge_qa_create_question_with_law(
      p_tenant,
      '[SELFTEST] Frage aus Gesetzesdetail',
      'Atomar mit dem Gesetz verknüpft.',
      NULL,
      v_law.id,
      '  § 99  ',
      DATE '2026-01-01'
    );

    SELECT * INTO v_link
    FROM public.knowledge_law_links
    WHERE tenant_id = p_tenant
      AND question_id = v_question.id
      AND law_id = v_law.id
    ORDER BY created_at DESC
    LIMIT 1;

    v_checks := v_checks || jsonb_build_object(
      'atomic_question_created', v_question.id IS NOT NULL
        AND v_question.tenant_id = p_tenant
        AND v_question.answered_at IS NULL,
      'atomic_link_created', v_link.id IS NOT NULL
        AND v_link.provision_reference = '§ 99'
        AND v_link.legal_as_of = DATE '2026-01-01',
      'atomic_revision', v_question.revision = 2,
      'atomic_audit', EXISTS (
        SELECT 1 FROM public.knowledge_question_events
        WHERE tenant_id = p_tenant
          AND question_id = v_question.id
          AND event_type = 'law_link_created'
      )
    );

    v_existing := public.knowledge_qa_create_question(
      p_tenant,
      '[SELFTEST] Bestehendes Wissen für Zuordnung'
    );
    v_existing := public.knowledge_qa_save_answer(
      v_existing.id,
      v_existing.revision,
      jsonb_build_object(
        'root', jsonb_build_object(
          'type', 'root',
          'children', jsonb_build_array(
            jsonb_build_object(
              'type', 'paragraph',
              'children', jsonb_build_array(
                jsonb_build_object('type', 'text', 'text', 'Antwort für den Detailaktions-Selbsttest.')
              )
            )
          )
        )
      ),
      'Antwort für den Detailaktions-Selbsttest.'
    );

    v_assignment := public.knowledge_law_link_assign_many(
      v_law.id,
      ARRAY[v_existing.id],
      '  § 98  ',
      DATE '2026-02-01'
    );
    v_repeat := public.knowledge_law_link_assign_many(
      v_law.id,
      ARRAY[v_existing.id],
      '§ 98',
      DATE '2026-02-01'
    );
    v_checks := v_checks || jsonb_build_object(
      'bulk_assigned', jsonb_array_length(v_assignment->'assigned') = 1
        AND jsonb_array_length(v_assignment->'skipped') = 0,
      'bulk_trimmed', EXISTS (
        SELECT 1 FROM public.knowledge_law_links
        WHERE tenant_id = p_tenant
          AND question_id = v_existing.id
          AND law_id = v_law.id
          AND provision_reference = '§ 98'
          AND legal_as_of = DATE '2026-02-01'
      ),
      'bulk_duplicate_skipped', jsonb_array_length(v_repeat->'assigned') = 0
        AND jsonb_array_length(v_repeat->'skipped') = 1
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX025';
  EXCEPTION
    WHEN SQLSTATE 'ZX025' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT coalesce(bool_and(value::boolean), false) INTO v_ok FROM jsonb_each_text(v_checks);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'mode', 'rollback',
    'checks', v_checks,
    'unverified', jsonb_build_array(
      'gleichzeitige Schreibvorgänge',
      'vollständiger Browser-Klicktest'
    )
  );
END $$;

ALTER FUNCTION public.knowledge_law_detail_actions_selftest(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.knowledge_qa_create_question_with_law(uuid, text, text, uuid, uuid, text, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_law_link_assign_many(uuid, uuid[], text, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_law_detail_actions_selftest(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.knowledge_qa_create_question_with_law(uuid, text, text, uuid, uuid, text, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.knowledge_law_link_assign_many(uuid, uuid[], text, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.knowledge_law_detail_actions_selftest(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.knowledge_qa_create_question_with_law(uuid, text, text, uuid, uuid, text, date) IS
  'Legt eine Wissensfrage und ihren Gesetzesbezug atomar an; prüft knowledge.write, Zuständigkeit und ein aktives Gesetz.';
COMMENT ON FUNCTION public.knowledge_law_link_assign_many(uuid, uuid[], text, date) IS
  'Ordnet bestehende, beantwortete Wissenseinträge atomar einem Gesetz zu; identische Zuordnungen werden übersprungen.';
COMMENT ON FUNCTION public.knowledge_law_detail_actions_selftest(uuid) IS
  'Prüft die atomare Frage-/Gesetzesanlage und die Sammelzuordnung in einer zurückgerollten Untertransaktion.';
