-- Interne Gesetzesbezüge für eine begrenzte Menge sichtbarer PARLIS-Vorgänge.
--
-- Die PARLIS-Ansicht lädt Vorgänge seitenweise. Damit die Bezüge nicht pro
-- Karte einzeln abgefragt werden (N+1), liefert diese Funktion die Bezüge für
-- einen Block von Vorgängen in einem Aufruf. Sie liest ausschließlich die
-- mandantenbezogenen Zuordnungen und die Gesetzeskopfdaten des eigenen Büros;
-- die öffentlichen PARLIS-Daten werden nicht verändert.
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
        'law_id', lp.law_id,
        'legislature', lp.legislature,
        'vorgangs_id', lp.vorgangs_id,
        'relation_type', lp.relation_type,
        'provision_reference', lp.provision_reference,
        'note', lp.note,
        'revision', lp.revision,
        'law', jsonb_build_object(
          'id', l.id,
          'title', l.title,
          'short_title', l.short_title,
          'archived_at', l.archived_at
        )
      )
      ORDER BY l.title, lp.relation_type, lp.id
    )
    FROM public.law_proceedings lp
    JOIN public.laws l
      ON l.id = lp.law_id
     AND l.tenant_id = lp.tenant_id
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

REVOKE ALL ON FUNCTION public.law_proceeding_targets(uuid, jsonb)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.law_proceeding_targets(uuid, jsonb)
  TO authenticated, service_role;

-- Die vorhandene Eindeutigkeit beginnt mit (tenant_id, law_id); für die
-- Suche nach Vorgängen eines Blocks braucht es den umgekehrten Zugriff.
CREATE INDEX IF NOT EXISTS law_proceedings_target_lookup_idx
  ON public.law_proceedings (tenant_id, legislature, vorgangs_id);

COMMENT ON FUNCTION public.law_proceeding_targets(uuid, jsonb) IS
  'Liefert die internen Gesetzesbezüge für bis zu 200 PARLIS-Vorgänge eines Büros in einem Aufruf, ausschließlich für aktive Mitglieder des Mandanten. Öffentliche PARLIS-Daten bleiben unverändert.';
