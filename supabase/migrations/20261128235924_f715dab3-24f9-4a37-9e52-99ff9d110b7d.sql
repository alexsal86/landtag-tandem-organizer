drop function if exists public.update_quick_note(uuid, uuid, integer, jsonb);
drop function if exists private.update_quick_note(uuid, uuid, integer, jsonb);

create or replace function public.update_quick_note(
  p_tenant_id uuid, p_note_id uuid, p_operation_id uuid, p_actor_id uuid,
  p_base_revision integer, p_patch jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n public.quick_notes%rowtype;
  target public.quick_notes%rowtype;
  receipt jsonb;
  allowed text[] := array[
    'added_to_meeting_at', 'archived_at', 'case_item_id', 'category', 'color', 'color_full_card',
    'decision_archived_info', 'decision_id', 'deleted_at', 'follow_up_date', 'is_archived', 'is_pinned',
    'jour_fixe_reserved_meeting_id', 'meeting_archived_info', 'meeting_id', 'meeting_result',
    'pending_for_jour_fixe', 'permanent_delete_at', 'priority_level', 'tags', 'task_archived_info',
    'task_id', 'topic_backlog_id'
  ];
  rejected text[];
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet' using errcode = '42501'; end if;
  if p_actor_id is distinct from auth.uid() then raise exception 'Benutzer hat sich geändert' using errcode = '42501'; end if;
  if not public.quick_note_member(p_tenant_id, auth.uid()) then raise exception 'Kein Zugriff auf diesen Mandanten' using errcode = '42501'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'Änderung muss ein JSON-Objekt sein' using errcode = '22023'; end if;
  select coalesce(array_agg(key), '{}') into rejected from jsonb_object_keys(p_patch) key where key <> all (allowed);
  if cardinality(rejected) > 0 then
    raise exception 'Nicht erlaubte Felder: % (Inhalt nur über save_quick_note)', array_to_string(rejected, ', ') using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_operation_id::text, 0));
  select result into receipt from public.quick_note_write_receipts
    where operation_id = p_operation_id and user_id = auth.uid() and tenant_id = p_tenant_id and note_id = p_note_id;
  if found then return receipt; end if;

  select * into n from public.quick_notes
    where id = p_note_id and tenant_id = p_tenant_id and deleted_at is null
    for update;
  if not found or not public.quick_note_access(p_note_id, true) then
    raise exception 'Keine Bearbeitungsberechtigung' using errcode = '42501';
  end if;
  if p_base_revision is null or n.revision <> p_base_revision then
    raise exception 'NOTE_CONFLICT: Die Notiz wurde inzwischen geändert' using errcode = 'PT409';
  end if;

  target := jsonb_populate_record(n, p_patch);
  update public.quick_notes q set
    added_to_meeting_at = target.added_to_meeting_at, archived_at = target.archived_at,
    case_item_id = target.case_item_id, category = target.category, color = target.color,
    color_full_card = target.color_full_card, decision_archived_info = target.decision_archived_info,
    decision_id = target.decision_id, deleted_at = target.deleted_at, follow_up_date = target.follow_up_date,
    is_archived = target.is_archived, is_pinned = target.is_pinned,
    jour_fixe_reserved_meeting_id = target.jour_fixe_reserved_meeting_id,
    meeting_archived_info = target.meeting_archived_info, meeting_id = target.meeting_id,
    meeting_result = target.meeting_result, pending_for_jour_fixe = target.pending_for_jour_fixe,
    permanent_delete_at = target.permanent_delete_at, priority_level = target.priority_level,
    tags = target.tags, task_archived_info = target.task_archived_info, task_id = target.task_id,
    topic_backlog_id = target.topic_backlog_id
  where q.id = n.id returning * into n;

  receipt := to_jsonb(n);
  insert into public.quick_note_write_receipts(operation_id, user_id, tenant_id, note_id, result)
    values (p_operation_id, auth.uid(), p_tenant_id, p_note_id, receipt);
  return receipt;
end $$;

revoke all on function public.update_quick_note(uuid, uuid, uuid, uuid, integer, jsonb) from public, anon;
grant execute on function public.update_quick_note(uuid, uuid, uuid, uuid, integer, jsonb) to authenticated;

drop function if exists private.update_quick_note(uuid, uuid, uuid, uuid, integer, jsonb);
alter function public.update_quick_note(uuid, uuid, uuid, uuid, integer, jsonb) set schema private;
create function public.update_quick_note(
  p_tenant_id uuid, p_note_id uuid, p_operation_id uuid, p_actor_id uuid,
  p_base_revision integer, p_patch jsonb
) returns jsonb language sql volatile security invoker set search_path = pg_catalog, public as $$
  select private.update_quick_note(
    p_tenant_id, p_note_id, p_operation_id, p_actor_id, p_base_revision, p_patch
  );
$$;
revoke all on function private.update_quick_note(uuid, uuid, uuid, uuid, integer, jsonb) from public, anon;
grant execute on function private.update_quick_note(uuid, uuid, uuid, uuid, integer, jsonb) to authenticated, service_role;
revoke all on function public.update_quick_note(uuid, uuid, uuid, uuid, integer, jsonb) from public, anon;
grant execute on function public.update_quick_note(uuid, uuid, uuid, uuid, integer, jsonb) to authenticated, service_role;

notify pgrst, 'reload schema';

SELECT
  count(*)::int AS fassungen,
  count(*) FILTER (WHERE pg_get_functiondef(p.oid) LIKE '%p_operation_id%')::int AS mit_quittung
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND p.proname = 'update_quick_note';