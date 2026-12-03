-- Wissensbezüge an zentralen Gesetzen.
--
-- Bislang konnten knowledge_law_links nur auf eine lokale laws-Zeile zeigen.
-- Zentrale Rechtsakte werden ohne lokale Aktenkopie gelesen und brauchen daher
-- einen eigenen, gleichwertigen Bezug. Genau einer der beiden Bezüge ist
-- zulässig; bestehende lokale Verknüpfungen bleiben unverändert.

ALTER TABLE public.knowledge_law_links
  ADD COLUMN IF NOT EXISTS legal_act_id uuid;

ALTER TABLE public.knowledge_law_links
  ALTER COLUMN law_id DROP NOT NULL;

ALTER TABLE public.knowledge_law_links
  DROP CONSTRAINT IF EXISTS knowledge_law_links_identity_key;

ALTER TABLE public.knowledge_law_links
  ADD CONSTRAINT knowledge_law_links_identity_key
  UNIQUE NULLS NOT DISTINCT (
    tenant_id, question_id, law_id, legal_act_id, provision_reference, legal_as_of
  );

ALTER TABLE public.knowledge_law_links
  DROP CONSTRAINT IF EXISTS knowledge_law_links_law_fkey;

ALTER TABLE public.knowledge_law_links
  ADD CONSTRAINT knowledge_law_links_law_fkey
  FOREIGN KEY (tenant_id, law_id)
  REFERENCES public.laws(tenant_id, id) ON DELETE RESTRICT;

ALTER TABLE public.knowledge_law_links
  DROP CONSTRAINT IF EXISTS knowledge_law_links_legal_act_fkey;

ALTER TABLE public.knowledge_law_links
  ADD CONSTRAINT knowledge_law_links_legal_act_fkey
  FOREIGN KEY (legal_act_id)
  REFERENCES public.legal_acts(id) ON DELETE RESTRICT;

ALTER TABLE public.knowledge_law_links
  DROP CONSTRAINT IF EXISTS knowledge_law_links_scope_check;

ALTER TABLE public.knowledge_law_links
  ADD CONSTRAINT knowledge_law_links_scope_check
  CHECK (num_nonnulls(law_id, legal_act_id) = 1);

CREATE INDEX IF NOT EXISTS knowledge_law_links_legal_act_idx
  ON public.knowledge_law_links (tenant_id, legal_act_id, created_at DESC);

COMMENT ON COLUMN public.knowledge_law_links.legal_act_id IS
  'Direkter Bezug auf einen zentralen Rechtsakt, wenn keine lokale Gesetzesakte existiert.';
COMMENT ON COLUMN public.knowledge_law_links.law_id IS
  'Lokale Gesetzesakte; bei einem direkten zentralen Bezug NULL.';

-- Ein gemeinsamer Auflöser hält die Unterscheidung zwischen lokaler Akte und
-- zentralem Rechtsakt an einer Stelle. Die Funktion wird nicht direkt
-- exponiert, sondern nur von den geprüften SECURITY-DEFINER-RPCs verwendet.
CREATE OR REPLACE FUNCTION public.knowledge_law_scope(
  p_tenant uuid,
  p_scope uuid
) RETURNS TABLE (
  scope_law_id uuid,
  scope_legal_act_id uuid,
  scope_title text,
  scope_short_title text,
  scope_archived_at timestamp with time zone
)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT l.id, l.legal_act_id, l.title, l.short_title, l.archived_at
  FROM public.laws l
  WHERE l.id = p_scope AND l.tenant_id = p_tenant;
  IF FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT NULL::uuid, a.id, a.title, a.short_title, a.archived_at
  FROM public.legal_acts a
  WHERE a.id = p_scope;
END $$;

ALTER FUNCTION public.knowledge_law_scope(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_law_scope(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_law_scope(uuid, uuid)
  TO authenticated, service_role;

-- Prüft weiterhin die gesamte Kette bis zur veröffentlichten Normfassung.
-- Bei einem direkten zentralen Bezug ersetzt der Rechtsakt die lokale Akte;
-- bei einem lokalen Bezug bleibt die bisherige Aktenprüfung maßgeblich.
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

  -- Reine Freitextbezüge brauchen keine Rechtsaktauflösung; die bestehenden
  -- Fremdschlüssel prüfen Gesetz und Frage. Erst strukturierte Normbezüge
  -- müssen gegen den richtigen Rechtsakt aufgelöst werden.
  IF NEW.legal_provision_id IS NULL THEN
    IF NEW.legal_provision_version_id IS NOT NULL THEN
      RAISE EXCEPTION 'Die Normfassung gehört zu keiner dauerhaften Norm.'
        USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.law_id IS NOT NULL THEN
    SELECT l.legal_act_id INTO v_act
    FROM public.laws l
    WHERE l.id = NEW.law_id AND l.tenant_id = NEW.tenant_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.legal_act_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.legal_acts a WHERE a.id = NEW.legal_act_id
    ) THEN
      RAISE EXCEPTION 'Rechtsakt nicht verfügbar.' USING ERRCODE = '42501';
    END IF;
    v_act := NEW.legal_act_id;
  ELSE
    RAISE EXCEPTION 'Wissensbezug ohne Gesetz oder Rechtsakt.'
      USING ERRCODE = '22023';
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
    IF v_act IS NULL OR v_provision.act_id <> v_act THEN
      RAISE EXCEPTION 'Norm und Gesetz gehören nicht zum selben Rechtsakt.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END $$;

ALTER FUNCTION public.knowledge_law_link_validate_provision() OWNER TO postgres;

DROP TRIGGER IF EXISTS knowledge_law_links_validate_provision
  ON public.knowledge_law_links;
CREATE TRIGGER knowledge_law_links_validate_provision
  BEFORE INSERT OR UPDATE ON public.knowledge_law_links
  FOR EACH ROW EXECUTE FUNCTION public.knowledge_law_link_validate_provision();

DROP FUNCTION IF EXISTS public.knowledge_qa_create_question_with_law(
  uuid, text, text, uuid, uuid, text, date, uuid, uuid
);

CREATE OR REPLACE FUNCTION public.knowledge_qa_create_question_with_law(
  p_tenant uuid,
  p_title text,
  p_description text DEFAULT '',
  p_assigned_to uuid DEFAULT NULL,
  p_law uuid DEFAULT NULL,
  p_provision_reference text DEFAULT NULL,
  p_legal_as_of date DEFAULT NULL,
  p_legal_provision uuid DEFAULT NULL,
  p_legal_provision_version uuid DEFAULT NULL
) RETURNS public.knowledge_questions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  result public.knowledge_questions;
  v_scope record;
  v_provision text := nullif(btrim(coalesce(p_provision_reference, '')), '');
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Wissensfragen.' USING ERRCODE = '42501';
  END IF;
  IF p_law IS NULL THEN
    RAISE EXCEPTION 'Bitte ein Gesetz für die Frage auswählen.' USING ERRCODE = '22023';
  END IF;
  IF p_title IS NULL OR length(btrim(p_title)) NOT BETWEEN 1 AND 300 THEN
    RAISE EXCEPTION 'Bitte eine Frage mit höchstens 300 Zeichen eingeben.' USING ERRCODE = '22023';
  END IF;
  IF p_description IS NOT NULL AND length(p_description) > 10000 THEN
    RAISE EXCEPTION 'Die Beschreibung darf höchstens 10.000 Zeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF p_assigned_to IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.user_tenant_memberships
    WHERE tenant_id = p_tenant AND user_id = p_assigned_to AND is_active
  ) THEN
    RAISE EXCEPTION 'Zuständige Person gehört nicht zum Büro' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Die Normangabe darf höchstens 200 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF p_legal_provision_version IS NOT NULL AND p_legal_provision IS NULL THEN
    RAISE EXCEPTION 'Eine konkrete Fassung setzt eine dauerhafte Norm voraus.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_scope FROM public.knowledge_law_scope(p_tenant, p_law);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF v_scope.scope_archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archivierte Gesetze können nicht neu zugeordnet werden.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.knowledge_questions (
    tenant_id, title, description, assigned_to, created_by, updated_by
  ) VALUES (
    p_tenant, btrim(p_title), coalesce(p_description, ''), p_assigned_to, auth.uid(), auth.uid()
  )
  RETURNING * INTO result;

  INSERT INTO public.knowledge_law_links (
    tenant_id, law_id, legal_act_id, question_id, provision_reference,
    legal_as_of, legal_provision_id, legal_provision_version_id, created_by
  ) VALUES (
    result.tenant_id, v_scope.scope_law_id,
    CASE WHEN v_scope.scope_law_id IS NULL THEN v_scope.scope_legal_act_id END,
    result.id, v_provision, p_legal_as_of, p_legal_provision,
    p_legal_provision_version, auth.uid()
  );

  UPDATE public.knowledge_questions
  SET revision = revision + 1,
      metadata_revision = metadata_revision + 1,
      metadata_event = 'law_link_created',
      metadata_note = NULL,
      updated_at = now(),
      updated_by = auth.uid()
  WHERE id = result.id
  RETURNING * INTO result;

  RETURN result;
END $$;

ALTER FUNCTION public.knowledge_qa_create_question_with_law(
  uuid, text, text, uuid, uuid, text, date, uuid, uuid
) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_qa_create_question_with_law(
  uuid, text, text, uuid, uuid, text, date, uuid, uuid
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_qa_create_question_with_law(
  uuid, text, text, uuid, uuid, text, date, uuid, uuid
) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.knowledge_law_link_assign_many(
  uuid, uuid[], text, date, uuid, uuid
);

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
  v_scope record;
  v_tenant uuid;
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
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Die Normangabe darf höchstens 200 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  SELECT tenant_id INTO v_tenant
  FROM public.knowledge_questions
  WHERE id = p_question_ids[1]
  FOR SHARE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_tenant, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_scope FROM public.knowledge_law_scope(v_tenant, p_law);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF v_scope.scope_archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archivierte Gesetze können nicht neu zugeordnet werden.' USING ERRCODE = '22023';
  END IF;

  SELECT array_agg(DISTINCT selected.id) INTO v_ids
  FROM unnest(p_question_ids) AS selected(id);

  FOREACH v_id IN ARRAY v_ids LOOP
    SELECT * INTO v_question
    FROM public.knowledge_questions
    WHERE id = v_id AND tenant_id = v_tenant
    FOR UPDATE;

    IF NOT FOUND
       OR v_question.archived_at IS NOT NULL
       OR v_question.merged_into IS NOT NULL
       OR (v_question.title LIKE '[PRIVATE]%'
           AND NOT public.knowledge_qa_can_access(v_tenant, 'knowledge.manage')) THEN
      v_skipped := array_append(v_skipped, v_id);
      CONTINUE;
    END IF;

    INSERT INTO public.knowledge_law_links (
      tenant_id, law_id, legal_act_id, question_id, provision_reference,
      legal_as_of, legal_provision_id, legal_provision_version_id, created_by
    ) VALUES (
      v_tenant, v_scope.scope_law_id,
      CASE WHEN v_scope.scope_law_id IS NULL THEN v_scope.scope_legal_act_id END,
      v_question.id, v_provision, p_legal_as_of, p_legal_provision,
      p_legal_provision_version, auth.uid()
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

ALTER FUNCTION public.knowledge_law_link_assign_many(
  uuid, uuid[], text, date, uuid, uuid
) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_law_link_assign_many(
  uuid, uuid[], text, date, uuid, uuid
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_law_link_assign_many(
  uuid, uuid[], text, date, uuid, uuid
) TO authenticated, service_role;

-- Die zentrale Wissensübersicht nutzt dieselbe Liste wie eine lokale Akte.
-- Der gemeinsame Scope-Ausdruck erlaubt dabei genau einen Bezug pro Zeile.
CREATE OR REPLACE FUNCTION public.law_knowledge_list(
  p_tenant uuid,
  p_law uuid,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0,
  p_provision_mode text DEFAULT 'all',
  p_provision text DEFAULT NULL,
  p_status text DEFAULT ''
) RETURNS TABLE (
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
  v_scope record;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_scope FROM public.knowledge_law_scope(p_tenant, p_law);
  IF NOT FOUND THEN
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
            'legal_act_id', l.legal_act_id,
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
          AND coalesce(l.law_id, l.legal_act_id) = p_law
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
          AND coalesce(l.law_id, l.legal_act_id) = p_law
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

CREATE OR REPLACE FUNCTION public.law_provision_knowledge_list(
  p_tenant uuid,
  p_law uuid,
  p_provision uuid,
  p_version uuid DEFAULT NULL,
  p_limit integer DEFAULT 50
) RETURNS TABLE (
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
  v_scope record;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF p_provision IS NULL THEN
    RAISE EXCEPTION 'Für die Wissensliste fehlt die Norm.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_scope FROM public.knowledge_law_scope(p_tenant, p_law);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF v_scope.scope_legal_act_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.legal_provisions p
    WHERE p.id = p_provision AND p.act_id = v_scope.scope_legal_act_id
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
      AND pv.act_id = v_scope.scope_legal_act_id
      AND av.act_id = v_scope.scope_legal_act_id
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
      AND coalesce(l.law_id, l.legal_act_id) = p_law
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
                  'legal_act_id', l.legal_act_id,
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
              AND coalesce(l.law_id, l.legal_act_id) = p_law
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

CREATE OR REPLACE FUNCTION public.law_provision_knowledge_counts(
  p_tenant uuid,
  p_law uuid
) RETURNS TABLE (
  provision_id uuid,
  visible_count bigint,
  open_count bigint
)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_scope record;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_scope FROM public.knowledge_law_scope(p_tenant, p_law);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    l.legal_provision_id AS provision_identity,
    count(DISTINCT q.id) AS visible_total,
    count(DISTINCT q.id) FILTER (WHERE q.answered_at IS NULL) AS open_total
  FROM public.knowledge_law_links l
  JOIN public.knowledge_question_summaries s
    ON s.id = l.question_id AND s.tenant_id = l.tenant_id
  JOIN public.knowledge_questions q
    ON q.id = s.id AND q.tenant_id = s.tenant_id
  WHERE l.tenant_id = p_tenant
    AND coalesce(l.law_id, l.legal_act_id) = p_law
    AND l.legal_provision_id IS NOT NULL
    AND l.superseded_at IS NULL
    AND q.archived_at IS NULL
  GROUP BY l.legal_provision_id
  ORDER BY l.legal_provision_id;
END $$;

ALTER FUNCTION public.law_provision_knowledge_counts(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_knowledge_counts(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_knowledge_counts(uuid, uuid)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.law_chronology(
  p_tenant uuid,
  p_law uuid,
  p_kind text DEFAULT 'all',
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_provision text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
) RETURNS TABLE (
  items jsonb,
  total_count bigint
)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_kind text := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), 'all');
  v_provision text := nullif(btrim(coalesce(p_provision, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_scope record;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für die Gesetzeschronik.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_scope FROM public.knowledge_law_scope(p_tenant, p_law);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF v_kind NOT IN ('all', 'proceeding', 'knowledge', 'event') THEN
    RAISE EXCEPTION 'Unbekannte Informationsart.' USING ERRCODE = '22023';
  END IF;
  IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN
    RAISE EXCEPTION 'Ungültiger Zeitraum.' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Ungültiger Paragraphenbezug.' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH proceeding AS (
    SELECT
      'proceeding'::text AS kind,
      lp.id::text AS id,
      p.datum::timestamptz AS event_at,
      p.datum AS event_date,
      NULL::timestamptz AS knowledge_as_of,
      NULL::date AS legal_as_of,
      lp.created_at AS recorded_at,
      lp.legislature,
      lp.relation_type,
      lp.provision_reference,
      lp.note,
      p.titel AS title,
      p.drucksache,
      p.vorgangs_id,
      p.vorgangstyp,
      CASE
        WHEN p.pdf_url ~* '^https://www\\.landtag-bw\\.de/' THEN p.pdf_url
        WHEN p.dokument_url ~* '^https://www\\.landtag-bw\\.de/' THEN p.dokument_url
        ELSE NULL
      END AS source_url,
      NULL::uuid AS question_id,
      NULL::text AS event_type,
      NULL::text AS answer_short
    FROM public.law_proceedings lp
    JOIN public.parlis_proceedings p
      ON p.legislature = lp.legislature
     AND p.vorgangs_id = lp.vorgangs_id
    WHERE lp.tenant_id = p_tenant
      AND lp.law_id = p_law
  ),
  links AS (
    SELECT
      kl.id AS link_id,
      q.id AS question_id,
      q.title,
      q.answer_short,
      q.answered_at,
      q.answer_updated_at,
      q.created_at AS question_created_at,
      kl.provision_reference,
      kl.legal_as_of,
      kl.created_at AS link_created_at
    FROM public.knowledge_law_links kl
    JOIN public.knowledge_questions q
      ON q.id = kl.question_id
     AND q.tenant_id = kl.tenant_id
    WHERE kl.tenant_id = p_tenant
      AND coalesce(kl.law_id, kl.legal_act_id) = p_law
  ),
  knowledge AS (
    SELECT
      'knowledge'::text AS kind,
      links.link_id::text AS id,
      links.answered_at AS event_at,
      (links.answered_at AT TIME ZONE 'Europe/Berlin')::date AS event_date,
      coalesce(links.answer_updated_at, links.answered_at) AS knowledge_as_of,
      links.legal_as_of,
      links.question_created_at AS recorded_at,
      NULL::smallint AS legislature,
      NULL::text AS relation_type,
      links.provision_reference,
      NULL::text AS note,
      links.title,
      NULL::text AS drucksache,
      NULL::text AS vorgangs_id,
      NULL::text AS vorgangstyp,
      NULL::text AS source_url,
      links.question_id,
      NULL::text AS event_type,
      links.answer_short
    FROM links
  ),
  events AS (
    SELECT DISTINCT ON (e.id)
      'event'::text AS kind,
      e.id::text AS id,
      e.created_at AS event_at,
      (e.created_at AT TIME ZONE 'Europe/Berlin')::date AS event_date,
      coalesce(
        (e.snapshot ->> 'answer_updated_at')::timestamptz,
        (e.snapshot ->> 'answered_at')::timestamptz
      ) AS knowledge_as_of,
      coalesce(
        (
          SELECT (entry ->> 'legal_as_of')::date
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(e.snapshot -> 'law_links') = 'array'
              THEN e.snapshot -> 'law_links' ELSE '[]'::jsonb END
          ) AS entry
          WHERE coalesce(entry ->> 'law_id', entry ->> 'legal_act_id') = p_law::text
          LIMIT 1
        ),
        links.legal_as_of
      ) AS legal_as_of,
      e.created_at AS recorded_at,
      NULL::smallint AS legislature,
      NULL::text AS relation_type,
      links.provision_reference,
      NULL::text AS note,
      coalesce(e.snapshot ->> 'title', links.title) AS title,
      NULL::text AS drucksache,
      NULL::text AS vorgangs_id,
      NULL::text AS vorgangstyp,
      NULL::text AS source_url,
      links.question_id,
      e.event_type,
      coalesce(e.snapshot ->> 'answer_short', links.answer_short) AS answer_short
    FROM public.knowledge_question_events e
    JOIN links
      ON links.question_id = e.question_id
    WHERE e.tenant_id = p_tenant
      AND (
        e.event_type IN ('verified', 'review_requested')
        OR (
          e.event_type IN ('law_link_created', 'law_link_updated')
          AND (
            coalesce(e.snapshot -> 'law_links', '[]'::jsonb)
              @> jsonb_build_array(jsonb_build_object('law_id', p_law))
            OR coalesce(e.snapshot -> 'law_links', '[]'::jsonb)
              @> jsonb_build_array(jsonb_build_object('legal_act_id', p_law))
          )
        )
      )
    ORDER BY e.id, links.link_id
  ),
  merged AS (
    SELECT * FROM proceeding
    UNION ALL
    SELECT * FROM knowledge
    UNION ALL
    SELECT * FROM events
  ),
  filtered AS (
    SELECT *
    FROM merged
    WHERE (v_kind = 'all' OR merged.kind = v_kind)
      AND (p_from IS NULL OR merged.event_date >= p_from)
      AND (p_to IS NULL OR merged.event_date <= p_to)
      AND (
        v_provision IS NULL
        OR position(
          lower(v_provision) IN lower(coalesce(merged.provision_reference, ''))
        ) > 0
      )
  ),
  page AS (
    SELECT *
    FROM filtered
    ORDER BY event_at DESC NULLS LAST, kind, id
    LIMIT v_limit OFFSET v_offset
  )
  SELECT
    coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'kind', page.kind,
          'id', page.id,
          'event_at', page.event_at,
          'event_date', page.event_date,
          'knowledge_as_of', page.knowledge_as_of,
          'legal_as_of', page.legal_as_of,
          'recorded_at', page.recorded_at,
          'legislature', page.legislature,
          'relation_type', page.relation_type,
          'provision_reference', page.provision_reference,
          'note', page.note,
          'title', page.title,
          'drucksache', page.drucksache,
          'vorgangs_id', page.vorgangs_id,
          'vorgangstyp', page.vorgangstyp,
          'source_url', page.source_url,
          'question_id', page.question_id,
          'event_type', page.event_type,
          'answer_short', page.answer_short,
          'law', jsonb_build_object(
            'id', coalesce(v_scope.scope_law_id, v_scope.scope_legal_act_id),
            'title', v_scope.scope_title,
            'short_title', v_scope.scope_short_title
          )
        )
        ORDER BY page.event_at DESC NULLS LAST, page.kind, page.id
      )
      FROM page
    ), '[]'::jsonb),
    (SELECT count(*) FROM filtered)
  ;
END $$;

ALTER FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer)
  OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.law_chronology(
  uuid, uuid, text, date, date, text, integer, integer
) IS
  'Liefert die Chronik einer lokalen Gesetzesakte oder eines zentralen Rechtsakts aus PARLIS-Zuordnungen und internem Wissen samt Wissensereignissen.';
