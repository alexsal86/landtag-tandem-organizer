-- Explizite Mandantenauswahl für Entscheidungen.
--
-- Die bisherigen Entscheidungs-RPCs nehmen nur eine Entscheidungs-, Antwort- oder
-- Auftrags-ID. Die Mandantengrenze steckt dann allein in der ID und in
-- can_access_decision. Für die Oberfläche ist damit nicht sichtbar, welcher
-- Mandant ausgewählt wurde; ein versehentlich offener Kontext kann eine fremde,
-- aber für die Person sichtbare Entscheidung treffen.
--
-- Diese Migration ergänzt tenant-pflichtige Überladungen. Jede Überladung prüft
-- zuerst die aktive Mitgliedschaft im gewählten Mandanten und danach, ob die
-- Entscheidung tatsächlich zu diesem Mandanten gehört. Die alten Überladungen
-- bleiben als interne Implementierung erhalten, verlieren aber die Ausführungs-
-- rechte für authenticated, damit kein Aufruf die Prüfung umgehen kann.
--
-- 1. Zentrale Prüfungen.

create or replace function public.decision_tenant_guard(_decision_id uuid, _tenant_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  if _tenant_id is null or not public.is_tenant_member(_tenant_id, auth.uid()) then
    raise exception 'Keine Mitgliedschaft im gewählten Mandanten.' using errcode = '42501';
  end if;

  if _decision_id is null or not exists (
    select 1
    from public.task_decisions d
    where d.id = _decision_id
      and d.tenant_id = _tenant_id
  ) then
    raise exception 'Die Entscheidung gehört nicht zum gewählten Mandanten.' using errcode = '42501';
  end if;
end;
$$;

alter function public.decision_tenant_guard(uuid, uuid) owner to postgres;
revoke all on function public.decision_tenant_guard(uuid, uuid) from public, anon, authenticated;

create or replace function public.decision_response_tenant_guard(_response_id uuid, _tenant_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision_id uuid;
begin
  select r.decision_id into v_decision_id
  from public.task_decision_responses r
  where r.id = _response_id;

  if v_decision_id is null then
    raise exception 'Diese Antwort existiert nicht.' using errcode = '22023';
  end if;

  perform public.decision_tenant_guard(v_decision_id, _tenant_id);
end;
$$;

alter function public.decision_response_tenant_guard(uuid, uuid) owner to postgres;
revoke all on function public.decision_response_tenant_guard(uuid, uuid) from public, anon, authenticated;

create or replace function public.decision_follow_up_job_tenant_guard(_job_id uuid, _tenant_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision_id uuid;
begin
  select j.decision_id into v_decision_id
  from public.decision_follow_up_jobs j
  where j.id = _job_id;

  if v_decision_id is null then
    raise exception 'Dieser Folgeaktions-Auftrag existiert nicht.' using errcode = '22023';
  end if;

  perform public.decision_tenant_guard(v_decision_id, _tenant_id);
end;
$$;

alter function public.decision_follow_up_job_tenant_guard(uuid, uuid) owner to postgres;
revoke all on function public.decision_follow_up_job_tenant_guard(uuid, uuid) from public, anon, authenticated;

-- 2. Lesende Entscheidungsfunktionen.

create or replace function public.get_my_work_decisions(p_user_id uuid, p_tenant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_result jsonb;
  v_decisions jsonb;
  v_profiles jsonb;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;
  if p_user_id is distinct from auth.uid()
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Nur die eigenen Entscheidungen dürfen gelesen werden.' using errcode = '42501';
  end if;
  if p_tenant_id is null or not public.is_tenant_member(p_tenant_id, p_user_id) then
    raise exception 'Keine Mitgliedschaft im gewählten Mandanten.' using errcode = '42501';
  end if;

  -- Die bestehende, geprüfte Sicht liefert ausschließlich eigene, öffentliche
  -- oder zugewiesene Entscheidungen. Die Mandantenauswahl entfernt daraus
  -- zusätzlich alles, was nicht zur aktiven Entscheidung gehört.
  v_result := public.get_my_work_decisions(p_user_id);

  select coalesce(jsonb_agg(item order by item->>'created_at' desc, item->>'id'), '[]'::jsonb)
  into v_decisions
  from jsonb_array_elements(coalesce(v_result->'decisions', '[]'::jsonb)) item
  where exists (
    select 1
    from public.task_decisions d
    where d.id = (item->>'id')::uuid
      and d.tenant_id = p_tenant_id
  );

  -- Profile nur für die im gewählten Mandanten verbliebenen Entscheidungen
  -- zurückgeben; sonst könnten Namen aus einem anderen Mandanten mitkommen.
  select coalesce(jsonb_agg(profile), '[]'::jsonb)
  into v_profiles
  from jsonb_array_elements(coalesce(v_result->'profiles', '[]'::jsonb)) profile
  where exists (
    select 1
    from jsonb_array_elements(v_decisions) decision
    where decision->>'created_by' = profile->>'user_id'
       or exists (
         select 1
         from jsonb_array_elements(coalesce(decision->'task_decision_participants', '[]'::jsonb)) participant
         where participant->>'user_id' = profile->>'user_id'
       )
  );

  return jsonb_build_object(
    'decisions', v_decisions,
    'profiles', v_profiles
  );
end;
$$;

alter function public.get_my_work_decisions(uuid, uuid) owner to postgres;
revoke all on function public.get_my_work_decisions(uuid, uuid) from public, anon;
grant execute on function public.get_my_work_decisions(uuid, uuid) to authenticated, service_role;

create or replace function public.get_decision_follow_up_jobs(_decision_id uuid, _tenant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);
  return public.get_decision_follow_up_jobs(_decision_id);
end;
$$;

alter function public.get_decision_follow_up_jobs(uuid, uuid) owner to postgres;
revoke all on function public.get_decision_follow_up_jobs(uuid, uuid) from public, anon;
grant execute on function public.get_decision_follow_up_jobs(uuid, uuid) to authenticated;

create or replace function public.get_decision_follow_up_failures(_tenant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_result jsonb;
  v_failures jsonb;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;
  if _tenant_id is null or not public.is_tenant_member(_tenant_id, auth.uid()) then
    raise exception 'Keine Mitgliedschaft im gewählten Mandanten.' using errcode = '42501';
  end if;

  v_result := public.get_decision_follow_up_failures();

  select coalesce(jsonb_agg(item), '[]'::jsonb)
  into v_failures
  from jsonb_array_elements(coalesce(v_result, '[]'::jsonb)) item
  where exists (
    select 1
    from public.task_decisions d
    where d.id = (item->>'decision_id')::uuid
      and d.tenant_id = _tenant_id
  );

  return v_failures;
end;
$$;

alter function public.get_decision_follow_up_failures(uuid) owner to postgres;
revoke all on function public.get_decision_follow_up_failures(uuid) from public, anon;
grant execute on function public.get_decision_follow_up_failures(uuid) to authenticated;

-- 3. Schreibende Entscheidungsfunktionen. Die Überladungen prüfen den Mandanten
--    und rufen die bestehende, fachlich vollständige Implementierung auf.

create or replace function public.respond_to_decision(
  _decision_id uuid,
  _response_type text,
  _comment text,
  _tenant_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);
  return public.respond_to_decision(_decision_id, _response_type, _comment);
end;
$$;

alter function public.respond_to_decision(uuid, text, text, uuid) owner to postgres;
revoke all on function public.respond_to_decision(uuid, text, text, uuid) from public, anon;
grant execute on function public.respond_to_decision(uuid, text, text, uuid) to authenticated;

create or replace function public.withdraw_decision_response(
  _decision_id uuid,
  _participant_id uuid,
  _tenant_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);
  return public.withdraw_decision_response(_decision_id, _participant_id);
end;
$$;

alter function public.withdraw_decision_response(uuid, uuid, uuid) owner to postgres;
revoke all on function public.withdraw_decision_response(uuid, uuid, uuid) from public, anon;
grant execute on function public.withdraw_decision_response(uuid, uuid, uuid) to authenticated;

create or replace function public.set_decision_status(
  _decision_id uuid,
  _status text,
  _tenant_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);
  return public.set_decision_status(_decision_id, _status);
end;
$$;

alter function public.set_decision_status(uuid, text, uuid) owner to postgres;
revoke all on function public.set_decision_status(uuid, text, uuid) from public, anon;
grant execute on function public.set_decision_status(uuid, text, uuid) to authenticated;

create or replace function public.decide_decision(_decision_id uuid, _tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);
  return public.decide_decision(_decision_id);
end;
$$;

alter function public.decide_decision(uuid, uuid) owner to postgres;
revoke all on function public.decide_decision(uuid, uuid) from public, anon;
grant execute on function public.decide_decision(uuid, uuid) to authenticated;

create or replace function public.start_decision_implementation(_decision_id uuid, _tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);
  return public.start_decision_implementation(_decision_id);
end;
$$;

alter function public.start_decision_implementation(uuid, uuid) owner to postgres;
revoke all on function public.start_decision_implementation(uuid, uuid) from public, anon;
grant execute on function public.start_decision_implementation(uuid, uuid) to authenticated;

create or replace function public.set_decision_creator_response(
  _response_id uuid,
  _response text,
  _tenant_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_response_tenant_guard(_response_id, _tenant_id);
  return public.set_decision_creator_response(_response_id, _response);
end;
$$;

alter function public.set_decision_creator_response(uuid, text, uuid) owner to postgres;
revoke all on function public.set_decision_creator_response(uuid, text, uuid) from public, anon;
grant execute on function public.set_decision_creator_response(uuid, text, uuid) to authenticated;

create or replace function public.reply_to_decision_response(
  _response_id uuid,
  _comment text,
  _tenant_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_response_tenant_guard(_response_id, _tenant_id);
  return public.reply_to_decision_response(_response_id, _comment);
end;
$$;

alter function public.reply_to_decision_response(uuid, text, uuid) owner to postgres;
revoke all on function public.reply_to_decision_response(uuid, text, uuid) from public, anon;
grant execute on function public.reply_to_decision_response(uuid, text, uuid) to authenticated;

create or replace function public.edit_decision(
  _decision_id uuid,
  _title text,
  _description text,
  _response_deadline timestamptz,
  _visible_to_all boolean,
  _participant_ids uuid[],
  _tenant_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);
  return public.edit_decision(
    _decision_id, _title, _description, _response_deadline, _visible_to_all, _participant_ids
  );
end;
$$;

alter function public.edit_decision(uuid, text, text, timestamptz, boolean, uuid[], uuid) owner to postgres;
revoke all on function public.edit_decision(uuid, text, text, timestamptz, boolean, uuid[], uuid) from public, anon;
grant execute on function public.edit_decision(uuid, text, text, timestamptz, boolean, uuid[], uuid) to authenticated;

create or replace function public.add_decision_participants(
  _decision_id uuid,
  _user_ids uuid[],
  _tenant_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);
  return public.add_decision_participants(_decision_id, _user_ids);
end;
$$;

alter function public.add_decision_participants(uuid, uuid[], uuid) owner to postgres;
revoke all on function public.add_decision_participants(uuid, uuid[], uuid) from public, anon;
grant execute on function public.add_decision_participants(uuid, uuid[], uuid) to authenticated;

create or replace function public.remove_decision_participant(
  _decision_id uuid,
  _user_id uuid,
  _tenant_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);
  return public.remove_decision_participant(_decision_id, _user_id);
end;
$$;

alter function public.remove_decision_participant(uuid, uuid, uuid) owner to postgres;
revoke all on function public.remove_decision_participant(uuid, uuid, uuid) from public, anon;
grant execute on function public.remove_decision_participant(uuid, uuid, uuid) to authenticated;

create or replace function public.create_decision_task(_decision_id uuid, _tenant_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);
  return public.create_decision_task(_decision_id);
end;
$$;

alter function public.create_decision_task(uuid, uuid) owner to postgres;
revoke all on function public.create_decision_task(uuid, uuid) from public, anon;
grant execute on function public.create_decision_task(uuid, uuid) to authenticated;

create or replace function public.mark_decision_request_notifications_read(
  _decision_id uuid,
  _tenant_id uuid
)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);
  return public.mark_decision_request_notifications_read(_decision_id);
end;
$$;

alter function public.mark_decision_request_notifications_read(uuid, uuid) owner to postgres;
revoke all on function public.mark_decision_request_notifications_read(uuid, uuid) from public, anon;
grant execute on function public.mark_decision_request_notifications_read(uuid, uuid) to authenticated;

create or replace function public.request_decision_email_invites(
  _decision_id uuid,
  _tenant_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);
  return public.request_decision_email_invites(_decision_id);
end;
$$;

alter function public.request_decision_email_invites(uuid, uuid) owner to postgres;
revoke all on function public.request_decision_email_invites(uuid, uuid) from public, anon;
grant execute on function public.request_decision_email_invites(uuid, uuid) to authenticated;

create or replace function public.retry_decision_follow_up(
  _job_id uuid,
  _tenant_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.decision_follow_up_job_tenant_guard(_job_id, _tenant_id);
  return public.retry_decision_follow_up(_job_id);
end;
$$;

alter function public.retry_decision_follow_up(uuid, uuid) owner to postgres;
revoke all on function public.retry_decision_follow_up(uuid, uuid) from public, anon;
grant execute on function public.retry_decision_follow_up(uuid, uuid) to authenticated;

create or replace function public.create_work_decision(
  p_id uuid,
  p_data jsonb,
  p_participants uuid[],
  p_tenant_id uuid,
  p_note_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then
    raise exception 'Anmeldung erforderlich' using errcode = '42501';
  end if;
  if p_tenant_id is null or not public.is_tenant_member(p_tenant_id, auth.uid()) then
    raise exception 'Keine Mitgliedschaft im gewählten Mandanten.' using errcode = '42501';
  end if;
  if coalesce((p_data->>'tenant_id')::uuid, '00000000-0000-0000-0000-000000000000'::uuid) <> p_tenant_id then
    raise exception 'Die Entscheidung muss im gewählten Mandanten angelegt werden.' using errcode = '42501';
  end if;

  return public.create_work_decision(p_id, p_data, p_participants, p_note_id);
end;
$$;

alter function public.create_work_decision(uuid, jsonb, uuid[], uuid, uuid) owner to postgres;
revoke all on function public.create_work_decision(uuid, jsonb, uuid[], uuid, uuid) from public, anon;
grant execute on function public.create_work_decision(uuid, jsonb, uuid[], uuid, uuid) to authenticated;

-- 4. Die mandantenlosen Überladungen sind nur noch interne Implementierungen.
revoke execute on function public.get_my_work_decisions(uuid) from public, anon, authenticated;
revoke execute on function public.get_decision_follow_up_jobs(uuid) from public, anon, authenticated;
revoke execute on function public.get_decision_follow_up_failures() from public, anon, authenticated;
revoke execute on function public.retry_decision_follow_up(uuid) from public, anon, authenticated;
revoke execute on function public.respond_to_decision(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.withdraw_decision_response(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.set_decision_status(uuid, text) from public, anon, authenticated;
revoke execute on function public.decide_decision(uuid) from public, anon, authenticated;
revoke execute on function public.start_decision_implementation(uuid) from public, anon, authenticated;
revoke execute on function public.set_decision_creator_response(uuid, text) from public, anon, authenticated;
revoke execute on function public.reply_to_decision_response(uuid, text) from public, anon, authenticated;
revoke execute on function public.edit_decision(uuid, text, text, timestamptz, boolean, uuid[]) from public, anon, authenticated;
revoke execute on function public.add_decision_participants(uuid, uuid[]) from public, anon, authenticated;
revoke execute on function public.remove_decision_participant(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.create_decision_task(uuid) from public, anon, authenticated;
revoke execute on function public.mark_decision_request_notifications_read(uuid) from public, anon, authenticated;
revoke execute on function public.request_decision_email_invites(uuid) from public, anon, authenticated;
revoke execute on function public.create_work_decision(uuid, jsonb, uuid[], uuid) from public, anon, authenticated;

-- 5. Selbsttest: Die alten Signaturen sind gesperrt, die neuen verlangen einen
--    passenden Mandanten, und ein fremder Mandant wird abgewiesen.

create or replace function public.decision_tenant_scope_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_foreign_tenant uuid := gen_random_uuid();
  v_foreign_rejected boolean := false;
  v_failure_rejected boolean := false;
begin
  if v_actor is null or not public.is_tenant_member(p_tenant, v_actor) then
    raise exception 'Selbsttest braucht eine aktive Mitgliedschaft im Mandanten.' using errcode = '42501';
  end if;

  begin
    perform public.get_my_work_decisions(v_actor, v_foreign_tenant);
  exception when insufficient_privilege then
    v_foreign_rejected := true;
  end;

  begin
    perform public.get_decision_follow_up_failures(v_foreign_tenant);
  exception when insufficient_privilege then
    v_failure_rejected := true;
  end;

  return jsonb_build_object(
    'old_get_my_work_revoked', not has_function_privilege('authenticated', 'public.get_my_work_decisions(uuid)', 'EXECUTE'),
    'old_respond_revoked', not has_function_privilege('authenticated', 'public.respond_to_decision(uuid,text,text)', 'EXECUTE'),
    'old_follow_up_failures_revoked', not has_function_privilege('authenticated', 'public.get_decision_follow_up_failures()', 'EXECUTE'),
    'new_get_my_work_granted', has_function_privilege('authenticated', 'public.get_my_work_decisions(uuid,uuid)', 'EXECUTE'),
    'foreign_tenant_rejected', v_foreign_rejected,
    'foreign_failure_list_rejected', v_failure_rejected
  );
end;
$$;

alter function public.decision_tenant_scope_selftest(uuid) owner to postgres;
revoke all on function public.decision_tenant_scope_selftest(uuid) from public, anon;
grant execute on function public.decision_tenant_scope_selftest(uuid) to authenticated;

comment on function public.get_my_work_decisions(uuid, uuid)
  is 'Meine-Arbeit-Sicht ausschließlich für den ausdrücklich gewählten Mandanten.';
comment on function public.get_decision_follow_up_failures(uuid)
  is 'Fehlgeschlagene Folgeaktionen ausschließlich im ausdrücklich gewählten Mandanten.';
comment on function public.decision_tenant_scope_selftest(uuid)
  is 'Prüft, dass Entscheidungs-RPCs ohne Mandanten gesperrt sind und fremde Mandanten abweisen.';
