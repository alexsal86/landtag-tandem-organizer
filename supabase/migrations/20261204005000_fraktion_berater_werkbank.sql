-- Parlamentarische Berater-Werkbank der Fraktion.
--
-- Die Werkbank orchestriert vorhandene Fachfunktionen. Sie speichert nur den
-- internen Arbeitsstand: Bezug auf Dossier, zentralen Rechtsakt und PARLIS,
-- Antragsentwürfe sowie die Verweise auf das bestehende Fraktionsverfahren und
-- das bestehende Austauschpaket. Positionen, Talking Points, Norm-Notizen,
-- Markierungen, Fachvermerke, Suche, Entscheidungsengine und Veröffentlichung
-- werden nicht kopiert. Veröffentlichte Inhalte existieren ausschließlich als
-- unveränderliches Paket im Austauschdienst.

create table public.fraktion_berater_vorgaenge (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  titel text not null,
  dossier_id uuid not null references public.dossiers(id) on delete restrict,
  rechtsakt_id uuid references public.legal_acts(id) on delete set null,
  parlis_referenz text,
  decision_id uuid,
  verfahrensart text,
  package_id uuid references public.fraktion_exchange_packages(id) on delete restrict,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fraktion_berater_vorgang_titel_check
    check (length(btrim(titel)) between 1 and 200
      and titel !~ '[[:cntrl:]&&[^\n\t]]'),
  constraint fraktion_berater_vorgang_parlis_check
    check (parlis_referenz is null
      or (length(btrim(parlis_referenz)) between 1 and 200
        and parlis_referenz !~ '[[:cntrl:]&&[^\n\t]]')),
  constraint fraktion_berater_vorgang_verfahren_check
    check (verfahrensart is null
      or verfahrensart in ('beschluss','mitzeichnung','fachliche_freigabe')),
  constraint fraktion_berater_vorgang_tenant_key unique (tenant_id, id)
);
create index fraktion_berater_vorgang_tenant_idx
  on public.fraktion_berater_vorgaenge (tenant_id, updated_at desc);

create table public.fraktion_berater_entwuerfe (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  vorgang_id uuid not null,
  version integer not null,
  text text not null,
  status text not null default 'entwurf',
  content_hash text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint fraktion_berater_entwurf_version_check check (version between 1 and 10000),
  constraint fraktion_berater_entwurf_text_check
    check (length(btrim(text)) between 1 and 100000
      and octet_length(text) <= 200000
      and text !~ '[[:cntrl:]&&[^\n\t]]'),
  constraint fraktion_berater_entwurf_status_check
    check (status in ('entwurf','festgelegt')),
  constraint fraktion_berater_entwurf_vorgang_fkey
    foreign key (tenant_id, vorgang_id)
    references public.fraktion_berater_vorgaenge (tenant_id, id) on delete cascade,
  constraint fraktion_berater_entwurf_version_key unique (tenant_id, vorgang_id, version)
);
create index fraktion_berater_entwurf_vorgang_idx
  on public.fraktion_berater_entwuerfe (tenant_id, vorgang_id, version desc);

create table public.fraktion_berater_audit (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  vorgang_id uuid,
  actor_id uuid not null references auth.users(id),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint fraktion_berater_audit_action_check
    check (length(btrim(action)) between 1 and 120)
);
create index fraktion_berater_audit_vorgang_idx
  on public.fraktion_berater_audit (tenant_id, vorgang_id, created_at desc);

-- Entwürfe sind intern. Die festgestellte Fassung ist unveränderlich; eine
-- Korrektur erzeugt eine neue, höhere Version.
create function private.guard_fraktion_berater_entwurf()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'festgelegt' then
      raise exception 'Festgestellte Entwurfsfassungen werden aufbewahrt' using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and old.status = 'festgelegt' then
    raise exception 'Festgestellte Entwurfsfassungen sind unveränderlich' using errcode = '40001';
  end if;
  if tg_op = 'UPDATE'
     and new.status = 'festgelegt'
     and (new.text is distinct from old.text or new.version is distinct from old.version) then
    raise exception 'Eine Fassung wird unverändert festgestellt' using errcode = '40001';
  end if;
  if tg_op = 'INSERT' and new.status <> 'entwurf' then
    raise exception 'Neue Entwürfe beginnen als Entwurf' using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function private.guard_fraktion_berater_entwurf()
  from public, anon, authenticated, service_role;
create trigger guard_fraktion_berater_entwurf
  before insert or update or delete on public.fraktion_berater_entwuerfe
  for each row execute function private.guard_fraktion_berater_entwurf();

alter table public.fraktion_berater_vorgaenge enable row level security;
alter table public.fraktion_berater_entwuerfe enable row level security;
alter table public.fraktion_berater_audit enable row level security;
revoke all on public.fraktion_berater_vorgaenge from public, anon, authenticated, service_role;
revoke all on public.fraktion_berater_entwuerfe from public, anon, authenticated, service_role;
revoke all on public.fraktion_berater_audit from public, anon, authenticated, service_role;

-- Neue Aktionen bleiben wie alle Fraktionsaktionen explizit konfigurierbar.
-- Lesen dürfen alle Fraktionsrollen; den internen Arbeitsstand führen
-- Geschäftsführung und parlamentarische Beratung. Entscheidung und
-- Veröffentlichung bleiben an die bestehenden Aktionsrechte gebunden.
create or replace function public.fraktion_action_roles(_action text)
returns public.app_role[] language sql immutable set search_path = pg_catalog as $$
  select case
    when _action in (
      'fraktion.workspace.read','fraktion.decisions.read','fraktion.decisions.vote',
      'fraktion.exchange.read','fraktion.arbeitskreise.read','fraktion.berater.read',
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
      'fraktion.arbeitskreise.topics','fraktion.berater.manage'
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
  'fraktion.berater.read','fraktion.berater.manage'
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
    'fraktion.berater.read','fraktion.berater.manage',
    'fraktion.tasks.read','fraktion.law.read','fraktion.knowledge.read'
  ]) as action_key
  on conflict (tenant_id, action_key) do nothing;
  return new;
end
$$;
revoke all on function private.seed_fraktion_workspace_actions()
  from public, anon, authenticated, service_role;

create or replace function private.fraktion_berater_audit(
  p_tenant uuid, p_vorgang uuid, p_action text, p_details jsonb default '{}'::jsonb
)
returns void language sql security definer set search_path = pg_catalog, public as $$
  insert into public.fraktion_berater_audit
    (tenant_id, vorgang_id, actor_id, action, details)
  values (p_tenant, p_vorgang, auth.uid(), p_action, coalesce(p_details, '{}'::jsonb))
$$;
revoke all on function private.fraktion_berater_audit(uuid, uuid, text, jsonb)
  from public, anon, authenticated, service_role;

-- Interne Projektion. Der veröffentlichte Pakettext wird bewusst nicht
-- mitgeliefert; er bleibt im Austauschdienst und wird dort separat geprüft.
create or replace function public.fraktion_berater_overview(_tenant_id uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare result jsonb;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.berater.read'
  ) then
    raise exception 'Für die Berater-Werkbank fehlt die Freigabe.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'vorgaenge', coalesce(jsonb_agg(item order by sort_at desc), '[]'::jsonb)
  ) into result
  from (
    select
      jsonb_build_object(
        'id', v.id,
        'titel', v.titel,
        'dossier_id', v.dossier_id,
        'dossier_titel', d.title,
        'dossier_status', d.status,
        'topic_id', d.topic_id,
        'rechtsakt_id', v.rechtsakt_id,
        'rechtsakt_titel', a.short_title,
        'rechtsakt_abkuerzung', a.official_abbreviation,
        'parlis_referenz', v.parlis_referenz,
        'decision_id', v.decision_id,
        'verfahrensart', v.verfahrensart,
        'decision_status', td.status,
        'decided_at', td.decided_at,
        'package_id', v.package_id,
        'package_status', p.status,
        'published_at', p.published_at,
        'recipient_tenant_id', p.recipient_tenant_id,
        'created_at', v.created_at,
        'updated_at', v.updated_at,
        'draft_count', (select count(*) from public.fraktion_berater_entwuerfe e
          where e.tenant_id = v.tenant_id and e.vorgang_id = v.id),
        'draft', case when b.id is null then null else jsonb_build_object(
          'id', b.id,
          'version', b.version,
          'text', b.text,
          'status', b.status,
          'content_hash', b.content_hash,
          'created_at', b.created_at
        ) end,
        'status', case
          when v.package_id is not null then 'veroeffentlicht'
          when td.decided_at is not null then 'beschlossen'
          when v.decision_id is not null and v.verfahrensart = 'mitzeichnung' then 'mitzeichnung'
          when v.decision_id is not null and v.verfahrensart = 'fachliche_freigabe' then 'freigabe'
          when v.decision_id is not null then 'beschluss'
          when b.status = 'festgelegt' then 'festgestellt'
          when b.id is not null then 'entwurf'
          else 'analyse'
        end
      ) as item,
      coalesce(v.updated_at, v.created_at) as sort_at
    from public.fraktion_berater_vorgaenge v
    join public.dossiers d on d.id = v.dossier_id and d.tenant_id = v.tenant_id
    left join public.legal_acts a on a.id = v.rechtsakt_id
    left join public.task_decisions td on td.id = v.decision_id and td.tenant_id = v.tenant_id
    left join public.fraktion_exchange_packages p
      on p.id = v.package_id and p.source_tenant_id = v.tenant_id
    left join lateral (
      select e.id, e.version, e.text, e.status, e.content_hash, e.created_at
      from public.fraktion_berater_entwuerfe e
      where e.tenant_id = v.tenant_id and e.vorgang_id = v.id
      order by e.version desc
      limit 1
    ) b on true
    where v.tenant_id = _tenant_id
  ) rows;

  return result;
end
$$;
revoke all on function public.fraktion_berater_overview(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_berater_overview(uuid) to authenticated;

create or replace function public.fraktion_berater_save(
  _tenant_id uuid,
  _titel text,
  _dossier_id uuid,
  _rechtsakt_id uuid default null,
  _parlis_referenz text default null,
  _id uuid default null
)
returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  saved_id uuid;
  existing public.fraktion_berater_vorgaenge;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.berater.manage'
  ) then
    raise exception 'Für die Berater-Werkbank fehlt die Bearbeitungsfreigabe.' using errcode = '42501';
  end if;
  if _titel is null or length(btrim(_titel)) not between 1 and 200 then
    raise exception 'Der Titel muss 1 bis 200 Zeichen lang sein.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.dossiers
    where id = _dossier_id and tenant_id = _tenant_id
  ) then
    raise exception 'Das Dossier gehört nicht zu dieser Fraktion.' using errcode = '42501';
  end if;
  if _rechtsakt_id is not null and not exists (
    select 1 from public.legal_acts where id = _rechtsakt_id and archived_at is null
  ) then
    raise exception 'Der Rechtsakt ist nicht verfügbar.' using errcode = 'P0002';
  end if;
  if _parlis_referenz is not null and length(btrim(_parlis_referenz)) > 200 then
    raise exception 'Die PARLIS-Referenz ist zu lang.' using errcode = '22023';
  end if;

  if _id is null then
    insert into public.fraktion_berater_vorgaenge
      (tenant_id, titel, dossier_id, rechtsakt_id, parlis_referenz, created_by)
    values
      (_tenant_id, btrim(_titel), _dossier_id, _rechtsakt_id,
       nullif(btrim(coalesce(_parlis_referenz, '')), ''), auth.uid())
    returning id into saved_id;
  else
    select * into existing from public.fraktion_berater_vorgaenge
      where id = _id and tenant_id = _tenant_id for update;
    if existing.id is null then
      raise exception 'Der Beratungsvorgang wurde nicht gefunden.' using errcode = 'P0002';
    end if;
    if existing.decision_id is not null or existing.package_id is not null then
      raise exception 'Ein laufendes oder veröffentlichtes Verfahren ist unveränderlich.'
        using errcode = '40001';
    end if;
    update public.fraktion_berater_vorgaenge
    set titel = btrim(_titel),
        dossier_id = _dossier_id,
        rechtsakt_id = _rechtsakt_id,
        parlis_referenz = nullif(btrim(coalesce(_parlis_referenz, '')), ''),
        updated_at = now()
    where id = _id and tenant_id = _tenant_id
    returning id into saved_id;
  end if;

  perform private.fraktion_berater_audit(
    _tenant_id, saved_id, 'vorgang.saved',
    jsonb_build_object('titel', btrim(_titel), 'dossier_id', _dossier_id,
      'rechtsakt_id', _rechtsakt_id, 'parlis_referenz', _parlis_referenz)
  );
  return saved_id;
end
$$;
revoke all on function public.fraktion_berater_save(uuid, text, uuid, uuid, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_berater_save(uuid, text, uuid, uuid, text, uuid)
  to authenticated;

create or replace function public.fraktion_berater_entwurf_save(
  _tenant_id uuid, _vorgang_id uuid, _text text
)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  vorgang public.fraktion_berater_vorgaenge;
  next_version integer;
  saved public.fraktion_berater_entwuerfe;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.berater.manage'
  ) then
    raise exception 'Für Entwürfe fehlt die Bearbeitungsfreigabe.' using errcode = '42501';
  end if;
  if _text is null or length(btrim(_text)) not between 1 and 100000 then
    raise exception 'Der Entwurf muss 1 bis 100000 Zeichen lang sein.' using errcode = '22023';
  end if;
  if octet_length(_text) > 200000 then
    raise exception 'Der Entwurf ist zu groß.' using errcode = '22001';
  end if;

  select * into vorgang from public.fraktion_berater_vorgaenge
    where id = _vorgang_id and tenant_id = _tenant_id for update;
  if vorgang.id is null then
    raise exception 'Der Beratungsvorgang wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if vorgang.decision_id is not null or vorgang.package_id is not null then
    raise exception 'Nach dem Verfahrensstart ist der Entwurf gesperrt.' using errcode = '40001';
  end if;

  select coalesce(max(version), 0) + 1 into next_version
    from public.fraktion_berater_entwuerfe
    where tenant_id = _tenant_id and vorgang_id = _vorgang_id;

  insert into public.fraktion_berater_entwuerfe
    (tenant_id, vorgang_id, version, text, status, content_hash, created_by)
  values
    (_tenant_id, _vorgang_id, next_version, btrim(_text), 'entwurf',
     md5(btrim(_text)), auth.uid())
  returning * into saved;

  update public.fraktion_berater_vorgaenge
  set updated_at = now() where id = _vorgang_id and tenant_id = _tenant_id;

  perform private.fraktion_berater_audit(
    _tenant_id, _vorgang_id, 'entwurf.saved',
    jsonb_build_object('version', next_version, 'hash', saved.content_hash)
  );
  return jsonb_build_object(
    'id', saved.id, 'version', saved.version, 'text', saved.text,
    'status', saved.status, 'content_hash', saved.content_hash,
    'created_at', saved.created_at
  );
end
$$;
revoke all on function public.fraktion_berater_entwurf_save(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_berater_entwurf_save(uuid, uuid, text)
  to authenticated;

create or replace function public.fraktion_berater_entwurf_feststellen(
  _tenant_id uuid, _vorgang_id uuid, _entwurf_id uuid
)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  vorgang public.fraktion_berater_vorgaenge;
  saved public.fraktion_berater_entwuerfe;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.berater.manage'
  ) then
    raise exception 'Für die Feststellung fehlt die Bearbeitungsfreigabe.' using errcode = '42501';
  end if;

  select * into vorgang from public.fraktion_berater_vorgaenge
    where id = _vorgang_id and tenant_id = _tenant_id for update;
  if vorgang.id is null then
    raise exception 'Der Beratungsvorgang wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if vorgang.decision_id is not null or vorgang.package_id is not null then
    raise exception 'Das Verfahren ist bereits gestartet.' using errcode = '40001';
  end if;

  select * into saved from public.fraktion_berater_entwuerfe
    where id = _entwurf_id and tenant_id = _tenant_id and vorgang_id = _vorgang_id
    for update;
  if saved.id is null then
    raise exception 'Der Entwurf wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if saved.status = 'festgelegt' then
    return jsonb_build_object(
      'id', saved.id, 'version', saved.version, 'text', saved.text,
      'status', saved.status, 'content_hash', saved.content_hash,
      'created_at', saved.created_at
    );
  end if;
  if saved.version <> (
    select max(version) from public.fraktion_berater_entwuerfe
    where tenant_id = _tenant_id and vorgang_id = _vorgang_id
  ) then
    raise exception 'Nur die aktuelle Fassung kann festgestellt werden.' using errcode = '40001';
  end if;

  update public.fraktion_berater_entwuerfe
  set status = 'festgelegt',
      content_hash = md5(text)
  where id = saved.id
  returning * into saved;

  perform private.fraktion_berater_audit(
    _tenant_id, _vorgang_id, 'entwurf.festgestellt',
    jsonb_build_object('version', saved.version, 'hash', saved.content_hash)
  );
  return jsonb_build_object(
    'id', saved.id, 'version', saved.version, 'text', saved.text,
    'status', saved.status, 'content_hash', saved.content_hash,
    'created_at', saved.created_at
  );
end
$$;
revoke all on function public.fraktion_berater_entwurf_feststellen(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_berater_entwurf_feststellen(uuid, uuid, uuid)
  to authenticated;

create or replace function public.fraktion_berater_entscheidung_verknuepfen(
  _tenant_id uuid, _vorgang_id uuid, _decision_id uuid
)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  vorgang public.fraktion_berater_vorgaenge;
  entwurf public.fraktion_berater_entwuerfe;
  version private.fraktion_decision_versions;
  decision public.task_decisions;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.berater.manage'
  ) then
    raise exception 'Für die Verfahrensverknüpfung fehlt die Bearbeitungsfreigabe.' using errcode = '42501';
  end if;

  select * into vorgang from public.fraktion_berater_vorgaenge
    where id = _vorgang_id and tenant_id = _tenant_id for update;
  if vorgang.id is null then
    raise exception 'Der Beratungsvorgang wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if vorgang.decision_id is not null or vorgang.package_id is not null then
    raise exception 'Es ist bereits ein Verfahren verknüpft.' using errcode = '40001';
  end if;

  select * into entwurf from public.fraktion_berater_entwuerfe
    where tenant_id = _tenant_id and vorgang_id = _vorgang_id
    order by version desc limit 1;
  if entwurf.id is null or entwurf.status <> 'festgelegt' then
    raise exception 'Vor dem Verfahrensstart muss die aktuelle Fassung festgestellt sein.'
      using errcode = '40001';
  end if;

  select * into version from private.fraktion_decision_versions
    where decision_id = _decision_id and tenant_id = _tenant_id;
  if version.decision_id is null then
    raise exception 'Das Fraktionsverfahren wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if version.draft_version->>'version' is distinct from entwurf.version::text
     or version.draft_version->>'body' is distinct from entwurf.text then
    raise exception 'Das Verfahren verwendet nicht die festgestellte Fassung.' using errcode = '40001';
  end if;

  select * into decision from public.task_decisions
    where id = _decision_id and tenant_id = _tenant_id and created_by = auth.uid();
  if decision.id is null then
    raise exception 'Nur das selbst angelegte Verfahren kann verknüpft werden.' using errcode = '42501';
  end if;

  update public.fraktion_berater_vorgaenge
  set decision_id = _decision_id,
      verfahrensart = version.procedure_kind,
      updated_at = now()
  where id = _vorgang_id and tenant_id = _tenant_id;

  perform private.fraktion_berater_audit(
    _tenant_id, _vorgang_id, 'verfahren.verknuepft',
    jsonb_build_object('decision_id', _decision_id, 'kind', version.procedure_kind,
      'draft_version', entwurf.version, 'draft_hash', entwurf.content_hash)
  );
end
$$;
revoke all on function public.fraktion_berater_entscheidung_verknuepfen(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_berater_entscheidung_verknuepfen(uuid, uuid, uuid)
  to authenticated;

-- Veröffentlichung bleibt beim bestehenden Austauschdienst. Diese Funktion
-- prüft nur die Werkbank-Vorbedingung (beschlossenes Verfahren) und verknüpft
-- das erzeugte, unveränderliche Paket mit dem internen Vorgang.
create or replace function public.fraktion_berater_veroeffentlichen(
  _tenant_id uuid,
  _vorgang_id uuid,
  _recipient_tenant_id uuid,
  _titel text,
  _body text,
  _decision_outcome text,
  _decision_date date,
  _idempotency_key text
)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  vorgang public.fraktion_berater_vorgaenge;
  decision public.task_decisions;
  package jsonb;
  created_package_id uuid;
begin
  if not private.fraktion_workspace_allowed(
    _tenant_id, auth.uid(), 'fraktion.exchange.publish'
  ) then
    raise exception 'Für die Veröffentlichung fehlt die Austauschfreigabe.' using errcode = '42501';
  end if;

  select * into vorgang from public.fraktion_berater_vorgaenge
    where id = _vorgang_id and tenant_id = _tenant_id for update;
  if vorgang.id is null then
    raise exception 'Der Beratungsvorgang wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if vorgang.package_id is not null then
    raise exception 'Dieser Vorgang ist bereits veröffentlicht.' using errcode = '40001';
  end if;
  if vorgang.decision_id is null then
    raise exception 'Ohne verknüpftes Fraktionsverfahren ist keine Veröffentlichung möglich.'
      using errcode = '40001';
  end if;

  select * into decision from public.task_decisions
    where id = vorgang.decision_id and tenant_id = _tenant_id;
  if decision.id is null or decision.decided_at is null then
    raise exception 'Erst nach der Beschlussfassung darf veröffentlicht werden.' using errcode = '40001';
  end if;
  if _titel is null or length(btrim(_titel)) not between 1 and 200 then
    raise exception 'Der veröffentlichte Titel muss 1 bis 200 Zeichen lang sein.' using errcode = '22023';
  end if;
  if _body is null or length(btrim(_body)) not between 1 and 20000 then
    raise exception 'Der veröffentlichte Text muss 1 bis 20000 Zeichen lang sein.' using errcode = '22023';
  end if;
  if _decision_outcome is not null and length(btrim(_decision_outcome)) > 500 then
    raise exception 'Das veröffentlichte Ergebnis ist zu lang.' using errcode = '22023';
  end if;
  if _idempotency_key is null or length(btrim(_idempotency_key)) not between 8 and 120 then
    raise exception 'Ein Idempotenzschlüssel ist erforderlich.' using errcode = '22023';
  end if;

  package := public.publish_fraktion_exchange_package(
    gen_random_uuid(), _tenant_id, _recipient_tenant_id,
    'beschlusszusammenfassung', btrim(_titel), btrim(_body),
    btrim(_idempotency_key),
    jsonb_build_object('quelle', 'fraktion_berater_werkbank', 'vorgang_id', _vorgang_id),
    nullif(btrim(coalesce(_decision_outcome, '')), ''),
    coalesce(_decision_date, current_date), null, null, null
  );
  created_package_id := (package->>'id')::uuid;

  update public.fraktion_berater_vorgaenge
  set package_id = created_package_id, updated_at = now()
  where id = _vorgang_id and tenant_id = _tenant_id;

  perform private.fraktion_berater_audit(
    _tenant_id, _vorgang_id, 'veroeffentlicht',
    jsonb_build_object('package_id', created_package_id, 'recipient_tenant_id', _recipient_tenant_id)
  );
  return package;
end
$$;
revoke all on function public.fraktion_berater_veroeffentlichen(
  uuid, uuid, uuid, text, text, text, date, text
) from public, anon, authenticated, service_role;
grant execute on function public.fraktion_berater_veroeffentlichen(
  uuid, uuid, uuid, text, text, text, date, text
) to authenticated;
