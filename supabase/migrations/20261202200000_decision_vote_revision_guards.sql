-- Rücknahme und Änderung von Voten: Grenzen und Folgeaktionen.
--
-- Befund vor dieser Migration:
--  * withdraw_decision_response nahm ein Votum auch dann zurück, wenn die
--    Entscheidung bereits verbindlich beschlossen war (status bleibt 'active',
--    nur decided_at ist gesetzt) oder die Antwortfrist abgelaufen ist.
--  * Eine Zustimmung kann sofort fachliche Folgeaktionen auslösen (Brief
--    freigeben und Versandaufgabe anlegen, Terminanfrage in einen Termin
--    umwandeln). Die Rücknahme löschte nur die Antwort und stellte die
--    Aufgaben-Stafette wieder her; Brieffreigabe, Versand-/Überarbeitungs-
--    aufgabe und Termin blieben bestehen. Die Zeile in
--    decision_follow_up_effects hängt per ON DELETE CASCADE an der Antwort und
--    verschwand dabei, sodass ein erneutes Ja die Folge nicht erneut abbilden
--    konnte.
--  * Eine Stimmänderung (ja -> nein) wird vom Trigger als neuer Effekt
--    verbucht, nimmt aber eine bereits ausgelöste Brieffreigabe oder einen
--    angelegten Termin nicht zurück.
--
-- Deshalb gilt jetzt:
--  1. Nach dem verbindlichen Beschluss (decided_at gesetzt) sind Rücknahme und
--     Änderung gesperrt.
--  2. Nach Ablauf der Antwortfrist sind Rücknahme und Änderung gesperrt –
--     dieselbe Grenze wie beim Abstimmen.
--  3. Hat das eigene Votum bereits eine Folgeaktion ausgelöst (Eintrag in
--     decision_follow_up_effects), sind Rücknahme und Änderung gesperrt. Die
--     Folge wird nicht stillschweigend zurückgedreht; Brief bzw. Termin werden
--     im jeweiligen Arbeitsbereich korrigiert. Das verhindert insbesondere,
--     dass eine Brieffreigabe oder ein Termin ohne Nachweis verschwindet.
--  4. Unveränderte Voten ohne Folgeaktion lassen sich weiterhin zurücknehmen;
--     die Aufgaben-Stafette stellt withdraw_decision_response wie bisher nur
--     dann zurück, wenn die Aufgabe noch auf dem Votum-Ergebnis steht.
--
-- Der direkte DELETE auf task_decision_responses bleibt für authenticated
-- entzogen; die Rücknahme läuft ausschließlich über den RPC.

-- Bisherige Implementierung als interne Funktion weiterverwenden.
alter function public.withdraw_decision_response(uuid, uuid)
  rename to withdraw_decision_response_internal;

revoke all on function public.withdraw_decision_response_internal(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.withdraw_decision_response_internal(uuid, uuid)
  to service_role;

create or replace function public.withdraw_decision_response(
  _decision_id uuid,
  _participant_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_decision public.task_decisions;
  v_participant public.task_decision_participants;
begin
  if v_actor is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id;

  if v_decision.id is null then
    raise exception 'Entscheidung nicht gefunden.' using errcode = '42501';
  end if;

  if not public.is_tenant_member(v_decision.tenant_id, v_actor) then
    raise exception 'Keine Berechtigung für diese Entscheidung.' using errcode = '42501';
  end if;

  if v_decision.decided_at is not null then
    raise exception 'Der Beschluss ist verbindlich; Voten können nicht mehr zurückgenommen werden.'
      using errcode = '22023';
  end if;

  if v_decision.status not in ('active', 'open') then
    raise exception 'Die Entscheidung ist nicht mehr offen.' using errcode = '42501';
  end if;

  if v_decision.response_deadline is not null and now() > v_decision.response_deadline then
    raise exception 'Die Antwortfrist ist abgelaufen; Voten können nicht mehr zurückgenommen werden.'
      using errcode = '22023';
  end if;

  if _participant_id is not null then
    select p.* into v_participant
    from public.task_decision_participants p
    where p.id = _participant_id
      and p.decision_id = v_decision.id
      and p.user_id = v_actor;
  else
    select p.* into v_participant
    from public.task_decision_participants p
    where p.decision_id = v_decision.id
      and p.user_id = v_actor
    order by p.id
    limit 1;
  end if;

  if v_participant.id is null then
    raise exception 'Für diese Entscheidung liegt keine eigene Teilnahme vor.' using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.decision_follow_up_effects e
    join public.task_decision_responses r on r.id = e.response_id
    where r.participant_id = v_participant.id
      and r.parent_response_id is null
  ) then
    raise exception 'Dieses Votum hat bereits eine fachliche Folgeaktion ausgelöst (Brief oder Termin). Bitte korrigieren Sie diese im jeweiligen Arbeitsbereich; die Stimme bleibt bestehen.'
      using errcode = '22023';
  end if;

  return public.withdraw_decision_response_internal(_decision_id, _participant_id);
end;
$$;

alter function public.withdraw_decision_response(uuid, uuid) owner to postgres;
revoke all on function public.withdraw_decision_response(uuid, uuid) from public, anon;
grant execute on function public.withdraw_decision_response(uuid, uuid)
  to authenticated, service_role;

-- Stimmänderung: gleiche Grenzen, unabhängig vom Aufrufer.
create or replace function public.guard_decision_vote_revision()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
begin
  if new.response_type is not distinct from old.response_type then
    return new;
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = new.decision_id;

  if v_decision.id is null then
    return new;
  end if;

  if v_decision.decided_at is not null then
    raise exception 'Der Beschluss ist verbindlich; Voten können nicht mehr geändert werden.'
      using errcode = '22023';
  end if;

  if v_decision.response_deadline is not null and now() > v_decision.response_deadline then
    raise exception 'Die Antwortfrist ist abgelaufen; Voten können nicht mehr geändert werden.'
      using errcode = '22023';
  end if;

  if exists (
    select 1 from public.decision_follow_up_effects e
    where e.response_id = new.id
  ) then
    raise exception 'Dieses Votum hat bereits eine fachliche Folgeaktion ausgelöst (Brief oder Termin). Bitte korrigieren Sie diese im jeweiligen Arbeitsbereich; die Stimme bleibt bestehen.'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists guard_decision_vote_revision on public.task_decision_responses;
create trigger guard_decision_vote_revision
  before update of response_type on public.task_decision_responses
  for each row execute function public.guard_decision_vote_revision();

-- Selbsttest der Rücknahme- und Änderungsgrenzen.
create or replace function public.decision_vote_revision_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_decision uuid;
  v_participant uuid;
  v_response uuid;
  v_second_decision uuid;
  v_second_participant uuid;
  v_second_response uuid;
  v_change_blocked_follow_up boolean := false;
  v_withdraw_blocked_follow_up boolean := false;
  v_withdraw_blocked_decided boolean := false;
  v_withdraw_without_effect jsonb;
  v_checks jsonb;
begin
  if v_actor is null or not public.is_tenant_member(p_tenant, v_actor) then
    raise exception 'Keine Büromitgliedschaft' using errcode = '42501';
  end if;

  insert into public.task_decisions (tenant_id, created_by, title, description, visible_to_all)
  values (p_tenant, v_actor, 'Selbsttest Votum-Rücknahme', 'Folgeaktion und Beschluss sperren die Rücknahme.', false)
  returning id into v_decision;

  insert into public.task_decision_participants (decision_id, user_id)
  values (v_decision, v_actor)
  returning id into v_participant;

  insert into public.task_decision_responses (decision_id, participant_id, response_type, comment)
  values (v_decision, v_participant, 'yes', 'Selbsttest')
  returning id into v_response;

  insert into public.decision_follow_up_effects (decision_id, response_id, kind)
  values (v_decision, v_response, 'selftest_effect');

  begin
    update public.task_decision_responses
    set response_type = 'no'
    where id = v_response;
  exception when invalid_parameter_value then
    v_change_blocked_follow_up := true;
  end;

  begin
    perform public.withdraw_decision_response(v_decision, v_participant);
  exception when invalid_parameter_value then
    v_withdraw_blocked_follow_up := true;
  end;

  delete from public.decision_follow_up_effects
  where decision_id = v_decision and kind = 'selftest_effect';

  perform public.decide_decision(v_decision);

  begin
    perform public.withdraw_decision_response(v_decision, v_participant);
  exception when invalid_parameter_value then
    v_withdraw_blocked_decided := true;
  end;

  delete from public.task_decision_responses where decision_id = v_decision;
  delete from public.task_decision_participants where decision_id = v_decision;
  delete from public.task_decisions where id = v_decision;

  -- Ohne Folgeaktion und ohne Beschluss bleibt die Rücknahme möglich.
  insert into public.task_decisions (tenant_id, created_by, title, description, visible_to_all)
  values (p_tenant, v_actor, 'Selbsttest Votum-Rücknahme frei', 'Rücknahme ohne Folgeaktion.', false)
  returning id into v_second_decision;

  insert into public.task_decision_participants (decision_id, user_id)
  values (v_second_decision, v_actor)
  returning id into v_second_participant;

  insert into public.task_decision_responses (decision_id, participant_id, response_type)
  values (v_second_decision, v_second_participant, 'yes')
  returning id into v_second_response;

  v_withdraw_without_effect := public.withdraw_decision_response(v_second_decision, v_second_participant);

  v_checks := jsonb_build_object(
    'change_blocked_by_follow_up', v_change_blocked_follow_up,
    'withdrawal_blocked_by_follow_up', v_withdraw_blocked_follow_up,
    'withdrawal_blocked_after_decision', v_withdraw_blocked_decided,
    'withdrawal_without_effect_ok', (v_withdraw_without_effect ->> 'status') = 'without_effect',
    'response_removed', not exists (
      select 1 from public.task_decision_responses where id = v_second_response
    ),
    'phase_back_to_voting', (select phase = 'voting' from public.task_decisions where id = v_second_decision)
  );

  delete from public.task_decision_participants where decision_id = v_second_decision;
  delete from public.task_decisions where id = v_second_decision;

  return jsonb_build_object(
    'ok', not exists (select 1 from jsonb_each_text(v_checks) c where c.value <> 'true'),
    'checks', v_checks
  );
end;
$$;

alter function public.decision_vote_revision_selftest(uuid) owner to postgres;
revoke all on function public.decision_vote_revision_selftest(uuid) from public, anon;
grant execute on function public.decision_vote_revision_selftest(uuid)
  to authenticated, service_role;
