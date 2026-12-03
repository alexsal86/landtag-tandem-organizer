create function public.tenant_role_matches_type(_role text, _type public.tenant_type)
returns boolean language sql immutable set search_path = pg_catalog as $$
  select coalesce(case _type
    when 'buero' then _role in ('abgeordneter', 'bueroleitung', 'mitarbeiter', 'praktikant')
    when 'fraktion' then _role in ('fraktionsgeschaeftsfuehrer', 'parlamentarischer_berater', 'fraktionsverwaltung', 'fraktionsmitglied')
  end, false)
$$;

-- Legacy entries must never be silently promoted or inferred from an account role.
do $$
begin
  if exists (
    select 1 from public.user_tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.is_active and not public.tenant_role_matches_type(m.role, t.tenant_type)
  ) then
    raise exception 'Aktive Mitgliedschaften mit unzulässiger Rolle vorhanden. Vor der Migration explizit zuordnen.'
      using errcode = '23514';
  end if;
end
$$;

alter table public.user_roles add constraint user_roles_office_only
  check (role in ('abgeordneter', 'bueroleitung', 'mitarbeiter', 'praktikant'));

create function public.guard_membership_role_scope()
returns trigger language plpgsql set search_path = pg_catalog as $$
declare
  target_type public.tenant_type;
begin
  if tg_op = 'UPDATE' and (new.tenant_id, new.user_id) is distinct from (old.tenant_id, old.user_id) then
    raise exception 'Mandant und Person der Mitgliedschaft sind unveränderlich' using errcode = '23514';
  end if;
  select t.tenant_type into target_type from public.tenants t where t.id = new.tenant_id;
  if not public.tenant_role_matches_type(new.role, target_type) then
    raise exception 'Rolle ist für diesen Mandantentyp nicht gültig' using errcode = '23514';
  end if;
  return new;
end
$$;
revoke all on function public.guard_membership_role_scope() from public, anon, authenticated;
create trigger guard_membership_role_scope
  before insert or update of role, tenant_id, user_id, is_active on public.user_tenant_memberships
  for each row execute function public.guard_membership_role_scope();

-- Internal resolution used by checks which already authenticated the actor or are
-- resolving a target. Legacy office entry points keep their office permission domain.
create function public.active_tenant_role_internal(_user_id uuid, _tenant_id uuid)
returns text language sql stable security definer set search_path = pg_catalog as $$
  select m.role from public.user_tenant_memberships m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = _user_id and m.tenant_id = _tenant_id and m.is_active
    and t.is_active and public.tenant_role_matches_type(m.role, t.tenant_type)
$$;
revoke all on function public.active_tenant_role_internal(uuid, uuid) from public, anon, authenticated;

create function public.get_current_tenant_role(_tenant_id uuid)
returns text language sql stable security definer set search_path = pg_catalog as $$
  select public.active_tenant_role_internal(auth.uid(), _tenant_id)
$$;
revoke all on function public.get_current_tenant_role(uuid) from public, anon;
grant execute on function public.get_current_tenant_role(uuid) to authenticated;

create or replace function public.get_user_tenant_ids(_user_id uuid)
returns uuid[] language sql stable security definer set search_path = pg_catalog as $$
  select array_agg(m.tenant_id) from public.user_tenant_memberships m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = _user_id and m.is_active and t.is_active and t.tenant_type = 'buero'
    and public.tenant_role_matches_type(m.role, t.tenant_type)
$$;

create or replace function public.is_tenant_member(_tenant_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select exists (
    select 1 from public.user_tenant_memberships m join public.tenants t on t.id = m.tenant_id
    where m.user_id = _user_id and m.tenant_id = _tenant_id and m.is_active and t.is_active
      and t.tenant_type = 'buero' and public.tenant_role_matches_type(m.role, t.tenant_type)
  )
$$;

create or replace function public.has_active_tenant_role(_user_id uuid, _tenant_id uuid, _roles text[])
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.is_tenant_member(_tenant_id, _user_id)
    and coalesce(public.active_tenant_role_internal(_user_id, _tenant_id) = any(_roles), false)
$$;

create or replace function public.is_tenant_admin(_user_id uuid, _tenant_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.has_active_tenant_role(_user_id, _tenant_id, array['abgeordneter', 'bueroleitung'])
$$;

create or replace function public.is_tenant_config_admin(_tenant_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.is_tenant_admin(auth.uid(), _tenant_id)
$$;

-- The no-tenant legacy signature cannot select an office from several memberships.
create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.tenant_role_matches_type(_role::text, 'buero')
     and coalesce((select count(*) = 1 and bool_and(m.role = _role::text)
       from public.user_tenant_memberships m join public.tenants t on t.id = m.tenant_id
       where m.user_id = _user_id and m.is_active and t.is_active), false)
$$;

create or replace function public.is_admin_for_audit_logs(_user_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.is_superadmin(_user_id)
$$;

create policy "Faction members can discover their active tenant" on public.tenants
  for select to authenticated
  using (tenant_type = 'fraktion' and public.get_current_tenant_role(id) is not null);

-- Maximum grants from the binding matrix. Action Permissions remain the stored
-- grant, so an absent or empty row denies even a role eligible in this matrix.
create function public.fraktion_action_roles(_action text)
returns public.app_role[] language sql immutable set search_path = pg_catalog as $$
  select case _action
    when 'fraktion.workspace.read' then array['fraktionsgeschaeftsfuehrer', 'parlamentarischer_berater', 'fraktionsverwaltung', 'fraktionsmitglied']::public.app_role[]
    when 'fraktion.members.read' then array['fraktionsgeschaeftsfuehrer', 'fraktionsverwaltung']::public.app_role[]
    when 'fraktion.members.manage' then array['fraktionsgeschaeftsfuehrer']::public.app_role[]
    else '{}'::public.app_role[]
  end
$$;

create or replace function public.permission_action_decision(
  _user_id uuid, _tenant_id uuid, _action_key text, _simulate_role text default null
) returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  target_type public.tenant_type;
  member_role text;
  allowed public.app_role[];
  is_allowed boolean;
  reason text;
  source text := 'membership';
begin
  select t.tenant_type into target_type from public.tenants t where t.id = _tenant_id and t.is_active;
  member_role := coalesce(_simulate_role, public.active_tenant_role_internal(_user_id, _tenant_id));

  if target_type is null or nullif(btrim(_action_key), '') is null then
    is_allowed := false;
    reason := 'Aktiver Mandant und Aktion sind erforderlich.';
  elsif target_type = 'buero' and _action_key like 'fraktion.%'
     or target_type = 'fraktion' and cardinality(public.fraktion_action_roles(_action_key)) = 0 then
    is_allowed := false;
    source := 'default';
    reason := 'Aktion ist für diesen Mandantentyp nicht freigegeben.';
  elsif target_type = 'buero' and _simulate_role is null and public.is_superadmin(_user_id) then
    is_allowed := true;
    source := 'platform';
    reason := 'Plattformverwaltung im Büro.';
  elsif not public.tenant_role_matches_type(member_role, target_type) then
    is_allowed := false;
    reason := 'Keine gültige aktive Mitgliedschaft im Zielmandanten.';
  else
    select p.allowed_roles into allowed from public.action_permissions p
    where p.tenant_id = _tenant_id and p.action_key = _action_key;
    if allowed is null then
      is_allowed := target_type = 'buero';
      source := 'default';
    else
      if target_type = 'fraktion' then
        select array(select r from unnest(allowed) as r where r = any(public.fraktion_action_roles(_action_key))) into allowed;
      end if;
      is_allowed := coalesce(member_role = any(allowed::text[]), false);
      source := 'rule';
    end if;
    reason := case when is_allowed then 'Aktion für diese Rolle erlaubt.' else 'Aktion für diese Rolle gesperrt.' end;
  end if;
  return jsonb_build_object('allowed', is_allowed, 'source', source, 'role', member_role,
    'allowed_roles', to_jsonb(allowed), 'reason', reason);
end
$$;
revoke all on function public.permission_action_decision(uuid, uuid, text, text) from public, anon, authenticated;

create function public.guard_fraktion_action_permissions()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  target_type public.tenant_type;
begin
  if new.action_key like 'fraktion.%' or exists (
    select 1 from unnest(new.allowed_roles) as r where public.tenant_role_matches_type(r::text, 'fraktion')
  ) then
    select t.tenant_type into target_type from public.tenants t where t.id = new.tenant_id;
    if target_type is distinct from 'fraktion'::public.tenant_type
       or cardinality(public.fraktion_action_roles(new.action_key)) = 0
       or array_position(new.allowed_roles, null) is not null
       or not (new.allowed_roles <@ public.fraktion_action_roles(new.action_key)) then
      raise exception 'Aktionsregel liegt außerhalb der Fraktionsmatrix' using errcode = '23514';
    end if;
  end if;
  return new;
end
$$;
revoke all on function public.guard_fraktion_action_permissions() from public, anon, authenticated;
create trigger guard_fraktion_action_permissions
  before insert or update of tenant_id, action_key, allowed_roles on public.action_permissions
  for each row execute function public.guard_fraktion_action_permissions();

create function public.seed_fraktion_action_permissions()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  insert into public.action_permissions (tenant_id, action_key, allowed_roles)
  select new.id, action_key, public.fraktion_action_roles(action_key)
  from unnest(array['fraktion.workspace.read', 'fraktion.members.read', 'fraktion.members.manage']) as action_key
  on conflict (tenant_id, action_key) do nothing;
  return new;
end
$$;
revoke all on function public.seed_fraktion_action_permissions() from public, anon, authenticated;
create trigger seed_fraktion_action_permissions after insert on public.tenants
  for each row when (new.tenant_type = 'fraktion') execute function public.seed_fraktion_action_permissions();

insert into public.action_permissions (tenant_id, action_key, allowed_roles)
select t.id, action_key, public.fraktion_action_roles(action_key)
from public.tenants t
cross join unnest(array['fraktion.workspace.read', 'fraktion.members.read', 'fraktion.members.manage']) as action_key
where t.tenant_type = 'fraktion'
on conflict (tenant_id, action_key) do nothing;

create policy "Faction roster readers see memberships" on public.user_tenant_memberships
  for select to authenticated
  using (public.is_tenant_action_allowed(auth.uid(), tenant_id, 'fraktion.members.read'));

-- Authenticated writes to faction memberships use the locked RPC.
create policy office_membership_direct_insert on public.user_tenant_memberships as restrictive
  for insert to authenticated with check (
    exists (select 1 from public.tenants t where t.id = tenant_id and t.tenant_type = 'buero'));
create policy office_membership_direct_update on public.user_tenant_memberships as restrictive
  for update to authenticated using (
    exists (select 1 from public.tenants t where t.id = tenant_id and t.tenant_type = 'buero'))
  with check (exists (select 1 from public.tenants t where t.id = tenant_id and t.tenant_type = 'buero'));
create policy office_membership_direct_delete on public.user_tenant_memberships as restrictive
  for delete to authenticated using (
    exists (select 1 from public.tenants t where t.id = tenant_id and t.tenant_type = 'buero'));

create function public.set_fraktion_membership(
  _tenant_id uuid, _user_id uuid, _role text, _active boolean default true
) returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  is_platform boolean;
  previous_role text;
begin
  is_platform := actor is not null and public.is_superadmin(actor);
  if actor is null or (not is_platform and not public.is_tenant_action_allowed(actor, _tenant_id, 'fraktion.members.manage')) then
    raise exception 'Keine Berechtigung für Fraktionsmitgliedschaften' using errcode = '42501';
  end if;
  perform 1 from public.tenants t
  where t.id = _tenant_id and t.tenant_type = 'fraktion' and t.is_active for update;
  if not found then
    raise exception 'Keine Berechtigung für Fraktionsmitgliedschaften' using errcode = '42501';
  end if;
  if _user_id is null or _active is null or not public.tenant_role_matches_type(_role, 'fraktion') then
    raise exception 'Ungültige Fraktionsmitgliedschaft' using errcode = '22023';
  end if;
  select m.role into previous_role from public.user_tenant_memberships m
    where m.tenant_id = _tenant_id and m.user_id = _user_id for update;
  if not is_platform and (
    not public.is_tenant_action_allowed(actor, _tenant_id, 'fraktion.members.manage')
    or previous_role is null or previous_role = 'fraktionsgeschaeftsfuehrer'
    or _role = 'fraktionsgeschaeftsfuehrer' or actor = _user_id
  ) then
    raise exception 'Keine Berechtigung für diese Fraktionsmitgliedschaft' using errcode = '42501';
  end if;
  insert into public.user_tenant_memberships (tenant_id, user_id, role, is_active)
  values (_tenant_id, _user_id, _role, _active)
  on conflict (user_id, tenant_id) do update set role = excluded.role, is_active = excluded.is_active;
  insert into public.audit_log_entries (tenant_id, user_id, action, payload)
  values (_tenant_id, actor, 'security.fraktion_membership_changed',
    jsonb_build_object('target_user_id', _user_id, 'previous_role', previous_role,
      'role', _role, 'active', _active));
end
$$;
revoke all on function public.set_fraktion_membership(uuid, uuid, text, boolean) from public, anon;
grant execute on function public.set_fraktion_membership(uuid, uuid, text, boolean) to authenticated;
