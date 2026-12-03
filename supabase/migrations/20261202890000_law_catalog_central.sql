-- Zentrale, vom Super-Admin gepflegte Rechtsvorschriften erscheinen automatisch
-- im Gesetzeskatalog jedes Mandanten. Es wird keine Kopie in laws angelegt:
-- Der Katalog liest die veröffentlichten legal_acts dynamisch mit. Lokale
-- Gesetzesakten behalten ihre bisherige Bedeutung und können weiterhin optional
-- mit einer zentralen Vorschrift verknüpft werden.
--
-- Anpinnen ist eine persönliche Lesehilfe. Die Markierung hängt am Benutzer und
-- am Mandanten, nicht an der zentralen Rechtsquelle, und verändert weder laws
-- noch legal_acts.

CREATE TABLE IF NOT EXISTS public.law_catalog_pins (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    user_id uuid NOT NULL,
    law_id uuid,
    legal_act_id uuid REFERENCES public.legal_acts(id) ON DELETE CASCADE,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT law_catalog_pins_target_check
      CHECK ((law_id IS NOT NULL) <> (legal_act_id IS NOT NULL)),
    CONSTRAINT law_catalog_pins_law_tenant_fkey
      FOREIGN KEY (tenant_id, law_id)
      REFERENCES public.laws(tenant_id, id) ON DELETE CASCADE,
    CONSTRAINT law_catalog_pins_user_law_key UNIQUE (user_id, tenant_id, law_id),
    CONSTRAINT law_catalog_pins_user_act_key UNIQUE (user_id, tenant_id, legal_act_id)
);

ALTER TABLE public.law_catalog_pins OWNER TO postgres;

CREATE INDEX IF NOT EXISTS law_catalog_pins_tenant_user_idx
  ON public.law_catalog_pins (tenant_id, user_id);

ALTER TABLE public.law_catalog_pins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS law_catalog_pins_select_own ON public.law_catalog_pins;
CREATE POLICY law_catalog_pins_select_own
  ON public.law_catalog_pins
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.knowledge_qa_can_access(tenant_id)
  );

-- Schreiben ausschließlich über die RPC; direkte Grants bleiben entzogen.
REVOKE ALL ON TABLE public.law_catalog_pins FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.law_catalog_pins TO authenticated;

CREATE OR REPLACE FUNCTION public.law_catalog_pin_set(
  p_tenant uuid,
  p_law uuid DEFAULT NULL,
  p_legal_act uuid DEFAULT NULL,
  p_pinned boolean DEFAULT true
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_law uuid := p_law;
  v_legal_act uuid := p_legal_act;
  v_target_law uuid;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF (p_law IS NULL) = (p_legal_act IS NULL) THEN
    RAISE EXCEPTION 'Genau ein Katalogeintrag muss angegeben werden.' USING ERRCODE = '22023';
  END IF;
  IF p_pinned IS NULL THEN
    RAISE EXCEPTION 'Der Pin-Status fehlt.' USING ERRCODE = '22023';
  END IF;

  IF v_law IS NOT NULL THEN
    SELECT l.legal_act_id
      INTO v_legal_act
      FROM public.laws l
      WHERE l.id = v_law AND l.tenant_id = p_tenant;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
    END IF;
  ELSE
    -- Eine zentrale Vorschrift, die bereits lokal verknüpft ist, wird über die
    -- lokale Akte gepinnt. So bleibt die Markierung beim späteren Öffnen der
    -- Gesetzesakte sichtbar und es entstehen keine Doppelmarkierungen.
    SELECT l.id
      INTO v_target_law
      FROM public.laws l
      WHERE l.tenant_id = p_tenant AND l.legal_act_id = v_legal_act
      LIMIT 1;
    IF FOUND THEN
      v_law := v_target_law;
    END IF;
  END IF;

  IF p_pinned AND v_law IS NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.legal_acts a
      JOIN public.legal_act_versions v ON v.act_id = a.id
      WHERE a.id = v_legal_act AND v.is_published
    ) THEN
      RAISE EXCEPTION 'Die zentrale Vorschrift hat keine veröffentlichte Fassung.' USING ERRCODE = '22023';
    END IF;
  END IF;

  DELETE FROM public.law_catalog_pins p
  WHERE p.tenant_id = p_tenant
    AND p.user_id = v_actor
    AND (
      p.law_id = v_law
      OR (v_legal_act IS NOT NULL AND p.legal_act_id = v_legal_act)
    );

  IF p_pinned THEN
    INSERT INTO public.law_catalog_pins(tenant_id, user_id, law_id, legal_act_id)
    VALUES (
      p_tenant,
      v_actor,
      v_law,
      CASE WHEN v_law IS NULL THEN v_legal_act ELSE NULL END
    );
  END IF;

  RETURN jsonb_build_object(
    'pinned', p_pinned,
    'law_id', v_law,
    'legal_act_id', v_legal_act
  );
END $$;

ALTER FUNCTION public.law_catalog_pin_set(uuid, uuid, uuid, boolean) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.law_catalog_pin_set(uuid, uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_catalog_pin_set(uuid, uuid, uuid, boolean) TO authenticated, service_role;

-- Die bisherige Fünf-Argument-Funktion wird durch die Variante mit dem
-- optionalen Katalogbereich ersetzt. Ohne p_scope bleibt das bisherige
-- Verhalten (nur lokale Gesetze) erhalten; der Katalog fragt "all" ausdrücklich ab.
DROP FUNCTION IF EXISTS public.laws_list(uuid, text, text, integer, integer);

CREATE OR REPLACE FUNCTION public.laws_list(
  p_tenant uuid,
  p_query text DEFAULT '',
  p_archived text DEFAULT 'active',
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0,
  p_scope text DEFAULT 'tenant'
) RETURNS TABLE(items jsonb, total_count bigint)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_scope text := coalesce(nullif(btrim(p_scope), ''), 'tenant');
  v_pattern text;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF p_archived IS NULL OR p_archived NOT IN ('active', 'archived', 'all') THEN
    RAISE EXCEPTION 'Ungültiger Archivfilter.' USING ERRCODE = '22023';
  END IF;
  IF v_scope NOT IN ('all', 'pinned', 'central', 'tenant') THEN
    RAISE EXCEPTION 'Ungültiger Katalogbereich.' USING ERRCODE = '22023';
  END IF;
  IF length(v_query) > 100 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Suche darf höchstens 100 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF v_query <> '' THEN
    v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  END IF;

  RETURN QUERY
  WITH tenant_filtered AS (
    SELECT
      l.*,
      'tenant'::text AS catalog_kind
    FROM public.laws l
    WHERE l.tenant_id = p_tenant
      AND (
        p_archived = 'all'
        OR (p_archived = 'active' AND l.archived_at IS NULL)
        OR (p_archived = 'archived' AND l.archived_at IS NOT NULL)
      )
      AND v_scope IN ('all', 'pinned', 'tenant')
  ), central_filtered AS (
    SELECT
      a.id,
      p_tenant AS tenant_id,
      a.title,
      a.short_title,
      a.jurisdiction,
      a.source_url AS official_url,
      a.description,
      NULL::uuid AS created_by,
      NULL::uuid AS updated_by,
      a.created_at,
      a.updated_at,
      NULL::timestamp with time zone AS archived_at,
      NULL::uuid AS archived_by,
      NULL::uuid AS legal_act_id,
      a.revision,
      'central'::text AS catalog_kind
    FROM public.legal_acts a
    WHERE v_scope IN ('all', 'pinned', 'central')
      AND p_archived <> 'archived'
      AND EXISTS (
        SELECT 1
        FROM public.legal_act_versions v
        WHERE v.act_id = a.id AND v.is_published
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.laws l
        WHERE l.tenant_id = p_tenant AND l.legal_act_id = a.id
      )
  ), combined AS (
    SELECT
      id, tenant_id, title, short_title, jurisdiction, official_url, description,
      created_by, updated_by, created_at, updated_at, archived_at, archived_by,
      legal_act_id, revision, catalog_kind
    FROM tenant_filtered
    UNION ALL
    SELECT
      id, tenant_id, title, short_title, jurisdiction, official_url, description,
      created_by, updated_by, created_at, updated_at, archived_at, archived_by,
      legal_act_id, revision, catalog_kind
    FROM central_filtered
  ), matched AS (
    SELECT c.*
    FROM combined c
    WHERE v_query = ''
      OR c.title ILIKE v_pattern
      OR c.short_title ILIKE v_pattern
      OR (
        c.catalog_kind = 'central'
        AND EXISTS (
          SELECT 1
          FROM public.legal_acts a
          WHERE a.id = c.id
            AND a.official_abbreviation ILIKE v_pattern
        )
      )
  ), pinned AS (
    SELECT
      m.*,
      EXISTS (
        SELECT 1
        FROM public.law_catalog_pins p
        WHERE p.tenant_id = p_tenant
          AND p.user_id = auth.uid()
          AND (
            (m.catalog_kind = 'tenant' AND p.law_id = m.id)
            OR (
              m.catalog_kind = 'tenant'
              AND m.legal_act_id IS NOT NULL
              AND p.legal_act_id = m.legal_act_id
            )
            OR (m.catalog_kind = 'central' AND p.legal_act_id = m.id)
          )
      ) AS pinned
    FROM matched m
  ), scoped AS (
    SELECT p.*
    FROM pinned p
    WHERE v_scope <> 'pinned' OR p.pinned
  ), page_base AS (
    SELECT *
    FROM scoped
    ORDER BY pinned DESC, updated_at DESC, id
    LIMIT v_limit OFFSET v_offset
  ), page AS (
    SELECT
      p.*,
      CASE WHEN p.catalog_kind = 'tenant' THEN coalesce(c.knowledge_count, 0) ELSE 0 END AS knowledge_count,
      CASE WHEN p.catalog_kind = 'tenant' THEN coalesce(c.open_count, 0) ELSE 0 END AS open_count
    FROM page_base p
    LEFT JOIN LATERAL (
      SELECT
        count(DISTINCT q.id) AS knowledge_count,
        count(DISTINCT q.id) FILTER (WHERE q.answered_at IS NULL) AS open_count
      FROM public.knowledge_law_links l
      JOIN public.knowledge_questions q
        ON q.id = l.question_id AND q.tenant_id = l.tenant_id
      WHERE p.catalog_kind = 'tenant'
        AND l.tenant_id = p_tenant
        AND l.law_id = p.id
        AND q.archived_at IS NULL
    ) c ON true
  )
  SELECT
    coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY pinned DESC, updated_at DESC, id) FROM page), '[]'::jsonb),
    (SELECT count(*) FROM scoped);
END $$;

ALTER FUNCTION public.laws_list(uuid, text, text, integer, integer, text) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.laws_list(uuid, text, text, integer, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laws_list(uuid, text, text, integer, integer, text) TO authenticated, service_role;

COMMENT ON TABLE public.law_catalog_pins IS
  'Persönliche Anpinn-Markierungen im Gesetzeskatalog; optional an eine lokale Akte oder eine zentrale Rechtsvorschrift gebunden.';
COMMENT ON FUNCTION public.law_catalog_pin_set(uuid, uuid, uuid, boolean) IS
  'Setzt oder entfernt die persönliche Katalogmarkierung nach Mandantenprüfung; zentrale Vorschriften benötigen eine veröffentlichte Fassung.';
COMMENT ON FUNCTION public.laws_list(uuid, text, text, integer, integer, text) IS
  'Liefert lokale und, bei p_scope all/central/pinned, automatisch die veröffentlichten zentralen Rechtsvorschriften ohne Kopie in laws; Angepinntes steht oben.';

-- Selftest der neuen Geschäftsregel: Bereichsfilter, zentrale Sichtbarkeit ohne
-- lokale Kopie und persönliches Anpinnen werden in einer Untertransaktion
-- geprüft und anschließend zurückgerollt.
CREATE OR REPLACE FUNCTION public.law_catalog_central_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_checks jsonb := '{}'::jsonb;
  v_items jsonb;
  v_central_id uuid;
  v_law public.laws;
  v_pinned jsonb;
  v_scope_error boolean := false;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  BEGIN
    BEGIN
      PERFORM public.laws_list(p_tenant, '', 'all', 5, 0, 'unbekannt');
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_scope_error := true;
    END;

    SELECT coalesce(items, '[]'::jsonb)
      INTO v_items
      FROM public.laws_list(p_tenant, '', 'all', 50, 0, 'tenant');
    v_checks := v_checks || jsonb_build_object(
      'tenant_scope_has_no_central',
      NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_items) item
        WHERE item->>'catalog_kind' = 'central'
      ),
      'invalid_scope_blocked', v_scope_error
    );

    SELECT coalesce(items, '[]'::jsonb)
      INTO v_items
      FROM public.laws_list(p_tenant, '', 'all', 50, 0, 'central');
    v_checks := v_checks || jsonb_build_object(
      'central_scope_only_central',
      NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_items) item
        WHERE coalesce(item->>'catalog_kind', '') <> 'central'
      ),
      'central_scope_tenant_scoped',
      NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_items) item
        WHERE item->>'tenant_id' <> p_tenant::text
      )
    );

    SELECT item->>'id'
      INTO v_central_id
      FROM public.laws_list(p_tenant, '', 'all', 50, 0, 'central') r,
           LATERAL jsonb_array_elements(r.items) item
      LIMIT 1;

    IF v_central_id IS NOT NULL THEN
      PERFORM public.law_catalog_pin_set(p_tenant, NULL, v_central_id, true);
      SELECT coalesce(items, '[]'::jsonb)
        INTO v_pinned
        FROM public.laws_list(p_tenant, '', 'all', 50, 0, 'pinned');
      v_checks := v_checks || jsonb_build_object(
        'central_pin_visible',
        EXISTS (
          SELECT 1 FROM jsonb_array_elements(v_pinned) item
          WHERE item->>'id' = v_central_id::text AND (item->>'pinned')::boolean
        ),
        'central_pin_does_not_copy_law',
        NOT EXISTS (
          SELECT 1 FROM public.laws l
          WHERE l.tenant_id = p_tenant AND l.legal_act_id = v_central_id
        )
      );
      PERFORM public.law_catalog_pin_set(p_tenant, NULL, v_central_id, false);
    ELSE
      v_checks := v_checks || jsonb_build_object('central_pin_visible', true);
    END IF;

    IF public.knowledge_qa_can_access(p_tenant, 'knowledge.manage') THEN
      v_law := public.laws_create(
        p_tenant,
        '[SELFTEST] Zentraler Katalog',
        'LWG-ZK-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
        'land'
      );
      PERFORM public.law_catalog_pin_set(p_tenant, v_law.id, NULL, true);
      SELECT coalesce(items, '[]'::jsonb)
        INTO v_pinned
        FROM public.laws_list(p_tenant, '', 'active', 50, 0, 'pinned');
      v_checks := v_checks || jsonb_build_object(
        'local_pin_visible',
        EXISTS (
          SELECT 1 FROM jsonb_array_elements(v_pinned) item
          WHERE item->>'id' = v_law.id::text
        )
      );
      PERFORM public.law_catalog_pin_set(p_tenant, v_law.id, NULL, false);
      SELECT coalesce(items, '[]'::jsonb)
        INTO v_pinned
        FROM public.laws_list(p_tenant, '', 'active', 50, 0, 'pinned');
      v_checks := v_checks || jsonb_build_object(
        'local_unpin_removed',
        NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(v_pinned) item
          WHERE item->>'id' = v_law.id::text
        )
      );
    END IF;

    RAISE EXCEPTION 'rollback central selftest' USING ERRCODE = 'ZX025';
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
    'unverified', CASE
      WHEN v_central_id IS NULL THEN jsonb_build_array('keine veröffentlichte zentrale Vorschrift im Prüfmandanten vorhanden')
      ELSE '[]'::jsonb
    END
  );
END $$;

ALTER FUNCTION public.law_catalog_central_selftest(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.law_catalog_central_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_catalog_central_selftest(uuid) TO authenticated, service_role;
