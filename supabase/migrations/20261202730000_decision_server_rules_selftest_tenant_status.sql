-- Fristregel-Selbsttest nutzt den Statusweg mit Büro-Parameter.
--
-- Befund: Der Selbsttest rief `set_decision_status(uuid, text)` auf, die seit
-- 20261202320000 gesperrte mandantenlose Überladung. Er prüfte damit einen Weg,
-- den die Oberfläche nicht mehr nutzt. Diese Migration liefert ihn erneut aus
-- und ruft `set_decision_status(uuid, text, uuid)` mit dem aktiven Büro auf;
-- die geprüften Regeln bleiben unverändert.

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

    perform public.set_decision_status(v_creator_decision, 'active', p_tenant);
    perform public.set_decision_status(v_creator_decision, 'archived', p_tenant);
    perform public.set_decision_status(v_creator_decision, 'active', p_tenant);
    v_transition_allowed := (
      select d.status = 'active' and d.archived_at is null and d.archived_by is null
      from public.task_decisions d where d.id = v_creator_decision
    );

    -- archived → open ist kein zulässiger Übergang.
    perform public.set_decision_status(v_creator_decision, 'archived', p_tenant);
    begin
      perform public.set_decision_status(v_creator_decision, 'open', p_tenant);
    exception when others then
      v_transition_rejected := true;
    end;

    begin
      perform public.set_decision_status(v_creator_decision, 'closed', p_tenant);
    exception when others then
      v_invalid_status_rejected := true;
    end;

    -- Berechtigung: wer nicht Ersteller oder Büroleitung ist, darf nicht umschalten.
    begin
      perform public.set_decision_status(v_decision, 'archived', p_tenant);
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
