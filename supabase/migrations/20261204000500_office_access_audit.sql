-- Platform administration is independent of permission to use office data.
-- Compatibility defaults apply only to the existing office action catalog.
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
  elsif (target_type = 'buero' and _action_key not in (
       'knowledge.write', 'knowledge.manage', 'knowledge.verify', 'letter.send', 'letter.delete',
       'decision.archive', 'case.close', 'workflow.execute_manual', 'contact.delete', 'tenant.invite_user'
     )) or (target_type = 'fraktion' and cardinality(public.fraktion_action_roles(_action_key)) = 0) then
    is_allowed := false;
    source := 'default';
    reason := 'Aktion ist für diesen Mandantentyp nicht freigegeben.';
  elsif not public.tenant_role_matches_type(member_role, target_type) then
    is_allowed := false;
    reason := 'Keine gültige aktive Mitgliedschaft im Zielmandanten.';
  else
    select p.allowed_roles into allowed from public.action_permissions p
    where p.tenant_id = _tenant_id and p.action_key = _action_key;
    if allowed is null then
      is_allowed := target_type = 'buero';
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

-- RLS authorizes the profile's actual office. A shared membership elsewhere
-- does not authorize reading the row. The account can still read its own profile.
drop policy if exists "Superadmin can view all profiles" on public.profiles;

alter policy "Users can view profiles in their tenant" on public.profiles to authenticated
  using (user_id = auth.uid() or (
    public.is_tenant_member(tenant_id, auth.uid())
    and public.is_tenant_member(tenant_id, user_id)
  ));

alter policy "Users can insert their own profile" on public.profiles to authenticated
  with check (user_id = auth.uid() and public.is_tenant_member(tenant_id, auth.uid()));

create function private.prevent_profile_tenant_change()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if new.tenant_id is distinct from old.tenant_id then
    raise exception 'Die Bürozuordnung eines Profils darf nicht geändert werden' using errcode = '42501';
  end if;
  return new;
end
$$;
revoke all on function private.prevent_profile_tenant_change() from public, anon, authenticated;
create trigger prevent_profile_tenant_change before update of tenant_id on public.profiles
  for each row execute function private.prevent_profile_tenant_change();

-- The legacy collaboration UI remains an office-to-office path. The table
-- carries two endpoint IDs and was outside the generic tenant_id policy.
create policy office_collaboration_endpoints on public.tenant_collaborations
  as restrictive for all to authenticated
  using (tenant_a_id <> tenant_b_id
    and private.legacy_office_tenant(tenant_a_id) and private.legacy_office_tenant(tenant_b_id))
  with check (tenant_a_id <> tenant_b_id
    and private.legacy_office_tenant(tenant_a_id) and private.legacy_office_tenant(tenant_b_id));

-- Break the tenants policy's dependency on the membership-list RPC so the RPC
-- can use RLS. Trusted server routines can still resolve their target accounts.
alter policy "Users can view tenants they belong to" on public.tenants
  using (public.is_tenant_member(id, auth.uid()));

create or replace function public.get_user_tenant_ids(_user_id uuid)
returns uuid[] language sql stable security invoker set search_path = pg_catalog as $$
  select array_agg(m.tenant_id)
  from public.user_tenant_memberships m
  join public.tenants t on t.id = m.tenant_id
  where (_user_id = auth.uid() or current_user in ('postgres', 'supabase_admin', 'service_role'))
    and m.user_id = _user_id and m.is_active and t.is_active and t.tenant_type = 'buero'
    and public.tenant_role_matches_type(m.role, t.tenant_type)
$$;

-- Permission explanations, masked reads and the write trigger share local membership.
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
    member_role := public.active_tenant_role_internal(_user_id, _tenant_id);
    IF member_role IS NULL THEN
      RETURN jsonb_build_object(
        'can_read', false, 'can_write', false, 'read_mode', null, 'source', 'membership', 'role', NULL,
        'reason', 'Keine aktive Mitgliedschaft in diesem Büro.');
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

CREATE OR REPLACE FUNCTION "public"."field_read_rule"("_tenant" "uuid", "_table" "text", "_column" "text") RETURNS "text"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE member_role text; setting record;
BEGIN
  IF coalesce(auth.role(),'')='service_role' THEN RETURN 'allow'; END IF;
  IF NOT public.is_tenant_member(_tenant, auth.uid()) THEN RETURN 'record'; END IF;
  member_role := public.active_tenant_role_internal(auth.uid(), _tenant);
  IF member_role IS NULL THEN RETURN 'record'; END IF;
  SELECT can_read,read_mode INTO setting FROM field_permissions WHERE tenant_id=_tenant AND table_name=_table AND column_name=_column AND role::text=member_role;
  IF NOT FOUND OR setting.can_read THEN RETURN 'allow'; END IF;
  RETURN setting.read_mode;
END $$;

CREATE OR REPLACE FUNCTION "public"."field_row_visible"("_tenant" "uuid", "_table" "text") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE member_role text;
BEGIN
  IF coalesce(auth.role(),'')='service_role' THEN RETURN true; END IF;
  IF NOT public.is_tenant_member(_tenant, auth.uid()) THEN RETURN false; END IF;
  member_role := public.active_tenant_role_internal(auth.uid(), _tenant);
  IF member_role IS NULL THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM field_permissions WHERE tenant_id=_tenant AND table_name=_table AND role::text=member_role AND NOT can_read AND column_name=ANY(CASE WHEN _table='contacts' THEN ARRAY['phone','email','notes','email_2','email_3','mobile_phone','business_phone'] ELSE ARRAY['content','content_html'] END) AND read_mode='record') THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM field_permissions WHERE tenant_id=_tenant AND table_name=_table AND role::text=member_role AND NOT can_read AND column_name=ANY(CASE WHEN _table='contacts' THEN ARRAY['phone','email','notes','email_2','email_3','mobile_phone','business_phone'] ELSE ARRAY['content','content_html'] END)) THEN
    RETURN current_setting('app.secured_field_read',true)=_table;
  END IF;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION "public"."enforce_configured_field_writes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE permission record; member_role text; before_row jsonb:=to_jsonb(OLD); after_row jsonb:=to_jsonb(NEW);
BEGIN
  IF coalesce(auth.role(),'')='service_role' OR (auth.uid() IS NULL AND session_user IN ('postgres','supabase_admin')) THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND before_row->'tenant_id' IS DISTINCT FROM after_row->'tenant_id' THEN RAISE EXCEPTION 'Bürozuordnung darf nicht geändert werden' USING ERRCODE='42501'; END IF;
  member_role := public.active_tenant_role_internal(auth.uid(), (after_row->>'tenant_id')::uuid);
  FOR permission IN SELECT column_name FROM field_permissions WHERE tenant_id=(after_row->>'tenant_id')::uuid AND role::text=member_role AND table_name=TG_TABLE_NAME AND NOT can_write LOOP
    IF permission.column_name IN ('phone','email','notes','email_2','email_3','mobile_phone','business_phone','content','content_html') AND after_row->permission.column_name IS DISTINCT FROM before_row->permission.column_name THEN
      IF TG_OP='INSERT' AND coalesce(after_row->>permission.column_name,'')='' THEN CONTINUE; END IF;
      RAISE EXCEPTION 'Schreibzugriff auf dieses Feld ist gesperrt' USING ERRCODE='42501';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;

-- Keep all existing badge contexts and count rows through their ordinary RLS.
create function public.get_my_work_new_counts(p_user_id uuid, p_tenant_id uuid, p_contexts text[] default null)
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
     or not public.is_tenant_member(p_tenant_id, auth.uid()) then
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

-- A client from before this migration can only resolve a single office.
create or replace function public.get_my_work_new_counts(p_user_id uuid, p_contexts text[] default null)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog as $$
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
  return public.get_my_work_new_counts(p_user_id, offices[1], p_contexts);
end
$$;

revoke all on function public.get_my_work_new_counts(uuid, text[]) from public, anon, service_role;
revoke all on function public.get_my_work_new_counts(uuid, uuid, text[]) from public, anon, service_role;
grant execute on function public.get_my_work_new_counts(uuid, text[]) to authenticated;
grant execute on function public.get_my_work_new_counts(uuid, uuid, text[]) to authenticated;

-- A settings failure rolls back the faction, including its initial action rules.
create function public.provision_fraktion_tenant(
  p_name text, p_description text, p_settings jsonb, p_app_settings jsonb
)
returns uuid language plpgsql security invoker set search_path = pg_catalog as $$
declare
  faction_id uuid;
begin
  if nullif(btrim(p_name), '') is null or jsonb_typeof(p_app_settings) is distinct from 'array' then
    raise exception 'Fraktionsname und Grundeinstellungen sind erforderlich' using errcode = '22023';
  end if;
  if jsonb_array_length(p_app_settings) = 0 then
    raise exception 'Fraktionsgrundeinstellungen fehlen' using errcode = '22023';
  end if;

  insert into public.tenants (name, description, settings, is_active, tenant_type)
  values (btrim(p_name), p_description, coalesce(p_settings, '{}'::jsonb), true, 'fraktion')
  returning id into faction_id;

  insert into public.app_settings (tenant_id, setting_key, setting_value)
  select faction_id, item.setting_key, item.setting_value
  from jsonb_to_recordset(p_app_settings) as item(setting_key text, setting_value text);

  return faction_id;
end
$$;
revoke all on function public.provision_fraktion_tenant(text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.provision_fraktion_tenant(text, text, jsonb, jsonb) to service_role;
