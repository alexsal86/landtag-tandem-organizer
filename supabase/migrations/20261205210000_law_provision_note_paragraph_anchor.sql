-- Exakter Absatz-Anker für die gemeinsamen Büronotizen.
--
-- Gemeinsame Büronotizen speicherten bisher nur das Absatzlabel. Bei
-- wiederholten Labels derselben geöffneten Norm (etwa zwei Absätze „(2)“)
-- führte ein Link aus der Büronotiz deshalb immer auf den ersten Absatz.
-- Jetzt trägt jede Büronotiz zusätzlich denselben kollisionsfreien Anker wie
-- persönliche Markierungen und private Notizen (`law-abs-2`, `law-abs-2~2`).
--
-- Der Anker bleibt ein reiner Prüfhinweis für den Link: Er ändert weder die
-- Normidentität noch die Fassungsbindung, wird nicht aus einer Textposition
-- geraten und ersetzt kein Absatzlabel. Ältere Notizen ohne Anker bleiben
-- lesbar und fallen in der Oberfläche auf den bisherigen labelbasierten Anker
-- zurück. Ein fehlender Anker beim Ändern löscht einen gespeicherten Anker
-- nicht. Es gibt keine neue Tabelle und keine neuen Schreibrechte: Die
-- bestehenden RLS-Regeln und SECURITY-DEFINER-RPCs bleiben maßgeblich.

ALTER TABLE public.law_provision_notes
  ADD COLUMN IF NOT EXISTS paragraph_anchor text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'law_provision_notes_paragraph_anchor_check'
      AND conrelid = 'public.law_provision_notes'::regclass
  ) THEN
    ALTER TABLE public.law_provision_notes
      ADD CONSTRAINT law_provision_notes_paragraph_anchor_check
      CHECK (
        paragraph_anchor IS NULL
        OR (
          paragraph_anchor = btrim(paragraph_anchor)
          AND length(paragraph_anchor) BETWEEN 1 AND 420
          AND paragraph_anchor ~ '^law-abs-[A-Za-z0-9._~-]+$'
        )
      );
  END IF;
END $$;

COMMENT ON COLUMN public.law_provision_notes.paragraph_anchor IS
  'Exakter, kollisionsfreier Absatz-Anker der Büronotiz; NULL bei älteren Notizen ohne Anker.';

-- Die bisherigen Signaturen ohne Anker werden entfernt, damit keine zwei
-- überladbaren Speicherwege parallel bestehen. Aufrufer ohne Anker bleiben
-- gültig, weil der neue Parameter optional ist.
DROP FUNCTION IF EXISTS public.law_provision_note_save(
  uuid, uuid, uuid, uuid, uuid, text, uuid, integer
);
DROP FUNCTION IF EXISTS public.law_provision_note_save(
  uuid, uuid, uuid, uuid, uuid, text, uuid, integer, text
);
DROP FUNCTION IF EXISTS private.law_provision_note_save_internal(
  uuid, uuid, uuid, uuid, uuid, text, uuid, integer, text
);

CREATE OR REPLACE FUNCTION private.law_provision_note_save_internal(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid,
  p_question uuid,
  p_body text,
  p_note uuid,
  p_expected_revision integer,
  p_paragraph text,
  p_paragraph_anchor text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_body text := btrim(coalesce(p_body, ''));
  v_paragraph text := nullif(btrim(coalesce(p_paragraph, '')), '');
  v_anchor text := nullif(btrim(coalesce(p_paragraph_anchor, '')), '');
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
  IF v_paragraph IS NOT NULL AND length(v_paragraph) > 40 THEN
    RAISE EXCEPTION 'Der Absatzbezug darf höchstens 40 Zeichen lang sein.'
      USING ERRCODE = '22023';
  END IF;
  IF v_anchor IS NOT NULL AND (
    length(v_anchor) > 420
    OR v_anchor !~ '^law-abs-[A-Za-z0-9._~-]+$'
  ) THEN
    RAISE EXCEPTION 'Der Absatz-Anker einer Büronotiz ist ungültig.'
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
      body, paragraph_label, paragraph_anchor, created_by, updated_by
    ) VALUES (
      p_tenant, p_act, p_provision, p_version, p_question,
      v_body, v_paragraph, v_anchor, auth.uid(), auth.uid()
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
        paragraph_label = v_paragraph,
        paragraph_anchor = coalesce(v_anchor, paragraph_anchor),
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
    'paragraph_label', v_note.paragraph_label,
    'paragraph_anchor', v_note.paragraph_anchor,
    'body', v_note.body,
    'revision', v_note.revision,
    'created_by', v_note.created_by,
    'created_at', v_note.created_at,
    'updated_at', v_note.updated_at
  );
END $$;

ALTER FUNCTION private.law_provision_note_save_internal(
  uuid, uuid, uuid, uuid, uuid, text, uuid, integer, text, text
) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.law_provision_note_save_internal(
  uuid, uuid, uuid, uuid, uuid, text, uuid, integer, text, text
) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.law_provision_note_save(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid DEFAULT NULL,
  p_question uuid DEFAULT NULL,
  p_body text DEFAULT '',
  p_note uuid DEFAULT NULL,
  p_expected_revision integer DEFAULT NULL,
  p_paragraph text DEFAULT NULL,
  p_paragraph_anchor text DEFAULT NULL
) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT private.law_provision_note_save_internal(
    p_tenant, p_act, p_provision, p_version, p_question,
    p_body, p_note, p_expected_revision, p_paragraph, p_paragraph_anchor
  );
$$;

ALTER FUNCTION public.law_provision_note_save(
  uuid, uuid, uuid, uuid, uuid, text, uuid, integer, text, text
) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_note_save(
  uuid, uuid, uuid, uuid, uuid, text, uuid, integer, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_note_save(
  uuid, uuid, uuid, uuid, uuid, text, uuid, integer, text, text
) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_provision_note_save(
  uuid, uuid, uuid, uuid, uuid, text, uuid, integer, text, text
) IS
  'Legt eine gemeinsame Büronotiz mit exaktem Absatz-Anker an oder ändert die eigene Notiz mit Revisionsprüfung; ein fehlender Anker löscht einen gespeicherten Anker nicht.';

-- Die Liste liefert den gespeicherten Anker mit, damit die Oberfläche
-- wiederholte Labels direkt dem richtigen Absatz zuordnet.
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

  SELECT coalesce(jsonb_agg(item ORDER BY item.sort_created_at DESC, item.id), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT
      n.id,
      n.provision_id,
      n.version_id,
      n.question_id,
      n.body,
      n.paragraph_label,
      n.paragraph_anchor,
      n.revision,
      n.created_by,
      n.created_at,
      n.updated_at,
      coalesce(nullif(btrim(pr.display_name), ''), 'Unbekannt') AS author_name,
      v.version_label,
      q.title AS question_title,
      (n.created_by = auth.uid()) AS can_edit,
      (n.created_by = auth.uid()) AS can_delete,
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
  'Listet ausschließlich die Notizen des angegebenen Büros zu einer Norm samt exaktem Absatz-Anker; optional auf eine Fassung gefiltert.';
