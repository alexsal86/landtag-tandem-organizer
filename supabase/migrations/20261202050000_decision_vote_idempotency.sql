-- Abstimmungen transaktional und idempotent.
--
-- Befund vor dieser Migration:
--  * decision_response_record las die bestehende Antwort und schrieb danach –
--    ohne Sperre. Zwei gleichzeitige Aufrufe (Doppelklick, E-Mail-Retry,
--    Matrix-Nachricht während eines Klicks) konnten beide "keine Antwort"
--    sehen und zwei Wurzelantworten anlegen; die Tabelle hatte dafür keinen
--    eindeutigen Schlüssel.
--  * Jede Wiederholung derselben Stimme lief als UPDATE, auch wenn sich nichts
--    änderte. Die Trigger für Benachrichtigung, Ergebnis-Meldung,
--    Aufgaben-Rückgabe und Verlauf feuern bei jedem UPDATE – Retries erzeugten
--    also doppelte Meldungen und erneute Aufgabenbewegungen.
--  * Eine Stimme konnte mit einer gleichzeitig archivierten Entscheidung
--    kollidieren, weil der Statuscheck ohne Sperre auf der Entscheidung lief.
--
-- Diese Migration macht den Schreibweg transaktional und idempotent:
--  1. Ein partieller Unique-Index erlaubt genau eine Wurzelantwort je
--     Entscheidung und Teilnehmerzeile (Rückfragen bleiben mehrfach möglich).
--     Bestehende Duplikate werden vorher zusammengeführt: die neueste Antwort
--     bleibt, Rückfragen der älteren hängen danach an ihr, die ältere Zeile
--     wird entfernt.
--  2. decision_response_record sperrt die Entscheidung (SHARE) und die
--     Teilnehmerzeile (UPDATE). Damit sind Status/Frist und Teilnahme während
--     des Schreibvorgangs stabil, und Stimmen derselben Person laufen
--     nacheinander statt parallel.
--  3. Ist die abgegebene Stimme identisch (Typ und Kommentar), wird nichts
--     geschrieben: die Antwort kommt als changed=false/idempotent=true zurück,
--     Trigger und Verlauf bleiben unberührt.
--  4. Ein Trigger verhindert, dass eine Antwort nachträglich einer anderen
--     Entscheidung oder Teilnehmerzeile zugeordnet wird.

-- 1. Duplikate zusammenführen.
do $$
declare
  v_pair record;
  v_keep uuid;
begin
  for v_pair in
    select r.decision_id, r.participant_id
    from public.task_decision_responses r
    where r.parent_response_id is null
    group by r.decision_id, r.participant_id
    having count(*) > 1
  loop
    select r.id into v_keep
    from public.task_decision_responses r
    where r.decision_id = v_pair.decision_id
      and r.participant_id = v_pair.participant_id
      and r.parent_response_id is null
    order by r.created_at desc, r.id desc
    limit 1;

    -- Rückfragen der älteren Duplikate an die verbleibende Antwort hängen.
    update public.task_decision_responses r
    set parent_response_id = v_keep
    where r.parent_response_id in (
      select d.id
      from public.task_decision_responses d
      where d.decision_id = v_pair.decision_id
        and d.participant_id = v_pair.participant_id
        and d.parent_response_id is null
        and d.id <> v_keep
    );

    delete from public.task_decision_responses r
    where r.decision_id = v_pair.decision_id
      and r.participant_id = v_pair.participant_id
      and r.parent_response_id is null
      and r.id <> v_keep;
  end loop;
end;
$$;

create unique index if not exists task_decision_responses_one_root_per_participant
  on public.task_decision_responses (decision_id, participant_id)
  where parent_response_id is null;

comment on index public.task_decision_responses_one_root_per_participant
  is 'Genau eine Wurzelantwort je Entscheidung und Teilnehmerzeile; Rückfragen (parent_response_id gesetzt) bleiben mehrfach erlaubt.';

-- 2. Antworten bleiben bei ihrer Entscheidung und Teilnehmerzeile.
create or replace function public.guard_decision_response_identity()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.decision_id is distinct from old.decision_id
     or new.participant_id is distinct from old.participant_id
     or new.parent_response_id is distinct from old.parent_response_id then
    raise exception 'Eine Antwort kann nicht nachträglich einer anderen Entscheidung, Person oder Antwort zugeordnet werden.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

alter function public.guard_decision_response_identity() owner to postgres;

drop trigger if exists guard_decision_response_identity on public.task_decision_responses;
create trigger guard_decision_response_identity
  before update of decision_id, participant_id, parent_response_id on public.task_decision_responses
  for each row execute function public.guard_decision_response_identity();

-- 3. Zentraler Schreibweg: gesperrt, transaktional, idempotent.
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
  -- Status und Frist bleiben für die Dauer des Schreibvorgangs stabil: eine
  -- gleichzeitige Archivierung wartet auf diese Sperre.
  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id
  for share;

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

alter function public.decision_response_record(uuid, uuid, text, text, text) owner to postgres;
revoke all on function public.decision_response_record(uuid, uuid, text, text, text)
  from public, anon, authenticated, service_role;

comment on function public.decision_response_record(uuid, uuid, text, text, text)
  is 'Einziger Schreibvorgang für Abstimmungen; sperrt Entscheidung und Teilnehmerzeile, prüft Status, Frist, Option, Kommentarpflicht, Teilnahme und Mitgliedschaft und behandelt identische Wiederholungen idempotent.';

-- Selbsttest: Wiederholung, Wechsel, Kommentaränderung, Duplikatsperre.
create or replace function public.decision_vote_idempotency_selftest(p_tenant uuid)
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
  v_first jsonb;
  v_repeat jsonb;
  v_changed jsonb;
  v_comment_changed jsonb;
  v_updated_before timestamptz;
  v_updated_after timestamptz;
  v_duplicate_blocked boolean := false;
  v_history_single boolean := false;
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
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Idempotenz nicht prüfbar.');
  end if;

  begin
    insert into public.task_decisions (title, description, status, created_by, tenant_id, response_options)
    values ('[SELFTEST] Idempotenz', '[SELFTEST]', 'active', v_other, p_tenant,
            '[{"key":"yes"},{"key":"no"}]'::jsonb)
    returning id into v_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_decision, v_actor)
    returning id into v_participant;

    v_first := public.decision_response_record(v_decision, v_participant, 'yes');
    select r.updated_at into v_updated_before
    from public.task_decision_responses r where r.id = (v_first->>'response_id')::uuid;

    v_repeat := public.decision_response_record(v_decision, v_participant, 'yes');

    select r.updated_at into v_updated_after
    from public.task_decision_responses r where r.id = (v_first->>'response_id')::uuid;

    v_changed := public.decision_response_record(v_decision, v_participant, 'no');
    v_comment_changed := public.decision_response_record(v_decision, v_participant, 'no', 'Ergänzung');

    begin
      insert into public.task_decision_responses (decision_id, participant_id, response_type)
      values (v_decision, v_participant, 'yes');
    exception when unique_violation then
      v_duplicate_blocked := true;
    end;

    -- Eine Zeile beim Anlegen, eine beim Typwechsel; die identische
    -- Wiederholung und die reine Kommentaränderung erzeugen keine weitere.
    select count(*) = 2 into v_history_single
    from public.task_decision_response_history h
    where h.decision_id = v_decision;

    delete from public.task_decision_responses where decision_id = v_decision;
    delete from public.task_decision_participants where decision_id = v_decision;
    delete from public.task_decisions where id = v_decision;
  exception when others then
    return jsonb_build_object('ok', false, 'message', SQLERRM);
  end;

  return jsonb_build_object(
    'ok', coalesce((v_first->>'created')::boolean, false)
      and coalesce((v_first->>'changed')::boolean, false)
      and coalesce((v_repeat->>'created')::boolean, true) = false
      and coalesce((v_repeat->>'changed')::boolean, true) = false
      and coalesce((v_repeat->>'idempotent')::boolean, false)
      and (v_first->>'response_id') = (v_repeat->>'response_id')
      and v_updated_before is not distinct from v_updated_after
      and coalesce((v_changed->>'changed')::boolean, false)
      and v_changed->>'previous_response_type' = 'yes'
      and coalesce((v_comment_changed->>'changed')::boolean, false)
      and v_duplicate_blocked
      and v_history_single,
    'checks', jsonb_build_object(
      'first_created', v_first->>'created',
      'repeat_idempotent', v_repeat->>'idempotent',
      'repeat_changed', v_repeat->>'changed',
      'same_response_id', (v_first->>'response_id') = (v_repeat->>'response_id'),
      'updated_at_unchanged', v_updated_before is not distinct from v_updated_after,
      'type_change_previous', v_changed->>'previous_response_type',
      'comment_change_changed', v_comment_changed->>'changed',
      'duplicate_insert_blocked', v_duplicate_blocked,
      'single_history_per_response', v_history_single
    )
  );
end;
$$;

alter function public.decision_vote_idempotency_selftest(uuid) owner to postgres;
revoke all on function public.decision_vote_idempotency_selftest(uuid) from public, anon;
grant execute on function public.decision_vote_idempotency_selftest(uuid) to authenticated;
