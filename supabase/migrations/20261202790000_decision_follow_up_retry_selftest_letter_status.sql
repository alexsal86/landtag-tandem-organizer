-- Wiederholungs-Selbsttest startet den Brief in einem reparierbaren Status.
--
-- Befund aus dem Selbsttest (Szenario Entscheidungen, Schritt "Fehlgeschlagene
-- Folgeaktionen werden persistent und idempotent wiederholt"):
--   Unzulässiger Briefstatuswechsel: sent -> pending_approval
--
-- Ursache: Der Selbsttest legte die Briefe als `sent` an, um die Folgeaktion
-- scheitern zu lassen. `sent` ist aber ein Endstatus ohne ausgehende Wechsel
-- (ALLOWED_TRANSITIONS, letter_status_transitions), also ließ sich der Brief
-- für den Wiederholungslauf nicht mehr auf `pending_approval` zurückstellen.
-- Der Fehler kam damit aus dem Reparaturschritt, nicht aus der Wiederholung.
--
-- Diese Migration liefert den Selbsttest erneut aus und legt die Briefe als
-- `review` an: Die Freigabe scheitert weiterhin fachlich (`status`), weil nur
-- `pending_approval` freigegeben werden darf, und der Reparaturschritt
-- `review` -> `pending_approval` ist danach ein erlaubter Wechsel.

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
    values ('[SELFTEST] Retry Brief', '[SELFTEST] Retry Brief', 'review', v_actor, p_tenant)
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
    values ('[SELFTEST] Retry Brief 2', '[SELFTEST] Retry Brief 2', 'review', v_actor, p_tenant)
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
