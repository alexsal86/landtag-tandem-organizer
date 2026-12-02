-- Offene Entscheidungen behalten ihre bisherige Reihenfolge in der
-- serverseitigen Cursor-Pagination.
--
-- Die frühere Übersicht sortierte clientseitig (sortDecisions in
-- src/features/decisions/api.ts): Priorität, dann ausstehende eigene Antworten,
-- dann offene Rückfragen, dann Erstellungsdatum. Mit der Umstellung auf
-- get_decision_page blieben nur Priorität und Datum übrig; wer noch antworten
-- muss oder eine Rückfrage im Entscheidungsbaum hat, rutschte damit hinter
-- neuere datumsbasierte Einträge.
--
-- Diese Migration ergänzt die beiden nutzerbezogenen Sortierschlüssel im RPC
-- und im Cursor. Sie sind bewusst Teil des Cursors: Ohne sie könnte eine zweite
-- Seite Zeilen überspringen oder doppelt liefern, sobald sich die Sortierung
-- ändert. Die Flags hängen von der anmeldenden Person ab und lassen sich nicht
-- in idx_task_decisions_open_cursor aufnehmen; sortiert wird daher auf der
-- bereits nach Mandant, Zugriff und Suche eingegrenzten Ergebnismenge.
--
-- Die JSON-Struktur der Seiten und die Cursor-Validierung (Mandant, Bucket,
-- Suchbegriff) bleiben unverändert.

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
  v_cursor_unanswered integer;
  v_cursor_questions integer;
  v_cursor_created_at timestamptz;
  v_cursor_id uuid;
  v_items jsonb := '[]'::jsonb;
  v_has_more boolean := false;
  v_last_priority integer;
  v_last_unanswered integer;
  v_last_questions integer;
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
      -- Cursor aus der Zeit vor den Sortier-Flags gelten als 0 (Priorität und
      -- Datum galten dort bereits); so bleibt ein offener Tab nach dem Deploy
      -- ohne Fehler, die Oberfläche dedupliziert die Seite über die IDs.
      v_cursor_unanswered := coalesce((v_cursor->>'unanswered')::integer, 0);
      v_cursor_questions := coalesce((v_cursor->>'questions')::integer, 0);
      v_cursor_created_at := (v_cursor->>'created_at')::timestamptz;
      v_cursor_id := (v_cursor->>'id')::uuid;
    exception when others then
      raise exception 'Ungültiger Entscheidungs-Cursor.' using errcode = '22023';
    end;

    if v_cursor_created_at is null or v_cursor_id is null then
      raise exception 'Ungültiger Entscheidungs-Cursor.' using errcode = '22023';
    end if;
  end if;

  with base as (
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
      -- Frühere Liste: eigene, noch unbeantwortete Teilnahme zuerst.
      case
        when v_bucket <> 'open' then 0
        when exists (
          select 1
          from public.task_decision_participants p
          where p.decision_id = d.id and p.user_id = v_user
        )
        and not exists (
          select 1
          from public.task_decision_responses r
          join public.task_decision_participants p on p.id = r.participant_id
          where p.decision_id = d.id and p.user_id = v_user
        ) then 1
        else 0
      end as sort_unanswered,
      -- Frühere Liste: offene Rückfragen (Wurzelantwort vom Typ question) zuerst.
      case
        when v_bucket = 'open' and exists (
          select 1
          from public.task_decision_responses q
          where q.decision_id = d.id
            and q.parent_response_id is null
            and q.response_type = 'question'
        ) then 1
        else 0
      end as sort_questions,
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
  ),
  page as (
    select b.*
    from base b
    where v_cursor_id is null
      or (
        v_bucket = 'open'
        and (
          b.sort_priority < v_cursor_priority
          or (
            b.sort_priority = v_cursor_priority
            and b.sort_unanswered < v_cursor_unanswered
          )
          or (
            b.sort_priority = v_cursor_priority
            and b.sort_unanswered = v_cursor_unanswered
            and b.sort_questions < v_cursor_questions
          )
          or (
            b.sort_priority = v_cursor_priority
            and b.sort_unanswered = v_cursor_unanswered
            and b.sort_questions = v_cursor_questions
            and b.created_at < v_cursor_created_at
          )
          or (
            b.sort_priority = v_cursor_priority
            and b.sort_unanswered = v_cursor_unanswered
            and b.sort_questions = v_cursor_questions
            and b.created_at = v_cursor_created_at
            and b.id < v_cursor_id
          )
        )
      )
      or (
        v_bucket = 'archived'
        and (
          b.created_at < v_cursor_created_at
          or (b.created_at = v_cursor_created_at and b.id < v_cursor_id)
        )
      )
    order by b.sort_priority desc, b.sort_unanswered desc, b.sort_questions desc, b.created_at desc, b.id desc
    limit v_limit + 1
  ),
  chosen as (
    select *
    from page
    order by sort_priority desc, sort_unanswered desc, sort_questions desc, created_at desc, id desc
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
          order by c.sort_priority desc, c.sort_unanswered desc, c.sort_questions desc, c.created_at desc, c.id desc
        )
        from chosen c
      ),
      '[]'::jsonb
    ),
    (select count(*) > v_limit from page),
    -- Der Cursor gehört zur LETZTEN Zeile der Seite (aufsteigend gelesen).
    -- Zuvor wurde hier die erste Zeile gewählt; bei Seitengrößen über 1
    -- wiederholte die Folgeseite dadurch die bereits gelieferten Zeilen.
    (
      select c.sort_priority
      from chosen c
      order by c.sort_priority asc, c.sort_unanswered asc, c.sort_questions asc, c.created_at asc, c.id asc
      limit 1
    ),
    (
      select c.sort_unanswered
      from chosen c
      order by c.sort_priority asc, c.sort_unanswered asc, c.sort_questions asc, c.created_at asc, c.id asc
      limit 1
    ),
    (
      select c.sort_questions
      from chosen c
      order by c.sort_priority asc, c.sort_unanswered asc, c.sort_questions asc, c.created_at asc, c.id asc
      limit 1
    ),
    (
      select c.created_at
      from chosen c
      order by c.sort_priority asc, c.sort_unanswered asc, c.sort_questions asc, c.created_at asc, c.id asc
      limit 1
    ),
    (
      select c.id
      from chosen c
      order by c.sort_priority asc, c.sort_unanswered asc, c.sort_questions asc, c.created_at asc, c.id asc
      limit 1
    )
  into v_items, v_has_more, v_last_priority, v_last_unanswered, v_last_questions, v_last_created_at, v_last_id;

  if v_has_more and v_last_id is not null then
    v_next_cursor := encode(
      convert_to(
        jsonb_build_object(
          'bucket', v_bucket,
          'tenant', p_tenant_id::text,
          'search', coalesce(v_search, ''),
          'priority', coalesce(v_last_priority, 0),
          'unanswered', coalesce(v_last_unanswered, 0),
          'questions', coalesce(v_last_questions, 0),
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
  is 'Mandantengeprüfte Volltextsuche und Keyset-Pagination für offene bzw. archivierte Entscheidungen; offene Seiten sortieren Priorität, ausstehende eigene Antworten, Rückfragen, Datum.';
