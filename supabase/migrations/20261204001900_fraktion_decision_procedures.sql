-- Prepared in isolation. Activation requires a separate reviewed migration.
-- No platform/API role can change this gate. Missing row means Default Deny.
create table private.fraktion_decision_release (
  tenant_id uuid primary key references public.tenants(id),
  approved_at timestamptz not null,
  evidence text not null check (length(btrim(evidence)) > 0)
);
alter table private.fraktion_decision_release enable row level security;
revoke all on private.fraktion_decision_release from public, anon, authenticated, service_role;

-- A procedure signs exactly the version stored with its existing decision.
-- Multiple participants sign the same snapshot through the existing responses.
create table private.fraktion_decision_versions (
  decision_id uuid primary key references public.task_decisions(id) deferrable initially deferred,
  tenant_id uuid not null references public.tenants(id),
  procedure_kind text not null check (procedure_kind in ('beschluss','mitzeichnung','fachliche_freigabe')),
  request_data jsonb not null,
  participant_ids uuid[] not null,
  draft_version jsonb not null check (jsonb_typeof(draft_version) = 'object'),
  content_hash text not null,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
alter table private.fraktion_decision_versions enable row level security;
revoke all on private.fraktion_decision_versions from public, anon, authenticated, service_role;

create function private.fraktion_decision_allowed(p_tenant uuid, p_user uuid, p_action text)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select p_user is not null and auth.uid() is not null
    and exists (select 1 from private.fraktion_decision_release r where r.tenant_id = p_tenant)
    and exists (select 1 from public.tenants t
      where t.id = p_tenant and t.is_active and t.tenant_type = 'fraktion')
    and public.active_tenant_role_internal(auth.uid(), p_tenant) is not null
    and public.active_tenant_role_internal(p_user, p_tenant) is not null
    and (nullif(current_setting('request.method', true), '') is null or
      lower(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-tenant-id') = p_tenant::text)
    and coalesce((public.permission_action_decision(p_user, p_tenant, p_action, null)->>'allowed')::boolean, false)
$$;
revoke all on function private.fraktion_decision_allowed(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function private.fraktion_decision_allowed(uuid, uuid, text) to authenticated, service_role;

-- Office membership keeps its original meaning everywhere else.
create function private.decision_member(p_tenant uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.is_tenant_member(p_tenant, p_user)
    or private.fraktion_decision_allowed(p_tenant, p_user, 'fraktion.decisions.read')
$$;
create function private.decision_manager(p_tenant uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.is_tenant_config_admin(p_tenant)
    or private.fraktion_decision_allowed(p_tenant, auth.uid(), 'fraktion.decisions.manage')
$$;
revoke all on function private.decision_member(uuid, uuid), private.decision_manager(uuid) from public, anon, authenticated, service_role;
grant execute on function private.decision_member(uuid, uuid), private.decision_manager(uuid) to authenticated, service_role;

create or replace function public.fraktion_action_roles(_action text)
returns public.app_role[] language sql immutable set search_path = pg_catalog as $$
  select case
    when _action in ('fraktion.workspace.read','fraktion.decisions.read','fraktion.decisions.vote') then
      array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsverwaltung','fraktionsmitglied']::public.app_role[]
    when _action = 'fraktion.members.read' then array['fraktionsgeschaeftsfuehrer','fraktionsverwaltung']::public.app_role[]
    when _action in ('fraktion.members.manage','fraktion.decisions.finalize') then array['fraktionsgeschaeftsfuehrer']::public.app_role[]
    when _action in ('fraktion.law-note.write','fraktion.decisions.approve') then array['parlamentarischer_berater']::public.app_role[]
    when _action = 'fraktion.decisions.manage' then array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater']::public.app_role[]
    when _action = 'fraktion.decisions.cosign' then array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsmitglied']::public.app_role[]
    else '{}'::public.app_role[]
  end
$$;
-- No new default grants. An action rule and the release gate are both required.

-- Reuse the installed implementations, including fixes from later migrations.
-- Only these decision routines may interpret an explicit faction membership.
do $$
declare
  routine record;
  definition text;
begin
  for routine in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any(array[
      'can_access_decision','user_can_access_task_decision','decision_tenant_guard',
      'decision_editable_for_actor','create_work_decision','decision_response_record',
      'add_decision_participants','edit_decision','decide_decision',
      'start_decision_implementation','get_decision_page','get_my_work_decisions',
      'respond_to_decision','withdraw_decision_response','set_decision_status',
      'reply_to_decision_response','set_decision_creator_response'
    ])
  loop
    definition := pg_get_functiondef(routine.oid);
    definition := replace(definition, 'public.is_tenant_member(', 'private.decision_member(');
    definition := replace(definition, 'public.is_tenant_config_admin(', 'private.decision_manager(');
    execute definition;
  end loop;
end
$$;

-- Expand the restrictive parent boundary for this procedure only.
alter policy legacy_office_tenant_only on public.task_decisions
  using (private.legacy_office_tenant(tenant_id)
    or private.fraktion_decision_allowed(tenant_id, auth.uid(), 'fraktion.decisions.read'))
  with check (private.legacy_office_tenant(tenant_id)
    or private.fraktion_decision_allowed(tenant_id, auth.uid(), 'fraktion.decisions.read'));
create policy fraktion_decision_read on public.task_decisions for select to authenticated
  using (private.fraktion_decision_allowed(tenant_id, auth.uid(), 'fraktion.decisions.read')
    and public.can_access_decision(id, auth.uid()));
create policy fraktion_decision_create on public.task_decisions for insert to authenticated
  with check (created_by = auth.uid()
    and private.fraktion_decision_allowed(tenant_id, auth.uid(), 'fraktion.decisions.manage'));
create policy fraktion_decision_update on public.task_decisions for update to authenticated
  using (public.can_access_decision(id, auth.uid())
    and private.fraktion_decision_allowed(tenant_id, auth.uid(), 'fraktion.decisions.manage'))
  with check (private.fraktion_decision_allowed(tenant_id, auth.uid(), 'fraktion.decisions.manage'));

create or replace function private.decision_child_office_matches(p_decision_id uuid, p_participant_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select exists (select 1 from public.task_decisions d where d.id = p_decision_id
    and (p_participant_id is null or exists (select 1 from public.task_decision_participants p
      where p.id = p_participant_id and p.decision_id = d.id))
    and private.decision_member(d.tenant_id, auth.uid())
    and private.matches_office_request(d.tenant_id))
$$;

-- Keep participant policies, but use decision membership in their existing checks.
do $$
declare
  policy record;
  definition text;
begin
  for policy in select pol.polname, pol.polrelid::regclass as relation,
    pg_get_expr(pol.polqual, pol.polrelid) as qualification,
    pg_get_expr(pol.polwithcheck, pol.polrelid) as validation
    from pg_policy pol where pol.polrelid in (
      'public.task_decision_participants'::regclass, 'public.task_decision_responses'::regclass)
  loop
    definition := format('alter policy %I on %s', policy.polname, policy.relation);
    if policy.qualification is not null then
      definition := definition || ' using (' || replace(policy.qualification, 'is_tenant_member(', 'private.decision_member(') || ')';
    end if;
    if policy.validation is not null then
      definition := definition || ' with check (' || replace(policy.validation, 'is_tenant_member(', 'private.decision_member(') || ')';
    end if;
    -- pg_get_expr normally qualifies public functions when absent from search_path.
    definition := replace(definition, 'public.private.', 'private.');
    execute definition;
  end loop;
end
$$;

create function private.guard_fraktion_decision()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  version private.fraktion_decision_versions;
  faction boolean;
begin
  select t.tenant_type = 'fraktion' into faction from public.tenants t where t.id = new.tenant_id;
  if tg_op = 'UPDATE' and new.tenant_id is distinct from old.tenant_id then
    raise exception 'Mandantenwechsel einer Entscheidung ist unzulässig' using errcode = '42501';
  end if;
  if not coalesce(faction, false) then return new; end if;
  select * into version from private.fraktion_decision_versions where decision_id = new.id;
  if version.decision_id is null or version.tenant_id <> new.tenant_id
     or not private.fraktion_decision_allowed(new.tenant_id, auth.uid(), 'fraktion.decisions.read') then
    raise exception 'Fraktionsverfahren ist nicht freigeschaltet' using errcode = '42501';
  end if;
  if new.task_id is not null or new.case_item_id is not null or new.case_file_id is not null then
    raise exception 'Büroobjekte dürfen nicht mit einem Fraktionsverfahren verknüpft werden' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    if new.created_by <> auth.uid() or not private.fraktion_decision_allowed(new.tenant_id, auth.uid(), 'fraktion.decisions.manage') then
      raise exception 'Keine Anlageberechtigung' using errcode = '42501';
    end if;
  elsif (new.title, new.description, new.response_options, new.decision_rule, new.response_deadline,
         new.created_by, new.visible_to_all, new.id) is distinct from
        (old.title, old.description, old.response_options, old.decision_rule, old.response_deadline,
         old.created_by, old.visible_to_all, old.id) then
    raise exception 'Die verbindliche Entwurfsfassung ist unveränderlich. Neues Verfahren anlegen.' using errcode = '40001';
  end if;
  if tg_op = 'UPDATE' and new.decided_at is distinct from old.decided_at
     and not private.fraktion_decision_allowed(new.tenant_id, auth.uid(), 'fraktion.decisions.finalize') then
    raise exception 'Keine Beschlussfreigabe' using errcode = '42501';
  end if;
  return new;
end
$$;
revoke all on function private.guard_fraktion_decision() from public, anon, authenticated, service_role;
create trigger guard_fraktion_decision before insert or update on public.task_decisions
  for each row execute function private.guard_fraktion_decision();

create function private.guard_fraktion_participation()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  tenant uuid;
begin
  select d.tenant_id into tenant from public.task_decisions d join public.tenants t on t.id=d.tenant_id
    where d.id=new.decision_id and t.tenant_type='fraktion';
  if tg_op = 'UPDATE' and (new.id,new.decision_id,new.user_id) is distinct from (old.id,old.decision_id,old.user_id)
     and (tenant is not null or exists(select 1 from private.fraktion_decision_versions where decision_id=old.decision_id)) then
    raise exception 'Fraktionsteilnahmen sind nicht übertragbar' using errcode='42501';
  end if;
  if tenant is null then return new; end if;
  if not private.fraktion_decision_allowed(tenant,auth.uid(),'fraktion.decisions.manage') then
    raise exception 'Keine Berechtigung zur Teilnehmerverwaltung' using errcode='42501';
  end if;
  if not private.decision_member(tenant, new.user_id)
     or not private.fraktion_decision_allowed(tenant,new.user_id,
       (select case procedure_kind
         when 'mitzeichnung' then 'fraktion.decisions.cosign'
         when 'fachliche_freigabe' then 'fraktion.decisions.approve'
         else 'fraktion.decisions.vote' end
        from private.fraktion_decision_versions where decision_id=new.decision_id)) then
    raise exception 'Aktive persönliche Fraktionsmitgliedschaft erforderlich' using errcode='42501';
  end if;
  return new;
end
$$;
revoke all on function private.guard_fraktion_participation() from public, anon, authenticated, service_role;
create trigger guard_fraktion_participation before insert or update on public.task_decision_participants
  for each row execute function private.guard_fraktion_participation();

create function private.guard_fraktion_vote()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  version private.fraktion_decision_versions;
  voter uuid;
  action text;
  response public.task_decision_responses;
begin
  if tg_op = 'DELETE' then response := old; else response := new; end if;
  select * into version from private.fraktion_decision_versions where decision_id=response.decision_id;
  if tg_op = 'UPDATE' and (new.id,new.decision_id,new.participant_id) is distinct from (old.id,old.decision_id,old.participant_id)
     and (version.decision_id is not null or exists(select 1 from private.fraktion_decision_versions where decision_id=old.decision_id)) then
    raise exception 'Fraktionsstimmen sind nicht übertragbar' using errcode='42501';
  end if;
  if version.decision_id is null then return response; end if;
  if tg_op = 'UPDATE' and
     (new.response_type,new.comment,new.parent_response_id) is not distinct from
     (old.response_type,old.comment,old.parent_response_id)
     and new.creator_response is distinct from old.creator_response then
    if auth.role() is distinct from 'authenticated'
       or not private.decision_member(version.tenant_id,auth.uid())
       or not exists(select 1 from public.task_decisions d where d.id=response.decision_id and d.created_by=auth.uid()) then
      raise exception 'Keine aktive Fraktionsmitgliedschaft' using errcode='42501';
    end if;
    return new;
  end if;
  select user_id into voter from public.task_decision_participants
    where id=response.participant_id and decision_id=response.decision_id;
  action := case version.procedure_kind
    when 'mitzeichnung' then 'fraktion.decisions.cosign'
    when 'fachliche_freigabe' then 'fraktion.decisions.approve'
    else 'fraktion.decisions.vote' end;
  if auth.role() is distinct from 'authenticated' or voter is distinct from auth.uid()
     or not private.fraktion_decision_allowed(version.tenant_id, voter, action) then
    raise exception 'Persönliche authentifizierte Teilnahme mit explizitem Fraktionsrecht erforderlich' using errcode='42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;
revoke all on function private.guard_fraktion_vote() from public, anon, authenticated, service_role;
create trigger guard_fraktion_vote before insert or update or delete on public.task_decision_responses
  for each row execute function private.guard_fraktion_vote();

create function private.keep_fraktion_version()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  raise exception 'Verbindliche Entwurfsfassungen werden aufbewahrt' using errcode='42501';
end
$$;
revoke all on function private.keep_fraktion_version() from public, anon, authenticated, service_role;
create trigger keep_fraktion_version before update or delete on private.fraktion_decision_versions
  for each row execute function private.keep_fraktion_version();

create function public.create_fraktion_decision(
  p_id uuid, p_tenant_id uuid, p_kind text, p_draft jsonb, p_data jsonb, p_participants uuid[]
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  saved private.fraktion_decision_versions;
  payload jsonb;
  participants uuid[];
begin
  if auth.role() is distinct from 'authenticated'
     or not private.fraktion_decision_allowed(p_tenant_id, auth.uid(), 'fraktion.decisions.manage') then
    raise exception 'Fraktionsverfahren ist gesperrt' using errcode='42501';
  end if;
  if p_id is null or p_kind is null or p_kind not in ('beschluss','mitzeichnung','fachliche_freigabe')
     or jsonb_typeof(p_draft) is distinct from 'object'
     or nullif(btrim(p_draft->>'body'),'') is null
     or nullif(btrim(p_draft->>'version'),'') is null
     or octet_length(p_draft::text) > 262144
     or jsonb_typeof(p_data) is distinct from 'object'
     or nullif(btrim(p_data->>'title'),'') is null
     or coalesce(cardinality(p_participants),0) = 0
     or array_position(p_participants, null) is not null
     or auth.uid() = any(p_participants) then
    raise exception 'Verfahrensart, Entwurfsfassung, Titel und persönliche Teilnehmende erforderlich' using errcode='22023';
  end if;
  payload := (p_data - array['task_id','case_item_id','case_file_id','created_by']) || jsonb_build_object('tenant_id',p_tenant_id);
  if p_data ? 'tenant_id' and (p_data->>'tenant_id')::uuid is distinct from p_tenant_id then
    raise exception 'Widersprüchlicher Mandant' using errcode='42501';
  end if;
  select array_agg(id order by id) into participants from (select distinct unnest(p_participants) as id) members;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  select * into saved from private.fraktion_decision_versions where decision_id=p_id;
  if found then
    if saved.created_by <> auth.uid() or saved.tenant_id <> p_tenant_id
       or saved.procedure_kind <> p_kind or saved.draft_version <> p_draft
       or saved.request_data <> payload or saved.participant_ids <> participants then
      raise exception 'Abweichender Wiederholungsauftrag' using errcode='40001';
    end if;
    return (select to_jsonb(d) from public.task_decisions d where d.id=p_id and d.tenant_id=p_tenant_id);
  end if;
  if exists(select 1 from public.task_decisions where id=p_id) then
    raise exception 'Entscheidungs-ID wird bereits verwendet' using errcode='23505';
  end if;
  insert into private.fraktion_decision_versions(decision_id,tenant_id,procedure_kind,request_data,participant_ids,draft_version,content_hash,created_by)
    values(p_id,p_tenant_id,p_kind,payload,participants,p_draft,encode(sha256(convert_to(p_draft::text,'UTF8')),'hex'),auth.uid());
  return public.create_work_decision(p_id=>p_id,p_data=>payload,p_participants=>p_participants,p_tenant_id=>p_tenant_id,p_note_id=>null);
end
$$;
revoke all on function public.create_fraktion_decision(uuid,uuid,text,jsonb,jsonb,uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.create_fraktion_decision(uuid,uuid,text,jsonb,jsonb,uuid[]) to authenticated;

create function public.get_fraktion_decision_version(p_decision_id uuid, p_tenant_id uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform public.decision_tenant_guard(p_decision_id,p_tenant_id);
  if not public.can_access_decision(p_decision_id,auth.uid()) then
    raise exception 'Kein Zugriff' using errcode='42501';
  end if;
  return (select jsonb_build_object('kind',procedure_kind,'draft',draft_version,'hash',content_hash)
    from private.fraktion_decision_versions where decision_id=p_decision_id and tenant_id=p_tenant_id);
end
$$;
revoke all on function public.get_fraktion_decision_version(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_fraktion_decision_version(uuid,uuid) to authenticated;

-- No token/Matrix job is allowed to supply a personal vote on a faction procedure.
-- The response trigger enforces this even if a trusted legacy caller reaches it.
create function public.fraktion_decision_capabilities(p_tenant_id uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if auth.uid() is null or public.active_tenant_role_internal(auth.uid(),p_tenant_id) is null then
    raise exception 'Aktive Mitgliedschaft erforderlich' using errcode='42501';
  end if;
  return jsonb_build_object(
    'read', private.fraktion_decision_allowed(p_tenant_id,auth.uid(),'fraktion.decisions.read'),
    'manage', private.fraktion_decision_allowed(p_tenant_id,auth.uid(),'fraktion.decisions.manage'),
    'vote', private.fraktion_decision_allowed(p_tenant_id,auth.uid(),'fraktion.decisions.vote'),
    'cosign', private.fraktion_decision_allowed(p_tenant_id,auth.uid(),'fraktion.decisions.cosign'),
    'approve', private.fraktion_decision_allowed(p_tenant_id,auth.uid(),'fraktion.decisions.approve'),
    'finalize', private.fraktion_decision_allowed(p_tenant_id,auth.uid(),'fraktion.decisions.finalize')
  );
end
$$;
revoke all on function public.fraktion_decision_capabilities(uuid) from public,anon,authenticated,service_role;
grant execute on function public.fraktion_decision_capabilities(uuid) to authenticated;

create function private.guard_fraktion_participant_delete()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  tenant uuid;
begin
  select tenant_id into tenant from private.fraktion_decision_versions where decision_id=old.decision_id;
  if tenant is not null and
     not private.fraktion_decision_allowed(tenant,auth.uid(),'fraktion.decisions.manage') then
    raise exception 'Keine Berechtigung zur Teilnehmerverwaltung' using errcode='42501';
  end if;
  return old;
end
$$;
revoke all on function private.guard_fraktion_participant_delete() from public,anon,authenticated,service_role;
create trigger guard_fraktion_participant_delete before delete on public.task_decision_participants
  for each row execute function private.guard_fraktion_participant_delete();
