-- Existing office modules expose rows through RLS. Until an actual faction
-- capability is implemented, their table endpoints accept only office rows.
create function private.legacy_office_tenant(_tenant_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select _tenant_id is null or exists (
    select 1 from public.tenants t where t.id = _tenant_id and t.tenant_type = 'buero' and t.is_active
  )
$$;
revoke all on function private.legacy_office_tenant(uuid) from public;
grant execute on function private.legacy_office_tenant(uuid) to anon, authenticated;

do $$
declare
  relation record;
begin
  for relation in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
      and c.relname not in ('user_tenant_memberships', 'action_permissions', 'audit_log_entries')
  loop
    execute format('create policy legacy_office_tenant_only on public.%I as restrictive for all
      to anon, authenticated using (private.legacy_office_tenant(tenant_id))
      with check (private.legacy_office_tenant(tenant_id))', relation.relname);
  end loop;
end
$$;

-- A matching creator alone is not sufficient for the old direct INSERT path.
alter policy task_decisions_insert_policy on public.task_decisions
  with check (created_by = auth.uid() and public.is_tenant_member(tenant_id, auth.uid()));
create policy scoped_office_task_rows on public.tasks as restrictive for all to authenticated
  using (public.is_tenant_member(tenant_id, auth.uid()))
  with check (public.is_tenant_member(tenant_id, auth.uid()));

-- Legacy account-wide rows remain available to the platform for compatibility.
-- A tenant administrator can neither grant nor use them as a target-scoped right.
revoke insert, update, delete, truncate on table public.user_roles from anon, authenticated;
drop policy if exists "Admins can assign user roles" on public.user_roles;
drop policy if exists "Admins can update user roles" on public.user_roles;
drop policy if exists "Admins can delete user roles" on public.user_roles;
alter policy "Admins can view all user roles" on public.user_roles using (public.is_superadmin(auth.uid()));

alter policy "Admins can create announcements" on public.team_announcements
  with check (public.is_tenant_admin(auth.uid(), tenant_id));
alter policy "Admins can update announcements" on public.team_announcements
  using (public.is_tenant_admin(auth.uid(), tenant_id)) with check (public.is_tenant_admin(auth.uid(), tenant_id));
alter policy "Admins can delete announcements" on public.team_announcements
  using (public.is_tenant_admin(auth.uid(), tenant_id));
alter policy "Admins can read all dismissals for their announcements" on public.team_announcement_dismissals
  using (exists (select 1 from public.team_announcements a where a.id = announcement_id
      and public.is_tenant_admin(auth.uid(), a.tenant_id)));
alter policy "Admins can insert login customization" on public.login_customization
  with check (public.is_tenant_admin(auth.uid(), tenant_id));
alter policy "Admins can update login customization" on public.login_customization
  using (public.is_tenant_admin(auth.uid(), tenant_id)) with check (public.is_tenant_admin(auth.uid(), tenant_id));
alter policy "Admins can insert their tenant's sync settings" on public.calendar_sync_settings
  with check (public.is_tenant_admin(auth.uid(), tenant_id));
alter policy "Admins can update their tenant's sync settings" on public.calendar_sync_settings
  using (public.is_tenant_admin(auth.uid(), tenant_id)) with check (public.is_tenant_admin(auth.uid(), tenant_id));
alter policy "Admins can update decision email templates" on public.decision_email_templates
  using (public.is_tenant_admin(auth.uid(), tenant_id)) with check (public.is_tenant_admin(auth.uid(), tenant_id));
alter policy "Admins can manage all expenses" on public.expenses
  using (public.is_tenant_admin(auth.uid(), tenant_id)) with check (public.is_tenant_admin(auth.uid(), tenant_id));
alter policy "Admins can manage expense budgets" on public.expense_budgets
  using (public.is_tenant_admin(auth.uid(), tenant_id)) with check (public.is_tenant_admin(auth.uid(), tenant_id));
alter policy "Admins can manage expense categories" on public.expense_categories
  using (public.is_tenant_admin(auth.uid(), tenant_id)) with check (public.is_tenant_admin(auth.uid(), tenant_id));
alter policy "Admins can manage completions" on public.annual_task_completions
  using (exists (select 1 from public.annual_tasks a where a.id = annual_task_id and public.is_tenant_admin(auth.uid(), a.tenant_id)))
  with check (exists (select 1 from public.annual_tasks a where a.id = annual_task_id and public.is_tenant_admin(auth.uid(), a.tenant_id)));
alter policy "Admins can manage map layers" on public.map_layers
  using (public.has_active_tenant_role(auth.uid(), tenant_id, array['abgeordneter'])
    or (tenant_id is null and public.is_superadmin(auth.uid())))
  with check (public.has_active_tenant_role(auth.uid(), tenant_id, array['abgeordneter'])
    or (tenant_id is null and public.is_superadmin(auth.uid())));
alter policy "Admins can manage matrix widget callback requests" on public.matrix_widget_callback_requests
  using (public.is_superadmin(auth.uid())) with check (public.is_superadmin(auth.uid()));
alter policy "Only admins can view matrix bot logs" on public.matrix_bot_logs using (public.is_superadmin(auth.uid()));
alter policy "Superadmin reads system health" on public.system_health using (public.is_superadmin(auth.uid()));
alter policy "Superadmin writes system health" on public.system_health with check (public.is_superadmin(auth.uid()));
alter policy "Tenant admins can view their audit logs" on public.audit_log_entries
  using (public.has_active_tenant_role(auth.uid(), tenant_id, array['abgeordneter']));
alter policy "Admins can view all tenant employee settings" on public.employee_settings
  using (public.is_admin_of(user_id));
alter policy "Admins can view all tenant time entries" on public.time_entries
  using (public.is_tenant_member(tenant_id, user_id) and public.is_tenant_admin(auth.uid(), tenant_id));
alter policy "Uploader or leadership can delete social assets" on public.social_assets
  using (public.is_tenant_member(tenant_id, auth.uid()) and (uploaded_by = auth.uid() or public.is_tenant_admin(auth.uid(), tenant_id)));
alter policy "Uploader or leadership can update social assets" on public.social_assets
  using (public.is_tenant_member(tenant_id, auth.uid()) and (uploaded_by = auth.uid() or public.is_tenant_admin(auth.uid(), tenant_id)))
  with check (public.is_tenant_member(tenant_id, auth.uid()) and (uploaded_by = auth.uid() or public.is_tenant_admin(auth.uid(), tenant_id)));
alter policy "checklist_items_admin_write" on public.tenant_onboarding_checklist_items
  using (public.is_tenant_admin(auth.uid(), tenant_id)) with check (public.is_tenant_admin(auth.uid(), tenant_id));

create or replace function public.user_belongs_to_tenant(_tenant_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.is_tenant_member(_tenant_id, auth.uid())
$$;
create or replace function public.user_has_tenant_access(_user_id uuid, _tenant_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.is_tenant_member(_tenant_id, _user_id)
$$;
create or replace function public.get_user_primary_tenant_id(_user_id uuid)
returns uuid language sql stable security definer set search_path = pg_catalog as $$
  select m.tenant_id from public.user_tenant_memberships m
  where m.user_id = _user_id and m.tenant_id = any(public.get_user_tenant_ids(_user_id)) and m.is_active
  order by m.created_at, m.tenant_id limit 1
$$;
create function private.unambiguous_office(_user_id uuid)
returns uuid language sql stable security definer set search_path = pg_catalog as $$
  select case when count(*) = 1 and bool_and(t.tenant_type = 'buero') then (array_agg(t.id))[1] end
  from public.user_tenant_memberships m join public.tenants t on t.id = m.tenant_id
  where m.user_id = _user_id and m.is_active and t.is_active
$$;
revoke all on function private.unambiguous_office(uuid) from public, anon, authenticated;

create or replace function public.is_action_allowed(_user_id uuid, _action_key text)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select _user_id = auth.uid() and private.unambiguous_office(_user_id) is not null
    and not (_action_key like 'fraktion.%')
    and public.is_tenant_action_allowed(_user_id, private.unambiguous_office(_user_id), _action_key)
$$;
create or replace function public.document_annotation_can_manage(_tenant uuid, _author uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.is_tenant_member(_tenant, auth.uid())
    and (_author = auth.uid() or public.is_tenant_admin(auth.uid(), _tenant))
$$;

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

  IF p_tenant_id IS NULL OR NOT public.is_tenant_member(p_tenant_id, v_actor) THEN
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

CREATE OR REPLACE FUNCTION "public"."get_employee_admin_overview"("p_tenant_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not public.has_active_tenant_role(auth.uid(), p_tenant_id, array['abgeordneter']) then
    raise exception 'Keine lokale Büro-Adminrolle' using errcode = '42501';
  end if;

  with managed_users as (
    select utm.user_id
    from user_tenant_memberships utm
    where utm.tenant_id = p_tenant_id
      and utm.is_active = true
      and utm.role in ('mitarbeiter', 'praktikant', 'bueroleitung')
  ),
  employee_overview as (
    select
      mu.user_id,
      p.display_name,
      p.avatar_url,
      es.hours_per_week,
      es.timezone,
      es.workdays,
      es.admin_id,
      es.annual_vacation_days,
      es.employment_start_date,
      es.hours_per_month,
      es.days_per_month,
      es.days_per_week,
      es.last_meeting_date,
      es.meeting_interval_months,
      es.next_meeting_reminder_days,
      es.carry_over_days,
      es.carry_over_expires_at,
      coalesce(mr.open_meeting_requests, 0) as open_meeting_requests,
      lm.last_meeting_id,
      coalesce(sd.sick_days_count, 0) as sick_days_count,
      coalesce(la.leave_agg, jsonb_build_object(
        'counts', jsonb_build_object('vacation', 0, 'sick', 0, 'other', 0, 'medical', 0, 'overtime_reduction', 0),
        'approved', jsonb_build_object('vacation', 0, 'sick', 0, 'other', 0, 'medical', 0, 'overtime_reduction', 0),
        'pending', jsonb_build_object('vacation', 0, 'sick', 0, 'other', 0, 'medical', 0, 'overtime_reduction', 0),
        'lastDates', jsonb_build_object()
      )) as leave_agg
    from managed_users mu
    left join profiles p on p.user_id = mu.user_id
    left join employee_settings es on es.user_id = mu.user_id
    left join (
      select employee_id, count(*)::int as open_meeting_requests
      from employee_meeting_requests
      where tenant_id = p_tenant_id
        and status = 'pending'
        and scheduled_meeting_id is null
      group by employee_id
    ) mr on mr.employee_id = mu.user_id
    left join (
      select distinct on (employee_id)
        employee_id,
        id as last_meeting_id,
        meeting_date
      from employee_meetings
      where tenant_id = p_tenant_id
      order by employee_id, meeting_date desc
    ) lm on lm.employee_id = mu.user_id
    left join (
      select user_id, count(*)::int as sick_days_count
      from sick_days
      group by user_id
    ) sd on sd.user_id = mu.user_id
    left join lateral (
      with leave_days as (
        select
          lr.type,
          lr.status,
          lr.start_date,
          (
            select count(*)::int
            from generate_series(lr.start_date::date, lr.end_date::date, interval '1 day') d(day)
            where extract(isodow from d.day) < 6
          ) as working_days
        from leave_requests lr
        where lr.user_id = mu.user_id
          and lr.start_date::date >= date_trunc('year', current_date)::date
          and lr.start_date::date <= (date_trunc('year', current_date) + interval '1 year - 1 day')::date
      )
      select jsonb_build_object(
        'counts', jsonb_build_object(
          'vacation', coalesce(sum(working_days) filter (where type = 'vacation'), 0),
          'sick', coalesce(sum(working_days) filter (where type = 'sick'), 0),
          'other', coalesce(sum(working_days) filter (where type = 'other'), 0),
          'medical', coalesce(sum(working_days) filter (where type = 'medical'), 0),
          'overtime_reduction', coalesce(sum(working_days) filter (where type = 'overtime_reduction'), 0)
        ),
        'approved', jsonb_build_object(
          'vacation', coalesce(sum(working_days) filter (where type = 'vacation' and status = 'approved'), 0),
          'sick', coalesce(sum(working_days) filter (where type = 'sick' and status = 'approved'), 0),
          'other', coalesce(sum(working_days) filter (where type = 'other' and status = 'approved'), 0),
          'medical', coalesce(sum(working_days) filter (where type = 'medical' and status = 'approved'), 0),
          'overtime_reduction', coalesce(sum(working_days) filter (where type = 'overtime_reduction' and status = 'approved'), 0)
        ),
        'pending', jsonb_build_object(
          'vacation', coalesce(sum(working_days) filter (where type = 'vacation' and status = 'pending'), 0),
          'sick', coalesce(sum(working_days) filter (where type = 'sick' and status = 'pending'), 0),
          'other', coalesce(sum(working_days) filter (where type = 'other' and status = 'pending'), 0),
          'medical', coalesce(sum(working_days) filter (where type = 'medical' and status = 'pending'), 0),
          'overtime_reduction', coalesce(sum(working_days) filter (where type = 'overtime_reduction' and status = 'pending'), 0)
        ),
        'lastDates', jsonb_strip_nulls(jsonb_build_object(
          'vacation', max(start_date) filter (where type = 'vacation'),
          'sick', max(start_date) filter (where type = 'sick'),
          'other', max(start_date) filter (where type = 'other'),
          'medical', max(start_date) filter (where type = 'medical'),
          'overtime_reduction', max(start_date) filter (where type = 'overtime_reduction')
        ))
      ) as leave_agg
      from leave_days
    ) la on true
  ),
  pending_leave_requests as (
    select jsonb_agg(jsonb_build_object(
      'id', lr.id,
      'user_id', lr.user_id,
      'user_name', coalesce(p.display_name, 'Unbekannt'),
      'type', lr.type,
      'start_date', lr.start_date,
      'end_date', lr.end_date,
      'status', lr.status
    ) order by lr.start_date asc) as data
    from leave_requests lr
    join managed_users mu on mu.user_id = lr.user_id
    left join profiles p on p.user_id = lr.user_id
    where lr.status in ('pending', 'cancel_requested')
  )
  select jsonb_build_object(
    'employees', coalesce((select jsonb_agg(to_jsonb(eo) order by eo.display_name nulls last) from employee_overview eo), '[]'::jsonb),
    'pending_leaves', coalesce((select data from pending_leave_requests), '[]'::jsonb),
    'pending_requests_count', (
      select count(*)::int
      from employee_meeting_requests emr
      join managed_users mu on mu.user_id = emr.employee_id
      where emr.tenant_id = p_tenant_id
        and emr.status = 'pending'
        and emr.scheduled_meeting_id is null
    )
  ) into v_result;

  return coalesce(v_result, jsonb_build_object(
    'employees', '[]'::jsonb,
    'pending_leaves', '[]'::jsonb,
    'pending_requests_count', 0
  ));
end;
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
  if p_user_id is distinct from auth.uid() or not public.is_tenant_member(p_tenant_id, auth.uid()) then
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


revoke all on function public.get_my_work_counts(uuid, uuid, boolean) from public, anon;
grant execute on function public.get_my_work_counts(uuid, uuid, boolean) to authenticated;
-- Keep old clients functional only for an unambiguous office.
create or replace function public.get_my_work_counts(p_user_id uuid, p_include_team boolean default false)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
begin
  if p_user_id is distinct from auth.uid() or private.unambiguous_office(p_user_id) is null then
    raise exception 'Expliziter Bürokontext erforderlich' using errcode = '42501';
  end if;
  return public.get_my_work_counts(p_user_id, private.unambiguous_office(p_user_id), p_include_team);
end
$$;

CREATE OR REPLACE FUNCTION "public"."nudge_task"("_task_id" "uuid", "_note" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE t record; me uuid := auth.uid(); my_name text; r uuid; n int := 0;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO t FROM tasks WHERE id = _task_id;
  IF t.id IS NULL OR NOT public.is_tenant_member(t.tenant_id, me) THEN
    RAISE EXCEPTION 'task not accessible';
  END IF;
  IF t.ball_owner = 'external' THEN RAISE EXCEPTION 'Externe können nicht angestupst werden'; END IF;
  IF t.nudged_by = me AND t.nudged_at > now() - interval '24 hours' THEN
    RAISE EXCEPTION 'Heute bereits angestupst';
  END IF;
  SELECT display_name INTO my_name FROM profiles WHERE user_id = me LIMIT 1;
  UPDATE tasks SET nudged_at = now(), nudged_by = me, nudge_note = NULLIF(trim(_note),''),
    nudge_count = CASE WHEN nudge_seen_at IS NULL OR nudge_seen_at < nudged_at THEN nudge_count + 1 ELSE 1 END,
    nudge_seen_at = NULL,
    timeline = COALESCE(timeline,'[]'::jsonb) || jsonb_build_array(jsonb_build_object('id', gen_random_uuid()::text, 'type','system','at', now(), 'actorName', my_name,
      'text', 'Angestupst' || COALESCE(': „' || NULLIF(trim(_note),'') || '“', '')))
  WHERE id = _task_id;
  FOR r IN
    SELECT DISTINCT uid FROM (
      SELECT t.ball_assignee_id AS uid WHERE t.ball_assignee_id IS NOT NULL
      UNION SELECT m.user_id FROM user_tenant_memberships m
        WHERE t.ball_assignee_id IS NULL AND t.ball_owner = 'deputy' AND m.tenant_id = t.tenant_id AND m.is_active AND m.role = 'abgeordneter'
      UNION SELECT t.user_id WHERE t.ball_assignee_id IS NULL AND t.ball_owner = 'office'
    ) x WHERE uid IS NOT NULL AND uid <> me
  LOOP
    BEGIN
      PERFORM create_notification(r, 'task_updated', 'Angestupst: ' || t.title,
        COALESCE(my_name,'Jemand') || ' wartet auf dich' || COALESCE(' – ' || NULLIF(trim(_note),''), ''),
        jsonb_build_object('task_id', t.id, 'nudge', true), 'high');
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'nudge notify failed: %', SQLERRM; END;
    n := n + 1;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION "public"."document_annotations_permissions_selftest"("_tenant" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE checks jsonb; lead boolean; policy_expression text:='document_annotation_can_manage(tenant_id,created_by)';
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_tenant_member(_tenant,auth.uid()) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE='42501';
  END IF;
  lead:=public.is_tenant_admin(auth.uid(), _tenant);
  checks:=jsonb_build_object(
    'own_edit',public.document_annotation_can_manage(_tenant,auth.uid()),
    'mention_directory',EXISTS (SELECT 1 FROM public.document_annotation_mention_members(_tenant) WHERE user_id=auth.uid())
      AND NOT EXISTS (SELECT 1 FROM public.document_annotation_mention_members(_tenant) m WHERE NOT public.is_tenant_member(_tenant,m.user_id)),
    'foreign_edit',public.document_annotation_can_manage(_tenant,gen_random_uuid())=lead,
    'foreign_tenant_denied',NOT public.document_annotation_can_manage(gen_random_uuid(),auth.uid()),
    'rls_enabled',(SELECT relrowsecurity FROM pg_class WHERE oid='public.document_annotations'::regclass),
    'delete_policy',EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid='public.document_annotations'::regclass AND p.polcmd='d' AND p.polpermissive
      AND 'authenticated'::regrole::oid=ANY(p.polroles)
      AND replace(regexp_replace(pg_get_expr(p.polqual,p.polrelid),'\s','','g'),'public.','') IN (policy_expression,'('||policy_expression||')'))
      AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid='public.document_annotations'::regclass AND p.polcmd IN ('d','*') AND p.polpermissive
        AND (0::oid=ANY(p.polroles) OR 'authenticated'::regrole::oid=ANY(p.polroles))
        AND replace(regexp_replace(coalesce(pg_get_expr(p.polqual,p.polrelid),''),'\s','','g'),'public.','') NOT IN (policy_expression,'('||policy_expression||')')),
    'edit_trigger',EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.document_annotations'::regclass AND tgfoid='public.document_annotations_guard_edit()'::regprocedure AND tgenabled IN ('O','A')),
    'edit_uses_permission_rule',position('document_annotation_can_manage' IN pg_get_functiondef('public.document_annotations_guard_edit()'::regprocedure))>0,
    'thread_cascade',EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=ANY(c.conkey)
      WHERE c.conrelid='public.document_annotations'::regclass AND c.confrelid=c.conrelid AND c.contype='f' AND a.attname='parent_id' AND c.confdeltype='c'),
    'reply_trigger',EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.document_annotations'::regclass AND tgfoid='public.document_annotation_reply_guard()'::regprocedure AND tgenabled IN ('O','A')),
    'mention_trigger',EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.document_annotations'::regclass AND tgfoid='public.document_annotation_mentions()'::regprocedure AND tgenabled IN ('O','A'))
  );
  RETURN jsonb_build_object('ok',NOT EXISTS (SELECT 1 FROM jsonb_each(checks) c WHERE c.value IS DISTINCT FROM 'true'::jsonb),
    'checks',checks,'message','Serverrollen, RLS, Löschpolicy und Trigger des aktuellen Kontos geprüft.');
END $$;

CREATE OR REPLACE FUNCTION "public"."replace_user_role"("_tenant_id" "uuid", "_user_id" "uuid", "_role" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_superadmin(auth.uid()) THEN
    RAISE EXCEPTION 'Nur Plattformadministratoren dürfen globale Rollen ändern' USING ERRCODE = '42501';
  END IF;
  IF _role IS NOT NULL AND _role NOT IN ('abgeordneter', 'bueroleitung', 'mitarbeiter', 'praktikant') THEN
    RAISE EXCEPTION 'Ungültige Rolle' USING ERRCODE = '22023';
  END IF;

  -- Serialize replacements even when no global role exists yet.
  PERFORM 1 FROM auth.users WHERE id = _user_id FOR UPDATE;
  PERFORM 1 FROM public.user_tenant_memberships
    WHERE user_id = _user_id AND tenant_id = _tenant_id AND is_active
      AND public.is_tenant_member(_tenant_id, _user_id)
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Keine aktive Mitgliedschaft im ausgewählten Büro' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.user_roles WHERE user_id = _user_id;
  IF _role IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role, assigned_by)
    VALUES (_user_id, _role::public.app_role, auth.uid());
  END IF;
END;
$$;

-- Joining two memberships in a faction must not expose a colleague's office profile.
alter policy "Users can view profiles in their tenant" on public.profiles
  using (user_id = auth.uid() or exists (
    select 1 from unnest(public.get_user_tenant_ids(auth.uid())) as office(id)
    where public.is_tenant_member(office.id, profiles.user_id)
  ));

alter table public.field_permissions add constraint field_permissions_office_roles_only
  check (role in ('abgeordneter', 'bueroleitung', 'mitarbeiter', 'praktikant'));

CREATE OR REPLACE FUNCTION "public"."explain_action_permission"("_user_id" "uuid", "_tenant_id" "uuid", "_action_key" "text", "_simulate_role" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF _tenant_id IS NULL OR _action_key IS NULL OR _user_id IS NULL THEN
    RAISE EXCEPTION 'Person, Büro und Aktion sind erforderlich' USING ERRCODE = '22023';
  END IF;
  IF auth.uid() IS NULL
     OR NOT (public.is_tenant_admin(auth.uid(), _tenant_id) OR public.is_superadmin(auth.uid())) THEN
    RAISE EXCEPTION 'Keine Berechtigung für den Rechte-Explorer dieses Büros' USING ERRCODE = '42501';
  END IF;
  IF _simulate_role IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = _tenant_id
       AND public.tenant_role_matches_type(_simulate_role, t.tenant_type)) THEN
    RAISE EXCEPTION 'Unbekannte Rolle für die Simulation' USING ERRCODE = '22023';
  END IF;

  RETURN public.permission_action_decision(_user_id, _tenant_id, _action_key, _simulate_role);
END $$;

CREATE OR REPLACE FUNCTION "public"."explain_permissions"("_user_id" "uuid", "_tenant_id" "uuid", "_actions" "text"[] DEFAULT '{}'::"text"[], "_features" "text"[] DEFAULT '{}'::"text"[], "_fields" "jsonb" DEFAULT '[]'::"jsonb", "_simulate_role" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  member_role text;
  member boolean := false;
  platform boolean := false;
  action_rows jsonb := '[]'::jsonb;
  feature_rows jsonb := '[]'::jsonb;
  field_rows jsonb := '[]'::jsonb;
  element jsonb;
  target jsonb;
BEGIN
  IF _tenant_id IS NULL OR _user_id IS NULL THEN
    RAISE EXCEPTION 'Person und Büro sind erforderlich' USING ERRCODE = '22023';
  END IF;
  IF auth.uid() IS NULL
     OR NOT (public.is_tenant_admin(auth.uid(), _tenant_id) OR public.is_superadmin(auth.uid())) THEN
    RAISE EXCEPTION 'Keine Berechtigung für den Rechte-Explorer dieses Büros' USING ERRCODE = '42501';
  END IF;
  IF _simulate_role IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = _tenant_id
       AND public.tenant_role_matches_type(_simulate_role, t.tenant_type)) THEN
    RAISE EXCEPTION 'Unbekannte Rolle für die Simulation' USING ERRCODE = '22023';
  END IF;

  member_role := public.active_tenant_role_internal(_user_id, _tenant_id);
  member := member_role is not null;
  platform := public.is_superadmin(_user_id);

  IF NOT member AND NOT platform AND _simulate_role IS NULL THEN
    RETURN jsonb_build_object(
      'member', false, 'role', NULL, 'simulated_role', NULL, 'is_superadmin', false,
      'actions', '[]'::jsonb, 'features', '[]'::jsonb, 'fields', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(
           public.explain_action_permission(_user_id, _tenant_id, q.key, _simulate_role)
           || jsonb_build_object('key', q.key) ORDER BY q.ord), '[]'::jsonb)
  INTO action_rows
  FROM (SELECT key, ord FROM unnest(COALESCE(_actions, '{}'::text[])) WITH ORDINALITY AS t(key, ord)) AS q;

  SELECT COALESCE(jsonb_agg(
           public.explain_feature_flag(_user_id, _tenant_id, q.key)
           || jsonb_build_object('key', q.key) ORDER BY q.ord), '[]'::jsonb)
  INTO feature_rows
  FROM (SELECT key, ord FROM unnest(COALESCE(_features, '{}'::text[])) WITH ORDINALITY AS t(key, ord)) AS q;

  FOR element IN SELECT value FROM jsonb_array_elements(COALESCE(_fields, '[]'::jsonb)) AS value LOOP
    IF element ? 'table' AND element ? 'column' THEN
      target := public.explain_field_permission(
        _user_id, _tenant_id, element->>'table', element->>'column', _simulate_role);
      field_rows := field_rows || jsonb_build_array(
        target || jsonb_build_object('table', element->>'table', 'column', element->>'column'));
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'member', member,
    'role', member_role,
    'simulated_role', _simulate_role,
    'is_superadmin', platform,
    'actions', action_rows,
    'features', feature_rows,
    'fields', field_rows);
END $$;

CREATE OR REPLACE FUNCTION "public"."explain_field_permission"("_user_id" "uuid", "_tenant_id" "uuid", "_table_name" "text", "_column_name" "text", "_simulate_role" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF _tenant_id IS NULL OR _table_name IS NULL OR _column_name IS NULL OR _user_id IS NULL THEN
    RAISE EXCEPTION 'Person, Büro, Tabelle und Spalte sind erforderlich' USING ERRCODE = '22023';
  END IF;
  IF auth.uid() IS NULL
     OR NOT (public.is_tenant_admin(auth.uid(), _tenant_id) OR public.is_superadmin(auth.uid())) THEN
    RAISE EXCEPTION 'Keine Berechtigung für den Rechte-Explorer dieses Büros' USING ERRCODE = '42501';
  END IF;
  IF _simulate_role IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = _tenant_id
       AND public.tenant_role_matches_type(_simulate_role, t.tenant_type)) THEN
    RAISE EXCEPTION 'Unbekannte Rolle für die Simulation' USING ERRCODE = '22023';
  END IF;

  RETURN public.permission_field_decision(_user_id, _tenant_id, _table_name, _column_name, _simulate_role);
END $$;

CREATE OR REPLACE FUNCTION "public"."permission_role_label"("_role" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT CASE _role
    WHEN 'abgeordneter' THEN 'Abgeordneter'
    WHEN 'bueroleitung' THEN 'Büroleitung'
    WHEN 'mitarbeiter' THEN 'Mitarbeiter'
    WHEN 'praktikant' THEN 'Praktikant'
    WHEN 'fraktionsgeschaeftsfuehrer' THEN 'Fraktionsgeschäftsführer'
    WHEN 'parlamentarischer_berater' THEN 'Parlamentarischer Berater'
    WHEN 'fraktionsverwaltung' THEN 'Fraktionsverwaltung'
    WHEN 'fraktionsmitglied' THEN 'Fraktionsmitglied'
    ELSE COALESCE(NULLIF(_role, ''), 'ohne Rolle')
  END
$$;

CREATE OR REPLACE FUNCTION "public"."permission_feature_decision"("_tenant_id" "uuid", "_feature_key" "text", "_user_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  enabled boolean;
  member_role text;
BEGIN
  IF _tenant_id IS NULL OR NOT private.legacy_office_tenant(_tenant_id) THEN
    RETURN jsonb_build_object('enabled', false, 'source', 'default', 'role', NULL,
      'reason', 'Bürofunktion ohne Freigabe in der Fraktion.');
  END IF;
  SELECT m.role::text INTO member_role
  FROM public.user_tenant_memberships m
  WHERE m.user_id = _user_id AND m.tenant_id = _tenant_id AND m.is_active;

  SELECT f.enabled INTO enabled
  FROM public.tenant_feature_flags f
  WHERE f.tenant_id = _tenant_id AND f.feature_key = _feature_key;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'enabled', true, 'source', 'default', 'role', member_role,
      'reason', 'Kein Eintrag vorhanden – Module sind standardmäßig aktiv (gilt büroweit).');
  END IF;

  RETURN jsonb_build_object(
    'enabled', enabled, 'source', 'tenant', 'role', member_role,
    'reason', CASE WHEN enabled
      THEN 'Modul ist für dieses Büro aktiviert (gilt büroweit).'
      ELSE 'Modul ist für dieses Büro ausgeschaltet (gilt büroweit).' END);
END $$;

CREATE OR REPLACE FUNCTION "public"."permission_field_decision"("_user_id" "uuid", "_tenant_id" "uuid", "_table_name" "text", "_column_name" "text", "_simulate_role" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  member_role text;
  permission_row record;
  mode text;
BEGIN
  IF _tenant_id IS NULL OR NOT private.legacy_office_tenant(_tenant_id) THEN
    RETURN jsonb_build_object('can_read', false, 'can_write', false, 'read_mode', null, 'source', 'default', 'role', NULL,
      'reason', 'Bürofunktion ohne Freigabe in der Fraktion.');
  END IF;
  IF _simulate_role IS NULL THEN
    SELECT m.role::text INTO member_role
    FROM public.user_tenant_memberships m
    WHERE m.user_id = _user_id AND m.tenant_id = _tenant_id AND m.is_active;

    IF NOT FOUND THEN
      IF public.is_superadmin(_user_id) THEN
        RETURN jsonb_build_object(
          'can_read', true, 'can_write', true, 'read_mode', NULL, 'source', 'platform', 'role', NULL,
          'reason', 'Plattform-Administrator: Feldregeln gelten nicht.');
      END IF;
      RETURN jsonb_build_object(
        'can_read', false, 'can_write', false, 'read_mode', NULL, 'source', 'membership', 'role', NULL,
        'reason', 'Keine aktive Mitgliedschaft in diesem Büro.');
    END IF;

    IF public.is_superadmin(_user_id) THEN
      RETURN jsonb_build_object(
        'can_read', true, 'can_write', true, 'read_mode', NULL, 'source', 'platform', 'role', member_role,
        'reason', 'Plattform-Administrator: Feldregeln gelten nicht.');
    END IF;
  ELSE
    member_role := _simulate_role;
  END IF;

  SELECT p.can_read, p.can_write, p.read_mode INTO permission_row
  FROM public.field_permissions p
  WHERE p.tenant_id = _tenant_id
    AND p.table_name = _table_name
    AND p.column_name = _column_name
    AND p.role::text = member_role;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'can_read', true, 'can_write', true, 'read_mode', NULL, 'source', 'default', 'role', member_role,
      'reason', format('Keine Feldregel – Standard erlaubt Lesen und Schreiben für %s.',
                       public.permission_role_label(member_role)));
  END IF;

  mode := COALESCE(permission_row.read_mode, 'mask');

  IF NOT permission_row.can_read THEN
    RETURN jsonb_build_object(
      'can_read', false, 'can_write', false, 'read_mode', mode, 'source', 'field_rule', 'role', member_role,
      'reason', format('Feld ist für %s gesperrt (%s).',
                       public.permission_role_label(member_role),
                       CASE WHEN mode = 'record' THEN 'gesamter Datensatz gesperrt' ELSE 'Feld wird ausgeblendet' END));
  END IF;

  IF NOT permission_row.can_write THEN
    RETURN jsonb_build_object(
      'can_read', true, 'can_write', false, 'read_mode', mode, 'source', 'field_rule', 'role', member_role,
      'reason', format('Feld ist für %s lesbar, aber schreibgeschützt.',
                       public.permission_role_label(member_role)));
  END IF;

  RETURN jsonb_build_object(
    'can_read', true, 'can_write', true, 'read_mode', mode, 'source', 'field_rule', 'role', member_role,
    'reason', format('Feld ist für %s lesbar und schreibbar.',
                     public.permission_role_label(member_role)));
END $$;

CREATE OR REPLACE FUNCTION "public"."audit_rls_gaps"() RETURNS TABLE("table_name" "text", "severity" "text", "reason" "text", "has_tenant_id" boolean, "policy_count" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT (coalesce(public.is_superadmin(auth.uid()),false)) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    v.table_name::text,
    CASE
      WHEN NOT v.rls_enabled THEN 'critical'
      WHEN NOT v.client_grant AND v.policy_count = 0 THEN 'ok'
      WHEN v.has_tenant_id AND v.policy_count = 0 THEN 'critical'
      WHEN v.has_tenant_id AND v.policy_count < 2 THEN 'warning'
      WHEN v.policy_count = 0 THEN 'warning'
      ELSE 'ok'
    END::text AS severity,
    CASE
      WHEN NOT v.rls_enabled THEN 'RLS deaktiviert'
      WHEN NOT v.client_grant AND v.policy_count = 0 THEN 'Deny-all ohne Client-Grant (beabsichtigt)'
      WHEN v.has_tenant_id AND v.policy_count = 0 THEN 'tenant_id vorhanden, aber keine Policy'
      WHEN v.policy_count = 0 THEN 'Keine Policies definiert'
      WHEN v.has_tenant_id AND v.policy_count < 2 THEN 'Wenige Policies trotz tenant_id'
      ELSE 'OK'
    END::text AS reason,
    v.has_tenant_id,
    v.policy_count::integer
  FROM public.v_rls_coverage v
  ORDER BY
    CASE
      WHEN NOT v.rls_enabled THEN 0
      WHEN v.has_tenant_id AND v.policy_count = 0 AND v.client_grant THEN 1
      WHEN v.policy_count = 0 AND v.client_grant THEN 2
      WHEN v.has_tenant_id AND v.policy_count < 2 THEN 3
      ELSE 4
    END,
    v.table_name;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."audit_rls_policies"("_tables" "text"[] DEFAULT NULL::"text"[]) RETURNS TABLE("table_name" "text", "policy_name" "text", "command" "text", "roles" "name"[], "permissive" "text", "has_using" boolean, "has_check" boolean)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT (coalesce(public.is_superadmin(auth.uid()),false)) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    p.tablename::text,
    p.policyname::text,
    p.cmd::text,
    p.roles,
    p.permissive::text,
    (p.qual IS NOT NULL),
    (p.with_check IS NOT NULL)
  FROM pg_policies p
  WHERE p.schemaname = 'public'
    AND (_tables IS NULL OR p.tablename = ANY (_tables))
  ORDER BY p.tablename, p.policyname;
END;
$$;

create or replace function public.quick_note_member(p_tenant_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.is_tenant_member(p_tenant_id, p_user_id)
$$;
create or replace function public.team_ritual_member(p_tenant uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.is_tenant_member(p_tenant, auth.uid())
$$;
create or replace function public.increment_fact_usage(_fact_id uuid)
returns void language sql security definer set search_path = pg_catalog as $$
  update public.facts
    set usage_count = usage_count + 1, last_used_at = now()
    where id = _fact_id and public.is_tenant_member(tenant_id, auth.uid())
$$;

create or replace function public.knowledge_qa_can_access(p_tenant uuid, p_action text default null)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.is_tenant_member(p_tenant, auth.uid())
    and (p_action is null or public.is_tenant_action_allowed(auth.uid(), p_tenant, p_action))
$$;

create function private.assert_office_routine_admin(_tenant_id uuid)
returns void language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if _tenant_id is null or not private.legacy_office_tenant(_tenant_id) or not (
    public.is_tenant_admin(auth.uid(), _tenant_id)
    or coalesce(auth.role(), '') = 'service_role'
    or (auth.uid() is null and session_user in ('postgres', 'supabase_admin'))
  ) then
    raise exception 'Keine Berechtigung für diese Büroroutine' using errcode = '42501';
  end if;
end
$$;
revoke all on function private.assert_office_routine_admin(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION "public"."ack_task_nudge"("_task_id" "uuid", "_reply" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE t record; me uuid := auth.uid(); my_name text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO t FROM tasks WHERE id = _task_id;
  IF t.id IS NULL OR NOT public.is_tenant_member(t.tenant_id, me) THEN
    RAISE EXCEPTION 'task not accessible';
  END IF;
  SELECT display_name INTO my_name FROM profiles WHERE user_id = me LIMIT 1;
  UPDATE tasks SET nudge_seen_at = now(),
    timeline = COALESCE(timeline,'[]'::jsonb) || jsonb_build_array(jsonb_build_object('id', gen_random_uuid()::text,
      'type', CASE WHEN NULLIF(trim(_reply),'') IS NULL THEN 'system' ELSE 'note' END, 'at', now(), 'actorName', my_name,
      'text', COALESCE('Antwort aufs Anstupsen: ' || NULLIF(trim(_reply),''), 'Anstupsen gesehen')))
  WHERE id = _task_id;
  IF NULLIF(trim(_reply),'') IS NOT NULL AND t.nudged_by IS NOT NULL AND t.nudged_by <> me THEN
    BEGIN
      PERFORM create_notification(t.nudged_by, 'task_updated', 'Antwort: ' || t.title, COALESCE(my_name,'') || ': ' || trim(_reply), jsonb_build_object('task_id', t.id), 'medium');
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ack notify failed: %', SQLERRM; END;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION "public"."get_poll_availability"("_tenant_id" "uuid", "_emails" "text"[], "_from" timestamp with time zone DEFAULT "now"(), "_to" timestamp with time zone DEFAULT ("now"() + '14 days'::interval)) RETURNS TABLE("email" "text", "busy_start" timestamp with time zone, "busy_end" timestamp with time zone, "source" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_emails text[];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Nicht authentifiziert';
  END IF;

  IF NOT public.is_tenant_member(_tenant_id, auth.uid()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Kein Zugriff auf diesen Mandanten';
  END IF;

  IF _to <= _from THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Ungültiger Zeitraum';
  END IF;

  IF _to - _from > interval '90 days' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Zeitraum ist zu groß';
  END IF;

  v_emails := ARRAY(
    SELECT DISTINCT lower(btrim(e))
    FROM unnest(coalesce(_emails, ARRAY[]::text[])) AS e
    WHERE btrim(e) <> ''
  );

  IF coalesce(array_length(v_emails, 1), 0) = 0 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH members AS (
    SELECT DISTINCT u.id AS user_id, lower(u.email) AS email
    FROM auth.users u
    JOIN public.user_tenant_memberships m
      ON m.user_id = u.id AND m.tenant_id = _tenant_id AND m.is_active
    WHERE lower(u.email) = ANY (v_emails)
  )
  -- Jeder auflösbare Teilnehmer erscheint mindestens einmal (auch ohne Belegung),
  -- damit die UI bekannte, freie Kalender von unbekannten unterscheiden kann.
  SELECT m.email, NULL::timestamptz, NULL::timestamptz, 'keine_belegung'::text
  FROM members m

  UNION ALL

  SELECT m.email, a.start_time, a.end_time, 'termin'::text
  FROM members m
  JOIN public.appointments a
    ON a.user_id = m.user_id AND a.tenant_id = _tenant_id
  WHERE a.start_time < _to AND a.end_time > _from
    AND coalesce(lower(a.status), '') NOT IN ('cancelled', 'canceled', 'abgesagt')

  UNION ALL

  SELECT m.email, e.start_time, e.end_time, 'externer_kalender'::text
  FROM members m
  JOIN public.external_calendars c
    ON c.user_id = m.user_id AND c.tenant_id = _tenant_id
  JOIN public.external_events e ON e.external_calendar_id = c.id
  WHERE e.start_time < _to AND e.end_time > _from

  UNION ALL

  SELECT m.email,
         (lr.start_date::timestamp AT TIME ZONE 'Europe/Berlin'),
         ((lr.end_date + 1)::timestamp AT TIME ZONE 'Europe/Berlin'),
         'abwesenheit'::text
  FROM members m
  JOIN public.leave_requests lr ON lr.user_id = m.user_id
  WHERE lower(lr.status::text) NOT IN ('rejected', 'cancelled')
    AND lr.start_date <= (_to AT TIME ZONE 'Europe/Berlin')::date
    AND lr.end_date >= (_from AT TIME ZONE 'Europe/Berlin')::date
    AND EXISTS (
      SELECT 1 FROM public.user_tenant_memberships lm
      WHERE lm.user_id = lr.user_id
        AND lm.tenant_id = _tenant_id
        AND lm.is_active
    );
END;
$$;

CREATE OR REPLACE FUNCTION "public"."get_case_files_with_counts"("p_tenant_id" "uuid") RETURNS TABLE("id" "uuid", "user_id" "uuid", "tenant_id" "uuid", "title" "text", "description" "text", "case_type" "text", "case_scale" "text", "status" "text", "priority" "text", "reference_number" "text", "start_date" "date", "target_date" "date", "tags" "text"[], "is_private" boolean, "visibility" "text", "current_status_note" "text", "current_status_updated_at" timestamp with time zone, "risks_and_opportunities" "jsonb", "assigned_to" "uuid", "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "processing_status" "text", "processing_statuses" "text"[], "contacts_count" integer, "documents_count" integer, "tasks_count" integer, "appointments_count" integer, "letters_count" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_tenant_member(p_tenant_id, v_user_id) then
    raise exception 'No tenant access';
  end if;

  return query
  with base_case_files as (
    select
      cf.id,
      cf.user_id,
      cf.tenant_id,
      cf.title,
      cf.description,
      cf.case_type,
      cf.case_scale,
      cf.status,
      cf.priority,
      cf.reference_number,
      cf.start_date,
      cf.target_date,
      cf.tags,
      cf.is_private,
      cf.visibility,
      cf.current_status_note,
      cf.current_status_updated_at,
      cf.risks_and_opportunities,
      cf.assigned_to,
      cf.created_at,
      cf.updated_at,
      cf.processing_status,
      cf.processing_statuses
    from case_files cf
    where cf.tenant_id = p_tenant_id
      and (
        cf.visibility = 'public'
        or cf.user_id = v_user_id
        or cf.assigned_to = v_user_id
        or exists (
          select 1 from case_file_participants cfp
          where cfp.case_file_id = cf.id
            and cfp.user_id = v_user_id
        )
      )
  ),
  contact_counts as (
    select case_file_id, count(*)::int as total
    from case_file_contacts
    where case_file_id in (select bcf.id from base_case_files bcf)
    group by case_file_id
  ),
  document_counts as (
    select case_file_id, count(*)::int as total
    from case_file_documents
    where case_file_id in (select bcf.id from base_case_files bcf)
    group by case_file_id
  ),
  task_counts as (
    select case_file_id, count(*)::int as total
    from case_file_tasks
    where case_file_id in (select bcf.id from base_case_files bcf)
    group by case_file_id
  ),
  appointment_counts as (
    select case_file_id, count(*)::int as total
    from case_file_appointments
    where case_file_id in (select bcf.id from base_case_files bcf)
    group by case_file_id
  ),
  letter_counts as (
    select case_file_id, count(*)::int as total
    from case_file_letters
    where case_file_id in (select bcf.id from base_case_files bcf)
    group by case_file_id
  )
  select
    bcf.id,
    bcf.user_id,
    bcf.tenant_id,
    bcf.title,
    bcf.description,
    bcf.case_type,
    bcf.case_scale,
    bcf.status,
    bcf.priority,
    bcf.reference_number,
    bcf.start_date,
    bcf.target_date,
    bcf.tags,
    bcf.is_private,
    bcf.visibility,
    bcf.current_status_note,
    bcf.current_status_updated_at,
    bcf.risks_and_opportunities,
    bcf.assigned_to,
    bcf.created_at,
    bcf.updated_at,
    bcf.processing_status,
    bcf.processing_statuses,
    coalesce(cc.total, 0) as contacts_count,
    coalesce(dc.total, 0) as documents_count,
    coalesce(tc.total, 0) as tasks_count,
    coalesce(ac.total, 0) as appointments_count,
    coalesce(lc.total, 0) as letters_count
  from base_case_files bcf
  left join contact_counts cc on cc.case_file_id = bcf.id
  left join document_counts dc on dc.case_file_id = bcf.id
  left join task_counts tc on tc.case_file_id = bcf.id
  left join appointment_counts ac on ac.case_file_id = bcf.id
  left join letter_counts lc on lc.case_file_id = bcf.id
  order by bcf.updated_at desc;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."complete_appointment_briefing"("_appointment_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE a public.appointments;
BEGIN
  SELECT * INTO a FROM public.appointments WHERE id = _appointment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not found'; END IF;
  IF a.briefing_status <> 'approved' THEN RAISE EXCEPTION 'Briefing ist nicht freigegeben'; END IF;
  IF NOT public.is_tenant_member(a.tenant_id, auth.uid()) THEN
    RAISE EXCEPTION 'Keine Berechtigung';
  END IF;
  UPDATE public.appointments SET briefing_status = 'completed' WHERE id = a.id;
  IF a.briefing_task_id IS NOT NULL THEN
    UPDATE public.tasks SET status = 'completed', next_action = NULL WHERE id = a.briefing_task_id AND status <> 'completed';
    PERFORM public._briefing_task_event(a.briefing_task_id, 'Termin nachbereitet – Briefing abgeschlossen');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION "public"."create_briefing_follow_up_task"("_appointment_id" "uuid", "_title" "text", "_assignee" "uuid" DEFAULT NULL::"uuid", "_due" "date" DEFAULT NULL::"date", "_description" "text" DEFAULT NULL::"text", "_priority" "text" DEFAULT 'medium'::"text", "_feedback_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE a public.appointments; v_task uuid := gen_random_uuid(); v_owner uuid;
BEGIN
  IF COALESCE(btrim(_title),'') = '' THEN RAISE EXCEPTION 'Titel fehlt'; END IF;
  IF _priority NOT IN ('low','medium','high') THEN RAISE EXCEPTION 'invalid priority'; END IF;
  SELECT * INTO a FROM public.appointments WHERE id = _appointment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not found'; END IF;
  IF NOT public.is_tenant_member(a.tenant_id, auth.uid()) THEN
    RAISE EXCEPTION 'Keine Berechtigung';
  END IF;
  v_owner := COALESCE(_assignee, auth.uid());
  IF NOT public.is_tenant_member(a.tenant_id, v_owner) THEN
    RAISE EXCEPTION 'Person gehört nicht zum Büro';
  END IF;
  INSERT INTO public.tasks(id, user_id, tenant_id, title, description, assigned_to, status, priority, category, due_date,
    ball_owner, ball_assignee_id, next_action, next_action_due, source_type, source_id, timeline)
  VALUES (v_task, auth.uid(), a.tenant_id, btrim(_title), COALESCE(_description, 'Folgeaufgabe aus Termin: ' || a.title),
    v_owner::text, 'todo', _priority, 'personal', _due, 'office', v_owner, btrim(_title), _due,
    'appointment_briefing_followup', a.id,
    jsonb_build_array(jsonb_build_object('id', gen_random_uuid()::text, 'type','system','at', now(),
      'actorName', COALESCE((SELECT display_name FROM public.profiles WHERE user_id = auth.uid() LIMIT 1), 'System'),
      'text', 'Folgeaufgabe aus Termin „' || a.title || '“ angelegt')));
  IF _feedback_id IS NOT NULL THEN
    UPDATE public.appointment_feedback SET has_tasks = true, updated_at = now() WHERE id = _feedback_id AND appointment_id = a.id;
  END IF;
  RETURN v_task;
END $$;

CREATE OR REPLACE FUNCTION "public"."confirm_poll_winner"("_poll_id" "uuid", "_slot_id" "uuid") RETURNS TABLE("appointment_id" "uuid", "slot_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_poll public.appointment_polls;
  v_slot public.poll_time_slots;
  v_tenant_id uuid;
  v_appointment_id uuid;
  v_subject text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Nicht authentifiziert';
  END IF;

  SELECT * INTO v_poll
  FROM public.appointment_polls
  WHERE id = _poll_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Terminabstimmung nicht gefunden';
  END IF;

  IF v_poll.user_id <> auth.uid() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Nur die erstellende Person darf den Termin übernehmen';
  END IF;

  v_tenant_id := v_poll.tenant_id;
  IF v_tenant_id IS NULL THEN
    SELECT p.tenant_id INTO v_tenant_id FROM public.profiles p WHERE p.user_id = auth.uid() LIMIT 1;
  END IF;
  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Kein Mandant für den Termin gefunden';
  END IF;

  -- Ausgeschiedene Mitarbeiter dürfen auch als Ersteller keinen Termin mehr
  -- erzeugen: die Mitgliedschaft muss aktuell aktiv sein.
  IF NOT public.is_tenant_member(v_tenant_id, auth.uid()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Nur aktive Mitglieder des Büros dürfen den Termin übernehmen';
  END IF;

  -- Der Slot muss zur Abstimmung gehören – auch dann, wenn der Termin schon
  -- übernommen wurde. Sonst würde eine fremde Slot-ID stillschweigend als
  -- bereits gespeicherte Auswahl durchgehen.
  SELECT * INTO v_slot
  FROM public.poll_time_slots
  WHERE id = _slot_id AND poll_id = _poll_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Zeitslot gehört nicht zu dieser Abstimmung';
  END IF;

  -- Bereits übernommen: unveränderten Stand inklusive echtem Slot zurückgeben.
  IF v_poll.confirmed_appointment_id IS NOT NULL THEN
    RETURN QUERY SELECT v_poll.confirmed_appointment_id, v_poll.confirmed_slot_id;
    RETURN;
  END IF;

  v_subject := coalesce(nullif(btrim(v_poll.title), ''), 'Abgestimmter Termin');

  INSERT INTO public.appointments (
    user_id, tenant_id, poll_id, title, description,
    start_time, end_time, category, status, priority
  ) VALUES (
    v_poll.user_id, v_tenant_id, v_poll.id,
    v_subject,
    v_poll.description,
    v_slot.start_time, v_slot.end_time,
    'meeting', 'confirmed', 'high'
  )
  RETURNING id INTO v_appointment_id;

  -- Externe Teilnehmende werden Gäste des Termins; der Gast-Trigger vergibt
  -- Antworttoken. Der Existenztest hält Dubletten auf und vermeidet die
  -- Mehrdeutigkeit der Ausgabespalte appointment_id in ON CONFLICT.
  INSERT INTO public.appointment_guests (appointment_id, tenant_id, name, email, status)
  SELECT v_appointment_id,
         v_tenant_id,
         coalesce(nullif(btrim(pp.name), ''), lower(btrim(pp.email))),
         lower(btrim(pp.email)),
         'pending'
  FROM public.poll_participants pp
  WHERE pp.poll_id = v_poll.id
    AND pp.is_external
    AND btrim(pp.email) <> ''
    AND NOT EXISTS (
      SELECT 1 FROM public.appointment_guests g
      WHERE g.appointment_id = v_appointment_id
        AND lower(g.email) = lower(btrim(pp.email))
    );

  IF EXISTS (
    SELECT 1 FROM public.appointment_guests g
    WHERE g.appointment_id = v_appointment_id
  ) THEN
    UPDATE public.appointments SET has_external_guests = true WHERE id = v_appointment_id;
  END IF;

  UPDATE public.appointment_polls
  SET status = 'completed',
      confirmed_slot_id = v_slot.id,
      confirmed_appointment_id = v_appointment_id,
      updated_at = now()
  WHERE id = v_poll.id;

  PERFORM public.create_notification(
    v_poll.user_id,
    'appointment_reminder',
    'Termin aus Abstimmung übernommen',
    'Der abgestimmte Termin "' || v_subject || '" wurde im Kalender angelegt.',
    jsonb_build_object('poll_id', v_poll.id, 'appointment_id', v_appointment_id),
    'medium',
    v_tenant_id
  );

  RETURN QUERY SELECT v_appointment_id, v_slot.id;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."create_default_checklist_items"("planning_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.event_plannings ep
    JOIN public.user_tenant_memberships utm
      ON utm.tenant_id = ep.tenant_id AND utm.user_id = auth.uid() AND utm.is_active = true
    WHERE ep.id = planning_id AND public.is_tenant_member(ep.tenant_id, auth.uid())
      AND (
        ep.user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.event_planning_collaborators epc
          WHERE epc.event_planning_id = ep.id AND epc.user_id = auth.uid() AND epc.can_edit = true
        )
      )
  ) THEN
    RAISE EXCEPTION 'Keine Berechtigung für diese Planung' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.event_planning_checklist_items (event_planning_id, title, order_index) VALUES
    (planning_id, 'Social Media geplant', 0),
    (planning_id, 'Begleitung erwünscht', 1),
    (planning_id, 'Information an Kreisverband', 2),
    (planning_id, 'Information an Gemeinderatsfraktion', 3),
    (planning_id, 'Information an Abgeordnete', 4),
    (planning_id, 'Pressemitteilung vorbereitet', 5),
    (planning_id, 'Technik überprüft', 6),
    (planning_id, 'Catering organisiert', 7),
    (planning_id, 'Einladungen verschickt', 8),
    (planning_id, 'Nachbereitung geplant', 9);
END;
$$;

CREATE OR REPLACE FUNCTION "public"."execute_archive_sick_days"("p_tenant_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_affected_count INTEGER := 0;
  v_prev_year INTEGER := EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER - 1;
BEGIN
  PERFORM private.assert_office_routine_admin(p_tenant_id);
  -- Update employee_yearly_stats with sick days
  UPDATE employee_yearly_stats eys
  SET sick_days_count = COALESCE((
    SELECT COUNT(*) FROM sick_days sd
    WHERE sd.user_id = eys.user_id
    AND EXTRACT(YEAR FROM sd.sick_date) = v_prev_year
  ), 0)::INTEGER,
  updated_at = now()
  WHERE year = v_prev_year
  AND user_id IN (
    SELECT es.user_id FROM employee_settings es
    WHERE public.is_tenant_member(p_tenant_id, es.user_id) AND es.admin_id IN (
      SELECT user_id FROM user_tenant_memberships
      WHERE tenant_id = p_tenant_id
    )
  );

  GET DIAGNOSTICS v_affected_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', true,
    'affected_employees', v_affected_count,
    'archived_year', v_prev_year,
    'message', 'Krankentage wurden archiviert'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.execute_expire_carry_over(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_affected_count INTEGER := 0;
  v_year INTEGER := EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER;
  emp RECORD;
BEGIN
  PERFORM private.assert_office_routine_admin(p_tenant_id);
  FOR emp IN
    SELECT es.user_id,
           es.carry_over_days,
           public.leave_carry_over_expiry(es.user_id, v_year) AS expiry
    FROM employee_settings es
    WHERE es.carry_over_days > 0
      AND public.is_tenant_member(p_tenant_id, es.user_id) AND es.admin_id IN (
        SELECT user_id FROM user_tenant_memberships
        WHERE tenant_id = p_tenant_id AND is_active = true
      )
  LOOP
    CONTINUE WHEN CURRENT_DATE <= emp.expiry;

    INSERT INTO vacation_history (user_id, year, expired_days, notes)
    VALUES (emp.user_id, v_year - 1, emp.carry_over_days,
            'Resturlaub verfallen am ' || to_char(emp.expiry + 1, 'DD.MM.YYYY') || '.')
    ON CONFLICT (user_id, year)
    DO UPDATE SET
      expired_days = vacation_history.expired_days + EXCLUDED.expired_days,
      updated_at = now();

    UPDATE employee_settings
    SET carry_over_days = 0,
        carry_over_expires_at = NULL,
        updated_at = now()
    WHERE user_id = emp.user_id;

    INSERT INTO employee_yearly_stats (
      user_id, year, annual_vacation_days, used_vacation_days,
      carry_over_days, carry_over_expired_days, carry_over_expires_at, sick_days_count
    )
    SELECT
      es.user_id,
      v_year,
      es.annual_vacation_days,
      public.leave_counted_days_in_year(p_tenant_id, es.user_id, v_year),
      0,
      emp.carry_over_days,
      emp.expiry,
      COALESCE((SELECT COUNT(*) FROM sick_days sd
                WHERE sd.user_id = es.user_id
                AND EXTRACT(YEAR FROM sd.sick_date) = v_year), 0)::INTEGER
    FROM employee_settings es
    WHERE es.user_id = emp.user_id
    ON CONFLICT (user_id, year) DO UPDATE SET
      carry_over_days = 0,
      carry_over_expired_days = GREATEST(employee_yearly_stats.carry_over_expired_days, EXCLUDED.carry_over_expired_days),
      carry_over_expires_at = EXCLUDED.carry_over_expires_at,
      updated_at = now();

    v_affected_count := v_affected_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'affected_employees', v_affected_count,
    'message', 'Abgelaufener Resturlaub wurde übertragen'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.execute_reset_vacation_days(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_affected_count INTEGER := 0;
  v_year INTEGER := EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER;
  v_prev_year INTEGER := v_year - 1;
BEGIN
  PERFORM private.assert_office_routine_admin(p_tenant_id);
  INSERT INTO employee_yearly_stats (user_id, year, annual_vacation_days, used_vacation_days, carry_over_days, sick_days_count)
  SELECT
    es.user_id,
    v_prev_year,
    es.annual_vacation_days,
    public.leave_counted_days_in_year(p_tenant_id, es.user_id, v_prev_year),
    es.carry_over_days,
    COALESCE((SELECT COUNT(*) FROM sick_days sd
              WHERE sd.user_id = es.user_id
              AND EXTRACT(YEAR FROM sd.sick_date) = v_prev_year), 0)::INTEGER
  FROM employee_settings es
  WHERE public.is_tenant_member(p_tenant_id, es.user_id) AND es.admin_id IN (
    SELECT user_id FROM user_tenant_memberships
    WHERE tenant_id = p_tenant_id AND is_active = true
  )
  ON CONFLICT (user_id, year) DO UPDATE SET
    used_vacation_days = EXCLUDED.used_vacation_days,
    sick_days_count = EXCLUDED.sick_days_count,
    updated_at = now();

  GET DIAGNOSTICS v_affected_count = ROW_COUNT;

  UPDATE employee_settings es
  SET carry_over_days = GREATEST(0,
      es.annual_vacation_days - public.leave_counted_days_in_year(p_tenant_id, es.user_id, v_prev_year)
    ),
    updated_at = now()
  WHERE public.is_tenant_member(p_tenant_id, es.user_id) AND es.admin_id IN (
    SELECT user_id FROM user_tenant_memberships
    WHERE tenant_id = p_tenant_id
  );

  RETURN jsonb_build_object(
    'success', true,
    'affected_employees', v_affected_count,
    'archived_year', v_prev_year,
    'new_year', v_year,
    'message', 'Urlaubstage wurden zurückgesetzt und archiviert'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_current_year_stats(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_affected_count INTEGER := 0;
  v_year INTEGER := EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER;
BEGIN
  PERFORM private.assert_office_routine_admin(p_tenant_id);
  INSERT INTO employee_yearly_stats (
    user_id, year, annual_vacation_days, used_vacation_days,
    carry_over_days, carry_over_expired_days, carry_over_expires_at, sick_days_count
  )
  SELECT
    es.user_id,
    v_year,
    es.annual_vacation_days,
    public.leave_counted_days_in_year(p_tenant_id, es.user_id, v_year),
    public.leave_carry_over_valid_days(es.user_id, v_year, CURRENT_DATE),
    public.leave_carry_over_expired_days(es.user_id, v_year, CURRENT_DATE),
    public.leave_carry_over_expiry(es.user_id, v_year),
    COALESCE((SELECT COUNT(*) FROM sick_days sd
              WHERE sd.user_id = es.user_id
              AND EXTRACT(YEAR FROM sd.sick_date) = v_year), 0)::INTEGER
  FROM employee_settings es
  WHERE public.is_tenant_member(p_tenant_id, es.user_id) AND es.admin_id IN (
    SELECT user_id FROM user_tenant_memberships
    WHERE tenant_id = p_tenant_id AND is_active = true
  )
  ON CONFLICT (user_id, year) DO UPDATE SET
    annual_vacation_days = EXCLUDED.annual_vacation_days,
    used_vacation_days = EXCLUDED.used_vacation_days,
    carry_over_days = EXCLUDED.carry_over_days,
    carry_over_expired_days = EXCLUDED.carry_over_expired_days,
    carry_over_expires_at = EXCLUDED.carry_over_expires_at,
    sick_days_count = EXCLUDED.sick_days_count,
    updated_at = now();

  GET DIAGNOSTICS v_affected_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', true,
    'affected_employees', v_affected_count,
    'year', v_year,
    'message', 'Jahresstatistik wurde erstellt'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_yearly_stats_for_year(p_tenant_id uuid, p_year integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_affected INTEGER := 0;
  v_start_date DATE;
  v_end_date DATE;
  v_as_of DATE;
  v_carry_over_updated INTEGER := 0;
BEGIN
  PERFORM private.assert_office_routine_admin(p_tenant_id);
  IF p_year IS NULL THEN
    RAISE EXCEPTION 'Jahr fehlt' USING ERRCODE = '22023';
  END IF;

  v_start_date := make_date(p_year, 1, 1);
  v_end_date := make_date(p_year, 12, 31);
  v_as_of := LEAST(CURRENT_DATE, v_end_date);

  WITH tenant_users AS (
    SELECT utm.user_id
    FROM user_tenant_memberships utm
    WHERE utm.tenant_id = p_tenant_id
      AND utm.is_active = true
  ),
  employee_data AS (
    SELECT
      es.user_id,
      es.annual_vacation_days,
      public.leave_counted_days_in_year(p_tenant_id, es.user_id, p_year) AS used_vacation,
      public.leave_carry_over_valid_days(es.user_id, p_year, v_as_of) AS valid_carry_over,
      public.leave_carry_over_expired_days(es.user_id, p_year, v_as_of) AS expired_carry_over,
      public.leave_carry_over_expiry(es.user_id, p_year) AS carry_over_expiry,
      COALESCE((
        SELECT COUNT(*)
        FROM sick_days sd
        WHERE sd.user_id = es.user_id
          AND sd.sick_date >= v_start_date
          AND sd.sick_date <= v_end_date
      ), 0)::INTEGER AS sick_count
    FROM employee_settings es
    WHERE es.user_id IN (SELECT user_id FROM tenant_users)
  )
  INSERT INTO employee_yearly_stats (
    user_id,
    year,
    annual_vacation_days,
    used_vacation_days,
    carry_over_days,
    carry_over_expired_days,
    carry_over_expires_at,
    sick_days_count
  )
  SELECT
    ed.user_id,
    p_year,
    ed.annual_vacation_days,
    ed.used_vacation,
    ed.valid_carry_over,
    ed.expired_carry_over,
    ed.carry_over_expiry,
    ed.sick_count
  FROM employee_data ed
  ON CONFLICT (user_id, year) DO UPDATE SET
    annual_vacation_days = EXCLUDED.annual_vacation_days,
    used_vacation_days = EXCLUDED.used_vacation_days,
    carry_over_days = EXCLUDED.carry_over_days,
    carry_over_expired_days = EXCLUDED.carry_over_expired_days,
    carry_over_expires_at = EXCLUDED.carry_over_expires_at,
    sick_days_count = EXCLUDED.sick_days_count,
    updated_at = now();

  GET DIAGNOSTICS v_affected = ROW_COUNT;

  UPDATE employee_settings es
  SET carry_over_days = GREATEST(0, eys.annual_vacation_days - eys.used_vacation_days)
  FROM employee_yearly_stats eys
  WHERE eys.user_id = es.user_id
    AND eys.year = p_year
    AND es.user_id IN (
      SELECT user_id FROM user_tenant_memberships
      WHERE tenant_id = p_tenant_id AND is_active = true
    );

  GET DIAGNOSTICS v_carry_over_updated = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', true,
    'year', p_year,
    'affected_employees', v_affected,
    'carry_over_updated', v_carry_over_updated
  );
END;
$$;

-- Personalakten bleiben für ausdrücklich zugewiesene Vorgesetzte im gemeinsamen Büro erreichbar.
create or replace function public.is_admin_of(employee uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select exists (
    select 1 from public.employee_settings es
    where es.user_id = employee and es.admin_id = auth.uid()
      and exists (select 1 from unnest(public.get_user_tenant_ids(auth.uid())) as office(id)
        where public.is_tenant_member(office.id, employee))
  )
$$;

CREATE OR REPLACE FUNCTION "public"."can_view_event_planning"("_planning_id" "uuid", "_user_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Check if user is in the same tenant as the planning and has access
  RETURN EXISTS (
    SELECT 1
    FROM event_plannings ep
    WHERE ep.id = _planning_id
    AND public.is_tenant_member(ep.tenant_id, _user_id)
    AND (
      ep.user_id = _user_id OR
      NOT ep.is_private OR
      EXISTS (
        SELECT 1
        FROM event_planning_collaborators epc
        WHERE epc.event_planning_id = ep.id
        AND epc.user_id = _user_id
      )
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION "public"."can_access_knowledge_document"("_document_id" "uuid", "_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT (_user_id=auth.uid() OR auth.role()='service_role') AND EXISTS(
    SELECT 1 FROM knowledge_documents d
    WHERE d.id=_document_id AND public.is_tenant_member(d.tenant_id, _user_id)
    AND (d.created_by=_user_id OR d.is_published OR EXISTS(SELECT 1 FROM knowledge_document_permissions p
      WHERE p.document_id=d.id AND p.user_id=_user_id))
  );
$$;

CREATE OR REPLACE FUNCTION "public"."can_edit_knowledge_document"("_document_id" "uuid", "_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT (_user_id=auth.uid() OR auth.role()='service_role') AND EXISTS(
    SELECT 1 FROM knowledge_documents d
    WHERE d.id=_document_id AND public.is_tenant_member(d.tenant_id, _user_id)
    AND (d.created_by=_user_id OR (NOT coalesce(d.is_locked,false) AND EXISTS(SELECT 1 FROM knowledge_document_permissions p
      WHERE p.document_id=d.id AND p.user_id=_user_id AND p.permission_type='edit')))
  );
$$;
