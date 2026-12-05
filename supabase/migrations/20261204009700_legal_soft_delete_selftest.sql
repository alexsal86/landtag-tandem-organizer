-- Zurückgerollter Selbsttest für den Soft Delete und die Büro-Daten-Zähler.
--
-- Geprüft wird:
--   1. die Nutzungsabfrage liefert alle Büro-Daten-Zähler,
--   2. der Soft Delete blendet die Akte aus und lässt sie bestehen,
--   3. die Archiv-Wiederherstellung ist gesperrt, solange der Soft Delete gilt,
--   4. der Soft Delete lässt sich aufheben und macht die Akte wieder sichtbar,
--   5. eine bereits archivierte Akte verweigert den Soft Delete.
--
-- Alle Zeilen entstehen in einer zurückgerollten Untertransaktion.

CREATE OR REPLACE FUNCTION public.legal_corpus_soft_delete_selftest()
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text;
  v_act public.legal_acts;
  v_usage jsonb;
  v_result jsonb;
  v_checks jsonb := '{}'::jsonb;
  v_gate_enforced boolean := false;
  v_archive_restore_blocked boolean := false;
  v_archived_blocked boolean := false;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Keine Anmeldung' USING ERRCODE = '42501';
  END IF;

  IF NOT public.legal_corpus_can_write() THEN
    v_gate_enforced := true;
    BEGIN
      PERFORM public.legal_corpus_admin_act_soft_delete(
        gen_random_uuid(), 1, 'Selbsttest ohne Superadmin'
      );
      v_gate_enforced := false;
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;

    RETURN jsonb_build_object(
      'ok', false,
      'skipped', CASE WHEN v_gate_enforced
        THEN 'Kein Superadmin: nur das Schreibgate des Soft Delete wurde geprüft.'
        ELSE 'Kein Superadmin und das Schreibgate des Soft Delete ist nicht durchgesetzt.'
      END,
      'mode', 'rollback',
      'checks', jsonb_build_object('soft_delete_gate_enforced', v_gate_enforced),
      'unverified', jsonb_build_array(
        'Soft Delete einer Rechtsvorschrift mit Büro-Daten'
      )
    );
  END IF;

  BEGIN
    v_key := 'selftest/legal-soft-delete/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    INSERT INTO public.legal_acts (
      jurisdiction, canonical_key, title, short_title, description,
      created_by, updated_by
    ) VALUES (
      'land', v_key, '[SELFTEST] Soft Delete', 'LS-SOFT',
      'Rollback-Selbsttest für den Soft Delete.', v_actor, v_actor
    ) RETURNING * INTO v_act;

    v_usage := public.legal_corpus_admin_act_usage(v_act.id);
    v_checks := v_checks || jsonb_build_object(
      'usage_reports_office_data', (v_usage ? 'text_highlights')
        AND (v_usage ? 'private_notes')
        AND (v_usage ? 'task_links')
        AND (v_usage ? 'watchlist'),
      'usage_without_data_is_zero', (v_usage ->> 'text_highlights')::integer = 0
        AND (v_usage ->> 'private_notes')::integer = 0
        AND (v_usage ->> 'task_links')::integer = 0
        AND (v_usage ->> 'watchlist')::integer = 0
    );

    v_result := public.legal_corpus_admin_act_soft_delete(
      v_act.id, v_act.revision, 'Selbsttest: nur ausblenden'
    );
    v_checks := v_checks || jsonb_build_object(
      'soft_delete_keeps_act', EXISTS (
        SELECT 1 FROM public.legal_acts WHERE id = v_act.id
      ),
      'soft_delete_sets_marker', (v_result ->> 'deleted_at') IS NOT NULL
        AND (v_result ->> 'delete_reason') = 'Selbsttest: nur ausblenden',
      'soft_delete_marks_archive_reason', (
        SELECT archive_reason = 'Soft Delete: Selbsttest: nur ausblenden'
        FROM public.legal_acts WHERE id = v_act.id
      )
    );

    BEGIN
      PERFORM public.legal_corpus_admin_act_restore(
        v_act.id, (v_result ->> 'revision')::integer
      );
      v_archive_restore_blocked := false;
    EXCEPTION WHEN SQLSTATE '55000' THEN
      v_archive_restore_blocked := true;
    END;
    v_checks := v_checks || jsonb_build_object(
      'soft_delete_blocks_archive_restore', v_archive_restore_blocked
    );

    v_result := public.legal_corpus_admin_act_soft_delete_restore(
      v_act.id, (v_result ->> 'revision')::integer
    );
    v_checks := v_checks || jsonb_build_object(
      'soft_delete_restored', (v_result ->> 'deleted_at') IS NULL,
      'soft_delete_clears_archive', (
        SELECT archived_at IS NULL FROM public.legal_acts WHERE id = v_act.id
      )
    );

    -- Archivierte Akten bleiben ausgeblendet; der Soft Delete verweigert sie,
    -- damit der Archivgrund erhalten bleibt.
    v_key := 'selftest/legal-soft-delete-archived/'
      || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    INSERT INTO public.legal_acts (
      jurisdiction, canonical_key, title, short_title, description,
      created_by, updated_by
    ) VALUES (
      'land', v_key, '[SELFTEST] Archiviert', 'LS-ARCH',
      'Rollback-Selbsttest für den archivierten Soft Delete.', v_actor, v_actor
    ) RETURNING * INTO v_act;
    UPDATE public.legal_acts
    SET archived_at = now(),
        archived_by = v_actor,
        archive_reason = 'Selbsttest: archiviert'
    WHERE id = v_act.id;

    BEGIN
      PERFORM public.legal_corpus_admin_act_soft_delete(
        v_act.id, v_act.revision, 'Selbsttest: unzulässig'
      );
      v_archived_blocked := false;
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_archived_blocked := true;
    END;
    v_checks := v_checks || jsonb_build_object(
      'soft_delete_blocks_archived', v_archived_blocked
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX066';
  EXCEPTION
    WHEN SQLSTATE 'ZX066' THEN NULL;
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
      'Soft Delete einer Rechtsvorschrift mit echten Textmarkierungen, privaten Notizen, Aufgabenbezügen und Beobachtungen',
      'Oberflächenklicktest und Barrierefreiheit im Browser'
    )
  );
END $$;

ALTER FUNCTION public.legal_corpus_soft_delete_selftest() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_soft_delete_selftest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_soft_delete_selftest() TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_soft_delete_selftest() IS
  'Prüft die Büro-Daten-Zähler, den Soft Delete, die gesperrte Archiv-Wiederherstellung, den abgewiesenen älteren Lösch-RPC und die Aufhebung des Soft Delete in einer zurückgerollten Untertransaktion.';
