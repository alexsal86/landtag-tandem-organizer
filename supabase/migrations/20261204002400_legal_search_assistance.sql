-- Suchhilfen für den zentralen Gesetzesbestand.
--
-- 1. Rechtschreibvarianten: eine gemeinsame, immutable Faltung (Umlaute,
--    ß, Groß-/Kleinschreibung, Satzzeichen) für Suche und Vergleich.
-- 2. Juristische Synonyme, alternative Gesetzesbezeichnungen und gebräuchliche
--    Abkürzungen in einer kleinen, redaktionell gepflegten Tabelle. Sie
--    erweitert die Wortlautsuche und liefert Suchvorschläge.
-- 3. Tippfehlertoleranz: ein gefalteter Fließtext je Norm mit pg_trgm-Index
--    und ein Rückfall der Volltextsuche, wenn die exakte Suche nichts findet.
-- 4. Normensuche: direkte Anfragen wie „§ 90 SchG“, „Art. 12 GG“ und
--    „§ 7 Abs. 2“ werden serverseitig in Norm + Gesetz + Absatz zerlegt.
-- 5. Suchvorschläge für Gesetze, Normen und juristische Begriffe.
-- 6. Persönliche Suchhistorie je Konto und Büro mit erneut ausführbaren
--    Anfragen; Schreiben ausschließlich über validierende RPCs.
--
-- Der zentrale Rechtsbestand bleibt unverändert; alle Funktionen sind lesend
-- und respektieren die bestehenden Lesepolicies für veröffentlichte Fassungen.

-- Die Suchfunktionen laufen mit Aufruferrechten und lösen Trigramm-Funktionen
-- im Schema extensions auf; dessen Nutzung ist dafür erforderlich.
GRANT USAGE ON SCHEMA extensions TO authenticated, service_role;

-- 1. Faltung und Normschlüssel ---------------------------------------------

-- Vereinheitlicht Umlaute, ß, Groß-/Kleinschreibung und Satzzeichen, damit
-- „Schüler“, „Schueler“ und „SCHUELER“ gleich verglichen werden. Bewusst
-- ohne unaccent: die deutsche Ersatzschreibung (ae/oe/ue/ss) ist die
-- gesuchte Rechtschreibvariante, nicht die Akzententfernung.
CREATE OR REPLACE FUNCTION public.legal_search_fold(p_value text)
RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT btrim(regexp_replace(
    regexp_replace(
      lower(
        replace(replace(replace(replace(replace(replace(replace(
          coalesce(p_value, ''),
          'Ä', 'Ae'), 'Ö', 'Oe'), 'Ü', 'Ue'),
          'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'), 'ß', 'ss')
      ),
      '[^a-z0-9]+', ' ', 'g'
    ),
    '[[:space:]]+', ' ', 'g'
  ))
$$;

-- Nummer einer Normbezeichnung: "§ 90 a" -> "90a", "Art. 12" -> "12".
-- Wird nur zum Vergleich mit einer ausdrücklich eingegebenen Nummer genutzt;
-- die Identität einer Norm bleibt die dauerhafte provision_id.
CREATE OR REPLACE FUNCTION public.legal_search_norm_number(p_label text)
RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(
    substring(lower(coalesce(p_label, '')) from '([0-9]{1,4}[a-z]?)'),
    ''
  )
$$;

-- Zerlegt „§ 90 SchG“, „Art. 12 GG“ und „§ 7 Abs. 2“ in Art, Nummer, Absatz
-- und die restliche Gesetzesangabe. Kein Treffer ergibt NULL, damit die
-- Oberfläche eine freie Suche unverändert weiterverwendet.
CREATE OR REPLACE FUNCTION public.legal_search_parse_norm(p_query text)
RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_match text[];
  v_kind text;
  v_rest text;
BEGIN
  IF v_query = '' OR length(v_query) > 100 THEN
    RETURN NULL;
  END IF;

  v_match := regexp_match(
    v_query,
    '^(?:§+|par\.?|paragraph)\s*([0-9]{1,4}[a-z]?)\s*(?:abs(?:atz|\.)?\s*([0-9]{1,3}[a-z]?))?\s*(.*)$',
    'i'
  );
  IF v_match IS NOT NULL THEN
    v_kind := 'paragraph';
  ELSE
    v_match := regexp_match(
      v_query,
      '^(?:art(?:ikel|\.)?)\s*([0-9]{1,4}[a-z]?)\s*(?:abs(?:atz|\.)?\s*([0-9]{1,3}[a-z]?))?\s*(.*)$',
      'i'
    );
    v_kind := 'article';
  END IF;

  IF v_match IS NULL THEN
    RETURN NULL;
  END IF;

  v_rest := btrim(coalesce(v_match[3], ''));
  v_rest := btrim(regexp_replace(v_rest, '^[\(\[]\s*', ''));
  v_rest := btrim(regexp_replace(v_rest, '\s*[\)\]]$', ''));
  v_rest := btrim(regexp_replace(v_rest, '^(des|der|dem|den|im|in)\s+', '', 'i'));
  v_rest := btrim(coalesce(v_rest, ''), ' .,;:');

  RETURN jsonb_build_object(
    'kind', v_kind,
    'number', lower(v_match[1]),
    'absatz', nullif(lower(coalesce(v_match[2], '')), ''),
    'act', coalesce(v_rest, ''),
    'label', CASE v_kind
      WHEN 'article' THEN 'Art. ' || lower(v_match[1])
      ELSE '§ ' || lower(v_match[1])
    END
  );
END $$;

-- 2. Synonyme und alternative Gesetzesbezeichnungen ------------------------

CREATE TABLE IF NOT EXISTS public.legal_search_synonyms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term text NOT NULL,
  canonical text NOT NULL,
  kind text NOT NULL DEFAULT 'synonym'
    CHECK (kind IN ('synonym', 'abbreviation')),
  note text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.legal_search_synonyms IS
  'Redaktionell gepflegte juristische Synonyme, alternativ gebräuchliche Gesetzesabkürzungen und Suchbegriffe; erweitert Wortlautsuche und Vorschläge, ersetzt aber keine amtliche Bezeichnung.';

CREATE UNIQUE INDEX IF NOT EXISTS legal_search_synonyms_term_key
  ON public.legal_search_synonyms (public.legal_search_fold(term));

ALTER TABLE public.legal_search_synonyms ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.legal_search_synonyms FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.legal_search_synonyms TO authenticated, service_role;

-- Redaktioneller, mieterunabhängiger Bestand: alle angemeldeten Konten lesen ihn.
CREATE POLICY legal_search_synonyms_select_authenticated
  ON public.legal_search_synonyms
  FOR SELECT TO authenticated
  USING (true);

INSERT INTO public.legal_search_synonyms (term, canonical, kind, note) VALUES
  ('Kita', 'Kindertageseinrichtung', 'synonym', 'Umgangssprachlich für Kindertageseinrichtung'),
  ('Kitas', 'Kindertageseinrichtung', 'synonym', 'Mehrzahl von Kita'),
  ('Kiga', 'Kindergarten', 'synonym', 'Umgangssprachlich für Kindergarten'),
  ('Schulbesuchspflicht', 'Schulpflicht', 'synonym', 'Gesetzessprachliche Variante'),
  ('Lehrer', 'Lehrkraft', 'synonym', 'Personenbezeichnung im Schulrecht'),
  ('BauO', 'Landesbauordnung', 'abbreviation', 'Gebräuchliche Abkürzung'),
  ('LBO', 'Landesbauordnung', 'abbreviation', 'Gebräuchliche Abkürzung'),
  ('GemO', 'Gemeindeordnung', 'abbreviation', 'Gebräuchliche Abkürzung'),
  ('PolG', 'Polizeigesetz', 'abbreviation', 'Gebräuchliche Abkürzung'),
  ('DSGVO', 'Datenschutz-Grundverordnung', 'abbreviation', 'Gebräuchliche Abkürzung'),
  ('PersVG', 'Personalvertretungsgesetz', 'abbreviation', 'Gebräuchliche Abkürzung'),
  ('VwVfG', 'Verwaltungsverfahrensgesetz', 'abbreviation', 'Gebräuchliche Abkürzung'),
  ('LHO', 'Landeshaushaltsordnung', 'abbreviation', 'Gebräuchliche Abkürzung')
ON CONFLICT DO NOTHING;

-- 3. Tippfehlertoleranz: gefalteter Fließtext mit Trigramm-Index ------------

ALTER TABLE public.legal_provision_versions
  ADD COLUMN IF NOT EXISTS search_text text
  GENERATED ALWAYS AS (
    public.legal_search_fold(
      coalesce(label, '') || ' ' ||
      coalesce(heading, '') || ' ' ||
      public.legal_search_plain_text(text_content, text_format) || ' ' ||
      public.legal_search_paragraph_text(paragraphs)
    )
  ) STORED;

CREATE INDEX IF NOT EXISTS legal_provision_versions_search_text_trgm_idx
  ON public.legal_provision_versions
  USING gin (search_text extensions.gin_trgm_ops);

COMMENT ON COLUMN public.legal_provision_versions.search_text IS
  'Gefalteter Klartext aller Suchfelder für die fehlertolerante Wortsuche; generiert, damit er nicht von den Normdaten abweicht.';

-- 4. Normensuche ------------------------------------------------------------

-- Löst eine ausdrückliche Normangabe gegen die heute geltende, sonst die
-- jüngste veröffentlichte Fassung je Rechtsakt auf. Die Gesetzesangabe wird
-- über Abkürzung, Kurzbezeichnung und Titel erkannt, exakt vor prefix vor
-- Tippfehler-Ähnlichkeit. Ohne Gesetzesangabe werden Normen aller Rechtsakte
-- geliefert; der Aufrufer entscheidet anhand der Anzeige.
CREATE OR REPLACE FUNCTION public.legal_norm_lookup(
  p_query text,
  p_limit integer DEFAULT 10
) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 10), 1), 25);
  v_norm jsonb;
  v_kind text;
  v_number text;
  v_absatz text;
  v_act text;
  v_act_fold text;
  v_items jsonb;
BEGIN
  IF length(v_query) > 100 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Normensuche darf höchstens 100 Zeichen lang sein und keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;

  v_norm := public.legal_search_parse_norm(v_query);
  IF v_norm IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  v_kind := v_norm ->> 'kind';
  v_number := v_norm ->> 'number';
  v_absatz := v_norm ->> 'absatz';
  v_act := coalesce(v_norm ->> 'act', '');
  v_act_fold := public.legal_search_fold(v_act);

  WITH current_versions AS (
    SELECT DISTINCT ON (v.act_id)
      v.id,
      v.act_id,
      v.version_label,
      v.valid_from,
      v.valid_to
    FROM public.legal_act_versions v
    JOIN public.legal_acts a
      ON a.id = v.act_id
     AND a.archived_at IS NULL
    WHERE v.is_published
    ORDER BY
      v.act_id,
      (v.valid_from <= current_date
        AND (v.valid_to IS NULL OR v.valid_to > current_date)) DESC,
      v.valid_from DESC,
      v.id
  ), act_matches AS (
    SELECT
      a.id AS act_id,
      a.title,
      a.short_title,
      a.official_abbreviation,
      a.jurisdiction,
      greatest(
        CASE WHEN v_act_fold = '' THEN 0.6::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' AND public.legal_search_fold(a.official_abbreviation) = v_act_fold THEN 1::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' AND public.legal_search_fold(a.short_title) = v_act_fold THEN 0.98::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' AND public.legal_search_fold(a.title) = v_act_fold THEN 0.96::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' AND public.legal_search_fold(a.official_abbreviation) LIKE v_act_fold || '%' THEN 0.92::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' AND public.legal_search_fold(a.short_title) LIKE v_act_fold || '%' THEN 0.9::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' AND public.legal_search_fold(a.title) LIKE '%' || v_act_fold || '%' THEN 0.82::real ELSE 0::real END,
        CASE WHEN v_act_fold <> '' THEN extensions.similarity(public.legal_search_fold(a.official_abbreviation), v_act_fold) ELSE 0::real END,
        CASE WHEN v_act_fold <> '' THEN extensions.similarity(public.legal_search_fold(a.short_title), v_act_fold) ELSE 0::real END,
        CASE WHEN v_act_fold <> '' THEN extensions.similarity(public.legal_search_fold(a.title), v_act_fold) ELSE 0::real END
      )::double precision AS act_score
    FROM public.legal_acts a
    WHERE a.archived_at IS NULL
      AND EXISTS (
        SELECT 1 FROM public.legal_act_versions v
        WHERE v.act_id = a.id AND v.is_published
      )
  ), resolved_acts AS (
    SELECT *
    FROM act_matches
    WHERE v_act_fold = '' OR act_score >= 0.45
  ), hits AS (
    SELECT
      pv.provision_id,
      pv.label,
      pv.heading,
      p.provision_type,
      pv.paragraphs,
      p.canonical_key,
      pv.sort_order,
      cv.id AS version_id,
      cv.version_label,
      cv.valid_from,
      cv.valid_to,
      ra.act_id,
      ra.title,
      ra.short_title,
      ra.official_abbreviation,
      ra.jurisdiction,
      ra.act_score,
      (ra.act_score + CASE WHEN p.provision_type = v_kind THEN 0.05 ELSE 0 END)::double precision AS score
    FROM resolved_acts ra
    JOIN current_versions cv
      ON cv.act_id = ra.act_id
    JOIN public.legal_provisions p
      ON p.act_id = ra.act_id
    JOIN public.legal_provision_versions pv
      ON pv.provision_id = p.id
     AND pv.act_version_id = cv.id
    WHERE public.legal_search_norm_number(pv.label) = v_number
      AND CASE
        WHEN v_kind = 'article' THEN pv.label ~* '^\s*art'
        ELSE pv.label !~* '^\s*art'
      END
  ), ranked AS (
    SELECT *
    FROM hits
    ORDER BY score DESC, act_score DESC, sort_order, lower(label), provision_id
    LIMIT v_limit
  )
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'kind', 'norm',
      'score', ranked.score,
      'label', ranked.label,
      'heading', ranked.heading,
      'detail', concat_ws(' · ', ranked.title, ranked.version_label),
      'query', btrim(ranked.label || ' ' || coalesce(nullif(ranked.official_abbreviation, ''), ranked.short_title, '')),
      'act_id', ranked.act_id,
      'act_title', ranked.title,
      'act_short_title', ranked.short_title,
      'act_abbreviation', ranked.official_abbreviation,
      'jurisdiction', ranked.jurisdiction,
      'version_id', ranked.version_id,
      'version_label', ranked.version_label,
      'valid_from', ranked.valid_from,
      'valid_to', ranked.valid_to,
      'provision_id', ranked.provision_id,
      'canonical_key', ranked.canonical_key,
      'provision_type', ranked.provision_type,
      'absatz', v_absatz,
      'absatz_available', CASE
        WHEN v_absatz IS NULL THEN false
        ELSE EXISTS (
          SELECT 1
          FROM jsonb_array_elements(coalesce(ranked.paragraphs, '[]'::jsonb)) AS para(item)
          WHERE public.legal_search_norm_number(para.item ->> 'label') = v_absatz
        )
      END
    )
    ORDER BY ranked.score DESC, ranked.label
  ), '[]'::jsonb)
  INTO v_items
  FROM ranked;

  RETURN coalesce(v_items, '[]'::jsonb);
END $$;

ALTER FUNCTION public.legal_search_fold(text) OWNER TO postgres;
ALTER FUNCTION public.legal_search_norm_number(text) OWNER TO postgres;
ALTER FUNCTION public.legal_search_parse_norm(text) OWNER TO postgres;
ALTER FUNCTION public.legal_norm_lookup(text, integer) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.legal_search_fold(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_search_norm_number(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_search_parse_norm(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_norm_lookup(text, integer) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.legal_search_fold(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_search_norm_number(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_search_parse_norm(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_norm_lookup(text, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_norm_lookup(text, integer) IS
  'Löst eine ausdrückliche Normangabe (§ 90 SchG, Art. 12 GG, § 7 Abs. 2) gegen die heute geltende veröffentlichte Fassung auf und nennt Absatz-Verfügbarkeit sowie Direktsprungdaten.';

-- 5. Suchvorschläge ---------------------------------------------------------

CREATE OR REPLACE FUNCTION public.legal_search_suggest(
  p_query text,
  p_limit integer DEFAULT 8
) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 20);
  v_fold text;
  v_acts jsonb;
  v_terms jsonb;
  v_norms jsonb;
  v_items jsonb;
BEGIN
  IF length(v_query) > 100 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Suchvorschläge dürfen höchstens 100 Zeichen lang sein und keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF v_query = '' THEN
    RETURN jsonb_build_object('items', '[]'::jsonb);
  END IF;

  v_fold := public.legal_search_fold(v_query);

  SELECT coalesce(jsonb_agg(
      built.item
      ORDER BY (built.item ->> 'score')::double precision DESC,
               built.item ->> 'label'
    ), '[]'::jsonb)
  INTO v_acts
  FROM (
    SELECT jsonb_build_object(
      'kind', 'act',
      'label', act.title,
      'detail', concat_ws(' · ',
        nullif(act.short_title, ''),
        nullif(act.official_abbreviation, ''),
        act.jurisdiction),
      'query', coalesce(nullif(act.official_abbreviation, ''), nullif(act.short_title, ''), act.title),
      'act_id', act.id,
      'score', act.score
    ) AS item
    FROM (
    SELECT
      a.id,
      a.title,
      a.short_title,
      a.official_abbreviation,
      a.jurisdiction,
      greatest(
        extensions.similarity(public.legal_search_fold(a.official_abbreviation), v_fold),
        extensions.similarity(public.legal_search_fold(a.short_title), v_fold),
        extensions.similarity(public.legal_search_fold(a.title), v_fold),
        CASE WHEN public.legal_search_fold(a.official_abbreviation) = v_fold
               OR public.legal_search_fold(a.short_title) = v_fold THEN 1::real
             WHEN public.legal_search_fold(a.official_abbreviation) LIKE v_fold || '%'
               OR public.legal_search_fold(a.short_title) LIKE v_fold || '%' THEN 0.95::real
             WHEN public.legal_search_fold(a.title) LIKE v_fold || '%' THEN 0.9::real
             WHEN public.legal_search_fold(a.title) LIKE '%' || v_fold || '%' THEN 0.85::real
             ELSE 0::real END
      )::double precision AS score
    FROM public.legal_acts a
    WHERE a.archived_at IS NULL
      AND EXISTS (
        SELECT 1 FROM public.legal_act_versions v
        WHERE v.act_id = a.id AND v.is_published
      )
    ) act
    WHERE act.score >= 0.3
    ORDER BY act.score DESC, lower(act.title)
    LIMIT v_limit
  ) built;

  SELECT coalesce(jsonb_agg(
      built.item
      ORDER BY (built.item ->> 'score')::double precision DESC,
               built.item ->> 'label'
    ), '[]'::jsonb)
  INTO v_terms
  FROM (
    SELECT jsonb_build_object(
      'kind', 'term',
      'label', term.canonical,
      'detail', format('Begriff zu „%s“', term.term),
      'query', term.canonical,
      'score', term.score
    ) AS item
    FROM (
    SELECT
      s.term,
      s.canonical,
      greatest(
        CASE WHEN public.legal_search_fold(s.term) = v_fold THEN 1::real
             WHEN public.legal_search_fold(s.term) LIKE v_fold || '%' THEN 0.9::real
             WHEN v_fold LIKE '%' || public.legal_search_fold(s.term) || '%' THEN 0.88::real
             ELSE 0::real END,
        extensions.similarity(public.legal_search_fold(s.term), v_fold)
      )::double precision AS score
    FROM public.legal_search_synonyms s
    ) term
    WHERE term.score >= 0.45
    ORDER BY term.score DESC, term.term
    LIMIT v_limit
  ) built;

  v_norms := public.legal_norm_lookup(v_query, v_limit);

  SELECT coalesce(jsonb_agg(
    ranked.item
    ORDER BY (ranked.item ->> 'score')::double precision DESC,
             ranked.item ->> 'label'
  ), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT
      combined.item,
      (combined.item ->> 'score')::double precision AS score,
      combined.item ->> 'label' AS label
    FROM (
      SELECT element.item FROM jsonb_array_elements(v_norms) AS element(item)
      UNION ALL
      SELECT element.item FROM jsonb_array_elements(v_acts) AS element(item)
      UNION ALL
      SELECT element.item FROM jsonb_array_elements(v_terms) AS element(item)
    ) combined
    ORDER BY 2 DESC NULLS LAST, 3
    LIMIT v_limit
  ) ranked;

  RETURN jsonb_build_object('items', coalesce(v_items, '[]'::jsonb));
END $$;

ALTER FUNCTION public.legal_search_suggest(text, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_search_suggest(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_search_suggest(text, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_search_suggest(text, integer) IS
  'Liefert Suchvorschläge für Gesetze, aufgelöste Normen und juristische Begriffe, sortiert nach Übereinstimmung.';

-- 6. Persönliche Suchhistorie ----------------------------------------------

CREATE TABLE IF NOT EXISTS public.legal_search_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  query text NOT NULL,
  query_key text NOT NULL,
  kind text NOT NULL DEFAULT 'suche'
    CHECK (kind IN ('suche', 'norm')),
  result_count integer NOT NULL DEFAULT 0,
  use_count integer NOT NULL DEFAULT 1,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  last_used_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT legal_search_history_query_length CHECK (length(query) BETWEEN 1 AND 120)
);

COMMENT ON TABLE public.legal_search_history IS
  'Persönliche, bürogebundene Suchhistorie des Gesetzesbereichs. Schreibzugriffe laufen ausschließlich über die RPCs; die Zeilen gehören genau einem Konto.';

CREATE UNIQUE INDEX IF NOT EXISTS legal_search_history_query_unique
  ON public.legal_search_history (tenant_id, user_id, query_key);

CREATE INDEX IF NOT EXISTS legal_search_history_recent_idx
  ON public.legal_search_history (tenant_id, user_id, last_used_at DESC);

ALTER TABLE public.legal_search_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "legal_search_history_select_own" ON public.legal_search_history;
CREATE POLICY "legal_search_history_select_own"
  ON public.legal_search_history
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.user_tenant_memberships m
      WHERE m.tenant_id = legal_search_history.tenant_id
        AND m.user_id = auth.uid()
        AND m.is_active
    )
  );

DROP POLICY IF EXISTS "legal_search_history_delete_own" ON public.legal_search_history;
CREATE POLICY "legal_search_history_delete_own"
  ON public.legal_search_history
  FOR DELETE TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.user_tenant_memberships m
      WHERE m.tenant_id = legal_search_history.tenant_id
        AND m.user_id = auth.uid()
        AND m.is_active
    )
  );

REVOKE ALL ON TABLE public.legal_search_history FROM PUBLIC, anon;
GRANT SELECT, DELETE ON TABLE public.legal_search_history TO authenticated;
GRANT ALL ON TABLE public.legal_search_history TO service_role;

-- Merkt eine Anfrage, erhöht ihre Verwendung und begrenzt die Historie je
-- Konto und Büro auf die letzten 20 Anfragen.
CREATE OR REPLACE FUNCTION public.legal_search_history_record(
  p_tenant uuid,
  p_query text,
  p_kind text DEFAULT 'suche',
  p_result_count integer DEFAULT 0
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(regexp_replace(coalesce(p_query, ''), '[[:space:]]+', ' ', 'g'));
  v_key text;
  v_kind text := CASE WHEN p_kind = 'norm' THEN 'norm' ELSE 'suche' END;
  v_id uuid;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Berechtigung für die Suchhistorie dieses Büros.' USING ERRCODE = '42501';
  END IF;
  IF v_query = '' OR length(v_query) > 120 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Suchanfrage darf höchstens 120 Zeichen lang sein und keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;

  v_key := left(public.legal_search_fold(v_query), 120);

  INSERT INTO public.legal_search_history AS h (
    tenant_id, user_id, query, query_key, kind, result_count, use_count, last_used_at
  ) VALUES (
    p_tenant, auth.uid(), v_query, v_key, v_kind,
    greatest(coalesce(p_result_count, 0), 0), 1, now()
  )
  ON CONFLICT (tenant_id, user_id, query_key) DO UPDATE
    SET query = excluded.query,
        kind = excluded.kind,
        result_count = greatest(excluded.result_count, 0),
        use_count = h.use_count + 1,
        last_used_at = now()
  RETURNING h.id INTO v_id;

  DELETE FROM public.legal_search_history old
  WHERE old.tenant_id = p_tenant
    AND old.user_id = auth.uid()
    AND old.id NOT IN (
      SELECT keep.id
      FROM public.legal_search_history keep
      WHERE keep.tenant_id = p_tenant
        AND keep.user_id = auth.uid()
      ORDER BY keep.last_used_at DESC, keep.id
      LIMIT 20
    );

  RETURN jsonb_build_object('id', v_id, 'query', v_query, 'kind', v_kind);
END $$;

CREATE OR REPLACE FUNCTION public.legal_search_history_list(
  p_tenant uuid,
  p_limit integer DEFAULT 8
) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 20);
  v_items jsonb;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Berechtigung für die Suchhistorie dieses Büros.' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', entry.id,
      'query', entry.query,
      'kind', entry.kind,
      'result_count', entry.result_count,
      'use_count', entry.use_count,
      'last_used_at', entry.last_used_at
    ) ORDER BY entry.last_used_at DESC, entry.id), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT id, query, kind, result_count, use_count, last_used_at
    FROM public.legal_search_history
    WHERE tenant_id = p_tenant
      AND user_id = auth.uid()
    ORDER BY last_used_at DESC, id
    LIMIT v_limit
  ) entry;

  RETURN jsonb_build_object('items', coalesce(v_items, '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.legal_search_history_delete(
  p_tenant uuid,
  p_history uuid
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_deleted integer;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Berechtigung für die Suchhistorie dieses Büros.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.legal_search_history
  WHERE id = p_history
    AND tenant_id = p_tenant
    AND user_id = auth.uid();
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN jsonb_build_object('deleted', v_deleted > 0);
END $$;

CREATE OR REPLACE FUNCTION public.legal_search_history_clear(
  p_tenant uuid
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_deleted integer;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Berechtigung für die Suchhistorie dieses Büros.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.legal_search_history
  WHERE tenant_id = p_tenant
    AND user_id = auth.uid();
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN jsonb_build_object('deleted', v_deleted);
END $$;

ALTER FUNCTION public.legal_search_history_record(uuid, text, text, integer) OWNER TO postgres;
ALTER FUNCTION public.legal_search_history_list(uuid, integer) OWNER TO postgres;
ALTER FUNCTION public.legal_search_history_delete(uuid, uuid) OWNER TO postgres;
ALTER FUNCTION public.legal_search_history_clear(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.legal_search_history_record(uuid, text, text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_search_history_list(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_search_history_delete(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_search_history_clear(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.legal_search_history_record(uuid, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.legal_search_history_list(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.legal_search_history_delete(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.legal_search_history_clear(uuid) TO authenticated;

COMMENT ON FUNCTION public.legal_search_history_record(uuid, text, text, integer) IS
  'Merkt eine persönliche Suchanfrage im gewählten Büro, erhöht ihre Verwendung und begrenzt die Historie auf 20 Anfragen.';
