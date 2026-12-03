-- Zurückgerollter Server-Selbsttest für das zentrale Rechtsmodell.
--
-- Der Test schreibt nur in einer Untertransaktion und rollt am Ende zurück.
-- Dadurch bleiben weder Rechtsakte noch Fassungen oder Normen zurück. Die
-- Schreib-RPCs werden zusätzlich auf ihre Superadmin-Grenze geprüft; für
-- normale Büromitglieder muss der Schreibversuch mit 42501 scheitern.
CREATE OR REPLACE FUNCTION public.legal_corpus_selftest()
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'selftest/legal-corpus/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  v_act public.legal_acts;
  v_version public.legal_act_versions;
  v_second_version public.legal_act_versions;
  v_repeal_version public.legal_act_versions;
  v_part public.legal_provisions;
  v_para public.legal_provisions;
  v_extra public.legal_provisions;
  v_pv public.legal_provision_versions;
  v_read jsonb;
  v_checks jsonb := '{}'::jsonb;
  v_published_guard boolean := false;
  v_delete_guard boolean := false;
  v_child_guard boolean := false;
  v_interval_blocked boolean := false;
  v_write_gate boolean := false;
  v_rpc_act public.legal_acts;
  v_import_payload jsonb;
  v_import_corrected_payload jsonb;
  v_import_preview jsonb;
  v_import_applied jsonb;
  v_import_again jsonb;
  v_import_conflict jsonb;
  v_import_corrected jsonb;
  v_import_published_conflict jsonb;
  v_import_run jsonb;
  v_import_version public.legal_act_versions;
  v_import_original_text text;
  v_import_absent_before boolean := false;
  v_import_error boolean := false;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Keine Anmeldung' USING ERRCODE = '42501';
  END IF;

  BEGIN
    INSERT INTO public.legal_acts (
      jurisdiction, canonical_key, title, short_title, official_abbreviation,
      gliederungsnummer, official_reference, source_url, description,
      created_by, updated_by
    ) VALUES (
      'land', v_key, '[SELFTEST] Rechtsaktsammlung', 'LS-ST', 'LSt',
      '9999', 'GBl. 2026, 1', 'https://example.test/rechtsakt',
      'Rollback-Selbsttest für das zentrale Rechtsmodell.', v_actor, v_actor
    ) RETURNING * INTO v_act;

    v_checks := v_checks || jsonb_build_object(
      'act_created', v_act.id IS NOT NULL
        AND v_act.canonical_key = v_key
        AND v_act.jurisdiction = 'land',
      'act_identity_from_session', v_act.created_by = v_actor
        AND v_act.updated_by = v_actor
    );

    INSERT INTO public.legal_act_versions (
      act_id, version_kind, version_label, status, completeness,
      valid_from, valid_to, promulgated_on, official_reference,
      source_key, source_url, source_document_id, source_retrieved_at,
      verification_status, verified_at, verified_by, content_hash,
      provenance, is_published, imported_by
    ) VALUES (
      v_act.id, 'consolidated', 'Gesamtausgabe 2026', 'in_force', 'partial',
      DATE '2026-01-01', DATE '2026-12-31', DATE '2025-12-19', 'GBl. 2025 Nr. 148',
      'selftest', 'https://example.test/rechtsakt/2026', 'doc-2026',
      now(), 'verified', now(), v_actor, repeat('a', 64),
      jsonb_build_object('fixture', 'legal-corpus'), false, v_actor
    ) RETURNING * INTO v_version;

    v_checks := v_checks || jsonb_build_object(
      'version_created', v_version.id IS NOT NULL
        AND v_version.completeness = 'partial'
        AND v_version.is_published = false,
      'interval_semantics', lower(v_version.validity) = DATE '2026-01-01'
        AND upper(v_version.validity) = DATE '2026-12-31',
      'dates_separate', v_version.promulgated_on = DATE '2025-12-19'
        AND v_version.valid_from = DATE '2026-01-01'
        AND v_version.valid_to = DATE '2026-12-31'
        AND v_version.imported_at IS NOT NULL
    );

    INSERT INTO public.legal_provisions (act_id, canonical_key, provision_type, created_by)
    VALUES (v_act.id, v_key || '/part-1', 'part', v_actor)
    RETURNING * INTO v_part;
    INSERT INTO public.legal_provisions (act_id, canonical_key, provision_type, created_by)
    VALUES (v_act.id, v_key || '/part-1/paragraph-1', 'paragraph', v_actor)
    RETURNING * INTO v_para;
    INSERT INTO public.legal_provisions (act_id, canonical_key, provision_type, created_by)
    VALUES (v_act.id, v_key || '/annex-1', 'annex', v_actor)
    RETURNING * INTO v_extra;

    INSERT INTO public.legal_provision_versions (
      act_id, act_version_id, provision_id, parent_provision_id,
      label, heading, text_content, text_format, sort_order,
      status, change_type, completeness, valid_from, valid_to,
      source_key, source_url, source_document_id, verification_status,
      verified_at, verified_by, content_hash, provenance, imported_by
    ) VALUES (
      v_act.id, v_version.id, v_part.id, NULL,
      'Teil 1', 'Allgemeine Vorschriften', '', 'plain', 0,
      'in_force', 'original', 'complete', DATE '2026-01-01', DATE '2026-12-31',
      'selftest', 'https://example.test/rechtsakt/2026', 'doc-2026', 'verified',
      now(), v_actor, repeat('b', 64), jsonb_build_object('fixture', 'legal-corpus'), v_actor
    );

    INSERT INTO public.legal_provision_versions (
      act_id, act_version_id, provision_id, parent_provision_id,
      label, heading, text_content, text_format, sort_order,
      status, change_type, completeness, valid_from, valid_to,
      source_key, source_url, source_document_id, verification_status,
      verified_at, verified_by, content_hash, provenance, imported_by
    ) VALUES (
      v_act.id, v_version.id, v_para.id, v_part.id,
      '§ 1', 'Anwendungsbereich', 'Diese Vorschrift dient dem Selbsttest.', 'plain', 0,
      'in_force', 'original', 'complete', DATE '2026-01-01', DATE '2026-12-31',
      'selftest', 'https://example.test/rechtsakt/2026', 'doc-2026', 'verified',
      now(), v_actor, repeat('c', 64), jsonb_build_object('fixture', 'legal-corpus'), v_actor
    ) RETURNING * INTO v_pv;

    v_read := public.legal_act_version_read(v_version.id);
    v_checks := v_checks || jsonb_build_object(
      'hierarchy_stored', v_pv.parent_provision_id = v_part.id
        AND v_pv.provision_id = v_para.id,
      'read_partial_is_not_complete', (v_read->>'is_complete')::boolean = false
        AND v_read->>'completeness_notice' IS NOT NULL,
      'read_contains_provisions', jsonb_array_length(v_read->'provisions') = 2,
      'read_contains_parent_link', EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_read->'provisions') AS item
        WHERE item->>'provision_id' = v_para.id::text
          AND item->>'parent_provision_id' = v_part.id::text
      )
    );

    -- Dieselbe Fassung wird als vollständig markiert und veröffentlicht.
    UPDATE public.legal_act_versions
    SET completeness = 'complete'
    WHERE id = v_version.id
    RETURNING * INTO v_version;

    UPDATE public.legal_act_versions
    SET is_published = true,
        published_at = now(),
        published_by = v_actor,
        updated_at = now(),
        revision = revision + 1
    WHERE id = v_version.id
    RETURNING * INTO v_version;

    BEGIN
      UPDATE public.legal_act_versions
      SET notes = 'Nachtrag nach Veröffentlichung'
      WHERE id = v_version.id;
    EXCEPTION WHEN SQLSTATE '55000' THEN
      v_published_guard := true;
    END;

    BEGIN
      DELETE FROM public.legal_act_versions WHERE id = v_version.id;
    EXCEPTION WHEN SQLSTATE '55000' THEN
      v_delete_guard := true;
    END;

    BEGIN
      INSERT INTO public.legal_provision_versions (
        act_id, act_version_id, provision_id, parent_provision_id,
        label, text_content, sort_order, status, change_type,
        valid_from, valid_to, source_key, content_hash, completeness
      ) VALUES (
        v_act.id, v_version.id, v_extra.id, NULL,
        'Anlage 1', 'Nachtrag', 1, 'in_force', 'inserted',
        DATE '2026-01-01', DATE '2026-12-31', 'selftest', repeat('d', 64), 'complete'
      );
    EXCEPTION WHEN SQLSTATE '55000' THEN
      v_child_guard := true;
    END;

    v_checks := v_checks || jsonb_build_object(
      'published_version_immutable', v_published_guard,
      'published_version_not_deletable', v_delete_guard,
      'published_version_children_immutable', v_child_guard
    );

    -- Umnummerierung: dieselbe dauerhafte Normidentität erhält in einer neuen
    -- Fassung ein anderes Label. Die Historie bleibt über provision_id erhalten.
    INSERT INTO public.legal_act_versions (
      act_id, version_kind, version_label, status, completeness,
      valid_from, valid_to, source_key, content_hash, provenance, imported_by
    ) VALUES (
      v_act.id, 'consolidated', 'Gesamtausgabe 2027', 'future', 'partial',
      DATE '2027-01-01', NULL, 'selftest', repeat('e', 64),
      jsonb_build_object('fixture', 'legal-corpus'), v_actor
    ) RETURNING * INTO v_second_version;

    INSERT INTO public.legal_provision_versions (
      act_id, act_version_id, provision_id, parent_provision_id,
      label, heading, text_content, sort_order, status, change_type,
      valid_from, source_key, content_hash, completeness, imported_by
    ) VALUES (
      v_act.id, v_second_version.id, v_para.id, v_part.id,
      '§ 2', 'Anwendungsbereich', 'Umnummerierte Fassung.', 0,
      'future', 'renumbered', DATE '2027-01-01', 'selftest', repeat('f', 64),
      'partial', v_actor
    ) RETURNING * INTO v_pv;

    v_checks := v_checks || jsonb_build_object(
      'renumbering_keeps_identity', v_pv.provision_id = v_para.id
        AND v_pv.label = '§ 2'
        AND v_pv.change_type = 'renumbered',
      'renumbering_history_visible', (
        SELECT count(*) >= 2
        FROM public.legal_provision_versions
        WHERE provision_id = v_para.id
      )
    );

    -- Ein Vollständigkeitsmetadatum allein darf eine Fassung mit unvollständiger
    -- Norm nicht als vollständig ausgeben.
    UPDATE public.legal_act_versions
    SET completeness = 'complete'
    WHERE id = v_second_version.id;
    v_read := public.legal_act_version_read(v_second_version.id);
    v_checks := v_checks || jsonb_build_object(
      'partial_norm_blocks_complete_read', (v_read->>'is_complete')::boolean = false
        AND v_read->>'completeness_notice' LIKE '%Mindestens eine Normfassung ist unvollständig%'
    );

    -- Aufhebung: Status repealed verlangt ein Außerkrafttretensdatum.
    INSERT INTO public.legal_act_versions (
      act_id, version_kind, version_label, status, completeness,
      valid_from, valid_to, source_key, content_hash, provenance, imported_by
    ) VALUES (
      v_act.id, 'consolidated', 'Aufhebungsfassung', 'repealed', 'partial',
      DATE '2028-01-01', DATE '2028-12-31', 'selftest', repeat('1', 64),
      jsonb_build_object('fixture', 'legal-corpus'), v_actor
    ) RETURNING * INTO v_repeal_version;

    INSERT INTO public.legal_provision_versions (
      act_id, act_version_id, provision_id, parent_provision_id,
      label, text_content, sort_order, status, change_type,
      valid_from, valid_to, source_key, content_hash, completeness, imported_by
    ) VALUES (
      v_act.id, v_repeal_version.id, v_para.id, v_part.id,
      '§ 2', '', 0, 'repealed', 'repealed',
      DATE '2028-01-01', DATE '2028-12-31', 'selftest', repeat('2', 64),
      'partial', v_actor
    ) RETURNING * INTO v_pv;

    BEGIN
      INSERT INTO public.legal_act_versions (
        act_id, version_kind, version_label, status, completeness,
        valid_from, valid_to, source_key, content_hash
      ) VALUES (
        v_act.id, 'official_promulgation', 'Ungültiges Intervall', 'in_force', 'partial',
        DATE '2029-01-01', DATE '2029-01-01', 'selftest', repeat('3', 64)
      );
    EXCEPTION WHEN SQLSTATE '23514' THEN
      v_interval_blocked := true;
    END;

    v_checks := v_checks || jsonb_build_object(
      'repeal_status_and_interval', v_pv.status = 'repealed'
        AND v_pv.valid_to IS NOT NULL
        AND v_pv.change_type = 'repealed',
      'empty_interval_rejected', v_interval_blocked
    );

    -- Schreib-Gate: Superadmin darf über die RPC schreiben; ein normales
    -- Büromitglied muss mit 42501 abgewiesen werden. Der Test legt dafür keine
    -- dauerhaften Daten an.
    IF public.legal_corpus_can_write() THEN
      v_rpc_act := public.legal_act_create(
        'bund',
        v_key || '/rpc',
        '[SELFTEST] RPC-Rechtsakt',
        'RPC-ST',
        NULL,
        NULL,
        NULL,
        'https://example.test/rpc',
        'RPC-Gate-Selbsttest.'
      );
      v_write_gate := v_rpc_act.id IS NOT NULL;
    ELSE
      BEGIN
        PERFORM public.legal_act_create(
          'bund',
          v_key || '/rpc',
          '[SELFTEST] RPC-Rechtsakt',
          'RPC-ST',
          NULL,
          NULL,
          NULL,
          'https://example.test/rpc',
          'RPC-Gate-Selbsttest.'
        );
      EXCEPTION WHEN SQLSTATE '42501' THEN
        v_write_gate := true;
      END;
    END IF;

    v_checks := v_checks || jsonb_build_object(
      'write_gate_enforced', v_write_gate,
      'direct_writes_revoked',
        NOT has_table_privilege('authenticated', 'public.legal_acts', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.legal_acts', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.legal_acts', 'DELETE')
        AND NOT has_table_privilege('authenticated', 'public.legal_act_versions', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.legal_act_versions', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.legal_act_versions', 'DELETE')
        AND NOT has_table_privilege('authenticated', 'public.legal_provisions', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.legal_provisions', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.legal_provisions', 'DELETE')
        AND NOT has_table_privilege('authenticated', 'public.legal_provision_versions', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.legal_provision_versions', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.legal_provision_versions', 'DELETE')
        AND NOT has_table_privilege('authenticated', 'public.legal_import_runs', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.legal_import_runs', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.legal_import_runs', 'DELETE')
        AND NOT has_table_privilege('authenticated', 'public.legal_import_findings', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.legal_import_findings', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.legal_import_findings', 'DELETE')
    );

    IF public.legal_corpus_can_write() THEN
      v_import_payload := public.legal_import_test_payload(
        v_key || '/import', repeat('7', 64), 'Synthetischer Normtext für den Importselbsttest.'
      );
      v_import_absent_before := NOT EXISTS (
        SELECT 1 FROM public.legal_acts WHERE canonical_key = v_key || '/import'
      );
      v_import_preview := public.legal_corpus_import(
        v_import_payload, repeat('6', 64), true, v_key || '/import-idempotent', 'legal_change', NULL
      );
      v_import_applied := public.legal_corpus_import(
        v_import_payload, repeat('6', 64), false, v_key || '/import-idempotent', 'legal_change', NULL
      );
      v_import_again := public.legal_corpus_import(
        v_import_payload, repeat('6', 64), false, v_key || '/import-idempotent', 'legal_change', NULL
      );
      SELECT * INTO v_import_version
      FROM public.legal_act_versions
      WHERE id = (v_import_applied -> 'version' ->> 'id')::uuid;
      SELECT pv.text_content INTO v_import_original_text
      FROM public.legal_provision_versions pv
      WHERE pv.act_version_id = v_import_version.id AND pv.label = '§ 1'
      LIMIT 1;

      v_import_conflict := public.legal_corpus_import(
        public.legal_import_test_payload(v_key || '/import', repeat('8', 64), 'Abweichender synthetischer Text.'),
        repeat('5', 64), true, v_key || '/import-conflict', 'legal_change', NULL
      );
      v_import_corrected_payload := public.legal_import_test_payload(
        v_key || '/import', repeat('9', 64), 'Korrigierter synthetischer Normtext.'
      );
      v_import_corrected := public.legal_corpus_import(
        v_import_corrected_payload, repeat('4', 64), false,
        v_key || '/import-correction', 'technical_correction', 'Synthetischer Tippfehler im Import.'
      );

      PERFORM public.legal_act_version_publish(v_import_version.id);
      v_import_published_conflict := public.legal_corpus_import(
        public.legal_import_test_payload(v_key || '/import', repeat('3', 64), 'Nach Veröffentlichung abweichend.'),
        repeat('2', 64), true, v_key || '/import-published-conflict', 'technical_correction', 'Unzulässige Korrektur.'
      );
      v_import_run := public.legal_corpus_import_read((v_import_applied ->> 'run_id')::uuid);

      BEGIN
        PERFORM public.legal_corpus_import(
          jsonb_build_object('schema_version', '1.0.0'), repeat('1', 64), true,
          v_key || '/import-invalid', 'legal_change', NULL
        );
      EXCEPTION WHEN SQLSTATE '22023' THEN
        v_import_error := true;
      END;

      v_checks := v_checks || jsonb_build_object(
        'import_dry_run_no_write', v_import_preview ->> 'status' = 'create'
          AND v_import_absent_before
          AND v_import_preview -> 'run_id' IS NULL,
        'import_apply_created', v_import_applied ->> 'status' = 'create'
          AND (v_import_applied ->> 'applied')::boolean = true
          AND (v_import_applied ->> 'idempotent')::boolean = false
          AND (SELECT count(*) FROM public.legal_act_versions v
               JOIN public.legal_acts a ON a.id = v.act_id
               WHERE a.canonical_key = v_key || '/import') = 1,
        'import_reapply_idempotent', v_import_again ->> 'status' = 'unchanged'
          AND (v_import_again ->> 'idempotent')::boolean = true
          AND v_import_again ->> 'run_id' = v_import_applied ->> 'run_id',
        'import_conflict_blocks_overwrite', v_import_conflict ->> 'status' = 'conflict'
          AND jsonb_array_length(v_import_conflict -> 'conflicts') = 1
          AND v_import_original_text = 'Synthetischer Normtext für den Importselbsttest.',
        'import_correction_updates_unpublished', v_import_corrected ->> 'status' = 'correct'
          AND (v_import_corrected ->> 'applied')::boolean = true
          AND EXISTS (
            SELECT 1 FROM public.legal_act_versions v
            WHERE v.id = v_import_version.id
              AND v.change_kind = 'technical_correction'
              AND v.correction_reason = 'Synthetischer Tippfehler im Import.'
          )
          AND EXISTS (
            SELECT 1 FROM public.legal_provision_versions pv
            WHERE pv.act_version_id = v_import_version.id
              AND pv.text_content = 'Korrigierter synthetischer Normtext.'
          ),
        'import_published_correction_blocked', v_import_published_conflict ->> 'status' = 'conflict'
          AND EXISTS (
            SELECT 1 FROM jsonb_array_elements(v_import_published_conflict -> 'conflicts') c
            WHERE c ->> 'code' = 'published_version_conflict'
          ),
        'import_protocol_logged', v_import_run ->> 'status' = 'applied'
          AND jsonb_array_length(v_import_run -> 'findings') >= 1
          AND EXISTS (
            SELECT 1 FROM public.legal_import_findings f
            WHERE f.run_id = (v_import_applied ->> 'run_id')::uuid
          ),
        'import_invalid_payload_rejected', v_import_error
      );
    ELSE
      -- Der Importpfad verlangt Superadmin-Rechte. Für ein normales
      -- Büromitglied bleibt er deshalb bewusst unausgeführt; der
      -- Editorlauf prüft ihn mit demselben Rollback-Selbsttest.
      v_checks := v_checks || jsonb_build_object('import_skipped_no_write_access', true);
    END IF;

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX050';
  EXCEPTION
    WHEN SQLSTATE 'ZX050' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT coalesce(bool_and(value::boolean), false)
  INTO v_ok
  FROM jsonb_each_text(v_checks);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'mode', 'rollback',
    'checks', v_checks,
    'unverified', jsonb_build_array(
      'gleichzeitige Schreibvorgänge',
      'Schreib-Gate mit einem zweiten angemeldeten Nicht-Superadmin-Konto',
      'produktive Importautomatisierung und Oberfläche'
    )
  );
END $$;

ALTER FUNCTION public.legal_corpus_selftest() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_selftest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_selftest() TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_selftest() IS
  'Prüft Identitäten, Intervalle, Hierarchie, Umnummerierung, Aufhebung, Vollständigkeit, Veröffentlichungsschutz und Schreib-Gate in einer zurückgerollten Untertransaktion.';
