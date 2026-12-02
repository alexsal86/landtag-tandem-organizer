-- Bearbeiten von Entscheidungen als eine Datenbanktransaktion.
--
-- Befund vor dieser Migration:
--  * DecisionEditDialog aktualisierte Titel, Beschreibung, Frist und
--    Sichtbarkeit in einem UPDATE und verwaltete Teilnehmer danach mit
--    separaten DELETE- und INSERT-Aufrufen. Brach ein Schritt ab, blieb die
--    Entscheidung halb geändert zurück; parallele Bearbeitungen überschrieben
--    sich.
--  * Teilnehmer wurden ohne Prüfung der Bürozugehörigkeit und ohne Rücksicht
--    auf bereits abgegebene Stimmen entfernt. Beim Entfernen eines Wählers
--    verschwand dessen Votum stillschweigend aus dem Ergebnis.
--
-- Diese Migration macht die Bearbeitung zu einer Transaktion:
--  1. edit_decision sperrt die Entscheidung (FOR UPDATE), prüft Mandant und
--     Bearbeitungsrecht (Ersteller oder Büroleitung), validiert Titel, Frist,
--     Sichtbarkeit und alle Teilnehmer und schreibt Kopfdaten und
--     Teilnehmer-Diff gemeinsam. Jeder Fehler rollt alles zurück.
--  2. Teilnehmende mit abgegebener Stimme dürfen nicht entfernt werden; die
--     Transaktion bricht mit den Namen ab, statt Voten zu löschen. Neue
--     Teilnehmende müssen aktive Mitglieder des Mandanten sein.
--  3. add_decision_participants und remove_decision_participant sind die
--     einzigen weiteren Teilnehmerpfade (Einzelaktionen aus „Meine Arbeit“)
--     und nutzen dieselben Prüfungen.
--  4. guard_decision_participant_removal sichert die Regel auch gegen direkte
--     DELETEs ab; beim Löschen der Entscheidung selbst greift sie nicht.
--  5. edit_decision_selftest prüft Votenschutz, atomaren Rücklauf und den
--     Erfolgsfall und räumt alle Testdaten wieder auf.

-- 1. Gemeinsame Prüfung: Entscheidung sperren und Bearbeitungsrecht klären.
create or replace function public.decision_editable_for_actor(_decision_id uuid)
returns public.task_decisions
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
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

  if not public.is_tenant_member(v_decision.tenant_id, auth.uid()) then
    raise exception 'Keine Mitgliedschaft im Büro dieser Entscheidung.' using errcode = '42501';
  end if;

  if not (v_decision.created_by = auth.uid()
          or public.is_tenant_config_admin(v_decision.tenant_id)) then
    raise exception 'Nur der Ersteller oder die Büroleitung darf diese Entscheidung bearbeiten.' using errcode = '42501';
  end if;

  if v_decision.status = 'archived' then
    raise exception 'Archivierte Entscheidungen können nicht bearbeitet werden.' using errcode = '22023';
  end if;

  return v_decision;
end;
$$;

alter function public.decision_editable_for_actor(uuid) owner to postgres;
revoke all on function public.decision_editable_for_actor(uuid) from public, anon, authenticated;

-- 2. Voten schützen: Wer abgestimmt hat, bleibt Teil der Entscheidung.
create or replace function public.guard_decision_participant_removal()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  -- Beim Löschen der Entscheidung ist die Mutterzeile bereits entfernt; dann
  -- darf der Kaskadenlöschvorgang die Teilnehmer mitnehmen.
  if exists (select 1 from public.task_decisions d where d.id = old.decision_id)
     and exists (
       select 1 from public.task_decision_responses r
       where r.participant_id = old.id
         and r.parent_response_id is null
     ) then
    raise exception 'Teilnehmende mit abgegebener Stimme können nicht entfernt werden; ihre Stimme bleibt im Ergebnis.' using errcode = '23503';
  end if;

  return old;
end;
$$;

alter function public.guard_decision_participant_removal() owner to postgres;

drop trigger if exists guard_decision_participant_removal on public.task_decision_participants;
create trigger guard_decision_participant_removal
  before delete on public.task_decision_participants
  for each row execute function public.guard_decision_participant_removal();

-- 3. Teilnehmer einzeln hinzufügen (Meine Arbeit, Detailansicht).
create or replace function public.add_decision_participants(
  _decision_id uuid,
  _user_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
  v_requested uuid[];
  v_outsiders uuid[];
  v_added uuid[];
begin
  v_decision := public.decision_editable_for_actor(_decision_id);

  select coalesce(array_agg(distinct u order by u), '{}')
    into v_requested
  from unnest(coalesce(_user_ids, '{}')) as u
  where u is not null;

  select array_agg(u) into v_outsiders
  from unnest(v_requested) as u
  where not public.is_tenant_member(v_decision.tenant_id, u);

  if coalesce(array_length(v_outsiders, 1), 0) > 0 then
    raise exception 'Diese Personen gehören nicht zum Büro der Entscheidung: %', array_to_string(v_outsiders, ', ')
      using errcode = '42501';
  end if;

  with inserted as (
    insert into public.task_decision_participants (decision_id, user_id)
    select _decision_id, u
    from unnest(v_requested) as u
    where not exists (
      select 1 from public.task_decision_participants tp
      where tp.decision_id = _decision_id and tp.user_id = u
    )
    returning user_id
  )
  select coalesce(array_agg(user_id), '{}') into v_added from inserted;

  return jsonb_build_object(
    'decision_id', _decision_id,
    'added', to_jsonb(v_added),
    'added_count', coalesce(array_length(v_added, 1), 0)
  );
end;
$$;

alter function public.add_decision_participants(uuid, uuid[]) owner to postgres;
revoke all on function public.add_decision_participants(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.add_decision_participants(uuid, uuid[]) to authenticated;

-- 4. Teilnehmer einzeln entfernen – nur ohne abgegebene Stimme.
create or replace function public.remove_decision_participant(
  _decision_id uuid,
  _user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
  v_participant public.task_decision_participants;
  v_remaining integer;
begin
  v_decision := public.decision_editable_for_actor(_decision_id);

  select tp.* into v_participant
  from public.task_decision_participants tp
  where tp.decision_id = _decision_id and tp.user_id = _user_id
  for update;

  if v_participant.id is null then
    return jsonb_build_object('decision_id', _decision_id, 'user_id', _user_id, 'changed', false);
  end if;

  delete from public.task_decision_participants tp where tp.id = v_participant.id;

  select count(*) into v_remaining
  from public.task_decision_participants tp
  where tp.decision_id = _decision_id;

  if not v_decision.visible_to_all and v_remaining = 0 then
    raise exception 'Mindestens eine Teilnehmerin oder ein Teilnehmer muss bleiben, solange die Entscheidung nicht öffentlich ist.'
      using errcode = '23514';
  end if;

  update public.task_decisions d
  set updated_at = now()
  where d.id = _decision_id;

  return jsonb_build_object('decision_id', _decision_id, 'user_id', _user_id, 'changed', true);
end;
$$;

alter function public.remove_decision_participant(uuid, uuid) owner to postgres;
revoke all on function public.remove_decision_participant(uuid, uuid) from public, anon, authenticated;
grant execute on function public.remove_decision_participant(uuid, uuid) to authenticated;

-- 5. Vollständige Bearbeitung in einer Transaktion.
create or replace function public.edit_decision(
  _decision_id uuid,
  _title text,
  _description text,
  _response_deadline timestamptz,
  _visible_to_all boolean,
  _participant_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
  v_title text := btrim(coalesce(_title, ''));
  v_description text := nullif(btrim(coalesce(_description, '')), '');
  v_participants uuid[];
  v_outsiders uuid[];
  v_current uuid[];
  v_added uuid[];
  v_removed uuid[];
  v_blocked_names text;
  v_votes integer;
  v_changed boolean := false;
begin
  v_decision := public.decision_editable_for_actor(_decision_id);

  if v_title = '' then
    raise exception 'Bitte geben Sie einen Titel ein.' using errcode = '22023';
  end if;

  if char_length(v_title) > 200 then
    raise exception 'Der Titel darf höchstens 200 Zeichen lang sein.' using errcode = '22023';
  end if;

  -- Eine bereits abgelaufene Frist darf unverändert bleiben, aber nicht neu
  -- gesetzt werden: sonst könnten Teilnehmende nie mehr abstimmen.
  if _response_deadline is not null
     and _response_deadline is distinct from v_decision.response_deadline
     and _response_deadline <= now() then
    raise exception 'Die Antwortfrist muss in der Zukunft liegen.' using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct u order by u), '{}')
    into v_participants
  from unnest(coalesce(_participant_ids, '{}')) as u
  where u is not null;

  if not coalesce(_visible_to_all, false) and coalesce(array_length(v_participants, 1), 0) = 0 then
    raise exception 'Bitte wählen Sie mindestens eine Person aus oder machen Sie die Entscheidung öffentlich.'
      using errcode = '22023';
  end if;

  select array_agg(u) into v_outsiders
  from unnest(v_participants) as u
  where not public.is_tenant_member(v_decision.tenant_id, u);

  if coalesce(array_length(v_outsiders, 1), 0) > 0 then
    raise exception 'Diese Personen gehören nicht zum Büro der Entscheidung: %', array_to_string(v_outsiders, ', ')
      using errcode = '42501';
  end if;

  -- Teilnehmerzeilen in stabiler Reihenfolge sperren, damit parallele
  -- Bearbeitungen und Stimmen nicht über Kreuz warten.
  perform 1
  from public.task_decision_participants tp
  where tp.decision_id = _decision_id
  order by tp.user_id
  for update;

  select coalesce(array_agg(tp.user_id order by tp.user_id), '{}')
    into v_current
  from public.task_decision_participants tp
  where tp.decision_id = _decision_id;

  select coalesce(array_agg(x), '{}') into v_added
  from unnest(v_participants) as x
  where not (x = any(v_current));

  select coalesce(array_agg(x), '{}') into v_removed
  from unnest(v_current) as x
  where not (x = any(v_participants));

  -- Bereits abgegebene Stimmen sind bindend: Wer gewählt hat, bleibt.
  select string_agg(coalesce(p.display_name, tp.user_id::text), ', ')
    into v_blocked_names
  from public.task_decision_participants tp
  left join public.profiles p on p.user_id = tp.user_id
  where tp.decision_id = _decision_id
    and tp.user_id = any(v_removed)
    and exists (
      select 1 from public.task_decision_responses r
      where r.participant_id = tp.id
        and r.parent_response_id is null
    );

  if v_blocked_names is not null then
    raise exception 'Bereits abgestimmt und deshalb nicht entfernbar: %', v_blocked_names
      using errcode = '23503';
  end if;

  update public.task_decisions d
  set title = v_title,
      description = v_description,
      response_deadline = _response_deadline,
      visible_to_all = coalesce(_visible_to_all, false),
      updated_at = now()
  where d.id = _decision_id
    and (d.title, d.description, d.response_deadline, d.visible_to_all)
        is distinct from (v_title, v_description, _response_deadline, coalesce(_visible_to_all, false));

  v_changed := found;

  if coalesce(array_length(v_removed, 1), 0) > 0 then
    delete from public.task_decision_participants tp
    where tp.decision_id = _decision_id
      and tp.user_id = any(v_removed);
  end if;

  if coalesce(array_length(v_added, 1), 0) > 0 then
    -- Die Einladung der neuen Teilnehmenden meldet der bestehende Trigger.
    insert into public.task_decision_participants (decision_id, user_id)
    select _decision_id, x from unnest(v_added) as x;
  end if;

  select count(*) into v_votes
  from public.task_decision_responses r
  join public.task_decision_participants tp on tp.id = r.participant_id
  where tp.decision_id = _decision_id
    and r.parent_response_id is null;

  return jsonb_build_object(
    'decision_id', _decision_id,
    'changed', v_changed,
    'participants_added', to_jsonb(v_added),
    'participants_removed', to_jsonb(v_removed),
    'votes_preserved', v_votes,
    'response_deadline', _response_deadline,
    'visible_to_all', coalesce(_visible_to_all, false)
  );
end;
$$;

alter function public.edit_decision(uuid, text, text, timestamptz, boolean, uuid[]) owner to postgres;
revoke all on function public.edit_decision(uuid, text, text, timestamptz, boolean, uuid[]) from public, anon, authenticated;
grant execute on function public.edit_decision(uuid, text, text, timestamptz, boolean, uuid[]) to authenticated;

-- 6. Selbsttest: Votenschutz, atomarer Rücklauf, Erfolgsfall.
create or replace function public.edit_decision_selftest(p_tenant uuid)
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
  v_title text;
  v_checks jsonb := '{}'::jsonb;
  v_blocked boolean := false;
  v_atomic boolean := false;
  v_still_blocked boolean := false;
  v_result jsonb;
  v_count integer;
  v_message text;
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
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Bearbeitungsregeln nicht prüfbar.');
  end if;

  insert into public.task_decisions (title, description, status, created_by, tenant_id, visible_to_all)
  values ('Selbsttest Bearbeitung', 'Ausgangslage', 'open', v_actor, p_tenant, false)
  returning id into v_decision;

  insert into public.task_decision_participants (decision_id, user_id)
  values (v_decision, v_other)
  returning id into v_participant;

  insert into public.task_decision_responses (decision_id, participant_id, response_type, comment)
  values (v_decision, v_participant, 'yes', 'Selbstteststimme');

  -- a) Entfernen eines Wählers wird abgewiesen.
  begin
    perform public.edit_decision(v_decision, 'Selbsttest Bearbeitung', 'Ausgangslage', null, false, '{}'::uuid[]);
  exception when others then
    get stacked diagnostics v_message = message_text;
    v_blocked := position('abgestimmt' in v_message) > 0 or position('entfernbar' in v_message) > 0;
  end;

  -- b) Fehler bei einem fremden Teilnehmer rollt die Titeländerung zurück.
  begin
    perform public.edit_decision(
      v_decision,
      'Zwischentitel',
      'Ausgangslage',
      now() + interval '3 days',
      false,
      array[v_other, gen_random_uuid()]
    );
  exception when others then
    null;
  end;

  select d.title into v_title from public.task_decisions d where d.id = v_decision;
  select count(*) into v_count from public.task_decision_participants tp where tp.decision_id = v_decision;
  v_atomic := v_title = 'Selbsttest Bearbeitung' and v_count = 1;

  -- c) Zulässige Bearbeitung: Frist, Sichtbarkeit und Titel ändern sich,
  --    die Stimme bleibt erhalten.
  v_result := public.edit_decision(
    v_decision,
    'Selbsttest Bearbeitung neu',
    'Neue Beschreibung',
    now() + interval '2 days',
    true,
    array[v_other]
  );

  v_checks := jsonb_build_object(
    'voter_removal_blocked', v_blocked,
    'atomic_rollback', v_atomic,
    'title_changed', v_result->>'changed' = 'true',
    'vote_preserved', (v_result->>'votes_preserved')::int = 1
  );

  -- d) Einzelnes Entfernen desselben Wählers bleibt gesperrt.
  begin
    perform public.remove_decision_participant(v_decision, v_other);
  exception when others then
    v_still_blocked := true;
  end;
  v_checks := v_checks || jsonb_build_object('single_removal_blocked', v_still_blocked);

  -- e) Schreibfehler nach dem DELETE rollt die Teilnehmerzeile zurück: Die
  --    letzte Teilnehmerin einer nicht öffentlichen Entscheidung bleibt.
  declare
    v_second uuid;
    v_second_participant uuid;
    v_rolled_back boolean := false;
  begin
    insert into public.task_decisions (title, description, status, created_by, tenant_id, visible_to_all)
    values ('Selbsttest Bearbeitung Rücklauf', null, 'open', v_actor, p_tenant, false)
    returning id into v_second;
    insert into public.task_decision_participants (decision_id, user_id)
    values (v_second, v_other) returning id into v_second_participant;
    begin
      perform public.remove_decision_participant(v_second, v_other);
    exception when others then
      null;
    end;
    v_rolled_back := exists (
      select 1 from public.task_decision_participants tp
      where tp.decision_id = v_second and tp.user_id = v_other
    );
    v_checks := v_checks || jsonb_build_object('delete_rolled_back', v_rolled_back);
    delete from public.task_decisions d where d.id = v_second;
  end;

  delete from public.task_decisions d where d.id = v_decision;

  return jsonb_build_object(
    'ok', (v_checks->>'voter_removal_blocked')::boolean
          and (v_checks->>'atomic_rollback')::boolean
          and (v_checks->>'title_changed')::boolean
          and (v_checks->>'vote_preserved')::boolean
          and (v_checks->>'single_removal_blocked')::boolean
          and (v_checks->>'delete_rolled_back')::boolean,
    'checks', v_checks
  );
end;
$$;

alter function public.edit_decision_selftest(uuid) owner to postgres;
revoke all on function public.edit_decision_selftest(uuid) from public, anon;
grant execute on function public.edit_decision_selftest(uuid) to authenticated;
