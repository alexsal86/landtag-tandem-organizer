-- Beobachtungsmeldungen um betroffene Normen und Fassungsvergleiche erweitern.
--
-- Der Trigger meldet weiterhin genau einmal je Person und Büro. Neu sind die
-- betroffenen Normen (neu, entfernt oder inhaltlich geändert) und der Direktlink
-- auf den Vergleich der vorherigen mit der neuen Fassung. Eine
-- Zustellmarke verhindert dauerhaft doppelte Meldungen für dasselbe Ereignis;
-- die bisherige Ein-Minuten-Deduplizierung von create_notification allein
-- genügt bei wiederholten Trigger-Aufrufen nicht.

CREATE TABLE IF NOT EXISTS private.law_watch_notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  legal_act_id uuid NOT NULL REFERENCES public.legal_acts(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES public.legal_act_versions(id) ON DELETE CASCADE,
  watch_event text NOT NULL,
  event_at timestamp with time zone NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT law_watch_notification_deliveries_event_check
    CHECK (watch_event IN ('published', 'unpublished')),
  CONSTRAINT law_watch_notification_deliveries_key
    UNIQUE (tenant_id, user_id, version_id, watch_event, event_at)
);

ALTER TABLE private.law_watch_notification_deliveries OWNER TO postgres;
ALTER TABLE private.law_watch_notification_deliveries ENABLE ROW LEVEL SECURITY;

-- Reine Zustellmarke: kein direkter Lese- oder Schreibzugriff für Clients.
REVOKE ALL ON TABLE private.law_watch_notification_deliveries
  FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE private.law_watch_notification_deliveries TO service_role;

CREATE INDEX IF NOT EXISTS law_watch_notification_deliveries_by_user
  ON private.law_watch_notification_deliveries (tenant_id, user_id, event_at DESC);

COMMENT ON TABLE private.law_watch_notification_deliveries IS
  'Zustellmarke je Empfänger, Fassung und Ereignis; verhindert wiederholte Beobachtungsmeldungen dauerhaft.';

CREATE OR REPLACE FUNCTION private.law_watch_affected_provisions(
  p_previous uuid,
  p_next uuid,
  p_withdrawn boolean DEFAULT false
) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
WITH previous AS (
  SELECT
    pv.provision_id,
    p.canonical_key,
    pv.label,
    pv.heading,
    pv.status,
    pv.change_type,
    pv.text_content
  FROM public.legal_provision_versions pv
  JOIN public.legal_provisions p ON p.id = pv.provision_id
  WHERE p_previous IS NOT NULL
    AND pv.act_version_id = p_previous
), next AS (
  SELECT
    pv.provision_id,
    p.canonical_key,
    pv.label,
    pv.heading,
    pv.status,
    pv.change_type,
    pv.text_content
  FROM public.legal_provision_versions pv
  JOIN public.legal_provisions p ON p.id = pv.provision_id
  WHERE pv.act_version_id = p_next
), changed AS (
  SELECT
    coalesce(n.provision_id, p.provision_id) AS provision_id,
    coalesce(n.canonical_key, p.canonical_key) AS canonical_key,
    coalesce(n.label, p.label) AS label,
    CASE
      WHEN p_withdrawn OR n.provision_id IS NULL THEN 'removed'
      WHEN p.provision_id IS NULL THEN 'inserted'
      WHEN n.status IS DISTINCT FROM p.status THEN 'status'
      ELSE 'changed'
    END AS change
  FROM next n
  FULL JOIN previous p ON p.provision_id = n.provision_id
  WHERE p_withdrawn
    OR p.provision_id IS NULL
    OR n.provision_id IS NULL
    OR n.label IS DISTINCT FROM p.label
    OR n.heading IS DISTINCT FROM p.heading
    OR n.status IS DISTINCT FROM p.status
    OR n.change_type IS DISTINCT FROM p.change_type
    OR n.text_content IS DISTINCT FROM p.text_content
)
SELECT coalesce(
  jsonb_agg(
    jsonb_build_object(
      'provision_id', provision_id,
      'canonical_key', canonical_key,
      'label', label,
      'change', change
    )
    ORDER BY label, provision_id
  ),
  '[]'::jsonb
)
FROM changed;
$$;

ALTER FUNCTION private.law_watch_affected_provisions(uuid, uuid, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.law_watch_affected_provisions(uuid, uuid, boolean)
  FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION private.law_watch_affected_provisions(uuid, uuid, boolean) IS
  'Vergleicht die Normen zweier Fassungen und liefert neue, entfernte sowie inhaltlich geänderte Normen; reine Formatänderungen zählen nicht.';

CREATE OR REPLACE FUNCTION public.legal_watch_notify_version()
RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_event text := CASE WHEN new.is_published THEN 'published' ELSE 'unpublished' END;
  v_event_at timestamp with time zone := coalesce(new.updated_at, now());
  v_previous uuid;
  v_norms jsonb;
  v_norm_count integer;
  v_norm_labels text;
  v_title text;
  v_message text;
  v_data jsonb;
  v_tenant uuid;
  v_user uuid;
  v_delivery uuid;
BEGIN
  IF tg_op <> 'UPDATE' OR new.is_published IS NOT DISTINCT FROM old.is_published THEN
    RETURN new;
  END IF;

  IF new.is_published THEN
    -- Die vorherige veröffentlichte Fassung derselben Akte ist die linke
    -- Seite des Fassungsvergleichs. Ohne sie (erste Veröffentlichung) gibt es
    -- keinen Vergleich, aber weiterhin eine Meldung.
    SELECT v.id
    INTO v_previous
    FROM public.legal_act_versions v
    WHERE v.act_id = new.act_id
      AND v.is_published
      AND v.id <> new.id
      AND v.valid_from <= new.valid_from
    ORDER BY v.valid_from DESC, v.published_at DESC NULLS LAST, v.id DESC
    LIMIT 1;
  END IF;

  v_norms := private.law_watch_affected_provisions(
    v_previous,
    new.id,
    NOT new.is_published
  );
  v_norm_count := jsonb_array_length(v_norms);

  SELECT coalesce(string_agg(label, ', ' ORDER BY label), '')
  INTO v_norm_labels
  FROM (
    SELECT value->>'label' AS label
    FROM jsonb_array_elements(v_norms)
    WHERE coalesce(value->>'label', '') <> ''
    ORDER BY value->>'label'
    LIMIT 3
  ) labels;

  v_title := left(
    CASE WHEN new.is_published THEN 'Neue Fassung: ' ELSE 'Fassung zurückgezogen: ' END
      || new.version_label
      || CASE WHEN v_norm_count > 0
           THEN format(' · %s Normen', v_norm_count)
           ELSE ''
         END,
    120
  );

  v_message := left(
    CASE WHEN new.is_published
      THEN format('Die Fassung %s wurde veröffentlicht.', new.version_label)
      ELSE format('Die Fassung %s wurde zurückgezogen.', new.version_label)
    END
    || CASE WHEN v_norm_count > 0
         THEN format(
           ' Betroffene Normen (%s): %s%s.',
           v_norm_count,
           v_norm_labels,
           CASE WHEN v_norm_count > 3 THEN ', …' ELSE '' END
         )
         ELSE ''
       END,
    240
  );

  v_data := jsonb_build_object(
    'legal_act_id', new.act_id,
    'legal_act_version_id', CASE WHEN new.is_published THEN new.id ELSE NULL END,
    'previous_version_id', v_previous,
    'watch_event', v_event,
    'affected_norms', v_norms,
    'affected_norm_count', v_norm_count,
    'comparison_available', new.is_published AND v_previous IS NOT NULL
  );

  -- Wer Akte und Thema gleichzeitig beobachtet, bleibt über die UNION bei
  -- genau einer Meldung. Die Zustellmarke verhindert zusätzlich, dass ein
  -- wiederholter Trigger-Aufruf dieselbe Meldung noch einmal erzeugt.
  FOR v_tenant, v_user IN
    SELECT w.tenant_id, w.user_id
    FROM public.legal_watchlist w
    WHERE w.legal_act_id = new.act_id
    UNION
    SELECT w.tenant_id, w.user_id
    FROM public.legal_watchlist w
    JOIN public.legal_act_topics t
      ON t.topic_id = w.topic_id
     AND t.tenant_id = w.tenant_id
    WHERE t.legal_act_id = new.act_id
  LOOP
    INSERT INTO private.law_watch_notification_deliveries
      (tenant_id, user_id, legal_act_id, version_id, watch_event, event_at)
    VALUES
      (v_tenant, v_user, new.act_id, new.id, v_event, v_event_at)
    ON CONFLICT (tenant_id, user_id, version_id, watch_event, event_at)
      DO NOTHING
    RETURNING id INTO v_delivery;

    IF v_delivery IS NULL THEN
      CONTINUE;
    END IF;

    PERFORM public.create_notification(
      v_user,
      'legal_watch_update',
      v_title,
      v_message,
      v_data,
      'medium',
      v_tenant
    );
  END LOOP;

  RETURN new;
END $$;

ALTER FUNCTION public.legal_watch_notify_version() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_watch_notify_version() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.legal_watch_notify_version() IS
  'Meldet neue und zurückgezogene Fassungen je beobachtender Person und Büro genau einmal, mit betroffenen Normen und Vergleichsverweis.';
