-- Meldungen eines gelöschten Redaktionsbeitrags verschwinden mit ihm.
--
-- Befund aus dem Selbsttest (Szenario social-content-lifecycle, Schritt
-- "Aufräumen der Testdaten"):
--   5/7 Datensätze und 0/0 Dateien entfernt.
--   notifications/<id>: notifications: Datensatz nach DELETE noch vorhanden.
--
-- Ursache: `request_social_post_changes` legt zum Änderungswunsch eine Meldung
-- mit `data.content_item_id` an. Diese Meldung trägt kein `data.selftest`, ist
-- also über `delete_selftest_notification` bewusst nicht löschbar; zugleich
-- hängt sie an keiner Fremdschlüsselbeziehung und bleibt zurück, wenn der
-- Beitrag gelöscht wird. Für Clients gibt es weiterhin kein DELETE-Recht auf
-- `notifications`.
--
-- Diese Migration löscht die Meldungen beim Löschen des Beitrags mit – als
-- Datenbankfunktion am Beitrag, begrenzt auf denselben Mandanten und genau die
-- Kennung im Meldungsinhalt. Der Aufräumlauf des Selbsttests löscht den Beitrag
-- vor den Meldungen und findet danach keinen Rest. Normale Meldungen ohne
-- Beitragsbezug bleiben unberührt.

create or replace function public.delete_social_content_item_notifications()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if old.tenant_id is null then
    return old;
  end if;

  delete from public.notifications n
  where n.tenant_id = old.tenant_id
    and jsonb_typeof(n.data) = 'object'
    and n.data->>'content_item_id' = old.id::text;

  return old;
end;
$$;

alter function public.delete_social_content_item_notifications() owner to postgres;
revoke all on function public.delete_social_content_item_notifications() from public, anon, authenticated;

drop trigger if exists delete_social_content_item_notifications on public.social_content_items;
create trigger delete_social_content_item_notifications
  after delete on public.social_content_items
  for each row execute function public.delete_social_content_item_notifications();

comment on function public.delete_social_content_item_notifications()
  is 'Entfernt beim Löschen eines Redaktionsbeitrags die Meldungen, die auf ihn verweisen (gleicher Mandant, data.content_item_id).';
