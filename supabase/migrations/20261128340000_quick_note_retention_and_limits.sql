-- Stufe 1 aus docs/quick-notes/scaling.md: aufräumen und begrenzen.
--
-- Bisher wuchs der Bestand unbegrenzt: Schreibquittungen blieben für immer
-- (jede mit einer vollständigen Notizkopie), der Papierkorb setzte
-- permanent_delete_at, aber niemand löschte danach, Versionen hatten keine
-- Aufbewahrungsregel, und title/content hatten keine Längengrenze.
--
-- Diese Migration ändert kein sichtbares Verhalten:
--  1. Quittungen älter als 30 Tage werden gelöscht (Wiederholungssicherheit
--     braucht Sekunden bis Minuten, keine Historie). Index auf created_at.
--  2. Notizen im Papierkorb, deren permanent_delete_at erreicht ist, werden
--     endgültig entfernt. Versionen und Quittungen hängen per ON DELETE CASCADE
--     an der Notiz; verknüpfte Aufgaben/Entscheidungen bleiben bestehen
--     (die Einzel-RPC entkoppelt sie nur auf ausdrücklichen Wunsch).
--  3. Versionen: behalten werden die letzten 20 je Notiz UND alles der letzten
--     90 Tage; die neueste Version bleibt immer. Beides zusammen heißt: gelöscht
--     wird nur, was älter als 90 Tage ist UND Rang > 20 hat.
--  4. Längengrenzen: content höchstens 100.000 Zeichen, title höchstens 300.
--     Bewusst ohne stille Kürzung, als CHECK mit NOT VALID: neue und geänderte
--     Zeilen werden sofort geprüft, der Altbestand erst nach Sichtung der
--     Ausreißer aus Stufe 0 über VALIDATE CONSTRAINT.
--
-- Alle Läufe sind auf Stapel begrenzt (Standard 5.000 Zeilen), damit die
-- Transaktion kurz bleibt, und laufen täglich über pg_cron. Die Funktionen sind
-- SECURITY DEFINER, weil sie Tabellen ohne Client-Schreibrechte berühren; die
-- Ausführung ist nur service_role erlaubt.

-- 1. Quittungen: Index für den täglichen Lauf.
create index if not exists quick_note_write_receipts_created_idx
  on public.quick_note_write_receipts (created_at);
create index if not exists quick_notes_trash_due_idx
  on public.quick_notes (permanent_delete_at) where deleted_at is not null;

create or replace function public.cleanup_quick_note_receipts(
  p_days integer default 30, p_limit integer default 5000
) returns integer language plpgsql security definer set search_path = public as $$
declare removed integer;
begin
  if p_days is null or p_days < 7 then
    raise exception 'Frist muss mindestens 7 Tage betragen.' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 50000 then
    raise exception 'Stapelgröße muss zwischen 1 und 50000 liegen.' using errcode = '22023';
  end if;
  with doomed as (
    select operation_id from public.quick_note_write_receipts
    where created_at < now() - make_interval(days => p_days)
    order by created_at limit p_limit
  )
  delete from public.quick_note_write_receipts r using doomed d
  where r.operation_id = d.operation_id;
  get diagnostics removed = row_count;
  return removed;
end $$;

-- 2. Papierkorb: endgültig leeren, was seine Frist erreicht hat.
create or replace function public.purge_quick_note_trash(p_limit integer default 5000)
returns integer language plpgsql security definer set search_path = public as $$
declare removed integer;
begin
  if p_limit is null or p_limit < 1 or p_limit > 50000 then
    raise exception 'Stapelgröße muss zwischen 1 und 50000 liegen.' using errcode = '22023';
  end if;
  with doomed as (
    select id from public.quick_notes
    where deleted_at is not null and permanent_delete_at is not null and permanent_delete_at <= now()
    order by permanent_delete_at limit p_limit
  )
  delete from public.quick_notes n using doomed d where n.id = d.id;
  get diagnostics removed = row_count;
  return removed;
end $$;

-- 3. Versionen: letzte 20 je Notiz und alles der letzten 90 Tage, neueste immer.
create or replace function public.prune_quick_note_versions(
  p_keep integer default 20, p_days integer default 90, p_limit integer default 5000
) returns integer language plpgsql security definer set search_path = public as $$
declare removed integer;
begin
  if p_keep is null or p_keep < 1 then
    raise exception 'Mindestens eine Version muss behalten werden.' using errcode = '22023';
  end if;
  if p_days is null or p_days < 1 then
    raise exception 'Frist muss mindestens 1 Tag betragen.' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 50000 then
    raise exception 'Stapelgröße muss zwischen 1 und 50000 liegen.' using errcode = '22023';
  end if;
  with ranked as (
    select v.id, v.created_at,
      row_number() over (partition by v.note_id order by v.created_at desc, v.id desc) as rang
    from public.quick_note_versions v
  ), doomed as (
    select id from ranked
    where rang > p_keep and created_at < now() - make_interval(days => p_days)
    order by created_at limit p_limit
  )
  delete from public.quick_note_versions v using doomed d where v.id = d.id;
  get diagnostics removed = row_count;
  return removed;
end $$;

-- Ein Einstiegspunkt für den täglichen Lauf.
create or replace function public.run_quick_note_retention()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  return jsonb_build_object(
    'receipts', public.cleanup_quick_note_receipts(),
    'trash', public.purge_quick_note_trash(),
    'versions', public.prune_quick_note_versions()
  );
end $$;

revoke all on function public.cleanup_quick_note_receipts(integer, integer) from public, anon, authenticated;
revoke all on function public.purge_quick_note_trash(integer) from public, anon, authenticated;
revoke all on function public.prune_quick_note_versions(integer, integer, integer) from public, anon, authenticated;
revoke all on function public.run_quick_note_retention() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.cleanup_quick_note_receipts(integer, integer) to service_role;
    grant execute on function public.purge_quick_note_trash(integer) to service_role;
    grant execute on function public.prune_quick_note_versions(integer, integer, integer) to service_role;
    grant execute on function public.run_quick_note_retention() to service_role;
  end if;
end $$;

-- 4. Längengrenzen (NOT VALID: neue Zeilen sofort, Altbestand nach Sichtung).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'quick_notes_title_length' and conrelid = 'public.quick_notes'::regclass
  ) then
    alter table public.quick_notes
      add constraint quick_notes_title_length check (title is null or char_length(title) <= 300) not valid;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'quick_notes_content_length' and conrelid = 'public.quick_notes'::regclass
  ) then
    alter table public.quick_notes
      add constraint quick_notes_content_length check (char_length(content) <= 100000) not valid;
  end if;
end $$;

notify pgrst, 'reload schema';

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('quick-note-retention')
    where exists (select 1 from cron.job where jobname = 'quick-note-retention');
    perform cron.schedule(
      'quick-note-retention',
      '5 3 * * *',
      $job$select public.run_quick_note_retention();$job$
    );
  end if;
end $$;
