-- Outbox: Meldungen einer endgültig gelöschten Entscheidung blockieren den
-- gesamten E-Mail-Versand nicht mehr.
--
-- Befund aus dem Selbsttest (Szenario "Entscheidungs-Lifecycle (active → open →
-- archived)", Schritt "Outbox: Nachttrag, Doppelversand, Worker-Abbruch und
-- Backoff"):
--   23503 · insert or update on table "decision_notification_email_dispatches"
--   violates foreign key constraint
--   "decision_notification_email_dispatches_decision_id_fkey" ·
--   Key (decision_id)=(…) is not present in table "task_decisions".
--
-- Zwei Ursachen:
--  * `decision_archive_retention_selftest` archiviert seine Prüfentscheidung,
--    wodurch `check_and_archive_decision` eine Meldung anlegt, und löscht die
--    Entscheidung anschließend. Die Meldung blieb zurück und zeigte auf eine
--    nicht mehr vorhandene Entscheidung.
--  * `reconcile_decision_notification_email_dispatches` übernahm
--    `data.decision_id` ungeprüft in die Outbox. Der Fremdschlüssel auf
--    `task_decisions` brach damit den kompletten Abgleich ab — ein einzelner
--    solcher Rest (auch aus einer regulären Löschung oder Aufbewahrungslöschung)
--    hätte den 5-Minuten-Versand dauerhaft gestoppt.
--
-- Diese Migration liefert beide Funktionen und den Selbsttest unter neuer
-- Version erneut aus:
--  1. `enqueue_decision_notification_email` stellt keine Zeile mehr für eine
--     Meldung ein, deren Entscheidung bereits gelöscht ist.
--  2. `reconcile_decision_notification_email_dispatches` überspringt solche
--     Meldungen (vor dem Limit, damit sie keine gültigen Ereignisse verdrängen)
--     und trägt weiterhin fehlende Zeilen für existierende Entscheidungen nach.
--  3. `decision_archive_retention_selftest` entfernt die Meldungen seiner
--     Prüfentscheidungen mit.
--  4. `decision_outbox_hardening_selftest` prüft zusätzlich, dass eine Meldung
--     zu einer gelöschten Entscheidung weder eine Zeile erhält noch den
--     Abgleich abbricht.

-- 1. Trigger: keine Zeile für eine gelöschte Entscheidung.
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

  -- Eine endgültig gelöschte Entscheidung darf keine versendbare Meldung mehr
  -- erzeugen; ihre Entscheidungskennung würde den Fremdschlüssel der Outbox
  -- verletzen und den gesamten Versand abbrechen.
  if coalesce(new.data ? 'decision_id', false)
     and (
       v_decision is null
       or not exists (select 1 from public.task_decisions d where d.id = v_decision)
     ) then
    return new;
  end if;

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

-- 2. Abgleich: Meldungen gelöschter Entscheidungen überspringen.
create or replace function public.reconcile_decision_notification_email_dispatches(
  _max_age interval default '7 days',
  _limit integer default 200
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_orphans integer := 0;
  v_enqueued integer := 0;
begin
  if _max_age is null or _max_age < interval '1 day' then
    raise exception 'Frist zu kurz: %', _max_age using errcode = '22023';
  end if;

  -- Zeilen ohne Meldung werden nie mehr versendbar; sofort abschließen, statt
  -- sie bis zum Versuchslimit erneut zu beanspruchen.
  update public.decision_notification_email_dispatches d
  set status = 'skipped',
      processed_at = now(),
      claimed_at = null,
      claim_token = null,
      last_error = left(
        coalesce(nullif(d.last_error, '') || ' · ', '')
          || 'Meldung existiert nicht mehr',
        500
      )
  where d.status in ('pending', 'processing')
    and not exists (
      select 1 from public.notifications n where n.id = d.notification_id
    );

  get diagnostics v_orphans = row_count;

  -- Verlorene Ereignisse nachtragen: Entscheidungs-Meldungen ohne Outbox-Zeile.
  -- Einladungen bleiben der tokenbasierten Einladungs-Outbox vorbehalten.
  -- Meldungen ohne decision_id bleiben zulässig; verweist die Meldung dagegen
  -- auf eine nicht mehr vorhandene Entscheidung, wird sie übersprungen, statt
  -- den Fremdschlüssel und damit den gesamten Lauf abzubrechen. Der Filter
  -- greift vor dem Limit, damit solche Reste keine gültigen Ereignisse
  -- verdrängen.
  with missing as (
    select n.id,
           n.tenant_id,
           n.user_id,
           decision.id as decision_id
    from public.notifications n
    join public.notification_types nt on nt.id = n.notification_type_id
    left join public.decision_notification_email_dispatches d on d.notification_id = n.id
    left join lateral (
      select td.id
      from public.task_decisions td
      where td.id = case
        when (n.data->>'decision_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then (n.data->>'decision_id')::uuid
        else null
      end
    ) decision on true
    where nt.name like 'task_decision_%'
      and nt.name <> 'task_decision_request'
      and d.id is null
      and n.tenant_id is not null
      and n.created_at > now() - _max_age
      and public.is_tenant_member(n.tenant_id, n.user_id)
      and (
        not coalesce(n.data ? 'decision_id', false)
        or decision.id is not null
      )
    order by n.created_at
    limit greatest(_limit, 1)
  )
  insert into public.decision_notification_email_dispatches
    (notification_id, decision_id, tenant_id, user_id, defer_until)
  select m.id, m.decision_id, m.tenant_id, m.user_id, null
  from missing m
  on conflict (notification_id) do nothing;

  get diagnostics v_enqueued = row_count;

  return jsonb_build_object('orphans_closed', v_orphans, 'enqueued', v_enqueued);
end;
$$;

alter function public.reconcile_decision_notification_email_dispatches(interval, integer) owner to postgres;
revoke all on function public.reconcile_decision_notification_email_dispatches(interval, integer) from public, anon, authenticated;
grant execute on function public.reconcile_decision_notification_email_dispatches(interval, integer) to service_role;

comment on function public.reconcile_decision_notification_email_dispatches(interval, integer)
  is 'Gleicht Entscheidungs-Meldungen und E-Mail-Outbox ab: trägt fehlende Zeilen für existierende Entscheidungen nach, überspringt Meldungen gelöschter Entscheidungen und schließt Zeilen ohne Meldung. Läuft vor jedem 5-Minuten-Versand.';

-- 3. Selbsttest der Outbox.
create or replace function public.decision_outbox_hardening_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_other uuid;
  v_type uuid;
  v_decision uuid;
  v_notification uuid;
  v_orphan_notification uuid;
  v_orphan_skipped boolean := false;
  v_dispatch uuid;
  v_token uuid;
  v_unique_guard boolean := false;
  v_wrong_token_rejected boolean := false;
  v_retry_ok boolean := false;
  v_retry_deferred boolean := false;
  v_exhausted boolean := false;
  v_exhausted_status text;
  v_reconciled jsonb;
  v_checks jsonb;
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
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Outbox-Regeln nicht prüfbar.');
  end if;

  select id into v_type from public.notification_types where name = 'task_decision_deadline_changed' limit 1;
  if v_type is null then
    return jsonb_build_object('ok', true, 'skipped', 'Der Meldungstyp für Friständerungen fehlt in diesem Büro.');
  end if;

  -- Der Nachtrag legt die Outbox-Zeile mit der Entscheidung aus den Meldedaten an;
  -- eine erfundene ID verletzt den Fremdschlüssel auf task_decisions. Deshalb eine
  -- echte, für den Ausführenden zugängliche Entscheidung des Büros verwenden.
  select d.id into v_decision
  from public.task_decisions d
  where d.tenant_id = p_tenant
    and public.can_access_decision(d.id, v_actor)
  order by d.created_at desc, d.id
  limit 1;

  if v_decision is null then
    return jsonb_build_object('ok', true, 'skipped', 'Keine zugängliche Entscheidung im Büro – Nachtrag nicht prüfbar.');
  end if;

  -- Meldung ohne Outbox-Zeile: simuliert ein verlorenes Einstellen.
  insert into public.notifications (user_id, tenant_id, notification_type_id, title, message, priority, data)
  values (v_other, p_tenant, v_type, 'Selbsttest Outbox', 'Nachricht', 'medium',
          jsonb_build_object('decision_id', v_decision))
  returning id into v_notification;

  delete from public.decision_notification_email_dispatches d where d.notification_id = v_notification;

  -- Meldung zu einer gelöschten Entscheidung: erhält keine Zeile und darf den
  -- Abgleich nicht mit 23503 abbrechen.
  insert into public.notifications (user_id, tenant_id, notification_type_id, title, message, priority, data)
  values (v_other, p_tenant, v_type, 'Selbsttest Outbox gelöscht', 'Nachricht', 'medium',
          jsonb_build_object('decision_id', gen_random_uuid()))
  returning id into v_orphan_notification;

  v_orphan_skipped := not exists (
    select 1 from public.decision_notification_email_dispatches d
    where d.notification_id = v_orphan_notification
  );

  -- Genügend Spielraum, damit der Nachtrag nicht am Rückstand des Büros hängt.
  v_reconciled := public.reconcile_decision_notification_email_dispatches(interval '1 day', 1000);

  v_orphan_skipped := v_orphan_skipped and not exists (
    select 1 from public.decision_notification_email_dispatches d
    where d.notification_id = v_orphan_notification
  );

  select d.id into v_dispatch
  from public.decision_notification_email_dispatches d
  where d.notification_id = v_notification;

  -- Doppelte Zustellung ist auf Datenbankebene ausgeschlossen: je Meldung
  -- existiert höchstens eine Outbox-Zeile.
  select exists (
    select 1
    from pg_constraint c
    where c.conrelid = 'public.decision_notification_email_dispatches'::regclass
      and c.contype = 'u'
      and pg_get_constraintdef(c.oid) ilike '%(notification_id)%'
  ) into v_unique_guard;

  -- Laufende Zeile mit Kennung, wie sie der Claim setzt.
  update public.decision_notification_email_dispatches d
  set status = 'processing',
      attempts = 1,
      claimed_at = now(),
      claim_token = gen_random_uuid()
  where d.id = v_dispatch
  returning d.claim_token into v_token;

  -- Falsche Kennung darf nichts verbuchen.
  v_wrong_token_rejected := not public.finish_decision_notification_email_dispatch(
    v_dispatch, gen_random_uuid(), 'sent', null
  );

  -- Erster Fehlversuch: Backoff statt Sofortwiederholung.
  v_retry_ok := public.finish_decision_notification_email_dispatch(
    v_dispatch, v_token, 'retry', 'Selbsttest-Fehler'
  );

  select d.defer_until > now() and d.status = 'pending' and d.attempts = 1
    into v_retry_deferred
  from public.decision_notification_email_dispatches d
  where d.id = v_dispatch;

  -- Dritter Fehlversuch: endgültig failed, kein weiterer Versand.
  update public.decision_notification_email_dispatches d
  set status = 'processing',
      attempts = 3,
      claimed_at = now(),
      claim_token = gen_random_uuid()
  where d.id = v_dispatch
  returning d.claim_token into v_token;

  v_exhausted := public.finish_decision_notification_email_dispatch(
    v_dispatch, v_token, 'retry', 'Selbsttest-Erschöpfung'
  );

  select d.status into v_exhausted_status
  from public.decision_notification_email_dispatches d
  where d.id = v_dispatch;

  v_checks := jsonb_build_object(
    'missing_row_reconciled', (v_reconciled->>'enqueued')::int >= 1 and v_dispatch is not null,
    'single_row_per_notification', v_unique_guard,
    'deleted_decision_skipped', v_orphan_skipped,
    'wrong_token_rejected', v_wrong_token_rejected,
    'retry_deferred', v_retry_ok and v_retry_deferred,
    'retry_exhausted_as_failed', v_exhausted and v_exhausted_status = 'failed'
  );

  delete from public.decision_notification_email_dispatches d
  where d.notification_id in (v_notification, v_orphan_notification);
  delete from public.notification_deliveries nd
  where nd.notification_id in (v_notification, v_orphan_notification);
  delete from public.notifications n
  where n.id in (v_notification, v_orphan_notification);

  return jsonb_build_object(
    'ok', (v_checks->>'missing_row_reconciled')::boolean
          and (v_checks->>'single_row_per_notification')::boolean
          and (v_checks->>'deleted_decision_skipped')::boolean
          and (v_checks->>'wrong_token_rejected')::boolean
          and (v_checks->>'retry_deferred')::boolean
          and (v_checks->>'retry_exhausted_as_failed')::boolean,
    'checks', v_checks
  );
end;
$$;

alter function public.decision_outbox_hardening_selftest(uuid) owner to postgres;
revoke all on function public.decision_outbox_hardening_selftest(uuid) from public, anon;
grant execute on function public.decision_outbox_hardening_selftest(uuid) to authenticated;

comment on function public.decision_outbox_hardening_selftest(uuid)
  is 'Prüft Nachtrag, Ein-Zeilen-Garantie, Überspringen gelöschter Entscheidungen, Versuchskennung, Backoff und Versuchslimit der Entscheidungs-Outbox.';

-- 4. Aufbewahrungs-Selbsttest räumt die Meldungen seiner Prüfentscheidungen auf.
create or replace function public.decision_archive_retention_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
  v_empty uuid;
  v_with_comment uuid;
  v_with_follow_up uuid;
  v_auto_archive uuid;
  v_participant uuid;
  v_retention uuid;
  v_draft uuid;
  v_draft_participant uuid;
  v_archived_audit boolean := false;
  v_deleted_audit boolean := false;
  v_retention_audit boolean := false;
  v_comment_blocked boolean := false;
  v_vote_blocked boolean := false;
  v_follow_up_blocked boolean := false;
  v_auto_archive_off boolean := false;
  v_auto_archive_on boolean := false;
  v_purge jsonb;
  v_empty_deleted boolean := false;
  v_retention_deleted boolean := false;
  v_draft_deleted boolean := false;
  v_draft_audit boolean := false;
  v_had_settings boolean := false;
  v_old_auto_archive boolean := true;
  v_old_delete_days integer;
begin
  if v_user is null or not public.is_tenant_member(p_tenant, v_user) then
    raise exception 'Selbsttest braucht eine aktive Mitgliedschaft im Mandanten.' using errcode = '42501';
  end if;

  select true, s.auto_archive_on_completion, s.auto_delete_after_days
    into v_had_settings, v_old_auto_archive, v_old_delete_days
  from public.decision_archive_settings s
  where s.user_id = v_user and s.tenant_id = p_tenant;

  insert into public.decision_archive_settings (
    user_id, tenant_id, auto_archive_on_completion, auto_delete_after_days
  )
  values (v_user, p_tenant, false, 1)
  on conflict (user_id, tenant_id) do update
    set auto_archive_on_completion = false,
        auto_delete_after_days = 1,
        updated_at = now();

  insert into public.task_decisions (tenant_id, created_by, title, description, status, archived_at, archived_by)
  values (p_tenant, v_user, '[SELFTEST] Löschbar', '__SELFTEST__', 'archived', now() - interval '2 days', v_user)
  returning id into v_empty;

  insert into public.task_decisions (tenant_id, created_by, title, description, status, archived_at, archived_by)
  values (p_tenant, v_user, '[SELFTEST] Kommentiert', '__SELFTEST__', 'archived', now() - interval '2 days', v_user)
  returning id into v_with_comment;

  insert into public.task_decision_comments (decision_id, user_id, content)
  values (v_with_comment, v_user, '[SELFTEST] Kommentar');

  insert into public.task_decisions (tenant_id, created_by, title, description, status, archived_at, archived_by)
  values (p_tenant, v_user, '[SELFTEST] Folgeaktion', '__SELFTEST__', 'archived', now() - interval '2 days', v_user)
  returning id into v_with_follow_up;

  insert into public.decision_follow_up_jobs (decision_id, kind, status)
  values (v_with_follow_up, 'letter_approval', 'pending');

  insert into public.task_decisions (tenant_id, created_by, title, description, status)
  values (p_tenant, v_user, '[SELFTEST] Automatisch', '__SELFTEST__', 'active')
  returning id into v_auto_archive;

  insert into public.task_decision_participants (decision_id, user_id)
  values (v_auto_archive, v_user)
  returning id into v_participant;

  insert into public.task_decision_responses (decision_id, participant_id, response_type)
  values (v_auto_archive, v_participant, 'yes');

  perform public.check_and_archive_decision(v_auto_archive);
  select status = 'active' into v_auto_archive_off
  from public.task_decisions where id = v_auto_archive;

  update public.decision_archive_settings
  set auto_archive_on_completion = true
  where user_id = v_user and tenant_id = p_tenant;

  perform public.check_and_archive_decision(v_auto_archive);
  select status = 'archived' into v_auto_archive_on
  from public.task_decisions where id = v_auto_archive;

  select exists (
    select 1 from public.audit_log_entries a
    where a.tenant_id = p_tenant
      and a.action = 'decision.archived'
      and a.payload->>'decision_id' = v_auto_archive::text
  ) into v_archived_audit;

  perform public.delete_decision(v_empty, p_tenant);

  select not exists (
    select 1 from public.task_decisions d where d.id = v_empty
  ) into v_empty_deleted;
  select exists (
    select 1 from public.audit_log_entries a
    where a.tenant_id = p_tenant
      and a.action = 'decision.deleted'
      and a.payload->>'decision_id' = v_empty::text
  ) into v_deleted_audit;

  begin
    perform public.delete_decision(v_with_comment, p_tenant);
  exception when invalid_parameter_value then
    v_comment_blocked := true;
  end;

  begin
    perform public.delete_decision(v_with_follow_up, p_tenant);
  exception when invalid_parameter_value then
    v_follow_up_blocked := true;
  end;

  begin
    perform public.delete_decision(v_auto_archive, p_tenant);
  exception when invalid_parameter_value then
    -- v_auto_archive ist inzwischen archiviert, hat aber ein Votum.
    v_vote_blocked := true;
  end;

  insert into public.task_decisions (tenant_id, created_by, title, description, status)
  values (p_tenant, v_user, '[SELFTEST] Entwurf', '__SELFTEST__', 'active')
  returning id into v_draft;

  insert into public.task_decision_participants (decision_id, user_id)
  values (v_draft, v_user)
  returning id into v_draft_participant;

  perform public.discard_decision_draft(v_draft, p_tenant);

  select not exists (
    select 1 from public.task_decisions d where d.id = v_draft
  ) into v_draft_deleted;
  select exists (
    select 1 from public.audit_log_entries a
    where a.tenant_id = p_tenant
      and a.action = 'decision.deleted'
      and a.payload->>'decision_id' = v_draft::text
      and a.payload->>'reason' = 'draft_rollback'
  ) into v_draft_audit;

  insert into public.task_decisions (tenant_id, created_by, title, description, status, archived_at, archived_by)
  values (p_tenant, v_user, '[SELFTEST] Aufbewahrung', '__SELFTEST__', 'archived', now() - interval '2 days', v_user)
  returning id into v_retention;

  -- Nur die Testzeile, damit die Prüfung keine echten archivierten Vorgänge
  -- des Büros aufräumt.
  v_purge := public.purge_expired_decision_archive_internal(p_tenant, v_user, 50, v_retention);

  select not exists (
    select 1 from public.task_decisions d where d.id = v_retention
  ) into v_retention_deleted;
  select exists (
    select 1 from public.audit_log_entries a
    where a.tenant_id = p_tenant
      and a.action = 'decision.retention_purged'
      and a.payload->>'decision_id' = v_retention::text
  ) into v_retention_audit;

  -- Nur die Testspuren dieses Laufs entfernen; fachliche Daten bleiben unberührt.
  delete from public.audit_log_entries a
  where a.tenant_id = p_tenant
    and a.payload->>'decision_id' in (
      v_empty::text, v_with_comment::text, v_with_follow_up::text, v_auto_archive::text, v_draft::text, v_retention::text
    );
  delete from public.task_decision_comments c where c.decision_id = v_with_comment;
  delete from public.decision_follow_up_jobs j where j.decision_id = v_with_follow_up;
  delete from public.task_decision_responses r where r.decision_id = v_auto_archive;
  delete from public.task_decision_participants p where p.decision_id = v_auto_archive;
  -- Auch die Meldungen dieser Prüfentscheidungen entfernen: die automatische
  -- Archivierung legt eine Meldung an, die sonst auf eine gelöschte
  -- Entscheidung zeigen und den E-Mail-Abgleich mit 23503 abbrechen würde.
  delete from public.decision_notification_email_dispatches e
  where e.notification_id in (
    select n.id from public.notifications n
    where n.tenant_id = p_tenant
      and n.data->>'decision_id' in (
        v_empty::text, v_with_comment::text, v_with_follow_up::text,
        v_auto_archive::text, v_draft::text, v_retention::text
      )
  );
  delete from public.notification_deliveries nd
  where nd.notification_id in (
    select n.id from public.notifications n
    where n.tenant_id = p_tenant
      and n.data->>'decision_id' in (
        v_empty::text, v_with_comment::text, v_with_follow_up::text,
        v_auto_archive::text, v_draft::text, v_retention::text
      )
  );
  delete from public.notifications n
  where n.tenant_id = p_tenant
    and n.data->>'decision_id' in (
      v_empty::text, v_with_comment::text, v_with_follow_up::text,
      v_auto_archive::text, v_draft::text, v_retention::text
    );

  delete from public.task_decisions d
  where d.id in (v_with_comment, v_with_follow_up, v_auto_archive);

  if coalesce(v_had_settings, false) then
    update public.decision_archive_settings
    set auto_archive_on_completion = v_old_auto_archive,
        auto_delete_after_days = v_old_delete_days,
        updated_at = now()
    where user_id = v_user and tenant_id = p_tenant;
  else
    delete from public.decision_archive_settings
    where user_id = v_user and tenant_id = p_tenant;
  end if;

  return jsonb_build_object(
    'archived_audit', v_archived_audit,
    'delete_audit', v_deleted_audit,
    'retention_audit', v_retention_audit,
    'comment_delete_blocked', v_comment_blocked,
    'vote_delete_blocked', v_vote_blocked,
    'follow_up_delete_blocked', v_follow_up_blocked,
    'empty_archived_deleted', v_empty_deleted,
    'draft_discarded', v_draft_deleted,
    'draft_delete_audited', v_draft_audit,
    'auto_archive_off_respected', v_auto_archive_off,
    'auto_archive_on_still_works', v_auto_archive_on,
    'retention_deleted', v_retention_deleted,
    'retention_purge_count', coalesce((v_purge->>'deleted')::integer, 0)
  );
end;
$$;

alter function public.decision_archive_retention_selftest(uuid) owner to postgres;
revoke all on function public.decision_archive_retention_selftest(uuid) from public, anon;
grant execute on function public.decision_archive_retention_selftest(uuid) to authenticated;

comment on function public.decision_archive_retention_selftest(uuid)
  is 'Prüft Löschsperren, Aufbewahrungslöschung, Audit-Ereignisse und die Wirkung von auto_archive_on_completion.';
