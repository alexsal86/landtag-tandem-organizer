-- Mandantenspezifische Profil- und Fassungsprojektion für persönliche
-- Entscheidungskontexte.
--
-- Die bestehende Büro-Rosterfunktion `list_office_profiles` bleibt bewusst
-- büro-only. Für persönliche Fraktionsentscheidungen braucht die Oberfläche
-- dieselbe minimale Profilprojektion, aber mit einer Prüfung gegen die aktive
-- persönliche Mitgliedschaft im gewählten Mandanten. Beide Funktionen sind
-- lesend, security definer und liefern nur die öffentlichen Anzeigefelder.
--
-- Die Fassungsprojektion liest die verbindliche Entwurfsfassung gebündelt für
-- eine Seite. Sie ersetzt keine Verfahrensengine; sie macht nur die bereits
-- serverseitig gespeicherte Fassung für die bestehende Karten- und
-- Detailoberfläche sichtbar.

create or replace function public.list_decision_profiles(
  p_tenant_id uuid,
  p_user_ids uuid[] default null
)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  badge_color text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_tenant_type text;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  select t.tenant_type into v_tenant_type
  from public.tenants t
  where t.id = p_tenant_id and t.is_active;

  if v_tenant_type is null or not private.decision_member(p_tenant_id, auth.uid()) then
    raise exception 'Keine aktive Entscheidungsmitgliedschaft im gewählten Mandanten.' using errcode = '42501';
  end if;

  if v_tenant_type = 'buero' and not private.matches_office_request(p_tenant_id) then
    raise exception 'Keine aktive Büromitgliedschaft im Anfragekontext.' using errcode = '42501';
  end if;

  if v_tenant_type = 'fraktion'
     and not private.fraktion_decision_allowed(p_tenant_id, auth.uid(), 'fraktion.decisions.read') then
    raise exception 'Fraktionsverfahren ist nicht freigegeben.' using errcode = '42501';
  end if;

  return query
    select m.user_id, p.display_name, p.avatar_url, p.badge_color
    from public.user_tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    left join public.profiles p on p.user_id = m.user_id
    where m.tenant_id = p_tenant_id
      and m.is_active
      and t.is_active
      and public.tenant_role_matches_type(m.role, t.tenant_type)
      and (p_user_ids is null or m.user_id = any(p_user_ids));
end
$$;

alter function public.list_decision_profiles(uuid, uuid[]) owner to postgres;
revoke all on function public.list_decision_profiles(uuid, uuid[]) from public, anon;
grant execute on function public.list_decision_profiles(uuid, uuid[]) to authenticated;

comment on function public.list_decision_profiles(uuid, uuid[]) is
  'Mandantenspezifische Profilprojektion für Büro- und persönliche Fraktionsentscheidungen.';

create or replace function public.get_fraktion_decision_versions(
  p_tenant_id uuid,
  p_decision_ids uuid[]
)
returns table (
  decision_id uuid,
  procedure_kind text,
  draft_version jsonb,
  content_hash text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null or p_tenant_id is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  if not private.fraktion_decision_allowed(p_tenant_id, auth.uid(), 'fraktion.decisions.read') then
    raise exception 'Fraktionsverfahren ist nicht freigeschaltet.' using errcode = '42501';
  end if;

  return query
    select v.decision_id, v.procedure_kind, v.draft_version, v.content_hash
    from private.fraktion_decision_versions v
    where v.tenant_id = p_tenant_id
      and (p_decision_ids is null or v.decision_id = any(p_decision_ids))
      and public.can_access_decision(v.decision_id, auth.uid());
end
$$;

alter function public.get_fraktion_decision_versions(uuid, uuid[]) owner to postgres;
revoke all on function public.get_fraktion_decision_versions(uuid, uuid[]) from public, anon;
grant execute on function public.get_fraktion_decision_versions(uuid, uuid[]) to authenticated;

comment on function public.get_fraktion_decision_versions(uuid, uuid[]) is
  'Gebündelte, zugriffsgeprüfte Projektion der verbindlichen Fraktions-Entwurfsfassungen.';
