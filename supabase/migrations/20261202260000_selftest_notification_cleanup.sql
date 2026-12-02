-- Selbsttest räumt seine eigene, markierte Benachrichtigung auf.
--
-- Befund aus dem Selbsttest (Szenario notification-inbox, Schritt
-- "Aufräumen der Testdaten"):
--   0/1 Datensätze und 0/0 Dateien entfernt.
--   notifications/<id>: notifications: Datensatz nach DELETE noch vorhanden.
--
-- Ursache: `notifications` hat bewusst keine DELETE-Regel für Clients. Der
-- generische Aufräumweg des Selbsttests löscht aber direkt über die Tabelle;
-- ohne DELETE-Policy und ohne Löschrecht beantwortet die Datenbank das ohne
-- Fehler, aber ohne gelöschte Zeile. Die Meldung bleibt stehen und der Schritt
-- meldet einen Rest.
--
-- Diese Migration ergänzt eine eng gefasste Funktion statt eines pauschalen
-- DELETE-Rechts: Sie löscht ausschließlich die eigene Meldung, die über
-- `data.selftest` als Testdatensatz ausgewiesen ist. Normale Meldungen bleiben
-- für Clients unantastbar, und die Regel "Meldungen werden über
-- Datenbankfunktionen angelegt und gelöscht, nicht direkt vom Client" gilt
-- weiter. Die Zustellungen der Meldung hängen per ON DELETE CASCADE daran und
-- verschwinden mit.

create or replace function public.delete_selftest_notification(_notification_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Keine Anmeldung' using errcode = '42501';
  end if;

  if _notification_id is null then
    return false;
  end if;

  delete from public.notifications n
  where n.id = _notification_id
    and n.user_id = v_actor
    and jsonb_typeof(n.data) = 'object'
    and n.data ? 'selftest';

  return found;
end;
$$;

revoke all on function public.delete_selftest_notification(uuid) from public;
revoke all on function public.delete_selftest_notification(uuid) from anon;
grant execute on function public.delete_selftest_notification(uuid) to authenticated;
grant execute on function public.delete_selftest_notification(uuid) to service_role;
