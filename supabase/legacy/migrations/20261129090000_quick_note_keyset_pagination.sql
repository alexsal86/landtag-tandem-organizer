-- Stufe 2 aus docs/quick-notes/scaling.md: Keyset-Pagination für die aktive Liste.
--
-- list_quick_notes bleibt unverändert nutzbar und bekommt bewusst **kein**
-- stilles Limit; bestehende Aufrufer (Einzelnotiz im Editor, Konflikt-Rebase)
-- verlieren sonst Notizen. Die neue RPC liefert dieselbe Zeilenform seitenweise
-- über den Sortierschlüssel (is_pinned desc, created_at desc, id desc) und einen
-- Cursor aus den drei Werten der letzten Zeile. Die Zähler der Filter kommen aus
-- count_quick_notes, nicht aus der geladenen Seite.

-- Der alte Index (tenant_id, updated_at desc) passt nicht zur Sortierung der
-- Liste und bleibt für Papierkorb-/Archivsichten bestehen.
create index if not exists quick_notes_tenant_page_idx
  on public.quick_notes (tenant_id, (coalesce(is_pinned, false)) desc, created_at desc, id desc)
  where deleted_at is null and not coalesce(is_archived, false);

-- Eine Zeile der Listenantwort. Beide Listen-RPCs nutzen dieselbe Funktion,
-- damit die Zeilenform nicht auseinanderläuft.
create or replace function public.quick_note_list_row(n public.quick_notes)
returns jsonb language sql stable security invoker set search_path = public as $$
  select to_jsonb(n) || jsonb_build_object(
    'is_shared', n.user_id <> auth.uid(),
    'can_edit', public.quick_note_access(n.id, true),
    'owner', (select jsonb_build_object('display_name', p.display_name, 'avatar_url', p.avatar_url) from public.profiles p where p.user_id = n.user_id and p.tenant_id = n.tenant_id limit 1),
    'meetings', (select jsonb_build_object('title', m.title, 'meeting_date', m.meeting_date, 'status', m.status) from public.meetings m where m.id = n.meeting_id and m.tenant_id = n.tenant_id),
    'shared_with_users', coalesce((select jsonb_agg(jsonb_build_object('id', s.shared_with_user_id, 'display_name', p.display_name)) from public.quick_note_shares s left join public.profiles p on p.user_id = s.shared_with_user_id and p.tenant_id = s.tenant_id where s.note_id = n.id and s.tenant_id = n.tenant_id), '[]'::jsonb),
    'share_count', (select count(*) from public.quick_note_shares s where s.note_id = n.id and s.tenant_id = n.tenant_id)
  );
$$;

create or replace function public.list_quick_notes(p_tenant_id uuid, p_note_id uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
begin
  if not public.quick_note_member(p_tenant_id, auth.uid()) then raise exception 'Kein Zugriff auf diesen Mandanten' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(public.quick_note_list_row(n) order by coalesce(n.is_pinned, false) desc, n.created_at desc, n.id desc)
    from public.quick_notes n
    where n.tenant_id = p_tenant_id and n.deleted_at is null and not coalesce(n.is_archived, false)
      and (p_note_id is null or n.id = p_note_id) and public.quick_note_access(n.id)
  ), '[]'::jsonb);
end $$;

create or replace function public.list_quick_notes_page(
  p_tenant_id uuid, p_limit integer default 50, p_cursor jsonb default null
) returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_limit integer;
  v_pinned boolean;
  v_created timestamptz;
  v_id uuid;
  v_notes jsonb;
  v_count integer;
  v_next jsonb;
begin
  if not public.quick_note_member(p_tenant_id, auth.uid()) then raise exception 'Kein Zugriff auf diesen Mandanten' using errcode = '42501'; end if;
  v_limit := least(greatest(coalesce(p_limit, 50), 1), 200);
  if p_cursor is not null and jsonb_typeof(p_cursor) = 'object' then
    begin
      v_pinned := (p_cursor->>'is_pinned')::boolean;
      v_created := (p_cursor->>'created_at')::timestamptz;
      v_id := (p_cursor->>'id')::uuid;
    exception when others then
      raise exception 'Ungültiger Cursor' using errcode = '22023';
    end;
    if v_pinned is null or v_created is null or v_id is null then
      raise exception 'Ungültiger Cursor' using errcode = '22023';
    end if;
  elsif p_cursor is not null and p_cursor <> 'null'::jsonb then
    raise exception 'Ungültiger Cursor' using errcode = '22023';
  end if;

  -- Eine Zeile mehr lesen, um "es gibt noch mehr" ohne zweite Abfrage zu wissen.
  -- Die Notiz bleibt eine einzelne Composite-Spalte (`note`); `unnest` würde sie
  -- in ihre Felder zerlegen und die Zeilenfunktion nicht mehr treffen.
  with page as (
    select n as note, coalesce(n.is_pinned, false) as pin, n.created_at, n.id
    from public.quick_notes n
    where n.tenant_id = p_tenant_id and n.deleted_at is null and not coalesce(n.is_archived, false)
      and public.quick_note_access(n.id)
      and (v_id is null or (coalesce(n.is_pinned, false), n.created_at, n.id) < (v_pinned, v_created, v_id))
    order by coalesce(n.is_pinned, false) desc, n.created_at desc, n.id desc
    limit v_limit + 1
  ), ranked as (
    select note, pin, created_at, id,
           row_number() over (order by pin desc, created_at desc, id desc) as rn
    from page
  )
  select
    coalesce(jsonb_agg(public.quick_note_list_row(ranked.note) order by ranked.rn) filter (where ranked.rn <= v_limit), '[]'::jsonb),
    (select jsonb_build_object('is_pinned', last.pin, 'created_at', last.created_at, 'id', last.id) from ranked last where last.rn = v_limit),
    (select count(*)::integer from ranked)
  into v_notes, v_next, v_count
  from ranked;

  -- Ohne weitere Zeile gibt es keinen Cursor, auch wenn die Seite voll ist.
  if v_count <= v_limit then v_next := null; end if;

  return jsonb_build_object('notes', v_notes, 'next_cursor', v_next, 'limit', v_limit);
end $$;

-- Zähler für Alle/Angeheftet/Fällig/Geteilt/Offen/Verknüpft/Älter als 30 Tage.
-- Die Regeln spiegeln src/components/shared/quickNoteBoard.ts; "heute" ist der
-- Berliner Kalendertag, weil die Oberfläche in dieser Zeitzone rechnet.
create or replace function public.count_quick_notes(p_tenant_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare result jsonb;
begin
  if not public.quick_note_member(p_tenant_id, auth.uid()) then raise exception 'Kein Zugriff auf diesen Mandanten' using errcode = '42501'; end if;
  with visible as (
    select
      coalesce(n.is_pinned, false) as pinned,
      n.user_id <> auth.uid() as shared_with_me,
      (select count(*) from public.quick_note_shares s where s.note_id = n.id and s.tenant_id = n.tenant_id) > 0 as shared_by_me,
      (n.task_id is null and n.decision_id is null and n.case_item_id is null and n.meeting_id is null
        and n.topic_backlog_id is null and not coalesce(n.pending_for_jour_fixe, false)) as open_note,
      (n.follow_up_date is not null
        and n.follow_up_date <= (((now() at time zone 'Europe/Berlin')::date + 1)::timestamp at time zone 'Europe/Berlin')) as due,
      (coalesce(n.updated_at, n.created_at) <= now() - interval '30 days'
        and (n.follow_up_date is null
          or n.follow_up_date <= (((now() at time zone 'Europe/Berlin')::date + 1)::timestamp at time zone 'Europe/Berlin'))) as stale
    from public.quick_notes n
    where n.tenant_id = p_tenant_id and n.deleted_at is null and not coalesce(n.is_archived, false)
      and public.quick_note_access(n.id)
  )
  select jsonb_build_object(
    'total', count(*),
    'by_filter', jsonb_build_object(
      'all', count(*),
      'pinned', count(*) filter (where pinned),
      'due', count(*) filter (where due),
      'shared', count(*) filter (where shared_with_me or shared_by_me),
      'open', count(*) filter (where open_note),
      'linked', count(*) filter (where not open_note),
      'stale', count(*) filter (where stale)
    )
  ) into result from visible;
  return result;
end $$;

revoke all on function public.quick_note_list_row(public.quick_notes), public.list_quick_notes_page(uuid, integer, jsonb), public.count_quick_notes(uuid) from public, anon;
grant execute on function public.quick_note_list_row(public.quick_notes), public.list_quick_notes_page(uuid, integer, jsonb), public.count_quick_notes(uuid) to authenticated;
notify pgrst, 'reload schema';
