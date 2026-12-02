-- Textmarker in Entscheidungen durch typisierte Referenzen ersetzen.
--
-- Befund vor dieser Migration:
--  * Briefbezug: Die Entscheidung trug den Brief zwar seit 20261130220000 in
--    task_decisions.letter_id, aber mehrere Lesepfade (Unterschriftenmappe,
--    Plattform-Agenda, Heute-zuerst) und der Anlegepfad arbeiteten weiter mit
--    dem Textmarker letter_approval_letter_id:<uuid> in der Beschreibung.
--  * Terminanfrage: Titel, Start, Ort, Anfragende und Zielperson lagen nur als
--    appointment_request_*-Zeilen in der Beschreibung; der entstandene Termin
--    war über appointment_request_decision_id im Termintext und
--    appointment_request_appointment_id in der Entscheidung verknüpft. Beide
--    Richtungen waren reine Textsuche ohne Fremdschlüssel oder Mandantenprüfung.
--
-- Diese Migration führt typisierte Spalten ein, migriert den Altbestand und
-- sichert die Verweise gegen mandantenfremde Ziele ab:
--  1. task_decisions.appointment_request_title/start/location/requester/
--     target_user und appointment_id; appointments.task_decision_id.
--  2. Fremdschlüssel, ein partieller Unique-Index (ein Termin je Entscheidung)
--     und Indizes auf den neuen Verweisen.
--  3. guard_decision_tenant_references und
--     guard_appointment_decision_reference prüfen bei jedem Schreiben, dass
--     Brief, Termin und Zielperson zum Mandanten der Entscheidung gehören.
--  4. Der Altbestand wird aus den Markern in die Spalten übernommen; danach
--     werden die technischen Markerzeilen aus den Beschreibungen entfernt.

-- 1. Typisierte Spalten.
alter table public.task_decisions
  add column if not exists appointment_request_title text,
  add column if not exists appointment_request_start timestamptz,
  add column if not exists appointment_request_location text,
  add column if not exists appointment_request_requester text,
  add column if not exists appointment_request_target_user uuid,
  add column if not exists appointment_id uuid;

alter table public.appointments
  add column if not exists task_decision_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'task_decisions_appointment_id_fkey'
      and conrelid = 'public.task_decisions'::regclass
  ) then
    alter table public.task_decisions
      add constraint task_decisions_appointment_id_fkey
      foreign key (appointment_id) references public.appointments(id) on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'appointments_task_decision_id_fkey'
      and conrelid = 'public.appointments'::regclass
  ) then
    alter table public.appointments
      add constraint appointments_task_decision_id_fkey
      foreign key (task_decision_id) references public.task_decisions(id) on delete set null;
  end if;
end
$$;

create index if not exists task_decisions_appointment_id_idx
  on public.task_decisions (appointment_id);
create index if not exists task_decisions_appointment_request_target_idx
  on public.task_decisions (appointment_request_target_user);
create index if not exists appointments_task_decision_id_idx
  on public.appointments (task_decision_id);

-- 2. Mandantenkonsistenz der Verweise.
create or replace function public.guard_decision_tenant_references()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.letter_id is not null
     and not exists (
       select 1 from public.letters l
       where l.id = new.letter_id and l.tenant_id = new.tenant_id
     ) then
    raise exception 'Brief und Entscheidung gehören zu verschiedenen Mandanten.' using errcode = '42501';
  end if;

  if new.appointment_id is not null
     and not exists (
       select 1 from public.appointments a
       where a.id = new.appointment_id and a.tenant_id = new.tenant_id
     ) then
    raise exception 'Termin und Entscheidung gehören zu verschiedenen Mandanten.' using errcode = '42501';
  end if;

  if new.appointment_request_target_user is not null
     and not exists (
       select 1 from public.user_tenant_memberships m
       where m.user_id = new.appointment_request_target_user
         and m.tenant_id = new.tenant_id
         and m.is_active
     ) then
    raise exception 'Die Zielperson der Terminanfrage gehört nicht zum Büro dieser Entscheidung.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

alter function public.guard_decision_tenant_references() owner to postgres;

create or replace function public.guard_appointment_decision_reference()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.task_decision_id is not null
     and not exists (
       select 1 from public.task_decisions d
       where d.id = new.task_decision_id and d.tenant_id = new.tenant_id
     ) then
    raise exception 'Entscheidung und Termin gehören zu verschiedenen Mandanten.' using errcode = '42501';
  end if;

  return new;
end;
$$;

alter function public.guard_appointment_decision_reference() owner to postgres;

-- 3. Altbestand aus Markern übernehmen.
create or replace function public.decision_try_timestamptz(_value text)
returns timestamptz
language plpgsql
immutable
as $$
begin
  return _value::timestamptz;
exception when others then
  return null;
end;
$$;

alter function public.decision_try_timestamptz(text) owner to postgres;
revoke all on function public.decision_try_timestamptz(text) from public, anon, authenticated;

create or replace function public.decision_try_uuid(_value text)
returns uuid
language plpgsql
immutable
as $$
begin
  return _value::uuid;
exception when others then
  return null;
end;
$$;

alter function public.decision_try_uuid(text) owner to postgres;
revoke all on function public.decision_try_uuid(text) from public, anon, authenticated;

update public.task_decisions d
set appointment_request_title = coalesce(
      nullif(btrim(coalesce((regexp_match(d.description, 'appointment_request_title:([^\r\n]+)'))[1], '')), ''),
      nullif(regexp_replace(d.title, '^Terminanfrage:\s*', '', 'i'), '')
    ),
    appointment_request_start = public.decision_try_timestamptz(
      nullif(btrim(coalesce((regexp_match(d.description, 'appointment_request_start:([^\r\n]+)'))[1], '')), '')
    ),
    appointment_request_location = nullif(btrim(coalesce((regexp_match(d.description, 'appointment_request_location:([^\r\n]+)'))[1], '')), ''),
    appointment_request_requester = nullif(btrim(coalesce((regexp_match(d.description, 'appointment_request_requester:([^\r\n]+)'))[1], '')), ''),
    appointment_request_target_user = public.decision_try_uuid(
      nullif(btrim(coalesce((regexp_match(d.description, 'appointment_request_target_deputy:([^\r\n]+)'))[1], '')), '')
    )
where (d.title like 'Terminanfrage:%' or d.description like '%appointment_request_start:%')
  and d.appointment_request_start is null;

-- Termin → Entscheidung (Textmarker im Termin).
update public.appointments a
set task_decision_id = d.id
from public.task_decisions d
where a.task_decision_id is null
  and d.tenant_id = a.tenant_id
  and d.id::text = (regexp_match(coalesce(a.description, ''), 'appointment_request_decision_id:([0-9a-fA-F-]{36})'))[1];

-- Entscheidung → Termin (Textmarker in der Entscheidung).
update public.task_decisions d
set appointment_id = a.id
from public.appointments a
where d.appointment_id is null
  and a.tenant_id = d.tenant_id
  and a.id::text = (regexp_match(coalesce(d.description, ''), 'appointment_request_appointment_id:([0-9a-fA-F-]{36})'))[1];

update public.task_decisions d
set appointment_id = a.id
from public.appointments a
where d.appointment_id is null
  and a.task_decision_id = d.id;

-- Doppelte Terminverweise reparieren, damit der Unique-Index greifen kann.
with ranked as (
  select a.id, row_number() over (partition by a.task_decision_id order by a.created_at, a.id) as position
  from public.appointments a
  where a.task_decision_id is not null
)
update public.appointments a
set task_decision_id = null
from ranked r
where a.id = r.id and r.position > 1;

create unique index if not exists appointments_task_decision_unique
  on public.appointments (task_decision_id)
  where task_decision_id is not null;

-- Briefbezug aus dem Marker nachziehen, wo die Spalte noch leer ist.
update public.task_decisions d
set letter_id = l.id
from public.letters l
where d.letter_id is null
  and l.tenant_id = d.tenant_id
  and l.id::text = (regexp_match(coalesce(d.description, ''), 'letter_approval_letter_id:([0-9a-fA-F-]{36})'))[1];

-- 4. Technische Markerzeilen aus den Beschreibungen entfernen.
update public.task_decisions d
set description = coalesce((
  select string_agg(line, chr(10))
  from unnest(string_to_array(d.description, chr(10))) as line
  where line !~ '^\s*(appointment_request_(title|start|location|requester|target_deputy|appointment_id|decision_id):|letter_approval_letter_id:)'
), '')
where d.description ~ '^\s*(appointment_request_(title|start|location|requester|target_deputy|appointment_id|decision_id):|letter_approval_letter_id:)';

update public.appointments a
set description = coalesce((
  select string_agg(line, chr(10))
  from unnest(string_to_array(a.description, chr(10))) as line
  where line !~ '^\s*appointment_request_decision_id:'
), '')
where a.description ~ '^\s*appointment_request_decision_id:';

-- Guards erst nach der Datenmigration aktivieren, damit Altbestand mit
-- abweichenden Verweisen die Übernahme nicht blockiert.
drop trigger if exists guard_decision_tenant_references on public.task_decisions;
create trigger guard_decision_tenant_references
  before insert or update of letter_id, appointment_id, appointment_request_target_user, tenant_id
  on public.task_decisions
  for each row execute function public.guard_decision_tenant_references();

drop trigger if exists guard_appointment_decision_reference on public.appointments;
create trigger guard_appointment_decision_reference
  before insert or update of task_decision_id, tenant_id
  on public.appointments
  for each row execute function public.guard_appointment_decision_reference();

-- 5. Folgeaktionen nutzen die typisierten Spalten.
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

  if v_decision.letter_id is null then
    return jsonb_build_object('ok', true, 'skipped', 'no_letter');
  end if;

  if _response_type not in ('approve', 'reject', 'yes', 'no') then
    return jsonb_build_object('ok', true, 'skipped', 'response_type');
  end if;

  select l.* into v_letter
  from public.letters l
  where l.id = v_decision.letter_id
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
  v_title text;
  v_appointment_id uuid;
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

  if v_decision.appointment_request_start is null
     and v_decision.title not like 'Terminanfrage:%' then
    return jsonb_build_object('ok', true, 'skipped', 'not_appointment_request');
  end if;

  if v_decision.appointment_id is not null
     or exists (
       select 1 from public.decision_follow_up_effects e
       where e.decision_id = _decision_id and e.kind = 'appointment_request'
     ) then
    return jsonb_build_object('ok', true, 'already_created', true, 'appointment_id', v_decision.appointment_id);
  end if;

  if v_decision.appointment_request_start is null then
    return jsonb_build_object('ok', false, 'reason', 'start_missing');
  end if;

  v_title := coalesce(
    nullif(btrim(coalesce(v_decision.appointment_request_title, '')), ''),
    nullif(regexp_replace(v_decision.title, '^Terminanfrage:\s*', '', 'i'), ''),
    'Termin'
  );

  insert into public.appointments (
    title, description, location, start_time, end_time,
    user_id, tenant_id, is_all_day, task_decision_id
  ) values (
    v_title,
    'Automatisch aus Terminanfrage erstellt.',
    v_decision.appointment_request_location,
    v_decision.appointment_request_start,
    v_decision.appointment_request_start + interval '90 minutes',
    _actor,
    v_decision.tenant_id,
    false,
    _decision_id
  )
  returning id into v_appointment_id;

  update public.task_decisions
  set appointment_id = v_appointment_id
  where id = _decision_id;

  perform public.decision_follow_up_apply_once(_decision_id, _response_id, 'appointment_request', v_appointment_id);

  return jsonb_build_object('ok', true, 'already_created', false, 'appointment_id', v_appointment_id);
end;
$$;

alter function public.decision_appointment_follow_up(uuid, uuid, uuid, text) owner to postgres;
revoke all on function public.decision_appointment_follow_up(uuid, uuid, uuid, text)
  from public, anon, authenticated;

-- 6. Selbsttest der typisierten Verweise.
create or replace function public.decision_typed_references_selftest(p_tenant uuid)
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
  v_appointment uuid;
  v_linked uuid;
  v_description text;
  v_target_guard boolean := false;
  v_appointment_link_ok boolean := false;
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
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – typisierte Verweise nicht prüfbar.');
  end if;

  begin
    insert into public.task_decisions (
      title, description, status, created_by, tenant_id, response_options,
      appointment_request_title, appointment_request_start,
      appointment_request_location, appointment_request_requester,
      appointment_request_target_user
    ) values (
      'Terminanfrage: [SELFTEST] Typisiert',
      'Bitte reagieren.',
      'active', v_actor, p_tenant,
      '[{"key":"yes"},{"key":"no"}]'::jsonb,
      '[SELFTEST] Typisiert',
      now() + interval '4 days',
      'Berlin',
      '[SELFTEST] Anfrage',
      v_other
    )
    returning id into v_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_decision, v_other)
    returning id, token into v_participant, v_token;

    perform public.respond_to_decision_with_token(v_token, 'yes', null, 'email');

    select d.appointment_id, d.description into v_appointment, v_description
    from public.task_decisions d
    where d.id = v_decision;

    select a.task_decision_id into v_linked
    from public.appointments a
    where a.id = v_appointment;

    v_appointment_link_ok := v_appointment is not null
      and v_linked = v_decision
      and position('appointment_request_' in coalesce(v_description, '')) = 0;

    begin
      update public.task_decisions
      set appointment_request_target_user = gen_random_uuid()
      where id = v_decision;
    exception when others then
      v_target_guard := true;
    end;

    delete from public.appointments where id = v_appointment;
    delete from public.task_decision_responses where decision_id = v_decision;
    delete from public.task_decision_participants where decision_id = v_decision;
    delete from public.task_decisions where id = v_decision;
  exception when others then
    return jsonb_build_object('ok', false, 'message', SQLERRM);
  end;

  return jsonb_build_object(
    'ok', v_appointment_link_ok and v_target_guard,
    'checks', jsonb_build_object(
      'appointment_linked', v_appointment is not null,
      'decision_points_to_appointment', v_appointment is not null and v_linked = v_decision,
      'no_marker_in_description', position('appointment_request_' in coalesce(v_description, '')) = 0,
      'foreign_target_rejected', v_target_guard
    )
  );
end;
$$;

alter function public.decision_typed_references_selftest(uuid) owner to postgres;
revoke all on function public.decision_typed_references_selftest(uuid) from public, anon;
grant execute on function public.decision_typed_references_selftest(uuid) to authenticated;


-- 7. Meine-Arbeit-Sicht liefert die typisierten Verweise statt Markertext.
CREATE OR REPLACE FUNCTION "public"."get_my_work_decisions"("p_user_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_result JSONB;
BEGIN
  WITH relevant_decisions AS (
    -- Als Teilnehmer
    SELECT
      d.id,
      d.title,
      d.description,
      d.response_deadline,
      d.status,
      d.created_at,
      d.created_by,
      d.visible_to_all,
      d.response_options,
      d.priority,
      d.letter_id,
      d.appointment_request_title,
      d.appointment_request_start,
      d.appointment_request_location,
      d.appointment_request_requester,
      d.appointment_request_target_user,
      d.appointment_id,
      tdp.id    AS participant_id,
      TRUE      AS is_participant,
      (d.created_by = p_user_id) AS is_creator,
      FALSE     AS is_public
    FROM task_decision_participants tdp
    JOIN task_decisions d ON d.id = tdp.decision_id
    WHERE tdp.user_id = p_user_id
      AND d.status IN ('active', 'open')

    UNION

    -- Als Ersteller
    SELECT
      d.id, d.title, d.description, d.response_deadline, d.status,
      d.created_at, d.created_by, d.visible_to_all, d.response_options, d.priority,
      d.letter_id, d.appointment_request_title, d.appointment_request_start,
      d.appointment_request_location, d.appointment_request_requester,
      d.appointment_request_target_user, d.appointment_id,
      NULL::UUID AS participant_id,
      FALSE      AS is_participant,
      TRUE       AS is_creator,
      FALSE      AS is_public
    FROM task_decisions d
    WHERE d.created_by = p_user_id
      AND d.status IN ('active', 'open')

    UNION

    -- Öffentlich sichtbare (visible_to_all)
    SELECT
      d.id, d.title, d.description, d.response_deadline, d.status,
      d.created_at, d.created_by, d.visible_to_all, d.response_options, d.priority,
      d.letter_id, d.appointment_request_title, d.appointment_request_start,
      d.appointment_request_location, d.appointment_request_requester,
      d.appointment_request_target_user, d.appointment_id,
      NULL::UUID AS participant_id,
      FALSE      AS is_participant,
      FALSE      AS is_creator,
      TRUE       AS is_public
    FROM task_decisions d
    WHERE d.visible_to_all = TRUE
      AND d.status IN ('active', 'open')
      AND d.created_by != p_user_id
  ),

  decision_ids AS (
    SELECT DISTINCT id FROM relevant_decisions
  ),

  attachments_agg AS (
    SELECT
      tda.decision_id,
      jsonb_agg(jsonb_build_object(
        'id', tda.id,
        'file_name', tda.file_name,
        'file_path', tda.file_path
      )) AS attachments
    FROM task_decision_attachments tda
    WHERE tda.decision_id IN (SELECT id FROM decision_ids)
    GROUP BY tda.decision_id
  ),

  responses_agg AS (
    SELECT
      tdr.participant_id,
      jsonb_agg(jsonb_build_object(
        'id', tdr.id,
        'response_type', tdr.response_type,
        'comment', tdr.comment,
        'creator_response', tdr.creator_response,
        'parent_response_id', tdr.parent_response_id,
        'created_at', tdr.created_at,
        'updated_at', tdr.updated_at
      ) ORDER BY tdr.created_at) AS responses
    FROM task_decision_responses tdr
    WHERE tdr.participant_id IN (
      SELECT id FROM task_decision_participants WHERE decision_id IN (SELECT id FROM decision_ids)
    )
    GROUP BY tdr.participant_id
  ),

  participants_agg AS (
    SELECT
      tdp.decision_id,
      jsonb_agg(jsonb_build_object(
        'id', tdp.id,
        'user_id', tdp.user_id,
        'task_decision_responses', COALESCE(ra.responses, '[]'::jsonb)
      )) AS participants
    FROM task_decision_participants tdp
    LEFT JOIN responses_agg ra ON ra.participant_id = tdp.id
    WHERE tdp.decision_id IN (SELECT id FROM decision_ids)
    GROUP BY tdp.decision_id
  ),

  topics_agg AS (
    SELECT decision_id, jsonb_agg(topic_id) AS topics
    FROM task_decision_topics
    WHERE decision_id IN (SELECT id FROM decision_ids)
    GROUP BY decision_id
  ),

  relevant_user_ids AS (
    SELECT DISTINCT tdp.user_id
    FROM task_decision_participants tdp
    WHERE tdp.decision_id IN (SELECT id FROM decision_ids)
    UNION
    SELECT DISTINCT created_by FROM relevant_decisions
  ),

  profiles_agg AS (
    SELECT p.user_id, p.display_name, p.badge_color, p.avatar_url
    FROM profiles p
    WHERE p.user_id IN (SELECT user_id FROM relevant_user_ids)
  )

  SELECT jsonb_build_object(
    'decisions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id',                rd.id,
        'title',             rd.title,
        'description',       rd.description,
        'response_deadline', rd.response_deadline,
        'status',            rd.status,
        'created_at',        rd.created_at,
        'created_by',        rd.created_by,
        'visible_to_all',    rd.visible_to_all,
        'response_options',  rd.response_options,
        'priority',          rd.priority,
        'letter_id',         rd.letter_id,
        'appointment_request_title',    rd.appointment_request_title,
        'appointment_request_start',    rd.appointment_request_start,
        'appointment_request_location', rd.appointment_request_location,
        'appointment_request_requester', rd.appointment_request_requester,
        'appointment_request_target_user', rd.appointment_request_target_user,
        'appointment_id',               rd.appointment_id,
        'participant_id',    rd.participant_id,
        'is_participant',    rd.is_participant,
        'is_creator',        rd.is_creator,
        'is_public',         rd.is_public,
        'task_decision_attachments',  COALESCE(aa.attachments, '[]'::jsonb),
        'task_decision_participants', COALESCE(pa.participants, '[]'::jsonb),
        'topic_ids',                  COALESCE(ta.topics, '[]'::jsonb)
      ))
      FROM relevant_decisions rd
      LEFT JOIN attachments_agg  aa ON aa.decision_id = rd.id
      LEFT JOIN participants_agg pa ON pa.decision_id = rd.id
      LEFT JOIN topics_agg       ta ON ta.decision_id = rd.id
    ), '[]'::jsonb),
    'profiles', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id',      pa.user_id,
        'display_name', pa.display_name,
        'badge_color',  pa.badge_color,
        'avatar_url',   pa.avatar_url
      ))
      FROM profiles_agg pa
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN COALESCE(v_result, '{"decisions": [], "profiles": []}'::jsonb);
END;
$$;

alter function public.get_my_work_decisions(uuid) owner to postgres;
grant execute on function public.get_my_work_decisions(uuid) to authenticated, service_role;
