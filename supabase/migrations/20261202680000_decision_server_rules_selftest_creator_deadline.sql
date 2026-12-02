-- Fristregeln-Selbsttest verlängert die Frist als Ersteller.
--
-- Befund aus dem Selbsttest (Szenario Entscheidungen, Schritt
-- "Frist, Statusübergänge und Antwortoptionen prüft die Datenbank"):
--   Nur das Jour-Fixe-Ergebnis darf geändert werden
--
-- Ursache: Der Selbsttest verlängerte die Antwortfrist per direktem UPDATE,
-- während er als Teilnehmer auftrat. Der Trigger
-- `guard_meeting_decision_documentation` lässt an einer Entscheidung aber nur
-- den Ersteller ändern; wer nicht Ersteller ist, darf ausschließlich
-- `meeting_result`, `meeting_id` und `updated_at` fortschreiben (Jour-Fixe-
-- Dokumentation). Die Prüfung "verlängerte Frist lässt die Stimme zu" kam
-- damit nie zum Zug.
--
-- Diese Migration liefert denselben Selbsttest unter neuer Version erneut aus
-- und führt die Fristverlängerung aus der Sicht des Erstellers aus (Umschalten
-- der JWT-Claims wie im Inbox-Selbsttest, danach zurück). Die geprüften Regeln
-- und der Trigger bleiben unverändert.

create or replace function public.decision_status_transition_allowed(_from text, _to text)
returns boolean
language sql
immutable
as $$
  select coalesce(_from = _to, false)
      or (_from = 'open' and _to = 'active')
      or (_from = 'active' and _to = 'open')
      or (_from in ('open', 'active') and _to = 'archived')
      or (_from = 'archived' and _to = 'active')
$$;

alter function public.decision_status_transition_allowed(text, text) owner to postgres;
revoke all on function public.decision_status_transition_allowed(text, text) from public, anon, authenticated;

create or replace function public.guard_decision_status_transition()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status not in ('open', 'active', 'archived') then
    raise exception 'Unbekannter Status für Entscheidungen: %', new.status using errcode = '22023';
  end if;

  if not public.decision_status_transition_allowed(old.status, new.status) then
    raise exception 'Dieser Statuswechsel ist für Entscheidungen nicht zulässig (% → %).',
      old.status, new.status using errcode = '22023';
  end if;

  return new;
end;
$$;

alter function public.guard_decision_status_transition() owner to postgres;

drop trigger if exists guard_decision_status_transition on public.task_decisions;
create trigger guard_decision_status_transition
  before update of status on public.task_decisions
  for each row execute function public.guard_decision_status_transition();

-- Antwortoptionen bleiben stabil, sobald abgestimmt wurde.
create or replace function public.guard_decision_response_options()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.response_options is not distinct from old.response_options then
    return new;
  end if;

  if old.status not in ('open', 'active') then
    raise exception 'Antwortoptionen einer abgeschlossenen Entscheidung können nicht geändert werden.'
      using errcode = '22023';
  end if;

  if exists (
    select 1 from public.task_decision_responses r
    where r.decision_id = new.id
      and r.parent_response_id is null
  ) then
    raise exception 'Antwortoptionen können nicht mehr geändert werden, sobald jemand geantwortet hat.'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

alter function public.guard_decision_response_options() owner to postgres;

drop trigger if exists guard_decision_response_options on public.task_decisions;
create trigger guard_decision_response_options
  before update of response_options on public.task_decisions
  for each row execute function public.guard_decision_response_options();

-- Einziger Weg für Statuswechsel aus der Oberfläche.
create or replace function public.set_decision_status(
  _decision_id uuid,
  _status text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
  v_archived_at timestamptz;
  v_archived_by uuid;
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
    raise exception 'Nur der Ersteller oder die Büroleitung darf den Status ändern.' using errcode = '42501';
  end if;

  if _status not in ('open', 'active', 'archived') then
    raise exception 'Unbekannter Status für Entscheidungen: %', _status using errcode = '22023';
  end if;

  if v_decision.status = _status then
    return jsonb_build_object(
      'decision_id', v_decision.id,
      'status', v_decision.status,
      'changed', false,
      'archived_at', v_decision.archived_at,
      'archived_by', v_decision.archived_by
    );
  end if;

  if not public.decision_status_transition_allowed(v_decision.status, _status) then
    raise exception 'Dieser Statuswechsel ist für Entscheidungen nicht zulässig (% → %).',
      v_decision.status, _status using errcode = '22023';
  end if;

  if _status = 'archived' then
    v_archived_at := now();
    v_archived_by := auth.uid();
  else
    v_archived_at := null;
    v_archived_by := null;
  end if;

  update public.task_decisions d
  set status = _status,
      archived_at = v_archived_at,
      archived_by = v_archived_by,
      updated_at = now()
  where d.id = _decision_id;

  return jsonb_build_object(
    'decision_id', _decision_id,
    'status', _status,
    'changed', true,
    'archived_at', v_archived_at,
    'archived_by', v_archived_by
  );
end;
$$;

alter function public.set_decision_status(uuid, text) owner to postgres;
revoke all on function public.set_decision_status(uuid, text) from public, anon;
grant execute on function public.set_decision_status(uuid, text) to authenticated, service_role;

comment on function public.set_decision_status(uuid, text)
  is 'Einziger Weg für Statuswechsel von Entscheidungen; prüft Ersteller/Büroleitung und die erlaubten Übergänge.';

-- Zentraler Abstimmungsweg mit Fristprüfung.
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
begin
  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id;

  if v_decision.id is null then
    raise exception 'Diese Entscheidung existiert nicht.' using errcode = '22023';
  end if;

  if v_decision.status not in ('active', 'open') then
    raise exception 'Diese Entscheidung ist nicht mehr offen.' using errcode = '22023';
  end if;

  if v_decision.response_deadline is not null and now() > v_decision.response_deadline then
    raise exception 'Die Antwortfrist dieser Entscheidung ist abgelaufen.' using errcode = '22023';
  end if;

  select p.* into v_participant
  from public.task_decision_participants p
  where p.id = _participant_id
    and p.decision_id = _decision_id;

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
  limit 1;

  if v_response.id is null then
    insert into public.task_decision_responses (decision_id, participant_id, response_type, comment)
    values (_decision_id, _participant_id, _response_type, v_comment)
    returning * into v_response;
    v_created := true;
  else
    v_previous_type := v_response.response_type;
    update public.task_decision_responses
    set response_type = _response_type,
        comment = v_comment,
        updated_at = now()
    where id = v_response.id
    returning * into v_response;
  end if;

  return jsonb_build_object(
    'ok', true,
    'decision_id', _decision_id,
    'participant_id', _participant_id,
    'response_id', v_response.id,
    'response_type', v_response.response_type,
    'comment', v_response.comment,
    'created', v_created,
    'previous_response_type', v_previous_type,
    'source', coalesce(nullif(btrim(coalesce(_source, '')), ''), 'app')
  );
end;
$$;

alter function public.decision_response_record(uuid, uuid, text, text, text) owner to postgres;
revoke all on function public.decision_response_record(uuid, uuid, text, text, text)
  from public, anon, authenticated, service_role;

comment on function public.decision_response_record(uuid, uuid, text, text, text)
  is 'Einziger Schreibvorgang für Abstimmungen; prüft Status, Frist, Option, Kommentarpflicht, Teilnahme und Mitgliedschaft.';

-- Selbsttest: Frist, Statusübergänge, Berechtigung und stabile Antwortoptionen.
create or replace function public.decision_server_rules_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_other uuid;
  v_decision uuid;
  v_participant uuid;
  v_token text;
  v_creator_decision uuid;
  v_creator_participant uuid;
  v_creator_token text;
  v_deadline_rejected boolean := false;
  v_token_deadline_rejected boolean := false;
  v_deadline_change_accepted boolean := false;
  v_options_locked boolean := false;
  v_transition_allowed boolean := false;
  v_transition_rejected boolean := false;
  v_invalid_status_rejected boolean := false;
  v_foreign_status_rejected boolean := false;
  v_old_claims text;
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
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Frist- und Statusregeln nicht prüfbar.');
  end if;

  begin
    -- 1. Abgelaufene Frist: beide Eintrittspunkte lehnen ab.
    insert into public.task_decisions (title, description, status, created_by, tenant_id, response_deadline, response_options)
    values ('[SELFTEST] Frist', '[SELFTEST]', 'active', v_other, p_tenant, now() - interval '1 hour',
            '[{"key":"yes"},{"key":"no"}]'::jsonb)
    returning id into v_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_decision, v_actor)
    returning id, token into v_participant, v_token;

    begin
      perform public.respond_to_decision(v_decision, 'yes');
    exception when others then
      v_deadline_rejected := true;
    end;

    begin
      perform public.respond_to_decision_with_token(v_token, 'yes', null, 'email');
    exception when others then
      v_token_deadline_rejected := true;
    end;

    -- Frist verlängern: Abstimmung wird angenommen. Der Trigger
    -- guard_meeting_decision_documentation lässt an einer Entscheidung nur den
    -- Ersteller ändern (alle anderen ausschließlich das Jour-Fixe-Ergebnis);
    -- Ersteller ist hier die zweite Person. Die Verlängerung wird deshalb aus
    -- deren Sicht ausgeführt, wie im Inbox-Selbsttest üblich.
    v_old_claims := current_setting('request.jwt.claims', true);
    PERFORM set_config('request.jwt.claims',
      json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
    BEGIN
      update public.task_decisions
      set response_deadline = now() + interval '1 day'
      where id = v_decision;

      PERFORM set_config('request.jwt.claims', coalesce(v_old_claims, ''), true);
    EXCEPTION WHEN OTHERS THEN
      PERFORM set_config('request.jwt.claims', coalesce(v_old_claims, ''), true);
      RAISE;
    END;

    perform public.respond_to_decision(v_decision, 'yes');
    v_deadline_change_accepted := exists (
      select 1 from public.task_decision_responses r
      where r.decision_id = v_decision and r.participant_id = v_participant
    );

    -- 2. Antwortoptionen sind gesperrt, sobald geantwortet wurde.
    begin
      update public.task_decisions
      set response_options = '[{"key":"yes"},{"key":"no"},{"key":"question"}]'::jsonb
      where id = v_decision;
    exception when others then
      v_options_locked := true;
    end;

    -- 3. Statusübergänge und Berechtigung am eigenen Entscheid.
    insert into public.task_decisions (title, description, status, created_by, tenant_id)
    values ('[SELFTEST] Status', '[SELFTEST]', 'open', v_actor, p_tenant)
    returning id into v_creator_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_creator_decision, v_other)
    returning id, token into v_creator_participant, v_creator_token;

    perform public.set_decision_status(v_creator_decision, 'active');
    perform public.set_decision_status(v_creator_decision, 'archived');
    perform public.set_decision_status(v_creator_decision, 'active');
    v_transition_allowed := (
      select d.status = 'active' and d.archived_at is null and d.archived_by is null
      from public.task_decisions d where d.id = v_creator_decision
    );

    -- archived → open ist kein zulässiger Übergang.
    perform public.set_decision_status(v_creator_decision, 'archived');
    begin
      perform public.set_decision_status(v_creator_decision, 'open');
    exception when others then
      v_transition_rejected := true;
    end;

    begin
      perform public.set_decision_status(v_creator_decision, 'closed');
    exception when others then
      v_invalid_status_rejected := true;
    end;

    -- Berechtigung: wer nicht Ersteller oder Büroleitung ist, darf nicht umschalten.
    begin
      perform public.set_decision_status(v_decision, 'archived');
    exception when others then
      v_foreign_status_rejected := true;
    end;

    delete from public.task_decision_responses where decision_id in (v_decision, v_creator_decision);
    delete from public.task_decision_participants where decision_id in (v_decision, v_creator_decision);
    delete from public.task_decisions where id in (v_decision, v_creator_decision);
  exception when others then
    return jsonb_build_object('ok', false, 'message', SQLERRM);
  end;

  return jsonb_build_object(
    'ok', v_deadline_rejected and v_token_deadline_rejected
      and v_deadline_change_accepted and v_options_locked
      and v_transition_allowed and v_transition_rejected and v_invalid_status_rejected
      and v_foreign_status_rejected,
    'checks', jsonb_build_object(
      'deadline_rejected', v_deadline_rejected,
      'token_deadline_rejected', v_token_deadline_rejected,
      'deadline_change_accepted', v_deadline_change_accepted,
      'options_locked_after_response', v_options_locked,
      'allowed_transitions', v_transition_allowed,
      'archived_to_open_rejected', v_transition_rejected,
      'invalid_status_rejected', v_invalid_status_rejected,
      'foreign_status_rejected', v_foreign_status_rejected
    )
  );
end;
$$;

alter function public.decision_server_rules_selftest(uuid) owner to postgres;
revoke all on function public.decision_server_rules_selftest(uuid) from public, anon;
grant execute on function public.decision_server_rules_selftest(uuid) to authenticated;
