-- Einheitliche Gesetzesbasis: Der zentrale, vom Super-Admin bereitgestellte
-- Rechtsbestand (legal_acts) ist die einzige Quelle für Gesetzestexte.
--
-- Bisher gab es zwei parallele Gesetzeskataloge: mandantenbezogene laws mit
-- eigenem Text und den zentralen Rechtsbestand. Dieses Doppel ist fachlich
-- sinnlos, weil dasselbe Gesetz an zwei Stellen gepflegt werden musste. Ab
-- dieser Migration gilt:
--   * Es gibt keine mandantenbezogenen Gesetzestexte und keinen Schreibpfad
--     mehr, mit dem ein Büro einen eigenen Gesetzestext anlegt.
--   * Ein Büro greift ohne Kopie direkt auf veröffentlichte legal_acts zu.
--   * Wissensfragen, Zuordnungen, Normbezüge, Chronik und parlamentarische
--     Vorgänge bleiben mandantenbezogen und werden im Büro beantwortet.
--   * Bereitstellung und Pflege des Rechtsbestands bleiben ausschließlich
--     beim Super-Admin (legal_corpus_admin_*).
--
-- Bestehende Wissensbezüge auf lokale Gesetze werden auf den jeweils
-- verknüpften zentralen Rechtsakt umgehängt. Bezüge auf private Gesetze ohne
-- zentrale Entsprechung entfallen mit dem Text; die Wissensfrage selbst bleibt
-- erhalten. Die Migration ist bewusst in dieser Reihenfolge aufgebaut, damit
-- keine Fremdschlüssel auf die entfallende Tabelle zurückbleiben.

-- ---------------------------------------------------------------------------
-- 1. Wissensbezüge: nur noch legal_act_id
-- ---------------------------------------------------------------------------

-- Der alte Dual-Scope-Schutz verbietet das gleichzeitige Setzen beider IDs.
-- Er muss vor dem Umhängen weichen, sonst bricht die Migration auf jeder
-- bestehenden Verknüpfung ab.
ALTER TABLE public.knowledge_law_links
  DROP CONSTRAINT IF EXISTS knowledge_law_links_scope_check;

UPDATE public.knowledge_law_links AS link
SET legal_act_id = law.legal_act_id
FROM public.laws AS law
WHERE link.law_id = law.id
  AND link.legal_act_id IS NULL
  AND law.legal_act_id IS NOT NULL;

-- Private Gesetzestexte verschwinden. Ihre Zuordnungen können keinen Text mehr
-- auflösen und werden deshalb entfernt; die Fragen und Antworten bleiben.
DELETE FROM public.knowledge_law_links WHERE legal_act_id IS NULL;

ALTER TABLE public.knowledge_law_links
  DROP CONSTRAINT IF EXISTS knowledge_law_links_identity_key;

ALTER TABLE public.knowledge_law_links
  DROP CONSTRAINT IF EXISTS knowledge_law_links_law_fkey;

ALTER TABLE public.knowledge_law_links
  DROP CONSTRAINT IF EXISTS knowledge_law_links_legal_act_fkey;

ALTER TABLE public.knowledge_law_links
  DROP COLUMN IF EXISTS law_id;

ALTER TABLE public.knowledge_law_links
  ALTER COLUMN legal_act_id SET NOT NULL;

-- Wird ein lokaler Bezug auf denselben Rechtsakt umgehängt, den die Frage
-- bereits zentral referenziert, bleibt die ältere Zeile erhalten.
DELETE FROM public.knowledge_law_links AS duplicate
USING public.knowledge_law_links AS keep
WHERE duplicate.tenant_id = keep.tenant_id
  AND duplicate.question_id = keep.question_id
  AND duplicate.legal_act_id = keep.legal_act_id
  AND duplicate.provision_reference IS NOT DISTINCT FROM keep.provision_reference
  AND duplicate.legal_as_of IS NOT DISTINCT FROM keep.legal_as_of
  AND duplicate.legal_provision_id IS NOT DISTINCT FROM keep.legal_provision_id
  AND duplicate.legal_provision_version_id IS NOT DISTINCT FROM keep.legal_provision_version_id
  AND (duplicate.created_at, duplicate.id) > (keep.created_at, keep.id);

ALTER TABLE public.knowledge_law_links
  ADD CONSTRAINT knowledge_law_links_identity_key
  UNIQUE NULLS NOT DISTINCT (
    tenant_id, question_id, legal_act_id, provision_reference, legal_as_of,
    legal_provision_id, legal_provision_version_id
  );

CREATE INDEX IF NOT EXISTS knowledge_law_links_provision_idx
  ON public.knowledge_law_links (tenant_id, legal_act_id, legal_provision_id)
  WHERE legal_provision_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS knowledge_law_links_provision_version_idx
  ON public.knowledge_law_links (tenant_id, legal_act_id, legal_provision_version_id)
  WHERE legal_provision_version_id IS NOT NULL;

ALTER TABLE public.knowledge_law_links
  ADD CONSTRAINT knowledge_law_links_legal_act_fkey
  FOREIGN KEY (legal_act_id)
  REFERENCES public.legal_acts(id) ON DELETE RESTRICT;

DROP INDEX IF EXISTS public.knowledge_law_links_law_idx;

CREATE INDEX IF NOT EXISTS knowledge_law_links_legal_act_idx
  ON public.knowledge_law_links (tenant_id, legal_act_id, created_at DESC);

COMMENT ON COLUMN public.knowledge_law_links.legal_act_id IS
  'Veröffentlichter zentraler Rechtsakt; die einzige Gesetzesquelle des Wissens.';

-- ---------------------------------------------------------------------------
-- 2. Parlamentarische Vorgänge: Bezug auf den zentralen Rechtsakt
-- ---------------------------------------------------------------------------

ALTER TABLE public.law_proceedings
  ADD COLUMN IF NOT EXISTS legal_act_id uuid;

-- Die Umstellung ist keine fachliche Änderung. Ohne Abschalten würde der
-- Verlauf für jede Zeile ein künstliches "updated"-Ereignis schreiben.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.law_proceedings'::regclass
      AND tgname = 'trg_law_proceedings_history'
  ) THEN
    ALTER TABLE public.law_proceedings DISABLE TRIGGER trg_law_proceedings_history;
  END IF;
END $$;

UPDATE public.law_proceedings AS proceeding
SET legal_act_id = law.legal_act_id
FROM public.laws AS law
WHERE proceeding.law_id = law.id
  AND proceeding.legal_act_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.law_proceedings'::regclass
      AND tgname = 'trg_law_proceedings_history'
  ) THEN
    ALTER TABLE public.law_proceedings ENABLE TRIGGER trg_law_proceedings_history;
  END IF;
END $$;

ALTER TABLE public.law_proceeding_events
  ADD COLUMN IF NOT EXISTS legal_act_id uuid;

UPDATE public.law_proceeding_events AS event
SET legal_act_id = law.legal_act_id
FROM public.laws AS law
WHERE event.law_id = law.id
  AND event.legal_act_id IS NULL;

-- Vorgänge zu einem rein privaten Gesetz verlieren mit dem Text ihre Grundlage.
DELETE FROM public.law_proceeding_events WHERE legal_act_id IS NULL;
DELETE FROM public.law_proceedings WHERE legal_act_id IS NULL;

ALTER TABLE public.law_proceedings
  DROP CONSTRAINT IF EXISTS law_proceedings_identity_key;

ALTER TABLE public.law_proceedings
  DROP CONSTRAINT IF EXISTS law_proceedings_law_fkey;

ALTER TABLE public.law_proceedings
  DROP COLUMN IF EXISTS law_id;

ALTER TABLE public.law_proceedings
  ALTER COLUMN legal_act_id SET NOT NULL;

-- Zwei lokale Gesetze können auf denselben zentralen Rechtsakt zeigen. Ihre
-- identischen Vorgangszuordnungen werden auf die ältere Zeile zusammengeführt.
-- Anmerkungen, Normangaben und die append-only-Historie der neueren Zeile
-- dürfen dabei nicht durch den Fremdschlüssel-Cascade verloren gehen.
DO $$
DECLARE
  duplicate public.law_proceedings;
  keeper uuid;
BEGIN
  FOR duplicate IN
    SELECT * FROM public.law_proceedings AS candidate
    WHERE EXISTS (
      SELECT 1 FROM public.law_proceedings AS older
      WHERE older.tenant_id = candidate.tenant_id
        AND older.legal_act_id = candidate.legal_act_id
        AND older.legislature = candidate.legislature
        AND older.vorgangs_id = candidate.vorgangs_id
        AND older.relation_type = candidate.relation_type
        AND (older.created_at, older.id) < (candidate.created_at, candidate.id)
    )
  LOOP
    SELECT older.id INTO keeper
    FROM public.law_proceedings AS older
    WHERE older.tenant_id = duplicate.tenant_id
      AND older.legal_act_id = duplicate.legal_act_id
      AND older.legislature = duplicate.legislature
      AND older.vorgangs_id = duplicate.vorgangs_id
      AND older.relation_type = duplicate.relation_type
      AND (older.created_at, older.id) < (duplicate.created_at, duplicate.id)
    ORDER BY older.created_at, older.id
    LIMIT 1;

    UPDATE public.law_proceeding_events
    SET link_id = keeper
    WHERE link_id = duplicate.id;

    UPDATE public.law_proceedings AS keep
    SET note = coalesce(keep.note, duplicate.note),
        provision_reference = coalesce(keep.provision_reference, duplicate.provision_reference),
        revision = greatest(keep.revision, duplicate.revision),
        updated_at = greatest(keep.updated_at, duplicate.updated_at),
        updated_by = CASE
          WHEN duplicate.updated_at > keep.updated_at THEN duplicate.updated_by
          ELSE keep.updated_by
        END
    WHERE keep.id = keeper;

    DELETE FROM public.law_proceedings WHERE id = duplicate.id;
  END LOOP;
END $$;

ALTER TABLE public.law_proceedings
  ADD CONSTRAINT law_proceedings_identity_key
  UNIQUE (tenant_id, legal_act_id, legislature, vorgangs_id, relation_type);

ALTER TABLE public.law_proceedings
  ADD CONSTRAINT law_proceedings_legal_act_fkey
  FOREIGN KEY (legal_act_id)
  REFERENCES public.legal_acts(id) ON DELETE CASCADE;

DROP INDEX IF EXISTS public.law_proceedings_law_idx;

CREATE INDEX IF NOT EXISTS law_proceedings_legal_act_idx
  ON public.law_proceedings (tenant_id, legal_act_id, created_at DESC);

ALTER TABLE public.law_proceeding_events
  DROP COLUMN IF EXISTS law_id;

ALTER TABLE public.law_proceeding_events
  ALTER COLUMN legal_act_id SET NOT NULL;

DROP INDEX IF EXISTS public.law_proceeding_events_law_idx;

CREATE INDEX IF NOT EXISTS law_proceeding_events_legal_act_idx
  ON public.law_proceeding_events (tenant_id, legal_act_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 3. Persönliche Lesehilfe: nur noch zentrale Rechtsakte
-- ---------------------------------------------------------------------------

-- Ziel- und Eindeutigkeitsregeln der alten Mischform blockieren das Umhängen:
-- eine lokale und eine zentrale Markierung desselben Akts würden kollidieren.
ALTER TABLE public.law_catalog_pins
  DROP CONSTRAINT IF EXISTS law_catalog_pins_target_check,
  DROP CONSTRAINT IF EXISTS law_catalog_pins_law_tenant_fkey,
  DROP CONSTRAINT IF EXISTS law_catalog_pins_user_law_key,
  DROP CONSTRAINT IF EXISTS law_catalog_pins_user_act_key;

UPDATE public.law_catalog_pins AS pin
SET legal_act_id = law.legal_act_id
FROM public.laws AS law
WHERE pin.law_id = law.id
  AND pin.legal_act_id IS NULL;

DELETE FROM public.law_catalog_pins WHERE legal_act_id IS NULL;

-- Eine lokale und eine zentrale Markierung desselben Rechtsakts werden zu einer.
DELETE FROM public.law_catalog_pins AS duplicate
USING public.law_catalog_pins AS kept
WHERE duplicate.tenant_id = kept.tenant_id
  AND duplicate.user_id = kept.user_id
  AND duplicate.legal_act_id = kept.legal_act_id
  AND duplicate.id > kept.id;

ALTER TABLE public.law_catalog_pins
  DROP COLUMN IF EXISTS law_id;

ALTER TABLE public.law_catalog_pins
  ALTER COLUMN legal_act_id SET NOT NULL;

ALTER TABLE public.law_catalog_pins
  ADD CONSTRAINT law_catalog_pins_user_act_key
  UNIQUE (user_id, tenant_id, legal_act_id);

-- ---------------------------------------------------------------------------
-- 4. Mandantenbezogene Gesetzespflege vollständig entfernen
-- ---------------------------------------------------------------------------

-- Die Funktionen gehören zur entfallenden lokalen Gesetzespflege. Ohne sie
-- kann ein Büro keinen eigenen Gesetzestext mehr anlegen oder ändern. Die
-- Trigger auf laws müssen zuerst weichen, weil sie die Audit- und Guard-
-- Funktionen binden.
DROP TRIGGER IF EXISTS trg_laws_legal_act_link_audit ON public.laws;
DROP TRIGGER IF EXISTS trg_laws_legal_act_link_guard ON public.laws;
DROP TRIGGER IF EXISTS trg_laws_updated_at ON public.laws;

DROP FUNCTION IF EXISTS public.laws_create(uuid, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.laws_create_linked(uuid, text, text, text, text, text, uuid);
DROP FUNCTION IF EXISTS public.laws_update(uuid, integer, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.laws_update_linked(uuid, integer, text, text, text, text, text, uuid);
DROP FUNCTION IF EXISTS public.laws_archive(uuid, integer);
DROP FUNCTION IF EXISTS public.laws_restore(uuid, integer);
DROP FUNCTION IF EXISTS public.laws_selftest(uuid);
DROP FUNCTION IF EXISTS public.laws_legal_act_search(uuid, text, integer);
DROP FUNCTION IF EXISTS public.laws_legal_act_link_audit();
DROP FUNCTION IF EXISTS public.laws_legal_act_link_guard();
DROP FUNCTION IF EXISTS public.laws_legal_act_link_guard();

DROP TABLE IF EXISTS public.law_legal_act_link_event_archive;
DROP TABLE IF EXISTS public.law_legal_act_link_events;
DROP TABLE IF EXISTS public.laws CASCADE;

-- ---------------------------------------------------------------------------
-- 5. Prüfhilfen für Selbsttests
-- ---------------------------------------------------------------------------

CREATE SCHEMA IF NOT EXISTS private;

-- Selbsttests brauchen einen veröffentlichten Rechtsakt, dürfen aber keine
-- echten Daten anlegen. Alle Aufrufer laufen in einer Untertransaktion, die am
-- Ende zurückgerollt wird. Der Typ bildet nur die im Selbsttest gelesenen
-- Felder ab, damit kein mandantenbezogener Gesetzesdatensatz mehr existiert.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'private' AND t.typname = 'legal_selftest_law'
  ) THEN
    CREATE TYPE private.legal_selftest_law AS (
      id uuid,
      tenant_id uuid,
      title text,
      short_title text,
      jurisdiction text,
      official_url text,
      description text,
      archived_at timestamp with time zone,
      legal_act_id uuid,
      revision integer,
      created_by uuid
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION private.legal_selftest_create_act(
  p_tenant uuid,
  p_title text DEFAULT '[SELFTEST] Zentrales Gesetz',
  p_short_title text DEFAULT NULL,
  p_jurisdiction text DEFAULT 'land',
  p_official_url text DEFAULT NULL,
  p_description text DEFAULT ''
) RETURNS private.legal_selftest_law
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  v_suffix text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  v_title text := btrim(coalesce(p_title, '[SELFTEST] Zentrales Gesetz'));
  v_short_title text := btrim(coalesce(nullif(p_short_title, ''), 'ST-' || v_suffix));
  v_jurisdiction text := coalesce(nullif(btrim(p_jurisdiction), ''), 'land');
  v_act uuid;
  v_version uuid;
  v_provision uuid;
  v_result private.legal_selftest_law;
BEGIN
  INSERT INTO public.legal_acts (
    jurisdiction, canonical_key, title, short_title, official_abbreviation,
    official_reference, source_url, description, created_by, updated_by
  ) VALUES (
    v_jurisdiction,
    'selftest.' || lower(v_suffix),
    v_title,
    v_short_title,
    v_short_title,
    'Selbsttest',
    nullif(btrim(coalesce(p_official_url, '')), ''),
    left(coalesce(p_description, ''), 4000),
    auth.uid(),
    auth.uid()
  )
  RETURNING id INTO v_act;

  -- Die Fassung wird zunächst unveröffentlicht angelegt und anschließend über
  -- denselben Zustandswechsel veröffentlicht, den auch der Super-Admin nutzt.
  -- Direkte INSERTs mit is_published = true blockiert der Fassungsschutz.
  INSERT INTO public.legal_act_versions (
    act_id, version_kind, version_label, status, completeness,
    valid_from, source_key, content_hash, imported_by
  ) VALUES (
    v_act, 'consolidated', 'Selbsttestfassung', 'in_force', 'complete',
    DATE '2020-01-01', 'selftest-' || lower(v_suffix), repeat('a', 64), auth.uid()
  )
  RETURNING id INTO v_version;

  INSERT INTO public.legal_provisions (act_id, canonical_key, provision_type, created_by)
  VALUES (v_act, 'selftest.paragraph-1', 'paragraph', auth.uid())
  RETURNING id INTO v_provision;

  INSERT INTO public.legal_provision_versions (
    act_id, act_version_id, provision_id, label, text_content,
    completeness, valid_from, source_key, content_hash, imported_by
  ) VALUES (
    v_act, v_version, v_provision, '§ 1', 'Selbsttestnorm.',
    'complete', DATE '2020-01-01', 'selftest-' || lower(v_suffix), repeat('b', 64), auth.uid()
  );

  UPDATE public.legal_act_versions
  SET is_published = true, published_at = now(), published_by = auth.uid()
  WHERE id = v_version;

  v_result := ROW(
    v_act, p_tenant, v_title, v_short_title, v_jurisdiction,
    nullif(btrim(coalesce(p_official_url, '')), ''),
    left(coalesce(p_description, ''), 4000),
    NULL::timestamp with time zone, v_act, 1, auth.uid()
  )::private.legal_selftest_law;
  RETURN v_result;
END $$;

REVOKE ALL ON FUNCTION private.legal_selftest_create_act(uuid, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TYPE private.legal_selftest_law FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION private.legal_selftest_create_act(uuid, text, text, text, text, text) IS
  'Nur für Selbsttests: legt in der zurückgerollten Untertransaktion einen veröffentlichten zentralen Rechtsakt an.';

-- ---------------------------------------------------------------------------
-- 6. Gesetzeskatalog: veröffentlichte zentrale Rechtsakte mit Wissensstand
-- ---------------------------------------------------------------------------

-- Die folgenden Funktionen ändern ihre Rückgabespalten (statt law_id jetzt
-- legal_act_id). PostgreSQL erlaubt das nicht per CREATE OR REPLACE; sie werden
-- deshalb vor dem Neuaufbau entfernt. Trigger-Funktionen sind ausgenommen.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = ANY (ARRAY[
        'law_catalog_list', 'law_catalog_pin_set',
        'knowledge_law_link_target', 'knowledge_law_link_create',
        'knowledge_law_link_update', 'knowledge_law_link_remove',
        'knowledge_law_link_assign_many',
        'knowledge_qa_create_question_with_law',
        'law_knowledge_list', 'law_provision_knowledge_list',
        'law_provision_knowledge_counts', 'law_chronology',
        'knowledge_qa_counts', 'knowledge_qa_topic_counts',
        'law_proceeding_link_create', 'law_proceeding_link_update',
        'law_proceeding_link_remove', 'law_proceeding_list',
        'law_proceeding_targets',
        'legal_corpus_admin_act_usage', 'legal_corpus_admin_act_delete',
        'legal_corpus_admin_act_purge',
        'knowledge_qa_manage', 'knowledge_qa_list'
      ])
  LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %s CASCADE', r.signature);
  END LOOP;
END $$;

-- Die Katalogliste zeigt ausschließlich den bereitgestellten Rechtsbestand.
-- Ein Büro kann nichts anlegen; es sieht und nutzt, was der Super-Admin
-- veröffentlicht hat. Wissens- und Offen-Zähler bleiben mandantenbezogen.
CREATE OR REPLACE FUNCTION public.law_catalog_list(
  p_tenant uuid,
  p_query text DEFAULT '',
  p_pinned boolean DEFAULT false,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
) RETURNS TABLE(items jsonb, total_count bigint)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_pattern text;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF length(v_query) > 100 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Suche darf höchstens 100 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF v_query <> '' THEN
    v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  END IF;

  RETURN QUERY
  WITH visible AS (
    SELECT
      a.id,
      p_tenant AS tenant_id,
      a.title,
      a.short_title,
      a.official_abbreviation,
      a.jurisdiction,
      a.source_url AS official_url,
      a.official_reference,
      a.description,
      a.created_at,
      a.updated_at,
      a.revision,
      'central'::text AS catalog_kind,
      a.id AS legal_act_id,
      EXISTS (
        SELECT 1
        FROM public.law_catalog_pins pin
        WHERE pin.tenant_id = p_tenant
          AND pin.user_id = auth.uid()
          AND pin.legal_act_id = a.id
      ) AS pinned
    FROM public.legal_acts a
    WHERE a.archived_at IS NULL
      AND EXISTS (
        SELECT 1
        FROM public.legal_act_versions v
        WHERE v.act_id = a.id AND v.is_published
      )
      AND (
        v_query = ''
        OR a.title ILIKE v_pattern
        OR a.short_title ILIKE v_pattern
        OR coalesce(a.official_abbreviation, '') ILIKE v_pattern
      )
  ), counted AS (
    SELECT
      visible.*,
      (
        SELECT count(DISTINCT q.id)
        FROM public.knowledge_law_links l
        JOIN public.knowledge_questions q
          ON q.id = l.question_id AND q.tenant_id = l.tenant_id
        WHERE l.tenant_id = p_tenant
          AND l.legal_act_id = visible.id
          AND l.superseded_at IS NULL
          AND q.archived_at IS NULL
      ) AS knowledge_count,
      (
        SELECT count(DISTINCT q.id)
        FROM public.knowledge_law_links l
        JOIN public.knowledge_questions q
          ON q.id = l.question_id AND q.tenant_id = l.tenant_id
        WHERE l.tenant_id = p_tenant
          AND l.legal_act_id = visible.id
          AND l.superseded_at IS NULL
          AND q.archived_at IS NULL
          AND q.answered_at IS NULL
      ) AS open_count
    FROM visible
  ), scoped AS (
    SELECT counted.*
    FROM counted
    WHERE NOT coalesce(p_pinned, false) OR counted.pinned
  ), page AS (
    SELECT scoped.*
    FROM scoped
    ORDER BY pinned DESC, lower(title), id
    LIMIT v_limit OFFSET v_offset
  )
  SELECT
    coalesce((
      SELECT jsonb_agg(to_jsonb(page) ORDER BY pinned DESC, lower(title), id)
      FROM page
    ), '[]'::jsonb),
    (SELECT count(*) FROM scoped);
END $$;

ALTER FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_catalog_list(uuid, text, boolean, integer, integer) IS
  'Listet veröffentlichte zentrale Rechtsakte mit mandantenbezogenen Wissens- und Offen-Zählern; optional nur angepinnte Einträge.';

DROP FUNCTION IF EXISTS public.laws_list(uuid, text, text, integer, integer, text);
DROP FUNCTION IF EXISTS public.laws_list(uuid, text, text, integer, integer);

-- Anpinnen bleibt eine persönliche Lesehilfe und hängt direkt am Rechtsakt.
DROP FUNCTION IF EXISTS public.law_catalog_pin_set(uuid, uuid, uuid, boolean);

CREATE OR REPLACE FUNCTION public.law_catalog_pin_set(
  p_tenant uuid,
  p_legal_act uuid,
  p_pinned boolean DEFAULT true
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF p_legal_act IS NULL THEN
    RAISE EXCEPTION 'Bitte einen Rechtsakt angeben.' USING ERRCODE = '22023';
  END IF;
  IF p_pinned IS NULL THEN
    RAISE EXCEPTION 'Der Pin-Status fehlt.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.legal_acts a WHERE a.id = p_legal_act) THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;

  IF p_pinned AND NOT EXISTS (
    SELECT 1
    FROM public.legal_acts a
    JOIN public.legal_act_versions v ON v.act_id = a.id
    WHERE a.id = p_legal_act
      AND a.archived_at IS NULL
      AND v.is_published
  ) THEN
    RAISE EXCEPTION 'Die zentrale Vorschrift hat keine veröffentlichte Fassung.' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.law_catalog_pins pin
  WHERE pin.tenant_id = p_tenant
    AND pin.user_id = v_actor
    AND pin.legal_act_id = p_legal_act;

  IF p_pinned THEN
    INSERT INTO public.law_catalog_pins(tenant_id, user_id, legal_act_id)
    VALUES (p_tenant, v_actor, p_legal_act);
  END IF;

  RETURN jsonb_build_object('pinned', p_pinned, 'legal_act_id', p_legal_act);
END $$;

ALTER FUNCTION public.law_catalog_pin_set(uuid, uuid, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_catalog_pin_set(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_catalog_pin_set(uuid, uuid, boolean) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_catalog_pin_set(uuid, uuid, boolean) IS
  'Setzt oder entfernt die persönliche Anpinn-Markierung eines zentralen Rechtsakts im gewählten Büro.';

-- ---------------------------------------------------------------------------
-- 7. Wissensbezüge: veröffentlichte zentrale Rechtsakte als einziger Bezug
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.knowledge_law_link_target(
  p_legal_act uuid
) RETURNS public.legal_acts
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
BEGIN
  IF p_legal_act IS NULL THEN
    RAISE EXCEPTION 'Bitte ein Gesetz auswählen.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_act FROM public.legal_acts WHERE id = p_legal_act;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.legal_act_versions v
    WHERE v.act_id = p_legal_act AND v.is_published
  ) THEN
    RAISE EXCEPTION 'Für dieses Gesetz ist keine veröffentlichte Fassung verfügbar.' USING ERRCODE = '22023';
  END IF;
  RETURN v_act;
END $$;

REVOKE ALL ON FUNCTION public.knowledge_law_link_target(uuid) FROM PUBLIC, anon, authenticated;
COMMENT ON FUNCTION public.knowledge_law_link_target(uuid) IS
  'Interner Auflöser: prüft, dass ein Gesetz ein veröffentlichter zentraler Rechtsakt ist.';

CREATE OR REPLACE FUNCTION public.knowledge_law_link_create(
  p_question uuid,
  p_law uuid,
  p_expected_revision integer,
  p_provision_reference text DEFAULT NULL,
  p_legal_as_of date DEFAULT NULL,
  p_legal_provision uuid DEFAULT NULL,
  p_legal_provision_version uuid DEFAULT NULL
) RETURNS public.knowledge_law_links
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  q public.knowledge_questions;
  v_act public.legal_acts;
  v_provision text := nullif(btrim(coalesce(p_provision_reference, '')), '');
  v_result public.knowledge_law_links;
BEGIN
  SELECT * INTO q
  FROM public.knowledge_questions
  WHERE id = p_question
  FOR UPDATE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(q.tenant_id, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;
  IF q.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Die Frage wurde inzwischen geändert.' USING ERRCODE = 'PT409';
  END IF;
  IF q.archived_at IS NOT NULL OR q.merged_into IS NOT NULL THEN
    RAISE EXCEPTION 'Gesetzeszuordnungen gehören zu einer aktiven Wissensfrage.' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Die Normangabe darf höchstens 200 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  v_act := public.knowledge_law_link_target(p_law);
  IF v_act.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archivierte Gesetze können nicht neu zugeordnet werden.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.knowledge_law_links (
    tenant_id, legal_act_id, question_id, provision_reference, legal_as_of,
    legal_provision_id, legal_provision_version_id, created_by
  ) VALUES (
    q.tenant_id, v_act.id, q.id, v_provision, p_legal_as_of,
    p_legal_provision, p_legal_provision_version, auth.uid()
  )
  RETURNING * INTO v_result;

  UPDATE public.knowledge_questions
  SET revision = revision + 1,
      metadata_revision = metadata_revision + 1,
      metadata_event = 'law_link_created',
      metadata_note = NULL,
      updated_at = now(),
      updated_by = auth.uid()
  WHERE id = q.id;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Diese Gesetzeszuordnung existiert bereits.' USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.knowledge_law_link_create(uuid, uuid, integer, text, date, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_law_link_create(uuid, uuid, integer, text, date, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_law_link_create(uuid, uuid, integer, text, date, uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.knowledge_law_link_update(
  p_link uuid,
  p_expected_revision integer,
  p_law uuid,
  p_provision_reference text DEFAULT NULL,
  p_legal_as_of date DEFAULT NULL,
  p_legal_provision uuid DEFAULT NULL,
  p_legal_provision_version uuid DEFAULT NULL
) RETURNS public.knowledge_law_links
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_link public.knowledge_law_links;
  q public.knowledge_questions;
  v_act public.legal_acts;
  v_provision text := nullif(btrim(coalesce(p_provision_reference, '')), '');
  v_result public.knowledge_law_links;
BEGIN
  SELECT * INTO v_link
  FROM public.knowledge_law_links
  WHERE id = p_link
  FOR UPDATE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_link.tenant_id, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO q
  FROM public.knowledge_questions
  WHERE id = v_link.question_id AND tenant_id = v_link.tenant_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;
  IF q.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Die Frage wurde inzwischen geändert.' USING ERRCODE = 'PT409';
  END IF;
  IF v_link.superseded_at IS NOT NULL THEN
    RAISE EXCEPTION 'Diese Zuordnung wurde beim Zusammenführen in die Zielfrage übernommen und ist nur noch im Verlauf sichtbar.' USING ERRCODE = '22023';
  END IF;
  IF q.archived_at IS NOT NULL OR q.merged_into IS NOT NULL THEN
    RAISE EXCEPTION 'Gesetzeszuordnungen gehören zu einer aktiven Wissensfrage.' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Die Normangabe darf höchstens 200 Zeichen lang sein und darf keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  v_act := public.knowledge_law_link_target(p_law);
  IF v_act.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archivierte Gesetze können nicht neu zugeordnet werden.' USING ERRCODE = '22023';
  END IF;

  IF v_link.legal_act_id = v_act.id
     AND v_link.provision_reference IS NOT DISTINCT FROM v_provision
     AND v_link.legal_as_of IS NOT DISTINCT FROM p_legal_as_of
     AND v_link.legal_provision_id IS NOT DISTINCT FROM p_legal_provision
     AND v_link.legal_provision_version_id IS NOT DISTINCT FROM p_legal_provision_version THEN
    RETURN v_link;
  END IF;

  UPDATE public.knowledge_law_links
  SET legal_act_id = v_act.id,
      provision_reference = v_provision,
      legal_as_of = p_legal_as_of,
      legal_provision_id = p_legal_provision,
      legal_provision_version_id = p_legal_provision_version
  WHERE id = v_link.id
  RETURNING * INTO v_result;

  UPDATE public.knowledge_questions
  SET revision = revision + 1,
      metadata_revision = metadata_revision + 1,
      metadata_event = 'law_link_updated',
      metadata_note = NULL,
      updated_at = now(),
      updated_by = auth.uid()
  WHERE id = q.id;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Diese Gesetzeszuordnung existiert bereits.' USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.knowledge_law_link_update(uuid, integer, uuid, text, date, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_law_link_update(uuid, integer, uuid, text, date, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_law_link_update(uuid, integer, uuid, text, date, uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.knowledge_law_link_remove(
  p_link uuid,
  p_expected_revision integer
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_link public.knowledge_law_links;
  q public.knowledge_questions;
BEGIN
  SELECT * INTO v_link
  FROM public.knowledge_law_links
  WHERE id = p_link
  FOR UPDATE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_link.tenant_id, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO q
  FROM public.knowledge_questions
  WHERE id = v_link.question_id AND tenant_id = v_link.tenant_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;
  IF q.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Die Frage wurde inzwischen geändert.' USING ERRCODE = 'PT409';
  END IF;
  IF v_link.superseded_at IS NOT NULL THEN
    RAISE EXCEPTION 'Diese Zuordnung wurde beim Zusammenführen in die Zielfrage übernommen und ist nur noch im Verlauf sichtbar.' USING ERRCODE = '22023';
  END IF;
  IF q.archived_at IS NOT NULL OR q.merged_into IS NOT NULL THEN
    RAISE EXCEPTION 'Gesetzeszuordnungen gehören zu einer aktiven Wissensfrage.' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.knowledge_law_links WHERE id = v_link.id;

  UPDATE public.knowledge_questions
  SET revision = revision + 1,
      metadata_revision = metadata_revision + 1,
      metadata_event = 'law_link_removed',
      metadata_note = NULL,
      updated_at = now(),
      updated_by = auth.uid()
  WHERE id = q.id;
END $$;

ALTER FUNCTION public.knowledge_law_link_remove(uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_law_link_remove(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_law_link_remove(uuid, integer) TO authenticated, service_role;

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
  v_act public.legal_acts;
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

  v_act := public.knowledge_law_link_target(p_law);
  IF v_act.archived_at IS NOT NULL THEN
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
      tenant_id, legal_act_id, question_id, provision_reference,
      legal_as_of, legal_provision_id, legal_provision_version_id, created_by
    ) VALUES (
      v_tenant, v_act.id, v_question.id, v_provision, p_legal_as_of,
      p_legal_provision, p_legal_provision_version, auth.uid()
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

ALTER FUNCTION public.knowledge_law_link_assign_many(uuid, uuid[], text, date, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_law_link_assign_many(uuid, uuid[], text, date, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_law_link_assign_many(uuid, uuid[], text, date, uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.knowledge_law_link_validate_provision()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_provision public.legal_provisions;
  v_version public.legal_provision_versions;
BEGIN
  IF NEW.legal_act_id IS NULL THEN
    RAISE EXCEPTION 'Wissensbezug ohne Gesetz.'
      USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.legal_acts a WHERE a.id = NEW.legal_act_id) THEN
    RAISE EXCEPTION 'Rechtsakt nicht verfügbar.' USING ERRCODE = '42501';
  END IF;

  IF NEW.legal_provision_version_id IS NOT NULL
     AND NEW.legal_provision_id IS NULL THEN
    SELECT provision_id INTO NEW.legal_provision_id
    FROM public.legal_provision_versions
    WHERE id = NEW.legal_provision_version_id;
  END IF;

  -- Reine Freitextbezüge brauchen keine Normauflösung.
  IF NEW.legal_provision_id IS NULL THEN
    IF NEW.legal_provision_version_id IS NOT NULL THEN
      RAISE EXCEPTION 'Die Normfassung gehört zu keiner dauerhaften Norm.'
        USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.legal_provision_version_id IS NOT NULL THEN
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
    IF v_version.act_id <> NEW.legal_act_id THEN
      RAISE EXCEPTION 'Normfassung und Gesetz gehören nicht zum selben Rechtsakt.'
        USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.legal_act_versions av
      WHERE av.id = v_version.act_version_id
        AND av.act_id = NEW.legal_act_id
        AND av.is_published
    ) THEN
      RAISE EXCEPTION 'Nur veröffentlichte Normfassungen dürfen referenziert werden.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT p.* INTO v_provision
  FROM public.legal_provisions p
  WHERE p.id = NEW.legal_provision_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die dauerhafte Normidentität existiert nicht.'
      USING ERRCODE = '23503';
  END IF;
  IF v_provision.act_id <> NEW.legal_act_id THEN
    RAISE EXCEPTION 'Norm und Gesetz gehören nicht zum selben Rechtsakt.'
      USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END $$;

ALTER FUNCTION public.knowledge_law_link_validate_provision() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_law_link_validate_provision() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.knowledge_law_links_enforce_limit()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_active integer;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended('knowledge-law-links:' || NEW.question_id::text, 0)
  );
  IF EXISTS (
    SELECT 1 FROM public.knowledge_law_links
    WHERE tenant_id = NEW.tenant_id
      AND question_id = NEW.question_id
      AND legal_act_id = NEW.legal_act_id
      AND provision_reference IS NOT DISTINCT FROM NEW.provision_reference
      AND legal_as_of IS NOT DISTINCT FROM NEW.legal_as_of
      AND legal_provision_id IS NOT DISTINCT FROM NEW.legal_provision_id
      AND legal_provision_version_id IS NOT DISTINCT FROM NEW.legal_provision_version_id
  ) THEN
    RETURN NEW;
  END IF;
  SELECT count(*) INTO v_active
  FROM public.knowledge_law_links
  WHERE tenant_id = NEW.tenant_id
    AND question_id = NEW.question_id
    AND superseded_at IS NULL;
  IF v_active >= 100 THEN
    RAISE EXCEPTION 'Ein Wissenseintrag kann höchstens 100 Gesetzesbezüge tragen. Bitte zuerst Bezüge entfernen.'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION public.knowledge_law_links_enforce_limit() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_law_links_enforce_limit() FROM PUBLIC, anon, authenticated;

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
  v_act public.legal_acts;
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

  v_act := public.knowledge_law_link_target(p_law);
  IF v_act.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archivierte Gesetze können nicht neu zugeordnet werden.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.knowledge_questions (
    tenant_id, title, description, assigned_to, created_by, updated_by
  ) VALUES (
    p_tenant, btrim(p_title), coalesce(p_description, ''), p_assigned_to, auth.uid(), auth.uid()
  )
  RETURNING * INTO result;

  INSERT INTO public.knowledge_law_links (
    tenant_id, legal_act_id, question_id, provision_reference,
    legal_as_of, legal_provision_id, legal_provision_version_id, created_by
  ) VALUES (
    result.tenant_id, v_act.id, result.id, v_provision, p_legal_as_of,
    p_legal_provision, p_legal_provision_version, auth.uid()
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

ALTER FUNCTION public.knowledge_qa_create_question_with_law(uuid, text, text, uuid, uuid, text, date, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_qa_create_question_with_law(uuid, text, text, uuid, uuid, text, date, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_qa_create_question_with_law(uuid, text, text, uuid, uuid, text, date, uuid, uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.knowledge_qa_create_question_with_law(uuid, text, text, uuid, uuid, text, date, uuid, uuid) IS
  'Legt eine mandantenbezogene Wissensfrage mit Bezug auf einen veröffentlichten zentralen Rechtsakt atomar an.';
-- ---------------------------------------------------------------------------
-- 8. Wissen, Normzähler und Chronik direkt am zentralen Rechtsakt
-- ---------------------------------------------------------------------------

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
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.legal_acts a WHERE a.id = p_law) THEN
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
          AND l.legal_act_id = p_law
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
          AND l.legal_act_id = p_law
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

ALTER FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_knowledge_list(uuid, uuid, integer, integer, text, text, text) IS
  'Sichtbares Bürowissen zu einem zentralen Rechtsakt, serverseitig gefiltert und paginiert.';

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
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF p_provision IS NULL THEN
    RAISE EXCEPTION 'Für die Wissensliste fehlt die Norm.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.legal_acts a WHERE a.id = p_law) THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.legal_provisions p
    WHERE p.id = p_provision AND p.act_id = p_law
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
      AND pv.act_id = p_law
      AND av.act_id = p_law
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
      AND l.legal_act_id = p_law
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
              AND l.legal_act_id = p_law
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

ALTER FUNCTION public.law_provision_knowledge_list(uuid, uuid, uuid, uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_knowledge_list(uuid, uuid, uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_knowledge_list(uuid, uuid, uuid, uuid, integer) TO authenticated, service_role;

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
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.legal_acts a WHERE a.id = p_law) THEN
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
    AND l.legal_act_id = p_law
    AND l.legal_provision_id IS NOT NULL
    AND l.superseded_at IS NULL
    AND q.archived_at IS NULL
  GROUP BY l.legal_provision_id
  ORDER BY l.legal_provision_id;
END $$;

ALTER FUNCTION public.law_provision_knowledge_counts(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_provision_knowledge_counts(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_provision_knowledge_counts(uuid, uuid) TO authenticated, service_role;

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
  v_act public.legal_acts;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für die Gesetzeschronik.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_act FROM public.legal_acts WHERE id = p_law;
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
        WHEN p.pdf_url ~* '^https://www\.landtag-bw\.de/' THEN p.pdf_url
        WHEN p.dokument_url ~* '^https://www\.landtag-bw\.de/' THEN p.dokument_url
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
      AND lp.legal_act_id = p_law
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
      AND kl.legal_act_id = p_law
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
          WHERE entry ->> 'legal_act_id' = p_law::text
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
          AND coalesce(e.snapshot -> 'law_links', '[]'::jsonb)
            @> jsonb_build_array(jsonb_build_object('legal_act_id', p_law))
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
          'answer_short', page.answer_short
        )
        ORDER BY page.event_at DESC NULLS LAST, page.kind, page.id
      )
      FROM page
    ), '[]'::jsonb),
    (SELECT count(*) FROM filtered);
END $$;

ALTER FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_chronology(uuid, uuid, text, date, date, text, integer, integer) IS
  'Chronik eines zentralen Rechtsakts aus mandantenbezogenen PARLIS-Zuordnungen und Wissensereignissen.';

CREATE OR REPLACE FUNCTION public.knowledge_qa_counts(
  p_tenant uuid,
  p_law uuid DEFAULT NULL
) RETURNS TABLE(answers bigint, open bigint, mine bigint, assigned bigint, review bigint)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
 SELECT count(*) FILTER(WHERE q.answered_at IS NOT NULL),count(*) FILTER(WHERE q.answered_at IS NULL),
 count(*) FILTER(WHERE q.created_by=auth.uid() OR EXISTS(SELECT 1 FROM knowledge_question_events e WHERE e.tenant_id=p_tenant AND e.actor_id=auth.uid() AND e.event_type='answer_changed' AND e.question_id=q.id)),
 count(*) FILTER(WHERE q.assigned_to=auth.uid()),
 count(*) FILTER(WHERE knowledge_qa_can_access(p_tenant,'knowledge.verify') AND q.answered_at IS NOT NULL AND (q.review_status='needs_review' OR q.review_due_at<=now()))
 FROM knowledge_questions q
 WHERE q.tenant_id=p_tenant AND q.archived_at IS NULL
   AND (
     p_law IS NULL OR EXISTS (
       SELECT 1 FROM knowledge_law_links l
       WHERE l.tenant_id=q.tenant_id AND l.question_id=q.id
         AND l.legal_act_id=p_law AND l.superseded_at IS NULL
     )
   );
$$;

CREATE OR REPLACE FUNCTION public.knowledge_qa_topic_counts(
  p_tenant uuid,
  p_law uuid DEFAULT NULL
) RETURNS TABLE(id uuid, name text, count bigint)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT t.id, t.label AS name, count(*)::bigint
  FROM public.knowledge_question_topics qt
  JOIN public.topics t
    ON t.id = qt.topic_id AND t.tenant_id = qt.tenant_id
  JOIN public.knowledge_questions q
    ON q.id = qt.question_id AND q.tenant_id = qt.tenant_id
  WHERE t.tenant_id = p_tenant AND q.archived_at IS NULL
    AND (
      p_law IS NULL OR EXISTS (
        SELECT 1 FROM public.knowledge_law_links l
        WHERE l.tenant_id = q.tenant_id AND l.question_id = q.id
          AND l.legal_act_id = p_law AND l.superseded_at IS NULL
      )
    )
  GROUP BY t.id, t.label
  ORDER BY count(*) DESC, lower(t.label), t.id
  LIMIT 6;
$$;

ALTER FUNCTION public.knowledge_qa_counts(uuid, uuid) OWNER TO postgres;
ALTER FUNCTION public.knowledge_qa_topic_counts(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_qa_counts(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_qa_topic_counts(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_qa_counts(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.knowledge_qa_topic_counts(uuid, uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.knowledge_qa_counts(uuid, uuid) IS
  'Zählt sichtbare Wissenseinträge je Ansicht; mit p_law nur Einträge mit aktivem Bezug zu diesem zentralen Rechtsakt.';
COMMENT ON FUNCTION public.knowledge_qa_topic_counts(uuid, uuid) IS
  'Häufige Themen sichtbarer Wissenseinträge; mit p_law auf den zentralen Rechtsakt begrenzt.';

-- Wissensereignisse halten den Zustand inklusive der Gesetzesbezüge fest.
-- Der Snapshot nennt nur noch den zentralen Rechtsakt; ein mandantenbezogener
-- Gesetzestitel existiert nicht mehr.
CREATE OR REPLACE FUNCTION public.knowledge_qa_record_event() RETURNS "trigger"
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE event_name text;
BEGIN
  IF TG_OP='INSERT' THEN event_name:='question_created';
  ELSIF NEW.metadata_revision IS DISTINCT FROM OLD.metadata_revision THEN event_name:=NEW.metadata_event;
  ELSIF NEW.merged_into IS DISTINCT FROM OLD.merged_into THEN event_name:='question_merged';
  ELSIF NEW.archived_at IS DISTINCT FROM OLD.archived_at THEN event_name:='question_archived';
  ELSIF NEW.title IS DISTINCT FROM OLD.title OR NEW.description IS DISTINCT FROM OLD.description THEN event_name:='question_edited';
  ELSIF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN event_name:='assignee_changed';
  ELSIF NEW.answer_revision IS DISTINCT FROM OLD.answer_revision THEN event_name:='answer_changed';
  ELSIF NEW.verified_at IS DISTINCT FROM OLD.verified_at AND NEW.review_status='verified' THEN event_name:='verified';
  ELSIF NEW.review_status='needs_review' THEN event_name:='review_requested';
  ELSE event_name:='assignee_changed'; END IF;
  INSERT INTO knowledge_question_events(tenant_id,question_id,revision,event_type,actor_id,snapshot)
  VALUES(NEW.tenant_id,NEW.id,NEW.revision,event_name,coalesce(auth.uid(),NEW.updated_by),
    (to_jsonb(NEW)-'search_vector'-'title_search_vector'-'tag_search_text') || jsonb_build_object(
      'tags', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.name) ORDER BY lower(t.name),t.id),'[]'::jsonb) FROM knowledge_question_tags qt JOIN knowledge_tags t ON t.id=qt.tag_id AND t.tenant_id=qt.tenant_id WHERE qt.question_id=NEW.id),
      'attachments', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'file_name',a.file_name,'file_size',a.file_size)), '[]'::jsonb) FROM knowledge_question_attachments a WHERE a.question_id=NEW.id AND a.state='ready'),
      'law_links', (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'id',l.id,
          'legal_act_id',l.legal_act_id,
          'legal_act_title',la.title,
          'legal_act_short_title',la.short_title,
          'provision_reference',l.provision_reference,
          'legal_as_of',l.legal_as_of,
          'legal_provision_id',l.legal_provision_id,
          'legal_provision_version_id',l.legal_provision_version_id,
          'provision_label',coalesce(pv.label,p.canonical_key),
          'provision_heading',pv.heading,
          'version_label',av.version_label,
          'superseded_at',l.superseded_at,
          'superseded_by_link_id',l.superseded_by_link_id,
          'transferred_from_link_id',l.transferred_from_link_id
        ) ORDER BY lower(la.short_title),l.id),'[]'::jsonb)
        FROM knowledge_law_links l
        JOIN legal_acts la ON la.id=l.legal_act_id
        LEFT JOIN legal_provisions p ON p.id=l.legal_provision_id
        LEFT JOIN legal_provision_versions pv ON pv.id=l.legal_provision_version_id
        LEFT JOIN legal_act_versions av ON av.id=pv.act_version_id
        WHERE l.question_id=NEW.id AND l.tenant_id=NEW.tenant_id)
    ));
  RETURN NEW;
END $$;

ALTER FUNCTION public.knowledge_qa_record_event() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_qa_record_event() FROM PUBLIC, anon, authenticated;
-- ---------------------------------------------------------------------------
-- 9. Parlamentarische Vorgänge und Chronik am zentralen Rechtsakt
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.law_proceedings_record_event() RETURNS "trigger"
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_row public.law_proceedings;
  v_event text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_row := NEW;
    v_event := 'created';
  ELSIF TG_OP = 'UPDATE' THEN
    v_row := NEW;
    v_event := 'updated';
  ELSE
    v_row := OLD;
    v_event := 'removed';
  END IF;

  INSERT INTO public.law_proceeding_events (
    tenant_id, link_id, legal_act_id, legislature, vorgangs_id, relation_type,
    event_type, revision, actor_id, snapshot
  ) VALUES (
    v_row.tenant_id, v_row.id, v_row.legal_act_id, v_row.legislature, v_row.vorgangs_id,
    v_row.relation_type, v_event, v_row.revision,
    coalesce(auth.uid(), v_row.updated_by, v_row.created_by),
    to_jsonb(v_row)
  );

  RETURN v_row;
END $$;

ALTER FUNCTION public.law_proceedings_record_event() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_proceedings_record_event() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.law_proceeding_link_create(
  p_tenant uuid,
  p_law uuid,
  p_legislature smallint,
  p_vorgangs_id text,
  p_relation_type text,
  p_provision_reference text DEFAULT NULL,
  p_note text DEFAULT NULL
) RETURNS public.law_proceedings
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_vorgangs_id text := coalesce(p_vorgangs_id, '');
  v_relation_type text := btrim(coalesce(p_relation_type, ''));
  v_provision text := nullif(btrim(coalesce(p_provision_reference, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_act public.legal_acts;
  v_result public.law_proceedings;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;

  IF p_legislature IS NULL OR p_legislature <= 0 THEN
    RAISE EXCEPTION 'Ungültige Wahlperiode.' USING ERRCODE = '22023';
  END IF;
  -- PARLIS-IDs werden nicht normalisiert: die Zuordnung muss exakt auf den
  -- importierten Vorgang zeigen.
  IF v_vorgangs_id = ''
     OR v_vorgangs_id <> btrim(v_vorgangs_id)
     OR length(v_vorgangs_id) > 100
     OR v_vorgangs_id ~ '[[:cntrl:]]'
  THEN
    RAISE EXCEPTION 'Die Vorgangs-ID muss 1–100 Zeichen lang, getrimmt und ohne Steuerzeichen sein.' USING ERRCODE = '22023';
  END IF;
  IF v_relation_type NOT IN (
    'gesetzentwurf',
    'aenderungsantrag',
    'parlamentarische_anfrage',
    'antrag',
    'stellungnahme',
    'umsetzung_evaluation',
    'sonstiger_bezug'
  ) THEN
    RAISE EXCEPTION 'Unbekannter Beziehungstyp.' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Der Normbezug darf höchstens 200 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF v_note IS NOT NULL AND (
    length(v_note) > 2000 OR v_note ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Die Notiz darf höchstens 2000 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_act
  FROM public.legal_acts
  WHERE id = p_law
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF v_act.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archivierte Gesetze erhalten keine neuen Vorgangszuordnungen.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.parlis_proceedings p
    WHERE p.legislature = p_legislature
      AND p.vorgangs_id = v_vorgangs_id
  ) THEN
    RAISE EXCEPTION 'Der PARLIS-Vorgang existiert in dieser Wahlperiode nicht.' USING ERRCODE = '23503';
  END IF;

  INSERT INTO public.law_proceedings (
    tenant_id, legal_act_id, legislature, vorgangs_id, relation_type,
    provision_reference, note, created_by, updated_by
  ) VALUES (
    p_tenant, v_act.id, p_legislature, v_vorgangs_id, v_relation_type,
    v_provision, v_note, auth.uid(), auth.uid()
  )
  RETURNING * INTO v_result;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Dieser Vorgang ist dem Gesetz bereits mit diesem Beziehungstyp zugeordnet.' USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.law_proceeding_link_create(uuid, uuid, smallint, text, text, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_proceeding_link_create(uuid, uuid, smallint, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_proceeding_link_create(uuid, uuid, smallint, text, text, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.law_proceeding_link_update(
  p_link uuid,
  p_expected_revision integer,
  p_relation_type text,
  p_provision_reference text DEFAULT NULL,
  p_note text DEFAULT NULL
) RETURNS public.law_proceedings
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_link public.law_proceedings;
  v_relation_type text := btrim(coalesce(p_relation_type, ''));
  v_provision text := nullif(btrim(coalesce(p_provision_reference, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_result public.law_proceedings;
BEGIN
  SELECT * INTO v_link
  FROM public.law_proceedings
  WHERE id = p_link
  FOR UPDATE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_link.tenant_id, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;
  IF v_link.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Die Vorgangszuordnung wurde inzwischen geändert.' USING ERRCODE = 'PT409';
  END IF;

  IF v_relation_type NOT IN (
    'gesetzentwurf',
    'aenderungsantrag',
    'parlamentarische_anfrage',
    'antrag',
    'stellungnahme',
    'umsetzung_evaluation',
    'sonstiger_bezug'
  ) THEN
    RAISE EXCEPTION 'Unbekannter Beziehungstyp.' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Der Normbezug darf höchstens 200 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF v_note IS NOT NULL AND (
    length(v_note) > 2000 OR v_note ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Die Notiz darf höchstens 2000 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  IF v_link.relation_type = v_relation_type
     AND v_link.provision_reference IS NOT DISTINCT FROM v_provision
     AND v_link.note IS NOT DISTINCT FROM v_note THEN
    RETURN v_link;
  END IF;

  UPDATE public.law_proceedings
  SET relation_type = v_relation_type,
      provision_reference = v_provision,
      note = v_note,
      updated_by = auth.uid(),
      updated_at = now(),
      revision = revision + 1
  WHERE id = v_link.id
  RETURNING * INTO v_result;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Dieser Vorgang ist dem Gesetz bereits mit diesem Beziehungstyp zugeordnet.' USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.law_proceeding_link_update(uuid, integer, text, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_proceeding_link_update(uuid, integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_proceeding_link_update(uuid, integer, text, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.law_proceeding_link_remove(
  p_link uuid,
  p_expected_revision integer
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_link public.law_proceedings;
BEGIN
  SELECT * INTO v_link
  FROM public.law_proceedings
  WHERE id = p_link
  FOR UPDATE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_link.tenant_id, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;
  IF v_link.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Die Vorgangszuordnung wurde inzwischen geändert.' USING ERRCODE = 'PT409';
  END IF;

  DELETE FROM public.law_proceedings WHERE id = v_link.id;
END $$;

ALTER FUNCTION public.law_proceeding_link_remove(uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_proceeding_link_remove(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_proceeding_link_remove(uuid, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.law_proceeding_list(
  p_tenant uuid,
  p_law uuid,
  p_legislature smallint DEFAULT NULL,
  p_relation_type text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
) RETURNS TABLE(
  items jsonb,
  total_count bigint,
  visible_count bigint,
  legislature_counts jsonb,
  relation_counts jsonb
)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_relation text := nullif(btrim(coalesce(p_relation_type, '')), '');
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  -- Nicht vorhandene Gesetze liefern denselben Fehler wie fremde Einträge.
  IF NOT EXISTS (
    SELECT 1 FROM public.legal_acts a WHERE a.id = p_law
  ) THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF p_legislature IS NOT NULL AND (p_legislature <= 0 OR p_legislature > 999) THEN
    RAISE EXCEPTION 'Ungültige Wahlperiode.' USING ERRCODE = '22023';
  END IF;
  IF v_relation IS NOT NULL AND v_relation NOT IN (
    'gesetzentwurf',
    'aenderungsantrag',
    'parlamentarische_anfrage',
    'antrag',
    'stellungnahme',
    'umsetzung_evaluation',
    'sonstiger_bezug'
  ) THEN
    RAISE EXCEPTION 'Unbekannter Beziehungstyp.' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH visible AS (
    SELECT
      lp.id,
      lp.tenant_id,
      lp.legal_act_id,
      lp.legislature,
      lp.vorgangs_id,
      lp.relation_type,
      lp.provision_reference,
      lp.note,
      lp.created_by,
      lp.updated_by,
      lp.created_at,
      lp.updated_at,
      lp.revision,
      p.titel,
      p.drucksache,
      p.vorgangstyp,
      p.datum,
      p.urheber,
      p.ressort,
      p.deskriptoren,
      p.pdf_url,
      p.dokument_url
    FROM public.law_proceedings lp
    JOIN public.parlis_proceedings p
      ON p.legislature = lp.legislature
     AND p.vorgangs_id = lp.vorgangs_id
    WHERE lp.tenant_id = p_tenant
      AND lp.legal_act_id = p_law
  ), filtered AS (
    SELECT *
    FROM visible
    WHERE (p_legislature IS NULL OR visible.legislature = p_legislature)
      AND (v_relation IS NULL OR visible.relation_type = v_relation)
  ), page AS (
    SELECT *
    FROM filtered
    ORDER BY datum DESC NULLS LAST, legislature DESC, vorgangs_id, id
    LIMIT v_limit OFFSET v_offset
  )
  SELECT
    coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', page.id,
          'tenant_id', page.tenant_id,
          'legal_act_id', page.legal_act_id,
          'legislature', page.legislature,
          'vorgangs_id', page.vorgangs_id,
          'relation_type', page.relation_type,
          'provision_reference', page.provision_reference,
          'note', page.note,
          'created_by', page.created_by,
          'updated_by', page.updated_by,
          'created_at', page.created_at,
          'updated_at', page.updated_at,
          'revision', page.revision,
          'proceeding', jsonb_build_object(
            'vorgangs_id', page.vorgangs_id,
            'legislature', page.legislature,
            'drucksache', page.drucksache,
            'titel', page.titel,
            'vorgangstyp', page.vorgangstyp,
            'datum', page.datum,
            'urheber', page.urheber,
            'ressort', page.ressort,
            'deskriptoren', page.deskriptoren,
            'url', CASE
              WHEN page.pdf_url ~* '^https://www\.landtag-bw\.de/' THEN page.pdf_url
              WHEN page.dokument_url ~* '^https://www\.landtag-bw\.de/' THEN page.dokument_url
            END,
            'deputies', coalesce((
              SELECT jsonb_agg(DISTINCT jsonb_build_array(d.profile_key, d.deputy_name))
              FROM public.parlis_deputy_profiles d
              WHERE d.legislature = page.legislature
                AND d.vorgangs_id = page.vorgangs_id
                AND d.profile_key IS NOT NULL
                AND d.deputy_name IS NOT NULL
            ), '[]'::jsonb)
          )
        )
        ORDER BY page.datum DESC NULLS LAST, page.legislature DESC, page.vorgangs_id, page.id
      )
      FROM page
    ), '[]'::jsonb),
    (SELECT count(*) FROM filtered),
    (SELECT count(*) FROM visible),
    (
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object('legislature', grouped.legislature, 'count', grouped.amount)
          ORDER BY grouped.legislature DESC
        ),
        '[]'::jsonb
      )
      FROM (
        SELECT visible.legislature, count(*) AS amount
        FROM visible
        GROUP BY visible.legislature
      ) grouped
    ),
    (
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object('relation_type', grouped.relation_type, 'count', grouped.amount)
          ORDER BY grouped.relation_type
        ),
        '[]'::jsonb
      )
      FROM (
        SELECT visible.relation_type, count(*) AS amount
        FROM visible
        GROUP BY visible.relation_type
      ) grouped
    );
END $$;

ALTER FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.law_proceeding_targets(
  p_tenant uuid,
  p_targets jsonb
) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_targets jsonb := coalesce(p_targets, '[]'::jsonb);
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für Gesetzesbezüge.' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(v_targets) <> 'array' THEN
    RAISE EXCEPTION 'Ungültige Vorgangsliste.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(v_targets) > 200 THEN
    RAISE EXCEPTION 'Zu viele Vorgänge auf einmal.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_targets) AS entry
    WHERE jsonb_typeof(entry) <> 'object'
      OR entry -> 'legislature' IS NULL
      OR entry -> 'vorgangs_id' IS NULL
      OR coalesce(jsonb_typeof(entry -> 'legislature'), '') <> 'number'
      OR coalesce(jsonb_typeof(entry -> 'vorgangs_id'), '') <> 'string'
      OR coalesce(entry ->> 'legislature', '') !~ '^[1-9][0-9]{0,2}$'
      OR coalesce(entry ->> 'vorgangs_id', '') = ''
      OR coalesce(entry ->> 'vorgangs_id', '') <> btrim(coalesce(entry ->> 'vorgangs_id', ''))
      OR length(coalesce(entry ->> 'vorgangs_id', '')) > 100
      OR coalesce(entry ->> 'vorgangs_id', '') ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Ungültige Vorgangsliste.' USING ERRCODE = '22023';
  END IF;

  RETURN coalesce((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', lp.id,
        'legal_act_id', lp.legal_act_id,
        'legislature', lp.legislature,
        'vorgangs_id', lp.vorgangs_id,
        'relation_type', lp.relation_type,
        'provision_reference', lp.provision_reference,
        'note', lp.note,
        'revision', lp.revision,
        'legal_act', jsonb_build_object(
          'id', a.id,
          'title', a.title,
          'short_title', a.short_title,
          'archived_at', a.archived_at
        )
      )
      ORDER BY a.title, lp.relation_type, lp.id
    )
    FROM public.law_proceedings lp
    JOIN public.legal_acts a
      ON a.id = lp.legal_act_id
    WHERE lp.tenant_id = p_tenant
      AND EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(v_targets) AS target(legislature smallint, vorgangs_id text)
        WHERE target.legislature = lp.legislature
          AND target.vorgangs_id = lp.vorgangs_id
      )
  ), '[]'::jsonb);
END $$;

ALTER FUNCTION public.law_proceeding_targets(uuid, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_proceeding_targets(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_proceeding_targets(uuid, jsonb) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 10. Super-Admin-Rechtsbestand: Nutzung und Löschung ohne lokale Akten
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_usage(p_act uuid)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_links integer := 0;
  v_tenants integer := 0;
  v_questions integer := 0;
  v_comments integer := 0;
  v_proceedings integer := 0;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.legal_acts WHERE id = p_act) THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift existiert nicht.' USING ERRCODE = '23503';
  END IF;

  SELECT count(DISTINCT l.id)::integer,
         count(DISTINCT l.tenant_id)::integer,
         count(DISTINCT l.question_id)::integer
  INTO v_links, v_tenants, v_questions
  FROM public.knowledge_law_links l
  WHERE l.legal_act_id = p_act;

  SELECT count(DISTINCT c.id)::integer INTO v_comments
  FROM public.knowledge_law_links l
  JOIN public.knowledge_question_comments c
    ON c.question_id = l.question_id AND c.tenant_id = l.tenant_id
  WHERE l.legal_act_id = p_act;

  SELECT count(*)::integer INTO v_proceedings
  FROM public.law_proceedings lp
  WHERE lp.legal_act_id = p_act;

  RETURN jsonb_build_object(
    'links', v_links,
    'tenants', v_tenants,
    'questions', v_questions,
    'comments', v_comments,
    'proceedings', v_proceedings
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_usage(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_usage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_usage(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_usage(uuid) IS
  'Zählt Wissensbezüge, betroffene Büros, Anmerkungen und Vorgänge eines zentralen Rechtsakts.';

-- Der frühere separate Löschpfad ist ersatzlos entfallen: endgültiges
-- Entfernen läuft ausschließlich über legal_corpus_admin_act_purge, damit
-- Wissensbezüge, Vorgänge und Audit-Historie nur an einer Stelle behandelt
-- werden.

CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_purge(
  p_act uuid,
  p_revision integer,
  p_acknowledge_usage boolean DEFAULT false
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
  v_usage jsonb;
  v_versions integer := 0;
  v_provisions integer := 0;
  v_provision_versions integer := 0;
  v_links_released integer := 0;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_act
  FROM public.legal_acts
  WHERE id = p_act
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift existiert nicht.' USING ERRCODE = '23503';
  END IF;
  IF v_act.revision IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift wurde inzwischen geändert. Bitte neu laden.'
      USING ERRCODE = 'PT409';
  END IF;

  IF v_act.archived_at IS NULL
     AND v_act.ever_published THEN
    RAISE EXCEPTION 'Endgültiges Löschen ist nur für archivierte oder nie veröffentlichte Rechtsvorschriften zulässig. Bitte die Akte zuerst archivieren.'
      USING ERRCODE = '55000';
  END IF;

  v_usage := public.legal_corpus_admin_act_usage(p_act);
  IF (
    (v_usage ->> 'links')::integer > 0
    OR (v_usage ->> 'questions')::integer > 0
    OR (v_usage ->> 'comments')::integer > 0
    OR (v_usage ->> 'proceedings')::integer > 0
  ) AND NOT coalesce(p_acknowledge_usage, false) THEN
    RAISE EXCEPTION 'Zu dieser Rechtsvorschrift bestehen Wissensbezüge, Anmerkungen oder Vorgänge. Bitte die Warnung ausdrücklich bestätigen.'
      USING ERRCODE = '55000';
  END IF;

  SELECT count(*)::integer INTO v_versions
  FROM public.legal_act_versions WHERE act_id = p_act;
  SELECT count(*)::integer INTO v_provisions
  FROM public.legal_provisions WHERE act_id = p_act;
  SELECT count(*)::integer INTO v_provision_versions
  FROM public.legal_provision_versions WHERE act_id = p_act;

  PERFORM set_config('legal.admin_purge', 'on', true);

  -- Fragen und Antworten der Büros bleiben erhalten; nur der Gesetzesbezug
  -- entfällt mit dem endgültig gelöschten Text. Die betroffenen Fragen
  -- erhalten dieselbe Revisions- und Metadatenspur wie beim einzelnen Entfernen.
  UPDATE public.knowledge_questions AS question
  SET revision = question.revision + 1,
      metadata_revision = question.metadata_revision + 1,
      metadata_event = 'law_link_removed',
      metadata_note = NULL,
      updated_at = now(),
      updated_by = auth.uid()
  WHERE EXISTS (
    SELECT 1 FROM public.knowledge_law_links AS link
    WHERE link.question_id = question.id
      AND link.tenant_id = question.tenant_id
      AND link.legal_act_id = p_act
      AND link.superseded_at IS NULL
  );

  DELETE FROM public.knowledge_law_links WHERE legal_act_id = p_act;
  GET DIAGNOSTICS v_links_released = ROW_COUNT;

  DELETE FROM public.legal_provision_versions WHERE act_id = p_act;
  DELETE FROM public.legal_provisions WHERE act_id = p_act;
  DELETE FROM public.legal_act_versions WHERE act_id = p_act;
  DELETE FROM public.legal_acts WHERE id = p_act;

  PERFORM set_config('legal.admin_purge', 'off', true);

  RETURN jsonb_build_object(
    'id', v_act.id,
    'canonical_key', v_act.canonical_key,
    'title', v_act.title,
    'versions', v_versions,
    'provisions', v_provisions,
    'provision_versions', v_provision_versions,
    'links_released', v_links_released,
    'questions', (v_usage ->> 'questions')::integer,
    'comments', (v_usage ->> 'comments')::integer,
    'proceedings', (v_usage ->> 'proceedings')::integer
  );
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_purge(uuid, integer, boolean) IS
  'Entfernt eine archivierte oder nie veröffentlichte Rechtsvorschrift endgültig; bestehende Wissensbezüge werden bestätigt und gelöst, Fragen bleiben erhalten; nur Superadmin.';
-- ---------------------------------------------------------------------------
-- 11. Wissensliste und Lebenszyklus auf den zentralen Rechtsakt umstellen
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.knowledge_qa_list(
  p_tenant uuid,
  p_query text DEFAULT ''::text,
  p_view text DEFAULT 'answers'::text,
  p_limit integer DEFAULT 20,
  p_cursor jsonb DEFAULT NULL::jsonb,
  p_status text DEFAULT ''::text,
  p_assignee text DEFAULT ''::text,
  p_sort text DEFAULT 'updated'::text,
  p_tag text DEFAULT ''::text,
  p_quick text DEFAULT ''::text,
  p_law uuid DEFAULT NULL::uuid
) RETURNS TABLE(items jsonb, total_count bigint, next_cursor jsonb, counts jsonb, topics jsonb)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $body$
DECLARE
  term tsquery;
  expression text;
  normalized text := public.knowledge_qa_normalize(btrim(p_query));
  browsing boolean := btrim(coalesce(p_query, '')) = '';
  fuzzy boolean := false;
  predicate text;
  law_match text;
  law_fuzzy text;
  source text;
  ordering text;
  boundary text;
BEGIN
  IF p_view IS NULL OR p_view NOT IN ('answers', 'open', 'mine', 'assigned', 'review')
     OR length(coalesce(p_query, '')) > 300
     OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Ungültige Suchanfrage' USING ERRCODE = '22023';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('', 'open', 'unverified', 'verified', 'needs_review')
     OR p_sort IS NULL OR p_sort NOT IN ('updated', 'oldest')
     OR p_assignee IS NULL
     OR (p_assignee NOT IN ('', 'unassigned')
         AND p_assignee !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') THEN
    RAISE EXCEPTION 'Ungültiger Filter' USING ERRCODE = '22023';
  END IF;
  IF p_quick IS NULL OR p_quick NOT IN ('', 'open', 'assigned', 'review')
     OR p_tag IS NULL
     OR (p_tag <> '' AND p_tag !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') THEN
    RAISE EXCEPTION 'Ungültiger Schnell- oder Themenfilter' USING ERRCODE = '22023';
  END IF;
  IF p_tag <> ''
     AND NOT EXISTS (
       SELECT 1 FROM public.topics
       WHERE id = p_tag::uuid AND tenant_id = p_tenant
     ) THEN
    RAISE EXCEPTION 'Ungültiger Themenfilter' USING ERRCODE = '22023';
  END IF;
  -- Ein fremdes oder unbekanntes Gesetz wird nicht von einem leeren Ergebnis
  -- unterschieden; der Aufruf erhält dieselbe Fehlerklasse wie andere
  -- fehlende Leseberechtigungen und verrät keine Existenz.
  IF p_law IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.legal_acts
       WHERE id = p_law
     ) THEN
    RAISE EXCEPTION 'Kein Zugriff auf dieses Gesetz.' USING ERRCODE = '42501';
  END IF;
  IF ((p_view = 'review' AND p_quick = '') OR p_quick = 'review')
     AND NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.verify') THEN
    RAISE EXCEPTION 'Keine Prüfberechtigung' USING ERRCODE = '42501';
  END IF;
  IF p_cursor IS NOT NULL
     AND (jsonb_typeof(p_cursor) <> 'object'
          OR NOT p_cursor ?& ARRAY['id', 'updated_at', 'rank']) THEN
    RAISE EXCEPTION 'Ungültiger Cursor' USING ERRCODE = '22023';
  END IF;

  predicate := $filter$
    q.tenant_id = $1 AND q.archived_at IS NULL
    AND CASE WHEN $12 <> '' THEN true ELSE CASE $3
      WHEN 'answers' THEN q.answered_at IS NOT NULL
      WHEN 'open' THEN q.answered_at IS NULL
      WHEN 'assigned' THEN q.assigned_to = auth.uid()
      WHEN 'review' THEN q.answered_at IS NOT NULL
        AND (q.review_status = 'needs_review' OR q.review_due_at <= now())
      ELSE q.created_by = auth.uid()
        OR EXISTS (
          SELECT 1 FROM knowledge_question_events e
          WHERE e.tenant_id = $1 AND e.question_id = q.id
            AND e.actor_id = auth.uid() AND e.event_type = 'answer_changed'
        )
    END END
    AND ($9 = '' OR CASE WHEN $9 = 'open' THEN q.answered_at IS NULL
      ELSE q.answered_at IS NOT NULL
        AND CASE WHEN q.review_status = 'needs_review' OR q.review_due_at <= now()
          THEN 'needs_review' ELSE q.review_status END = $9 END)
    AND ($10 = '' OR CASE WHEN $10 = 'unassigned' THEN q.assigned_to IS NULL
      ELSE q.assigned_to = nullif(nullif($10, ''), 'unassigned')::uuid END)
    AND ($11 = '' OR EXISTS (
      SELECT 1 FROM knowledge_question_topics qt
      WHERE qt.question_id = q.id AND qt.tenant_id = q.tenant_id
        AND qt.topic_id = nullif($11, '')::uuid
    ))
    AND ($13 IS NULL OR EXISTS (
      SELECT 1 FROM knowledge_law_links l
      WHERE l.tenant_id = q.tenant_id AND l.question_id = q.id
        AND l.legal_act_id = $13 AND l.superseded_at IS NULL
    ))
    AND CASE $12
      WHEN 'open' THEN q.answered_at IS NULL
      WHEN 'assigned' THEN q.assigned_to = auth.uid()
      WHEN 'review' THEN q.answered_at IS NOT NULL
        AND (q.review_status = 'needs_review' OR q.review_due_at <= now())
      ELSE true END
  $filter$;

  law_match := $law$
    EXISTS (
      SELECT 1 FROM public.knowledge_law_links l
      JOIN public.legal_acts la ON la.id = l.legal_act_id
      WHERE l.tenant_id = q.tenant_id AND l.question_id = q.id
        AND l.superseded_at IS NULL
        AND (
          to_tsvector(
            'german',
            coalesce(la.title, '') || ' ' || coalesce(la.short_title, '') || ' '
              || coalesce(l.provision_reference, '')
          ) @@ $2
          OR public.knowledge_qa_normalize(
            coalesce(la.title, '') || ' ' || coalesce(la.short_title, '') || ' '
              || coalesce(l.provision_reference, '')
          ) LIKE '%' || $6 || '%'
        )
    )
  $law$;

  law_fuzzy := $fuzzy$
    EXISTS (
      SELECT 1 FROM public.knowledge_law_links l
      JOIN public.legal_acts la ON la.id = l.legal_act_id
      WHERE l.tenant_id = q.tenant_id AND l.question_id = q.id
        AND l.superseded_at IS NULL
        AND (
          public.knowledge_qa_normalize(coalesce(la.title, '')) LIKE '%' || $6 || '%'
          OR public.knowledge_qa_normalize(coalesce(la.short_title, '')) LIKE '%' || $6 || '%'
          OR public.knowledge_qa_normalize(coalesce(l.provision_reference, '')) LIKE '%' || $6 || '%'
        )
    )
  $fuzzy$;

  IF browsing THEN
    source := 'SELECT q.id,q.updated_at,0::double precision AS rank FROM knowledge_questions q WHERE ' || predicate;
    ordering := CASE WHEN p_sort = 'oldest' THEN 'updated_at ASC,id' ELSE 'updated_at DESC,id' END;
    boundary := 'updated_at' || CASE WHEN p_sort = 'oldest' THEN '>' ELSE '<' END
      || '($5->>''updated_at'')::timestamptz OR (updated_at=($5->>''updated_at'')::timestamptz AND id>($5->>''id'')::uuid)';
  ELSE
    SELECT string_agg(quote_literal(word) || ':*', ' & ')
    INTO expression
    FROM unnest(tsvector_to_array(to_tsvector('german', normalized))) word;
    term := CASE WHEN expression IS NOT NULL
      THEN to_tsquery('german', expression)
      ELSE plainto_tsquery('german', normalized) END;
    -- Nur wenn weder der Wissensinhalt noch ein verknüpftes Gesetz passt, wird
    -- der unscharfe Titelfallback benötigt. Ein reiner Gesetzestreffer bleibt
    -- damit im normalen Ranking unterhalb jedes Inhaltstreffers.
    EXECUTE 'SELECT NOT EXISTS(SELECT 1 FROM knowledge_questions q WHERE ' || predicate
      || ' AND (q.search_vector @@ $2 OR ' || law_match || '))'
      INTO fuzzy
      USING p_tenant, term, p_view, p_limit, p_cursor, normalized, browsing, fuzzy, p_status, p_assignee, p_tag, p_quick, p_law;
    IF fuzzy THEN
      source := 'SELECT q.id,q.updated_at,(greatest(similarity(knowledge_qa_normalize(q.title),$6),word_similarity($6,knowledge_qa_normalize(q.title))) + CASE WHEN '
        || law_fuzzy || ' THEN 0.1 ELSE 0 END)::double precision AS rank FROM knowledge_questions q WHERE '
        || predicate || ' AND (word_similarity($6,knowledge_qa_normalize(q.title)) >= 0.35 OR ' || law_fuzzy || ')';
    ELSE
      -- Ein Treffer im Wissensinhalt erhält einen deutlichen Vorsprung vor
      -- einem Treffer, der nur über Gesetzstitel, Abkürzung oder Paragraph
      -- zustande kommt. Der Titelzuschlag ordnet Titel vor Antworttext.
      source := 'SELECT q.id,q.updated_at,(CASE WHEN q.search_vector @@ $2 THEN 10 ELSE 0 END'
        || ' + CASE WHEN q.title_search_vector @@ $2 THEN 2 ELSE 0 END'
        || ' + ts_rank_cd(q.search_vector,$2,32)'
        || ' + CASE WHEN ' || law_match || ' THEN 0.5 ELSE 0 END)::double precision AS rank'
        || ' FROM knowledge_questions q WHERE ' || predicate
        || ' AND (q.search_vector @@ $2 OR ' || law_match || ')';
    END IF;
    ordering := 'rank DESC,id';
    boundary := 'rank<($5->>''rank'')::double precision OR (rank=($5->>''rank'')::double precision AND id>($5->>''id'')::uuid)';
  END IF;

  RETURN QUERY EXECUTE format($sql$
    WITH matches AS NOT MATERIALIZED (%s), candidates AS (
      SELECT * FROM matches WHERE $5 IS NULL OR (%s) ORDER BY %s LIMIT $4+1
    ), numbered AS (
      SELECT *,row_number() OVER (ORDER BY %s) AS n FROM candidates
    ), page AS (
      SELECT s.*,n.n,n.rank FROM numbered n JOIN knowledge_question_summaries s ON s.id=n.id WHERE n.n<=$4
    )
    SELECT coalesce(jsonb_agg(
      (to_jsonb(page)-'n'-'rank') || jsonb_build_object(
        'answer_excerpt',
        CASE WHEN $7 OR $8 THEN page.answer_excerpt
          ELSE left(ts_headline('german',q.answer_text,$2,'StartSel=,StopSel=,MaxWords=35,MinWords=15,MaxFragments=1'),220) END,
        'topics',
        (SELECT coalesce(jsonb_agg(jsonb_build_object('id',topic.id,'name',topic.label) ORDER BY lower(topic.label),topic.id),'[]'::jsonb)
         FROM knowledge_question_topics qt
         JOIN topics topic ON topic.id=qt.topic_id AND topic.tenant_id=qt.tenant_id
         WHERE qt.question_id=page.id AND qt.tenant_id=page.tenant_id)
      ) ORDER BY n),'[]'),
    (SELECT count(*) FROM matches),
    CASE WHEN (SELECT count(*) FROM numbered)>$4 THEN
      (SELECT jsonb_build_object('id',p.id,'updated_at',p.updated_at,'rank',p.rank) FROM page p ORDER BY p.n DESC LIMIT 1)
    END,
    (SELECT to_jsonb(c) FROM knowledge_qa_counts($1, $13) c),
    (SELECT coalesce(jsonb_agg(t),'[]'::jsonb) FROM knowledge_qa_topic_counts($1, $13) t)
    FROM page JOIN knowledge_questions q ON q.id=page.id
  $sql$, source, boundary, ordering, ordering)
  USING p_tenant, term, p_view, p_limit, p_cursor, normalized, browsing, fuzzy, p_status, p_assignee, p_tag, p_quick, p_law;
END $body$;

ALTER FUNCTION public.knowledge_qa_list(uuid, text, text, integer, jsonb, text, text, text, text, text, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_qa_list(uuid, text, text, integer, jsonb, text, text, text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_qa_list(uuid, text, text, integer, jsonb, text, text, text, text, text, uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.knowledge_qa_list(uuid, text, text, integer, jsonb, text, text, text, text, text, uuid) IS
  'Durchsucht sichtbare Wissenseinträge samt Titeln und Abkürzungen der zentralen Rechtsakte; optionaler Gesetzesfilter ohne Duplikate, mit gefilterten Kennzahlen.';

CREATE OR REPLACE FUNCTION public.knowledge_qa_manage(p_question uuid, p_expected_revision integer, p_action text, p_title text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_target uuid DEFAULT NULL::uuid, p_target_revision integer DEFAULT NULL::integer, p_reason text DEFAULT NULL::text) RETURNS public.knowledge_questions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  q knowledge_questions;
  target knowledge_questions;
  office uuid;
  tag_count integer;
  v_link knowledge_law_links;
  v_copy knowledge_law_links;
  v_target_link_id uuid;
  v_target_active integer;
  v_missing integer;
  v_transferred integer := 0;
  v_removed_copies integer := 0;
  v_merge_target uuid;
BEGIN
 IF p_action IS NULL OR p_action NOT IN ('edit','archive','merge','restore') THEN RAISE EXCEPTION 'Ungültige Pflegeaktion' USING ERRCODE='22023'; END IF;
 SELECT tenant_id INTO office FROM knowledge_questions WHERE id=p_question;
 IF NOT FOUND OR NOT knowledge_qa_can_access(office,'knowledge.manage') THEN RAISE EXCEPTION 'Keine Pflegeberechtigung' USING ERRCODE='42501'; END IF;
 IF p_action='merge' THEN PERFORM pg_advisory_xact_lock(hashtextextended('knowledge-tags:'||office::text,0)); END IF;
 PERFORM 1 FROM knowledge_questions WHERE tenant_id=office AND (id=p_question OR (p_action='merge' AND id=p_target)) ORDER BY id FOR UPDATE;
 SELECT * INTO q FROM knowledge_questions WHERE id=p_question AND tenant_id=office;
 IF q.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Die Frage wurde inzwischen geändert. Bitte neu laden.' USING ERRCODE='PT409'; END IF;
 IF p_action='restore' THEN
  IF q.archived_at IS NULL THEN RAISE EXCEPTION 'Die Frage ist nicht archiviert.' USING ERRCODE='22023'; END IF;
  v_merge_target := q.merged_into;
  IF v_merge_target IS NOT NULL THEN
   FOR v_link IN
     SELECT * FROM knowledge_law_links
     WHERE tenant_id=office AND question_id=q.id AND superseded_at IS NOT NULL
     ORDER BY created_at, id
     FOR UPDATE
   LOOP
     IF v_link.superseded_by_link_id IS NOT NULL THEN
       SELECT * INTO v_copy FROM knowledge_law_links WHERE id=v_link.superseded_by_link_id;
       IF FOUND
          AND v_copy.transferred_from_link_id = v_link.id
          AND v_copy.question_id = v_merge_target
          AND v_copy.legal_act_id = v_link.legal_act_id
          AND v_copy.provision_reference IS NOT DISTINCT FROM v_link.provision_reference
          AND v_copy.legal_as_of IS NOT DISTINCT FROM v_link.legal_as_of
          AND v_copy.legal_provision_id IS NOT DISTINCT FROM v_link.legal_provision_id
          AND v_copy.legal_provision_version_id IS NOT DISTINCT FROM v_link.legal_provision_version_id
          AND NOT EXISTS (
            SELECT 1 FROM knowledge_questions tq
            WHERE tq.id=v_copy.question_id AND tq.tenant_id=office AND tq.archived_at IS NOT NULL
          ) THEN
         DELETE FROM knowledge_law_links WHERE id=v_copy.id;
         v_removed_copies := v_removed_copies + 1;
       END IF;
     END IF;
     UPDATE knowledge_law_links
     SET superseded_at=NULL, superseded_by_link_id=NULL
     WHERE id=v_link.id;
   END LOOP;
   IF v_removed_copies > 0 THEN
     UPDATE knowledge_questions
     SET revision=revision+1, metadata_revision=metadata_revision+1,
         metadata_event='law_links_restored', metadata_note=NULL,
         updated_at=now(), updated_by=auth.uid()
     WHERE id=v_merge_target AND archived_at IS NULL;
   END IF;
  END IF;
  UPDATE knowledge_questions SET archived_at=NULL,archive_reason=NULL,archived_by=NULL,merged_into=NULL,revision=revision+1,
   metadata_revision=metadata_revision+1,metadata_event='question_restored',metadata_note=NULL,updated_at=now(),updated_by=auth.uid() WHERE id=q.id RETURNING * INTO q;
  RETURN q;
 END IF;
 IF q.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Bitte die Frage zunächst wiederherstellen.' USING ERRCODE='22023'; END IF;
 IF p_action='edit' THEN
  IF p_title IS NULL OR length(btrim(p_title)) NOT BETWEEN 1 AND 300 OR p_description IS NULL OR length(p_description)>10000 THEN RAISE EXCEPTION 'Ungültiger Titel oder Beschreibung' USING ERRCODE='22023'; END IF;
  IF q.title=btrim(p_title) AND q.description=p_description THEN RETURN q; END IF;
  UPDATE knowledge_questions SET title=btrim(p_title),description=p_description,revision=revision+1,updated_at=now(),updated_by=auth.uid() WHERE id=q.id RETURNING * INTO q;
 ELSE
  IF p_action='merge' THEN
   SELECT * INTO target FROM knowledge_questions WHERE id=p_target AND tenant_id=office;
   IF NOT FOUND OR target.id=q.id OR target.archived_at IS NOT NULL OR target.merged_into IS NOT NULL THEN RAISE EXCEPTION 'Ungültige Zielfrage' USING ERRCODE='22023'; END IF;
   IF target.revision IS DISTINCT FROM p_target_revision THEN RAISE EXCEPTION 'Die Zielfrage wurde inzwischen geändert. Bitte neu laden.' USING ERRCODE='PT409'; END IF;
   SELECT count(DISTINCT tag_id) INTO tag_count FROM knowledge_question_tags WHERE question_id IN (q.id,target.id);
   IF tag_count>5 THEN RAISE EXCEPTION 'Die Vereinigung enthält mehr als fünf Themen. Bitte Themen vorher reduzieren.' USING ERRCODE='22023'; END IF;
   INSERT INTO knowledge_question_tags(tenant_id,question_id,tag_id) SELECT office,target.id,tag_id FROM knowledge_question_tags WHERE question_id=q.id ON CONFLICT DO NOTHING;
   PERFORM knowledge_qa_refresh_tags(target.id);

   SELECT count(*) INTO v_target_active
   FROM knowledge_law_links
   WHERE tenant_id=office AND question_id=target.id AND superseded_at IS NULL;
   SELECT count(*) INTO v_missing
   FROM knowledge_law_links s
   WHERE s.tenant_id=office AND s.question_id=q.id AND s.superseded_at IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM knowledge_law_links t
       WHERE t.tenant_id=office AND t.question_id=target.id
         AND t.legal_act_id=s.legal_act_id
         AND t.provision_reference IS NOT DISTINCT FROM s.provision_reference
         AND t.legal_as_of IS NOT DISTINCT FROM s.legal_as_of
         AND t.legal_provision_id IS NOT DISTINCT FROM s.legal_provision_id
         AND t.legal_provision_version_id IS NOT DISTINCT FROM s.legal_provision_version_id
     );
   IF v_target_active + v_missing > 100 THEN
     RAISE EXCEPTION 'Die Zielfrage hätte nach dem Zusammenführen mehr als 100 Gesetzesbezüge. Bitte zuerst Bezüge entfernen.' USING ERRCODE='22023';
   END IF;

   FOR v_link IN
     SELECT * FROM knowledge_law_links
     WHERE tenant_id=office AND question_id=q.id AND superseded_at IS NULL
     ORDER BY created_at, id
     FOR UPDATE
   LOOP
     v_target_link_id := NULL;
     INSERT INTO knowledge_law_links (
       tenant_id, legal_act_id, question_id, provision_reference, legal_as_of,
       legal_provision_id, legal_provision_version_id,
       created_by, created_at, transferred_from_link_id
     ) VALUES (
       v_link.tenant_id, v_link.legal_act_id, target.id, v_link.provision_reference,
       v_link.legal_as_of, v_link.legal_provision_id,
       v_link.legal_provision_version_id, v_link.created_by,
       v_link.created_at, v_link.id
     )
     ON CONFLICT DO NOTHING
     RETURNING id INTO v_target_link_id;
     IF v_target_link_id IS NULL THEN
       SELECT t.id INTO v_target_link_id
       FROM knowledge_law_links t
       WHERE t.tenant_id=office AND t.question_id=target.id
         AND t.legal_act_id=v_link.legal_act_id
         AND t.provision_reference IS NOT DISTINCT FROM v_link.provision_reference
         AND t.legal_as_of IS NOT DISTINCT FROM v_link.legal_as_of
         AND t.legal_provision_id IS NOT DISTINCT FROM v_link.legal_provision_id
         AND t.legal_provision_version_id IS NOT DISTINCT FROM v_link.legal_provision_version_id
       ORDER BY t.created_at, t.id
       LIMIT 1;
     END IF;
     UPDATE knowledge_law_links
     SET superseded_at=now(), superseded_by_link_id=v_target_link_id
     WHERE id=v_link.id;
     v_transferred := v_transferred + 1;
   END LOOP;

   IF v_transferred > 0 THEN
     UPDATE knowledge_questions
     SET revision=revision+1, metadata_revision=metadata_revision+1,
         metadata_event='law_links_transferred', metadata_note=NULL,
         updated_at=now(), updated_by=auth.uid()
     WHERE id=target.id RETURNING * INTO target;
   END IF;
  ELSIF coalesce(p_reason,'completed') NOT IN ('completed','obsolete','duplicate','other') THEN
   RAISE EXCEPTION 'Bitte einen gültigen Archivierungsgrund wählen.' USING ERRCODE='22023';
  END IF;
  UPDATE knowledge_questions SET archived_at=now(),archive_reason=CASE WHEN p_action='merge' THEN 'duplicate' ELSE coalesce(p_reason,'completed') END,
   archived_by=auth.uid(),merged_into=CASE WHEN p_action='merge' THEN target.id END,revision=revision+1,
   metadata_revision=metadata_revision+1,metadata_event=CASE WHEN p_action='merge' THEN 'question_merged' ELSE 'question_archived' END,
   metadata_note=NULL,updated_at=now(),updated_by=auth.uid() WHERE id=q.id RETURNING * INTO q;
 END IF;
 RETURN q;
END $$;

ALTER FUNCTION public.knowledge_qa_manage(uuid, integer, text, text, text, uuid, integer, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.knowledge_qa_manage(uuid, integer, text, text, text, uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_qa_manage(uuid, integer, text, text, text, uuid, integer, text) TO authenticated, service_role;
-- ---------------------------------------------------------------------------
-- 12. Selbsttests auf den zentralen Rechtsbestand umstellen
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.knowledge_law_links_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'LL-ST-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_law private.legal_selftest_law;
  v_question public.knowledge_questions;
  v_first public.knowledge_law_links;
  v_second public.knowledge_law_links;
  v_third public.knowledge_law_links;
  v_checks jsonb := '{}'::jsonb;
  v_answer_revision integer;
  v_review_status text;
  v_duplicate_blocked boolean := false;
  v_duplicate_null_blocked boolean := false;
  v_stale_create_blocked boolean := false;
  v_duplicate_update_blocked boolean := false;
  v_stale_update_blocked boolean := false;
  v_stale_remove_blocked boolean := false;
  v_remaining integer := 0;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Schreibberechtigung für Gesetzeszuordnungen – Schreibprüfungen nicht ausführbar.'
    );
  END IF;

  BEGIN
    v_law := private.legal_selftest_create_act(
      p_tenant,
      '[SELFTEST] Gesetz für Zuordnungen',
      v_key,
      'land',
      'https://example.test/selftest-gesetz',
      'Katalog für den Zuordnungsselbsttest.'
    );

    v_question := public.knowledge_qa_create_question(p_tenant, '[SELFTEST] Gesetzeszuordnung');
    v_question := public.knowledge_qa_save_answer(
      v_question.id,
      v_question.revision,
      jsonb_build_object(
        'root', jsonb_build_object(
          'type', 'root',
          'children', jsonb_build_array(
            jsonb_build_object(
              'type', 'paragraph',
              'children', jsonb_build_array(
                jsonb_build_object('type', 'text', 'text', 'Antwort für den Zuordnungsselbsttest.')
              )
            )
          )
        )
      ),
      'Antwort für den Zuordnungsselbsttest.'
    );
    v_answer_revision := v_question.answer_revision;
    v_review_status := v_question.review_status;

    v_first := public.knowledge_law_link_create(
      v_question.id,
      v_law.id,
      v_question.revision,
      '  § 23 Abs. 2  ',
      DATE '2026-01-01'
    );
    SELECT * INTO v_question FROM public.knowledge_questions WHERE id = v_question.id;
    v_checks := v_checks || jsonb_build_object(
      'created_trimmed', v_first.provision_reference = '§ 23 Abs. 2'
        AND v_first.legal_as_of = DATE '2026-01-01',
      'identity_from_session', v_first.created_by = v_actor,
      'tenant_consistent', v_first.tenant_id = p_tenant
        AND v_first.legal_act_id = v_law.id
        AND v_first.question_id = v_question.id
    );

    BEGIN
      PERFORM public.knowledge_law_link_create(
        v_question.id, v_law.id, v_question.revision, '§ 23 Abs. 2', DATE '2026-01-01'
      );
    EXCEPTION WHEN unique_violation THEN
      v_duplicate_blocked := true;
    END;

    v_second := public.knowledge_law_link_create(
      v_question.id, v_law.id, v_question.revision, NULL, NULL
    );
    SELECT * INTO v_question FROM public.knowledge_questions WHERE id = v_question.id;

    BEGIN
      PERFORM public.knowledge_law_link_create(
        v_question.id, v_law.id, v_question.revision, NULL, NULL
      );
    EXCEPTION WHEN unique_violation THEN
      v_duplicate_null_blocked := true;
    END;

    v_third := public.knowledge_law_link_create(
      v_question.id, v_law.id, v_question.revision, '§ 24', NULL
    );
    SELECT * INTO v_question FROM public.knowledge_questions WHERE id = v_question.id;

    BEGIN
      PERFORM public.knowledge_law_link_create(
        v_question.id, v_law.id, v_question.revision - 1, '§ 25', NULL
      );
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_create_blocked := true;
    END;

    BEGIN
      PERFORM public.knowledge_law_link_update(
        v_first.id, v_question.revision, v_law.id, '§ 24', NULL
      );
    EXCEPTION WHEN unique_violation THEN
      v_duplicate_update_blocked := true;
    END;

    BEGIN
      PERFORM public.knowledge_law_link_update(
        v_first.id, v_question.revision - 1, v_law.id, '§ 23 Abs. 3', NULL
      );
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_update_blocked := true;
    END;

    v_first := public.knowledge_law_link_update(
      v_first.id, v_question.revision, v_law.id, '  § 23 Abs. 3  ', NULL
    );
    SELECT * INTO v_question FROM public.knowledge_questions WHERE id = v_question.id;

    BEGIN
      PERFORM public.knowledge_law_link_remove(v_second.id, v_question.revision - 1);
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_remove_blocked := true;
    END;

    PERFORM public.knowledge_law_link_remove(v_second.id, v_question.revision);
    SELECT * INTO v_question FROM public.knowledge_questions WHERE id = v_question.id;

    SELECT count(*) INTO v_remaining
    FROM public.knowledge_law_links
    WHERE question_id = v_question.id AND tenant_id = p_tenant;

    v_checks := v_checks || jsonb_build_object(
      'duplicate_blocked', v_duplicate_blocked,
      'duplicate_null_blocked', v_duplicate_null_blocked,
      'new_provision_allowed', v_third.id IS NOT NULL,
      'stale_create_blocked', v_stale_create_blocked,
      'duplicate_update_blocked', v_duplicate_update_blocked,
      'stale_update_blocked', v_stale_update_blocked,
      'updated_trimmed', v_first.provision_reference = '§ 23 Abs. 3',
      'stale_remove_blocked', v_stale_remove_blocked,
      'removed', NOT EXISTS (SELECT 1 FROM public.knowledge_law_links WHERE id = v_second.id),
      'remaining_links', v_remaining = 2,
      'audit_created', EXISTS (
        SELECT 1 FROM public.knowledge_question_events
        WHERE question_id = v_question.id AND tenant_id = p_tenant
          AND event_type = 'law_link_created'
      ),
      'audit_updated', EXISTS (
        SELECT 1 FROM public.knowledge_question_events
        WHERE question_id = v_question.id AND tenant_id = p_tenant
          AND event_type = 'law_link_updated'
          AND snapshot->'law_links' @> jsonb_build_array(
            jsonb_build_object('id', v_first.id, 'provision_reference', '§ 23 Abs. 3')
          )
      ),
      'audit_removed', EXISTS (
        SELECT 1 FROM public.knowledge_question_events
        WHERE question_id = v_question.id AND tenant_id = p_tenant
          AND event_type = 'law_link_removed'
      ),
      'removed_in_history', EXISTS (
        SELECT 1 FROM public.knowledge_question_events
        WHERE question_id = v_question.id AND tenant_id = p_tenant
          AND snapshot->'law_links' @> jsonb_build_array(jsonb_build_object('id', v_second.id))
      ),
      'answer_unchanged', v_question.answer_revision = v_answer_revision
        AND v_question.review_status = v_review_status,
      'direct_writes_revoked',
        NOT has_table_privilege('authenticated', 'public.knowledge_law_links', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.knowledge_law_links', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.knowledge_law_links', 'DELETE')
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX025';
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
    'unverified', jsonb_build_array(
      'mandantenübergreifender Zugriff im Server-Selbsttest',
      'gleichzeitige Schreibvorgänge',
      'Zusammenführen von Fragen mit bestehenden Zuordnungen',
      'Gesetzesbezüge auf archivierte Rechtsakte (Super-Admin-Archiv)'
    )
  );
END $$;

CREATE OR REPLACE FUNCTION public.knowledge_law_links_lifecycle_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'LLL-ST-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_manage boolean := false;
  v_law private.legal_selftest_law;
  v_open public.knowledge_questions;
  v_source public.knowledge_questions;
  v_target public.knowledge_questions;
  v_merged public.knowledge_questions;
  v_restored public.knowledge_questions;
  v_archived public.knowledge_questions;
  v_restored_archive public.knowledge_questions;
  v_link public.knowledge_law_links;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean := false;
  v_source_answer_revision integer;
  v_target_answer_revision integer;
  v_target_review text;
  v_archived_answer_revision integer;
  v_source_links integer := 0;
  v_superseded integer := 0;
  v_shared integer := 0;
  v_unique integer := 0;
  v_copies_left integer := 0;
  v_archive_blocked boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Schreibberechtigung für Gesetzeszuordnungen – Lebenszyklus nicht prüfbar.'
    );
  END IF;
  v_manage := public.knowledge_qa_can_access(p_tenant, 'knowledge.manage');

  BEGIN
    v_law := private.legal_selftest_create_act(
      p_tenant,
      '[SELFTEST] Gesetz für den Zuordnungslebenszyklus',
      v_key,
      'land',
      'https://example.test/selftest-zuordnungslebenszyklus',
      'Katalog für den Lebenszyklus-Selbsttest.'
    );

    -- Offene Frage: Zuordnung anlegen, ändern und entfernen.
    v_open := public.knowledge_qa_create_question(
      p_tenant, '[SELFTEST] Offene Frage mit Gesetzesbezug'
    );
    v_link := public.knowledge_law_link_create(
      v_open.id, v_law.id, v_open.revision, '§ 1', NULL
    );
    SELECT * INTO v_open FROM public.knowledge_questions WHERE id = v_open.id;
    v_checks := v_checks || jsonb_build_object(
      'open_link_created', v_link.id IS NOT NULL,
      'open_question_remains_unanswered', v_open.answered_at IS NULL,
      'open_answer_revision_untouched', v_open.answer_revision = 0
    );
    v_link := public.knowledge_law_link_update(
      v_link.id, v_open.revision, v_law.id, '  § 2  ', NULL
    );
    SELECT * INTO v_open FROM public.knowledge_questions WHERE id = v_open.id;
    v_checks := v_checks || jsonb_build_object(
      'open_link_updated', v_link.provision_reference = '§ 2'
        AND v_open.answered_at IS NULL
        AND v_open.answer_revision = 0
    );
    PERFORM public.knowledge_law_link_remove(v_link.id, v_open.revision);
    SELECT * INTO v_open FROM public.knowledge_questions WHERE id = v_open.id;
    v_checks := v_checks || jsonb_build_object(
      'open_link_removed', NOT EXISTS (
        SELECT 1 FROM public.knowledge_law_links WHERE id = v_link.id
      ),
      'open_removal_keeps_answer_revision', v_open.answer_revision = 0
    );

    -- Zusammengeführte Frage mit gemeinsamer und eigener Zuordnung.
    v_source := public.knowledge_qa_create_question(
      p_tenant, '[SELFTEST] Quelle mit Gesetzesbezügen'
    );
    v_source := public.knowledge_qa_save_answer(
      v_source.id,
      v_source.revision,
      jsonb_build_object(
        'root', jsonb_build_object(
          'type', 'root',
          'children', jsonb_build_array(
            jsonb_build_object(
              'type', 'paragraph',
              'children', jsonb_build_array(
                jsonb_build_object('type', 'text', 'text', 'Antwort der Quellfrage.')
              )
            )
          )
        )
      ),
      'Antwort der Quellfrage.'
    );
    v_target := public.knowledge_qa_create_question(
      p_tenant, '[SELFTEST] Ziel mit Gesetzesbezügen'
    );
    v_target := public.knowledge_qa_save_answer(
      v_target.id,
      v_target.revision,
      jsonb_build_object(
        'root', jsonb_build_object(
          'type', 'root',
          'children', jsonb_build_array(
            jsonb_build_object(
              'type', 'paragraph',
              'children', jsonb_build_array(
                jsonb_build_object('type', 'text', 'text', 'Antwort der Zielfrage.')
              )
            )
          )
        )
      ),
      'Antwort der Zielfrage.'
    );

    PERFORM public.knowledge_law_link_create(
      v_target.id, v_law.id, v_target.revision, '§ 5', NULL
    );
    SELECT * INTO v_target FROM public.knowledge_questions WHERE id = v_target.id;
    PERFORM public.knowledge_law_link_create(
      v_source.id, v_law.id, v_source.revision, '§ 5', NULL
    );
    SELECT * INTO v_source FROM public.knowledge_questions WHERE id = v_source.id;
    PERFORM public.knowledge_law_link_create(
      v_source.id, v_law.id, v_source.revision, '§ 6', NULL
    );
    SELECT * INTO v_source FROM public.knowledge_questions WHERE id = v_source.id;

    v_source_answer_revision := v_source.answer_revision;
    v_target_answer_revision := v_target.answer_revision;
    v_target_review := v_target.review_status;

    IF v_manage THEN
      v_merged := public.knowledge_qa_manage(
        v_source.id, v_source.revision, 'merge', NULL, NULL,
        v_target.id, v_target.revision
      );
      SELECT * INTO v_target FROM public.knowledge_questions WHERE id = v_target.id;
      SELECT count(*) INTO v_source_links
      FROM public.knowledge_law_links
      WHERE tenant_id = p_tenant AND question_id = v_source.id;
      SELECT count(*) INTO v_superseded
      FROM public.knowledge_law_links
      WHERE tenant_id = p_tenant AND question_id = v_source.id
        AND superseded_at IS NOT NULL;
      SELECT count(*) INTO v_shared
      FROM public.knowledge_law_links
      WHERE tenant_id = p_tenant AND question_id = v_target.id
        AND legal_act_id = v_law.id AND provision_reference = '§ 5';
      SELECT count(*) INTO v_unique
      FROM public.knowledge_law_links
      WHERE tenant_id = p_tenant AND question_id = v_target.id
        AND legal_act_id = v_law.id AND provision_reference = '§ 6';

      v_checks := v_checks || jsonb_build_object(
        'merge_source_archived', v_merged.archived_at IS NOT NULL
          AND v_merged.merged_into = v_target.id,
        'merge_dedup', v_shared = 1,
        'merge_unique_transferred', v_unique = 1,
        'merge_source_history_retained', v_source_links = 2 AND v_superseded = 2,
        'merge_target_revision_bumped', v_target.revision > v_target_answer_revision,
        'merge_answer_revision_untouched',
          v_merged.answer_revision = v_source_answer_revision
          AND v_target.answer_revision = v_target_answer_revision
          AND v_target.review_status = v_target_review,
        'merge_source_history',
          EXISTS (
            SELECT 1 FROM public.knowledge_question_events
            WHERE tenant_id = p_tenant AND question_id = v_source.id
              AND event_type = 'question_merged'
              AND snapshot->'law_links' @> jsonb_build_array(
                jsonb_build_object('provision_reference', '§ 6')
              )
          ),
        'merge_target_history',
          EXISTS (
            SELECT 1 FROM public.knowledge_question_events
            WHERE tenant_id = p_tenant AND question_id = v_target.id
              AND event_type = 'law_links_transferred'
          )
      );

      v_restored := public.knowledge_qa_manage(
        v_source.id, v_merged.revision, 'restore'
      );
      SELECT count(*) INTO v_copies_left
      FROM public.knowledge_law_links
      WHERE tenant_id = p_tenant AND question_id = v_target.id
        AND provision_reference = '§ 6';
      SELECT * INTO v_target FROM public.knowledge_questions WHERE id = v_target.id;
      v_checks := v_checks || jsonb_build_object(
        'restore_active', v_restored.archived_at IS NULL
          AND v_restored.merged_into IS NULL,
        'restore_source_links_active', NOT EXISTS (
          SELECT 1 FROM public.knowledge_law_links
          WHERE tenant_id = p_tenant AND question_id = v_source.id
            AND superseded_at IS NOT NULL
        ),
        'restore_created_copy_removed', v_copies_left = 0,
        'restore_dedup_copy_kept',
          EXISTS (
            SELECT 1 FROM public.knowledge_law_links
            WHERE tenant_id = p_tenant AND question_id = v_target.id
              AND legal_act_id = v_law.id AND provision_reference = '§ 5'
          ),
        'restore_answer_revision_untouched',
          v_restored.answer_revision = v_source_answer_revision
          AND v_target.answer_revision = v_target_answer_revision
          AND v_target.review_status = v_target_review
      );

      -- Archivierung erhält Zuordnungen; neue Bezüge sind gesperrt.
      PERFORM public.knowledge_law_link_create(
        v_target.id, v_law.id, v_target.revision, '§ 7', NULL
      );
      SELECT * INTO v_target FROM public.knowledge_questions WHERE id = v_target.id;
      v_archived := public.knowledge_qa_manage(
        v_target.id, v_target.revision, 'archive', NULL, NULL, NULL, NULL, 'obsolete'
      );
      v_archived_answer_revision := v_archived.answer_revision;
      BEGIN
        PERFORM public.knowledge_law_link_create(
          v_target.id, v_law.id, v_archived.revision, '§ 8', NULL
        );
      EXCEPTION WHEN SQLSTATE '22023' THEN
        v_archive_blocked := true;
      END;
      v_restored_archive := public.knowledge_qa_manage(
        v_target.id, v_archived.revision, 'restore'
      );
      v_checks := v_checks || jsonb_build_object(
        'archive_blocks_new_links', v_archive_blocked,
        'archived_link_retained',
          EXISTS (
            SELECT 1 FROM public.knowledge_law_links
            WHERE tenant_id = p_tenant AND question_id = v_target.id
              AND legal_act_id = v_law.id AND provision_reference = '§ 7'
          ),
        'restored_link_retained',
          v_restored_archive.archived_at IS NULL
          AND EXISTS (
            SELECT 1 FROM public.knowledge_law_links
            WHERE tenant_id = p_tenant AND question_id = v_target.id
              AND legal_act_id = v_law.id AND provision_reference = '§ 7'
          ),
        'archive_answer_revision_untouched',
          v_restored_archive.answer_revision = v_archived_answer_revision
      );
    END IF;

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX025';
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
    'unverified', CASE WHEN v_manage THEN
      jsonb_build_array(
        'gleichzeitige Schreibvorgänge',
        'Zuordnungslimit über 100 Bezüge (PGlite-Datenbanktest)'
      )
    ELSE
      jsonb_build_array(
        'Zusammenführen und Wiederherstellen ohne knowledge.manage',
        'gleichzeitige Schreibvorgänge',
        'Zuordnungslimit über 100 Bezüge (PGlite-Datenbanktest)'
      )
    END
  );
END $$;

CREATE OR REPLACE FUNCTION public.knowledge_law_detail_actions_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'LDA-ST-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_law private.legal_selftest_law;
  v_question public.knowledge_questions;
  v_existing public.knowledge_questions;
  v_link public.knowledge_law_links;
  v_assignment jsonb;
  v_repeat jsonb;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Schreibberechtigung für Gesetzesdetail-Aktionen – Schreibprüfungen nicht ausführbar.'
    );
  END IF;

  BEGIN
    v_law := private.legal_selftest_create_act(
      p_tenant,
      '[SELFTEST] Gesetz für Detailaktionen',
      v_key,
      'land',
      'https://example.test/selftest-detailaktion',
      'Gesetz für den atomaren Frage-/Zuordnungsselbsttest.'
    );

    v_question := public.knowledge_qa_create_question_with_law(
      p_tenant,
      '[SELFTEST] Frage aus Gesetzesdetail',
      'Atomar mit dem Gesetz verknüpft.',
      NULL,
      v_law.id,
      '  § 99  ',
      DATE '2026-01-01'
    );

    SELECT * INTO v_link
    FROM public.knowledge_law_links
    WHERE tenant_id = p_tenant
      AND question_id = v_question.id
      AND legal_act_id = v_law.id
    ORDER BY created_at DESC
    LIMIT 1;

    v_checks := v_checks || jsonb_build_object(
      'atomic_question_created', v_question.id IS NOT NULL
        AND v_question.tenant_id = p_tenant
        AND v_question.answered_at IS NULL,
      'atomic_link_created', v_link.id IS NOT NULL
        AND v_link.provision_reference = '§ 99'
        AND v_link.legal_as_of = DATE '2026-01-01',
      'atomic_revision', v_question.revision = 2,
      'atomic_audit', EXISTS (
        SELECT 1 FROM public.knowledge_question_events
        WHERE tenant_id = p_tenant
          AND question_id = v_question.id
          AND event_type = 'law_link_created'
      )
    );

    v_existing := public.knowledge_qa_create_question(
      p_tenant,
      '[SELFTEST] Bestehendes Wissen für Zuordnung'
    );
    v_existing := public.knowledge_qa_save_answer(
      v_existing.id,
      v_existing.revision,
      jsonb_build_object(
        'root', jsonb_build_object(
          'type', 'root',
          'children', jsonb_build_array(
            jsonb_build_object(
              'type', 'paragraph',
              'children', jsonb_build_array(
                jsonb_build_object('type', 'text', 'text', 'Antwort für den Detailaktions-Selbsttest.')
              )
            )
          )
        )
      ),
      'Antwort für den Detailaktions-Selbsttest.'
    );

    v_assignment := public.knowledge_law_link_assign_many(
      v_law.id,
      ARRAY[v_existing.id],
      '  § 98  ',
      DATE '2026-02-01'
    );
    v_repeat := public.knowledge_law_link_assign_many(
      v_law.id,
      ARRAY[v_existing.id],
      '§ 98',
      DATE '2026-02-01'
    );
    v_checks := v_checks || jsonb_build_object(
      'bulk_assigned', jsonb_array_length(v_assignment->'assigned') = 1
        AND jsonb_array_length(v_assignment->'skipped') = 0,
      'bulk_trimmed', EXISTS (
        SELECT 1 FROM public.knowledge_law_links
        WHERE tenant_id = p_tenant
          AND question_id = v_existing.id
          AND legal_act_id = v_law.id
          AND provision_reference = '§ 98'
          AND legal_as_of = DATE '2026-02-01'
      ),
      'bulk_duplicate_skipped', jsonb_array_length(v_repeat->'assigned') = 0
        AND jsonb_array_length(v_repeat->'skipped') = 1
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX025';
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
    'unverified', jsonb_build_array(
      'gleichzeitige Schreibvorgänge',
      'vollständiger Browser-Klicktest'
    )
  );
END $$;

CREATE OR REPLACE FUNCTION public.knowledge_qa_law_filter_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $selftest$
DECLARE
  v_actor uuid := auth.uid();
  v_suffix text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_token text := 'FILTER-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_manage boolean := false;
  v_law private.legal_selftest_law;
  v_content uuid;
  v_law_only uuid;
  v_open uuid;
  v_page jsonb;
  v_next jsonb;
  v_counts jsonb;
  v_first uuid;
  v_second uuid;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean := false;
  -- Antwortinhalt: Der CHECK knowledge_questions_check verlangt zu einer
  -- beantworteten Frage (answer_text, answered_at) einen Inhalt.
  v_doc jsonb := jsonb_build_object(
    'root', jsonb_build_object(
      'type', 'root', 'format', '', 'indent', 0, 'version', 1, 'direction', 'ltr',
      'children', jsonb_build_array()
    )
  );
  v_blocked boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Schreibberechtigung für Wissenseinträge – Gesetzesfilter nicht prüfbar.'
    );
  END IF;
  v_manage := public.knowledge_qa_can_access(p_tenant, 'knowledge.manage');

  BEGIN
    v_law := private.legal_selftest_create_act(
      p_tenant,
      '[SELFTEST] Filtergesetz ' || v_suffix,
      'FPG-' || v_suffix,
      'land'
    );

    IF v_law.id IS NULL THEN
      v_checks := v_checks || jsonb_build_object('law_available', false);
    ELSE
      INSERT INTO public.knowledge_questions(
        tenant_id, title, description, created_by, updated_by,
        answer_content, answer_text, answer_short, answered_by, answered_at
      ) VALUES (
        p_tenant, '[SELFTEST] Inhaltstreffer ' || v_suffix, '',
        v_actor, v_actor,
        v_doc,
        'Die Marke ' || v_token || ' steht im eigentlichen Wissensinhalt.',
        'Inhaltstreffer', v_actor, now()
      ) RETURNING id INTO v_content;

      INSERT INTO public.knowledge_questions(
        tenant_id, title, description, created_by, updated_by,
        answer_content, answer_text, answer_short, answered_by, answered_at
      ) VALUES (
        p_tenant, '[SELFTEST] Normtreffer ' || v_suffix, '',
        v_actor, v_actor,
        v_doc,
        'Erstattung nach dem Filterprüfgesetz.',
        'Normtreffer', v_actor, now()
      ) RETURNING id INTO v_law_only;

      INSERT INTO public.knowledge_questions(
        tenant_id, title, description, created_by, updated_by
      ) VALUES (
        p_tenant, '[SELFTEST] Offene Filterfrage ' || v_suffix, '',
        v_actor, v_actor
      ) RETURNING id INTO v_open;

      -- Zwei Normen derselben Frage: Die Liste darf die Frage nur einmal liefern.
      INSERT INTO public.knowledge_law_links(
        tenant_id, legal_act_id, question_id, provision_reference, created_by
      ) VALUES
        (p_tenant, v_law.id, v_content, NULL, v_actor),
        (p_tenant, v_law.id, v_content, '§ 5', v_actor),
        (p_tenant, v_law.id, v_law_only, '§ 77 Abs. 4', v_actor),
        (p_tenant, v_law.id, v_open, NULL, v_actor);

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '', 'answers', 20, NULL, '', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'law_filter_total', (v_page->>'total_count')::integer = 2,
        'law_filter_distinct',
          (SELECT count(DISTINCT item->>'id') = count(*)
           FROM jsonb_array_elements(v_page->'items') item),
        'law_filter_members',
          (SELECT bool_and((item->>'id')::uuid IN (v_content, v_law_only))
           FROM jsonb_array_elements(v_page->'items') item)
      );

      SELECT to_jsonb(c) INTO v_counts
      FROM public.knowledge_qa_counts(p_tenant, v_law.id) c;
      v_checks := v_checks || jsonb_build_object(
        'counts_answers', (v_counts->>'answers')::integer = 2,
        'counts_open', (v_counts->>'open')::integer = 1
      );

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, v_token, 'answers', 20, NULL, '', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'content_search_finds', (v_page->>'total_count')::integer = 1
          AND (v_page->'items'->0->>'id')::uuid = v_content
      );

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, 'FPG-' || v_suffix, 'answers', 20, NULL, '', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'short_title_search', (v_page->>'total_count')::integer = 2
      );

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '§ 77', 'answers', 20, NULL, '', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'provision_search', (v_page->>'total_count')::integer = 1
          AND (v_page->'items'->0->>'id')::uuid = v_law_only
      );

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '', 'answers', 20, NULL, 'open', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'status_combination', (v_page->>'total_count')::integer = 0
      );

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '', 'open', 20, NULL, '', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'open_view_combination', (v_page->>'total_count')::integer = 1
          AND (v_page->'items'->0->>'id')::uuid = v_open
      );

      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '', 'answers', 1, NULL, '', '', 'updated', '', '', v_law.id
      ) x;
      v_next := v_page->'next_cursor';
      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '', 'answers', 1, v_next, '', '', 'updated', '', '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'pagination_total', (v_page->>'total_count')::integer = 2,
        'pagination_cursor', v_next IS NOT NULL
          AND jsonb_array_length(v_page->'items') = 1
      );

      BEGIN
        PERFORM 1 FROM public.knowledge_qa_list(
          p_tenant, '', 'answers', 1, NULL, '', '', 'updated', '', '', gen_random_uuid()
        );
        v_blocked := false;
      EXCEPTION
        WHEN insufficient_privilege THEN v_blocked := true;
      END;
      v_checks := v_checks || jsonb_build_object('foreign_law_rejected', v_blocked);

      -- Kombination mit Themen: ein Themenfilter bleibt neben p_law wirksam.
      -- `topics` verlangt name und label; ohne name bricht der Insert an der
      -- NOT-NULL-Bedingung ab und der ganze Filtertest endet mit einem Fehler.
      INSERT INTO public.topics(id, tenant_id, label, name)
      VALUES (gen_random_uuid(), p_tenant, '[SELFTEST] Filterthema ' || v_suffix,
              '[SELFTEST] Filterthema ' || v_suffix);
      INSERT INTO public.knowledge_question_topics(tenant_id, question_id, topic_id)
      SELECT p_tenant, v_content, id
      FROM public.topics
      WHERE tenant_id = p_tenant AND label = '[SELFTEST] Filterthema ' || v_suffix;
      SELECT to_jsonb(x) INTO v_page
      FROM public.knowledge_qa_list(
        p_tenant, '', 'answers', 20, NULL, '', '', 'updated',
        (SELECT id::text FROM public.topics
         WHERE tenant_id = p_tenant AND label = '[SELFTEST] Filterthema ' || v_suffix),
        '', v_law.id
      ) x;
      v_checks := v_checks || jsonb_build_object(
        'topic_combination', (v_page->>'total_count')::integer = 1
          AND (v_page->'items'->0->>'id')::uuid = v_content
      );
    END IF;

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX027';
  EXCEPTION
    WHEN SQLSTATE 'ZX027' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT coalesce(bool_and(value::boolean), false) INTO v_ok FROM jsonb_each_text(v_checks);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'mode', 'rollback',
    'checks', v_checks,
    'unverified', CASE WHEN v_manage THEN
      jsonb_build_array(
        'Sichtbarkeit privat markierter Fragen (PGlite-Datenbanktest)',
        'unscharfer Titelfallback mit Gesetzesbezug (PGlite-Datenbanktest)'
      )
    ELSE
      jsonb_build_array(
'Sichtbarkeit privat markierter Fragen (PGlite-Datenbanktest)',
        'unscharfer Titelfallback mit Gesetzesbezug (PGlite-Datenbanktest)'
      )
    END
  );
END $selftest$;

-- ---------------------------------------------------------------------------
-- 13. Selbsttests: Vorgänge, Chronik, Katalog und einheitliche Basis
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.law_proceedings_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'LP-ST-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_law private.legal_selftest_law;
  v_legislature smallint;
  v_vorgangs_id text;
  v_first public.law_proceedings;
  v_second public.law_proceedings;
  v_checks jsonb := '{}'::jsonb;
  v_duplicate_blocked boolean := false;
  v_invalid_relation_blocked boolean := false;
  v_unknown_proceeding_blocked boolean := false;
  v_stale_update_blocked boolean := false;
  v_stale_remove_blocked boolean := false;
  v_remaining integer := 0;
  v_parlis_before integer := 0;
  v_parlis_after integer := 0;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Schreibberechtigung für Gesetzeszuordnungen – Schreibprüfungen nicht ausführbar.'
    );
  END IF;

  BEGIN
    SELECT count(*) INTO v_parlis_before FROM public.parlis_proceedings;

    v_law := private.legal_selftest_create_act(
      p_tenant,
      '[SELFTEST] Gesetz für Vorgangszuordnungen',
      v_key,
      'land'
    );

    -- Nur noch nicht zugeordnete Vorgänge wählen, damit der Selbsttest auch
    -- bei bestehenden Zuordnungen deterministisch bleibt.
    SELECT p.legislature, p.vorgangs_id INTO v_legislature, v_vorgangs_id
    FROM public.parlis_proceedings p
    WHERE NOT EXISTS (
      SELECT 1 FROM public.law_proceedings lp
      WHERE lp.tenant_id = p_tenant
        AND lp.legal_act_id = v_law.id
        AND lp.legislature = p.legislature
        AND lp.vorgangs_id = p.vorgangs_id
    )
    ORDER BY p.legislature DESC, p.vorgangs_id
    LIMIT 1;

    IF v_legislature IS NULL THEN
      RETURN jsonb_build_object(
        'ok', true,
        'skipped', 'Kein PARLIS-Vorgang importiert – Zuordnung nicht prüfbar.'
      );
    END IF;

    v_first := public.law_proceeding_link_create(
      p_tenant, v_law.id, v_legislature, v_vorgangs_id, 'gesetzentwurf',
      '  Art. 1  ', '  Erster Bezug  '
    );
    v_checks := v_checks || jsonb_build_object(
      'created_trimmed', v_first.provision_reference = 'Art. 1'
        AND v_first.note = 'Erster Bezug',
      'identity_from_session', v_first.created_by = v_actor
        AND v_first.updated_by = v_actor,
      'tenant_consistent', v_first.tenant_id = p_tenant
        AND v_first.legal_act_id = v_law.id
        AND v_first.legislature = v_legislature
        AND v_first.vorgangs_id = v_vorgangs_id,
      'starts_active', v_first.revision = 1
    );

    BEGIN
      PERFORM public.law_proceeding_link_create(
        p_tenant, v_law.id, v_legislature, v_vorgangs_id, 'gesetzentwurf'
      );
    EXCEPTION WHEN unique_violation THEN
      v_duplicate_blocked := true;
    END;

    v_second := public.law_proceeding_link_create(
      p_tenant, v_law.id, v_legislature, v_vorgangs_id, 'aenderungsantrag'
    );
    v_checks := v_checks || jsonb_build_object(
      'second_relation_allowed', v_second.id <> v_first.id,
      'optional_fields_null', v_second.provision_reference IS NULL AND v_second.note IS NULL
    );

    BEGIN
      PERFORM public.law_proceeding_link_create(
        p_tenant, v_law.id, v_legislature, v_vorgangs_id, 'erfundener_typ'
      );
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_invalid_relation_blocked := true;
    END;

    BEGIN
      PERFORM public.law_proceeding_link_create(
        p_tenant, v_law.id, v_legislature, 'V-NICHT-VORHANDEN', 'antrag'
      );
    EXCEPTION WHEN SQLSTATE '23503' THEN
      v_unknown_proceeding_blocked := true;
    END;

    BEGIN
      PERFORM public.law_proceeding_link_update(
        v_first.id, v_first.revision + 1, 'stellungnahme', NULL, NULL
      );
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_update_blocked := true;
    END;

    v_first := public.law_proceeding_link_update(
      v_first.id, v_first.revision, 'stellungnahme', '  Art. 2  ', '  Überarbeitet  '
    );
    v_checks := v_checks || jsonb_build_object(
      'updated', v_first.revision = 2
        AND v_first.relation_type = 'stellungnahme'
        AND v_first.provision_reference = 'Art. 2'
        AND v_first.note = 'Überarbeitet'
        AND v_first.updated_by = v_actor
    );

    BEGIN
      PERFORM public.law_proceeding_link_remove(v_second.id, v_second.revision - 1);
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_remove_blocked := true;
    END;

    PERFORM public.law_proceeding_link_remove(v_second.id, v_second.revision);
    SELECT count(*) INTO v_remaining
    FROM public.law_proceedings
    WHERE id IN (v_first.id, v_second.id);

    v_checks := v_checks || jsonb_build_object(
      'duplicate_blocked', v_duplicate_blocked,
      'invalid_relation_blocked', v_invalid_relation_blocked,
      'unknown_proceeding_blocked', v_unknown_proceeding_blocked,
      'stale_update_blocked', v_stale_update_blocked,
      'stale_remove_blocked', v_stale_remove_blocked,
      'removed', NOT EXISTS (SELECT 1 FROM public.law_proceedings WHERE id = v_second.id),
      'remaining_links', v_remaining = 1
        AND EXISTS (SELECT 1 FROM public.law_proceedings WHERE id = v_first.id),
      'audit_created', EXISTS (
        SELECT 1 FROM public.law_proceeding_events
        WHERE link_id = v_first.id AND tenant_id = p_tenant
          AND event_type = 'created' AND actor_id = v_actor
      ),
      'audit_updated', EXISTS (
        SELECT 1 FROM public.law_proceeding_events
        WHERE link_id = v_first.id AND tenant_id = p_tenant
          AND event_type = 'updated' AND actor_id = v_actor
          AND snapshot->>'note' = 'Überarbeitet'
          AND (snapshot->>'revision')::integer = 2
      ),
      'audit_removed', EXISTS (
        SELECT 1 FROM public.law_proceeding_events
        WHERE link_id = v_second.id AND tenant_id = p_tenant
          AND event_type = 'removed' AND actor_id = v_actor
      ),
      'event_has_legal_act', EXISTS (
        SELECT 1 FROM public.law_proceeding_events
        WHERE link_id = v_first.id AND tenant_id = p_tenant
          AND legal_act_id = v_law.id
      ),
      'parlis_unchanged', (SELECT count(*) FROM public.parlis_proceedings) = v_parlis_before,
      'direct_writes_revoked',
        NOT has_table_privilege('authenticated', 'public.law_proceedings', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.law_proceedings', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.law_proceedings', 'DELETE')
        AND NOT has_table_privilege('authenticated', 'public.law_proceeding_events', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.law_proceeding_events', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.law_proceeding_events', 'DELETE'),
      'parlis_write_revoked',
        NOT has_table_privilege('authenticated', 'public.parlis_proceedings', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.parlis_proceedings', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.parlis_proceedings', 'DELETE')
    );

    SELECT count(*) INTO v_parlis_after FROM public.parlis_proceedings;
    v_checks := v_checks || jsonb_build_object('parlis_count_stable', v_parlis_after = v_parlis_before);

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX026';
  EXCEPTION
    WHEN SQLSTATE 'ZX026' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT coalesce(bool_and(value::boolean), false) INTO v_ok FROM jsonb_each_text(v_checks);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'mode', 'rollback',
    'checks', v_checks,
    'unverified', jsonb_build_array(
      'mandantenübergreifender Zugriff im Server-Selbsttest',
      'gleichzeitige Schreibvorgänge',
      'Archivprüfung (Archivierung erfolgt ausschließlich durch den Super-Admin)'
    )
  );
END $$;

ALTER FUNCTION public.law_proceedings_selftest(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_proceedings_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_proceedings_selftest(uuid) TO authenticated, service_role;

-- Chronik: ein zentraler Rechtsakt, mandantenbezogenes Wissen und ein
-- parlamentarischer Vorgang in einer serverseitig gefilterten Leseansicht.
CREATE OR REPLACE FUNCTION public.legislative_memory_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'LM-ST-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_law private.legal_selftest_law;
  v_question public.knowledge_questions;
  v_link public.knowledge_law_links;
  v_page jsonb;
  v_items jsonb;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean := false;
  v_legislature smallint := 99;
  v_vorgangs_id text := 'ST-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_blocked boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Schreibberechtigung für Wissen – Chronik nicht prüfbar.'
    );
  END IF;

  BEGIN
    v_law := private.legal_selftest_create_act(
      p_tenant,
      '[SELFTEST] Chronikgesetz ' || v_key,
      v_key,
      'land'
    );

    -- Synthetischer PARLIS-Vorgang, damit die Chronik beide Quellen verbindet.
    INSERT INTO public.parlis_proceedings (
      legislature, vorgangs_id, titel, drucksache, vorgangstyp, datum
    ) VALUES (
      v_legislature, v_vorgangs_id,
      '[SELFTEST] Parlamentarischer Vorgang', 'Drucksache 99/1', 'Gesetzentwurf', DATE '2026-02-01'
    );

    PERFORM public.law_proceeding_link_create(
      p_tenant, v_law.id, v_legislature, v_vorgangs_id, 'gesetzentwurf', '§ 5'
    );

    v_question := public.knowledge_qa_create_question_with_law(
      p_tenant,
      '[SELFTEST] Chronikfrage',
      'Wissen zur Chronik.',
      NULL,
      v_law.id,
      '  § 5  ',
      DATE '2026-01-15'
    );
    v_question := public.knowledge_qa_save_answer(
      v_question.id,
      v_question.revision,
      jsonb_build_object(
        'root', jsonb_build_object(
          'type', 'root',
          'children', jsonb_build_array(
            jsonb_build_object(
              'type', 'paragraph',
              'children', jsonb_build_array(
                jsonb_build_object('type', 'text', 'text', 'Antwort für die Chronik.')
              )
            )
          )
        )
      ),
      'Antwort für die Chronik.'
    );

    SELECT to_jsonb(c) INTO v_page
    FROM public.law_chronology(p_tenant, v_law.id, 'all', NULL, NULL, NULL, 50, 0) c;
    v_items := coalesce(v_page->'items', '[]'::jsonb);
    v_checks := v_checks || jsonb_build_object(
      'chronology_has_knowledge', EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_items) item
        WHERE item->>'kind' = 'knowledge'
          AND (item->>'question_id')::uuid = v_question.id
      ),
      'chronology_has_proceeding', EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_items) item
        WHERE item->>'kind' = 'proceeding'
          AND item->>'vorgangs_id' = v_vorgangs_id
      ),
      'chronology_separates_dates', EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_items) item
        WHERE item->>'kind' = 'knowledge'
          AND item->>'legal_as_of' = '2026-01-15'
      ),
      'chronology_total_matches', (v_page->>'total_count')::integer
        = jsonb_array_length(v_items)
    );

    SELECT to_jsonb(c) INTO v_page
    FROM public.law_chronology(p_tenant, v_law.id, 'proceeding', NULL, NULL, NULL, 50, 0) c;
    v_checks := v_checks || jsonb_build_object(
      'kind_filter', NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(coalesce(v_page->'items', '[]'::jsonb)) item
        WHERE item->>'kind' <> 'proceeding'
      )
    );

    SELECT to_jsonb(c) INTO v_page
    FROM public.law_chronology(p_tenant, v_law.id, 'all', NULL, NULL, '§ 5', 50, 0) c;
    v_checks := v_checks || jsonb_build_object(
      'provision_filter', (v_page->>'total_count')::integer >= 1
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(coalesce(v_page->'items', '[]'::jsonb)) item
          WHERE position('§ 5' IN coalesce(item->>'provision_reference', '')) = 0
        )
    );

    SELECT to_jsonb(c) INTO v_page
    FROM public.law_chronology(p_tenant, v_law.id, 'knowledge', DATE '2026-01-01', DATE '2026-12-31', NULL, 1, 0) c;
    v_checks := v_checks || jsonb_build_object(
      'date_and_pagination', (v_page->>'total_count')::integer = 1
        AND jsonb_array_length(coalesce(v_page->'items', '[]'::jsonb)) = 1
    );

    BEGIN
      PERFORM 1 FROM public.law_chronology(p_tenant, gen_random_uuid(), 'all', NULL, NULL, NULL, 5, 0);
      v_blocked := false;
    EXCEPTION WHEN insufficient_privilege THEN
      v_blocked := true;
    END;
    v_checks := v_checks || jsonb_build_object('unknown_act_rejected', v_blocked);

    -- Der lokale Gesetzesbestand existiert nicht mehr: keine Tabelle, keine
    -- Anlage-RPC. Die Chronik liest ausschließlich den zentralen Rechtsakt.
    v_checks := v_checks || jsonb_build_object(
      'local_laws_removed', to_regclass('public.laws') IS NULL,
      'local_law_create_removed',
        to_regprocedure('public.laws_create(uuid,text,text,text,text,text)') IS NULL
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX028';
  EXCEPTION
    WHEN SQLSTATE 'ZX028' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT coalesce(bool_and(value::boolean), false) INTO v_ok FROM jsonb_each_text(v_checks);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'mode', 'rollback',
    'checks', v_checks,
    'unverified', jsonb_build_array(
      'echte PARLIS-Daten und importierte Wahlperioden',
      'gleichzeitige Schreibvorgänge'
    )
  );
END $$;

ALTER FUNCTION public.legislative_memory_selftest(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legislative_memory_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legislative_memory_selftest(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.law_catalog_central_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_checks jsonb := '{}'::jsonb;
  v_items jsonb;
  v_law private.legal_selftest_law;
  v_pinned jsonb;
  v_ok boolean := false;
  v_question public.knowledge_questions;
  v_blocked boolean := false;
  v_total bigint;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  BEGIN
    v_law := private.legal_selftest_create_act(
      p_tenant,
      '[SELFTEST] Zentraler Katalog ' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
      'LWG-ZK-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
      'land'
    );

    SELECT coalesce(items, '[]'::jsonb), coalesce(total_count, 0)
      INTO v_items, v_total
      FROM public.law_catalog_list(p_tenant, '', false, 50, 0);
    v_checks := v_checks || jsonb_build_object(
      'central_list_contains_act', EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_items) item
        WHERE item->>'id' = v_law.id::text
          AND item->>'catalog_kind' = 'central'
          AND item->>'tenant_id' = p_tenant::text
      ),
      'central_list_bounded', v_total >= jsonb_array_length(v_items)
    );

    SELECT coalesce(items, '[]'::jsonb) INTO v_items
      FROM public.law_catalog_list(p_tenant, v_law.short_title, false, 50, 0);
    v_checks := v_checks || jsonb_build_object(
      'search_by_short_title', EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_items) item
        WHERE item->>'id' = v_law.id::text
      )
    );

    SELECT coalesce(items, '[]'::jsonb) INTO v_items
      FROM public.law_catalog_list(p_tenant, '__selftest_kein_treffer__', false, 50, 0);
    v_checks := v_checks || jsonb_build_object(
      'search_without_match_empty', jsonb_array_length(v_items) = 0
    );

    PERFORM public.law_catalog_pin_set(p_tenant, v_law.id, true);
    SELECT coalesce(items, '[]'::jsonb) INTO v_pinned
      FROM public.law_catalog_list(p_tenant, '', true, 50, 0);
    v_checks := v_checks || jsonb_build_object(
      'pin_visible', EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_pinned) item
        WHERE item->>'id' = v_law.id::text AND (item->>'pinned')::boolean
      )
    );
    PERFORM public.law_catalog_pin_set(p_tenant, v_law.id, false);
    SELECT coalesce(items, '[]'::jsonb) INTO v_pinned
      FROM public.law_catalog_list(p_tenant, '', true, 50, 0);
    v_checks := v_checks || jsonb_build_object(
      'unpin_removed', NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_pinned) item
        WHERE item->>'id' = v_law.id::text
      )
    );

    -- Wissen bleibt mandantenbezogen und erscheint als Zähler am Rechtsakt.
    v_question := public.knowledge_qa_create_question_with_law(
      p_tenant, '[SELFTEST] Katalogwissen', '', NULL, v_law.id
    );
    SELECT coalesce(items, '[]'::jsonb) INTO v_items
      FROM public.law_catalog_list(p_tenant, '', false, 50, 0);
    v_checks := v_checks || jsonb_build_object(
      'knowledge_count_is_tenant_owned', EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_items) item
        WHERE item->>'id' = v_law.id::text
          AND (item->>'knowledge_count')::integer = 1
      )
    );

    BEGIN
      PERFORM 1 FROM public.law_catalog_list(gen_random_uuid(), '', false, 5, 0);
      v_blocked := false;
    EXCEPTION WHEN insufficient_privilege THEN
      v_blocked := true;
    END;
    v_checks := v_checks || jsonb_build_object('foreign_tenant_rejected', v_blocked);

    v_checks := v_checks || jsonb_build_object(
      'local_laws_removed', to_regclass('public.laws') IS NULL,
      'no_local_law_links',
        NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'knowledge_law_links'
            AND column_name = 'law_id'
        )
    );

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
    'unverified', jsonb_build_array(
      'gleichzeitige Schreibvorgänge',
      'Super-Admin-Veröffentlichung im selben Lauf'
    )
  );
END $$;

ALTER FUNCTION public.law_catalog_central_selftest(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_catalog_central_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_catalog_central_selftest(uuid) TO authenticated, service_role;

-- Prüft die neue Grundregel selbst: Nur der zentrale Bestand liefert
-- Gesetzestexte, Wissen bleibt im Büro, und es gibt keinen lokalen Schreibpfad.
CREATE OR REPLACE FUNCTION public.legal_base_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_law private.legal_selftest_law;
  v_question public.knowledge_questions;
  v_link public.knowledge_law_links;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean := false;
  v_blocked boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Schreibberechtigung für Wissen – Grundregel nicht prüfbar.'
    );
  END IF;

  BEGIN
    v_law := private.legal_selftest_create_act(
      p_tenant,
      '[SELFTEST] Einheitliche Gesetzesbasis',
      'EB-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
      'land'
    );

    v_question := public.knowledge_qa_create_question_with_law(
      p_tenant,
      '[SELFTEST] Wissen am zentralen Gesetz',
      'Bleibt im Büro und wird dort beantwortet.',
      NULL,
      v_law.id,
      '  § 1  ',
      DATE '2026-01-01'
    );

    SELECT * INTO v_link
    FROM public.knowledge_law_links
    WHERE question_id = v_question.id AND tenant_id = p_tenant;

    v_checks := v_checks || jsonb_build_object(
      'central_act_is_source', v_link.legal_act_id = v_law.id,
      'question_stays_tenant_owned', v_question.tenant_id = p_tenant,
      'no_local_law_table', to_regclass('public.laws') IS NULL,
      'no_local_law_create',
        to_regprocedure('public.laws_create(uuid,text,text,text,text,text)') IS NULL,
      'no_local_law_update',
        to_regprocedure('public.laws_update(uuid,integer,text,text,text,text,text)') IS NULL,
      'no_local_law_archive',
        to_regprocedure('public.laws_archive(uuid,integer)') IS NULL
    );

    -- Ein zweites Büro kann den Rechtsakt lesen, aber nicht dessen Wissen.
    BEGIN
      PERFORM 1 FROM public.law_knowledge_list(gen_random_uuid(), v_law.id, 5, 0);
      v_blocked := false;
    EXCEPTION WHEN insufficient_privilege THEN
      v_blocked := true;
    END;
    v_checks := v_checks || jsonb_build_object('knowledge_is_tenant_scoped', v_blocked);

    RAISE EXCEPTION 'rollback legal base selftest' USING ERRCODE = 'ZX029';
  EXCEPTION
    WHEN SQLSTATE 'ZX029' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT coalesce(bool_and(value::boolean), false) INTO v_ok FROM jsonb_each_text(v_checks);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'mode', 'rollback',
    'checks', v_checks,
    'unverified', jsonb_build_array(
      'gleichzeitige Schreibvorgänge',
      'Browser-Klicktest der zentralen Detailseite'
    )
  );
END $$;

ALTER FUNCTION public.legal_base_selftest(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_base_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_base_selftest(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_base_selftest(uuid) IS
  'Prüft zurückgerollt, dass nur der zentrale Rechtsbestand Gesetzestexte liefert und Wissen mandantenbezogen bleibt.';

-- Die umgestellten Selbsttests behalten ihre bisherigen Ausführungsrechte.
ALTER FUNCTION public.knowledge_law_links_selftest(uuid) OWNER TO postgres;
ALTER FUNCTION public.knowledge_law_links_lifecycle_selftest(uuid) OWNER TO postgres;
ALTER FUNCTION public.knowledge_law_detail_actions_selftest(uuid) OWNER TO postgres;
ALTER FUNCTION public.knowledge_qa_law_filter_selftest(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.knowledge_law_links_selftest(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_law_links_lifecycle_selftest(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_law_detail_actions_selftest(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_qa_law_filter_selftest(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.knowledge_law_links_selftest(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.knowledge_law_links_lifecycle_selftest(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.knowledge_law_detail_actions_selftest(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.knowledge_qa_law_filter_selftest(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 14. Aufräumen: der gemeinsame Dual-Scope-Auflöser entfällt
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.knowledge_law_scope(uuid, uuid);

-- Der lokale Gesetzeskatalog ist vollständig entfernt. Übrig bleibt der
-- zentrale Rechtsbestand; Wissen und seine Bezüge bleiben je Büro getrennt.
COMMENT ON TABLE public.knowledge_law_links IS
  'Mandantenbezogene Wissensbezüge auf veröffentlichte zentrale Rechtsakte und Normen; es gibt keine lokalen Gesetzestexte mehr.';
