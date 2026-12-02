-- Zwei Befunde aus dem Entscheidungs-Selbsttest.
--
-- 1) Schritt „Einladungsversand wird serverseitig eingestellt und übernommen“
--    meldet `Nicht erfüllt: creator_release`, obwohl der Versand danach
--    übernommen und verbucht wird.
--
--    Ursache: `v_flag_set := request_decision_email_invites(...) AND EXISTS (...)`
--    ist ein einziges SQL-Statement. Sein Snapshot steht fest, bevor die
--    Funktion ihr UPDATE ausführt; das EXISTS sieht die Zeile deshalb noch mit
--    `invite_via_email = false`. Die Freigabe gelingt, der Prüfpunkt liest aber
--    den alten Stand. Die Wirkung wird jetzt in einem eigenen Statement geprüft,
--    das einen frischen Snapshot erhält (nachgestellt mit den echten Funktionen
--    auf PostgreSQL: vorher `creator_release: false`, danach `true` bei sonst
--    unveränderten Teilprüfungen).
--
-- 2) Schritt „Aufräumen der Testdaten“ meldet
--      notifications/<id>: notifications: Datensatz nach DELETE noch vorhanden.
--
--    Ursache: `delete_decision_selftest_record` löscht die als [SELFTEST]
--    gekennzeichnete Entscheidung, lässt aber die Meldungen stehen, die per
--    Trigger zu ihr entstanden sind. Sie tragen kein `data.selftest` und gehören
--    ggf. einer anderen Person, sind also über `delete_selftest_notification`
--    bewusst nicht löschbar. Sie hängen jetzt an genau der Entscheidung, die
--    dieser Pfad ohnehin löscht (`data.decision_id` im selben Büro) und
--    verschwinden mit ihr; die Zahl wird im Ergebnis gemeldet. Normale Meldungen
--    bleiben unberührt, und für Clients gibt es weiterhin kein Tabellenrecht auf
--    `notifications`.

create or replace function public.decision_invitation_dispatch_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_decision uuid;
  v_participant uuid;
  v_enqueued boolean := false;
  v_claimed_before boolean := false;
  v_flag_set boolean := false;
  v_claimed boolean := false;
  v_finished boolean := false;
  v_foreign_rejected boolean := false;
  v_status text;
begin
  if v_actor is null or not public.is_tenant_member(p_tenant, v_actor) then
    raise exception 'Keine Büromitgliedschaft' using errcode = '42501';
  end if;

  begin
    insert into public.task_decisions (title, description, status, created_by, tenant_id, invite_via_email)
    values ('[SELFTEST] Einladungsversand', '[SELFTEST]', 'open', v_actor, p_tenant, false)
    returning id into v_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_decision, v_actor)
    returning id into v_participant;

    select exists (
      select 1 from public.decision_invitation_dispatches d
      where d.participant_id = v_participant and d.tenant_id = p_tenant and d.status = 'pending'
    ) into v_enqueued;

    -- Ohne Freigabe durch den Ersteller darf der Worker die Zeile nicht übernehmen.
    select exists (
      select 1 from public.claim_decision_invitation_dispatches(50) c
      where c.participant_id = v_participant
    ) into v_claimed_before;

    -- Nur der Ersteller darf die Absicht setzen; eine fremde ID bleibt wirkungslos.
    v_foreign_rejected := not public.request_decision_email_invites(gen_random_uuid());

    -- Zwei Statements: Das EXISTS muss den Stand nach dem UPDATE der Funktion
    -- sehen. In einem gemeinsamen Ausdruck gilt der Snapshot von davor, und die
    -- erfolgreiche Freigabe würde als ausgeblieben gemeldet.
    v_flag_set := public.request_decision_email_invites(v_decision);
    v_flag_set := v_flag_set and exists (
      select 1 from public.task_decisions td where td.id = v_decision and td.invite_via_email
    );

    select exists (
      select 1 from public.claim_decision_invitation_dispatches(50) c
      where c.participant_id = v_participant and c.tenant_id = p_tenant
    ) into v_claimed;

    select d.status into v_status
    from public.decision_invitation_dispatches d
    where d.participant_id = v_participant;

    perform public.finish_decision_invitation_dispatch(
      (select d.id from public.decision_invitation_dispatches d where d.participant_id = v_participant),
      true,
      null
    );

    select exists (
      select 1 from public.decision_invitation_dispatches d
      where d.participant_id = v_participant and d.status = 'sent' and d.attempts = 1
    ) into v_finished;

    raise exception 'rollback selftest' using errcode = 'ZX026';
  exception
    when sqlstate 'ZX026' then null;
    when others then
      return jsonb_build_object('ok', false, 'message', sqlerrm);
  end;

  return jsonb_build_object(
    'ok', v_enqueued and not v_claimed_before and v_foreign_rejected and v_flag_set
      and v_claimed and v_status = 'processing' and v_finished,
    'checks', jsonb_build_object(
      'enqueued', v_enqueued,
      'blocked_before_creator_release', not v_claimed_before,
      'foreign_decision_rejected', v_foreign_rejected,
      'creator_release', v_flag_set,
      'claimed', v_claimed,
      'processing', v_status,
      'finished', v_finished
    )
  );
end;
$$;

revoke all on function public.decision_invitation_dispatch_selftest(uuid) from public, anon;
grant execute on function public.decision_invitation_dispatch_selftest(uuid) to authenticated;

create or replace function public.delete_decision_selftest_record(_decision_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
  v_notifications integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id
  for update;

  if v_decision.id is null then
    return jsonb_build_object('decision_id', _decision_id, 'deleted', false);
  end if;

  if not (
    coalesce(v_decision.title, '') like '[SELFTEST]%'
    or coalesce(v_decision.description, '') like '%__SELFTEST__%'
  ) then
    raise exception 'Dieser Löschpfad ist nur für Selbsttest-Daten zulässig.'
      using errcode = '42501';
  end if;

  if not (v_decision.created_by = auth.uid()
          or public.is_tenant_config_admin(v_decision.tenant_id)) then
    raise exception 'Nur der Ersteller oder die Büroleitung darf diese Entscheidung löschen.'
      using errcode = '42501';
  end if;

  -- Meldungen der Entscheidung hängen an keiner Fremdschlüsselbeziehung; sie
  -- werden hier auf genau diese Entscheidung im selben Büro begrenzt mit
  -- entfernt. `delete_selftest_notification` bleibt der einzige Weg, den ein
  -- Client für eine eigene Meldung aufrufen kann.
  delete from public.notifications n
  where n.tenant_id = v_decision.tenant_id
    and n.data ->> 'decision_id' = _decision_id::text;
  get diagnostics v_notifications = row_count;

  delete from public.task_decisions d where d.id = _decision_id;

  return jsonb_build_object(
    'decision_id', _decision_id,
    'deleted', true,
    'notifications_deleted', v_notifications
  );
end;
$$;

alter function public.delete_decision_selftest_record(uuid) owner to postgres;
revoke all on function public.delete_decision_selftest_record(uuid) from public, anon;
grant execute on function public.delete_decision_selftest_record(uuid) to authenticated;

comment on function public.delete_decision_selftest_record(uuid)
  is 'Bereinigt ausschließlich als [SELFTEST] gekennzeichnete Entscheidungen samt ihrer zugehörigen Meldungen für den generischen Selbsttest-Cleanup; kein allgemeiner Löschweg.';
