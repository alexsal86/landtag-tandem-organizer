-- Notizen und Markierungen im Gesetzesbereich.
--
-- Ergänzt vier getrennte Bausteine, die bewusst nicht in den Wissensbestand
-- fließen:
--   1. persönliche, fassungsgebundene Textmarker je Konto,
--   2. persönliche Norm-Notizen (nur für die verfassende Person sichtbar),
--   3. Änderungshistorie und @Erwähnungen der gemeinsamen Büronotizen,
--   4. Aufgabenbezüge zu einer Norm.
--
-- Fassungsbindung: Markierungen und fassungsgebundene Notizen tragen immer
-- die Fassungs-ID, in der sie entstanden sind. Eine Übernahme auf eine andere
-- Fassung geschieht nie automatisch, sondern nur über die expliziten
-- *_carry-RPCs, die prüfen, ob der markierte Text in der Ziel-Fassung noch
-- wörtlich vorkommt.

-- 1. Absatzbezug für die gemeinsamen Büronotizen ----------------------------
ALTER TABLE public.law_provision_notes
  ADD COLUMN IF NOT EXISTS paragraph_label text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'law_provision_notes_paragraph_check'
      AND conrelid = 'public.law_provision_notes'::regclass
  ) THEN
    ALTER TABLE public.law_provision_notes
      ADD CONSTRAINT law_provision_notes_paragraph_check
      CHECK (
        paragraph_label IS NULL
        OR (
          paragraph_label = btrim(paragraph_label)
          AND length(paragraph_label) BETWEEN 1 AND 40
          AND translate(paragraph_label, E'\n\r\t', '') !~ '[[:cntrl:]]'
        )
      );
  END IF;
END $$;

COMMENT ON COLUMN public.law_provision_notes.paragraph_label IS
  'Optionaler Absatzbezug der Büronotiz, z. B. „(2)“. Wird nie aus einer Position im gerenderten Text geraten.';

-- 2. Persönliche Textmarker ------------------------------------------------

CREATE TABLE IF NOT EXISTS public.law_text_highlights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  act_id uuid NOT NULL,
  provision_id uuid NOT NULL,
  version_id uuid NOT NULL,
  paragraph_label text,
  quote text NOT NULL,
  context_before text NOT NULL DEFAULT '',
  context_after text NOT NULL DEFAULT '',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT law_text_highlights_quote_check
    CHECK (
      quote = btrim(quote)
      AND length(quote) BETWEEN 1 AND 1000
      AND translate(quote, E'\n\r\t', '') !~ '[[:cntrl:]]'
    ),
  CONSTRAINT law_text_highlights_context_check
    CHECK (length(context_before) <= 400 AND length(context_after) <= 400),
  CONSTRAINT law_text_highlights_paragraph_check
    CHECK (
      paragraph_label IS NULL
      OR (
        paragraph_label = btrim(paragraph_label)
        AND length(paragraph_label) BETWEEN 1 AND 40
      )
    ),
  CONSTRAINT law_text_highlights_act_fkey
    FOREIGN KEY (act_id) REFERENCES public.legal_acts(id) ON DELETE CASCADE,
  CONSTRAINT law_text_highlights_provision_fkey
    FOREIGN KEY (act_id, provision_id)
    REFERENCES public.legal_provisions(act_id, id) ON DELETE CASCADE,
  CONSTRAINT law_text_highlights_version_fkey
    FOREIGN KEY (act_id, version_id)
    REFERENCES public.legal_act_versions(act_id, id) ON DELETE CASCADE
);

ALTER TABLE public.law_text_highlights OWNER TO postgres;

CREATE UNIQUE INDEX IF NOT EXISTS law_text_highlights_unique_idx
  ON public.law_text_highlights (
    user_id, version_id, provision_id, quote,
    coalesce(paragraph_label, '')
  );
CREATE INDEX IF NOT EXISTS law_text_highlights_provision_idx
  ON public.law_text_highlights (tenant_id, user_id, provision_id, created_at DESC);

ALTER TABLE public.law_text_highlights ENABLE ROW LEVEL SECURITY;

CREATE POLICY law_text_highlights_select_own
  ON public.law_text_highlights
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.knowledge_qa_can_access(tenant_id));

CREATE POLICY law_text_highlights_delete_own
  ON public.law_text_highlights
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND public.knowledge_qa_can_access(tenant_id));

REVOKE ALL ON TABLE public.law_text_highlights FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON TABLE public.law_text_highlights TO authenticated;
GRANT ALL ON TABLE public.law_text_highlights TO service_role;

COMMENT ON TABLE public.law_text_highlights IS
  'Persönliche, fassungsgebundene Textmarker je Konto und Büro. Nur die verfassende Person sieht und löscht sie; geschrieben wird ausschließlich über RPCs.';

DROP TRIGGER IF EXISTS trg_law_text_highlights_updated_at ON public.law_text_highlights;
CREATE TRIGGER trg_law_text_highlights_updated_at
  BEFORE UPDATE ON public.law_text_highlights
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Persönliche Norm-Notizen ----------------------------------------------

CREATE TABLE IF NOT EXISTS public.law_private_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  act_id uuid NOT NULL,
  provision_id uuid NOT NULL,
  version_id uuid,
  paragraph_label text,
  highlight_id uuid REFERENCES public.law_text_highlights(id) ON DELETE SET NULL,
  body text NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT law_private_notes_body_check
    CHECK (
      body = btrim(body)
      AND length(body) BETWEEN 1 AND 4000
      AND translate(body, E'\n\r\t', '') !~ '[[:cntrl:]]'
    ),
  CONSTRAINT law_private_notes_revision_check CHECK (revision >= 1),
  CONSTRAINT law_private_notes_paragraph_check
    CHECK (
      paragraph_label IS NULL
      OR (
        paragraph_label = btrim(paragraph_label)
        AND length(paragraph_label) BETWEEN 1 AND 40
      )
    ),
  CONSTRAINT law_private_notes_act_fkey
    FOREIGN KEY (act_id) REFERENCES public.legal_acts(id) ON DELETE CASCADE,
  CONSTRAINT law_private_notes_provision_fkey
    FOREIGN KEY (act_id, provision_id)
    REFERENCES public.legal_provisions(act_id, id) ON DELETE CASCADE,
  CONSTRAINT law_private_notes_version_fkey
    FOREIGN KEY (act_id, version_id)
    REFERENCES public.legal_act_versions(act_id, id) ON DELETE CASCADE
);

ALTER TABLE public.law_private_notes OWNER TO postgres;

CREATE INDEX IF NOT EXISTS law_private_notes_provision_idx
  ON public.law_private_notes (tenant_id, user_id, provision_id, created_at DESC);

ALTER TABLE public.law_private_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY law_private_notes_select_own
  ON public.law_private_notes
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.knowledge_qa_can_access(tenant_id));

CREATE POLICY law_private_notes_delete_own
  ON public.law_private_notes
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND public.knowledge_qa_can_access(tenant_id));

REVOKE ALL ON TABLE public.law_private_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON TABLE public.law_private_notes TO authenticated;
GRANT ALL ON TABLE public.law_private_notes TO service_role;

COMMENT ON TABLE public.law_private_notes IS
  'Persönliche Norm-Notizen je Konto und Büro, optional fassungs- und absatzgebunden. Nicht sichtbar für andere Büromitglieder, kein Wissensbestand.';

DROP TRIGGER IF EXISTS trg_law_private_notes_updated_at ON public.law_private_notes;
CREATE TRIGGER trg_law_private_notes_updated_at
  BEFORE UPDATE ON public.law_private_notes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4. Historie und Erwähnungen der gemeinsamen Büronotizen -------------------

CREATE TABLE IF NOT EXISTS public.law_provision_note_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  note_id uuid NOT NULL,
  act_id uuid NOT NULL,
  provision_id uuid NOT NULL,
  version_id uuid,
  paragraph_label text,
  event text NOT NULL CHECK (event IN ('created', 'updated', 'deleted')),
  body text NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  actor_id uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.law_provision_note_events OWNER TO postgres;

CREATE INDEX IF NOT EXISTS law_provision_note_events_note_idx
  ON public.law_provision_note_events (tenant_id, note_id, created_at DESC);

ALTER TABLE public.law_provision_note_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY law_provision_note_events_read
  ON public.law_provision_note_events
  FOR SELECT TO authenticated
  USING (public.knowledge_qa_can_access(tenant_id));

REVOKE ALL ON TABLE public.law_provision_note_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.law_provision_note_events TO authenticated;
GRANT ALL ON TABLE public.law_provision_note_events TO service_role;

COMMENT ON TABLE public.law_provision_note_events IS
  'Append-only-Änderungshistorie der gemeinsamen Büronotizen. Wird ausschließlich vom Trigger auf law_provision_notes geschrieben; die Notizkopie bleibt auch nach dem Löschen erhalten.';

CREATE TABLE IF NOT EXISTS public.law_provision_note_mentions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  note_id uuid NOT NULL,
  act_id uuid NOT NULL,
  provision_id uuid NOT NULL,
  mentioned_user_id uuid NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT law_provision_note_mentions_unique
    UNIQUE (note_id, mentioned_user_id)
);

ALTER TABLE public.law_provision_note_mentions OWNER TO postgres;

CREATE INDEX IF NOT EXISTS law_provision_note_mentions_user_idx
  ON public.law_provision_note_mentions (tenant_id, mentioned_user_id, created_at DESC);

ALTER TABLE public.law_provision_note_mentions ENABLE ROW LEVEL SECURITY;

CREATE POLICY law_provision_note_mentions_read
  ON public.law_provision_note_mentions
  FOR SELECT TO authenticated
  USING (public.knowledge_qa_can_access(tenant_id));

REVOKE ALL ON TABLE public.law_provision_note_mentions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.law_provision_note_mentions TO authenticated;
GRANT ALL ON TABLE public.law_provision_note_mentions TO service_role;

COMMENT ON TABLE public.law_provision_note_mentions IS
  'Aus den Notiztexten abgeleitete @Erwähnungen. Wird ausschließlich vom Notiz-Trigger gepflegt; Benachrichtigungen laufen über create_notification.';

-- Der Typ muss je Mandant vorhanden sein, sonst verwirft create_notification
-- die Meldung stillschweigend.
INSERT INTO public.notification_types (tenant_id, name, label, description, category, is_active)
SELECT t.id, 'law_note_mention', 'Erwähnung in Gesetzesnotiz',
       'Sie wurden in einer gemeinsamen Notiz zu einer Gesetzesnorm erwähnt.',
       'info', true
FROM public.tenants t
ON CONFLICT (tenant_id, name) DO NOTHING;

CREATE OR REPLACE FUNCTION public.seed_law_note_notification_types()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  INSERT INTO public.notification_types (tenant_id, name, label, description, category, is_active)
  VALUES (
    NEW.id, 'law_note_mention', 'Erwähnung in Gesetzesnotiz',
    'Sie wurden in einer gemeinsamen Notiz zu einer Gesetzesnorm erwähnt.',
    'info', true
  )
  ON CONFLICT (tenant_id, name) DO NOTHING;
  RETURN NEW;
END $$;

ALTER FUNCTION public.seed_law_note_notification_types() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.seed_law_note_notification_types() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_seed_law_note_notification_types ON public.tenants;
CREATE TRIGGER trg_seed_law_note_notification_types
  AFTER INSERT ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.seed_law_note_notification_types();

-- 5. Prüfhelfer ------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.law_annotation_guard(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Berechtigung für Notizen und Markierungen dieses Büros.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.legal_provisions p
    WHERE p.id = p_provision AND p.act_id = p_act
  ) THEN
    RAISE EXCEPTION 'Die Norm gehört nicht zur angegebenen Rechtsvorschrift.'
      USING ERRCODE = '22023';
  END IF;
  IF p_version IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.legal_provision_versions pv
    WHERE pv.provision_id = p_provision
      AND pv.act_id = p_act
      AND pv.act_version_id = p_version
  ) THEN
    RAISE EXCEPTION 'Die Fassung enthält diese Norm nicht.'
      USING ERRCODE = '22023';
  END IF;
END $$;

ALTER FUNCTION private.law_annotation_guard(uuid, uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.law_annotation_guard(uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Prüft, ob ein markierter Text in einer Fassung noch wörtlich vorkommt.
-- Grundlage ist der gefaltete Wortlaut, damit Schreibvarianten (ä/ae) die
-- Prüfung nicht künstlich scheitern lassen.
CREATE OR REPLACE FUNCTION public.law_provision_text_present(
  p_act uuid,
  p_provision uuid,
  p_version uuid,
  p_quote text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.legal_provision_versions pv
    WHERE pv.act_id = p_act
      AND pv.provision_id = p_provision
      AND pv.act_version_id = p_version
      AND length(public.legal_search_fold(coalesce(p_quote, ''))) >= 3
      AND public.legal_search_fold(pv.search_text)
          LIKE '%' || public.legal_search_fold(p_quote) || '%'
  );
$$;

ALTER FUNCTION public.law_provision_text_present(uuid, uuid, uuid, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_text_present(uuid, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_text_present(uuid, uuid, uuid, text) TO authenticated, service_role;

-- 6. Textmarker-RPCs -------------------------------------------------------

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
      'version_id', h.version_id,
      'version_label', v.version_label,
      'version_valid_from', v.valid_from,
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

CREATE OR REPLACE FUNCTION public.law_text_highlight_save(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid,
  p_quote text,
  p_paragraph text DEFAULT NULL,
  p_before text DEFAULT NULL,
  p_after text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_quote text := btrim(coalesce(p_quote, ''));
  v_paragraph text := nullif(btrim(coalesce(p_paragraph, '')), '');
  v_before text := left(coalesce(p_before, ''), 400);
  v_after text := left(coalesce(p_after, ''), 400);
  v_row public.law_text_highlights;
BEGIN
  PERFORM private.law_annotation_guard(p_tenant, p_act, p_provision, p_version);

  IF length(v_quote) < 1 OR length(v_quote) > 1000
     OR translate(v_quote, E'\n\r\t', '') ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Eine Markierung muss zwischen 1 und 1000 Zeichen lang sein und darf keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF v_paragraph IS NOT NULL AND length(v_paragraph) > 40 THEN
    RAISE EXCEPTION 'Der Absatzbezug darf höchstens 40 Zeichen lang sein.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.law_text_highlights (
    tenant_id, user_id, act_id, provision_id, version_id,
    paragraph_label, quote, context_before, context_after
  ) VALUES (
    p_tenant, auth.uid(), p_act, p_provision, p_version,
    v_paragraph, v_quote, v_before, v_after
  )
  ON CONFLICT (user_id, version_id, provision_id, quote, coalesce(paragraph_label, ''))
  DO UPDATE SET
    context_before = excluded.context_before,
    context_after = excluded.context_after,
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'quote', v_row.quote,
    'paragraph_label', v_row.paragraph_label,
    'version_id', v_row.version_id,
    'created_at', v_row.created_at
  );
END $$;

ALTER FUNCTION public.law_text_highlight_save(uuid, uuid, uuid, uuid, text, text, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_text_highlight_save(uuid, uuid, uuid, uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_text_highlight_save(uuid, uuid, uuid, uuid, text, text, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.law_text_highlight_delete(
  p_tenant uuid,
  p_highlight uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_deleted integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Bitte anmelden.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.law_text_highlights
  WHERE id = p_highlight
    AND tenant_id = p_tenant
    AND user_id = auth.uid();
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END $$;

ALTER FUNCTION public.law_text_highlight_delete(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_text_highlight_delete(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_text_highlight_delete(uuid, uuid) TO authenticated, service_role;

-- Eine Markierung wird nur auf ausdrückliche Anforderung auf eine andere
-- Fassung übertragen und nur, wenn der markierte Text dort noch steht.
CREATE OR REPLACE FUNCTION public.law_text_highlight_carry(
  p_tenant uuid,
  p_highlight uuid,
  p_target_version uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_source public.law_text_highlights;
  v_row public.law_text_highlights;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Bitte anmelden.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_source
  FROM public.law_text_highlights
  WHERE id = p_highlight AND tenant_id = p_tenant AND user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Markierung existiert nicht für dieses Konto.'
      USING ERRCODE = '23503';
  END IF;
  PERFORM private.law_annotation_guard(
    p_tenant, v_source.act_id, v_source.provision_id, p_target_version
  );
  IF NOT public.law_provision_text_present(
    v_source.act_id, v_source.provision_id, p_target_version, v_source.quote
  ) THEN
    RAISE EXCEPTION 'Der markierte Text steht in der gewählten Fassung nicht mehr; die Markierung bleibt an ihrer Ursprungsfassung.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.law_text_highlights (
    tenant_id, user_id, act_id, provision_id, version_id,
    paragraph_label, quote, context_before, context_after
  ) VALUES (
    p_tenant, auth.uid(), v_source.act_id, v_source.provision_id, p_target_version,
    v_source.paragraph_label, v_source.quote, v_source.context_before, v_source.context_after
  )
  ON CONFLICT (user_id, version_id, provision_id, quote, coalesce(paragraph_label, ''))
  DO UPDATE SET updated_at = now()
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('id', v_row.id, 'version_id', v_row.version_id);
END $$;

ALTER FUNCTION public.law_text_highlight_carry(uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_text_highlight_carry(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_text_highlight_carry(uuid, uuid, uuid) TO authenticated, service_role;

-- 7. Private Notizen -------------------------------------------------------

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

CREATE OR REPLACE FUNCTION public.law_private_note_save(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_body text,
  p_version uuid DEFAULT NULL,
  p_paragraph text DEFAULT NULL,
  p_highlight uuid DEFAULT NULL,
  p_note uuid DEFAULT NULL,
  p_expected_revision integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_body text := btrim(coalesce(p_body, ''));
  v_paragraph text := nullif(btrim(coalesce(p_paragraph, '')), '');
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
      paragraph_label, highlight_id, body
    ) VALUES (
      p_tenant, auth.uid(), p_act, p_provision, p_version,
      v_paragraph, p_highlight, v_body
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
    'version_id', v_row.version_id,
    'updated_at', v_row.updated_at
  );
END $$;

ALTER FUNCTION public.law_private_note_save(uuid, uuid, uuid, text, uuid, text, uuid, uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_private_note_save(uuid, uuid, uuid, text, uuid, text, uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_private_note_save(uuid, uuid, uuid, text, uuid, text, uuid, uuid, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.law_private_note_delete(
  p_tenant uuid,
  p_note uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_deleted integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Bitte anmelden.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.law_private_notes
  WHERE id = p_note AND tenant_id = p_tenant AND user_id = auth.uid();
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END $$;

ALTER FUNCTION public.law_private_note_delete(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_private_note_delete(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_private_note_delete(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.law_private_note_carry(
  p_tenant uuid,
  p_note uuid,
  p_target_version uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_row public.law_private_notes;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Bitte anmelden.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_row
  FROM public.law_private_notes
  WHERE id = p_note AND tenant_id = p_tenant AND user_id = auth.uid()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Notiz existiert für dieses Konto nicht.'
      USING ERRCODE = '23503';
  END IF;
  IF v_row.version_id IS NULL THEN
    RAISE EXCEPTION 'Die Notiz hat keinen Fassungsbezug.'
      USING ERRCODE = '22023';
  END IF;
  PERFORM private.law_annotation_guard(
    p_tenant, v_row.act_id, v_row.provision_id, p_target_version
  );

  UPDATE public.law_private_notes
  SET version_id = p_target_version,
      revision = revision + 1,
      updated_at = now()
  WHERE id = p_note
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('id', v_row.id, 'version_id', v_row.version_id);
END $$;

ALTER FUNCTION public.law_private_note_carry(uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_private_note_carry(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_private_note_carry(uuid, uuid, uuid) TO authenticated, service_role;

-- 8. Büronotiz: Absatz, Historie, Erwähnungen ------------------------------

CREATE OR REPLACE FUNCTION private.law_provision_note_save_internal(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid,
  p_question uuid,
  p_body text,
  p_note uuid,
  p_expected_revision integer,
  p_paragraph text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_body text := btrim(coalesce(p_body, ''));
  v_paragraph text := nullif(btrim(coalesce(p_paragraph, '')), '');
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
      body, paragraph_label, created_by, updated_by
    ) VALUES (
      p_tenant, p_act, p_provision, p_version, p_question,
      v_body, v_paragraph, auth.uid(), auth.uid()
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
    'body', v_note.body,
    'revision', v_note.revision,
    'created_by', v_note.created_by,
    'created_at', v_note.created_at,
    'updated_at', v_note.updated_at
  );
END $$;

ALTER FUNCTION private.law_provision_note_save_internal(uuid, uuid, uuid, uuid, uuid, text, uuid, integer, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.law_provision_note_save_internal(uuid, uuid, uuid, uuid, uuid, text, uuid, integer, text) FROM PUBLIC, anon, authenticated;

-- Bestehende Signatur bleibt gültig und schreibt ohne Absatzbezug.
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
BEGIN
  RETURN private.law_provision_note_save_internal(
    p_tenant, p_act, p_provision, p_version, p_question,
    p_body, p_note, p_expected_revision, NULL
  );
END $$;

ALTER FUNCTION public.law_provision_note_save(uuid, uuid, uuid, uuid, uuid, text, uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_note_save(uuid, uuid, uuid, uuid, uuid, text, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_note_save(uuid, uuid, uuid, uuid, uuid, text, uuid, integer) TO authenticated, service_role;

-- Neue Signatur für Notizen mit Absatz- oder Passagenbezug.
CREATE OR REPLACE FUNCTION public.law_provision_note_save(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid,
  p_question uuid,
  p_body text,
  p_note uuid,
  p_expected_revision integer,
  p_paragraph text
) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT private.law_provision_note_save_internal(
    p_tenant, p_act, p_provision, p_version, p_question,
    p_body, p_note, p_expected_revision, p_paragraph
  );
$$;

ALTER FUNCTION public.law_provision_note_save(uuid, uuid, uuid, uuid, uuid, text, uuid, integer, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_note_save(uuid, uuid, uuid, uuid, uuid, text, uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_note_save(uuid, uuid, uuid, uuid, uuid, text, uuid, integer, text) TO authenticated, service_role;

-- Listet Notizen inklusive Absatzbezug.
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

-- Historie der gemeinsamen Notizen. Die Einträge enthalten den damaligen
-- Wortlaut, damit eine gelöschte Notiz nachvollziehbar bleibt.
CREATE OR REPLACE FUNCTION public.law_provision_note_history_list(
  p_tenant uuid,
  p_note uuid,
  p_limit integer DEFAULT 20
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_items jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für die Notizhistorie dieses Büros.'
      USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', e.id,
      'event', e.event,
      'body', e.body,
      'revision', e.revision,
      'paragraph_label', e.paragraph_label,
      'actor_name', actor_name,
      'created_at', e.created_at
    )
    ORDER BY e.created_at DESC, e.id
  ), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT
      e.*,
      coalesce(nullif(btrim(pr.display_name), ''), 'Unbekannt') AS actor_name
    FROM public.law_provision_note_events e
    LEFT JOIN public.profiles pr
      ON pr.user_id = e.actor_id AND pr.tenant_id = e.tenant_id
    WHERE e.tenant_id = p_tenant AND e.note_id = p_note
    ORDER BY e.created_at DESC, e.id
    LIMIT v_limit
  ) e;

  RETURN jsonb_build_object('items', v_items, 'total', jsonb_array_length(v_items));
END $$;

ALTER FUNCTION public.law_provision_note_history_list(uuid, uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_note_history_list(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_note_history_list(uuid, uuid, integer) TO authenticated, service_role;

-- Trigger: schreibt die Historie und pflegt Erwähnungen samt Benachrichtigung.
CREATE OR REPLACE FUNCTION private.law_provision_note_track()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_event text;
  v_note public.law_provision_notes;
  v_actor uuid;
  v_mentioned uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_event := 'deleted';
    v_note := OLD;
    v_actor := coalesce(auth.uid(), OLD.updated_by);
  ELSE
    v_event := CASE WHEN TG_OP = 'INSERT' THEN 'created' ELSE 'updated' END;
    v_note := NEW;
    v_actor := coalesce(auth.uid(), NEW.updated_by);
  END IF;

  INSERT INTO public.law_provision_note_events (
    tenant_id, note_id, act_id, provision_id, version_id,
    paragraph_label, event, body, revision, actor_id
  ) VALUES (
    v_note.tenant_id, v_note.id, v_note.act_id, v_note.provision_id, v_note.version_id,
    v_note.paragraph_label, v_event, v_note.body, v_note.revision, v_actor
  );

  DELETE FROM public.law_provision_note_mentions WHERE note_id = v_note.id;

  IF v_event <> 'deleted' THEN
    FOR v_mentioned IN
      SELECT DISTINCT ((matched.value)[1])::uuid
      FROM regexp_matches(
        v_note.body,
        '@\[[^\]\r\n]{1,80}\]\(([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\)',
        'g'
      ) AS matched(value)
    LOOP
      CONTINUE WHEN v_mentioned = v_actor;
      CONTINUE WHEN NOT EXISTS (
        SELECT 1 FROM public.user_tenant_memberships m
        WHERE m.tenant_id = v_note.tenant_id
          AND m.user_id = v_mentioned
          AND m.is_active
      );

      INSERT INTO public.law_provision_note_mentions (
        tenant_id, note_id, act_id, provision_id, mentioned_user_id
      ) VALUES (
        v_note.tenant_id, v_note.id, v_note.act_id, v_note.provision_id, v_mentioned
      )
      ON CONFLICT (note_id, mentioned_user_id) DO NOTHING;

      PERFORM public.create_notification(
        v_mentioned,
        'law_note_mention',
        'Erwähnung in Gesetzesnotiz',
        left(regexp_replace(v_note.body, '@\[([^\]\r\n]{1,80})\]\([0-9a-fA-F-]{36}\)', '@\1', 'g'), 240),
        jsonb_build_object(
          'tenant_id', v_note.tenant_id,
          'law_id', v_note.act_id,
          'legal_act_id', v_note.act_id,
          'provision_id', v_note.provision_id,
          'note_id', v_note.id,
          'version_id', v_note.version_id
        ),
        'medium',
        v_note.tenant_id
      );
    END LOOP;
  END IF;

  RETURN NULL;
END $$;

ALTER FUNCTION private.law_provision_note_track() OWNER TO postgres;
REVOKE ALL ON FUNCTION private.law_provision_note_track() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_law_provision_note_track ON public.law_provision_notes;
CREATE TRIGGER trg_law_provision_note_track
  AFTER INSERT OR UPDATE OR DELETE ON public.law_provision_notes
  FOR EACH ROW EXECUTE FUNCTION private.law_provision_note_track();

-- 9. Aufgabenbezüge --------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.law_task_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  act_id uuid NOT NULL,
  provision_id uuid NOT NULL,
  version_id uuid,
  paragraph_label text,
  created_by uuid NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT law_task_links_task_unique UNIQUE (task_id),
  CONSTRAINT law_task_links_act_fkey
    FOREIGN KEY (act_id) REFERENCES public.legal_acts(id) ON DELETE CASCADE,
  CONSTRAINT law_task_links_provision_fkey
    FOREIGN KEY (act_id, provision_id)
    REFERENCES public.legal_provisions(act_id, id) ON DELETE CASCADE,
  CONSTRAINT law_task_links_version_fkey
    FOREIGN KEY (act_id, version_id)
    REFERENCES public.legal_act_versions(act_id, id) ON DELETE CASCADE
);

ALTER TABLE public.law_task_links OWNER TO postgres;

CREATE INDEX IF NOT EXISTS law_task_links_provision_idx
  ON public.law_task_links (tenant_id, provision_id, created_at DESC);

ALTER TABLE public.law_task_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY law_task_links_read
  ON public.law_task_links
  FOR SELECT TO authenticated
  USING (public.knowledge_qa_can_access(tenant_id));

REVOKE ALL ON TABLE public.law_task_links FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.law_task_links TO authenticated;
GRANT ALL ON TABLE public.law_task_links TO service_role;

COMMENT ON TABLE public.law_task_links IS
  'Strukturierter Bezug einer Aufgabe zu Gesetz, Norm und optional Fassung. Sichtbarkeit der Aufgabe selbst bleibt bei den Aufgabenrichtlinien.';

CREATE OR REPLACE FUNCTION public.law_task_link_create(
  p_tenant uuid,
  p_task uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid DEFAULT NULL,
  p_paragraph text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_paragraph text := nullif(btrim(coalesce(p_paragraph, '')), '');
  v_link public.law_task_links;
BEGIN
  IF auth.uid() IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Berechtigung für Aufgabenbezüge dieses Büros.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tasks t
    WHERE t.id = p_task
      AND t.tenant_id = p_tenant
      AND (t.user_id = auth.uid() OR t.assigned_to = auth.uid())
  ) THEN
    RAISE EXCEPTION 'Nur eigene oder zugewiesene Aufgaben lassen sich mit einer Norm verknüpfen.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.legal_provisions p
    WHERE p.id = p_provision AND p.act_id = p_act
  ) THEN
    RAISE EXCEPTION 'Die Norm gehört nicht zur angegebenen Rechtsvorschrift.'
      USING ERRCODE = '22023';
  END IF;
  IF p_version IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.legal_provision_versions pv
    WHERE pv.provision_id = p_provision
      AND pv.act_id = p_act
      AND pv.act_version_id = p_version
  ) THEN
    RAISE EXCEPTION 'Die Fassung enthält diese Norm nicht.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.law_task_links (
    tenant_id, task_id, act_id, provision_id, version_id, paragraph_label, created_by
  ) VALUES (
    p_tenant, p_task, p_act, p_provision, p_version, v_paragraph, auth.uid()
  )
  ON CONFLICT (task_id) DO UPDATE
    SET act_id = excluded.act_id,
        provision_id = excluded.provision_id,
        version_id = excluded.version_id,
        paragraph_label = excluded.paragraph_label
  RETURNING * INTO v_link;

  RETURN jsonb_build_object(
    'id', v_link.id,
    'task_id', v_link.task_id,
    'version_id', v_link.version_id,
    'paragraph_label', v_link.paragraph_label
  );
END $$;

ALTER FUNCTION public.law_task_link_create(uuid, uuid, uuid, uuid, uuid, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_task_link_create(uuid, uuid, uuid, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_task_link_create(uuid, uuid, uuid, uuid, uuid, text) TO authenticated, service_role;

-- Liest bestehende normbezogene Aufgaben. Bewusst mit Aufruferrechten, damit
-- die Aufgabenrichtlinien unverändert gelten und keine fremde Aufgabe sichtbar
-- wird, nur weil sie an derselben Norm hängt.
CREATE OR REPLACE FUNCTION public.law_provision_tasks_list(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_limit integer DEFAULT 20
) RETURNS jsonb
LANGUAGE plpgsql STABLE
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_items jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_tenant_member(p_tenant, auth.uid()) THEN
    RAISE EXCEPTION 'Keine Berechtigung für Aufgaben dieses Büros.'
      USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(
    built.item
    ORDER BY
      (built.item ->> 'is_done')::boolean,
      built.item ->> 'due_date' NULLS LAST,
      built.item ->> 'title'
  ), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'link_id', l.id,
      'task_id', t.id,
      'title', t.title,
      'status', t.status,
      'priority', t.priority,
      'due_date', t.due_date,
      'assigned_to', t.assigned_to,
      'assignee_name', coalesce(nullif(btrim(pr.display_name), ''), ''),
      'paragraph_label', l.paragraph_label,
      'is_done', t.status IN ('completed', 'done', 'erledigt')
    ) AS item,
    (t.status IN ('completed', 'done', 'erledigt')) AS is_done,
    t.due_date,
    t.title,
    t.created_at
    FROM public.law_task_links l
    JOIN public.tasks t ON t.id = l.task_id AND t.tenant_id = l.tenant_id
    LEFT JOIN public.profiles pr
      ON pr.user_id = t.assigned_to AND pr.tenant_id = t.tenant_id
    WHERE l.tenant_id = p_tenant
      AND l.act_id = p_act
      AND l.provision_id = p_provision
    ORDER BY is_done, t.due_date NULLS LAST, t.created_at DESC
    LIMIT v_limit
  ) built;

  RETURN jsonb_build_object('items', v_items, 'total', jsonb_array_length(v_items));
END $$;

ALTER FUNCTION public.law_provision_tasks_list(uuid, uuid, uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_tasks_list(uuid, uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_tasks_list(uuid, uuid, uuid, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_provision_tasks_list(uuid, uuid, uuid, integer) IS
  'Listet normbezogene Aufgaben nach den normalen Aufgabenrichtlinien; der Aufgabenbereich bleibt die einzige Pflegestelle.';
