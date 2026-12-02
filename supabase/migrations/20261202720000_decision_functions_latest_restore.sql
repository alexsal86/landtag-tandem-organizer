-- Entscheidungsfunktionen auf den neuesten Stand zurückbringen.
--
-- Befund aus dem Selbsttest (Szenario Entscheidungen, Schritt "Wiederholte
-- Stimmen ändern nichts und erzeugen keine Duplikate"):
--   Idempotenz-Selbsttest fehlgeschlagen.
--
-- Ursache: Die Neuauslieferung 20261202680000 hat den Fristregel-Selbsttest aus
-- einer Datei geschnitten, die auch andere Funktionen enthält, und dabei
-- `decision_response_record` auf die Fassung von 20261202040000 zurückgesetzt
-- (die idempotente Fassung stammt aus 20261202050000, die Sperrreihenfolge aus
-- 20261202310000), ebenso `set_decision_status` (statt 20261202320000) und
-- `guard_decision_status_transition` (statt 20261202230000). Ohne die
-- idempotente Fassung führt eine identische Wiederholung ein UPDATE aus und
-- liefert kein `idempotent`-Feld; der Selbsttest konnte die Wiederholung
-- deshalb nicht bestätigen.
--
-- Diese Migration stellt die drei Funktionen in ihrer jeweils neuesten Fassung
-- wieder her. Der Selbsttest selbst bleibt unverändert.

create or replace function public.guard_decision_status_transition()
returns trigger
language plpgsql
security definer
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
revoke all on function public.guard_decision_status_transition() from public, anon;
grant execute on function public.guard_decision_status_transition() to authenticated, service_role;

comment on function public.guard_decision_status_transition()
  is 'Prüft Statuswechsel über decision_status_transition_allowed; läuft als security definer, damit die Regel nicht an Client-Rechten scheitert.';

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

-- Die mandantenlose Überladung bleibt wie in 20261202320000 gesperrt: nur die
-- Fassung mit Büro-Parameter ist der Weg aus der Oberfläche. In Datenbanken,
-- in denen die alte Überladung nie angelegt wurde, ist der Schritt ein No-op.
do $$
begin
  revoke execute on function public.set_decision_status(uuid, text) from public, anon, authenticated;
exception
  when undefined_function then null;
end
$$;
