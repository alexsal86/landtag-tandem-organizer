-- Sperrreihenfolge der Entscheidungs-Schreibpfade.
--
-- Befund (Deadlock-Analyse der Trigger und RPCs):
--  1. decision_response_record sperrte die Entscheidung FOR SHARE. Der
--     Antwort-Trigger aktualisiert in derselben Transaktion die Entscheidung
--     (Phase, Ergebnis). Zwei parallele Stimmen hielten damit je eine
--     Share-Sperre und stiegen beide auf UPDATE hoch; ebenso konnte das
--     Upgrade gegen edit_decision, withdraw_decision_response oder
--     set_decision_status warten. Das ist ein klassischer Lock-Upgrade-Deadlock.
--  2. withdraw_decision_response las die Entscheidung ohne Sperre und rief
--     withdraw_decision_response_internal auf. Der interne Pfad sperrt
--     task_decision_vote_effects vor tasks; return_task_ball_after_vote sperrt
--     tasks vor dem Effekt-Upsert. Gleichzeitige Stimmänderung und Rücknahme
--     konnten daher über Kreuz warten.
--  3. decision_follow_up_process_job sperrte den Auftrag vor dem Brief. Der
--     Antwort-Trigger hält Entscheidung und Brief und ruft danach
--     decision_follow_up_resolve auf, das denselben Auftrag aktualisiert.
--     Prozessor (job -> letter) und Trigger (decision -> letter -> job)
--     deadlockten.
--  4. process_decision_follow_up_jobs sperrte bis zu 100 Aufträge mit
--     FOR UPDATE SKIP LOCKED, bevor der erste Processor lief. Damit hielt ein
--     Lauf Aufträge fest, während der Antwort-Trigger sie unter
--     Entscheidungssperre auflösen wollte. Außerdem konnte ein Batch Brief A
--     halten und auf Entscheidung B warten, während ein Trigger B hielt und auf
--     Brief A wartete (mehrere Entscheidungen dürfen denselben Brief nennen).
--
-- Einheitliche Reihenfolge ab dieser Migration:
--   Entscheidung -> Teilnehmer -> Antwort -> Aufgabe -> Votum-Effekt
--   Entscheidung -> Auftrag -> Brief/Aufgabe
--   Entscheidung -> Teilnehmer -> Aufgabe (Rücknahme)
--   Sammellauf: alle betroffenen Entscheidungen (ID-Reihenfolge), dann alle
--   betroffenen Briefe (ID-Reihenfolge), dann Aufträge ohne Auftragsvorabsperre.
--
-- Die Migration ersetzt nur Funktionskörper; Tabellen, Trigger und Rechte
-- bleiben unverändert. Sie wurde hier nicht gegen eine Datenbank ausgeführt.

-- 1. Stimme: Entscheidung exklusiv sperren, kein Share-to-Update-Upgrade.
create or replace function public.decision_response_record(
  _decision_id uuid,
  _participant_id uuid,
  _response_type text,
  _comment text default null,
  _source text default 'app'
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
  v_participant public.task_decision_participants;
  v_options jsonb;
  v_requires_comment boolean := false;
  v_comment text := nullif(btrim(coalesce(_comment, '')), '');
  v_response public.task_decision_responses;
  v_previous_type text;
  v_created boolean := false;
  v_changed boolean := false;
begin
  -- Status und Frist bleiben für die Dauer des Schreibvorgangs stabil. Die
  -- Entscheidung wird exklusiv gesperrt, weil die Trigger in derselben
  -- Transaktion die Entscheidung aktualisieren (Phase, Ergebnis). Ein Upgrade
  -- von FOR SHARE auf FOR UPDATE könnte gegen edit_decision, withdraw oder
  -- set_decision_status deadlocken.
  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id
  for update;

  if v_decision.id is null then
    raise exception 'Diese Entscheidung existiert nicht.' using errcode = '22023';
  end if;

  if v_decision.status not in ('active', 'open') then
    raise exception 'Diese Entscheidung ist nicht mehr offen.' using errcode = '22023';
  end if;

  if v_decision.response_deadline is not null and now() > v_decision.response_deadline then
    raise exception 'Die Antwortfrist dieser Entscheidung ist abgelaufen.' using errcode = '22023';
  end if;

  -- Stimmen derselben Person laufen nacheinander; parallele Aufrufe können
  -- dadurch keine zweite Wurzelantwort erzeugen.
  select p.* into v_participant
  from public.task_decision_participants p
  where p.id = _participant_id
    and p.decision_id = _decision_id
  for update;

  if v_participant.id is null then
    raise exception 'Diese Teilnehmerzeile gehört nicht zu dieser Entscheidung.' using errcode = '42501';
  end if;

  if v_decision.created_by = v_participant.user_id then
    raise exception 'Der Ersteller kann nicht abstimmen.' using errcode = '42501';
  end if;

  if v_decision.tenant_id is not null
     and not public.is_tenant_member(v_decision.tenant_id, v_participant.user_id) then
    raise exception 'Teilnehmerin oder Teilnehmer gehört nicht mehr zum Büro dieser Entscheidung.' using errcode = '42501';
  end if;

  v_options := case
    when v_decision.response_options is null
      or jsonb_typeof(v_decision.response_options) <> 'array'
      or jsonb_array_length(v_decision.response_options) = 0
      then '[{"key":"yes"},{"key":"no"},{"key":"question"}]'::jsonb
    else v_decision.response_options
  end;

  if not exists (
    select 1 from jsonb_array_elements(v_options) as option
    where option->>'key' = _response_type
  ) then
    raise exception 'Diese Antwortoption ist für die Entscheidung nicht konfiguriert.' using errcode = '22023';
  end if;

  select coalesce((option->>'requires_comment')::boolean, false)
  into v_requires_comment
  from jsonb_array_elements(v_options) as option
  where option->>'key' = _response_type
  limit 1;

  if v_requires_comment and v_comment is null then
    raise exception 'Diese Antwortoption benötigt einen Kommentar.' using errcode = '22023';
  end if;

  select r.* into v_response
  from public.task_decision_responses r
  where r.decision_id = _decision_id
    and r.participant_id = _participant_id
    and r.parent_response_id is null
  order by r.created_at desc, r.id desc
  limit 1
  for update;

  if v_response.id is null then
    insert into public.task_decision_responses (decision_id, participant_id, response_type, comment)
    values (_decision_id, _participant_id, _response_type, v_comment)
    on conflict (decision_id, participant_id) where parent_response_id is null
    do nothing
    returning * into v_response;

    if v_response.id is null then
      -- Ein paralleler Aufruf war schneller; dessen Zeile übernehmen.
      select r.* into v_response
      from public.task_decision_responses r
      where r.decision_id = _decision_id
        and r.participant_id = _participant_id
        and r.parent_response_id is null
      order by r.created_at desc, r.id desc
      limit 1
      for update;
    else
      v_created := true;
      v_changed := true;
    end if;
  end if;

  if v_response.id is null then
    raise exception 'Die Antwort konnte nicht gespeichert werden.' using errcode = '40001';
  end if;

  if not v_created then
    v_previous_type := v_response.response_type;

    -- Identische Wiederholung ist ein Erfolg ohne Schreibvorgang: keine
    -- Benachrichtigung, keine erneute Aufgabenbewegung, kein Verlaufseintrag.
    if v_response.response_type = _response_type
       and v_response.comment is not distinct from v_comment then
      return jsonb_build_object(
        'ok', true,
        'decision_id', _decision_id,
        'participant_id', _participant_id,
        'response_id', v_response.id,
        'response_type', v_response.response_type,
        'comment', v_response.comment,
        'created', false,
        'changed', false,
        'idempotent', true,
        'previous_response_type', null,
        'source', coalesce(nullif(btrim(coalesce(_source, '')), ''), 'app')
      );
    end if;

    update public.task_decision_responses
    set response_type = _response_type,
        comment = v_comment,
        updated_at = now()
    where id = v_response.id
    returning * into v_response;

    v_changed := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'decision_id', _decision_id,
    'participant_id', _participant_id,
    'response_id', v_response.id,
    'response_type', v_response.response_type,
    'comment', v_response.comment,
    'created', v_created,
    'changed', v_changed,
    'idempotent', false,
    'previous_response_type', v_previous_type,
    'source', coalesce(nullif(btrim(coalesce(_source, '')), ''), 'app')
  );
end;
$$;

-- 2. Rücknahme: Entscheidung/Teilnehmer/Aufgabe vor dem internen Effektpfad sperren.
create or replace function public.withdraw_decision_response(
  _decision_id uuid,
  _participant_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_decision public.task_decisions;
  v_participant public.task_decision_participants;
begin
  if v_actor is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  -- Dieselbe Reihenfolge wie decision_response_record: Entscheidung ->
  -- Teilnehmer -> Aufgabe -> Effekt. Ohne die Entscheidungssperre konnte die
  -- Rücknahme eine Stimme löschen, während parallel eine neue Stimme berechnet
  -- wurde; die Effekt-vor-Aufgabe-Sperre des internen Pfads deadlockte gegen
  -- den Votum-Trigger, der Aufgabe -> Effekt sperrt.
  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id
  for update;

  if v_decision.id is null then
    raise exception 'Entscheidung nicht gefunden.' using errcode = '42501';
  end if;

  if not public.is_tenant_member(v_decision.tenant_id, v_actor) then
    raise exception 'Keine Berechtigung für diese Entscheidung.' using errcode = '42501';
  end if;

  if v_decision.decided_at is not null then
    raise exception 'Der Beschluss ist verbindlich; Voten können nicht mehr zurückgenommen werden.'
      using errcode = '22023';
  end if;

  if v_decision.status not in ('active', 'open') then
    raise exception 'Die Entscheidung ist nicht mehr offen.' using errcode = '42501';
  end if;

  if v_decision.response_deadline is not null and now() > v_decision.response_deadline then
    raise exception 'Die Antwortfrist ist abgelaufen; Voten können nicht mehr zurückgenommen werden.'
      using errcode = '22023';
  end if;

  if _participant_id is not null then
    select p.* into v_participant
    from public.task_decision_participants p
    where p.id = _participant_id
      and p.decision_id = v_decision.id
      and p.user_id = v_actor
    for update;
  else
    select p.* into v_participant
    from public.task_decision_participants p
    where p.decision_id = v_decision.id
      and p.user_id = v_actor
    order by p.id
    limit 1
    for update;
  end if;

  if v_participant.id is null then
    raise exception 'Für diese Entscheidung liegt keine eigene Teilnahme vor.' using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.decision_follow_up_effects e
    join public.task_decision_responses r on r.id = e.response_id
    where r.participant_id = v_participant.id
      and r.parent_response_id is null
  ) then
    raise exception 'Dieses Votum hat bereits eine fachliche Folgeaktion ausgelöst (Brief oder Termin). Bitte korrigieren Sie diese im jeweiligen Arbeitsbereich; die Stimme bleibt bestehen.'
      using errcode = '22023';
  end if;

  -- withdraw_decision_response_internal sperrt den Effekt vor der Aufgabe.
  -- Beide Aufgaben deshalb vorher in stabiler Reihenfolge sperren, damit der
  -- Votum-Trigger (Aufgabe -> Effekt) nicht über Kreuz mit der Rücknahme wartet.
  perform 1
  from public.tasks t
  where t.tenant_id = v_decision.tenant_id
    and (
      t.id = v_decision.task_id
      or exists (
        select 1
        from public.task_decision_vote_effects e
        join public.task_decision_responses r on r.id = e.response_id
        where e.task_id = t.id
          and e.decision_id = v_decision.id
          and r.participant_id = v_participant.id
          and r.parent_response_id is null
      )
    )
  order by t.id
  for update;

  return public.withdraw_decision_response_internal(_decision_id, _participant_id);
end;
$$;

-- 3. Einzelauftrag: Entscheidung vor dem Auftrag sperren.
create or replace function public.decision_follow_up_process_job(_job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_job public.decision_follow_up_jobs;
  v_decision_id uuid;
  v_result jsonb;
  v_error text;
  v_attempt integer;
  v_next timestamptz;
begin
  -- Sperrreihenfolge: Entscheidung -> Auftrag -> Brief/Aufgabe. Der
  -- Antwort-Trigger hält die Entscheidung, führt die Folgeaktion aus und löst
  -- danach den Auftrag auf; ein Auftragslock vor der Entscheidung deadlockt
  -- mit genau diesem Pfad.
  select j.decision_id into v_decision_id
  from public.decision_follow_up_jobs j
  where j.id = _job_id;

  if v_decision_id is not null then
    perform 1
    from public.task_decisions d
    where d.id = v_decision_id
    for update;
  end if;

  select j.* into v_job
  from public.decision_follow_up_jobs j
  where j.id = _job_id
  for update;

  if v_job.id is null then
    return jsonb_build_object('ok', false, 'status', 'missing', 'last_error', 'Folgeaktion nicht gefunden.');
  end if;

  if v_job.status = 'succeeded' then
    return jsonb_build_object('ok', true, 'status', 'succeeded', 'attempts', v_job.attempts, 'already', true);
  end if;

  v_attempt := v_job.attempts + 1;

  update public.decision_follow_up_jobs
  set status = 'processing',
      attempts = v_attempt,
      last_attempt_at = now(),
      updated_at = now()
  where id = v_job.id;

  begin
    if v_job.kind = 'appointment_request' then
      v_result := public.decision_appointment_follow_up(
        v_job.decision_id,
        v_job.response_id,
        coalesce(
          v_job.actor,
          (select d.created_by from public.task_decisions d where d.id = v_job.decision_id)
        ),
        v_job.response_type
      );
    else
      v_result := public.decision_letter_follow_up(
        v_job.decision_id,
        v_job.response_id,
        coalesce(
          v_job.actor,
          (select d.created_by from public.task_decisions d where d.id = v_job.decision_id)
        ),
        v_job.response_type,
        v_job.comment
      );
    end if;
  exception when others then
    v_error := sqlerrm;
    v_result := jsonb_build_object('ok', false, 'reason', 'exception', 'message', v_error);
  end;

  if coalesce((v_result->>'ok')::boolean, false) then
    update public.decision_follow_up_jobs
    set status = 'succeeded',
        result = v_result,
        last_error = null,
        last_error_at = null,
        updated_at = now()
    where id = v_job.id;

    return jsonb_build_object(
      'ok', true, 'status', 'succeeded', 'attempts', v_attempt, 'result', v_result
    );
  end if;

  v_error := coalesce(
    v_error,
    nullif(v_result->>'message', ''),
    nullif(v_result->>'reason', ''),
    'Folgeaktion fehlgeschlagen'
  );

  if v_attempt >= v_job.max_attempts then
    update public.decision_follow_up_jobs
    set status = 'failed',
        result = v_result,
        last_error = left(v_error, 2000),
        last_error_at = now(),
        updated_at = now()
    where id = v_job.id;

    return jsonb_build_object(
      'ok', false, 'status', 'failed', 'attempts', v_attempt,
      'last_error', left(v_error, 2000), 'result', v_result
    );
  end if;

  -- 2, 4, 8, 16, 32 Minuten Abstand, höchstens 32.
  v_next := now() + make_interval(mins => (1 << least(v_attempt, 5)));

  update public.decision_follow_up_jobs
  set status = 'pending',
      result = v_result,
      last_error = left(v_error, 2000),
      last_error_at = now(),
      next_attempt_at = v_next,
      updated_at = now()
  where id = v_job.id;

  return jsonb_build_object(
    'ok', false, 'status', 'pending', 'attempts', v_attempt,
    'last_error', left(v_error, 2000), 'next_attempt_at', v_next, 'result', v_result
  );
end;
$$;

-- 4. Sammellauf: betroffene Entscheidungen und Briefe vorab in ID-Reihenfolge
--    sperren; keine Sammelsperre auf Aufträgen, keine Kreuzung mit dem Trigger.
create or replace function public.process_decision_follow_up_jobs(
  _limit integer default 20,
  _tenant uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
  v_decision_ids uuid[];
  v_letter_ids uuid[];
  v_result jsonb;
  v_succeeded integer := 0;
  v_pending integer := 0;
  v_failed integer := 0;
begin
  if _limit is null or _limit < 1 then
    _limit := 1;
  end if;
  if _limit > 100 then
    _limit := 100;
  end if;

  -- Kandidaten ohne Sperre ermitteln, dann alle betroffenen Entscheidungen und
  -- Briefe in globaler ID-Reihenfolge sperren. Das verhindert auch den Fall,
  -- dass zwei Entscheidungen denselben Brief referenzieren: Ein Batch hält
  -- nicht Brief A und wartet auf Entscheidung B, während der Antwort-Trigger
  -- B hält und auf Brief A wartet.
  select array_agg(distinct c.decision_id order by c.decision_id),
         array_agg(distinct l.id order by l.id) filter (where l.id is not null)
    into v_decision_ids, v_letter_ids
  from (
    select j.decision_id
    from public.decision_follow_up_jobs j
    join public.task_decisions d on d.id = j.decision_id
    where j.status in ('pending', 'failed')
      and j.next_attempt_at <= now()
      and j.attempts < j.max_attempts
      and (_tenant is null or d.tenant_id = _tenant)
    order by d.id, j.next_attempt_at asc, j.created_at asc
    limit _limit
  ) c
  join public.task_decisions d on d.id = c.decision_id
  left join lateral (
    select coalesce(
      d.letter_id,
      (regexp_match(coalesce(d.description, ''), 'letter_approval_letter_id:([0-9a-fA-F-]{36})'))[1]::uuid
    ) as letter_id
  ) x on true
  left join public.letters l on l.id = x.letter_id;

  if v_decision_ids is not null then
    perform 1
    from public.task_decisions d
    where d.id = any(v_decision_ids)
    order by d.id
    for update;
  end if;

  if v_letter_ids is not null then
    perform 1
    from public.letters l
    where l.id = any(v_letter_ids)
    order by l.id
    for update;
  end if;

  for v_id in
    select j.id
    from public.decision_follow_up_jobs j
    join public.task_decisions d on d.id = j.decision_id
    where d.id = any(v_decision_ids)
      and j.status in ('pending', 'failed')
      and j.next_attempt_at <= now()
      and j.attempts < j.max_attempts
    order by d.id, j.next_attempt_at asc, j.created_at asc
    limit _limit
  loop
    -- Ein paralleler Lauf kann den Auftrag inzwischen erledigt oder
    -- zurückgestellt haben; dann nicht erneut verarbeiten.
    if not exists (
      select 1
      from public.decision_follow_up_jobs j
      where j.id = v_id
        and j.status in ('pending', 'failed')
        and j.next_attempt_at <= now()
        and j.attempts < j.max_attempts
    ) then
      continue;
    end if;

    begin
      v_result := public.decision_follow_up_process_job(v_id);

      if coalesce((v_result->>'ok')::boolean, false) then
        v_succeeded := v_succeeded + 1;
      elsif v_result->>'status' = 'failed' then
        v_failed := v_failed + 1;
      else
        v_pending := v_pending + 1;
      end if;
    exception when others then
      update public.decision_follow_up_jobs
      set status = case when attempts + 1 >= max_attempts then 'failed' else 'pending' end,
          attempts = attempts + 1,
          last_error = left(SQLERRM, 2000),
          last_error_at = now(),
          next_attempt_at = now() + interval '5 minutes',
          updated_at = now()
      where id = v_id;

      v_failed := v_failed + 1;
    end;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'processed', v_succeeded + v_pending + v_failed,
    'succeeded', v_succeeded,
    'retried', v_pending,
    'failed', v_failed
  );
end;
$$;

comment on function public.process_decision_follow_up_jobs(integer, uuid)
  is 'Verarbeitet fällige Folgeaktions-Aufträge; sperrt betroffene Entscheidungen und Briefe vorab in ID-Reihenfolge, ohne Auftragsvorabsperre; für pg_cron und service_role.';

-- 5. Manueller Neustart: dieselbe Reihenfolge Entscheidung -> Auftrag.
create or replace function public.retry_decision_follow_up(_job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_job public.decision_follow_up_jobs;
  v_decision public.task_decisions;
begin
  if auth.uid() is null then
    raise exception 'Anmeldung fehlt' using errcode = '42501';
  end if;

  -- Sperrreihenfolge wie im Processor: Entscheidung -> Auftrag.
  select j.* into v_job
  from public.decision_follow_up_jobs j
  where j.id = _job_id;

  if v_job.id is null then
    raise exception 'Folgeaktion nicht gefunden' using errcode = '22023';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = v_job.decision_id
  for update;

  if v_decision.id is null then
    raise exception 'Folgeaktion nicht gefunden' using errcode = '22023';
  end if;

  select j.* into v_job
  from public.decision_follow_up_jobs j
  where j.id = _job_id
  for update;

  if v_job.id is null then
    raise exception 'Folgeaktion nicht gefunden' using errcode = '22023';
  end if;

  if v_decision.id is null
     or v_decision.tenant_id is null
     or not public.is_tenant_member(v_decision.tenant_id, auth.uid()) then
    raise exception 'Kein Zugriff auf diese Entscheidung' using errcode = '42501';
  end if;

  if v_decision.created_by <> auth.uid()
     and not public.is_tenant_config_admin(v_decision.tenant_id) then
    raise exception 'Nur der Ersteller oder die Büroleitung darf Folgeaktionen wiederholen'
      using errcode = '42501';
  end if;

  if v_job.status = 'succeeded' then
    return jsonb_build_object('ok', true, 'status', 'succeeded', 'already', true);
  end if;

  update public.decision_follow_up_jobs
  set status = 'pending',
      attempts = 0,
      next_attempt_at = now(),
      updated_at = now()
  where id = v_job.id;

  return public.decision_follow_up_process_job(v_job.id);
end;
$$;
