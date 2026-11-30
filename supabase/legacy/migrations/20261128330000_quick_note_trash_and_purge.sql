-- Endgültiges Löschen einer Notiz aus dem Papierkorb.
--
-- Befund: `delete_quick_note_with_links` verschiebt eine aktive Notiz in den
-- Papierkorb (deleted_at/permanent_delete_at) und behandelt dabei optional
-- Aufgabe, Entscheidung, Vorgang und Besprechung – es löscht keine Zeile.
-- Clients haben seit 20261128310000 kein DELETE-Recht auf `quick_notes`, der
-- Archiv-Pfad „endgültig löschen“ lief aber weiter über ein direktes DELETE und
-- schlug damit fehl. Der Papierkorb selbst bleibt ein schmales Spaltenupdate
-- (deleted_at, permanent_delete_at) – das ist bewusst kein Löschen.
--
-- Diese RPC ist der einzige Weg, eine Zeile zu entfernen: nur die eigene Notiz,
-- nur solange sie im Papierkorb liegt. Verknüpfungen (Aufgabe, Entscheidung,
-- Vorgang, Besprechung) bleiben bestehen; Versionen und Quittungen hängen per
-- ON DELETE CASCADE an der Notiz. SECURITY DEFINER ist nötig, weil das
-- DELETE-Recht entzogen ist; die Prüfung im Rumpf ersetzt die RLS-Prüfung.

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

notify pgrst, 'reload schema';
