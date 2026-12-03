-- Wissensbezüge können zusätzlich auf eine dauerhafte Normidentität und
-- ausdrücklich auf eine konkrete Normfassung zeigen. Die bestehenden Felder
-- provision_reference und legal_as_of bleiben unverändert erhalten; alte
-- Freitextbezüge werden weder umgeschrieben noch automatisch aufgelöst.
--
-- Die strukturierten Verweise werden ausschließlich über die bestehenden
-- SECURITY-DEFINER-Schreibpfade gesetzt. Ein Trigger prüft bei jedem Weg,
-- einschließlich Zusammenführen und Wiederherstellen, dass Gesetz, Norm,
-- Normfassung und Mandant zusammengehören.

ALTER TABLE public.knowledge_law_links
  ADD COLUMN IF NOT EXISTS legal_provision_id uuid,
  ADD COLUMN IF NOT EXISTS legal_provision_version_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'knowledge_law_links_legal_provision_fkey'
      AND conrelid = 'public.knowledge_law_links'::regclass
  ) THEN
    ALTER TABLE public.knowledge_law_links
      ADD CONSTRAINT knowledge_law_links_legal_provision_fkey
      FOREIGN KEY (legal_provision_id)
      REFERENCES public.legal_provisions(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'knowledge_law_links_legal_provision_version_fkey'
      AND conrelid = 'public.knowledge_law_links'::regclass
  ) THEN
    ALTER TABLE public.knowledge_law_links
      ADD CONSTRAINT knowledge_law_links_legal_provision_version_fkey
      FOREIGN KEY (legal_provision_version_id)
      REFERENCES public.legal_provision_versions(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'knowledge_law_links_provision_pair_check'
      AND conrelid = 'public.knowledge_law_links'::regclass
  ) THEN
    ALTER TABLE public.knowledge_law_links
      ADD CONSTRAINT knowledge_law_links_provision_pair_check
      CHECK (
        legal_provision_version_id IS NULL
        OR legal_provision_id IS NOT NULL
      );
  END IF;
END $$;

-- Die alte Eindeutigkeit nur über Freitext verhinderte zwei strukturierte
-- Normbezüge desselben Gesetzes. Die neue Identität umfasst die bestätigten
-- IDs; bestehende Zeilen bleiben mit NULL-Werten eindeutig.
ALTER TABLE public.knowledge_law_links
  DROP CONSTRAINT IF EXISTS knowledge_law_links_identity_key;

CREATE UNIQUE INDEX IF NOT EXISTS knowledge_law_links_identity_idx
  ON public.knowledge_law_links (
    tenant_id, question_id, law_id, provision_reference, legal_as_of,
    legal_provision_id, legal_provision_version_id
  ) NULLS NOT DISTINCT;

CREATE INDEX IF NOT EXISTS knowledge_law_links_provision_idx
  ON public.knowledge_law_links (tenant_id, law_id, legal_provision_id)
  WHERE legal_provision_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS knowledge_law_links_provision_version_idx
  ON public.knowledge_law_links (tenant_id, law_id, legal_provision_version_id)
  WHERE legal_provision_version_id IS NOT NULL;

-- Das 100er-Limit gilt weiterhin je Wissenseintrag. Die Identitätsprüfung
-- muss die strukturierten IDs mitvergleichen, sonst würde ein zweiter Bezug
-- auf dieselbe Norm mit leerem Freitext als Dublette behandelt und könnte das
-- Limit umgehen.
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
  IF EXISTS (
    SELECT 1 FROM public.knowledge_law_links
    WHERE tenant_id = NEW.tenant_id
      AND question_id = NEW.question_id
      AND law_id = NEW.law_id
      AND provision_reference IS NOT DISTINCT FROM NEW.provision_reference
      AND legal_as_of IS NOT DISTINCT FROM NEW.legal_as_of
      AND legal_provision_id IS NOT DISTINCT FROM NEW.legal_provision_id
      AND legal_provision_version_id IS NOT DISTINCT FROM NEW.legal_provision_version_id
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

-- Prüft die gesamte Kette Mandant -> Gesetz -> öffentlicher Rechtsakt ->
-- dauerhafte Norm -> konkrete Normfassung. Eine Fassung ohne
-- legal_provision_id wird aus der Fassung ergänzt, nie aus Freitext geraten.
CREATE OR REPLACE FUNCTION public.knowledge_law_link_validate_provision()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act uuid;
  v_provision public.legal_provisions;
  v_version public.legal_provision_versions;
BEGIN
  IF NEW.legal_provision_version_id IS NOT NULL
     AND NEW.legal_provision_id IS NULL THEN
    SELECT provision_id INTO NEW.legal_provision_id
    FROM public.legal_provision_versions
    WHERE id = NEW.legal_provision_version_id;
  END IF;

  IF NEW.legal_provision_version_id IS NOT NULL THEN
    IF NEW.legal_provision_id IS NULL THEN
      RAISE EXCEPTION 'Die Normfassung gehört zu keiner dauerhaften Norm.'
        USING ERRCODE = '22023';
    END IF;
    SELECT pv.* INTO v_version
    FROM public.legal_provision_versions pv
    WHERE pv.id = NEW.legal_provision_version_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Die Normfassung existiert nicht.' USING ERRCODE = '23503';
    END IF;
    IF v_version.provision_id <> NEW.legal_provision_id THEN
      RAISE EXCEPTION 'Norm und Normfassung gehören nicht zusammen.'
        USING ERRCODE = '22023';
    END IF;
    SELECT l.legal_act_id INTO v_act
    FROM public.laws l
    WHERE l.id = NEW.law_id AND l.tenant_id = NEW.tenant_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
    END IF;
    IF v_act IS NULL OR v_version.act_id <> v_act THEN
      RAISE EXCEPTION 'Normfassung und Gesetz gehören nicht zum selben Rechtsakt.'
        USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.legal_act_versions av
      WHERE av.id = v_version.act_version_id
        AND av.act_id = v_act
        AND av.is_published
    ) THEN
      RAISE EXCEPTION 'Nur veröffentlichte Normfassungen dürfen referenziert werden.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF NEW.legal_provision_id IS NOT NULL THEN
    SELECT p.* INTO v_provision
    FROM public.legal_provisions p
    WHERE p.id = NEW.legal_provision_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Die dauerhafte Normidentität existiert nicht.'
        USING ERRCODE = '23503';
    END IF;
    SELECT l.legal_act_id INTO v_act
    FROM public.laws l
    WHERE l.id = NEW.law_id AND l.tenant_id = NEW.tenant_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
    END IF;
    IF v_act IS NULL OR v_provision.act_id <> v_act THEN
      RAISE EXCEPTION 'Norm und Gesetz gehören nicht zum selben Rechtsakt.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END $$;

ALTER FUNCTION public.knowledge_law_link_validate_provision() OWNER TO postgres;

DROP TRIGGER IF EXISTS knowledge_law_links_validate_provision ON public.knowledge_law_links;
CREATE TRIGGER knowledge_law_links_validate_provision
  BEFORE INSERT OR UPDATE ON public.knowledge_law_links
  FOR EACH ROW EXECUTE FUNCTION public.knowledge_law_link_validate_provision();

-- Eine Änderung des zentralen Rechtsakts an einem Gesetz würde bestehende
-- strukturierte Bezüge still auf einen anderen Rechtsakt zeigen lassen. Sie
-- wird deshalb abgewiesen, solange solche Bezüge bestehen.
CREATE OR REPLACE FUNCTION public.laws_legal_act_link_guard()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.legal_act_id IS DISTINCT FROM OLD.legal_act_id
     AND EXISTS (
       SELECT 1
       FROM public.knowledge_law_links l
       WHERE l.tenant_id = NEW.tenant_id
         AND l.law_id = NEW.id
         AND l.legal_provision_id IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'Die zentrale Rechtsvorschrift kann nicht geändert werden, solange strukturierte Normbezüge bestehen. Bitte zuerst die Normbezüge entfernen.'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION public.laws_legal_act_link_guard() OWNER TO postgres;

DROP TRIGGER IF EXISTS trg_laws_legal_act_link_guard ON public.laws;
CREATE TRIGGER trg_laws_legal_act_link_guard
  BEFORE UPDATE OF legal_act_id ON public.laws
  FOR EACH ROW EXECUTE FUNCTION public.laws_legal_act_link_guard();

-- Die Schreib-RPCs erhalten optionale strukturierte Parameter. Die alten
-- Signaturen werden entfernt, damit PostgREST keine mehrdeutige Überladung
-- sieht; benannte Aufrufe mit den bisherigen Parametern bleiben gültig.
DROP FUNCTION IF EXISTS public.knowledge_law_link_create(uuid, uuid, integer, text, date);
DROP FUNCTION IF EXISTS public.knowledge_law_link_update(uuid, integer, uuid, text, date);
DROP FUNCTION IF EXISTS public.knowledge_law_link_assign_many(uuid, uuid[], text, date);

CREATE OR REPLACE FUNCTION public.knowledge_law_link_create(
  p_question uuid,
  p_law uuid,
  p_expected_revision integer,
  p_provision_reference text DEFAULT NULL,
  p_legal_as_of date DEFAULT NULL,
  p_legal_provision uuid DEFAULT NULL,
  p_legal_provision_version uuid DEFAULT NULL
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
    tenant_id, law_id, question_id, provision_reference, legal_as_of,
    legal_provision_id, legal_provision_version_id, created_by
  ) VALUES (
    q.tenant_id, l.id, q.id, v_provision, p_legal_as_of,
    p_legal_provision, p_legal_provision_version, auth.uid()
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

ALTER FUNCTION public.knowledge_law_link_create(uuid, uuid, integer, text, date, uuid, uuid) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.knowledge_law_link_update(
  p_link uuid,
  p_expected_revision integer,
  p_law uuid,
  p_provision_reference text DEFAULT NULL,
  p_legal_as_of date DEFAULT NULL,
  p_legal_provision uuid DEFAULT NULL,
  p_legal_provision_version uuid DEFAULT NULL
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
     AND v_link.legal_as_of IS NOT DISTINCT FROM p_legal_as_of
     AND v_link.legal_provision_id IS NOT DISTINCT FROM p_legal_provision
     AND v_link.legal_provision_version_id IS NOT DISTINCT FROM p_legal_provision_version THEN
    RETURN v_link;
  END IF;

  UPDATE public.knowledge_law_links
  SET law_id = l.id,
      provision_reference = v_provision,
      legal_as_of = p_legal_as_of,
      legal_provision_id = p_legal_provision,
      legal_provision_version_id = p_legal_provision_version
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

ALTER FUNCTION public.knowledge_law_link_update(uuid, integer, uuid, text, date, uuid, uuid) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.knowledge_law_link_assign_many(
  p_law uuid,
  p_question_ids uuid[],
  p_provision_reference text DEFAULT NULL,
  p_legal_as_of date DEFAULT NULL,
  p_legal_provision uuid DEFAULT NULL,
  p_legal_provision_version uuid DEFAULT NULL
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

    IF NOT FOUND
       OR v_question.archived_at IS NOT NULL
       OR v_question.merged_into IS NOT NULL
       OR (v_question.title LIKE '[PRIVATE]%'
           AND NOT public.knowledge_qa_can_access(v_law.tenant_id, 'knowledge.manage')) THEN
      v_skipped := array_append(v_skipped, v_id);
      CONTINUE;
    END IF;

    INSERT INTO public.knowledge_law_links (
      tenant_id, law_id, question_id, provision_reference, legal_as_of,
      legal_provision_id, legal_provision_version_id, created_by
    ) VALUES (
      v_law.tenant_id, v_law.id, v_question.id, v_provision, p_legal_as_of,
      p_legal_provision, p_legal_provision_version, auth.uid()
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

ALTER FUNCTION public.knowledge_law_link_assign_many(uuid, uuid[], text, date, uuid, uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.knowledge_law_link_create(uuid, uuid, integer, text, date, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_law_link_update(uuid, integer, uuid, text, date, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_law_link_assign_many(uuid, uuid[], text, date, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_law_link_create(uuid, uuid, integer, text, date, uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.knowledge_law_link_update(uuid, integer, uuid, text, date, uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.knowledge_law_link_assign_many(uuid, uuid[], text, date, uuid, uuid) TO authenticated, service_role;

-- Verlaufssnapshot: strukturierte Verweise werden mit ihren Labels
-- dokumentiert, ohne den Originaltext zu verändern.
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
          'legal_provision_id',l.legal_provision_id,
          'legal_provision_version_id',l.legal_provision_version_id,
          'provision_label',coalesce(pv.label,p.canonical_key),
          'provision_heading',pv.heading,
          'version_label',av.version_label,
          'superseded_at',l.superseded_at,
          'superseded_by_link_id',l.superseded_by_link_id,
          'transferred_from_link_id',l.transferred_from_link_id
        ) ORDER BY lower(la.short_title),l.id),'[]'::jsonb)
        FROM knowledge_law_links l
        JOIN laws la ON la.id=l.law_id AND la.tenant_id=l.tenant_id
        LEFT JOIN legal_provisions p ON p.id=l.legal_provision_id
        LEFT JOIN legal_provision_versions pv ON pv.id=l.legal_provision_version_id
        LEFT JOIN legal_act_versions av ON av.id=pv.act_version_id
        WHERE l.question_id=NEW.id AND l.tenant_id=NEW.tenant_id)
    ));
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER knowledge_qa_audit
  AFTER INSERT OR UPDATE ON public.knowledge_questions
  FOR EACH ROW EXECUTE FUNCTION public.knowledge_qa_record_event();

-- Zusammenführen und Wiederherstellen kopiert die strukturierten Verweise
-- unverändert. Eine historische Fassung wird dabei nie auf eine neuere
-- Fassung umgeschrieben.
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
 IF p_action='merge' THEN PERFORM pg_advisory_xact_lock(hashtextextended('knowledge-tags:'||office::text,0)); END IF;
 PERFORM 1 FROM knowledge_questions WHERE tenant_id=office AND (id=p_question OR (p_action='merge' AND id=p_target)) ORDER BY id FOR UPDATE;
 SELECT * INTO q FROM knowledge_questions WHERE id=p_question AND tenant_id=office;
 IF q.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Die Frage wurde inzwischen geändert. Bitte neu laden.' USING ERRCODE='PT409'; END IF;
 IF p_action='restore' THEN
  IF q.archived_at IS NULL THEN RAISE EXCEPTION 'Die Frage ist nicht archiviert.' USING ERRCODE='22023'; END IF;
  v_merge_target := q.merged_into;
  IF v_merge_target IS NOT NULL THEN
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
          AND v_copy.legal_provision_id IS NOT DISTINCT FROM v_link.legal_provision_id
          AND v_copy.legal_provision_version_id IS NOT DISTINCT FROM v_link.legal_provision_version_id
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
         AND t.legal_provision_id IS NOT DISTINCT FROM s.legal_provision_id
         AND t.legal_provision_version_id IS NOT DISTINCT FROM s.legal_provision_version_id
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
       legal_provision_id, legal_provision_version_id,
       created_by, created_at, transferred_from_link_id
     ) VALUES (
       v_link.tenant_id, v_link.law_id, target.id, v_link.provision_reference,
       v_link.legal_as_of, v_link.legal_provision_id,
       v_link.legal_provision_version_id, v_link.created_by,
       v_link.created_at, v_link.id
     )
     ON CONFLICT DO NOTHING
     RETURNING id INTO v_target_link_id;
     IF v_target_link_id IS NULL THEN
       SELECT t.id INTO v_target_link_id
       FROM knowledge_law_links t
       WHERE t.tenant_id=office AND t.question_id=target.id
         AND t.law_id=v_link.law_id
         AND t.provision_reference IS NOT DISTINCT FROM v_link.provision_reference
         AND t.legal_as_of IS NOT DISTINCT FROM v_link.legal_as_of
         AND t.legal_provision_id IS NOT DISTINCT FROM v_link.legal_provision_id
         AND t.legal_provision_version_id IS NOT DISTINCT FROM v_link.legal_provision_version_id
       ORDER BY t.created_at, t.id
       LIMIT 1;
     END IF;
     UPDATE knowledge_law_links
     SET superseded_at=now(), superseded_by_link_id=v_target_link_id
     WHERE id=v_link.id;
     v_transferred := v_transferred + 1;
   END LOOP;

   IF v_transferred > 0 THEN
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

-- Gesetzesakte: strukturierte Labels und Fassungsangaben werden zusätzlich zu
-- den unveränderten Freitextfeldern ausgeliefert.
CREATE OR REPLACE FUNCTION public.law_knowledge_list(
  p_tenant uuid,
  p_law uuid,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0,
  p_provision_mode text DEFAULT 'all',
  p_provision text DEFAULT NULL,
  p_status text DEFAULT ''
) RETURNS TABLE(
  items jsonb,
  total_count bigint,
  visible_count bigint,
  open_count bigint,
  verified_count bigint,
  needs_review_count bigint,
  provisions jsonb
)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_provision text := nullif(btrim(coalesce(p_provision, '')), '');
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.laws l
    WHERE l.id = p_law AND l.tenant_id = p_tenant
  ) THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF p_provision_mode IS NULL
     OR p_provision_mode NOT IN ('all', 'none', 'exact') THEN
    RAISE EXCEPTION 'Ungültiger Normfilter.' USING ERRCODE = '22023';
  END IF;
  IF p_status IS NULL
     OR p_status NOT IN ('', 'open', 'unverified', 'verified', 'needs_review') THEN
    RAISE EXCEPTION 'Ungültiger Wissensstatus.' USING ERRCODE = '22023';
  END IF;
  IF p_provision_mode = 'exact' AND v_provision IS NULL THEN
    RAISE EXCEPTION 'Für den Normfilter fehlt die Normangabe.' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL
     AND (length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'Ungültige Normangabe.' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH visible AS (
    SELECT
      s.*,
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', l.id,
            'law_id', l.law_id,
            'provision_reference', l.provision_reference,
            'legal_as_of', l.legal_as_of,
            'legal_provision_id', l.legal_provision_id,
            'legal_provision_version_id', l.legal_provision_version_id,
            'provision_label', coalesce(pv.label, p.canonical_key),
            'provision_heading', pv.heading,
            'version_label', av.version_label,
            'version_valid_from', av.valid_from,
            'version_valid_to', av.valid_to
          )
          ORDER BY l.created_at, l.id
        )
        FROM public.knowledge_law_links l
        LEFT JOIN public.legal_provisions p ON p.id = l.legal_provision_id
        LEFT JOIN public.legal_provision_versions pv ON pv.id = l.legal_provision_version_id
        LEFT JOIN public.legal_act_versions av ON av.id = pv.act_version_id
        WHERE l.tenant_id = s.tenant_id
          AND l.question_id = s.id
          AND l.law_id = p_law
      ) AS links,
      CASE
        WHEN s.answered_at IS NULL THEN 'open'
        WHEN s.review_status = 'needs_review'
          OR (s.review_due_at IS NOT NULL AND s.review_due_at <= now())
          THEN 'needs_review'
        WHEN s.review_status = 'verified' THEN 'verified'
        ELSE 'unverified'
      END AS effective_status
    FROM public.knowledge_question_summaries s
    JOIN public.knowledge_questions q
      ON q.id = s.id AND q.tenant_id = s.tenant_id
    WHERE s.tenant_id = p_tenant
      AND q.archived_at IS NULL
      AND EXISTS (
        SELECT 1
        FROM public.knowledge_law_links l
        WHERE l.tenant_id = s.tenant_id
          AND l.question_id = s.id
          AND l.law_id = p_law
      )
  ), filtered AS (
    SELECT *
    FROM visible
    WHERE (
      p_provision_mode = 'all'
      OR (
        p_provision_mode = 'none'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(visible.links) link
          WHERE link ->> 'provision_reference' IS NULL
            AND link ->> 'legal_provision_id' IS NULL
        )
      )
      OR (
        p_provision_mode = 'exact'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(visible.links) link
          WHERE link ->> 'provision_reference' = v_provision
        )
      )
    )
    AND (p_status = '' OR visible.effective_status = p_status)
  ), page AS (
    SELECT *
    FROM filtered
    ORDER BY updated_at DESC, id
    LIMIT v_limit OFFSET v_offset
  )
  SELECT
    coalesce((
      SELECT jsonb_agg(
        (to_jsonb(page) - 'effective_status' - 'links')
        || jsonb_build_object(
          'topics',
          (
            SELECT coalesce(
              jsonb_agg(
                jsonb_build_object('id', topic.id, 'name', topic.label)
                ORDER BY lower(topic.label), topic.id
              ),
              '[]'::jsonb
            )
            FROM public.knowledge_question_topics qt
            JOIN public.topics topic
              ON topic.id = qt.topic_id AND topic.tenant_id = qt.tenant_id
            WHERE qt.question_id = page.id
              AND qt.tenant_id = page.tenant_id
          ),
          'links', page.links
        )
        ORDER BY updated_at DESC, id
      )
      FROM page
    ), '[]'::jsonb),
    (SELECT count(*) FROM filtered),
    (SELECT count(*) FROM visible),
    (SELECT count(*) FROM visible WHERE effective_status = 'open'),
    (SELECT count(*) FROM visible WHERE effective_status = 'verified'),
    (SELECT count(*) FROM visible WHERE effective_status = 'needs_review'),
    (
      SELECT coalesce(jsonb_agg(provision ORDER BY provision), '[]'::jsonb)
      FROM (
        SELECT DISTINCT link ->> 'provision_reference' AS provision
        FROM visible, jsonb_array_elements(visible.links) link
        WHERE link ->> 'provision_reference' IS NOT NULL
      ) distinct_provisions
    );
END $$;

ALTER FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text)
  OWNER TO postgres;

REVOKE ALL ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text)
  TO authenticated, service_role;

-- Reader: sichtbares Wissen zur ausgewählten Norm, getrennt nach der aktuell
-- gewählten Fassung, anderen Fassungen und Verweisen ohne Fassungsbezug.
CREATE OR REPLACE FUNCTION public.law_provision_knowledge_list(
  p_tenant uuid,
  p_law uuid,
  p_provision uuid,
  p_version uuid DEFAULT NULL,
  p_limit integer DEFAULT 50
) RETURNS TABLE(
  items jsonb,
  selected_count bigint,
  other_count bigint,
  no_version_count bigint
)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_act uuid;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF p_provision IS NULL THEN
    RAISE EXCEPTION 'Für die Wissensliste fehlt die Norm.' USING ERRCODE = '22023';
  END IF;
  SELECT l.legal_act_id INTO v_act
  FROM public.laws l
  WHERE l.id = p_law AND l.tenant_id = p_tenant;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF v_act IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.legal_provisions p
    WHERE p.id = p_provision AND p.act_id = v_act
  ) THEN
    RAISE EXCEPTION 'Norm und Gesetz gehören nicht zum selben Rechtsakt.'
      USING ERRCODE = '22023';
  END IF;
  IF p_version IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.legal_provision_versions pv
    JOIN public.legal_act_versions av ON av.id = pv.act_version_id
    WHERE pv.id = p_version
      AND pv.provision_id = p_provision
      AND pv.act_id = v_act
      AND av.act_id = v_act
      AND av.is_published
  ) THEN
    RAISE EXCEPTION 'Normfassung und Norm gehören nicht zusammen.'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH matched AS (
    SELECT
      l.question_id,
      bool_or(p_version IS NOT NULL AND l.legal_provision_version_id = p_version) AS is_selected,
      bool_or(l.legal_provision_version_id IS NOT NULL
        AND l.legal_provision_version_id IS DISTINCT FROM p_version) AS is_other,
      bool_or(l.legal_provision_version_id IS NULL) AS is_no_version
    FROM public.knowledge_law_links l
    WHERE l.tenant_id = p_tenant
      AND l.law_id = p_law
      AND l.legal_provision_id = p_provision
      AND l.superseded_at IS NULL
    GROUP BY l.question_id
  ), visible AS (
    SELECT
      s.*,
      CASE
        WHEN m.is_selected THEN 'selected_version'
        WHEN m.is_other THEN 'other_version'
        ELSE 'no_version'
      END AS relation
    FROM public.knowledge_question_summaries s
    JOIN public.knowledge_questions q
      ON q.id = s.id AND q.tenant_id = s.tenant_id
    JOIN matched m ON m.question_id = s.id
    WHERE s.tenant_id = p_tenant
      AND q.archived_at IS NULL
  ), page AS (
    SELECT *
    FROM visible
    ORDER BY updated_at DESC, id
    LIMIT v_limit
  )
  SELECT
    coalesce((
      SELECT jsonb_agg(
        (to_jsonb(page) - 'relation')
        || jsonb_build_object(
          'relation', page.relation,
          'links', (
            SELECT coalesce(
              jsonb_agg(
                jsonb_build_object(
                  'id', l.id,
                  'law_id', l.law_id,
                  'question_id', l.question_id,
                  'provision_reference', l.provision_reference,
                  'legal_as_of', l.legal_as_of,
                  'legal_provision_id', l.legal_provision_id,
                  'legal_provision_version_id', l.legal_provision_version_id,
                  'provision_label', coalesce(pv.label, p.canonical_key),
                  'provision_heading', pv.heading,
                  'version_label', av.version_label,
                  'version_valid_from', av.valid_from,
                  'version_valid_to', av.valid_to
                )
                ORDER BY l.created_at, l.id
              ),
              '[]'::jsonb
            )
            FROM public.knowledge_law_links l
            LEFT JOIN public.legal_provisions p ON p.id = l.legal_provision_id
            LEFT JOIN public.legal_provision_versions pv ON pv.id = l.legal_provision_version_id
            LEFT JOIN public.legal_act_versions av ON av.id = pv.act_version_id
            WHERE l.tenant_id = page.tenant_id
              AND l.question_id = page.id
              AND l.law_id = p_law
              AND l.legal_provision_id = p_provision
              AND l.superseded_at IS NULL
          )
        )
        ORDER BY page.updated_at DESC, page.id
      )
      FROM page
    ), '[]'::jsonb),
    (SELECT count(*) FROM visible WHERE relation = 'selected_version'),
    (SELECT count(*) FROM visible WHERE relation = 'other_version'),
    (SELECT count(*) FROM visible WHERE relation = 'no_version');
END $$;

ALTER FUNCTION public.law_provision_knowledge_list(uuid, uuid, uuid, uuid, integer)
  OWNER TO postgres;

REVOKE ALL ON FUNCTION public.law_provision_knowledge_list(uuid, uuid, uuid, uuid, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_knowledge_list(uuid, uuid, uuid, uuid, integer)
  TO authenticated, service_role;

COMMENT ON COLUMN public.knowledge_law_links.legal_provision_id IS
  'Dauerhafte Normidentität im öffentlichen Rechtsakt des verknüpften Gesetzes; NULL bei reinem Freitextbezug.';
COMMENT ON COLUMN public.knowledge_law_links.legal_provision_version_id IS
  'Ausdrücklich gewählte historische Normfassung; wird bei Gesetzesänderungen nicht automatisch umgeschrieben.';
COMMENT ON FUNCTION public.law_provision_knowledge_list(uuid, uuid, uuid, uuid, integer) IS
  'Liefert sichtbares Wissen zu einer Norm, getrennt nach ausgewählter Fassung, anderen Fassungen und Verweisen ohne Fassungsbezug.';
