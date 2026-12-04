-- Rollenabhängiger parlamentarischer Arbeitsplatz der Fraktion.
--
-- Arbeitskreise sind eigene Fraktionsstrukturen, keine Büromodule und keine
-- zusätzlichen Mandanten. Der Zugriff läuft ausschließlich über geprüfte RPCs;
-- direkte Tabellenrechte werden nicht vergeben. Jede schreibende Aktion ist
-- ausdrücklich im Aktionskatalog registriert und wird serverseitig gegen die
-- aktive Fraktionsmitgliedschaft, den Request-Kontext und die gespeicherte
-- action_permissions-Regel geprüft.

create or replace function public.fraktion_action_roles(_action text)
returns public.app_role[] language sql immutable set search_path = pg_catalog as $$
  select case
    when _action in (
      'fraktion.workspace.read','fraktion.decisions.read','fraktion.decisions.vote',
      'fraktion.exchange.read','fraktion.arbeitskreise.read',
      'fraktion.tasks.read','fraktion.law.read','fraktion.knowledge.read'
    ) then
      array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsverwaltung','fraktionsmitglied']::public.app_role[]
    when _action = 'fraktion.members.read' then
      array['fraktionsgeschaeftsfuehrer','fraktionsverwaltung']::public.app_role[]
    when _action in ('fraktion.members.manage','fraktion.decisions.finalize') then
      array['fraktionsgeschaeftsfuehrer']::public.app_role[]
    when _action in ('fraktion.law-note.write','fraktion.decisions.approve') then
      array['parlamentarischer_berater']::public.app_role[]
    when _action in (
      'fraktion.arbeitskreise.manage','fraktion.arbeitskreise.members',
      'fraktion.arbeitskreise.topics'
    ) then
      array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater']::public.app_role[]
    when _action in ('fraktion.exchange.publish','fraktion.exchange.revoke') then
      array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater']::public.app_role[]
    when _action = 'fraktion.decisions.manage' then
      array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater']::public.app_role[]
    when _action = 'fraktion.decisions.cosign' then
      array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsmitglied']::public.app_role[]
    else '{}'::public.app_role[]
  end
$$;

insert into public.action_permissions (tenant_id, action_key, allowed_roles)
select t.id, action_key, public.fraktion_action_roles(action_key)
from public.tenants t
cross join unnest(array[
  'fraktion.arbeitskreise.read','fraktion.arbeitskreise.manage',
  'fraktion.arbeitskreise.members','fraktion.arbeitskreise.topics',
  'fraktion.tasks.read','fraktion.law.read','fraktion.knowledge.read'
]) as action_key
where t.tenant_type = 'fraktion'
on conflict (tenant_id, action_key) do nothing;

create or replace function private.seed_fraktion_workspace_actions()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  insert into public.action_permissions (tenant_id, action_key, allowed_roles)
  select new.id, action_key, public.fraktion_action_roles(action_key)
  from unnest(array[
    'fraktion.arbeitskreise.read','fraktion.arbeitskreise.manage',
    'fraktion.arbeitskreise.members','fraktion.arbeitskreise.topics',
    'fraktion.tasks.read','fraktion.law.read','fraktion.knowledge.read'
  ]) as action_key
  on conflict (tenant_id, action_key) do nothing;
  return new;
end
$$;
revoke all on function private.seed_fraktion_workspace_actions()
  from public, anon, authenticated, service_role;
create trigger seed_fraktion_workspace_actions after insert on public.tenants
  for each row when (new.tenant_type = 'fraktion')
  execute function private.seed_fraktion_workspace_actions();

-- ---------------------------------------------------------------------------
-- 1. Arbeitskreise, Themen, Mitgliedschaften und Sprecher
-- ---------------------------------------------------------------------------

create table public.fraktion_arbeitskreise (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  beschreibung text,
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fraktion_arbeitskreis_name_check
    check (length(btrim(name)) between 1 and 120),
  constraint fraktion_arbeitskreis_tenant_id_key unique (tenant_id, id)
);
create unique index fraktion_arbeitskreis_name_key
  on public.fraktion_arbeitskreise (tenant_id, lower(name));

create table public.fraktion_arbeitskreis_themen (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  arbeitskreis_id uuid not null,
  bezeichnung text not null,
  beschreibung text,
  sort_order integer not null default 0,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fraktion_arbeitskreis_thema_bezeichnung_check
    check (length(btrim(bezeichnung)) between 1 and 160),
  constraint fraktion_arbeitskreis_thema_tenant_id_key unique (tenant_id, id),
  constraint fraktion_arbeitskreis_thema_scope_key
    unique (tenant_id, arbeitskreis_id, id),
  constraint fraktion_arbeitskreis_thema_circle_fkey
    foreign key (tenant_id, arbeitskreis_id)
    references public.fraktion_arbeitskreise (tenant_id, id) on delete cascade
);
create unique index fraktion_arbeitskreis_thema_name_key
  on public.fraktion_arbeitskreis_themen (tenant_id, arbeitskreis_id, lower(bezeichnung));

create table public.fraktion_arbeitskreis_mitglieder (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  arbeitskreis_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  rolle text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint fraktion_arbeitskreis_mitglied_rolle_check
    check (rolle in ('vorsitz','mitglied','parlamentarischer_berater')),
  constraint fraktion_arbeitskreis_mitglied_circle_fkey
    foreign key (tenant_id, arbeitskreis_id)
    references public.fraktion_arbeitskreise (tenant_id, id) on delete cascade,
  constraint fraktion_arbeitskreis_mitglied_key
    unique (tenant_id, arbeitskreis_id, user_id, rolle)
);
create unique index fraktion_arbeitskreis_one_chair
  on public.fraktion_arbeitskreis_mitglieder (tenant_id, arbeitskreis_id)
  where rolle = 'vorsitz';

create table public.fraktion_arbeitskreis_sprecher (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  arbeitskreis_id uuid not null,
  thema_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint fraktion_arbeitskreis_sprecher_topic_fkey
    foreign key (tenant_id, arbeitskreis_id, thema_id)
    references public.fraktion_arbeitskreis_themen (tenant_id, arbeitskreis_id, id)
    on delete cascade,
  constraint fraktion_arbeitskreis_sprecher_topic_key unique (tenant_id, thema_id)
);

create table public.fraktion_arbeitskreis_audit (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  arbeitskreis_id uuid,
  actor_id uuid not null references auth.users(id),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint fraktion_arbeitskreis_audit_action_check
    check (length(btrim(action)) between 1 and 120)
);

create index fraktion_arbeitskreis_circle_tenant_idx
  on public.fraktion_arbeitskreise (tenant_id, name);
create index fraktion_arbeitskreis_member_user_idx
  on public.fraktion_arbeitskreis_mitglieder (tenant_id, user_id);
create index fraktion_arbeitskreis_audit_circle_idx
  on public.fraktion_arbeitskreis_audit (tenant_id, arbeitskreis_id, created_at desc);

alter table public.fraktion_arbeitskreise enable row level security;
alter table public.fraktion_arbeitskreis_themen enable row level security;
alter table public.fraktion_arbeitskreis_mitglieder enable row level security;
alter table public.fraktion_arbeitskreis_sprecher enable row level security;
alter table public.fraktion_arbeitskreis_audit enable row level security;
revoke all on public.fraktion_arbeitskreise from public, anon, authenticated, service_role;
revoke all on public.fraktion_arbeitskreis_themen from public, anon, authenticated, service_role;
revoke all on public.fraktion_arbeitskreis_mitglieder from public, anon, authenticated, service_role;
revoke all on public.fraktion_arbeitskreis_sprecher from public, anon, authenticated, service_role;
revoke all on public.fraktion_arbeitskreis_audit from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Serverseitige Aktions- und Kontextprüfung
-- ---------------------------------------------------------------------------

create or replace function private.fraktion_workspace_allowed(
  p_tenant uuid, p_user uuid, p_action text
)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select p_user is not null
    and auth.uid() is not null
    and exists (
      select 1
      from public.user_tenant_memberships m
      join public.tenants t on t.id = m.tenant_id
      join public.action_permissions ap
        on ap.tenant_id = m.tenant_id and ap.action_key = p_action
      where m.user_id = p_user
        and m.tenant_id = p_tenant
        and m.is_active
        and t.is_active
        and t.tenant_type = 'fraktion'
        and public.tenant_role_matches_type(m.role, t.tenant_type)
        and m.role::text = any(ap.allowed_roles::text[])
        and m.role::text = any(public.fraktion_action_roles(p_action)::text[])
    )
    and (
      coalesce(auth.role(), '') = 'service_role'
      or nullif(current_setting('request.method', true), '') is null
      or coalesce(
        lower(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-tenant-id'),
        ''
      ) = p_tenant::text
    )
$$;
revoke all on function private.fraktion_workspace_allowed(uuid, uuid, text)
  from public, anon, authenticated, service_role;

create or replace function private.fraktion_workspace_audit(
  p_tenant uuid, p_circle uuid, p_action text, p_details jsonb default '{}'::jsonb
)
returns void language sql security definer set search_path = pg_catalog as $$
  insert into public.fraktion_arbeitskreis_audit
    (tenant_id, arbeitskreis_id, actor_id, action, details)
  values (p_tenant, p_circle, auth.uid(), p_action, coalesce(p_details, '{}'::jsonb))
$$;
revoke all on function private.fraktion_workspace_audit(uuid, uuid, text, jsonb)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Leseprojektion
-- ---------------------------------------------------------------------------

create or replace function public.fraktion_arbeitskreis_overview(_tenant_id uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare result jsonb;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.read'
  ) then
    raise exception 'Für den Fraktionsarbeitsplatz fehlt die Freigabe.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'arbeitskreise', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', k.id,
        'name', k.name,
        'beschreibung', k.beschreibung,
        'is_active', k.is_active,
        'themen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', th.id,
            'bezeichnung', th.bezeichnung,
            'beschreibung', th.beschreibung,
            'sort_order', th.sort_order
          ) order by th.sort_order, th.bezeichnung)
          from public.fraktion_arbeitskreis_themen th
          where th.tenant_id = k.tenant_id and th.arbeitskreis_id = k.id
        ), '[]'::jsonb),
        'mitglieder', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', mi.id,
            'user_id', mi.user_id,
            'rolle', mi.rolle
          ) order by mi.rolle, mi.user_id)
          from public.fraktion_arbeitskreis_mitglieder mi
          where mi.tenant_id = k.tenant_id and mi.arbeitskreis_id = k.id
        ), '[]'::jsonb),
        'sprecher', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', sp.id,
            'thema_id', sp.thema_id,
            'user_id', sp.user_id
          ) order by sp.thema_id)
          from public.fraktion_arbeitskreis_sprecher sp
          where sp.tenant_id = k.tenant_id and sp.arbeitskreis_id = k.id
        ), '[]'::jsonb)
      ) order by k.is_active desc, k.name)
      from public.fraktion_arbeitskreise k
      where k.tenant_id = _tenant_id
    ), '[]'::jsonb),
    'kandidaten', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', m.user_id,
        'rolle', m.role
      ) order by m.role, m.user_id)
      from (
        select distinct m.user_id, m.role
        from public.user_tenant_memberships m
        join public.tenants t on t.id = m.tenant_id
        where m.tenant_id = _tenant_id and m.is_active and t.is_active
          and t.tenant_type = 'fraktion'
          and public.tenant_role_matches_type(m.role, t.tenant_type)
      ) m
    ), '[]'::jsonb)
  ) into result;

  return result;
end
$$;
revoke all on function public.fraktion_arbeitskreis_overview(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_overview(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Schreibende RPCs
-- ---------------------------------------------------------------------------

create or replace function public.fraktion_arbeitskreis_save(
  _tenant_id uuid,
  _name text,
  _beschreibung text default null,
  _id uuid default null,
  _is_active boolean default true
)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare saved_id uuid;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.manage'
  ) then
    raise exception 'Für Arbeitskreise fehlt die Verwaltungsfreigabe.' using errcode = '42501';
  end if;
  if _name is null or length(btrim(_name)) not between 1 and 120 then
    raise exception 'Der Name des Arbeitskreises muss 1 bis 120 Zeichen lang sein.'
      using errcode = '22023';
  end if;

  if _id is null then
    insert into public.fraktion_arbeitskreise
      (tenant_id, name, beschreibung, is_active, created_by)
    values
      (_tenant_id, btrim(_name), nullif(btrim(coalesce(_beschreibung, '')), ''), _is_active, auth.uid())
    returning id into saved_id;
  else
    update public.fraktion_arbeitskreise
    set name = btrim(_name),
        beschreibung = nullif(btrim(coalesce(_beschreibung, '')), ''),
        is_active = _is_active,
        updated_at = now()
    where id = _id and tenant_id = _tenant_id
    returning id into saved_id;
    if saved_id is null then
      raise exception 'Der Arbeitskreis wurde nicht gefunden.' using errcode = 'P0002';
    end if;
  end if;

  perform private.fraktion_workspace_audit(
    _tenant_id, saved_id, 'arbeitskreis.saved',
    jsonb_build_object('name', btrim(_name), 'is_active', _is_active)
  );
  return saved_id;
end
$$;
revoke all on function public.fraktion_arbeitskreis_save(uuid, text, text, uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_save(uuid, text, text, uuid, boolean)
  to authenticated;

create or replace function public.fraktion_arbeitskreis_delete(
  _tenant_id uuid, _id uuid
)
returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.manage'
  ) then
    raise exception 'Für Arbeitskreise fehlt die Verwaltungsfreigabe.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.fraktion_arbeitskreise
    where tenant_id = _tenant_id and id = _id
  ) then
    raise exception 'Der Arbeitskreis wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  perform private.fraktion_workspace_audit(
    _tenant_id, _id, 'arbeitskreis.deleted', '{}'::jsonb
  );
  delete from public.fraktion_arbeitskreise
  where tenant_id = _tenant_id and id = _id;
end
$$;
revoke all on function public.fraktion_arbeitskreis_delete(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_delete(uuid, uuid) to authenticated;

create or replace function public.fraktion_arbeitskreis_thema_save(
  _tenant_id uuid,
  _arbeitskreis_id uuid,
  _bezeichnung text,
  _beschreibung text default null,
  _id uuid default null,
  _sort_order integer default 0
)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare saved_id uuid;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.topics'
  ) then
    raise exception 'Für Themenzuordnungen fehlt die Freigabe.' using errcode = '42501';
  end if;
  if _bezeichnung is null or length(btrim(_bezeichnung)) not between 1 and 160 then
    raise exception 'Die Themenbezeichnung muss 1 bis 160 Zeichen lang sein.'
      using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.fraktion_arbeitskreise
    where tenant_id = _tenant_id and id = _arbeitskreis_id
  ) then
    raise exception 'Der Arbeitskreis wurde nicht gefunden.' using errcode = 'P0002';
  end if;

  if _id is null then
    insert into public.fraktion_arbeitskreis_themen
      (tenant_id, arbeitskreis_id, bezeichnung, beschreibung, sort_order, created_by)
    values
      (_tenant_id, _arbeitskreis_id, btrim(_bezeichnung),
       nullif(btrim(coalesce(_beschreibung, '')), ''), _sort_order, auth.uid())
    returning id into saved_id;
  else
    update public.fraktion_arbeitskreis_themen
    set bezeichnung = btrim(_bezeichnung),
        beschreibung = nullif(btrim(coalesce(_beschreibung, '')), ''),
        sort_order = _sort_order,
        updated_at = now()
    where id = _id and tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id
    returning id into saved_id;
    if saved_id is null then
      raise exception 'Das Thema wurde nicht gefunden.' using errcode = 'P0002';
    end if;
  end if;

  perform private.fraktion_workspace_audit(
    _tenant_id, _arbeitskreis_id, 'arbeitskreis.thema_saved',
    jsonb_build_object('thema_id', saved_id, 'bezeichnung', btrim(_bezeichnung))
  );
  return saved_id;
end
$$;
revoke all on function public.fraktion_arbeitskreis_thema_save(uuid, uuid, text, text, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_thema_save(uuid, uuid, text, text, uuid, integer)
  to authenticated;

create or replace function public.fraktion_arbeitskreis_thema_delete(
  _tenant_id uuid, _arbeitskreis_id uuid, _id uuid
)
returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.topics'
  ) then
    raise exception 'Für Themenzuordnungen fehlt die Freigabe.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.fraktion_arbeitskreis_themen
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _id
  ) then
    raise exception 'Das Thema wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  perform private.fraktion_workspace_audit(
    _tenant_id, _arbeitskreis_id, 'arbeitskreis.thema_deleted',
    jsonb_build_object('thema_id', _id)
  );
  delete from public.fraktion_arbeitskreis_themen
  where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _id;
end
$$;
revoke all on function public.fraktion_arbeitskreis_thema_delete(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_thema_delete(uuid, uuid, uuid)
  to authenticated;

create or replace function public.fraktion_arbeitskreis_mitglied_set(
  _tenant_id uuid,
  _arbeitskreis_id uuid,
  _user_id uuid,
  _rolle text,
  _active boolean default true
)
returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.members'
  ) then
    raise exception 'Für Arbeitskreismitgliedschaften fehlt die Freigabe.' using errcode = '42501';
  end if;
  if _rolle not in ('vorsitz','mitglied','parlamentarischer_berater') then
    raise exception 'Unbekannte Arbeitskreisrolle.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.fraktion_arbeitskreise
    where tenant_id = _tenant_id and id = _arbeitskreis_id
  ) then
    raise exception 'Der Arbeitskreis wurde nicht gefunden.' using errcode = 'P0002';
  end if;

  if not _active then
    delete from public.fraktion_arbeitskreis_mitglieder
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id
      and user_id = _user_id and rolle = _rolle;
    perform private.fraktion_workspace_audit(
      _tenant_id, _arbeitskreis_id, 'arbeitskreis.mitglied_removed',
      jsonb_build_object('user_id', _user_id, 'rolle', _rolle)
    );
    return;
  end if;

  if not exists (
    select 1
    from public.user_tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = _user_id and m.tenant_id = _tenant_id
      and m.is_active and t.is_active and t.tenant_type = 'fraktion'
      and public.tenant_role_matches_type(m.role, t.tenant_type)
  ) then
    raise exception 'Nur aktive Fraktionsmitglieder können zugeordnet werden.'
      using errcode = '42501';
  end if;

  insert into public.fraktion_arbeitskreis_mitglieder
    (tenant_id, arbeitskreis_id, user_id, rolle, created_by)
  values
    (_tenant_id, _arbeitskreis_id, _user_id, _rolle, auth.uid())
  on conflict (tenant_id, arbeitskreis_id, user_id, rolle) do nothing;
  perform private.fraktion_workspace_audit(
    _tenant_id, _arbeitskreis_id, 'arbeitskreis.mitglied_set',
    jsonb_build_object('user_id', _user_id, 'rolle', _rolle)
  );
end
$$;
revoke all on function public.fraktion_arbeitskreis_mitglied_set(uuid, uuid, uuid, text, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_mitglied_set(uuid, uuid, uuid, text, boolean)
  to authenticated;

create or replace function public.fraktion_arbeitskreis_sprecher_set(
  _tenant_id uuid,
  _arbeitskreis_id uuid,
  _thema_id uuid,
  _user_id uuid default null
)
returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.topics'
  ) then
    raise exception 'Für fachpolitische Sprecher fehlt die Freigabe.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.fraktion_arbeitskreis_themen
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _thema_id
  ) then
    raise exception 'Das Thema wurde nicht gefunden.' using errcode = 'P0002';
  end if;

  if _user_id is null then
    delete from public.fraktion_arbeitskreis_sprecher
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id
      and thema_id = _thema_id;
    perform private.fraktion_workspace_audit(
      _tenant_id, _arbeitskreis_id, 'arbeitskreis.sprecher_removed',
      jsonb_build_object('thema_id', _thema_id)
    );
    return;
  end if;

  if not exists (
    select 1
    from public.user_tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = _user_id and m.tenant_id = _tenant_id
      and m.is_active and t.is_active and t.tenant_type = 'fraktion'
      and public.tenant_role_matches_type(m.role, t.tenant_type)
  ) then
    raise exception 'Nur aktive Fraktionsmitglieder können Sprecher werden.'
      using errcode = '42501';
  end if;

  insert into public.fraktion_arbeitskreis_sprecher
    (tenant_id, arbeitskreis_id, thema_id, user_id, created_by)
  values
    (_tenant_id, _arbeitskreis_id, _thema_id, _user_id, auth.uid())
  on conflict (tenant_id, thema_id) do update
    set user_id = excluded.user_id, created_by = excluded.created_by, created_at = now();
  perform private.fraktion_workspace_audit(
    _tenant_id, _arbeitskreis_id, 'arbeitskreis.sprecher_set',
    jsonb_build_object('thema_id', _thema_id, 'user_id', _user_id)
  );
end
$$;
revoke all on function public.fraktion_arbeitskreis_sprecher_set(uuid, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_sprecher_set(uuid, uuid, uuid, uuid)
  to authenticated;
