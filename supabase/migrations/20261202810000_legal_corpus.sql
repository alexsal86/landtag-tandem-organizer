-- Zentraler, mandantenunabhängiger Bestand öffentlicher Rechtsvorschriften.
--
-- Vier Ebenen:
--   legal_acts                dauerhafte Identität eines Gesetzes/Regelwerks
--   legal_act_versions        historische, gegenwärtige und zukünftige Fassungen
--   legal_provisions          dauerhafte Identität einer Norm, unabhängig vom Wortlaut
--   legal_provision_versions  Wortlaut, Label und Stellung einer Norm je Fassung
--
-- Gültigkeitsintervalle sind halboffen: [valid_from, valid_to). valid_to NULL
-- bedeutet offen nach oben. Verkündungsdatum, Inkrafttreten, Außerkrafttreten
-- und Importdatum bleiben getrennte Felder.
--
-- Der Bestand ist global und für angemeldete Nutzer lesbar. Schreiben ist nur
-- über SECURITY-DEFINER-RPCs für Superadmins/Service-Role möglich. Es gibt
-- keine tenant_id und keine direkten Schreibrechte für authenticated.
CREATE TABLE IF NOT EXISTS public.legal_acts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    jurisdiction text NOT NULL,
    canonical_key text NOT NULL,
    title text NOT NULL,
    short_title text NOT NULL,
    official_abbreviation text,
    gliederungsnummer text,
    official_reference text,
    source_url text,
    description text NOT NULL DEFAULT '',
    created_by uuid,
    updated_by uuid,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    revision integer NOT NULL DEFAULT 1,
    CONSTRAINT legal_acts_jurisdiction_check
      CHECK (jurisdiction IN ('bund', 'land', 'kommune', 'eu', 'sonstige')),
    CONSTRAINT legal_acts_canonical_key_check
      CHECK (canonical_key = btrim(canonical_key)
        AND canonical_key ~ '^[a-z0-9][a-z0-9._/-]{2,200}$'),
    CONSTRAINT legal_acts_title_check
      CHECK (title = btrim(title) AND length(title) BETWEEN 1 AND 500
        AND title !~ '[[:cntrl:]]'),
    CONSTRAINT legal_acts_short_title_check
      CHECK (short_title = btrim(short_title) AND length(short_title) BETWEEN 1 AND 160
        AND short_title !~ '[[:cntrl:]]'),
    CONSTRAINT legal_acts_abbreviation_check
      CHECK (official_abbreviation IS NULL OR (
        official_abbreviation = btrim(official_abbreviation)
        AND length(official_abbreviation) BETWEEN 1 AND 120
        AND official_abbreviation !~ '[[:cntrl:]]'
      )),
    CONSTRAINT legal_acts_gliederungsnummer_check
      CHECK (gliederungsnummer IS NULL OR (
        gliederungsnummer = btrim(gliederungsnummer)
        AND length(gliederungsnummer) BETWEEN 1 AND 80
        AND gliederungsnummer !~ '[[:cntrl:]]'
      )),
    CONSTRAINT legal_acts_official_reference_check
      CHECK (official_reference IS NULL OR (
        official_reference = btrim(official_reference)
        AND length(official_reference) BETWEEN 1 AND 300
        AND official_reference !~ '[[:cntrl:]]'
      )),
    CONSTRAINT legal_acts_source_url_check
      CHECK (source_url IS NULL OR (
        length(source_url) <= 2048
        AND source_url ~* '^https?://[^[:space:][:cntrl:]]+$'
      )),
    CONSTRAINT legal_acts_description_check
      CHECK (description = btrim(description) AND length(description) <= 4000),
    CONSTRAINT legal_acts_revision_check CHECK (revision >= 1),
    CONSTRAINT legal_acts_canonical_key_key UNIQUE (canonical_key)
);

ALTER TABLE public.legal_acts OWNER TO postgres;

CREATE INDEX IF NOT EXISTS legal_acts_jurisdiction_idx
  ON public.legal_acts (jurisdiction, canonical_key);

CREATE TABLE IF NOT EXISTS public.legal_act_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    act_id uuid NOT NULL,
    version_kind text NOT NULL,
    version_label text NOT NULL,
    status text NOT NULL DEFAULT 'in_force',
    completeness text NOT NULL DEFAULT 'unknown',
    valid_from date NOT NULL,
    valid_to date,
    validity daterange GENERATED ALWAYS AS (daterange(valid_from, valid_to, '[)')) STORED,
    promulgated_on date,
    official_reference text,
    source_key text NOT NULL,
    source_url text,
    source_document_id text,
    source_retrieved_at timestamp with time zone,
    verification_status text NOT NULL DEFAULT 'unverified',
    verified_at timestamp with time zone,
    verified_by uuid,
    content_hash text NOT NULL,
    provenance jsonb NOT NULL DEFAULT '{}'::jsonb,
    is_published boolean NOT NULL DEFAULT false,
    published_at timestamp with time zone,
    published_by uuid,
    imported_at timestamp with time zone NOT NULL DEFAULT now(),
    imported_by uuid,
    notes text,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    revision integer NOT NULL DEFAULT 1,
    CONSTRAINT legal_act_versions_kind_check
      CHECK (version_kind IN ('official_promulgation', 'consolidated', 'parliamentary_draft')),
    CONSTRAINT legal_act_versions_status_check
      CHECK (status IN ('draft', 'future', 'in_force', 'repealed', 'unknown')),
    CONSTRAINT legal_act_versions_completeness_check
      CHECK (completeness IN ('complete', 'partial', 'unknown')),
    CONSTRAINT legal_act_versions_draft_status_check
      CHECK (version_kind <> 'parliamentary_draft' OR status = 'draft'),
    CONSTRAINT legal_act_versions_official_check
      CHECK (version_kind <> 'official_promulgation'
        OR (official_reference IS NOT NULL AND promulgated_on IS NOT NULL)),
    CONSTRAINT legal_act_versions_version_label_check
      CHECK (version_label = btrim(version_label)
        AND length(version_label) BETWEEN 1 AND 200
        AND version_label !~ '[[:cntrl:]]'),
    CONSTRAINT legal_act_versions_official_reference_check
      CHECK (official_reference IS NULL OR (
        official_reference = btrim(official_reference)
        AND length(official_reference) BETWEEN 1 AND 300
        AND official_reference !~ '[[:cntrl:]]'
      )),
    CONSTRAINT legal_act_versions_source_key_check
      CHECK (source_key = btrim(source_key)
        AND source_key ~ '^[a-z0-9][a-z0-9._/-]{1,99}$'),
    CONSTRAINT legal_act_versions_source_url_check
      CHECK (source_url IS NULL OR (
        length(source_url) <= 2048
        AND source_url ~* '^https?://[^[:space:][:cntrl:]]+$'
      )),
    CONSTRAINT legal_act_versions_source_document_check
      CHECK (source_document_id IS NULL OR (
        source_document_id = btrim(source_document_id)
        AND length(source_document_id) BETWEEN 1 AND 300
        AND source_document_id !~ '[[:cntrl:]]'
      )),
    CONSTRAINT legal_act_versions_verification_check
      CHECK (verification_status IN ('unverified', 'verified', 'disputed', 'rejected')),
    CONSTRAINT legal_act_versions_verified_pair_check
      CHECK ((verification_status = 'verified') = (verified_at IS NOT NULL)),
    CONSTRAINT legal_act_versions_hash_check
      CHECK (content_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT legal_act_versions_provenance_check
      CHECK (jsonb_typeof(provenance) = 'object'),
    CONSTRAINT legal_act_versions_publish_pair_check
      CHECK (is_published = (published_at IS NOT NULL)),
    CONSTRAINT legal_act_versions_interval_check
      CHECK (valid_to IS NULL OR valid_to > valid_from),
    CONSTRAINT legal_act_versions_repealed_interval_check
      CHECK (status <> 'repealed' OR valid_to IS NOT NULL),
    CONSTRAINT legal_act_versions_notes_check
      CHECK (notes IS NULL OR length(notes) <= 4000),
    CONSTRAINT legal_act_versions_revision_check CHECK (revision >= 1),
    CONSTRAINT legal_act_versions_act_fkey
      FOREIGN KEY (act_id) REFERENCES public.legal_acts(id) ON DELETE RESTRICT,
    CONSTRAINT legal_act_versions_act_id_id_key UNIQUE (act_id, id),
    CONSTRAINT legal_act_versions_natural_key
      UNIQUE (act_id, version_kind, valid_from, source_key)
);

ALTER TABLE public.legal_act_versions OWNER TO postgres;

CREATE INDEX IF NOT EXISTS legal_act_versions_act_validity_idx
  ON public.legal_act_versions (act_id, valid_from, valid_to DESC);
CREATE INDEX IF NOT EXISTS legal_act_versions_act_status_idx
  ON public.legal_act_versions (act_id, status, completeness);
CREATE INDEX IF NOT EXISTS legal_act_versions_validity_gist_idx
  ON public.legal_act_versions USING gist (validity);

CREATE TABLE IF NOT EXISTS public.legal_provisions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    act_id uuid NOT NULL,
    canonical_key text NOT NULL,
    provision_type text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT legal_provisions_canonical_key_check
      CHECK (canonical_key = btrim(canonical_key)
        AND canonical_key ~ '^[a-z0-9][a-z0-9._/-]{1,220}$'),
    CONSTRAINT legal_provisions_type_check
      CHECK (provision_type IN (
        'part', 'chapter', 'section', 'subsection', 'title',
        'article', 'paragraph', 'sentence', 'heading', 'annex',
        'preamble', 'other'
      )),
    CONSTRAINT legal_provisions_act_fkey
      FOREIGN KEY (act_id) REFERENCES public.legal_acts(id) ON DELETE RESTRICT,
    CONSTRAINT legal_provisions_act_key_key UNIQUE (act_id, canonical_key),
    CONSTRAINT legal_provisions_act_id_id_key UNIQUE (act_id, id)
);

ALTER TABLE public.legal_provisions OWNER TO postgres;

CREATE INDEX IF NOT EXISTS legal_provisions_act_type_idx
  ON public.legal_provisions (act_id, provision_type);

CREATE TABLE IF NOT EXISTS public.legal_provision_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    act_id uuid NOT NULL,
    act_version_id uuid NOT NULL,
    provision_id uuid NOT NULL,
    parent_provision_id uuid,
    label text NOT NULL,
    heading text,
    text_content text NOT NULL DEFAULT '',
    text_format text NOT NULL DEFAULT 'plain',
    sort_order integer NOT NULL DEFAULT 0,
    status text NOT NULL DEFAULT 'in_force',
    change_type text NOT NULL DEFAULT 'original',
    completeness text NOT NULL DEFAULT 'unknown',
    valid_from date NOT NULL,
    valid_to date,
    validity daterange GENERATED ALWAYS AS (daterange(valid_from, valid_to, '[)')) STORED,
    source_key text NOT NULL,
    source_url text,
    source_document_id text,
    source_retrieved_at timestamp with time zone,
    verification_status text NOT NULL DEFAULT 'unverified',
    verified_at timestamp with time zone,
    verified_by uuid,
    content_hash text NOT NULL,
    provenance jsonb NOT NULL DEFAULT '{}'::jsonb,
    imported_at timestamp with time zone NOT NULL DEFAULT now(),
    imported_by uuid,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    revision integer NOT NULL DEFAULT 1,
    CONSTRAINT legal_provision_versions_label_check
      CHECK (label = btrim(label) AND length(label) BETWEEN 1 AND 200
        AND label !~ '[[:cntrl:]]'),
    CONSTRAINT legal_provision_versions_heading_check
      CHECK (heading IS NULL OR (
        heading = btrim(heading) AND length(heading) <= 500
        AND heading !~ '[[:cntrl:]]'
      )),
    CONSTRAINT legal_provision_versions_text_check
      CHECK (length(text_content) <= 2000000),
    CONSTRAINT legal_provision_versions_format_check
      CHECK (text_format IN ('plain', 'markdown', 'html', 'xml')),
    CONSTRAINT legal_provision_versions_sort_check CHECK (sort_order >= 0),
    CONSTRAINT legal_provision_versions_status_check
      CHECK (status IN ('draft', 'future', 'in_force', 'repealed', 'unknown')),
    CONSTRAINT legal_provision_versions_change_check
      CHECK (change_type IN (
        'original', 'text_change', 'renumbered', 'inserted', 'repealed',
        'moved', 'split', 'merged', 'corrected', 'other'
      )),
    CONSTRAINT legal_provision_versions_completeness_check
      CHECK (completeness IN ('complete', 'partial', 'unknown')),
    CONSTRAINT legal_provision_versions_interval_check
      CHECK (valid_to IS NULL OR valid_to > valid_from),
    CONSTRAINT legal_provision_versions_repealed_interval_check
      CHECK (status <> 'repealed' OR valid_to IS NOT NULL),
    CONSTRAINT legal_provision_versions_repealed_change_check
      CHECK (change_type <> 'repealed' OR status = 'repealed'),
    CONSTRAINT legal_provision_versions_parent_check
      CHECK (parent_provision_id IS NULL OR parent_provision_id <> provision_id),
    CONSTRAINT legal_provision_versions_source_key_check
      CHECK (source_key = btrim(source_key)
        AND source_key ~ '^[a-z0-9][a-z0-9._/-]{1,99}$'),
    CONSTRAINT legal_provision_versions_source_url_check
      CHECK (source_url IS NULL OR (
        length(source_url) <= 2048
        AND source_url ~* '^https?://[^[:space:][:cntrl:]]+$'
      )),
    CONSTRAINT legal_provision_versions_source_document_check
      CHECK (source_document_id IS NULL OR (
        source_document_id = btrim(source_document_id)
        AND length(source_document_id) BETWEEN 1 AND 300
        AND source_document_id !~ '[[:cntrl:]]'
      )),
    CONSTRAINT legal_provision_versions_verification_check
      CHECK (verification_status IN ('unverified', 'verified', 'disputed', 'rejected')),
    CONSTRAINT legal_provision_versions_verified_pair_check
      CHECK ((verification_status = 'verified') = (verified_at IS NOT NULL)),
    CONSTRAINT legal_provision_versions_hash_check
      CHECK (content_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT legal_provision_versions_provenance_check
      CHECK (jsonb_typeof(provenance) = 'object'),
    CONSTRAINT legal_provision_versions_revision_check CHECK (revision >= 1),
    CONSTRAINT legal_provision_versions_act_version_fkey
      FOREIGN KEY (act_id, act_version_id)
      REFERENCES public.legal_act_versions(act_id, id) ON DELETE RESTRICT,
    CONSTRAINT legal_provision_versions_provision_fkey
      FOREIGN KEY (act_id, provision_id)
      REFERENCES public.legal_provisions(act_id, id) ON DELETE RESTRICT,
    CONSTRAINT legal_provision_versions_parent_fkey
      FOREIGN KEY (act_id, parent_provision_id)
      REFERENCES public.legal_provisions(act_id, id) ON DELETE RESTRICT,
    CONSTRAINT legal_provision_versions_one_per_snapshot
      UNIQUE (act_version_id, provision_id)
);

ALTER TABLE public.legal_provision_versions OWNER TO postgres;

CREATE INDEX IF NOT EXISTS legal_provision_versions_tree_idx
  ON public.legal_provision_versions (act_version_id, parent_provision_id, sort_order, label);
CREATE INDEX IF NOT EXISTS legal_provision_versions_provision_idx
  ON public.legal_provision_versions (provision_id, valid_from, valid_to DESC);
CREATE INDEX IF NOT EXISTS legal_provision_versions_validity_gist_idx
  ON public.legal_provision_versions USING gist (validity);

ALTER TABLE public.legal_acts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_act_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_provisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_provision_versions ENABLE ROW LEVEL SECURITY;

-- Der öffentliche Bestand ist für jede angemeldete Person lesbar, unabhängig
-- von einer Büromitgliedschaft. Anonyme Clients haben keinen Zugriff.
CREATE POLICY legal_acts_read ON public.legal_acts
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
CREATE POLICY legal_act_versions_read ON public.legal_act_versions
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
CREATE POLICY legal_provisions_read ON public.legal_provisions
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
CREATE POLICY legal_provision_versions_read ON public.legal_provision_versions
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);

REVOKE ALL ON TABLE public.legal_acts FROM anon, authenticated;
REVOKE ALL ON TABLE public.legal_act_versions FROM anon, authenticated;
REVOKE ALL ON TABLE public.legal_provisions FROM anon, authenticated;
REVOKE ALL ON TABLE public.legal_provision_versions FROM anon, authenticated;

GRANT SELECT ON TABLE public.legal_acts TO authenticated;
GRANT SELECT ON TABLE public.legal_act_versions TO authenticated;
GRANT SELECT ON TABLE public.legal_provisions TO authenticated;
GRANT SELECT ON TABLE public.legal_provision_versions TO authenticated;

GRANT ALL ON TABLE public.legal_acts TO service_role;
GRANT ALL ON TABLE public.legal_act_versions TO service_role;
GRANT ALL ON TABLE public.legal_provisions TO service_role;
GRANT ALL ON TABLE public.legal_provision_versions TO service_role;

-- Schreibberechtigung ist bewusst global und nicht mandantenbezogen.
CREATE OR REPLACE FUNCTION public.legal_corpus_can_write()
RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT coalesce(public.is_superadmin(auth.uid()), false)
      OR coalesce(auth.role(), '') = 'service_role';
$$;

ALTER FUNCTION public.legal_corpus_can_write() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_can_write() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_can_write() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_legal_acts_updated_at ON public.legal_acts;
CREATE TRIGGER trg_legal_acts_updated_at
  BEFORE UPDATE ON public.legal_acts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_legal_act_versions_updated_at ON public.legal_act_versions;
CREATE TRIGGER trg_legal_act_versions_updated_at
  BEFORE UPDATE ON public.legal_act_versions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_legal_provision_versions_updated_at ON public.legal_provision_versions;
CREATE TRIGGER trg_legal_provision_versions_updated_at
  BEFORE UPDATE ON public.legal_provision_versions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Die dauerhafte Identität eines Werks und einer Norm wird nicht nachträglich
-- umgehängt. Titel und beschreibende Metadaten dürfen vor der Veröffentlichung
-- korrigiert werden.
CREATE OR REPLACE FUNCTION public.legal_act_identity_guard()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.canonical_key IS DISTINCT FROM OLD.canonical_key
     OR NEW.jurisdiction IS DISTINCT FROM OLD.jurisdiction THEN
    RAISE EXCEPTION 'Die dauerhafte Identität eines Rechtsakts darf nicht geändert werden.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION public.legal_act_identity_guard() OWNER TO postgres;
DROP TRIGGER IF EXISTS trg_legal_act_identity_guard ON public.legal_acts;
CREATE TRIGGER trg_legal_act_identity_guard
  BEFORE UPDATE ON public.legal_acts
  FOR EACH ROW EXECUTE FUNCTION public.legal_act_identity_guard();

CREATE OR REPLACE FUNCTION public.legal_provision_identity_guard()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.act_id IS DISTINCT FROM OLD.act_id
     OR NEW.canonical_key IS DISTINCT FROM OLD.canonical_key
     OR NEW.provision_type IS DISTINCT FROM OLD.provision_type THEN
    RAISE EXCEPTION 'Die dauerhafte Identität einer Norm darf nicht geändert werden.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION public.legal_provision_identity_guard() OWNER TO postgres;
DROP TRIGGER IF EXISTS trg_legal_provision_identity_guard ON public.legal_provisions;
CREATE TRIGGER trg_legal_provision_identity_guard
  BEFORE UPDATE ON public.legal_provisions
  FOR EACH ROW EXECUTE FUNCTION public.legal_provision_identity_guard();

-- Veröffentlichte Fassungen sind unveränderlich. Die einzige zulässige
-- Zustandsänderung ist der Wechsel von unveröffentlicht zu veröffentlicht;
-- dabei dürfen keine fachlichen Felder gleichzeitig geändert werden.
CREATE OR REPLACE FUNCTION public.legal_act_version_guard()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_published THEN
      RAISE EXCEPTION 'Fassungen werden ausschließlich über legal_act_version_publish veröffentlicht.'
        USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.is_published THEN
      RAISE EXCEPTION 'Veröffentlichte Fassungen dürfen nicht gelöscht werden.'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.is_published THEN
    RAISE EXCEPTION 'Veröffentlichte Fassungen sind unveränderlich.'
      USING ERRCODE = '55000';
  END IF;

  IF NEW.act_id IS DISTINCT FROM OLD.act_id
     OR NEW.version_kind IS DISTINCT FROM OLD.version_kind THEN
    RAISE EXCEPTION 'Die Identität einer Fassung darf nicht geändert werden.'
      USING ERRCODE = '55000';
  END IF;

  IF NEW.is_published AND NOT OLD.is_published THEN
    -- validity ist eine generierte Spalte. PostgreSQL berechnet sie erst nach
    -- den BEFORE-Triggern; sie darf deshalb nicht in den Vergleich einfließen.
    v_old := to_jsonb(OLD)
      - 'is_published' - 'published_at' - 'published_by' - 'updated_at' - 'revision' - 'validity';
    v_new := to_jsonb(NEW)
      - 'is_published' - 'published_at' - 'published_by' - 'updated_at' - 'revision' - 'validity';
    IF v_new IS DISTINCT FROM v_old THEN
      RAISE EXCEPTION 'Beim Veröffentlichen dürfen keine fachlichen Felder geändert werden.'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  RETURN NEW;
END $$;

ALTER FUNCTION public.legal_act_version_guard() OWNER TO postgres;
DROP TRIGGER IF EXISTS trg_legal_act_version_guard ON public.legal_act_versions;
CREATE TRIGGER trg_legal_act_version_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.legal_act_versions
  FOR EACH ROW EXECUTE FUNCTION public.legal_act_version_guard();

-- Untergeordnete Normfassungen teilen den Schutz ihrer Gesamtfassung. Eine
-- veröffentlichte Fassung erhält keine nachträglich eingefügten, geänderten
-- oder gelöschten Normen.
CREATE OR REPLACE FUNCTION public.legal_provision_version_guard()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_published boolean;
  v_cycle boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT is_published INTO v_published
    FROM public.legal_act_versions
    WHERE id = NEW.act_version_id;
    IF coalesce(v_published, false) THEN
      RAISE EXCEPTION 'Eine veröffentlichte Fassung darf keine neuen Normfassungen erhalten.'
        USING ERRCODE = '55000';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    SELECT is_published INTO v_published
    FROM public.legal_act_versions
    WHERE id = OLD.act_version_id;
    IF coalesce(v_published, false) THEN
      RAISE EXCEPTION 'Normfassungen einer veröffentlichten Fassung sind unveränderlich.'
        USING ERRCODE = '55000';
    END IF;
    IF NEW.act_id IS DISTINCT FROM OLD.act_id
       OR NEW.act_version_id IS DISTINCT FROM OLD.act_version_id
       OR NEW.provision_id IS DISTINCT FROM OLD.provision_id THEN
      RAISE EXCEPTION 'Die Identität einer Normfassung darf nicht geändert werden.'
        USING ERRCODE = '55000';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT is_published INTO v_published
    FROM public.legal_act_versions
    WHERE id = OLD.act_version_id;
    IF coalesce(v_published, false) THEN
      RAISE EXCEPTION 'Normfassungen einer veröffentlichten Fassung dürfen nicht gelöscht werden.'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.parent_provision_id IS NOT NULL THEN
    WITH RECURSIVE ancestors AS (
      SELECT pv.provision_id, pv.parent_provision_id
      FROM public.legal_provision_versions pv
      WHERE pv.act_version_id = NEW.act_version_id
        AND pv.provision_id = NEW.parent_provision_id
      UNION ALL
      SELECT pv.provision_id, pv.parent_provision_id
      FROM public.legal_provision_versions pv
      JOIN ancestors a ON pv.provision_id = a.parent_provision_id
      WHERE pv.act_version_id = NEW.act_version_id
    )
    SELECT EXISTS (
      SELECT 1 FROM ancestors WHERE provision_id = NEW.provision_id
    ) INTO v_cycle;
    IF v_cycle THEN
      RAISE EXCEPTION 'Die Normhierarchie darf keinen Zyklus enthalten.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END $$;

ALTER FUNCTION public.legal_provision_version_guard() OWNER TO postgres;
DROP TRIGGER IF EXISTS trg_legal_provision_version_guard ON public.legal_provision_versions;
CREATE TRIGGER trg_legal_provision_version_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.legal_provision_versions
  FOR EACH ROW EXECUTE FUNCTION public.legal_provision_version_guard();

CREATE OR REPLACE FUNCTION public.legal_act_create(
  p_jurisdiction text,
  p_canonical_key text,
  p_title text,
  p_short_title text,
  p_official_abbreviation text DEFAULT NULL,
  p_gliederungsnummer text DEFAULT NULL,
  p_official_reference text DEFAULT NULL,
  p_source_url text DEFAULT NULL,
  p_description text DEFAULT ''
) RETURNS public.legal_acts
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_jurisdiction text := btrim(coalesce(p_jurisdiction, ''));
  v_key text := btrim(coalesce(p_canonical_key, ''));
  v_title text := btrim(coalesce(p_title, ''));
  v_short_title text := btrim(coalesce(p_short_title, ''));
  v_abbreviation text := nullif(btrim(coalesce(p_official_abbreviation, '')), '');
  v_gliederungsnummer text := nullif(btrim(coalesce(p_gliederungsnummer, '')), '');
  v_official_reference text := nullif(btrim(coalesce(p_official_reference, '')), '');
  v_source_url text := nullif(btrim(coalesce(p_source_url, '')), '');
  v_description text := btrim(coalesce(p_description, ''));
  v_result public.legal_acts;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;
  IF v_jurisdiction NOT IN ('bund', 'land', 'kommune', 'eu', 'sonstige') THEN
    RAISE EXCEPTION 'Ungültige Zuständigkeitsebene.' USING ERRCODE = '22023';
  END IF;
  IF v_key !~ '^[a-z0-9][a-z0-9._/-]{2,200}$' THEN
    RAISE EXCEPTION 'Der kanonische Schlüssel muss klein geschrieben sein und darf nur Buchstaben, Ziffern, Punkt, Unterstrich, Schrägstrich und Bindestrich enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF v_title = '' OR length(v_title) > 500 OR v_title ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Der Titel muss 1–500 Zeichen lang sein und darf keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF v_short_title = '' OR length(v_short_title) > 160 OR v_short_title ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Kurzbezeichnung muss 1–160 Zeichen lang sein und darf keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF v_abbreviation IS NOT NULL AND (length(v_abbreviation) > 120 OR v_abbreviation ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'Die amtliche Abkürzung ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_gliederungsnummer IS NOT NULL AND (length(v_gliederungsnummer) > 80 OR v_gliederungsnummer ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'Die Gliederungsnummer ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_official_reference IS NOT NULL AND (length(v_official_reference) > 300 OR v_official_reference ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'Die amtliche Fundstelle ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_source_url IS NOT NULL AND (
    length(v_source_url) > 2048 OR v_source_url !~* '^https?://[^[:space:][:cntrl:]]+$'
  ) THEN
    RAISE EXCEPTION 'Die Quellen-URL muss mit http:// oder https:// beginnen und darf keine Leer- oder Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF length(v_description) > 4000 THEN
    RAISE EXCEPTION 'Die Beschreibung darf höchstens 4000 Zeichen lang sein.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.legal_acts (
    jurisdiction, canonical_key, title, short_title, official_abbreviation,
    gliederungsnummer, official_reference, source_url, description,
    created_by, updated_by
  ) VALUES (
    v_jurisdiction, v_key, v_title, v_short_title, v_abbreviation,
    v_gliederungsnummer, v_official_reference, v_source_url, v_description,
    auth.uid(), auth.uid()
  )
  RETURNING * INTO v_result;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Für diesen kanonischen Schlüssel existiert bereits ein Rechtsakt.'
      USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.legal_act_create(text, text, text, text, text, text, text, text, text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_act_version_create(
  p_act uuid,
  p_version_kind text,
  p_version_label text,
  p_valid_from date,
  p_valid_to date DEFAULT NULL,
  p_promulgated_on date DEFAULT NULL,
  p_official_reference text DEFAULT NULL,
  p_source_key text DEFAULT 'manual',
  p_source_url text DEFAULT NULL,
  p_source_document_id text DEFAULT NULL,
  p_source_retrieved_at timestamp with time zone DEFAULT NULL,
  p_verification_status text DEFAULT 'unverified',
  p_completeness text DEFAULT 'unknown',
  p_status text DEFAULT 'in_force',
  p_content_hash text DEFAULT NULL,
  p_provenance jsonb DEFAULT '{}'::jsonb,
  p_notes text DEFAULT NULL
) RETURNS public.legal_act_versions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_kind text := btrim(coalesce(p_version_kind, ''));
  v_label text := btrim(coalesce(p_version_label, ''));
  v_status text := btrim(coalesce(p_status, 'in_force'));
  v_completeness text := btrim(coalesce(p_completeness, 'unknown'));
  v_source_key text := btrim(coalesce(p_source_key, ''));
  v_official_reference text := nullif(btrim(coalesce(p_official_reference, '')), '');
  v_source_url text := nullif(btrim(coalesce(p_source_url, '')), '');
  v_source_document_id text := nullif(btrim(coalesce(p_source_document_id, '')), '');
  v_verification text := btrim(coalesce(p_verification_status, 'unverified'));
  v_hash text := lower(btrim(coalesce(p_content_hash, '')));
  v_provenance jsonb := coalesce(p_provenance, '{}'::jsonb);
  v_result public.legal_act_versions;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.legal_acts WHERE id = p_act) THEN
    RAISE EXCEPTION 'Der Rechtsakt existiert nicht.' USING ERRCODE = '23503';
  END IF;
  IF v_kind NOT IN ('official_promulgation', 'consolidated', 'parliamentary_draft') THEN
    RAISE EXCEPTION 'Unbekannte Fassungsart.' USING ERRCODE = '22023';
  END IF;
  IF v_label = '' OR length(v_label) > 200 OR v_label ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Fassungsbezeichnung muss 1–200 Zeichen lang sein und darf keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF p_valid_from IS NULL THEN
    RAISE EXCEPTION 'Das Inkrafttretensdatum ist erforderlich.' USING ERRCODE = '22023';
  END IF;
  IF p_valid_to IS NOT NULL AND p_valid_to <= p_valid_from THEN
    RAISE EXCEPTION 'Das Außerkrafttretensdatum muss nach dem Inkrafttretensdatum liegen (halboffenes Intervall).'
      USING ERRCODE = '22023';
  END IF;
  IF v_status NOT IN ('draft', 'future', 'in_force', 'repealed', 'unknown') THEN
    RAISE EXCEPTION 'Unbekannter Fassungsstatus.' USING ERRCODE = '22023';
  END IF;
  IF v_status = 'repealed' AND p_valid_to IS NULL THEN
    RAISE EXCEPTION 'Eine aufgehobene Fassung benötigt ein Außerkrafttretensdatum.'
      USING ERRCODE = '22023';
  END IF;
  IF v_kind = 'parliamentary_draft' AND v_status <> 'draft' THEN
    RAISE EXCEPTION 'Ein parlamentarischer Entwurf muss den Status "draft" tragen.'
      USING ERRCODE = '22023';
  END IF;
  IF v_kind = 'official_promulgation'
     AND (v_official_reference IS NULL OR p_promulgated_on IS NULL) THEN
    RAISE EXCEPTION 'Eine amtliche Verkündung benötigt Fundstelle und Verkündungsdatum.'
      USING ERRCODE = '22023';
  END IF;
  IF v_completeness NOT IN ('complete', 'partial', 'unknown') THEN
    RAISE EXCEPTION 'Unbekannter Vollständigkeitsstatus.' USING ERRCODE = '22023';
  END IF;
  IF v_source_key !~ '^[a-z0-9][a-z0-9._/-]{1,99}$' THEN
    RAISE EXCEPTION 'Der Quellenschlüssel ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_source_url IS NOT NULL AND (
    length(v_source_url) > 2048 OR v_source_url !~* '^https?://[^[:space:][:cntrl:]]+$'
  ) THEN
    RAISE EXCEPTION 'Die Quellen-URL ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_source_document_id IS NOT NULL
     AND (length(v_source_document_id) > 300 OR v_source_document_id ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'Die Quelldokument-ID ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_verification NOT IN ('unverified', 'verified', 'disputed', 'rejected') THEN
    RAISE EXCEPTION 'Unbekannter Verifizierungsstatus.' USING ERRCODE = '22023';
  END IF;
  IF v_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Die Inhaltsprüfsumme muss ein SHA-256-Hexwert mit 64 Zeichen sein.'
      USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(v_provenance) <> 'object' THEN
    RAISE EXCEPTION 'Die Herkunftsangaben müssen ein JSON-Objekt sein.' USING ERRCODE = '22023';
  END IF;
  IF p_notes IS NOT NULL AND length(p_notes) > 4000 THEN
    RAISE EXCEPTION 'Die Notiz darf höchstens 4000 Zeichen lang sein.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.legal_act_versions (
    act_id, version_kind, version_label, status, completeness,
    valid_from, valid_to, promulgated_on, official_reference,
    source_key, source_url, source_document_id, source_retrieved_at,
    verification_status, verified_at, verified_by, content_hash,
    provenance, is_published, imported_at, imported_by, notes, created_at, updated_at
  ) VALUES (
    p_act, v_kind, v_label, v_status, v_completeness,
    p_valid_from, p_valid_to, p_promulgated_on, v_official_reference,
    v_source_key, v_source_url, v_source_document_id, p_source_retrieved_at,
    v_verification,
    CASE WHEN v_verification = 'verified' THEN now() ELSE NULL END,
    CASE WHEN v_verification = 'verified' THEN auth.uid() ELSE NULL END,
    v_hash, v_provenance, false, now(), auth.uid(), p_notes, now(), now()
  )
  RETURNING * INTO v_result;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Für diese Fassungsart, dieses Inkrafttretensdatum und diese Quelle existiert bereits eine Fassung.'
      USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.legal_act_version_create(uuid, text, text, date, date, date, text, text, text, text, timestamp with time zone, text, text, text, text, jsonb, text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_provision_create(
  p_act uuid,
  p_canonical_key text,
  p_provision_type text
) RETURNS public.legal_provisions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_key text := btrim(coalesce(p_canonical_key, ''));
  v_type text := btrim(coalesce(p_provision_type, ''));
  v_result public.legal_provisions;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.legal_acts WHERE id = p_act) THEN
    RAISE EXCEPTION 'Der Rechtsakt existiert nicht.' USING ERRCODE = '23503';
  END IF;
  IF v_key !~ '^[a-z0-9][a-z0-9._/-]{1,220}$' THEN
    RAISE EXCEPTION 'Der kanonische Normschlüssel ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_type NOT IN (
    'part', 'chapter', 'section', 'subsection', 'title',
    'article', 'paragraph', 'sentence', 'heading', 'annex',
    'preamble', 'other'
  ) THEN
    RAISE EXCEPTION 'Unbekannter Gliederungstyp.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.legal_provisions (act_id, canonical_key, provision_type, created_by)
  VALUES (p_act, v_key, v_type, auth.uid())
  RETURNING * INTO v_result;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Diese dauerhafte Normidentität existiert für den Rechtsakt bereits.'
      USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.legal_provision_create(uuid, text, text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_provision_version_create(
  p_act_version uuid,
  p_provision uuid,
  p_label text,
  p_valid_from date,
  p_parent_provision uuid DEFAULT NULL,
  p_heading text DEFAULT NULL,
  p_text_content text DEFAULT '',
  p_text_format text DEFAULT 'plain',
  p_sort_order integer DEFAULT 0,
  p_valid_to date DEFAULT NULL,
  p_status text DEFAULT 'in_force',
  p_change_type text DEFAULT 'original',
  p_completeness text DEFAULT 'unknown',
  p_source_key text DEFAULT 'manual',
  p_source_url text DEFAULT NULL,
  p_source_document_id text DEFAULT NULL,
  p_source_retrieved_at timestamp with time zone DEFAULT NULL,
  p_verification_status text DEFAULT 'unverified',
  p_content_hash text DEFAULT NULL,
  p_provenance jsonb DEFAULT '{}'::jsonb
) RETURNS public.legal_provision_versions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_version public.legal_act_versions;
  v_provision public.legal_provisions;
  v_parent public.legal_provisions;
  v_label text := btrim(coalesce(p_label, ''));
  v_heading text := nullif(btrim(coalesce(p_heading, '')), '');
  v_text text := coalesce(p_text_content, '');
  v_format text := btrim(coalesce(p_text_format, ''));
  v_status text := btrim(coalesce(p_status, ''));
  v_change text := btrim(coalesce(p_change_type, ''));
  v_completeness text := btrim(coalesce(p_completeness, 'unknown'));
  v_source_key text := btrim(coalesce(p_source_key, ''));
  v_source_url text := nullif(btrim(coalesce(p_source_url, '')), '');
  v_source_document_id text := nullif(btrim(coalesce(p_source_document_id, '')), '');
  v_verification text := btrim(coalesce(p_verification_status, 'unverified'));
  v_hash text := lower(btrim(coalesce(p_content_hash, '')));
  v_provenance jsonb := coalesce(p_provenance, '{}'::jsonb);
  v_cycle boolean := false;
  v_result public.legal_provision_versions;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_version
  FROM public.legal_act_versions
  WHERE id = p_act_version
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Fassung existiert nicht.' USING ERRCODE = '23503';
  END IF;
  IF v_version.is_published THEN
    RAISE EXCEPTION 'Eine veröffentlichte Fassung darf keine neuen Normfassungen erhalten.'
      USING ERRCODE = '55000';
  END IF;

  SELECT * INTO v_provision
  FROM public.legal_provisions
  WHERE id = p_provision;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die dauerhafte Normidentität existiert nicht.' USING ERRCODE = '23503';
  END IF;
  IF v_provision.act_id <> v_version.act_id THEN
    RAISE EXCEPTION 'Norm und Fassung gehören nicht zum selben Rechtsakt.' USING ERRCODE = '22023';
  END IF;

  IF p_parent_provision IS NOT NULL THEN
    SELECT * INTO v_parent
    FROM public.legal_provisions
    WHERE id = p_parent_provision;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Die übergeordnete Normidentität existiert nicht.' USING ERRCODE = '23503';
    END IF;
    IF v_parent.act_id <> v_version.act_id THEN
      RAISE EXCEPTION 'Übergeordnete Norm und Fassung gehören nicht zum selben Rechtsakt.'
        USING ERRCODE = '22023';
    END IF;
    IF p_parent_provision = p_provision THEN
      RAISE EXCEPTION 'Eine Norm darf nicht ihr eigener Parent sein.' USING ERRCODE = '22023';
    END IF;

    WITH RECURSIVE ancestors AS (
      SELECT pv.provision_id, pv.parent_provision_id
      FROM public.legal_provision_versions pv
      WHERE pv.act_version_id = p_act_version
        AND pv.provision_id = p_parent_provision
      UNION ALL
      SELECT pv.provision_id, pv.parent_provision_id
      FROM public.legal_provision_versions pv
      JOIN ancestors a ON pv.provision_id = a.parent_provision_id
      WHERE pv.act_version_id = p_act_version
    )
    SELECT EXISTS (
      SELECT 1 FROM ancestors WHERE provision_id = p_provision
    ) INTO v_cycle;
    IF v_cycle THEN
      RAISE EXCEPTION 'Die Normhierarchie darf keinen Zyklus enthalten.' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_label = '' OR length(v_label) > 200 OR v_label ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Normbezeichnung muss 1–200 Zeichen lang sein und darf keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF v_heading IS NOT NULL AND (length(v_heading) > 500 OR v_heading ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'Die Normüberschrift ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF length(v_text) > 2000000 THEN
    RAISE EXCEPTION 'Der Normtext darf höchstens 2.000.000 Zeichen lang sein.' USING ERRCODE = '22023';
  END IF;
  IF v_format NOT IN ('plain', 'markdown', 'html', 'xml') THEN
    RAISE EXCEPTION 'Unbekanntes Textformat.' USING ERRCODE = '22023';
  END IF;
  IF p_sort_order IS NULL OR p_sort_order < 0 THEN
    RAISE EXCEPTION 'Die Sortierposition muss eine nichtnegative Ganzzahl sein.' USING ERRCODE = '22023';
  END IF;
  IF p_valid_from IS NULL THEN
    RAISE EXCEPTION 'Das Inkrafttretensdatum der Norm ist erforderlich.' USING ERRCODE = '22023';
  END IF;
  IF p_valid_to IS NOT NULL AND p_valid_to <= p_valid_from THEN
    RAISE EXCEPTION 'Das Außerkrafttretensdatum der Norm muss nach dem Inkrafttretensdatum liegen.'
      USING ERRCODE = '22023';
  END IF;
  IF v_status NOT IN ('draft', 'future', 'in_force', 'repealed', 'unknown') THEN
    RAISE EXCEPTION 'Unbekannter Normstatus.' USING ERRCODE = '22023';
  END IF;
  IF v_change NOT IN (
    'original', 'text_change', 'renumbered', 'inserted', 'repealed',
    'moved', 'split', 'merged', 'corrected', 'other'
  ) THEN
    RAISE EXCEPTION 'Unbekannte Änderungsart.' USING ERRCODE = '22023';
  END IF;
  IF v_completeness NOT IN ('complete', 'partial', 'unknown') THEN
    RAISE EXCEPTION 'Unbekannter Vollständigkeitsstatus.' USING ERRCODE = '22023';
  END IF;
  IF v_status = 'repealed' AND p_valid_to IS NULL THEN
    RAISE EXCEPTION 'Eine aufgehobene Norm benötigt ein Außerkrafttretensdatum.'
      USING ERRCODE = '22023';
  END IF;
  IF v_change = 'repealed' AND v_status <> 'repealed' THEN
    RAISE EXCEPTION 'Eine Aufhebung muss den Status "repealed" tragen.' USING ERRCODE = '22023';
  END IF;
  IF v_source_key !~ '^[a-z0-9][a-z0-9._/-]{1,99}$' THEN
    RAISE EXCEPTION 'Der Quellenschlüssel ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_source_url IS NOT NULL AND (
    length(v_source_url) > 2048 OR v_source_url !~* '^https?://[^[:space:][:cntrl:]]+$'
  ) THEN
    RAISE EXCEPTION 'Die Quellen-URL ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_source_document_id IS NOT NULL
     AND (length(v_source_document_id) > 300 OR v_source_document_id ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'Die Quelldokument-ID ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_verification NOT IN ('unverified', 'verified', 'disputed', 'rejected') THEN
    RAISE EXCEPTION 'Unbekannter Verifizierungsstatus.' USING ERRCODE = '22023';
  END IF;
  IF v_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Die Inhaltsprüfsumme muss ein SHA-256-Hexwert mit 64 Zeichen sein.'
      USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(v_provenance) <> 'object' THEN
    RAISE EXCEPTION 'Die Herkunftsangaben müssen ein JSON-Objekt sein.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.legal_provision_versions (
    act_id, act_version_id, provision_id, parent_provision_id,
    label, heading, text_content, text_format, sort_order,
    status, change_type, completeness, valid_from, valid_to,
    source_key, source_url, source_document_id, source_retrieved_at,
    verification_status, verified_at, verified_by, content_hash,
    provenance, imported_at, imported_by, created_at, updated_at
  ) VALUES (
    v_version.act_id, p_act_version, p_provision, p_parent_provision,
    v_label, v_heading, v_text, v_format, p_sort_order,
    v_status, v_change, v_completeness, p_valid_from, p_valid_to,
    v_source_key, v_source_url, v_source_document_id, p_source_retrieved_at,
    v_verification,
    CASE WHEN v_verification = 'verified' THEN now() ELSE NULL END,
    CASE WHEN v_verification = 'verified' THEN auth.uid() ELSE NULL END,
    v_hash, v_provenance, now(), auth.uid(), now(), now()
  )
  RETURNING * INTO v_result;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Diese Norm ist in dieser Fassung bereits enthalten.'
      USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.legal_provision_version_create(uuid, uuid, text, date, uuid, text, text, text, integer, date, text, text, text, text, text, text, timestamp with time zone, text, text, jsonb) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.legal_act_version_publish(p_version uuid)
RETURNS public.legal_act_versions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_version public.legal_act_versions;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand veröffentlichen.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_version
  FROM public.legal_act_versions
  WHERE id = p_version
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Fassung existiert nicht.' USING ERRCODE = '23503';
  END IF;
  IF v_version.is_published THEN
    RETURN v_version;
  END IF;
  IF v_version.version_kind = 'parliamentary_draft' OR v_version.status = 'draft' THEN
    RAISE EXCEPTION 'Parlamentarische Entwürfe und Fassungen im Status draft dürfen nicht als geltende Fassung veröffentlicht werden.'
      USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.legal_provision_versions
    WHERE act_version_id = v_version.id
  ) THEN
    RAISE EXCEPTION 'Eine Fassung ohne Normen darf nicht veröffentlicht werden.'
      USING ERRCODE = '22023';
  END IF;
  IF v_version.completeness = 'complete' AND EXISTS (
    SELECT 1 FROM public.legal_provision_versions
    WHERE act_version_id = v_version.id AND completeness <> 'complete'
  ) THEN
    RAISE EXCEPTION 'Eine vollständige Fassung darf keine unvollständigen Normfassungen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF v_version.completeness = 'complete' AND EXISTS (
    SELECT 1
    FROM public.legal_provision_versions pv
    WHERE pv.act_version_id = v_version.id
      AND pv.parent_provision_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.legal_provision_versions parent
        WHERE parent.act_version_id = pv.act_version_id
          AND parent.provision_id = pv.parent_provision_id
      )
  ) THEN
    RAISE EXCEPTION 'Eine vollständige Fassung darf keine verwaisten Normen in der Hierarchie enthalten.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.legal_act_versions
  SET is_published = true,
      published_at = now(),
      published_by = auth.uid(),
      updated_at = now(),
      revision = revision + 1
  WHERE id = v_version.id
  RETURNING * INTO v_version;

  RETURN v_version;
END $$;

ALTER FUNCTION public.legal_act_version_publish(uuid) OWNER TO postgres;

-- Liefert eine Fassung mit flacher Normliste. parent_provision_id und
-- sort_order bilden die Hierarchie ab; is_complete ist nur bei completeness =
-- 'complete' wahr. Unvollständige Fassungen tragen zusätzlich einen Hinweis.
CREATE OR REPLACE FUNCTION public.legal_act_version_read(p_version uuid)
RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT jsonb_build_object(
    'act', to_jsonb(a),
    'version', to_jsonb(v),
    'is_complete', v.completeness = 'complete'
      AND EXISTS (
        SELECT 1 FROM public.legal_provision_versions pv
        WHERE pv.act_version_id = v.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.legal_provision_versions pv
        WHERE pv.act_version_id = v.id AND pv.completeness <> 'complete'
      ),
    'completeness_notice', CASE
      WHEN v.completeness <> 'complete'
        THEN 'Unvollständige Fassung: Es liegen nicht alle Normen oder nicht alle erforderlichen Metadaten vor.'
      WHEN NOT EXISTS (
        SELECT 1 FROM public.legal_provision_versions pv
        WHERE pv.act_version_id = v.id
      ) THEN 'Unvollständige Fassung: Es sind keine Normen vorhanden.'
      WHEN EXISTS (
        SELECT 1 FROM public.legal_provision_versions pv
        WHERE pv.act_version_id = v.id AND pv.completeness <> 'complete'
      ) THEN 'Unvollständige Fassung: Mindestens eine Normfassung ist unvollständig.'
      ELSE NULL
    END,
    'provisions', coalesce((
      SELECT jsonb_agg(
        to_jsonb(pv) || jsonb_build_object(
          'canonical_key', p.canonical_key,
          'provision_type', p.provision_type
        )
        ORDER BY pv.sort_order, pv.label, pv.id
      )
      FROM public.legal_provision_versions pv
      JOIN public.legal_provisions p
        ON p.id = pv.provision_id AND p.act_id = pv.act_id
      WHERE pv.act_version_id = v.id
    ), '[]'::jsonb)
  )
  FROM public.legal_act_versions v
  JOIN public.legal_acts a ON a.id = v.act_id
  WHERE v.id = p_version;
$$;

ALTER FUNCTION public.legal_act_version_read(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.legal_act_create(text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_act_version_create(uuid, text, text, date, date, date, text, text, text, text, timestamp with time zone, text, text, text, text, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_provision_create(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_provision_version_create(uuid, uuid, text, date, uuid, text, text, text, integer, date, text, text, text, text, text, text, timestamp with time zone, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_act_version_publish(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_act_version_read(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.legal_act_create(text, text, text, text, text, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_act_version_create(uuid, text, text, date, date, date, text, text, text, text, timestamp with time zone, text, text, text, text, jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_provision_create(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_provision_version_create(uuid, uuid, text, date, uuid, text, text, text, integer, date, text, text, text, text, text, text, timestamp with time zone, text, text, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_act_version_publish(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_act_version_read(uuid) TO authenticated, service_role;

COMMENT ON TABLE public.legal_acts IS
  'Globaler, mandantenunabhängiger Identitätsdatensatz eines öffentlichen Rechtsakts; enthält keine Fassung und keinen Normtext.';
COMMENT ON COLUMN public.legal_acts.canonical_key IS
  'Dauerhafter, klein geschriebener Schlüssel des Werks, z. B. de-bw/schg/1983-08-01; unveränderlich.';
COMMENT ON TABLE public.legal_act_versions IS
  'Historische, gegenwärtige und zukünftige Fassungen eines Rechtsakts. Gültigkeit ist [valid_from, valid_to); valid_to NULL ist offen.';
COMMENT ON COLUMN public.legal_act_versions.promulgated_on IS
  'Datum der amtlichen Verkündung; unabhängig vom Inkrafttreten und vom Importdatum.';
COMMENT ON COLUMN public.legal_act_versions.valid_from IS
  'Inkrafttreten der Fassung; inklusiver Beginn des halboffenen Intervalls.';
COMMENT ON COLUMN public.legal_act_versions.valid_to IS
  'Außerkrafttreten der Fassung; exklusives Ende des halboffenen Intervalls; NULL bedeutet offen.';
COMMENT ON COLUMN public.legal_act_versions.imported_at IS
  'Technischer Importzeitpunkt; keine Aussage über Verkündung oder Inkrafttreten.';
COMMENT ON COLUMN public.legal_act_versions.completeness IS
  'complete nur bei vollständig vorhandener Fassung; partial/unknown dürfen nie als vollständige Gesetzesfassung ausgegeben werden.';
COMMENT ON COLUMN public.legal_act_versions.is_published IS
  'Veröffentlichte Fassungen sind unveränderlich; Korrekturen erfordern eine neue Fassung.';
COMMENT ON TABLE public.legal_provisions IS
  'Dauerhafte Normidentität eines Rechtsakts, unabhängig von Wortlaut, Label und Hierarchie der einzelnen Fassung.';
COMMENT ON TABLE public.legal_provision_versions IS
  'Wortlaut, Label, Status und hierarchische Stellung einer dauerhaften Normidentität in einer konkreten Fassung.';
COMMENT ON COLUMN public.legal_provision_versions.parent_provision_id IS
  'Versionierte hierarchische Zuordnung; die dauerhafte Normidentität bleibt beim Umnummerieren erhalten.';
COMMENT ON COLUMN public.legal_provision_versions.change_type IS
  'Kennzeichnet u. a. insertion, Aufhebung, Umnummerierung, Verschiebung, Teilung oder Zusammenführung.';
COMMENT ON FUNCTION public.legal_act_create(text, text, text, text, text, text, text, text, text) IS
  'Legt einen globalen Rechtsakt an; nur Superadmin/Service-Role.';
COMMENT ON FUNCTION public.legal_act_version_create(uuid, text, text, date, date, date, text, text, text, text, timestamp with time zone, text, text, text, text, jsonb, text) IS
  'Legt eine unveröffentlichte Fassung mit getrennten Verkündungs-, Gültigkeits-, Status- und Importdaten an.';
COMMENT ON FUNCTION public.legal_provision_create(uuid, text, text) IS
  'Legt eine dauerhafte Normidentität an; Label und Wortlaut folgen in legal_provision_version_create.';
COMMENT ON FUNCTION public.legal_provision_version_create(uuid, uuid, text, date, uuid, text, text, text, integer, date, text, text, text, text, text, text, timestamp with time zone, text, text, jsonb) IS
  'Legt eine Normfassung mit Hierarchie, Gültigkeitsintervall, Herkunft und Prüfsumme an; veröffentlichte Fassungen sind gesperrt.';
COMMENT ON FUNCTION public.legal_act_version_publish(uuid) IS
  'Veröffentlicht eine vollständige oder ausdrücklich unvollständige Fassung; danach sind Fassung und Normen unveränderlich.';
COMMENT ON FUNCTION public.legal_act_version_read(uuid) IS
  'Liest eine Fassung mit flacher Normliste, Hierarchieverweisen, Vollständigkeitsstatus und Warnung bei unvollständigen Daten.';
