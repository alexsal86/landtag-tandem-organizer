-- Zustelllage zeigt jetzt auch die Entscheidungs-E-Mails.
-- Die geschützten Outbox-Tabellen werden ausschließlich über eine private,
-- mandantenprüfende Funktion gelesen; die öffentliche Sicht bleibt SECURITY INVOKER.

DROP VIEW IF EXISTS public.notification_delivery_health;
DROP FUNCTION IF EXISTS private.notification_delivery_health_rows();

CREATE FUNCTION private.notification_delivery_health_rows()
RETURNS TABLE (
  tenant_id uuid,
  open_count integer,
  processing_count integer,
  failed_count integer,
  oldest_open_at timestamptz,
  oldest_open_age_seconds integer,
  urgent_unconfirmed_count integer,
  urgent_unconfirmed_since timestamptz,
  email_open_count integer,
  email_failed_count integer,
  email_oldest_open_at timestamptz,
  email_oldest_open_age_seconds integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH push AS (
    SELECT
      d.tenant_id,
      count(*) FILTER (WHERE d.status = 'pending')::integer AS open_count,
      count(*) FILTER (WHERE d.status = 'processing')::integer AS processing_count,
      count(*) FILTER (WHERE d.status = 'failed')::integer AS failed_count,
      min(d.created_at) FILTER (WHERE d.status IN ('pending', 'processing')) AS oldest_open_at,
      (extract(epoch FROM (
        now() - min(d.created_at) FILTER (WHERE d.status IN ('pending', 'processing'))
      )))::integer AS oldest_open_age_seconds,
      count(*) FILTER (WHERE
        d.urgent
        AND (
          d.status IN ('pending', 'processing', 'failed')
          OR (d.channel = 'mobile_push' AND d.status = 'sent' AND d.receipt_status = 'pending')
        )
      )::integer AS urgent_unconfirmed_count,
      min(d.created_at) FILTER (WHERE
        d.urgent
        AND (
          d.status IN ('pending', 'processing', 'failed')
          OR (d.channel = 'mobile_push' AND d.status = 'sent' AND d.receipt_status = 'pending')
        )
      ) AS urgent_unconfirmed_since
    FROM (
      SELECT
        dl.*,
        coalesce(public.notification_delivery_is_urgent(t.name), false) AS urgent
      FROM public.notification_deliveries dl
      LEFT JOIN public.notifications n ON n.id = dl.notification_id
      LEFT JOIN public.notification_types t ON t.id = n.notification_type_id
    ) d
    GROUP BY d.tenant_id
  ), email AS (
    SELECT
      e.tenant_id,
      count(*) FILTER (WHERE e.status IN ('pending', 'processing'))::integer AS email_open_count,
      count(*) FILTER (WHERE e.status = 'failed')::integer AS email_failed_count,
      min(e.created_at) FILTER (WHERE e.status IN ('pending', 'processing')) AS email_oldest_open_at,
      (extract(epoch FROM (
        now() - min(e.created_at) FILTER (WHERE e.status IN ('pending', 'processing'))
      )))::integer AS email_oldest_open_age_seconds
    FROM public.decision_notification_email_dispatches e
    GROUP BY e.tenant_id
  ), combined AS (
    SELECT
      p.tenant_id,
      p.open_count,
      p.processing_count,
      p.failed_count,
      p.oldest_open_at,
      p.oldest_open_age_seconds,
      p.urgent_unconfirmed_count,
      p.urgent_unconfirmed_since,
      coalesce(e.email_open_count, 0) AS email_open_count,
      coalesce(e.email_failed_count, 0) AS email_failed_count,
      e.email_oldest_open_at,
      e.email_oldest_open_age_seconds
    FROM push p
    LEFT JOIN email e ON e.tenant_id = p.tenant_id

    UNION ALL

    SELECT
      e.tenant_id,
      0 AS open_count,
      0 AS processing_count,
      0 AS failed_count,
      NULL::timestamptz AS oldest_open_at,
      NULL::integer AS oldest_open_age_seconds,
      0 AS urgent_unconfirmed_count,
      NULL::timestamptz AS urgent_unconfirmed_since,
      e.email_open_count,
      e.email_failed_count,
      e.email_oldest_open_at,
      e.email_oldest_open_age_seconds
    FROM email e
    WHERE NOT EXISTS (SELECT 1 FROM push p WHERE p.tenant_id = e.tenant_id)
  )
  SELECT c.*
  FROM combined c
  WHERE public.is_tenant_member(c.tenant_id, auth.uid());
END;
$$;
REVOKE ALL ON FUNCTION private.notification_delivery_health_rows() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.notification_delivery_health_rows() TO authenticated, service_role;

CREATE VIEW public.notification_delivery_health
WITH (security_invoker = true)
AS
SELECT * FROM private.notification_delivery_health_rows();

REVOKE ALL ON public.notification_delivery_health FROM PUBLIC, anon;
GRANT SELECT ON public.notification_delivery_health TO authenticated;

COMMENT ON VIEW public.notification_delivery_health IS
  'Zustelllage je Mandant: offene, in Zustellung befindliche und endgültig fehlgeschlagene Push-Zustellungen samt Alter der ältesten offenen Zustellung und unbestätigter kritischer Meldungen sowie offene und endgültig fehlgeschlagene Entscheidungs-E-Mails samt Alter der ältesten offenen E-Mail. Nur für Mitglieder des Mandanten lesbar; beide Outbox-Tabellen selbst bleiben service-role-only.';

-- Selbsttest der E-Mail-Kennzahlen in `notification_delivery_health`.
-- Geprüft wird in einer zurückgerollten Transaktion, dass die Sicht offene
-- (`pending`, `processing`) und endgültig fehlgeschlagene E-Mail-Zeilen zählt,
-- abgeschlossene Zeilen (`sent`, `skipped`) auslässt und das Alter der ältesten
-- offenen E-Mail liefert. Der Test arbeitet mit Differenzen zum Stand vor dem
-- Eingriff, damit echte Zeilen des Mandanten die Erwartung nicht verschieben.
-- Ein echter Resend-Versand entsteht nicht; die Sicht zählt nur, was in der
-- Outbox steht.

CREATE OR REPLACE FUNCTION public.notification_delivery_health_email_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type uuid;
  v_before jsonb;
  v_after jsonb;
  v_open_delta integer;
  v_failed_delta integer;
  v_oldest_age integer;
  v_checks jsonb := '{}'::jsonb;
  v_ok boolean;
BEGIN
  IF v_actor IS NULL OR NOT public.is_tenant_member(p_tenant, v_actor) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  SELECT t.id INTO v_type
  FROM public.notification_types t
  WHERE t.tenant_id = p_tenant
    AND t.is_active
    AND t.name LIKE 'task_decision_%'
  ORDER BY (t.name = 'task_decision_request') DESC, t.name
  LIMIT 1;

  IF v_type IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Kein Entscheidungs-Meldungstyp im Büro – E-Mail-Kennzahlen nicht prüfbar.'
    );
  END IF;

  BEGIN
    SELECT to_jsonb(h) INTO v_before
    FROM public.notification_delivery_health h
    WHERE h.tenant_id = p_tenant;

    -- E-Mail für diesen Typ abschalten, damit der Enqueue-Trigger beim Anlegen
    -- der Meldungen keine zusätzlichen Zeilen erzeugt.
    INSERT INTO public.user_notification_settings AS s
      (user_id, notification_type_id, is_enabled, push_enabled, email_enabled)
    VALUES (v_actor, v_type, false, false, false)
    ON CONFLICT (user_id, notification_type_id) DO UPDATE
      SET is_enabled = false,
          push_enabled = false,
          email_enabled = false;

    -- Vier Zeilen: offen (älter), in Bearbeitung, fehlgeschlagen, abgeschlossen.
    WITH neu AS (
      INSERT INTO public.notifications
        (tenant_id, user_id, notification_type_id, title, message, data, priority)
      VALUES
        (p_tenant, v_actor, v_type, '[SELFTEST] ELage 1', '[SELFTEST] E-Mail offen',
         jsonb_build_object('selftest', 'notification-delivery-health-email'), 'medium'),
        (p_tenant, v_actor, v_type, '[SELFTEST] ELage 2', '[SELFTEST] E-Mail in Bearbeitung',
         jsonb_build_object('selftest', 'notification-delivery-health-email'), 'medium'),
        (p_tenant, v_actor, v_type, '[SELFTEST] ELage 3', '[SELFTEST] E-Mail fehlgeschlagen',
         jsonb_build_object('selftest', 'notification-delivery-health-email'), 'medium'),
        (p_tenant, v_actor, v_type, '[SELFTEST] ELage 4', '[SELFTEST] E-Mail abgeschlossen',
         jsonb_build_object('selftest', 'notification-delivery-health-email'), 'medium')
      RETURNING id, title
    )
    INSERT INTO public.decision_notification_email_dispatches
      (notification_id, tenant_id, user_id, status, attempts, created_at)
    SELECT
      n.id,
      p_tenant,
      v_actor,
      CASE
        WHEN n.title LIKE '%1' THEN 'pending'
        WHEN n.title LIKE '%2' THEN 'processing'
        WHEN n.title LIKE '%3' THEN 'failed'
        ELSE 'sent'
      END,
      CASE WHEN n.title LIKE '%2' THEN 1 ELSE 0 END,
      CASE
        WHEN n.title LIKE '%1' THEN now() - interval '20 minutes'
        WHEN n.title LIKE '%2' THEN now() - interval '2 minutes'
        ELSE now()
      END
    FROM neu n;

    SELECT to_jsonb(h) INTO v_after
    FROM public.notification_delivery_health h
    WHERE h.tenant_id = p_tenant;

    v_open_delta := coalesce((v_after->>'email_open_count')::integer, 0)
      - coalesce((v_before->>'email_open_count')::integer, 0);
    v_failed_delta := coalesce((v_after->>'email_failed_count')::integer, 0)
      - coalesce((v_before->>'email_failed_count')::integer, 0);
    v_oldest_age := (v_after->>'email_oldest_open_age_seconds')::integer;

    v_checks := v_checks || jsonb_build_object(
      'email_row_exists', v_after IS NOT NULL,
      'open_counts_pending_and_processing', v_open_delta = 2,
      'failed_counts_only_failed', v_failed_delta = 1,
      'oldest_open_email_age', coalesce(v_oldest_age >= 1200, false)
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX068';
  EXCEPTION
    WHEN SQLSTATE 'ZX068' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT NOT EXISTS (
    SELECT 1 FROM jsonb_each(v_checks) WHERE value <> 'true'::jsonb
  ) INTO v_ok;

  RETURN jsonb_build_object(
    'ok', coalesce(v_ok, false),
    'checks', v_checks,
    'message', CASE
      WHEN coalesce(v_ok, false) THEN NULL
      ELSE 'Mindestens eine Prüfung der E-Mail-Kennzahlen ist fehlgeschlagen.'
    END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.notification_delivery_health_email_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_health_email_selftest(uuid) TO authenticated;

DROP FUNCTION IF EXISTS private.notification_delivery_health_email_selftest(uuid);
ALTER FUNCTION public.notification_delivery_health_email_selftest(uuid) SET SCHEMA private;
CREATE FUNCTION public.notification_delivery_health_email_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$ SELECT private.notification_delivery_health_email_selftest(p_tenant); $$;
REVOKE ALL ON FUNCTION private.notification_delivery_health_email_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.notification_delivery_health_email_selftest(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.notification_delivery_health_email_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_delivery_health_email_selftest(uuid) TO authenticated, service_role;