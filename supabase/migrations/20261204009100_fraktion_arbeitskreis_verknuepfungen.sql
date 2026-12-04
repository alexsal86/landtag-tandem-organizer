-- Fachliche Verknüpfungen, Zuständigkeiten und Fristen der Arbeitskreise.
--
-- Arbeitskreise bleiben Fraktionsstrukturen. Die neuen Zuordnungen sind
-- ausschließlich Verweise auf vorhandene Fachobjekte:
--
-- * Gesetzesvorhaben  → `legal_acts` (zentraler Rechtsbestand)
-- * PARLIS-Vorgang    → `parlis_proceedings` (zentrale Parlamentsdaten)
-- * Dossier           → `dossiers` des eigenen Fraktionsmandanten
-- * Beratungsvorgang  → `fraktion_berater_vorgaenge` des eigenen Mandanten
-- * Fachvermerk       → `law_fraktion_notes` der eigenen Fraktion
-- * Entscheidung      → `task_decisions` der eigenen Fraktion
-- * Aufgabe           → `tasks` des eigenen Fraktionsmandanten
--
-- Eine Zuordnung verleiht niemals Zugriff. Schon beim Anlegen prüft der
-- Server, dass die handelnde Person das Ziel bereits lesen darf; die Übersicht
-- liefert nur Ziele, die weiterhin lesbar sind. Es entstehen keine eigenen
-- RLS-Policies aus einer Arbeitskreismitgliedschaft.
--
-- Zuständigkeiten, parlamentarische Fristen und persönliche Wiedervorlagen
-- bleiben getrennt: Fristen gehören dem Arbeitskreis, Wiedervorlagen gehören
-- genau einer Person und werden nur ihr ausgeliefert. Die Aufgaben-Stafette
-- (Ballbesitz, nächster Schritt) wird unverändert aus `tasks` gelesen, die
-- Gesetzesbeobachtung bleibt die persönliche Beobachtungsliste.

-- ---------------------------------------------------------------------------
-- 1. Aktionen
-- ---------------------------------------------------------------------------

create or replace function public.fraktion_action_roles(_action text)
returns public.app_role[] language sql immutable set search_path = pg_catalog as $$
  select case
    when _action in (
      'fraktion.workspace.read','fraktion.decisions.read','fraktion.decisions.vote',
      'fraktion.exchange.read','fraktion.arbeitskreise.read','fraktion.berater.read',
      'fraktion.tasks.read','fraktion.law.read','fraktion.knowledge.read',
      'fraktion.arbeitskreise.deadlines','fraktion.arbeitskreise.wiedervorlagen'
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
      'fraktion.arbeitskreise.topics','fraktion.berater.manage',
      'fraktion.arbeitskreise.links','fraktion.arbeitskreise.responsibilities'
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
  'fraktion.arbeitskreise.links','fraktion.arbeitskreise.responsibilities',
  'fraktion.arbeitskreise.deadlines','fraktion.arbeitskreise.wiedervorlagen'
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
    'fraktion.arbeitskreise.links','fraktion.arbeitskreise.responsibilities',
    'fraktion.arbeitskreise.deadlines','fraktion.arbeitskreise.wiedervorlagen',
    'fraktion.berater.read','fraktion.berater.manage',
    'fraktion.tasks.read','fraktion.law.read','fraktion.knowledge.read'
  ]) as action_key
  on conflict (tenant_id, action_key) do nothing;
  return new;
end
$$;
revoke all on function private.seed_fraktion_workspace_actions()
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Tabellen
-- ---------------------------------------------------------------------------

create table public.fraktion_arbeitskreis_verknuepfungen (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  arbeitskreis_id uuid not null,
  ziel_art text not null,
  ziel_id uuid,
  ziel_key text,
  bezeichnung text not null,
  notiz text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fraktion_arbeitskreis_verknuepfung_art_check
    check (ziel_art in (
      'gesetzesvorhaben','parlis_vorgang','dossier','beratungsvorgang',
      'fachvermerk','entscheidung','aufgabe'
    )),
  constraint fraktion_arbeitskreis_verknuepfung_ziel_check
    check ((ziel_id is not null) <> (ziel_key is not null)),
  constraint fraktion_arbeitskreis_verknuepfung_parlis_check
    check ((ziel_art = 'parlis_vorgang') = (ziel_key is not null)),
  constraint fraktion_arbeitskreis_verknuepfung_bezeichnung_check
    check (length(btrim(bezeichnung)) between 1 and 200
      and bezeichnung !~ '[[:cntrl:]&&[^\n\t]]'),
  constraint fraktion_arbeitskreis_verknuepfung_notiz_check
    check (notiz is null
      or (length(btrim(notiz)) between 1 and 4000
        and notiz !~ '[[:cntrl:]&&[^\n\t]]')),
  constraint fraktion_arbeitskreis_verknuepfung_scope_key
    unique (tenant_id, arbeitskreis_id, id),
  constraint fraktion_arbeitskreis_verknuepfung_circle_fkey
    foreign key (tenant_id, arbeitskreis_id)
    references public.fraktion_arbeitskreise (tenant_id, id) on delete cascade
);
create unique index fraktion_arbeitskreis_verknuepfung_id_key
  on public.fraktion_arbeitskreis_verknuepfungen (tenant_id, arbeitskreis_id, ziel_art, ziel_id)
  where ziel_id is not null;
create unique index fraktion_arbeitskreis_verknuepfung_parlis_key
  on public.fraktion_arbeitskreis_verknuepfungen (tenant_id, arbeitskreis_id, ziel_art, ziel_key)
  where ziel_key is not null;
create index fraktion_arbeitskreis_verknuepfung_circle_idx
  on public.fraktion_arbeitskreis_verknuepfungen (tenant_id, arbeitskreis_id, ziel_art);

create table public.fraktion_arbeitskreis_zustaendigkeiten (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  arbeitskreis_id uuid not null,
  verknuepfung_id uuid,
  thema_id uuid,
  user_id uuid not null references auth.users(id) on delete cascade,
  rolle text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint fraktion_arbeitskreis_zustaendigkeit_rolle_check
    check (rolle in ('federfuehrung','mitwirkung','bericht')),
  constraint fraktion_arbeitskreis_zustaendigkeit_ziel_check
    check ((verknuepfung_id is not null) <> (thema_id is not null)),
  constraint fraktion_arbeitskreis_zustaendigkeit_circle_fkey
    foreign key (tenant_id, arbeitskreis_id)
    references public.fraktion_arbeitskreise (tenant_id, id) on delete cascade,
  constraint fraktion_arbeitskreis_zustaendigkeit_link_fkey
    foreign key (tenant_id, arbeitskreis_id, verknuepfung_id)
    references public.fraktion_arbeitskreis_verknuepfungen (tenant_id, arbeitskreis_id, id)
    on delete cascade,
  constraint fraktion_arbeitskreis_zustaendigkeit_thema_fkey
    foreign key (tenant_id, arbeitskreis_id, thema_id)
    references public.fraktion_arbeitskreis_themen (tenant_id, arbeitskreis_id, id)
    on delete cascade
);
create unique index fraktion_arbeitskreis_zustaendigkeit_link_key
  on public.fraktion_arbeitskreis_zustaendigkeiten (tenant_id, arbeitskreis_id, verknuepfung_id, user_id, rolle)
  where verknuepfung_id is not null;
create unique index fraktion_arbeitskreis_zustaendigkeit_thema_key
  on public.fraktion_arbeitskreis_zustaendigkeiten (tenant_id, arbeitskreis_id, thema_id, user_id, rolle)
  where thema_id is not null;
create unique index fraktion_arbeitskreis_zustaendigkeit_one_lead
  on public.fraktion_arbeitskreis_zustaendigkeiten (
    tenant_id, arbeitskreis_id, coalesce(verknuepfung_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(thema_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where rolle = 'federfuehrung';

create table public.fraktion_arbeitskreis_fristen (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  arbeitskreis_id uuid not null,
  verknuepfung_id uuid,
  thema_id uuid,
  bezeichnung text not null,
  frist_art text not null,
  faellig_am date not null,
  verantwortlich_user_id uuid references auth.users(id) on delete set null,
  notiz text,
  erledigt_am date,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fraktion_arbeitskreis_frist_bezeichnung_check
    check (length(btrim(bezeichnung)) between 1 and 200
      and bezeichnung !~ '[[:cntrl:]&&[^\n\t]]'),
  constraint fraktion_arbeitskreis_frist_art_check
    check (frist_art in ('stellungnahme','ausschuss','kabinett','parlament','sonstiges')),
  constraint fraktion_arbeitskreis_frist_notiz_check
    check (notiz is null or length(btrim(notiz)) <= 4000),
  constraint fraktion_arbeitskreis_frist_circle_fkey
    foreign key (tenant_id, arbeitskreis_id)
    references public.fraktion_arbeitskreise (tenant_id, id) on delete cascade,
  constraint fraktion_arbeitskreis_frist_link_fkey
    foreign key (tenant_id, arbeitskreis_id, verknuepfung_id)
    references public.fraktion_arbeitskreis_verknuepfungen (tenant_id, arbeitskreis_id, id)
    on delete cascade,
  constraint fraktion_arbeitskreis_frist_thema_fkey
    foreign key (tenant_id, arbeitskreis_id, thema_id)
    references public.fraktion_arbeitskreis_themen (tenant_id, arbeitskreis_id, id)
    on delete cascade
);
create index fraktion_arbeitskreis_frist_due_idx
  on public.fraktion_arbeitskreis_fristen (tenant_id, arbeitskreis_id, faellig_am)
  where erledigt_am is null;
create index fraktion_arbeitskreis_frist_owner_idx
  on public.fraktion_arbeitskreis_fristen (tenant_id, verantwortlich_user_id, faellig_am)
  where erledigt_am is null;

create table public.fraktion_arbeitskreis_wiedervorlagen (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  arbeitskreis_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  verknuepfung_id uuid,
  thema_id uuid,
  faellig_am date not null,
  notiz text,
  erledigt_am date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fraktion_arbeitskreis_wiedervorlage_ziel_check
    check ((verknuepfung_id is not null) <> (thema_id is not null)),
  constraint fraktion_arbeitskreis_wiedervorlage_notiz_check
    check (notiz is null or length(btrim(notiz)) <= 4000),
  constraint fraktion_arbeitskreis_wiedervorlage_circle_fkey
    foreign key (tenant_id, arbeitskreis_id)
    references public.fraktion_arbeitskreise (tenant_id, id) on delete cascade,
  constraint fraktion_arbeitskreis_wiedervorlage_link_fkey
    foreign key (tenant_id, arbeitskreis_id, verknuepfung_id)
    references public.fraktion_arbeitskreis_verknuepfungen (tenant_id, arbeitskreis_id, id)
    on delete cascade,
  constraint fraktion_arbeitskreis_wiedervorlage_thema_fkey
    foreign key (tenant_id, arbeitskreis_id, thema_id)
    references public.fraktion_arbeitskreis_themen (tenant_id, arbeitskreis_id, id)
    on delete cascade
);
create unique index fraktion_arbeitskreis_wiedervorlage_link_key
  on public.fraktion_arbeitskreis_wiedervorlagen (user_id, tenant_id, arbeitskreis_id, verknuepfung_id)
  where verknuepfung_id is not null;
create unique index fraktion_arbeitskreis_wiedervorlage_thema_key
  on public.fraktion_arbeitskreis_wiedervorlagen (user_id, tenant_id, arbeitskreis_id, thema_id)
  where thema_id is not null;
create index fraktion_arbeitskreis_wiedervorlage_owner_idx
  on public.fraktion_arbeitskreis_wiedervorlagen (user_id, tenant_id, faellig_am)
  where erledigt_am is null;

alter table public.fraktion_arbeitskreis_verknuepfungen enable row level security;
alter table public.fraktion_arbeitskreis_zustaendigkeiten enable row level security;
alter table public.fraktion_arbeitskreis_fristen enable row level security;
alter table public.fraktion_arbeitskreis_wiedervorlagen enable row level security;
revoke all on public.fraktion_arbeitskreis_verknuepfungen
  from public, anon, authenticated, service_role;
revoke all on public.fraktion_arbeitskreis_zustaendigkeiten
  from public, anon, authenticated, service_role;
revoke all on public.fraktion_arbeitskreis_fristen
  from public, anon, authenticated, service_role;
revoke all on public.fraktion_arbeitskreis_wiedervorlagen
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Sichtbarkeit vorhandener Ziele
-- ---------------------------------------------------------------------------

-- Eine Zuordnung darf nur auf ein Ziel zeigen, das die handelnde Person bereits
-- lesen kann. Dieser Prüfpunkt ist die einzige Zugriffswirkung einer
-- Arbeitskreiszuordnung; er verleiht nichts, er verweigert nur.
create or replace function private.fraktion_arbeitskreis_ziel_lesbar(
  p_tenant uuid, p_ziel_art text, p_ziel_id uuid, p_ziel_key text, p_user uuid
) returns boolean language plpgsql stable security definer
set search_path = pg_catalog as $$
declare v_found boolean := false;
begin
  if p_user is null or p_tenant is null then
    return false;
  end if;

  case p_ziel_art
    -- Zentraler Rechtsbestand: für alle Angemeldeten lesbar.
    when 'gesetzesvorhaben' then
      select exists (
        select 1 from public.legal_acts where id = p_ziel_id
      ) into v_found;
    -- Zentrale Parlamentsdaten: Parlamentarier und ihre Stäbe.
    when 'parlis_vorgang' then
      select exists (
        select 1 from public.parlis_proceedings
        where legislature::text || ':' || vorgangs_id = p_ziel_key
      ) into v_found;
    when 'dossier' then
      select exists (
        select 1 from public.dossiers
        where id = p_ziel_id and tenant_id = p_tenant
      ) into v_found;
    when 'beratungsvorgang' then
      select exists (
        select 1 from public.fraktion_berater_vorgaenge
        where id = p_ziel_id and tenant_id = p_tenant
      ) into v_found;
    -- Ein Fachvermerk ist der Vermerk der eigenen Fraktion zu dieser Norm.
    when 'fachvermerk' then
      select exists (
        select 1 from public.law_fraktion_notes
        where act_id = p_ziel_id and fraktion_tenant_id = p_tenant
      ) into v_found;
    -- Entscheidungen tragen ihre eigene Zugriffsregel.
    when 'entscheidung' then
      v_found := public.can_access_decision(p_ziel_id, p_user);
    when 'aufgabe' then
      select exists (
        select 1 from public.tasks
        where id = p_ziel_id and tenant_id = p_tenant
      ) and public.is_tenant_member(p_tenant, p_user) into v_found;
    else
      v_found := false;
  end case;

  return coalesce(v_found, false);
end
$$;
revoke all on function private.fraktion_arbeitskreis_ziel_lesbar(uuid, text, uuid, text, uuid)
  from public, anon, authenticated, service_role;

create or replace function private.fraktion_arbeitskreis_persoenlich_lesbar(
  _tenant_id uuid, _user_id uuid
) returns boolean language sql stable security definer
set search_path = pg_catalog as $$
  select exists (
    select 1 from public.user_tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = _user_id and m.tenant_id = _tenant_id
      and m.is_active and t.is_active and t.tenant_type = 'fraktion'
  )
$$;
revoke all on function private.fraktion_arbeitskreis_persoenlich_lesbar(uuid, uuid)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Schreibende RPCs
-- ---------------------------------------------------------------------------

create function public.fraktion_arbeitskreis_link_save(
  _tenant_id uuid,
  _arbeitskreis_id uuid,
  _ziel_art text,
  _bezeichnung text,
  _ziel_id uuid default null,
  _ziel_key text default null,
  _notiz text default null,
  _id uuid default null
) returns uuid language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  saved_id uuid;
  existing public.fraktion_arbeitskreis_verknuepfungen;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.links'
  ) then
    raise exception 'Für Verknüpfungen fehlt die Arbeitskreisfreigabe.' using errcode = '42501';
  end if;
  if _bezeichnung is null or length(btrim(_bezeichnung)) not between 1 and 200 then
    raise exception 'Die Bezeichnung muss 1 bis 200 Zeichen lang sein.' using errcode = '22023';
  end if;
  if _notiz is not null and length(btrim(_notiz)) > 4000 then
    raise exception 'Die Notiz ist zu lang.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.fraktion_arbeitskreise
    where tenant_id = _tenant_id and id = _arbeitskreis_id
  ) then
    raise exception 'Der Arbeitskreis wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if not private.fraktion_arbeitskreis_ziel_lesbar(
    _tenant_id, _ziel_art, _ziel_id, _ziel_key, auth.uid()
  ) then
    raise exception 'Das Ziel ist nicht lesbar; eine Zuordnung verleiht keine Zugriffsrechte.'
      using errcode = '42501';
  end if;

  if _id is null then
    insert into public.fraktion_arbeitskreis_verknuepfungen
      (tenant_id, arbeitskreis_id, ziel_art, ziel_id, ziel_key, bezeichnung, notiz, created_by)
    values
      (_tenant_id, _arbeitskreis_id, _ziel_art, _ziel_id, _ziel_key,
       btrim(_bezeichnung), nullif(btrim(coalesce(_notiz, '')), ''), auth.uid())
    returning id into saved_id;
  else
    select * into existing from public.fraktion_arbeitskreis_verknuepfungen
      where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _id
      for update;
    if existing.id is null then
      raise exception 'Die Verknüpfung wurde nicht gefunden.' using errcode = 'P0002';
    end if;
    if existing.ziel_art <> _ziel_art
       or existing.ziel_id is distinct from _ziel_id
       or existing.ziel_key is distinct from _ziel_key then
      raise exception 'Eine bestehende Verknüpfung kann nicht umgehängt werden; bitte neu anlegen.'
        using errcode = '40001';
    end if;
    update public.fraktion_arbeitskreis_verknuepfungen
    set bezeichnung = btrim(_bezeichnung),
        notiz = nullif(btrim(coalesce(_notiz, '')), ''),
        updated_at = now()
    where id = _id
    returning id into saved_id;
  end if;

  perform private.fraktion_workspace_audit(
    _tenant_id, _arbeitskreis_id, 'arbeitskreis.link_saved',
    jsonb_build_object('link_id', saved_id, 'ziel_art', _ziel_art,
      'ziel_id', _ziel_id, 'ziel_key', _ziel_key)
  );
  return saved_id;
end
$$;
revoke all on function public.fraktion_arbeitskreis_link_save(
  uuid, uuid, text, text, uuid, text, text, uuid
) from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_link_save(
  uuid, uuid, text, text, uuid, text, text, uuid
) to authenticated;

create function public.fraktion_arbeitskreis_link_delete(
  _tenant_id uuid, _arbeitskreis_id uuid, _id uuid
) returns void language plpgsql security definer
set search_path = pg_catalog, public as $$
declare existing public.fraktion_arbeitskreis_verknuepfungen;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.links'
  ) then
    raise exception 'Für Verknüpfungen fehlt die Arbeitskreisfreigabe.' using errcode = '42501';
  end if;
  select * into existing from public.fraktion_arbeitskreis_verknuepfungen
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _id
    for update;
  if existing.id is null then
    raise exception 'Die Verknüpfung wurde nicht gefunden.' using errcode = 'P0002';
  end if;

  delete from public.fraktion_arbeitskreis_verknuepfungen
  where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _id;
  perform private.fraktion_workspace_audit(
    _tenant_id, _arbeitskreis_id, 'arbeitskreis.link_deleted',
    jsonb_build_object('link_id', _id, 'ziel_art', existing.ziel_art)
  );
end
$$;
revoke all on function public.fraktion_arbeitskreis_link_delete(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_link_delete(uuid, uuid, uuid)
  to authenticated;

create function public.fraktion_arbeitskreis_zustaendigkeit_set(
  _tenant_id uuid,
  _arbeitskreis_id uuid,
  _user_id uuid,
  _rolle text,
  _verknuepfung_id uuid default null,
  _thema_id uuid default null,
  _active boolean default true
) returns void language plpgsql security definer
set search_path = pg_catalog, public as $$
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.responsibilities'
  ) then
    raise exception 'Für Zuständigkeiten fehlt die Arbeitskreisfreigabe.' using errcode = '42501';
  end if;
  if _rolle not in ('federfuehrung','mitwirkung','bericht') then
    raise exception 'Unbekannte Zuständigkeitsrolle.' using errcode = '22023';
  end if;
  if (_verknuepfung_id is not null) = (_thema_id is not null) then
    raise exception 'Genau eine Verknüpfung oder ein Thema ist erforderlich.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.fraktion_arbeitskreise
    where tenant_id = _tenant_id and id = _arbeitskreis_id
  ) then
    raise exception 'Der Arbeitskreis wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if _verknuepfung_id is not null and not exists (
    select 1 from public.fraktion_arbeitskreis_verknuepfungen
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _verknuepfung_id
  ) then
    raise exception 'Die Verknüpfung gehört nicht zum Arbeitskreis.' using errcode = '42501';
  end if;
  if _thema_id is not null and not exists (
    select 1 from public.fraktion_arbeitskreis_themen
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _thema_id
  ) then
    raise exception 'Das Thema gehört nicht zum Arbeitskreis.' using errcode = '42501';
  end if;
  if not private.fraktion_arbeitskreis_persoenlich_lesbar(_tenant_id, _user_id) then
    raise exception 'Nur aktive Fraktionsmitglieder können zuständig sein.' using errcode = '42501';
  end if;

  if not _active then
    delete from public.fraktion_arbeitskreis_zustaendigkeiten
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id
      and user_id = _user_id and rolle = _rolle
      and verknuepfung_id is not distinct from _verknuepfung_id
      and thema_id is not distinct from _thema_id;
    perform private.fraktion_workspace_audit(
      _tenant_id, _arbeitskreis_id, 'arbeitskreis.zustaendigkeit_removed',
      jsonb_build_object('user_id', _user_id, 'rolle', _rolle)
    );
    return;
  end if;

  insert into public.fraktion_arbeitskreis_zustaendigkeiten
    (tenant_id, arbeitskreis_id, verknuepfung_id, thema_id, user_id, rolle, created_by)
  values
    (_tenant_id, _arbeitskreis_id, _verknuepfung_id, _thema_id, _user_id, _rolle, auth.uid())
  on conflict do nothing;

  perform private.fraktion_workspace_audit(
    _tenant_id, _arbeitskreis_id, 'arbeitskreis.zustaendigkeit_set',
    jsonb_build_object('user_id', _user_id, 'rolle', _rolle,
      'verknuepfung_id', _verknuepfung_id, 'thema_id', _thema_id)
  );
end
$$;
revoke all on function public.fraktion_arbeitskreis_zustaendigkeit_set(
  uuid, uuid, uuid, text, uuid, uuid, boolean
) from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_zustaendigkeit_set(
  uuid, uuid, uuid, text, uuid, uuid, boolean
) to authenticated;

create function public.fraktion_arbeitskreis_frist_save(
  _tenant_id uuid,
  _arbeitskreis_id uuid,
  _bezeichnung text,
  _frist_art text,
  _faellig_am date,
  _verantwortlich_user_id uuid default null,
  _notiz text default null,
  _verknuepfung_id uuid default null,
  _thema_id uuid default null,
  _id uuid default null
) returns uuid language plpgsql security definer
set search_path = pg_catalog, public as $$
declare saved_id uuid;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.deadlines'
  ) then
    raise exception 'Für Fristen fehlt die Arbeitskreisfreigabe.' using errcode = '42501';
  end if;
  if _bezeichnung is null or length(btrim(_bezeichnung)) not between 1 and 200 then
    raise exception 'Die Frist braucht eine Bezeichnung mit 1 bis 200 Zeichen.' using errcode = '22023';
  end if;
  if _frist_art not in ('stellungnahme','ausschuss','kabinett','parlament','sonstiges') then
    raise exception 'Unbekannte Fristart.' using errcode = '22023';
  end if;
  if _faellig_am is null then
    raise exception 'Ein Fälligkeitsdatum ist erforderlich.' using errcode = '22023';
  end if;
  if _notiz is not null and length(btrim(_notiz)) > 4000 then
    raise exception 'Die Notiz ist zu lang.' using errcode = '22023';
  end if;
  if (_verknuepfung_id is not null) = (_thema_id is not null) then
    raise exception 'Genau eine Verknüpfung oder ein Thema ist erforderlich.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.fraktion_arbeitskreise
    where tenant_id = _tenant_id and id = _arbeitskreis_id
  ) then
    raise exception 'Der Arbeitskreis wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if _verknuepfung_id is not null and not exists (
    select 1 from public.fraktion_arbeitskreis_verknuepfungen
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _verknuepfung_id
  ) then
    raise exception 'Die Verknüpfung gehört nicht zum Arbeitskreis.' using errcode = '42501';
  end if;
  if _thema_id is not null and not exists (
    select 1 from public.fraktion_arbeitskreis_themen
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _thema_id
  ) then
    raise exception 'Das Thema gehört nicht zum Arbeitskreis.' using errcode = '42501';
  end if;
  if _verantwortlich_user_id is not null
     and not private.fraktion_arbeitskreis_persoenlich_lesbar(
       _tenant_id, _verantwortlich_user_id) then
    raise exception 'Die verantwortliche Person ist kein aktives Fraktionsmitglied.'
      using errcode = '42501';
  end if;

  if _id is null then
    insert into public.fraktion_arbeitskreis_fristen
      (tenant_id, arbeitskreis_id, verknuepfung_id, thema_id, bezeichnung, frist_art,
       faellig_am, verantwortlich_user_id, notiz, created_by)
    values
      (_tenant_id, _arbeitskreis_id, _verknuepfung_id, _thema_id, btrim(_bezeichnung),
       _frist_art, _faellig_am, _verantwortlich_user_id,
       nullif(btrim(coalesce(_notiz, '')), ''), auth.uid())
    returning id into saved_id;
  else
    update public.fraktion_arbeitskreis_fristen
    set bezeichnung = btrim(_bezeichnung),
        frist_art = _frist_art,
        faellig_am = _faellig_am,
        verantwortlich_user_id = _verantwortlich_user_id,
        notiz = nullif(btrim(coalesce(_notiz, '')), ''),
        verknuepfung_id = _verknuepfung_id,
        thema_id = _thema_id,
        updated_at = now()
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _id
    returning id into saved_id;
    if saved_id is null then
      raise exception 'Die Frist wurde nicht gefunden.' using errcode = 'P0002';
    end if;
  end if;

  perform private.fraktion_workspace_audit(
    _tenant_id, _arbeitskreis_id, 'arbeitskreis.frist_saved',
    jsonb_build_object('frist_id', saved_id, 'frist_art', _frist_art,
      'faellig_am', _faellig_am)
  );
  return saved_id;
end
$$;
revoke all on function public.fraktion_arbeitskreis_frist_save(
  uuid, uuid, text, text, date, uuid, text, uuid, uuid, uuid
) from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_frist_save(
  uuid, uuid, text, text, date, uuid, text, uuid, uuid, uuid
) to authenticated;

create function public.fraktion_arbeitskreis_frist_erledigen(
  _tenant_id uuid,
  _arbeitskreis_id uuid,
  _id uuid,
  _erledigt_am date default current_date
) returns void language plpgsql security definer
set search_path = pg_catalog, public as $$
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.deadlines'
  ) then
    raise exception 'Für Fristen fehlt die Arbeitskreisfreigabe.' using errcode = '42501';
  end if;
  update public.fraktion_arbeitskreis_fristen
  set erledigt_am = coalesce(_erledigt_am, current_date),
      updated_at = now()
  where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _id;
  if not found then
    raise exception 'Die Frist wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  perform private.fraktion_workspace_audit(
    _tenant_id, _arbeitskreis_id, 'arbeitskreis.frist_done',
    jsonb_build_object('frist_id', _id)
  );
end
$$;
revoke all on function public.fraktion_arbeitskreis_frist_erledigen(uuid, uuid, uuid, date)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_frist_erledigen(uuid, uuid, uuid, date)
  to authenticated;

-- Persönliche Wiedervorlagen: genau eine Person, nie für andere lesbar.
create function public.fraktion_arbeitskreis_wiedervorlage_set(
  _tenant_id uuid,
  _arbeitskreis_id uuid,
  _faellig_am date,
  _notiz text default null,
  _verknuepfung_id uuid default null,
  _thema_id uuid default null,
  _id uuid default null
) returns uuid language plpgsql security definer
set search_path = pg_catalog, public as $$
declare saved_id uuid;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.wiedervorlagen'
  ) then
    raise exception 'Nur aktive Fraktionsmitglieder führen persönliche Wiedervorlagen.'
      using errcode = '42501';
  end if;
  if _faellig_am is null then
    raise exception 'Ein Fälligkeitsdatum ist erforderlich.' using errcode = '22023';
  end if;
  if _notiz is not null and length(btrim(_notiz)) > 4000 then
    raise exception 'Die Notiz ist zu lang.' using errcode = '22023';
  end if;
  if (_verknuepfung_id is not null) = (_thema_id is not null) then
    raise exception 'Genau eine Verknüpfung oder ein Thema ist erforderlich.' using errcode = '22023';
  end if;
  if _verknuepfung_id is not null and not exists (
    select 1 from public.fraktion_arbeitskreis_verknuepfungen
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _verknuepfung_id
  ) then
    raise exception 'Die Verknüpfung gehört nicht zum Arbeitskreis.' using errcode = '42501';
  end if;
  if _thema_id is not null and not exists (
    select 1 from public.fraktion_arbeitskreis_themen
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id and id = _thema_id
  ) then
    raise exception 'Das Thema gehört nicht zum Arbeitskreis.' using errcode = '42501';
  end if;

  if _id is null then
    insert into public.fraktion_arbeitskreis_wiedervorlagen
      (tenant_id, arbeitskreis_id, user_id, verknuepfung_id, thema_id,
       faellig_am, notiz)
    values
      (_tenant_id, _arbeitskreis_id, auth.uid(), _verknuepfung_id, _thema_id,
       _faellig_am, nullif(btrim(coalesce(_notiz, '')), ''))
    returning id into saved_id;
  else
    update public.fraktion_arbeitskreis_wiedervorlagen
    set faellig_am = _faellig_am,
        notiz = nullif(btrim(coalesce(_notiz, '')), ''),
        verknuepfung_id = _verknuepfung_id,
        thema_id = _thema_id,
        updated_at = now()
    where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id
      and id = _id and user_id = auth.uid()
    returning id into saved_id;
    if saved_id is null then
      raise exception 'Die persönliche Wiedervorlage wurde nicht gefunden.' using errcode = 'P0002';
    end if;
  end if;

  perform private.fraktion_workspace_audit(
    _tenant_id, _arbeitskreis_id, 'arbeitskreis.wiedervorlage_set',
    jsonb_build_object('wiedervorlage_id', saved_id, 'faellig_am', _faellig_am)
  );
  return saved_id;
end
$$;
revoke all on function public.fraktion_arbeitskreis_wiedervorlage_set(
  uuid, uuid, date, text, uuid, uuid, uuid
) from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_wiedervorlage_set(
  uuid, uuid, date, text, uuid, uuid, uuid
) to authenticated;

create function public.fraktion_arbeitskreis_wiedervorlage_erledigen(
  _tenant_id uuid,
  _arbeitskreis_id uuid,
  _id uuid,
  _erledigt boolean default true
) returns void language plpgsql security definer
set search_path = pg_catalog, public as $$
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.arbeitskreise.wiedervorlagen'
  ) then
    raise exception 'Nur aktive Fraktionsmitglieder führen persönliche Wiedervorlagen.'
      using errcode = '42501';
  end if;
  update public.fraktion_arbeitskreis_wiedervorlagen
  set erledigt_am = case when _erledigt then current_date else null end,
      updated_at = now()
  where tenant_id = _tenant_id and arbeitskreis_id = _arbeitskreis_id
    and id = _id and user_id = auth.uid();
  if not found then
    raise exception 'Die persönliche Wiedervorlage wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  perform private.fraktion_workspace_audit(
    _tenant_id, _arbeitskreis_id, 'arbeitskreis.wiedervorlage_done',
    jsonb_build_object('wiedervorlage_id', _id, 'erledigt', _erledigt)
  );
end
$$;
revoke all on function public.fraktion_arbeitskreis_wiedervorlage_erledigen(uuid, uuid, uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_arbeitskreis_wiedervorlage_erledigen(uuid, uuid, uuid, boolean)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Leseprojektion
-- ---------------------------------------------------------------------------

create or replace function public.fraktion_arbeitskreis_overview(_tenant_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog as $$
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
        ), '[]'::jsonb),
        -- Nur Ziele, die die handelnde Person weiterhin lesen darf.
        'verknuepfungen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', v.id,
            'ziel_art', v.ziel_art,
            'ziel_id', v.ziel_id,
            'ziel_key', v.ziel_key,
            'bezeichnung', v.bezeichnung,
            'notiz', v.notiz,
            'created_at', v.created_at,
            'erstellt_von', v.created_by
          ) order by v.ziel_art, v.bezeichnung)
          from public.fraktion_arbeitskreis_verknuepfungen v
          where v.tenant_id = k.tenant_id and v.arbeitskreis_id = k.id
            and private.fraktion_arbeitskreis_ziel_lesbar(
              k.tenant_id, v.ziel_art, v.ziel_id, v.ziel_key, auth.uid())
        ), '[]'::jsonb),
        'zustaendigkeiten', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', z.id,
            'user_id', z.user_id,
            'rolle', z.rolle,
            'verknuepfung_id', z.verknuepfung_id,
            'thema_id', z.thema_id
          ) order by z.rolle, z.user_id)
          from public.fraktion_arbeitskreis_zustaendigkeiten z
          where z.tenant_id = k.tenant_id and z.arbeitskreis_id = k.id
        ), '[]'::jsonb),
        -- Parlamentarische Fristen gehören dem Arbeitskreis.
        'fristen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', f.id,
            'bezeichnung', f.bezeichnung,
            'frist_art', f.frist_art,
            'faellig_am', f.faellig_am,
            'verantwortlich_user_id', f.verantwortlich_user_id,
            'notiz', f.notiz,
            'erledigt_am', f.erledigt_am,
            'verknuepfung_id', f.verknuepfung_id,
            'thema_id', f.thema_id,
            'ueberfaellig', f.erledigt_am is null and f.faellig_am < current_date
          ) order by f.erledigt_am nulls first, f.faellig_am)
          from public.fraktion_arbeitskreis_fristen f
          where f.tenant_id = k.tenant_id and f.arbeitskreis_id = k.id
        ), '[]'::jsonb),
        -- Persönliche Wiedervorlagen werden ausschließlich der Person geliefert.
        'wiedervorlagen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', w.id,
            'faellig_am', w.faellig_am,
            'notiz', w.notiz,
            'erledigt_am', w.erledigt_am,
            'verknuepfung_id', w.verknuepfung_id,
            'thema_id', w.thema_id,
            'ueberfaellig', w.erledigt_am is null and w.faellig_am < current_date
          ) order by w.faellig_am)
          from public.fraktion_arbeitskreis_wiedervorlagen w
          where w.tenant_id = k.tenant_id and w.arbeitskreis_id = k.id
            and w.user_id = auth.uid()
        ), '[]'::jsonb)
      ) order by k.is_active desc, k.name)
      from public.fraktion_arbeitskreise k
      where k.tenant_id = _tenant_id
    ), '[]'::jsonb),
    -- Arbeitskreisübergreifende persönliche Wiedervorlagen.
    'meine_wiedervorlagen', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id,
        'arbeitskreis_id', w.arbeitskreis_id,
        'arbeitskreis_name', k.name,
        'faellig_am', w.faellig_am,
        'notiz', w.notiz,
        'erledigt_am', w.erledigt_am,
        'ueberfaellig', w.erledigt_am is null and w.faellig_am < current_date
      ) order by w.faellig_am)
      from public.fraktion_arbeitskreis_wiedervorlagen w
      join public.fraktion_arbeitskreise k
        on k.tenant_id = w.tenant_id and k.id = w.arbeitskreis_id
      where w.tenant_id = _tenant_id and w.user_id = auth.uid()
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
