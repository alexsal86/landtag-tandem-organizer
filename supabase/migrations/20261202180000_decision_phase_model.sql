-- Einheitliches Statusmodell für Entscheidungen.
--
-- Bisher kannte task_decisions nur open/active/archived; „abgestimmt",
-- „Rückfragen offen", „Beschluss gefasst" und „in Umsetzung" waren nirgends
-- verbindlich, sondern wurden in der Oberfläche aus Antwortzahlen geraten.
--
-- Dieses Modell führt eine einzige, serverseitig gepflegte Phase:
--   voting          Abstimmung läuft
--   questions       mindestens eine Rückfrage ist unbeantwortet
--   decided         verbindlicher Beschluss gefasst (decided_at gesetzt)
--   implementation  Umsetzung begonnen (implementation_started_at gesetzt)
--   archived        archiviert (status = 'archived' oder archived_at gesetzt)
--
-- Die Phase wird aus Status, Zeitstempeln und offenen Rückfragen abgeleitet und
-- von Triggern aktuell gehalten; sie ist nie frei von Hand zu setzen. Der
-- verbindliche Beschluss entsteht nur über decide_decision (Ersteller oder
-- Büroleitung, alle Teilnehmenden haben geantwortet, keine offene Rückfrage),
-- die Umsetzung nur über start_decision_implementation.
--
-- Nach dem Beschluss sind Stimmen und Inhalte eingefroren: neue oder geänderte
-- Voten und Änderungen an Titel, Beschreibung, Optionen, Frist oder Sichtbarkeit
-- werden abgewiesen. Archivieren bleibt über set_decision_status möglich.

alter table public.task_decisions
  add column if not exists phase text not null default 'voting',
  add column if not exists decided_at timestamptz,
  add column if not exists implementation_started_at timestamptz,
  add column if not exists phase_changed_at timestamptz not null default now(),
  add column if not exists decision_result jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.task_decisions'::regclass
      and conname = 'task_decisions_phase_check'
  ) then
    alter table public.task_decisions
      add constraint task_decisions_phase_check
      check (phase in ('voting', 'questions', 'decided', 'implementation', 'archived'));
  end if;
end
$$;

create index if not exists idx_task_decisions_phase
  on public.task_decisions (tenant_id, phase)
  where archived_at is null;

-- Phase aus dem tatsächlichen Zustand ableiten.
create or replace function public.decision_phase_for(_decision_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when d.status = 'archived' or d.archived_at is not null then 'archived'
    when d.implementation_started_at is not null then 'implementation'
    when d.decided_at is not null then 'decided'
    when exists (
      select 1
      from public.task_decision_responses r
      where r.decision_id = d.id
        and r.parent_response_id is null
        and r.response_type = 'question'
        and r.creator_response is null
    ) then 'questions'
    else 'voting'
  end
  from public.task_decisions d
  where d.id = _decision_id;
$$;

revoke all on function public.decision_phase_for(uuid) from public, anon;
grant execute on function public.decision_phase_for(uuid) to authenticated, service_role;

create or replace function public.refresh_decision_phase(_decision_id uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_phase text;
  v_old text;
begin
  select d.phase into v_old from public.task_decisions d where d.id = _decision_id;
  if v_old is null then
    return null;
  end if;

  v_phase := public.decision_phase_for(_decision_id);

  if v_phase is distinct from v_old then
    update public.task_decisions
    set phase = v_phase,
        phase_changed_at = now()
    where id = _decision_id;
  end if;

  return v_phase;
end;
$$;

revoke all on function public.refresh_decision_phase(uuid) from public, anon;
grant execute on function public.refresh_decision_phase(uuid) to authenticated, service_role;

create or replace function public.refresh_decision_phase_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.refresh_decision_phase(coalesce(new.id, old.id));
  return null;
end;
$$;

create or replace function public.refresh_decision_phase_response_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.refresh_decision_phase(coalesce(new.decision_id, old.decision_id));
  return null;
end;
$$;

drop trigger if exists trg_decision_phase_refresh on public.task_decisions;
create trigger trg_decision_phase_refresh
  after insert or update of status, decided_at, implementation_started_at, archived_at
  on public.task_decisions
  for each row execute function public.refresh_decision_phase_trigger();

drop trigger if exists trg_decision_phase_refresh_response on public.task_decision_responses;
create trigger trg_decision_phase_refresh_response
  after insert or update or delete
  on public.task_decision_responses
  for each row execute function public.refresh_decision_phase_response_trigger();

-- Bestehende Entscheidungen einordnen.
update public.task_decisions d
set phase = public.decision_phase_for(d.id),
    phase_changed_at = now()
where d.phase is distinct from public.decision_phase_for(d.id);

-- Abstimmung endet mit dem Beschluss: neue oder geänderte Voten sind gesperrt.
create or replace function public.guard_decision_voting_open()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decided timestamptz;
  v_status text;
begin
  select d.decided_at, d.status into v_decided, v_status
  from public.task_decisions d
  where d.id = coalesce(new.decision_id, old.decision_id);

  if tg_op = 'INSERT' and (v_decided is not null or v_status = 'archived') then
    raise exception 'Nach dem verbindlichen Beschluss sind keine neuen Voten mehr möglich.'
      using errcode = '22023';
  end if;

  if tg_op = 'UPDATE'
     and new.response_type is distinct from old.response_type
     and (v_decided is not null or v_status = 'archived') then
    raise exception 'Nach dem verbindlichen Beschluss können Voten nicht mehr geändert werden.'
      using errcode = '22023';
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists guard_decision_voting_open on public.task_decision_responses;
create trigger guard_decision_voting_open
  before insert or update of response_type on public.task_decision_responses
  for each row execute function public.guard_decision_voting_open();

-- Inhalte sind nach dem Beschluss eingefroren; Status/Archiv/Phase bleiben änderbar.
create or replace function public.guard_decision_content_after_decision()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if old.decided_at is null then
    return new;
  end if;

  if new.title is distinct from old.title
     or new.description is distinct from old.description
     or new.response_options is distinct from old.response_options
     or new.response_deadline is distinct from old.response_deadline
     or new.visible_to_all is distinct from old.visible_to_all
     or new.tenant_id is distinct from old.tenant_id
     or new.created_by is distinct from old.created_by
     or new.task_id is distinct from old.task_id
     or new.letter_id is distinct from old.letter_id
     or new.appointment_id is distinct from old.appointment_id then
    raise exception 'Der Inhalt einer beschlossenen Entscheidung kann nicht mehr geändert werden.'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists guard_decision_content_after_decision on public.task_decisions;
create trigger guard_decision_content_after_decision
  before update on public.task_decisions
  for each row execute function public.guard_decision_content_after_decision();

-- Verbindlichen Beschluss fassen.
create or replace function public.decide_decision(_decision_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
  v_pending integer;
  v_open_questions integer;
  v_yes integer;
  v_no integer;
  v_question integer;
  v_answered integer;
  v_total integer;
  v_outcome text;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id
  for update;

  if v_decision.id is null then
    raise exception 'Diese Entscheidung existiert nicht.' using errcode = '22023';
  end if;

  if not (v_decision.created_by = auth.uid()
          or public.is_tenant_config_admin(v_decision.tenant_id)) then
    raise exception 'Nur der Ersteller oder die Büroleitung darf den Beschluss fassen.' using errcode = '42501';
  end if;

  if v_decision.status = 'archived' or v_decision.archived_at is not null then
    raise exception 'Eine archivierte Entscheidung kann nicht beschlossen werden.' using errcode = '22023';
  end if;

  if v_decision.decided_at is not null then
    return jsonb_build_object(
      'decision_id', v_decision.id,
      'phase', v_decision.phase,
      'decided_at', v_decision.decided_at,
      'result', v_decision.decision_result,
      'changed', false
    );
  end if;

  select count(*) into v_open_questions
  from public.task_decision_responses r
  where r.decision_id = v_decision.id
    and r.parent_response_id is null
    and r.response_type = 'question'
    and r.creator_response is null;

  if v_open_questions > 0 then
    raise exception 'Es sind noch % Rückfragen offen. Bitte zuerst beantworten.', v_open_questions
      using errcode = '22023';
  end if;

  select count(*) into v_pending
  from public.task_decision_participants p
  where p.decision_id = v_decision.id
    and not exists (
      select 1 from public.task_decision_responses r
      where r.participant_id = p.id and r.parent_response_id is null
    );

  if v_pending > 0 then
    raise exception 'Noch % Teilnehmende haben nicht abgestimmt.', v_pending
      using errcode = '22023';
  end if;

  select
    count(*) filter (where r.response_type = 'yes'),
    count(*) filter (where r.response_type = 'no'),
    count(*) filter (where r.response_type = 'question'),
    count(*)
  into v_yes, v_no, v_question, v_answered
  from public.task_decision_responses r
  where r.decision_id = v_decision.id
    and r.parent_response_id is null;

  select count(*) into v_total
  from public.task_decision_participants p
  where p.decision_id = v_decision.id;

  v_outcome := case
    when v_answered = 0 then 'no_votes'
    when v_yes > v_no then 'accepted'
    when v_no > v_yes then 'rejected'
    else 'tie'
  end;

  v_result := jsonb_build_object(
    'yes', v_yes,
    'no', v_no,
    'question', v_question,
    'answered', v_answered,
    'participants', v_total,
    'outcome', v_outcome
  );

  update public.task_decisions d
  set decided_at = now(),
      implementation_started_at = null,
      decision_result = v_result,
      updated_at = now()
  where d.id = v_decision.id;

  return jsonb_build_object(
    'decision_id', v_decision.id,
    'phase', 'decided',
    'decided_at', now(),
    'result', v_result,
    'changed', true
  );
end;
$$;

alter function public.decide_decision(uuid) owner to postgres;
revoke all on function public.decide_decision(uuid) from public, anon;
grant execute on function public.decide_decision(uuid) to authenticated, service_role;

-- Umsetzung des Beschlusses beginnen.
create or replace function public.start_decision_implementation(_decision_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id
  for update;

  if v_decision.id is null then
    raise exception 'Diese Entscheidung existiert nicht.' using errcode = '22023';
  end if;

  if not (v_decision.created_by = auth.uid()
          or public.is_tenant_config_admin(v_decision.tenant_id)) then
    raise exception 'Nur der Ersteller oder die Büroleitung darf die Umsetzung starten.' using errcode = '42501';
  end if;

  if v_decision.decided_at is null then
    raise exception 'Die Umsetzung beginnt erst nach dem verbindlichen Beschluss.' using errcode = '22023';
  end if;

  if v_decision.status = 'archived' or v_decision.archived_at is not null then
    raise exception 'Eine archivierte Entscheidung kann nicht in Umsetzung gehen.' using errcode = '22023';
  end if;

  if v_decision.implementation_started_at is not null then
    return jsonb_build_object(
      'decision_id', v_decision.id,
      'phase', v_decision.phase,
      'implementation_started_at', v_decision.implementation_started_at,
      'changed', false
    );
  end if;

  update public.task_decisions d
  set implementation_started_at = now(),
      updated_at = now()
  where d.id = v_decision.id;

  return jsonb_build_object(
    'decision_id', v_decision.id,
    'phase', 'implementation',
    'implementation_started_at', now(),
    'changed', true
  );
end;
$$;

alter function public.start_decision_implementation(uuid) owner to postgres;
revoke all on function public.start_decision_implementation(uuid) from public, anon;
grant execute on function public.start_decision_implementation(uuid) to authenticated, service_role;

-- Selbsttest des Statusmodells.
create or replace function public.decision_phase_model_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_other uuid;
  v_decision uuid;
  v_other_participant uuid;
  v_initial_phase text;
  v_question_phase text;
  v_decided_phase text;
  v_implementation_phase text;
  v_question_blocked boolean := false;
  v_vote_blocked boolean := false;
  v_content_blocked boolean := false;
  v_result jsonb;
  v_checks jsonb;
begin
  if v_actor is null or not public.is_tenant_member(p_tenant, v_actor) then
    raise exception 'Keine Büromitgliedschaft' using errcode = '42501';
  end if;

  select m.user_id into v_other
  from public.user_tenant_memberships m
  where m.tenant_id = p_tenant and m.user_id <> v_actor and m.is_active
  order by m.user_id
  limit 1;

  if v_other is null then
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Statusmodell nicht prüfbar.');
  end if;

  insert into public.task_decisions (tenant_id, created_by, title, description, visible_to_all)
  values (p_tenant, v_actor, 'Selbsttest Statusmodell', 'Abstimmung, Rückfrage, Beschluss, Umsetzung, Archiv.', false)
  returning id into v_decision;

  insert into public.task_decision_participants (decision_id, user_id)
  values (v_decision, v_other)
  returning id into v_other_participant;

  select phase into v_initial_phase from public.task_decisions where id = v_decision;

  -- Rückfrage ohne Ersteller-Antwort: Phase wechselt auf questions.
  insert into public.task_decision_responses (decision_id, participant_id, response_type, comment)
  values (v_decision, v_other_participant, 'question', 'Bitte präzisieren.');

  select phase into v_question_phase from public.task_decisions where id = v_decision;

  begin
    perform public.decide_decision(v_decision);
  exception when invalid_parameter_value then
    v_question_blocked := true;
  end;

  -- Ersteller beantwortet die Rückfrage; danach ist der Beschluss möglich.
  update public.task_decision_responses
  set creator_response = 'Präzisierung erfolgt.'
  where decision_id = v_decision and parent_response_id is null;

  v_result := public.decide_decision(v_decision);

  select phase into v_decided_phase from public.task_decisions where id = v_decision;

  begin
    update public.task_decision_responses
    set response_type = 'no'
    where decision_id = v_decision and parent_response_id is null;
  exception when invalid_parameter_value then
    v_vote_blocked := true;
  end;

  begin
    update public.task_decisions set title = 'Geändert nach Beschluss' where id = v_decision;
  exception when invalid_parameter_value then
    v_content_blocked := true;
  end;

  perform public.start_decision_implementation(v_decision);
  select phase into v_implementation_phase from public.task_decisions where id = v_decision;

  v_checks := jsonb_build_object(
    'initial_voting', v_initial_phase = 'voting',
    'question_phase', v_question_phase = 'questions',
    'open_question_blocks_decision', v_question_blocked,
    'decision_recorded', (v_result ->> 'changed')::boolean,
    'result_outcome', v_result -> 'result' ->> 'outcome' = 'tie',
    'decided_phase', v_decided_phase = 'decided',
    'implementation_phase', v_implementation_phase = 'implementation',
    'vote_frozen', v_vote_blocked,
    'content_frozen', v_content_blocked
  );

  perform public.set_decision_status(v_decision, 'archived');

  v_checks := v_checks || jsonb_build_object(
    'archived_phase', (select phase = 'archived' from public.task_decisions where id = v_decision)
  );

  delete from public.task_decision_responses where decision_id = v_decision;
  delete from public.task_decision_participants where decision_id = v_decision;
  delete from public.task_decisions where id = v_decision;

  return jsonb_build_object(
    'ok', not exists (select 1 from jsonb_each_text(v_checks) c where c.value <> 'true'),
    'checks', v_checks
  );
end;
$$;

alter function public.decision_phase_model_selftest(uuid) owner to postgres;
revoke all on function public.decision_phase_model_selftest(uuid) from public, anon;
grant execute on function public.decision_phase_model_selftest(uuid) to authenticated, service_role;
