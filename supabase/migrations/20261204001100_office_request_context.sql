-- PostgREST sets request.method and request.headers itself. For older clients
-- only a unique active office can supply a missing header. Other transports
-- (including database jobs and Realtime) continue to use their existing RLS.
create function private.matches_office_request(p_tenant uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select case
    when auth.role() = 'service_role' or nullif(current_setting('request.method', true), '') is null then true
    when p_tenant is null or auth.uid() is null then false
    else coalesce(
      lower(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-tenant-id') = p_tenant::text,
      private.unambiguous_office(auth.uid()) = p_tenant,
      false
    )
  end
$$;
revoke all on function private.matches_office_request(uuid) from public, anon, authenticated;
grant execute on function private.matches_office_request(uuid) to authenticated, service_role;

-- The relation list names business surfaces with established office membership
-- policies. Global configuration and platform provisioning are independent.
do $$
declare
  relation text;
begin
  foreach relation in array array['tasks','task_decisions','case_files','case_items','contacts','letters','bulk_action_audit'] loop
    execute format('create policy office_request_context on public.%I as restrictive for all to authenticated
      using (private.matches_office_request(tenant_id))
      with check (private.matches_office_request(tenant_id))', relation);
  end loop;
end
$$;

-- The original parent SELECT policy itself consults participants. Resolve only
-- the office in a definer helper to avoid recursively evaluating parent RLS.
create function private.decision_child_office_matches(p_decision_id uuid, p_participant_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select exists (
    select 1 from public.task_decisions d
    where d.id = p_decision_id
      and (p_participant_id is null or exists (
        select 1 from public.task_decision_participants p
        where p.id = p_participant_id and p.decision_id = d.id
      ))
      and public.is_tenant_member(d.tenant_id, auth.uid())
      and private.matches_office_request(d.tenant_id)
  )
$$;
revoke all on function private.decision_child_office_matches(uuid, uuid) from public, anon, authenticated;
grant execute on function private.decision_child_office_matches(uuid, uuid) to authenticated;

create policy office_request_context on public.task_decision_participants
as restrictive for all to authenticated
using (private.decision_child_office_matches(decision_id, null))
with check (private.decision_child_office_matches(decision_id, null));

create policy office_request_context on public.task_decision_responses
as restrictive for all to authenticated
using (private.decision_child_office_matches(decision_id, participant_id))
with check (private.decision_child_office_matches(decision_id, participant_id));

create policy office_request_context on public.task_decision_attachments
as restrictive for all to authenticated
using (private.decision_child_office_matches(decision_id, null))
with check (private.decision_child_office_matches(decision_id, null));

alter policy "Users can view profiles in their tenant" on public.profiles
  using (user_id = auth.uid() or (
    private.matches_office_request(tenant_id)
    and public.is_tenant_member(tenant_id, auth.uid())
    and public.is_tenant_member(tenant_id, user_id)
  ));

-- Administrative bulk-action logs may contain record IDs and previous values.
alter policy bulk_audit_select on public.bulk_action_audit
  using (public.is_tenant_admin(auth.uid(), tenant_id)
    or (actor_id = auth.uid() and public.is_tenant_member(tenant_id, auth.uid())));

-- Keep the existing helpers available to policies, triggers and trusted RPCs.
-- A direct call to a legacy membership/role RPC may only inspect the caller.
create or replace function public.is_tenant_member(_tenant_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select (
    coalesce(auth.role(), '') <> 'authenticated'
    or coalesce(current_setting('request.path', true), '') !~ '/rpc/(is_tenant_member|has_active_tenant_role|is_tenant_admin|user_has_tenant_access|user_belongs_to_tenant)/?$'
    or (_user_id = auth.uid() and private.matches_office_request(_tenant_id))
  ) and exists (
    select 1 from public.user_tenant_memberships m join public.tenants t on t.id = m.tenant_id
    where m.user_id = _user_id and m.tenant_id = _tenant_id and m.is_active and t.is_active
      and t.tenant_type = 'buero' and public.tenant_role_matches_type(m.role, t.tenant_type)
  )
$$;

create or replace function public.user_belongs_to_tenant(_tenant_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.is_tenant_member(_tenant_id, auth.uid())
$$;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.tenant_role_matches_type(_role::text, 'buero')
    and coalesce(public.active_tenant_role_internal(_user_id, office.id) = _role::text, false)
    and (
      coalesce(auth.role(), '') <> 'authenticated'
      or coalesce(current_setting('request.path', true), '') !~ '/rpc/(has_role|is_admin)/?$'
      or (_user_id = auth.uid() and private.matches_office_request(office.id))
    )
  from (select private.unambiguous_office(_user_id)) office(id)
$$;

-- An office roster consumes the public identity fields of active members even
-- when the underlying account profile belongs to another office.
create function public.list_office_profiles(p_tenant_id uuid, p_user_ids uuid[] default null)
returns table (user_id uuid, display_name text, avatar_url text, badge_color text)
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if not public.is_tenant_member(p_tenant_id, auth.uid())
     or not private.matches_office_request(p_tenant_id) then
    raise exception 'Keine aktive Büromitgliedschaft im Anfragekontext' using errcode = '42501';
  end if;
  return query
    select m.user_id, p.display_name, p.avatar_url, p.badge_color
    from public.user_tenant_memberships m
    left join public.profiles p on p.user_id = m.user_id
    where m.tenant_id = p_tenant_id and m.is_active
      and public.tenant_role_matches_type(m.role, 'buero')
      and (p_user_ids is null or m.user_id = any(p_user_ids))
    order by p.display_name, m.user_id;
end
$$;
revoke all on function public.list_office_profiles(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.list_office_profiles(uuid, uuid[]) to authenticated;

-- Existing timestamps only have a reliable destination for a unique office.
alter table public.user_navigation_visits add column tenant_id uuid references public.tenants(id) on delete cascade;
update public.user_navigation_visits v
set tenant_id = private.unambiguous_office(v.user_id);
drop index public.idx_user_navigation_visits_unique;
create unique index idx_user_navigation_visits_office
  on public.user_navigation_visits (user_id, navigation_context, tenant_id);
alter policy "Users can manage their own navigation visits" on public.user_navigation_visits to authenticated
  using (user_id = auth.uid() and public.is_tenant_member(tenant_id, auth.uid()) and private.matches_office_request(tenant_id))
  with check (user_id = auth.uid() and public.is_tenant_member(tenant_id, auth.uid()) and private.matches_office_request(tenant_id));

create function public.get_unread_notification_counts(p_user_id uuid, p_tenant_id uuid)
returns json language plpgsql stable security invoker set search_path = pg_catalog as $$
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid()
     or not public.is_tenant_member(p_tenant_id, auth.uid())
     or not private.matches_office_request(p_tenant_id) then
    raise exception 'Eigene aktive Büromitgliedschaft erforderlich' using errcode = '42501';
  end if;
  return (
    select coalesce(json_object_agg(navigation_context, amount), '{}'::json)
    from (
      select navigation_context, count(*) as amount from public.notifications
      where user_id = p_user_id and tenant_id = p_tenant_id and not is_read and navigation_context is not null
      group by navigation_context
    ) counted
  );
end
$$;

create or replace function public.get_unread_notification_counts(p_user_id uuid)
returns json language plpgsql stable security invoker set search_path = pg_catalog as $$
declare
  offices uuid[];
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() then
    raise exception 'Eigenes Konto erforderlich' using errcode = '42501';
  end if;
  offices := public.get_user_tenant_ids(auth.uid());
  if coalesce(cardinality(offices), 0) <> 1 then
    raise exception 'Ein ausdrückliches Büro ist erforderlich' using errcode = '42501';
  end if;
  return public.get_unread_notification_counts(p_user_id, offices[1]);
end
$$;
revoke all on function public.get_unread_notification_counts(uuid) from public, anon;
revoke all on function public.get_unread_notification_counts(uuid, uuid) from public, anon;
grant execute on function public.get_unread_notification_counts(uuid) to authenticated;
grant execute on function public.get_unread_notification_counts(uuid, uuid) to authenticated;

create or replace function public.get_my_work_new_counts(p_user_id uuid, p_tenant_id uuid, p_contexts text[] default null)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog, public as $$
declare
  v_counts jsonb := '{}'::jsonb;
  v_contexts text[] := coalesce(
    p_contexts,
    array[
      'mywork_tasks',
      'mywork_decisions',
      'mywork_jourFixe',
      'mywork_casefiles',
      'mywork_caseitems',
      'mywork_plannings',
      'mywork_team',
      'mywork_feedbackfeed'
    ]::text[]
  );
  v_tasks_last_visit timestamptz := 'epoch'::timestamptz;
  v_decisions_last_visit timestamptz := 'epoch'::timestamptz;
  v_jour_fixe_last_visit timestamptz := 'epoch'::timestamptz;
  v_case_files_last_visit timestamptz := 'epoch'::timestamptz;
  v_case_items_last_visit timestamptz := 'epoch'::timestamptz;
  v_plannings_last_visit timestamptz := 'epoch'::timestamptz;
  v_team_last_visit timestamptz := 'epoch'::timestamptz;
  v_feedback_feed_last_visit timestamptz := 'epoch'::timestamptz;
  v_decisions integer := 0;
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid()
     or not public.is_tenant_member(p_tenant_id, auth.uid())
     or not private.matches_office_request(p_tenant_id) then
    raise exception 'Eigene aktive Büromitgliedschaft erforderlich' using errcode = '42501';
  end if;

  select
    coalesce(max(case when unv.navigation_context = 'mywork_tasks' then unv.last_visited_at end), 'epoch'::timestamptz),
    coalesce(max(case when unv.navigation_context = 'mywork_decisions' then unv.last_visited_at end), 'epoch'::timestamptz),
    coalesce(max(case when unv.navigation_context = 'mywork_jourFixe' then unv.last_visited_at end), 'epoch'::timestamptz),
    coalesce(max(case when unv.navigation_context = 'mywork_casefiles' then unv.last_visited_at end), 'epoch'::timestamptz),
    coalesce(max(case when unv.navigation_context = 'mywork_caseitems' then unv.last_visited_at end), 'epoch'::timestamptz),
    coalesce(max(case when unv.navigation_context = 'mywork_plannings' then unv.last_visited_at end), 'epoch'::timestamptz),
    coalesce(max(case when unv.navigation_context = 'mywork_team' then unv.last_visited_at end), 'epoch'::timestamptz),
    coalesce(max(case when unv.navigation_context = 'mywork_feedbackfeed' then unv.last_visited_at end), 'epoch'::timestamptz)
  into
    v_tasks_last_visit,
    v_decisions_last_visit,
    v_jour_fixe_last_visit,
    v_case_files_last_visit,
    v_case_items_last_visit,
    v_plannings_last_visit,
    v_team_last_visit,
    v_feedback_feed_last_visit
  from user_navigation_visits unv
  where unv.user_id = p_user_id
    and unv.tenant_id = p_tenant_id
    and unv.navigation_context = any(v_contexts);

  if 'mywork_tasks' = any(v_contexts) then
    v_counts := v_counts || jsonb_build_object(
      'tasks',
      (
        select count(*)
        from tasks t
        where t.tenant_id = p_tenant_id
          and (
          t.assigned_to = p_user_id::text
          or t.assigned_to ilike '%' || p_user_id::text || '%'
          or t.user_id = p_user_id
        )
          and t.status <> 'completed'
          and t.created_at > v_tasks_last_visit
      )
    );
  end if;

  if 'mywork_decisions' = any(v_contexts) then
    select
      (
        select count(*)
        from task_decision_participants tdp
        join task_decisions td on td.id = tdp.decision_id
        where td.tenant_id = p_tenant_id and tdp.user_id = p_user_id
          and td.status in ('active', 'open')
          and tdp.invited_at > v_decisions_last_visit
      )
      +
      (
        select count(*)
        from task_decision_responses tdr
        join task_decision_participants tdp on tdp.id = tdr.participant_id
        join task_decisions td on td.id = tdp.decision_id
        where td.tenant_id = p_tenant_id and td.created_by = p_user_id
          and td.status in ('active', 'open')
          and tdr.created_at > v_decisions_last_visit
      )
    into v_decisions;

    v_counts := v_counts || jsonb_build_object('decisions', v_decisions);
  end if;

  if 'mywork_jourFixe' = any(v_contexts) then
    v_counts := v_counts || jsonb_build_object(
      'jourFixe',
      (
        (select count(*) from meetings m where m.tenant_id = p_tenant_id and m.user_id = p_user_id and m.status <> 'archived' and m.created_at > v_jour_fixe_last_visit)
        +
        (select count(*) from meeting_participants mp join meetings m on m.id = mp.meeting_id
          where m.tenant_id = p_tenant_id and mp.user_id = p_user_id and mp.created_at > v_jour_fixe_last_visit)
      )
    );
  end if;

  if 'mywork_casefiles' = any(v_contexts) then
    v_counts := v_counts || jsonb_build_object(
      'caseFiles',
      (select count(*) from case_files cf where cf.tenant_id = p_tenant_id and cf.user_id = p_user_id and cf.created_at > v_case_files_last_visit)
    );
  end if;

  if 'mywork_caseitems' = any(v_contexts) then
    v_counts := v_counts || jsonb_build_object(
      'caseItems',
      (
        select count(*)
        from case_items ci
        where ci.tenant_id = p_tenant_id
          and (
          ci.user_id = p_user_id
          or coalesce(
            to_jsonb(ci)->>'assigned_to',
            to_jsonb(ci)->>'assigned_user_id',
            to_jsonb(ci)->>'assigned_to_user_id',
            to_jsonb(ci)->>'assignee_id'
          ) = p_user_id::text
        )
          and greatest(ci.created_at, coalesce(ci.updated_at, ci.created_at)) > v_case_items_last_visit
      )
    );
  end if;

  if 'mywork_plannings' = any(v_contexts) then
    v_counts := v_counts || jsonb_build_object(
      'plannings',
      (
        (select count(*) from event_plannings ep where ep.tenant_id = p_tenant_id and ep.user_id = p_user_id and ep.created_at > v_plannings_last_visit)
        +
        (select count(*) from event_planning_collaborators epc join event_plannings ep on ep.id = epc.event_planning_id
          where ep.tenant_id = p_tenant_id and epc.user_id = p_user_id and epc.created_at > v_plannings_last_visit)
      )
    );
  end if;

  if 'mywork_team' = any(v_contexts) then
    v_counts := v_counts || jsonb_build_object(
      'team',
      (select count(*) from notifications n where n.tenant_id = p_tenant_id and n.user_id = p_user_id and n.is_read = false and n.navigation_context = 'mywork_team' and n.created_at > v_team_last_visit)
    );
  end if;

  if 'mywork_feedbackfeed' = any(v_contexts) then
    v_counts := v_counts || jsonb_build_object(
      'feedbackFeed',
      (select count(*) from appointment_feedback af where af.tenant_id = p_tenant_id and af.feedback_status = 'completed' and af.completed_at > v_feedback_feed_last_visit)
    );
  end if;

  return v_counts;
end;
$$;


-- Materialize the historical office defaults before switching to Default Deny.
-- Explicit prior restrictions and the offer-specific knowledge seed take precedence.
create function private.office_actions()
returns text[] language sql immutable set search_path = pg_catalog as $$
  select array[
    'knowledge.write','knowledge.manage','knowledge.verify','letter.send','letter.delete',
    'decision.archive','case.close','workflow.execute_manual','contact.delete','tenant.invite_user'
  ]
$$;
revoke all on function private.office_actions() from public, anon, authenticated;

insert into public.action_permissions (tenant_id, action_key, allowed_roles)
select t.id, action_key, array['abgeordneter','bueroleitung','mitarbeiter','praktikant']::public.app_role[]
from public.tenants t cross join unnest(private.office_actions()) as action_key
where t.tenant_type = 'buero'
on conflict (tenant_id, action_key) do nothing;

create function private.seed_office_actions()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  insert into public.action_permissions (tenant_id, action_key, allowed_roles)
  select new.id, action_key, array['abgeordneter','bueroleitung','mitarbeiter','praktikant']::public.app_role[]
  from unnest(private.office_actions()) as action_key
  on conflict (tenant_id, action_key) do nothing;
  return new;
end
$$;
revoke all on function private.seed_office_actions() from public, anon, authenticated;
create trigger zz_seed_known_office_actions after insert on public.tenants
  for each row when (new.tenant_type = 'buero') execute function private.seed_office_actions();

create or replace function public.permission_action_decision(
  _user_id uuid, _tenant_id uuid, _action_key text, _simulate_role text default null
) returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  target_type public.tenant_type;
  member_role text;
  allowed public.app_role[];
  is_allowed boolean;
  reason text;
  source text := 'membership';
begin
  select t.tenant_type into target_type from public.tenants t where t.id = _tenant_id and t.is_active;
  member_role := coalesce(_simulate_role, public.active_tenant_role_internal(_user_id, _tenant_id));

  if target_type is null or nullif(btrim(_action_key), '') is null then
    is_allowed := false;
    reason := 'Aktiver Mandant und Aktion sind erforderlich.';
  elsif (target_type = 'buero' and _action_key <> all(private.office_actions())) or (target_type = 'fraktion' and cardinality(public.fraktion_action_roles(_action_key)) = 0) then
    is_allowed := false;
    source := 'default';
    reason := 'Aktion ist für diesen Mandantentyp nicht freigegeben.';
  elsif target_type = 'buero' and _simulate_role is null and not private.matches_office_request(_tenant_id) then
    is_allowed := false;
    reason := 'Aktion liegt außerhalb des Büro-Anfragekontexts.';
  elsif not public.tenant_role_matches_type(member_role, target_type) then
    is_allowed := false;
    reason := 'Keine gültige aktive Mitgliedschaft im Zielmandanten.';
  else
    select p.allowed_roles into allowed from public.action_permissions p
    where p.tenant_id = _tenant_id and p.action_key = _action_key;
    if allowed is null then
      is_allowed := false;
      source := 'default';
    else
      if target_type = 'fraktion' then
        select array(select r from unnest(allowed) as r where r = any(public.fraktion_action_roles(_action_key))) into allowed;
      end if;
      is_allowed := coalesce(member_role = any(allowed::text[]), false);
      source := 'rule';
    end if;
    reason := case when is_allowed then 'Aktion für diese Rolle erlaubt.' else 'Aktion für diese Rolle gesperrt.' end;
  end if;
  return jsonb_build_object('allowed', is_allowed, 'source', source, 'role', member_role,
    'allowed_roles', to_jsonb(allowed), 'reason', reason);
end
$$;


-- These existing definer paths enforce their request context before reading data.
CREATE OR REPLACE FUNCTION "public"."get_dashboard_data"("p_user_id" "uuid", "p_tenant_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  result JSONB;
  v_actor UUID := auth.uid();
  v_display_name TEXT;
  v_role TEXT;
  v_open_tasks_count INT;
  v_completed_today INT;
  v_open_task_titles JSONB;
  v_today TIMESTAMPTZ;
  v_tomorrow TIMESTAMPTZ;
  v_yesterday TIMESTAMPTZ;
  v_day_after_tomorrow TIMESTAMPTZ;
  v_appointments JSONB;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Nicht angemeldet' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'Dashboard-Daten sind nur für die eigene Person abrufbar' USING ERRCODE = '42501';
  END IF;

  IF p_tenant_id IS NULL OR NOT public.is_tenant_member(p_tenant_id, v_actor)
     OR NOT private.matches_office_request(p_tenant_id) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  -- Timestamps
  v_today := date_trunc('day', now() AT TIME ZONE 'Europe/Berlin') AT TIME ZONE 'Europe/Berlin';
  v_tomorrow := v_today + INTERVAL '1 day';
  v_yesterday := v_today - INTERVAL '1 day';
  v_day_after_tomorrow := v_today + INTERVAL '2 days';

  -- Profile + Role (2 queries → 1)
  SELECT p.display_name INTO v_display_name
  FROM profiles p WHERE p.user_id = p_user_id;

  v_role := public.get_current_tenant_role(p_tenant_id);

  -- Open tasks count (head: true equivalent)
  SELECT COUNT(*) INTO v_open_tasks_count
  FROM tasks t
  WHERE t.tenant_id = p_tenant_id
    AND (t.assigned_to = p_user_id::text
         OR t.assigned_to ILIKE '%' || p_user_id::text || '%'
         OR t.user_id = p_user_id)
    AND t.status != 'completed';

  -- Completed today
  SELECT COUNT(*) INTO v_completed_today
  FROM tasks t
  WHERE t.tenant_id = p_tenant_id
    AND (t.assigned_to = p_user_id::text
         OR t.assigned_to ILIKE '%' || p_user_id::text || '%'
         OR t.user_id = p_user_id)
    AND t.status = 'completed'
    AND t.updated_at >= v_today;

  -- Open task titles (top 20 by due_date)
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', sub.id, 'title', sub.title)), '[]'::jsonb)
  INTO v_open_task_titles
  FROM (
    SELECT t.id, t.title
    FROM tasks t
    WHERE t.tenant_id = p_tenant_id
      AND (t.assigned_to = p_user_id::text
           OR t.assigned_to ILIKE '%' || p_user_id::text || '%'
           OR t.user_id = p_user_id)
      AND t.status != 'completed'
      AND t.title IS NOT NULL AND trim(t.title) != ''
    ORDER BY t.due_date ASC NULLS LAST
    LIMIT 20
  ) sub;

  -- Appointments (today + tomorrow range, both normal and all-day)
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', a.id, 'title', a.title,
    'start_time', a.start_time, 'end_time', a.end_time,
    'is_all_day', a.is_all_day
  ) ORDER BY a.start_time), '[]'::jsonb)
  INTO v_appointments
  FROM appointments a
  WHERE a.tenant_id = p_tenant_id
    AND a.start_time >= v_yesterday
    AND a.start_time < v_day_after_tomorrow + INTERVAL '1 day';

  -- Build result
  result := jsonb_build_object(
    'display_name', COALESCE(v_display_name, ''),
    'role', COALESCE(v_role, ''),
    'open_tasks_count', v_open_tasks_count,
    'completed_today', v_completed_today,
    'open_task_titles', v_open_task_titles,
    'appointments', v_appointments
  );

  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."get_my_work_counts"("p_user_id" "uuid", "p_tenant_id" uuid, "p_include_team" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_tasks integer := 0;
  v_decisions integer := 0;
  v_case_files integer := 0;
  v_plannings integer := 0;
  v_jour_fixe integer := 0;
  v_team integer := 0;
begin
  if p_user_id is distinct from auth.uid() or not public.is_tenant_member(p_tenant_id, auth.uid())
     or not private.matches_office_request(p_tenant_id) then
    raise exception 'Keine Büromitgliedschaft' using errcode = '42501';
  end if;
  select count(*) into v_tasks
  from tasks t
  where t.tenant_id = p_tenant_id and (
    t.assigned_to = p_user_id::text
    or t.assigned_to ilike '%' || p_user_id::text || '%'
    or t.user_id = p_user_id
  )
    and t.status <> 'completed';

  select count(*) into v_decisions
  from task_decision_participants tdp
  join task_decisions td on td.id = tdp.decision_id
  where td.tenant_id = p_tenant_id and tdp.user_id = p_user_id
    and td.status in ('active', 'open');

  select count(*) into v_case_files
  from case_files cf
  where cf.tenant_id = p_tenant_id and cf.user_id = p_user_id
    and cf.status in ('active', 'pending');

  select (
    (select count(*) from event_plannings ep where ep.tenant_id = p_tenant_id and ep.user_id = p_user_id)
    +
    (select count(*) from event_planning_collaborators epc join event_plannings ep on ep.id = epc.event_planning_id where ep.tenant_id = p_tenant_id and epc.user_id = p_user_id)
  ) into v_plannings;

  select count(*) into v_jour_fixe
  from meetings m
  where m.tenant_id = p_tenant_id and m.user_id = p_user_id
    and m.status <> 'archived'
    and m.meeting_date >= now();

  if p_include_team and public.is_tenant_admin(auth.uid(), p_tenant_id) then
    with employee_members as (
      select utm.user_id
      from user_tenant_memberships utm
      where utm.tenant_id = p_tenant_id and utm.is_active
        and utm.role in ('mitarbeiter', 'praktikant', 'bueroleitung')
    ),
    latest_entries as (
      select te.user_id, max(te.work_date) as last_work_date
      from time_entries te
      join employee_members em on em.user_id = te.user_id
      where te.tenant_id = p_tenant_id and te.work_date >= current_date - interval '45 day'
      group by te.user_id
    ),
    warning_users as (
      select em.user_id
      from employee_members em
      left join latest_entries le on le.user_id = em.user_id
      where le.last_work_date is null
         or (
           select count(*)
           from generate_series(le.last_work_date + interval '1 day', current_date, interval '1 day') as d(day)
           where extract(dow from d.day) not in (0, 6)
         ) > 3
    )
    select
      (select count(*) from employee_meeting_requests where tenant_id = p_tenant_id and status = 'pending')
      +
      (select count(*) from warning_users)
    into v_team;
  end if;

  return jsonb_build_object(
    'tasks', v_tasks,
    'decisions', v_decisions,
    'caseFiles', v_case_files,
    'plannings', v_plannings,
    'team', v_team,
    'jourFixe', v_jour_fixe
  );
end;
$$;

create or replace function public.can_access_decision(p_decision_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.task_decisions td
    where td.id = p_decision_id
      and p_user_id is not null
      and (
        coalesce(auth.role(), '') <> 'authenticated'
        or coalesce(current_setting('request.path', true), '') !~ '/rpc/(can_access_decision|user_can_access_task_decision)/?$'
        or p_user_id = auth.uid()
      )
      and public.is_tenant_member(td.tenant_id, p_user_id)
      and (auth.uid() is null or private.matches_office_request(td.tenant_id))
      and (
        td.created_by = p_user_id
        or td.visible_to_all = true
        or exists (
          select 1 from public.task_decision_participants tdp
          where tdp.decision_id = td.id and tdp.user_id = p_user_id
        )
      )
  );
$$;

-- An owner-folder prefix is sufficient for a staging upload. After linking an
-- object, use current decision access even for its original uploader.
create function private.decision_storage_allowed(p_name text, p_write boolean)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select auth.uid() is not null and case
    when exists (select 1 from public.task_decision_attachments a where a.file_path = p_name) then
      exists (
        select 1
        from public.task_decision_attachments a
        join public.task_decisions d on d.id = a.decision_id
        where a.file_path = p_name
          and public.can_access_decision(d.id, auth.uid())
          and (not p_write or d.created_by = auth.uid() or split_part(p_name, '/', 1) = auth.uid()::text)
      )
    else strpos(p_name, '/') > 0 and split_part(p_name, '/', 1) = auth.uid()::text
      and cardinality(public.get_user_tenant_ids(auth.uid())) > 0
  end
$$;
revoke all on function private.decision_storage_allowed(text, boolean) from public, anon, authenticated;
grant execute on function private.decision_storage_allowed(text, boolean) to authenticated;

alter policy "Decision members read attachments of accessible decisions" on storage.objects
  using (bucket_id = 'decision-attachments' and private.decision_storage_allowed(name, false));

alter policy "Authenticated users can upload decision attachments" on storage.objects to authenticated
  with check (bucket_id = 'decision-attachments'
    and split_part(name, '/', 1) = auth.uid()::text and private.decision_storage_allowed(name, true));

alter policy "Users can update their own decision attachments" on storage.objects to authenticated
  using (bucket_id = 'decision-attachments'
    and split_part(name, '/', 1) = auth.uid()::text and private.decision_storage_allowed(name, true))
  with check (bucket_id = 'decision-attachments'
    and split_part(name, '/', 1) = auth.uid()::text and private.decision_storage_allowed(name, true));

alter policy "Users can delete their own decision attachments" on storage.objects to authenticated
  using (bucket_id = 'decision-attachments' and private.decision_storage_allowed(name, true));
