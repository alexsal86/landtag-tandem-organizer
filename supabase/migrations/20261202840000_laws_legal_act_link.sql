-- Optionale Verknüpfung des mandantenbezogenen Gesetzeskatalogs mit dem
-- globalen öffentlichen Rechtsbestand.
--
-- Die Verknüpfung ist additiv: bestehende Gesetze bleiben ohne zentralen
-- Gesetzestext vollständig verwendbar. Ein interner Katalogeintrag kann
-- höchstens eine öffentliche Rechtsvorschrift referenzieren; umgekehrt ist
-- dieselbe öffentliche Vorschrift je Mandant nur einmal zugeordnet. Damit
-- werden versehentliche Doppelzuordnungen verhindert, ohne den globalen
-- Bestand zu verändern. Wissensbezüge und PARLIS-Verknüpfungen werden weder
-- gelesen noch geschrieben.
ALTER TABLE public.laws
  ADD COLUMN IF NOT EXISTS legal_act_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'laws_legal_act_fkey'
      AND conrelid = 'public.laws'::regclass
  ) THEN
    ALTER TABLE public.laws
      ADD CONSTRAINT laws_legal_act_fkey
      FOREIGN KEY (legal_act_id) REFERENCES public.legal_acts(id) ON DELETE RESTRICT;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS laws_tenant_legal_act_key
  ON public.laws (tenant_id, legal_act_id)
  WHERE legal_act_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS laws_legal_act_idx
  ON public.laws (legal_act_id)
  WHERE legal_act_id IS NOT NULL;

COMMENT ON COLUMN public.laws.legal_act_id IS
  'Optionale Referenz auf den globalen öffentlichen Rechtsbestand; je Mandant höchstens einmal vergeben.';

-- Append-only-Protokoll der Zuordnungsänderungen. Die Tabelle ist bewusst
-- unabhängig von Wissens- und PARLIS-Tabellen und wird nur vom Trigger
-- geschrieben; authenticated erhält ausschließlich Leserechte.
CREATE TABLE IF NOT EXISTS public.law_legal_act_link_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    law_id uuid NOT NULL REFERENCES public.laws(id) ON DELETE RESTRICT,
    previous_legal_act_id uuid REFERENCES public.legal_acts(id) ON DELETE RESTRICT,
    legal_act_id uuid REFERENCES public.legal_acts(id) ON DELETE RESTRICT,
    action text NOT NULL,
    changed_by uuid,
    changed_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT law_legal_act_link_events_action_check
      CHECK (action IN ('linked', 'changed', 'unlinked')),
    CONSTRAINT law_legal_act_link_events_change_check
      CHECK (
        (action = 'linked' AND previous_legal_act_id IS NULL AND legal_act_id IS NOT NULL)
        OR (action = 'changed' AND previous_legal_act_id IS NOT NULL
          AND legal_act_id IS NOT NULL AND previous_legal_act_id <> legal_act_id)
        OR (action = 'unlinked' AND previous_legal_act_id IS NOT NULL AND legal_act_id IS NULL)
      )
);

ALTER TABLE public.law_legal_act_link_events OWNER TO postgres;

CREATE INDEX IF NOT EXISTS law_legal_act_link_events_law_idx
  ON public.law_legal_act_link_events (tenant_id, law_id, changed_at DESC, id DESC);

ALTER TABLE public.law_legal_act_link_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY law_legal_act_link_events_read
  ON public.law_legal_act_link_events
  FOR SELECT TO authenticated
  USING (public.knowledge_qa_can_access(tenant_id, 'knowledge.manage'));

REVOKE ALL ON TABLE public.law_legal_act_link_events FROM anon, authenticated;
GRANT SELECT ON TABLE public.law_legal_act_link_events TO authenticated;
GRANT ALL ON TABLE public.law_legal_act_link_events TO service_role;

CREATE OR REPLACE FUNCTION public.laws_legal_act_link_audit()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.legal_act_id IS NULL THEN
      RETURN NEW;
    END IF;
    v_action := 'linked';
  ELSIF NEW.legal_act_id IS NOT DISTINCT FROM OLD.legal_act_id THEN
    RETURN NEW;
  ELSIF OLD.legal_act_id IS NULL THEN
    v_action := 'linked';
  ELSIF NEW.legal_act_id IS NULL THEN
    v_action := 'unlinked';
  ELSE
    v_action := 'changed';
  END IF;

  INSERT INTO public.law_legal_act_link_events (
    tenant_id, law_id, previous_legal_act_id, legal_act_id, action, changed_by
  ) VALUES (
    NEW.tenant_id,
    NEW.id,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.legal_act_id ELSE NULL END,
    NEW.legal_act_id,
    v_action,
    auth.uid()
  );

  RETURN NEW;
END $$;

ALTER FUNCTION public.laws_legal_act_link_audit() OWNER TO postgres;

DROP TRIGGER IF EXISTS trg_laws_legal_act_link_audit ON public.laws;
CREATE TRIGGER trg_laws_legal_act_link_audit
  AFTER INSERT OR UPDATE OF legal_act_id ON public.laws
  FOR EACH ROW EXECUTE FUNCTION public.laws_legal_act_link_audit();

REVOKE ALL ON FUNCTION public.laws_legal_act_link_audit() FROM PUBLIC, anon;

-- Durchsuchbare Auswahl für den Gesetzesdialog. Die Suche deckt Titel,
-- Kurzbezeichnung, amtliche Abkürzung und Rechtsgebiet ab und markiert
-- bereits vorhandene Zuordnungen desselben Mandanten.
CREATE OR REPLACE FUNCTION public.laws_legal_act_search(
  p_tenant uuid,
  p_query text DEFAULT '',
  p_limit integer DEFAULT 20
) RETURNS TABLE(items jsonb, total_count bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(coalesce(p_query, ''));
  v_pattern text;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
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
  WITH filtered AS (
    SELECT
      a.id,
      a.title,
      a.short_title,
      a.official_abbreviation,
      a.jurisdiction,
      a.official_reference,
      a.source_url,
      (
        SELECT count(*)::integer
        FROM public.legal_act_versions v
        WHERE v.act_id = a.id AND v.is_published
      ) AS published_version_count,
      linked.law_id AS linked_law_id,
      linked.law_title AS linked_law_title
    FROM public.legal_acts a
    LEFT JOIN LATERAL (
      SELECT l.id AS law_id, l.title AS law_title
      FROM public.laws l
      WHERE l.tenant_id = p_tenant
        AND l.legal_act_id = a.id
      ORDER BY l.archived_at NULLS FIRST, l.id
      LIMIT 1
    ) linked ON true
    WHERE v_query = ''
      OR a.title ILIKE v_pattern
      OR a.short_title ILIKE v_pattern
      OR coalesce(a.official_abbreviation, '') ILIKE v_pattern
      OR a.jurisdiction ILIKE v_pattern
      OR (CASE a.jurisdiction
        WHEN 'land' THEN 'Baden-Württemberg'
        WHEN 'bund' THEN 'Bund'
        WHEN 'eu' THEN 'Europäische Union'
        WHEN 'kommune' THEN 'Kommunal'
        ELSE 'Sonstige'
      END) ILIKE v_pattern
  ), page AS (
    SELECT *
    FROM filtered
    ORDER BY
      CASE
        WHEN v_query = '' THEN 0
        WHEN lower(short_title) = lower(v_query)
          OR lower(coalesce(official_abbreviation, '')) = lower(v_query) THEN 0
        WHEN lower(title) = lower(v_query) THEN 1
        WHEN lower(short_title) LIKE lower(v_query) || '%' THEN 2
        WHEN lower(title) LIKE lower(v_query) || '%' THEN 3
        ELSE 4
      END,
      title,
      id
    LIMIT v_limit
  )
  SELECT
    coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY title, id) FROM page), '[]'::jsonb),
    (SELECT count(*) FROM filtered);
END $$;

ALTER FUNCTION public.laws_legal_act_search(uuid, text, integer) OWNER TO postgres;

-- Anlage mit optionaler Zuordnung. laws_create bleibt unverändert für
-- bestehende Aufrufer; die neue Funktion prüft zusätzlich die öffentliche
-- Referenz und setzt sie in derselben Transaktion.
CREATE OR REPLACE FUNCTION public.laws_create_linked(
  p_tenant uuid,
  p_title text,
  p_short_title text,
  p_jurisdiction text,
  p_official_url text DEFAULT NULL,
  p_description text DEFAULT '',
  p_legal_act uuid DEFAULT NULL
) RETURNS public.laws
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_result public.laws;
  v_constraint text;
BEGIN
  v_result := public.laws_create(
    p_tenant, p_title, p_short_title, p_jurisdiction, p_official_url, p_description
  );

  IF p_legal_act IS NOT NULL THEN
    UPDATE public.laws
    SET legal_act_id = p_legal_act,
        updated_by = auth.uid(),
        updated_at = now(),
        revision = revision + 1
    WHERE id = v_result.id
    RETURNING * INTO v_result;
  END IF;

  RETURN v_result;
EXCEPTION
  WHEN foreign_key_violation THEN
    RAISE EXCEPTION 'Die ausgewählte öffentliche Rechtsvorschrift existiert nicht.' USING ERRCODE = '23503';
  WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    IF v_constraint = 'laws_tenant_legal_act_key' THEN
      RAISE EXCEPTION 'Diese öffentliche Rechtsvorschrift ist im Büro bereits einem anderen Gesetz zugeordnet.' USING ERRCODE = '23505';
    END IF;
    RAISE;
END $$;

ALTER FUNCTION public.laws_create_linked(uuid, text, text, text, text, text, uuid) OWNER TO postgres;

-- Änderung der Katalogdaten zusammen mit der optionalen Zuordnung. Ein
-- NULL-Wert entfernt die Zuordnung ausdrücklich; laws_update allein lässt sie
-- unverändert. Beide Schreibvorgänge laufen in einer Transaktion.
CREATE OR REPLACE FUNCTION public.laws_update_linked(
  p_law uuid,
  p_expected_revision integer,
  p_title text,
  p_short_title text,
  p_jurisdiction text,
  p_official_url text DEFAULT NULL,
  p_description text DEFAULT '',
  p_legal_act uuid DEFAULT NULL
) RETURNS public.laws
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_result public.laws;
  v_constraint text;
BEGIN
  v_result := public.laws_update(
    p_law, p_expected_revision, p_title, p_short_title, p_jurisdiction,
    p_official_url, p_description
  );

  IF v_result.legal_act_id IS DISTINCT FROM p_legal_act THEN
    UPDATE public.laws
    SET legal_act_id = p_legal_act,
        updated_by = auth.uid(),
        updated_at = now(),
        revision = revision + 1
    WHERE id = v_result.id
    RETURNING * INTO v_result;
  END IF;

  RETURN v_result;
EXCEPTION
  WHEN foreign_key_violation THEN
    RAISE EXCEPTION 'Die ausgewählte öffentliche Rechtsvorschrift existiert nicht.' USING ERRCODE = '23503';
  WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    IF v_constraint = 'laws_tenant_legal_act_key' THEN
      RAISE EXCEPTION 'Diese öffentliche Rechtsvorschrift ist im Büro bereits einem anderen Gesetz zugeordnet.' USING ERRCODE = '23505';
    END IF;
    RAISE;
END $$;

ALTER FUNCTION public.laws_update_linked(uuid, integer, text, text, text, text, text, uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.laws_legal_act_search(uuid, text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.laws_create_linked(uuid, text, text, text, text, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.laws_update_linked(uuid, integer, text, text, text, text, text, uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.laws_legal_act_search(uuid, text, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.laws_create_linked(uuid, text, text, text, text, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.laws_update_linked(uuid, integer, text, text, text, text, text, uuid) TO authenticated, service_role;

COMMENT ON TABLE public.law_legal_act_link_events IS
  'Append-only-Protokoll der Verknüpfung zwischen mandantenbezogenen Gesetzen und dem globalen Rechtsbestand.';
COMMENT ON FUNCTION public.laws_legal_act_search(uuid, text, integer) IS
  'Durchsucht öffentliche Rechtsvorschriften nach Titel, Kurzbezeichnung, Abkürzung und Rechtsgebiet und markiert bestehende Mandantenzuordnungen.';
COMMENT ON FUNCTION public.laws_create_linked(uuid, text, text, text, text, text, uuid) IS
  'Legt ein Gesetz an und verknüpft es optional atomar mit einer öffentlichen Rechtsvorschrift.';
COMMENT ON FUNCTION public.laws_update_linked(uuid, integer, text, text, text, text, text, uuid) IS
  'Ändert ein Gesetz und setzt oder entfernt optional atomar die öffentliche Zuordnung.';
