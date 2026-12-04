-- Qualitätssicherung und datenschutzkonforme Nutzungsstatistik für den
-- zentralen Rechtsdatenbestand.
--
--   legal_import_conflicts        nachvollziehbare Prüffälle für doppelte,
--                                 widersprüchliche und unvollständige Fassungen
--   legal_import_conflict_events  append-only Verlauf jedes Prüffalls
--   legal_corpus_quality_dashboard zentrale Kennzahlen und Arbeitslisten
--   legal_norm_daily_views        anonyme Tageszähler je Norm (keine Person,
--                                 kein Büro, keine Sitzung)
--
-- Konflikte werden ausschließlich aus dem tatsächlichen Bestand abgeleitet.
-- Ein bereits geklärter oder verworfener Fall wird beim erneuten Scan nicht
-- wieder geöffnet; neue Erkenntnisse erzeugen einen neuen Fall.

-- 1. Prüffälle -------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.legal_import_conflicts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind text NOT NULL,
    severity text NOT NULL DEFAULT 'warning',
    status text NOT NULL DEFAULT 'open',
    dedupe_key text NOT NULL,
    act_id uuid NOT NULL REFERENCES public.legal_acts(id) ON DELETE CASCADE,
    version_id uuid NOT NULL REFERENCES public.legal_act_versions(id) ON DELETE CASCADE,
    candidate_version_id uuid REFERENCES public.legal_act_versions(id) ON DELETE CASCADE,
    run_id uuid REFERENCES public.legal_import_runs(id) ON DELETE SET NULL,
    title text NOT NULL,
    summary text NOT NULL,
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    assigned_to uuid,
    resolution_note text,
    resolved_by uuid,
    resolved_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    revision integer NOT NULL DEFAULT 1,
    CONSTRAINT legal_import_conflicts_kind_check
      CHECK (kind IN ('duplicate', 'contradiction', 'incomplete')),
    CONSTRAINT legal_import_conflicts_severity_check
      CHECK (severity IN ('info', 'warning', 'error')),
    CONSTRAINT legal_import_conflicts_status_check
      CHECK (status IN ('open', 'in_review', 'resolved', 'dismissed')),
    CONSTRAINT legal_import_conflicts_dedupe_check
      CHECK (dedupe_key = btrim(dedupe_key) AND length(dedupe_key) BETWEEN 8 AND 400),
    CONSTRAINT legal_import_conflicts_title_check
      CHECK (title = btrim(title) AND length(title) BETWEEN 1 AND 500),
    CONSTRAINT legal_import_conflicts_summary_check
      CHECK (summary = btrim(summary) AND length(summary) BETWEEN 1 AND 2000),
    CONSTRAINT legal_import_conflicts_details_check
      CHECK (jsonb_typeof(details) = 'object'),
    CONSTRAINT legal_import_conflicts_note_check
      CHECK (resolution_note IS NULL OR length(resolution_note) <= 2000),
    CONSTRAINT legal_import_conflicts_closed_pair_check
      CHECK ((status IN ('resolved', 'dismissed')) = (resolved_at IS NOT NULL)),
    CONSTRAINT legal_import_conflicts_revision_check CHECK (revision >= 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS legal_import_conflicts_dedupe_uidx
  ON public.legal_import_conflicts (dedupe_key);
CREATE INDEX IF NOT EXISTS legal_import_conflicts_status_idx
  ON public.legal_import_conflicts (status, severity, updated_at DESC);
CREATE INDEX IF NOT EXISTS legal_import_conflicts_act_idx
  ON public.legal_import_conflicts (act_id, created_at DESC);

ALTER TABLE public.legal_import_conflicts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.legal_import_conflicts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.legal_import_conflicts TO service_role;

CREATE TABLE IF NOT EXISTS public.legal_import_conflict_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conflict_id uuid NOT NULL REFERENCES public.legal_import_conflicts(id) ON DELETE CASCADE,
    event text NOT NULL,
    from_status text,
    to_status text,
    note text,
    actor uuid,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT legal_import_conflict_events_event_check
      CHECK (event IN ('opened', 'status_changed', 'assigned', 'note')),
    CONSTRAINT legal_import_conflict_events_note_check
      CHECK (note IS NULL OR length(note) <= 2000)
);

CREATE INDEX IF NOT EXISTS legal_import_conflict_events_conflict_idx
  ON public.legal_import_conflict_events (conflict_id, created_at DESC);

ALTER TABLE public.legal_import_conflict_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.legal_import_conflict_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.legal_import_conflict_events TO service_role;

CREATE OR REPLACE FUNCTION private.legal_import_conflict_track()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.legal_import_conflict_events
      (conflict_id, event, to_status, note, actor)
    VALUES
      (NEW.id, 'opened', NEW.status, NULL, auth.uid());
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.legal_import_conflict_events
      (conflict_id, event, from_status, to_status, note, actor)
    VALUES
      (NEW.id, 'status_changed', OLD.status, NEW.status, NEW.resolution_note, auth.uid());
  END IF;
  IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
    INSERT INTO public.legal_import_conflict_events
      (conflict_id, event, from_status, to_status, note, actor)
    VALUES
      (NEW.id, 'assigned', OLD.status, NEW.status, NULL, auth.uid());
  END IF;
  IF NEW.resolution_note IS DISTINCT FROM OLD.resolution_note
     AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    INSERT INTO public.legal_import_conflict_events
      (conflict_id, event, from_status, to_status, note, actor)
    VALUES
      (NEW.id, 'note', OLD.status, NEW.status, NEW.resolution_note, auth.uid());
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_legal_import_conflicts_track ON public.legal_import_conflicts;
CREATE TRIGGER trg_legal_import_conflicts_track
  AFTER INSERT OR UPDATE ON public.legal_import_conflicts
  FOR EACH ROW EXECUTE FUNCTION private.legal_import_conflict_track();

DROP TRIGGER IF EXISTS trg_legal_import_conflicts_updated_at ON public.legal_import_conflicts;
CREATE TRIGGER trg_legal_import_conflicts_updated_at
  BEFORE UPDATE ON public.legal_import_conflicts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2. Prüffälle aus dem Bestand ableiten ------------------------------------

CREATE OR REPLACE FUNCTION public.legal_import_conflicts_scan()
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_before integer;
  v_after integer;
  v_created integer;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen Importkonflikte prüfen.'
      USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_before FROM public.legal_import_conflicts;

  -- Dieselbe Fassungsart und derselbe Gültigkeitsbeginn, aber abweichender
  -- Inhalt: zwei Quellen belegen denselben Zeitraum unterschiedlich.
  INSERT INTO public.legal_import_conflicts AS c (
    kind, severity, dedupe_key, act_id, version_id, candidate_version_id, run_id,
    title, summary, details
  )
  SELECT
    'duplicate',
    'warning',
    'duplicate:' || v.act_id || ':' || v.version_kind || ':' || v.valid_from
      || ':' || least(v.id, w.id) || ':' || greatest(v.id, w.id),
    v.act_id,
    v.id,
    w.id,
    coalesce(v.import_run_id, w.import_run_id),
    a.title,
    'Zwei Fassungen belegen denselben Fassungszeitraum mit unterschiedlichem Inhalt.',
    jsonb_build_object(
      'valid_from', v.valid_from,
      'valid_to', v.valid_to,
      'version_kind', v.version_kind,
      'version_ids', jsonb_build_array(v.id, w.id),
      'sources', jsonb_build_array(v.source_key, w.source_key),
      'content_hashes', jsonb_build_array(v.content_hash, w.content_hash)
    )
  FROM public.legal_act_versions v
  JOIN public.legal_act_versions w
    ON w.act_id = v.act_id
   AND w.version_kind = v.version_kind
   AND w.valid_from = v.valid_from
   AND w.id > v.id
   AND w.content_hash <> v.content_hash
  JOIN public.legal_acts a ON a.id = v.act_id
  ON CONFLICT (dedupe_key) DO NOTHING;

  -- Zwei veröffentlichte Fassungen mit überlappender Gültigkeit und
  -- abweichendem Inhalt: der geltende Wortlaut wäre nicht eindeutig.
  INSERT INTO public.legal_import_conflicts AS c (
    kind, severity, dedupe_key, act_id, version_id, candidate_version_id, run_id,
    title, summary, details
  )
  SELECT
    'contradiction',
    'error',
    'contradiction:' || v.act_id || ':' || least(v.id, w.id) || ':' || greatest(v.id, w.id),
    v.act_id,
    v.id,
    w.id,
    coalesce(v.import_run_id, w.import_run_id),
    a.title,
    'Zwei veröffentlichte Fassungen überlappen sich und weichen inhaltlich voneinander ab.',
    jsonb_build_object(
      'validity', jsonb_build_array(
        jsonb_build_array(v.valid_from, v.valid_to),
        jsonb_build_array(w.valid_from, w.valid_to)
      ),
      'version_ids', jsonb_build_array(v.id, w.id),
      'content_hashes', jsonb_build_array(v.content_hash, w.content_hash)
    )
  FROM public.legal_act_versions v
  JOIN public.legal_act_versions w
    ON w.act_id = v.act_id
   AND w.id > v.id
   AND w.validity && v.validity
   AND w.content_hash <> v.content_hash
   AND w.is_published
   AND v.is_published
   AND NOT (w.version_kind = v.version_kind AND w.valid_from = v.valid_from)
  JOIN public.legal_acts a ON a.id = v.act_id
  ON CONFLICT (dedupe_key) DO NOTHING;

  -- Unvollständige Fassung: als unvollständig gekennzeichnet oder ohne jede
  -- übernommene Norm. Ein späterer vollständiger Import erzeugt eine neue
  -- Fassung; der Prüffall bleibt bis zur ausdrücklichen Entscheidung offen.
  INSERT INTO public.legal_import_conflicts AS c (
    kind, severity, dedupe_key, act_id, version_id, run_id,
    title, summary, details
  )
  SELECT
    'incomplete',
    'warning',
    'incomplete:' || v.id,
    v.act_id,
    v.id,
    v.import_run_id,
    a.title,
    'Die Fassung ist unvollständig oder enthält keine übernommene Norm.',
    jsonb_build_object(
      'valid_from', v.valid_from,
      'valid_to', v.valid_to,
      'completeness', v.completeness,
      'version_label', v.version_label,
      'provision_count', (
        SELECT count(*)::integer
        FROM public.legal_provision_versions pv
        WHERE pv.act_version_id = v.id
      )
    )
  FROM public.legal_act_versions v
  JOIN public.legal_acts a ON a.id = v.act_id
  WHERE v.completeness <> 'complete'
     OR NOT EXISTS (
       SELECT 1 FROM public.legal_provision_versions pv
       WHERE pv.act_version_id = v.id
     )
  ON CONFLICT (dedupe_key) DO NOTHING;

  SELECT count(*) INTO v_after FROM public.legal_import_conflicts;
  v_created := v_after - v_before;

  RETURN jsonb_build_object(
    'created', v_created,
    'open', (SELECT count(*)::integer FROM public.legal_import_conflicts
             WHERE status = 'open'),
    'in_review', (SELECT count(*)::integer FROM public.legal_import_conflicts
                  WHERE status = 'in_review'),
    'duplicate', (SELECT count(*)::integer FROM public.legal_import_conflicts
                  WHERE kind = 'duplicate'),
    'contradiction', (SELECT count(*)::integer FROM public.legal_import_conflicts
                      WHERE kind = 'contradiction'),
    'incomplete', (SELECT count(*)::integer FROM public.legal_import_conflicts
                   WHERE kind = 'incomplete')
  );
END $$;

-- 3. Prüffälle lesen und entscheiden ---------------------------------------

CREATE OR REPLACE FUNCTION public.legal_import_conflicts_list(
  p_status text DEFAULT NULL,
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0
) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer;
  v_items jsonb;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen Importkonflikte sehen.'
      USING ERRCODE = '42501';
  END IF;
  IF v_status IS NOT NULL
     AND v_status NOT IN ('open', 'in_review', 'resolved', 'dismissed') THEN
    RAISE EXCEPTION 'Unbekannter Konfliktstatus.' USING ERRCODE = '22023';
  END IF;

  SELECT count(*)::integer
  INTO v_total
  FROM public.legal_import_conflicts c
  WHERE v_status IS NULL OR c.status = v_status;

  SELECT coalesce(jsonb_agg(item ORDER BY sort_rank, sort_updated DESC, sort_id), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT
      jsonb_build_object(
        'id', c.id,
        'kind', c.kind,
        'severity', c.severity,
        'status', c.status,
        'act_id', c.act_id,
        'act_title', a.title,
        'act_short_title', a.short_title,
        'canonical_key', a.canonical_key,
        'version_id', c.version_id,
        'version_label', v.version_label,
        'version_kind', v.version_kind,
        'valid_from', v.valid_from,
        'valid_to', v.valid_to,
        'candidate_version_id', c.candidate_version_id,
        'candidate_version_label', cv.version_label,
        'run_id', c.run_id,
        'title', c.title,
        'summary', c.summary,
        'details', c.details,
        'assigned_to', c.assigned_to,
        'assignee_name', (
          SELECT pr.display_name FROM public.profiles pr
          WHERE pr.user_id = c.assigned_to
          ORDER BY pr.display_name
          LIMIT 1
        ),
        'resolution_note', c.resolution_note,
        'resolved_at', c.resolved_at,
        'created_at', c.created_at,
        'updated_at', c.updated_at,
        'revision', c.revision,
        'events', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', e.id,
            'event', e.event,
            'from_status', e.from_status,
            'to_status', e.to_status,
            'note', e.note,
            'actor', e.actor,
            'created_at', e.created_at
          ) ORDER BY e.created_at DESC, e.id)
          FROM (
            SELECT * FROM public.legal_import_conflict_events ev
            WHERE ev.conflict_id = c.id
            ORDER BY ev.created_at DESC, ev.id
            LIMIT 20
          ) e
        ), '[]'::jsonb)
      ) AS item,
      CASE c.status WHEN 'open' THEN 0 WHEN 'in_review' THEN 1 ELSE 2 END AS sort_rank,
      c.updated_at AS sort_updated,
      c.id AS sort_id
    FROM public.legal_import_conflicts c
    JOIN public.legal_acts a ON a.id = c.act_id
    JOIN public.legal_act_versions v ON v.id = c.version_id
    LEFT JOIN public.legal_act_versions cv ON cv.id = c.candidate_version_id
    WHERE v_status IS NULL OR c.status = v_status
    ORDER BY sort_rank, sort_updated DESC, sort_id
    LIMIT v_limit OFFSET v_offset
  ) ranked;

  RETURN jsonb_build_object(
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'items', coalesce(v_items, '[]'::jsonb)
  );
END $$;

CREATE OR REPLACE FUNCTION public.legal_import_conflict_update(
  p_conflict uuid,
  p_status text,
  p_note text DEFAULT NULL,
  p_assignee uuid DEFAULT NULL,
  p_expected_revision integer DEFAULT NULL
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_conflict public.legal_import_conflicts;
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_assignee uuid := p_assignee;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen Importkonflikte entscheiden.'
      USING ERRCODE = '42501';
  END IF;
  IF v_status IS NULL
     OR v_status NOT IN ('open', 'in_review', 'resolved', 'dismissed') THEN
    RAISE EXCEPTION 'Unbekannter Konfliktstatus.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_conflict
  FROM public.legal_import_conflicts
  WHERE id = p_conflict
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Der Prüffall existiert nicht.' USING ERRCODE = '23503';
  END IF;
  IF p_expected_revision IS NOT NULL AND v_conflict.revision <> p_expected_revision THEN
    RAISE EXCEPTION 'Der Prüffall wurde zwischenzeitlich geändert.'
      USING ERRCODE = '40001';
  END IF;

  IF v_status <> v_conflict.status THEN
    IF NOT (
      (v_conflict.status = 'open' AND v_status IN ('in_review', 'resolved', 'dismissed'))
      OR (v_conflict.status = 'in_review' AND v_status IN ('resolved', 'dismissed', 'open'))
      OR (v_conflict.status IN ('resolved', 'dismissed') AND v_status = 'open')
    ) THEN
      RAISE EXCEPTION 'Dieser Statuswechsel ist im Prüfworkflow nicht vorgesehen.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_status IN ('resolved', 'dismissed')
     AND coalesce(v_note, v_conflict.resolution_note) IS NULL THEN
    RAISE EXCEPTION 'Eine Klärung oder Verwerfung benötigt eine Begründung.'
      USING ERRCODE = '22023';
  END IF;

  IF v_assignee IS NOT NULL AND v_assignee <> auth.uid() THEN
    RAISE EXCEPTION 'Prüffälle können nur von der bearbeitenden Person übernommen werden.'
      USING ERRCODE = '42501';
  END IF;

  -- Eine Wiedereröffnung behält ihre Begründung im Verlauf, auch wenn der
  -- Prüffall danach wieder offen ist.
  IF v_status = 'open' AND v_note IS NOT NULL THEN
    INSERT INTO public.legal_import_conflict_events
      (conflict_id, event, from_status, to_status, note, actor)
    VALUES
      (p_conflict, 'note', v_conflict.status, v_status, v_note, auth.uid());
  END IF;

  UPDATE public.legal_import_conflicts
  SET status = v_status,
      assigned_to = CASE
        WHEN v_status = 'in_review' THEN coalesce(v_assignee, v_conflict.assigned_to, auth.uid())
        WHEN v_status = 'open' THEN NULL
        ELSE v_conflict.assigned_to
      END,
      resolution_note = CASE
        WHEN v_status IN ('resolved', 'dismissed') THEN coalesce(v_note, v_conflict.resolution_note)
        WHEN v_status = 'open' THEN NULL
        ELSE v_conflict.resolution_note
      END,
      resolved_by = CASE
        WHEN v_status IN ('resolved', 'dismissed') THEN coalesce(v_conflict.resolved_by, auth.uid())
        ELSE NULL
      END,
      resolved_at = CASE
        WHEN v_status IN ('resolved', 'dismissed') THEN coalesce(v_conflict.resolved_at, now())
        ELSE NULL
      END,
      revision = v_conflict.revision + 1
  WHERE id = p_conflict
  RETURNING * INTO v_conflict;

  RETURN jsonb_build_object(
    'id', v_conflict.id,
    'status', v_conflict.status,
    'assigned_to', v_conflict.assigned_to,
    'resolution_note', v_conflict.resolution_note,
    'resolved_at', v_conflict.resolved_at,
    'revision', v_conflict.revision,
    'updated_at', v_conflict.updated_at
  );
END $$;

-- 4. Qualitätsdashboard ----------------------------------------------------

CREATE OR REPLACE FUNCTION public.legal_corpus_quality_dashboard(
  p_days integer DEFAULT 365
) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_days integer := least(greatest(coalesce(p_days, 365), 1), 1825);
  v_since timestamp with time zone := now() - make_interval(days => v_days);
  v_lists jsonb;
  v_counts jsonb;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen die Datenqualität sehen.'
      USING ERRCODE = '42501';
  END IF;

  WITH version_base AS (
    SELECT
      v.id,
      v.act_id,
      v.version_label,
      v.version_kind,
      v.status,
      v.completeness,
      v.valid_from,
      v.valid_to,
      v.official_reference,
      v.source_key,
      v.source_url,
      v.verification_status,
      v.is_published,
      v.imported_at,
      a.title AS act_title,
      a.short_title AS act_short_title,
      a.canonical_key,
      (
        SELECT count(*)::integer FROM public.legal_provision_versions pv
        WHERE pv.act_version_id = v.id
      ) AS provision_count
    FROM public.legal_act_versions v
    JOIN public.legal_acts a ON a.id = v.act_id
  ), missing_sources AS (
    SELECT * FROM version_base
    WHERE source_url IS NULL
    ORDER BY imported_at DESC, id
    LIMIT 25
  ), incomplete AS (
    SELECT * FROM version_base
    WHERE completeness <> 'complete' OR provision_count = 0
    ORDER BY imported_at DESC, id
    LIMIT 25
  ), unverified AS (
    SELECT * FROM version_base
    WHERE verification_status = 'unverified'
    ORDER BY imported_at DESC, id
    LIMIT 25
  ), latest_published AS (
    SELECT DISTINCT ON (act_id)
      act_id, id, valid_from, valid_to, status
    FROM public.legal_act_versions
    WHERE is_published
    ORDER BY act_id, valid_from DESC, id
  ), update_needed AS (
    SELECT
      a.id AS act_id,
      a.title AS act_title,
      a.short_title AS act_short_title,
      a.canonical_key,
      lp.id AS version_id,
      lp.valid_from,
      lp.valid_to,
      EXISTS (
        SELECT 1 FROM public.legal_act_versions u
        WHERE u.act_id = a.id
          AND NOT u.is_published
          AND u.valid_from > coalesce(lp.valid_from, '1900-01-01'::date)
      ) AS newer_unpublished,
      (
        lp.id IS NULL
        OR (
          coalesce(lp.status, '') <> 'repealed'
          AND NOT (lp.valid_from <= current_date
                   AND (lp.valid_to IS NULL OR lp.valid_to > current_date))
        )
      ) AS no_current_version,
      (
        lp.id IS NOT NULL
        AND lp.valid_to IS NULL
        AND lp.valid_from < current_date - 365
      ) AS outdated
    FROM public.legal_acts a
    LEFT JOIN latest_published lp ON lp.act_id = a.id
    WHERE a.archived_at IS NULL
  ), update_list AS (
    SELECT * FROM update_needed
    WHERE no_current_version OR newer_unpublished OR outdated
    ORDER BY no_current_version DESC, outdated DESC, act_title
    LIMIT 25
  )
  SELECT
    jsonb_build_object(
      'acts', (SELECT count(*)::integer FROM public.legal_acts WHERE archived_at IS NULL),
      'missing_sources', (
        SELECT count(*)::integer FROM public.legal_act_versions WHERE source_url IS NULL
      ),
      'incomplete_versions', (
        SELECT count(*)::integer FROM public.legal_act_versions v
        WHERE v.completeness <> 'complete'
           OR NOT EXISTS (
             SELECT 1 FROM public.legal_provision_versions pv
             WHERE pv.act_version_id = v.id
           )
      ),
      'unverified_imports', (
        SELECT count(*)::integer FROM public.legal_act_versions
        WHERE verification_status = 'unverified'
      ),
      'update_needed', (SELECT count(*)::integer FROM update_needed
                        WHERE no_current_version OR newer_unpublished OR outdated),
      'open_conflicts', (
        SELECT count(*)::integer FROM public.legal_import_conflicts
        WHERE status IN ('open', 'in_review')
      ),
      'failed_imports', (
        SELECT count(*)::integer FROM public.legal_import_runs
        WHERE status = 'failed' AND created_at >= v_since
      )
    ),
    jsonb_build_object(
      'missing_sources', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'version_id', m.id,
          'act_id', m.act_id,
          'act_title', m.act_title,
          'act_short_title', m.act_short_title,
          'canonical_key', m.canonical_key,
          'version_label', m.version_label,
          'valid_from', m.valid_from,
          'source_key', m.source_key,
          'official_reference', m.official_reference,
          'is_published', m.is_published,
          'imported_at', m.imported_at
        ) ORDER BY m.imported_at DESC, m.id)
        FROM missing_sources m
      ), '[]'::jsonb),
      'incomplete_versions', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'version_id', i.id,
          'act_id', i.act_id,
          'act_title', i.act_title,
          'act_short_title', i.act_short_title,
          'canonical_key', i.canonical_key,
          'version_label', i.version_label,
          'version_kind', i.version_kind,
          'status', i.status,
          'completeness', i.completeness,
          'provision_count', i.provision_count,
          'valid_from', i.valid_from,
          'valid_to', i.valid_to,
          'is_published', i.is_published,
          'source_key', i.source_key,
          'imported_at', i.imported_at
        ) ORDER BY i.imported_at DESC, i.id)
        FROM incomplete i
      ), '[]'::jsonb),
      'unverified_imports', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'version_id', u.id,
          'act_id', u.act_id,
          'act_title', u.act_title,
          'act_short_title', u.act_short_title,
          'canonical_key', u.canonical_key,
          'version_label', u.version_label,
          'valid_from', u.valid_from,
          'valid_to', u.valid_to,
          'is_published', u.is_published,
          'source_key', u.source_key,
          'imported_at', u.imported_at
        ) ORDER BY u.imported_at DESC, u.id)
        FROM unverified u
      ), '[]'::jsonb),
      'update_needed', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'act_id', t.act_id,
          'act_title', t.act_title,
          'act_short_title', t.act_short_title,
          'canonical_key', t.canonical_key,
          'version_id', t.version_id,
          'valid_from', t.valid_from,
          'valid_to', t.valid_to,
          'reason', CASE
            WHEN t.no_current_version THEN 'no_current_version'
            WHEN t.newer_unpublished THEN 'newer_unpublished'
            ELSE 'outdated'
          END,
          'newer_unpublished', t.newer_unpublished,
          'no_current_version', t.no_current_version,
          'outdated', t.outdated
        ) ORDER BY t.no_current_version DESC, t.outdated DESC, t.act_title)
        FROM update_list t
      ), '[]'::jsonb)
    )
  INTO v_counts, v_lists;

  RETURN jsonb_build_object(
    'generated_at', now(),
    'window_days', v_days,
    'since', v_since,
    'counts', v_counts,
    'missing_sources', v_lists -> 'missing_sources',
    'incomplete_versions', v_lists -> 'incomplete_versions',
    'unverified_imports', v_lists -> 'unverified_imports',
    'update_needed', v_lists -> 'update_needed'
  );
END $$;

-- 5. Anonyme Normaufrufe ---------------------------------------------------
--
-- Bewusst ohne Konto, Büro, Sitzung oder IP: nur ein Tageszähler je Norm.
-- Die Tabelle ist für Clients nicht lesbar; die Auswertung liefert erst ab
-- drei Aufrufen im Zeitraum eine Zeile.

CREATE TABLE IF NOT EXISTS public.legal_norm_daily_views (
    provision_id uuid NOT NULL REFERENCES public.legal_provisions(id) ON DELETE CASCADE,
    view_date date NOT NULL DEFAULT current_date,
    view_count integer NOT NULL DEFAULT 1,
    PRIMARY KEY (provision_id, view_date),
    CONSTRAINT legal_norm_daily_views_count_check CHECK (view_count > 0)
);

COMMENT ON TABLE public.legal_norm_daily_views IS
  'Anonyme Tageszähler je Norm. Keine Person, kein Büro, keine Sitzung, keine IP; nur aggregierte Auswertung ab drei Aufrufen.';

CREATE INDEX IF NOT EXISTS legal_norm_daily_views_date_idx
  ON public.legal_norm_daily_views (view_date);

ALTER TABLE public.legal_norm_daily_views ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.legal_norm_daily_views FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.legal_norm_daily_views TO service_role;

CREATE OR REPLACE FUNCTION public.legal_norm_view_record(
  p_provision uuid
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Bitte anmelden.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.legal_provision_versions pv
    JOIN public.legal_act_versions v ON v.id = pv.act_version_id
    WHERE pv.provision_id = p_provision
      AND v.is_published
  ) THEN
    RAISE EXCEPTION 'Die Norm gehört zu keiner veröffentlichten Fassung.'
      USING ERRCODE = '23503';
  END IF;

  INSERT INTO public.legal_norm_daily_views AS views (provision_id, view_date, view_count)
  VALUES (p_provision, current_date, 1)
  ON CONFLICT (provision_id, view_date) DO UPDATE
    SET view_count = views.view_count + 1;

  RETURN jsonb_build_object('recorded', true, 'view_date', current_date);
END $$;

-- 6. Erweiterte aggregierte Corpus-Nutzung ---------------------------------

CREATE OR REPLACE FUNCTION public.legal_corpus_admin_usage(
  p_days integer DEFAULT 30
) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_since timestamp with time zone := now() - make_interval(days => v_days);
  v_totals jsonb;
  v_acts jsonb;
  v_searches jsonb;
  v_top_queries jsonb;
  v_failed_queries jsonb;
  v_top_provisions jsonb;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen die Corpus-Nutzung sehen.'
      USING ERRCODE = '42501';
  END IF;

  WITH usage AS (
    SELECT
      l.legal_act_id,
      count(DISTINCT l.question_id)::integer AS questions,
      count(DISTINCT l.question_id) FILTER (
        WHERE q.answer_content IS NULL AND q.archived_at IS NULL
      )::integer AS open_questions,
      count(DISTINCT l.question_id) FILTER (
        WHERE q.answer_content IS NOT NULL AND q.archived_at IS NULL
      )::integer AS answered_questions,
      count(DISTINCT l.tenant_id)::integer AS offices,
      max(l.created_at) AS last_used_at
    FROM public.knowledge_law_links l
    JOIN public.knowledge_questions q
      ON q.id = l.question_id AND q.tenant_id = l.tenant_id
    WHERE l.created_at >= v_since
      AND l.legal_act_id IS NOT NULL
      AND l.superseded_at IS NULL
    GROUP BY l.legal_act_id
  )
  SELECT
    jsonb_build_object(
      'window_days', v_days,
      'since', v_since,
      'questions', (SELECT count(DISTINCT l.question_id)::integer
                    FROM public.knowledge_law_links l
                    WHERE l.created_at >= v_since
                      AND l.legal_act_id IS NOT NULL
                      AND l.superseded_at IS NULL),
      'open_questions', (SELECT count(DISTINCT l.question_id)::integer
                         FROM public.knowledge_law_links l
                         JOIN public.knowledge_questions q ON q.id = l.question_id
                         WHERE l.created_at >= v_since
                           AND l.legal_act_id IS NOT NULL
                           AND l.superseded_at IS NULL
                           AND q.answer_content IS NULL
                           AND q.archived_at IS NULL),
      'answered_questions', (SELECT count(DISTINCT l.question_id)::integer
                             FROM public.knowledge_law_links l
                             JOIN public.knowledge_questions q ON q.id = l.question_id
                             WHERE l.created_at >= v_since
                               AND l.legal_act_id IS NOT NULL
                               AND l.superseded_at IS NULL
                               AND q.answer_content IS NOT NULL
                               AND q.archived_at IS NULL),
      'offices', (SELECT count(DISTINCT l.tenant_id)::integer
                  FROM public.knowledge_law_links l
                  WHERE l.created_at >= v_since
                    AND l.legal_act_id IS NOT NULL
                    AND l.superseded_at IS NULL),
      'notes', (SELECT count(*)::integer
                FROM public.law_provision_notes n
                WHERE n.created_at >= v_since)
    ),
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'title', a.title,
          'short_title', a.short_title,
          'official_abbreviation', a.official_abbreviation,
          'jurisdiction', a.jurisdiction,
          'archived_at', a.archived_at,
          'questions', u.questions,
          'open_questions', u.open_questions,
          'answered_questions', u.answered_questions,
          'offices', u.offices,
          'last_used_at', u.last_used_at
        )
        ORDER BY u.questions DESC, u.open_questions DESC, a.title
      ),
      '[]'::jsonb
    )
  INTO v_totals, v_acts
  FROM usage u
  JOIN public.legal_acts a ON a.id = u.legal_act_id;

  -- Suchanfragen und erfolglose Suchen: nur Gruppen, die in mindestens zwei
  -- Büros vorkamen. Ausgegeben werden Suchbegriff und Zählwerte, nie Konto,
  -- Büro oder Zeitpunkt eines einzelnen Aufrufs.
  SELECT jsonb_build_object(
    'searches', coalesce(sum(h.use_count), 0)::integer,
    'failed_searches', coalesce(sum(h.use_count) FILTER (WHERE h.result_count = 0), 0)::integer,
    'norm_views', (
      SELECT coalesce(sum(v.view_count), 0)::integer
      FROM public.legal_norm_daily_views v
      WHERE v.view_date >= v_since::date
    )
  )
  INTO v_searches
  FROM public.legal_search_history h
  WHERE h.last_used_at >= v_since;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'query', entry.label,
    'uses', entry.uses,
    'offices', entry.offices
  ) ORDER BY entry.uses DESC, entry.label), '[]'::jsonb)
  INTO v_top_queries
  FROM (
    SELECT
      (array_agg(h.query ORDER BY h.last_used_at DESC, h.id))[1] AS label,
      sum(h.use_count)::integer AS uses,
      count(DISTINCT h.tenant_id)::integer AS offices
    FROM public.legal_search_history h
    WHERE h.last_used_at >= v_since
      AND h.result_count > 0
    GROUP BY h.query_key
    HAVING count(DISTINCT h.tenant_id) >= 2
    ORDER BY sum(h.use_count) DESC, min(h.query)
    LIMIT 8
  ) entry;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'query', entry.label,
    'uses', entry.uses,
    'offices', entry.offices
  ) ORDER BY entry.uses DESC, entry.label), '[]'::jsonb)
  INTO v_failed_queries
  FROM (
    SELECT
      (array_agg(h.query ORDER BY h.last_used_at DESC, h.id))[1] AS label,
      sum(h.use_count)::integer AS uses,
      count(DISTINCT h.tenant_id)::integer AS offices
    FROM public.legal_search_history h
    WHERE h.last_used_at >= v_since
      AND h.result_count = 0
    GROUP BY h.query_key
    HAVING count(DISTINCT h.tenant_id) >= 2
    ORDER BY sum(h.use_count) DESC, min(h.query)
    LIMIT 8
  ) entry;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'provision_id', entry.provision_id,
    'act_id', entry.act_id,
    'act_title', entry.act_title,
    'act_short_title', entry.act_short_title,
    'canonical_key', entry.canonical_key,
    'label', entry.label,
    'heading', entry.heading,
    'views', entry.views,
    'last_viewed', entry.last_viewed
  ) ORDER BY entry.views DESC, entry.act_title, entry.label), '[]'::jsonb)
  INTO v_top_provisions
  FROM (
    SELECT
      p.id AS provision_id,
      a.id AS act_id,
      a.title AS act_title,
      a.short_title AS act_short_title,
      p.canonical_key,
      coalesce(latest.label, p.canonical_key) AS label,
      latest.heading,
      sum(d.view_count)::integer AS views,
      max(d.view_date) AS last_viewed
    FROM public.legal_norm_daily_views d
    JOIN public.legal_provisions p ON p.id = d.provision_id
    JOIN public.legal_acts a ON a.id = p.act_id
    LEFT JOIN LATERAL (
      SELECT pv.label, pv.heading
      FROM public.legal_provision_versions pv
      WHERE pv.provision_id = p.id
      ORDER BY pv.created_at DESC, pv.id
      LIMIT 1
    ) latest ON true
    WHERE d.view_date >= v_since::date
    GROUP BY p.id, a.id, a.title, a.short_title, p.canonical_key, latest.label, latest.heading
    HAVING sum(d.view_count) >= 3
    ORDER BY sum(d.view_count) DESC, a.title, p.canonical_key
    LIMIT 10
  ) entry;

  RETURN jsonb_build_object(
    'window_days', v_days,
    'since', v_since,
    'totals', coalesce(v_totals, '{}'::jsonb) || coalesce(v_searches, '{}'::jsonb),
    'acts', coalesce(v_acts, '[]'::jsonb),
    'top_queries', coalesce(v_top_queries, '[]'::jsonb),
    'failed_queries', coalesce(v_failed_queries, '[]'::jsonb),
    'top_provisions', coalesce(v_top_provisions, '[]'::jsonb)
  );
END $$;

-- 7. Rechte und Kommentare --------------------------------------------------

ALTER FUNCTION public.legal_import_conflicts_scan() OWNER TO postgres;
ALTER FUNCTION public.legal_import_conflicts_list(text, integer, integer) OWNER TO postgres;
ALTER FUNCTION public.legal_import_conflict_update(uuid, text, text, uuid, integer) OWNER TO postgres;
ALTER FUNCTION public.legal_corpus_quality_dashboard(integer) OWNER TO postgres;
ALTER FUNCTION public.legal_norm_view_record(uuid) OWNER TO postgres;
ALTER FUNCTION public.legal_corpus_admin_usage(integer) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.legal_import_conflicts_scan() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_import_conflicts_list(text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_import_conflict_update(uuid, text, text, uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_quality_dashboard(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_norm_view_record(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_usage(integer) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.legal_import_conflicts_scan() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_import_conflicts_list(text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_import_conflict_update(uuid, text, text, uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_quality_dashboard(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_norm_view_record(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_usage(integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_import_conflicts_scan() IS
  'Leitet doppelte, widersprüchliche und unvollständige Fassungen aus dem Bestand ab; bereits geklärte Fälle bleiben unverändert.';
COMMENT ON FUNCTION public.legal_import_conflicts_list(text, integer, integer) IS
  'Listet Prüffälle mit Verlauf und Zuständigkeit für Superadmins, serverseitig paginiert.';
COMMENT ON FUNCTION public.legal_import_conflict_update(uuid, text, text, uuid, integer) IS
  'Entscheidet einen Prüffall (offen, in Prüfung, geklärt, verworfen) mit Begründung und Revisionsschutz.';
COMMENT ON FUNCTION public.legal_corpus_quality_dashboard(integer) IS
  'Zentrale Qualitätskennzahlen: fehlende Quellen, unvollständige Fassungen, ungeprüfte Importe, Aktualisierungsbedarf und offene Konflikte.';
COMMENT ON FUNCTION public.legal_norm_view_record(uuid) IS
  'Erhöht den anonymen Tageszähler einer veröffentlichten Norm; speichert weder Konto noch Büro noch Sitzung.';
COMMENT ON FUNCTION public.legal_corpus_admin_usage(integer) IS
  'Aggregierte Corpus-Nutzung ohne Fragetexte, Notizinhalte oder Bürozuordnung; zusätzlich Suchanfragen, erfolglose Suchen und häufig gelesene Normen mit Mindestgruppengröße.';
