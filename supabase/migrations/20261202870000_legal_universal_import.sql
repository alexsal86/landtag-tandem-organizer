-- Universelle Importarchitektur: Quellenregister, Abrufzustand und
-- rückwärtskompatible Erweiterungen des zentralen Rechtsbestands.
--
-- Die transaktionale Import-RPC legal_corpus_import bleibt die einzige
-- Zielschnittstelle. Diese Migration ergänzt:
--   * Rechtsaktart und Sprache am Rechtsakt (nullable, bestehende Zeilen bleiben gültig),
--   * die Zuständigkeitsebene `international`,
--   * die Fassungsart `amendment` (Änderungsgesetz, nie vollständig konsolidiert),
--   * ein globales Quellenregister und den Abrufzustand für spätere Prüfungen,
--   * eine berechtigungsgeprüfte Klassifikations-RPC.
--
-- Es werden keine automatischen Import- oder Veröffentlichungsjobs angelegt.

ALTER TABLE public.legal_acts
  ADD COLUMN IF NOT EXISTS act_type text,
  ADD COLUMN IF NOT EXISTS language text;

ALTER TABLE public.legal_acts
  DROP CONSTRAINT IF EXISTS legal_acts_act_type_check;
ALTER TABLE public.legal_acts
  ADD CONSTRAINT legal_acts_act_type_check
  CHECK (act_type IS NULL OR act_type IN (
    'gesetz', 'rechtsverordnung', 'satzung', 'verwaltungsvorschrift',
    'verordnung_eu', 'richtlinie_eu', 'staatsvertrag', 'verwaltungsabkommen', 'sonstiges'
  ));

ALTER TABLE public.legal_acts
  DROP CONSTRAINT IF EXISTS legal_acts_language_check;
ALTER TABLE public.legal_acts
  ADD CONSTRAINT legal_acts_language_check
  CHECK (language IS NULL OR (language = btrim(language) AND language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'));

ALTER TABLE public.legal_acts
  DROP CONSTRAINT IF EXISTS legal_acts_jurisdiction_check;
ALTER TABLE public.legal_acts
  ADD CONSTRAINT legal_acts_jurisdiction_check
  CHECK (jurisdiction IN ('bund', 'land', 'kommune', 'eu', 'international', 'sonstige'));

ALTER TABLE public.legal_act_versions
  DROP CONSTRAINT IF EXISTS legal_act_versions_kind_check;
ALTER TABLE public.legal_act_versions
  ADD CONSTRAINT legal_act_versions_kind_check
  CHECK (version_kind IN ('official_promulgation', 'consolidated', 'parliamentary_draft', 'amendment'));

-- Ein Änderungsgesetz enthält Änderungsbefehle, keinen vollständigen
-- konsolidierten Wortlaut. Es darf deshalb nie als vollständig gelten.
ALTER TABLE public.legal_act_versions
  DROP CONSTRAINT IF EXISTS legal_act_versions_amendment_completeness_check;
ALTER TABLE public.legal_act_versions
  ADD CONSTRAINT legal_act_versions_amendment_completeness_check
  CHECK (version_kind <> 'amendment' OR completeness <> 'complete');

-- Globales Quellenregister. Die ausführbare Adapterlogik liegt im
-- Quellcode; diese Tabelle dokumentiert Nutzungsgrundlage und Grenzen und
-- verhindert, dass eine nur konfigurierte Quelle als unterstützt gilt.
CREATE TABLE IF NOT EXISTS public.legal_sources (
    source_key text PRIMARY KEY,
    label text NOT NULL,
    publisher text NOT NULL,
    status text NOT NULL,
    usage_class text NOT NULL,
    usage_basis text NOT NULL,
    terms_url text,
    attribution text NOT NULL,
    formats text[] NOT NULL DEFAULT '{}',
    history_scope text NOT NULL DEFAULT 'unknown',
    identifier_schemes text[] NOT NULL DEFAULT '{}',
    adapter_key text,
    adapter_version text,
    reason text,
    last_reviewed_at date,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT legal_sources_key_check
      CHECK (source_key ~ '^[a-z0-9][a-z0-9._/-]{1,99}$'),
    CONSTRAINT legal_sources_status_check
      CHECK (status IN ('active', 'manual_only', 'prepared', 'blocked')),
    CONSTRAINT legal_sources_usage_check
      CHECK (usage_class IN ('allowed', 'permission_required', 'manual_only', 'blocked')),
    CONSTRAINT legal_sources_label_check
      CHECK (length(label) BETWEEN 1 AND 200 AND label !~ '[[:cntrl:]]'),
    CONSTRAINT legal_sources_reason_check
      CHECK (reason IS NULL OR length(reason) <= 2000)
);

ALTER TABLE public.legal_sources OWNER TO postgres;

-- Abrufzustand je Quelldokument für spätere regelmäßige Prüfungen.
-- In diesem Auftrag werden keine Jobs angelegt; die Tabelle ist die
-- vorbereitete, nachvollziehbare Ablage für ETag, Last-Modified und Hash.
CREATE TABLE IF NOT EXISTS public.legal_source_documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_key text NOT NULL REFERENCES public.legal_sources(source_key) ON DELETE RESTRICT,
    source_document_id text NOT NULL,
    source_url text,
    final_url text,
    media_type text,
    adapter_key text,
    adapter_version text,
    content_hash text,
    etag text,
    last_modified text,
    last_fetched_at timestamp with time zone,
    last_changed_at timestamp with time zone,
    last_success_at timestamp with time zone,
    fetch_status text NOT NULL DEFAULT 'unknown',
    act_canonical_key text,
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT legal_source_documents_identity_key UNIQUE (source_key, source_document_id),
    CONSTRAINT legal_source_documents_status_check
      CHECK (fetch_status IN ('unknown', 'ok', 'unchanged', 'changed', 'failed', 'blocked')),
    CONSTRAINT legal_source_documents_hash_check
      CHECK (content_hash IS NULL OR content_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT legal_source_documents_details_check CHECK (jsonb_typeof(details) = 'object'),
    CONSTRAINT legal_source_documents_document_check
      CHECK (source_document_id = btrim(source_document_id) AND length(source_document_id) BETWEEN 1 AND 300),
    CONSTRAINT legal_source_documents_url_check
      CHECK (source_url IS NULL OR (length(source_url) <= 2048 AND source_url ~* '^https?://[^[:space:][:cntrl:]]+$'))
);

ALTER TABLE public.legal_source_documents OWNER TO postgres;

CREATE INDEX IF NOT EXISTS legal_source_documents_source_idx
  ON public.legal_source_documents (source_key, last_fetched_at DESC);

ALTER TABLE public.legal_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_source_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY legal_sources_read ON public.legal_sources
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
CREATE POLICY legal_source_documents_read ON public.legal_source_documents
  FOR SELECT TO authenticated USING (public.legal_corpus_can_write());

REVOKE ALL ON TABLE public.legal_sources FROM anon, authenticated;
REVOKE ALL ON TABLE public.legal_source_documents FROM anon, authenticated;
GRANT SELECT ON TABLE public.legal_sources TO authenticated;
GRANT SELECT ON TABLE public.legal_source_documents TO authenticated;
GRANT ALL ON TABLE public.legal_sources TO service_role;
GRANT ALL ON TABLE public.legal_source_documents TO service_role;

DROP TRIGGER IF EXISTS trg_legal_sources_updated_at ON public.legal_sources;
CREATE TRIGGER trg_legal_sources_updated_at
  BEFORE UPDATE ON public.legal_sources
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_legal_source_documents_updated_at ON public.legal_source_documents;
CREATE TRIGGER trg_legal_source_documents_updated_at
  BEFORE UPDATE ON public.legal_source_documents
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Das Register ist eine Dokumentation des tatsächlichen Adapterstands, keine
-- Freigabe. `prepared` und `blocked` rufen nichts ab.
INSERT INTO public.legal_sources
  (source_key, label, publisher, status, usage_class, usage_basis, terms_url, attribution, formats, history_scope, identifier_schemes, adapter_key, adapter_version, reason, last_reviewed_at)
VALUES
  ('gii', 'Gesetze im Internet', 'Bundesministerium der Justiz und Bundesamt für Justiz', 'active', 'allowed', 'gii-free-reuse', 'https://www.gesetze-im-internet.de/hinweise.html', 'Quelle: Gesetze im Internet; konsolidierte, nicht amtliche Fassung. Maßgeblich ist das Bundesgesetzblatt.', ARRAY['xml','html','pdf'], 'current', ARRAY['jurabk','doknr','gii-url'], 'gii:v1', '1.0.0', 'Nur Bundesrecht; aktueller konsolidierter Stand, keine amtliche Historie.', DATE '2026-12-03'),
  ('bw-landesrecht', 'Landesrecht Baden-Württemberg', 'Land Baden-Württemberg (juris GmbH)', 'blocked', 'permission_required', 'permission-required', 'https://www.landesrecht-bw.de/', 'Landesrecht BW; konsolidierte Fassung, nicht amtlich.', ARRAY['html','pdf'], 'since-2010', ARRAY['jlr','jportal-perma'], NULL, NULL, 'robots.txt erlaubt nur namentlich genannte Suchmaschinen; Nutzungsbedingungen verlangen eine ausdrückliche Genehmigung. Kein automatisierter Abruf.', DATE '2026-12-03'),
  ('bw-gesetzblatt', 'Digitales Gesetzblatt Baden-Württemberg', 'Staatsministerium Baden-Württemberg', 'manual_only', 'manual_only', 'manual-official-pdf', 'https://www.baden-wuerttemberg.de/de/service/gesetze-und-verordnungen/gesetzblatt', 'Amtliche Verkündung im Gesetzblatt für Baden-Württemberg.', ARRAY['pdf','html'], 'gazette-since-2024', ARRAY['gbl-nummer','sha256'], NULL, NULL, 'Nur einzelne, manuell bereitgestellte amtliche PDFs; kein Crawler.', DATE '2026-12-03'),
  ('recht-bund', 'recht.bund.de', 'Bundesministerium der Justiz', 'prepared', 'manual_only', 'prepared-no-documented-api', 'https://www.recht.bund.de/', 'Verkündungsplattform des Bundes.', ARRAY['html','pdf'], 'current', ARRAY['bgbl-fundstelle'], NULL, NULL, 'Keine dokumentierte, für die automatische Übernahme freigegebene Schnittstelle.', DATE '2026-12-03'),
  ('eur-lex', 'EUR-Lex', 'Europäische Union', 'prepared', 'manual_only', 'prepared-cellar-review', 'https://eur-lex.europa.eu/', 'EUR-Lex; amtlich ist die Veröffentlichung im Amtsblatt der Europäischen Union.', ARRAY['html','xml','pdf'], 'unknown', ARRAY['eli','celex'], NULL, NULL, 'Automatisierter Zugang (Cellar/SPARQL) erfordert eigene Prüfung; derzeit nur manueller Dateiimport.', DATE '2026-12-03'),
  ('kommunal', 'Kommunale Rechtsdatenbanken', 'Gemeinden und Städte (uneinheitlich)', 'manual_only', 'manual_only', 'manual-municipal', NULL, 'Kommunale Satzung; Herausgeber und Fundstelle sind zu prüfen.', ARRAY['html','pdf'], 'unknown', ARRAY['satzungsnummer','url'], NULL, NULL, 'Technisch und rechtlich uneinheitlich; kein pauschaler automatisierter Adapter.', DATE '2026-12-03'),
  ('web/generic', 'Allgemeine Webseite', 'Unbekannter Herausgeber', 'active', 'allowed', 'public-web-explicit-request', NULL, 'Öffentliche Webseite; Herausgeber und Fundstelle sind zu prüfen.', ARRAY['html','xml','pdf','text','json'], 'unknown', ARRAY['url','sha256'], 'web/generic:v1', '1.0.0', 'Nur auf ausdrückliche Anfrage; robots.txt und Zugriffsschranken werden respektiert.', DATE '2026-12-03'),
  ('manual/upload', 'Manuell bereitgestellte Datei oder Text', 'Eigene Bereitstellung', 'active', 'allowed', 'manual-upload', NULL, 'Manuell bereitgestelltes Dokument.', ARRAY['xml','html','pdf','text','markdown','json','docx','zip'], 'unknown', ARRAY['sha256','source-doc'], 'manual/upload:v1', '1.0.0', NULL, DATE '2026-12-03')
ON CONFLICT (source_key) DO NOTHING;

-- Klassifikation (Rechtsaktart, Sprache) ist ein separater, geprüfter
-- Schreibvorgang. Sie ändert weder Identität noch Wortlaut und ist für
-- bestehende Akten rückwärtskompatibel.
CREATE OR REPLACE FUNCTION public.legal_act_classify(
  p_act_canonical_key text,
  p_act_type text,
  p_language text DEFAULT NULL
)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand klassifizieren.'
      USING ERRCODE = '42501';
  END IF;
  IF p_act_type IS NOT NULL AND p_act_type NOT IN (
    'gesetz', 'rechtsverordnung', 'satzung', 'verwaltungsvorschrift',
    'verordnung_eu', 'richtlinie_eu', 'staatsvertrag', 'verwaltungsabkommen', 'sonstiges'
  ) THEN
    RAISE EXCEPTION 'Unbekannte Rechtsaktart.' USING ERRCODE = '22023';
  END IF;
  IF p_language IS NOT NULL AND (p_language <> btrim(p_language) OR p_language !~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$') THEN
    RAISE EXCEPTION 'Ungültige Sprachangabe.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.legal_acts
  SET act_type = coalesce(p_act_type, act_type),
      language = coalesce(p_language, language),
      updated_by = auth.uid(),
      revision = revision + 1
  WHERE canonical_key = p_act_canonical_key
  RETURNING * INTO v_act;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Der Rechtsakt wurde nicht gefunden.' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'canonical_key', v_act.canonical_key,
    'act_type', v_act.act_type,
    'language', v_act.language,
    'revision', v_act.revision
  );
END $$;

ALTER FUNCTION public.legal_act_classify(text, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_act_classify(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_act_classify(text, text, text) TO authenticated, service_role;

-- Abrufzustand wird ausschließlich vom Importdienst geschrieben. Es gibt
-- bewusst keinen automatischen Scheduler in diesem Auftrag.
CREATE OR REPLACE FUNCTION public.legal_source_document_record(
  p_source_key text,
  p_source_document_id text,
  p_source_url text,
  p_final_url text,
  p_content_hash text,
  p_etag text,
  p_last_modified text,
  p_fetch_status text,
  p_media_type text DEFAULT NULL,
  p_adapter_key text DEFAULT NULL,
  p_adapter_version text DEFAULT NULL,
  p_act_canonical_key text DEFAULT NULL,
  p_fetched_at timestamp with time zone DEFAULT now()
)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_row public.legal_source_documents;
  v_changed boolean;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den Abrufzustand schreiben.'
      USING ERRCODE = '42501';
  END IF;
  IF p_content_hash IS NOT NULL AND p_content_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Die Inhaltsprüfsumme muss ein SHA-256-Hexwert sein.' USING ERRCODE = '22023';
  END IF;
  IF p_fetch_status NOT IN ('unknown', 'ok', 'unchanged', 'changed', 'failed', 'blocked') THEN
    RAISE EXCEPTION 'Unbekannter Abrufstatus.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row
  FROM public.legal_source_documents
  WHERE source_key = p_source_key AND source_document_id = p_source_document_id
  FOR UPDATE;

  v_changed := NOT FOUND OR v_row.content_hash IS DISTINCT FROM p_content_hash;

  INSERT INTO public.legal_source_documents (
    source_key, source_document_id, source_url, final_url, media_type,
    adapter_key, adapter_version, content_hash, etag, last_modified,
    last_fetched_at, last_changed_at, last_success_at, fetch_status, act_canonical_key
  ) VALUES (
    p_source_key, p_source_document_id, p_source_url, p_final_url, p_media_type,
    p_adapter_key, p_adapter_version, p_content_hash, p_etag, p_last_modified,
    coalesce(p_fetched_at, now()),
    CASE WHEN v_changed THEN coalesce(p_fetched_at, now()) ELSE NULL END,
    CASE WHEN p_fetch_status IN ('ok', 'unchanged', 'changed') THEN coalesce(p_fetched_at, now()) ELSE NULL END,
    p_fetch_status, p_act_canonical_key
  )
  ON CONFLICT (source_key, source_document_id) DO UPDATE
  SET source_url = excluded.source_url,
      final_url = excluded.final_url,
      media_type = excluded.media_type,
      adapter_key = excluded.adapter_key,
      adapter_version = excluded.adapter_version,
      content_hash = excluded.content_hash,
      etag = excluded.etag,
      last_modified = excluded.last_modified,
      last_fetched_at = excluded.last_fetched_at,
      last_changed_at = CASE WHEN v_changed THEN excluded.last_fetched_at ELSE public.legal_source_documents.last_changed_at END,
      last_success_at = CASE WHEN p_fetch_status IN ('ok', 'unchanged', 'changed') THEN excluded.last_fetched_at ELSE public.legal_source_documents.last_success_at END,
      fetch_status = excluded.fetch_status,
      act_canonical_key = coalesce(excluded.act_canonical_key, public.legal_source_documents.act_canonical_key)
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'source_key', v_row.source_key,
    'source_document_id', v_row.source_document_id,
    'fetch_status', v_row.fetch_status,
    'changed', v_changed,
    'content_hash', v_row.content_hash
  );
END $$;

ALTER FUNCTION public.legal_source_document_record(text, text, text, text, text, text, text, text, text, text, text, text, timestamp with time zone) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_source_document_record(text, text, text, text, text, text, text, text, text, text, text, text, timestamp with time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_source_document_record(text, text, text, text, text, text, text, text, text, text, text, text, timestamp with time zone) TO authenticated, service_role;

-- Der serverseitige Validator akzeptiert dieselben Werte wie der Vertrag:
-- `international` als Zuständigkeit und `amendment` als Fassungsart.
-- Änderungsgesetze dürfen nicht als vollständig gelten.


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
  IF (v_act ->> 'jurisdiction') NOT IN ('bund', 'land', 'kommune', 'eu', 'international', 'sonstige') THEN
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
  IF v_version_kind NOT IN ('official_promulgation', 'consolidated', 'parliamentary_draft', 'amendment') THEN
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

  IF v_version_kind = 'amendment' AND v_completeness = 'complete' THEN
    RAISE EXCEPTION 'Ein Änderungsgesetz ist keine vollständige konsolidierte Fassung; die Konsolidierung bleibt ausstehend.'
      USING ERRCODE = '22023';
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
