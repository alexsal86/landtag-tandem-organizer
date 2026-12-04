-- Platform tenant management edits the name and subtitle. Office settings
-- outside that operation continue to require the existing local permissions.
alter policy "Superadmin can manage global settings" on public.app_settings
  using (
    public.is_superadmin(auth.uid())
    and (tenant_id is null or setting_key in ('app_name', 'app_subtitle'))
  )
  with check (
    public.is_superadmin(auth.uid())
    and (tenant_id is null or setting_key in ('app_name', 'app_subtitle'))
  );
