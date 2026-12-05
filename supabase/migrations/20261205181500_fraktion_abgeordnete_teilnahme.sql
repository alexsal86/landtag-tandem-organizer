-- Abgeordnete nehmen über die Zuordnung ihres Büros an Fraktionsverfahren teil.
--
-- Bisher war `abgeordneter` ausschließlich eine Bürorolle. Teilnehmende einer
-- Fraktionsentscheidung mussten aktive Mitglieder des Fraktionsmandanten sein
-- (20261204001900, 20261204002301, 20261204002302). Eine parlamentarische
-- Beratung konnte eine Entscheidung deshalb nicht an einen Abgeordneten
-- schicken: dessen Büro erzeugte keine Fraktionsmitgliedschaft, er erschien
-- nicht in `list_decision_profiles` und durfte weder lesen noch abstimmen.
--
-- Diese Migration ändert ausschließlich diesen Weg:
--
-- 1. `abgeordneter` ist zusätzlich eine gültige Rolle des Fraktionsmandanten.
--    Sie wird nie von Hand vergeben. `set_fraktion_membership` und
--    `provision_fraktion_user` lehnen sie ausdrücklich ab.
-- 2. Die einzige Quelle ist die aktive organisatorische Zuordnung
--    `fraktion_buero_links`. Sie zieht die aktiven Abgeordneten des Büros als
--    Fraktionsmitglieder mit der Rolle `abgeordneter` nach. Endet die
--    Zuordnung, das Büro, die Fraktion oder die Abgeordnetenrolle im Büro,
--    wird genau diese abgeleitete Mitgliedschaft wieder entzogen. Historie,
--    bereits abgegebene Stimmen und festgestellte Fassungen bleiben erhalten.
-- 3. Abgeleitete Abgeordnete dürfen Fraktionsverfahren lesen und persönlich
--    abstimmen. Fraktionsarbeitsbereich, Berater-Werkbank, Arbeitskreise,
--    Fachvermerke und Mitgliederverwaltung bleiben ihnen verschlossen; die
--    Aktionsobergrenze nennt die Rolle nur für Lesen und Stimme.
-- 4. Die politische Stimme verlangt weiterhin eine aktive Mitgliedschaft im
--    Fraktionsmandanten; `fraktionsmitglied` bleibt gleichberechtigt.
--
-- Die Freischaltsperre bleibt unverändert: private.fraktion_decision_release
-- bleibt leer, es gibt keine Standardfreigabe, und jede Aktion braucht
-- weiterhin ihre ausdrückliche `action_permissions`-Zeile. Ohne diese Zeile
-- bleibt auch der abgeleitete Abgeordnete ohne Zugriff.
--
-- Die Zuordnung ist keine Kollaborationsfreigabe. Der kontrollierte Austausch
-- (`fraktion.exchange.*`, `office.exchange.*`) bleibt unverändert und prüft
-- weiterhin seine eigenen Aktionen und Zeitfenster.

-- ---------------------------------------------------------------------------
-- 1. Rolle des Fraktionsmandanten
-- ---------------------------------------------------------------------------

create or replace function public.tenant_role_matches_type(_role text, _type public.tenant_type)
returns boolean language sql immutable set search_path = pg_catalog as $$
  select coalesce(case _type
    when 'buero' then _role in ('abgeordneter', 'bueroleitung', 'mitarbeiter', 'praktikant')
    when 'fraktion' then _role in ('fraktionsgeschaeftsfuehrer', 'parlamentarischer_berater', 'fraktionsverwaltung', 'fraktionsmitglied', 'abgeordneter')
  end, false)
$$;

-- `set_fraktion_membership` und `provision_fraktion_user` vergeben die Rolle
-- weiterhin nicht von Hand. Beide Funktionen werden hier unverändert
-- nachgeführt, damit die automatische Zuordnung die einzige Quelle bleibt.
create or replace function public.set_fraktion_membership(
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
  if _role = 'abgeordneter' then
    raise exception 'Abgeordnete werden ausschließlich über die Büro-Zuordnung geführt'
      using errcode = '22023';
  end if;
  select m.role into previous_role from public.user_tenant_memberships m
    where m.tenant_id = _tenant_id and m.user_id = _user_id for update;
  if previous_role = 'abgeordneter' then
    raise exception 'Abgeordnete werden ausschließlich über die Büro-Zuordnung geführt'
      using errcode = '42501';
  end if;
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

create or replace function public.provision_fraktion_user(
  p_actor_id uuid, p_user_id uuid, p_tenant_id uuid, p_role text, p_display_name text
) returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  created integer;
begin
  if p_actor_id is null or not coalesce(public.is_superadmin(p_actor_id),false) then
    raise exception 'Plattformverwaltung erforderlich' using errcode='42501';
  end if;
  if p_user_id is null or p_role is null or not public.tenant_role_matches_type(p_role,'fraktion')
     or p_role = 'abgeordneter'
     or nullif(btrim(p_display_name),'') is null then
    raise exception 'Ungültiges Fraktionskonto' using errcode='22023';
  end if;
  perform 1 from public.tenants where id=p_tenant_id and tenant_type='fraktion' and is_active for update;
  if not found then
    raise exception 'Aktive Fraktion erforderlich' using errcode='42501';
  end if;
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

-- ---------------------------------------------------------------------------
-- 2. Aktionsobergrenze
-- ---------------------------------------------------------------------------

create or replace function public.fraktion_action_roles(_action text)
returns public.app_role[] language sql immutable set search_path = pg_catalog as $$
  select case
    when _action in (
      'fraktion.workspace.read','fraktion.exchange.read','fraktion.arbeitskreise.read',
      'fraktion.berater.read','fraktion.tasks.read','fraktion.law.read',
      'fraktion.knowledge.read','fraktion.arbeitskreise.deadlines',
      'fraktion.arbeitskreise.wiedervorlagen','fraktion.fachvermerke.read'
    ) then
      array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsverwaltung','fraktionsmitglied']::public.app_role[]
    when _action in ('fraktion.decisions.read','fraktion.decisions.vote') then
      array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsverwaltung','fraktionsmitglied','abgeordneter']::public.app_role[]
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

-- ---------------------------------------------------------------------------
-- 3. Politische Stimme: fraktionsmitglied oder abgeleiteter abgeordneter
-- ---------------------------------------------------------------------------

create or replace function private.fraktion_decision_allowed(
  p_tenant uuid, p_user uuid, p_action text
) returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select p_user is not null and auth.uid() is not null
    and exists (select 1 from private.fraktion_decision_release r where r.tenant_id = p_tenant)
    and exists (select 1 from public.tenants t
      where t.id = p_tenant and t.is_active and t.tenant_type = 'fraktion')
    and public.active_tenant_role_internal(auth.uid(), p_tenant) is not null
    and public.active_tenant_role_internal(p_user, p_tenant) is not null
    and (nullif(current_setting('request.method', true), '') is null
      or lower(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-tenant-id') = p_tenant::text)
    and coalesce((
      public.permission_action_decision(p_user, p_tenant, p_action, null) ->> 'allowed'
    )::boolean, false)
    and (p_action is distinct from 'fraktion.decisions.vote'
      or public.active_tenant_role_internal(p_user, p_tenant) in ('fraktionsmitglied','abgeordneter'))
$$;
revoke all on function private.fraktion_decision_allowed(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function private.fraktion_decision_allowed(uuid, uuid, text)
  to authenticated, service_role;

comment on function private.fraktion_decision_allowed(uuid, uuid, text) is
  'Zentrale Fraktionsaktionsprüfung; die politische Stimme verlangt die Rolle fraktionsmitglied oder die aus der Büro-Zuordnung abgeleitete Rolle abgeordneter.';

-- ---------------------------------------------------------------------------
-- 4. Abgeleitete Mitgliedschaft aus der Büro-Zuordnung
-- ---------------------------------------------------------------------------

-- Existing objects may predate their migration-history entry. Accept only
-- an exact structural match; never silently skip an incompatible table.
DO $schema_guard$
DECLARE actual oid; expected oid;
BEGIN
  CREATE TABLE private.migration_expected_fraktion_abgeordnete_zuordnungen (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null,
  buero_tenant_id uuid not null references public.tenants(id) on delete cascade,
  created_at timestamptz not null default statement_timestamp(),
  primary key (tenant_id, user_id));
  expected := 'private.migration_expected_fraktion_abgeordnete_zuordnungen'::regclass;
  actual := to_regclass('private.fraktion_abgeordnete_zuordnungen');
  IF actual IS NULL THEN
    CREATE TABLE private.fraktion_abgeordnete_zuordnungen (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null,
  buero_tenant_id uuid not null references public.tenants(id) on delete cascade,
  created_at timestamptz not null default statement_timestamp(),
  primary key (tenant_id, user_id));
  ELSE
    IF EXISTS (
      WITH columns AS (
        SELECT attrelid, attnum, attname, atttypid, atttypmod, attnotnull,
               attidentity, attgenerated, attcollation,
               pg_get_expr(d.adbin, d.adrelid) AS default_expr
        FROM pg_attribute a LEFT JOIN pg_attrdef d
          ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE attrelid IN (actual, expected) AND attnum > 0 AND NOT attisdropped
      ), a AS (SELECT attnum, attname, atttypid, atttypmod, attnotnull, attidentity, attgenerated, attcollation, default_expr FROM columns WHERE attrelid = actual),
      e AS (SELECT attnum, attname, atttypid, atttypmod, attnotnull, attidentity, attgenerated, attcollation, default_expr FROM columns WHERE attrelid = expected)
      (SELECT * FROM a EXCEPT SELECT * FROM e) UNION ALL
      (SELECT * FROM e EXCEPT SELECT * FROM a)
    ) OR EXISTS (
      WITH a AS (SELECT contype, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = actual),
      e AS (SELECT contype, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = expected)
      (SELECT * FROM a EXCEPT SELECT * FROM e) UNION ALL
      (SELECT * FROM e EXCEPT SELECT * FROM a)
    ) THEN
      RAISE EXCEPTION 'Existing private.fraktion_abgeordnete_zuordnungen differs from the migration schema; reconcile explicitly before deployment';
    END IF;
  END IF;
  DROP TABLE private.migration_expected_fraktion_abgeordnete_zuordnungen;
END
$schema_guard$;
alter table private.fraktion_abgeordnete_zuordnungen enable row level security;
revoke all on private.fraktion_abgeordnete_zuordnungen
  from public, anon, authenticated, service_role;

comment on table private.fraktion_abgeordnete_zuordnungen is
  'Abgeleitete Fraktionsmitgliedschaften der Abgeordneten aus fraktion_buero_links. Die Zuordnung ist die einzige Quelle; direkte Tabellenrechte bestehen nicht.';

create or replace function private.sync_fraktion_abgeordnete(p_link_id uuid default null)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  mapping record;
  link record;
  member record;
begin
  -- 1. Abgeleitete Mitgliedschaften entziehen, wenn die Grundlage fehlt.
  for mapping in
    select z.tenant_id, z.user_id, z.buero_tenant_id
    from private.fraktion_abgeordnete_zuordnungen z
    where p_link_id is null
       or exists (select 1 from public.fraktion_buero_links l where l.id = p_link_id
            and l.fraktion_tenant_id = z.tenant_id and l.buero_tenant_id = z.buero_tenant_id)
  loop
    if exists (
      select 1
      from public.fraktion_buero_links l
      join public.tenants f on f.id = l.fraktion_tenant_id
      join public.tenants b on b.id = l.buero_tenant_id
      join public.user_tenant_memberships bm
        on bm.tenant_id = l.buero_tenant_id and bm.user_id = mapping.user_id
       and bm.is_active and bm.role = 'abgeordneter'
      where l.fraktion_tenant_id = mapping.tenant_id
        and l.buero_tenant_id = mapping.buero_tenant_id
        and f.is_active and f.tenant_type = 'fraktion'
        and b.is_active and b.tenant_type = 'buero'
        and tstzrange(l.valid_from, l.valid_until, '[)') @> statement_timestamp()
    ) then
      continue;
    end if;
    delete from private.fraktion_abgeordnete_zuordnungen z
      where z.tenant_id = mapping.tenant_id and z.user_id = mapping.user_id;
    update public.user_tenant_memberships m set is_active = false
      where m.tenant_id = mapping.tenant_id and m.user_id = mapping.user_id
        and m.role = 'abgeordneter' and m.is_active;
    if found and exists (select 1 from auth.users u where u.id = mapping.user_id) then
      insert into public.audit_log_entries (tenant_id, user_id, action, payload)
      values (mapping.tenant_id, mapping.user_id, 'security.fraktion_abgeordneter_entzogen',
        jsonb_build_object('target_user_id', mapping.user_id,
          'buero_tenant_id', mapping.buero_tenant_id));
    end if;
  end loop;

  -- 2. Abgeordnete aktiver Zuordnungen aufnehmen.
  for link in
    select l.fraktion_tenant_id, l.buero_tenant_id
    from public.fraktion_buero_links l
    join public.tenants f on f.id = l.fraktion_tenant_id
    join public.tenants b on b.id = l.buero_tenant_id
    where (p_link_id is null or l.id = p_link_id)
      and f.is_active and f.tenant_type = 'fraktion'
      and b.is_active and b.tenant_type = 'buero'
      and tstzrange(l.valid_from, l.valid_until, '[)') @> statement_timestamp()
  loop
    for member in
      select bm.user_id
      from public.user_tenant_memberships bm
      where bm.tenant_id = link.buero_tenant_id
        and bm.is_active and bm.role = 'abgeordneter'
    loop
      -- Ohne Konto in auth.users entsteht keine abgeleitete Mitgliedschaft:
      -- eine Büromitgliedschaft kann verwaist sein, ihre Audit-Schreibung
      -- scheitert dann an audit_log_entries.user_id.
      continue when not exists (select 1 from auth.users u where u.id = member.user_id);
      insert into public.user_tenant_memberships (tenant_id, user_id, role, is_active)
      values (link.fraktion_tenant_id, member.user_id, 'abgeordneter', true)
      on conflict (user_id, tenant_id) do update set is_active = true
      where public.user_tenant_memberships.role = 'abgeordneter';
      -- Eine bestehende manuelle Fraktionsrolle bleibt unangetastet; in diesem
      -- Fall entsteht keine abgeleitete Zuordnung und damit auch kein Entzug.
      continue when not exists (
        select 1 from public.user_tenant_memberships m
        where m.tenant_id = link.fraktion_tenant_id and m.user_id = member.user_id
          and m.role = 'abgeordneter' and m.is_active
      );
      if not exists (
        select 1 from private.fraktion_abgeordnete_zuordnungen z
        where z.tenant_id = link.fraktion_tenant_id and z.user_id = member.user_id
      ) then
        insert into private.fraktion_abgeordnete_zuordnungen (tenant_id, user_id, buero_tenant_id)
        values (link.fraktion_tenant_id, member.user_id, link.buero_tenant_id);
        insert into public.audit_log_entries (tenant_id, user_id, action, payload)
        values (link.fraktion_tenant_id, member.user_id, 'security.fraktion_abgeordneter_aufgenommen',
          jsonb_build_object('target_user_id', member.user_id,
            'buero_tenant_id', link.buero_tenant_id));
      end if;
    end loop;
  end loop;
end
$$;
revoke all on function private.sync_fraktion_abgeordnete(uuid)
  from public, anon, authenticated, service_role;

-- Die Triggerfunktionen laufen ausschließlich serverseitig. Ein Trigger, der aus
-- der Synchronisation selbst feuert, wird nicht erneut ausgeführt.
create or replace function private.trigger_fraktion_abgeordnete_zuordnung()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  perform private.sync_fraktion_abgeordnete(new.id);
  return null;
end
$$;
revoke all on function private.trigger_fraktion_abgeordnete_zuordnung()
  from public, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS sync_fraktion_abgeordnete_zuordnung ON public.fraktion_buero_links;
create trigger sync_fraktion_abgeordnete_zuordnung
  after insert or update on public.fraktion_buero_links
  for each row execute function private.trigger_fraktion_abgeordnete_zuordnung();

create or replace function private.trigger_fraktion_abgeordnete_mitgliedschaft()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  if (tg_op = 'insert' and new.role <> 'abgeordneter')
     or (tg_op = 'update' and new.role <> 'abgeordneter' and old.role <> 'abgeordneter')
     or (tg_op = 'delete' and old.role <> 'abgeordneter') then
    return null;
  end if;
  perform private.sync_fraktion_abgeordnete(null);
  return null;
end
$$;
revoke all on function private.trigger_fraktion_abgeordnete_mitgliedschaft()
  from public, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS sync_fraktion_abgeordnete_mitgliedschaft ON public.user_tenant_memberships;
create trigger sync_fraktion_abgeordnete_mitgliedschaft
  after insert or update or delete on public.user_tenant_memberships
  for each row execute function private.trigger_fraktion_abgeordnete_mitgliedschaft();

create or replace function private.trigger_fraktion_abgeordnete_mandant()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  perform private.sync_fraktion_abgeordnete(null);
  return null;
end
$$;
revoke all on function private.trigger_fraktion_abgeordnete_mandant()
  from public, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS sync_fraktion_abgeordnete_mandant ON public.tenants;
create trigger sync_fraktion_abgeordnete_mandant
  after update of is_active on public.tenants
  for each row when (new.is_active is distinct from old.is_active)
  execute function private.trigger_fraktion_abgeordnete_mandant();

-- Zeitfenster beginnen und enden auch ohne Statusänderung. Ein stündlicher Lauf
-- gleicht aus, was kein Trigger auslöst (Beginn in der Zukunft, Ablauf).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('sync-fraktion-abgeordnete', '11 * * * *',
      $cron$select private.sync_fraktion_abgeordnete()$cron$);
  end if;
end
$$;

-- Bestehende Zuordnungen werden beim Anwenden der Migration einmal abgeglichen.
select private.sync_fraktion_abgeordnete();

comment on table public.fraktion_buero_links is
  'Zeitliche Organisationszuordnung. Sie begründet die abgeleitete Fraktionsmitgliedschaft der Abgeordneten des Büros (Rolle abgeordneter) und sonst keine fachliche Freigabe oder Zugriffsberechtigung.';
