-- Ein Benachrichtigungspfad für Entscheidungen.
--
-- Befund vor dieser Migration:
--  * Eine Einladung erzeugte zwei E-Mails: die Einladungs-Outbox
--    (decision_invitation_dispatches → dispatch-decision-invitations →
--    send-decision-email) schickte die Einladung, und der Trigger
--    enqueue_decision_notification_email stellte dieselbe
--    task_decision_request-Meldung zusätzlich in die Meldungs-Outbox
--    (decision_notification_email_dispatches). Wer E-Mail-Meldungen aktiviert
--    hatte, bekam beide Male Post.
--  * send-decision-email ließ sich zusätzlich von angemeldeten Erstellerinnen
--    und Erstellern direkt aufrufen, obwohl die Oberfläche den Versand längst
--    nicht mehr selbst anstößt.
--  * Die Oberfläche kannte neben den heutigen task_decision_*-Typen noch die
--    alten Typnamen decision_request, decision_response, decision_completed,
--    task_decision_complete, decision_requested und decision_finalized.
--
-- Diese Migration lässt je Ereignis genau einen E-Mail-Pfad übrig:
--  1. task_decision_request wird nicht mehr in die Meldungs-Outbox gestellt;
--     die Einladungs-Outbox ist dafür die einzige Quelle (sie kennt den
--     Teilnehmer-Token und den Antwortlink ohne Anmeldung).
--  2. Alle übrigen Entscheidungs-Meldungen laufen unverändert über
--     create_notification → notifications → Outbox → Worker.
--  3. send-decision-email ist nur noch intern (Service-Role) aufrufbar; der
--     Pfad „Ersteller sendet direkt aus der Oberfläche" entfällt.
--  4. Der Client behandelt nur noch die tatsächlich erzeugten
--     task_decision_*-Typen.
--  5. decision_notification_single_path_selftest prüft, dass eine Einladung
--     genau eine Einladungs-E-Mail und keine zusätzliche Meldungs-E-Mail
--     erzeugt und dass andere Meldungstypen weiterhin per E-Mail zugestellt
--     werden.

create or replace function public.enqueue_decision_notification_email()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_type text;
  v_email_enabled boolean;
  v_is_enabled boolean;
  v_mode text;
  v_decision uuid;
  v_creator_result boolean := false;
  v_defer timestamptz;
begin
  select nt.name into v_type
  from public.notification_types nt
  where nt.id = new.notification_type_id;

  if v_type is null or v_type not like 'task_decision_%' then
    return new;
  end if;

  -- Einladungen haben ihren eigenen, tokenbasierten E-Mail-Pfad. Eine zweite
  -- Meldungs-E-Mail zum selben Ereignis wäre nur eine Dublette.
  if v_type = 'task_decision_request' then
    return new;
  end if;

  select s.email_enabled, s.is_enabled
    into v_email_enabled, v_is_enabled
  from public.user_notification_settings s
  where s.user_id = new.user_id
    and s.notification_type_id = new.notification_type_id
  limit 1;

  if coalesce(v_email_enabled, false) = false or coalesce(v_is_enabled, false) = false then
    return new;
  end if;

  -- Gebündelte Typen folgen der Zustellfrequenz; Sofort-Typen (Frist, Rückzug,
  -- Erwähnung, Digest, Tagesüberblick) gehen unabhängig davon per E-Mail.
  if v_type not in (
       'task_decision_deadline_changed',
       'task_decision_withdrawn',
       'task_decision_trigger_alert',
       'task_decision_mention',
       'task_decision_deadline_reminder',
       'task_decision_daily_digest',
       'task_decision_digest'
     ) then
    if v_type = 'task_decision_completed' then
      select exists (
        select 1 from public.task_decisions d
        where d.id::text = new.data->>'decision_id'
          and d.created_by = new.user_id
      ) into v_creator_result;
    end if;

    select p.delivery_mode into v_mode
    from public.decision_notification_preferences p
    where p.user_id = new.user_id and p.tenant_id = new.tenant_id;

    if coalesce(v_mode, 'immediate') in ('off', 'digest') and not v_creator_result then
      return new;
    end if;
  end if;

  begin
    v_decision := nullif(new.data->>'decision_id', '')::uuid;
  exception when others then
    v_decision := null;
  end;

  v_defer := public.decision_quiet_hours_end_at(new.user_id, new.tenant_id, v_type, now());

  insert into public.decision_notification_email_dispatches
    (notification_id, decision_id, tenant_id, user_id, defer_until)
  values (new.id, v_decision, new.tenant_id, new.user_id, v_defer)
  on conflict (notification_id) do nothing;

  return new;
exception when others then
  raise warning 'E-Mail-Versand für Meldung % konnte nicht eingestellt werden: %', new.id, sqlerrm;
  return new;
end;
$$;

alter function public.enqueue_decision_notification_email() owner to postgres;

create or replace function public.decision_notification_single_path_selftest(p_tenant uuid)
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
  v_type_request uuid;
  v_type_deadline uuid;
  v_request_notification uuid;
  v_invitation_count integer := 0;
  v_request_email_count integer := 0;
  v_deadline_notification uuid;
  v_deadline_email_count integer := 0;
  v_checks jsonb;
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
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Meldungspfade nicht prüfbar.');
  end if;

  select id into v_type_request from public.notification_types where name = 'task_decision_request' limit 1;
  select id into v_type_deadline from public.notification_types where name = 'task_decision_deadline_changed' limit 1;

  if v_type_request is null or v_type_deadline is null then
    return jsonb_build_object('ok', true, 'skipped', 'Die Meldungstypen der Entscheidungen fehlen in diesem Büro.');
  end if;

  -- E-Mail-Meldungen für die Testperson einschalten, sofortige Zustellung.
  insert into public.user_notification_settings (user_id, notification_type_id, email_enabled, is_enabled)
  values (v_other, v_type_deadline, true, true)
  on conflict (user_id, notification_type_id) do update
    set email_enabled = true, is_enabled = true;

  insert into public.task_decisions (title, description, status, created_by, tenant_id, visible_to_all, response_deadline)
  values ('Selbsttest Meldungspfad', 'Ausgangslage', 'open', v_actor, p_tenant, false, now() + interval '2 days')
  returning id into v_decision;

  insert into public.task_decision_participants (decision_id, user_id)
  values (v_decision, v_other)
  returning id into v_participant;

  select n.id into v_request_notification
  from public.notifications n
  where n.user_id = v_other
    and n.tenant_id = p_tenant
    and n.notification_type_id = v_type_request
    and n.data->>'decision_id' = v_decision::text
  order by n.created_at desc
  limit 1;

  select count(*) into v_invitation_count
  from public.decision_invitation_dispatches d
  where d.participant_id = v_participant;

  select count(*) into v_request_email_count
  from public.decision_notification_email_dispatches e
  where e.user_id = v_other
    and e.tenant_id = p_tenant
    and e.decision_id = v_decision;

  -- Frist ändern: dieser Typ muss weiterhin über die Meldungs-Outbox gehen.
  perform public.edit_decision(
    v_decision,
    'Selbsttest Meldungspfad',
    'Ausgangslage',
    now() + interval '3 days',
    false,
    array[v_other]
  );

  select n.id into v_deadline_notification
  from public.notifications n
  where n.user_id = v_other
    and n.tenant_id = p_tenant
    and n.notification_type_id = v_type_deadline
    and n.data->>'decision_id' = v_decision::text
  order by n.created_at desc
  limit 1;

  select count(*) into v_deadline_email_count
  from public.decision_notification_email_dispatches e
  where e.notification_id = v_deadline_notification;

  v_checks := jsonb_build_object(
    'request_notification_created', v_request_notification is not null,
    'invitation_email_created', v_invitation_count = 1,
    'no_duplicate_request_email', v_request_email_count = 0,
    'deadline_notification_created', v_deadline_notification is not null,
    'deadline_email_created', v_deadline_email_count = 1
  );

  -- Aufräumen: nur die eigene Testentscheidung und ihre Meldungen.
  delete from public.decision_notification_email_dispatches e
  where e.user_id = v_other and e.decision_id = v_decision;
  delete from public.notifications n
  where n.tenant_id = p_tenant and n.data->>'decision_id' = v_decision::text;
  delete from public.user_notification_settings s
  where s.user_id = v_other and s.notification_type_id = v_type_deadline;
  delete from public.task_decisions d where d.id = v_decision;

  return jsonb_build_object(
    'ok', (v_checks->>'request_notification_created')::boolean
          and (v_checks->>'invitation_email_created')::boolean
          and (v_checks->>'no_duplicate_request_email')::boolean
          and (v_checks->>'deadline_notification_created')::boolean
          and (v_checks->>'deadline_email_created')::boolean,
    'checks', v_checks
  );
end;
$$;

alter function public.decision_notification_single_path_selftest(uuid) owner to postgres;
revoke all on function public.decision_notification_single_path_selftest(uuid) from public, anon;
grant execute on function public.decision_notification_single_path_selftest(uuid) to authenticated;

-- 6. Veraltete Meldungstypen entfernen, sofern keine Meldung sie mehr nutzt.
delete from public.notification_types nt
where nt.name in ('decision_requested', 'decision_finalized')
  and not exists (
    select 1 from public.notifications n where n.notification_type_id = nt.id
  );
