-- Auftrag 25 / QN-17: Zähler und Seitenschritt prüfen die Sichtbarkeit
-- set-basiert statt über `quick_note_access` je Zeile.
--
-- Bisher riefen `list_quick_notes_page` und `count_quick_notes` für jede
-- Kandidatenzeile `quick_note_access(n.id)` auf. Diese SECURITY-DEFINER-Funktion
-- liest die Notiz nochmals per Primärschlüssel, prüft zweimal die Mitgliedschaft
-- und sucht die Freigaben. `quick_note_list_row` rief sie für `can_edit` ein
-- zweites Mal auf. Bei 500 aktiven Notizen waren das bis zu 1.000 Funktions-
-- aufrufe und rund 3.000 Mitgliedschaftsprüfungen pro Abruf.
--
-- Die RPCs prüfen die Mitgliedschaft des Aufrufers weiterhin einmal am Anfang.
-- Die Sichtbarkeit wird aus denselben Regeln direkt über die Tabellen gebildet:
-- eigene Notiz ODER (aktiver Eigentümer UND Freigabe an den Aufrufer). Die
-- Abfragen bleiben SECURITY INVOKER; die restriktive Mandanten- und die
-- Freigabe-Policies gelten unverändert. Es wird keine Policy aufgeweicht.
--
-- `quick_note_list_row(n)` bleibt als öffentliche, unveränderte Zeilenform
-- erhalten und delegiert an den neuen internen Baustein; die Seiten-RPC reicht
-- `can_edit` bereits berechnet hinein und spart den zweiten Zugriffscheck.

create or replace function public.quick_note_list_row_with_access(
  n public.quick_notes,
  p_can_edit boolean
) returns jsonb
    language sql stable security invoker
    set search_path to 'public'
    as $$
  select (to_jsonb(n) - 'search') || jsonb_build_object(
    'is_shared', n.user_id <> auth.uid(),
    'can_edit', coalesce(p_can_edit, false),
    'owner', (select jsonb_build_object('display_name', p.display_name, 'avatar_url', p.avatar_url) from public.profiles p where p.user_id = n.user_id and p.tenant_id = n.tenant_id limit 1),
    'meetings', (select jsonb_build_object('title', m.title, 'meeting_date', m.meeting_date, 'status', m.status) from public.meetings m where m.id = n.meeting_id and m.tenant_id = n.tenant_id),
    'shared_with_users', coalesce((select jsonb_agg(jsonb_build_object('id', s.shared_with_user_id, 'display_name', p.display_name)) from public.quick_note_shares s left join public.profiles p on p.user_id = s.shared_with_user_id and p.tenant_id = s.tenant_id where s.note_id = n.id and s.tenant_id = n.tenant_id), '[]'::jsonb),
    'share_count', (select count(*) from public.quick_note_shares s where s.note_id = n.id and s.tenant_id = n.tenant_id)
  );
$$;

comment on function public.quick_note_list_row_with_access(public.quick_notes, boolean) is
  'Interne Zeilenform der Notizliste; can_edit kommt aus dem bereits geprüften Seitenschritt (Auftrag 25 / QN-17).';

revoke all on function public.quick_note_list_row_with_access(public.quick_notes, boolean) from public, anon;
grant execute on function public.quick_note_list_row_with_access(public.quick_notes, boolean) to authenticated, service_role;

-- Öffentliche Zeilenform bleibt unverändert: Wer sie direkt aufruft, erhält
-- weiterhin den vollständigen Zugriffscheck.
create or replace function public.quick_note_list_row(n public.quick_notes)
returns jsonb
    language sql stable security invoker
    set search_path to 'public'
    as $$
  select public.quick_note_list_row_with_access(n, public.quick_note_access(n.id, true));
$$;

create or replace function public.count_quick_notes(p_tenant_id uuid)
returns jsonb
    language plpgsql stable security invoker
    set search_path to 'public'
    as $$
declare
  v_uid uuid := auth.uid();
  result jsonb;
begin
  if not public.quick_note_member(p_tenant_id, v_uid) then
    raise exception 'Kein Zugriff auf diesen Mandanten' using errcode = '42501';
  end if;
  -- Alle Sichtbarkeitsdaten einmal je Abruf statt einmal je Notiz sammeln.
  -- Die CTEs laufen unter der aufrufenden Rolle; die Policies auf Freigaben und
  -- Mitgliedschaften bleiben damit wirksam.
  with active_owners as (
    select m.user_id
    from public.user_tenant_memberships m
    where m.tenant_id = p_tenant_id and m.is_active
  ), my_shares as (
    select s.note_id
    from public.quick_note_shares s
    where s.tenant_id = p_tenant_id and s.shared_with_user_id = v_uid
  ), my_global_owners as (
    select g.user_id
    from public.quick_note_global_shares g
    where g.tenant_id = p_tenant_id and g.shared_with_user_id = v_uid
  ), shared_notes as (
    select distinct s.note_id
    from public.quick_note_shares s
    where s.tenant_id = p_tenant_id
  ), visible as (
    select
      coalesce(n.is_pinned, false) as pinned,
      -- Geteilt = fremde Notiz oder eine eigene Notiz mit expliziter Freigabe.
      -- Die Freigaben werden einmal gesammelt statt je Notiz gezählt.
      (n.user_id <> v_uid or n.id in (select note_id from shared_notes)) as shared,
      (n.task_id is null and n.decision_id is null and n.case_item_id is null and n.meeting_id is null
        and n.topic_backlog_id is null and not coalesce(n.pending_for_jour_fixe, false)) as open_note,
      (n.follow_up_date is not null
        and n.follow_up_date <= (((now() at time zone 'Europe/Berlin')::date + 1)::timestamp at time zone 'Europe/Berlin')) as due,
      (coalesce(n.updated_at, n.created_at) <= now() - interval '30 days'
        and (n.follow_up_date is null
          or n.follow_up_date <= (((now() at time zone 'Europe/Berlin')::date + 1)::timestamp at time zone 'Europe/Berlin'))) as stale
    from public.quick_notes n
    where n.tenant_id = p_tenant_id and n.deleted_at is null and not coalesce(n.is_archived, false)
      and (
        n.user_id = v_uid
        or (
          n.user_id in (select user_id from active_owners)
          and (
            n.id in (select note_id from my_shares)
            or n.user_id in (select user_id from my_global_owners)
          )
        )
      )
  )
  select jsonb_build_object(
    'total', count(*),
    'by_filter', jsonb_build_object(
      'all', count(*),
      'pinned', count(*) filter (where pinned),
      'due', count(*) filter (where due),
      'shared', count(*) filter (where shared),
      'open', count(*) filter (where open_note),
      'linked', count(*) filter (where not open_note),
      'stale', count(*) filter (where stale)
    )
  ) into result from visible;
  return result;
end $$;

create or replace function public.list_quick_notes_page(
  p_tenant_id uuid,
  p_limit integer default 50,
  p_cursor jsonb default null
) returns jsonb
    language plpgsql stable security invoker
    set search_path to 'public'
    as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer;
  v_pinned boolean;
  v_created timestamptz;
  v_id uuid;
  v_notes jsonb;
  v_count integer;
  v_next jsonb;
begin
  if not public.quick_note_member(p_tenant_id, v_uid) then
    raise exception 'Kein Zugriff auf diesen Mandanten' using errcode = '42501';
  end if;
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

  with active_owners as (
    select m.user_id
    from public.user_tenant_memberships m
    where m.tenant_id = p_tenant_id and m.is_active
  ), my_shares as (
    select s.note_id, bool_or(s.permission_type = 'edit') as can_edit
    from public.quick_note_shares s
    where s.tenant_id = p_tenant_id and s.shared_with_user_id = v_uid
    group by s.note_id
  ), my_global_owners as (
    select g.user_id, bool_or(g.permission_type = 'edit') as can_edit
    from public.quick_note_global_shares g
    where g.tenant_id = p_tenant_id and g.shared_with_user_id = v_uid
    group by g.user_id
  ), page as (
    select n as note, coalesce(n.is_pinned, false) as pin, n.created_at, n.id,
           (
             n.user_id = v_uid
             or (
               n.user_id in (select user_id from active_owners)
               and (
                 coalesce((select s.can_edit from my_shares s where s.note_id = n.id), false)
                 or coalesce((select g.can_edit from my_global_owners g where g.user_id = n.user_id), false)
               )
             )
           ) as can_edit
    from public.quick_notes n
    where n.tenant_id = p_tenant_id and n.deleted_at is null and not coalesce(n.is_archived, false)
      and (
        n.user_id = v_uid
        or (
          n.user_id in (select user_id from active_owners)
          and (
            n.id in (select note_id from my_shares)
            or n.user_id in (select user_id from my_global_owners)
          )
        )
      )
      and (v_id is null or (coalesce(n.is_pinned, false), n.created_at, n.id) < (v_pinned, v_created, v_id))
    order by coalesce(n.is_pinned, false) desc, n.created_at desc, n.id desc
    limit v_limit + 1
  ), ranked as (
    select note, pin, created_at, id, can_edit,
           row_number() over (order by pin desc, created_at desc, id desc) as rn
    from page
  )
  select
    coalesce(jsonb_agg(public.quick_note_list_row_with_access(ranked.note, ranked.can_edit) order by ranked.rn) filter (where ranked.rn <= v_limit), '[]'::jsonb),
    (select jsonb_build_object('is_pinned', last.pin, 'created_at', last.created_at, 'id', last.id) from ranked last where last.rn = v_limit),
    (select count(*)::integer from ranked)
  into v_notes, v_next, v_count
  from ranked;

  if v_count <= v_limit then v_next := null; end if;
  return jsonb_build_object('notes', v_notes, 'next_cursor', v_next, 'limit', v_limit);
end $$;

comment on function public.list_quick_notes_page(uuid, integer, jsonb) is
  'Aktive Notizliste, Keyset-paginiert; Sichtbarkeit und can_edit werden set-basiert aus derselben Mitgliedschafts- und Freigabeprüfung gebildet (Auftrag 25 / QN-17).';

notify pgrst, 'reload schema';
