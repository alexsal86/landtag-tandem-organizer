-- Ein serverseitiger Schreibpfad für Notizen.
--
-- Befund vor dieser Migration:
--  * save_quick_note prüfte den Revisionsstand, direkte Tabellenupdates nicht.
--    Ein Client konnte title/content direkt ändern – ohne Versionszeile und
--    ohne Revisionsvergleich; der Trigger zog nur den Zähler hoch.
--  * Clients durften quick_note_versions und quick_note_write_receipts selbst
--    beschreiben. Damit ließ sich Historie fälschen und eine Quittung vorab
--    hinterlegen, die save_quick_note später ungeprüft als Ergebnis zurückgibt
--    (der Schreibvorgang selbst wäre nie ausgeführt worden).
--
-- Diese Migration zieht die Grenzen:
--  1. title/content sind für Clients nicht mehr direkt schreibbar (Spaltenrechte).
--     Jede Inhaltsänderung läuft über save_quick_note und erzeugt eine Version.
--  2. save_quick_note wird SECURITY DEFINER, weil nur noch sie Versionen und
--     Quittungen schreiben darf; die Berechtigungsprüfungen bleiben im Rumpf.
--  3. Schreibrechte auf Historie und Quittungen werden entzogen, Lesen bleibt.
--  4. update_quick_note schreibt Metadaten mit Revisionsvergleich; der
--     Patch-Pfad der Notizoberfläche nutzt sie.
--  5. Der Trigger verbietet Revisionssprünge und -rückschritte (PT409).
--
-- Direkte Metadatenupdates bleiben für die Pfade erlaubt, die unter Invoker-RLS
-- laufen müssen (Verknüpfungen, Jour fixe, Besprechungsergebnis);
-- sie können Inhalt, Eigentümer, Mandant und Revision nicht berühren.
--
-- Der Papierkorb ist bewusst kein Löschen: `deleted_at` und
-- `permanent_delete_at` bleiben als schmaler Spaltenweg schreibbar (Archiv:
-- Wiederherstellen, Frist ändern), und `update_quick_note` setzt dieselben
-- Felder für aktive Notizen. Eine Zeile entfernt nur
-- `purge_quick_note_with_links` (eigene Notiz im Papierkorb);
-- `delete_quick_note_with_links` verschiebt eine aktive Notiz in den Papierkorb
-- und behandelt dabei verknüpfte Aufgabe, Entscheidung, Vorgang oder Besprechung.

-- 1. Inhalte und Identität sind keine direkten Schreibfelder mehr.
revoke update on public.quick_notes from authenticated, anon;
grant update (
  added_to_meeting_at, archived_at, case_item_id, category, color, color_full_card,
  decision_archived_info, decision_id, deleted_at, follow_up_date, is_archived, is_pinned,
  jour_fixe_reserved_meeting_id, meeting_archived_info, meeting_id, meeting_result,
  pending_for_jour_fixe, permanent_delete_at, priority_level, tags, task_archived_info,
  task_id, topic_backlog_id
) on public.quick_notes to authenticated;
-- Kein direktes DELETE: aktive Notizen verschiebt delete_quick_note_with_links in
-- den Papierkorb (mit Verknüpfungsbehandlung), endgültig entfernt
-- purge_quick_note_with_links (20261128330000) nur eigene Notizen im Papierkorb.
revoke delete on public.quick_notes from authenticated, anon;

-- 2. Nur die Schreib-RPC legt Versionen und Quittungen an.
alter function public.save_quick_note(uuid, uuid, uuid, uuid, text, text, integer, boolean, text, boolean)
  security definer;

-- 3. Historie und Quittungen sind für Clients lesbar, nicht schreibbar.
revoke all on public.quick_note_versions from authenticated, anon;
grant select on public.quick_note_versions to authenticated;
revoke all on public.quick_note_write_receipts from authenticated, anon;
grant select on public.quick_note_write_receipts to authenticated;
drop policy if exists note_version_insert on public.quick_note_versions;
drop policy if exists note_receipt_insert on public.quick_note_write_receipts;

-- 4. Metadaten mit Revisionsvergleich. Inhalt bleibt save_quick_note vorbehalten.
create or replace function public.update_quick_note(
  p_tenant_id uuid, p_note_id uuid, p_base_revision integer, p_patch jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n public.quick_notes%rowtype;
  target public.quick_notes%rowtype;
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
  if not public.quick_note_member(p_tenant_id, auth.uid()) then raise exception 'Kein Zugriff auf diesen Mandanten' using errcode = '42501'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'Änderung muss ein JSON-Objekt sein' using errcode = '22023'; end if;
  select coalesce(array_agg(key), '{}') into rejected from jsonb_object_keys(p_patch) key where key <> all (allowed);
  if cardinality(rejected) > 0 then
    raise exception 'Nicht erlaubte Felder: % (Inhalt nur über save_quick_note)', array_to_string(rejected, ', ') using errcode = '22023';
  end if;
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
  return to_jsonb(n);
end $$;
revoke all on function public.update_quick_note(uuid, uuid, integer, jsonb) from public, anon;
grant execute on function public.update_quick_note(uuid, uuid, integer, jsonb) to authenticated;

-- 5. Revisionsstand ist unteilbar: kein Rückschritt, kein Sprung.
create or replace function public.enforce_quick_note_scope()
returns trigger language plpgsql security definer set search_path = public as $$
declare note_tenant uuid; begin
  if tg_table_name = 'quick_notes' then
    if tg_op = 'INSERT' and new.tenant_id is null then
      select (array_agg(tenant_id))[1] into new.tenant_id from public.user_tenant_memberships where user_id = new.user_id and is_active having count(*) = 1;
    end if;
    if auth.uid() is not null and tg_op = 'UPDATE' then
      if new.user_id <> old.user_id or new.tenant_id is distinct from old.tenant_id then raise exception 'Notiz-Eigentümer und Mandant sind unveränderlich'; end if;
      if old.user_id <> auth.uid() then
        if new.meeting_result is distinct from old.meeting_result and not (
          exists (select 1 from public.meeting_participants mp join public.meetings m on m.id = mp.meeting_id where mp.meeting_id = old.meeting_id and mp.user_id = auth.uid() and m.tenant_id = old.tenant_id)
          or exists (select 1 from public.meetings m where m.id = old.meeting_id and m.user_id = auth.uid() and m.tenant_id = old.tenant_id)
        ) then raise exception 'Nur Besprechungsteilnehmer dürfen das Ergebnis ändern'; end if;
        if public.quick_note_access(old.id, true) then
          if (to_jsonb(new) - array['title','content','color','color_full_card','meeting_result','updated_at','revision']) is distinct from (to_jsonb(old) - array['title','content','color','color_full_card','meeting_result','updated_at','revision']) then
            raise exception 'Freigegebene Notizen erlauben nur Inhalts- und Farbänderungen';
          end if;
        elsif (to_jsonb(new) - array['meeting_result','updated_at','revision']) is distinct from (to_jsonb(old) - array['meeting_result','updated_at','revision']) then
          raise exception 'Nur das Besprechungsergebnis darf geändert werden';
        end if;
      end if;
    end if;
    if new.tenant_id is null then raise exception 'Mandant muss eindeutig angegeben werden'; end if;
    if tg_op = 'UPDATE' then
      -- Der Client darf den Stand weder zurücksetzen noch überspringen; ein
      -- veralteter Stand ist ein Anwendungsfall (HTTP 409), kein Retry.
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

notify pgrst, 'reload schema';

-- Nachweis für das Ergebnisfenster des SQL-Editors:
--   notiz_update_spalten – direkt schreibbare Spalten ohne title/content
--   inhalt_gesperrt      – content/title fehlen darin (muss true sein)
--   quittungen_schreibbar – INSERT auf Quittungen für authenticated (muss false sein)
SELECT
  (SELECT count(*)::int FROM information_schema.column_privileges
    WHERE table_schema = 'public' AND table_name = 'quick_notes'
      AND grantee = 'authenticated' AND privilege_type = 'UPDATE') AS notiz_update_spalten,
  (SELECT count(*)::int FROM information_schema.column_privileges
    WHERE table_schema = 'public' AND table_name = 'quick_notes'
      AND grantee = 'authenticated' AND privilege_type = 'UPDATE'
      AND column_name IN ('title', 'content')) = 0 AS inhalt_gesperrt,
  has_table_privilege('authenticated', 'public.quick_note_write_receipts', 'INSERT') AS quittungen_schreibbar,
  has_table_privilege('authenticated', 'public.quick_note_versions', 'INSERT') AS versionen_schreibbar;
