-- Mögliche Auswirkungen einer Normänderung auf Wissensbezüge und
-- Fraktions-Fachvermerke.
--
-- Die Auswertung ist bewusst lesend: Sie verändert weder Wissenseinträge noch
-- Fachvermerke und erzeugt auch keine neue Wissens- oder Vermerkszeile. Sie
-- vergleicht die gewählte veröffentlichte Fassung mit der vorherigen
-- veröffentlichten Fassung derselben Akte und ordnet die betroffenen Normen
-- ausschließlich über die bestätigten IDs zu:
--   * knowledge_law_links.legal_provision_id (dauerhafte Norm),
--   * knowledge_law_links.legal_provision_version_id (nur als Zusatzinformation),
--   * law_fraktion_notes.provision_id (dauerhafte Norm).
--
-- Ein Bezug auf die ausgewählte Fassung gilt als bereits aktuell und wird
-- nicht als offener Prüfhinweis ausgegeben. Ein Bezug ohne Fassung oder auf
-- eine frühere Fassung derselben Norm bleibt sichtbar. Fremde Mandanten,
-- archivierte oder zusammengeführte Wissenseinträge, private Wissenseinträge
-- ohne knowledge.manage sowie nicht sichtbare Fraktions-Fachvermerke werden
-- serverseitig ausgeschlossen. Es gibt keinen direkten Tabellenzugriff und
-- keine neue Persistenz; die bestehenden RLS-Regeln der Quelltabellen bleiben
-- unverändert maßgeblich.

CREATE OR REPLACE FUNCTION public.law_change_impact_list(
  p_tenant uuid,
  p_law uuid,
  p_version uuid DEFAULT NULL
) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act_id uuid;
  v_selected_id uuid;
  v_selected_label text;
  v_selected_valid_from date;
  v_previous_id uuid;
  v_previous_label text;
  v_norms jsonb;
  v_norm_count integer;
  v_knowledge jsonb;
  v_knowledge_count integer;
  v_notes jsonb;
  v_notes_count integer;
  v_faction_id uuid;
  v_faction_name text;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Leseberechtigung für den Gesetzeskatalog.'
      USING ERRCODE = '42501';
  END IF;

  SELECT a.id INTO v_act_id
  FROM public.legal_acts a
  WHERE a.id = p_law;

  IF v_act_id IS NULL THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;

  -- Ohne ausdrückliche Fassung wird die jüngste veröffentlichte Fassung
  -- verglichen. Eine ausdrücklich angeforderte Fassung muss zum Rechtsakt
  -- gehören und veröffentlicht sein; Entwürfe werden nicht ausgewertet.
  SELECT v.id, v.version_label, v.valid_from
  INTO v_selected_id, v_selected_label, v_selected_valid_from
  FROM public.legal_act_versions v
  WHERE v.act_id = v_act_id
    AND v.is_published
    AND (p_version IS NULL OR v.id = p_version)
  ORDER BY v.valid_from DESC, v.published_at DESC NULLS LAST, v.id DESC
  LIMIT 1;

  IF v_selected_id IS NULL THEN
    RAISE EXCEPTION 'Keine veröffentlichte Fassung verfügbar.'
      USING ERRCODE = '22023';
  END IF;

  SELECT v.id, v.version_label
  INTO v_previous_id, v_previous_label
  FROM public.legal_act_versions v
  WHERE v.act_id = v_act_id
    AND v.is_published
    AND v.id <> v_selected_id
    AND v.valid_from <= v_selected_valid_from
  ORDER BY v.valid_from DESC, v.published_at DESC NULLS LAST, v.id DESC
  LIMIT 1;

  -- Ohne vorherige veröffentlichte Fassung gibt es keinen Fassungsvergleich;
  -- die erste Veröffentlichung ist keine Normänderung.
  IF v_previous_id IS NULL THEN
    v_norms := '[]'::jsonb;
  ELSE
    v_norms := private.law_watch_affected_provisions(
      v_previous_id,
      v_selected_id,
      false
    );
  END IF;
  v_norm_count := jsonb_array_length(v_norms);

  -- Wissensbezüge: Die Frage bleibt der sichtbare Eintrag. Für die Zuordnung
  -- zählt ausschließlich die dauerhafte Norm; die Fassungs-ID wird nur
  -- mitgeführt, damit die Oberfläche den Bezug einordnen und direkt öffnen
  -- kann. Private Fragen bleiben wie in der Wissens-RLS der Büroleitung
  -- vorbehalten.
  SELECT
    coalesce(
      jsonb_agg(
        to_jsonb(k)
        ORDER BY k.question_title, k.provision_label, k.link_id
      ),
      '[]'::jsonb
    ),
    count(DISTINCT k.question_id)::integer
  INTO v_knowledge, v_knowledge_count
  FROM (
    SELECT
      l.id AS link_id,
      q.id AS question_id,
      q.title AS question_title,
      CASE
        WHEN q.answered_at IS NULL THEN 'open'
        WHEN q.review_status = 'needs_review'
          OR (q.review_due_at IS NOT NULL AND q.review_due_at <= now())
          THEN 'needs_review'
        WHEN q.review_status = 'verified' THEN 'verified'
        ELSE 'unverified'
      END AS question_status,
      l.legal_provision_id AS provision_id,
      coalesce(
        nullif(n.value ->> 'canonical_key', ''),
        nullif(n.value ->> 'label', '')
      ) AS canonical_key,
      coalesce(
        nullif(n.value ->> 'label', ''),
        nullif(n.value ->> 'canonical_key', ''),
        'Norm ohne Bezeichnung'
      ) AS provision_label,
      n.value ->> 'change' AS change,
      l.legal_provision_version_id AS linked_version_id,
      av.version_label AS linked_version_label,
      CASE
        WHEN l.legal_provision_version_id IS NULL THEN 'norm'
        WHEN pv.act_version_id = v_previous_id THEN 'previous'
        ELSE 'other'
      END AS version_scope
    FROM jsonb_array_elements(v_norms) AS n(value)
    JOIN public.knowledge_law_links l
      ON l.legal_provision_id = (n.value ->> 'provision_id')::uuid
     AND l.tenant_id = p_tenant
     AND l.legal_act_id = v_act_id
     AND l.superseded_at IS NULL
    JOIN public.knowledge_questions q
      ON q.id = l.question_id
     AND q.tenant_id = l.tenant_id
     AND q.archived_at IS NULL
     AND q.merged_into IS NULL
    LEFT JOIN public.legal_provision_versions pv
      ON pv.id = l.legal_provision_version_id
    LEFT JOIN public.legal_act_versions av
      ON av.id = pv.act_version_id
    WHERE (
        l.legal_provision_version_id IS NULL
        OR pv.act_version_id <> v_selected_id
      )
      AND (
        l.legal_provision_version_id IS NULL
        OR pv.valid_from <= v_selected_valid_from
      )
      AND (
        q.title NOT LIKE '[PRIVATE]%'
        OR public.knowledge_qa_can_access(p_tenant, 'knowledge.manage')
      )
  ) AS k;

  -- Fraktions-Fachvermerke hängen an der dauerhaften Norm und haben keinen
  -- eigenen Fassungsbezug. Sichtbar sind nur die Vermerke der Fraktion, die
  -- der aktive Mandant über die bestehende Kontextfunktion auflöst.
  SELECT c.fraktion_tenant_id, c.fraktion_name
  INTO v_faction_id, v_faction_name
  FROM private.law_fraktion_note_context(p_tenant) AS c;

  IF v_faction_id IS NULL THEN
    v_notes := '[]'::jsonb;
    v_notes_count := 0;
  ELSE
    SELECT
      coalesce(
        jsonb_agg(
          to_jsonb(note)
          ORDER BY note.provision_label, note.note_id
        ),
        '[]'::jsonb
      ),
      count(*)::integer
    INTO v_notes, v_notes_count
    FROM (
      SELECT
        note.id AS note_id,
        note.fraktion_tenant_id AS faction_id,
        v_faction_name AS faction_name,
        note.provision_id AS provision_id,
        coalesce(
          nullif(n.value ->> 'canonical_key', ''),
          nullif(n.value ->> 'label', '')
        ) AS canonical_key,
        coalesce(
          nullif(n.value ->> 'label', ''),
          nullif(n.value ->> 'canonical_key', ''),
          'Norm ohne Bezeichnung'
        ) AS provision_label,
        n.value ->> 'change' AS change,
        note.revision,
        note.updated_at,
        coalesce(nullif(btrim(pr.display_name), ''), 'Unbekannt') AS author_name,
        left(note.body, 320) AS body_excerpt,
        char_length(note.body)::integer AS body_length
      FROM public.law_fraktion_notes AS note
      JOIN jsonb_array_elements(v_norms) AS n(value)
        ON note.provision_id = (n.value ->> 'provision_id')::uuid
      LEFT JOIN public.profiles AS pr
        ON pr.user_id = note.created_by
       AND pr.tenant_id = note.fraktion_tenant_id
      WHERE note.fraktion_tenant_id = v_faction_id
        AND note.act_id = v_act_id
    ) AS note;
  END IF;

  RETURN jsonb_build_object(
    'selected_version_id', v_selected_id,
    'selected_version_label', v_selected_label,
    'selected_valid_from', v_selected_valid_from,
    'previous_version_id', v_previous_id,
    'previous_version_label', v_previous_label,
    'comparison_available', v_previous_id IS NOT NULL,
    'affected_norm_count', v_norm_count,
    'affected_norms', v_norms,
    'knowledge_impact_count', v_knowledge_count,
    'knowledge_link_count', jsonb_array_length(v_knowledge),
    'knowledge_impacts', v_knowledge,
    'faction_note_impact_count', v_notes_count,
    'faction_note_impacts', v_notes
  );
END $$;

ALTER FUNCTION public.law_change_impact_list(uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_change_impact_list(uuid, uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_change_impact_list(uuid, uuid, uuid)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.law_change_impact_list(uuid, uuid, uuid) IS
  'Liest mögliche Auswirkungen der gewählten veröffentlichten Fassung auf aktive Wissensbezüge und sichtbare Fraktions-Fachvermerke; ordnet ausschließlich über bestätigte Norm- und Fassungs-IDs zu und ändert keine Inhalte.';
