-- Trennt politische Fraktionsbeschlüsse von administrativen Verfahren.
--
-- 20261204001900 bereitet die Verfahren vor, 20261204002301 schließt den
-- zentralen Lesepfad an und sperrt das endgültige Löschen. Beide Migrationen
-- bleiben unverändert; Lesepfad, Fassungsschutz und Löschsperre werden hier
-- nicht erneut implementiert.
--
-- Die vorhandenen Guards für Teilnehmende und Stimmen prüfen ihre Aktion
-- bereits über private.fraktion_decision_allowed. Deshalb genügt eine einzige
-- Ergänzung dort: Die Aktion `fraktion.decisions.vote` ist nur noch für
-- `fraktionsmitglied` wirksam. Geschäftsführung, parlamentarische Beratung und
-- Fraktionsverwaltung können das Verfahren vorbereiten, verwalten und begleiten,
-- aber weder als Stimmberechtigte aufgenommen werden noch abstimmen.
-- Mitzeichnung (`cosign`) und fachliche Freigabe (`approve`) bleiben eigene
-- Aktionspfade; Büroentscheidungen bleiben unberührt.
--
-- Die Freischaltsperre bleibt unverändert: private.fraktion_decision_release
-- bleibt leer, es gibt keine Standardfreigabe, und alle sechs Aktionen bleiben
-- ohne ausdrücklich konfigurierte Regel gesperrt.
--
-- Der Test scripts/test-fraktion-decisions.mjs lädt zusätzlich die vorhandenen
-- Schreibpfade 20261202010000 und 20261202040000 und antwortet über
-- respond_to_decision, nicht über vereinfachte Testfunktionen.

create or replace function private.fraktion_decision_allowed(
  p_tenant uuid, p_user uuid, p_action text
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select p_user is not null and auth.uid() is not null
    and exists (select 1 from private.fraktion_decision_release r
      where r.tenant_id = p_tenant)
    and exists (select 1 from public.tenants t
      where t.id = p_tenant and t.is_active and t.tenant_type = 'fraktion')
    and public.active_tenant_role_internal(auth.uid(), p_tenant) is not null
    and public.active_tenant_role_internal(p_user, p_tenant) is not null
    and (nullif(current_setting('request.method', true), '') is null
      or lower(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-tenant-id') = p_tenant::text)
    and coalesce((
      public.permission_action_decision(p_user, p_tenant, p_action, null) ->> 'allowed'
    )::boolean, false)
    and (p_action is distinct from 'fraktion.decisions.vote'
      or public.active_tenant_role_internal(p_user, p_tenant) = 'fraktionsmitglied')
$$;
revoke all on function private.fraktion_decision_allowed(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function private.fraktion_decision_allowed(uuid, uuid, text)
  to authenticated, service_role;

comment on function private.fraktion_decision_allowed(uuid, uuid, text) is
  'Zentrale Fraktionsaktionsprüfung; die politische Stimme (fraktion.decisions.vote) verlangt zusätzlich die Rolle fraktionsmitglied.';
