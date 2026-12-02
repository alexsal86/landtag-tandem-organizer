-- Keep the source available once used, even when the visible date range is empty.
CREATE TABLE calendar_private.enabled_calendars (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE
);

ALTER TABLE calendar_private.enabled_calendars ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON calendar_private.enabled_calendars FROM PUBLIC, anon, authenticated;

CREATE FUNCTION calendar_private.enable_calendar_source()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO calendar_private.enabled_calendars (tenant_id) VALUES (NEW.tenant_id)
  ON CONFLICT (tenant_id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION calendar_private.enable_calendar_source() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER enable_private_calendar_source
AFTER INSERT ON calendar_private.appointments
FOR EACH ROW EXECUTE FUNCTION calendar_private.enable_calendar_source();

INSERT INTO calendar_private.enabled_calendars (tenant_id)
SELECT DISTINCT tenant_id FROM calendar_private.appointments
ON CONFLICT (tenant_id) DO NOTHING;

CREATE FUNCTION public.has_private_calendar_source(p_tenant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.is_tenant_member(p_tenant_id, auth.uid())
    AND EXISTS (SELECT 1 FROM calendar_private.enabled_calendars WHERE tenant_id = p_tenant_id);
$$;

REVOKE ALL ON FUNCTION public.has_private_calendar_source(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_private_calendar_source(uuid) TO authenticated;
