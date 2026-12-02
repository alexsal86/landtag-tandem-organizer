-- Serverseitige Volltextsuche und echte Cursor-Pagination für Entscheidungen.
--
-- Bisher lud die Übersicht offene Entscheidungen pauschal (bis 200) und das
-- Archiv mit einem wachsenden LIMIT. Gesucht wurde anschließend im Browser über
-- die bereits geladenen Zeilen. Damit waren Treffer außerhalb des Limits
-- unsichtbar und das Archiv lud bei jedem "mehr" alle bisherigen Zeilen erneut.
--
-- Diese Migration ergänzt:
--   1. eine gepflegte tsvector-Spalte (Titel gewichtet A, Beschreibung B) mit
--      GIN-Index für die deutsche Volltextsuche,
--   2. Keyset-Indizes für offene und archivierte Entscheidungen,
--   3. get_decision_page als einzigen Listenpfad mit Suchbegriff, getrenntem
--      Open-/Archiv-Bucket und einem opaken Cursor. Der Cursor enthält Mandant,
--      Bucket und Suchbegriff, damit ein Cursor nicht in eine andere Abfrage
--      übernommen werden kann.
--
-- Die Sichtbarkeit nutzt can_access_decision: Ersteller, Teilnehmende oder
-- öffentliche Entscheidungen, immer gebunden an die aktive Mitgliedschaft im
-- ausdrücklich gewählten Mandanten.

-- 1. Suchvektor und Indizes.

alter table public.task_decisions
  add column if not exists search_vector tsvector
  generated always as (
    setweight(to_tsvector('german'::regconfig, coalesce(title, '')), 'A') ||
    setweight(to_tsvector('german'::regconfig, coalesce(description, '')), 'B')
  ) stored;

comment on column public.task_decisions.search_vector is
  'Deutscher Volltextindex aus Titel (A) und Beschreibung (B); wird von get_decision_page verwendet.';

create index if not exists idx_task_decisions_search_vector
  on public.task_decisions using gin (search_vector);

-- Offene Übersicht: Mandant, Priorität, Datum und ID als stabile Cursor-Reihenfolge.
create index if not exists idx_task_decisions_open_cursor
  on public.task_decisions (tenant_id, (coalesce(priority, 0)) desc, created_at desc, id desc)
  where archived_at is null and status in ('open', 'active');

-- Archiv: neueste zuerst, ID als Tiebreaker.
create index if not exists idx_task_decisions_archived_cursor
  on public.task_decisions (tenant_id, created_at desc, id desc)
  where status = 'archived';

comment on index public.idx_task_decisions_search_vector is
  'GIN-Index für die serverseitige Volltextsuche der Entscheidungsübersicht.';
comment on index public.idx_task_decisions_open_cursor is
  'Deckt die Keyset-Pagination offener Entscheidungen je Mandant ab.';
comment on index public.idx_task_decisions_archived_cursor is
  'Deckt die Keyset-Pagination archivierter Entscheidungen je Mandant ab.';

-- 2. Ein Listen-RPC für Suche und beide Pagination-Buckets.

create or replace function public.get_decision_page(
  p_tenant_id uuid,
  p_bucket text,
  p_search text default null,
  p_cursor text default null,
  p_limit integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
  v_bucket text := lower(btrim(coalesce(p_bucket, '')));
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_query tsquery;
  v_like text;
  v_cursor jsonb;
  v_cursor_priority integer;
  v_cursor_created_at timestamptz;
  v_cursor_id uuid;
  v_items jsonb := '[]'::jsonb;
  v_has_more boolean := false;
  v_last_priority integer;
  v_last_created_at timestamptz;
  v_last_id uuid;
  v_next_cursor text;
begin
  if v_user is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  if p_tenant_id is null or not public.is_tenant_member(p_tenant_id, v_user) then
    raise exception 'Keine Mitgliedschaft im gewählten Mandanten.' using errcode = '42501';
  end if;

  if v_bucket not in ('open', 'archived') then
    raise exception 'Unbekannter Entscheidungsbereich: %', p_bucket using errcode = '22023';
  end if;

  if v_search is not null then
    v_query := websearch_to_tsquery('german'::regconfig, v_search);
    v_like := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  if nullif(btrim(coalesce(p_cursor, '')), '') is not null then
    begin
      v_cursor := convert_from(decode(btrim(p_cursor), 'base64'), 'UTF8')::jsonb;
    exception when others then
      raise exception 'Ungültiger Entscheidungs-Cursor.' using errcode = '22023';
    end;

    if coalesce(v_cursor->>'bucket', '') <> v_bucket
       or coalesce(v_cursor->>'tenant', '') <> p_tenant_id::text
       or coalesce(v_cursor->>'search', '') <> coalesce(v_search, '') then
      raise exception 'Der Entscheidungs-Cursor gehört nicht zu dieser Abfrage.' using errcode = '22023';
    end if;

    begin
      v_cursor_priority := coalesce((v_cursor->>'priority')::integer, 0);
      v_cursor_created_at := (v_cursor->>'created_at')::timestamptz;
      v_cursor_id := (v_cursor->>'id')::uuid;
    exception when others then
      raise exception 'Ungültiger Entscheidungs-Cursor.' using errcode = '22023';
    end;

    if v_cursor_created_at is null or v_cursor_id is null then
      raise exception 'Ungültiger Entscheidungs-Cursor.' using errcode = '22023';
    end if;
  end if;

  with page as (
    select
      d.id,
      d.task_id,
      d.title,
      d.description,
      d.response_deadline,
      d.created_at,
      d.created_by,
      d.status,
      d.phase,
      d.decided_at,
      d.implementation_started_at,
      d.archived_at,
      d.archived_by,
      d.visible_to_all,
      d.priority,
      d.response_options,
      d.decision_rule,
      d.decision_result,
      case when v_bucket = 'open' then coalesce(d.priority, 0) else 0 end as sort_priority,
      (d.created_by = v_user) as is_creator,
      exists (
        select 1
        from public.task_decision_participants p
        where p.decision_id = d.id and p.user_id = v_user
      ) as is_participant,
      (
        select p.id
        from public.task_decision_participants p
        where p.decision_id = d.id and p.user_id = v_user
        limit 1
      ) as participant_id,
      exists (
        select 1
        from public.task_decision_responses r
        join public.task_decision_participants p on p.id = r.participant_id
        where p.decision_id = d.id and p.user_id = v_user
      ) as has_responded,
      (
        select count(*)::integer
        from public.task_decision_attachments a
        where a.decision_id = d.id
      ) as attachment_count,
      (
        select count(*)::integer
        from public.decision_follow_up_jobs j
        where j.decision_id = d.id and j.status = 'failed'
      ) as follow_up_failed,
      (
        select count(*)::integer
        from public.decision_follow_up_jobs j
        where j.decision_id = d.id and j.status in ('pending', 'processing')
      ) as follow_up_pending,
      t.title as task_title
    from public.task_decisions d
    left join public.tasks t on t.id = d.task_id
    where d.tenant_id = p_tenant_id
      and (
        (v_bucket = 'open' and d.archived_at is null and d.status in ('open', 'active'))
        or (v_bucket = 'archived' and d.status = 'archived')
      )
      and public.can_access_decision(d.id, v_user)
      and (
        v_search is null
        or d.search_vector @@ v_query
        or d.title ilike v_like
        or coalesce(d.description, '') ilike v_like
        or coalesce(t.title, '') ilike v_like
      )
      and (
        v_cursor_id is null
        or (
          v_bucket = 'open'
          and (
            case when v_bucket = 'open' then coalesce(d.priority, 0) else 0 end < v_cursor_priority
            or (
              case when v_bucket = 'open' then coalesce(d.priority, 0) else 0 end = v_cursor_priority
              and d.created_at < v_cursor_created_at
            )
            or (
              case when v_bucket = 'open' then coalesce(d.priority, 0) else 0 end = v_cursor_priority
              and d.created_at = v_cursor_created_at
              and d.id < v_cursor_id
            )
          )
        )
        or (
          v_bucket = 'archived'
          and (
            d.created_at < v_cursor_created_at
            or (d.created_at = v_cursor_created_at and d.id < v_cursor_id)
          )
        )
      )
    order by sort_priority desc, created_at desc, id desc
    limit v_limit + 1
  ),
  chosen as (
    select *
    from page
    order by sort_priority desc, created_at desc, id desc
    limit v_limit
  )
  select
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', c.id,
            'task_id', c.task_id,
            'title', c.title,
            'description', c.description,
            'response_deadline', c.response_deadline,
            'created_at', c.created_at,
            'created_by', c.created_by,
            'status', c.status,
            'phase', c.phase,
            'decided_at', c.decided_at,
            'implementation_started_at', c.implementation_started_at,
            'archived_at', c.archived_at,
            'archived_by', c.archived_by,
            'visible_to_all', c.visible_to_all,
            'priority', coalesce(c.priority, 0),
            'response_options', c.response_options,
            'decision_rule', c.decision_rule,
            'decision_result', c.decision_result,
            'is_creator', c.is_creator,
            'is_participant', c.is_participant,
            'participant_id', c.participant_id,
            'has_responded', c.has_responded,
            'attachment_count', c.attachment_count,
            'follow_up_failed', c.follow_up_failed,
            'follow_up_pending', c.follow_up_pending,
            'task', case
              when c.task_title is null then null
              else jsonb_build_object('title', c.task_title)
            end
          )
          order by c.sort_priority desc, c.created_at desc, c.id desc
        )
        from chosen c
      ),
      '[]'::jsonb
    ),
    (select count(*) > v_limit from page),
    (select c.sort_priority from chosen c order by c.sort_priority desc, c.created_at desc, c.id desc limit 1),
    (select c.created_at from chosen c order by c.sort_priority desc, c.created_at desc, c.id desc limit 1),
    (select c.id from chosen c order by c.sort_priority desc, c.created_at desc, c.id desc limit 1)
  into v_items, v_has_more, v_last_priority, v_last_created_at, v_last_id;

  if v_has_more and v_last_id is not null then
    v_next_cursor := encode(
      convert_to(
        jsonb_build_object(
          'bucket', v_bucket,
          'tenant', p_tenant_id::text,
          'search', coalesce(v_search, ''),
          'priority', coalesce(v_last_priority, 0),
          'created_at', v_last_created_at,
          'id', v_last_id
        )::text,
        'UTF8'
      ),
      'base64'
    );
  end if;

  return jsonb_build_object(
    'items', v_items,
    'has_more', v_has_more,
    'next_cursor', v_next_cursor
  );
end;
$$;

alter function public.get_decision_page(uuid, text, text, text, integer) owner to postgres;
revoke all on function public.get_decision_page(uuid, text, text, text, integer) from public, anon;
grant execute on function public.get_decision_page(uuid, text, text, text, integer) to authenticated;

comment on function public.get_decision_page(uuid, text, text, text, integer)
  is 'Mandantengeprüfte Volltextsuche und Keyset-Pagination für offene bzw. archivierte Entscheidungen.';

-- 3. Selbsttest der Cursor- und Suchgrenzen. Die eigentliche Treffer- und
--    Seitensuche wird im Szenario decision-lifecycle gegen echte Zeilen geprüft.

create or replace function public.decision_search_cursor_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
  v_invalid_bucket boolean := false;
  v_invalid_cursor boolean := false;
  v_foreign_tenant boolean := false;
  v_foreign_cursor text;
begin
  if v_user is null or not public.is_tenant_member(p_tenant, v_user) then
    raise exception 'Selbsttest braucht eine aktive Mitgliedschaft im Mandanten.' using errcode = '42501';
  end if;

  begin
    perform public.get_decision_page(p_tenant, 'unknown');
  exception when invalid_parameter_value then
    v_invalid_bucket := true;
  end;

  begin
    perform public.get_decision_page(p_tenant, 'open', null, 'kein-cursor', 10);
  exception when invalid_parameter_value then
    v_invalid_cursor := true;
  end;

  begin
    perform public.get_decision_page(gen_random_uuid(), 'open');
  exception when insufficient_privilege then
    v_foreign_tenant := true;
  end;

  v_foreign_cursor := encode(
    convert_to(
      jsonb_build_object(
        'bucket', 'archived',
        'tenant', p_tenant::text,
        'search', '',
        'priority', 0,
        'created_at', now(),
        'id', gen_random_uuid()
      )::text,
      'UTF8'
    ),
    'base64'
  );

  begin
    perform public.get_decision_page(p_tenant, 'open', null, v_foreign_cursor, 10);
  exception when invalid_parameter_value then
    v_invalid_cursor := true;
  end;

  return jsonb_build_object(
    'invalid_bucket_rejected', v_invalid_bucket,
    'invalid_cursor_rejected', v_invalid_cursor,
    'foreign_tenant_rejected', v_foreign_tenant
  );
end;
$$;

alter function public.decision_search_cursor_selftest(uuid) owner to postgres;
revoke all on function public.decision_search_cursor_selftest(uuid) from public, anon;
grant execute on function public.decision_search_cursor_selftest(uuid) to authenticated;

comment on function public.decision_search_cursor_selftest(uuid)
  is 'Prüft, dass get_decision_page fremde Mandanten, unbekannte Buckets und fremde Cursor abweist.';
