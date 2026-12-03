-- Quellunabhängiger Import strukturierter Gesetzesfassungen.
--
-- Der Import ist bewusst kein automatischer Datenabruf. Er nimmt ein
-- validiertes, versioniertes JSON-Dokument entgegen, vergleicht es mit dem
-- vorhandenen Bestand, liefert eine Vorschau und übernimmt es nur in einer
-- Transaktion. Ein erneuter Lauf mit demselben Inhalt ist idempotent.
--
-- Inhaltliche Rechtsänderungen und technische Korrekturen fehlerhafter
-- Importe sind getrennt:
--   legal_change          legt nur eine neue Fassung an; vorhandene Texte
--                         werden nie still überschrieben
--   technical_correction  korrigiert ausschließlich eine noch unveröffentlichte
--                         Importfassung; veröffentlichte Fassungen bleiben
--                         unveränderlich
--
-- Die SHA-256-Prüfsumme des kanonischen JSON-Dokuments wird vom Aufrufer
-- berechnet. Die Datenbank prüft Format und Eindeutigkeit; sie ersetzt keine
-- kryptografische Clientprüfung.

ALTER TABLE public.legal_acts
  ADD COLUMN IF NOT EXISTS external_identifiers jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(external_identifiers) = 'array');

ALTER TABLE public.legal_act_versions
  ADD COLUMN IF NOT EXISTS change_kind text NOT NULL DEFAULT 'legal_change'
    CHECK (change_kind IN ('legal_change', 'technical_correction')),
  ADD COLUMN IF NOT EXISTS correction_reason text
    CHECK (correction_reason IS NULL OR length(correction_reason) <= 1000),
  ADD COLUMN IF NOT EXISTS import_run_id uuid;

ALTER TABLE public.legal_provisions
  ADD COLUMN IF NOT EXISTS external_identifiers jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(external_identifiers) = 'array');

ALTER TABLE public.legal_provision_versions
  ADD COLUMN IF NOT EXISTS paragraphs jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(paragraphs) = 'array'),
  ADD COLUMN IF NOT EXISTS import_run_id uuid;

CREATE TABLE IF NOT EXISTS public.legal_import_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    schema_version text NOT NULL,
    source_key text NOT NULL,
    source_url text,
    payload_hash text NOT NULL,
    idempotency_key text NOT NULL,
    mode text NOT NULL DEFAULT 'apply',
    change_kind text NOT NULL DEFAULT 'legal_change',
    status text NOT NULL,
    act_id uuid REFERENCES public.legal_acts(id) ON DELETE SET NULL,
    act_version_id uuid REFERENCES public.legal_act_versions(id) ON DELETE SET NULL,
    act_canonical_key text NOT NULL,
    version_label text,
    summary jsonb NOT NULL DEFAULT '{}'::jsonb,
    preview jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_message text,
    created_by uuid,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    applied_at timestamp with time zone,
    CONSTRAINT legal_import_runs_schema_version_check
      CHECK (schema_version = btrim(schema_version) AND length(schema_version) BETWEEN 1 AND 40),
    CONSTRAINT legal_import_runs_source_key_check
      CHECK (source_key = btrim(source_key) AND source_key ~ '^[a-z0-9][a-z0-9._/-]{1,99}$'),
    CONSTRAINT legal_import_runs_source_url_check
      CHECK (source_url IS NULL OR (
        length(source_url) <= 2048
        AND source_url ~* '^https?://[^[:space:][:cntrl:]]+$'
      )),
    CONSTRAINT legal_import_runs_payload_hash_check
      CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT legal_import_runs_idempotency_check
      CHECK (idempotency_key = btrim(idempotency_key)
        AND idempotency_key ~ '^[a-zA-Z0-9][a-zA-Z0-9._:/-]{7,127}$'),
    CONSTRAINT legal_import_runs_mode_check CHECK (mode IN ('apply')),
    CONSTRAINT legal_import_runs_change_kind_check
      CHECK (change_kind IN ('legal_change', 'technical_correction')),
    CONSTRAINT legal_import_runs_status_check
      CHECK (status IN ('applying', 'applied', 'unchanged', 'conflict', 'failed')),
    CONSTRAINT legal_import_runs_act_key_check
      CHECK (act_canonical_key = btrim(act_canonical_key)
        AND act_canonical_key ~ '^[a-z0-9][a-z0-9._/-]{2,200}$'),
    CONSTRAINT legal_import_runs_version_label_check
      CHECK (version_label IS NULL OR length(version_label) <= 200),
    CONSTRAINT legal_import_runs_summary_check CHECK (jsonb_typeof(summary) = 'object'),
    CONSTRAINT legal_import_runs_preview_check CHECK (jsonb_typeof(preview) = 'object'),
    CONSTRAINT legal_import_runs_error_check
      CHECK (error_message IS NULL OR length(error_message) <= 4000)
);

ALTER TABLE public.legal_import_runs OWNER TO postgres;

CREATE INDEX IF NOT EXISTS legal_import_runs_created_idx
  ON public.legal_import_runs (created_at DESC, id);
CREATE INDEX IF NOT EXISTS legal_import_runs_act_idx
  ON public.legal_import_runs (act_canonical_key, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS legal_import_runs_idempotent_uidx
  ON public.legal_import_runs (source_key, idempotency_key)
  WHERE status IN ('applied', 'unchanged');
CREATE UNIQUE INDEX IF NOT EXISTS legal_import_runs_payload_uidx
  ON public.legal_import_runs (source_key, payload_hash)
  WHERE status IN ('applied', 'unchanged');

CREATE TABLE IF NOT EXISTS public.legal_import_findings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id uuid NOT NULL REFERENCES public.legal_import_runs(id) ON DELETE CASCADE,
    severity text NOT NULL,
    code text NOT NULL,
    path text,
    message text NOT NULL,
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT legal_import_findings_severity_check
      CHECK (severity IN ('info', 'warning', 'error')),
    CONSTRAINT legal_import_findings_code_check
      CHECK (code = btrim(code) AND length(code) BETWEEN 1 AND 120),
    CONSTRAINT legal_import_findings_path_check
      CHECK (path IS NULL OR length(path) <= 1000),
    CONSTRAINT legal_import_findings_message_check
      CHECK (message = btrim(message) AND length(message) BETWEEN 1 AND 4000),
    CONSTRAINT legal_import_findings_details_check CHECK (jsonb_typeof(details) = 'object')
);

ALTER TABLE public.legal_import_findings OWNER TO postgres;

CREATE INDEX IF NOT EXISTS legal_import_findings_run_idx
  ON public.legal_import_findings (run_id, created_at, id);

ALTER TABLE public.legal_import_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_import_findings ENABLE ROW LEVEL SECURITY;

CREATE POLICY legal_import_runs_read ON public.legal_import_runs
  FOR SELECT TO authenticated USING (public.is_superadmin(auth.uid()));
CREATE POLICY legal_import_findings_read ON public.legal_import_findings
  FOR SELECT TO authenticated USING (public.is_superadmin(auth.uid()));

REVOKE ALL ON TABLE public.legal_import_runs FROM anon, authenticated;
REVOKE ALL ON TABLE public.legal_import_findings FROM anon, authenticated;
GRANT SELECT ON TABLE public.legal_import_runs TO authenticated;
GRANT SELECT ON TABLE public.legal_import_findings TO authenticated;
GRANT ALL ON TABLE public.legal_import_runs TO service_role;
GRANT ALL ON TABLE public.legal_import_findings TO service_role;

-- Wandelt den verschachtelten Normbaum in eine flache, prüfbare Liste um.
-- Nicht-Arrays werden als leer behandelt; die Dokumentprüfung weist sie
-- vorher ausdrücklich zurück.
CREATE OR REPLACE FUNCTION public.legal_import_nodes(p_provisions jsonb)
RETURNS TABLE(node jsonb, path text, depth integer)
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH RECURSIVE walk(node, path, depth) AS (
    SELECT value, format('provisions[%s]', ordinality - 1), 1
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(p_provisions) = 'array' THEN p_provisions ELSE '[]'::jsonb END
    ) WITH ORDINALITY
    UNION ALL
    SELECT child.value,
           walk.path || format('.children[%s]', child.ordinality - 1),
           walk.depth + 1
    FROM walk
    CROSS JOIN LATERAL (
      SELECT value, ordinality
      FROM jsonb_array_elements(
        CASE
          WHEN jsonb_typeof(walk.node -> 'children') = 'array' THEN walk.node -> 'children'
          ELSE '[]'::jsonb
        END
      ) WITH ORDINALITY
    ) AS child
  )
  SELECT node, path, depth FROM walk;
$$;

ALTER FUNCTION public.legal_import_nodes(jsonb) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_import_count_provisions(p_provisions jsonb)
RETURNS integer
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT count(*)::integer FROM public.legal_import_nodes(p_provisions);
$$;

ALTER FUNCTION public.legal_import_count_provisions(jsonb) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_import_text(
  p_value jsonb,
  p_path text,
  p_min integer,
  p_max integer,
  p_pattern text DEFAULT NULL
) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_text text;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) <> 'string' THEN
    RAISE EXCEPTION 'Feld % fehlt oder ist kein Text.', p_path USING ERRCODE = '22023';
  END IF;
  v_text := btrim(p_value #>> '{}');
  IF length(v_text) < p_min OR length(v_text) > p_max
     OR (p_pattern IS NOT NULL AND v_text !~ p_pattern) THEN
    RAISE EXCEPTION 'Feld % ist ungültig.', p_path USING ERRCODE = '22023';
  END IF;
  RETURN v_text;
END $$;

ALTER FUNCTION public.legal_import_text(jsonb, text, integer, integer, text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_import_nullable_text(
  p_value jsonb,
  p_path text,
  p_max integer,
  p_pattern text DEFAULT NULL
) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_text text;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) = 'null' THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(p_value) <> 'string' THEN
    RAISE EXCEPTION 'Feld % ist kein Text.', p_path USING ERRCODE = '22023';
  END IF;
  v_text := btrim(p_value #>> '{}');
  IF v_text = '' THEN
    RETURN NULL;
  END IF;
  IF length(v_text) > p_max OR (p_pattern IS NOT NULL AND v_text !~ p_pattern) THEN
    RAISE EXCEPTION 'Feld % ist ungültig.', p_path USING ERRCODE = '22023';
  END IF;
  RETURN v_text;
END $$;

ALTER FUNCTION public.legal_import_nullable_text(jsonb, text, integer, text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_import_date(
  p_value jsonb,
  p_path text,
  p_required boolean
) RETURNS date
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_text text;
  v_date date;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) = 'null' THEN
    IF p_required THEN
      RAISE EXCEPTION 'Feld % ist erforderlich.', p_path USING ERRCODE = '22023';
    END IF;
    RETURN NULL;
  END IF;
  IF jsonb_typeof(p_value) <> 'string' THEN
    RAISE EXCEPTION 'Feld % ist kein Datum.', p_path USING ERRCODE = '22023';
  END IF;
  v_text := p_value #>> '{}';
  IF v_text !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'Feld % muss ein Datum im Format YYYY-MM-DD sein.', p_path USING ERRCODE = '22023';
  END IF;
  BEGIN
    v_date := v_text::date;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Feld % ist kein gültiges Datum.', p_path USING ERRCODE = '22023';
  END;
  IF to_char(v_date, 'YYYY-MM-DD') <> v_text THEN
    RAISE EXCEPTION 'Feld % ist kein gültiges Datum.', p_path USING ERRCODE = '22023';
  END IF;
  RETURN v_date;
END $$;

ALTER FUNCTION public.legal_import_date(jsonb, text, boolean) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_import_timestamp(
  p_value jsonb,
  p_path text
) RETURNS timestamp with time zone
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_text text;
  v_timestamp timestamp with time zone;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) = 'null' THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(p_value) <> 'string' THEN
    RAISE EXCEPTION 'Feld % ist kein Zeitstempel.', p_path USING ERRCODE = '22023';
  END IF;
  v_text := p_value #>> '{}';
  IF v_text !~ '^\d{4}-\d{2}-\d{2}T' THEN
    RAISE EXCEPTION 'Feld % ist kein ISO-Zeitstempel.', p_path USING ERRCODE = '22023';
  END IF;
  BEGIN
    v_timestamp := v_text::timestamptz;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Feld % ist kein gültiger ISO-Zeitstempel.', p_path USING ERRCODE = '22023';
  END;
  RETURN v_timestamp;
END $$;

ALTER FUNCTION public.legal_import_timestamp(jsonb, text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_import_validate_identifiers(
  p_value jsonb,
  p_path text
) RETURNS void
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_item jsonb;
  v_index integer := 0;
BEGIN
  IF p_value IS NULL THEN
    RETURN;
  END IF;
  IF jsonb_typeof(p_value) <> 'array' THEN
    RAISE EXCEPTION 'Feld % muss eine Liste sein.', p_path USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_value) > 50 THEN
    RAISE EXCEPTION 'Feld % darf höchstens 50 externe Identifikatoren enthalten.', p_path USING ERRCODE = '22023';
  END IF;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_value) LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Feld %[%] muss ein Objekt sein.', p_path, v_index USING ERRCODE = '22023';
    END IF;
    PERFORM public.legal_import_text(
      v_item -> 'scheme',
      format('%s[%s].scheme', p_path, v_index),
      1, 40, '^[a-z][a-z0-9._-]*$'
    );
    PERFORM public.legal_import_text(
      v_item -> 'value',
      format('%s[%s].value', p_path, v_index),
      1, 300
    );
    IF v_item ? 'url' THEN
      PERFORM public.legal_import_nullable_text(
        v_item -> 'url',
        format('%s[%s].url', p_path, v_index),
        2048, '^https?://[^[:space:][:cntrl:]]+$'
      );
    END IF;
    v_index := v_index + 1;
  END LOOP;
END $$;

ALTER FUNCTION public.legal_import_validate_identifiers(jsonb, text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_import_validate_document(p_payload jsonb)
RETURNS void
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_source jsonb;
  v_act jsonb;
  v_version jsonb;
  v_provisions jsonb;
  v_node jsonb;
  v_path text;
  v_valid_from date;
  v_valid_to date;
  v_promulgated date;
  v_version_status text;
  v_version_kind text;
  v_completeness text;
  v_node_count integer;
  v_distinct_keys integer;
  v_max_depth integer;
  v_key text;
  v_type text;
  v_effective_from date;
  v_effective_status text;
  v_effective_valid_to jsonb;
  v_effective_valid_to_date date;
  v_paragraph jsonb;
  v_paragraph_index integer;
  v_children jsonb;
  v_text jsonb;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'Das Importdokument muss ein JSON-Objekt sein.' USING ERRCODE = '22023';
  END IF;
  IF public.legal_import_text(p_payload -> 'format', 'format', 1, 80) <> 'legal-act-import' THEN
    RAISE EXCEPTION 'Unbekanntes Importformat.' USING ERRCODE = '22023';
  END IF;
  IF public.legal_import_text(p_payload -> 'schema_version', 'schema_version', 1, 40) <> '1.0.0' THEN
    RAISE EXCEPTION 'Nicht unterstützte Schema-Version des Importformats.' USING ERRCODE = '22023';
  END IF;

  v_source := p_payload -> 'source';
  IF v_source IS NULL OR jsonb_typeof(v_source) <> 'object' THEN
    RAISE EXCEPTION 'Feld source fehlt oder ist kein Objekt.' USING ERRCODE = '22023';
  END IF;
  PERFORM public.legal_import_text(v_source -> 'source_key', 'source.source_key', 2, 100, '^[a-z0-9][a-z0-9._/-]{1,99}$');
  PERFORM public.legal_import_text(v_source -> 'publisher', 'source.publisher', 1, 200);
  PERFORM public.legal_import_nullable_text(v_source -> 'source_url', 'source.source_url', 2048, '^https?://[^[:space:][:cntrl:]]+$');
  IF v_source ? 'retrieved_at' THEN
    PERFORM public.legal_import_timestamp(v_source -> 'retrieved_at', 'source.retrieved_at');
  END IF;
  PERFORM public.legal_import_nullable_text(v_source -> 'usage_basis', 'source.usage_basis', 200);
  IF v_source ? 'provenance' AND jsonb_typeof(v_source -> 'provenance') <> 'object' THEN
    RAISE EXCEPTION 'Feld source.provenance muss ein Objekt sein.' USING ERRCODE = '22023';
  END IF;

  v_act := p_payload -> 'act';
  IF v_act IS NULL OR jsonb_typeof(v_act) <> 'object' THEN
    RAISE EXCEPTION 'Feld act fehlt oder ist kein Objekt.' USING ERRCODE = '22023';
  END IF;
  PERFORM public.legal_import_text(v_act -> 'canonical_key', 'act.canonical_key', 3, 201, '^[a-z0-9][a-z0-9._/-]{2,200}$');
  PERFORM public.legal_import_text(v_act -> 'jurisdiction', 'act.jurisdiction', 1, 20);
  IF (v_act ->> 'jurisdiction') NOT IN ('bund', 'land', 'kommune', 'eu', 'sonstige') THEN
    RAISE EXCEPTION 'Unbekannte Zuständigkeitsebene.' USING ERRCODE = '22023';
  END IF;
  PERFORM public.legal_import_text(v_act -> 'title', 'act.title', 1, 500);
  PERFORM public.legal_import_text(v_act -> 'short_title', 'act.short_title', 1, 160);
  PERFORM public.legal_import_nullable_text(v_act -> 'official_abbreviation', 'act.official_abbreviation', 120);
  PERFORM public.legal_import_nullable_text(v_act -> 'gliederungsnummer', 'act.gliederungsnummer', 80);
  PERFORM public.legal_import_nullable_text(v_act -> 'official_reference', 'act.official_reference', 300);
  PERFORM public.legal_import_nullable_text(v_act -> 'source_url', 'act.source_url', 2048, '^https?://[^[:space:][:cntrl:]]+$');
  PERFORM public.legal_import_nullable_text(v_act -> 'description', 'act.description', 4000);
  IF v_act ? 'external_identifiers' THEN
    PERFORM public.legal_import_validate_identifiers(v_act -> 'external_identifiers', 'act.external_identifiers');
  END IF;

  v_version := p_payload -> 'version';
  IF v_version IS NULL OR jsonb_typeof(v_version) <> 'object' THEN
    RAISE EXCEPTION 'Feld version fehlt oder ist kein Objekt.' USING ERRCODE = '22023';
  END IF;
  v_version_kind := public.legal_import_text(v_version -> 'version_kind', 'version.version_kind', 1, 40);
  IF v_version_kind NOT IN ('official_promulgation', 'consolidated', 'parliamentary_draft') THEN
    RAISE EXCEPTION 'Unbekannte Fassungsart.' USING ERRCODE = '22023';
  END IF;
  PERFORM public.legal_import_text(v_version -> 'version_label', 'version.version_label', 1, 200);
  v_version_status := public.legal_import_text(v_version -> 'status', 'version.status', 1, 20);
  IF v_version_status NOT IN ('draft', 'future', 'in_force', 'repealed', 'unknown') THEN
    RAISE EXCEPTION 'Unbekannter Fassungsstatus.' USING ERRCODE = '22023';
  END IF;
  v_completeness := public.legal_import_text(v_version -> 'completeness', 'version.completeness', 1, 20);
  IF v_completeness NOT IN ('complete', 'partial', 'unknown') THEN
    RAISE EXCEPTION 'Unbekannter Vollständigkeitsstatus.' USING ERRCODE = '22023';
  END IF;
  v_valid_from := public.legal_import_date(v_version -> 'valid_from', 'version.valid_from', true);
  v_valid_to := public.legal_import_date(v_version -> 'valid_to', 'version.valid_to', false);
  IF v_valid_to IS NOT NULL AND v_valid_to <= v_valid_from THEN
    RAISE EXCEPTION 'Das Außerkrafttretensdatum muss nach dem Inkrafttretensdatum liegen.' USING ERRCODE = '22023';
  END IF;
  v_promulgated := public.legal_import_date(v_version -> 'promulgated_on', 'version.promulgated_on', false);
  PERFORM public.legal_import_nullable_text(v_version -> 'official_reference', 'version.official_reference', 300);
  PERFORM public.legal_import_text(v_version -> 'source_key', 'version.source_key', 2, 100, '^[a-z0-9][a-z0-9._/-]{1,99}$');
  PERFORM public.legal_import_nullable_text(v_version -> 'source_url', 'version.source_url', 2048, '^https?://[^[:space:][:cntrl:]]+$');
  PERFORM public.legal_import_nullable_text(v_version -> 'source_document_id', 'version.source_document_id', 300);
  IF v_version ? 'source_retrieved_at' THEN
    PERFORM public.legal_import_timestamp(v_version -> 'source_retrieved_at', 'version.source_retrieved_at');
  END IF;
  PERFORM public.legal_import_text(v_version -> 'verification_status', 'version.verification_status', 1, 20);
  IF (v_version ->> 'verification_status') NOT IN ('unverified', 'verified', 'disputed', 'rejected') THEN
    RAISE EXCEPTION 'Unbekannter Verifizierungsstatus.' USING ERRCODE = '22023';
  END IF;
  IF public.legal_import_text(v_version -> 'content_hash', 'version.content_hash', 64, 64) !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Die Inhaltsprüfsumme muss ein SHA-256-Hexwert sein.' USING ERRCODE = '22023';
  END IF;
  IF v_version ? 'provenance' AND jsonb_typeof(v_version -> 'provenance') <> 'object' THEN
    RAISE EXCEPTION 'Feld version.provenance muss ein Objekt sein.' USING ERRCODE = '22023';
  END IF;
  PERFORM public.legal_import_nullable_text(v_version -> 'notes', 'version.notes', 4000);
  IF v_version_status = 'repealed' AND v_valid_to IS NULL THEN
    RAISE EXCEPTION 'Eine aufgehobene Fassung benötigt ein Außerkrafttretensdatum.' USING ERRCODE = '22023';
  END IF;
  IF v_version_kind = 'parliamentary_draft' AND v_version_status <> 'draft' THEN
    RAISE EXCEPTION 'Ein parlamentarischer Entwurf muss den Status draft tragen.' USING ERRCODE = '22023';
  END IF;
  IF v_version_kind = 'official_promulgation'
     AND ((v_version ->> 'official_reference') IS NULL OR v_promulgated IS NULL) THEN
    RAISE EXCEPTION 'Eine amtliche Verkündung benötigt Fundstelle und Verkündungsdatum.' USING ERRCODE = '22023';
  END IF;

  v_provisions := p_payload -> 'provisions';
  IF v_provisions IS NULL OR jsonb_typeof(v_provisions) <> 'array' THEN
    RAISE EXCEPTION 'Feld provisions muss eine Liste sein.' USING ERRCODE = '22023';
  END IF;
  IF v_completeness = 'complete' AND jsonb_array_length(v_provisions) = 0 THEN
    RAISE EXCEPTION 'Eine vollständige Fassung benötigt mindestens eine Norm.' USING ERRCODE = '22023';
  END IF;

  SELECT count(*), count(DISTINCT node ->> 'canonical_key'), coalesce(max(depth), 0)
  INTO v_node_count, v_distinct_keys, v_max_depth
  FROM public.legal_import_nodes(v_provisions);

  IF v_node_count > 5000 THEN
    RAISE EXCEPTION 'Der Import darf höchstens 5000 Normen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF v_max_depth > 20 THEN
    RAISE EXCEPTION 'Die Normhierarchie darf höchstens 20 Ebenen tief sein.' USING ERRCODE = '22023';
  END IF;
  IF v_distinct_keys <> v_node_count THEN
    RAISE EXCEPTION 'Die kanonischen Normschlüssel müssen innerhalb des Imports eindeutig sein.' USING ERRCODE = '22023';
  END IF;

  FOR v_node, v_path IN
    SELECT node, path FROM public.legal_import_nodes(v_provisions)
  LOOP
    IF jsonb_typeof(v_node) <> 'object' THEN
      RAISE EXCEPTION 'Norm % muss ein Objekt sein.', v_path USING ERRCODE = '22023';
    END IF;
    v_key := public.legal_import_text(v_node -> 'canonical_key', v_path || '.canonical_key', 2, 221, '^[a-z0-9][a-z0-9._/-]{1,220}$');
    v_type := public.legal_import_text(v_node -> 'provision_type', v_path || '.provision_type', 1, 30);
    IF v_type NOT IN (
      'part', 'chapter', 'section', 'subsection', 'title',
      'article', 'paragraph', 'sentence', 'heading', 'annex',
      'preamble', 'other'
    ) THEN
      RAISE EXCEPTION 'Unbekannter Gliederungstyp in %.', v_path USING ERRCODE = '22023';
    END IF;
    PERFORM public.legal_import_text(v_node -> 'label', v_path || '.label', 1, 200);
    PERFORM public.legal_import_nullable_text(v_node -> 'heading', v_path || '.heading', 500);
    IF v_node ? 'text' THEN
      v_text := v_node -> 'text';
      IF jsonb_typeof(v_text) <> 'string' THEN
        RAISE EXCEPTION 'Feld %.text muss Text sein.', v_path USING ERRCODE = '22023';
      END IF;
      IF length(v_text #>> '{}') > 2000000 THEN
        RAISE EXCEPTION 'Feld %.text ist zu lang.', v_path USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_node ? 'text_format' THEN
      PERFORM public.legal_import_text(v_node -> 'text_format', v_path || '.text_format', 1, 20);
      IF (v_node ->> 'text_format') NOT IN ('plain', 'markdown', 'html', 'xml') THEN
        RAISE EXCEPTION 'Unbekanntes Textformat in %.', v_path USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_node ? 'status' THEN
      PERFORM public.legal_import_text(v_node -> 'status', v_path || '.status', 1, 20);
      IF (v_node ->> 'status') NOT IN ('draft', 'future', 'in_force', 'repealed', 'unknown') THEN
        RAISE EXCEPTION 'Unbekannter Normstatus in %.', v_path USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_node ? 'change_type' THEN
      PERFORM public.legal_import_text(v_node -> 'change_type', v_path || '.change_type', 1, 30);
      IF (v_node ->> 'change_type') NOT IN (
        'original', 'text_change', 'renumbered', 'inserted', 'repealed',
        'moved', 'split', 'merged', 'corrected', 'other'
      ) THEN
        RAISE EXCEPTION 'Unbekannte Änderungsart in %.', v_path USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_node ? 'completeness' THEN
      PERFORM public.legal_import_text(v_node -> 'completeness', v_path || '.completeness', 1, 20);
      IF (v_node ->> 'completeness') NOT IN ('complete', 'partial', 'unknown') THEN
        RAISE EXCEPTION 'Unbekannter Vollständigkeitsstatus in %.', v_path USING ERRCODE = '22023';
      END IF;
    END IF;
    v_effective_status := coalesce(nullif(v_node ->> 'status', ''), v_version_status);
    v_effective_valid_to := coalesce(v_node -> 'valid_to', v_version -> 'valid_to');
    IF v_effective_status = 'repealed'
       AND (v_effective_valid_to IS NULL OR jsonb_typeof(v_effective_valid_to) = 'null') THEN
      RAISE EXCEPTION 'Eine aufgehobene Norm % benötigt ein Außerkrafttretensdatum.', v_path USING ERRCODE = '22023';
    END IF;
    IF coalesce(nullif(v_node ->> 'change_type', ''), 'original') = 'repealed'
       AND v_effective_status <> 'repealed' THEN
      RAISE EXCEPTION 'Eine Aufhebung in % muss den Status repealed tragen.', v_path USING ERRCODE = '22023';
    END IF;
    v_effective_from := coalesce(
      public.legal_import_date(v_node -> 'valid_from', v_path || '.valid_from', false),
      v_valid_from
    );
    v_effective_valid_to_date := public.legal_import_date(
      coalesce(v_node -> 'valid_to', v_version -> 'valid_to'),
      v_path || '.valid_to', false
    );
    IF v_effective_valid_to_date IS NOT NULL AND v_effective_valid_to_date <= v_effective_from THEN
      RAISE EXCEPTION 'Das Außerkrafttretensdatum der Norm % muss nach dem Inkrafttretensdatum liegen.', v_path USING ERRCODE = '22023';
    END IF;
    IF v_node ? 'source_key' THEN
      PERFORM public.legal_import_text(v_node -> 'source_key', v_path || '.source_key', 2, 100, '^[a-z0-9][a-z0-9._/-]{1,99}$');
    END IF;
    PERFORM public.legal_import_nullable_text(v_node -> 'source_url', v_path || '.source_url', 2048, '^https?://[^[:space:][:cntrl:]]+$');
    PERFORM public.legal_import_nullable_text(v_node -> 'source_document_id', v_path || '.source_document_id', 300);
    IF v_node ? 'source_retrieved_at' THEN
      PERFORM public.legal_import_timestamp(v_node -> 'source_retrieved_at', v_path || '.source_retrieved_at');
    END IF;
    IF v_node ? 'verification_status' THEN
      PERFORM public.legal_import_text(v_node -> 'verification_status', v_path || '.verification_status', 1, 20);
      IF (v_node ->> 'verification_status') NOT IN ('unverified', 'verified', 'disputed', 'rejected') THEN
        RAISE EXCEPTION 'Unbekannter Verifizierungsstatus in %.', v_path USING ERRCODE = '22023';
      END IF;
    END IF;
    IF public.legal_import_text(v_node -> 'content_hash', v_path || '.content_hash', 64, 64) !~ '^[0-9a-f]{64}$' THEN
      RAISE EXCEPTION 'Die Inhaltsprüfsumme der Norm % muss ein SHA-256-Hexwert sein.', v_path USING ERRCODE = '22023';
    END IF;
    IF v_node ? 'provenance' AND jsonb_typeof(v_node -> 'provenance') <> 'object' THEN
      RAISE EXCEPTION 'Feld %.provenance muss ein Objekt sein.', v_path USING ERRCODE = '22023';
    END IF;
    IF v_node ? 'external_identifiers' THEN
      PERFORM public.legal_import_validate_identifiers(v_node -> 'external_identifiers', v_path || '.external_identifiers');
    END IF;
    IF v_node ? 'paragraphs' THEN
      IF jsonb_typeof(v_node -> 'paragraphs') <> 'array' THEN
        RAISE EXCEPTION 'Feld %.paragraphs muss eine Liste sein.', v_path USING ERRCODE = '22023';
      END IF;
      IF jsonb_array_length(v_node -> 'paragraphs') > 500 THEN
        RAISE EXCEPTION 'Feld %.paragraphs darf höchstens 500 Absätze enthalten.', v_path USING ERRCODE = '22023';
      END IF;
      v_paragraph_index := 0;
      FOR v_paragraph IN SELECT value FROM jsonb_array_elements(v_node -> 'paragraphs') LOOP
        IF jsonb_typeof(v_paragraph) <> 'object' THEN
          RAISE EXCEPTION 'Absatz % in % muss ein Objekt sein.', v_paragraph_index, v_path USING ERRCODE = '22023';
        END IF;
        PERFORM public.legal_import_text(
          v_paragraph -> 'label',
          format('%s.paragraphs[%s].label', v_path, v_paragraph_index),
          1, 200
        );
        PERFORM public.legal_import_text(
          v_paragraph -> 'text',
          format('%s.paragraphs[%s].text', v_path, v_paragraph_index),
          0, 2000000
        );
        IF v_paragraph ? 'heading' THEN
          PERFORM public.legal_import_nullable_text(
            v_paragraph -> 'heading',
            format('%s.paragraphs[%s].heading', v_path, v_paragraph_index),
            500
          );
        END IF;
        v_paragraph_index := v_paragraph_index + 1;
      END LOOP;
    END IF;
    v_children := v_node -> 'children';
    IF v_children IS NOT NULL AND jsonb_typeof(v_children) <> 'array' THEN
      RAISE EXCEPTION 'Feld %.children muss eine Liste sein.', v_path USING ERRCODE = '22023';
    END IF;
  END LOOP;
END $$;

ALTER FUNCTION public.legal_import_validate_document(jsonb) OWNER TO postgres;

-- Fügt einen Normbaum ein. Der Aufrufer hat das Dokument bereits validiert.
CREATE OR REPLACE FUNCTION public.legal_import_insert_provisions(
  p_act uuid,
  p_act_version uuid,
  p_provisions jsonb,
  p_parent uuid,
  p_version jsonb,
  p_import_run uuid,
  p_depth integer DEFAULT 1
) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_item jsonb;
  v_ordinality bigint;
  v_identity public.legal_provisions;
  v_key text;
  v_type text;
  v_label text;
  v_heading text;
  v_text text;
  v_format text;
  v_status text;
  v_change text;
  v_completeness text;
  v_valid_from date;
  v_valid_to date;
  v_source_key text;
  v_source_url text;
  v_source_document_id text;
  v_source_retrieved_at timestamp with time zone;
  v_verification text;
  v_hash text;
  v_provenance jsonb;
  v_count integer := 0;
BEGIN
  IF p_depth > 20 THEN
    RAISE EXCEPTION 'Die Normhierarchie darf höchstens 20 Ebenen tief sein.' USING ERRCODE = '22023';
  END IF;
  IF p_provisions IS NULL OR jsonb_typeof(p_provisions) <> 'array' THEN
    RETURN 0;
  END IF;

  FOR v_item, v_ordinality IN
    SELECT value, ordinality
    FROM jsonb_array_elements(p_provisions) WITH ORDINALITY
  LOOP
    v_key := public.legal_import_text(v_item -> 'canonical_key', 'provision.canonical_key', 2, 221, '^[a-z0-9][a-z0-9._/-]{1,220}$');
    v_type := public.legal_import_text(v_item -> 'provision_type', 'provision.provision_type', 1, 30);
    v_label := public.legal_import_text(v_item -> 'label', 'provision.label', 1, 200);
    v_heading := public.legal_import_nullable_text(v_item -> 'heading', 'provision.heading', 500);
    v_text := coalesce(v_item ->> 'text', '');
    v_format := coalesce(nullif(v_item ->> 'text_format', ''), 'plain');
    v_status := coalesce(nullif(v_item ->> 'status', ''), p_version ->> 'status', 'in_force');
    v_change := coalesce(nullif(v_item ->> 'change_type', ''), 'original');
    v_completeness := coalesce(nullif(v_item ->> 'completeness', ''), p_version ->> 'completeness', 'unknown');
    v_valid_from := coalesce(
      public.legal_import_date(v_item -> 'valid_from', 'provision.valid_from', false),
      public.legal_import_date(p_version -> 'valid_from', 'version.valid_from', true)
    );
    IF v_item ? 'valid_to' THEN
      v_valid_to := public.legal_import_date(v_item -> 'valid_to', 'provision.valid_to', false);
    ELSE
      v_valid_to := public.legal_import_date(p_version -> 'valid_to', 'version.valid_to', false);
    END IF;
    v_source_key := coalesce(
      public.legal_import_nullable_text(v_item -> 'source_key', 'provision.source_key', 100),
      public.legal_import_text(p_version -> 'source_key', 'version.source_key', 2, 100)
    );
    v_source_url := coalesce(
      public.legal_import_nullable_text(v_item -> 'source_url', 'provision.source_url', 2048),
      public.legal_import_nullable_text(p_version -> 'source_url', 'version.source_url', 2048)
    );
    v_source_document_id := coalesce(
      public.legal_import_nullable_text(v_item -> 'source_document_id', 'provision.source_document_id', 300),
      public.legal_import_nullable_text(p_version -> 'source_document_id', 'version.source_document_id', 300)
    );
    v_source_retrieved_at := coalesce(
      public.legal_import_timestamp(v_item -> 'source_retrieved_at', 'provision.source_retrieved_at'),
      public.legal_import_timestamp(p_version -> 'source_retrieved_at', 'version.source_retrieved_at')
    );
    v_verification := coalesce(
      nullif(v_item ->> 'verification_status', ''),
      p_version ->> 'verification_status',
      'unverified'
    );
    v_hash := public.legal_import_text(v_item -> 'content_hash', 'provision.content_hash', 64, 64);
    v_provenance := coalesce(v_item -> 'provenance', '{}'::jsonb);

    SELECT * INTO v_identity
    FROM public.legal_provisions
    WHERE act_id = p_act AND canonical_key = v_key;
    IF NOT FOUND THEN
      INSERT INTO public.legal_provisions (
        act_id, canonical_key, provision_type, external_identifiers, created_by
      ) VALUES (
        p_act, v_key, v_type, coalesce(v_item -> 'external_identifiers', '[]'::jsonb), auth.uid()
      )
      RETURNING * INTO v_identity;
    ELSE
      IF v_identity.provision_type <> v_type THEN
        RAISE EXCEPTION 'Die dauerhafte Norm % hat bereits den Gliederungstyp %.', v_key, v_identity.provision_type
          USING ERRCODE = '22023';
      END IF;
      IF v_item ? 'external_identifiers' THEN
        UPDATE public.legal_provisions
        SET external_identifiers = coalesce(v_item -> 'external_identifiers', '[]'::jsonb)
        WHERE id = v_identity.id;
      END IF;
    END IF;

    INSERT INTO public.legal_provision_versions (
      act_id, act_version_id, provision_id, parent_provision_id,
      label, heading, text_content, text_format, sort_order,
      status, change_type, completeness, valid_from, valid_to,
      source_key, source_url, source_document_id, source_retrieved_at,
      verification_status, verified_at, verified_by, content_hash,
      provenance, paragraphs, import_run_id, imported_at, imported_by
    ) VALUES (
      p_act, p_act_version, v_identity.id, p_parent,
      v_label, v_heading, v_text, v_format, (v_ordinality - 1)::integer,
      v_status, v_change, v_completeness, v_valid_from, v_valid_to,
      v_source_key, v_source_url, v_source_document_id, v_source_retrieved_at,
      v_verification,
      CASE WHEN v_verification = 'verified' THEN now() ELSE NULL END,
      CASE WHEN v_verification = 'verified' THEN auth.uid() ELSE NULL END,
      lower(v_hash), v_provenance, coalesce(v_item -> 'paragraphs', '[]'::jsonb),
      p_import_run, now(), auth.uid()
    );

    v_count := v_count + 1;
    IF v_item ? 'children' AND jsonb_typeof(v_item -> 'children') = 'array' THEN
      v_count := v_count + public.legal_import_insert_provisions(
        p_act, p_act_version, v_item -> 'children', v_identity.id, p_version, p_import_run, p_depth + 1
      );
    END IF;
  END LOOP;

  RETURN v_count;
END $$;

ALTER FUNCTION public.legal_import_insert_provisions(uuid, uuid, jsonb, uuid, jsonb, uuid, integer) OWNER TO postgres;

-- Liefert ein synthetisches Dokument für Selbsttests. Es enthält bewusst keine
-- echten Gesetzestexte und keine abrufbaren amtlichen Quellen.
CREATE OR REPLACE FUNCTION public.legal_import_test_payload(
  p_act_key text,
  p_content_hash text DEFAULT repeat('a', 64),
  p_text text DEFAULT 'Synthetischer Normtext für den Importselbsttest.'
) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT jsonb_build_object(
    'format', 'legal-act-import',
    'schema_version', '1.0.0',
    'source', jsonb_build_object(
      'source_key', 'synthetic/legal-corpus/v1',
      'publisher', 'Synthetische Testquelle',
      'source_url', 'https://example.test/synthetic/legal-corpus',
      'retrieved_at', '2026-11-30T10:00:00Z',
      'usage_basis', 'synthetic-test-data',
      'provenance', jsonb_build_object('fixture', 'legal-import-selftest')
    ),
    'act', jsonb_build_object(
      'canonical_key', p_act_key,
      'jurisdiction', 'land',
      'title', 'Synthetisches Schulgesetz',
      'short_title', 'SynthSchG',
      'official_abbreviation', 'SynthSchG',
      'gliederungsnummer', '2200',
      'official_reference', 'Synthetisches GBl. 2026 Nr. 1',
      'source_url', 'https://example.test/synthetic/legal-corpus/act',
      'description', 'Ausschließlich synthetische Daten für Importtests.',
      'external_identifiers', jsonb_build_array(
        jsonb_build_object('scheme', 'eli', 'value', '/eli/land/synthschg/2026', 'url', 'https://example.test/eli/land/synthschg/2026'),
        jsonb_build_object('scheme', 'source-doc', 'value', 'SYNTH-2026-001')
      )
    ),
    'version', jsonb_build_object(
      'version_kind', 'consolidated',
      'version_label', 'Synthetische Gesamtausgabe 2026',
      'status', 'in_force',
      'completeness', 'complete',
      'valid_from', '2026-01-01',
      'valid_to', NULL,
      'promulgated_on', '2025-12-15',
      'official_reference', 'Synthetisches GBl. 2025 Nr. 42',
      'source_key', 'synthetic/legal-corpus/v1',
      'source_url', 'https://example.test/synthetic/legal-corpus/version',
      'source_document_id', 'SYNTH-2026-001',
      'source_retrieved_at', '2026-11-30T10:00:00Z',
      'verification_status', 'verified',
      'content_hash', p_content_hash,
      'provenance', jsonb_build_object('fixture', 'legal-import-selftest'),
      'notes', 'Synthetischer Importdatensatz.'
    ),
    'provisions', jsonb_build_array(
      jsonb_build_object(
        'canonical_key', p_act_key || '/teil-1',
        'provision_type', 'part',
        'label', 'Teil 1',
        'heading', 'Allgemeine Vorschriften',
        'text', '',
        'text_format', 'plain',
        'paragraphs', '[]'::jsonb,
        'status', 'in_force',
        'change_type', 'original',
        'completeness', 'complete',
        'valid_from', '2026-01-01',
        'content_hash', repeat('b', 64),
        'provenance', jsonb_build_object('fixture', 'legal-import-selftest'),
        'external_identifiers', jsonb_build_array(
          jsonb_build_object('scheme', 'source-doc', 'value', 'SYNTH-2026-001-A')
        ),
        'children', jsonb_build_array(
          jsonb_build_object(
            'canonical_key', p_act_key || '/paragraph-1',
            'provision_type', 'paragraph',
            'label', '§ 1',
            'heading', 'Anwendungsbereich',
            'text', p_text,
            'text_format', 'plain',
            'paragraphs', jsonb_build_array(
              jsonb_build_object('label', '(1)', 'text', 'Dieser Absatz ist synthetisch.'),
              jsonb_build_object('label', '(2)', 'text', 'Auch dieser Absatz ist synthetisch.')
            ),
            'status', 'in_force',
            'change_type', 'original',
            'completeness', 'complete',
            'valid_from', '2026-01-01',
            'content_hash', repeat('c', 64),
            'provenance', jsonb_build_object('fixture', 'legal-import-selftest'),
            'external_identifiers', jsonb_build_array(
              jsonb_build_object('scheme', 'source-doc', 'value', 'SYNTH-2026-001-1')
            ),
            'children', '[]'::jsonb
          )
        )
      ),
      jsonb_build_object(
        'canonical_key', p_act_key || '/paragraph-2',
        'provision_type', 'paragraph',
        'label', '§ 2',
        'heading', 'Synthetische Pflicht',
        'text', 'Die synthetische Pflicht gilt ausschließlich im Test.',
        'text_format', 'plain',
        'paragraphs', jsonb_build_array(
          jsonb_build_object('label', '(1)', 'text', 'Synthetische Pflicht.')
        ),
        'status', 'in_force',
        'change_type', 'original',
        'completeness', 'complete',
        'valid_from', '2026-01-01',
        'content_hash', repeat('d', 64),
        'provenance', jsonb_build_object('fixture', 'legal-import-selftest'),
        'children', '[]'::jsonb
      )
    )
  );
$$;

ALTER FUNCTION public.legal_import_test_payload(text, text, text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_corpus_import(
  p_payload jsonb,
  p_payload_hash text,
  p_dry_run boolean DEFAULT true,
  p_idempotency_key text DEFAULT NULL,
  p_change_kind text DEFAULT 'legal_change',
  p_correction_reason text DEFAULT NULL
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_source jsonb;
  v_act_payload jsonb;
  v_version_payload jsonb;
  v_provisions jsonb;
  v_source_key text;
  v_source_url text;
  v_act_key text;
  v_jurisdiction text;
  v_version_kind text;
  v_version_label text;
  v_valid_from date;
  v_version_source_key text;
  v_version_hash text;
  v_payload_hash text := lower(btrim(coalesce(p_payload_hash, '')));
  v_idempotency_key text;
  v_change_kind text := btrim(coalesce(p_change_kind, 'legal_change'));
  v_correction_reason text := nullif(btrim(coalesce(p_correction_reason, '')), '');
  v_act public.legal_acts%ROWTYPE;
  v_version public.legal_act_versions%ROWTYPE;
  v_existing_run public.legal_import_runs%ROWTYPE;
  v_run_id uuid;
  v_act_exists boolean := false;
  v_version_exists boolean := false;
  v_act_action text := 'exists';
  v_version_action text := 'create';
  v_conflicts jsonb := '[]'::jsonb;
  v_changes jsonb := '[]'::jsonb;
  v_planned_changes jsonb := '[]'::jsonb;
  v_counts jsonb := '{}'::jsonb;
  v_preview jsonb;
  v_status text := 'preview';
  v_provision_count integer := 0;
  v_db_provision_count integer := 0;
  v_finding jsonb;
  v_result jsonb;
  v_error text;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand importieren.'
      USING ERRCODE = '42501';
  END IF;
  IF v_payload_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Die Dokumentprüfsumme muss ein SHA-256-Hexwert mit 64 Zeichen sein.'
      USING ERRCODE = '22023';
  END IF;
  IF v_change_kind NOT IN ('legal_change', 'technical_correction') THEN
    RAISE EXCEPTION 'Unbekannte Importart.' USING ERRCODE = '22023';
  END IF;
  IF v_change_kind = 'technical_correction'
     AND (v_correction_reason IS NULL OR length(v_correction_reason) > 1000) THEN
    RAISE EXCEPTION 'Eine technische Korrektur benötigt eine Begründung bis 1000 Zeichen.'
      USING ERRCODE = '22023';
  END IF;

  PERFORM public.legal_import_validate_document(p_payload);

  v_source := p_payload -> 'source';
  v_act_payload := p_payload -> 'act';
  v_version_payload := p_payload -> 'version';
  v_provisions := p_payload -> 'provisions';
  v_source_key := v_source ->> 'source_key';
  v_source_url := nullif(v_source ->> 'source_url', '');
  v_act_key := v_act_payload ->> 'canonical_key';
  v_jurisdiction := v_act_payload ->> 'jurisdiction';
  v_version_kind := v_version_payload ->> 'version_kind';
  v_version_label := v_version_payload ->> 'version_label';
  v_valid_from := (v_version_payload ->> 'valid_from')::date;
  v_version_source_key := v_version_payload ->> 'source_key';
  v_version_hash := lower(v_version_payload ->> 'content_hash');
  v_provision_count := public.legal_import_count_provisions(v_provisions);

  v_idempotency_key := coalesce(nullif(btrim(p_idempotency_key), ''), v_payload_hash);
  IF v_idempotency_key !~ '^[a-zA-Z0-9][a-zA-Z0-9._:/-]{7,127}$' THEN
    RAISE EXCEPTION 'Der Idempotenzschlüssel ist ungültig.' USING ERRCODE = '22023';
  END IF;

  -- Ein bereits übernommener Datenstand wird ohne jede Schreiboperation
  -- zurückgegeben. Ein wiederverwendeter Schlüssel mit anderem Inhalt ist ein
  -- Konflikt und darf den alten Lauf nicht überschreiben.
  SELECT * INTO v_existing_run
  FROM public.legal_import_runs
  WHERE source_key = v_source_key
    AND status IN ('applied', 'unchanged')
    AND (idempotency_key = v_idempotency_key OR payload_hash = v_payload_hash)
  ORDER BY created_at DESC, id
  LIMIT 1;
  IF FOUND THEN
    IF v_existing_run.payload_hash = v_payload_hash THEN
      RETURN jsonb_build_object(
        'status', 'unchanged',
        'applied', false,
        'idempotent', true,
        'dry_run', p_dry_run,
        'payload_hash', v_payload_hash,
        'idempotency_key', v_idempotency_key,
        'change_kind', v_existing_run.change_kind,
        'run_id', v_existing_run.id,
        'act', jsonb_build_object('action', 'exists', 'id', v_existing_run.act_id, 'canonical_key', v_act_key),
        'version', jsonb_build_object('action', 'unchanged', 'id', v_existing_run.act_version_id, 'content_hash', v_version_hash),
        'counts', jsonb_build_object('provisions', v_provision_count, 'conflicts', 0),
        'changes', '[]'::jsonb,
        'conflicts', '[]'::jsonb,
        'message', 'Dieser Datenstand wurde bereits übernommen; es wurden keine Duplikate angelegt.'
      );
    END IF;
    v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object(
      'code', 'idempotency_key_reused',
      'path', 'idempotency_key',
      'message', 'Der Idempotenzschlüssel gehört bereits zu einem anderen Datenstand.'
    ));
    v_status := 'conflict';
  END IF;

  IF jsonb_array_length(v_conflicts) = 0 THEN
    SELECT * INTO v_act
    FROM public.legal_acts
    WHERE canonical_key = v_act_key
    FOR UPDATE;
    v_act_exists := FOUND;

    IF v_act_exists THEN
      IF v_act.jurisdiction <> v_jurisdiction THEN
        v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object(
          'code', 'act_identity_conflict',
          'path', 'act.jurisdiction',
          'message', 'Der kanonische Schlüssel gehört bereits zu einem Rechtsakt mit anderer Zuständigkeit.'
        ));
      END IF;

      SELECT * INTO v_version
      FROM public.legal_act_versions
      WHERE act_id = v_act.id
        AND version_kind = v_version_kind
        AND valid_from = v_valid_from
        AND source_key = v_version_source_key
      FOR UPDATE;
      v_version_exists := FOUND;
    END IF;

    IF jsonb_array_length(v_conflicts) = 0
       AND v_change_kind = 'technical_correction'
       AND NOT v_version_exists THEN
      v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object(
        'code', 'correction_target_missing',
        'path', 'version',
        'message', 'Eine technische Korrektur benötigt eine bereits vorhandene unveröffentlichte Importfassung.'
      ));
    END IF;

    IF jsonb_array_length(v_conflicts) = 0 THEN
      IF v_act_exists AND (
        v_act.title IS DISTINCT FROM btrim(v_act_payload ->> 'title')
        OR v_act.short_title IS DISTINCT FROM btrim(v_act_payload ->> 'short_title')
        OR v_act.official_abbreviation IS DISTINCT FROM nullif(btrim(coalesce(v_act_payload ->> 'official_abbreviation', '')), '')
        OR v_act.gliederungsnummer IS DISTINCT FROM nullif(btrim(coalesce(v_act_payload ->> 'gliederungsnummer', '')), '')
        OR v_act.official_reference IS DISTINCT FROM nullif(btrim(coalesce(v_act_payload ->> 'official_reference', '')), '')
        OR v_act.source_url IS DISTINCT FROM nullif(btrim(coalesce(v_act_payload ->> 'source_url', '')), '')
        OR v_act.description IS DISTINCT FROM btrim(coalesce(v_act_payload ->> 'description', ''))
        OR v_act.external_identifiers IS DISTINCT FROM coalesce(v_act_payload -> 'external_identifiers', '[]'::jsonb)
      ) THEN
        v_act_action := 'update';
      END IF;

      IF NOT v_act_exists THEN
        v_act_action := 'create';
        v_version_action := 'create';
      ELSIF NOT v_version_exists THEN
        v_version_action := 'create';
      ELSIF v_version.content_hash = v_version_hash THEN
        SELECT count(*) INTO v_db_provision_count
        FROM public.legal_provision_versions
        WHERE act_version_id = v_version.id;
        IF v_db_provision_count = v_provision_count THEN
          v_version_action := 'unchanged';
        ELSIF v_change_kind = 'technical_correction' AND NOT v_version.is_published THEN
          v_version_action := 'correct';
        ELSE
          v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object(
            'code', 'provision_set_mismatch',
            'path', 'provisions',
            'message', 'Die Fassung hat dieselbe Prüfsumme, aber eine abweichende Anzahl von Normen. Eine unveröffentlichte Importfassung kann technisch korrigiert werden; veröffentlichte Fassungen bleiben unveränderlich.'
          ));
        END IF;
      ELSIF v_version.is_published THEN
        v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object(
          'code', 'published_version_conflict',
          'path', 'version.content_hash',
          'message', 'Eine veröffentlichte Fassung darf nicht durch einen Import überschrieben werden.'
        ));
      ELSIF v_change_kind = 'technical_correction' THEN
        v_version_action := 'correct';
      ELSE
        v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object(
          'code', 'version_content_conflict',
          'path', 'version.content_hash',
          'message', 'Für denselben Gültigkeitszeitraum existiert bereits ein abweichender Text. Eine inhaltliche Änderung braucht eine neue Fassung; eine bloße Importkorrektur muss ausdrücklich als technical_correction erfolgen.'
        ));
      END IF;
    END IF;
  END IF;

  IF jsonb_array_length(v_conflicts) > 0 THEN
    v_status := 'conflict';
  ELSIF v_version_action = 'create' THEN
    v_status := 'create';
  ELSIF v_version_action = 'correct' THEN
    v_status := 'correct';
  ELSE
    v_status := 'unchanged';
  END IF;

  v_counts := jsonb_build_object(
    'provisions', v_provision_count,
    'provisions_created', CASE WHEN v_version_action = 'create' THEN v_provision_count ELSE 0 END,
    'provisions_replaced', CASE WHEN v_version_action = 'correct' THEN v_provision_count ELSE 0 END,
    'conflicts', jsonb_array_length(v_conflicts)
  );

  IF jsonb_array_length(v_conflicts) = 0 THEN
    IF v_act_action = 'create' THEN
      v_planned_changes := v_planned_changes || jsonb_build_array(jsonb_build_object(
        'kind', 'act_created', 'path', 'act', 'message', 'Rechtsakt wird angelegt.'
      ));
    ELSIF v_act_action = 'update' THEN
      v_planned_changes := v_planned_changes || jsonb_build_array(jsonb_build_object(
        'kind', 'act_updated', 'path', 'act', 'message', 'Beschreibende Metadaten des Rechtsakts werden aktualisiert.'
      ));
    END IF;
    IF v_version_action = 'create' THEN
      v_planned_changes := v_planned_changes || jsonb_build_array(
        jsonb_build_object('kind', 'version_created', 'path', 'version', 'message', 'Unveröffentlichte Fassung wird angelegt.'),
        jsonb_build_object('kind', 'provisions_created', 'path', 'provisions', 'message', format('%s Normen werden angelegt.', v_provision_count))
      );
    ELSIF v_version_action = 'correct' THEN
      v_planned_changes := v_planned_changes || jsonb_build_array(
        jsonb_build_object('kind', 'version_corrected', 'path', 'version', 'message', 'Unveröffentlichte Importfassung wird technisch korrigiert.'),
        jsonb_build_object('kind', 'provisions_replaced', 'path', 'provisions', 'message', format('%s Normen werden ersetzt.', v_provision_count))
      );
    ELSE
      v_planned_changes := v_planned_changes || jsonb_build_array(jsonb_build_object(
        'kind', 'unchanged', 'path', 'version', 'message', 'Der vorhandene Datenstand stimmt überein.'
      ));
    END IF;
  END IF;

  v_preview := jsonb_build_object(
    'dry_run', p_dry_run,
    'status', v_status,
    'applied', false,
    'idempotent', false,
    'payload_hash', v_payload_hash,
    'idempotency_key', v_idempotency_key,
    'change_kind', v_change_kind,
    'source_key', v_source_key,
    'act', jsonb_build_object(
      'action', v_act_action,
      'id', v_act.id,
      'canonical_key', v_act_key,
      'existing', v_act_exists
    ),
    'version', jsonb_build_object(
      'action', v_version_action,
      'id', v_version.id,
      'version_label', v_version_label,
      'content_hash', v_version_hash,
      'existing_content_hash', v_version.content_hash,
      'existing_published', coalesce(v_version.is_published, false)
    ),
    'counts', v_counts,
    'changes', v_planned_changes,
    'conflicts', v_conflicts
  );

  IF p_dry_run OR jsonb_array_length(v_conflicts) > 0 THEN
    IF NOT p_dry_run THEN
      INSERT INTO public.legal_import_runs (
        schema_version, source_key, source_url, payload_hash, idempotency_key,
        mode, change_kind, status, act_id, act_version_id, act_canonical_key,
        version_label, summary, preview, created_by
      ) VALUES (
        p_payload ->> 'schema_version', v_source_key, v_source_url, v_payload_hash,
        v_idempotency_key, 'apply', v_change_kind, 'conflict', v_act.id, v_version.id,
        v_act_key, v_version_label, v_counts, v_preview, v_actor
      ) RETURNING id INTO v_run_id;
      FOR v_finding IN SELECT value FROM jsonb_array_elements(v_conflicts) LOOP
        INSERT INTO public.legal_import_findings (run_id, severity, code, path, message, details)
        VALUES (
          v_run_id, 'error', v_finding ->> 'code', v_finding ->> 'path',
          v_finding ->> 'message', v_finding
        );
      END LOOP;
      v_preview := v_preview || jsonb_build_object('run_id', v_run_id);
    END IF;
    RETURN v_preview;
  END IF;

  BEGIN
    INSERT INTO public.legal_import_runs (
      schema_version, source_key, source_url, payload_hash, idempotency_key,
      mode, change_kind, status, act_canonical_key, version_label, summary, preview, created_by
    ) VALUES (
      p_payload ->> 'schema_version', v_source_key, v_source_url, v_payload_hash,
      v_idempotency_key, 'apply', v_change_kind, 'applying', v_act_key,
      v_version_label, v_counts, v_preview, v_actor
    ) RETURNING id INTO v_run_id;

    IF NOT v_act_exists THEN
      INSERT INTO public.legal_acts (
        jurisdiction, canonical_key, title, short_title, official_abbreviation,
        gliederungsnummer, official_reference, source_url, description,
        external_identifiers, created_by, updated_by
      ) VALUES (
        v_jurisdiction,
        v_act_key,
        btrim(v_act_payload ->> 'title'),
        btrim(v_act_payload ->> 'short_title'),
        nullif(btrim(coalesce(v_act_payload ->> 'official_abbreviation', '')), ''),
        nullif(btrim(coalesce(v_act_payload ->> 'gliederungsnummer', '')), ''),
        nullif(btrim(coalesce(v_act_payload ->> 'official_reference', '')), ''),
        nullif(btrim(coalesce(v_act_payload ->> 'source_url', '')), ''),
        btrim(coalesce(v_act_payload ->> 'description', '')),
        coalesce(v_act_payload -> 'external_identifiers', '[]'::jsonb),
        v_actor, v_actor
      ) RETURNING * INTO v_act;
      v_changes := v_changes || jsonb_build_array(jsonb_build_object(
        'kind', 'act_created', 'path', 'act', 'message', 'Rechtsakt wurde angelegt.'
      ));
    ELSIF v_act_action = 'update' THEN
      UPDATE public.legal_acts
      SET title = btrim(v_act_payload ->> 'title'),
          short_title = btrim(v_act_payload ->> 'short_title'),
          official_abbreviation = nullif(btrim(coalesce(v_act_payload ->> 'official_abbreviation', '')), ''),
          gliederungsnummer = nullif(btrim(coalesce(v_act_payload ->> 'gliederungsnummer', '')), ''),
          official_reference = nullif(btrim(coalesce(v_act_payload ->> 'official_reference', '')), ''),
          source_url = nullif(btrim(coalesce(v_act_payload ->> 'source_url', '')), ''),
          description = btrim(coalesce(v_act_payload ->> 'description', '')),
          external_identifiers = coalesce(v_act_payload -> 'external_identifiers', '[]'::jsonb),
          updated_by = v_actor,
          revision = revision + 1
      WHERE id = v_act.id
      RETURNING * INTO v_act;
      v_changes := v_changes || jsonb_build_array(jsonb_build_object(
        'kind', 'act_updated', 'path', 'act', 'message', 'Beschreibende Metadaten des Rechtsakts wurden aktualisiert.'
      ));
    END IF;

    IF v_version_action = 'create' THEN
      INSERT INTO public.legal_act_versions (
        act_id, version_kind, version_label, status, completeness,
        valid_from, valid_to, promulgated_on, official_reference,
        source_key, source_url, source_document_id, source_retrieved_at,
        verification_status, verified_at, verified_by, content_hash,
        provenance, is_published, imported_at, imported_by, notes,
        change_kind, correction_reason, import_run_id
      ) VALUES (
        v_act.id, v_version_kind, v_version_label,
        v_version_payload ->> 'status', v_version_payload ->> 'completeness',
        v_valid_from,
        public.legal_import_date(v_version_payload -> 'valid_to', 'version.valid_to', false),
        public.legal_import_date(v_version_payload -> 'promulgated_on', 'version.promulgated_on', false),
        nullif(btrim(coalesce(v_version_payload ->> 'official_reference', '')), ''),
        v_version_source_key,
        nullif(btrim(coalesce(v_version_payload ->> 'source_url', '')), ''),
        nullif(btrim(coalesce(v_version_payload ->> 'source_document_id', '')), ''),
        public.legal_import_timestamp(v_version_payload -> 'source_retrieved_at', 'version.source_retrieved_at'),
        v_version_payload ->> 'verification_status',
        CASE WHEN v_version_payload ->> 'verification_status' = 'verified' THEN now() ELSE NULL END,
        CASE WHEN v_version_payload ->> 'verification_status' = 'verified' THEN v_actor ELSE NULL END,
        v_version_hash,
        coalesce(v_version_payload -> 'provenance', '{}'::jsonb),
        false, now(), v_actor,
        nullif(btrim(coalesce(v_version_payload ->> 'notes', '')), ''),
        v_change_kind, v_correction_reason, v_run_id
      ) RETURNING * INTO v_version;
      v_changes := v_changes || jsonb_build_array(jsonb_build_object(
        'kind', 'version_created', 'path', 'version', 'message', 'Unveröffentlichte Fassung wurde angelegt.'
      ));
      PERFORM public.legal_import_insert_provisions(
        v_act.id, v_version.id, v_provisions, NULL, v_version_payload, v_run_id, 1
      );
      v_changes := v_changes || jsonb_build_array(jsonb_build_object(
        'kind', 'provisions_created', 'path', 'provisions', 'message', format('%s Normen wurden angelegt.', v_provision_count)
      ));
    ELSIF v_version_action = 'correct' THEN
      UPDATE public.legal_act_versions
      SET version_label = v_version_label,
          status = v_version_payload ->> 'status',
          completeness = v_version_payload ->> 'completeness',
          valid_to = public.legal_import_date(v_version_payload -> 'valid_to', 'version.valid_to', false),
          promulgated_on = public.legal_import_date(v_version_payload -> 'promulgated_on', 'version.promulgated_on', false),
          official_reference = nullif(btrim(coalesce(v_version_payload ->> 'official_reference', '')), ''),
          source_url = nullif(btrim(coalesce(v_version_payload ->> 'source_url', '')), ''),
          source_document_id = nullif(btrim(coalesce(v_version_payload ->> 'source_document_id', '')), ''),
          source_retrieved_at = public.legal_import_timestamp(v_version_payload -> 'source_retrieved_at', 'version.source_retrieved_at'),
          verification_status = v_version_payload ->> 'verification_status',
          verified_at = CASE WHEN v_version_payload ->> 'verification_status' = 'verified' THEN now() ELSE NULL END,
          verified_by = CASE WHEN v_version_payload ->> 'verification_status' = 'verified' THEN v_actor ELSE NULL END,
          content_hash = v_version_hash,
          provenance = coalesce(v_version_payload -> 'provenance', '{}'::jsonb),
          notes = nullif(btrim(coalesce(v_version_payload ->> 'notes', '')), ''),
          change_kind = 'technical_correction',
          correction_reason = v_correction_reason,
          import_run_id = v_run_id,
          imported_at = now(),
          imported_by = v_actor,
          revision = revision + 1
      WHERE id = v_version.id
      RETURNING * INTO v_version;

      DELETE FROM public.legal_provision_versions WHERE act_version_id = v_version.id;
      PERFORM public.legal_import_insert_provisions(
        v_act.id, v_version.id, v_provisions, NULL, v_version_payload, v_run_id, 1
      );
      v_changes := v_changes || jsonb_build_array(jsonb_build_object(
        'kind', 'version_corrected', 'path', 'version', 'message', 'Unveröffentlichte Importfassung wurde technisch korrigiert.'
      ));
    ELSE
      v_changes := v_changes || jsonb_build_array(jsonb_build_object(
        'kind', 'unchanged', 'path', 'version', 'message', 'Der vorhandene Datenstand stimmt überein.'
      ));
    END IF;

    UPDATE public.legal_import_runs
    SET status = CASE
          WHEN v_version_action = 'unchanged' AND v_act_action <> 'update' THEN 'unchanged'
          ELSE 'applied'
        END,
        act_id = v_act.id,
        act_version_id = v_version.id,
        summary = v_counts,
        preview = v_preview || jsonb_build_object('changes', v_changes),
        applied_at = now()
    WHERE id = v_run_id;

    FOR v_finding IN SELECT value FROM jsonb_array_elements(v_changes) LOOP
      INSERT INTO public.legal_import_findings (run_id, severity, code, path, message, details)
      VALUES (
        v_run_id, 'info', v_finding ->> 'kind', v_finding ->> 'path',
        v_finding ->> 'message', v_finding
      );
    END LOOP;

    v_result := v_preview || jsonb_build_object(
      'status', CASE WHEN v_version_action = 'unchanged' THEN 'unchanged' ELSE v_version_action END,
      'applied', v_version_action <> 'unchanged' OR v_act_action = 'update',
      'idempotent', false,
      'run_id', v_run_id,
      'act', jsonb_build_object(
        'action', v_act_action, 'id', v_act.id, 'canonical_key', v_act_key, 'existing', v_act_exists
      ),
      'version', jsonb_build_object(
        'action', v_version_action, 'id', v_version.id, 'version_label', v_version_label,
        'content_hash', v_version_hash, 'existing_content_hash', v_version.content_hash,
        'existing_published', v_version.is_published
      ),
      'changes', v_changes
    );
    RETURN v_result;
  EXCEPTION WHEN OTHERS THEN
    v_error := SQLERRM;
    INSERT INTO public.legal_import_runs (
      schema_version, source_key, source_url, payload_hash, idempotency_key,
      mode, change_kind, status, act_canonical_key, version_label,
      summary, preview, error_message, created_by
    ) VALUES (
      p_payload ->> 'schema_version', v_source_key, v_source_url, v_payload_hash,
      v_idempotency_key, 'apply', v_change_kind, 'failed', v_act_key,
      v_version_label, v_counts, v_preview, left(v_error, 4000), v_actor
    ) RETURNING id INTO v_run_id;
    INSERT INTO public.legal_import_findings (run_id, severity, code, path, message, details)
    VALUES (
      v_run_id, 'error', 'import_failed', NULL, left(v_error, 4000),
      jsonb_build_object('sqlstate', SQLSTATE)
    );
    RETURN v_preview || jsonb_build_object(
      'status', 'failed',
      'applied', false,
      'idempotent', false,
      'run_id', v_run_id,
      'error', left(v_error, 4000)
    );
  END;
END $$;

ALTER FUNCTION public.legal_corpus_import(jsonb, text, boolean, text, text, text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_corpus_import_read(p_run uuid)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_run jsonb;
  v_findings jsonb;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen Importprotokolle lesen.'
      USING ERRCODE = '42501';
  END IF;
  SELECT to_jsonb(r) INTO v_run FROM public.legal_import_runs r WHERE r.id = p_run;
  IF v_run IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.created_at, f.id), '[]'::jsonb)
  INTO v_findings
  FROM public.legal_import_findings f
  WHERE f.run_id = p_run;
  RETURN v_run || jsonb_build_object('findings', v_findings);
END $$;

ALTER FUNCTION public.legal_corpus_import_read(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.legal_import_nodes(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_import_count_provisions(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_import_text(jsonb, text, integer, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_import_nullable_text(jsonb, text, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_import_date(jsonb, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_import_timestamp(jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_import_validate_identifiers(jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_import_validate_document(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_import_insert_provisions(uuid, uuid, jsonb, uuid, jsonb, uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_import_test_payload(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_import(jsonb, text, boolean, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_import_read(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.legal_corpus_import(jsonb, text, boolean, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_import_read(uuid) TO authenticated, service_role;

COMMENT ON TABLE public.legal_import_runs IS
  'Append-only-Protokoll erfolgreicher, unveränderter, konfliktbehafteter und fehlgeschlagener Importläufe.';
COMMENT ON TABLE public.legal_import_findings IS
  'Einzelne Änderungs-, Warn- und Konflikthinweise eines Importlaufs.';
COMMENT ON COLUMN public.legal_acts.external_identifiers IS
  'Liste externer Identifikatoren mit scheme, value und optionaler url; keine amtliche Identität.';
COMMENT ON COLUMN public.legal_act_versions.change_kind IS
  'legal_change für neue Rechtsfassungen, technical_correction für korrigierte unveröffentlichte Importe.';
COMMENT ON COLUMN public.legal_act_versions.correction_reason IS
  'Begründung einer technischen Korrektur; nur bei change_kind technical_correction.';
COMMENT ON COLUMN public.legal_provision_versions.paragraphs IS
  'Strukturierte Absätze des Gesetzeswortlauts; ergänzt text_content, ohne ihn zu ersetzen.';
COMMENT ON FUNCTION public.legal_corpus_import(jsonb, text, boolean, text, text, text) IS
  'Validiert, vergleicht, zeigt eine Vorschau und übernimmt ein synthetisches oder freigegebenes JSON-Dokument transaktional und idempotent.';
COMMENT ON FUNCTION public.legal_corpus_import_read(uuid) IS
  'Liest einen Importlauf samt Findungen; nur Superadmin/Service-Role.';
