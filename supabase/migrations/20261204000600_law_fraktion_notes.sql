-- Fraktionsweiter Fachvermerk an einer dauerhaften Norm.
--
-- Der Vermerk gehört der Fraktion, nicht einem einzelnen Büro oder einer
-- Fassung. Er bleibt beim Wechsel der Fassung an derselben Norm sichtbar.
-- Lesen dürfen aktive Mitglieder der Fraktion und aktive Mitglieder aller
-- derzeit verknüpften Büros. Schreiben darf ausschließlich die Fraktionsrolle
-- parlamentarischer_berater über die explizite Fachaktion.
--
-- Direkte Tabellenzugriffe sind gesperrt. Es gibt genau einen offiziellen
-- Vermerk je Fraktion und Norm; Anlegen, Ändern und Entfernen laufen über
-- SECURITY-DEFINER-RPCs. Der Vermerk ist kein Wissensbestand und erscheint
-- nicht in der Wissenssuche.

create or replace function public.fraktion_action_roles(_action text)
returns public.app_role[] language sql immutable set search_path = pg_catalog as $$
  select case _action
    when 'fraktion.workspace.read' then array['fraktionsgeschaeftsfuehrer', 'parlamentarischer_berater', 'fraktionsverwaltung', 'fraktionsmitglied']::public.app_role[]
    when 'fraktion.members.read' then array['fraktionsgeschaeftsfuehrer', 'fraktionsverwaltung']::public.app_role[]
    when 'fraktion.members.manage' then array['fraktionsgeschaeftsfuehrer']::public.app_role[]
    when 'fraktion.law-note.write' then array['parlamentarischer_berater']::public.app_role[]
    else '{}'::public.app_role[]
  end
$$;

create or replace function public.seed_fraktion_action_permissions()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  insert into public.action_permissions (tenant_id, action_key, allowed_roles)
  select new.id, action_key, public.fraktion_action_roles(action_key)
  from unnest(array[
    'fraktion.workspace.read',
    'fraktion.members.read',
    'fraktion.members.manage',
    'fraktion.law-note.write'
  ]) as action_key
  on conflict (tenant_id, action_key) do nothing;
  return new;
end
$$;
revoke all on function public.seed_fraktion_action_permissions() from public, anon, authenticated;

insert into public.action_permissions (tenant_id, action_key, allowed_roles)
select t.id, 'fraktion.law-note.write', public.fraktion_action_roles('fraktion.law-note.write')
from public.tenants t
where t.tenant_type = 'fraktion'
on conflict (tenant_id, action_key) do nothing;

create table if not exists public.law_fraktion_notes (
  id uuid primary key default gen_random_uuid(),
  fraktion_tenant_id uuid not null references public.tenants(id) on delete cascade,
  act_id uuid not null,
  provision_id uuid not null,
  body text not null,
  created_by uuid not null,
  created_at timestamp with time zone not null default now(),
  updated_by uuid not null,
  updated_at timestamp with time zone not null default now(),
  revision integer not null default 1,
  constraint law_fraktion_notes_body_check
    check (
      body = btrim(body)
      and length(body) between 1 and 4000
      and translate(body, E'\n\r\t', '') !~ '[[:cntrl:]]'
    ),
  constraint law_fraktion_notes_revision_check check (revision >= 1),
  constraint law_fraktion_notes_act_fkey
    foreign key (act_id) references public.legal_acts(id) on delete cascade,
  constraint law_fraktion_notes_provision_fkey
    foreign key (act_id, provision_id)
    references public.legal_provisions(act_id, id) on delete cascade,
  constraint law_fraktion_notes_one_per_norm
    unique (fraktion_tenant_id, act_id, provision_id)
);

alter table public.law_fraktion_notes owner to postgres;

create index if not exists law_fraktion_notes_fraktion_act_idx
  on public.law_fraktion_notes (fraktion_tenant_id, act_id, updated_at desc);

alter table public.law_fraktion_notes enable row level security;

-- Kein direkter Lese- oder Schreibpfad für Browserkonten. Die RPCs prüfen
-- Fraktionsrolle und Büro-Verknüpfung bei jedem Aufruf neu.
revoke all on table public.law_fraktion_notes from public, anon, authenticated;
grant all on table public.law_fraktion_notes to service_role;

comment on table public.law_fraktion_notes is
  'Offizieller Fraktions-Fachvermerk je dauerhafter Norm; sichtbar für die Fraktion und alle aktuell verknüpften Büros, kein Wissensbestand.';
comment on view public.fraktion_buero_aktive_links is
  'Derzeit wirksame Organisationszuordnungen. Der Fraktions-Fachvermerk nutzt sie ausschließlich als Sichtbarkeitsfilter; sie begründet keine Mitgliedschaft oder Fachfreigabe.';

drop trigger if exists trg_law_fraktion_notes_updated_at on public.law_fraktion_notes;
create trigger trg_law_fraktion_notes_updated_at
  before update on public.law_fraktion_notes
  for each row execute function public.update_updated_at_column();

-- Die Fraktion wird niemals aus dem Client übernommen, sondern aus dem
-- aktuellen Mandanten und der aktiven organisatorischen Zuordnung aufgelöst.
create function private.law_fraktion_note_context(p_tenant uuid)
returns table (fraktion_tenant_id uuid, fraktion_name text, can_write boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_type public.tenant_type;
  v_faction uuid;
  v_name text;
  v_can_write boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  select t.tenant_type into v_type
  from public.tenants t
  where t.id = p_tenant and t.is_active;

  if v_type is null then
    raise exception 'Der aktive Mandant ist erforderlich.' using errcode = '42501';
  end if;

  if v_type = 'buero' then
    if not public.is_tenant_member(p_tenant, auth.uid()) then
      raise exception 'Keine aktive Mitgliedschaft in diesem Büro.' using errcode = '42501';
    end if;

    select link.fraktion_tenant_id into v_faction
    from public.fraktion_buero_aktive_links link
    where link.buero_tenant_id = p_tenant
    limit 1;
  elsif v_type = 'fraktion' then
    if public.active_tenant_role_internal(auth.uid(), p_tenant) is null then
      raise exception 'Keine aktive Mitgliedschaft in dieser Fraktion.' using errcode = '42501';
    end if;
    v_faction := p_tenant;
  else
    raise exception 'Unbekannter Mandantentyp.' using errcode = '42501';
  end if;

  if v_faction is not null then
    select t.name into v_name
    from public.tenants t
    where t.id = v_faction and t.is_active and t.tenant_type = 'fraktion';

    v_can_write := coalesce(
      (public.permission_action_decision(
        auth.uid(), v_faction, 'fraktion.law-note.write'
      ) ->> 'allowed')::boolean,
      false
    );
  end if;

  return query select v_faction, v_name, v_can_write;
end
$$;
revoke all on function private.law_fraktion_note_context(uuid) from public, anon, authenticated;

create or replace function public.law_fraktion_note_get(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid
) returns jsonb
language plpgsql stable security definer
set search_path to public, pg_temp as $$
declare
  v_context record;
  v_note record;
  v_note_json jsonb;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.legal_provisions
    where id = p_provision and act_id = p_act
  ) then
    raise exception 'Die Norm gehört nicht zur angegebenen Rechtsvorschrift.'
      using errcode = '22023';
  end if;

  select * into v_context
  from private.law_fraktion_note_context(p_tenant);

  if v_context.fraktion_tenant_id is null then
    return jsonb_build_object(
      'faction_id', null,
      'faction_name', null,
      'can_write', false,
      'note', null
    );
  end if;

  select
    n.id,
    n.fraktion_tenant_id,
    n.act_id,
    n.provision_id,
    n.body,
    n.revision,
    n.created_by,
    n.created_at,
    n.updated_at,
    coalesce(nullif(btrim(pr.display_name), ''), 'Unbekannt') as author_name
  into v_note
  from public.law_fraktion_notes n
  left join public.profiles pr on pr.user_id = n.created_by
  where n.fraktion_tenant_id = v_context.fraktion_tenant_id
    and n.act_id = p_act
    and n.provision_id = p_provision;

  if found then
    v_note_json := jsonb_build_object(
      'id', v_note.id,
      'faction_id', v_note.fraktion_tenant_id,
      'act_id', v_note.act_id,
      'provision_id', v_note.provision_id,
      'body', v_note.body,
      'revision', v_note.revision,
      'created_by', v_note.created_by,
      'created_at', v_note.created_at,
      'updated_at', v_note.updated_at,
      'author_name', v_note.author_name
    );
  else
    v_note_json := null;
  end if;

  return jsonb_build_object(
    'faction_id', v_context.fraktion_tenant_id,
    'faction_name', v_context.fraktion_name,
    'can_write', v_context.can_write,
    'note', v_note_json
  );
end
$$;

alter function public.law_fraktion_note_get(uuid, uuid, uuid) owner to postgres;
revoke all on function public.law_fraktion_note_get(uuid, uuid, uuid) from public, anon;
grant execute on function public.law_fraktion_note_get(uuid, uuid, uuid) to authenticated, service_role;

comment on function public.law_fraktion_note_get(uuid, uuid, uuid) is
  'Liest den offiziellen Fraktions-Fachvermerk zur dauerhaften Norm; die Fraktion wird aus dem aktiven Mandanten und der Büro-Verknüpfung aufgelöst.';

create or replace function public.law_fraktion_note_save(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_body text,
  p_expected_revision integer default null
) returns jsonb
language plpgsql security definer
set search_path to public, pg_temp as $$
declare
  v_context record;
  v_body text := btrim(coalesce(p_body, ''));
  v_note public.law_fraktion_notes;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.legal_provisions
    where id = p_provision and act_id = p_act
  ) then
    raise exception 'Die Norm gehört nicht zur angegebenen Rechtsvorschrift.'
      using errcode = '22023';
  end if;

  select * into v_context
  from private.law_fraktion_note_context(p_tenant);

  if v_context.fraktion_tenant_id is null or not v_context.can_write then
    raise exception 'Nur der parlamentarische Berater der Fraktion darf den Fachvermerk pflegen.'
      using errcode = '42501';
  end if;

  if length(v_body) < 1 or length(v_body) > 4000
     or translate(v_body, E'\n\r\t', '') ~ '[[:cntrl:]]' then
    raise exception 'Ein Fraktions-Fachvermerk muss zwischen 1 und 4000 Zeichen lang sein und darf keine Steuerzeichen enthalten.'
      using errcode = '22023';
  end if;

  select * into v_note
  from public.law_fraktion_notes
  where fraktion_tenant_id = v_context.fraktion_tenant_id
    and act_id = p_act
    and provision_id = p_provision
  for update;

  if found then
    if p_expected_revision is null or v_note.revision <> p_expected_revision then
      raise exception 'Der Fraktions-Fachvermerk wurde zwischenzeitlich geändert.'
        using errcode = '40001';
    end if;

    update public.law_fraktion_notes
    set body = v_body,
        updated_by = auth.uid(),
        revision = revision + 1
    where id = v_note.id
    returning * into v_note;
  else
    if p_expected_revision is not null then
      raise exception 'Der Fraktions-Fachvermerk wurde zwischenzeitlich geändert.'
        using errcode = '40001';
    end if;

    insert into public.law_fraktion_notes (
      fraktion_tenant_id, act_id, provision_id, body, created_by, updated_by
    ) values (
      v_context.fraktion_tenant_id, p_act, p_provision, v_body, auth.uid(), auth.uid()
    )
    on conflict (fraktion_tenant_id, act_id, provision_id) do nothing
    returning * into v_note;

    if v_note.id is null then
      raise exception 'Der Fraktions-Fachvermerk wurde zwischenzeitlich geändert.'
        using errcode = '40001';
    end if;
  end if;

  return jsonb_build_object(
    'id', v_note.id,
    'faction_id', v_note.fraktion_tenant_id,
    'act_id', v_note.act_id,
    'provision_id', v_note.provision_id,
    'body', v_note.body,
    'revision', v_note.revision,
    'created_by', v_note.created_by,
    'created_at', v_note.created_at,
    'updated_at', v_note.updated_at
  );
end
$$;

alter function public.law_fraktion_note_save(uuid, uuid, uuid, text, integer) owner to postgres;
revoke all on function public.law_fraktion_note_save(uuid, uuid, uuid, text, integer) from public, anon;
grant execute on function public.law_fraktion_note_save(uuid, uuid, uuid, text, integer) to authenticated, service_role;

comment on function public.law_fraktion_note_save(uuid, uuid, uuid, text, integer) is
  'Legt den offiziellen Fraktions-Fachvermerk an oder ändert ihn mit Revisionsprüfung; nur parlamentarischer_berater.';

create or replace function public.law_fraktion_note_delete(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid
) returns boolean
language plpgsql security definer
set search_path to public, pg_temp as $$
declare
  v_context record;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.legal_provisions
    where id = p_provision and act_id = p_act
  ) then
    raise exception 'Die Norm gehört nicht zur angegebenen Rechtsvorschrift.'
      using errcode = '22023';
  end if;

  select * into v_context
  from private.law_fraktion_note_context(p_tenant);

  if v_context.fraktion_tenant_id is null or not v_context.can_write then
    raise exception 'Nur der parlamentarische Berater der Fraktion darf den Fachvermerk pflegen.'
      using errcode = '42501';
  end if;

  delete from public.law_fraktion_notes
  where fraktion_tenant_id = v_context.fraktion_tenant_id
    and act_id = p_act
    and provision_id = p_provision;

  return found;
end
$$;

alter function public.law_fraktion_note_delete(uuid, uuid, uuid) owner to postgres;
revoke all on function public.law_fraktion_note_delete(uuid, uuid, uuid) from public, anon;
grant execute on function public.law_fraktion_note_delete(uuid, uuid, uuid) to authenticated, service_role;

comment on function public.law_fraktion_note_delete(uuid, uuid, uuid) is
  'Entfernt den offiziellen Fraktions-Fachvermerk zur dauerhaften Norm; nur parlamentarischer_berater.';
