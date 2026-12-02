-- Fehlgeschlagene fachliche Folgeaktionen von Entscheidungen werden persistent
-- und idempotent wiederholt, statt nur als Warnung zu verschwinden.
--
-- Befund vor dieser Migration:
--  * decision_apply_follow_ups fing Fehler von Brieffreigabe/-rückgabe und
--    Terminanlage ab und schrieb nur `raise warning`. Ein Fehler nach dem
--    Speichern der Stimme war damit dauerhaft verloren.
--  * Auch fachliche Ablehnungen (z. B. Brief nicht im Status
--    pending_approval) wurden nicht festgehalten.
--
-- Diese Migration:
--  1. decision_follow_up_jobs hält je Entscheidung und Folgeart genau einen
--     Auftrag (unique decision_id, kind). Der Auftrag speichert Antwort,
--     Handelnde, Fehlertext, Versuche und nächsten Versuch.
--  2. Der Antwort-Trigger legt bei Fehlern einen Auftrag an und markiert ihn
--     bei späterem Erfolg als erledigt; die Stimme bleibt gültig.
--  3. decision_follow_up_process_job verarbeitet genau einen Auftrag unter
--     Zeilensperre, mit Subtransaktion (keine Teilwirkung bei Fehlern),
--     exponentiellem Backoff und Endstatus `failed` nach max_attempts.
--  4. process_decision_follow_up_jobs verarbeitet fällige Aufträge mit
--     SKIP LOCKED; pg_cron ruft ihn alle 5 Minuten auf.
--  5. retry_decision_follow_up erlaubt Ersteller und Büroleitung den manuellen
--     Neustart eines fehlgeschlagenen Auftrags.
--  6. get_decision_follow_up_jobs und get_decision_follow_up_failures machen
--     Fehlerstatus und Fehlertext für die Oberfläche sichtbar (nur nach
--     can_access_decision).
--  7. decision_follow_up_retry_selftest prüft Fehlerfesthaltung, Wiederholung,
--     Idempotenz und den sichtbaren Endstatus.

-- 1. Persistente Aufträge.
create table if not exists public.decision_follow_up_jobs (
  id uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.task_decisions(id) on delete cascade,
  response_id uuid references public.task_decision_responses(id) on delete cascade,
  kind text not null check (kind in ('letter_approval', 'letter_revision', 'appointment_request')),
  actor uuid,
  response_type text,
  comment text,
  status text not null default 'pending' check (status in ('pending', 'processing', 'succeeded', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  next_attempt_at timestamptz not null default now(),
  last_attempt_at timestamptz,
  last_error text,
  last_error_at timestamptz,
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (decision_id, kind)
);

alter table public.decision_follow_up_jobs owner to postgres;
alter table public.decision_follow_up_jobs enable row level security;
revoke all on table public.decision_follow_up_jobs from public, anon, authenticated;

create index if not exists decision_follow_up_jobs_due_idx
  on public.decision_follow_up_jobs (next_attempt_at)
  where status in ('pending', 'failed');

create index if not exists decision_follow_up_jobs_status_idx
  on public.decision_follow_up_jobs (decision_id, status);

comment on table public.decision_follow_up_jobs
  is 'Persistente, idempotente Wiederholung fehlgeschlagener Entscheidungs-Folgeaktionen; je Entscheidung und Art genau ein Auftrag.';

-- 2. Fehler festhalten und Erfolg auflösen (nur intern).
create or replace function public.decision_follow_up_enqueue_failure(
  _decision_id uuid,
  _response_id uuid,
  _kind text,
  _actor uuid,
  _response_type text,
  _comment text,
  _error text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
begin
  insert into public.decision_follow_up_jobs (
    decision_id, response_id, kind, actor, response_type, comment,
    status, last_error, last_error_at, next_attempt_at
  ) values (
    _decision_id, _response_id, _kind, _actor, _response_type, _comment,
    'pending', left(coalesce(nullif(btrim(_error), ''), 'Unbekannter Fehler'), 2000), now(), now() + interval '1 minute'
  )
  on conflict (decision_id, kind) do update
  set response_id = excluded.response_id,
      actor = excluded.actor,
      response_type = excluded.response_type,
      comment = excluded.comment,
      last_error = excluded.last_error,
      last_error_at = excluded.last_error_at,
      -- Ein bereits erledigter Auftrag bleibt erledigt; ein laufender bleibt
      -- laufend. Sonst beginnt die Wiederholung mit frischen Versuchen.
      status = case
        when decision_follow_up_jobs.status in ('succeeded', 'processing') then decision_follow_up_jobs.status
        else 'pending'
      end,
      attempts = case
        when decision_follow_up_jobs.status in ('succeeded', 'processing') then decision_follow_up_jobs.attempts
        else 0
      end,
      next_attempt_at = case
        when decision_follow_up_jobs.status in ('succeeded', 'processing') then decision_follow_up_jobs.next_attempt_at
        else now() + interval '1 minute'
      end,
      updated_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

alter function public.decision_follow_up_enqueue_failure(uuid, uuid, text, uuid, text, text, text) owner to postgres;
revoke all on function public.decision_follow_up_enqueue_failure(uuid, uuid, text, uuid, text, text, text)
  from public, anon, authenticated;

create or replace function public.decision_follow_up_resolve(
  _decision_id uuid,
  _kind text,
  _result jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  update public.decision_follow_up_jobs
  set status = 'succeeded',
      result = _result,
      last_error = null,
      last_error_at = null,
      updated_at = now()
  where decision_id = _decision_id
    and kind = _kind
    and status <> 'succeeded';
end;
$$;

alter function public.decision_follow_up_resolve(uuid, text, jsonb) owner to postgres;
revoke all on function public.decision_follow_up_resolve(uuid, text, jsonb)
  from public, anon, authenticated;

-- 3. Trigger: Fehler persistieren, Erfolg auflösen, Stimme bleibt gültig.
create or replace function public.decision_apply_follow_ups()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
  v_actor uuid;
  v_result jsonb;
  v_error text;
  v_letter_kind text;
begin
  if new.parent_response_id is not null then
    return new;
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = new.decision_id;

  if v_decision.id is null or v_decision.status not in ('active', 'open') then
    return new;
  end if;

  select p.user_id into v_actor
  from public.task_decision_participants p
  where p.id = new.participant_id;

  v_letter_kind := case
    when new.response_type in ('approve', 'yes') then 'letter_approval'
    when new.response_type in ('reject', 'no') then 'letter_revision'
    else null
  end;

  -- Ein Antwortwechsel derselben Person macht den alten, noch nicht
  -- angewendeten Brief-Auftrag gegenstandslos. Bereits angewendete Wirkungen
  -- sind durch decision_follow_up_effects geschützt und werden nicht gelöscht.
  delete from public.decision_follow_up_jobs j
  using public.task_decision_responses r
  where j.response_id = r.id
    and r.participant_id = new.participant_id
    and j.decision_id = new.decision_id
    and j.kind in ('letter_approval', 'letter_revision')
    and (v_letter_kind is null or j.kind <> v_letter_kind)
    and j.status in ('pending', 'failed');

  begin
    v_result := public.decision_letter_follow_up(
      new.decision_id, new.id, coalesce(v_actor, new.participant_id), new.response_type, new.comment
    );

    if v_letter_kind is not null then
      if coalesce((v_result->>'ok')::boolean, false) and not (v_result ? 'skipped') then
        perform public.decision_follow_up_resolve(new.decision_id, v_letter_kind, v_result);
      else
        v_error := coalesce(v_result->>'message', v_result->>'reason', 'Brief-Folgeaktion fehlgeschlagen');
        if v_result ? 'status_value' then
          v_error := v_error || ' (' || (v_result->>'status_value') || ')';
        end if;
        perform public.decision_follow_up_enqueue_failure(
          new.decision_id, new.id, v_letter_kind,
          coalesce(v_actor, new.participant_id), new.response_type, new.comment, v_error
        );
      end if;
    end if;
  exception when others then
    if v_letter_kind is not null then
      perform public.decision_follow_up_enqueue_failure(
        new.decision_id, new.id, v_letter_kind,
        coalesce(v_actor, new.participant_id), new.response_type, new.comment, sqlerrm
      );
    end if;
    raise warning 'decision letter follow-up queued for retry: %', sqlerrm;
  end;

  -- Ohne Zusage ist ein noch nicht angewendeter Termin-Auftrag gegenstandslos.
  if new.response_type <> 'yes' then
    delete from public.decision_follow_up_jobs j
    using public.task_decision_responses r
    where j.response_id = r.id
      and r.participant_id = new.participant_id
      and j.decision_id = new.decision_id
      and j.kind = 'appointment_request'
      and j.status in ('pending', 'failed');
  end if;

  begin
    v_result := public.decision_appointment_follow_up(
      new.decision_id, new.id, coalesce(v_actor, v_decision.created_by), new.response_type
    );

    if coalesce((v_result->>'ok')::boolean, false) and not (v_result ? 'skipped') then
      perform public.decision_follow_up_resolve(new.decision_id, 'appointment_request', v_result);
    elsif (v_result->>'reason') <> 'not_appointment_request'
      and (v_result->>'reason') is distinct from 'decision_missing' then
      v_error := coalesce(v_result->>'message', v_result->>'reason', 'Termin-Folgeaktion fehlgeschlagen');
      perform public.decision_follow_up_enqueue_failure(
        new.decision_id, new.id, 'appointment_request',
        coalesce(v_actor, v_decision.created_by), new.response_type, new.comment, v_error
      );
    end if;
  exception when others then
    perform public.decision_follow_up_enqueue_failure(
      new.decision_id, new.id, 'appointment_request',
      coalesce(v_actor, v_decision.created_by), new.response_type, new.comment, sqlerrm
    );
    raise warning 'decision appointment follow-up queued for retry: %', sqlerrm;
  end;

  return new;
end;
$$;

alter function public.decision_apply_follow_ups() owner to postgres;

-- 4. Ein Auftrag unter Sperre; Fehler in einer Subtransaktion ohne Teilwirkung.
create or replace function public.decision_follow_up_process_job(_job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_job public.decision_follow_up_jobs;
  v_result jsonb;
  v_error text;
  v_attempt integer;
  v_next timestamptz;
begin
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

alter function public.decision_follow_up_process_job(uuid) owner to postgres;
revoke all on function public.decision_follow_up_process_job(uuid) from public, anon, authenticated;

-- 5. Fällige Aufträge mit SKIP LOCKED; optional auf einen Mandanten begrenzt.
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

  for v_id in
    select j.id
    from public.decision_follow_up_jobs j
    join public.task_decisions d on d.id = j.decision_id
    where j.status in ('pending', 'failed')
      and j.next_attempt_at <= now()
      and j.attempts < j.max_attempts
      and (_tenant is null or d.tenant_id = _tenant)
    order by j.next_attempt_at asc, j.created_at asc
    limit _limit
    for update of j skip locked
  loop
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

alter function public.process_decision_follow_up_jobs(integer, uuid) owner to postgres;
revoke all on function public.process_decision_follow_up_jobs(integer, uuid) from public, anon, authenticated;
grant execute on function public.process_decision_follow_up_jobs(integer, uuid) to service_role;

comment on function public.process_decision_follow_up_jobs(integer, uuid)
  is 'Verarbeitet fällige Folgeaktions-Aufträge mit SKIP LOCKED; für pg_cron und service_role.';

-- 6. Manueller Neustart durch Ersteller oder Büroleitung.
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

  select j.* into v_job
  from public.decision_follow_up_jobs j
  where j.id = _job_id
  for update;

  if v_job.id is null then
    raise exception 'Folgeaktion nicht gefunden' using errcode = '22023';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = v_job.decision_id;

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

alter function public.retry_decision_follow_up(uuid) owner to postgres;
revoke all on function public.retry_decision_follow_up(uuid) from public, anon;
grant execute on function public.retry_decision_follow_up(uuid) to authenticated;

comment on function public.retry_decision_follow_up(uuid)
  is 'Startet einen fehlgeschlagenen Folgeaktions-Auftrag neu; nur Ersteller oder Büroleitung.';

-- 7. Sichtbarer Status für die Detailansicht.
create or replace function public.get_decision_follow_up_jobs(_decision_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_payload jsonb;
begin
  if auth.uid() is null or not public.can_access_decision(_decision_id, auth.uid()) then
    raise exception 'Kein Zugriff auf diese Entscheidung' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', j.id,
    'kind', j.kind,
    'status', j.status,
    'attempts', j.attempts,
    'max_attempts', j.max_attempts,
    'last_error', j.last_error,
    'last_error_at', j.last_error_at,
    'next_attempt_at', j.next_attempt_at,
    'last_attempt_at', j.last_attempt_at,
    'created_at', j.created_at,
    'updated_at', j.updated_at
  ) order by j.created_at), '[]'::jsonb)
  into v_payload
  from public.decision_follow_up_jobs j
  where j.decision_id = _decision_id;

  return v_payload;
end;
$$;

alter function public.get_decision_follow_up_jobs(uuid) owner to postgres;
revoke all on function public.get_decision_follow_up_jobs(uuid) from public, anon;
grant execute on function public.get_decision_follow_up_jobs(uuid) to authenticated;

-- 8. Sichtbarer Fehlerstatus für die Übersicht (nur eigene/sichtbare Entscheidungen).
create or replace function public.get_decision_follow_up_failures()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_payload jsonb;
begin
  if auth.uid() is null then
    raise exception 'Anmeldung fehlt' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(row_to_json(summary)), '[]'::jsonb)
  into v_payload
  from (
    select j.decision_id,
           count(*) filter (where j.status = 'failed') as failed,
           count(*) filter (where j.status in ('pending', 'processing')) as pending
    from public.decision_follow_up_jobs j
    where j.status in ('failed', 'pending', 'processing')
      and public.can_access_decision(j.decision_id, auth.uid())
    group by j.decision_id
  ) summary;

  return v_payload;
end;
$$;

alter function public.get_decision_follow_up_failures() owner to postgres;
revoke all on function public.get_decision_follow_up_failures() from public, anon;
grant execute on function public.get_decision_follow_up_failures() to authenticated;

-- 9. Selbsttest: Fehler wird festgehalten, wiederholt, idempotent abgeschlossen
--    und bleibt bis zur Behebung sichtbar.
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

    select count(*), min(a.id) into v_appointment_count, v_appointment
    from public.appointments a
    where a.task_decision_id = v_appointment_decision;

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

-- 10. Wiederholung alle 5 Minuten, nur wenn pg_cron vorhanden ist.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'process-decision-follow-up-jobs') then
      perform cron.unschedule('process-decision-follow-up-jobs');
    end if;
    perform cron.schedule(
      'process-decision-follow-up-jobs',
      '*/5 * * * *',
      'select public.process_decision_follow_up_jobs(20);'
    );
  else
    raise notice 'pg_cron fehlt – Folgeaktionen werden nicht automatisch wiederholt';
  end if;
end $$;
