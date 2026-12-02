-- Auch Antworten und Rückfragen zu Entscheidungen laufen über einen
-- serverseitigen Schreibpfad.
--
-- Befund vor dieser Migration: Vier Oberflächen schrieben creator_response bzw.
-- Thread-Antworten direkt in task_decision_responses (TaskDecisionDetails,
-- DecisionSidebar, MyWorkDecisionSidebar). Wer antworten durfte, entschied allein
-- die RLS-Policy; die Ersteller-Rolle und die Regel "nur eigene Rückfragen
-- ändern" standen nirgends zentral.
--
-- Diese Migration ergänzt zwei Funktionen und lässt die Abstimmung selbst
-- unverändert (siehe 20261201170000):
--  1. set_decision_creator_response: nur der Ersteller der Entscheidung darf auf
--     eine Antwort antworten; Mandant und Zugriff werden geprüft.
--  2. reply_to_decision_response: Teilnehmende hängen eine Rückfrage an eine
--     Ausgangsantwort oder ändern die eigene Rückfrage. Eine fremde Rückfrage
--     und eine leere Antwort werden abgewiesen.
-- Beide schreiben weiterhin über dieselbe Tabelle und lösen damit die
-- bestehenden Trigger (Verlauf, Meldungen) aus.

create or replace function public.set_decision_creator_response(
  _response_id uuid,
  _response text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_response public.task_decision_responses;
  v_decision public.task_decisions;
  v_text text := nullif(btrim(coalesce(_response, '')), '');
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  if v_text is null then
    raise exception 'Die Antwort darf nicht leer sein.' using errcode = '22023';
  end if;

  select r.* into v_response
  from public.task_decision_responses r
  where r.id = _response_id;

  if v_response.id is null then
    raise exception 'Diese Antwort existiert nicht.' using errcode = '22023';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = v_response.decision_id;

  if v_decision.id is null
     or not public.is_tenant_member(v_decision.tenant_id, auth.uid())
     or not public.user_can_access_task_decision(v_decision.id, auth.uid()) then
    raise exception 'Diese Entscheidung ist nicht zugänglich.' using errcode = '42501';
  end if;

  if v_decision.created_by <> auth.uid() then
    raise exception 'Nur der Ersteller der Entscheidung kann auf Antworten antworten.' using errcode = '42501';
  end if;

  update public.task_decision_responses
  set creator_response = v_text,
      updated_at = now()
  where id = v_response.id
  returning * into v_response;

  return jsonb_build_object(
    'ok', true,
    'response_id', v_response.id,
    'decision_id', v_response.decision_id,
    'creator_response', v_response.creator_response
  );
end;
$$;

alter function public.set_decision_creator_response(uuid, text) owner to postgres;
revoke all on function public.set_decision_creator_response(uuid, text) from public, anon;
grant execute on function public.set_decision_creator_response(uuid, text) to authenticated;

create or replace function public.reply_to_decision_response(
  _response_id uuid,
  _comment text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_target public.task_decision_responses;
  v_decision public.task_decisions;
  v_participant_id uuid;
  v_comment text := nullif(btrim(coalesce(_comment, '')), '');
  v_reply public.task_decision_responses;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  if v_comment is null then
    raise exception 'Die Antwort darf nicht leer sein.' using errcode = '22023';
  end if;

  select r.* into v_target
  from public.task_decision_responses r
  where r.id = _response_id;

  if v_target.id is null then
    raise exception 'Diese Antwort existiert nicht.' using errcode = '22023';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = v_target.decision_id;

  if v_decision.id is null
     or not public.is_tenant_member(v_decision.tenant_id, auth.uid())
     or not public.user_can_access_task_decision(v_decision.id, auth.uid()) then
    raise exception 'Diese Entscheidung ist nicht zugänglich.' using errcode = '42501';
  end if;

  select p.id into v_participant_id
  from public.task_decision_participants p
  where p.decision_id = v_target.decision_id
    and p.user_id = auth.uid()
  limit 1;

  if v_participant_id is null then
    raise exception 'Du bist nicht Teilnehmer dieser Entscheidung.' using errcode = '42501';
  end if;

  if v_target.parent_response_id is not null then
    -- Eigene Rückfrage bearbeiten.
    if v_target.participant_id <> v_participant_id then
      raise exception 'Nur die eigene Rückfrage kann geändert werden.' using errcode = '42501';
    end if;

    update public.task_decision_responses
    set comment = v_comment,
        updated_at = now()
    where id = v_target.id
    returning * into v_reply;

    return jsonb_build_object(
      'ok', true,
      'mode', 'updated',
      'response_id', v_reply.id,
      'parent_response_id', v_reply.parent_response_id
    );
  end if;

  -- Rückfrage an eine Ausgangsantwort anhängen.
  insert into public.task_decision_responses (
    decision_id, participant_id, response_type, comment, parent_response_id
  )
  values (
    v_target.decision_id, v_participant_id, 'question', v_comment, v_target.id
  )
  returning * into v_reply;

  return jsonb_build_object(
    'ok', true,
    'mode', 'created',
    'response_id', v_reply.id,
    'parent_response_id', v_reply.parent_response_id
  );
end;
$$;

alter function public.reply_to_decision_response(uuid, text) owner to postgres;
revoke all on function public.reply_to_decision_response(uuid, text) from public, anon;
grant execute on function public.reply_to_decision_response(uuid, text) to authenticated;

comment on function public.reply_to_decision_response(uuid, text)
  is 'Rückfrage an eine Ausgangsantwort oder Änderung der eigenen Rückfrage; einziger Schreibpfad für Thread-Antworten.';

-- Selbsttest: Ersteller-Antwort und Rückfrage laufen serverseitig, Fremde nicht.
create or replace function public.decision_discussion_write_path_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_other uuid;
  v_own_decision uuid;
  v_foreign_decision uuid;
  v_foreign_root uuid;
  v_own_root uuid;
  v_creator_result jsonb;
  v_reply_result jsonb;
  v_edit_result jsonb;
  v_foreign_creator_rejected boolean := false;
  v_empty_rejected boolean := false;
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
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Antwortweg nicht prüfbar.');
  end if;

  begin
    -- Eigene Entscheidung: der Ersteller antwortet auf die Antwort der anderen Person.
    insert into public.task_decisions (title, description, status, created_by, tenant_id)
    values ('[SELFTEST] Ersteller-Antwort', '[SELFTEST]', 'open', v_actor, p_tenant)
    returning id into v_own_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_own_decision, v_other);

    insert into public.task_decision_responses (decision_id, participant_id, response_type, comment)
    select v_own_decision, p.id, 'question', '[SELFTEST] Rückfrage'
    from public.task_decision_participants p
    where p.decision_id = v_own_decision and p.user_id = v_other
    returning id into v_own_root;

    v_creator_result := public.set_decision_creator_response(v_own_root, 'Antwort des Erstellers');

    begin
      perform public.set_decision_creator_response(v_own_root, '   ');
    exception when others then
      v_empty_rejected := true;
    end;

    -- Fremde Entscheidung: hier ist die handelnde Person Teilnehmer, nicht Ersteller.
    insert into public.task_decisions (title, description, status, created_by, tenant_id)
    values ('[SELFTEST] Fremde Ersteller-Antwort', '[SELFTEST]', 'open', v_other, p_tenant)
    returning id into v_foreign_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_foreign_decision, v_actor);

    insert into public.task_decision_responses (decision_id, participant_id, response_type, comment)
    select v_foreign_decision, p.id, 'question', '[SELFTEST] Ausgangsantwort'
    from public.task_decision_participants p
    where p.decision_id = v_foreign_decision and p.user_id = v_actor
    returning id into v_foreign_root;

    begin
      perform public.set_decision_creator_response(v_foreign_root, 'Nicht erlaubt');
    exception when others then
      v_foreign_creator_rejected := true;
    end;

    v_reply_result := public.reply_to_decision_response(v_foreign_root, '[SELFTEST] Rückfrage im Thread');
    v_edit_result := public.reply_to_decision_response((v_reply_result->>'response_id')::uuid, '[SELFTEST] Rückfrage geändert');
  exception when others then
    return jsonb_build_object('ok', false, 'message', SQLERRM);
  end;

  return jsonb_build_object(
    'ok', v_creator_result->>'creator_response' = 'Antwort des Erstellers'
      and v_empty_rejected
      and v_foreign_creator_rejected
      and v_reply_result->>'mode' = 'created'
      and v_reply_result->>'parent_response_id' = v_foreign_root::text
      and v_edit_result->>'mode' = 'updated'
      and v_edit_result->>'response_id' = v_reply_result->>'response_id',
    'checks', jsonb_build_object(
      'creator_response_saved', v_creator_result->>'creator_response' = 'Antwort des Erstellers',
      'empty_response_rejected', v_empty_rejected,
      'foreign_creator_rejected', v_foreign_creator_rejected,
      'reply_created', v_reply_result->>'mode' = 'created',
      'reply_parent', v_reply_result->>'parent_response_id',
      'reply_updated', v_edit_result->>'mode' = 'updated'
    )
  );
end;
$$;

alter function public.decision_discussion_write_path_selftest(uuid) owner to postgres;
revoke all on function public.decision_discussion_write_path_selftest(uuid) from public, anon;
grant execute on function public.decision_discussion_write_path_selftest(uuid) to authenticated;
