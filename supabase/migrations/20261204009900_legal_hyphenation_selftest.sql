-- Zurückgerollter Selbsttest der Worttrennungskorrektur.
--
-- Geprüft wird:
--   1. der Scan findet alle vier Trennartefakte im gespeicherten Bestand,
--   2. die Korrektur einer unveröffentlichten Fassung ändert in place nur den
--      Wortlaut und behält Normidentität und Fassungsbezug,
--   3. jede Korrektur setzt die fachliche Prüfung zurück,
--   4. eine veröffentlichte Fassung bleibt unverändert; die Korrektur entsteht
--      als neue unveröffentlichte Korrekturfassung mit derselben Normidentität,
--   5. das Protokoll ist append-only und zählt beide Vorgänge,
--   6. das Schreibgate verweigert reguläre Nutzer.
--
-- Alle Zeilen entstehen in einer zurückgerollten Untertransaktion.

CREATE OR REPLACE FUNCTION public.legal_corpus_hyphenation_selftest()
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_checks jsonb := '{}'::jsonb;
  v_key text;
  v_act public.legal_acts;
  v_version public.legal_act_versions;
  v_provision public.legal_provisions;
  v_pv public.legal_provision_versions;
  v_scan_reasons text[];
  v_scan_count integer;
  v_result jsonb;
  v_corrected public.legal_provision_versions;
  v_published public.legal_act_versions;
  v_published_result jsonb;
  v_draft_id uuid;
  v_draft public.legal_provision_versions;
  v_reports integer;
  v_original_text text;
  v_gate_enforced boolean := false;
  v_ok boolean := false;
  v_defective text := 'Die Verfassungsän derung gilt; Geltung für Baden- Württemberg; Die Regel gilt in BadenWürttemberg; Fortsetzung folgt auf der nächs-';
  v_clean text := 'Die Verfassungsänderung gilt für Baden-Württemberg; Fortsetzung folgt auf der nächsten Seite.';
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Keine Anmeldung' USING ERRCODE = '42501';
  END IF;

  IF NOT public.legal_corpus_can_write() THEN
    BEGIN
      PERFORM public.legal_corpus_hyphenation_scan(1, 0, true, NULL);
      v_gate_enforced := false;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      v_gate_enforced := true;
    END;

    RETURN jsonb_build_object(
      'ok', false,
      'skipped', CASE WHEN v_gate_enforced
        THEN 'Kein Superadmin: nur das Schreibgate des Trennfehler-Scans wurde geprüft.'
        ELSE 'Kein Superadmin und das Schreibgate des Trennfehler-Scans ist nicht durchgesetzt.'
      END,
      'mode', 'rollback',
      'checks', jsonb_build_object('hyphenation_gate_enforced', v_gate_enforced),
      'unverified', jsonb_build_array('Trennfehler-Korrektur an veröffentlichten Fassungen')
    );
  END IF;

  BEGIN
    v_key := 'selftest/legal-hyphenation/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    INSERT INTO public.legal_acts (
      jurisdiction, canonical_key, title, short_title, description,
      created_by, updated_by
    ) VALUES (
      'land', v_key || '/act', '[SELFTEST] Worttrennung', 'LS-TRENN',
      'Rollback-Selbsttest für die Worttrennungskorrektur.', v_actor, v_actor
    ) RETURNING * INTO v_act;

    INSERT INTO public.legal_act_versions (
      act_id, version_kind, version_label, status, completeness,
      valid_from, source_key, content_hash, verification_status,
      imported_at, imported_by
    ) VALUES (
      v_act.id, 'consolidated', 'Synthetische Fassung 2026', 'in_force', 'complete',
      '2020-01-01', v_key || '/version', repeat('a', 64), 'unverified',
      now(), v_actor
    ) RETURNING * INTO v_version;

    INSERT INTO public.legal_provisions (act_id, canonical_key, provision_type, created_by)
    VALUES (v_act.id, v_key || '/paragraph-1', 'paragraph', v_actor)
    RETURNING * INTO v_provision;

    INSERT INTO public.legal_provision_versions (
      act_id, act_version_id, provision_id, label, heading, text_content,
      text_format, sort_order, status, change_type, completeness,
      valid_from, source_key, content_hash, verification_status,
      imported_at, imported_by
    ) VALUES (
      v_act.id, v_version.id, v_provision.id, '§ 1', 'Worttrennung', v_defective,
      'plain', 0, 'in_force', 'original', 'complete',
      '2020-01-01', v_key || '/version', public.legal_admin_provision_hash('§ 1', 'Worttrennung', v_defective),
      'unverified', now(), v_actor
    ) RETURNING * INTO v_pv;

    SELECT array_agg(DISTINCT scan.issue), count(*)
    INTO v_scan_reasons, v_scan_count
    FROM public.legal_corpus_hyphenation_scan(200, 0, true, NULL) AS scan
    WHERE scan.version_id = v_version.id;

    v_checks := v_checks || jsonb_build_object(
      'scan_finds_all_issues', v_scan_count >= 4
        AND v_scan_reasons @> ARRAY[
          'hyphenation_space',
          'hyphenation_missing',
          'hyphenation_split_word',
          'hyphenation_dangling'
        ],
      'scan_filters_reason', EXISTS (
        SELECT 1
        FROM public.legal_corpus_hyphenation_scan(200, 0, true, 'hyphenation_split_word') AS filtered
        WHERE filtered.version_id = v_version.id
          AND filtered.issue = 'hyphenation_split_word'
      ),
      'scan_ignores_published_filter', NOT EXISTS (
        SELECT 1
        FROM public.legal_corpus_hyphenation_scan(200, 0, false, NULL) AS published_only
        WHERE published_only.version_id = v_version.id
      ),
      'provision_read_exposes_text', (
        public.legal_corpus_hyphenation_provision(v_pv.id) ->> 'text_content'
      ) = v_defective
    );

    v_result := public.legal_corpus_hyphenation_correct(
      v_pv.id, v_pv.revision, v_clean, 'Selbsttest: getrennte Wörter zusammenführen'
    );
    SELECT * INTO v_corrected FROM public.legal_provision_versions WHERE id = v_pv.id;

    v_checks := v_checks || jsonb_build_object(
      'correction_applied_in_place', (v_result ->> 'applied')::boolean
        AND NOT (v_result ->> 'published_source')::boolean
        AND (v_result ->> 'correction_version_id') IS NULL,
      'correction_keeps_provision_identity', v_corrected.provision_id = v_pv.provision_id
        AND v_corrected.act_version_id = v_version.id
        AND (v_result ->> 'canonical_key') = v_provision.canonical_key,
      'correction_rewrites_text_only', v_corrected.text_content = v_clean
        AND v_corrected.heading IS NOT DISTINCT FROM v_pv.heading
        AND v_corrected.label = v_pv.label,
      'correction_resets_verification', v_corrected.verification_status = 'unverified'
        AND (
          SELECT verification_status FROM public.legal_act_versions WHERE id = v_version.id
        ) = 'unverified',
      'correction_bumps_revision', v_corrected.revision = v_pv.revision + 1,
      'corrected_text_is_clean', NOT EXISTS (
        SELECT 1
        FROM public.legal_corpus_hyphenation_scan(200, 0, true, NULL) AS scan
        WHERE scan.provision_version_id = v_corrected.id
      )
    );

    v_result := public.legal_corpus_hyphenation_correct(
      v_corrected.id, v_corrected.revision, v_clean, 'Selbsttest: Wiederholung ohne Änderung'
    );
    v_checks := v_checks || jsonb_build_object(
      'repeat_correction_is_idempotent', (v_result ->> 'unchanged')::boolean
        AND NOT (v_result ->> 'applied')::boolean
    );

    -- Der PGlite-Harness führt die ältere Admin-Migration nicht ein; dort
    -- entfällt nur die Sichtprüfung, die Veröffentlichung bleibt gleich.
    IF to_regprocedure('public.legal_corpus_admin_verify(uuid, text, text)') IS NOT NULL THEN
      PERFORM public.legal_corpus_admin_verify(v_version.id, 'verified', 'Selbsttest: geprüft');
    END IF;
    v_published := public.legal_act_version_publish(v_version.id);
    v_checks := v_checks || jsonb_build_object(
      'publish_for_review_path', v_published.is_published
    );

    v_original_text := v_corrected.text_content;
    v_published_result := public.legal_corpus_hyphenation_correct(
      v_corrected.id,
      (SELECT revision FROM public.legal_provision_versions WHERE id = v_corrected.id),
      v_clean || ' Ergänzung der Prüfung.',
      'Selbsttest: veröffentlichte Fassung korrigieren'
    );
    v_draft_id := (v_published_result ->> 'correction_version_id')::uuid;

    SELECT * INTO v_draft
    FROM public.legal_provision_versions
    WHERE act_version_id = v_draft_id
      AND provision_id = v_provision.id;

    v_checks := v_checks || jsonb_build_object(
      'published_source_stays_unchanged', (
        SELECT text_content FROM public.legal_provision_versions WHERE id = v_corrected.id
      ) = v_original_text,
      'published_correction_creates_draft', v_draft_id IS NOT NULL
        AND NOT (v_published_result ->> 'applied')::boolean
        AND (v_published_result ->> 'published_source')::boolean,
      'draft_is_unpublished', (
        SELECT NOT is_published FROM public.legal_act_versions WHERE id = v_draft_id
      ),
      'draft_keeps_norm_identity', v_draft.provision_id = v_provision.id
        AND (SELECT canonical_key FROM public.legal_provisions WHERE id = v_draft.provision_id)
          = v_provision.canonical_key,
      'draft_contains_correction', v_draft.text_content = v_clean || ' Ergänzung der Prüfung.'
    );

    SELECT count(*) INTO v_reports
    FROM public.legal_hyphenation_reports
    WHERE act_id = v_act.id;

    v_checks := v_checks || jsonb_build_object(
      'report_is_append_only', v_reports = 2,
      'report_links_correction_version', EXISTS (
        SELECT 1
        FROM public.legal_hyphenation_reports r
        WHERE r.act_id = v_act.id AND r.correction_version_id = v_draft_id
      )
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX067';
  EXCEPTION
    WHEN SQLSTATE 'ZX067' THEN NULL;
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
      'Browser-Klicktest der Korrekturmaske',
      'Trennfehler in realen amtlichen PDFs außerhalb der synthetischen Fassung'
    )
  );
END $$;

ALTER FUNCTION public.legal_corpus_hyphenation_selftest() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_hyphenation_selftest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_hyphenation_selftest() TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_hyphenation_selftest() IS
  'Prüft Scan, Korrektur in place, idempotente Wiederholung, Korrekturfassung veröffentlichter Fassungen, Identitätserhalt, PrüfungsrückSetzung und das append-only-Protokoll in einer zurückgerollten Untertransaktion.';
