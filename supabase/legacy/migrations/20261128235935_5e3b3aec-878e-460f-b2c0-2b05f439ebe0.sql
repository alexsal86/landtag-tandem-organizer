create or replace function public.purge_quick_note_with_links(p_note_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_note public.quick_notes%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet' using errcode = '42501';
  end if;
  select * into v_note from public.quick_notes
    where id = p_note_id and user_id = auth.uid() and deleted_at is not null
    for update;
  if not found then
    raise exception 'Nur eigene Notizen im Papierkorb können endgültig gelöscht werden' using errcode = '42501';
  end if;
  delete from public.quick_notes
    where id = p_note_id and user_id = auth.uid() and deleted_at is not null;
end;
$$;

revoke all on function public.purge_quick_note_with_links(uuid) from public, anon;
grant execute on function public.purge_quick_note_with_links(uuid) to authenticated;

drop function if exists private.purge_quick_note_with_links(uuid);
alter function public.purge_quick_note_with_links(uuid) set schema private;
create function public.purge_quick_note_with_links(p_note_id uuid)
returns void
language sql
volatile
security invoker
set search_path = pg_catalog, public
as $$ select private.purge_quick_note_with_links(p_note_id); $$;
revoke all on function private.purge_quick_note_with_links(uuid) from public, anon;
grant execute on function private.purge_quick_note_with_links(uuid) to authenticated, service_role;
revoke all on function public.purge_quick_note_with_links(uuid) from public, anon;
grant execute on function public.purge_quick_note_with_links(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';