-- Wählerschutz im Bearbeitungs-Selbsttest: richtige Reihenfolge der Prüfungen.
--
-- Befund aus dem Selbsttest (Szenario "Entscheidungs-Lifecycle (active → open →
-- archived)", Schritt "Bearbeiten als Transaktion: Teilnehmerwechsel und
-- Votenschutz"):
--   Nicht erfüllt: voter_removal_blocked
--
-- Ursache: Der Selbsttest entfernte den Wähler mit leerer Teilnehmerliste und
-- `visible_to_all = false`. `edit_decision` prüft zuerst, dass eine nicht
-- öffentliche Entscheidung mindestens eine Person behält, und wirft deshalb
-- 22023 „Bitte wählen Sie mindestens eine Person aus oder machen Sie die
-- Entscheidung öffentlich.“ Die Wählersperre (23503 „Bereits abgestimmt und
-- deshalb nicht entfernbar“) wird erst danach geprüft und kam nie zum Zug.
--
-- Diese Migration liefert denselben Selbsttest erneut aus: Der Entfernversuch
-- läuft auf einer öffentlichen Entscheidung, sodass nur die Wählersperre greifen
-- kann, und der Prüfpunkt verlangt jetzt ausdrücklich SQLSTATE 23503 mit der
-- Meldung zur Wählersperre. Die übrigen Regeln bleiben unverändert.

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
  v_state text;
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

  -- a) Entfernen eines Wählers wird abgewiesen. Die Entscheidung muss dafür
  --    öffentlich sein: sonst greift zuerst die Pflicht „mindestens eine Person
  --    oder öffentlich“ (22023) und die Wählersperre käme nie zum Zug.
  begin
    perform public.edit_decision(v_decision, 'Selbsttest Bearbeitung', 'Ausgangslage', null, true, '{}'::uuid[]);
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v_blocked := v_state = '23503'
      and (position('abgestimmt' in v_message) > 0 or position('entfernbar' in v_message) > 0);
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
