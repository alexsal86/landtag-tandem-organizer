-- Tagesgenaue Suchzahlen für die aggregierte Nutzungsstatistik.
--
-- Die persönliche Suchhistorie speichert nur den letzten Gebrauch und einen
-- Lebenszeit-Zähler. Damit ließen sich Suchzahlen nicht auf den ausgewiesenen
-- Zeitraum beziehen: ein Begriff, der vor 40 Tagen zuletzt genutzt wurde,
-- zählte mit seinem gesamten alten Zähler in ein 30-Tage-Fenster.
--
-- legal_search_daily_stats zählt deshalb jeden Aufruf am Tag seines Auftretens,
-- getrennt nach Trefferlage (hits/empty). Die Zeile enthält weder Konto noch
-- Büro; die Auswertung gruppiert nur nach Begriff und Tag. Bestehende
-- Historienzeilen werden einmalig mit ihrem letzten Nutzungstag übernommen
-- (Näherung für den Altbestand); alle neuen Aufrufe sind tagesgenau.

CREATE TABLE IF NOT EXISTS public.legal_search_daily_stats (
    query_key text NOT NULL,
    query text NOT NULL,
    search_date date NOT NULL DEFAULT current_date,
    result_state text NOT NULL,
    search_count integer NOT NULL DEFAULT 1,
    last_used_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (query_key, search_date, result_state),
    CONSTRAINT legal_search_daily_stats_state_check
      CHECK (result_state IN ('hits', 'empty')),
    CONSTRAINT legal_search_daily_stats_count_check CHECK (search_count > 0),
    CONSTRAINT legal_search_daily_stats_query_check
      CHECK (length(query) BETWEEN 1 AND 120)
);

COMMENT ON TABLE public.legal_search_daily_stats IS
  'Anonyme Tageszähler je Suchbegriff und Trefferlage. Kein Konto, kein Büro; Grundlage für zeitraumgenaue Suchzahlen ab dem Ausrollen.';

CREATE INDEX IF NOT EXISTS legal_search_daily_stats_date_idx
  ON public.legal_search_daily_stats (search_date, result_state);

ALTER TABLE public.legal_search_daily_stats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.legal_search_daily_stats FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.legal_search_daily_stats TO service_role;

-- Einmalige Übernahme des Altbestands: der letzte Nutzungstag ist der einzige
-- belegte Zeitbezug. Neue Aufrufe laufen ausschließlich über den Tageszähler.
INSERT INTO public.legal_search_daily_stats (
  query_key, query, search_date, result_state, search_count, last_used_at
)
SELECT
  h.query_key,
  h.query,
  h.last_used_at::date,
  CASE WHEN h.result_count > 0 THEN 'hits' ELSE 'empty' END,
  greatest(h.use_count, 1),
  h.last_used_at
FROM public.legal_search_history h
ON CONFLICT (query_key, search_date, result_state) DO NOTHING;

CREATE OR REPLACE FUNCTION public.legal_search_history_record(
  p_tenant uuid,
  p_query text,
  p_kind text DEFAULT 'suche',
  p_result_count integer DEFAULT 0
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_query text := btrim(regexp_replace(coalesce(p_query, ''), '[[:space:]]+', ' ', 'g'));
  v_key text;
  v_kind text := CASE WHEN p_kind = 'norm' THEN 'norm' ELSE 'suche' END;
  v_id uuid;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Berechtigung für die Suchhistorie dieses Büros.' USING ERRCODE = '42501';
  END IF;
  IF v_query = '' OR length(v_query) > 120 OR v_query ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Suchanfrage darf höchstens 120 Zeichen lang sein und keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;

  v_key := left(public.legal_search_fold(v_query), 120);

  INSERT INTO public.legal_search_history AS h (
    tenant_id, user_id, query, query_key, kind, result_count, use_count, last_used_at
  ) VALUES (
    p_tenant, auth.uid(), v_query, v_key, v_kind,
    greatest(coalesce(p_result_count, 0), 0), 1, now()
  )
  ON CONFLICT (tenant_id, user_id, query_key) DO UPDATE
    SET query = excluded.query,
        kind = excluded.kind,
        result_count = greatest(excluded.result_count, 0),
        use_count = h.use_count + 1,
        last_used_at = now()
  RETURNING h.id INTO v_id;

  -- Tagesgenauer, anonymer Zähler für die Zeitraum-Auswertung. Kein Konto und
  -- kein Büro: die Zeile beschreibt nur Suchbegriff, Tag und Trefferlage.
  INSERT INTO public.legal_search_daily_stats AS stats (
    query_key, query, search_date, result_state, search_count, last_used_at
  ) VALUES (
    v_key,
    v_query,
    current_date,
    CASE WHEN greatest(coalesce(p_result_count, 0), 0) > 0 THEN 'hits' ELSE 'empty' END,
    1,
    now()
  )
  ON CONFLICT (query_key, search_date, result_state) DO UPDATE
    SET search_count = stats.search_count + 1,
        query = excluded.query,
        last_used_at = now();

  DELETE FROM public.legal_search_history old
  WHERE old.tenant_id = p_tenant
    AND old.user_id = auth.uid()
    AND old.id NOT IN (
      SELECT keep.id
      FROM public.legal_search_history keep
      WHERE keep.tenant_id = p_tenant
        AND keep.user_id = auth.uid()
      ORDER BY keep.last_used_at DESC, keep.id
      LIMIT 20
    );

  DELETE FROM public.legal_search_daily_stats stale
  WHERE stale.search_date < current_date - 400;

  RETURN jsonb_build_object('id', v_id, 'query', v_query, 'kind', v_kind);
END $$;

ALTER FUNCTION public.legal_search_history_record(uuid, text, text, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_search_history_record(uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_search_history_record(uuid, text, text, integer) TO authenticated, service_role;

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
    'searches', coalesce(sum(s.search_count), 0)::integer,
    'failed_searches', coalesce(sum(s.search_count) FILTER (WHERE s.result_state = 'empty'), 0)::integer,
    'norm_views', (
      SELECT coalesce(sum(v.view_count), 0)::integer
      FROM public.legal_norm_daily_views v
      WHERE v.view_date >= v_since::date
    )
  )
  INTO v_searches
  FROM public.legal_search_daily_stats s
  WHERE s.search_date >= v_since::date;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'query', entry.label,
    'uses', entry.uses,
    'offices', entry.offices
  ) ORDER BY entry.uses DESC, entry.label), '[]'::jsonb)
  INTO v_top_queries
  FROM (
    SELECT
      d.query_key,
      (array_agg(d.query ORDER BY d.last_used_at DESC, d.query))[1] AS label,
      sum(d.search_count)::integer AS uses,
      (
        SELECT count(DISTINCT h.tenant_id)::integer
        FROM public.legal_search_history h
        WHERE h.query_key = d.query_key
          AND h.last_used_at >= v_since
      ) AS offices
    FROM public.legal_search_daily_stats d
    WHERE d.search_date >= v_since::date
      AND d.result_state = 'hits'
    GROUP BY d.query_key
    HAVING (
      SELECT count(DISTINCT h.tenant_id)
      FROM public.legal_search_history h
      WHERE h.query_key = d.query_key
        AND h.last_used_at >= v_since
    ) >= 2
    ORDER BY sum(d.search_count) DESC, min(d.query)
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
      d.query_key,
      (array_agg(d.query ORDER BY d.last_used_at DESC, d.query))[1] AS label,
      sum(d.search_count)::integer AS uses,
      (
        SELECT count(DISTINCT h.tenant_id)::integer
        FROM public.legal_search_history h
        WHERE h.query_key = d.query_key
          AND h.last_used_at >= v_since
      ) AS offices
    FROM public.legal_search_daily_stats d
    WHERE d.search_date >= v_since::date
      AND d.result_state = 'empty'
    GROUP BY d.query_key
    HAVING (
      SELECT count(DISTINCT h.tenant_id)
      FROM public.legal_search_history h
      WHERE h.query_key = d.query_key
        AND h.last_used_at >= v_since
    ) >= 2
    ORDER BY sum(d.search_count) DESC, min(d.query)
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

ALTER FUNCTION public.legal_corpus_admin_usage(integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_usage(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_usage(integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_search_history_record(uuid, text, text, integer) IS
  'Merkt eine Suchanfrage persönlich und erhöht zusätzlich den anonymen Tageszähler für zeitraumgenaue Suchzahlen.';
COMMENT ON FUNCTION public.legal_corpus_admin_usage(integer) IS
  'Aggregierte Corpus-Nutzung ohne Fragetexte, Notizinhalte oder Bürozuordnung; Suchzahlen und erfolglose Suchen beziehen sich taggenau auf den gewählten Zeitraum.';
