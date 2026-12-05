-- Stimmrecht der abgeleiteten Abgeordneten in Fraktionsverfahren.
--
-- 20261204010200 nimmt Abgeordnete der zugeordneten Büros als Fraktionsmitglieder
-- mit der Rolle `abgeordneter` auf und erlaubt ihnen Lesen und persönliche Stimme.
-- Die gespeicherten Zeilen in `action_permissions` stammen jedoch aus der Zeit
-- davor: `private.seed_fraktion_workspace_actions` und die früheren Migrationen
-- haben `fraktion.decisions.read` und `fraktion.decisions.vote` mit der damaligen
-- Obergrenze (ohne `abgeordneter`) angelegt. Neue Fraktionsmandanten erhalten
-- die richtige Zeile, bestehende behalten die alte; damit bleibt der abgeleitete
-- Abgeordnete als Teilnehmer ohne Lesen und ohne persönliche Stimme.
--
-- Diese Migration gleicht ausschließlich die beiden Entscheidungsaktionen
-- bestehender Fraktionsmandanten an die verbindliche Obergrenze aus
-- `public.fraktion_action_roles` an. Die Freischaltsperre bleibt unverändert,
-- andere Aktionen und alle Büromandanten bleiben unberührt. Wiederholte Läufe
-- schreiben nur Zeilen, deren Rollenmenge abweicht.

insert into public.action_permissions (tenant_id, action_key, allowed_roles)
select t.id, a.action_key, public.fraktion_action_roles(a.action_key)
from public.tenants t
cross join (values
  ('fraktion.decisions.read'),
  ('fraktion.decisions.vote')
) as a(action_key)
where t.tenant_type = 'fraktion'
  and public.tenant_role_matches_type('abgeordneter', 'fraktion')
on conflict (tenant_id, action_key) do update
  set allowed_roles = excluded.allowed_roles
  where public.action_permissions.allowed_roles is distinct from excluded.allowed_roles;

comment on function public.fraktion_action_roles(text) is
  'Verbindliche Rollenobergrenze je Fraktionsaktion; fraktion.decisions.read und .vote schließen die aus der Büro-Zuordnung abgeleitete Rolle abgeordneter ein.';
