-- Ein Abstimmungsweg für alle Kanäle.
--
-- Befund vor dieser Migration:
--  * Die Detailansicht (TaskDecisionResponse) schrieb task_decision_responses
--    direkt per INSERT/UPDATE – ohne Status-, Options- oder Kommentarprüfung.
--  * Der E-Mail-Link (process-decision-response) prüfte Optionsschlüssel und
--    Kommentarpflicht selbst und meldete den Abschluss zusätzlich per
--    create_notification; der Trigger notify_decision_response_events macht das
--    bereits.
--  * Der Matrix-Handler hatte eine dritte Fassung derselben Prüfungen, verbot
--    Änderungen ("bereits geantwortet") und meldete den Abschluss erneut.
--
-- Diese Migration zieht die Fachlogik in genau eine Funktion:
--  1. decision_response_record ist der einzige Schreibvorgang für Wurzelantworten:
--     Zugriff auf die Entscheidung, offener Status, Zugehörigkeit der
--     Teilnehmerzeile, Ersteller-Sperre, konfigurierte Antwortoption,
--     Kommentarpflicht und genau eine Antwortzeile je Teilnehmer.
--  2. respond_to_decision bleibt der Weg für angemeldete Personen
--     (Detailansicht, Schnellabstimmung) und löst die Teilnehmerzeile über
--     auth.uid() auf.
--  3. respond_to_decision_with_token ist der Weg für E-Mail-Link und Matrix:
--     Der Token der Teilnehmerzeile ist die Berechtigung; die Funktion ist nur
--     für service_role ausführbar, damit sie nicht am Kombinationsweg vorbei
--     von Clients aufgerufen werden kann.
--  4. Der Abschluss wird weiterhin ausschließlich vom Trigger gemeldet.
--
-- Alle drei Funktionen liefern dieselbe Antwortform (response_id,
-- response_type, created, previous_response_type, source), damit die Kanäle
-- dieselben Fälle unterscheiden können.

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
  is 'Einziger Schreibvorgang für Abstimmungen; wird nur von respond_to_decision und respond_to_decision_with_token aufgerufen.';

-- Angemeldete Personen: Detailansicht und Schnellabstimmung.
create or replace function public.respond_to_decision(
  _decision_id uuid,
  _response_type text,
  _comment text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_participant_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.task_decisions d
    where d.id = _decision_id
      and public.is_tenant_member(d.tenant_id, auth.uid())
      and public.user_can_access_task_decision(d.id, auth.uid())
  ) then
    raise exception 'Diese Entscheidung ist nicht zugänglich.' using errcode = '42501';
  end if;

  select p.id into v_participant_id
  from public.task_decision_participants p
  where p.decision_id = _decision_id
    and p.user_id = auth.uid()
  limit 1;

  if v_participant_id is null then
    raise exception 'Du bist nicht Teilnehmer dieser Entscheidung.' using errcode = '42501';
  end if;

  return public.decision_response_record(_decision_id, v_participant_id, _response_type, _comment, 'app');
end;
$$;

alter function public.respond_to_decision(uuid, text, text) owner to postgres;
revoke all on function public.respond_to_decision(uuid, text, text) from public, anon;
grant execute on function public.respond_to_decision(uuid, text, text) to authenticated, service_role;

-- E-Mail-Link und Matrix: der Token der Teilnehmerzeile ist die Berechtigung.
create or replace function public.respond_to_decision_with_token(
  _token text,
  _response_type text,
  _comment text default null,
  _source text default 'email'
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_participant public.task_decision_participants;
  v_result jsonb;
  v_decision_title text;
  v_decision_tenant uuid;
  v_participant_name text;
begin
  if _token is null or btrim(_token) = '' then
    raise exception 'Ungültiger Link oder Token' using errcode = '42501';
  end if;

  select p.* into v_participant
  from public.task_decision_participants p
  where p.token = _token;

  if v_participant.id is null then
    raise exception 'Ungültiger Link oder Token' using errcode = '42501';
  end if;

  v_result := public.decision_response_record(
    v_participant.decision_id,
    v_participant.id,
    _response_type,
    _comment,
    coalesce(nullif(btrim(coalesce(_source, '')), ''), 'email')
  );

  select d.title, d.tenant_id into v_decision_title, v_decision_tenant
  from public.task_decisions d
  where d.id = v_participant.decision_id;

  select pr.display_name into v_participant_name
  from public.profiles pr
  where pr.user_id = v_participant.user_id
  order by (pr.tenant_id = v_decision_tenant) desc nulls last, pr.user_id
  limit 1;

  return v_result || jsonb_build_object(
    'decision_title', v_decision_title,
    'participant_name', coalesce(v_participant_name, 'Ein Teammitglied')
  );
end;
$$;

alter function public.respond_to_decision_with_token(text, text, text, text) owner to postgres;
revoke all on function public.respond_to_decision_with_token(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.respond_to_decision_with_token(text, text, text, text) to service_role;

comment on function public.respond_to_decision_with_token(text, text, text, text)
  is 'Abstimmung über den Teilnehmer-Token aus E-Mail-Einladung oder Matrix-Befehl; nur für service_role.';

-- Selbsttest: beide Eintrittspunkte schreiben dieselbe Zeile.
create or replace function public.decision_response_write_path_selftest(p_tenant uuid)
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
  v_creator_token text;
  v_closed_decision uuid;
  v_closed_token text;
  v_closed_result jsonb;
  v_auth jsonb;
  v_token_result jsonb;
  v_options_rejected boolean := false;
  v_comment_required boolean := false;
  v_creator_rejected boolean := false;
  v_closed_rejected boolean := false;
  v_root_count integer;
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
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – gemeinsamer Abstimmungsweg nicht prüfbar.');
  end if;

  begin
    insert into public.task_decisions (title, description, status, created_by, tenant_id, response_options)
    values ('[SELFTEST] Abstimmungsweg', '[SELFTEST]', 'open', v_other, p_tenant,
            '[{"key":"a","label":"Variante A"},{"key":"b","label":"Variante B"},{"key":"c","label":"Mit Kommentar","requires_comment":true}]'::jsonb)
    returning id into v_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_decision, v_actor)
    returning id, token into v_participant, v_token;

    v_auth := public.respond_to_decision(v_decision, 'a');
    v_token_result := public.respond_to_decision_with_token(v_token, 'b', null, 'email');

    select count(*) into v_root_count
    from public.task_decision_responses r
    where r.decision_id = v_decision and r.parent_response_id is null;

    begin
      perform public.respond_to_decision_with_token(v_token, 'yes', null, 'email');
    exception when others then
      v_options_rejected := true;
    end;

    begin
      perform public.respond_to_decision_with_token(v_token, 'c', '   ', 'matrix');
    exception when others then
      v_comment_required := true;
    end;

    insert into public.task_decisions (title, description, status, created_by, tenant_id)
    values ('[SELFTEST] Ersteller mit Token', '[SELFTEST]', 'open', v_actor, p_tenant)
    returning id into v_creator_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_creator_decision, v_actor)
    returning token into v_creator_token;

    begin
      perform public.respond_to_decision_with_token(v_creator_token, 'yes', null, 'email');
    exception when others then
      v_creator_rejected := true;
    end;

    insert into public.task_decisions (title, description, status, created_by, tenant_id)
    values ('[SELFTEST] Geschlossener Link', '[SELFTEST]', 'archived', v_other, p_tenant)
    returning id into v_closed_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_closed_decision, v_actor)
    returning token into v_closed_token;

    -- Eine geschlossene Entscheidung meldet der Token-Weg als Ergebnis
    -- (ok=false), damit Fehlversuche gezählt werden können.
    begin
      v_closed_result := public.respond_to_decision_with_token(v_closed_token, 'yes', null, 'matrix');
      v_closed_rejected := coalesce((v_closed_result->>'ok')::boolean, true) is false;
    exception when others then
      v_closed_rejected := true;
    end;
  exception when others then
    return jsonb_build_object('ok', false, 'message', SQLERRM);
  end;

  return jsonb_build_object(
    'ok', (v_auth->>'response_id') = (v_token_result->>'response_id')
      and v_token_result->>'response_type' = 'b'
      and v_token_result->>'source' = 'email'
      and coalesce(v_token_result->>'created', 'false') = 'false'
      and v_root_count = 1
      and v_options_rejected and v_comment_required and v_creator_rejected and v_closed_rejected,
    'checks', jsonb_build_object(
      'auth_response_id', v_auth->>'response_id',
      'token_response_id', v_token_result->>'response_id',
      'same_row', (v_auth->>'response_id') = (v_token_result->>'response_id'),
      'response_type', v_token_result->>'response_type',
      'source', v_token_result->>'source',
      'updated_not_duplicated', coalesce(v_token_result->>'created', 'false') = 'false',
      'response_rows', v_root_count,
      'unconfigured_option_rejected', v_options_rejected,
      'comment_required', v_comment_required,
      'creator_rejected', v_creator_rejected,
      'closed_rejected', v_closed_rejected
    )
  );
end;
$$;

alter function public.decision_response_write_path_selftest(uuid) owner to postgres;
revoke all on function public.decision_response_write_path_selftest(uuid) from public, anon;
grant execute on function public.decision_response_write_path_selftest(uuid) to authenticated;
