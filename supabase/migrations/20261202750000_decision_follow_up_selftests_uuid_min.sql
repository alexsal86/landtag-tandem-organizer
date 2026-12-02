-- Folgeaktions-Selbsttests zählen ohne min() über uuid.
--
-- Befund aus dem Selbsttest (Szenario Entscheidungen, Schritt "Brief- und
-- Terminfolgen wendet die Datenbank für jeden Kanal an"):
--   function min(uuid) does not exist
--
-- Ursache: Beide Selbsttests lasen Anzahl und erste Zeile in einem Zug mit
-- `select count(*), min(t.id)`. PostgreSQL hat keinen min/max-Aggregat für
-- uuid; die Funktion brach deshalb vor jeder Prüfung ab.
--
-- Diese Migration liefert beide Selbsttests unter neuer Version erneut aus:
-- die Anzahl kommt aus `count(*)`, die erste Zeile aus einer eigenen Abfrage
-- mit `order by created_at, id limit 1`. Die geprüften Regeln bleiben
-- unverändert.

create or replace function public.decision_follow_ups_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_other uuid;
  v_appointment_decision uuid;
  v_appointment_participant uuid;
  v_appointment_token text;
  v_appointment_id uuid;
  v_appointment_count integer;
  v_letter uuid;
  v_letter_decision uuid;
  v_letter_participant uuid;
  v_letter_token text;
  v_letter_response uuid;
  v_first_letter_task uuid;
  v_send_task_count integer;
  v_letter_status text;
  v_repeat_ok boolean := false;
begin
  if v_actor is null or not public.is_tenant_member(p_tenant, v_actor) then
    raise exception 'Keine Büromitgliedschaft' using errcode = '42501';
  end if;

  select m.user_id into v_other
  from public.user_tenant_memberships m
  where m.tenant_id = p_tenant
    and m.user_id <> v_actor
    and m.is_active
  order by m.user_id
  limit 1;

  if v_other is null then
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Folgeaktionen nicht prüfbar.');
  end if;

  begin
    -- 1. Terminanfrage: Zusage legt den Termin einmal an.
    insert into public.task_decisions (title, description, status, created_by, tenant_id, response_options)
    values (
      'Terminanfrage: [SELFTEST] Folgeaktion',
      'Bitte reagieren.' || chr(10)
        || 'appointment_request_title:[SELFTEST] Folgeaktion' || chr(10)
        || 'appointment_request_start:' || to_char(now() + interval '3 days', 'YYYY-MM-DD"T"HH24:MI:SSOF'),
      'active', v_actor, p_tenant,
      '[{"key":"yes"},{"key":"no"}]'::jsonb
    )
    returning id into v_appointment_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_appointment_decision, v_other)
    returning id, token into v_appointment_participant, v_appointment_token;

    perform public.respond_to_decision_with_token(v_appointment_token, 'yes', null, 'email');
    perform public.respond_to_decision_with_token(v_appointment_token, 'yes', null, 'matrix');
    perform public.respond_to_decision_with_token(v_appointment_token, 'no', null, 'email');

    select count(*) into v_appointment_count
    from public.appointments a
    where a.description like '%appointment_request_decision_id:' || v_appointment_decision::text || '%'
      and a.tenant_id = p_tenant;

    select a.id into v_appointment_id
    from public.appointments a
    where a.description like '%appointment_request_decision_id:' || v_appointment_decision::text || '%'
    order by a.created_at
    limit 1;

    -- 2. Brieffreigabe: genau eine Versandaufgabe, Status approved.
    insert into public.letters (title, subject, status, created_by, tenant_id)
    values ('[SELFTEST] Folgeaktion Brief', '[SELFTEST] Folgeaktion Brief', 'pending_approval', v_actor, p_tenant)
    returning id into v_letter;

    insert into public.task_decisions (title, description, status, created_by, tenant_id, letter_id, response_options)
    values ('Brief freigeben: [SELFTEST]', '[SELFTEST]', 'active', v_actor, p_tenant, v_letter,
            '[{"key":"approve"},{"key":"reject"}]'::jsonb)
    returning id into v_letter_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_letter_decision, v_other)
    returning id, token into v_letter_participant, v_letter_token;

    perform public.respond_to_decision_with_token(v_letter_token, 'approve', null, 'email');
    perform public.respond_to_decision_with_token(v_letter_token, 'approve', null, 'email');

    select r.id into v_letter_response
    from public.task_decision_responses r
    where r.decision_id = v_letter_decision and r.parent_response_id is null
    order by r.created_at desc, r.id desc
    limit 1;

    select l.status into v_letter_status from public.letters l where l.id = v_letter;

    select count(*) into v_send_task_count
    from public.tasks t
    where t.source_type = 'letter_send' and t.source_id = v_letter;

    -- min()/max() gibt es für uuid nicht; die erste Aufgabe wird explizit gelesen.
    select t.id into v_first_letter_task
    from public.tasks t
    where t.source_type = 'letter_send' and t.source_id = v_letter
    order by t.created_at, t.id
    limit 1;

    -- Wiederholung derselben Folge bleibt ohne zweite Aufgabe.
    v_repeat_ok := coalesce(public.decision_letter_follow_up(
      v_letter_decision, v_letter_response, v_other, 'approve', null
    )->>'ok', 'false') = 'true';

    delete from public.tasks where source_type = 'letter_send' and source_id = v_letter;
    delete from public.task_decision_responses where decision_id in (v_appointment_decision, v_letter_decision);
    delete from public.task_decision_participants where decision_id in (v_appointment_decision, v_letter_decision);
    delete from public.task_decisions where id in (v_appointment_decision, v_letter_decision);
    delete from public.appointments where id = v_appointment_id;
    delete from public.letters where id = v_letter;
  exception when others then
    return jsonb_build_object('ok', false, 'message', SQLERRM);
  end;

  return jsonb_build_object(
    'ok', v_appointment_count = 1
      and v_appointment_id is not null
      and v_letter_status = 'approved'
      and v_send_task_count = 1
      and v_first_letter_task is not null
      and v_repeat_ok,
    'checks', jsonb_build_object(
      'appointments_created', v_appointment_count,
      'appointment_id', v_appointment_id,
      'letter_status', v_letter_status,
      'letter_send_tasks', v_send_task_count,
      'repeat_approval_ok', v_repeat_ok
    )
  );
end;
$$;

alter function public.decision_follow_ups_selftest(uuid) owner to postgres;
revoke all on function public.decision_follow_ups_selftest(uuid) from public, anon;
grant execute on function public.decision_follow_ups_selftest(uuid) to authenticated;

create or replace function public.decision_follow_up_retry_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_other uuid;
  v_letter uuid;
  v_letter_decision uuid;
  v_letter_token text;
  v_letter2 uuid;
  v_letter2_decision uuid;
  v_letter2_token text;
  v_appointment_decision uuid;
  v_appointment_token text;
  v_appointment uuid;
  v_job uuid;
  v_job_status text;
  v_job_error text;
  v_job_attempts integer;
  v_failure_visible boolean := false;
  v_first_retry_ok boolean := false;
  v_repeat_ok boolean := false;
  v_second_failure_visible boolean := false;
  v_manual_retry_ok boolean := false;
  v_appointment_ok boolean := false;
  v_send_tasks integer;
  v_letter_status text;
  v_process jsonb;
  v_appointment_count integer;
  v_repeat_count integer;
begin
  if v_actor is null or not public.is_tenant_member(p_tenant, v_actor) then
    raise exception 'Keine Büromitgliedschaft' using errcode = '42501';
  end if;

  select m.user_id into v_other
  from public.user_tenant_memberships m
  where m.tenant_id = p_tenant
    and m.user_id <> v_actor
    and m.is_active
  order by m.user_id
  limit 1;

  if v_other is null then
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Wiederholung nicht prüfbar.');
  end if;

  begin
    -- 1. Brief in falschem Status: Folge scheitert, Auftrag bleibt sichtbar.
    insert into public.letters (title, subject, status, created_by, tenant_id)
    values ('[SELFTEST] Retry Brief', '[SELFTEST] Retry Brief', 'sent', v_actor, p_tenant)
    returning id into v_letter;

    insert into public.task_decisions (title, description, status, created_by, tenant_id, letter_id, response_options)
    values ('Brief freigeben: [SELFTEST] Retry', '[SELFTEST]', 'active', v_actor, p_tenant, v_letter,
            '[{"key":"approve"},{"key":"reject"}]'::jsonb)
    returning id into v_letter_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_letter_decision, v_other)
    returning token into v_letter_token;

    perform public.respond_to_decision_with_token(v_letter_token, 'approve', null, 'email');

    select j.id, j.status, j.last_error
    into v_job, v_job_status, v_job_error
    from public.decision_follow_up_jobs j
    where j.decision_id = v_letter_decision and j.kind = 'letter_approval';

    v_failure_visible := v_job is not null
      and v_job_status = 'pending'
      and v_job_error is not null;

    -- 2. Fachlichen Fehler beheben, dann wiederholen: genau eine Versandaufgabe.
    update public.letters set status = 'pending_approval' where id = v_letter;
    update public.decision_follow_up_jobs set next_attempt_at = now() where id = v_job;
    v_process := public.process_decision_follow_up_jobs(20, p_tenant);

    select j.status into v_job_status
    from public.decision_follow_up_jobs j
    where j.id = v_job;

    select l.status into v_letter_status from public.letters l where l.id = v_letter;
    select count(*) into v_send_tasks
    from public.tasks t
    where t.source_type = 'letter_send' and t.source_id = v_letter;

    v_first_retry_ok := v_job_status = 'succeeded'
      and v_letter_status = 'approved'
      and v_send_tasks = 1
      and coalesce((v_process->>'succeeded')::int, 0) >= 1;

    -- 3. Erneuter Lauf erzeugt keine zweite Aufgabe.
    perform public.process_decision_follow_up_jobs(20, p_tenant);
    select count(*) into v_repeat_count
    from public.tasks t
    where t.source_type = 'letter_send' and t.source_id = v_letter;
    v_repeat_ok := v_repeat_count = 1;

    -- 4. Dauerfehler: nach max_attempts sichtbar `failed`, manueller Retry heilt.
    insert into public.letters (title, subject, status, created_by, tenant_id)
    values ('[SELFTEST] Retry Brief 2', '[SELFTEST] Retry Brief 2', 'sent', v_actor, p_tenant)
    returning id into v_letter2;

    insert into public.task_decisions (title, description, status, created_by, tenant_id, letter_id, response_options)
    values ('Brief freigeben: [SELFTEST] Retry 2', '[SELFTEST]', 'active', v_actor, p_tenant, v_letter2,
            '[{"key":"approve"},{"key":"reject"}]'::jsonb)
    returning id into v_letter2_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_letter2_decision, v_other)
    returning token into v_letter2_token;

    perform public.respond_to_decision_with_token(v_letter2_token, 'approve', null, 'email');

    select j.id into v_job
    from public.decision_follow_up_jobs j
    where j.decision_id = v_letter2_decision and j.kind = 'letter_approval';

    update public.decision_follow_up_jobs
    set max_attempts = 1, next_attempt_at = now()
    where id = v_job;

    perform public.process_decision_follow_up_jobs(20, p_tenant);

    select j.status, j.attempts, j.last_error
    into v_job_status, v_job_attempts, v_job_error
    from public.decision_follow_up_jobs j
    where j.id = v_job;

    v_second_failure_visible := v_job_status = 'failed'
      and v_job_attempts = 1
      and v_job_error is not null
      and exists (
        select 1
        from jsonb_array_elements(public.get_decision_follow_up_jobs(v_letter2_decision)) item
        where item->>'status' = 'failed'
          and coalesce(item->>'last_error', '') <> ''
      );

    update public.letters set status = 'pending_approval' where id = v_letter2;
    perform public.retry_decision_follow_up(v_job);

    select j.status into v_job_status
    from public.decision_follow_up_jobs j
    where j.id = v_job;

    v_manual_retry_ok := v_job_status = 'succeeded';

    -- 5. Terminanlage: fehlender Start wird nachgetragen und wiederholt.
    insert into public.task_decisions (title, description, status, created_by, tenant_id, response_options)
    values ('Terminanfrage: [SELFTEST] Retry', 'Bitte reagieren.', 'active', v_actor, p_tenant,
            '[{"key":"yes"},{"key":"no"}]'::jsonb)
    returning id into v_appointment_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_appointment_decision, v_other)
    returning token into v_appointment_token;

    perform public.respond_to_decision_with_token(v_appointment_token, 'yes', null, 'email');

    select j.id into v_job
    from public.decision_follow_up_jobs j
    where j.decision_id = v_appointment_decision and j.kind = 'appointment_request';

    update public.task_decisions
    set appointment_request_start = now() + interval '3 days'
    where id = v_appointment_decision;

    update public.decision_follow_up_jobs set next_attempt_at = now() where id = v_job;
    perform public.process_decision_follow_up_jobs(20, p_tenant);
    -- Zweiter Lauf darf keinen zweiten Termin anlegen.
    perform public.process_decision_follow_up_jobs(20, p_tenant);

    select count(*) into v_appointment_count
    from public.appointments a
    where a.task_decision_id = v_appointment_decision;

    -- min()/max() gibt es für uuid nicht; der erste Termin wird explizit gelesen.
    select a.id into v_appointment
    from public.appointments a
    where a.task_decision_id = v_appointment_decision
    order by a.created_at, a.id
    limit 1;

    v_appointment_ok := v_appointment_count = 1 and v_appointment is not null;

    delete from public.tasks where source_type = 'letter_send' and source_id in (v_letter, v_letter2);
    delete from public.appointments where task_decision_id = v_appointment_decision;
    delete from public.task_decision_responses where decision_id in (v_letter_decision, v_letter2_decision, v_appointment_decision);
    delete from public.task_decision_participants where decision_id in (v_letter_decision, v_letter2_decision, v_appointment_decision);
    delete from public.task_decisions where id in (v_letter_decision, v_letter2_decision, v_appointment_decision);
    delete from public.letters where id in (v_letter, v_letter2);
  exception when others then
    return jsonb_build_object('ok', false, 'message', SQLERRM);
  end;

  return jsonb_build_object(
    'ok', v_failure_visible
      and v_first_retry_ok
      and v_repeat_ok
      and v_second_failure_visible
      and v_manual_retry_ok
      and v_appointment_ok,
    'checks', jsonb_build_object(
      'failure_visible_until_fixed', v_failure_visible,
      'first_retry_succeeded', v_first_retry_ok,
      'repeat_without_duplicate', v_repeat_ok,
      'permanent_failure_visible', v_second_failure_visible,
      'manual_retry_succeeded', v_manual_retry_ok,
      'appointments_after_retry', v_appointment_count
    )
  );
end;
$$;

alter function public.decision_follow_up_retry_selftest(uuid) owner to postgres;
revoke all on function public.decision_follow_up_retry_selftest(uuid) from public, anon;
grant execute on function public.decision_follow_up_retry_selftest(uuid) to authenticated;
