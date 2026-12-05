-- F-05: Gesetzesbezüge bleiben auch an archivierten Wissensfragen entfernbar.
--
-- Bisher verweigerte knowledge_law_link_remove jede Zuordnung an einer
-- archivierten Frage; damit blieben falsche oder veraltete Gesetzesbezüge an
-- geschlossenen Fragen dauerhaft bestehen. Zusammengeführte Fragen und
-- übernommene Zuordnungen (superseded) bleiben unverändert gesperrt: dort
-- gehört der Bezug zur Zielfrage und ist nur noch im Verlauf sichtbar.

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
  IF q.merged_into IS NOT NULL THEN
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

COMMENT ON FUNCTION public.knowledge_law_link_remove(uuid, integer) IS
  'Entfernt einen Gesetzesbezug auch an einer archivierten Wissensfrage; Zusammengeführte Fragen und übernommene Zuordnungen bleiben gesperrt.';
