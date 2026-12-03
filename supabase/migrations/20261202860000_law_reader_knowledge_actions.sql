-- Wissensaktionen direkt an der gelesenen Norm.
--
-- Die Frage und ihre Normverknüpfung bleiben ein einziger Schreibvorgang. Die
-- strukturierten IDs werden wie beim Einzel-Link durch den Trigger validiert;
-- schlägt die Prüfung fehl, wird auch die Frage zurückgerollt. Bestehende
-- Aufrufer ohne strukturierte Parameter bleiben durch Defaults gültig.

DROP FUNCTION IF EXISTS public.knowledge_qa_create_question_with_law(
  uuid, text, text, uuid, uuid, text, date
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
  v_law public.laws;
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

  SELECT * INTO v_law
  FROM public.laws
  WHERE id = p_law
  FOR SHARE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_law.tenant_id, 'knowledge.write') THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF v_law.tenant_id IS DISTINCT FROM p_tenant THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF v_law.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archivierte Gesetze können nicht neu zugeordnet werden.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.knowledge_questions (
    tenant_id, title, description, assigned_to, created_by, updated_by
  ) VALUES (
    p_tenant, btrim(p_title), coalesce(p_description, ''), p_assigned_to, auth.uid(), auth.uid()
  )
  RETURNING * INTO result;

  -- Der Trigger knowledge_law_link_validate_provision prüft auch hier die
  -- Kette Mandant -> Gesetz -> Rechtsakt -> Norm -> veröffentlichte Fassung.
  -- Ein Fehler rollt die zuvor angelegte Frage im selben Statement zurück.
  INSERT INTO public.knowledge_law_links (
    tenant_id, law_id, question_id, provision_reference, legal_as_of,
    legal_provision_id, legal_provision_version_id, created_by
  ) VALUES (
    result.tenant_id, v_law.id, result.id, v_provision, p_legal_as_of,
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

ALTER FUNCTION public.knowledge_qa_create_question_with_law(
  uuid, text, text, uuid, uuid, text, date, uuid, uuid
) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.knowledge_qa_create_question_with_law(
  uuid, text, text, uuid, uuid, text, date, uuid, uuid
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_qa_create_question_with_law(
  uuid, text, text, uuid, uuid, text, date, uuid, uuid
) TO authenticated, service_role;

-- Eine einzige, gebündelte Abfrage für die Zähler im Inhaltsverzeichnis.
-- Die Zählung bezieht sich auf die dauerhafte Normidentität und ist damit
-- unabhängig von der gerade gelesenen Fassung. Sichtbarkeit und Mandant
-- kommen aus den bestehenden RLS-geschützten Zeilen.
CREATE OR REPLACE FUNCTION public.law_provision_knowledge_counts(
  p_tenant uuid,
  p_law uuid
) RETURNS TABLE(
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
  IF NOT EXISTS (
    SELECT 1
    FROM public.laws l
    WHERE l.id = p_law AND l.tenant_id = p_tenant
  ) THEN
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
    AND l.law_id = p_law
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

COMMENT ON FUNCTION public.law_provision_knowledge_counts(uuid, uuid) IS
  'Gebündelte sichtbare Wissens- und Offen-Zähler je dauerhafter Normidentität einer Gesetzesakte.';
