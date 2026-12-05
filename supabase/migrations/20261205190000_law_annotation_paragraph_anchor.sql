-- Exakter Absatz-Anker an persönlichen Markierungen und privaten Notizen.
--
-- Bisher speicherten beide Ebenen nur das Absatzlabel. Bei wiederholten
-- Labels derselben geöffneten Norm (etwa zwei Absätze „(2)“) führte ein Link
-- aus der persönlichen Liste deshalb immer auf den ersten Absatz. Jetzt trägt
-- jede Markierung und jede private Notiz zusätzlich den kollisionsfreien Anker
-- des ausgewählten Absatzes (`law-abs-2`, `law-abs-2~2` usw.).
--
-- Der Anker bleibt ein reiner Prüfhinweis für den Link: Er ändert weder die
-- Normidentität noch die Fassungsbindung, wird nicht aus einer Textposition
-- geraten und ersetzt kein Absatzlabel. Ältere Zeilen ohne Anker bleiben
-- lesbar und fallen in der Oberfläche auf den bisherigen labelbasierten Anker
-- zurück. Beim ausdrücklichen Übernehmen in eine andere Fassung wird der
-- Quellanker nicht übertragen, weil er dort eine andere Stelle bezeichnen
-- könnte; die Zielzeile entsteht wie bisher ohne Anker.
--
-- Es gibt keine neue Tabelle und keine neuen Schreibrechte: Die bestehenden
-- RLS-Regeln und SECURITY-DEFINER-RPCs bleiben maßgeblich.

ALTER TABLE public.law_text_highlights
  ADD COLUMN IF NOT EXISTS paragraph_anchor text;
ALTER TABLE public.law_private_notes
  ADD COLUMN IF NOT EXISTS paragraph_anchor text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'law_text_highlights_paragraph_anchor_check'
      AND conrelid = 'public.law_text_highlights'::regclass
  ) THEN
    ALTER TABLE public.law_text_highlights
      ADD CONSTRAINT law_text_highlights_paragraph_anchor_check
      CHECK (
        paragraph_anchor IS NULL
        OR (
          paragraph_anchor = btrim(paragraph_anchor)
          AND length(paragraph_anchor) BETWEEN 1 AND 420
          AND paragraph_anchor ~ '^law-abs-[A-Za-z0-9._~-]+$'
        )
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'law_private_notes_paragraph_anchor_check'
      AND conrelid = 'public.law_private_notes'::regclass
  ) THEN
    ALTER TABLE public.law_private_notes
      ADD CONSTRAINT law_private_notes_paragraph_anchor_check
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

COMMENT ON COLUMN public.law_text_highlights.paragraph_anchor IS
  'Exakter, kollisionsfreier Absatz-Anker des markierten Absatzes; NULL bei älteren Markierungen ohne Anker.';
COMMENT ON COLUMN public.law_private_notes.paragraph_anchor IS
  'Exakter, kollisionsfreier Absatz-Anker der Notiz; NULL bei älteren Notizen ohne Anker.';

-- Beide Listen liefern den gespeicherten Anker mit, damit die Oberfläche
-- wiederholte Labels direkt dem richtigen Absatz zuordnen kann.
CREATE OR REPLACE FUNCTION public.law_text_highlights_list(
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
  PERFORM private.law_annotation_guard(p_tenant, p_act, p_provision);
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', h.id,
      'quote', h.quote,
      'context_before', h.context_before,
      'context_after', h.context_after,
      'paragraph_label', h.paragraph_label,
      'paragraph_anchor', h.paragraph_anchor,
      'version_id', h.version_id,
      'version_label', v.version_label,
      'version_valid_from', v.valid_from,
      'quote_start', h.quote_start,
      'quote_end', h.quote_end,
      'is_other_version', p_version IS NOT NULL AND h.version_id <> p_version,
      'created_at', h.created_at
    )
    ORDER BY h.created_at DESC, h.id
  ), '[]'::jsonb)
  INTO v_items
  FROM public.law_text_highlights h
  LEFT JOIN public.legal_act_versions v ON v.id = h.version_id
  WHERE h.tenant_id = p_tenant
    AND h.user_id = auth.uid()
    AND h.act_id = p_act
    AND h.provision_id = p_provision
    AND (p_version IS NULL OR h.version_id = p_version);

  RETURN jsonb_build_object('items', v_items, 'total', jsonb_array_length(v_items));
END $$;

ALTER FUNCTION public.law_text_highlights_list(uuid, uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_text_highlights_list(uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_text_highlights_list(uuid, uuid, uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.law_private_notes_list(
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
  PERFORM private.law_annotation_guard(p_tenant, p_act, p_provision);
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', n.id,
      'body', n.body,
      'revision', n.revision,
      'paragraph_label', n.paragraph_label,
      'paragraph_anchor', n.paragraph_anchor,
      'version_id', n.version_id,
      'version_label', v.version_label,
      'is_other_version', p_version IS NOT NULL AND n.version_id IS NOT NULL AND n.version_id <> p_version,
      'highlight_id', n.highlight_id,
      'created_at', n.created_at,
      'updated_at', n.updated_at
    )
    ORDER BY n.created_at DESC, n.id
  ), '[]'::jsonb)
  INTO v_items
  FROM public.law_private_notes n
  LEFT JOIN public.legal_act_versions v ON v.id = n.version_id
  WHERE n.tenant_id = p_tenant
    AND n.user_id = auth.uid()
    AND n.act_id = p_act
    AND n.provision_id = p_provision;

  RETURN jsonb_build_object('items', v_items, 'total', jsonb_array_length(v_items));
END $$;

ALTER FUNCTION public.law_private_notes_list(uuid, uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_private_notes_list(uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_private_notes_list(uuid, uuid, uuid, uuid) TO authenticated, service_role;

-- Die bisherige Signatur ohne Anker wird entfernt, damit keine zwei
-- überladbaren Speicherwege parallel bestehen. Aufrufer ohne Anker bleiben
-- gültig, weil der neue Parameter optional ist; ein fehlender Anker löscht
-- einen bereits gespeicherten Anker nicht.
DROP FUNCTION IF EXISTS public.law_text_highlight_save(
  uuid, uuid, uuid, uuid, text, text, text, text, integer, integer
);

CREATE OR REPLACE FUNCTION public.law_text_highlight_save(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid,
  p_quote text,
  p_paragraph text DEFAULT NULL,
  p_before text DEFAULT NULL,
  p_after text DEFAULT NULL,
  p_start integer DEFAULT NULL,
  p_end integer DEFAULT NULL,
  p_paragraph_anchor text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_quote text := btrim(coalesce(p_quote, ''));
  v_paragraph text := nullif(btrim(coalesce(p_paragraph, '')), '');
  v_anchor text := nullif(btrim(coalesce(p_paragraph_anchor, '')), '');
  v_before text := coalesce(p_before, '');
  v_after text := coalesce(p_after, '');
  v_row public.law_text_highlights;
BEGIN
  PERFORM private.law_annotation_guard(p_tenant, p_act, p_provision, p_version);
  PERFORM private.law_annotation_validate_text(
    v_quote, v_paragraph, v_before, v_after
  );

  IF (p_start IS NULL) <> (p_end IS NULL) THEN
    RAISE EXCEPTION 'Die Zeichenposition einer Markierung muss Anfang und Ende gemeinsam angeben.'
      USING ERRCODE = '22023';
  END IF;
  IF p_start IS NOT NULL AND (p_start < 0 OR p_end <= p_start) THEN
    RAISE EXCEPTION 'Die Zeichenposition einer Markierung ist ungültig.'
      USING ERRCODE = '22023';
  END IF;
  IF v_anchor IS NOT NULL AND (
    length(v_anchor) > 420
    OR v_anchor !~ '^law-abs-[A-Za-z0-9._~-]+$'
  ) THEN
    RAISE EXCEPTION 'Der Absatz-Anker einer Markierung ist ungültig.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.law_text_highlights (
    tenant_id, user_id, act_id, provision_id, version_id,
    paragraph_label, paragraph_anchor, quote, quote_start, quote_end,
    context_before, context_after
  ) VALUES (
    p_tenant, auth.uid(), p_act, p_provision, p_version,
    v_paragraph, v_anchor, v_quote, p_start, p_end,
    v_before, v_after
  )
  ON CONFLICT (
    tenant_id, user_id, version_id, provision_id, quote,
    coalesce(paragraph_label, ''),
    coalesce(quote_start, -1),
    coalesce(quote_end, -1)
  )
  DO UPDATE SET
    paragraph_anchor = coalesce(
      excluded.paragraph_anchor,
      public.law_text_highlights.paragraph_anchor
    ),
    context_before = excluded.context_before,
    context_after = excluded.context_after,
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'quote', v_row.quote,
    'paragraph_label', v_row.paragraph_label,
    'paragraph_anchor', v_row.paragraph_anchor,
    'version_id', v_row.version_id,
    'quote_start', v_row.quote_start,
    'quote_end', v_row.quote_end,
    'created_at', v_row.created_at
  );
END $$;

ALTER FUNCTION public.law_text_highlight_save(
  uuid, uuid, uuid, uuid, text, text, text, text, integer, integer, text
) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_text_highlight_save(
  uuid, uuid, uuid, uuid, text, text, text, text, integer, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_text_highlight_save(
  uuid, uuid, uuid, uuid, text, text, text, text, integer, integer, text
) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_text_highlight_save(
  uuid, uuid, uuid, uuid, text, text, text, text, integer, integer, text
) IS
  'Speichert oder aktualisiert eine persönliche Markierung mit Zeichenposition und exaktem Absatz-Anker ausschließlich im angegebenen Büro; ein fehlender Anker löscht einen gespeicherten Anker nicht.';

DROP FUNCTION IF EXISTS public.law_private_note_save(
  uuid, uuid, uuid, text, uuid, text, uuid, uuid, integer
);

CREATE OR REPLACE FUNCTION public.law_private_note_save(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_body text,
  p_version uuid DEFAULT NULL,
  p_paragraph text DEFAULT NULL,
  p_highlight uuid DEFAULT NULL,
  p_note uuid DEFAULT NULL,
  p_expected_revision integer DEFAULT NULL,
  p_paragraph_anchor text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_body text := btrim(coalesce(p_body, ''));
  v_paragraph text := nullif(btrim(coalesce(p_paragraph, '')), '');
  v_anchor text := nullif(btrim(coalesce(p_paragraph_anchor, '')), '');
  v_row public.law_private_notes;
BEGIN
  PERFORM private.law_annotation_guard(p_tenant, p_act, p_provision, p_version);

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
    RAISE EXCEPTION 'Der Absatz-Anker einer Notiz ist ungültig.'
      USING ERRCODE = '22023';
  END IF;
  IF p_highlight IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.law_text_highlights h
    WHERE h.id = p_highlight AND h.user_id = auth.uid() AND h.tenant_id = p_tenant
  ) THEN
    RAISE EXCEPTION 'Die Markierung gehört nicht zu diesem Konto.'
      USING ERRCODE = '22023';
  END IF;

  IF p_note IS NULL THEN
    INSERT INTO public.law_private_notes (
      tenant_id, user_id, act_id, provision_id, version_id,
      paragraph_label, paragraph_anchor, highlight_id, body
    ) VALUES (
      p_tenant, auth.uid(), p_act, p_provision, p_version,
      v_paragraph, v_anchor, p_highlight, v_body
    ) RETURNING * INTO v_row;
  ELSE
    SELECT * INTO v_row
    FROM public.law_private_notes
    WHERE id = p_note AND tenant_id = p_tenant AND user_id = auth.uid()
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Die Notiz existiert für dieses Konto nicht.'
        USING ERRCODE = '23503';
    END IF;
    IF p_expected_revision IS NOT NULL AND v_row.revision <> p_expected_revision THEN
      RAISE EXCEPTION 'Die Notiz wurde zwischenzeitlich geändert.'
        USING ERRCODE = '40001';
    END IF;
    UPDATE public.law_private_notes
    SET body = v_body,
        version_id = p_version,
        paragraph_label = v_paragraph,
        paragraph_anchor = coalesce(v_anchor, paragraph_anchor),
        highlight_id = p_highlight,
        revision = revision + 1,
        updated_at = now()
    WHERE id = p_note
    RETURNING * INTO v_row;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'body', v_row.body,
    'revision', v_row.revision,
    'paragraph_label', v_row.paragraph_label,
    'paragraph_anchor', v_row.paragraph_anchor,
    'version_id', v_row.version_id,
    'updated_at', v_row.updated_at
  );
END $$;

ALTER FUNCTION public.law_private_note_save(
  uuid, uuid, uuid, text, uuid, text, uuid, uuid, integer, text
) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_private_note_save(
  uuid, uuid, uuid, text, uuid, text, uuid, uuid, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_private_note_save(
  uuid, uuid, uuid, text, uuid, text, uuid, uuid, integer, text
) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_private_note_save(
  uuid, uuid, uuid, text, uuid, text, uuid, uuid, integer, text
) IS
  'Legt eine private Norm-Notiz mit exaktem Absatz-Anker an oder ändert die eigene Notiz mit Revisionsprüfung; ein fehlender Anker löscht einen gespeicherten Anker nicht.';
