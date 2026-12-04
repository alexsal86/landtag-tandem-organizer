-- Strukturierte parlamentarische Fachvermerke der Fraktion.
--
-- Fachvermerke bauen ausschließlich auf dem vorhandenen Wissens- und
-- Dossiersystem auf: Sie verweisen auf Dossiers, Dossiereinträge,
-- Wissensdokumente, Wissensfragen, Normen, Entscheidungen und Aufgaben, statt
-- einen zweiten Wissensbestand zu führen. Ein Fachvermerk hat genau eine Art:
--
--   normkommentar   – Kommentar zu einer bestimmten Norm
--   bewertung       – interne fachliche Bewertung
--   position        – politische Position der Fraktion
--   empfehlung      – Handlungsempfehlung
--   argumentation   – Argumentationsbaustein für Büros
--   veroeffentlichung – freigegebene Veröffentlichung
--
-- Jede Änderung erzeugt eine neue, unveränderliche Fassung. Fassungen tragen
-- Quellenbezüge. Die fachliche Prüfung ist personengetrennt: Wer eine Fassung
-- erstellt hat, kann sie nicht selbst freigeben. Freigaben an Büros sind
-- ausdrücklich, auf eine Fassung und ein aktives Büro begrenzt und widerrufbar.
-- Erst eine aktive Freigabe erlaubt die ausdrückliche Übernahme eines
-- Argumentationsbausteins in Brief, Rede oder redaktionellen Inhalt; die
-- Übernahme speichert die Herkunft als Snapshot und verändert den Zielinhalt
-- nicht. Es gibt keinen direkten Tabellenzugriff.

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
      'fraktion.arbeitskreise.deadlines','fraktion.arbeitskreise.wiedervorlagen',
      'fraktion.fachvermerke.read'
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
      'fraktion.arbeitskreise.links','fraktion.arbeitskreise.responsibilities',
      'fraktion.fachvermerke.write','fraktion.fachvermerke.review',
      'fraktion.fachvermerke.release'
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
  'fraktion.fachvermerke.read','fraktion.fachvermerke.write',
  'fraktion.fachvermerke.review','fraktion.fachvermerke.release'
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
    'fraktion.tasks.read','fraktion.law.read','fraktion.knowledge.read',
    'fraktion.fachvermerke.read','fraktion.fachvermerke.write',
    'fraktion.fachvermerke.review','fraktion.fachvermerke.release'
  ]) as action_key
  on conflict (tenant_id, action_key) do nothing;
  return new;
end
$$;
revoke all on function private.seed_fraktion_workspace_actions()
  from public, anon, authenticated, service_role;

insert into public.action_permissions (tenant_id, action_key, allowed_roles)
select t.id, action_key, allowed.roles
from public.tenants t
cross join (values
  ('office.fachvermerke.read', array['abgeordneter','bueroleitung','mitarbeiter','praktikant']::public.app_role[]),
  ('office.fachvermerke.adopt', array['abgeordneter','bueroleitung','mitarbeiter']::public.app_role[])
) as allowed(action_key, roles)
where t.tenant_type = 'buero'
on conflict (tenant_id, action_key) do nothing;

create or replace function private.seed_office_fachvermerk_actions()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  insert into public.action_permissions (tenant_id, action_key, allowed_roles)
  values
    (new.id, 'office.fachvermerke.read', array['abgeordneter','bueroleitung','mitarbeiter','praktikant']::public.app_role[]),
    (new.id, 'office.fachvermerke.adopt', array['abgeordneter','bueroleitung','mitarbeiter']::public.app_role[])
  on conflict (tenant_id, action_key) do nothing;
  return new;
end
$$;
revoke all on function private.seed_office_fachvermerk_actions()
  from public, anon, authenticated, service_role;
create trigger seed_office_fachvermerk_actions after insert on public.tenants
  for each row when (new.tenant_type = 'buero')
  execute function private.seed_office_fachvermerk_actions();

-- ---------------------------------------------------------------------------
-- 2. Tabellen
-- ---------------------------------------------------------------------------

create table public.fraktion_fachvermerke (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  art text not null,
  titel text not null,
  zusammenfassung text,
  dossier_id uuid references public.dossiers(id) on delete set null,
  act_id uuid references public.legal_acts(id) on delete set null,
  provision_id uuid,
  status text not null default 'entwurf',
  aktuelle_version integer not null default 0,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fraktion_fachvermerk_art_check
    check (art in ('normkommentar','bewertung','position','empfehlung','argumentation','veroeffentlichung')),
  constraint fraktion_fachvermerk_status_check
    check (status in ('entwurf','pruefung','freigegeben','veroeffentlicht','archiviert')),
  constraint fraktion_fachvermerk_titel_check
    check (length(btrim(titel)) between 1 and 200 and titel !~ '[[:cntrl:]&&[^\n\t]]'),
  constraint fraktion_fachvermerk_zusammenfassung_check
    check (zusammenfassung is null
      or length(btrim(zusammenfassung)) between 1 and 2000),
  constraint fraktion_fachvermerk_version_check check (aktuelle_version >= 0),
  constraint fraktion_fachvermerk_norm_check
    check (art <> 'normkommentar' or (act_id is not null and provision_id is not null)),
  constraint fraktion_fachvermerk_provision_check
    check (provision_id is null or act_id is not null),
  constraint fraktion_fachvermerk_scope_key unique (tenant_id, id)
);
create index fraktion_fachvermerk_status_idx
  on public.fraktion_fachvermerke (tenant_id, status, updated_at desc);

alter table public.fraktion_fachvermerke
  add constraint fraktion_fachvermerk_provision_fkey
  foreign key (act_id, provision_id)
  references public.legal_provisions(act_id, id) on delete set null;

create table public.fraktion_fachvermerk_versionen (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  vermerk_id uuid not null,
  version integer not null,
  titel text not null,
  body text not null,
  aenderung text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint fraktion_fachvermerk_version_nummer_check check (version >= 1),
  constraint fraktion_fachvermerk_version_body_check
    check (length(btrim(body)) between 1 and 20000
      and translate(body, E'\n\r\t', '') !~ '[[:cntrl:]]'),
  constraint fraktion_fachvermerk_version_aenderung_check
    check (aenderung is null or length(btrim(aenderung)) between 1 and 1000),
  constraint fraktion_fachvermerk_version_key unique (vermerk_id, version),
  constraint fraktion_fachvermerk_version_scope_key unique (tenant_id, id),
  constraint fraktion_fachvermerk_version_vermerk_fkey
    foreign key (tenant_id, vermerk_id)
    references public.fraktion_fachvermerke (tenant_id, id) on delete cascade
);
create index fraktion_fachvermerk_version_vermerk_idx
  on public.fraktion_fachvermerk_versionen (tenant_id, vermerk_id, version desc);

create table public.fraktion_fachvermerk_quellen (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  vermerk_id uuid not null,
  version_id uuid not null,
  art text not null,
  ref_id uuid,
  extern_url text,
  label text not null,
  locator text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint fraktion_fachvermerk_quelle_art_check
    check (art in ('norm','dossier','dossier_eintrag','wissensdokument','wissensfrage','entscheidung','aufgabe','extern')),
  constraint fraktion_fachvermerk_quelle_ziel_check
    check ((ref_id is not null) <> (extern_url is not null)),
  constraint fraktion_fachvermerk_quelle_extern_check
    check (extern_url is null or extern_url ~ '^https?://[^[:space:]]+$'),
  constraint fraktion_fachvermerk_quelle_label_check
    check (length(btrim(label)) between 1 and 300),
  constraint fraktion_fachvermerk_quelle_locator_check
    check (locator is null or length(btrim(locator)) between 1 and 300),
  constraint fraktion_fachvermerk_quelle_version_fkey
    foreign key (tenant_id, version_id)
    references public.fraktion_fachvermerk_versionen (tenant_id, id) on delete cascade,
  constraint fraktion_fachvermerk_quelle_scope_key unique (tenant_id, id)
);
create unique index fraktion_fachvermerk_quelle_ref_key
  on public.fraktion_fachvermerk_quellen (version_id, art, ref_id)
  where ref_id is not null;
create unique index fraktion_fachvermerk_quelle_url_key
  on public.fraktion_fachvermerk_quellen (version_id, extern_url)
  where extern_url is not null;

create table public.fraktion_fachvermerk_pruefungen (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  vermerk_id uuid not null,
  version_id uuid not null,
  ergebnis text not null,
  hinweis text,
  geprueft_von uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint fraktion_fachvermerk_pruefung_ergebnis_check
    check (ergebnis in ('freigegeben','aenderungen','abgelehnt')),
  constraint fraktion_fachvermerk_pruefung_hinweis_check
    check (hinweis is null or length(btrim(hinweis)) between 1 and 2000),
  constraint fraktion_fachvermerk_pruefung_key unique (version_id, geprueft_von),
  constraint fraktion_fachvermerk_pruefung_scope_key unique (tenant_id, id),
  constraint fraktion_fachvermerk_pruefung_version_fkey
    foreign key (tenant_id, version_id)
    references public.fraktion_fachvermerk_versionen (tenant_id, id) on delete cascade
);

create table public.fraktion_fachvermerk_freigaben (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  vermerk_id uuid not null,
  version_id uuid not null,
  empfaenger_tenant_id uuid not null references public.tenants(id) on delete cascade,
  notiz text,
  freigegeben_von uuid not null references auth.users(id),
  freigegeben_am timestamptz not null default now(),
  widerrufen_von uuid references auth.users(id),
  widerrufen_am timestamptz,
  widerrufsgrund text,
  constraint fraktion_fachvermerk_freigabe_notiz_check
    check (notiz is null or length(btrim(notiz)) between 1 and 1000),
  constraint fraktion_fachvermerk_freigabe_widerruf_check
    check ((widerrufen_am is null) = (widerrufsgrund is null)),
  constraint fraktion_fachvermerk_freigabe_scope_key unique (tenant_id, id),
  constraint fraktion_fachvermerk_freigabe_version_fkey
    foreign key (tenant_id, version_id)
    references public.fraktion_fachvermerk_versionen (tenant_id, id) on delete cascade
);
create unique index fraktion_fachvermerk_freigabe_active_key
  on public.fraktion_fachvermerk_freigaben (vermerk_id, version_id, empfaenger_tenant_id)
  where widerrufen_am is null;
create index fraktion_fachvermerk_freigabe_empfaenger_idx
  on public.fraktion_fachvermerk_freigaben (empfaenger_tenant_id, freigegeben_am desc);

create table public.fraktion_fachvermerk_uebernahmen (
  id uuid primary key default gen_random_uuid(),
  freigabe_id uuid not null references public.fraktion_fachvermerk_freigaben(id) on delete cascade,
  vermerk_id uuid not null,
  version_id uuid not null,
  fraktion_tenant_id uuid not null references public.tenants(id) on delete cascade,
  buero_tenant_id uuid not null references public.tenants(id) on delete cascade,
  ziel_art text not null,
  ziel_id uuid not null,
  herkunft jsonb not null,
  uebernommen_von uuid not null references auth.users(id),
  uebernommen_am timestamptz not null default now(),
  constraint fraktion_fachvermerk_uebernahme_ziel_check
    check (ziel_art in ('brief','rede','redaktionell')),
  constraint fraktion_fachvermerk_uebernahme_key unique (freigabe_id, ziel_art, ziel_id)
);
create index fraktion_fachvermerk_uebernahme_buero_idx
  on public.fraktion_fachvermerk_uebernahmen (buero_tenant_id, uebernommen_am desc);
create index fraktion_fachvermerk_uebernahme_fraktion_idx
  on public.fraktion_fachvermerk_uebernahmen (fraktion_tenant_id, vermerk_id);

alter table public.fraktion_fachvermerke enable row level security;
alter table public.fraktion_fachvermerk_versionen enable row level security;
alter table public.fraktion_fachvermerk_quellen enable row level security;
alter table public.fraktion_fachvermerk_pruefungen enable row level security;
alter table public.fraktion_fachvermerk_freigaben enable row level security;
alter table public.fraktion_fachvermerk_uebernahmen enable row level security;
revoke all on public.fraktion_fachvermerke from public, anon, authenticated, service_role;
revoke all on public.fraktion_fachvermerk_versionen from public, anon, authenticated, service_role;
revoke all on public.fraktion_fachvermerk_quellen from public, anon, authenticated, service_role;
revoke all on public.fraktion_fachvermerk_pruefungen from public, anon, authenticated, service_role;
revoke all on public.fraktion_fachvermerk_freigaben from public, anon, authenticated, service_role;
revoke all on public.fraktion_fachvermerk_uebernahmen from public, anon, authenticated, service_role;

drop trigger if exists trg_fraktion_fachvermerke_updated_at on public.fraktion_fachvermerke;
create trigger trg_fraktion_fachvermerke_updated_at
  before update on public.fraktion_fachvermerke
  for each row execute function public.update_updated_at_column();

-- Fassungen sind unveränderlich; Korrekturen erzeugen eine neue Fassung.
create or replace function private.fraktion_fachvermerk_version_guard()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  raise exception 'Fassungen sind unveränderlich; bitte eine neue Fassung anlegen.'
    using errcode = '40001';
end
$$;
create trigger guard_fraktion_fachvermerk_version
  before update on public.fraktion_fachvermerk_versionen
  for each row execute function private.fraktion_fachvermerk_version_guard();

create or replace function private.fraktion_fachvermerk_freigabe_guard()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if new.vermerk_id <> old.vermerk_id
     or new.version_id <> old.version_id
     or new.empfaenger_tenant_id <> old.empfaenger_tenant_id
     or new.freigegeben_von <> old.freigegeben_von
     or new.freigegeben_am <> old.freigegeben_am then
    raise exception 'Freigabe, Fassung und Empfänger sind unveränderlich.' using errcode = '40001';
  end if;
  if old.widerrufen_am is not null and new.widerrufen_am is null then
    raise exception 'Ein Widerruf kann nicht zurückgenommen werden.' using errcode = '40001';
  end if;
  return new;
end
$$;
create trigger guard_fraktion_fachvermerk_freigabe
  before update on public.fraktion_fachvermerk_freigaben
  for each row execute function private.fraktion_fachvermerk_freigabe_guard();

create or replace function private.fraktion_fachvermerk_uebernahme_guard()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  raise exception 'Übernahmen sind unveränderlich.' using errcode = '40001';
end
$$;
create trigger guard_fraktion_fachvermerk_uebernahme
  before update on public.fraktion_fachvermerk_uebernahmen
  for each row execute function private.fraktion_fachvermerk_uebernahme_guard();

-- ---------------------------------------------------------------------------
-- 3. Zugriffs- und Sichtbarkeitshelfer
-- ---------------------------------------------------------------------------

create or replace function private.fraktion_fachvermerk_lesbar(
  p_tenant uuid, p_user uuid
) returns boolean language sql stable security definer
set search_path = pg_catalog as $$
  select private.fraktion_workspace_allowed(
    p_tenant, p_user, 'fraktion.fachvermerke.read'
  )
$$;
revoke all on function private.fraktion_fachvermerk_lesbar(uuid, uuid)
  from public, anon, authenticated, service_role;

create or replace function private.buero_fachvermerk_allowed(
  p_buero uuid, p_user uuid, p_action text
) returns boolean language sql stable security definer
set search_path = pg_catalog as $$
  select p_user is not null
    and auth.uid() is not null
    and exists (
      select 1
      from public.user_tenant_memberships m
      join public.tenants t on t.id = m.tenant_id
      join public.action_permissions ap
        on ap.tenant_id = m.tenant_id and ap.action_key = p_action
      where m.user_id = p_user and m.tenant_id = p_buero
        and m.is_active and t.is_active and t.tenant_type = 'buero'
        and public.tenant_role_matches_type(m.role, t.tenant_type)
        and m.role::text = any(ap.allowed_roles::text[])
    )
    and (
      coalesce(auth.role(), '') = 'service_role'
      or nullif(current_setting('request.method', true), '') is null
      or coalesce(
        lower(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-tenant-id'),
        ''
      ) = p_buero::text
    )
$$;
revoke all on function private.buero_fachvermerk_allowed(uuid, uuid, text)
  from public, anon, authenticated, service_role;

create or replace function private.fraktion_fachvermerk_quellenart_lesbar(
  p_tenant uuid, p_art text, p_ref uuid, p_url text
) returns boolean language plpgsql stable security definer
set search_path = pg_catalog as $$
declare v_found boolean := false;
begin
  case p_art
    when 'norm' then
      select exists (select 1 from public.legal_provisions where id = p_ref) into v_found;
    when 'dossier' then
      select exists (select 1 from public.dossiers where id = p_ref and tenant_id = p_tenant) into v_found;
    when 'dossier_eintrag' then
      select exists (select 1 from public.dossier_entries where id = p_ref and tenant_id = p_tenant) into v_found;
    when 'wissensdokument' then
      select exists (select 1 from public.knowledge_documents where id = p_ref and tenant_id = p_tenant) into v_found;
    when 'wissensfrage' then
      select exists (select 1 from public.knowledge_questions where id = p_ref and tenant_id = p_tenant) into v_found;
    when 'entscheidung' then
      v_found := public.can_access_decision(p_ref, auth.uid());
    when 'aufgabe' then
      select exists (select 1 from public.tasks where id = p_ref and tenant_id = p_tenant) into v_found;
    when 'extern' then
      v_found := p_url ~ '^https?://[^[:space:]]+$';
    else
      v_found := false;
  end case;
  return coalesce(v_found, false);
end
$$;
revoke all on function private.fraktion_fachvermerk_quellenart_lesbar(uuid, text, uuid, text)
  from public, anon, authenticated, service_role;

create or replace function private.fraktion_fachvermerk_aktuelle_fassung(p_vermerk uuid)
returns record language sql stable security definer set search_path = pg_catalog as $$
  select v.*
  from public.fraktion_fachvermerk_versionen v
  join public.fraktion_fachvermerke f
    on f.tenant_id = v.tenant_id and f.id = v.vermerk_id
   and f.aktuelle_version = v.version
  where v.vermerk_id = p_vermerk
$$;
revoke all on function private.fraktion_fachvermerk_aktuelle_fassung(uuid)
  from public, anon, authenticated, service_role;

create or replace function private.fraktion_fachvermerk_freigabefaehig(p_vermerk uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select exists (
    select 1
    from public.fraktion_fachvermerke f
    join public.fraktion_fachvermerk_versionen v
      on v.tenant_id = f.tenant_id and v.vermerk_id = f.id
     and v.version = f.aktuelle_version
    join public.fraktion_fachvermerk_pruefungen p
      on p.version_id = v.id and p.ergebnis = 'freigegeben'
    where f.id = p_vermerk
      and f.status in ('freigegeben','veroeffentlicht')
  )
$$;
revoke all on function private.fraktion_fachvermerk_freigabefaehig(uuid)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Schreibende Fraktions-RPCs
-- ---------------------------------------------------------------------------

create function public.fraktion_fachvermerk_save(
  _tenant_id uuid,
  _art text,
  _titel text,
  _zusammenfassung text default null,
  _dossier_id uuid default null,
  _act_id uuid default null,
  _provision_id uuid default null,
  _id uuid default null
) returns uuid language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  existing public.fraktion_fachvermerke;
  saved_id uuid;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.fachvermerke.write'
  ) then
    raise exception 'Für Fachvermerke fehlt die Schreibfreigabe.' using errcode = '42501';
  end if;
  if _art not in ('normkommentar','bewertung','position','empfehlung','argumentation','veroeffentlichung') then
    raise exception 'Unbekannte Art des Fachvermerks.' using errcode = '22023';
  end if;
  if _titel is null or length(btrim(_titel)) not between 1 and 200 then
    raise exception 'Der Titel muss 1 bis 200 Zeichen lang sein.' using errcode = '22023';
  end if;
  if _zusammenfassung is not null and length(btrim(_zusammenfassung)) > 2000 then
    raise exception 'Die Zusammenfassung ist zu lang.' using errcode = '22023';
  end if;
  if _dossier_id is not null and not exists (
    select 1 from public.dossiers where id = _dossier_id and tenant_id = _tenant_id
  ) then
    raise exception 'Das Dossier gehört nicht zum Fraktionsmandanten.' using errcode = '42501';
  end if;
  if _provision_id is not null then
    if _act_id is null then
      raise exception 'Eine Norm braucht ihre Rechtsvorschrift.' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.legal_provisions where id = _provision_id and act_id = _act_id
    ) then
      raise exception 'Die Norm gehört nicht zur angegebenen Rechtsvorschrift.' using errcode = '22023';
    end if;
  end if;
  if _art = 'normkommentar' and (_act_id is null or _provision_id is null) then
    raise exception 'Ein Normkommentar braucht Rechtsvorschrift und Norm.' using errcode = '22023';
  end if;

  if _id is null then
    insert into public.fraktion_fachvermerke
      (tenant_id, art, titel, zusammenfassung, dossier_id, act_id, provision_id, created_by)
    values
      (_tenant_id, _art, btrim(_titel),
       nullif(btrim(coalesce(_zusammenfassung, '')), ''),
       _dossier_id, _act_id, _provision_id, auth.uid())
    returning id into saved_id;
  else
    select * into existing from public.fraktion_fachvermerke
      where tenant_id = _tenant_id and id = _id for update;
    if existing.id is null then
      raise exception 'Der Fachvermerk wurde nicht gefunden.' using errcode = 'P0002';
    end if;
    if existing.status in ('freigegeben','veroeffentlicht') then
      raise exception 'Freigegebene Fachvermerke bleiben unverändert; bitte eine neue Fassung anlegen.'
        using errcode = '40001';
    end if;
    if existing.art <> _art then
      raise exception 'Die Art eines Fachvermerks ist unveränderlich.' using errcode = '40001';
    end if;
    update public.fraktion_fachvermerke
    set titel = btrim(_titel),
        zusammenfassung = nullif(btrim(coalesce(_zusammenfassung, '')), ''),
        dossier_id = _dossier_id,
        act_id = _act_id,
        provision_id = _provision_id,
        updated_at = now()
    where id = _id
    returning id into saved_id;
  end if;

  perform private.fraktion_workspace_audit(
    _tenant_id, null, 'fraktion.fachvermerk_saved',
    jsonb_build_object('fachvermerk_id', saved_id, 'art', _art)
  );
  return saved_id;
end
$$;
revoke all on function public.fraktion_fachvermerk_save(uuid, text, text, text, uuid, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_fachvermerk_save(uuid, text, text, text, uuid, uuid, uuid, uuid)
  to authenticated;

create function public.fraktion_fachvermerk_version_save(
  _tenant_id uuid,
  _vermerk_id uuid,
  _body text,
  _aenderung text default null,
  _titel text default null
) returns integer language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  vermerk public.fraktion_fachvermerke;
  next_version integer;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.fachvermerke.write'
  ) then
    raise exception 'Für Fachvermerke fehlt die Schreibfreigabe.' using errcode = '42501';
  end if;
  if _body is null or length(btrim(_body)) not between 1 and 20000 then
    raise exception 'Der Fassungstext muss 1 bis 20000 Zeichen lang sein.' using errcode = '22023';
  end if;
  if _aenderung is not null and length(btrim(_aenderung)) > 1000 then
    raise exception 'Der Änderungshinweis ist zu lang.' using errcode = '22023';
  end if;

  select * into vermerk from public.fraktion_fachvermerke
    where tenant_id = _tenant_id and id = _vermerk_id for update;
  if vermerk.id is null then
    raise exception 'Der Fachvermerk wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if vermerk.status = 'archiviert' then
    raise exception 'Archivierte Fachvermerke erhalten keine neue Fassung.' using errcode = '40001';
  end if;

  next_version := vermerk.aktuelle_version + 1;
  insert into public.fraktion_fachvermerk_versionen
    (tenant_id, vermerk_id, version, titel, body, aenderung, created_by)
  values
    (_tenant_id, _vermerk_id, next_version,
     coalesce(nullif(btrim(coalesce(_titel, '')), ''), vermerk.titel),
     btrim(_body), nullif(btrim(coalesce(_aenderung, '')), ''), auth.uid());

  update public.fraktion_fachvermerke
  set aktuelle_version = next_version,
      status = 'entwurf',
      updated_at = now()
  where id = _vermerk_id;

  perform private.fraktion_workspace_audit(
    _tenant_id, null, 'fraktion.fachvermerk_version_saved',
    jsonb_build_object('fachvermerk_id', _vermerk_id, 'version', next_version)
  );
  return next_version;
end
$$;
revoke all on function public.fraktion_fachvermerk_version_save(uuid, uuid, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_fachvermerk_version_save(uuid, uuid, text, text, text)
  to authenticated;

create function public.fraktion_fachvermerk_quelle_save(
  _tenant_id uuid,
  _vermerk_id uuid,
  _art text,
  _label text,
  _ref_id uuid default null,
  _extern_url text default null,
  _locator text default null,
  _id uuid default null
) returns uuid language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  vermerk public.fraktion_fachvermerke;
  fassung uuid;
  saved_id uuid;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.fachvermerke.write'
  ) then
    raise exception 'Für Fachvermerke fehlt die Schreibfreigabe.' using errcode = '42501';
  end if;
  select * into vermerk from public.fraktion_fachvermerke
    where tenant_id = _tenant_id and id = _vermerk_id for update;
  if vermerk.id is null then
    raise exception 'Der Fachvermerk wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if vermerk.aktuelle_version < 1 then
    raise exception 'Quellen brauchen eine Fassung.' using errcode = '22023';
  end if;
  if vermerk.status in ('freigegeben','veroeffentlicht') then
    raise exception 'Quellen freigegebener Fassungen bleiben unverändert; bitte eine neue Fassung anlegen.'
      using errcode = '40001';
  end if;
  if not private.fraktion_fachvermerk_quellenart_lesbar(_tenant_id, _art, _ref_id, _extern_url) then
    raise exception 'Die Quelle gehört nicht zum lesbaren Bestand.' using errcode = '42501';
  end if;
  if _label is null or length(btrim(_label)) not between 1 and 300 then
    raise exception 'Die Quellenangabe muss 1 bis 300 Zeichen lang sein.' using errcode = '22023';
  end if;

  select id into fassung from public.fraktion_fachvermerk_versionen
    where tenant_id = _tenant_id and vermerk_id = _vermerk_id
      and version = vermerk.aktuelle_version;

  if _id is null then
    insert into public.fraktion_fachvermerk_quellen
      (tenant_id, vermerk_id, version_id, art, ref_id, extern_url, label, locator, created_by)
    values
      (_tenant_id, _vermerk_id, fassung, _art, _ref_id, _extern_url,
       btrim(_label), nullif(btrim(coalesce(_locator, '')), ''), auth.uid())
    returning id into saved_id;
  else
    update public.fraktion_fachvermerk_quellen
    set art = _art,
        ref_id = _ref_id,
        extern_url = _extern_url,
        label = btrim(_label),
        locator = nullif(btrim(coalesce(_locator, '')), '')
    where tenant_id = _tenant_id and vermerk_id = _vermerk_id and id = _id
    returning id into saved_id;
    if saved_id is null then
      raise exception 'Die Quelle wurde nicht gefunden.' using errcode = 'P0002';
    end if;
  end if;

  perform private.fraktion_workspace_audit(
    _tenant_id, null, 'fraktion.fachvermerk_quelle_saved',
    jsonb_build_object('fachvermerk_id', _vermerk_id, 'quelle_id', saved_id, 'art', _art)
  );
  return saved_id;
end
$$;
revoke all on function public.fraktion_fachvermerk_quelle_save(uuid, uuid, text, text, uuid, text, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_fachvermerk_quelle_save(uuid, uuid, text, text, uuid, text, text, uuid)
  to authenticated;

create function public.fraktion_fachvermerk_quelle_delete(
  _tenant_id uuid, _vermerk_id uuid, _id uuid
) returns void language plpgsql security definer
set search_path = pg_catalog, public as $$
declare vermerk public.fraktion_fachvermerke;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.fachvermerke.write'
  ) then
    raise exception 'Für Fachvermerke fehlt die Schreibfreigabe.' using errcode = '42501';
  end if;
  select * into vermerk from public.fraktion_fachvermerke
    where tenant_id = _tenant_id and id = _vermerk_id for update;
  if vermerk.id is null then
    raise exception 'Der Fachvermerk wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if vermerk.status in ('freigegeben','veroeffentlicht') then
    raise exception 'Quellen freigegebener Fassungen bleiben unverändert.' using errcode = '40001';
  end if;
  delete from public.fraktion_fachvermerk_quellen
  where tenant_id = _tenant_id and vermerk_id = _vermerk_id and id = _id;
  if not found then
    raise exception 'Die Quelle wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  perform private.fraktion_workspace_audit(
    _tenant_id, null, 'fraktion.fachvermerk_quelle_deleted',
    jsonb_build_object('fachvermerk_id', _vermerk_id, 'quelle_id', _id)
  );
end
$$;
revoke all on function public.fraktion_fachvermerk_quelle_delete(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_fachvermerk_quelle_delete(uuid, uuid, uuid)
  to authenticated;

create function public.fraktion_fachvermerk_pruefen(
  _tenant_id uuid,
  _vermerk_id uuid,
  _ergebnis text,
  _hinweis text default null
) returns uuid language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  vermerk public.fraktion_fachvermerke;
  fassung public.fraktion_fachvermerk_versionen;
  saved_id uuid;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.fachvermerke.review'
  ) then
    raise exception 'Für die fachliche Prüfung fehlt die Freigabe.' using errcode = '42501';
  end if;
  if _ergebnis not in ('freigegeben','aenderungen','abgelehnt') then
    raise exception 'Unbekanntes Prüfergebnis.' using errcode = '22023';
  end if;
  if _ergebnis <> 'freigegeben' and (_hinweis is null or length(btrim(_hinweis)) = 0) then
    raise exception 'Änderungswünsche und Ablehnungen brauchen eine Begründung.' using errcode = '22023';
  end if;
  if _hinweis is not null and length(btrim(_hinweis)) > 2000 then
    raise exception 'Der Prüfhinweis ist zu lang.' using errcode = '22023';
  end if;

  select * into vermerk from public.fraktion_fachvermerke
    where tenant_id = _tenant_id and id = _vermerk_id for update;
  if vermerk.id is null then
    raise exception 'Der Fachvermerk wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if vermerk.aktuelle_version < 1 then
    raise exception 'Es gibt noch keine Fassung zur Prüfung.' using errcode = '22023';
  end if;

  select * into fassung from public.fraktion_fachvermerk_versionen
    where tenant_id = _tenant_id and vermerk_id = _vermerk_id
      and version = vermerk.aktuelle_version;
  if fassung.created_by = auth.uid() then
    raise exception 'Die eigene Fassung kann nicht selbst geprüft werden.' using errcode = '42501';
  end if;

  insert into public.fraktion_fachvermerk_pruefungen
    (tenant_id, vermerk_id, version_id, ergebnis, hinweis, geprueft_von)
  values
    (_tenant_id, _vermerk_id, fassung.id, _ergebnis,
     nullif(btrim(coalesce(_hinweis, '')), ''), auth.uid())
  returning id into saved_id;

  update public.fraktion_fachvermerke
  set status = case
        when _ergebnis = 'freigegeben' then 'freigegeben'
        else 'entwurf'
      end,
      updated_at = now()
  where id = _vermerk_id;

  perform private.fraktion_workspace_audit(
    _tenant_id, null, 'fraktion.fachvermerk_reviewed',
    jsonb_build_object('fachvermerk_id', _vermerk_id, 'version', vermerk.aktuelle_version,
      'ergebnis', _ergebnis)
  );
  return saved_id;
end
$$;
revoke all on function public.fraktion_fachvermerk_pruefen(uuid, uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_fachvermerk_pruefen(uuid, uuid, text, text)
  to authenticated;

create function public.fraktion_fachvermerk_freigeben(
  _tenant_id uuid,
  _vermerk_id uuid,
  _empfaenger_tenant_ids uuid[],
  _notiz text default null
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  vermerk public.fraktion_fachvermerke;
  fassung public.fraktion_fachvermerk_versionen;
  ziel uuid;
  angelegt jsonb := '[]'::jsonb;
  neue_id uuid;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.fachvermerke.release'
  ) then
    raise exception 'Für die Empfängerfreigabe fehlt die Freigabe.' using errcode = '42501';
  end if;
  if _empfaenger_tenant_ids is null or cardinality(_empfaenger_tenant_ids) = 0 then
    raise exception 'Bitte mindestens ein Empfängerbüro wählen.' using errcode = '22023';
  end if;
  if cardinality(_empfaenger_tenant_ids) > 20 then
    raise exception 'Höchstens 20 Empfängerbüros je Freigabe.' using errcode = '22023';
  end if;
  if _notiz is not null and length(btrim(_notiz)) > 1000 then
    raise exception 'Die Freigabenotiz ist zu lang.' using errcode = '22023';
  end if;

  select * into vermerk from public.fraktion_fachvermerke
    where tenant_id = _tenant_id and id = _vermerk_id for update;
  if vermerk.id is null then
    raise exception 'Der Fachvermerk wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if vermerk.art not in ('argumentation','veroeffentlichung') then
    raise exception 'Nur Argumentationsbausteine und Veröffentlichungen werden an Büros freigegeben.'
      using errcode = '22023';
  end if;
  if not private.fraktion_fachvermerk_freigabefaehig(_vermerk_id) then
    raise exception 'Die aktuelle Fassung ist nicht fachlich freigegeben.' using errcode = '22023';
  end if;

  select * into fassung from public.fraktion_fachvermerk_versionen
    where tenant_id = _tenant_id and vermerk_id = _vermerk_id
      and version = vermerk.aktuelle_version;

  for ziel in select distinct unnest(_empfaenger_tenant_ids) loop
    if not exists (
      select 1 from public.fraktion_buero_aktive_links link
      where link.fraktion_tenant_id = _tenant_id and link.buero_tenant_id = ziel
    ) then
      raise exception 'Das Büro ist kein aktiver Empfänger dieser Fraktion.' using errcode = '42501';
    end if;
    if exists (
      select 1 from public.fraktion_fachvermerk_freigaben
      where vermerk_id = _vermerk_id and version_id = fassung.id
        and empfaenger_tenant_id = ziel and widerrufen_am is null
    ) then
      continue;
    end if;
    insert into public.fraktion_fachvermerk_freigaben
      (tenant_id, vermerk_id, version_id, empfaenger_tenant_id, notiz, freigegeben_von)
    values
      (_tenant_id, _vermerk_id, fassung.id, ziel,
       nullif(btrim(coalesce(_notiz, '')), ''), auth.uid())
    returning id into neue_id;
    angelegt := angelegt || to_jsonb(neue_id);
  end loop;

  update public.fraktion_fachvermerke
  set status = case when art = 'veroeffentlichung' then 'veroeffentlicht' else 'freigegeben' end,
      updated_at = now()
  where id = _vermerk_id;

  perform private.fraktion_workspace_audit(
    _tenant_id, null, 'fraktion.fachvermerk_released',
    jsonb_build_object('fachvermerk_id', _vermerk_id, 'version', vermerk.aktuelle_version,
      'freigaben', angelegt)
  );
  return jsonb_build_object(
    'vermerk_id', _vermerk_id,
    'version', fassung.version,
    'freigaben', angelegt
  );
end
$$;
revoke all on function public.fraktion_fachvermerk_freigeben(uuid, uuid, uuid[], text)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_fachvermerk_freigeben(uuid, uuid, uuid[], text)
  to authenticated;

create function public.fraktion_fachvermerk_freigabe_widerrufen(
  _tenant_id uuid, _id uuid, _grund text
) returns void language plpgsql security definer
set search_path = pg_catalog, public as $$
declare freigabe public.fraktion_fachvermerk_freigaben;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.fachvermerke.release'
  ) then
    raise exception 'Für die Empfängerfreigabe fehlt die Freigabe.' using errcode = '42501';
  end if;
  if _grund is null or length(btrim(_grund)) not between 1 and 500 then
    raise exception 'Bitte einen Widerrufsgrund angeben.' using errcode = '22023';
  end if;
  select * into freigabe from public.fraktion_fachvermerk_freigaben
    where tenant_id = _tenant_id and id = _id for update;
  if freigabe.id is null then
    raise exception 'Die Freigabe wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if freigabe.widerrufen_am is not null then
    raise exception 'Die Freigabe ist bereits widerrufen.' using errcode = '40001';
  end if;
  update public.fraktion_fachvermerk_freigaben
  set widerrufen_von = auth.uid(),
      widerrufen_am = now(),
      widerrufsgrund = btrim(_grund)
  where id = _id;

  perform private.fraktion_workspace_audit(
    _tenant_id, null, 'fraktion.fachvermerk_release_revoked',
    jsonb_build_object('fachvermerk_id', freigabe.vermerk_id, 'freigabe_id', _id)
  );
end
$$;
revoke all on function public.fraktion_fachvermerk_freigabe_widerrufen(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_fachvermerk_freigabe_widerrufen(uuid, uuid, text)
  to authenticated;

create function public.fraktion_fachvermerk_archivieren(
  _tenant_id uuid, _vermerk_id uuid
) returns void language plpgsql security definer
set search_path = pg_catalog, public as $$
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.fachvermerke.write'
  ) then
    raise exception 'Für Fachvermerke fehlt die Schreibfreigabe.' using errcode = '42501';
  end if;
  update public.fraktion_fachvermerke
  set status = 'archiviert', updated_at = now()
  where tenant_id = _tenant_id and id = _vermerk_id;
  if not found then
    raise exception 'Der Fachvermerk wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  perform private.fraktion_workspace_audit(
    _tenant_id, null, 'fraktion.fachvermerk_archived',
    jsonb_build_object('fachvermerk_id', _vermerk_id)
  );
end
$$;
revoke all on function public.fraktion_fachvermerk_archivieren(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_fachvermerk_archivieren(uuid, uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Fraktionsübersicht
-- ---------------------------------------------------------------------------

create function public.fraktion_fachvermerk_overview(_tenant_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public as $$
declare result jsonb;
begin
  if not private.fraktion_fachvermerk_lesbar(_tenant_id, auth.uid()) then
    raise exception 'Für Fachvermerke fehlt die Freigabe.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'fachvermerke', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id,
        'art', f.art,
        'titel', f.titel,
        'zusammenfassung', f.zusammenfassung,
        'status', f.status,
        'aktuelle_version', f.aktuelle_version,
        'dossier_id', f.dossier_id,
        'dossier_titel', (select d.title from public.dossiers d where d.id = f.dossier_id),
        'act_id', f.act_id,
        'provision_id', f.provision_id,
        'created_by', f.created_by,
        'created_at', f.created_at,
        'updated_at', f.updated_at,
        'versionen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', v.id,
            'version', v.version,
            'titel', v.titel,
            'body', v.body,
            'aenderung', v.aenderung,
            'created_by', v.created_by,
            'created_at', v.created_at
          ) order by v.version desc)
          from public.fraktion_fachvermerk_versionen v
          where v.tenant_id = f.tenant_id and v.vermerk_id = f.id
        ), '[]'::jsonb),
        'quellen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', q.id,
            'version_id', q.version_id,
            'art', q.art,
            'ref_id', q.ref_id,
            'extern_url', q.extern_url,
            'label', q.label,
            'locator', q.locator
          ) order by q.created_at)
          from public.fraktion_fachvermerk_quellen q
          where q.tenant_id = f.tenant_id and q.vermerk_id = f.id
        ), '[]'::jsonb),
        'pruefungen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', p.id,
            'version_id', p.version_id,
            'ergebnis', p.ergebnis,
            'hinweis', p.hinweis,
            'geprueft_von', p.geprueft_von,
            'created_at', p.created_at
          ) order by p.created_at desc)
          from public.fraktion_fachvermerk_pruefungen p
          where p.tenant_id = f.tenant_id and p.vermerk_id = f.id
        ), '[]'::jsonb),
        'freigaben', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', g.id,
            'version_id', g.version_id,
            'version', v.version,
            'empfaenger_tenant_id', g.empfaenger_tenant_id,
            'empfaenger_name', t.name,
            'notiz', g.notiz,
            'freigegeben_am', g.freigegeben_am,
            'widerrufen_am', g.widerrufen_am,
            'widerrufsgrund', g.widerrufsgrund,
            'uebernahmen', (
              select count(*) from public.fraktion_fachvermerk_uebernahmen u
              where u.freigabe_id = g.id
            )
          ) order by g.freigegeben_am desc)
          from public.fraktion_fachvermerk_freigaben g
          join public.tenants t on t.id = g.empfaenger_tenant_id
          join public.fraktion_fachvermerk_versionen v on v.id = g.version_id
          where g.tenant_id = f.tenant_id and g.vermerk_id = f.id
        ), '[]'::jsonb),
        'uebernahmen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', u.id,
            'freigabe_id', u.freigabe_id,
            'ziel_art', u.ziel_art,
            'ziel_id', u.ziel_id,
            'buero_tenant_id', u.buero_tenant_id,
            'uebernommen_von', u.uebernommen_von,
            'uebernommen_am', u.uebernommen_am,
            'herkunft', u.herkunft
          ) order by u.uebernommen_am desc)
          from public.fraktion_fachvermerk_uebernahmen u
          where u.fraktion_tenant_id = f.tenant_id and u.vermerk_id = f.id
        ), '[]'::jsonb)
      ) order by f.updated_at desc)
      from public.fraktion_fachvermerke f
      where f.tenant_id = _tenant_id
    ), '[]'::jsonb)
  ) into result;

  return result;
end
$$;
revoke all on function public.fraktion_fachvermerk_overview(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_fachvermerk_overview(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Büroseite: freigegebene Bausteine übernehmen
-- ---------------------------------------------------------------------------

create function public.buero_fachvermerk_freigaben(_buero_tenant_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public
as $$
declare result jsonb;
begin
  if not private.buero_fachvermerk_allowed(
    _buero_tenant_id, auth.uid(), 'office.fachvermerke.read'
  ) then
    raise exception 'Für freigegebene Fachvermerke fehlt die Freigabe.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'freigaben', coalesce((
      select jsonb_agg(jsonb_build_object(
        'freigabe_id', g.id,
        'vermerk_id', f.id,
        'titel', f.titel,
        'art', f.art,
        'zusammenfassung', f.zusammenfassung,
        'version', v.version,
        'body', v.body,
        'aenderung', v.aenderung,
        'fraktion_tenant_id', f.tenant_id,
        'fraktion_name', ft.name,
        'freigegeben_am', g.freigegeben_am,
        'notiz', g.notiz,
        'quellen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'art', q.art, 'label', q.label, 'locator', q.locator,
            'extern_url', q.extern_url
          ) order by q.created_at)
          from public.fraktion_fachvermerk_quellen q
          where q.version_id = v.id
        ), '[]'::jsonb),
        'uebernahmen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', u.id, 'ziel_art', u.ziel_art, 'ziel_id', u.ziel_id,
            'uebernommen_am', u.uebernommen_am, 'herkunft', u.herkunft
          ) order by u.uebernommen_am desc)
          from public.fraktion_fachvermerk_uebernahmen u
          where u.freigabe_id = g.id
        ), '[]'::jsonb)
      ) order by g.freigegeben_am desc)
      from public.fraktion_fachvermerk_freigaben g
      join public.fraktion_fachvermerke f
        on f.tenant_id = g.tenant_id and f.id = g.vermerk_id
      join public.fraktion_fachvermerk_versionen v on v.id = g.version_id
      join public.tenants ft on ft.id = f.tenant_id
      join public.fraktion_buero_aktive_links link
        on link.fraktion_tenant_id = f.tenant_id
       and link.buero_tenant_id = g.empfaenger_tenant_id
      where g.empfaenger_tenant_id = _buero_tenant_id
        and g.widerrufen_am is null
        and f.status in ('freigegeben','veroeffentlicht')
    ), '[]'::jsonb)
  ) into result;

  return result;
end
$$;
revoke all on function public.buero_fachvermerk_freigaben(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.buero_fachvermerk_freigaben(uuid) to authenticated;

create function public.buero_fachvermerk_uebernehmen(
  _buero_tenant_id uuid,
  _freigabe_id uuid,
  _ziel_art text,
  _ziel_id uuid
) returns uuid language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  freigabe public.fraktion_fachvermerk_freigaben;
  vermerk public.fraktion_fachvermerke;
  fassung public.fraktion_fachvermerk_versionen;
  fraktion_name text;
  autor_name text;
  quellen jsonb;
  saved_id uuid;
  ziel_ok boolean := false;
  ziel_titel text;
begin
  if not private.buero_fachvermerk_allowed(
    _buero_tenant_id, auth.uid(), 'office.fachvermerke.adopt'
  ) then
    raise exception 'Für die Übernahme fehlt die Freigabe.' using errcode = '42501';
  end if;
  if _ziel_art not in ('brief','rede','redaktionell') then
    raise exception 'Unbekanntes Übernahmeziel.' using errcode = '22023';
  end if;

  select * into freigabe from public.fraktion_fachvermerk_freigaben
    where id = _freigabe_id and empfaenger_tenant_id = _buero_tenant_id
    for update;
  if freigabe.id is null then
    raise exception 'Die Freigabe wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if freigabe.widerrufen_am is not null then
    raise exception 'Die Freigabe ist widerrufen.' using errcode = '40001';
  end if;
  if not exists (
    select 1 from public.fraktion_buero_aktive_links link
    where link.fraktion_tenant_id = freigabe.tenant_id
      and link.buero_tenant_id = _buero_tenant_id
  ) then
    raise exception 'Die Fraktion ist nicht mehr mit diesem Büro verknüpft.' using errcode = '42501';
  end if;

  select * into vermerk from public.fraktion_fachvermerke
    where tenant_id = freigabe.tenant_id and id = freigabe.vermerk_id;
  select * into fassung from public.fraktion_fachvermerk_versionen
    where id = freigabe.version_id;
  if vermerk.id is null or fassung.id is null then
    raise exception 'Der Fachvermerk wurde nicht gefunden.' using errcode = 'P0002';
  end if;

  if _ziel_art = 'brief' then
    select title into ziel_titel from public.letters
    where id = _ziel_id and tenant_id = _buero_tenant_id;
    ziel_ok := ziel_titel is not null;
  elsif _ziel_art = 'rede' then
    select title into ziel_titel from public.documents
    where id = _ziel_id and tenant_id = _buero_tenant_id;
    ziel_ok := ziel_titel is not null;
  else
    select coalesce(hook, core_message, draft_text) into ziel_titel
    from public.social_content_items
    where id = _ziel_id and tenant_id = _buero_tenant_id;
    ziel_ok := ziel_titel is not null;
  end if;
  if not ziel_ok then
    raise exception 'Das Ziel gehört nicht zum Büro.' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.fraktion_fachvermerk_uebernahmen
    where freigabe_id = _freigabe_id and ziel_art = _ziel_art and ziel_id = _ziel_id
  ) then
    raise exception 'Dieser Baustein ist bereits in das Ziel übernommen.' using errcode = '40001';
  end if;

  select name into fraktion_name from public.tenants where id = freigabe.tenant_id;
  select display_name into autor_name from public.profiles
    where user_id = fassung.created_by limit 1;
  select coalesce(jsonb_agg(jsonb_build_object(
    'art', q.art, 'label', q.label, 'locator', q.locator
  ) order by q.created_at), '[]'::jsonb) into quellen
  from public.fraktion_fachvermerk_quellen q
  where q.version_id = fassung.id;

  insert into public.fraktion_fachvermerk_uebernahmen
    (freigabe_id, vermerk_id, version_id, fraktion_tenant_id, buero_tenant_id,
     ziel_art, ziel_id, herkunft, uebernommen_von)
  values
    (_freigabe_id, vermerk.id, fassung.id, freigabe.tenant_id, _buero_tenant_id,
     _ziel_art, _ziel_id,
     jsonb_build_object(
       'fraktion_tenant_id', freigabe.tenant_id,
       'fraktion_name', fraktion_name,
       'fachvermerk_id', vermerk.id,
       'fachvermerk_titel', vermerk.titel,
       'art', vermerk.art,
       'version', fassung.version,
       'autor_id', fassung.created_by,
       'autor_name', autor_name,
       'freigabe_id', freigabe.id,
       'freigegeben_am', freigabe.freigegeben_am,
       'ziel_titel', ziel_titel,
       'quellen', quellen
     ),
     auth.uid())
  returning id into saved_id;

  return saved_id;
end
$$;
revoke all on function public.buero_fachvermerk_uebernehmen(uuid, uuid, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.buero_fachvermerk_uebernehmen(uuid, uuid, text, uuid)
  to authenticated;

create function public.buero_fachvermerk_uebernahmen(_buero_tenant_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public as $$
declare result jsonb;
begin
  if not private.buero_fachvermerk_allowed(
    _buero_tenant_id, auth.uid(), 'office.fachvermerke.read'
  ) then
    raise exception 'Für freigegebene Fachvermerke fehlt die Freigabe.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', u.id,
    'ziel_art', u.ziel_art,
    'ziel_id', u.ziel_id,
    'uebernommen_von', u.uebernommen_von,
    'uebernommen_am', u.uebernommen_am,
    'herkunft', u.herkunft
  ) order by u.uebernommen_am desc), '[]'::jsonb) into result
  from public.fraktion_fachvermerk_uebernahmen u
  where u.buero_tenant_id = _buero_tenant_id;

  return result;
end
$$;
revoke all on function public.buero_fachvermerk_uebernahmen(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.buero_fachvermerk_uebernahmen(uuid) to authenticated;
