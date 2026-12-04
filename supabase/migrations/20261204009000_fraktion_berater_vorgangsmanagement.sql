-- Parlamentarisches Vorgangsmanagement der Berater-Werkbank.
--
-- Die Werkbank orchestriert weiterhin die vorhandene Entscheidungsengine und
-- den vorhandenen Austauschdienst. Neu ist die Ablaufstruktur innerhalb eines
-- Vorgangs:
--
-- * Jedes Fraktionsverfahren ist eine nummerierte Runde und dauerhaft an genau
--   die festgestellte Entwurfsfassung gebunden, die es beraten hat.
-- * Fachliche Freigaben sind administrativ, Mitzeichnung und Beschluss sind
--   politisch. Ein politischer Beschluss setzt eine angenommene fachliche
--   Freigabe derselben Fassung voraus.
-- * Nach einer Ablehnung darf derselbe Vorgang überarbeitet werden: neue
--   Fassung, neue Runde, neue Entscheidung. Angenommene politische Beschlüsse
--   schließen den Vorgang ab.
-- * Veröffentlicht wird ausschließlich das tatsächlich festgestellte Ergebnis
--   der letzten politischen Runde, an mehrere ausdrücklich ausgewählte
--   Empfänger, mit einem ausdrücklich bestätigten Veröffentlichungstext.
--   Interne Entwürfe werden nie automatisch zum Pakettext.
--
-- Keine neue Entscheidungs-, Abstimmungs- oder Austauschlogik: Die Runden
-- verweisen auf `task_decisions`, `private.fraktion_decision_versions` und
-- `fraktion_exchange_packages`.

-- ---------------------------------------------------------------------------
-- 1. Runden und Veröffentlichungen
-- ---------------------------------------------------------------------------

-- Zusammengesetzte Fremdschlüssel brauchen eine eindeutige Zielkombination.
alter table public.fraktion_berater_entwuerfe
  add constraint fraktion_berater_entwurf_tenant_key unique (tenant_id, id);

create table public.fraktion_berater_runden (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  vorgang_id uuid not null,
  runde integer not null,
  verfahrensart text not null,
  ebene text generated always as (
    case when verfahrensart = 'fachliche_freigabe' then 'administrativ' else 'politisch' end
  ) stored,
  entwurf_id uuid not null,
  entwurf_version integer not null,
  entwurf_hash text not null,
  decision_id uuid not null references public.task_decisions(id) on delete restrict,
  decision_result jsonb,
  entscheidung text not null default 'offen',
  decided_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fraktion_berater_runde_nummer_check check (runde between 1 and 1000),
  constraint fraktion_berater_runde_art_check
    check (verfahrensart in ('beschluss','mitzeichnung','fachliche_freigabe')),
  constraint fraktion_berater_runde_entscheidung_check
    check (entscheidung in ('offen','angenommen','abgelehnt','unentschieden')),
  constraint fraktion_berater_runde_version_check check (entwurf_version between 1 and 10000),
  constraint fraktion_berater_runde_vorgang_fkey
    foreign key (tenant_id, vorgang_id)
    references public.fraktion_berater_vorgaenge (tenant_id, id) on delete cascade,
  constraint fraktion_berater_runde_entwurf_fkey
    foreign key (tenant_id, entwurf_id)
    references public.fraktion_berater_entwuerfe (tenant_id, id) on delete restrict,
  constraint fraktion_berater_runde_nummer_key unique (tenant_id, vorgang_id, runde),
  constraint fraktion_berater_runde_decision_key unique (tenant_id, decision_id)
);
create index fraktion_berater_runde_vorgang_idx
  on public.fraktion_berater_runden (tenant_id, vorgang_id, runde desc);
create index fraktion_berater_runde_decision_idx
  on public.fraktion_berater_runden (decision_id);

create table public.fraktion_berater_veroeffentlichungen (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  vorgang_id uuid not null,
  runde_id uuid not null references public.fraktion_berater_runden(id) on delete restrict,
  decision_id uuid not null references public.task_decisions(id) on delete restrict,
  package_id uuid not null references public.fraktion_exchange_packages(id) on delete restrict,
  recipient_tenant_id uuid not null references public.tenants(id) on delete restrict,
  content_hash text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint fraktion_berater_veroeffentlichung_vorgang_fkey
    foreign key (tenant_id, vorgang_id)
    references public.fraktion_berater_vorgaenge (tenant_id, id) on delete cascade,
  constraint fraktion_berater_veroeffentlichung_package_key unique (package_id),
  constraint fraktion_berater_veroeffentlichung_recipient_key
    unique (tenant_id, vorgang_id, recipient_tenant_id)
);
create index fraktion_berater_veroeffentlichung_vorgang_idx
  on public.fraktion_berater_veroeffentlichungen (tenant_id, vorgang_id, created_at);

alter table public.fraktion_berater_runden enable row level security;
alter table public.fraktion_berater_veroeffentlichungen enable row level security;
revoke all on public.fraktion_berater_runden
  from public, anon, authenticated, service_role;
revoke all on public.fraktion_berater_veroeffentlichungen
  from public, anon, authenticated, service_role;

-- Runden und Veröffentlichungen sind Nachweise. Eine Runde darf nur einmalig
-- vom festgestellten Ergebnis der bestehenden Entscheidungsengine ergänzt
-- werden; alles andere bleibt unverändert aufbewahrt.
create function private.guard_fraktion_berater_runde()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Runden bleiben unverändert aufbewahrt' using errcode = '42501';
  end if;
  if (new.id, new.tenant_id, new.vorgang_id, new.runde, new.verfahrensart,
      new.entwurf_id, new.entwurf_version, new.entwurf_hash, new.decision_id,
      new.created_by, new.created_at) is distinct from
     (old.id, old.tenant_id, old.vorgang_id, old.runde, old.verfahrensart,
      old.entwurf_id, old.entwurf_version, old.entwurf_hash, old.decision_id,
      old.created_by, old.created_at) then
    raise exception 'Die Bindung einer Runde ist unveränderlich' using errcode = '40001';
  end if;
  if old.decided_at is not null then
    raise exception 'Das Rundenergebnis ist bereits festgestellt' using errcode = '40001';
  end if;
  if new.decided_at is null or new.entscheidung = 'offen' then
    raise exception 'Eine Runde wird nur durch das festgestellte Ergebnis abgeschlossen'
      using errcode = '40001';
  end if;
  return new;
end
$$;
revoke all on function private.guard_fraktion_berater_runde()
  from public, anon, authenticated, service_role;
create trigger guard_fraktion_berater_runde
  before update or delete on public.fraktion_berater_runden
  for each row execute function private.guard_fraktion_berater_runde();

create function private.keep_fraktion_berater_veroeffentlichung()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  raise exception 'Veröffentlichungen bleiben unverändert aufbewahrt'
    using errcode = '42501';
end
$$;
revoke all on function private.keep_fraktion_berater_veroeffentlichung()
  from public, anon, authenticated, service_role;
create trigger keep_fraktion_berater_veroeffentlichung
  before update or delete on public.fraktion_berater_veroeffentlichungen
  for each row execute function private.keep_fraktion_berater_veroeffentlichung();

-- ---------------------------------------------------------------------------
-- 2. Ablaufregeln
-- ---------------------------------------------------------------------------

-- Ein Vorgang ist gesperrt, wenn er veröffentlicht ist, ein politischer
-- Beschluss angenommen wurde oder gerade eine Runde läuft. Eine abgelehnte
-- oder unentschiedene Runde sperrt nicht: Sie eröffnet die Überarbeitung.
create or replace function private.fraktion_berater_lock_reason(
  p_tenant uuid, p_vorgang uuid
) returns text language plpgsql stable security definer
set search_path = pg_catalog, public as $$
declare
  vorgang public.fraktion_berater_vorgaenge;
  latest public.fraktion_berater_runden;
begin
  select * into vorgang from public.fraktion_berater_vorgaenge
    where tenant_id = p_tenant and id = p_vorgang;
  if vorgang.id is null then
    return null;
  end if;

  if vorgang.package_id is not null
     or exists (
       select 1 from public.fraktion_berater_veroeffentlichungen x
       where x.tenant_id = p_tenant and x.vorgang_id = p_vorgang
     ) then
    return 'Der Vorgang ist veröffentlicht und unveränderlich.';
  end if;

  select * into latest from public.fraktion_berater_runden
    where tenant_id = p_tenant and vorgang_id = p_vorgang
    order by runde desc limit 1;

  if latest.id is not null and latest.ebene = 'politisch'
     and latest.entscheidung = 'angenommen' then
    return 'Der politische Beschluss ist festgestellt; Änderungen erfordern einen neuen Vorgang.';
  end if;
  if latest.id is not null and latest.entscheidung = 'offen' then
    return 'Ein Fraktionsverfahren läuft noch; bitte zuerst abschließen.';
  end if;
  return null;
end
$$;
revoke all on function private.fraktion_berater_lock_reason(uuid, uuid)
  from public, anon, authenticated, service_role;

-- Eine angenommene fachliche Freigabe gilt nur für exakt dieselbe Fassung.
create or replace function private.fraktion_berater_approved_draft(
  p_tenant uuid, p_vorgang uuid, p_hash text
) returns boolean language sql stable security definer
set search_path = pg_catalog, public as $$
  select exists (
    select 1 from public.fraktion_berater_runden r
    where r.tenant_id = p_tenant and r.vorgang_id = p_vorgang
      and r.verfahrensart = 'fachliche_freigabe'
      and r.entscheidung = 'angenommen'
      and r.entwurf_hash = p_hash
  )
$$;
revoke all on function private.fraktion_berater_approved_draft(uuid, uuid, text)
  from public, anon, authenticated, service_role;

create or replace function private.fraktion_berater_entscheidung_fuer(
  p_result jsonb
) returns text language sql immutable set search_path = pg_catalog as $$
  select case
    when p_result is null or nullif(btrim(coalesce(p_result->>'outcome', '')), '') is null
      then 'offen'
    when p_result->>'outcome' in ('accepted','selected') then 'angenommen'
    when p_result->>'outcome' = 'rejected' then 'abgelehnt'
    else 'unentschieden'
  end
$$;
revoke all on function private.fraktion_berater_entscheidung_fuer(jsonb)
  from public, anon, authenticated, service_role;

-- Die bestehende Entscheidungsengine bleibt allein maßgeblich. Der Trigger
-- übernimmt nur deren festgestelltes Ergebnis in die Runde.
create or replace function private.sync_fraktion_berater_runde()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  affected integer;
begin
  -- Eine Runde gilt erst mit der förmlichen Beschlussfassung als entschieden;
  -- eine bloße Vorschauauswertung schließt sie nicht ab.
  if new.decided_at is null then
    return new;
  end if;

  update public.fraktion_berater_runden r
  set decision_result = new.decision_result,
      decided_at = new.decided_at,
      entscheidung = case
        when new.decision_result is null then 'unentschieden'
        else private.fraktion_berater_entscheidung_fuer(new.decision_result)
      end,
      updated_at = now()
  where r.decision_id = new.id
    and r.tenant_id = new.tenant_id
    and (r.decision_result is distinct from new.decision_result
      or r.decided_at is distinct from new.decided_at);
  get diagnostics affected = row_count;

  if affected > 0 then
    update public.fraktion_berater_vorgaenge v
    set updated_at = now()
    where v.tenant_id = new.tenant_id
      and v.id = (select r.vorgang_id from public.fraktion_berater_runden r
        where r.decision_id = new.id limit 1);
  end if;
  return new;
end
$$;
revoke all on function private.sync_fraktion_berater_runde()
  from public, anon, authenticated, service_role;
create trigger sync_fraktion_berater_runde
  after update of decision_result, decided_at on public.task_decisions
  for each row execute function private.sync_fraktion_berater_runde();

-- ---------------------------------------------------------------------------
-- 3. Interne Projektion
-- ---------------------------------------------------------------------------

create or replace function public.fraktion_berater_overview(_tenant_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public as $$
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
        'decision_id', coalesce(latest_round.decision_id, v.decision_id),
        'verfahrensart', coalesce(latest_round.verfahrensart, v.verfahrensart),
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
        'festgelegt', case when f.id is null then null else jsonb_build_object(
          'id', f.id,
          'version', f.version,
          'text', f.text,
          'status', f.status,
          'content_hash', f.content_hash,
          'created_at', f.created_at
        ) end,
        'fassungen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', e.id,
            'version', e.version,
            'text', e.text,
            'status', e.status,
            'content_hash', e.content_hash,
            'created_at', e.created_at
          ) order by e.version)
          from public.fraktion_berater_entwuerfe e
          where e.tenant_id = v.tenant_id and e.vorgang_id = v.id
        ), '[]'::jsonb),
        'runden', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', r.id,
            'runde', r.runde,
            'verfahrensart', r.verfahrensart,
            'ebene', r.ebene,
            'entwurf_id', r.entwurf_id,
            'entwurf_version', r.entwurf_version,
            'entwurf_hash', r.entwurf_hash,
            'decision_id', r.decision_id,
            'decision_status', rd.status,
            'decision_result', r.decision_result,
            'entscheidung', r.entscheidung,
            'decided_at', r.decided_at,
            'created_at', r.created_at
          ) order by r.runde)
          from public.fraktion_berater_runden r
          left join public.task_decisions rd
            on rd.id = r.decision_id and rd.tenant_id = r.tenant_id
          where r.tenant_id = v.tenant_id and r.vorgang_id = v.id
        ), '[]'::jsonb),
        'veroeffentlichungen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', x.id,
            'package_id', x.package_id,
            'recipient_tenant_id', x.recipient_tenant_id,
            'recipient_name', rt.name,
            'package_status', px.status,
            'published_at', px.published_at,
            'runde', rr.runde,
            'decision_id', x.decision_id,
            'created_at', x.created_at
          ) order by x.created_at)
          from public.fraktion_berater_veroeffentlichungen x
          join public.tenants rt on rt.id = x.recipient_tenant_id
          join public.fraktion_exchange_packages px on px.id = x.package_id
          join public.fraktion_berater_runden rr on rr.id = x.runde_id
          where x.tenant_id = v.tenant_id and x.vorgang_id = v.id
        ), '[]'::jsonb),
        'entscheidung', latest_round.entscheidung,
        'status', case
          when v.package_id is not null
            or exists (
              select 1 from public.fraktion_berater_veroeffentlichungen x
              where x.tenant_id = v.tenant_id and x.vorgang_id = v.id
            ) then 'veroeffentlicht'
          when latest_round.ebene = 'politisch'
            and latest_round.entscheidung = 'angenommen' then 'beschlossen'
          when latest_round.entscheidung = 'offen' then case latest_round.verfahrensart
            when 'fachliche_freigabe' then 'freigabe'
            when 'mitzeichnung' then 'mitzeichnung'
            else 'beschluss'
          end
          when latest_round.entscheidung in ('abgelehnt','unentschieden') then 'ueberarbeitung'
          when b.status = 'festgelegt' then 'festgestellt'
          when b.id is not null then 'entwurf'
          else 'analyse'
        end
      ) as item,
      coalesce(v.updated_at, v.created_at) as sort_at
    from public.fraktion_berater_vorgaenge v
    join public.dossiers d on d.id = v.dossier_id and d.tenant_id = v.tenant_id
    left join public.legal_acts a on a.id = v.rechtsakt_id
    left join lateral (
      select r.id, r.runde, r.verfahrensart, r.ebene, r.entscheidung, r.decision_id
      from public.fraktion_berater_runden r
      where r.tenant_id = v.tenant_id and r.vorgang_id = v.id
      order by r.runde desc
      limit 1
    ) latest_round on true
    left join public.task_decisions td
      on td.id = coalesce(latest_round.decision_id, v.decision_id)
      and td.tenant_id = v.tenant_id
    left join public.fraktion_exchange_packages p
      on p.id = v.package_id and p.source_tenant_id = v.tenant_id
    left join lateral (
      select e.id, e.version, e.text, e.status, e.content_hash, e.created_at
      from public.fraktion_berater_entwuerfe e
      where e.tenant_id = v.tenant_id and e.vorgang_id = v.id
      order by e.version desc
      limit 1
    ) b on true
    left join lateral (
      select e.id, e.version, e.text, e.status, e.content_hash, e.created_at
      from public.fraktion_berater_entwuerfe e
      where e.tenant_id = v.tenant_id and e.vorgang_id = v.id
        and e.status = 'festgelegt'
      order by e.version desc
      limit 1
    ) f on true
    where v.tenant_id = _tenant_id
  ) rows;

  return result;
end
$$;
revoke all on function public.fraktion_berater_overview(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_berater_overview(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Arbeitsstand: Analyse, Fassungen
-- ---------------------------------------------------------------------------

create or replace function public.fraktion_berater_save(
  _tenant_id uuid,
  _titel text,
  _dossier_id uuid,
  _rechtsakt_id uuid default null,
  _parlis_referenz text default null,
  _id uuid default null
)
returns uuid language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  saved_id uuid;
  existing public.fraktion_berater_vorgaenge;
  lock_reason text;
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
    lock_reason := private.fraktion_berater_lock_reason(_tenant_id, _id);
    if lock_reason is not null then
      raise exception '%', lock_reason using errcode = '40001';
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
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  vorgang public.fraktion_berater_vorgaenge;
  next_version integer;
  saved public.fraktion_berater_entwuerfe;
  lock_reason text;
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
  lock_reason := private.fraktion_berater_lock_reason(_tenant_id, _vorgang_id);
  if lock_reason is not null then
    raise exception '%', lock_reason using errcode = '40001';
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
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  vorgang public.fraktion_berater_vorgaenge;
  saved public.fraktion_berater_entwuerfe;
  lock_reason text;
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
  lock_reason := private.fraktion_berater_lock_reason(_tenant_id, _vorgang_id);
  if lock_reason is not null then
    raise exception '%', lock_reason using errcode = '40001';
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

-- ---------------------------------------------------------------------------
-- 5. Runden: Verfahren der bestehenden Entscheidungsengine
-- ---------------------------------------------------------------------------

drop function public.fraktion_berater_entscheidung_verknuepfen(uuid, uuid, uuid);

create function public.fraktion_berater_entscheidung_verknuepfen(
  _tenant_id uuid, _vorgang_id uuid, _decision_id uuid
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  vorgang public.fraktion_berater_vorgaenge;
  entwurf public.fraktion_berater_entwuerfe;
  version private.fraktion_decision_versions;
  decision public.task_decisions;
  lock_reason text;
  next_round integer;
  saved public.fraktion_berater_runden;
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
  lock_reason := private.fraktion_berater_lock_reason(_tenant_id, _vorgang_id);
  if lock_reason is not null then
    raise exception '%', lock_reason using errcode = '40001';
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
  if decision.decided_at is not null or decision.decision_result is not null then
    raise exception 'Eine bereits abgeschlossene Entscheidung eröffnet keine neue Runde.'
      using errcode = '40001';
  end if;

  if version.procedure_kind = 'beschluss'
     and not private.fraktion_berater_approved_draft(
       _tenant_id, _vorgang_id, entwurf.content_hash) then
    raise exception 'Ein politischer Beschluss setzt eine angenommene fachliche Freigabe derselben Fassung voraus.'
      using errcode = '40001';
  end if;

  select coalesce(max(runde), 0) + 1 into next_round
    from public.fraktion_berater_runden
    where tenant_id = _tenant_id and vorgang_id = _vorgang_id;

  insert into public.fraktion_berater_runden (
    tenant_id, vorgang_id, runde, verfahrensart,
    entwurf_id, entwurf_version, entwurf_hash,
    decision_id, decision_result, entscheidung, decided_at, created_by
  ) values (
    _tenant_id, _vorgang_id, next_round, version.procedure_kind,
    entwurf.id, entwurf.version, entwurf.content_hash,
    _decision_id, decision.decision_result,
    private.fraktion_berater_entscheidung_fuer(decision.decision_result),
    decision.decided_at, auth.uid()
  ) returning * into saved;

  update public.fraktion_berater_vorgaenge
  set decision_id = _decision_id,
      verfahrensart = version.procedure_kind,
      updated_at = now()
  where id = _vorgang_id and tenant_id = _tenant_id;

  perform private.fraktion_berater_audit(
    _tenant_id, _vorgang_id, 'verfahren.runde_gestartet',
    jsonb_build_object(
      'runde', saved.runde,
      'verfahrensart', saved.verfahrensart,
      'ebene', saved.ebene,
      'decision_id', _decision_id,
      'entwurf_id', entwurf.id,
      'draft_version', entwurf.version,
      'draft_hash', entwurf.content_hash
    )
  );

  return jsonb_build_object(
    'id', saved.id, 'runde', saved.runde,
    'verfahrensart', saved.verfahrensart, 'ebene', saved.ebene,
    'entwurf_id', saved.entwurf_id,
    'entwurf_version', saved.entwurf_version, 'entwurf_hash', saved.entwurf_hash,
    'decision_id', saved.decision_id, 'entscheidung', saved.entscheidung,
    'decided_at', saved.decided_at, 'created_at', saved.created_at
  );
end
$$;
revoke all on function public.fraktion_berater_entscheidung_verknuepfen(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktion_berater_entscheidung_verknuepfen(uuid, uuid, uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Veröffentlichung: festgestelltes Ergebnis, bestätigter Text,
--    mehrere ausdrücklich gewählte Empfänger
-- ---------------------------------------------------------------------------

drop function public.fraktion_berater_veroeffentlichen(
  uuid, uuid, uuid, text, text, text, date, text
);

create function public.fraktion_berater_veroeffentlichen(
  _tenant_id uuid,
  _vorgang_id uuid,
  _recipient_tenant_ids uuid[],
  _titel text,
  _body text,
  _text_bestaetigt boolean,
  _idempotency_key text
)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  vorgang public.fraktion_berater_vorgaenge;
  latest public.fraktion_berater_runden;
  decision public.task_decisions;
  recipients uuid[];
  recipient uuid;
  package jsonb;
  package_id uuid;
  packages jsonb := '[]'::jsonb;
  first_package uuid;
  outcome_label text;
  outcome_counts text;
  outcome_text text;
  decision_date date;
  title text;
  body text;
  body_hash text;
  drafted_from_internal boolean;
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
  if vorgang.package_id is not null
     or exists (
       select 1 from public.fraktion_berater_veroeffentlichungen x
       where x.tenant_id = _tenant_id and x.vorgang_id = _vorgang_id
     ) then
    raise exception 'Dieser Vorgang ist bereits veröffentlicht.' using errcode = '40001';
  end if;

  select * into latest from public.fraktion_berater_runden
    where tenant_id = _tenant_id and vorgang_id = _vorgang_id
    order by runde desc limit 1;
  if latest.id is null then
    raise exception 'Ohne Fraktionsverfahren ist keine Veröffentlichung möglich.'
      using errcode = '40001';
  end if;
  if latest.ebene <> 'politisch' then
    raise exception 'Eine administrative fachliche Freigabe ist kein Beschluss und wird nicht veröffentlicht.'
      using errcode = '40001';
  end if;
  if latest.decided_at is null or latest.entscheidung = 'offen' then
    raise exception 'Erst nach der Beschlussfassung darf veröffentlicht werden.' using errcode = '40001';
  end if;
  if latest.entwurf_hash is distinct from (
    select e.content_hash from public.fraktion_berater_entwuerfe e
    where e.tenant_id = _tenant_id and e.vorgang_id = _vorgang_id
    order by e.version desc limit 1
  ) then
    raise exception 'Der Vorgang wurde nach dem Beschluss überarbeitet; bitte neu beschließen.'
      using errcode = '40001';
  end if;

  select * into decision from public.task_decisions
    where id = latest.decision_id and tenant_id = _tenant_id;
  if decision.id is null or decision.decided_at is null then
    raise exception 'Das festgestellte Ergebnis des Beschlusses fehlt.' using errcode = '40001';
  end if;

  if _titel is null or length(btrim(_titel)) not between 1 and 200 then
    raise exception 'Der veröffentlichte Titel muss 1 bis 200 Zeichen lang sein.' using errcode = '22023';
  end if;
  if _body is null or length(btrim(_body)) not between 1 and 20000 then
    raise exception 'Der veröffentlichte Text muss 1 bis 20000 Zeichen lang sein.' using errcode = '22023';
  end if;
  if _text_bestaetigt is not true then
    raise exception 'Der Veröffentlichungstext muss ausdrücklich als Veröffentlichungstext bestätigt werden.'
      using errcode = '22023';
  end if;
  if _idempotency_key is null or length(btrim(_idempotency_key)) not between 8 and 60 then
    raise exception 'Ein Idempotenzschlüssel ist erforderlich.' using errcode = '22023';
  end if;

  if _recipient_tenant_ids is null or cardinality(_recipient_tenant_ids) = 0 then
    raise exception 'Mindestens ein Empfänger muss ausdrücklich ausgewählt werden.' using errcode = '22023';
  end if;
  if cardinality(_recipient_tenant_ids) > 20 then
    raise exception 'Höchstens 20 Empfänger je Veröffentlichung.' using errcode = '22023';
  end if;
  if array_position(_recipient_tenant_ids, null) is not null then
    raise exception 'Unzulässige Empfängerliste.' using errcode = '22023';
  end if;

  select array_agg(distinct entry order by entry) into recipients
  from unnest(_recipient_tenant_ids) as entry;

  foreach recipient in array recipients loop
    if recipient = _tenant_id then
      raise exception 'Die eigene Fraktion kann kein Empfänger sein.' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.tenants t
      where t.id = recipient and t.is_active and t.tenant_type = 'buero'
    ) then
      raise exception 'Empfänger % ist kein aktives Büro.', recipient using errcode = '42501';
    end if;
  end loop;

  outcome_label := case coalesce(decision.decision_result->>'outcome', '')
    when 'accepted' then 'Angenommen'
    when 'rejected' then 'Abgelehnt'
    when 'tie' then 'Unentschieden (Stimmengleichheit)'
    when 'no_quorum' then 'Kein Quorum'
    when 'no_votes' then 'Keine Antworten'
    when 'selected' then coalesce(decision.decision_result->'winner'->>'label', 'Option gewählt')
    else 'Ergebnis festgestellt'
  end;
  outcome_counts := public.decision_result_summary(latest.decision_id);
  outcome_text := left(
    outcome_label || case
      when outcome_counts is not null and outcome_counts <> 'Keine Antworten'
        then ' · ' || outcome_counts
      else ''
    end,
    500
  );
  decision_date := latest.decided_at::date;
  title := btrim(_titel);
  body := btrim(_body);
  body_hash := md5(body);
  drafted_from_internal := body_hash = latest.entwurf_hash;

  foreach recipient in array recipients loop
    -- Ein Paket je Empfänger: Der Austauschdienst adressiert genau eine
    -- Fraktion-Büro-Beziehung und prüft Freigabe und Bestätigung selbst.
    package := public.publish_fraktion_exchange_package(
      gen_random_uuid(), _tenant_id, recipient,
      'beschlusszusammenfassung', title, body,
      left(btrim(_idempotency_key), 60) || ':' || recipient::text,
      jsonb_build_object(
        'quelle', 'fraktion_berater_werkbank',
        'vorgang_id', _vorgang_id,
        'runde', latest.runde,
        'fraktion_decision_id', latest.decision_id,
        'entwurf_version', latest.entwurf_version,
        'entwurf_hash', latest.entwurf_hash,
        'entscheidung', latest.entscheidung,
        'text_bestaetigt', true,
        'text_hash', body_hash,
        'text_aus_entwurf', drafted_from_internal
      ),
      outcome_text, decision_date, null, null, null
    );
    package_id := (package->>'id')::uuid;
    if first_package is null then first_package := package_id; end if;

    insert into public.fraktion_berater_veroeffentlichungen (
      tenant_id, vorgang_id, runde_id, decision_id, package_id,
      recipient_tenant_id, content_hash, created_by
    ) values (
      _tenant_id, _vorgang_id, latest.id, latest.decision_id, package_id,
      recipient, md5(package::text), auth.uid()
    );

    packages := packages || jsonb_build_array(jsonb_build_object(
      'package_id', package_id,
      'recipient_tenant_id', recipient,
      'status', package->>'status',
      'published_at', package->>'published_at'
    ));
  end loop;

  update public.fraktion_berater_vorgaenge
  set package_id = first_package, updated_at = now()
  where id = _vorgang_id and tenant_id = _tenant_id;

  perform private.fraktion_berater_audit(
    _tenant_id, _vorgang_id, 'veroeffentlicht',
    jsonb_build_object(
      'runde', latest.runde,
      'decision_id', latest.decision_id,
      'entscheidung', latest.entscheidung,
      'decision_outcome', outcome_text,
      'text_bestaetigt', true,
      'text_aus_entwurf', drafted_from_internal,
      'text_hash', body_hash,
      'recipients', to_jsonb(recipients),
      'packages', packages
    )
  );

  return jsonb_build_object(
    'vorgang_id', _vorgang_id,
    'runde', latest.runde,
    'entscheidung', latest.entscheidung,
    'decision_outcome', outcome_text,
    'decision_date', decision_date,
    'packages', packages
  );
end
$$;
revoke all on function public.fraktion_berater_veroeffentlichen(
  uuid, uuid, uuid[], text, text, boolean, text
) from public, anon, authenticated, service_role;
grant execute on function public.fraktion_berater_veroeffentlichen(
  uuid, uuid, uuid[], text, text, boolean, text
) to authenticated;
