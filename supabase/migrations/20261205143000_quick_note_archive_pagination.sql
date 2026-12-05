-- Auftrag 27 / QN-19: Archiv und Papierkorb serverseitig seitenweise laden.
--
-- Bisher las die Oberfläche beide Sichten mit einem unbegrenzten PostgREST-
-- Select direkt aus `quick_notes`. Mit wachsendem Bestand wurde damit bei jedem
-- Öffnen des Dialogs das vollständige Archiv und der vollständige Papierkorb
-- übertragen. Die beiden öffentlichen RPCs liefern jetzt standardmäßig 50
-- Einträge je Seite und einen Keyset-Cursor. Suche und Filter wirken in der
-- Datenbank, nicht auf den bereits geladenen Zeilen.
--
-- Beide Sichten bleiben bewusst auf eigene Notizen des gewählten Mandanten
-- beschränkt, wie die bisherige Oberflächenabfrage (`user_id` und `tenant_id`).
-- Die RPCs laufen SECURITY INVOKER, prüfen die Mitgliedschaft einmal am Anfang
-- und lassen die restriktive Mandanten- sowie die Eigentümer-Policy unverändert
-- wirksam. Es wird keine Policy aufgeweicht.

-- Sortierschlüssel beider Sichten. Im Archiv ist `deleted_at` null und
-- `archived_at` kann bei Altdaten fehlen; dann übernehmen `updated_at` und
-- `created_at`. Im Papierkorb ist `deleted_at` immer gesetzt. Derselbe Ausdruck
-- wird in den Teilindizes und in der RPC verwendet, damit PostgreSQL die
-- Sortierung ohne zusätzlichen Sortierschritt aus dem Index lesen kann.
create index if not exists quick_notes_archive_page_idx
  on public.quick_notes (
    tenant_id,
    user_id,
    coalesce(deleted_at, archived_at, updated_at, created_at) desc,
    id desc
  )
  where deleted_at is null and is_archived is true;

create index if not exists quick_notes_trash_page_idx
  on public.quick_notes (
    tenant_id,
    user_id,
    coalesce(deleted_at, archived_at, updated_at, created_at) desc,
    id desc
  )
  where deleted_at is not null;

-- Gemeinsamer Seitenschritt für Archiv und Papierkorb. Der Cursor ist an
-- Sicht, Suchbegriff und Filter gebunden: Ein Cursor aus einer anderen Abfrage
-- wird abgewiesen, statt eine falsche Seite zu liefern.
--
-- Suchbegriff: Teilstring in Titel oder Inhalt, ohne Beachtung der
-- Groß-/Kleinschreibung und ohne HTML-Auszeichnung. Die Suche ist bewusst keine
-- Volltextsuche: Archiv und Papierkorb sind kleine, oft gezielt durchsuchte
-- Bestände; ein zusätzlicher GIN-Index würde jeden Schreibvorgang belasten.
--
-- Filter:
--   Archiv:  all | pinned | linked
--   Papierkorb: all | expiring (Löschfrist in den nächsten drei Tagen oder
--               bereits überschritten)
create or replace function public.quick_note_storage_page(
  p_tenant_id uuid,
  p_bucket text,
  p_query text default null,
  p_filter text default 'all',
  p_limit integer default 50,
  p_cursor jsonb default null
) returns jsonb
    language plpgsql stable security invoker
    set search_path to 'public'
    as $$
declare
  v_uid uuid := auth.uid();
  v_bucket text := lower(btrim(coalesce(p_bucket, '')));
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_filter text := lower(btrim(coalesce(nullif(p_filter, ''), 'all')));
  v_limit integer;
  v_version integer;
  v_cursor_bucket text;
  v_cursor_filter text;
  v_cursor_query text;
  v_at timestamptz;
  v_id uuid;
  v_items jsonb;
  v_count integer;
  v_next jsonb;
begin
  if not public.quick_note_member(p_tenant_id, v_uid) then
    raise exception 'Kein Zugriff auf diesen Mandanten' using errcode = '42501';
  end if;
  if v_bucket not in ('archive', 'trash') then
    raise exception 'Ungültige Ansicht' using errcode = '22023';
  end if;
  if v_query is not null and (char_length(v_query) > 200 or v_query ~ '[[:cntrl:]]') then
    raise exception 'Ungültiger Suchbegriff' using errcode = '22023';
  end if;
  if v_bucket = 'archive' and v_filter not in ('all', 'pinned', 'linked') then
    raise exception 'Ungültiger Filter' using errcode = '22023';
  end if;
  if v_bucket = 'trash' and v_filter not in ('all', 'expiring') then
    raise exception 'Ungültiger Filter' using errcode = '22023';
  end if;
  v_limit := least(greatest(coalesce(p_limit, 50), 1), 100);

  if p_cursor is not null and p_cursor <> 'null'::jsonb then
    begin
      if jsonb_typeof(p_cursor) <> 'object' then raise exception 'invalid'; end if;
      v_version := (p_cursor->>'version')::integer;
      v_cursor_bucket := p_cursor->>'bucket';
      v_cursor_filter := p_cursor->>'filter';
      v_cursor_query := p_cursor->>'q';
      v_at := (p_cursor->>'at')::timestamptz;
      v_id := (p_cursor->>'id')::uuid;
    exception when others then
      raise exception 'Ungültiger Cursor' using errcode = '22023';
    end;
    if v_version is distinct from 1
       or v_cursor_bucket is distinct from v_bucket
       or v_cursor_filter is distinct from v_filter
       or v_cursor_query is distinct from coalesce(v_query, '')
       or v_at is null or v_id is null then
      raise exception 'Ungültiger Cursor' using errcode = '22023';
    end if;
  end if;

  with candidates as (
    select
      n as note,
      coalesce(n.deleted_at, n.archived_at, n.updated_at, n.created_at) as sort_at,
      n.id
    from public.quick_notes n
    where n.tenant_id = p_tenant_id
      and n.user_id = v_uid
      and (
        (v_bucket = 'archive' and n.deleted_at is null and n.is_archived is true)
        or (v_bucket = 'trash' and n.deleted_at is not null)
      )
      and (
        v_query is null
        or position(
          lower(v_query) in lower(public.quick_note_plain_text(coalesce(n.title, '') || ' ' || n.content))
        ) > 0
      )
      and (
        v_filter = 'all'
        or (v_filter = 'pinned' and coalesce(n.is_pinned, false))
        or (v_filter = 'linked' and (
          n.task_id is not null or n.decision_id is not null or n.case_item_id is not null
          or n.meeting_id is not null or n.topic_backlog_id is not null
          or coalesce(n.pending_for_jour_fixe, false)
        ))
        or (v_filter = 'expiring' and coalesce(n.permanent_delete_at, n.deleted_at + interval '30 days') <= now() + interval '3 days')
      )
      and (v_id is null or (coalesce(n.deleted_at, n.archived_at, n.updated_at, n.created_at), n.id) < (v_at, v_id))
    order by coalesce(n.deleted_at, n.archived_at, n.updated_at, n.created_at) desc, n.id desc
    limit v_limit + 1
  ), ranked as (
    select note, sort_at, id,
           row_number() over (order by sort_at desc, id desc) as rn
    from candidates
  )
  select
    coalesce(jsonb_agg(
      jsonb_build_object(
        'id', (ranked.note).id,
        'title', (ranked.note).title,
        'content', (ranked.note).content,
        'color', (ranked.note).color,
        'is_pinned', coalesce((ranked.note).is_pinned, false),
        'revision', (ranked.note).revision,
        'user_id', (ranked.note).user_id,
        'tenant_id', (ranked.note).tenant_id,
        'created_at', (ranked.note).created_at,
        'updated_at', (ranked.note).updated_at,
        'archived_at', coalesce((ranked.note).archived_at, (ranked.note).updated_at, (ranked.note).created_at),
        'deleted_at', (ranked.note).deleted_at,
        'permanent_delete_at', coalesce((ranked.note).permanent_delete_at, (ranked.note).deleted_at + interval '30 days')
      ) order by rn
    ) filter (where rn <= v_limit), '[]'::jsonb),
    (select jsonb_build_object(
       'version', 1,
       'bucket', v_bucket,
       'q', coalesce(v_query, ''),
       'filter', v_filter,
       'at', last.sort_at,
       'id', last.id
     ) from ranked last where last.rn = v_limit),
    (select count(*)::integer from ranked)
  into v_items, v_next, v_count
  from ranked;

  if v_count <= v_limit then v_next := null; end if;
  return jsonb_build_object(
    'items', v_items,
    'next_cursor', v_next,
    'limit', v_limit,
    'bucket', v_bucket
  );
end $$;

comment on function public.quick_note_storage_page(uuid, text, text, text, integer, jsonb) is
  'Gemeinsamer Keyset-Seitenschritt für Archiv und Papierkorb eigener Notizen; Suche und Filter laufen in der Datenbank (Auftrag 27 / QN-19).';

-- Schmale, benannte Einstiegspunkte. Beide setzen die Sicht fest und reichen
-- nur Suche, Filter, Limit und Cursor weiter.
create or replace function public.list_quick_notes_archive(
  p_tenant_id uuid,
  p_query text default null,
  p_filter text default 'all',
  p_limit integer default 50,
  p_cursor jsonb default null
) returns jsonb
    language sql stable security invoker
    set search_path to 'public'
    as $$
  select public.quick_note_storage_page(p_tenant_id, 'archive', p_query, p_filter, p_limit, p_cursor);
$$;

create or replace function public.list_quick_notes_trash(
  p_tenant_id uuid,
  p_query text default null,
  p_filter text default 'all',
  p_limit integer default 50,
  p_cursor jsonb default null
) returns jsonb
    language sql stable security invoker
    set search_path to 'public'
    as $$
  select public.quick_note_storage_page(p_tenant_id, 'trash', p_query, p_filter, p_limit, p_cursor);
$$;

comment on function public.list_quick_notes_archive(uuid, text, text, integer, jsonb) is
  'Archiv eigener Notizen, 50er-Seiten über einen an Sicht, Suche und Filter gebundenen Keyset-Cursor (Auftrag 27 / QN-19).';
comment on function public.list_quick_notes_trash(uuid, text, text, integer, jsonb) is
  'Papierkorb eigener Notizen, 50er-Seiten über einen an Sicht, Suche und Filter gebundenen Keyset-Cursor (Auftrag 27 / QN-19).';

revoke all on function public.quick_note_storage_page(uuid, text, text, text, integer, jsonb) from public, anon;
grant execute on function public.quick_note_storage_page(uuid, text, text, text, integer, jsonb) to authenticated, service_role;
revoke all on function public.list_quick_notes_archive(uuid, text, text, integer, jsonb) from public, anon;
grant execute on function public.list_quick_notes_archive(uuid, text, text, integer, jsonb) to authenticated, service_role;
revoke all on function public.list_quick_notes_trash(uuid, text, text, integer, jsonb) from public, anon;
grant execute on function public.list_quick_notes_trash(uuid, text, text, integer, jsonb) to authenticated, service_role;

notify pgrst, 'reload schema';
