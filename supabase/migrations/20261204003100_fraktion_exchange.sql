-- Kontrollierter Austausch zwischen Fraktion und Büros.
--
-- Die vorhandene Fraktion-Büro-Verknüpfung bleibt ausschließlich eine
-- organisatorische Sichtbarkeitsbeziehung. Der fachliche Austausch verlangt
-- zusätzlich eine aktive, beidseitig bestätigte Mandantenbeziehung
-- (`tenant_collaborations`), eine ausdrückliche Empfängerfreigabe und die
-- jeweilige lokale Austauschaktion. Beziehungen erzeugen daher keine
-- automatischen Fachrechte.
--
-- Veröffentlichte Pakete sind unveränderlich. Korrekturen entstehen als neue
-- Fassung mit `supersedes_id`; der Widerruf sperrt nur die weitere Nutzung und
-- lässt bereits wahrgenommene Inhalte unangetastet. Der Versand läuft über die
-- vorhandene notifications/notification_deliveries-Outbox.

-- ---------------------------------------------------------------------------
-- 1. Aktionen
-- ---------------------------------------------------------------------------

create or replace function public.fraktion_action_roles(_action text)
returns public.app_role[] language sql immutable set search_path = pg_catalog as $$
  select case
    when _action in (
      'fraktion.workspace.read','fraktion.decisions.read','fraktion.decisions.vote',
      'fraktion.exchange.read'
    ) then
      array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsverwaltung','fraktionsmitglied']::public.app_role[]
    when _action = 'fraktion.members.read' then
      array['fraktionsgeschaeftsfuehrer','fraktionsverwaltung']::public.app_role[]
    when _action in ('fraktion.members.manage','fraktion.decisions.finalize') then
      array['fraktionsgeschaeftsfuehrer']::public.app_role[]
    when _action in ('fraktion.law-note.write','fraktion.decisions.approve') then
      array['parlamentarischer_berater']::public.app_role[]
    when _action in ('fraktion.exchange.publish','fraktion.exchange.revoke') then
      array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater']::public.app_role[]
    when _action = 'fraktion.decisions.manage' then
      array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater']::public.app_role[]
    when _action = 'fraktion.decisions.cosign' then
      array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsmitglied']::public.app_role[]
    else '{}'::public.app_role[]
  end
$$;

create or replace function private.office_actions()
returns text[] language sql immutable set search_path = pg_catalog as $$
  select array[
    'knowledge.write','knowledge.manage','knowledge.verify','letter.send','letter.delete',
    'decision.archive','case.close','workflow.execute_manual','contact.delete','tenant.invite_user',
    'tasks.create','office.exchange.read','office.exchange.respond','office.exchange.revoke'
  ]
$$;
revoke all on function private.office_actions() from public, anon, authenticated, service_role;

insert into public.action_permissions (tenant_id, action_key, allowed_roles)
select t.id, action_key, allowed
from public.tenants t
cross join (values
  ('office.exchange.read', array['abgeordneter','bueroleitung','mitarbeiter','praktikant']::public.app_role[]),
  ('office.exchange.respond', array['abgeordneter','bueroleitung','mitarbeiter']::public.app_role[]),
  ('office.exchange.revoke', array['abgeordneter','bueroleitung']::public.app_role[])
) as action(action_key, allowed)
where t.tenant_type = 'buero'
on conflict (tenant_id, action_key) do nothing;

insert into public.action_permissions (tenant_id, action_key, allowed_roles)
select t.id, action_key, public.fraktion_action_roles(action_key)
from public.tenants t
cross join unnest(array[
  'fraktion.exchange.read','fraktion.exchange.publish','fraktion.exchange.revoke'
]) as action_key
where t.tenant_type = 'fraktion'
on conflict (tenant_id, action_key) do nothing;

create or replace function private.seed_office_exchange_actions()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  insert into public.action_permissions (tenant_id, action_key, allowed_roles)
  values
    (new.id, 'office.exchange.read', array['abgeordneter','bueroleitung','mitarbeiter','praktikant']::public.app_role[]),
    (new.id, 'office.exchange.respond', array['abgeordneter','bueroleitung','mitarbeiter']::public.app_role[]),
    (new.id, 'office.exchange.revoke', array['abgeordneter','bueroleitung']::public.app_role[])
  on conflict (tenant_id, action_key) do nothing;
  return new;
end
$$;
revoke all on function private.seed_office_exchange_actions() from public, anon, authenticated, service_role;
create trigger seed_office_exchange_actions after insert on public.tenants
  for each row when (new.tenant_type = 'buero') execute function private.seed_office_exchange_actions();

create or replace function private.seed_fraktion_exchange_actions()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  insert into public.action_permissions (tenant_id, action_key, allowed_roles)
  select new.id, action_key, public.fraktion_action_roles(action_key)
  from unnest(array['fraktion.exchange.read','fraktion.exchange.publish','fraktion.exchange.revoke']) as action_key
  on conflict (tenant_id, action_key) do nothing;
  return new;
end
$$;
revoke all on function private.seed_fraktion_exchange_actions() from public, anon, authenticated, service_role;
create trigger seed_fraktion_exchange_actions after insert on public.tenants
  for each row when (new.tenant_type = 'fraktion') execute function private.seed_fraktion_exchange_actions();

-- Die eine allgemeine Fraktionsfreigabe bleibt geschlossen. Austauschaktionen
-- werden unten ausdrücklich geprüft und sind davon nicht betroffen.
create or replace function private.exchange_action_allowed(
  p_tenant uuid, p_user uuid, p_action text
) returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select p_user is not null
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
        and public.tenant_role_matches_type(m.role, t.tenant_type)
        and m.role::text = any(ap.allowed_roles::text[])
        and (p_action not like 'fraktion.%'
          or m.role::text = any(public.fraktion_action_roles(p_action)::text[]))
    )
$$;
revoke all on function private.exchange_action_allowed(uuid, uuid, text)
  from public, anon, authenticated, service_role;

create or replace function private.exchange_member(p_tenant uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select p_user is not null and exists (
    select 1 from public.user_tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = p_user and m.tenant_id = p_tenant
      and m.is_active and t.is_active
  )
$$;
revoke all on function private.exchange_member(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.exchange_member(uuid, uuid)
  to authenticated, service_role;

-- Ein ausdrücklicher Request-Kontext verhindert, dass ein angemeldetes Konto
-- versehentlich im falschen Mandanten liest oder veröffentlicht. Ein reiner
-- Serveraufruf ohne Request-Kopfzeilen bleibt zulässig.
create or replace function private.exchange_request_matches(p_tenant uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select case
    when auth.role() = 'service_role'
      or nullif(current_setting('request.method', true), '') is null then true
    else coalesce(
      lower(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-tenant-id')
        = p_tenant::text,
      false)
  end
$$;
revoke all on function private.exchange_request_matches(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.exchange_request_matches(uuid)
  to authenticated, service_role;

-- Beide Seiten müssen die vorhandene Mandantenbeziehung ausdrücklich bestätigt
-- haben. Eine bloße Fraktion-Büro-Verknüpfung genügt nicht.
create or replace function private.exchange_collaboration(p_source uuid, p_recipient uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select exists (
    select 1 from public.tenant_collaborations c
    where c.is_active
      and ((c.tenant_a_id = p_source and c.tenant_b_id = p_recipient)
        or (c.tenant_b_id = p_source and c.tenant_a_id = p_recipient))
      and c.approved_by_a is not null and c.approved_by_b is not null
      and exists (
        select 1 from public.user_tenant_memberships m
        where m.user_id = c.approved_by_a and m.tenant_id = c.tenant_a_id and m.is_active
      )
      and exists (
        select 1 from public.user_tenant_memberships m
        where m.user_id = c.approved_by_b and m.tenant_id = c.tenant_b_id and m.is_active
      )
  )
$$;
revoke all on function private.exchange_collaboration(uuid, uuid)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Pakete, Fassungen und Zustellnachweis
-- ---------------------------------------------------------------------------

create table public.fraktion_exchange_packages (
  id uuid primary key,
  root_package_id uuid not null references public.fraktion_exchange_packages(id),
  version integer not null check (version between 1 and 1000),
  supersedes_id uuid unique references public.fraktion_exchange_packages(id),
  source_tenant_id uuid not null references public.tenants(id),
  recipient_tenant_id uuid not null references public.tenants(id),
  package_type text not null check (package_type in ('mitteilung','beschlusszusammenfassung','rueckmeldung')),
  title text not null,
  body text not null,
  decision_outcome text,
  decision_date date,
  response_deadline timestamptz,
  reply_to_package_id uuid references public.fraktion_exchange_packages(id),
  metadata jsonb not null default '{}'::jsonb,
  status text not null default 'published' check (status in ('published','revoked')),
  content_hash text not null,
  idempotency_key text not null check (length(btrim(idempotency_key)) between 8 and 120),
  published_by uuid not null references auth.users(id),
  published_at timestamptz not null default now(),
  revoked_by uuid references auth.users(id),
  revoked_at timestamptz,
  revocation_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fraktion_exchange_source_recipient_check check (source_tenant_id <> recipient_tenant_id),
  constraint fraktion_exchange_revocation_check check (
    (status = 'published' and revoked_at is null and revoked_by is null and revocation_reason is null)
    or (status = 'revoked' and revoked_at is not null and revoked_by is not null
      and revocation_reason is not null and length(btrim(revocation_reason)) > 0)
  ),
  constraint fraktion_exchange_title_check check (
    length(btrim(title)) between 1 and 200
    and title !~ '[[:cntrl:]&&[^\n\t]]'
  ),
  constraint fraktion_exchange_body_check check (
    length(btrim(body)) between 1 and 20000
    and body !~ '[[:cntrl:]&&[^\n\t]]'
  ),
  constraint fraktion_exchange_decision_outcome_check check (
    decision_outcome is null
    or (length(btrim(decision_outcome)) between 1 and 500
      and decision_outcome !~ '[[:cntrl:]&&[^\n\t]]')
  ),
  constraint fraktion_exchange_metadata_check check (
    jsonb_typeof(metadata) = 'object'
    and length(metadata::text) <= 8192
    and metadata - array[
      'decision_id','decision_title','decision_result','decision_date',
      'deadline','category','reply_to_package_id'
    ] = '{}'::jsonb
  ),
  constraint fraktion_exchange_idempotency_key_key unique (source_tenant_id, idempotency_key),
  constraint fraktion_exchange_root_version_key unique (root_package_id, version)
);

create index fraktion_exchange_packages_source_idx
  on public.fraktion_exchange_packages (source_tenant_id, published_at desc);
create index fraktion_exchange_packages_recipient_idx
  on public.fraktion_exchange_packages (recipient_tenant_id, published_at desc);

create table public.fraktion_exchange_deliveries (
  package_id uuid not null references public.fraktion_exchange_packages(id) on delete restrict,
  recipient_user_id uuid not null references auth.users(id),
  notification_id uuid references public.notifications(id),
  status text not null check (status in ('delivered','skipped')),
  created_at timestamptz not null default now(),
  primary key (package_id, recipient_user_id)
);

create table public.fraktion_exchange_audit (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  actor_id uuid not null,
  action text not null check (action in ('publish','revoke','denied_publish','denied_revoke')),
  package_id uuid,
  source_tenant_id uuid not null,
  recipient_tenant_id uuid not null,
  outcome text not null check (outcome in ('allowed','denied')),
  reason text not null check (length(btrim(reason)) between 1 and 500)
);

create index fraktion_exchange_audit_package_idx
  on public.fraktion_exchange_audit (package_id, occurred_at desc);

create or replace function private.log_exchange_audit(
  p_actor uuid, p_action text, p_package uuid,
  p_source uuid, p_recipient uuid, p_outcome text, p_reason text
) returns void language sql security definer set search_path = pg_catalog as $$
  insert into public.fraktion_exchange_audit
    (actor_id, action, package_id, source_tenant_id, recipient_tenant_id, outcome, reason)
  values (p_actor, p_action, p_package, p_source, p_recipient, p_outcome, left(p_reason, 500))
$$;
revoke all on function private.log_exchange_audit(uuid, text, uuid, uuid, uuid, text, text)
  from public, anon, authenticated, service_role;

create or replace function private.guard_exchange_package_insert()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  source_type public.tenant_type;
  recipient_type public.tenant_type;
  prior public.fraktion_exchange_packages;
  reply public.fraktion_exchange_packages;
begin
  select tenant_type into source_type from public.tenants where id = new.source_tenant_id and is_active;
  select tenant_type into recipient_type from public.tenants where id = new.recipient_tenant_id and is_active;
  if source_type is null or recipient_type is null
     or source_type = recipient_type then
    raise exception 'Austausch benötigt ein aktives Büro und eine aktive Fraktion' using errcode = '23514';
  end if;
  if new.published_by is distinct from auth.uid()
     or not private.exchange_action_allowed(
       new.source_tenant_id, new.published_by,
       case when source_type = 'fraktion' then 'fraktion.exchange.publish' else 'office.exchange.respond' end
     ) then
    raise exception 'Keine Freigabeberechtigung für dieses Austauschpaket' using errcode = '42501';
  end if;
  if not private.exchange_collaboration(new.source_tenant_id, new.recipient_tenant_id) then
    raise exception 'Die Mandantenbeziehung ist nicht aktiv und beidseitig bestätigt' using errcode = '42501';
  end if;
  if not (
    (source_type = 'fraktion' and recipient_type = 'buero'
      and new.package_type in ('mitteilung','beschlusszusammenfassung'))
    or (source_type = 'buero' and recipient_type = 'fraktion'
      and new.package_type = 'rueckmeldung')
  ) then
    raise exception 'Pakettyp passt nicht zur Austauschrichtung' using errcode = '23514';
  end if;
  if exists (
    select 1 from jsonb_each(new.metadata) as item(key, value)
    where jsonb_typeof(value) not in ('string','number','boolean','null')
      or length(value::text) > 1000
  ) then
    raise exception 'Metadaten dürfen nur kurze, einfache Fachwerte enthalten' using errcode = '23514';
  end if;
  if new.reply_to_package_id is not null then
    select * into reply from public.fraktion_exchange_packages where id = new.reply_to_package_id;
    if reply.id is null or reply.status <> 'published'
       or reply.source_tenant_id <> new.recipient_tenant_id
       or reply.recipient_tenant_id <> new.source_tenant_id then
      raise exception 'Die Rückmeldung bezieht sich nicht auf ein lesbares Fraktionspaket' using errcode = '42501';
    end if;
  end if;
  if new.supersedes_id is not null then
    select * into prior from public.fraktion_exchange_packages where id = new.supersedes_id;
    if prior.id is null or prior.status <> 'published'
       or prior.source_tenant_id <> new.source_tenant_id
       or prior.recipient_tenant_id <> new.recipient_tenant_id
       or prior.package_type <> new.package_type
       or prior.root_package_id <> new.root_package_id
       or new.version <> prior.version + 1 then
      raise exception 'Korrektur muss eine veröffentlichte Vorgängerfassung fortschreiben' using errcode = '40001';
    end if;
  elsif new.version <> 1 or new.root_package_id <> new.id then
    raise exception 'Erste Fassung muss Wurzel und Version 1 sein' using errcode = '23514';
  end if;
  return new;
end
$$;
revoke all on function private.guard_exchange_package_insert()
  from public, anon, authenticated, service_role;
create trigger guard_exchange_package_insert before insert on public.fraktion_exchange_packages
  for each row execute function private.guard_exchange_package_insert();

create or replace function private.guard_exchange_package_update()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  if old.status = 'revoked' then
    raise exception 'Ein widerrufenes Paket ist unveränderlich' using errcode = '40001';
  end if;
  if new.status <> 'revoked'
     or (to_jsonb(new) - array[
       'status','revoked_at','revoked_by','revocation_reason','updated_at'
     ]) is distinct from (to_jsonb(old) - array[
       'status','revoked_at','revoked_by','revocation_reason','updated_at'
     ]) then
    raise exception 'Veröffentlichte Pakete sind unveränderlich; bitte eine neue Fassung anlegen' using errcode = '40001';
  end if;
  return new;
end
$$;
revoke all on function private.guard_exchange_package_update()
  from public, anon, authenticated, service_role;
create trigger guard_exchange_package_update before update on public.fraktion_exchange_packages
  for each row execute function private.guard_exchange_package_update();

create or replace function private.block_exchange_package_delete()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  raise exception 'Austauschpakete und ihre Fassungen bleiben aufbewahrt' using errcode = '42501';
end
$$;
revoke all on function private.block_exchange_package_delete()
  from public, anon, authenticated, service_role;
create trigger block_exchange_package_delete before delete on public.fraktion_exchange_packages
  for each row execute function private.block_exchange_package_delete();

-- ---------------------------------------------------------------------------
-- 3. Leserechte, Suche, Vorschau und Audit
-- ---------------------------------------------------------------------------

create or replace function public.can_read_fraktion_exchange_package(
  _package_id uuid, _user_id uuid
) returns boolean language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  package public.fraktion_exchange_packages;
  source_type public.tenant_type;
  recipient_type public.tenant_type;
begin
  select * into package from public.fraktion_exchange_packages where id = _package_id;
  if package.id is null or _user_id is null then return false; end if;
  select tenant_type into source_type from public.tenants where id = package.source_tenant_id;
  select tenant_type into recipient_type from public.tenants where id = package.recipient_tenant_id;

  if private.exchange_member(package.source_tenant_id, _user_id) and (
    (source_type = 'fraktion' and private.exchange_action_allowed(
      package.source_tenant_id, _user_id, 'fraktion.exchange.read'))
    or (source_type = 'buero' and private.exchange_action_allowed(
      package.source_tenant_id, _user_id, 'office.exchange.read'))
  ) then
    return true;
  end if;

  if package.status <> 'published'
     or not private.exchange_collaboration(package.source_tenant_id, package.recipient_tenant_id)
     or not private.exchange_member(package.recipient_tenant_id, _user_id) then
    return false;
  end if;

  return case
    when source_type = 'fraktion' then private.exchange_action_allowed(
      package.recipient_tenant_id, _user_id, 'office.exchange.read')
    when source_type = 'buero' then private.exchange_action_allowed(
      package.recipient_tenant_id, _user_id, 'fraktion.exchange.read')
    else false
  end;
end
$$;
revoke all on function public.can_read_fraktion_exchange_package(uuid, uuid)
  from public, anon;
grant execute on function public.can_read_fraktion_exchange_package(uuid, uuid)
  to authenticated, service_role;

create or replace function public.can_respond_fraktion_exchange_package(
  _package_id uuid, _user_id uuid
) returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select exists (
    select 1 from public.fraktion_exchange_packages p
    join public.tenants source on source.id = p.source_tenant_id
    join public.tenants recipient on recipient.id = p.recipient_tenant_id
    where p.id = _package_id and p.status = 'published'
      and source.tenant_type = 'fraktion' and recipient.tenant_type = 'buero'
      and private.exchange_member(p.source_tenant_id, _user_id)
      and private.exchange_action_allowed(p.source_tenant_id, _user_id, 'office.exchange.respond')
      and private.exchange_collaboration(p.source_tenant_id, p.recipient_tenant_id)
  )
$$;
revoke all on function public.can_respond_fraktion_exchange_package(uuid, uuid)
  from public, anon;
grant execute on function public.can_respond_fraktion_exchange_package(uuid, uuid)
  to authenticated, service_role;

create or replace function public.can_revoke_fraktion_exchange_package(
  _package_id uuid, _user_id uuid
) returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select exists (
    select 1 from public.fraktion_exchange_packages p
    join public.tenants source on source.id = p.source_tenant_id
    where p.id = _package_id and p.status = 'published'
      and private.exchange_member(p.source_tenant_id, _user_id)
      and private.exchange_action_allowed(
        p.source_tenant_id, _user_id,
        case when source.tenant_type = 'fraktion'
          then 'fraktion.exchange.revoke' else 'office.exchange.revoke' end)
  )
$$;
revoke all on function public.can_revoke_fraktion_exchange_package(uuid, uuid)
  from public, anon;
grant execute on function public.can_revoke_fraktion_exchange_package(uuid, uuid)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Schreibpfad: veröffentlichen, widerrufen
-- ---------------------------------------------------------------------------

create or replace function public.publish_fraktion_exchange_package(
  _id uuid,
  _source_tenant_id uuid,
  _recipient_tenant_id uuid,
  _package_type text,
  _title text,
  _body text,
  _idempotency_key text,
  _metadata jsonb default '{}'::jsonb,
  _decision_outcome text default null,
  _decision_date date default null,
  _response_deadline timestamptz default null,
  _reply_to_package_id uuid default null,
  _supersedes_id uuid default null
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  actor uuid := auth.uid();
  source_type public.tenant_type;
  recipient_type public.tenant_type;
  prior public.fraktion_exchange_packages;
  existing public.fraktion_exchange_packages;
  package public.fraktion_exchange_packages;
  hash text;
  root uuid;
  package_version integer;
  member record;
  notification uuid;
begin
  if actor is null or _id is null or not private.exchange_request_matches(_source_tenant_id) then
    raise exception 'Anmeldung oder Request-Kontext erforderlich' using errcode = '42501';
  end if;
  select tenant_type into source_type from public.tenants
    where id = _source_tenant_id and is_active;
  select tenant_type into recipient_type from public.tenants
    where id = _recipient_tenant_id and is_active;
  if source_type is null or recipient_type is null or source_type = recipient_type then
    raise exception 'Ungültige Austauschrichtung' using errcode = '23514';
  end if;

  if not private.exchange_action_allowed(
    _source_tenant_id, actor,
    case when source_type = 'fraktion' then 'fraktion.exchange.publish' else 'office.exchange.respond' end
  ) then
    perform private.log_exchange_audit(
      actor, 'denied_publish', _id, _source_tenant_id, _recipient_tenant_id,
      'denied', 'Keine lokale Austauschaktion');
    raise exception 'Keine Freigabeberechtigung für dieses Austauschpaket' using errcode = '42501';
  end if;

  if not private.exchange_collaboration(_source_tenant_id, _recipient_tenant_id) then
    perform private.log_exchange_audit(
      actor, 'denied_publish', _id, _source_tenant_id, _recipient_tenant_id,
      'denied', 'Mandantenbeziehung nicht aktiv und beidseitig bestätigt');
    raise exception 'Die Mandantenbeziehung ist nicht aktiv und beidseitig bestätigt' using errcode = '42501';
  end if;

  hash := md5(concat_ws('|',
    _source_tenant_id::text, _recipient_tenant_id::text, _package_type,
    coalesce(_title, ''), coalesce(_body, ''), coalesce(_metadata::text, '{}'),
    coalesce(_decision_outcome, ''), coalesce(_decision_date::text, ''),
    coalesce(_response_deadline::text, ''), coalesce(_reply_to_package_id::text, ''),
    coalesce(_supersedes_id::text, '')));

  select * into existing from public.fraktion_exchange_packages
    where source_tenant_id = _source_tenant_id and idempotency_key = _idempotency_key;
  if existing.id is not null then
    if existing.content_hash = hash and existing.published_by = actor then
      return to_jsonb(existing);
    end if;
    raise exception 'Idempotenzschlüssel wurde mit anderem Inhalt verwendet' using errcode = '40001';
  end if;
  if exists (select 1 from public.fraktion_exchange_packages where id = _id) then
    raise exception 'Paket-ID ist bereits vergeben' using errcode = '23505';
  end if;

  if _reply_to_package_id is not null then
    if not public.can_read_fraktion_exchange_package(_reply_to_package_id, actor)
       or not exists (
         select 1 from public.fraktion_exchange_packages p
         where p.id = _reply_to_package_id
           and p.status = 'published'
           and p.source_tenant_id = _recipient_tenant_id
           and p.recipient_tenant_id = _source_tenant_id
           and p.package_type in ('mitteilung','beschlusszusammenfassung')
       ) then
      raise exception 'Die Rückmeldung bezieht sich nicht auf ein lesbares Fraktionspaket' using errcode = '42501';
    end if;
  end if;

  if _supersedes_id is not null then
    select * into prior from public.fraktion_exchange_packages where id = _supersedes_id;
    if prior.id is null or prior.status <> 'published'
       or prior.source_tenant_id <> _source_tenant_id
       or prior.recipient_tenant_id <> _recipient_tenant_id
       or prior.package_type <> _package_type then
      raise exception 'Korrektur muss eine veröffentlichte Vorgängerfassung fortschreiben' using errcode = '40001';
    end if;
    root := prior.root_package_id;
    package_version := prior.version + 1;
  else
    root := _id;
    package_version := 1;
  end if;

  insert into public.fraktion_exchange_packages (
    id, root_package_id, version, supersedes_id,
    source_tenant_id, recipient_tenant_id, package_type,
    title, body, decision_outcome, decision_date, response_deadline,
    reply_to_package_id, metadata, status, content_hash,
    idempotency_key, published_by
  ) values (
    _id, root, package_version, _supersedes_id,
    _source_tenant_id, _recipient_tenant_id, _package_type,
    btrim(_title), btrim(_body), nullif(btrim(coalesce(_decision_outcome, '')), ''),
    _decision_date, _response_deadline,
    _reply_to_package_id, coalesce(_metadata, '{}'::jsonb), 'published', hash,
    _idempotency_key, actor
  ) returning * into package;

  insert into public.notification_types (tenant_id, name, label, description, category)
  values (_recipient_tenant_id, 'fraktion_exchange_received', 'Austauschpaket',
    'Freigegebenes Paket aus dem fachlichen Austausch', 'fraktion')
  on conflict (tenant_id, name) do nothing;

  for member in
    select m.user_id from public.user_tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.tenant_id = _recipient_tenant_id and m.is_active and t.is_active
  loop
    notification := public.create_notification(
      member.user_id, 'fraktion_exchange_received',
      'Neues Austauschpaket',
      left(package.title, 200),
      jsonb_build_object(
        'exchange_package_id', package.id,
        'tenant_id', _recipient_tenant_id,
        'package_type', _package_type
      ),
      'medium', _recipient_tenant_id
    );
    insert into public.fraktion_exchange_deliveries
      (package_id, recipient_user_id, notification_id, status)
    values (
      package.id, member.user_id, notification,
      case when notification is null then 'skipped' else 'delivered' end
    )
    on conflict (package_id, recipient_user_id) do nothing;
  end loop;

  perform private.log_exchange_audit(
    actor, 'publish', package.id, _source_tenant_id, _recipient_tenant_id,
    'allowed', 'Paket veröffentlicht');
  return to_jsonb(package);
end
$$;
revoke all on function public.publish_fraktion_exchange_package(
  uuid, uuid, uuid, text, text, text, text, jsonb, text, date, timestamptz, uuid, uuid
) from public, anon, authenticated;
grant execute on function public.publish_fraktion_exchange_package(
  uuid, uuid, uuid, text, text, text, text, jsonb, text, date, timestamptz, uuid, uuid
) to authenticated, service_role;

create or replace function public.revoke_fraktion_exchange_package(
  _package_id uuid, _tenant_id uuid, _reason text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  actor uuid := auth.uid();
  package public.fraktion_exchange_packages;
  source_type public.tenant_type;
begin
  if actor is null or not private.exchange_request_matches(_tenant_id) then
    raise exception 'Anmeldung oder Request-Kontext erforderlich' using errcode = '42501';
  end if;
  select * into package from public.fraktion_exchange_packages where id = _package_id;
  if package.id is null or package.source_tenant_id <> _tenant_id then
    raise exception 'Paket nicht gefunden' using errcode = '42501';
  end if;
  select tenant_type into source_type from public.tenants where id = _tenant_id;
  if not private.exchange_action_allowed(
    _tenant_id, actor,
    case when source_type = 'fraktion' then 'fraktion.exchange.revoke' else 'office.exchange.revoke' end
  ) then
    perform private.log_exchange_audit(
      actor, 'denied_revoke', package.id, package.source_tenant_id,
      package.recipient_tenant_id, 'denied', 'Keine lokale Widerrufsaktion');
    raise exception 'Keine Widerrufsberechtigung' using errcode = '42501';
  end if;
  if package.status = 'revoked' then
    return jsonb_build_object('changed', false, 'package', to_jsonb(package));
  end if;
  if _reason is null or length(btrim(_reason)) = 0 then
    raise exception 'Widerruf benötigt einen Grund' using errcode = '23514';
  end if;

  update public.fraktion_exchange_packages
  set status = 'revoked', revoked_at = now(), revoked_by = actor,
      revocation_reason = left(btrim(_reason), 500), updated_at = now()
  where id = _package_id
  returning * into package;

  update public.fraktion_exchange_deliveries
  set status = 'skipped'
  where package_id = _package_id and status = 'delivered';

  update public.notification_deliveries nd
  set status = 'skipped'
  from public.fraktion_exchange_deliveries d
  where d.package_id = _package_id and d.notification_id = nd.notification_id
    and nd.status in ('pending','processing');

  update public.notifications n
  set expires_at = now()
  from public.fraktion_exchange_deliveries d
  where d.package_id = _package_id and d.notification_id = n.id
    and n.is_read = false;

  perform private.log_exchange_audit(
    actor, 'revoke', package.id, package.source_tenant_id,
    package.recipient_tenant_id, 'allowed', left(btrim(_reason), 500));
  return jsonb_build_object('changed', true, 'package', to_jsonb(package));
end
$$;
revoke all on function public.revoke_fraktion_exchange_package(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.revoke_fraktion_exchange_package(uuid, uuid, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Lesezugriff und Suche
-- ---------------------------------------------------------------------------

create or replace function public.list_fraktion_exchange_packages(
  _tenant_id uuid, _query text default null
) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  actor uuid := auth.uid();
  result jsonb;
begin
  if actor is null or not private.exchange_request_matches(_tenant_id)
     or not private.exchange_member(_tenant_id, actor) then
    raise exception 'Kein Zugriff auf diesen Austauschbereich' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(package) order by package.published_at desc), '[]'::jsonb)
  into result
  from (
    select p.*, s.name as source_name, r.name as recipient_name
    from public.fraktion_exchange_packages p
    join public.tenants s on s.id = p.source_tenant_id
    join public.tenants r on r.id = p.recipient_tenant_id
    where (p.source_tenant_id = _tenant_id or p.recipient_tenant_id = _tenant_id)
      and public.can_read_fraktion_exchange_package(p.id, actor)
      and (nullif(btrim(coalesce(_query, '')), '') is null
        or lower(p.title) like '%' || lower(btrim(_query)) || '%'
        or lower(p.body) like '%' || lower(btrim(_query)) || '%')
    order by p.published_at desc
    limit 50
  ) as package;
  return result;
end
$$;
revoke all on function public.list_fraktion_exchange_packages(uuid, text)
  from public, anon, authenticated;
grant execute on function public.list_fraktion_exchange_packages(uuid, text)
  to authenticated, service_role;

create or replace function public.list_fraktion_exchange_partners(_tenant_id uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not private.exchange_request_matches(_tenant_id)
     or not private.exchange_member(_tenant_id, actor) then
    raise exception 'Kein Zugriff auf diesen Austauschbereich' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'name', t.name, 'tenant_type', t.tenant_type
    ) order by t.name), '[]'::jsonb)
    from public.tenant_collaborations c
    join public.tenants t on t.id = case
      when c.tenant_a_id = _tenant_id then c.tenant_b_id else c.tenant_a_id end
    where c.is_active and t.is_active
      and (c.tenant_a_id = _tenant_id or c.tenant_b_id = _tenant_id)
      and c.approved_by_a is not null and c.approved_by_b is not null
      and private.exchange_collaboration(_tenant_id, t.id)
  );
end
$$;
revoke all on function public.list_fraktion_exchange_partners(uuid)
  from public, anon, authenticated;
grant execute on function public.list_fraktion_exchange_partners(uuid)
  to authenticated, service_role;

create or replace function public.get_fraktion_exchange_package(
  _package_id uuid, _tenant_id uuid
) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  actor uuid := auth.uid();
  package public.fraktion_exchange_packages;
begin
  select * into package from public.fraktion_exchange_packages where id = _package_id;
  if package.id is null
     or not private.exchange_request_matches(_tenant_id)
     or (package.source_tenant_id <> _tenant_id and package.recipient_tenant_id <> _tenant_id)
     or not public.can_read_fraktion_exchange_package(package.id, actor) then
    raise exception 'Paket nicht gefunden oder nicht freigegeben' using errcode = '42501';
  end if;
  return to_jsonb(package) || jsonb_build_object(
    'source_name', (select name from public.tenants where id = package.source_tenant_id),
    'recipient_name', (select name from public.tenants where id = package.recipient_tenant_id),
    'can_revoke', public.can_revoke_fraktion_exchange_package(package.id, actor),
    'can_respond', public.can_respond_fraktion_exchange_package(package.id, actor)
  );
end
$$;
revoke all on function public.get_fraktion_exchange_package(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.get_fraktion_exchange_package(uuid, uuid)
  to authenticated, service_role;

create or replace function public.get_fraktion_exchange_audit(
  _package_id uuid, _tenant_id uuid
) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  actor uuid := auth.uid();
  package public.fraktion_exchange_packages;
begin
  select * into package from public.fraktion_exchange_packages where id = _package_id;
  if package.id is null
     or not private.exchange_request_matches(_tenant_id)
     or (package.source_tenant_id <> _tenant_id and package.recipient_tenant_id <> _tenant_id)
     or (not private.exchange_member(package.source_tenant_id, actor)
        and not private.exchange_member(package.recipient_tenant_id, actor)) then
    raise exception 'Audit nicht freigegeben' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'occurred_at', a.occurred_at, 'actor_id', a.actor_id,
      'action', a.action, 'outcome', a.outcome, 'reason', a.reason
    ) order by a.occurred_at), '[]'::jsonb)
    from public.fraktion_exchange_audit a where a.package_id = _package_id
  );
end
$$;
revoke all on function public.get_fraktion_exchange_audit(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.get_fraktion_exchange_audit(uuid, uuid)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Zugriffsschutz
-- ---------------------------------------------------------------------------

alter table public.fraktion_exchange_packages enable row level security;
alter table public.fraktion_exchange_deliveries enable row level security;
alter table public.fraktion_exchange_audit enable row level security;

-- Kein direkter Tabellenzugriff auf Pakete. Alle Lese- und Schreibpfade laufen
-- über die geprüften RPCs; die Outbox bleibt der einzige Zustellweg.
revoke all on public.fraktion_exchange_packages from public, anon, authenticated;
revoke all on public.fraktion_exchange_deliveries from public, anon, authenticated;
revoke all on public.fraktion_exchange_audit from public, anon, authenticated;
grant all on public.fraktion_exchange_packages to service_role;
grant all on public.fraktion_exchange_deliveries to service_role;
grant all on public.fraktion_exchange_audit to service_role;

-- Auch das Audit wird nur über die geprüfte RPC gelesen; direkte Tabellenzugriffe
-- bleiben gesperrt, damit kein Umweg an der Paketfreigabe vorbeiführt.
