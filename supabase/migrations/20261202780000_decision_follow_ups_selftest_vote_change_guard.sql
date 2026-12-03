-- Folgeaktions-Selbsttest respektiert die Sperre nach einer Folgeaktion.
--
-- Befund aus dem Selbsttest (Szenario Entscheidungen, Schritt "Brief- und
-- Terminfolgen wendet die Datenbank für jeden Kanal an"):
--   Dieses Votum hat bereits eine fachliche Folgeaktion ausgelöst (Brief oder
--   Termin). Bitte korrigieren Sie diese im jeweiligen Arbeitsbereich; die
--   Stimme bleibt bestehen.
--
-- Ursache: Der Selbsttest wechselte nach der Zusage (die den Termin anlegt)
-- die Stimme auf `no`. Genau das verbietet `guard_decision_vote_revision`
-- (seit 20261202200000) mit 22023, sobald eine Folgeaktion zum Votum
-- existiert — die Regel ist gewollt, der Selbsttest war es nicht.
--
-- Diese Migration liefert den Selbsttest erneut aus: Der Antwortwechsel wird
-- erwartet und als eigener Prüfpunkt geführt
-- (`vote_change_after_follow_up_rejected` mit SQLSTATE 22023). Damit ist auch
-- belegt, dass der Termin trotz Wechselversuch genau einmal entsteht.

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
  v_change_code text;
  v_change_blocked boolean := false;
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
    -- Start und Titel stehen seit 20261202070000 in eigenen Spalten; der
    -- Beschreibungstext ist nur noch Anzeige.
    insert into public.task_decisions (
      title, description, status, created_by, tenant_id, response_options,
      appointment_request_title, appointment_request_start
    )
    values (
      'Terminanfrage: [SELFTEST] Folgeaktion',
      'Bitte reagieren.',
      'active', v_actor, p_tenant,
      '[{"key":"yes"},{"key":"no"}]'::jsonb,
      '[SELFTEST] Folgeaktion', now() + interval '3 days'
    )
    returning id into v_appointment_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_appointment_decision, v_other)
    returning id, token into v_appointment_participant, v_appointment_token;

    perform public.respond_to_decision_with_token(v_appointment_token, 'yes', null, 'email');
    perform public.respond_to_decision_with_token(v_appointment_token, 'yes', null, 'matrix');
    -- Nach ausgelöster Folgeaktion ist der Antwortwechsel gesperrt; die
    -- Stimme bleibt bestehen und es darf kein zweiter Termin entstehen.
    begin
      perform public.respond_to_decision_with_token(v_appointment_token, 'no', null, 'email');
    exception when others then
      v_change_code := sqlstate;
    end;

    v_change_blocked := v_change_code = '22023';

    select count(*) into v_appointment_count
    from public.appointments a
    where a.task_decision_id = v_appointment_decision and a.tenant_id = p_tenant;

    select a.id into v_appointment_id
    from public.appointments a
    where a.task_decision_id = v_appointment_decision
    order by a.created_at, a.id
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
    delete from public.appointments where task_decision_id = v_appointment_decision;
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
      and v_repeat_ok
      and v_change_blocked,
    'checks', jsonb_build_object(
      'appointments_created', v_appointment_count,
      'appointment_id', v_appointment_id,
      'letter_status', v_letter_status,
      'letter_send_tasks', v_send_task_count,
      'repeat_approval_ok', v_repeat_ok,
      'vote_change_after_follow_up_rejected', v_change_code
    )
  );
end;
$$;

alter function public.decision_follow_ups_selftest(uuid) owner to postgres;
revoke all on function public.decision_follow_ups_selftest(uuid) from public, anon;
grant execute on function public.decision_follow_ups_selftest(uuid) to authenticated;
