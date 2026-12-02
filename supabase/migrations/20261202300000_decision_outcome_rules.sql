-- Entscheidungen: Beschlussermittlung für alle Antwortoptionen.
--
-- Befund vor dieser Migration:
--  * decide_decision zählte ausschließlich die fest verdrahteten Schlüssel
--    yes/no/question. Konfigurierte Optionen wie approve/reject, A/B/C oder
--    Bewertungen landeten weder in der Zustimmung noch in der Ablehnung; das
--    Ergebnis war dadurch fast immer "tie" oder "rejected".
--  * Es gab keine Möglichkeit, die Beschlussregel je Entscheidung zu wählen
--    (Mehrheit, Schwelle, Einstimmigkeit, Auswahl der häufigsten Option) oder
--    ein Quorum zu verlangen.
--  * Die Oberfläche rechnete zusätzlich selbst mit yes/no und zeigte bei
--    Stimmengleichheit "Abgelehnt".
--
-- Diese Migration macht die Auswertung kanalübergreifend eindeutig:
--  1. Jede Antwortoption kann einen Beschlusswert tragen:
--     outcome = 'accept' | 'reject' | 'neutral'. Fehlt er, wird er aus dem
--     Schlüssel abgeleitet (yes/approve/ja -> accept, no/reject/nein -> reject,
--     question/comment -> neutral).
--  2. task_decisions.decision_rule speichert die konfigurierbare Regel:
--     type = majority | threshold | unanimous | most_votes,
--     threshold (0..1), quorum (0..1) und tie (tie | accepted | rejected).
--  3. decision_outcome_for ist die einzige Auswertung; decide_decision nutzt
--     sie und speichert das vollständige Ergebnis inklusive Optionen und Regel.
--  4. Eine reine Selbsttestfunktion prüft approve/reject, individuelle
--     Optionen, Schwellen, Quorum, Einstimmigkeit und Auswahlregel.

-- Konfigurierbare Beschlussregel je Entscheidung.
alter table public.task_decisions
  add column if not exists decision_rule jsonb;

update public.task_decisions
set decision_rule = '{"type":"majority","threshold":null,"quorum":null,"tie":"tie"}'::jsonb
where decision_rule is null;

alter table public.task_decisions
  alter column decision_rule set default '{"type":"majority","threshold":null,"quorum":null,"tie":"tie"}'::jsonb;

alter table public.task_decisions
  alter column decision_rule set not null;

-- Regel normalisieren und dabei ungültige Werte klar ablehnen.
create or replace function public.decision_rule_normalized(_rule jsonb)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_type text;
  v_threshold numeric;
  v_quorum numeric;
  v_tie text;
begin
  if _rule is null or jsonb_typeof(_rule) <> 'object' then
    return '{"type":"majority","threshold":null,"quorum":null,"tie":"tie"}'::jsonb;
  end if;

  v_type := coalesce(nullif(btrim(_rule->>'type'), ''), 'majority');
  if v_type not in ('majority', 'threshold', 'unanimous', 'most_votes') then
    raise exception 'Unbekannte Beschlussregel: %', v_type using errcode = '22023';
  end if;

  begin
    v_threshold := nullif(btrim(_rule->>'threshold'), '')::numeric;
    v_quorum := nullif(btrim(_rule->>'quorum'), '')::numeric;
  exception when invalid_text_representation then
    raise exception 'Schwelle und Quorum müssen Zahlen zwischen 0 und 1 sein.' using errcode = '22023';
  end;

  if v_threshold is not null and (v_threshold <= 0 or v_threshold > 1) then
    raise exception 'Die Schwelle muss größer als 0 und höchstens 1 sein.' using errcode = '22023';
  end if;

  if v_quorum is not null and (v_quorum <= 0 or v_quorum > 1) then
    raise exception 'Das Quorum muss größer als 0 und höchstens 1 sein.' using errcode = '22023';
  end if;

  v_tie := coalesce(nullif(btrim(_rule->>'tie'), ''), 'tie');
  if v_tie not in ('tie', 'accepted', 'rejected') then
    raise exception 'Unbekannte Behandlung bei Stimmengleichheit: %', v_tie using errcode = '22023';
  end if;

  return jsonb_build_object(
    'type', v_type,
    'threshold', case when v_type = 'threshold' then coalesce(v_threshold, 0.5) else null end,
    'quorum', v_quorum,
    'tie', v_tie
  );
end;
$$;

alter function public.decision_rule_normalized(jsonb) owner to postgres;
revoke all on function public.decision_rule_normalized(jsonb) from public, anon;
grant execute on function public.decision_rule_normalized(jsonb) to authenticated, service_role;

-- Beschlusswert einer Option: explizit gesetzt oder aus dem Schlüssel abgeleitet.
create or replace function public.decision_option_outcome(_key text, _option jsonb)
returns text
language plpgsql
immutable
as $$
declare
  v_outcome text;
  v_key text := lower(coalesce(btrim(_key), ''));
begin
  if _option is not null and jsonb_typeof(_option) = 'object' then
    v_outcome := nullif(lower(btrim(_option->>'outcome')), '');
    if v_outcome is not null then
      if v_outcome not in ('accept', 'reject', 'neutral') then
        raise exception 'Unbekannter Beschlusswert für Option %: %', _key, v_outcome using errcode = '22023';
      end if;
      return v_outcome;
    end if;
  end if;

  if v_key in ('yes', 'approve', 'approved', 'accept', 'accepted', 'ja', 'zustimmung', 'acknowledged') then
    return 'accept';
  end if;

  if v_key in ('no', 'reject', 'rejected', 'decline', 'declined', 'nein', 'ablehnung') then
    return 'reject';
  end if;

  return 'neutral';
end;
$$;

alter function public.decision_option_outcome(text, jsonb) owner to postgres;
revoke all on function public.decision_option_outcome(text, jsonb) from public, anon;
grant execute on function public.decision_option_outcome(text, jsonb) to authenticated, service_role;

-- Einzige Auswertung eines Beschlusses. _counts ist ein Objekt
-- {optionsschlüssel: Anzahl} der letzten Hauptantwort je Teilnehmer.
create or replace function public.decision_outcome_for(
  _rule jsonb,
  _options jsonb,
  _counts jsonb,
  _participants integer
)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_rule jsonb := public.decision_rule_normalized(_rule);
  v_options jsonb := '[]'::jsonb;
  v_option jsonb;
  v_key text;
  v_count integer;
  v_accept integer := 0;
  v_reject integer := 0;
  v_neutral integer := 0;
  v_answered integer := 0;
  v_max_count integer := 0;
  v_max_options integer := 0;
  v_has_decisive boolean := false;
  v_winner_key text;
  v_winner_label text;
  v_outcome text;
  v_type text := v_rule->>'type';
begin
  if _counts is null or jsonb_typeof(_counts) <> 'object' then
    _counts := '{}'::jsonb;
  end if;

  if _options is not null and jsonb_typeof(_options) = 'array' then
    for v_option in select value from jsonb_array_elements(_options) loop
      v_key := nullif(btrim(v_option->>'key'), '');
      if v_key is null then
        continue;
      end if;
      if exists (select 1 from jsonb_array_elements(v_options) e where e->>'key' = v_key) then
        continue;
      end if;

      v_count := coalesce((_counts->>v_key)::integer, 0);
      v_options := v_options || jsonb_build_array(jsonb_build_object(
        'key', v_key,
        'label', coalesce(nullif(v_option->>'label', ''), public.decision_response_label(v_key)),
        'outcome', public.decision_option_outcome(v_key, v_option),
        'count', v_count
      ));
    end loop;
  end if;

  -- Antworten auf nicht (mehr) konfigurierte Optionen bleiben sichtbar und
  -- werden über ihren Schlüssel eingeordnet, statt still zu verschwinden.
  for v_key in select key from jsonb_each(_counts) loop
    if exists (select 1 from jsonb_array_elements(v_options) e where e->>'key' = v_key) then
      continue;
    end if;

    v_count := coalesce((_counts->>v_key)::integer, 0);
    v_options := v_options || jsonb_build_array(jsonb_build_object(
      'key', v_key,
      'label', public.decision_response_label(v_key),
      'outcome', public.decision_option_outcome(v_key, '{}'::jsonb),
      'count', v_count
    ));
  end loop;

  select
    coalesce(sum((e->>'count')::integer) filter (where e->>'outcome' = 'accept'), 0),
    coalesce(sum((e->>'count')::integer) filter (where e->>'outcome' = 'reject'), 0),
    coalesce(sum((e->>'count')::integer) filter (where e->>'outcome' = 'neutral'), 0),
    coalesce(sum((e->>'count')::integer), 0)
  into v_accept, v_reject, v_neutral, v_answered
  from jsonb_array_elements(v_options) e;

  select exists (
    select 1 from jsonb_array_elements(v_options) e
    where e->>'outcome' in ('accept', 'reject')
  )
  into v_has_decisive;

  select coalesce(max((e->>'count')::integer), 0)
  into v_max_count
  from jsonb_array_elements(v_options) e;

  select count(*)
  into v_max_options
  from jsonb_array_elements(v_options) e
  where (e->>'count')::integer = v_max_count;

  select e.value->>'key', e.value->>'label'
  into v_winner_key, v_winner_label
  from jsonb_array_elements(v_options) with ordinality as e(value, ord)
  where (e.value->>'count')::integer = v_max_count
  order by e.ord
  limit 1;

  if v_answered = 0 then
    v_outcome := 'no_votes';
  elsif v_rule->>'quorum' is not null
        and coalesce(_participants, 0) > 0
        and (v_answered::numeric / _participants::numeric) < (v_rule->>'quorum')::numeric then
    v_outcome := 'no_quorum';
  elsif v_type = 'most_votes' or not v_has_decisive then
    -- Ohne Zustimmungs-/Ablehnungssemantik entscheidet die häufigste Option.
    if v_max_count = 0 then
      v_outcome := 'no_votes';
    elsif v_max_options > 1 then
      v_outcome := 'tie';
    else
      v_outcome := 'selected';
    end if;
  elsif v_type = 'unanimous' then
    v_outcome := case when v_reject = 0 and v_accept > 0 then 'accepted' else 'rejected' end;
  elsif v_type = 'threshold' then
    if v_accept + v_reject = 0 then
      v_outcome := 'tie';
    else
      v_outcome := case
        when (v_accept::numeric / (v_accept + v_reject)::numeric) >= (v_rule->>'threshold')::numeric
          then 'accepted'
        else 'rejected'
      end;
    end if;
  else
    v_outcome := case
      when v_accept > v_reject then 'accepted'
      when v_reject > v_accept then 'rejected'
      else case (v_rule->>'tie')
        when 'accepted' then 'accepted'
        when 'rejected' then 'rejected'
        else 'tie'
      end
    end;
  end if;

  return jsonb_build_object(
    'outcome', v_outcome,
    'winner', case
      when v_outcome = 'selected' then jsonb_build_object('key', v_winner_key, 'label', v_winner_label)
      else null
    end,
    'accept', v_accept,
    'reject', v_reject,
    'neutral', v_neutral,
    'answered', v_answered,
    'participants', coalesce(_participants, 0),
    'yes', coalesce((_counts->>'yes')::integer, 0),
    'no', coalesce((_counts->>'no')::integer, 0),
    'question', coalesce((_counts->>'question')::integer, 0),
    'rule', v_rule,
    'options', v_options
  );
end;
$$;

alter function public.decision_outcome_for(jsonb, jsonb, jsonb, integer) owner to postgres;
revoke all on function public.decision_outcome_for(jsonb, jsonb, jsonb, integer) from public, anon;
grant execute on function public.decision_outcome_for(jsonb, jsonb, jsonb, integer) to authenticated, service_role;

-- Regel und Optionen beim Schreiben prüfen und normalisieren.
create or replace function public.guard_decision_rule_and_options()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_option jsonb;
  v_key text;
  v_seen text[] := array[]::text[];
begin
  new.decision_rule := public.decision_rule_normalized(new.decision_rule);

  if new.response_options = 'null'::jsonb then
    new.response_options := null;
  end if;

  if new.response_options is null then
    return new;
  end if;

  if jsonb_typeof(new.response_options) <> 'array' then
    raise exception 'Antwortoptionen müssen eine Liste sein.' using errcode = '22023';
  end if;

  for v_option in select value from jsonb_array_elements(new.response_options) loop
    if jsonb_typeof(v_option) <> 'object' then
      raise exception 'Jede Antwortoption muss ein Objekt sein.' using errcode = '22023';
    end if;

    v_key := nullif(btrim(v_option->>'key'), '');
    if v_key is null then
      raise exception 'Jede Antwortoption benötigt einen Schlüssel.' using errcode = '22023';
    end if;
    if v_key = any(v_seen) then
      raise exception 'Antwortoption % ist doppelt vorhanden.', v_key using errcode = '22023';
    end if;
    v_seen := v_seen || v_key;

    -- Validiert einen gesetzten outcome-Wert; ein fehlender Wert bleibt erlaubt.
    perform public.decision_option_outcome(v_key, v_option);
  end loop;

  return new;
end;
$$;

alter function public.guard_decision_rule_and_options() owner to postgres;

drop trigger if exists guard_decision_rule_and_options on public.task_decisions;
create trigger guard_decision_rule_and_options
  before insert or update of decision_rule, response_options on public.task_decisions
  for each row execute function public.guard_decision_rule_and_options();

-- Die Regel gehört zum eingefrorenen Inhalt: Nach der ersten Antwort oder dem
-- Beschluss darf sie nicht mehr geändert werden. Sonst ließe sich ein bereits
-- absehbares Ergebnis nachträglich umdeuten.
create or replace function public.guard_decision_rule_stability()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.decision_rule is not distinct from old.decision_rule then
    return new;
  end if;

  if old.decided_at is not null then
    raise exception 'Die Beschlussregel einer beschlossenen Entscheidung kann nicht mehr geändert werden.'
      using errcode = '22023';
  end if;

  if old.status not in ('open', 'active') then
    raise exception 'Die Beschlussregel einer abgeschlossenen Entscheidung kann nicht mehr geändert werden.'
      using errcode = '22023';
  end if;

  if exists (
    select 1 from public.task_decision_responses r
    where r.decision_id = new.id
      and r.parent_response_id is null
  ) then
    raise exception 'Die Beschlussregel kann nicht mehr geändert werden, sobald jemand geantwortet hat.'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

alter function public.guard_decision_rule_stability() owner to postgres;

drop trigger if exists guard_decision_rule_stability on public.task_decisions;
create trigger guard_decision_rule_stability
  before update of decision_rule on public.task_decisions
  for each row execute function public.guard_decision_rule_stability();

-- Verbindlichen Beschluss mit der konfigurierten Regel fassen.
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
  v_total integer;
  v_quorum numeric;
  v_counts jsonb;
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

  select count(*) into v_total
  from public.task_decision_participants p
  where p.decision_id = v_decision.id;

  select count(*) into v_pending
  from public.task_decision_participants p
  where p.decision_id = v_decision.id
    and not exists (
      select 1 from public.task_decision_responses r
      where r.participant_id = p.id and r.parent_response_id is null
    );

  v_quorum := nullif(v_decision.decision_rule->>'quorum', '')::numeric;

  if v_quorum is null then
    if v_pending > 0 then
      raise exception 'Noch % Teilnehmende haben nicht abgestimmt.', v_pending
        using errcode = '22023';
    end if;
  elsif v_total > 0
        and ((v_total - v_pending)::numeric / v_total::numeric) < v_quorum then
    raise exception 'Das Quorum von % Prozent ist nicht erreicht; % von % Teilnehmenden haben geantwortet.',
      round(v_quorum * 100), (v_total - v_pending), v_total
      using errcode = '22023';
  end if;

  -- Letzte Hauptantwort je Teilnehmer zählen; spätere Antwortwechsel zählen
  -- genau einmal und frühere Optionen fallen heraus.
  with latest as (
    select distinct on (r.participant_id) r.participant_id, r.response_type
    from public.task_decision_responses r
    where r.decision_id = v_decision.id
      and r.parent_response_id is null
    order by r.participant_id, r.updated_at desc, r.created_at desc, r.id desc
  ), counts as (
    select response_type, count(*)::integer as response_count
    from latest
    group by response_type
  )
  select coalesce(jsonb_object_agg(response_type, response_count), '{}'::jsonb)
  into v_counts
  from counts;

  v_result := public.decision_outcome_for(
    v_decision.decision_rule,
    v_decision.response_options,
    v_counts,
    v_total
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

-- Anlegen übernimmt die konfigurierte Regel; fehlt sie, gilt die Mehrheitsregel.
create or replace function public.create_work_decision(
  p_id uuid,
  p_data jsonb,
  p_participants uuid[],
  p_note_id uuid default null
)
returns jsonb
language plpgsql
set search_path to 'public'
as $$
declare
  d public.task_decisions%rowtype;
  n public.quick_notes%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Anmeldung erforderlich' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));

  if p_note_id is not null then
    select * into n
    from quick_notes
    where id = p_note_id and user_id = auth.uid() and deleted_at is null
    for update;

    if not found or n.tenant_id::text is distinct from p_data->>'tenant_id' then
      raise exception 'Kein Zugriff auf die Notiz' using errcode = '42501';
    end if;

    if n.decision_id is not null then
      select * into d from task_decisions where id = n.decision_id;
      return to_jsonb(d);
    end if;
  end if;

  select * into d from task_decisions where id = p_id and created_by = auth.uid();
  if found then
    return to_jsonb(d);
  end if;

  if exists (
    select 1 from unnest(p_participants) u
    where not public.is_tenant_member((p_data->>'tenant_id')::uuid, u)
  ) then
    raise exception 'Teilnehmer gehört nicht zum Büro' using errcode = '42501';
  end if;

  insert into task_decisions (
    id, title, description, created_by, tenant_id, task_id, case_item_id, case_file_id,
    response_deadline, response_options, decision_rule, priority, visible_to_all
  )
  values (
    p_id,
    p_data->>'title',
    p_data->>'description',
    auth.uid(),
    (p_data->>'tenant_id')::uuid,
    (p_data->>'task_id')::uuid,
    (p_data->>'case_item_id')::uuid,
    (p_data->>'case_file_id')::uuid,
    (p_data->>'response_deadline')::timestamptz,
    p_data->'response_options',
    public.decision_rule_normalized(p_data->'decision_rule'),
    coalesce((p_data->>'priority')::integer, 0),
    coalesce((p_data->>'visible_to_all')::boolean, false)
  )
  returning * into d;

  insert into task_decision_participants (decision_id, user_id)
  select d.id, u from (select distinct unnest(p_participants) u) members;

  if p_note_id is not null then
    update quick_notes set decision_id = d.id where id = p_note_id;
  end if;

  return to_jsonb(d);
end;
$$;

alter function public.create_work_decision(uuid, jsonb, uuid[], uuid) owner to postgres;
revoke all on function public.create_work_decision(uuid, jsonb, uuid[], uuid) from public, anon;
grant execute on function public.create_work_decision(uuid, jsonb, uuid[], uuid) to authenticated, service_role;

comment on function public.create_work_decision(uuid, jsonb, uuid[], uuid)
  is 'Legt eine Entscheidung inklusive normalisierter Antwortoptionen und Beschlussregel an.';

-- Selbsttest: Optionssemantik und alle Regeltypen ohne zusätzliche Teilnehmer.
create or replace function public.decision_outcome_selftest(p_tenant uuid)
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
  v_approve_options jsonb := '[{"key":"approve","label":"Zustimmen","outcome":"accept"},{"key":"reject","label":"Ablehnen","outcome":"reject"}]'::jsonb;
  v_custom_options jsonb := '[{"key":"a","label":"Option A"},{"key":"b","label":"Option B"}]'::jsonb;
  v_majority_accept jsonb;
  v_majority_reject jsonb;
  v_tie jsonb;
  v_tie_accepted jsonb;
  v_threshold_accept jsonb;
  v_threshold_reject jsonb;
  v_quorum jsonb;
  v_unanimous jsonb;
  v_selected jsonb;
  v_integration_ok boolean := true;
  v_quorum_rejected boolean := false;
  v_integration_skipped boolean := false;
begin
  if v_actor is null or not public.is_tenant_member(p_tenant, v_actor) then
    raise exception 'Keine Büromitgliedschaft' using errcode = '42501';
  end if;

  v_majority_accept := public.decision_outcome_for(
    '{"type":"majority","tie":"tie"}'::jsonb, v_approve_options,
    '{"approve":2,"reject":1}'::jsonb, 3
  );
  v_majority_reject := public.decision_outcome_for(
    '{"type":"majority","tie":"tie"}'::jsonb, v_approve_options,
    '{"approve":1,"reject":2}'::jsonb, 3
  );
  v_tie := public.decision_outcome_for(
    '{"type":"majority","tie":"tie"}'::jsonb, v_approve_options,
    '{"approve":1,"reject":1}'::jsonb, 2
  );
  v_tie_accepted := public.decision_outcome_for(
    '{"type":"majority","tie":"accepted"}'::jsonb, v_approve_options,
    '{"approve":1,"reject":1}'::jsonb, 2
  );
  v_threshold_accept := public.decision_outcome_for(
    '{"type":"threshold","threshold":0.66}'::jsonb, v_approve_options,
    '{"approve":2,"reject":1}'::jsonb, 3
  );
  v_threshold_reject := public.decision_outcome_for(
    '{"type":"threshold","threshold":0.66}'::jsonb, v_approve_options,
    '{"approve":1,"reject":2}'::jsonb, 3
  );
  v_quorum := public.decision_outcome_for(
    '{"type":"majority","quorum":0.75}'::jsonb, v_approve_options,
    '{"approve":1}'::jsonb, 4
  );
  v_unanimous := public.decision_outcome_for(
    '{"type":"unanimous"}'::jsonb, v_approve_options,
    '{"approve":2,"reject":1}'::jsonb, 3
  );
  v_selected := public.decision_outcome_for(
    '{"type":"most_votes"}'::jsonb, v_custom_options,
    '{"a":2,"b":1}'::jsonb, 3
  );

  -- Integration über den echten Beschlusspfad, sofern ein zweites aktives
  -- Büromitglied existiert.
  select m.user_id into v_other
  from public.user_tenant_memberships m
  where m.tenant_id = p_tenant
    and m.user_id <> v_actor
    and m.is_active
  order by m.user_id
  limit 1;

  if v_other is null then
    v_integration_skipped := true;
  else
    begin
      insert into public.task_decisions (
        title, description, status, created_by, tenant_id, response_options, decision_rule
      )
      values (
        '[SELFTEST] Beschlussregel', '[SELFTEST]', 'active', v_actor, p_tenant,
        v_approve_options, '{"type":"majority","tie":"tie"}'::jsonb
      )
      returning id into v_decision;

      insert into public.task_decision_participants (decision_id, user_id)
      values (v_decision, v_other)
      returning id into v_participant;

      perform public.decision_response_record(v_decision, v_participant, 'approve', null, 'selftest');

      perform public.decide_decision(v_decision);

      v_integration_ok := (
        select d.decided_at is not null
           and d.decision_result->>'outcome' = 'accepted'
           and (d.decision_result->'options'->0->>'key') = 'approve'
           and (d.decision_result->'options'->0->>'count')::integer = 1
        from public.task_decisions d
        where d.id = v_decision
      );

      delete from public.task_decision_responses where decision_id = v_decision;
      delete from public.task_decision_participants where decision_id = v_decision;
      delete from public.task_decisions where id = v_decision;

      -- Ein konfiguriertes Quorum wird auch beim verbindlichen Beschluss
      -- durchgesetzt: ohne genügend Antworten kein Beschluss.
      insert into public.task_decisions (
        title, description, status, created_by, tenant_id, response_options, decision_rule
      )
      values (
        '[SELFTEST] Quorum', '[SELFTEST]', 'active', v_actor, p_tenant,
        v_approve_options, '{"type":"majority","quorum":0.5}'::jsonb
      )
      returning id into v_decision;

      insert into public.task_decision_participants (decision_id, user_id)
      values (v_decision, v_other);

      begin
        perform public.decide_decision(v_decision);
      exception when others then
        v_quorum_rejected := true;
      end;

      delete from public.task_decision_responses where decision_id = v_decision;
      delete from public.task_decision_participants where decision_id = v_decision;
      delete from public.task_decisions where id = v_decision;
    exception when others then
      v_integration_ok := false;
      begin
        delete from public.task_decision_responses where decision_id = v_decision;
        delete from public.task_decision_participants where decision_id = v_decision;
        delete from public.task_decisions where id = v_decision;
      exception when others then
        null;
      end;
    end;
  end if;

  return jsonb_build_object(
    'ok', v_majority_accept->>'outcome' = 'accepted'
      and v_majority_reject->>'outcome' = 'rejected'
      and v_tie->>'outcome' = 'tie'
      and v_tie_accepted->>'outcome' = 'accepted'
      and v_threshold_accept->>'outcome' = 'accepted'
      and v_threshold_reject->>'outcome' = 'rejected'
      and v_quorum->>'outcome' = 'no_quorum'
      and v_unanimous->>'outcome' = 'rejected'
      and v_selected->>'outcome' = 'selected'
      and v_selected->'winner'->>'key' = 'a'
      and v_integration_ok
      and (v_integration_skipped or v_quorum_rejected),
    'skipped_integration', v_integration_skipped,
    'checks', jsonb_build_object(
      'approve_reject_majority', v_majority_accept->>'outcome',
      'approve_reject_rejected', v_majority_reject->>'outcome',
      'tie_open', v_tie->>'outcome',
      'tie_accepted', v_tie_accepted->>'outcome',
      'threshold_accepted', v_threshold_accept->>'outcome',
      'threshold_rejected', v_threshold_reject->>'outcome',
      'quorum', v_quorum->>'outcome',
      'unanimous', v_unanimous->>'outcome',
      'most_votes', v_selected->>'outcome',
      'most_votes_winner', v_selected->'winner'->>'key',
      'quorum_binding_rejected', v_quorum_rejected,
      'integration', v_integration_ok
    )
  );
end;
$$;

alter function public.decision_outcome_selftest(uuid) owner to postgres;
revoke all on function public.decision_outcome_selftest(uuid) from public, anon;
grant execute on function public.decision_outcome_selftest(uuid) to authenticated;

comment on function public.decision_outcome_selftest(uuid)
  is 'Prüft approve/reject, individuelle Optionen, Mehrheit, Schwelle, Quorum, Einstimmigkeit und Auswahlregel.';
