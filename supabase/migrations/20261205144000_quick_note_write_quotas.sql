-- Auftrag 31 / QN-16: serverseitige Quoten für Schreibvorgänge, Versionen und
-- Schreibquittungen.
--
-- Bisher begrenzten nur die Aufbewahrungsläufe den Bestand (Stufe 1): eine
-- einzelne Notiz konnte in 90 Tagen beliebig viele Versionen und Quittungen
-- ansammeln, und ein Client konnte Schreibvorgänge unbegrenzt schnell senden.
--
-- Diese Migration ergänzt drei Quoten, ohne eine Policy, eine Signatur oder die
-- Mandantengrenze zu ändern. Durchgesetzt werden sie an der Schreibquittung,
-- weil jeder Schreibpfad (Text, Metadaten, Anlegen) genau eine Quittung in
-- derselben Transaktion schreibt:
--
--  1. Schreibvorgänge: ein festes 10-Minuten-Fenster je Konto und
--     Arbeitsbereich (Standard 1.800). Eine Wiederholung mit vorhandener
--     Quittung fügt keine neue ein und zählt deshalb nicht; ein Konflikt
--     (PT409) wird vor der Quittung geprüft und zählt ebenfalls nicht. Bei
--     Erschöpfung antwortet der Server mit PT429/QUOTA_EXCEEDED samt
--     Wartezeit; die Änderung wird mit der Transaktion zurückgerollt, und der
--     Client lässt den Vorgang wartend und überträgt ihn beim nächsten Abgleich
--     erneut, statt ihn als Fehler zu speichern.
--  2. Versionen: höchstens 300 je Notiz (Standard). Ältere Versionen weichen
--     nach dem Einfügen in derselben Transaktion; die Aufbewahrung aus Stufe 1
--     (20/90 Tage) bleibt unverändert.
--  3. Schreibquittungen: höchstens 1.000 je Notiz (Standard). Nur bestätigte,
--     ältere Quittungen weichen; offene Transportwiederholungen liegen immer in
--     den neuesten 1.000, deshalb bleibt die Idempotenz erhalten. Wird eine sehr
--     alte Quittung verdrängt und derselbe Vorgang später erneut gesendet,
--     entsteht kein stiller Doppelschreibvorgang: Ein Textvergleich scheitert am
--     fortgeschrittenen Stand (Konflikt), ein Create am eindeutigen Schlüssel.
--
-- Die Einstellungen liegen in `private.quick_note_quota_settings` (eine Zeile)
-- und lassen sich ohne Migration anpassen. Alle Funktionen sind SECURITY
-- DEFINER, weil sie private Tabellen berühren; der Client hat darauf keine
-- Rechte. Die Migration ist wiederholbar (if not exists, drop trigger if
-- exists / create trigger, create or replace function).

create schema if not exists private;

-- 1. Einstellungen: eine Zeile, damit Tests und Betrieb dieselbe Funktion mit
--    kleineren Grenzen prüfen können.
create table if not exists private.quick_note_quota_settings (
  singleton boolean primary key default true,
  constraint quick_note_quota_settings_singleton check (singleton),
  window_minutes integer not null default 10
    constraint quick_note_quota_settings_window check (window_minutes between 1 and 60),
  writes_per_window integer not null default 1800
    constraint quick_note_quota_settings_writes check (writes_per_window between 1 and 100000),
  versions_per_note integer not null default 300
    constraint quick_note_quota_settings_versions check (versions_per_note between 1 and 100000),
  receipts_per_note integer not null default 1000
    constraint quick_note_quota_settings_receipts check (receipts_per_note between 1 and 100000)
);

insert into private.quick_note_quota_settings (singleton) values (true)
on conflict (singleton) do nothing;

-- 2. Zähler: genau eine Zeile je Konto und Arbeitsbereich; ein neues Fenster
--    setzt den Zähler zurück, statt Zeilen je Fenster anzusammeln.
create table if not exists private.quick_note_write_quotas (
  user_id uuid not null,
  tenant_id uuid not null,
  window_start timestamptz not null,
  writes integer not null default 1,
  primary key (user_id, tenant_id)
);

revoke all on table private.quick_note_quota_settings from public, anon, authenticated;
revoke all on table private.quick_note_write_quotas from public, anon, authenticated;

-- 3. Indizes für die beiden Bestandsgrenzen je Notiz.
create index if not exists quick_note_versions_quota_idx
  on public.quick_note_versions (note_id, created_at desc, id desc);
create index if not exists quick_note_write_receipts_quota_idx
  on public.quick_note_write_receipts (note_id, user_id, tenant_id, created_at desc, operation_id desc);

-- 4. Verbraucht einen Schreibvorgang. Ein abgewiesener Versuch rollt mit seiner
--    Transaktion zurück; die Wartezeit steht im Meldungstext und in `detail`.
create or replace function private.quick_note_consume_write_quota(
  p_tenant_id uuid, p_user_id uuid
) returns void language plpgsql security definer set search_path = public as $$
declare
  settings private.quick_note_quota_settings%rowtype;
  bucket timestamptz;
  used integer;
  retry_after integer;
begin
  select * into settings from private.quick_note_quota_settings where singleton;
  bucket := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / (settings.window_minutes * 60))
    * settings.window_minutes * 60
  );
  insert into private.quick_note_write_quotas as q (user_id, tenant_id, window_start, writes)
    values (p_user_id, p_tenant_id, bucket, 1)
  on conflict (user_id, tenant_id) do update set
    writes = case when q.window_start = excluded.window_start then q.writes + 1 else 1 end,
    window_start = excluded.window_start
  returning writes into used;
  if used > settings.writes_per_window then
    retry_after := greatest(1, ceil(extract(epoch from
      (bucket + make_interval(mins => settings.window_minutes)) - clock_timestamp()
    ))::integer);
    raise exception 'QUOTA_EXCEEDED: Schreiblimit erreicht – erneut in % s', retry_after
      using errcode = 'PT429',
        detail = json_build_object(
          'scope', 'writes', 'retry_after', retry_after,
          'limit', settings.writes_per_window, 'window_minutes', settings.window_minutes
        )::text;
  end if;
end $$;

-- 5. Hält Versionen und Quittungen je Notiz begrenzt. Läuft in derselben
--    Transaktion wie die Änderung; Quittungen der neuesten 1.000 Vorgänge bleiben
--    erhalten, damit Transportwiederholungen weiterhin idempotent sind.
create or replace function private.quick_note_trim_versions(p_note_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare keep integer;
begin
  select versions_per_note into keep from private.quick_note_quota_settings where singleton;
  delete from public.quick_note_versions v using (
    select id from public.quick_note_versions
    where note_id = p_note_id
    order by created_at desc, id desc
    limit 5000 offset keep
  ) doomed where v.id = doomed.id;
end $$;

create or replace function private.quick_note_trim_receipts(
  p_note_id uuid, p_user_id uuid, p_tenant_id uuid
) returns void language plpgsql security definer set search_path = public as $$
declare keep integer;
begin
  select receipts_per_note into keep from private.quick_note_quota_settings where singleton;
  delete from public.quick_note_write_receipts r using (
    select operation_id from public.quick_note_write_receipts
    where note_id = p_note_id and user_id = p_user_id and tenant_id = p_tenant_id
    order by created_at desc, operation_id desc
    limit 5000 offset keep
  ) doomed where r.operation_id = doomed.operation_id;
end $$;

revoke all on function private.quick_note_consume_write_quota(uuid, uuid) from public, anon, authenticated;
revoke all on function private.quick_note_trim_versions(uuid) from public, anon, authenticated;
revoke all on function private.quick_note_trim_receipts(uuid, uuid, uuid) from public, anon, authenticated;

-- 6. Trigger: Nach der Quittung zählt der Schreibvorgang, danach weichen
--    ältere Quittungen. Eine Wiederholung findet ihre Quittung vor dem
--    Einfügen und löst deshalb weder Quote noch Grenze aus. Ein Quotenfehler
--    im AFTER-Trigger rollt die ganze Transaktion samt Notiz und Quittung zurück.
create or replace function private.quick_note_receipt_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform private.quick_note_consume_write_quota(new.tenant_id, new.user_id);
  perform private.quick_note_trim_receipts(new.note_id, new.user_id, new.tenant_id);
  return new;
end $$;

create or replace function private.quick_note_version_trim()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform private.quick_note_trim_versions(new.note_id);
  return new;
end $$;

revoke all on function private.quick_note_receipt_guard() from public, anon, authenticated;
revoke all on function private.quick_note_version_trim() from public, anon, authenticated;

drop trigger if exists quick_note_receipt_guard on public.quick_note_write_receipts;
create trigger quick_note_receipt_guard after insert on public.quick_note_write_receipts
  for each row execute function private.quick_note_receipt_guard();

drop trigger if exists quick_note_version_trim on public.quick_note_versions;
create trigger quick_note_version_trim after insert on public.quick_note_versions
  for each row execute function private.quick_note_version_trim();

notify pgrst, 'reload schema';
