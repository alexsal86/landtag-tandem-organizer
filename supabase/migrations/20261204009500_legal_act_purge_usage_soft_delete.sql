-- F-03: Der Purge einer Rechtsvorschrift zählt auch Textmarkierungen,
-- private Notizen, Aufgabenbezüge und Beobachtungen der Büros und verlangt
-- dafür eine ausdrückliche Bestätigung. Alternativ bleibt die Akte mit allen
-- Büro-Daten erhalten und wird nur ausgeblendet (Soft Delete); erst der Purge
-- entfernt sie endgültig.
--
-- Bisher kaskadierten law_text_highlights, law_private_notes, law_task_links
-- und legal_watchlist stillschweigend mit der Akte. Der revisionsgebundene
-- Lösch-RPC wurde bereits in 20261202950000 durch eine bestätigungspflichtige
-- Fassung ersetzt; er bleibt unverändert.

ALTER TABLE public.legal_acts
  ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS deleted_by uuid,
  ADD COLUMN IF NOT EXISTS delete_reason text;

ALTER TABLE public.legal_acts
  DROP CONSTRAINT IF EXISTS legal_acts_delete_pair_check,
  DROP CONSTRAINT IF EXISTS legal_acts_delete_reason_check;
ALTER TABLE public.legal_acts
  ADD CONSTRAINT legal_acts_delete_pair_check
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL)),
  ADD CONSTRAINT legal_acts_delete_reason_check
    CHECK (
      deleted_at IS NULL
      OR (
        delete_reason IS NOT NULL
        AND delete_reason = btrim(delete_reason)
        AND length(delete_reason) BETWEEN 3 AND 500
        AND delete_reason !~ '[[:cntrl:]]'
      )
    );

CREATE INDEX IF NOT EXISTS legal_acts_deleted_idx
  ON public.legal_acts (deleted_at)
  WHERE deleted_at IS NOT NULL;

COMMENT ON COLUMN public.legal_acts.deleted_at IS
  'Soft Delete: Die Akte bleibt mit Fassungen, Normen und allen Büro-Daten erhalten und ist nur aus Katalog und Suche ausgeblendet; erst der Purge löscht endgültig.';
COMMENT ON COLUMN public.legal_acts.delete_reason IS
  'Begründung des Soft Delete; beim Wiederherstellen wird sie geleert.';

-- ---------------------------------------------------------------------------
-- 1. Nutzungszähler um Büro-Daten ergänzen
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_usage(p_act uuid)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_links integer := 0;
  v_tenants integer := 0;
  v_questions integer := 0;
  v_comments integer := 0;
  v_proceedings integer := 0;
  v_provision_notes integer := 0;
  v_faction_notes integer := 0;
  v_text_highlights integer := 0;
  v_private_notes integer := 0;
  v_task_links integer := 0;
  v_watchlist integer := 0;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.legal_acts WHERE id = p_act) THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift existiert nicht.' USING ERRCODE = '23503';
  END IF;

  SELECT count(DISTINCT l.id)::integer,
         count(DISTINCT l.tenant_id)::integer,
         count(DISTINCT l.question_id)::integer
  INTO v_links, v_tenants, v_questions
  FROM public.knowledge_law_links l
  WHERE l.legal_act_id = p_act;

  SELECT count(DISTINCT c.id)::integer INTO v_comments
  FROM public.knowledge_law_links l
  JOIN public.knowledge_question_comments c
    ON c.question_id = l.question_id AND c.tenant_id = l.tenant_id
  WHERE l.legal_act_id = p_act;

  SELECT count(*)::integer INTO v_proceedings
  FROM public.law_proceedings lp
  WHERE lp.legal_act_id = p_act;

  SELECT count(*)::integer INTO v_provision_notes
  FROM public.law_provision_notes n
  WHERE n.act_id = p_act;

  SELECT count(*)::integer INTO v_faction_notes
  FROM public.law_fraktion_notes n
  WHERE n.act_id = p_act;

  SELECT count(*)::integer INTO v_text_highlights
  FROM public.law_text_highlights h
  WHERE h.act_id = p_act;

  SELECT count(*)::integer INTO v_private_notes
  FROM public.law_private_notes n
  WHERE n.act_id = p_act;

  SELECT count(*)::integer INTO v_task_links
  FROM public.law_task_links t
  WHERE t.act_id = p_act;

  SELECT count(*)::integer INTO v_watchlist
  FROM public.legal_watchlist w
  WHERE w.legal_act_id = p_act;

  RETURN jsonb_build_object(
    'links', v_links,
    'tenants', v_tenants,
    'questions', v_questions,
    'comments', v_comments,
    'proceedings', v_proceedings,
    'provision_notes', v_provision_notes,
    'faction_notes', v_faction_notes,
    'text_highlights', v_text_highlights,
    'private_notes', v_private_notes,
    'task_links', v_task_links,
    'watchlist', v_watchlist
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_usage(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_usage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_usage(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_usage(uuid) IS
  'Zählt Wissensbezüge, Büros, Fragen, Anmerkungen, Vorgänge, Notizen, Textmarkierungen, Aufgabenbezüge und Beobachtungen eines zentralen Rechtsakts.';

-- ---------------------------------------------------------------------------
-- 2. Purge: Büro-Daten nur nach ausdrücklicher Bestätigung löschen
-- ---------------------------------------------------------------------------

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

  IF v_act.archived_at IS NULL
     AND v_act.ever_published THEN
    RAISE EXCEPTION 'Endgültiges Löschen ist nur für archivierte oder nie veröffentlichte Rechtsvorschriften zulässig. Bitte die Akte zuerst archivieren.'
      USING ERRCODE = '55000';
  END IF;

  v_usage := public.legal_corpus_admin_act_usage(p_act);
  IF (
    (v_usage ->> 'links')::integer > 0
    OR (v_usage ->> 'questions')::integer > 0
    OR (v_usage ->> 'comments')::integer > 0
    OR (v_usage ->> 'proceedings')::integer > 0
    OR (v_usage ->> 'provision_notes')::integer > 0
    OR (v_usage ->> 'faction_notes')::integer > 0
    OR (v_usage ->> 'text_highlights')::integer > 0
    OR (v_usage ->> 'private_notes')::integer > 0
    OR (v_usage ->> 'task_links')::integer > 0
    OR (v_usage ->> 'watchlist')::integer > 0
  ) AND NOT coalesce(p_acknowledge_usage, false) THEN
    RAISE EXCEPTION 'Zu dieser Rechtsvorschrift bestehen Wissensbezüge, Anmerkungen, Notizen, Textmarkierungen, private Notizen, Aufgabenbezüge, Beobachtungen oder Vorgänge. Bitte die Warnung ausdrücklich bestätigen.'
      USING ERRCODE = '55000';
  END IF;

  SELECT count(*)::integer INTO v_versions
  FROM public.legal_act_versions WHERE act_id = p_act;
  SELECT count(*)::integer INTO v_provisions
  FROM public.legal_provisions WHERE act_id = p_act;
  SELECT count(*)::integer INTO v_provision_versions
  FROM public.legal_provision_versions WHERE act_id = p_act;

  PERFORM set_config('legal.admin_purge', 'on', true);

  -- Fragen und Antworten der Büros bleiben erhalten; nur der Gesetzesbezug
  -- entfällt mit dem endgültig gelöschten Text. Die betroffenen Fragen
  -- erhalten dieselbe Revisions- und Metadatenspur wie beim einzelnen Entfernen.
  UPDATE public.knowledge_questions AS question
  SET revision = question.revision + 1,
      metadata_revision = question.metadata_revision + 1,
      metadata_event = 'law_link_removed',
      metadata_note = NULL,
      updated_at = now(),
      updated_by = coalesce(auth.uid(), question.updated_by)
  WHERE EXISTS (
    SELECT 1 FROM public.knowledge_law_links AS link
    WHERE link.question_id = question.id
      AND link.tenant_id = question.tenant_id
      AND link.legal_act_id = p_act
      AND link.superseded_at IS NULL
  );

  DELETE FROM public.knowledge_law_links WHERE legal_act_id = p_act;
  GET DIAGNOSTICS v_links_released = ROW_COUNT;

  -- Textmarkierungen, private Notizen, Aufgabenbezüge und Beobachtungen
  -- wurden oben bestätigt und kaskadieren mit der Akte.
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
    'questions', (v_usage ->> 'questions')::integer,
    'comments', (v_usage ->> 'comments')::integer,
    'proceedings', (v_usage ->> 'proceedings')::integer,
    'provision_notes', (v_usage ->> 'provision_notes')::integer,
    'faction_notes', (v_usage ->> 'faction_notes')::integer,
    'text_highlights', (v_usage ->> 'text_highlights')::integer,
    'private_notes', (v_usage ->> 'private_notes')::integer,
    'task_links', (v_usage ->> 'task_links')::integer,
    'watchlist', (v_usage ->> 'watchlist')::integer
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) IS
  'Entfernt eine archivierte oder nie veröffentlichte Rechtsvorschrift endgültig; Textmarkierungen, private Notizen, Aufgabenbezüge und Beobachtungen werden gezählt und nur nach Bestätigung gelöscht; Fragen bleiben erhalten; nur Superadmin.';

-- ---------------------------------------------------------------------------
-- 3. Soft Delete: Akte und Büro-Daten bleiben erhalten
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_soft_delete(
  p_act uuid,
  p_revision integer,
  p_reason text
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_usage jsonb;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;
  IF length(v_reason) NOT BETWEEN 3 AND 500 OR v_reason ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Bitte eine Begründung mit 3–500 Zeichen ohne Steuerzeichen angeben.'
      USING ERRCODE = '22023';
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
  IF v_act.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift ist bereits archiviert. Der Soft Delete ist nur für sichtbare Akten gedacht; sonst zuerst wiederherstellen oder endgültig löschen.'
      USING ERRCODE = '22023';
  END IF;
  IF v_act.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift ist bereits per Soft Delete ausgeblendet.'
      USING ERRCODE = '55000';
  END IF;

  v_usage := public.legal_corpus_admin_act_usage(p_act);

  -- Der Soft Delete blendet die Akte aus, ohne etwas zu löschen: Er setzt den
  -- Sichtbarkeitsmarker, den Katalog, Suche und Verknüpfungsauswahl wie eine
  -- Archivierung behandeln. Die Begründung steht in delete_reason; der
  -- Archivgrund verlangt einen Wert und wird mit „Soft Delete: “ markiert,
  -- damit „archiviert“ und „ausgeblendet“ unterscheidbar bleiben. Alle
  -- Fassungen, Normen und Büro-Daten bleiben unverändert bestehen.
  UPDATE public.legal_acts
  SET deleted_at = now(),
      deleted_by = auth.uid(),
      delete_reason = v_reason,
      archived_at = now(),
      archived_by = auth.uid(),
      archive_reason = left('Soft Delete: ' || v_reason, 500),
      updated_at = now(),
      updated_by = auth.uid(),
      revision = revision + 1
  WHERE id = p_act
  RETURNING * INTO v_act;

  RETURN jsonb_build_object(
    'id', v_act.id,
    'canonical_key', v_act.canonical_key,
    'title', v_act.title,
    'deleted_at', v_act.deleted_at,
    'deleted_by', v_act.deleted_by,
    'delete_reason', v_act.delete_reason,
    'archived_at', v_act.archived_at,
    'revision', v_act.revision,
    'text_highlights', (v_usage ->> 'text_highlights')::integer,
    'private_notes', (v_usage ->> 'private_notes')::integer,
    'task_links', (v_usage ->> 'task_links')::integer,
    'watchlist', (v_usage ->> 'watchlist')::integer
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_soft_delete(uuid, integer, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_soft_delete(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_soft_delete(uuid, integer, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_soft_delete(uuid, integer, text) IS
  'Blendet eine zentrale Rechtsvorschrift aus und behält Fassungen, Normen, Textmarkierungen, private Notizen, Aufgabenbezüge und Beobachtungen; die Archivierung bleibt bestehen; nur Superadmin.';

CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_soft_delete_restore(
  p_act uuid,
  p_revision integer
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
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
  IF v_act.deleted_at IS NULL THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift ist nicht per Soft Delete ausgeblendet.'
      USING ERRCODE = '22023';
  END IF;

  -- Die von diesem Soft Delete gesetzte Ausblendung fällt mit; die Akte
  -- erscheint wieder in Katalog und Suche. Archivierte Akten sind vom Soft
  -- Delete ausgeschlossen, damit kein früherer Archivgrund verloren geht.
  UPDATE public.legal_acts
  SET deleted_at = NULL,
      deleted_by = NULL,
      delete_reason = NULL,
      archived_at = NULL,
      archived_by = NULL,
      archive_reason = NULL,
      updated_at = now(),
      updated_by = auth.uid(),
      revision = revision + 1
  WHERE id = p_act
  RETURNING * INTO v_act;

  RETURN jsonb_build_object(
    'id', v_act.id,
    'deleted_at', v_act.deleted_at,
    'archived_at', v_act.archived_at,
    'revision', v_act.revision
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_soft_delete_restore(uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_soft_delete_restore(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_soft_delete_restore(uuid, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_soft_delete_restore(uuid, integer) IS
  'Hebt den Soft Delete samt der von ihm gesetzten Ausblendung auf; die Akte erscheint wieder in Katalog und Suche; nur Superadmin.';

-- ---------------------------------------------------------------------------
-- 4. Ausgeblendete Akten bleiben gesperrt
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_restore(
  p_act uuid,
  p_revision integer
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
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
  IF v_act.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift ist per Soft Delete ausgeblendet. Bitte zuerst den Soft Delete aufheben.'
      USING ERRCODE = '55000';
  END IF;
  IF v_act.archived_at IS NULL THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift ist nicht archiviert.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.legal_acts
  SET archived_at = NULL,
      archived_by = NULL,
      archive_reason = NULL,
      updated_at = now(),
      updated_by = auth.uid(),
      revision = revision + 1
  WHERE id = p_act
  RETURNING * INTO v_act;

  RETURN jsonb_build_object(
    'id', v_act.id,
    'archived_at', v_act.archived_at,
    'archived_by', v_act.archived_by,
    'archive_reason', v_act.archive_reason,
    'revision', v_act.revision
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_restore(uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_restore(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_restore(uuid, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_restore(uuid, integer) IS
  'Stellt eine archivierte zentrale Rechtsvorschrift wieder her, ohne Fassungen oder Prüfstatus zu verändern; ein Soft Delete muss zuerst aufgehoben werden; nur Superadmin.';

CREATE OR REPLACE FUNCTION public.legal_act_version_archived_guard()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_archived_at timestamp with time zone;
  v_deleted_at timestamp with time zone;
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT archived_at, deleted_at
    INTO v_archived_at, v_deleted_at
    FROM public.legal_acts
    WHERE id = NEW.act_id;
    IF v_archived_at IS NOT NULL OR v_deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'Archivierte oder ausgeblendete Rechtsvorschriften können keine neuen oder geänderten Fassungen erhalten. Bitte zuerst wiederherstellen.'
        USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION public.legal_act_version_archived_guard() OWNER TO postgres;
DROP TRIGGER IF EXISTS trg_legal_act_version_archived_guard ON public.legal_act_versions;
CREATE TRIGGER trg_legal_act_version_archived_guard
  BEFORE INSERT OR UPDATE ON public.legal_act_versions
  FOR EACH ROW EXECUTE FUNCTION public.legal_act_version_archived_guard();
