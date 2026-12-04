-- Extend the existing platform account-creation path without global office roles.
-- Auth creation remains in manage-tenant-user; all faction records commit together.
create function public.provision_fraktion_user(
  p_actor_id uuid, p_user_id uuid, p_tenant_id uuid, p_role text, p_display_name text
) returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  created integer;
begin
  if p_actor_id is null or not coalesce(public.is_superadmin(p_actor_id),false) then
    raise exception 'Plattformverwaltung erforderlich' using errcode='42501';
  end if;
  if p_user_id is null or p_role is null or not public.tenant_role_matches_type(p_role,'fraktion')
     or nullif(btrim(p_display_name),'') is null then
    raise exception 'Ungültiges Fraktionskonto' using errcode='22023';
  end if;
  perform 1 from public.tenants where id=p_tenant_id and tenant_type='fraktion' and is_active for update;
  if not found then
    raise exception 'Aktive Fraktion erforderlich' using errcode='42501';
  end if;
  -- Serialize retries for the account, even if a different target is supplied.
  perform pg_advisory_xact_lock(hashtextextended('fraktion-user:'||p_user_id::text,0));
  if exists(select 1 from public.profiles where user_id=p_user_id
      and (tenant_id is distinct from p_tenant_id or display_name is distinct from btrim(p_display_name)))
     or exists(select 1 from public.user_status where user_id=p_user_id and tenant_id is distinct from p_tenant_id)
     or exists(select 1 from public.user_roles where user_id=p_user_id)
     or exists(select 1 from public.user_tenant_memberships where user_id=p_user_id
       and (tenant_id<>p_tenant_id or role<>p_role or not is_active)) then
    raise exception 'Bestehende Kontozuordnung darf nicht überschrieben werden' using errcode='42501';
  end if;
  insert into public.user_tenant_memberships(user_id,tenant_id,role,is_active)
    values(p_user_id,p_tenant_id,p_role,true) on conflict(user_id,tenant_id) do nothing;
  get diagnostics created = row_count;
  insert into public.profiles(user_id,tenant_id,display_name)
    values(p_user_id,p_tenant_id,btrim(p_display_name)) on conflict(user_id) do nothing;
  insert into public.user_status(user_id,tenant_id,status_type,notifications_enabled)
    values(p_user_id,p_tenant_id,'online',true) on conflict(user_id) do nothing;
  if created>0 then
    insert into public.audit_log_entries(tenant_id,user_id,action,payload)
      values(p_tenant_id,p_actor_id,'security.fraktion_user_provisioned',
        jsonb_build_object('target_user_id',p_user_id,'role',p_role));
  end if;
end
$$;
alter function public.provision_fraktion_user(uuid,uuid,uuid,text,text) owner to postgres;
revoke all on function public.provision_fraktion_user(uuid,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.provision_fraktion_user(uuid,uuid,uuid,text,text) to service_role;
comment on function public.provision_fraktion_user(uuid,uuid,uuid,text,text) is
  'Service-only atomic initialization of a new faction account, verified platform actor, exact retry without office-role inheritance.';
