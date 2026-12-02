-- Zuordnung bestehender Wissensfragen zu Gesetzen und einzelnen Normen.
--
-- Die Junction-Tabelle speichert ausschließlich Verweise und Metadaten. Der
-- Wissensinhalt bleibt in knowledge_questions. Zusammengesetzte Fremdschlüssel
-- erzwingen, dass Frage und Gesetz zum selben Mandanten gehören. Geschrieben
-- wird nur über die SECURITY-DEFINER-RPCs; direkte Schreibpfade für
-- authenticated sind gesperrt.
CREATE TABLE IF NOT EXISTS public.knowledge_law_links (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    law_id uuid NOT NULL,
    question_id uuid NOT NULL,
    provision_reference text,
    legal_as_of date,
    created_by uuid NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT knowledge_law_links_provision_check
      CHECK (
        provision_reference IS NULL
        OR (
          provision_reference = btrim(provision_reference)
          AND length(provision_reference) BETWEEN 1 AND 200
          AND provision_reference !~ '[[:cntrl:]]'
        )
      ),
    CONSTRAINT knowledge_law_links_identity_key
      UNIQUE NULLS NOT DISTINCT (tenant_id, question_id, law_id, provision_reference, legal_as_of),
    CONSTRAINT knowledge_law_links_law_fkey
      FOREIGN KEY (tenant_id, law_id)
      REFERENCES public.laws(tenant_id, id) ON DELETE RESTRICT,
    CONSTRAINT knowledge_law_links_question_fkey
      FOREIGN KEY (tenant_id, question_id)
      REFERENCES public.knowledge_questions(tenant_id, id) ON DELETE CASCADE
);

ALTER TABLE public.knowledge_law_links OWNER TO postgres;

CREATE INDEX IF NOT EXISTS knowledge_law_links_law_idx
  ON public.knowledge_law_links (tenant_id, law_id, created_at DESC);

CREATE INDEX IF NOT EXISTS knowledge_law_links_question_idx
  ON public.knowledge_law_links (tenant_id, question_id, created_at DESC);

ALTER TABLE public.knowledge_law_links ENABLE ROW LEVEL SECURITY;

-- Lesen folgt dem Wissensmodul: aktive Büromitgliedschaft und eine über die
-- Wissens-RLS sichtbare Frage. Die Verknüpfung selbst vergibt keine Rechte an
-- der Frage und ändert deren Policies nicht.
CREATE POLICY knowledge_law_links_read ON public.knowledge_law_links
  FOR SELECT TO authenticated
  USING (
    public.knowledge_qa_can_access(tenant_id)
    AND EXISTS (
      SELECT 1
      FROM public.knowledge_questions q
      WHERE q.id = knowledge_law_links.question_id
        AND q.tenant_id = knowledge_law_links.tenant_id
    )
  );

REVOKE ALL ON TABLE public.knowledge_law_links FROM anon, authenticated;
GRANT SELECT ON TABLE public.knowledge_law_links TO authenticated;
GRANT ALL ON TABLE public.knowledge_law_links TO service_role;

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
  IF q.answered_at IS NULL OR q.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Gesetzeszuordnungen gehören zu einer aktiven Antwort.' USING ERRCODE = '22023';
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
  IF q.answered_at IS NULL OR q.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Gesetzeszuordnungen gehören zu einer aktiven Antwort.' USING ERRCODE = '22023';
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
  IF q.answered_at IS NULL OR q.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Gesetzeszuordnungen gehören zu einer aktiven Antwort.' USING ERRCODE = '22023';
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

-- Der bestehende Verlaufs-Trigger erhält die aktuelle Gesetzeszuordnung im
-- Snapshot. Damit dokumentiert jede Revisionserhöhung den Zustand vor bzw.
-- nach Anlegen, Ändern oder Entfernen, ohne Antwortinhalte zu duplizieren.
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
          'legal_as_of',l.legal_as_of
        ) ORDER BY lower(la.short_title),l.id),'[]'::jsonb)
        FROM knowledge_law_links l
        JOIN laws la ON la.id=l.law_id AND la.tenant_id=l.tenant_id
        WHERE l.question_id=NEW.id AND l.tenant_id=NEW.tenant_id)
    ));
  RETURN NEW;
END $$;

-- Der Trigger besteht bereits aus dem Wissensmodul; die ersetzte Funktion
-- liefert den erweiterten Snapshot.
CREATE OR REPLACE TRIGGER knowledge_qa_audit
  AFTER INSERT OR UPDATE ON public.knowledge_questions
  FOR EACH ROW EXECUTE FUNCTION public.knowledge_qa_record_event();

-- Prüft die echten RPCs in einer Untertransaktion und rollt am Ende alles
-- zurück. Fremde Mandanten werden im separaten PGlite-Test geprüft.
CREATE OR REPLACE FUNCTION public.knowledge_law_links_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'LL-ST-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_law public.laws;
  v_question public.knowledge_questions;
  v_first public.knowledge_law_links;
  v_second public.knowledge_law_links;
  v_third public.knowledge_law_links;
  v_checks jsonb := '{}'::jsonb;
  v_answer_revision integer;
  v_review_status text;
  v_duplicate_blocked boolean := false;
  v_duplicate_null_blocked boolean := false;
  v_stale_create_blocked boolean := false;
  v_duplicate_update_blocked boolean := false;
  v_stale_update_blocked boolean := false;
  v_stale_remove_blocked boolean := false;
  v_remaining integer := 0;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Schreibberechtigung für Gesetzeszuordnungen – Schreibprüfungen nicht ausführbar.'
    );
  END IF;

  BEGIN
    IF public.knowledge_qa_can_access(p_tenant, 'knowledge.manage') THEN
      v_law := public.laws_create(
        p_tenant,
        '[SELFTEST] Gesetz für Zuordnungen',
        v_key,
        'land',
        'https://example.test/selftest-gesetz',
        'Katalog für den Zuordnungsselbsttest.'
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
        'skipped', 'Kein aktives Gesetz im Büro – Zuordnung nicht prüfbar.'
      );
    END IF;

    v_question := public.knowledge_qa_create_question(p_tenant, '[SELFTEST] Gesetzeszuordnung');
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
                jsonb_build_object('type', 'text', 'text', 'Antwort für den Zuordnungsselbsttest.')
              )
            )
          )
        )
      ),
      'Antwort für den Zuordnungsselbsttest.'
    );
    v_answer_revision := v_question.answer_revision;
    v_review_status := v_question.review_status;

    v_first := public.knowledge_law_link_create(
      v_question.id,
      v_law.id,
      v_question.revision,
      '  § 23 Abs. 2  ',
      DATE '2026-01-01'
    );
    SELECT * INTO v_question FROM public.knowledge_questions WHERE id = v_question.id;
    v_checks := v_checks || jsonb_build_object(
      'created_trimmed', v_first.provision_reference = '§ 23 Abs. 2'
        AND v_first.legal_as_of = DATE '2026-01-01',
      'identity_from_session', v_first.created_by = v_actor,
      'tenant_consistent', v_first.tenant_id = p_tenant
        AND v_first.law_id = v_law.id
        AND v_first.question_id = v_question.id
    );

    BEGIN
      PERFORM public.knowledge_law_link_create(
        v_question.id, v_law.id, v_question.revision, '§ 23 Abs. 2', DATE '2026-01-01'
      );
    EXCEPTION WHEN unique_violation THEN
      v_duplicate_blocked := true;
    END;

    v_second := public.knowledge_law_link_create(
      v_question.id, v_law.id, v_question.revision, NULL, NULL
    );
    SELECT * INTO v_question FROM public.knowledge_questions WHERE id = v_question.id;

    BEGIN
      PERFORM public.knowledge_law_link_create(
        v_question.id, v_law.id, v_question.revision, NULL, NULL
      );
    EXCEPTION WHEN unique_violation THEN
      v_duplicate_null_blocked := true;
    END;

    v_third := public.knowledge_law_link_create(
      v_question.id, v_law.id, v_question.revision, '§ 24', NULL
    );
    SELECT * INTO v_question FROM public.knowledge_questions WHERE id = v_question.id;

    BEGIN
      PERFORM public.knowledge_law_link_create(
        v_question.id, v_law.id, v_question.revision - 1, '§ 25', NULL
      );
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_create_blocked := true;
    END;

    BEGIN
      PERFORM public.knowledge_law_link_update(
        v_first.id, v_question.revision, v_law.id, '§ 24', NULL
      );
    EXCEPTION WHEN unique_violation THEN
      v_duplicate_update_blocked := true;
    END;

    BEGIN
      PERFORM public.knowledge_law_link_update(
        v_first.id, v_question.revision - 1, v_law.id, '§ 23 Abs. 3', NULL
      );
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_update_blocked := true;
    END;

    v_first := public.knowledge_law_link_update(
      v_first.id, v_question.revision, v_law.id, '  § 23 Abs. 3  ', NULL
    );
    SELECT * INTO v_question FROM public.knowledge_questions WHERE id = v_question.id;

    BEGIN
      PERFORM public.knowledge_law_link_remove(v_second.id, v_question.revision - 1);
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_remove_blocked := true;
    END;

    PERFORM public.knowledge_law_link_remove(v_second.id, v_question.revision);
    SELECT * INTO v_question FROM public.knowledge_questions WHERE id = v_question.id;

    SELECT count(*) INTO v_remaining
    FROM public.knowledge_law_links
    WHERE question_id = v_question.id AND tenant_id = p_tenant;

    v_checks := v_checks || jsonb_build_object(
      'duplicate_blocked', v_duplicate_blocked,
      'duplicate_null_blocked', v_duplicate_null_blocked,
      'new_provision_allowed', v_third.id IS NOT NULL,
      'stale_create_blocked', v_stale_create_blocked,
      'duplicate_update_blocked', v_duplicate_update_blocked,
      'stale_update_blocked', v_stale_update_blocked,
      'updated_trimmed', v_first.provision_reference = '§ 23 Abs. 3',
      'stale_remove_blocked', v_stale_remove_blocked,
      'removed', NOT EXISTS (SELECT 1 FROM public.knowledge_law_links WHERE id = v_second.id),
      'remaining_links', v_remaining = 2,
      'audit_created', EXISTS (
        SELECT 1 FROM public.knowledge_question_events
        WHERE question_id = v_question.id AND tenant_id = p_tenant
          AND event_type = 'law_link_created'
      ),
      'audit_updated', EXISTS (
        SELECT 1 FROM public.knowledge_question_events
        WHERE question_id = v_question.id AND tenant_id = p_tenant
          AND event_type = 'law_link_updated'
          AND snapshot->'law_links' @> jsonb_build_array(
            jsonb_build_object('id', v_first.id, 'provision_reference', '§ 23 Abs. 3')
          )
      ),
      'audit_removed', EXISTS (
        SELECT 1 FROM public.knowledge_question_events
        WHERE question_id = v_question.id AND tenant_id = p_tenant
          AND event_type = 'law_link_removed'
      ),
      'removed_in_history', EXISTS (
        SELECT 1 FROM public.knowledge_question_events
        WHERE question_id = v_question.id AND tenant_id = p_tenant
          AND snapshot->'law_links' @> jsonb_build_array(jsonb_build_object('id', v_second.id))
      ),
      'answer_unchanged', v_question.answer_revision = v_answer_revision
        AND v_question.review_status = v_review_status,
      'direct_writes_revoked',
        NOT has_table_privilege('authenticated', 'public.knowledge_law_links', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.knowledge_law_links', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.knowledge_law_links', 'DELETE')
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
      'mandantenübergreifender Zugriff im Server-Selbsttest',
      'gleichzeitige Schreibvorgänge',
      'Zusammenführen von Fragen mit bestehenden Zuordnungen'
    )
  );
END $$;

ALTER FUNCTION public.knowledge_law_links_selftest(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.knowledge_law_link_create(uuid, uuid, integer, text, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_law_link_update(uuid, integer, uuid, text, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_law_link_remove(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_law_links_selftest(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.knowledge_law_link_create(uuid, uuid, integer, text, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.knowledge_law_link_update(uuid, integer, uuid, text, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.knowledge_law_link_remove(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.knowledge_law_links_selftest(uuid) TO authenticated, service_role;

COMMENT ON TABLE public.knowledge_law_links IS
  'Mandantenbezogene Zuordnung von Wissensfragen zu Gesetzen und optionalen Normangaben; enthält keine Wissensinhalte.';
COMMENT ON COLUMN public.knowledge_law_links.provision_reference IS
  'Optionale Normangabe, z. B. § 23 Abs. 2; getrimmt und höchstens 200 Zeichen.';
COMMENT ON COLUMN public.knowledge_law_links.legal_as_of IS
  'Optionaler Stichtag des maßgeblichen Rechtsstands.';
COMMENT ON FUNCTION public.knowledge_law_link_create(uuid, uuid, integer, text, date) IS
  'Legt eine Gesetzeszuordnung an, prüft knowledge.write, Frage-Revision und Mandantenzugehörigkeit.';
COMMENT ON FUNCTION public.knowledge_law_link_update(uuid, integer, uuid, text, date) IS
  'Ändert eine Gesetzeszuordnung mit Revisionsprüfung und Duplikatschutz.';
COMMENT ON FUNCTION public.knowledge_law_link_remove(uuid, integer) IS
  'Entfernt eine Gesetzeszuordnung mit Revisionsprüfung; der Verlauf bleibt erhalten.';
COMMENT ON FUNCTION public.knowledge_law_links_selftest(uuid) IS
  'Prüft Anlegen, Duplikate, Normänderung, Revision, Entfernen und Verlauf in einer zurückgerollten Untertransaktion.';
