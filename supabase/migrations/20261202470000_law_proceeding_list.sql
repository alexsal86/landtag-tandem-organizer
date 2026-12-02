-- Begrenzte, filterbare Vorgangsliste eines Gesetzes für die Gesetzesakte.
--
-- Die Liste liefert ausschließlich Verweise und die unveränderten
-- PARLIS-Kopfdaten. Sie ist serverseitig paginiert und filtert nach
-- Wahlperiode und fachlichem Beziehungstyp; die Kennzahlen werden aus denselben
-- sichtbaren Zeilen gebildet.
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
  -- Nicht vorhandene und fremde Gesetze liefern denselben Fehler, damit die
  -- Abfrage keine Existenz fremder Katalogeinträge verrät.
  IF NOT EXISTS (
    SELECT 1
    FROM public.laws l
    WHERE l.id = p_law AND l.tenant_id = p_tenant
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
      lp.law_id,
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
      AND lp.law_id = p_law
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
          'law_id', page.law_id,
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

ALTER FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, integer)
  OWNER TO postgres;

REVOKE ALL ON FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, integer)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, integer)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.law_proceeding_list(uuid, uuid, smallint, text, integer, integer) IS
  'Liefert begrenzt die Vorgangszuordnungen eines Gesetzes mit unveränderten PARLIS-Kopfdaten und optionalen Filtern nach Wahlperiode und Beziehungstyp. total_count zählt die gefilterten, visible_count alle sichtbaren Zuordnungen; legislature_counts und relation_counts beziehen sich auf alle sichtbaren Zuordnungen.';
