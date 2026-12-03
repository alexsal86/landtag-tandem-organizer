-- Mandantenprivate Notizen zu einer Norm und optional zu einer Normfassung.
--
-- Notizen sind ausdrücklich kein Wissensbestand: Sie hängen nicht an
-- knowledge_questions, werden nicht in die Wissenssuche aufgenommen und sind
-- nur für aktive Mitglieder des eigenen Büros sichtbar. Ein Fragenbezug ist
-- optional und muss zu derselben Norm und demselben Büro passen.
--
-- Geschrieben wird ausschließlich über die SECURITY-DEFINER-RPCs. Die Tabelle
-- hat nur eine Lesepolicy; direkte Schreibrechte für authenticated gibt es
-- nicht.
CREATE TABLE IF NOT EXISTS public.law_provision_notes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    act_id uuid NOT NULL,
    provision_id uuid NOT NULL,
    version_id uuid,
    question_id uuid,
    body text NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_by uuid NOT NULL,
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    revision integer NOT NULL DEFAULT 1,
    CONSTRAINT law_provision_notes_body_check
      CHECK (
        body = btrim(body)
        AND length(body) BETWEEN 1 AND 4000
        AND translate(body, E'\n\r\t', '') !~ '[[:cntrl:]]'
      ),
    CONSTRAINT law_provision_notes_revision_check CHECK (revision >= 1),
    CONSTRAINT law_provision_notes_act_fkey
      FOREIGN KEY (act_id) REFERENCES public.legal_acts(id) ON DELETE CASCADE,
    CONSTRAINT law_provision_notes_provision_fkey
      FOREIGN KEY (act_id, provision_id)
      REFERENCES public.legal_provisions(act_id, id) ON DELETE CASCADE,
    CONSTRAINT law_provision_notes_version_fkey
      FOREIGN KEY (act_id, version_id)
      REFERENCES public.legal_act_versions(act_id, id) ON DELETE CASCADE,
    CONSTRAINT law_provision_notes_question_fkey
      FOREIGN KEY (tenant_id, question_id)
      REFERENCES public.knowledge_questions(tenant_id, id)
      ON DELETE SET NULL (question_id)
);

ALTER TABLE public.law_provision_notes OWNER TO postgres;

CREATE INDEX IF NOT EXISTS law_provision_notes_tenant_provision_idx
  ON public.law_provision_notes (tenant_id, provision_id, created_at DESC);
CREATE INDEX IF NOT EXISTS law_provision_notes_tenant_act_idx
  ON public.law_provision_notes (tenant_id, act_id, created_at DESC);
CREATE INDEX IF NOT EXISTS law_provision_notes_question_idx
  ON public.law_provision_notes (tenant_id, question_id)
  WHERE question_id IS NOT NULL;

ALTER TABLE public.law_provision_notes ENABLE ROW LEVEL SECURITY;

-- Lesen ist bewusst an die aktive Büromitgliedschaft gebunden, nicht an eine
-- Wissensberechtigung: Wer die Norm im eigenen Büro lesen darf, sieht auch die
-- Notizen des Büros. Andere Büros sehen nichts.
CREATE POLICY law_provision_notes_read ON public.law_provision_notes
  FOR SELECT TO authenticated
  USING (public.knowledge_qa_can_access(tenant_id));

REVOKE ALL ON TABLE public.law_provision_notes FROM anon, authenticated;
GRANT SELECT ON TABLE public.law_provision_notes TO authenticated;
GRANT ALL ON TABLE public.law_provision_notes TO service_role;

COMMENT ON TABLE public.law_provision_notes IS
  'Mandantenprivate Notizen zu einer Norm/Fassung; kein Bestandteil der Wissenssuche.';

DROP TRIGGER IF EXISTS trg_law_provision_notes_updated_at ON public.law_provision_notes;
CREATE TRIGGER trg_law_provision_notes_updated_at
  BEFORE UPDATE ON public.law_provision_notes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Prüft die Norm-, Fassungs- und Fragenzuordnung serverseitig. Die IDs werden
-- nie aus Freitext geraten und müssen alle zur selben Akte und zum selben Büro
-- gehören.
CREATE OR REPLACE FUNCTION public.law_provision_notes_list(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid DEFAULT NULL
) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_items jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für die Notizen dieses Büros.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.legal_provisions
    WHERE id = p_provision AND act_id = p_act
  ) THEN
    RAISE EXCEPTION 'Die Norm gehört nicht zur angegebenen Rechtsvorschrift.'
      USING ERRCODE = '22023';
  END IF;
  IF p_version IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.legal_provision_versions pv
    WHERE pv.provision_id = p_provision
      AND pv.act_id = p_act
      AND pv.act_version_id = p_version
  ) THEN
    RAISE EXCEPTION 'Die Fassung enthält diese Norm nicht.'
      USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(jsonb_agg(item ORDER BY created_at DESC, id), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT
      n.id,
      n.provision_id,
      n.version_id,
      n.question_id,
      n.body,
      n.revision,
      n.created_by,
      n.created_at,
      n.updated_at,
      coalesce(nullif(btrim(pr.display_name), ''), 'Unbekannt') AS author_name,
      v.version_label,
      q.title AS question_title,
      (n.created_by = auth.uid()) AS can_edit,
      n.created_at AS sort_created_at
    FROM public.law_provision_notes n
    LEFT JOIN public.profiles pr
      ON pr.user_id = n.created_by AND pr.tenant_id = n.tenant_id
    LEFT JOIN public.legal_act_versions v ON v.id = n.version_id
    LEFT JOIN public.knowledge_questions q
      ON q.id = n.question_id AND q.tenant_id = n.tenant_id
    WHERE n.tenant_id = p_tenant
      AND n.act_id = p_act
      AND n.provision_id = p_provision
      AND (p_version IS NULL OR n.version_id = p_version)
  ) item;

  RETURN jsonb_build_object('items', v_items, 'total', jsonb_array_length(v_items));
END $$;

ALTER FUNCTION public.law_provision_notes_list(uuid, uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_notes_list(uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_notes_list(uuid, uuid, uuid, uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_provision_notes_list(uuid, uuid, uuid, uuid) IS
  'Listet ausschließlich die Notizen des angegebenen Büros zu einer Norm; optional auf eine Fassung gefiltert.';

CREATE OR REPLACE FUNCTION public.law_provision_note_save(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid DEFAULT NULL,
  p_question uuid DEFAULT NULL,
  p_body text DEFAULT '',
  p_note uuid DEFAULT NULL,
  p_expected_revision integer DEFAULT NULL
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_body text := btrim(coalesce(p_body, ''));
  v_note public.law_provision_notes;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Notizen dieses Büros.'
      USING ERRCODE = '42501';
  END IF;
  IF length(v_body) < 1 OR length(v_body) > 4000
     OR translate(v_body, E'\n\r\t', '') ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Eine Notiz muss zwischen 1 und 4000 Zeichen lang sein und darf keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.legal_provisions
    WHERE id = p_provision AND act_id = p_act
  ) THEN
    RAISE EXCEPTION 'Die Norm gehört nicht zur angegebenen Rechtsvorschrift.'
      USING ERRCODE = '22023';
  END IF;
  IF p_version IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.legal_provision_versions pv
    WHERE pv.provision_id = p_provision
      AND pv.act_id = p_act
      AND pv.act_version_id = p_version
  ) THEN
    RAISE EXCEPTION 'Die Fassung enthält diese Norm nicht.'
      USING ERRCODE = '22023';
  END IF;
  IF p_question IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.knowledge_questions
    WHERE id = p_question AND tenant_id = p_tenant
  ) THEN
    RAISE EXCEPTION 'Die Wissensfrage gehört nicht zu diesem Büro.'
      USING ERRCODE = '22023';
  END IF;

  IF p_note IS NULL THEN
    INSERT INTO public.law_provision_notes (
      tenant_id, act_id, provision_id, version_id, question_id,
      body, created_by, updated_by
    ) VALUES (
      p_tenant, p_act, p_provision, p_version, p_question,
      v_body, auth.uid(), auth.uid()
    ) RETURNING * INTO v_note;
  ELSE
    SELECT * INTO v_note
    FROM public.law_provision_notes
    WHERE id = p_note
    FOR UPDATE;
    IF NOT FOUND OR v_note.tenant_id <> p_tenant THEN
      RAISE EXCEPTION 'Die Notiz existiert in diesem Büro nicht.'
        USING ERRCODE = '23503';
    END IF;
    IF v_note.created_by <> auth.uid() THEN
      RAISE EXCEPTION 'Nur die verfassende Person darf ihre Notiz ändern.'
        USING ERRCODE = '42501';
    END IF;
    IF v_note.act_id <> p_act OR v_note.provision_id <> p_provision THEN
      RAISE EXCEPTION 'Eine Notiz kann nicht auf eine andere Norm verschoben werden.'
        USING ERRCODE = '22023';
    END IF;
    IF p_expected_revision IS NOT NULL AND v_note.revision <> p_expected_revision THEN
      RAISE EXCEPTION 'Die Notiz wurde zwischenzeitlich geändert.'
        USING ERRCODE = '40001';
    END IF;
    UPDATE public.law_provision_notes
    SET body = v_body,
        version_id = p_version,
        question_id = p_question,
        updated_by = auth.uid(),
        revision = revision + 1
    WHERE id = p_note
    RETURNING * INTO v_note;
  END IF;

  RETURN jsonb_build_object(
    'id', v_note.id,
    'tenant_id', v_note.tenant_id,
    'provision_id', v_note.provision_id,
    'version_id', v_note.version_id,
    'question_id', v_note.question_id,
    'body', v_note.body,
    'revision', v_note.revision,
    'created_by', v_note.created_by,
    'created_at', v_note.created_at,
    'updated_at', v_note.updated_at
  );
END $$;

ALTER FUNCTION public.law_provision_note_save(uuid, uuid, uuid, uuid, uuid, text, uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_note_save(uuid, uuid, uuid, uuid, uuid, text, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_note_save(uuid, uuid, uuid, uuid, uuid, text, uuid, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_provision_note_save(uuid, uuid, uuid, uuid, uuid, text, uuid, integer) IS
  'Legt eine mandantenprivate Norm-Notiz an oder ändert die eigene Notiz mit Revisionsprüfung.';

CREATE OR REPLACE FUNCTION public.law_provision_note_delete(
  p_tenant uuid,
  p_note uuid
) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_note public.law_provision_notes;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Bitte anmelden.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_note
  FROM public.law_provision_notes
  WHERE id = p_note AND tenant_id = p_tenant
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Notiz existiert in diesem Büro nicht.'
      USING ERRCODE = '23503';
  END IF;
  IF v_note.created_by <> auth.uid() THEN
    RAISE EXCEPTION 'Nur die verfassende Person darf ihre Notiz löschen.'
      USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.law_provision_notes WHERE id = p_note;
  RETURN true;
END $$;

ALTER FUNCTION public.law_provision_note_delete(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_note_delete(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_note_delete(uuid, uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_provision_note_delete(uuid, uuid) IS
  'Löscht ausschließlich die eigene Notiz im angegebenen Büro.';

-- Aggregierte Nutzung des zentralen Rechtsbestands für Super-Admins.
-- Bewusst ohne Fragetexte, Notizinhalte oder Zuordnung zu einzelnen Büros:
-- ausgegeben werden nur Zählwerte und die betroffene Akte. Die Aufschlüsselung
-- nach offenen und beantworteten Fragen erlaubt die Priorisierung nach
-- Nutzung und Offenheit.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_usage(
  p_days integer DEFAULT 30
) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_since timestamp with time zone := now() - make_interval(days => v_days);
  v_totals jsonb;
  v_acts jsonb;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen die Corpus-Nutzung sehen.'
      USING ERRCODE = '42501';
  END IF;

  WITH usage AS (
    SELECT
      l.legal_act_id,
      count(DISTINCT l.question_id)::integer AS questions,
      count(DISTINCT l.question_id) FILTER (
        WHERE q.answer_content IS NULL AND q.archived_at IS NULL
      )::integer AS open_questions,
      count(DISTINCT l.question_id) FILTER (
        WHERE q.answer_content IS NOT NULL AND q.archived_at IS NULL
      )::integer AS answered_questions,
      count(DISTINCT l.tenant_id)::integer AS offices,
      max(l.created_at) AS last_used_at
    FROM public.knowledge_law_links l
    JOIN public.knowledge_questions q
      ON q.id = l.question_id AND q.tenant_id = l.tenant_id
    WHERE l.created_at >= v_since
      AND l.legal_act_id IS NOT NULL
      AND l.superseded_at IS NULL
    GROUP BY l.legal_act_id
  )
  SELECT
    jsonb_build_object(
      'window_days', v_days,
      'since', v_since,
      'questions', (SELECT count(DISTINCT l.question_id)::integer
                    FROM public.knowledge_law_links l
                    WHERE l.created_at >= v_since
                      AND l.legal_act_id IS NOT NULL
                      AND l.superseded_at IS NULL),
      'open_questions', (SELECT count(DISTINCT l.question_id)::integer
                         FROM public.knowledge_law_links l
                         JOIN public.knowledge_questions q ON q.id = l.question_id
                         WHERE l.created_at >= v_since
                           AND l.legal_act_id IS NOT NULL
                           AND l.superseded_at IS NULL
                           AND q.answer_content IS NULL
                           AND q.archived_at IS NULL),
      'answered_questions', (SELECT count(DISTINCT l.question_id)::integer
                             FROM public.knowledge_law_links l
                             JOIN public.knowledge_questions q ON q.id = l.question_id
                             WHERE l.created_at >= v_since
                               AND l.legal_act_id IS NOT NULL
                               AND l.superseded_at IS NULL
                               AND q.answer_content IS NOT NULL
                               AND q.archived_at IS NULL),
      'offices', (SELECT count(DISTINCT l.tenant_id)::integer
                  FROM public.knowledge_law_links l
                  WHERE l.created_at >= v_since
                    AND l.legal_act_id IS NOT NULL
                    AND l.superseded_at IS NULL),
      'notes', (SELECT count(*)::integer
                FROM public.law_provision_notes n
                WHERE n.created_at >= v_since)
    ),
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'title', a.title,
          'short_title', a.short_title,
          'official_abbreviation', a.official_abbreviation,
          'jurisdiction', a.jurisdiction,
          'archived_at', a.archived_at,
          'questions', u.questions,
          'open_questions', u.open_questions,
          'answered_questions', u.answered_questions,
          'offices', u.offices,
          'last_used_at', u.last_used_at
        )
        ORDER BY u.questions DESC, u.open_questions DESC, a.title
      ),
      '[]'::jsonb
    )
  INTO v_totals, v_acts
  FROM usage u
  JOIN public.legal_acts a ON a.id = u.legal_act_id;

  RETURN jsonb_build_object(
    'window_days', v_days,
    'since', v_since,
    'totals', v_totals,
    'acts', v_acts
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_usage(integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_usage(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_usage(integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_usage(integer) IS
  'Aggregierte Corpus-Nutzung ohne Fragetexte, Notizinhalte oder Bürozuordnung; nach Akte und Offenheit priorisierbar.';
