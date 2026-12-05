-- Parlamentarisches Beschlussregister der Fraktion.
--
-- Das Register ist keine zweite Entscheidungsengine. Es liest ausschließlich
-- vorhandene Daten:
--
-- * Entscheidungsengine (`task_decisions`, Teilnahmen, Antworten, Phase,
--   Ergebnis, Umsetzungsbeginn),
-- * verbindliche Fassung (`private.fraktion_decision_versions`),
-- * Beratungsrunden (`fraktion_berater_runden`),
-- * Beratungsvorgänge (`fraktion_berater_vorgaenge`),
-- * Arbeitskreisverknüpfungen und -zuständigkeiten
--   (`fraktion_arbeitskreis_verknuepfungen`, `..._zustaendigkeiten`),
-- * Folgeaufgaben (`decision_follow_up_jobs`, `decision_follow_up_effects`).
--
-- Neu ist nur die Umsetzungsverfolgung als interne Arbeitsliste der Fraktion.
-- Ein freigegebener Beschluss kann ausdrücklich als lokale Büroaufgabe
-- übernommen werden. Die Übernahme schreibt niemals in die Entscheidung, ihre
-- Antworten, Fassung oder Runden zurück; der lokale Bearbeitungsstand bleibt
-- ausschließlich im Büro.
--
-- Die Register- und Startseitenprojektionen sind serverseitig, begrenzen die
-- Suche nicht auf 50 Zeilen und liefern vollständige Zählungen. Eine
-- Freischaltung bleibt wie bei der Entscheidungsengine erforderlich
-- (`private.fraktion_decision_release`); die Aktion
-- `fraktion.decisions.read` wird zusätzlich ausdrücklich geprüft.

-- ---------------------------------------------------------------------------
-- 1. Umsetzungsverfolgung
-- ---------------------------------------------------------------------------

-- Reference tables are dropped explicitly in each DO block; errors roll back creation.
-- Existing objects may predate their migration-history entry. Accept only
-- an exact structural match; never silently skip an incompatible table.
DO $schema_guard$
DECLARE actual oid; expected oid;
BEGIN
  CREATE TABLE private.migration_expected_fraktion_decision_umsetzung (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  decision_id uuid not null references public.task_decisions(id) on delete cascade,
  bezeichnung text not null,
  status text not null default 'offen'
    check (status in ('offen', 'laufend', 'erledigt', 'verworfen')),
  faellig_am date,
  verantwortlich_user_id uuid references auth.users(id) on delete set null,
  notiz text,
  erledigt_am timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fraktion_decision_umsetzung_bezeichnung_check
    check (length(btrim(bezeichnung)) between 1 and 200
      and bezeichnung !~ '[[:cntrl:]&&[^\n\t]]'),
  constraint fraktion_decision_umsetzung_notiz_check
    check (notiz is null
      or (length(btrim(notiz)) between 1 and 2000
        and notiz !~ '[[:cntrl:]&&[^\n\t]]')),
  constraint fraktion_decision_umsetzung_erledigt_check
    check ((status = 'erledigt') = (erledigt_am is not null)),
  constraint fraktion_decision_umsetzung_name_key
    unique (tenant_id, decision_id, bezeichnung));
  expected := 'private.migration_expected_fraktion_decision_umsetzung'::regclass;
  actual := to_regclass('public.fraktion_decision_umsetzung');
  IF actual IS NULL THEN
    CREATE TABLE public.fraktion_decision_umsetzung (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  decision_id uuid not null references public.task_decisions(id) on delete cascade,
  bezeichnung text not null,
  status text not null default 'offen'
    check (status in ('offen', 'laufend', 'erledigt', 'verworfen')),
  faellig_am date,
  verantwortlich_user_id uuid references auth.users(id) on delete set null,
  notiz text,
  erledigt_am timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fraktion_decision_umsetzung_bezeichnung_check
    check (length(btrim(bezeichnung)) between 1 and 200
      and bezeichnung !~ '[[:cntrl:]&&[^\n\t]]'),
  constraint fraktion_decision_umsetzung_notiz_check
    check (notiz is null
      or (length(btrim(notiz)) between 1 and 2000
        and notiz !~ '[[:cntrl:]&&[^\n\t]]')),
  constraint fraktion_decision_umsetzung_erledigt_check
    check ((status = 'erledigt') = (erledigt_am is not null)),
  constraint fraktion_decision_umsetzung_name_key
    unique (tenant_id, decision_id, bezeichnung));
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
      RAISE EXCEPTION 'Existing public.fraktion_decision_umsetzung differs from the migration schema; reconcile explicitly before deployment';
    END IF;
  END IF;
  DROP TABLE private.migration_expected_fraktion_decision_umsetzung;
END
$schema_guard$;
DROP INDEX IF EXISTS public.fraktion_decision_umsetzung_decision_idx;
create index fraktion_decision_umsetzung_decision_idx
  on public.fraktion_decision_umsetzung (tenant_id, decision_id, status);
DROP INDEX IF EXISTS public.fraktion_decision_umsetzung_due_idx;
create index fraktion_decision_umsetzung_due_idx
  on public.fraktion_decision_umsetzung (tenant_id, faellig_am)
  where status <> 'erledigt';

alter table public.fraktion_decision_umsetzung enable row level security;
revoke all on public.fraktion_decision_umsetzung
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Ausdrückliche Übernahme als lokale Büroaufgabe
-- ---------------------------------------------------------------------------

-- Reference tables are dropped explicitly in each DO block; errors roll back creation.
-- Existing objects may predate their migration-history entry. Accept only
-- an exact structural match; never silently skip an incompatible table.
DO $schema_guard$
DECLARE actual oid; expected oid;
BEGIN
  CREATE TABLE private.migration_expected_fraktion_decision_task_adoptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  decision_id uuid not null references public.task_decisions(id) on delete restrict,
  decision_tenant_id uuid not null references public.tenants(id) on delete restrict,
  task_id uuid not null references public.tasks(id) on delete restrict,
  package_id uuid not null references public.fraktion_exchange_packages(id) on delete restrict,
  idempotency_key text not null,
  adopted_by uuid not null references auth.users(id),
  adopted_at timestamptz not null default now(),
  constraint fraktion_decision_adoption_key_check
    check (length(btrim(idempotency_key)) between 8 and 120),
  constraint fraktion_decision_adoption_tenant_key unique (tenant_id, decision_id),
  constraint fraktion_decision_adoption_task_key unique (task_id),
  constraint fraktion_decision_adoption_idempotency_key
    unique (tenant_id, idempotency_key));
  expected := 'private.migration_expected_fraktion_decision_task_adoptions'::regclass;
  actual := to_regclass('public.fraktion_decision_task_adoptions');
  IF actual IS NULL THEN
    CREATE TABLE public.fraktion_decision_task_adoptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  decision_id uuid not null references public.task_decisions(id) on delete restrict,
  decision_tenant_id uuid not null references public.tenants(id) on delete restrict,
  task_id uuid not null references public.tasks(id) on delete restrict,
  package_id uuid not null references public.fraktion_exchange_packages(id) on delete restrict,
  idempotency_key text not null,
  adopted_by uuid not null references auth.users(id),
  adopted_at timestamptz not null default now(),
  constraint fraktion_decision_adoption_key_check
    check (length(btrim(idempotency_key)) between 8 and 120),
  constraint fraktion_decision_adoption_tenant_key unique (tenant_id, decision_id),
  constraint fraktion_decision_adoption_task_key unique (task_id),
  constraint fraktion_decision_adoption_idempotency_key
    unique (tenant_id, idempotency_key));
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
      RAISE EXCEPTION 'Existing public.fraktion_decision_task_adoptions differs from the migration schema; reconcile explicitly before deployment';
    END IF;
  END IF;
  DROP TABLE private.migration_expected_fraktion_decision_task_adoptions;
END
$schema_guard$;
DROP INDEX IF EXISTS public.fraktion_decision_adoption_decision_idx;
create index fraktion_decision_adoption_decision_idx
  on public.fraktion_decision_task_adoptions (decision_id, tenant_id);

alter table public.fraktion_decision_task_adoptions enable row level security;
revoke all on public.fraktion_decision_task_adoptions
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Helfer
-- ---------------------------------------------------------------------------

create or replace function private.beschlussregister_allowed(
  p_tenant uuid, p_user uuid
) returns boolean language sql stable security definer
set search_path = pg_catalog as $$
  select p_user is not null and auth.uid() = p_user
    and private.fraktion_decision_allowed(
      p_tenant, p_user, 'fraktion.decisions.read'
    )
$$;
revoke all on function private.beschlussregister_allowed(uuid, uuid)
  from public, anon, authenticated, service_role;

-- Prüft und normalisiert die ausdrücklich unterstützten Filter. Unbekannte
-- Felder oder ungültige Werte werden abgewiesen; ein Cursor darf nicht mit
-- anderen Filtern weiterverwendet werden.
create or replace function private.beschlussregister_filter(p_filter jsonb)
returns jsonb language plpgsql immutable security definer
set search_path = pg_catalog as $$
declare
  v_key text;
  v_value text;
begin
  if p_filter is null then
    return '{}'::jsonb;
  end if;
  if jsonb_typeof(p_filter) <> 'object' or octet_length(p_filter::text) > 4096 then
    raise exception 'Ungültiger Beschlussregister-Filter.' using errcode = '22023';
  end if;

  for v_key in select jsonb_object_keys(p_filter) loop
    if v_key not in (
      'phase', 'verfahrensart', 'ergebnis', 'zustaendig', 'arbeitskreis',
      'veroeffentlicht', 'umsetzung', 'folgeaufgabe', 'von', 'bis'
    ) then
      raise exception 'Unbekannter Beschlussregister-Filter: %', v_key
        using errcode = '22023';
    end if;
    if jsonb_typeof(p_filter -> v_key) = 'null' then
      continue;
    end if;
  end loop;

  if p_filter ? 'phase' then
    v_value := p_filter ->> 'phase';
    if v_value not in ('voting', 'questions', 'decided', 'implementation', 'archived') then
      raise exception 'Unbekannte Beschlussphase.' using errcode = '22023';
    end if;
  end if;
  if p_filter ? 'verfahrensart' then
    if (p_filter ->> 'verfahrensart') not in ('beschluss', 'mitzeichnung', 'fachliche_freigabe') then
      raise exception 'Unbekannte Verfahrensart.' using errcode = '22023';
    end if;
  end if;
  if p_filter ? 'umsetzung' then
    if (p_filter ->> 'umsetzung') not in ('offen', 'laufend', 'erledigt', 'keine') then
      raise exception 'Unbekannter Umsetzungsfilter.' using errcode = '22023';
    end if;
  end if;
  if p_filter ? 'folgeaufgabe' then
    if (p_filter ->> 'folgeaufgabe') not in ('offen', 'fehlgeschlagen', 'keine') then
      raise exception 'Unbekannter Folgeaufgabenfilter.' using errcode = '22023';
    end if;
  end if;
  if p_filter ? 'veroeffentlicht' then
    if jsonb_typeof(p_filter -> 'veroeffentlicht') <> 'boolean' then
      raise exception 'Der Veröffentlichungsfilter ist ein Wahrheitswert.'
        using errcode = '22023';
    end if;
  end if;
  if p_filter ? 'zustaendig' then
    perform (p_filter ->> 'zustaendig')::uuid;
  end if;
  if p_filter ? 'arbeitskreis' then
    perform (p_filter ->> 'arbeitskreis')::uuid;
  end if;
  if p_filter ? 'ergebnis' then
    if length(btrim(p_filter ->> 'ergebnis')) not between 1 and 100 then
      raise exception 'Der Ergebnisfilter ist zu lang.' using errcode = '22023';
    end if;
  end if;
  if p_filter ? 'von' then
    perform (p_filter ->> 'von')::date;
  end if;
  if p_filter ? 'bis' then
    perform (p_filter ->> 'bis')::date;
  end if;

  return p_filter;
exception
  when invalid_text_representation or datetime_field_overflow then
    raise exception 'Ungültiger Beschlussregister-Filter.' using errcode = '22023';
end
$$;
revoke all on function private.beschlussregister_filter(jsonb)
  from public, anon, authenticated, service_role;

-- Veröffentlichte Beschlusszusammenfassungen eines Beschlusses. Die
-- Veröffentlichung läuft ausschließlich über den vorhandenen Austauschdienst
-- und den verknüpften Beratungsvorgang.
create or replace function private.beschlussveroeffentlichungen(
  p_tenant uuid, p_decision uuid
) returns jsonb language sql stable security definer
set search_path = pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'version', p.version,
    'status', p.status,
    'recipient_tenant_id', p.recipient_tenant_id,
    'recipient_tenant_name', rt.name,
    'published_at', p.published_at,
    'revoked_at', p.revoked_at,
    'title', p.title,
    'decision_outcome', p.decision_outcome,
    'decision_date', p.decision_date
  ) order by p.published_at desc, p.version desc), '[]'::jsonb)
  from public.fraktion_berater_vorgaenge v
  join public.fraktion_exchange_packages p on p.id = v.package_id
  join public.tenants rt on rt.id = p.recipient_tenant_id
  where v.tenant_id = p_tenant and v.decision_id = p_decision
$$;
revoke all on function private.beschlussveroeffentlichungen(uuid, uuid)
  from public, anon, authenticated, service_role;

-- Ein Zeileneintrag des Registers. Alle Angaben stammen aus vorhandenen
-- Tabellen; die Umsetzung ist die einzige neue Arbeitsliste.
create or replace function private.beschlussregister_item(
  p_tenant uuid, p_decision uuid, p_user uuid
) returns jsonb language sql stable security definer
set search_path = pg_catalog as $$
  select jsonb_build_object(
    'id', d.id,
    'title', d.title,
    'beschreibung', left(coalesce(d.description, ''), 400),
    'status', d.status,
    'phase', d.phase,
    'priority', coalesce(d.priority, 0),
    'response_deadline', d.response_deadline,
    'created_at', d.created_at,
    'decided_at', d.decided_at,
    'implementation_started_at', d.implementation_started_at,
    'archived_at', d.archived_at,
    'visible_to_all', d.visible_to_all,
    'decision_result', d.decision_result,
    'ergebnis', d.decision_result ->> 'outcome',
    'created_by', d.created_by,
    'created_by_name', cp.display_name,
    'verfahrensart', v.procedure_kind,
    'fassung', case when v.decision_id is null then null else jsonb_build_object(
      'kind', v.procedure_kind,
      'draft', v.draft_version,
      'hash', v.content_hash,
      'created_at', v.created_at
    ) end,
    'is_participant', exists (
      select 1 from public.task_decision_participants p
      where p.decision_id = d.id and p.user_id = p_user
    ),
    'has_responded', exists (
      select 1 from public.task_decision_responses r
      join public.task_decision_participants p
        on p.id = r.participant_id and p.decision_id = d.id
      where d.id = d.id and p.user_id = p_user and p.decision_id = d.id
        and r.parent_response_id is null
    ),
    'task', case when d.task_id is null then null else jsonb_build_object(
      'title', (select task.title from public.tasks task where task.id = d.task_id)
    ) end,
    'follow_up_pending', (
      select count(*) from public.decision_follow_up_jobs j
      where j.decision_id = d.id and j.status in ('pending', 'processing')
    ),
    'follow_up_failed', (
      select count(*) from public.decision_follow_up_jobs j
      where j.decision_id = d.id and j.status = 'failed'
    ),
    'runden', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'runde', r.runde,
        'verfahrensart', r.verfahrensart,
        'entscheidung', r.entscheidung,
        'decided_at', r.decided_at,
        'entwurf_version', r.entwurf_version,
        'entwurf_hash', r.entwurf_hash
      ) order by r.runde)
      from public.fraktion_berater_runden r
      where r.tenant_id = p_tenant and r.decision_id = d.id
    ), '[]'::jsonb),
    'zustaendigkeiten', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', z.user_id,
        'name', zp.display_name,
        'rolle', z.rolle,
        'arbeitskreis', k.name,
        'bezug', l.bezeichnung
      ) order by z.rolle, zp.display_name)
      from public.fraktion_arbeitskreis_zustaendigkeiten z
      join public.fraktion_arbeitskreis_verknuepfungen l
        on l.tenant_id = z.tenant_id and l.arbeitskreis_id = z.arbeitskreis_id
        and l.id = z.verknuepfung_id
      join public.fraktion_arbeitskreise k
        on k.tenant_id = z.tenant_id and k.id = z.arbeitskreis_id
      left join public.profiles zp on zp.user_id = z.user_id
      where z.tenant_id = p_tenant and l.ziel_art = 'entscheidung'
        and l.ziel_id = d.id
    ), '[]'::jsonb),
    'arbeitskreise', coalesce((
      select jsonb_agg(distinct jsonb_build_object(
        'id', k.id, 'name', k.name
      ))
      from public.fraktion_arbeitskreis_verknuepfungen l
      join public.fraktion_arbeitskreise k
        on k.tenant_id = l.tenant_id and k.id = l.arbeitskreis_id
      where l.tenant_id = p_tenant and l.ziel_art = 'entscheidung'
        and l.ziel_id = d.id
    ), '[]'::jsonb),
    'veroeffentlichungen', private.beschlussveroeffentlichungen(p_tenant, d.id),
    'veroeffentlicht', exists (
      select 1
      from public.fraktion_berater_vorgaenge v
      join public.fraktion_exchange_packages p on p.id = v.package_id
      where v.tenant_id = p_tenant and v.decision_id = d.id
        and p.status = 'published'
    ),
    'folgeaufgaben', jsonb_build_object(
      'offen', (
        select count(*) from public.decision_follow_up_jobs j
        where j.decision_id = d.id and j.status in ('pending', 'processing')
      ),
      'fehlgeschlagen', (
        select count(*) from public.decision_follow_up_jobs j
        where j.decision_id = d.id and j.status = 'failed'
      ),
      'erledigt', (
        select count(*) from public.decision_follow_up_jobs j
        where j.decision_id = d.id and j.status = 'succeeded'
      ),
      'arten', coalesce((
        select jsonb_agg(jsonb_build_object(
          'kind', e.kind, 'entity_id', e.entity_id, 'created_at', e.created_at
        ) order by e.created_at)
        from public.decision_follow_up_effects e
        where e.decision_id = d.id
      ), '[]'::jsonb)
    ),
    'umsetzung', jsonb_build_object(
      'begonnen', d.implementation_started_at is not null,
      'abgeschlossen_am', case when d.phase = 'archived' then d.archived_at else null end,
      'schritte', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', u.id,
          'bezeichnung', u.bezeichnung,
          'status', u.status,
          'faellig_am', u.faellig_am,
          'verantwortlich_user_id', u.verantwortlich_user_id,
          'verantwortlich_name', up.display_name,
          'notiz', u.notiz,
          'erledigt_am', u.erledigt_am
        ) order by u.status, u.faellig_am nulls last, u.bezeichnung)
        from public.fraktion_decision_umsetzung u
        left join public.profiles up on up.user_id = u.verantwortlich_user_id
        where u.tenant_id = p_tenant and u.decision_id = d.id
      ), '[]'::jsonb),
      'offen', (
        select count(*) from public.fraktion_decision_umsetzung u
        where u.tenant_id = p_tenant and u.decision_id = d.id
          and u.status in ('offen', 'laufend')
      ),
      'erledigt', (
        select count(*) from public.fraktion_decision_umsetzung u
        where u.tenant_id = p_tenant and u.decision_id = d.id
          and u.status = 'erledigt'
      )
    )
  )
  from public.task_decisions d
  left join private.fraktion_decision_versions v
    on v.decision_id = d.id and v.tenant_id = p_tenant
  left join public.profiles cp on cp.user_id = d.created_by
  where d.id = p_decision and d.tenant_id = p_tenant
$$;
revoke all on function private.beschlussregister_item(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Vollständige Registerprojektion
-- ---------------------------------------------------------------------------

-- Vorhandene Zeilen des Registers als eine Quelle für Zählungen und Seiten.
-- Nur zugängliche Entscheidungen der aktiven Fraktion erscheinen.
create or replace function private.beschlussregister_rows(
  p_tenant uuid,
  p_user uuid,
  p_filter jsonb,
  p_query tsquery,
  p_like text
) returns table (id uuid, archived boolean, at timestamptz)
language sql stable security definer
set search_path = pg_catalog as $$
  select
    d.id,
    (d.phase = 'archived' or d.archived_at is not null) as archived,
    coalesce(d.decided_at, d.implementation_started_at, d.created_at) as at
  from public.task_decisions d
  join public.tenants t on t.id = d.tenant_id
  where d.tenant_id = p_tenant
    and t.tenant_type = 'fraktion' and t.is_active
    and public.can_access_decision(d.id, p_user)
    and (p_query is null
      or d.search_vector @@ p_query
      or d.title ilike p_like escape '\'
      or d.description ilike p_like escape '\'
      or exists (select 1 from public.tasks task
        where task.id = d.task_id and task.title ilike p_like escape '\'))
    and (not p_filter ? 'phase' or d.phase = p_filter ->> 'phase')
    and (not p_filter ? 'verfahrensart' or exists (
      select 1 from private.fraktion_decision_versions fv
      where fv.decision_id = d.id and fv.tenant_id = p_tenant
        and fv.procedure_kind = p_filter ->> 'verfahrensart'))
    and (not p_filter ? 'ergebnis'
      or coalesce(d.decision_result ->> 'outcome', '') = p_filter ->> 'ergebnis')
    and (not p_filter ? 'zustaendig' or exists (
      select 1 from public.fraktion_arbeitskreis_zustaendigkeiten z
      join public.fraktion_arbeitskreis_verknuepfungen l
        on l.tenant_id = z.tenant_id and l.arbeitskreis_id = z.arbeitskreis_id
        and l.id = z.verknuepfung_id
      where z.tenant_id = p_tenant and l.ziel_art = 'entscheidung'
        and l.ziel_id = d.id and z.user_id = (p_filter ->> 'zustaendig')::uuid))
    and (not p_filter ? 'arbeitskreis' or exists (
      select 1 from public.fraktion_arbeitskreis_verknuepfungen l
      where l.tenant_id = p_tenant and l.ziel_art = 'entscheidung'
        and l.ziel_id = d.id
        and l.arbeitskreis_id = (p_filter ->> 'arbeitskreis')::uuid))
    and (not p_filter ? 'veroeffentlicht' or (
      (p_filter ->> 'veroeffentlicht')::boolean = exists (
        select 1
        from public.fraktion_berater_vorgaenge v
        join public.fraktion_exchange_packages p on p.id = v.package_id
        where v.tenant_id = p_tenant and v.decision_id = d.id
          and p.status = 'published')))
    and (not p_filter ? 'umsetzung' or case p_filter ->> 'umsetzung'
      when 'keine' then d.decided_at is null
      when 'offen' then exists (
        select 1 from public.fraktion_decision_umsetzung u
        where u.tenant_id = p_tenant and u.decision_id = d.id
          and u.status in ('offen', 'laufend'))
      when 'laufend' then exists (
        select 1 from public.fraktion_decision_umsetzung u
        where u.tenant_id = p_tenant and u.decision_id = d.id and u.status = 'laufend')
      when 'erledigt' then exists (
        select 1 from public.fraktion_decision_umsetzung u
        where u.tenant_id = p_tenant and u.decision_id = d.id and u.status = 'erledigt')
      else true end)
    and (not p_filter ? 'folgeaufgabe' or case p_filter ->> 'folgeaufgabe'
      when 'offen' then exists (
        select 1 from public.decision_follow_up_jobs j
        where j.decision_id = d.id and j.status in ('pending', 'processing'))
      when 'fehlgeschlagen' then exists (
        select 1 from public.decision_follow_up_jobs j
        where j.decision_id = d.id and j.status = 'failed')
      when 'keine' then not exists (
        select 1 from public.decision_follow_up_jobs j where j.decision_id = d.id)
      else true end)
    and (not p_filter ? 'von'
      or coalesce(d.decided_at, d.created_at)::date >= (p_filter ->> 'von')::date)
    and (not p_filter ? 'bis'
      or coalesce(d.decided_at, d.created_at)::date <= (p_filter ->> 'bis')::date)
$$;
revoke all on function private.beschlussregister_rows(uuid, uuid, jsonb, tsquery, text)
  from public, anon, authenticated, service_role;

create or replace function public.get_fraktion_decision_register(
  p_tenant_id uuid,
  p_bereich text default 'alle',
  p_search text default null,
  p_cursor text default null,
  p_limit integer default 25,
  p_filter jsonb default '{}'::jsonb
) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public as $$
declare
  v_user uuid := auth.uid();
  v_bereich text := lower(btrim(coalesce(p_bereich, 'alle')));
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_filter jsonb := private.beschlussregister_filter(p_filter);
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_query tsquery;
  v_like text;
  v_filter_hash text;
  v_cursor jsonb;
  v_cursor_archived boolean;
  v_cursor_at timestamptz;
  v_cursor_id uuid;
  v_items jsonb := '[]'::jsonb;
  v_has_more boolean := false;
  v_total integer := 0;
  v_laufend integer := 0;
  v_abgeschlossen integer := 0;
  v_last_archived boolean;
  v_last_at timestamptz;
  v_last_id uuid;
  v_next_cursor text;
begin
  if v_user is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;
  if not private.beschlussregister_allowed(p_tenant_id, v_user) then
    raise exception 'Das Beschlussregister ist nicht freigegeben.' using errcode = '42501';
  end if;
  if v_bereich not in ('alle', 'laufend', 'abgeschlossen') then
    raise exception 'Unbekannter Registerbereich.' using errcode = '22023';
  end if;

  if v_search is not null then
    v_query := websearch_to_tsquery('german'::regconfig, v_search);
    v_like := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  v_filter_hash := md5(v_filter::text);

  if nullif(btrim(coalesce(p_cursor, '')), '') is not null then
    begin
      v_cursor := convert_from(decode(btrim(p_cursor), 'base64'), 'UTF8')::jsonb;
    exception when others then
      raise exception 'Ungültiger Register-Cursor.' using errcode = '22023';
    end;
    if coalesce(v_cursor ->> 'tenant', '') <> p_tenant_id::text
       or coalesce(v_cursor ->> 'bereich', '') <> v_bereich
       or coalesce(v_cursor ->> 'search', '') <> coalesce(v_search, '')
       or coalesce(v_cursor ->> 'filter', '') <> v_filter_hash then
      raise exception 'Der Register-Cursor gehört nicht zu dieser Abfrage.'
        using errcode = '22023';
    end if;
    begin
      v_cursor_archived := (v_cursor ->> 'archived')::boolean;
      v_cursor_at := (v_cursor ->> 'at')::timestamptz;
      v_cursor_id := (v_cursor ->> 'id')::uuid;
    exception when others then
      raise exception 'Ungültiger Register-Cursor.' using errcode = '22023';
    end;
    if v_cursor_archived is null or v_cursor_at is null or v_cursor_id is null then
      raise exception 'Ungültiger Register-Cursor.' using errcode = '22023';
    end if;
  end if;

  -- Vollständige Zählungen unter Suche und Filtern, unabhängig vom Bereich.
  select
    count(*),
    count(*) filter (where not a.archived),
    count(*) filter (where a.archived)
  into v_total, v_laufend, v_abgeschlossen
  from private.beschlussregister_rows(p_tenant_id, v_user, v_filter, v_query, v_like) a;

  select
    coalesce(jsonb_agg(item order by archived, at desc, id desc)
      filter (where rn <= v_limit), '[]'::jsonb),
    count(*) > v_limit,
    (array_agg(archived order by archived, at desc, id desc))[v_limit],
    (array_agg(at order by archived, at desc, id desc))[v_limit],
    (array_agg(id order by archived, at desc, id desc))[v_limit]
  into v_items, v_has_more, v_last_archived, v_last_at, v_last_id
  from (
    select
      private.beschlussregister_item(p_tenant_id, a.id, v_user) as item,
      a.archived,
      a.at,
      a.id,
      row_number() over (order by a.archived, a.at desc, a.id desc) as rn
    from private.beschlussregister_rows(p_tenant_id, v_user, v_filter, v_query, v_like) a
    where (v_bereich = 'alle'
        or (v_bereich = 'laufend' and not a.archived)
        or (v_bereich = 'abgeschlossen' and a.archived))
      and (v_cursor is null
        or a.archived > v_cursor_archived
        or (a.archived = v_cursor_archived
          and (a.at < v_cursor_at
            or (a.at = v_cursor_at and a.id < v_cursor_id))))
    order by a.archived, a.at desc, a.id desc
    limit v_limit + 1
  ) page;

  if v_has_more and v_last_id is not null then
    v_next_cursor := encode(convert_to(jsonb_build_object(
      'tenant', p_tenant_id::text,
      'bereich', v_bereich,
      'search', coalesce(v_search, ''),
      'filter', v_filter_hash,
      'archived', v_last_archived,
      'at', v_last_at,
      'id', v_last_id
    )::text, 'UTF8'), 'base64');
  end if;

  return jsonb_build_object(
    'items', v_items,
    'has_more', coalesce(v_has_more, false),
    'next_cursor', v_next_cursor,
    'counts', jsonb_build_object(
      'gesamt', v_total,
      'laufend', v_laufend,
      'abgeschlossen', v_abgeschlossen
    )
  );
end
$$;
revoke all on function public.get_fraktion_decision_register(
  uuid, text, text, text, integer, jsonb
) from public, anon, authenticated, service_role;
grant execute on function public.get_fraktion_decision_register(
  uuid, text, text, text, integer, jsonb
) to authenticated;

comment on function public.get_fraktion_decision_register(
  uuid, text, text, text, integer, jsonb
) is 'Vollständiges Beschlussregister: Suche, Filter, serverseitige Keyset-Pagination und vollständige Zählungen über vorhandene Entscheidungsdaten.';

-- ---------------------------------------------------------------------------
-- 5. Vollständige Startseitenprojektion
-- ---------------------------------------------------------------------------

create or replace function public.get_fraktion_decision_start_overview(p_tenant_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public as $$
declare
  v_user uuid := auth.uid();
  v_offen jsonb;
  v_abgeschlossen jsonb;
  v_laufend integer := 0;
  v_abgeschlossen_anzahl integer := 0;
begin
  if v_user is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;
  if not private.beschlussregister_allowed(p_tenant_id, v_user) then
    raise exception 'Das Beschlussregister ist nicht freigegeben.' using errcode = '42501';
  end if;

  select
    coalesce(jsonb_agg(private.beschlussregister_item(p_tenant_id, a.id, v_user)
      order by a.at desc, a.id desc), '[]'::jsonb),
    count(*)
  into v_offen, v_laufend
  from private.beschlussregister_rows(p_tenant_id, v_user, '{}'::jsonb, null, null) a
  where not a.archived;

  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id,
      'title', d.title,
      'decided_at', d.decided_at,
      'archived_at', d.archived_at,
      'ergebnis', d.decision_result ->> 'outcome'
    ) order by coalesce(d.decided_at, d.created_at) desc, a.id desc), '[]'::jsonb),
    count(*)
  into v_abgeschlossen, v_abgeschlossen_anzahl
  from private.beschlussregister_rows(p_tenant_id, v_user, '{}'::jsonb, null, null) a
  join public.task_decisions d on d.id = a.id
  where a.archived;

  return jsonb_build_object(
    'kennzahlen', jsonb_build_object(
      'laufend', v_laufend,
      'gesamt', (
        select count(*) from private.beschlussregister_rows(
          p_tenant_id, v_user, '{}'::jsonb, null, null)
      ),
      'mitzeichnungen', (
        select count(*) from private.beschlussregister_rows(
          p_tenant_id, v_user, '{}'::jsonb, null, null) a
        join public.task_decisions d on d.id = a.id
        join private.fraktion_decision_versions fv
          on fv.decision_id = d.id and fv.tenant_id = p_tenant_id
        where not a.archived
          and fv.procedure_kind = 'mitzeichnung'
          and (d.status = 'open' or d.status = 'active')
          and exists (
            select 1 from public.task_decision_participants p
            where p.decision_id = d.id and p.user_id = v_user)
          and not exists (
            select 1 from public.task_decision_responses r
            join public.task_decision_participants p
              on p.id = r.participant_id and p.decision_id = d.id
            where p.user_id = v_user and r.parent_response_id is null)
          and (d.response_deadline is null
            or d.response_deadline >= statement_timestamp())
      ),
      'beschluesse', (
        select count(*) from private.beschlussregister_rows(
          p_tenant_id, v_user, '{}'::jsonb, null, null) a
        join public.task_decisions d on d.id = a.id
        join private.fraktion_decision_versions fv
          on fv.decision_id = d.id and fv.tenant_id = p_tenant_id
        where not a.archived
          and fv.procedure_kind = 'beschluss'
          and (d.status = 'open' or d.status = 'active')
      ),
      'folgeaufgaben', (
        select count(*) from private.beschlussregister_rows(
          p_tenant_id, v_user, '{}'::jsonb, null, null) a
        where exists (
          select 1 from public.decision_follow_up_jobs j
          where j.decision_id = a.id and j.status in ('pending', 'processing', 'failed'))
      ),
      'veroeffentlichte', (
        select count(*) from private.beschlussregister_rows(
          p_tenant_id, v_user, '{}'::jsonb, null, null) a
        where exists (select 1 from private.beschlussveroeffentlichungen(
          p_tenant_id, a.id))
      ),
      'verantwortlichkeiten', (
        select count(distinct z.user_id)
        from private.beschlussregister_rows(p_tenant_id, v_user, '{}'::jsonb, null, null) a
        join public.fraktion_arbeitskreis_zustaendigkeiten z
          on z.tenant_id = p_tenant_id
        join public.fraktion_arbeitskreis_verknuepfungen l
          on l.tenant_id = z.tenant_id and l.arbeitskreis_id = z.arbeitskreis_id
          and l.id = z.verknuepfung_id
        where l.ziel_art = 'entscheidung' and l.ziel_id = a.id
      )
    ),
    'laufende', v_offen,
    'abgeschlossene', v_abgeschlossen
  );
end
$$;
revoke all on function public.get_fraktion_decision_start_overview(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_fraktion_decision_start_overview(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Umsetzungsverfolgung schreiben
-- ---------------------------------------------------------------------------

create or replace function public.fraktion_decision_umsetzung_save(
  _tenant_id uuid,
  _decision_id uuid,
  _bezeichnung text,
  _status text default 'offen',
  _faellig_am date default null,
  _verantwortlich_user_id uuid default null,
  _notiz text default null,
  _id uuid default null
) returns uuid language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  saved_id uuid;
  v_decision public.task_decisions;
  v_status text := coalesce(nullif(btrim(_status), ''), 'offen');
begin
  if not private.beschlussregister_allowed(_tenant_id, auth.uid()) then
    raise exception 'Das Beschlussregister ist nicht freigegeben.' using errcode = '42501';
  end if;
  if not private.fraktion_decision_allowed(
    _tenant_id, auth.uid(), 'fraktion.decisions.manage'
  ) then
    raise exception 'Für die Umsetzung fehlt die Bearbeitungsfreigabe.'
      using errcode = '42501';
  end if;
  if _bezeichnung is null or length(btrim(_bezeichnung)) not between 1 and 200 then
    raise exception 'Die Umsetzung braucht 1 bis 200 Zeichen.' using errcode = '22023';
  end if;
  if v_status not in ('offen', 'laufend', 'erledigt', 'verworfen') then
    raise exception 'Unbekannter Umsetzungsstatus.' using errcode = '22023';
  end if;
  if _notiz is not null and length(btrim(_notiz)) > 2000 then
    raise exception 'Die Notiz ist zu lang.' using errcode = '22023';
  end if;
  select * into v_decision from public.task_decisions
    where id = _decision_id and tenant_id = _tenant_id;
  if v_decision.id is null then
    raise exception 'Der Beschluss wurde nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_decision.decided_at is null then
    raise exception 'Erst nach der Feststellung beginnt die Umsetzungsverfolgung.'
      using errcode = '22023';
  end if;
  if _verantwortlich_user_id is not null and not exists (
    select 1 from public.user_tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = _verantwortlich_user_id and m.tenant_id = _tenant_id
      and m.is_active and t.is_active and t.tenant_type = 'fraktion'
  ) then
    raise exception 'Die verantwortliche Person ist kein aktives Fraktionsmitglied.'
      using errcode = '42501';
  end if;

  if _id is null then
    insert into public.fraktion_decision_umsetzung
      (tenant_id, decision_id, bezeichnung, status, faellig_am,
       verantwortlich_user_id, notiz, erledigt_am, created_by)
    values
      (_tenant_id, _decision_id, btrim(_bezeichnung), v_status, _faellig_am,
       _verantwortlich_user_id, nullif(btrim(coalesce(_notiz, '')), ''),
       case when v_status = 'erledigt' then now() else null end, auth.uid())
    on conflict (tenant_id, decision_id, bezeichnung) do update
    set status = excluded.status,
        faellig_am = excluded.faellig_am,
        verantwortlich_user_id = excluded.verantwortlich_user_id,
        notiz = excluded.notiz,
        erledigt_am = excluded.erledigt_am,
        updated_at = now()
    returning id into saved_id;
  else
    update public.fraktion_decision_umsetzung
    set bezeichnung = btrim(_bezeichnung),
        status = v_status,
        faellig_am = _faellig_am,
        verantwortlich_user_id = _verantwortlich_user_id,
        notiz = nullif(btrim(coalesce(_notiz, '')), ''),
        erledigt_am = case when v_status = 'erledigt' then now() else null end,
        updated_at = now()
    where id = _id and tenant_id = _tenant_id and decision_id = _decision_id
    returning id into saved_id;
    if saved_id is null then
      raise exception 'Die Umsetzung wurde nicht gefunden.' using errcode = 'P0002';
    end if;
  end if;

  return saved_id;
end
$$;
revoke all on function public.fraktion_decision_umsetzung_save(
  uuid, uuid, text, text, date, uuid, text, uuid
) from public, anon, authenticated, service_role;
grant execute on function public.fraktion_decision_umsetzung_save(
  uuid, uuid, text, text, date, uuid, text, uuid
) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Ausdrückliche, idempotente Büroübernahme
-- ---------------------------------------------------------------------------

create or replace function public.adopt_fraktion_decision_task(
  _tenant_id uuid,
  _package_id uuid,
  _idempotency_key text,
  _faellig_am date default null
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  v_package public.fraktion_exchange_packages;
  v_vorgang public.fraktion_berater_vorgaenge;
  v_decision public.task_decisions;
  v_existing public.fraktion_decision_task_adoptions;
  v_role public.app_role;
  v_task_id uuid;
  v_title text;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;
  if _tenant_id is null or not private.matches_office_request(_tenant_id) then
    raise exception 'Kein aktiver Bürokontext.' using errcode = '42501';
  end if;
  select m.role into v_role
  from public.user_tenant_memberships m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = auth.uid() and m.tenant_id = _tenant_id
    and m.is_active and t.is_active and t.tenant_type = 'buero';
  if v_role is null or v_role not in ('bueroleitung', 'mitarbeiter') then
    raise exception 'Nur die Büroleitung oder Mitarbeitende übernehmen Beschlüsse.'
      using errcode = '42501';
  end if;
  if _idempotency_key is null
     or length(btrim(_idempotency_key)) not between 8 and 120 then
    raise exception 'Ein Idempotenzschlüssel mit 8 bis 120 Zeichen ist erforderlich.'
      using errcode = '22023';
  end if;

  select * into v_package from public.fraktion_exchange_packages
    where id = _package_id and recipient_tenant_id = _tenant_id
      and package_type = 'beschlusszusammenfassung' and status = 'published';
  if v_package.id is null then
    raise exception 'Nur eine veröffentlichte Beschlusszusammenfassung dieses Büros kann übernommen werden.'
      using errcode = '42501';
  end if;

  select * into v_vorgang from public.fraktion_berater_vorgaenge
    where package_id = _package_id and decision_id is not null;
  if v_vorgang.id is null then
    raise exception 'Das Paket ist mit keinem festgestellten Beschluss verknüpft.'
      using errcode = 'P0002';
  end if;

  select * into v_decision from public.task_decisions where id = v_vorgang.decision_id;
  if v_decision.id is null or v_decision.decided_at is null then
    raise exception 'Nur ein festgestellter Beschluss kann als Büroaufgabe übernommen werden.'
      using errcode = '22023';
  end if;

  select * into v_existing from public.fraktion_decision_task_adoptions
    where tenant_id = _tenant_id and decision_id = v_decision.id;
  if v_existing.id is not null then
    return jsonb_build_object(
      'adoption_id', v_existing.id,
      'task_id', v_existing.task_id,
      'created', false
    );
  end if;
  if exists (
    select 1 from public.fraktion_decision_task_adoptions a
    where a.tenant_id = _tenant_id and a.idempotency_key = btrim(_idempotency_key)
  ) then
    raise exception 'Der Idempotenzschlüssel gehört zu einer anderen Übernahme.'
      using errcode = '40001';
  end if;

  v_title := left(
    'Beschluss übernehmen: ' || coalesce(nullif(btrim(v_decision.title), ''), 'Beschluss'),
    200
  );
  insert into public.tasks
    (title, description, status, priority, category, user_id, tenant_id)
  values
    (v_title,
     'Lokale Büroaufgabe zum festgestellten Beschluss der Fraktion. '
       || 'Der Beschluss bleibt unverändert; der Bearbeitungsstand verbleibt im Büro.',
     'todo', 'medium', 'personal', auth.uid(), _tenant_id)
  returning id into v_task_id;

  insert into public.fraktion_decision_task_adoptions
    (tenant_id, decision_id, decision_tenant_id, task_id, package_id,
     idempotency_key, adopted_by)
  values
    (_tenant_id, v_decision.id, v_decision.tenant_id, v_task_id, _package_id,
     btrim(_idempotency_key), auth.uid())
  on conflict (tenant_id, decision_id) do nothing
  returning * into v_existing;

  if v_existing.id is null then
    -- Parallele Wiederholung: die vorhandene Übernahme gilt.
    select * into v_existing from public.fraktion_decision_task_adoptions
      where tenant_id = _tenant_id and decision_id = v_decision.id;
    if v_existing.id is null then
      delete from public.tasks where id = v_task_id;
      raise exception 'Die Übernahme ist fehlgeschlagen.' using errcode = 'P0001';
    end if;
  end if;

  return jsonb_build_object(
    'adoption_id', v_existing.id,
    'task_id', v_existing.task_id,
    'created', true
  );
end
$$;
revoke all on function public.adopt_fraktion_decision_task(uuid, uuid, text, date)
  from public, anon, authenticated, service_role;
grant execute on function public.adopt_fraktion_decision_task(uuid, uuid, text, date)
  to authenticated;

create or replace function public.list_fraktion_decision_adoptions(
  _tenant_id uuid,
  _decision_ids uuid[] default null
) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public as $$
begin
  if auth.uid() is null or not private.matches_office_request(_tenant_id)
     or not exists (
       select 1 from public.user_tenant_memberships m
       join public.tenants t on t.id = m.tenant_id
       where m.user_id = auth.uid() and m.tenant_id = _tenant_id
         and m.is_active and t.is_active and t.tenant_type = 'buero'
     ) then
    raise exception 'Keine aktive Büromitgliedschaft.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'adoptions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'decision_id', a.decision_id,
        'task_id', a.task_id,
        'adopted_at', a.adopted_at,
        'task_status', t.status,
        'task_title', t.title,
        'task_due', null
      ) order by a.adopted_at desc)
      from public.fraktion_decision_task_adoptions a
      join public.tasks t on t.id = a.task_id
      where a.tenant_id = _tenant_id
        and (_decision_ids is null or a.decision_id = any(_decision_ids))
    ), '[]'::jsonb)
  );
end
$$;
revoke all on function public.list_fraktion_decision_adoptions(uuid, uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.list_fraktion_decision_adoptions(uuid, uuid[])
  to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Kommentare
-- ---------------------------------------------------------------------------

comment on table public.fraktion_decision_umsetzung is
  'Interne Umsetzungsverfolgung festgestellter Fraktionsbeschlüsse; nur über die registrierten RPCs les- und schreibbar.';

comment on table public.fraktion_decision_task_adoptions is
  'Ausdrückliche, idempotente Übernahme einer veröffentlichten Beschlusszusammenfassung als lokale Büroaufgabe; schreibt nie in die Fraktionsentscheidung zurück.';

comment on function public.get_fraktion_decision_start_overview(uuid) is
  'Vollständige Startseitenprojektion des Beschlussregisters: laufende Beschlüsse ohne 50-Zeilen-Grenze, abgeschlossene Kennzahlen und vollständige Zählungen.';
