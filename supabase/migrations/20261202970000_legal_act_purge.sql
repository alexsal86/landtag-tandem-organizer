-- Endgültiges Löschen bleibt ein separater Purge. Er ist nur für Akten
-- zulässig, die archiviert sind oder noch nie eine veröffentlichte Fassung
-- hatten. Die normale Archivierung löst ihn nie aus.
--
-- Der Purge übernimmt bestehende Verknüpfungsereignisse zuerst vollständig in
-- law_legal_act_link_event_archive, löst strukturierte Normbezüge und
-- Mandantenverknüpfungen und entfernt danach Akte, Fassungen und Normen.
-- Fragen, Anmerkungen und lokale Gesetzesakten bleiben erhalten.

ALTER TABLE public.legal_acts
  ADD COLUMN IF NOT EXISTS ever_published boolean NOT NULL DEFAULT false;

UPDATE public.legal_acts a
SET ever_published = true
WHERE NOT a.ever_published
  AND EXISTS (
    SELECT 1 FROM public.legal_act_versions v
    WHERE v.act_id = a.id AND v.is_published
  );

CREATE OR REPLACE FUNCTION public.legal_act_mark_ever_published()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_was_published boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_was_published := OLD.is_published;
  END IF;
  IF NEW.is_published AND NOT v_was_published THEN
    UPDATE public.legal_acts
    SET ever_published = true
    WHERE id = NEW.act_id AND NOT ever_published;
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION public.legal_act_mark_ever_published() OWNER TO postgres;
DROP TRIGGER IF EXISTS trg_legal_act_mark_ever_published ON public.legal_act_versions;
CREATE TRIGGER trg_legal_act_mark_ever_published
  AFTER INSERT OR UPDATE ON public.legal_act_versions
  FOR EACH ROW EXECUTE FUNCTION public.legal_act_mark_ever_published();

CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_purge(
  p_act uuid,
  p_revision integer,
  p_acknowledge_usage boolean DEFAULT false
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
  v_usage jsonb;
  v_versions integer := 0;
  v_provisions integer := 0;
  v_provision_versions integer := 0;
  v_links_released integer := 0;
  v_events_archived integer := 0;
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

  -- Veröffentlichte, aber nicht archivierte Akten sind ausdrücklich geschützt.
  -- Sie müssen zuerst archiviert werden; erst der separate Purge darf sie
  -- endgültig entfernen.
  IF v_act.archived_at IS NULL
     AND v_act.ever_published THEN
    RAISE EXCEPTION 'Endgültiges Löschen ist nur für archivierte oder nie veröffentlichte Rechtsvorschriften zulässig. Bitte die Akte zuerst archivieren.'
      USING ERRCODE = '55000';
  END IF;

  v_usage := public.legal_corpus_admin_act_usage(p_act);
  IF (
    (v_usage ->> 'linked_laws')::integer > 0
    OR (v_usage ->> 'questions')::integer > 0
    OR (v_usage ->> 'comments')::integer > 0
  ) AND NOT coalesce(p_acknowledge_usage, false) THEN
    RAISE EXCEPTION 'Zu dieser Rechtsvorschrift bestehen Fragen, Anmerkungen oder Mandantenverknüpfungen. Bitte die Warnung ausdrücklich bestätigen.'
      USING ERRCODE = '55000';
  END IF;

  SELECT count(*)::integer INTO v_versions
  FROM public.legal_act_versions WHERE act_id = p_act;
  SELECT count(*)::integer INTO v_provisions
  FROM public.legal_provisions WHERE act_id = p_act;
  SELECT count(*)::integer INTO v_provision_versions
  FROM public.legal_provision_versions WHERE act_id = p_act;

  PERFORM set_config('legal.admin_purge', 'on', true);

  -- Strukturierte Normbezüge lösen; Fragen, Anmerkungen und lokale Akten
  -- bleiben erhalten und behalten ihren Freitextbezug und Rechtsstand.
  UPDATE public.knowledge_law_links
  SET legal_provision_id = NULL,
      legal_provision_version_id = NULL
  WHERE legal_provision_id IN (
    SELECT id FROM public.legal_provisions WHERE act_id = p_act
  ) OR legal_provision_version_id IN (
    SELECT id FROM public.legal_provision_versions WHERE act_id = p_act
  );

  UPDATE public.laws
  SET legal_act_id = NULL,
      updated_at = now(),
      updated_by = auth.uid(),
      revision = revision + 1
  WHERE legal_act_id = p_act;
  GET DIAGNOSTICS v_links_released = ROW_COUNT;

  INSERT INTO public.law_legal_act_link_event_archive (
    event_id, tenant_id, law_id, previous_legal_act_id, legal_act_id,
    action, changed_by, changed_at, archived_by, archive_reason
  )
  SELECT
    e.id, e.tenant_id, e.law_id, e.previous_legal_act_id, e.legal_act_id,
    e.action, e.changed_by, e.changed_at, auth.uid(),
    'Zentrale Rechtsvorschrift endgültig gelöscht: ' || p_act::text
  FROM public.law_legal_act_link_events e
  WHERE e.legal_act_id = p_act OR e.previous_legal_act_id = p_act
  ON CONFLICT (event_id) DO NOTHING;
  GET DIAGNOSTICS v_events_archived = ROW_COUNT;

  DELETE FROM public.law_legal_act_link_events
  WHERE legal_act_id = p_act OR previous_legal_act_id = p_act;

  DELETE FROM public.legal_provision_versions WHERE act_id = p_act;
  DELETE FROM public.legal_provisions WHERE act_id = p_act;
  DELETE FROM public.legal_act_versions WHERE act_id = p_act;
  DELETE FROM public.legal_acts WHERE id = p_act;

  PERFORM set_config('legal.admin_purge', 'off', true);

  RETURN jsonb_build_object(
    'id', v_act.id,
    'canonical_key', v_act.canonical_key,
    'title', v_act.title,
    'versions', v_versions,
    'provisions', v_provisions,
    'provision_versions', v_provision_versions,
    'links_released', v_links_released,
    'events_archived', v_events_archived,
    'questions', (v_usage ->> 'questions')::integer,
    'comments', (v_usage ->> 'comments')::integer
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) IS
  'Endgültiges Löschen ausschließlich für archivierte oder nie veröffentlichte Akten; bestehende Fragen, Anmerkungen und Verknüpfungen müssen bestätigt werden; Verknüpfungsereignisse werden zuvor archiviert; nur Superadmin.';

-- Zurückgerollter Selbsttest für den separaten Purge.
CREATE OR REPLACE FUNCTION public.legal_corpus_purge_selftest()
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text;
  v_act public.legal_acts;
  v_version public.legal_act_versions;
  v_provision public.legal_provisions;
  v_pv public.legal_provision_versions;
  v_archive jsonb;
  v_result jsonb;
  v_checks jsonb := '{}'::jsonb;
  v_gate_enforced boolean := false;
  v_published_rejected boolean := false;
  v_depublished_rejected boolean := false;
  v_revision_guard boolean := false;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Keine Anmeldung' USING ERRCODE = '42501';
  END IF;

  IF NOT public.legal_corpus_can_write() THEN
    v_gate_enforced := true;
    BEGIN
      PERFORM public.legal_corpus_admin_act_purge(gen_random_uuid(), 1, true);
      v_gate_enforced := false;
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;

    RETURN jsonb_build_object(
      'ok', false,
      'skipped', CASE WHEN v_gate_enforced
        THEN 'Kein Superadmin: nur das Schreibgate der Purge-RPC wurde geprüft.'
        ELSE 'Kein Superadmin und das Schreibgate der Purge-RPC ist nicht durchgesetzt.'
      END,
      'mode', 'rollback',
      'checks', jsonb_build_object('purge_gate_enforced', v_gate_enforced),
      'unverified', jsonb_build_array('Endgültiges Löschen einer archivierten oder nie veröffentlichten Rechtsvorschrift')
    );
  END IF;

  BEGIN
    v_key := 'selftest/legal-purge/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    INSERT INTO public.legal_acts (
      jurisdiction, canonical_key, title, short_title, official_abbreviation,
      gliederungsnummer, official_reference, source_url, description,
      created_by, updated_by
    ) VALUES (
      'land', v_key, '[SELFTEST] Endgültig löschbares Gesetz', 'LS-PURGE', 'LPG',
      '9997', 'GBl. 2026, 7', 'https://example.test/purge',
      'Rollback-Selbsttest für den Purge.', v_actor, v_actor
    ) RETURNING * INTO v_act;

    INSERT INTO public.legal_act_versions (
      act_id, version_kind, version_label, status, completeness,
      valid_from, valid_to, promulgated_on, official_reference,
      source_key, source_url, source_document_id, source_retrieved_at,
      verification_status, verified_at, verified_by, content_hash,
      provenance, is_published, imported_by
    ) VALUES (
      v_act.id, 'consolidated', 'Gesamtausgabe 2026', 'in_force', 'complete',
      DATE '2026-01-01', NULL, DATE '2025-12-19', 'GBl. 2025 Nr. 153',
      'selftest', 'https://example.test/purge/2026', 'doc-purge-2026',
      now(), 'unverified', NULL, NULL, repeat('9', 64),
      jsonb_build_object('fixture', 'legal-purge'), false, v_actor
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
      '§ 1', 'Anwendungsbereich', 'Synthetischer Purge-Text.', 'plain', 0,
      'in_force', 'original', 'complete', DATE '2026-01-01', NULL,
      'selftest', 'https://example.test/purge/2026', 'doc-purge-2026', 'unverified',
      NULL, NULL, repeat('a', 64), jsonb_build_object('fixture', 'legal-purge'), v_actor
    ) RETURNING * INTO v_pv;

    v_version := public.legal_act_version_publish(v_version.id);
    v_archive := public.legal_corpus_admin_act_archive(
      v_act.id, v_act.revision, 'Selbsttest: archiviert vor Purge'
    );
    v_result := public.legal_corpus_admin_act_purge(
      v_act.id, (v_archive ->> 'revision')::integer, false
    );
    v_checks := v_checks || jsonb_build_object(
      'archived_published_purge_removes_act', NOT EXISTS (
        SELECT 1 FROM public.legal_acts WHERE id = v_act.id
      ),
      'archived_published_purge_removes_versions', NOT EXISTS (
        SELECT 1 FROM public.legal_act_versions WHERE act_id = v_act.id
      ),
      'archived_published_purge_removes_provisions', NOT EXISTS (
        SELECT 1 FROM public.legal_provisions WHERE act_id = v_act.id
      ),
      'archived_published_purge_removes_provision_versions', NOT EXISTS (
        SELECT 1 FROM public.legal_provision_versions WHERE act_id = v_act.id
      ),
      'purge_reports_published_counts', (v_result ->> 'versions')::integer = 1
        AND (v_result ->> 'provisions')::integer = 1
        AND (v_result ->> 'provision_versions')::integer = 1
    );

    -- Eine veröffentlichte, nicht archivierte Akte bleibt geschützt.
    v_key := 'selftest/legal-purge-protected/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    INSERT INTO public.legal_acts (
      jurisdiction, canonical_key, title, short_title, created_by, updated_by
    ) VALUES (
      'land', v_key, '[SELFTEST] Geschütztes Gesetz', 'LS-PROT', v_actor, v_actor
    ) RETURNING * INTO v_act;
    INSERT INTO public.legal_act_versions (
      act_id, version_kind, version_label, status, completeness,
      valid_from, valid_to, promulgated_on, official_reference,
      source_key, source_url, source_document_id, source_retrieved_at,
      verification_status, verified_at, verified_by, content_hash,
      provenance, is_published, imported_by
    ) VALUES (
      v_act.id, 'consolidated', 'Gesamtausgabe 2026', 'in_force', 'complete',
      DATE '2026-01-01', NULL, DATE '2025-12-19', 'GBl. 2025 Nr. 154',
      'selftest', 'https://example.test/purge-protected/2026', 'doc-purge-protected-2026',
      now(), 'unverified', NULL, NULL, repeat('b', 64),
      jsonb_build_object('fixture', 'legal-purge-protected'), false, v_actor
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
      '§ 1', 'Anwendungsbereich', 'Synthetischer geschützter Text.', 'plain', 0,
      'in_force', 'original', 'complete', DATE '2026-01-01', NULL,
      'selftest', 'https://example.test/purge-protected/2026', 'doc-purge-protected-2026',
      'unverified', NULL, NULL, repeat('c', 64),
      jsonb_build_object('fixture', 'legal-purge-protected'), v_actor
    ) RETURNING * INTO v_pv;
    v_version := public.legal_act_version_publish(v_version.id);
    BEGIN
      PERFORM public.legal_corpus_admin_act_purge(v_act.id, v_act.revision, true);
    EXCEPTION WHEN SQLSTATE '55000' THEN
      v_published_rejected := true;
    END;
    v_checks := v_checks || jsonb_build_object(
      'published_unarchived_rejected', v_published_rejected,
      'rejected_act_remains', EXISTS (
        SELECT 1 FROM public.legal_acts WHERE id = v_act.id
      )
    );

    -- Depublizieren allein macht eine früher veröffentlichte Akte nicht
    -- purgebar; der dauerhafte Marker bleibt gesetzt.
    v_result := public.legal_corpus_admin_version_unpublish(
      v_version.id, v_version.revision
    );
    SELECT * INTO v_version FROM public.legal_act_versions WHERE id = v_version.id;
    BEGIN
      PERFORM public.legal_corpus_admin_act_purge(v_act.id, v_act.revision, true);
    EXCEPTION WHEN SQLSTATE '55000' THEN
      v_depublished_rejected := true;
    END;
    v_checks := v_checks || jsonb_build_object(
      'depublished_unarchived_rejected', v_depublished_rejected
    );

    -- Eine nie veröffentlichte Akte darf ohne vorherige Archivierung gepurct
    -- werden; ohne Fragen und Verknüpfungen ist keine Bestätigung nötig.
    v_key := 'selftest/legal-purge-unpublished/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    INSERT INTO public.legal_acts (
      jurisdiction, canonical_key, title, short_title, created_by, updated_by
    ) VALUES (
      'land', v_key, '[SELFTEST] Nie veröffentlicht', 'LS-UNPUB', v_actor, v_actor
    ) RETURNING * INTO v_act;
    v_result := public.legal_corpus_admin_act_purge(v_act.id, v_act.revision, false);
    v_checks := v_checks || jsonb_build_object(
      'never_published_purge_allowed', NOT EXISTS (
        SELECT 1 FROM public.legal_acts WHERE id = v_act.id
      ) AND (v_result ->> 'versions')::integer = 0
    );

    -- Revision bleibt auch beim Purge geschützt.
    v_key := 'selftest/legal-purge-revision/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    INSERT INTO public.legal_acts (
      jurisdiction, canonical_key, title, short_title, created_by, updated_by
    ) VALUES (
      'land', v_key, '[SELFTEST] Purge-Revision', 'LS-PREV', v_actor, v_actor
    ) RETURNING * INTO v_act;
    BEGIN
      PERFORM public.legal_corpus_admin_act_purge(v_act.id, v_act.revision + 1, true);
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_revision_guard := true;
    END;
    v_checks := v_checks || jsonb_build_object(
      'purge_revision_conflict', v_revision_guard
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX065';
  EXCEPTION
    WHEN SQLSTATE 'ZX065' THEN NULL;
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
      'Oberflächenklicktest und Barrierefreiheit im Browser'
    )
  );
END $$;

ALTER FUNCTION public.legal_corpus_purge_selftest() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_purge_selftest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_purge_selftest() TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_purge_selftest() IS
  'Prüft den separaten Purge für archivierte und nie veröffentlichte Akten, die Sperre veröffentlichter nicht archivierter Akten und den Revisionsschutz in einer zurückgerollten Untertransaktion.';
