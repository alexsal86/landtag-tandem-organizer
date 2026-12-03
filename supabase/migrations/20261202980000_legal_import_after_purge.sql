-- Ein endgültig gelöschter Rechtsakt darf mit demselben Quellstand erneut
-- importiert werden. Der alte Importlauf bleibt als Historie erhalten, gilt
-- aber nicht mehr als aktiver Idempotenz- oder Eindeutigkeitsanker.

ALTER TABLE public.legal_import_runs
  DROP CONSTRAINT IF EXISTS legal_import_runs_status_check;
ALTER TABLE public.legal_import_runs
  ADD CONSTRAINT legal_import_runs_status_check
  CHECK (status IN ('applying', 'applied', 'unchanged', 'conflict', 'failed', 'superseded'));

-- Bestehende Läufe, deren Akte oder Fassung durch einen früheren Purge
-- entfernt wurde, dürfen den neuen Import nicht mehr blockieren.
UPDATE public.legal_import_runs r
SET status = 'superseded'
WHERE r.status IN ('applied', 'unchanged')
  AND (
    r.act_id IS NULL
    OR r.act_version_id IS NULL
    OR NOT EXISTS (SELECT 1 FROM public.legal_acts a WHERE a.id = r.act_id)
    OR NOT EXISTS (SELECT 1 FROM public.legal_act_versions v WHERE v.id = r.act_version_id)
  );

CREATE OR REPLACE FUNCTION public.legal_act_supersede_import_runs()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE public.legal_import_runs
  SET status = 'superseded'
  WHERE act_id = OLD.id
    AND status IN ('applied', 'unchanged');
  RETURN OLD;
END $$;

ALTER FUNCTION public.legal_act_supersede_import_runs() OWNER TO postgres;
DROP TRIGGER IF EXISTS trg_legal_act_supersede_import_runs ON public.legal_acts;
CREATE TRIGGER trg_legal_act_supersede_import_runs
  BEFORE DELETE ON public.legal_acts
  FOR EACH ROW EXECUTE FUNCTION public.legal_act_supersede_import_runs();

COMMENT ON FUNCTION public.legal_act_supersede_import_runs() IS
  'Markiert Importläufe einer gelöschten Akte als ersetzt, damit derselbe Quellstand nach einem Purge erneut importiert werden kann.';

-- Zurückgerollter Selbsttest: derselbe Quellstand wird nach einem Purge
-- erneut importiert, ohne den früheren Lauf als aktiven Idempotenzanker zu
-- verwenden.
CREATE OR REPLACE FUNCTION public.legal_corpus_import_after_purge_selftest()
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text;
  v_payload jsonb;
  v_first jsonb;
  v_second jsonb;
  v_first_act uuid;
  v_first_run uuid;
  v_revision integer;
  v_run_status text;
  v_gate_enforced boolean := false;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Keine Anmeldung' USING ERRCODE = '42501';
  END IF;

  IF NOT public.legal_corpus_can_write() THEN
    BEGIN
      PERFORM public.legal_corpus_admin_act_purge(gen_random_uuid(), 1, true);
    EXCEPTION WHEN SQLSTATE '42501' THEN
      v_gate_enforced := true;
    END;
    RETURN jsonb_build_object(
      'ok', false,
      'skipped', CASE WHEN v_gate_enforced
        THEN 'Kein Superadmin: nur das Schreibgate des Re-Imports wurde geprüft.'
        ELSE 'Kein Superadmin und das Schreibgate des Re-Imports ist nicht durchgesetzt.'
      END,
      'mode', 'rollback',
      'checks', jsonb_build_object('purge_gate_enforced', v_gate_enforced),
      'unverified', jsonb_build_array('Re-Import nach endgültigem Löschen')
    );
  END IF;

  BEGIN
    v_key := 'selftest/legal-import-after-purge/'
      || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    v_payload := public.legal_import_test_payload(
      v_key, repeat('8', 64), 'Synthetischer Re-Import nach einem Purge.'
    );

    v_first := public.legal_corpus_import(
      v_payload, repeat('8', 64), false, 'selftest-import-after-purge'
    );
    v_first_act := (v_first #>> '{act,id}')::uuid;
    v_first_run := (v_first ->> 'run_id')::uuid;
    v_checks := v_checks || jsonb_build_object(
      'import_created_before_purge', v_first ->> 'status' = 'create'
    );

    SELECT revision INTO v_revision
    FROM public.legal_acts WHERE id = v_first_act;
    PERFORM public.legal_corpus_admin_act_purge(v_first_act, v_revision, true);

    SELECT status INTO v_run_status
    FROM public.legal_import_runs WHERE id = v_first_run;
    v_checks := v_checks || jsonb_build_object(
      'purge_supersedes_import_run', v_run_status = 'superseded'
    );

    v_second := public.legal_corpus_import(
      v_payload, repeat('8', 64), false, 'selftest-import-after-purge'
    );
    v_checks := v_checks || jsonb_build_object(
      'reimport_creates_new_act', v_second ->> 'status' = 'create'
        AND (v_second #>> '{act,id}') IS DISTINCT FROM v_first_act::text,
      'reimport_uses_new_run', (v_second ->> 'run_id') IS DISTINCT FROM v_first_run::text,
      'reimport_leaves_one_act', (
        SELECT count(*) = 1 FROM public.legal_acts WHERE canonical_key = v_key
      )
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

ALTER FUNCTION public.legal_corpus_import_after_purge_selftest() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_import_after_purge_selftest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_import_after_purge_selftest() TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_import_after_purge_selftest() IS
  'Prüft in einer zurückgerollten Untertransaktion, dass ein endgültig gelöschter Rechtsakt mit demselben Quellstand erneut importiert werden kann.';
