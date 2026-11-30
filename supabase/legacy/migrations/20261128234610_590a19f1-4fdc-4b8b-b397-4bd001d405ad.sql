CREATE POLICY "Service role manages notification deliveries"
ON public.notification_deliveries
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_notification_deliveries_tenant
  ON public.notification_deliveries (tenant_id);
CREATE INDEX IF NOT EXISTS idx_notification_deliveries_user
  ON public.notification_deliveries (user_id);