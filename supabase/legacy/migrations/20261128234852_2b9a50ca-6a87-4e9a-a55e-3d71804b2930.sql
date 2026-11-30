CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.notification_delivery_health_rows()
RETURNS TABLE (
  tenant_id uuid,
  open_count integer,
  processing_count integer,
  failed_count integer,
  oldest_open_at timestamptz,
  oldest_open_age_seconds integer,
  urgent_unconfirmed_count integer,
  urgent_unconfirmed_since timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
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
  WHERE public.is_tenant_member(d.tenant_id, auth.uid())
  GROUP BY d.tenant_id;
$$;

REVOKE ALL ON FUNCTION private.notification_delivery_health_rows() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.notification_delivery_health_rows() TO authenticated, service_role;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE VIEW public.notification_delivery_health
WITH (security_invoker = true) AS
SELECT * FROM private.notification_delivery_health_rows();

REVOKE ALL ON public.notification_delivery_health FROM PUBLIC, anon;
GRANT SELECT ON public.notification_delivery_health TO authenticated;

REVOKE ALL ON FUNCTION public.notification_dispatch_payload(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notification_dispatch_payload(uuid) TO service_role;