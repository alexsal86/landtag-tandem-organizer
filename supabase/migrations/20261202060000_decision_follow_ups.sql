-- Folgeaktionen von Entscheidungen serverseitig und kanalunabhängig.
--
-- Befund vor dieser Migration:
--  * Die Aufgabenfolge (Ball zurück, Timeline, Benachrichtigung) lief bereits
--    per Trigger return_task_ball_after_vote – also für alle Kanäle gleich.
--  * Brief-Freigabe und -Rückgabe wurden dagegen nur in der Detailansicht
--    angestoßen: record_letter_approval bzw. return_letter_for_revision plus
--    clientseitig angelegter Überarbeitungsaufgabe. Eine Zustimmung per
--    E-Mail-Link oder Matrix änderte den Brief nicht.
--  * Die Terminanfrage legte den Termin ausschließlich im Browser an
--    (TaskDecisionResponse): Beschreibung lesen, Termin einfügen,
--    Entscheidungsbeschreibung ergänzen. Zusage per E-Mail blieb folgenlos.
--
-- Diese Migration zieht Brief- und Terminfolgen in einen Trigger auf der
-- Antworttabelle. Damit wirken alle Kanäle identisch:
--  1. decision_follow_up_effects hält je Entscheidung und Art fest, welche
--     Folge bereits angewendet wurde – Wiederholungen und spätere
--     Antwortwechsel erzeugen keine zweite Aufgabe und keinen zweiten Termin.
--  2. Brief: Zustimmung (approve) setzt den Brief von pending_approval auf
--     approved, legt genau eine Versandaufgabe an und benachrichtigt den
--     Ersteller; Ablehnung (reject) gibt den Brief mit Begründung zurück und
--     legt genau eine Überarbeitungsaufgabe an. Beides mit dem antwortenden
--     Teilnehmer als Handelndem, nicht mit dem Browser.
--  3. Terminanfrage: Eine Zusage legt den Termin einmalig an (90 Minuten,
--     Marker appointment_request_decision_id) und verknüpft ihn über
--     appointment_request_appointment_id an der Entscheidung.
--  4. record_letter_approval nutzt dieselbe interne Freigabe; der explizite
--     RPC bleibt für manuelle Aufrufe idempotent.
--  5. Fehler einer Folgeaktion machen die bereits gespeicherte Stimme nicht
--     ungültig: sie werden als Warnung protokolliert.

create table if not exists public.decision_follow_up_effects (
  decision_id uuid not null references public.task_decisions(id) on delete cascade,
  response_id uuid not null references public.task_decision_responses(id) on delete cascade,
  kind text not null,
  entity_id uuid,
  created_at timestamptz not null default now(),
  primary key (decision_id, kind)
);

alter table public.decision_follow_up_effects owner to postgres;

comment on table public.decision_follow_up_effects
  is 'Je Entscheidung und Folgeart höchstens eine angewendete Wirkung (Brieffreigabe, Briefrückgabe, Terminanlage); macht Folgeaktionen idempotent.';

revoke all on table public.decision_follow_up_effects from public, anon, authenticated;

create or replace function public.decision_follow_up_apply_once(
  _decision_id uuid,
  _response_id uuid,
  _kind text,
  _entity_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_inserted boolean := false;
begin
  insert into public.decision_follow_up_effects (decision_id, response_id, kind, entity_id)
  values (_decision_id, _response_id, _kind, _entity_id)
  on conflict (decision_id, kind) do nothing
  returning true into v_inserted;

  return coalesce(v_inserted, false);
end;
$$;

alter function public.decision_follow_up_apply_once(uuid, uuid, text, uuid) owner to postgres;
revoke all on function public.decision_follow_up_apply_once(uuid, uuid, text, uuid)
  from public, anon, authenticated;

-- Brief: Freigabe oder Rückgabe, ausgelöst durch die Antwort.
create or replace function public.decision_letter_follow_up(
  _decision_id uuid,
  _response_id uuid,
  _actor uuid,
  _response_type text,
  _comment text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
  v_letter public.letters;
  v_letter_id uuid;
  v_title text;
  v_task_id uuid;
  v_reason text := nullif(btrim(coalesce(_comment, '')), '');
  v_target text;
  v_kind text;
  v_assigned text;
begin
  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id;

  if v_decision.id is null then
    return jsonb_build_object('ok', false, 'reason', 'decision_missing');
  end if;

  -- Stabile Spalte, alter Marker nur als Rückfall für Bestandsdaten.
  v_letter_id := coalesce(
    v_decision.letter_id,
    (regexp_match(coalesce(v_decision.description, ''), 'letter_approval_letter_id:([0-9a-fA-F-]{36})'))[1]::uuid
  );

  if v_letter_id is null then
    return jsonb_build_object('ok', true, 'skipped', 'no_letter');
  end if;

  if _response_type not in ('approve', 'reject', 'yes', 'no') then
    return jsonb_build_object('ok', true, 'skipped', 'response_type');
  end if;

  select l.* into v_letter
  from public.letters l
  where l.id = v_letter_id
  for update;

  if v_letter.id is null then
    return jsonb_build_object('ok', false, 'reason', 'letter_missing');
  end if;

  if v_letter.tenant_id is distinct from v_decision.tenant_id then
    return jsonb_build_object('ok', false, 'reason', 'tenant_mismatch');
  end if;

  v_title := coalesce(
    nullif(btrim(coalesce(v_letter.subject, '')), ''),
    nullif(btrim(coalesce(v_letter.title, '')), ''),
    'Unbenannt'
  );

  if _response_type in ('approve', 'yes') then
    v_kind := 'letter_approval';

    if v_letter.status = 'approved' then
      select t.id into v_task_id
      from public.tasks t
      where t.source_type = 'letter_send' and t.source_id = v_letter.id
      order by t.created_at
      limit 1;

      perform public.decision_follow_up_apply_once(_decision_id, _response_id, v_kind, v_letter.id);
      return jsonb_build_object(
        'ok', true, 'already_approved', true,
        'letter_id', v_letter.id, 'task_id', v_task_id
      );
    end if;

    if v_letter.status <> 'pending_approval' then
      return jsonb_build_object('ok', false, 'reason', 'status', 'status_value', v_letter.status);
    end if;

    update public.letters
    set status = 'approved',
        approved_at = now(),
        approved_by = _actor,
        updated_at = now()
    where id = v_letter.id;

    insert into public.tasks (
      title, description, status, priority, category,
      assigned_to, user_id, tenant_id, source_type, source_id
    ) values (
      'Brief versenden: ' || v_title,
      'Der Brief "' || v_title || '" wurde freigegeben und kann jetzt versendet werden.',
      'todo', 'medium', 'personal',
      v_letter.created_by::text, _actor, v_letter.tenant_id,
      'letter_send', v_letter.id
    )
    on conflict (source_id) where source_type = 'letter_send' and source_id is not null
    do nothing
    returning id into v_task_id;

    if v_task_id is null then
      select t.id into v_task_id
      from public.tasks t
      where t.source_type = 'letter_send' and t.source_id = v_letter.id
      order by t.created_at
      limit 1;
    end if;

    perform public.decision_follow_up_apply_once(_decision_id, _response_id, v_kind, v_letter.id);

    if v_letter.created_by is not null and v_letter.created_by <> _actor then
      begin
        perform public.create_notification(
          v_letter.created_by,
          'letter_review_completed',
          'Brief freigegeben',
          'Der Brief "' || v_title || '" wurde freigegeben.',
          jsonb_build_object('letter_id', v_letter.id, 'letter_title', v_title),
          'high',
          v_letter.tenant_id
        );
      exception when others then
        raise warning 'decision letter approval notification failed: %', sqlerrm;
      end;
    end if;

    return jsonb_build_object('ok', true, 'already_approved', false, 'letter_id', v_letter.id, 'task_id', v_task_id);
  end if;

  -- Ablehnung: Rückgabe mit Begründung und genau eine Überarbeitungsaufgabe.
  v_kind := 'letter_revision';

  if exists (
    select 1 from public.decision_follow_up_effects e
    where e.decision_id = _decision_id and e.kind = v_kind
  ) then
    return jsonb_build_object('ok', true, 'already_returned', true, 'letter_id', v_letter.id);
  end if;

  v_target := case v_letter.status
    when 'review' then 'draft'
    when 'pending_approval' then 'revision_requested'
    else null
  end;

  if v_target is null then
    return jsonb_build_object('ok', true, 'skipped', 'status', 'status_value', v_letter.status);
  end if;

  -- Der Guard-Trigger lässt genau diesen Rücksprung über diese Funktion zu.
  perform set_config('app.letter_return', 'on', true);

  update public.letters
  set status = v_target,
      revision_comment = coalesce(v_reason, 'Zurückgewiesen ohne Begründung.'),
      revision_requested_at = now(),
      revision_requested_by = _actor,
      updated_at = now()
  where id = v_letter.id;

  v_assigned := case
    when v_letter.created_by = _actor then _actor::text
    else '{' || v_letter.created_by::text || ',' || _actor::text || '}'
  end;

  insert into public.tasks (
    title, description, status, priority, category,
    assigned_to, user_id, tenant_id
  ) values (
    'Brief überarbeiten: ' || v_title,
    case
      when v_reason is not null then 'Begründung der Zurückweisung:' || chr(10) || chr(10) || v_reason
      else 'Der Brief "' || v_title || '" wurde zur Überarbeitung zurückgewiesen.'
    end,
    'todo', 'high', 'personal',
    v_assigned, _actor, v_letter.tenant_id
  )
  returning id into v_task_id;

  perform public.decision_follow_up_apply_once(_decision_id, _response_id, v_kind, v_letter.id);

  if v_letter.created_by is not null and v_letter.created_by <> _actor then
    begin
      perform public.create_notification(
        v_letter.created_by,
        'letter_review_completed',
        'Brief zur Überarbeitung zurückgegeben',
        'Der Brief "' || v_title || '" wurde zurückgegeben. Begründung: '
          || coalesce(v_reason, 'ohne Begründung'),
        jsonb_build_object('letter_id', v_letter.id, 'letter_title', v_title),
        'high',
        v_letter.tenant_id
      );
    exception when others then
      raise warning 'decision letter revision notification failed: %', sqlerrm;
    end;
  end if;

  return jsonb_build_object(
    'ok', true,
    'already_returned', false,
    'letter_id', v_letter.id,
    'status', v_target,
    'task_id', v_task_id
  );
end;
$$;

alter function public.decision_letter_follow_up(uuid, uuid, uuid, text, text) owner to postgres;
revoke all on function public.decision_letter_follow_up(uuid, uuid, uuid, text, text)
  from public, anon, authenticated;

-- Terminanfrage: Zusage legt den Termin genau einmal an.
create or replace function public.decision_appointment_follow_up(
  _decision_id uuid,
  _response_id uuid,
  _actor uuid,
  _response_type text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
  v_start_text text;
  v_start timestamptz;
  v_title text;
  v_location text;
  v_description text;
  v_appointment_id uuid;
  v_marker text := 'appointment_request_appointment_id:';
begin
  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id;

  if v_decision.id is null then
    return jsonb_build_object('ok', false, 'reason', 'decision_missing');
  end if;

  if _response_type <> 'yes' then
    return jsonb_build_object('ok', true, 'skipped', 'response_type');
  end if;

  v_description := coalesce(v_decision.description, '');

  if v_decision.title not like 'Terminanfrage:%'
     and position('appointment_request_start:' in v_description) = 0 then
    return jsonb_build_object('ok', true, 'skipped', 'not_appointment_request');
  end if;

  -- Wiederholung oder späterer Antwortwechsel: nichts erneut anlegen.
  if position(v_marker in v_description) > 0
     or exists (
       select 1 from public.decision_follow_up_effects e
       where e.decision_id = _decision_id and e.kind = 'appointment_request'
     ) then
    return jsonb_build_object('ok', true, 'already_created', true);
  end if;

  v_start_text := nullif(btrim(coalesce(
    (regexp_match(v_description, 'appointment_request_start:([^\r\n]+)'))[1], '')), '');

  begin
    v_start := v_start_text::timestamptz;
  exception when others then
    v_start := null;
  end;

  if v_start is null then
    return jsonb_build_object('ok', false, 'reason', 'start_missing');
  end if;

  v_title := coalesce(
    nullif(btrim(coalesce((regexp_match(v_description, 'appointment_request_title:([^\r\n]+)'))[1], '')), ''),
    regexp_replace(v_decision.title, '^Terminanfrage:\s*', '', 'i')
  );

  v_location := nullif(btrim(coalesce(
    (regexp_match(v_description, 'appointment_request_location:([^\r\n]+)'))[1], '')), '');

  insert into public.appointments (
    title, description, location, start_time, end_time,
    user_id, tenant_id, is_all_day
  ) values (
    v_title,
    'Automatisch aus Terminanfrage erstellt.' || chr(10) || 'appointment_request_decision_id:' || _decision_id::text,
    v_location,
    v_start,
    v_start + interval '90 minutes',
    _actor,
    v_decision.tenant_id,
    false
  )
  returning id into v_appointment_id;

  update public.task_decisions
  set description = v_description || chr(10) || v_marker || v_appointment_id::text
  where id = _decision_id;

  perform public.decision_follow_up_apply_once(_decision_id, _response_id, 'appointment_request', v_appointment_id);

  return jsonb_build_object('ok', true, 'already_created', false, 'appointment_id', v_appointment_id);
end;
$$;

alter function public.decision_appointment_follow_up(uuid, uuid, uuid, text) owner to postgres;
revoke all on function public.decision_appointment_follow_up(uuid, uuid, uuid, text)
  from public, anon, authenticated;

-- Ein Trigger für beide Folgen; Aufgabenfolge bleibt im bestehenden Trigger.
create or replace function public.decision_apply_follow_ups()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
  v_actor uuid;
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

  begin
    perform public.decision_letter_follow_up(
      new.decision_id, new.id, coalesce(v_actor, new.participant_id), new.response_type, new.comment
    );
  exception when others then
    raise warning 'decision letter follow-up failed: %', sqlerrm;
  end;

  begin
    perform public.decision_appointment_follow_up(
      new.decision_id, new.id, coalesce(v_actor, v_decision.created_by), new.response_type
    );
  exception when others then
    raise warning 'decision appointment follow-up failed: %', sqlerrm;
  end;

  return new;
end;
$$;

alter function public.decision_apply_follow_ups() owner to postgres;

drop trigger if exists trg_decision_apply_follow_ups on public.task_decision_responses;
create trigger trg_decision_apply_follow_ups
  after insert or update of response_type on public.task_decision_responses
  for each row execute function public.decision_apply_follow_ups();

-- Der explizite Freigabe-RPC nutzt jetzt dieselbe interne Logik.
create or replace function public.record_letter_approval(_decision_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
  v_response_id uuid;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Anmeldung fehlt' using errcode = '42501';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id
  for update;

  if v_decision.id is null then
    raise exception 'Entscheidung nicht gefunden' using errcode = '22023';
  end if;

  if v_decision.tenant_id is null
     or not public.is_tenant_member(v_decision.tenant_id, auth.uid()) then
    raise exception 'Kein Zugriff auf diese Entscheidung' using errcode = '42501';
  end if;

  if v_decision.letter_id is null then
    raise exception 'Diese Entscheidung ist keinem Brief zugeordnet' using errcode = '22023';
  end if;

  select r.id into v_response_id
  from public.task_decision_responses r
  join public.task_decision_participants p on p.id = r.participant_id
  where r.decision_id = v_decision.id
    and p.user_id = auth.uid()
    and r.response_type in ('approve', 'yes')
    and r.parent_response_id is null
  order by r.created_at desc, r.id desc
  limit 1;

  if v_response_id is null then
    raise exception 'Nur eine dokumentierte Zustimmung darf den Brief freigeben'
      using errcode = '42501';
  end if;

  v_result := public.decision_letter_follow_up(
    v_decision.id, v_response_id, auth.uid(), 'approve', null
  );

  if coalesce((v_result->>'ok')::boolean, false) is not true then
    raise exception 'Freigabe nicht möglich: %', coalesce(v_result->>'reason', 'unbekannt')
      using errcode = '22023';
  end if;

  return v_result || jsonb_build_object('ok', true);
end;
$$;

alter function public.record_letter_approval(uuid) owner to postgres;
revoke all on function public.record_letter_approval(uuid) from public, anon;
grant execute on function public.record_letter_approval(uuid) to authenticated;

comment on function public.record_letter_approval(uuid)
  is 'Manueller Aufruf der Brief-Freigabe; prüft Anmeldung und dokumentierte Zustimmung und nutzt dieselbe idempotente Folgeaktion wie der Antwort-Trigger.';

-- Selbsttest: Zusage legt genau einen Termin an, Brieffreigabe genau eine Aufgabe.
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
    insert into public.task_decisions (title, description, status, created_by, tenant_id, response_options)
    values (
      'Terminanfrage: [SELFTEST] Folgeaktion',
      'Bitte reagieren.' || chr(10)
        || 'appointment_request_title:[SELFTEST] Folgeaktion' || chr(10)
        || 'appointment_request_start:' || to_char(now() + interval '3 days', 'YYYY-MM-DD"T"HH24:MI:SSOF'),
      'active', v_actor, p_tenant,
      '[{"key":"yes"},{"key":"no"}]'::jsonb
    )
    returning id into v_appointment_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_appointment_decision, v_other)
    returning id, token into v_appointment_participant, v_appointment_token;

    perform public.respond_to_decision_with_token(v_appointment_token, 'yes', null, 'email');
    perform public.respond_to_decision_with_token(v_appointment_token, 'yes', null, 'matrix');
    perform public.respond_to_decision_with_token(v_appointment_token, 'no', null, 'email');

    select count(*) into v_appointment_count
    from public.appointments a
    where a.description like '%appointment_request_decision_id:' || v_appointment_decision::text || '%'
      and a.tenant_id = p_tenant;

    select a.id into v_appointment_id
    from public.appointments a
    where a.description like '%appointment_request_decision_id:' || v_appointment_decision::text || '%'
    order by a.created_at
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

    select count(*), min(t.id) into v_send_task_count, v_first_letter_task
    from public.tasks t
    where t.source_type = 'letter_send' and t.source_id = v_letter;

    -- Wiederholung derselben Folge bleibt ohne zweite Aufgabe.
    v_repeat_ok := coalesce(public.decision_letter_follow_up(
      v_letter_decision, v_letter_response, v_other, 'approve', null
    )->>'ok', 'false') = 'true';

    delete from public.tasks where source_type = 'letter_send' and source_id = v_letter;
    delete from public.task_decision_responses where decision_id in (v_appointment_decision, v_letter_decision);
    delete from public.task_decision_participants where decision_id in (v_appointment_decision, v_letter_decision);
    delete from public.task_decisions where id in (v_appointment_decision, v_letter_decision);
    delete from public.appointments where id = v_appointment_id;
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
      and v_repeat_ok,
    'checks', jsonb_build_object(
      'appointments_created', v_appointment_count,
      'appointment_id', v_appointment_id,
      'letter_status', v_letter_status,
      'letter_send_tasks', v_send_task_count,
      'repeat_approval_ok', v_repeat_ok
    )
  );
end;
$$;

alter function public.decision_follow_ups_selftest(uuid) owner to postgres;
revoke all on function public.decision_follow_ups_selftest(uuid) from public, anon;
grant execute on function public.decision_follow_ups_selftest(uuid) to authenticated;
