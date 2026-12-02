-- Lebenszyklus der Gesetzeszuordnungen über den gesamten Wissensablauf.
--
-- 1. Zuordnungen gehören zu jeder aktiven Wissensfrage, auch wenn sie noch
--    unbeantwortet ist. Archivierte und zusammengeführte Fragen bleiben
--    gesperrt; ihre Zuordnungen bleiben lesbar.
-- 2. Beim Zusammenführen werden fehlende Zuordnungen als Kopie auf die
--    Zielfrage übernommen und identische Kombinationen dedupliziert. Die
--    Quellzeilen werden nicht gelöscht, sondern als übernommen markiert
--    (superseded_at/superseded_by_link_id). Dadurch bleiben die historischen
--    Zuordnungen des Quelleintrags samt Zielbezug nachvollziehbar.
-- 3. Beim Wiederherstellen einer zusammengeführten Frage werden deren
--    Zuordnungen wieder aktiv. Nur die vom Zusammenführen selbst erzeugten,
--    unveränderten Kopien auf einer weiterhin aktiven Zielfrage werden dabei
--    entfernt. Bearbeitete Kopien und Kopien auf bereits wieder archivierten
--    Zwischenzielen bleiben erhalten, damit kein Wissen verloren geht.
-- 4. Das bestehende Limit von 100 Zuordnungen je Wissenseintrag wird in der
--    Datenbank durchgesetzt. Ein Überschreiten bricht den gesamten Schreibpfad
--    (auch das Zusammenführen) atomar ab.
--
-- RLS, Revisionsschutz und Rechte bleiben unverändert: authenticated liest nur,
-- geschrieben wird ausschließlich über die SECURITY-DEFINER-RPCs.

-- Herkunft und Ablösung einer Zuordnung. Beide Verweise zeigen auf Zeilen
-- derselben Tabelle; beim Löschen einer Zielzeile bleibt die Quelle erhalten.
ALTER TABLE public.knowledge_law_links
  ADD COLUMN IF NOT EXISTS superseded_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS superseded_by_link_id uuid
    REFERENCES public.knowledge_law_links(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS transferred_from_link_id uuid
    REFERENCES public.knowledge_law_links(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS knowledge_law_links_active_question_idx
  ON public.knowledge_law_links (tenant_id, question_id)
  WHERE superseded_at IS NULL;

CREATE INDEX IF NOT EXISTS knowledge_law_links_transferred_idx
  ON public.knowledge_law_links (transferred_from_link_id)
  WHERE transferred_from_link_id IS NOT NULL;

-- Ein Wissenseintrag trägt höchstens 100 aktive Gesetzesbezüge. Die Sperre
-- serialisiert parallele Anlagen je Frage; ein Verstoß rollt den auslösenden
-- Schreibpfad vollständig zurück.
CREATE OR REPLACE FUNCTION public.knowledge_law_links_enforce_limit()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_active integer;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended('knowledge-law-links:' || NEW.question_id::text, 0)
  );
  -- Eine identische Zuordnung läuft in den Unique-Konflikt und zählt nicht
  -- gegen das Limit; die Prüfung bleibt auch bei ON CONFLICT DO NOTHING
  -- wiederholbar.
  IF EXISTS (
    SELECT 1 FROM public.knowledge_law_links
    WHERE tenant_id = NEW.tenant_id
      AND question_id = NEW.question_id
      AND law_id = NEW.law_id
      AND provision_reference IS NOT DISTINCT FROM NEW.provision_reference
      AND legal_as_of IS NOT DISTINCT FROM NEW.legal_as_of
  ) THEN
    RETURN NEW;
  END IF;
  SELECT count(*) INTO v_active
  FROM public.knowledge_law_links
  WHERE tenant_id = NEW.tenant_id
    AND question_id = NEW.question_id
    AND superseded_at IS NULL;
  IF v_active >= 100 THEN
    RAISE EXCEPTION 'Ein Wissenseintrag kann höchstens 100 Gesetzesbezüge tragen. Bitte zuerst Bezüge entfernen.'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION public.knowledge_law_links_enforce_limit() OWNER TO postgres;

DROP TRIGGER IF EXISTS knowledge_law_links_limit ON public.knowledge_law_links;
CREATE TRIGGER knowledge_law_links_limit
  BEFORE INSERT ON public.knowledge_law_links
  FOR EACH ROW EXECUTE FUNCTION public.knowledge_law_links_enforce_limit();

-- Anlegen: aktive Frage genügt, eine Antwort ist nicht mehr erforderlich.
CREATE OR REPLACE FUNCTION public.knowledge_law_link_create(
  p_question uuid,
  p_law uuid,
  p_expected_revision integer,
  p_provision_reference text DEFAULT NULL,
  p_legal_as_of date DEFAULT NULL
) RETURNS public.knowledge_law_links
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  q public.knowledge_questions;
  l public.laws;
  v_provision text := nullif(btrim(coalesce(p_provision_reference, '')), '');
  v_result public.knowledge_law_links;
BEGIN
  SELECT * INTO q
  FROM public.knowledge_questions
  WHERE id = p_question
  FOR UPDATE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(q.tenant_id, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;
  IF q.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Die Frage wurde inzwischen geändert.' USING ERRCODE = 'PT409';
  END IF;
  IF q.archived_at IS NOT NULL OR q.merged_into IS NOT NULL THEN
    RAISE EXCEPTION 'Gesetzeszuordnungen gehören zu einer aktiven Wissensfrage.' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Die Normangabe darf höchstens 200 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO l
  FROM public.laws
  WHERE id = p_law AND tenant_id = q.tenant_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF l.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archivierte Gesetze können nicht neu zugeordnet werden.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.knowledge_law_links (
    tenant_id, law_id, question_id, provision_reference, legal_as_of, created_by
  ) VALUES (
    q.tenant_id, l.id, q.id, v_provision, p_legal_as_of, auth.uid()
  )
  RETURNING * INTO v_result;

  UPDATE public.knowledge_questions
  SET revision = revision + 1,
      metadata_revision = metadata_revision + 1,
      metadata_event = 'law_link_created',
      metadata_note = NULL,
      updated_at = now(),
      updated_by = auth.uid()
  WHERE id = q.id;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Diese Gesetzeszuordnung existiert bereits.' USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.knowledge_law_link_create(uuid, uuid, integer, text, date) OWNER TO postgres;

-- Ändern: auch für unbeantwortete aktive Fragen; übernommene Quellzeilen sind
-- unveränderlich und nur noch im Verlauf sichtbar.
CREATE OR REPLACE FUNCTION public.knowledge_law_link_update(
  p_link uuid,
  p_expected_revision integer,
  p_law uuid,
  p_provision_reference text DEFAULT NULL,
  p_legal_as_of date DEFAULT NULL
) RETURNS public.knowledge_law_links
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_link public.knowledge_law_links;
  q public.knowledge_questions;
  l public.laws;
  v_provision text := nullif(btrim(coalesce(p_provision_reference, '')), '');
  v_result public.knowledge_law_links;
BEGIN
  SELECT * INTO v_link
  FROM public.knowledge_law_links
  WHERE id = p_link
  FOR UPDATE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_link.tenant_id, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO q
  FROM public.knowledge_questions
  WHERE id = v_link.question_id AND tenant_id = v_link.tenant_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;
  IF q.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Die Frage wurde inzwischen geändert.' USING ERRCODE = 'PT409';
  END IF;
  IF v_link.superseded_at IS NOT NULL THEN
    RAISE EXCEPTION 'Diese Zuordnung wurde beim Zusammenführen in die Zielfrage übernommen und ist nur noch im Verlauf sichtbar.' USING ERRCODE = '22023';
  END IF;
  IF q.archived_at IS NOT NULL OR q.merged_into IS NOT NULL THEN
    RAISE EXCEPTION 'Gesetzeszuordnungen gehören zu einer aktiven Wissensfrage.' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Die Normangabe darf höchstens 200 Zeichen lang sein und darf keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO l
  FROM public.laws
  WHERE id = p_law AND tenant_id = q.tenant_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF l.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archivierte Gesetze können nicht neu zugeordnet werden.' USING ERRCODE = '22023';
  END IF;

  IF v_link.law_id = l.id
     AND v_link.provision_reference IS NOT DISTINCT FROM v_provision
     AND v_link.legal_as_of IS NOT DISTINCT FROM p_legal_as_of THEN
    RETURN v_link;
  END IF;

  UPDATE public.knowledge_law_links
  SET law_id = l.id,
      provision_reference = v_provision,
      legal_as_of = p_legal_as_of
  WHERE id = v_link.id
  RETURNING * INTO v_result;

  UPDATE public.knowledge_questions
  SET revision = revision + 1,
      metadata_revision = metadata_revision + 1,
      metadata_event = 'law_link_updated',
      metadata_note = NULL,
      updated_at = now(),
      updated_by = auth.uid()
  WHERE id = q.id;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Diese Gesetzeszuordnung existiert bereits.' USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.knowledge_law_link_update(uuid, integer, uuid, text, date) OWNER TO postgres;

-- Entfernen: aktive Frage genügt; übernommene Quellzeilen bleiben als
-- historischer Nachweis erhalten.
CREATE OR REPLACE FUNCTION public.knowledge_law_link_remove(
  p_link uuid,
  p_expected_revision integer
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_link public.knowledge_law_links;
  q public.knowledge_questions;
BEGIN
  SELECT * INTO v_link
  FROM public.knowledge_law_links
  WHERE id = p_link
  FOR UPDATE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_link.tenant_id, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO q
  FROM public.knowledge_questions
  WHERE id = v_link.question_id AND tenant_id = v_link.tenant_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;
  IF q.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Die Frage wurde inzwischen geändert.' USING ERRCODE = 'PT409';
  END IF;
  IF v_link.superseded_at IS NOT NULL THEN
    RAISE EXCEPTION 'Diese Zuordnung wurde beim Zusammenführen in die Zielfrage übernommen und ist nur noch im Verlauf sichtbar.' USING ERRCODE = '22023';
  END IF;
  IF q.archived_at IS NOT NULL OR q.merged_into IS NOT NULL THEN
    RAISE EXCEPTION 'Gesetzeszuordnungen gehören zu einer aktiven Wissensfrage.' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.knowledge_law_links WHERE id = v_link.id;

  UPDATE public.knowledge_questions
  SET revision = revision + 1,
      metadata_revision = metadata_revision + 1,
      metadata_event = 'law_link_removed',
      metadata_note = NULL,
      updated_at = now(),
      updated_by = auth.uid()
  WHERE id = q.id;
END $$;

ALTER FUNCTION public.knowledge_law_link_remove(uuid, integer) OWNER TO postgres;

-- Sammelzuordnung: offene, aktive Wissenseinträge sind jetzt zulässig.
-- Sichtbarkeit, Archivstatus und geschützte Privatfragen bleiben geprüft.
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

    -- Fremde, archivierte, zusammengeführte oder für den Nutzer unsichtbare
    -- Einträge werden nicht verknüpft. Offene Fragen sind ausdrücklich
    -- zulässig. Die konkrete ID wird nicht nach außen bestätigt.
    IF NOT FOUND
       OR v_question.archived_at IS NOT NULL
       OR v_question.merged_into IS NOT NULL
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

-- Der Verlaufssnapshot dokumentiert zusätzlich Ablösung und Herkunft einer
-- Zuordnung, damit Zusammenführen und Wiederherstellen nachvollziehbar bleiben.
CREATE OR REPLACE FUNCTION public.knowledge_qa_record_event() RETURNS "trigger"
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE event_name text;
BEGIN
  IF TG_OP='INSERT' THEN event_name:='question_created';
  ELSIF NEW.metadata_revision IS DISTINCT FROM OLD.metadata_revision THEN event_name:=NEW.metadata_event;
  ELSIF NEW.merged_into IS DISTINCT FROM OLD.merged_into THEN event_name:='question_merged';
  ELSIF NEW.archived_at IS DISTINCT FROM OLD.archived_at THEN event_name:='question_archived';
  ELSIF NEW.title IS DISTINCT FROM OLD.title OR NEW.description IS DISTINCT FROM OLD.description THEN event_name:='question_edited';
  ELSIF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN event_name:='assignee_changed';
  ELSIF NEW.answer_revision IS DISTINCT FROM OLD.answer_revision THEN event_name:='answer_changed';
  ELSIF NEW.verified_at IS DISTINCT FROM OLD.verified_at AND NEW.review_status='verified' THEN event_name:='verified';
  ELSIF NEW.review_status='needs_review' THEN event_name:='review_requested';
  ELSE event_name:='assignee_changed'; END IF;
  INSERT INTO knowledge_question_events(tenant_id,question_id,revision,event_type,actor_id,snapshot)
  VALUES(NEW.tenant_id,NEW.id,NEW.revision,event_name,coalesce(auth.uid(),NEW.updated_by),
    (to_jsonb(NEW)-'search_vector'-'title_search_vector'-'tag_search_text') || jsonb_build_object(
      'tags', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.name) ORDER BY lower(t.name),t.id),'[]'::jsonb) FROM knowledge_question_tags qt JOIN knowledge_tags t ON t.id=qt.tag_id AND t.tenant_id=qt.tenant_id WHERE qt.question_id=NEW.id),
      'attachments', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'file_name',a.file_name,'file_size',a.file_size)), '[]'::jsonb) FROM knowledge_question_attachments a WHERE a.question_id=NEW.id AND a.state='ready'),
      'law_links', (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'id',l.id,
          'law_id',l.law_id,
          'law_title',la.title,
          'law_short_title',la.short_title,
          'provision_reference',l.provision_reference,
          'legal_as_of',l.legal_as_of,
          'superseded_at',l.superseded_at,
          'superseded_by_link_id',l.superseded_by_link_id,
          'transferred_from_link_id',l.transferred_from_link_id
        ) ORDER BY lower(la.short_title),l.id),'[]'::jsonb)
        FROM knowledge_law_links l
        JOIN laws la ON la.id=l.law_id AND la.tenant_id=l.tenant_id
        WHERE l.question_id=NEW.id AND l.tenant_id=NEW.tenant_id)
    ));
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER knowledge_qa_audit
  AFTER INSERT OR UPDATE ON public.knowledge_questions
  FOR EACH ROW EXECUTE FUNCTION public.knowledge_qa_record_event();

-- Zusammenführen und Wiederherstellen von Wissensfragen einschließlich der
-- Gesetzeszuordnungen. Alle übrigen Zweige bleiben unverändert.
CREATE OR REPLACE FUNCTION public.knowledge_qa_manage(p_question uuid, p_expected_revision integer, p_action text, p_title text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_target uuid DEFAULT NULL::uuid, p_target_revision integer DEFAULT NULL::integer, p_reason text DEFAULT NULL::text) RETURNS public.knowledge_questions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  q knowledge_questions;
  target knowledge_questions;
  office uuid;
  tag_count integer;
  v_link knowledge_law_links;
  v_copy knowledge_law_links;
  v_target_link_id uuid;
  v_target_active integer;
  v_missing integer;
  v_transferred integer := 0;
  v_removed_copies integer := 0;
  v_merge_target uuid;
BEGIN
 IF p_action IS NULL OR p_action NOT IN ('edit','archive','merge','restore') THEN RAISE EXCEPTION 'Ungültige Pflegeaktion' USING ERRCODE='22023'; END IF;
 SELECT tenant_id INTO office FROM knowledge_questions WHERE id=p_question;
 IF NOT FOUND OR NOT knowledge_qa_can_access(office,'knowledge.manage') THEN RAISE EXCEPTION 'Keine Pflegeberechtigung' USING ERRCODE='42501'; END IF;
 -- Tag changes and tag administration take this same tenant lock before parent
 -- locks, preventing lock-order inversions while merging assignments.
 IF p_action='merge' THEN PERFORM pg_advisory_xact_lock(hashtextextended('knowledge-tags:'||office::text,0)); END IF;
 PERFORM 1 FROM knowledge_questions WHERE tenant_id=office AND (id=p_question OR (p_action='merge' AND id=p_target)) ORDER BY id FOR UPDATE;
 SELECT * INTO q FROM knowledge_questions WHERE id=p_question AND tenant_id=office;
 IF q.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Die Frage wurde inzwischen geändert. Bitte neu laden.' USING ERRCODE='PT409'; END IF;
 IF p_action='restore' THEN
  IF q.archived_at IS NULL THEN RAISE EXCEPTION 'Die Frage ist nicht archiviert.' USING ERRCODE='22023'; END IF;
  v_merge_target := q.merged_into;
  IF v_merge_target IS NOT NULL THEN
   -- Übernommene Zuordnungen werden wieder aktiv. Vom Zusammenführen erzeugte,
   -- unveränderte Kopien auf einer noch aktiven Zielfrage entfallen dabei;
   -- bearbeitete Kopien und Kopien auf archivierten Zwischenzielen bleiben
   -- erhalten, damit keine Wissenszuordnung verloren geht.
   FOR v_link IN
     SELECT * FROM knowledge_law_links
     WHERE tenant_id=office AND question_id=q.id AND superseded_at IS NOT NULL
     ORDER BY created_at, id
     FOR UPDATE
   LOOP
     IF v_link.superseded_by_link_id IS NOT NULL THEN
       SELECT * INTO v_copy FROM knowledge_law_links WHERE id=v_link.superseded_by_link_id;
       IF FOUND
          AND v_copy.transferred_from_link_id = v_link.id
          AND v_copy.question_id = v_merge_target
          AND v_copy.law_id = v_link.law_id
          AND v_copy.provision_reference IS NOT DISTINCT FROM v_link.provision_reference
          AND v_copy.legal_as_of IS NOT DISTINCT FROM v_link.legal_as_of
          AND NOT EXISTS (
            SELECT 1 FROM knowledge_questions tq
            WHERE tq.id=v_copy.question_id AND tq.tenant_id=office AND tq.archived_at IS NOT NULL
          ) THEN
         DELETE FROM knowledge_law_links WHERE id=v_copy.id;
         v_removed_copies := v_removed_copies + 1;
       END IF;
     END IF;
     UPDATE knowledge_law_links
     SET superseded_at=NULL, superseded_by_link_id=NULL
     WHERE id=v_link.id;
   END LOOP;
   IF v_removed_copies > 0 THEN
     UPDATE knowledge_questions
     SET revision=revision+1, metadata_revision=metadata_revision+1,
         metadata_event='law_links_restored', metadata_note=NULL,
         updated_at=now(), updated_by=auth.uid()
     WHERE id=v_merge_target AND archived_at IS NULL;
   END IF;
  END IF;
  UPDATE knowledge_questions SET archived_at=NULL,archive_reason=NULL,archived_by=NULL,merged_into=NULL,revision=revision+1,
   metadata_revision=metadata_revision+1,metadata_event='question_restored',metadata_note=NULL,updated_at=now(),updated_by=auth.uid() WHERE id=q.id RETURNING * INTO q;
  RETURN q;
 END IF;
 IF q.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Bitte die Frage zunächst wiederherstellen.' USING ERRCODE='22023'; END IF;
 IF p_action='edit' THEN
  IF p_title IS NULL OR length(btrim(p_title)) NOT BETWEEN 1 AND 300 OR p_description IS NULL OR length(p_description)>10000 THEN RAISE EXCEPTION 'Ungültiger Titel oder Beschreibung' USING ERRCODE='22023'; END IF;
  IF q.title=btrim(p_title) AND q.description=p_description THEN RETURN q; END IF;
  UPDATE knowledge_questions SET title=btrim(p_title),description=p_description,revision=revision+1,updated_at=now(),updated_by=auth.uid() WHERE id=q.id RETURNING * INTO q;
 ELSE
  IF p_action='merge' THEN
   SELECT * INTO target FROM knowledge_questions WHERE id=p_target AND tenant_id=office;
   IF NOT FOUND OR target.id=q.id OR target.archived_at IS NOT NULL OR target.merged_into IS NOT NULL THEN RAISE EXCEPTION 'Ungültige Zielfrage' USING ERRCODE='22023'; END IF;
   IF target.revision IS DISTINCT FROM p_target_revision THEN RAISE EXCEPTION 'Die Zielfrage wurde inzwischen geändert. Bitte neu laden.' USING ERRCODE='PT409'; END IF;
   SELECT count(DISTINCT tag_id) INTO tag_count FROM knowledge_question_tags WHERE question_id IN (q.id,target.id);
   IF tag_count>5 THEN RAISE EXCEPTION 'Die Vereinigung enthält mehr als fünf Themen. Bitte Themen vorher reduzieren.' USING ERRCODE='22023'; END IF;
   INSERT INTO knowledge_question_tags(tenant_id,question_id,tag_id) SELECT office,target.id,tag_id FROM knowledge_question_tags WHERE question_id=q.id ON CONFLICT DO NOTHING;
   PERFORM knowledge_qa_refresh_tags(target.id);

   -- Zuordnungslimit vor jeder Änderung prüfen: entweder alle fehlenden
   -- Bezüge werden übernommen oder das Zusammenführen bricht vollständig ab.
   SELECT count(*) INTO v_target_active
   FROM knowledge_law_links
   WHERE tenant_id=office AND question_id=target.id AND superseded_at IS NULL;
   SELECT count(*) INTO v_missing
   FROM knowledge_law_links s
   WHERE s.tenant_id=office AND s.question_id=q.id AND s.superseded_at IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM knowledge_law_links t
       WHERE t.tenant_id=office AND t.question_id=target.id
         AND t.law_id=s.law_id
         AND t.provision_reference IS NOT DISTINCT FROM s.provision_reference
         AND t.legal_as_of IS NOT DISTINCT FROM s.legal_as_of
     );
   IF v_target_active + v_missing > 100 THEN
     RAISE EXCEPTION 'Die Zielfrage hätte nach dem Zusammenführen mehr als 100 Gesetzesbezüge. Bitte zuerst Bezüge entfernen.' USING ERRCODE='22023';
   END IF;

   FOR v_link IN
     SELECT * FROM knowledge_law_links
     WHERE tenant_id=office AND question_id=q.id AND superseded_at IS NULL
     ORDER BY created_at, id
     FOR UPDATE
   LOOP
     v_target_link_id := NULL;
     INSERT INTO knowledge_law_links (
       tenant_id, law_id, question_id, provision_reference, legal_as_of,
       created_by, created_at, transferred_from_link_id
     ) VALUES (
       v_link.tenant_id, v_link.law_id, target.id, v_link.provision_reference,
       v_link.legal_as_of, v_link.created_by, v_link.created_at, v_link.id
     )
     ON CONFLICT ON CONSTRAINT knowledge_law_links_identity_key DO NOTHING
     RETURNING id INTO v_target_link_id;
     IF v_target_link_id IS NULL THEN
       -- Identische Zuordnung existiert bereits auf der Zielfrage.
       SELECT t.id INTO v_target_link_id
       FROM knowledge_law_links t
       WHERE t.tenant_id=office AND t.question_id=target.id
         AND t.law_id=v_link.law_id
         AND t.provision_reference IS NOT DISTINCT FROM v_link.provision_reference
         AND t.legal_as_of IS NOT DISTINCT FROM v_link.legal_as_of
       ORDER BY t.created_at, t.id
       LIMIT 1;
     END IF;
     UPDATE knowledge_law_links
     SET superseded_at=now(), superseded_by_link_id=v_target_link_id
     WHERE id=v_link.id;
     v_transferred := v_transferred + 1;
   END LOOP;

   IF v_transferred > 0 THEN
     -- Die Zielrevision dokumentiert die übernommenen Bezüge, ohne die
     -- Antwortrevision oder den Prüfstatus anzutasten.
     UPDATE knowledge_questions
     SET revision=revision+1, metadata_revision=metadata_revision+1,
         metadata_event='law_links_transferred', metadata_note=NULL,
         updated_at=now(), updated_by=auth.uid()
     WHERE id=target.id RETURNING * INTO target;
   END IF;
  ELSIF coalesce(p_reason,'completed') NOT IN ('completed','obsolete','duplicate','other') THEN
   RAISE EXCEPTION 'Bitte einen gültigen Archivierungsgrund wählen.' USING ERRCODE='22023';
  END IF;
  UPDATE knowledge_questions SET archived_at=now(),archive_reason=CASE WHEN p_action='merge' THEN 'duplicate' ELSE coalesce(p_reason,'completed') END,
   archived_by=auth.uid(),merged_into=CASE WHEN p_action='merge' THEN target.id END,revision=revision+1,
   metadata_revision=metadata_revision+1,metadata_event=CASE WHEN p_action='merge' THEN 'question_merged' ELSE 'question_archived' END,
   metadata_note=NULL,updated_at=now(),updated_by=auth.uid() WHERE id=q.id RETURNING * INTO q;
 END IF;
 RETURN q;
END $$;

ALTER FUNCTION public.knowledge_qa_manage(uuid, integer, text, text, text, uuid, integer, text) OWNER TO postgres;

-- Der vollständige Integrationsselbsttest erwartet nun Zuordnungen an offenen
-- Fragen und zählt sie in der Gesetzesakte mit. Die übrigen Prüfungen bleiben
-- unverändert.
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
  v_unanswered_link public.knowledge_law_links;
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

    -- Zusätzliche Positivprüfung: offene, unbeantwortete Fragen tragen
    -- Gesetzesbezüge, ohne dass eine Antwort entsteht.
    v_unanswered := public.knowledge_qa_create_question(
      p_tenant,
      '[SELFTEST] Offene Frage ohne Antwort'
    );
    v_unanswered_link := public.knowledge_law_link_create(
      v_unanswered.id,
      v_law.id,
      v_unanswered.revision,
      '§ 25',
      NULL
    );
    SELECT * INTO v_unanswered
    FROM public.knowledge_questions
    WHERE id = v_unanswered.id;
    v_checks := v_checks || jsonb_build_object(
      'open_question_link_allowed', v_unanswered_link.id IS NOT NULL
        AND v_unanswered.answered_at IS NULL,
      'open_question_answer_revision_untouched', v_unanswered.answer_revision = 0
    );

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
        '§ 26',
        NULL
      );
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_archived_link_blocked := true;
    END;
    v_law := public.laws_restore(v_law.id, v_law.revision);
    v_checks := v_checks || jsonb_build_object(
      'archive_preserves_links', v_archive_was_set
        AND v_archive_link_count = 3,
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
  'Prüft den vollständigen Gesetzesgedächtnis-Ablauf über die echten RPCs inklusive Zuordnungen an offenen Fragen in einer zurückgerollten Untertransaktion.';

-- Gezielter Selbsttest für den erweiterten Lebenszyklus. Er prüft offene
-- Fragen, Zusammenführen, Wiederherstellen und Archivierung in einer
-- Untertransaktion und rollt alle Prüfdaten zurück.
CREATE OR REPLACE FUNCTION public.knowledge_law_links_lifecycle_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'LLL-ST-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_manage boolean := false;
  v_law public.laws;
  v_open public.knowledge_questions;
  v_source public.knowledge_questions;
  v_target public.knowledge_questions;
  v_merged public.knowledge_questions;
  v_restored public.knowledge_questions;
  v_archived public.knowledge_questions;
  v_restored_archive public.knowledge_questions;
  v_link public.knowledge_law_links;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean := false;
  v_source_answer_revision integer;
  v_target_answer_revision integer;
  v_target_review text;
  v_archived_answer_revision integer;
  v_source_links integer := 0;
  v_superseded integer := 0;
  v_shared integer := 0;
  v_unique integer := 0;
  v_copies_left integer := 0;
  v_archive_blocked boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Schreibberechtigung für Gesetzeszuordnungen – Lebenszyklus nicht prüfbar.'
    );
  END IF;
  v_manage := public.knowledge_qa_can_access(p_tenant, 'knowledge.manage');

  BEGIN
    IF v_manage THEN
      v_law := public.laws_create(
        p_tenant,
        '[SELFTEST] Gesetz für den Zuordnungslebenszyklus',
        v_key,
        'land',
        'https://example.test/selftest-zuordnungslebenszyklus',
        'Katalog für den Lebenszyklus-Selbsttest.'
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
        'skipped', 'Kein aktives Gesetz im Büro – Zuordnungslebenszyklus nicht prüfbar.'
      );
    END IF;

    -- Offene Frage: Zuordnung anlegen, ändern und entfernen.
    v_open := public.knowledge_qa_create_question(
      p_tenant, '[SELFTEST] Offene Frage mit Gesetzesbezug'
    );
    v_link := public.knowledge_law_link_create(
      v_open.id, v_law.id, v_open.revision, '§ 1', NULL
    );
    SELECT * INTO v_open FROM public.knowledge_questions WHERE id = v_open.id;
    v_checks := v_checks || jsonb_build_object(
      'open_link_created', v_link.id IS NOT NULL,
      'open_question_remains_unanswered', v_open.answered_at IS NULL,
      'open_answer_revision_untouched', v_open.answer_revision = 0
    );
    v_link := public.knowledge_law_link_update(
      v_link.id, v_open.revision, v_law.id, '  § 2  ', NULL
    );
    SELECT * INTO v_open FROM public.knowledge_questions WHERE id = v_open.id;
    v_checks := v_checks || jsonb_build_object(
      'open_link_updated', v_link.provision_reference = '§ 2'
        AND v_open.answered_at IS NULL
        AND v_open.answer_revision = 0
    );
    PERFORM public.knowledge_law_link_remove(v_link.id, v_open.revision);
    SELECT * INTO v_open FROM public.knowledge_questions WHERE id = v_open.id;
    v_checks := v_checks || jsonb_build_object(
      'open_link_removed', NOT EXISTS (
        SELECT 1 FROM public.knowledge_law_links WHERE id = v_link.id
      ),
      'open_removal_keeps_answer_revision', v_open.answer_revision = 0
    );

    -- Zusammengeführte Frage mit gemeinsamer und eigener Zuordnung.
    v_source := public.knowledge_qa_create_question(
      p_tenant, '[SELFTEST] Quelle mit Gesetzesbezügen'
    );
    v_source := public.knowledge_qa_save_answer(
      v_source.id,
      v_source.revision,
      jsonb_build_object(
        'root', jsonb_build_object(
          'type', 'root',
          'children', jsonb_build_array(
            jsonb_build_object(
              'type', 'paragraph',
              'children', jsonb_build_array(
                jsonb_build_object('type', 'text', 'text', 'Antwort der Quellfrage.')
              )
            )
          )
        )
      ),
      'Antwort der Quellfrage.'
    );
    v_target := public.knowledge_qa_create_question(
      p_tenant, '[SELFTEST] Ziel mit Gesetzesbezügen'
    );
    v_target := public.knowledge_qa_save_answer(
      v_target.id,
      v_target.revision,
      jsonb_build_object(
        'root', jsonb_build_object(
          'type', 'root',
          'children', jsonb_build_array(
            jsonb_build_object(
              'type', 'paragraph',
              'children', jsonb_build_array(
                jsonb_build_object('type', 'text', 'text', 'Antwort der Zielfrage.')
              )
            )
          )
        )
      ),
      'Antwort der Zielfrage.'
    );

    PERFORM public.knowledge_law_link_create(
      v_target.id, v_law.id, v_target.revision, '§ 5', NULL
    );
    SELECT * INTO v_target FROM public.knowledge_questions WHERE id = v_target.id;
    PERFORM public.knowledge_law_link_create(
      v_source.id, v_law.id, v_source.revision, '§ 5', NULL
    );
    SELECT * INTO v_source FROM public.knowledge_questions WHERE id = v_source.id;
    PERFORM public.knowledge_law_link_create(
      v_source.id, v_law.id, v_source.revision, '§ 6', NULL
    );
    SELECT * INTO v_source FROM public.knowledge_questions WHERE id = v_source.id;

    v_source_answer_revision := v_source.answer_revision;
    v_target_answer_revision := v_target.answer_revision;
    v_target_review := v_target.review_status;

    IF v_manage THEN
      v_merged := public.knowledge_qa_manage(
        v_source.id, v_source.revision, 'merge', NULL, NULL,
        v_target.id, v_target.revision
      );
      SELECT * INTO v_target FROM public.knowledge_questions WHERE id = v_target.id;
      SELECT count(*) INTO v_source_links
      FROM public.knowledge_law_links
      WHERE tenant_id = p_tenant AND question_id = v_source.id;
      SELECT count(*) INTO v_superseded
      FROM public.knowledge_law_links
      WHERE tenant_id = p_tenant AND question_id = v_source.id
        AND superseded_at IS NOT NULL;
      SELECT count(*) INTO v_shared
      FROM public.knowledge_law_links
      WHERE tenant_id = p_tenant AND question_id = v_target.id
        AND law_id = v_law.id AND provision_reference = '§ 5';
      SELECT count(*) INTO v_unique
      FROM public.knowledge_law_links
      WHERE tenant_id = p_tenant AND question_id = v_target.id
        AND law_id = v_law.id AND provision_reference = '§ 6';

      v_checks := v_checks || jsonb_build_object(
        'merge_source_archived', v_merged.archived_at IS NOT NULL
          AND v_merged.merged_into = v_target.id,
        'merge_dedup', v_shared = 1,
        'merge_unique_transferred', v_unique = 1,
        'merge_source_history_retained', v_source_links = 2 AND v_superseded = 2,
        'merge_target_revision_bumped', v_target.revision > v_target_answer_revision,
        'merge_answer_revision_untouched',
          v_merged.answer_revision = v_source_answer_revision
          AND v_target.answer_revision = v_target_answer_revision
          AND v_target.review_status = v_target_review,
        'merge_source_history',
          EXISTS (
            SELECT 1 FROM public.knowledge_question_events
            WHERE tenant_id = p_tenant AND question_id = v_source.id
              AND event_type = 'question_merged'
              AND snapshot->'law_links' @> jsonb_build_array(
                jsonb_build_object('provision_reference', '§ 6')
              )
          ),
        'merge_target_history',
          EXISTS (
            SELECT 1 FROM public.knowledge_question_events
            WHERE tenant_id = p_tenant AND question_id = v_target.id
              AND event_type = 'law_links_transferred'
          )
      );

      v_restored := public.knowledge_qa_manage(
        v_source.id, v_merged.revision, 'restore'
      );
      SELECT count(*) INTO v_copies_left
      FROM public.knowledge_law_links
      WHERE tenant_id = p_tenant AND question_id = v_target.id
        AND provision_reference = '§ 6';
      SELECT * INTO v_target FROM public.knowledge_questions WHERE id = v_target.id;
      v_checks := v_checks || jsonb_build_object(
        'restore_active', v_restored.archived_at IS NULL
          AND v_restored.merged_into IS NULL,
        'restore_source_links_active', NOT EXISTS (
          SELECT 1 FROM public.knowledge_law_links
          WHERE tenant_id = p_tenant AND question_id = v_source.id
            AND superseded_at IS NOT NULL
        ),
        'restore_created_copy_removed', v_copies_left = 0,
        'restore_dedup_copy_kept',
          EXISTS (
            SELECT 1 FROM public.knowledge_law_links
            WHERE tenant_id = p_tenant AND question_id = v_target.id
              AND law_id = v_law.id AND provision_reference = '§ 5'
          ),
        'restore_answer_revision_untouched',
          v_restored.answer_revision = v_source_answer_revision
          AND v_target.answer_revision = v_target_answer_revision
          AND v_target.review_status = v_target_review
      );

      -- Archivierung erhält Zuordnungen; neue Bezüge sind gesperrt.
      PERFORM public.knowledge_law_link_create(
        v_target.id, v_law.id, v_target.revision, '§ 7', NULL
      );
      SELECT * INTO v_target FROM public.knowledge_questions WHERE id = v_target.id;
      v_archived := public.knowledge_qa_manage(
        v_target.id, v_target.revision, 'archive', NULL, NULL, NULL, NULL, 'obsolete'
      );
      v_archived_answer_revision := v_archived.answer_revision;
      BEGIN
        PERFORM public.knowledge_law_link_create(
          v_target.id, v_law.id, v_archived.revision, '§ 8', NULL
        );
      EXCEPTION WHEN SQLSTATE '22023' THEN
        v_archive_blocked := true;
      END;
      v_restored_archive := public.knowledge_qa_manage(
        v_target.id, v_archived.revision, 'restore'
      );
      v_checks := v_checks || jsonb_build_object(
        'archive_blocks_new_links', v_archive_blocked,
        'archived_link_retained',
          EXISTS (
            SELECT 1 FROM public.knowledge_law_links
            WHERE tenant_id = p_tenant AND question_id = v_target.id
              AND law_id = v_law.id AND provision_reference = '§ 7'
          ),
        'restored_link_retained',
          v_restored_archive.archived_at IS NULL
          AND EXISTS (
            SELECT 1 FROM public.knowledge_law_links
            WHERE tenant_id = p_tenant AND question_id = v_target.id
              AND law_id = v_law.id AND provision_reference = '§ 7'
          ),
        'archive_answer_revision_untouched',
          v_restored_archive.answer_revision = v_archived_answer_revision
      );
    END IF;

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
    'unverified', CASE WHEN v_manage THEN
      jsonb_build_array(
        'gleichzeitige Schreibvorgänge',
        'Zuordnungslimit über 100 Bezüge (PGlite-Datenbanktest)'
      )
    ELSE
      jsonb_build_array(
        'Zusammenführen und Wiederherstellen ohne knowledge.manage',
        'gleichzeitige Schreibvorgänge',
        'Zuordnungslimit über 100 Bezüge (PGlite-Datenbanktest)'
      )
    END
  );
END $$;

ALTER FUNCTION public.knowledge_law_links_lifecycle_selftest(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.knowledge_law_links_enforce_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.knowledge_law_links_lifecycle_selftest(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.knowledge_law_links_lifecycle_selftest(uuid) TO authenticated, service_role;

COMMENT ON COLUMN public.knowledge_law_links.superseded_at IS
  'Gesetzt, wenn die Zuordnung beim Zusammenführen in die Zielfrage übernommen wurde; die Quellzeile bleibt als Verlauf erhalten.';
COMMENT ON COLUMN public.knowledge_law_links.superseded_by_link_id IS
  'Zielzeile auf der Zielfrage, die diese Zuordnung beim Zusammenführen übernommen oder dedupliziert hat.';
COMMENT ON COLUMN public.knowledge_law_links.transferred_from_link_id IS
  'Quellzeile, aus der diese Kopie beim Zusammenführen hervorgegangen ist.';
COMMENT ON FUNCTION public.knowledge_law_links_enforce_limit() IS
  'Erzwingt höchstens 100 aktive Gesetzesbezüge je Wissenseintrag und serialisiert parallele Anlagen je Frage.';
COMMENT ON FUNCTION public.knowledge_law_link_create(uuid, uuid, integer, text, date) IS
  'Legt eine Gesetzeszuordnung zu einer aktiven Wissensfrage an – auch unbeantwortet – und prüft knowledge.write, Revision, Mandant und Limit.';
COMMENT ON FUNCTION public.knowledge_law_link_update(uuid, integer, uuid, text, date) IS
  'Ändert eine aktive Gesetzeszuordnung mit Revisionsprüfung und Duplikatschutz; übernommene Quellzeilen sind unveränderlich.';
COMMENT ON FUNCTION public.knowledge_law_link_remove(uuid, integer) IS
  'Entfernt eine aktive Gesetzeszuordnung mit Revisionsprüfung; der Verlauf bleibt erhalten.';
COMMENT ON FUNCTION public.knowledge_law_link_assign_many(uuid, uuid[], text, date) IS
  'Ordnet aktive Wissenseinträge – auch unbeantwortete – atomar einem Gesetz zu; identische Zuordnungen und gesperrte Einträge werden übersprungen.';
COMMENT ON FUNCTION public.knowledge_qa_manage(uuid, integer, text, text, text, uuid, integer, text) IS
  'Pflegt Wissensfragen; beim Zusammenführen werden Gesetzesbezüge dedupliziert übernommen und Quellzeilen nachvollziehbar abgelöst, beim Wiederherstellen werden sie ohne Wissensverlust reaktiviert.';
COMMENT ON FUNCTION public.knowledge_law_links_lifecycle_selftest(uuid) IS
  'Prüft Gesetzesbezüge an offenen Fragen, Zusammenführen, Wiederherstellen und Archivierung in einer zurückgerollten Untertransaktion.';
