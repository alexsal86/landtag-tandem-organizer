-- Endgültiges Löschen einer zentralen Rechtsvorschrift.
--
-- Veröffentlichte Fassungen bleiben unveränderlich und dürfen nicht gelöscht
-- werden. Deshalb ist das Löschen einer Akte nur zulässig, solange keine ihrer
-- Fassungen veröffentlicht ist. Mandantenverknüpfungen und deren
-- Verknüpfungsprotokoll müssen vorher gelöst werden, damit keine bestehende
-- Gesetzesakte auf einen entfernten zentralen Text zeigt.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_delete(
  p_act uuid,
  p_revision integer
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
  v_versions integer := 0;
  v_provisions integer := 0;
  v_provision_versions integer := 0;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_act
  FROM public.legal_acts
  WHERE id = p_act
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift existiert nicht.' USING ERRCODE = '23503';
  END IF;
  IF v_act.revision IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift wurde inzwischen geändert. Bitte neu laden.'
      USING ERRCODE = 'PT409';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.legal_act_versions
    WHERE act_id = p_act AND is_published
  ) THEN
    RAISE EXCEPTION 'Rechtsvorschriften mit veröffentlichten Fassungen dürfen nicht gelöscht werden.'
      USING ERRCODE = '55000';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.laws WHERE legal_act_id = p_act
  ) OR EXISTS (
    SELECT 1 FROM public.law_legal_act_link_events
    WHERE legal_act_id = p_act OR previous_legal_act_id = p_act
  ) THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift ist mit Gesetzesakten verknüpft oder in deren Verknüpfungsprotokoll referenziert. Bitte zuerst die Verknüpfung lösen.'
      USING ERRCODE = '55000';
  END IF;

  SELECT count(*)::integer INTO v_versions
  FROM public.legal_act_versions WHERE act_id = p_act;
  SELECT count(*)::integer INTO v_provisions
  FROM public.legal_provisions WHERE act_id = p_act;
  SELECT count(*)::integer INTO v_provision_versions
  FROM public.legal_provision_versions WHERE act_id = p_act;

  DELETE FROM public.legal_provision_versions WHERE act_id = p_act;
  DELETE FROM public.legal_provisions WHERE act_id = p_act;
  DELETE FROM public.legal_act_versions WHERE act_id = p_act;
  DELETE FROM public.legal_acts WHERE id = p_act;

  RETURN jsonb_build_object(
    'id', v_act.id,
    'canonical_key', v_act.canonical_key,
    'title', v_act.title,
    'versions', v_versions,
    'provisions', v_provisions,
    'provision_versions', v_provision_versions
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_delete(uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_delete(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_delete(uuid, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_delete(uuid, integer) IS
  'Löscht eine zentrale Rechtsvorschrift samt unveröffentlichten Fassungen und Normen; veröffentlichte oder verknüpfte Vorschriften werden abgewiesen; nur Superadmin.';

-- Zurückgerollter Selbsttest für das Löschen. Er prüft Revisionsschutz,
-- Kaskade, das Verbot veröffentlichter Fassungen und das Schreibgate.
CREATE OR REPLACE FUNCTION public.legal_corpus_delete_selftest()
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'selftest/legal-delete/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  v_act public.legal_acts;
  v_version public.legal_act_versions;
  v_provision public.legal_provisions;
  v_pv public.legal_provision_versions;
  v_result jsonb;
  v_checks jsonb := '{}'::jsonb;
  v_gate_enforced boolean := false;
  v_revision_guard boolean := false;
  v_published_guard boolean := false;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Keine Anmeldung' USING ERRCODE = '42501';
  END IF;

  IF NOT public.legal_corpus_can_write() THEN
    v_gate_enforced := true;
    BEGIN
      PERFORM public.legal_corpus_admin_act_delete(gen_random_uuid(), 1);
      v_gate_enforced := false;
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;

    RETURN jsonb_build_object(
      'ok', false,
      'skipped', CASE WHEN v_gate_enforced
        THEN 'Kein Superadmin: nur das Schreibgate des Lösch-RPC wurde geprüft.'
        ELSE 'Kein Superadmin und das Schreibgate des Lösch-RPC ist nicht durchgesetzt.'
      END,
      'mode', 'rollback',
      'checks', jsonb_build_object('delete_gate_enforced', v_gate_enforced),
      'unverified', jsonb_build_array('Löschen einer Rechtsvorschrift')
    );
  END IF;

  BEGIN
    INSERT INTO public.legal_acts (
      jurisdiction, canonical_key, title, short_title, official_abbreviation,
      gliederungsnummer, official_reference, source_url, description,
      created_by, updated_by
    ) VALUES (
      'land', v_key, '[SELFTEST] Löschbares Gesetz', 'LS-DEL', 'LD',
      '9997', 'GBl. 2026, 3', 'https://example.test/delete',
      'Rollback-Selbsttest für das Löschen.', v_actor, v_actor
    ) RETURNING * INTO v_act;

    INSERT INTO public.legal_act_versions (
      act_id, version_kind, version_label, status, completeness,
      valid_from, valid_to, promulgated_on, official_reference,
      source_key, source_url, source_document_id, source_retrieved_at,
      verification_status, verified_at, verified_by, content_hash,
      provenance, is_published, imported_by
    ) VALUES (
      v_act.id, 'consolidated', 'Gesamtausgabe 2026', 'in_force', 'complete',
      DATE '2026-01-01', NULL, DATE '2025-12-19', 'GBl. 2025 Nr. 150',
      'selftest', 'https://example.test/delete/2026', 'doc-delete-2026',
      now(), 'unverified', NULL, NULL, repeat('3', 64),
      jsonb_build_object('fixture', 'legal-delete'), false, v_actor
    ) RETURNING * INTO v_version;

    INSERT INTO public.legal_provisions (act_id, canonical_key, provision_type, created_by)
    VALUES (v_act.id, v_key || '/paragraph-1', 'paragraph', v_actor)
    RETURNING * INTO v_provision;

    INSERT INTO public.legal_provision_versions (
      act_id, act_version_id, provision_id, parent_provision_id,
      label, heading, text_content, text_format, sort_order,
      status, change_type, completeness, valid_from, valid_to,
      source_key, source_url, source_document_id, verification_status,
      verified_at, verified_by, content_hash, provenance, imported_by
    ) VALUES (
      v_act.id, v_version.id, v_provision.id, NULL,
      '§ 1', 'Anwendungsbereich', 'Synthetischer Normtext zum Löschen.', 'plain', 0,
      'in_force', 'original', 'complete', DATE '2026-01-01', NULL,
      'selftest', 'https://example.test/delete/2026', 'doc-delete-2026', 'unverified',
      NULL, NULL, repeat('4', 64), jsonb_build_object('fixture', 'legal-delete'), v_actor
    ) RETURNING * INTO v_pv;

    BEGIN
      PERFORM public.legal_corpus_admin_act_delete(v_act.id, v_act.revision + 1);
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_revision_guard := true;
    END;

    v_result := public.legal_corpus_admin_act_delete(v_act.id, v_act.revision);
    v_checks := v_checks || jsonb_build_object(
      'delete_revision_conflict', v_revision_guard,
      'delete_removes_act', NOT EXISTS (
        SELECT 1 FROM public.legal_acts WHERE id = v_act.id
      ),
      'delete_removes_versions', NOT EXISTS (
        SELECT 1 FROM public.legal_act_versions WHERE act_id = v_act.id
      ),
      'delete_removes_provisions', NOT EXISTS (
        SELECT 1 FROM public.legal_provisions WHERE act_id = v_act.id
      ),
      'delete_removes_provision_versions', NOT EXISTS (
        SELECT 1 FROM public.legal_provision_versions WHERE act_id = v_act.id
      ),
      'delete_reports_counts', (v_result ->> 'versions')::integer = 1
        AND (v_result ->> 'provisions')::integer = 1
        AND (v_result ->> 'provision_versions')::integer = 1
    );

    -- Eine veröffentlichte Fassung macht die gesamte Akte unlöschbar.
    v_key := 'selftest/legal-delete-published/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    INSERT INTO public.legal_acts (
      jurisdiction, canonical_key, title, short_title, created_by, updated_by
    ) VALUES (
      'land', v_key, '[SELFTEST] Veröffentlichtes Gesetz', 'LS-DEL-PUB', v_actor, v_actor
    ) RETURNING * INTO v_act;

    INSERT INTO public.legal_act_versions (
      act_id, version_kind, version_label, status, completeness,
      valid_from, official_reference, promulgated_on, source_key,
      content_hash, provenance, is_published, imported_by
    ) VALUES (
      v_act.id, 'official_promulgation', 'Verkündete Fassung 2026', 'in_force', 'complete',
      DATE '2026-01-01', 'GBl. 2026, 4', DATE '2025-12-19', 'selftest',
      repeat('5', 64), jsonb_build_object('fixture', 'legal-delete'), false, v_actor
    ) RETURNING * INTO v_version;

    INSERT INTO public.legal_provisions (act_id, canonical_key, provision_type, created_by)
    VALUES (v_act.id, v_key || '/paragraph-1', 'paragraph', v_actor)
    RETURNING * INTO v_provision;

    INSERT INTO public.legal_provision_versions (
      act_id, act_version_id, provision_id, label, text_content,
      completeness, valid_from, source_key, content_hash, provenance, imported_by
    ) VALUES (
      v_act.id, v_version.id, v_provision.id, '§ 1', 'Veröffentlichter Normtext.',
      'complete', DATE '2026-01-01', 'selftest', repeat('6', 64),
      jsonb_build_object('fixture', 'legal-delete'), v_actor
    ) RETURNING * INTO v_pv;

    PERFORM public.legal_act_version_publish(v_version.id);
    BEGIN
      PERFORM public.legal_corpus_admin_act_delete(v_act.id, v_act.revision);
    EXCEPTION WHEN SQLSTATE '55000' THEN
      v_published_guard := true;
    END;
    v_checks := v_checks || jsonb_build_object(
      'published_act_protected', v_published_guard
        AND EXISTS (SELECT 1 FROM public.legal_acts WHERE id = v_act.id)
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX062';
  EXCEPTION
    WHEN SQLSTATE 'ZX062' THEN NULL;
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
      'Löschen einer mit einer Mandantenakte verknüpften Rechtsvorschrift',
      'Oberflächenklicktest und Barrierefreiheit im Browser'
    )
  );
END $$;

ALTER FUNCTION public.legal_corpus_delete_selftest() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_delete_selftest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_delete_selftest() TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_delete_selftest() IS
  'Prüft Revisionsschutz, Kaskade und das Verbot veröffentlichter Fassungen beim Löschen in einer zurückgerollten Untertransaktion.';
