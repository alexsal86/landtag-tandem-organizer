-- Beobachtungsliste für den zentralen Rechtsbestand.
--
-- Beobachtet werden ausschließlich einzelne veröffentlichte Rechtsakte und
-- kuratierte Themen des eigenen Büros. Es gibt bewusst keine Suche, keine
-- Schlagwortabos und keine Auswertung über Personen: Jede Zeile gehört genau
-- einer Person in einem Büro, ist nur für sie lesbar und dient allein der
-- Zustellung einer Meldung. Es werden weder Follower-Zahlen noch Empfänger an
-- andere ausgeliefert.
--
-- Die Beobachtungsliste ersetzt nicht das Anpinnen (law_catalog_pins). Anpinnen
-- ordnet den Katalog, Beobachten abonniert eine Meldung bei neuen oder
-- zurückgezogenen Fassungen.

CREATE TABLE IF NOT EXISTS public.legal_watchlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  legal_act_id uuid REFERENCES public.legal_acts(id) ON DELETE CASCADE,
  topic_id uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT legal_watchlist_one_target_check
    CHECK ((legal_act_id IS NOT NULL) <> (topic_id IS NOT NULL)),
  CONSTRAINT legal_watchlist_topic_fkey
    FOREIGN KEY (tenant_id, topic_id)
    REFERENCES public.topics(tenant_id, id) ON DELETE CASCADE
);

ALTER TABLE public.legal_watchlist OWNER TO postgres;

CREATE UNIQUE INDEX IF NOT EXISTS legal_watchlist_user_act_key
  ON public.legal_watchlist (user_id, tenant_id, legal_act_id)
  WHERE legal_act_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS legal_watchlist_user_topic_key
  ON public.legal_watchlist (user_id, tenant_id, topic_id)
  WHERE topic_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS legal_watchlist_by_act
  ON public.legal_watchlist (legal_act_id)
  WHERE legal_act_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS legal_watchlist_by_topic
  ON public.legal_watchlist (tenant_id, topic_id)
  WHERE topic_id IS NOT NULL;

ALTER TABLE public.legal_watchlist ENABLE ROW LEVEL SECURITY;

-- Schreiben ausschließlich über die RPCs; direkte Grants bleiben entzogen.
REVOKE ALL ON TABLE public.legal_watchlist FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.legal_watchlist TO authenticated;
GRANT ALL ON TABLE public.legal_watchlist TO service_role;

DROP POLICY IF EXISTS legal_watchlist_select_own ON public.legal_watchlist;
CREATE POLICY legal_watchlist_select_own
  ON public.legal_watchlist
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.knowledge_qa_can_access(tenant_id)
  );

COMMENT ON TABLE public.legal_watchlist IS
  'Persönliche Beobachtung einzelner zentraler Rechtsakte oder kuratierter Themen je Büro; Grundlage für Meldungen, keine Such- oder Personenauswertung.';
COMMENT ON COLUMN public.legal_watchlist.user_id IS
  'Empfänger der Meldung; nur für diese Person lesbar.';
COMMENT ON COLUMN public.legal_watchlist.legal_act_id IS
  'Beobachteter zentraler Rechtsakt; genau eines von legal_act_id und topic_id ist gesetzt.';
COMMENT ON COLUMN public.legal_watchlist.topic_id IS
  'Beobachtetes Thema des eigenen Büros; genau eines von legal_act_id und topic_id ist gesetzt.';

-- ──────────────────────────────────────────────────────────────────────────────
-- Meldungstyp für bestehende und neue Büros
-- ──────────────────────────────────────────────────────────────────────────────
-- notification_types ist mandantenbezogen. Der Standard-Seed deckt nur neue
-- Büros ab; bestehende Büros brauchen den Typ ebenfalls, sonst würde
-- create_notification für sie still NULL liefern.
INSERT INTO public.notification_types (tenant_id, name, label, description, category, is_active)
SELECT t.id,
       'legal_watch_update',
       'Beobachtete Gesetzesakte',
       'Eine beobachtete Gesetzesakte oder ein beobachtetes Thema hat eine neue oder zurückgezogene Fassung.',
       'knowledge',
       true
FROM public.tenants t
ON CONFLICT (tenant_id, name) DO NOTHING;

-- ──────────────────────────────────────────────────────────────────────────────
-- RPC: Beobachtung setzen oder lösen
-- ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.legal_watch_set(
  p_tenant uuid,
  p_legal_act uuid DEFAULT NULL,
  p_topic uuid DEFAULT NULL,
  p_watch boolean DEFAULT true
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Berechtigung für die Beobachtungsliste dieses Büros.' USING ERRCODE = '42501';
  END IF;
  IF (p_legal_act IS NULL) = (p_topic IS NULL) THEN
    RAISE EXCEPTION 'Genau ein Beobachtungsziel muss angegeben werden.' USING ERRCODE = '22023';
  END IF;
  IF p_watch IS NULL THEN
    RAISE EXCEPTION 'Der Beobachtungsstatus fehlt.' USING ERRCODE = '22023';
  END IF;

  IF p_watch AND p_legal_act IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.legal_acts a
      JOIN public.legal_act_versions v ON v.act_id = a.id AND v.is_published
      WHERE a.id = p_legal_act AND a.archived_at IS NULL
    ) THEN
      -- Nur veröffentlichte, nicht archivierte Akten sind beobachtbar; sonst
      -- bliebe die Beobachtung ein leerer Eintrag ohne mögliche Meldung.
      RAISE EXCEPTION 'Die Rechtsvorschrift ist nicht veröffentlicht oder archiviert.' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_watch AND p_topic IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.topics t
      WHERE t.id = p_topic AND t.tenant_id = p_tenant
        AND t.is_active AND t.merged_into IS NULL
    ) THEN
      RAISE EXCEPTION 'Das Thema ist nicht verfügbar.' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_watch THEN
    INSERT INTO public.legal_watchlist (tenant_id, user_id, legal_act_id, topic_id)
    VALUES (p_tenant, v_actor, p_legal_act, p_topic)
    ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.legal_watchlist w
    WHERE w.tenant_id = p_tenant
      AND w.user_id = v_actor
      AND (
        (p_legal_act IS NOT NULL AND w.legal_act_id = p_legal_act)
        OR (p_topic IS NOT NULL AND w.topic_id = p_topic)
      );
  END IF;

  RETURN jsonb_build_object(
    'watching', p_watch,
    'legal_act_id', p_legal_act,
    'topic_id', p_topic
  );
END $$;

ALTER FUNCTION public.legal_watch_set(uuid, uuid, uuid, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_watch_set(uuid, uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_watch_set(uuid, uuid, uuid, boolean) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_watch_set(uuid, uuid, uuid, boolean) IS
  'Setzt oder löst die eigene Beobachtung einer veröffentlichten Akte oder eines Themas; prüft Bürozugehörigkeit und Ziel, liefert keine Fremddaten.';

-- ──────────────────────────────────────────────────────────────────────────────
-- RPC: eigene Beobachtungsliste lesen
-- ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.legal_watchlist_list(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_acts jsonb;
  v_topics jsonb;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Berechtigung für die Beobachtungsliste dieses Büros.' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(
           jsonb_build_object(
             'legal_act_id', a.id,
             'title', a.title,
             'short_title', a.short_title,
             'official_abbreviation', a.official_abbreviation,
             'jurisdiction', a.jurisdiction,
             'archived_at', a.archived_at,
             'published_version_id', v.id,
             'published_version_label', v.version_label,
             'published_valid_from', v.valid_from,
             'watched_at', w.created_at
           )
           ORDER BY coalesce(nullif(a.short_title, ''), a.title), a.id
         ), '[]'::jsonb)
    INTO v_acts
    FROM public.legal_watchlist w
    JOIN public.legal_acts a ON a.id = w.legal_act_id
    LEFT JOIN LATERAL (
      SELECT ver.id, ver.version_label, ver.valid_from
      FROM public.legal_act_versions ver
      WHERE ver.act_id = a.id AND ver.is_published
      ORDER BY ver.valid_from DESC, ver.id
      LIMIT 1
    ) v ON true
    WHERE w.tenant_id = p_tenant
      AND w.user_id = v_actor
      AND w.legal_act_id IS NOT NULL;

  SELECT coalesce(jsonb_agg(
           jsonb_build_object(
             'topic_id', t.id,
             'label', t.label,
             'act_count', (
               SELECT count(DISTINCT lat.legal_act_id)
               FROM public.legal_act_topics lat
               JOIN public.legal_act_versions lv
                 ON lv.act_id = lat.legal_act_id AND lv.is_published
               WHERE lat.tenant_id = p_tenant AND lat.topic_id = t.id
             ),
             'watched_at', w.created_at
           )
           ORDER BY t.label, t.id
         ), '[]'::jsonb)
    INTO v_topics
    FROM public.legal_watchlist w
    JOIN public.topics t ON t.id = w.topic_id AND t.tenant_id = w.tenant_id
    WHERE w.tenant_id = p_tenant
      AND w.user_id = v_actor
      AND w.topic_id IS NOT NULL;

  RETURN jsonb_build_object('acts', v_acts, 'topics', v_topics);
END $$;

ALTER FUNCTION public.legal_watchlist_list(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_watchlist_list(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_watchlist_list(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_watchlist_list(uuid) IS
  'Liest ausschließlich die eigenen Beobachtungen des aufrufenden Kontos im gewählten Büro; enthält keine Personen-, Such- oder Fremddaten.';

-- ──────────────────────────────────────────────────────────────────────────────
-- Themen-Zusammenführung: Beobachtungen auf das Zielthema umhängen
-- ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.move_legal_watchlist_after_topic_merge()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  -- Wer Quell- und Zielthema beobachtet, behält nur eine Zeile.
  DELETE FROM public.legal_watchlist w
  WHERE w.tenant_id = new.tenant_id
    AND w.topic_id = new.id
    AND EXISTS (
      SELECT 1 FROM public.legal_watchlist x
      WHERE x.tenant_id = new.tenant_id
        AND x.user_id = w.user_id
        AND x.topic_id = new.merged_into
    );

  UPDATE public.legal_watchlist w
  SET topic_id = new.merged_into
  WHERE w.tenant_id = new.tenant_id AND w.topic_id = new.id;

  RETURN new;
END $$;

ALTER FUNCTION public.move_legal_watchlist_after_topic_merge() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.move_legal_watchlist_after_topic_merge() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS move_legal_watchlist_after_topic_merge ON public.topics;
CREATE TRIGGER move_legal_watchlist_after_topic_merge
AFTER UPDATE OF merged_into ON public.topics
FOR EACH ROW
WHEN (new.merged_into IS NOT NULL AND new.merged_into IS DISTINCT FROM old.merged_into)
EXECUTE FUNCTION public.move_legal_watchlist_after_topic_merge();

-- ──────────────────────────────────────────────────────────────────────────────
-- Meldung bei Veröffentlichung und Rückzug einer Fassung
-- ──────────────────────────────────────────────────────────────────────────────
-- Der Trigger meldet ausschließlich an die beobachtende Person selbst. Wer
-- sowohl die Akte als auch ein Thema mit dieser Akte beobachtet, erhält über
-- die UNION genau eine Meldung. Die Meldung enthält nur Akte, Fassung und
-- Ereignis; keine Suchbegriffe, keine Personen und keine Fremdbüros.
CREATE OR REPLACE FUNCTION public.legal_watch_notify_version()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  v_act record;
  v_recipient record;
  v_title text;
  v_message text;
  v_data jsonb;
  v_label text;
BEGIN
  IF tg_op <> 'UPDATE' OR new.is_published IS NOT DISTINCT FROM old.is_published THEN
    RETURN new;
  END IF;

  SELECT a.id, a.title, a.short_title
    INTO v_act
    FROM public.legal_acts a
    WHERE a.id = new.act_id;
  IF NOT FOUND THEN
    RETURN new;
  END IF;

  v_label := coalesce(nullif(v_act.short_title, ''), v_act.title);
  v_data := jsonb_build_object(
    'legal_act_id', v_act.id,
    -- Nur bei einer Veröffentlichung zeigt der Deep-Link auf die Fassung.
    'legal_act_version_id', CASE WHEN new.is_published THEN new.id ELSE NULL END,
    'watch_event', CASE WHEN new.is_published THEN 'published' ELSE 'unpublished' END
  );

  IF new.is_published THEN
    v_title := left('Neue Fassung: ' || v_label, 120);
    v_message := left(
      'Die Fassung „' || new.version_label || '“ ist ab '
      || to_char(new.valid_from, 'DD.MM.YYYY') || ' veröffentlicht.',
      240
    );
  ELSE
    v_title := left('Fassung zurückgezogen: ' || v_label, 120);
    v_message := left(
      'Die Fassung „' || new.version_label || '“ wurde aus dem öffentlichen Rechtsbestand zurückgezogen.',
      240
    );
  END IF;

  FOR v_recipient IN
    SELECT r.tenant_id, r.user_id
    FROM (
      SELECT w.tenant_id, w.user_id
      FROM public.legal_watchlist w
      WHERE w.legal_act_id = new.act_id
      UNION
      SELECT w.tenant_id, w.user_id
      FROM public.legal_watchlist w
      JOIN public.legal_act_topics t
        ON t.tenant_id = w.tenant_id AND t.topic_id = w.topic_id
      WHERE t.legal_act_id = new.act_id
    ) r
  LOOP
    PERFORM public.create_notification(
      v_recipient.user_id,
      'legal_watch_update',
      v_title,
      v_message,
      v_data,
      'medium',
      v_recipient.tenant_id
    );
  END LOOP;

  RETURN new;
END $$;

ALTER FUNCTION public.legal_watch_notify_version() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_watch_notify_version() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_legal_watch_notify_version ON public.legal_act_versions;
CREATE TRIGGER trg_legal_watch_notify_version
AFTER UPDATE OF is_published ON public.legal_act_versions
FOR EACH ROW
WHEN (new.is_published IS DISTINCT FROM old.is_published)
EXECUTE FUNCTION public.legal_watch_notify_version();

COMMENT ON FUNCTION public.legal_watch_notify_version() IS
  'Meldet Veröffentlichung und Rückzug einer Fassung an die beobachtenden Personen der Akte und ihrer Themen; eine Meldung je Person und Büro.';
