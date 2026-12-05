-- Auftrag 23 / FG-1: serverseitige Volltextsuche über alle berechtigt sichtbaren
-- Notizen (Stufe 3 in docs/quick-notes/scaling.md).
--
-- Suchraum: aktive, nicht archivierte Notizen des gewählten Mandanten, für die
-- quick_note_access gilt (eigene, freigegebene, globale Freigabe, öffentliche
-- Besprechung). Papierkorb und Archiv bleiben außen vor, weil die Liste sie
-- ebenfalls nicht zeigt. Die RPC läuft SECURITY INVOKER, prüft zusätzlich die
-- Mitgliedschaft und nutzt dieselbe Zugriffsfunktion wie list_quick_notes_page;
-- RLS bleibt damit wirksam.
--
-- Die Suche filtert und paginiert in der Datenbank. Der Client lädt keine
-- vollständige Liste mehr, um lokal zu suchen; wartende Offline-Vorgänge legt er
-- über die Treffer (repository.search), damit eigene ungesendete Änderungen
-- sichtbar bleiben.

-- HTML entfernen als immutable SQL-Funktion, damit sie in einer generierten
-- Spalte verwendet werden darf. Sie entfernt Auszeichnung und fasst Leerraum
-- zusammen; Entitäten bleiben stehen, weil to_tsvector sie ohnehin ignoriert.
create or replace function public.quick_note_plain_text(p_text text)
returns text language sql immutable parallel safe set search_path = public as $$
  select btrim(regexp_replace(
    regexp_replace(coalesce(p_text, ''), '<[^>]*>', ' ', 'g'),
    '[[:space:]]+', ' ', 'g'))
$$;

comment on function public.quick_note_plain_text(text) is
  'Entfernt HTML-Auszeichnung und fasst Leerraum für den Suchvektor der Notizen zusammen (immutable, damit generierte Spalte).';

-- Gewichteter Suchvektor: Titel vor Inhalt. Die deutsche Konfiguration ist ohne
-- Erweiterung vorhanden; to_tsvector(regconfig, text) ist immutable.
alter table public.quick_notes
  add column if not exists search tsvector
  generated always as (
    setweight(to_tsvector('german'::regconfig, public.quick_note_plain_text(coalesce(title, ''))), 'A')
    || setweight(to_tsvector('german'::regconfig, public.quick_note_plain_text(content)), 'B')
  ) stored;

-- GIN nur für den sichtbaren Bestand; Papierkorb und Archiv werden nie
-- durchsucht. Der Mandantenfilter kommt aus dem vorhandenen Teilindex.
create index if not exists quick_notes_search_idx
  on public.quick_notes using gin (search)
  where deleted_at is null and not coalesce(is_archived, false);

-- Die Zeilenfunktion der Listen darf den Suchvektor nicht mitliefern: er ist
-- groß, für die Oberfläche nutzlos und würde jede Seite aufblähen.
create or replace function public.quick_note_list_row(n public.quick_notes)
returns jsonb language sql stable security invoker set search_path = public as $$
  select (to_jsonb(n) - 'search') || jsonb_build_object(
    'is_shared', n.user_id <> auth.uid(),
    'can_edit', public.quick_note_access(n.id, true),
    'owner', (select jsonb_build_object('display_name', p.display_name, 'avatar_url', p.avatar_url) from public.profiles p where p.user_id = n.user_id and p.tenant_id = n.tenant_id limit 1),
    'meetings', (select jsonb_build_object('title', m.title, 'meeting_date', m.meeting_date, 'status', m.status) from public.meetings m where m.id = n.meeting_id and m.tenant_id = n.tenant_id),
    'shared_with_users', coalesce((select jsonb_agg(jsonb_build_object('id', s.shared_with_user_id, 'display_name', p.display_name)) from public.quick_note_shares s left join public.profiles p on p.user_id = s.shared_with_user_id and p.tenant_id = s.tenant_id where s.note_id = n.id and s.tenant_id = n.tenant_id), '[]'::jsonb),
    'share_count', (select count(*) from public.quick_note_shares s where s.note_id = n.id and s.tenant_id = n.tenant_id)
  );
$$;

-- Der Zeilenvergleich des Schreibtriggers muss die generierte Spalte
-- ausnehmen: Sie ändert sich mit jedem Textschreibvorgang und würde sonst als
-- fremde Feldänderung gelten (freigegebene Notizen dürfen nur Inhalt und Farbe
-- ändern). Alles andere bleibt unverändert.
create or replace function public.enforce_quick_note_scope() returns trigger
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare note_tenant uuid; begin
  if tg_table_name = 'quick_notes' then
    if tg_op = 'INSERT' and new.tenant_id is null then
      select (array_agg(tenant_id))[1] into new.tenant_id from public.user_tenant_memberships where user_id = new.user_id and is_active having count(*) = 1;
    end if;
    if tg_op = 'INSERT' and auth.uid() is not null then
      if new.user_id <> auth.uid() then raise exception 'Notizen können nur im eigenen Namen angelegt werden' using errcode = '42501'; end if;
      if not public.quick_note_member(new.tenant_id, auth.uid()) then raise exception 'Kein Zugriff auf diesen Mandanten' using errcode = '42501'; end if;
    end if;
    if auth.uid() is not null and tg_op = 'UPDATE' then
      if new.user_id <> old.user_id or new.tenant_id is distinct from old.tenant_id then raise exception 'Notiz-Eigentümer und Mandant sind unveränderlich'; end if;
      if old.user_id <> auth.uid() then
        if new.meeting_result is distinct from old.meeting_result and not (
          exists (select 1 from public.meeting_participants mp join public.meetings m on m.id = mp.meeting_id where mp.meeting_id = old.meeting_id and mp.user_id = auth.uid() and m.tenant_id = old.tenant_id)
          or exists (select 1 from public.meetings m where m.id = old.meeting_id and m.user_id = auth.uid() and m.tenant_id = old.tenant_id)
        ) then raise exception 'Nur Besprechungsteilnehmer dürfen das Ergebnis ändern'; end if;
        if public.quick_note_access(old.id, true) then
          if (to_jsonb(new) - array['title','content','color','color_full_card','meeting_result','updated_at','revision','search']) is distinct from (to_jsonb(old) - array['title','content','color','color_full_card','meeting_result','updated_at','revision','search']) then
            raise exception 'Freigegebene Notizen erlauben nur Inhalts- und Farbänderungen';
          end if;
        elsif (to_jsonb(new) - array['meeting_result','updated_at','revision','search']) is distinct from (to_jsonb(old) - array['meeting_result','updated_at','revision','search']) then
          raise exception 'Nur das Besprechungsergebnis darf geändert werden';
        end if;
      end if;
    end if;
    if new.tenant_id is null then raise exception 'Mandant muss eindeutig angegeben werden'; end if;
    if tg_op = 'UPDATE' then
      if new.revision is distinct from old.revision and new.revision is distinct from old.revision + 1 then
        raise exception 'NOTE_CONFLICT: Der Notizstand wurde inzwischen geändert' using errcode = 'PT409';
      end if;
      new.revision := old.revision + 1;
    end if;
    if new.task_id is not null and not exists (select 1 from public.tasks where id = new.task_id and tenant_id = new.tenant_id) then raise exception 'Aufgabe gehört zu anderem Mandanten'; end if;
    if new.meeting_id is not null and not exists (select 1 from public.meetings where id = new.meeting_id and tenant_id = new.tenant_id) then raise exception 'Besprechung gehört zu anderem Mandanten'; end if;
    if new.case_item_id is not null and not exists (select 1 from public.case_items where id = new.case_item_id and tenant_id = new.tenant_id) then raise exception 'Vorgang gehört zu anderem Mandanten'; end if;
    if new.topic_backlog_id is not null and not exists (select 1 from public.topic_backlog where id = new.topic_backlog_id and tenant_id = new.tenant_id) then raise exception 'Thema gehört zu anderem Mandanten'; end if;
    if new.decision_id is not null and not exists (select 1 from public.task_decisions where id = new.decision_id and tenant_id = new.tenant_id) then raise exception 'Entscheidung gehört zu anderem Mandanten'; end if;
  elsif tg_table_name in ('quick_note_shares', 'quick_note_versions') then
    select tenant_id into note_tenant from public.quick_notes where id = new.note_id;
    if new.tenant_id is not null and new.tenant_id is distinct from note_tenant then raise exception 'Mandant stimmt nicht mit Notiz überein'; end if;
    new.tenant_id := note_tenant;
    if note_tenant is null then raise exception 'Notiz ohne gültigen Mandanten'; end if;
    if tg_op = 'UPDATE' and (new.note_id <> old.note_id or new.tenant_id is distinct from old.tenant_id) then raise exception 'Notiz-Zuordnung ist unveränderlich'; end if;
  else
    if new.tenant_id is null then raise exception 'Mandant muss angegeben werden'; end if;
    if tg_op = 'UPDATE' and (new.tenant_id is distinct from old.tenant_id or new.user_id <> old.user_id) then raise exception 'Freigabe-Zuordnung ist unveränderlich'; end if;
  end if;
  return new;
end $$;

-- Volltextsuche mit Keyset-Pagination über (search_rank desc, created_at desc,
-- id desc). Der Cursor ist an die Suche gebunden (q) und trägt eine Version;
-- ein fremder oder beschädigter Cursor wird mit 22023 abgewiesen. Wie bei der
-- Liste wird eine Zeile mehr gelesen, um "es gibt noch mehr" ohne zweite
-- Abfrage zu wissen.
create or replace function public.search_quick_notes(
  p_tenant_id uuid, p_query text, p_limit integer default 50, p_cursor jsonb default null
) returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_query text;
  v_tsquery tsquery;
  v_limit integer;
  v_rank real;
  v_created timestamptz;
  v_id uuid;
  v_items jsonb;
  v_count integer;
  v_total integer;
  v_next jsonb;
begin
  if not public.quick_note_member(p_tenant_id, auth.uid()) then
    raise exception 'Kein Zugriff auf diesen Mandanten' using errcode = '42501';
  end if;
  v_query := btrim(coalesce(p_query, ''));
  v_limit := least(greatest(coalesce(p_limit, 50), 1), 50);
  if v_query = '' then
    return jsonb_build_object('items', '[]'::jsonb, 'total_count', 0, 'next_cursor', null, 'limit', v_limit, 'query', v_query);
  end if;
  if char_length(v_query) > 200 or v_query ~ '[[:cntrl:]]' then
    raise exception 'Ungültiger Suchbegriff' using errcode = '22023';
  end if;
  v_tsquery := websearch_to_tsquery('german'::regconfig, v_query);
  -- Nur Stoppwörter oder reine Satzzeichen ergeben eine leere Anfrage; das ist
  -- ein gültiges leeres Ergebnis, kein Fehler.
  if v_tsquery is null or v_tsquery::text = '' then
    return jsonb_build_object('items', '[]'::jsonb, 'total_count', 0, 'next_cursor', null, 'limit', v_limit, 'query', v_query);
  end if;

  if p_cursor is not null and p_cursor <> 'null'::jsonb then
    begin
      if jsonb_typeof(p_cursor) <> 'object' then raise exception 'invalid'; end if;
      if coalesce((p_cursor->>'version')::integer, 0) <> 1 then raise exception 'invalid'; end if;
      if (p_cursor->>'q') is distinct from v_query then raise exception 'invalid'; end if;
      v_rank := (p_cursor->>'rank')::real;
      v_created := (p_cursor->>'created_at')::timestamptz;
      v_id := (p_cursor->>'id')::uuid;
    exception when others then
      raise exception 'Ungültiger Cursor' using errcode = '22023';
    end;
    if v_rank is null or v_created is null or v_id is null
       or v_rank < 0 or v_rank <> v_rank then
      raise exception 'Ungültiger Cursor' using errcode = '22023';
    end if;
  end if;

  with base as (
    select n as note,
           public.quick_note_plain_text(coalesce(n.title, '') || ' ' || n.content) as plain
    from public.quick_notes n
    where n.tenant_id = p_tenant_id
      and n.deleted_at is null and not coalesce(n.is_archived, false)
      and public.quick_note_access(n.id)
      and n.search @@ v_tsquery
  ), matched as (
    select b.note, b.plain, ts_rank_cd((b.note).search, v_tsquery, 32) as search_rank
    from base b
  ), ranked as (
    select m.note, m.plain, m.search_rank,
           row_number() over (order by m.search_rank desc, (m.note).created_at desc, (m.note).id desc) as rn
    from matched m
    where v_id is null
       or (m.search_rank, (m.note).created_at, (m.note).id) < (v_rank, v_created, v_id)
    order by m.search_rank desc, (m.note).created_at desc, (m.note).id desc
    limit v_limit + 1
  )
  select
    coalesce(jsonb_agg(
      public.quick_note_list_row(note) || jsonb_build_object(
        'search_rank', search_rank,
        'search_snippet', ts_headline(
          'german'::regconfig, plain, v_tsquery,
          'StartSel=[[[, StopSel=]]], MaxFragments=2, MinWords=8, MaxWords=28')
      ) order by rn) filter (where rn <= v_limit), '[]'::jsonb),
    (select jsonb_build_object(
       'version', 1, 'q', v_query, 'rank', last.search_rank,
       'created_at', (last.note).created_at, 'id', (last.note).id)
     from ranked last where last.rn = v_limit),
    (select count(*)::integer from ranked),
    (select count(*)::integer from matched)
  into v_items, v_next, v_count, v_total
  from ranked;

  -- Ohne weitere Zeile gibt es keinen Cursor, auch wenn die Seite voll ist.
  if v_count <= v_limit then v_next := null; end if;

  return jsonb_build_object(
    'items', v_items,
    'total_count', v_total,
    'next_cursor', v_next,
    'limit', v_limit,
    'query', v_query);
end $$;

comment on function public.search_quick_notes(uuid, text, integer, jsonb) is
  'Volltextsuche über aktive, berechtigt sichtbare Notizen eines Mandanten; Keyset-Cursor an den Suchbegriff gebunden (Auftrag 23 / FG-1).';

revoke all on function public.quick_note_plain_text(text) from public, anon;
grant execute on function public.quick_note_plain_text(text) to authenticated, service_role;
revoke all on function public.search_quick_notes(uuid, text, integer, jsonb) from public, anon;
grant execute on function public.search_quick_notes(uuid, text, integer, jsonb) to authenticated;

notify pgrst, 'reload schema';
