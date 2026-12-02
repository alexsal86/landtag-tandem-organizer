-- Lesende Matrix- und Token-Endpunkte der Entscheidungen laufen über dieselbe
-- zentrale Berechtigungsprüfung wie die schreibenden Wege.
--
--  1. decision_participant_token_state prüft den Zugriff nicht mehr mit einer
--     eigenen is_tenant_member-Abfrage, sondern über can_access_decision.
--  2. get_decision_response_invitation liefert Titel, Optionen und die bisherige
--     Antwort nur noch nach can_access_decision(decision_id, participant.user_id).
--  3. get_decision_token_status ist der einzige lesende Matrix-Endpunkt für den
--     Abstimmungsstand. Er prüft Token, Laufzeit, Widerruf, Sperre und den
--     zentralen Zugriff und liefert nur Summen, keine einzelnen Antworten.
--  4. decision_read_access_selftest prüft die Grenzen der beiden Lesepfade.
--
-- matrix-decision-handler und matrix-bot-handler rufen diese Funktionen auf,
-- statt task_decisions/task_decision_participants mit Service-Role direkt zu
-- lesen.

-- 1. Token-Zustand über die zentrale Prüfung.
create or replace function public.decision_participant_token_state(
  _participant_id uuid,
  _token text
)
returns text
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_participant public.task_decision_participants;
  v_decision public.task_decisions;
begin
  if _participant_id is null or _token is null or btrim(_token) = '' then
    return 'unknown';
  end if;

  select p.* into v_participant
  from public.task_decision_participants p
  where p.id = _participant_id;

  if v_participant.id is null
     or v_participant.token is null
     or v_participant.token <> _token then
    return 'unknown';
  end if;

  if v_participant.token_revoked_at is not null then
    return 'revoked';
  end if;

  if v_participant.token_locked_until is not null
     and v_participant.token_locked_until > now() then
    return 'locked';
  end if;

  if v_participant.token_expires_at is null
     or v_participant.token_expires_at <= now() then
    return 'expired';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = v_participant.decision_id;

  if v_decision.id is null then
    return 'unknown';
  end if;

  if v_decision.status not in ('active', 'open')
     or v_decision.archived_at is not null then
    return 'closed';
  end if;

  -- Zentrale Berechtigungsprüfung: aktive Büromitgliedschaft im Mandanten der
  -- Entscheidung und Zugriff auf genau diese Entscheidung. Legacy-Zeilen ohne
  -- Mandant bleiben wie bisher ohne Mandantenprüfung gültig.
  if v_decision.tenant_id is not null
     and not public.can_access_decision(v_decision.id, v_participant.user_id) then
    return 'membership';
  end if;

  return 'valid';
end;
$$;

-- 2. Lesepfad der Antwortseite über die zentrale Prüfung.
create or replace function public.get_decision_response_invitation(_token text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_participant_id uuid;
  v_state text;
  v_payload jsonb;
begin
  v_participant_id := public.decision_participant_id_for_token(_token);

  if v_participant_id is null then
    return public.decision_token_invalid_payload();
  end if;

  v_state := public.decision_participant_token_state(v_participant_id, _token);

  if v_state <> 'valid' then
    perform public.decision_token_register_failure(v_participant_id);
    return public.decision_token_invalid_payload();
  end if;

  select jsonb_build_object(
    'ok', true,
    'participant_id', p.id,
    'decision_id', d.id,
    'decision_title', d.title,
    'decision_description', d.description,
    'response_options', d.response_options,
    'response_deadline', d.response_deadline,
    'decision_status', d.status,
    'token_expires_at', p.token_expires_at,
    'participant_name', pr.display_name,
    'answered', r.id is not null,
    'response_type', r.response_type,
    'comment', r.comment
  )
  into v_payload
  from public.task_decision_participants p
  join public.task_decisions d on d.id = p.decision_id
  left join lateral (
    select resp.id, resp.response_type, resp.comment
    from public.task_decision_responses resp
    where resp.participant_id = p.id
      and resp.parent_response_id is null
    order by resp.created_at desc, resp.id desc
    limit 1
  ) r on true
  left join lateral (
    select prof.display_name
    from public.profiles prof
    where prof.user_id = p.user_id
    order by (prof.tenant_id = d.tenant_id) desc nulls last, prof.user_id
    limit 1
  ) pr on true
  where p.id = v_participant_id
    and (d.tenant_id is null or public.can_access_decision(d.id, p.user_id));

  return coalesce(v_payload, public.decision_token_invalid_payload());
end;
$$;

alter function public.get_decision_response_invitation(text) owner to postgres;
revoke all on function public.get_decision_response_invitation(text) from public;
grant execute on function public.get_decision_response_invitation(text) to anon, authenticated, service_role;

-- 3. Lesender Matrix-Endpunkt für den Abstimmungsstand. Nur Summen, kein
--    Zugriff auf einzelne Antworten oder fremde Teilnehmende.
create or replace function public.get_decision_token_status(_token text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_participant_id uuid;
  v_state text;
  v_participant public.task_decision_participants;
  v_decision public.task_decisions;
  v_payload jsonb;
begin
  if _token is null or btrim(_token) = '' then
    return public.decision_token_invalid_payload();
  end if;

  v_participant_id := public.decision_participant_id_for_token(_token);

  if v_participant_id is null then
    return public.decision_token_invalid_payload();
  end if;

  v_state := public.decision_participant_token_state(v_participant_id, _token);

  if v_state <> 'valid' then
    perform public.decision_token_register_failure(v_participant_id);
    return public.decision_token_invalid_payload();
  end if;

  select p.* into v_participant
  from public.task_decision_participants p
  where p.id = v_participant_id;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = v_participant.decision_id;

  if v_decision.id is null
     or (v_decision.tenant_id is not null
         and not public.can_access_decision(v_decision.id, v_participant.user_id)) then
    perform public.decision_token_register_failure(v_participant_id);
    return public.decision_token_invalid_payload();
  end if;

  select jsonb_build_object(
    'ok', true,
    'decision_id', d.id,
    'decision_title', d.title,
    'response_deadline', d.response_deadline,
    'yes', coalesce(sum(case when r.response_type = 'yes' then 1 else 0 end), 0),
    'no', coalesce(sum(case when r.response_type = 'no' then 1 else 0 end), 0),
    'questions', coalesce(sum(case when r.response_type = 'question' then 1 else 0 end), 0),
    'answered', count(r.id),
    'total', (select count(*) from public.task_decision_participants p2 where p2.decision_id = d.id)
  )
  into v_payload
  from public.task_decisions d
  join public.task_decision_participants p on p.id = v_participant_id
  left join public.task_decision_responses r
    on r.decision_id = d.id
   and r.parent_response_id is null
  where d.id = v_participant.decision_id
  group by d.id, d.title, d.response_deadline;

  return coalesce(v_payload, public.decision_token_invalid_payload());
end;
$$;

alter function public.get_decision_token_status(text) owner to postgres;
revoke all on function public.get_decision_token_status(text) from public, anon, authenticated;
grant execute on function public.get_decision_token_status(text) to service_role;

comment on function public.get_decision_token_status(text)
  is 'Lesender Matrix-Status eines Entscheidungs-Tokens; prüft Laufzeit, Widerruf, Sperre und den zentralen Entscheidungszugriff. Liefert nur Summen. Nur für service_role.';

-- 4. Selbsttest der beiden Lesepfade.
create or replace function public.decision_read_access_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_other uuid;
  v_outsider uuid := gen_random_uuid();
  v_decision uuid;
  v_participant uuid;
  v_token text;
  v_invite jsonb;
  v_status jsonb;
  v_invite_valid boolean := false;
  v_status_valid boolean := false;
  v_status_counts boolean := false;
  v_status_has_no_details boolean := false;
  v_participant_access boolean := false;
  v_outsider_denied boolean := false;
  v_membership_invite_denied boolean := false;
  v_membership_status_denied boolean := false;
  v_invalid_status_denied boolean := false;
  v_messages_equal boolean := false;
  v_service_only boolean := false;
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
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Lesepfade nicht prüfbar.');
  end if;

  begin
    insert into public.task_decisions (title, description, status, created_by, tenant_id, response_options)
    values ('[SELFTEST] Lesepfade', '[SELFTEST]', 'open', v_actor, p_tenant,
            '[{"key":"yes","label":"Ja"},{"key":"no","label":"Nein"}]'::jsonb)
    returning id into v_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_decision, v_other)
    returning id, token into v_participant, v_token;

    -- Gültiger Token: Antwortseite und Matrix-Status lesen über die zentrale Prüfung.
    v_invite := public.get_decision_response_invitation(v_token);
    v_invite_valid := coalesce((v_invite->>'ok')::boolean, false)
      and v_invite->>'decision_id' = v_decision::text
      and jsonb_array_length(coalesce(v_invite->'response_options', '[]'::jsonb)) = 2;

    v_status := public.get_decision_token_status(v_token);
    v_status_valid := coalesce((v_status->>'ok')::boolean, false)
      and v_status->>'decision_id' = v_decision::text;
    v_status_counts := v_status_valid
      and coalesce((v_status->>'total')::int, -1) = 1
      and coalesce((v_status->>'answered')::int, -1) = 0
      and coalesce((v_status->>'yes')::int, -1) = 0
      and coalesce((v_status->>'no')::int, -1) = 0
      and coalesce((v_status->>'questions')::int, -1) = 0;
    v_status_has_no_details := v_status_valid
      and not (v_status ? 'responses')
      and not (v_status ? 'participant_id');

    -- Zentrale Prüfung: Teilnahme erlaubt Zugriff, ein Fremder im selben Büro nicht.
    v_participant_access := public.can_access_decision(v_decision, v_other);
    v_outsider_denied := not public.can_access_decision(v_decision, v_outsider);

    v_service_only := not has_function_privilege('anon', 'public.get_decision_token_status(text)', 'EXECUTE')
      and not has_function_privilege('authenticated', 'public.get_decision_token_status(text)', 'EXECUTE')
      and has_function_privilege('service_role', 'public.get_decision_token_status(text)', 'EXECUTE');

    -- Ohne aktuelle Büromitgliedschaft liefern beide Lesepfade denselben Fehler.
    update public.task_decision_participants
    set user_id = gen_random_uuid(),
        token_locked_until = null,
        token_failed_attempts = 0
    where id = v_participant;

    v_invite := public.get_decision_response_invitation(v_token);
    v_membership_invite_denied := coalesce((v_invite->>'ok')::boolean, true) is false;

    v_status := public.get_decision_token_status(v_token);
    v_membership_status_denied := coalesce((v_status->>'ok')::boolean, true) is false;

    v_invalid_status_denied := coalesce(
      (public.get_decision_token_status(repeat('f', 64))->>'ok')::boolean, true
    ) is false;

    v_messages_equal := v_invite->>'message' is not null
      and v_invite->>'message' = v_status->>'message'
      and v_status->>'message' = public.get_decision_token_status(repeat('f', 64))->>'message';

    delete from public.task_decision_responses where decision_id = v_decision;
    delete from public.task_decision_participants where decision_id = v_decision;
    delete from public.task_decisions where id = v_decision;
  exception when others then
    return jsonb_build_object('ok', false, 'message', SQLERRM);
  end;

  return jsonb_build_object(
    'ok', v_invite_valid and v_status_valid and v_status_counts
      and v_status_has_no_details and v_participant_access and v_outsider_denied
      and v_membership_invite_denied and v_membership_status_denied
      and v_invalid_status_denied and v_messages_equal and v_service_only,
    'checks', jsonb_build_object(
      'invitation_valid', v_invite_valid,
      'status_valid', v_status_valid,
      'status_counts_only', v_status_counts,
      'status_without_details', v_status_has_no_details,
      'participant_access', v_participant_access,
      'outsider_denied', v_outsider_denied,
      'membership_invitation_denied', v_membership_invite_denied,
      'membership_status_denied', v_membership_status_denied,
      'invalid_status_denied', v_invalid_status_denied,
      'messages_equal', v_messages_equal,
      'status_service_role_only', v_service_only
    )
  );
end;
$$;

alter function public.decision_read_access_selftest(uuid) owner to postgres;
revoke all on function public.decision_read_access_selftest(uuid) from public, anon;
grant execute on function public.decision_read_access_selftest(uuid) to authenticated;
