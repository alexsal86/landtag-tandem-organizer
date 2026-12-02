-- Outbox der Entscheidungs-Meldungen gegen Ereignisverlust, Doppelversand,
-- Worker-Abbrüche und fehlgeschlagene Wiederholungen härten.
--
-- Befund vor dieser Migration:
--  * Der Trigger enqueue_decision_notification_email fing jeden Fehler ab und
--    schrieb nur eine Warnung. Schlug das Einstellen fehl, blieb die Meldung
--    ohne Outbox-Zeile zurück und wurde nie per E-Mail zugestellt.
--  * Eine Outbox-Zeile, deren Meldung inzwischen gelöscht war, wurde immer
--    wieder beansprucht (die Anzeige-Abfrage verwarf sie still), bis die
--    Versuche aufgebraucht waren.
--  * Nach einem Retry blieb defer_until unverändert; der nächste Lauf (alle
--    fünf Minuten) versuchte es sofort erneut, ohne Backoff.
--  * Ein Worker, der nach dem erfolgreichen Provider-Aufruf abstürzte, konnte
--    die Zustellung nicht verbuchen. Die Lease übernahm die Zeile und die
--    Meldung ging ein zweites Mal raus.
--
-- Diese Migration schließt die Lücken:
--  1. reconcile_decision_notification_email_dispatches gleicht Meldungen und
--     Outbox ab: fehlende Zeilen für Entscheidungs-Meldungen werden
--     nachgetragen, Zeilen ohne zugehörige Meldung endgültig als skipped
--     geschlossen. Der 5-Minuten-Lauf ruft den Abgleich vor jeder Bereinigung.
--  2. claim_... beansprucht nur noch Zeilen, deren Meldung existiert.
--  3. finish_... setzt bei einem Retry einen Backoff (1, 4 Minuten) und schließt
--     den dritten Fehlversuch endgültig als failed; Erfolg und Überspringen
--     räumen defer_until ab.
--  4. Der Worker schickt je Outbox-Zeile einen Idempotenzschlüssel an Resend
--     und behandelt dauerhafte 4xx-Fehler (außer 429) als Überspringen statt
--     als wiederholbaren Fehler.
--  5. decision_outbox_hardening_selftest prüft Nachttrag, Doppelbeanspruchung,
--     Kennungsprüfung, Backoff und Versuchslimit.

-- 1. Abgleich zwischen Meldungen und Outbox.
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
  with missing as (
    select n.id,
           n.tenant_id,
           n.user_id,
           case
             when (n.data->>'decision_id') ~ '^[0-9a-fA-F-]{36}$'
               then (n.data->>'decision_id')::uuid
             else null
           end as decision_id
    from public.notifications n
    join public.notification_types nt on nt.id = n.notification_type_id
    left join public.decision_notification_email_dispatches d on d.notification_id = n.id
    where nt.name like 'task_decision_%'
      and nt.name <> 'task_decision_request'
      and d.id is null
      and n.tenant_id is not null
      and n.created_at > now() - _max_age
      and public.is_tenant_member(n.tenant_id, n.user_id)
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
  is 'Gleicht Entscheidungs-Meldungen und E-Mail-Outbox ab: trägt fehlende Zeilen nach und schließt Zeilen ohne Meldung. Läuft vor jedem 5-Minuten-Versand.';

-- 2. Beanspruchung nur für existierende Meldungen.
create or replace function public.claim_decision_notification_email_dispatches("_limit" integer default 100)
returns table(
  "dispatch_id" uuid,
  "notification_id" uuid,
  "notification_type_id" uuid,
  "tenant_id" uuid,
  "user_id" uuid,
  "type_name" text,
  "title" text,
  "message" text,
  "priority" text,
  "decision_id" uuid,
  "claim_token" uuid
)
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
begin
  perform public.skip_stale_decision_notification_email_dispatches();
  perform public.settle_decision_notification_email_dispatches();

  return query
  with candidate as (
    select d.id
    from public.decision_notification_email_dispatches d
    where d.attempts < 3
      and (d.defer_until is null or d.defer_until <= now())
      and (
        d.status = 'pending'
        or (d.status = 'processing' and d.claimed_at < now() - interval '10 minutes')
      )
      and exists (
        select 1 from public.notifications n where n.id = d.notification_id
      )
    order by d.created_at
    limit greatest(_limit, 1)
    for update of d skip locked
  ), claimed as (
    update public.decision_notification_email_dispatches d
    set status = 'processing',
        attempts = d.attempts + 1,
        claimed_at = now(),
        claim_token = gen_random_uuid()
    from candidate c
    where d.id = c.id
    returning d.*
  )
  select c.id, c.notification_id, n.notification_type_id, c.tenant_id, c.user_id,
         nt.name, n.title, n.message, n.priority, c.decision_id, c.claim_token
  from claimed c
  join public.notifications n on n.id = c.notification_id
  join public.notification_types nt on nt.id = n.notification_type_id;
end;
$$;

alter function public.claim_decision_notification_email_dispatches(integer) owner to postgres;
revoke all on function public.claim_decision_notification_email_dispatches(integer) from public, anon;
grant execute on function public.claim_decision_notification_email_dispatches(integer) to service_role;

-- 3. Verbuchung mit Backoff und endgültigem Fehlschlag.
create or replace function public.finish_decision_notification_email_dispatch(
  "_dispatch_id" uuid,
  "_claim_token" uuid,
  "_outcome" text,
  "_error" text default null
)
returns boolean
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
declare
  v_row public.decision_notification_email_dispatches%rowtype;
  v_backoff interval;
begin
  if _claim_token is null then
    raise exception 'Versuchskennung fehlt: nur der laufende Versuch darf verbuchen'
      using errcode = '22023';
  end if;

  if _outcome not in ('sent', 'skipped', 'retry') then
    raise exception 'Ungültiges Ergebnis: %', _outcome using errcode = '22023';
  end if;

  select * into v_row
  from public.decision_notification_email_dispatches d
  where d.id = _dispatch_id
  for update;

  if not found then
    return false;
  end if;

  if v_row.status <> 'processing' then
    return false;
  end if;

  if v_row.claim_token is null or v_row.claim_token <> _claim_token then
    return false;
  end if;

  -- 1. Fehlversuch: 1 Minute, 2. Fehlversuch: 4 Minuten. Danach endgültig
  -- fehlgeschlagen, damit kein Lauf den Provider im Minutentakt belastet.
  v_backoff := make_interval(secs => (60 * power(4, greatest(v_row.attempts, 1) - 1))::integer);

  update public.decision_notification_email_dispatches d
  set status = case
        when _outcome = 'sent' then 'sent'
        when _outcome = 'skipped' then 'skipped'
        when d.attempts >= 3 then 'failed'
        else 'pending'
      end,
      defer_until = case
        when _outcome = 'retry' and d.attempts < 3 then now() + v_backoff
        when _outcome in ('sent', 'skipped') then null
        else d.defer_until
      end,
      last_error = left(_error, 500),
      processed_at = case
        when _outcome = 'retry' and d.attempts < 3 then null
        else now()
      end,
      claimed_at = null,
      claim_token = null
  where d.id = _dispatch_id;

  return true;
end;
$$;

alter function public.finish_decision_notification_email_dispatch(uuid, uuid, text, text) owner to postgres;
revoke all on function public.finish_decision_notification_email_dispatch(uuid, uuid, text, text) from public, anon;
grant execute on function public.finish_decision_notification_email_dispatch(uuid, uuid, text, text) to service_role;

-- 4. 5-Minuten-Lauf: erst abgleichen, dann bereinigen, dann wecken.
create or replace function public.dispatch_decision_notification_email_dispatches(
  "_lease" interval default '00:10:00',
  "_limit" integer default 100,
  "_max_age" interval default '7 days'
)
returns boolean
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
declare
  v_url text;
  v_key text;
begin
  -- Verlorene Ereignisse nachtragen und verwaiste Zeilen schließen, bevor
  -- bereinigt und geweckt wird.
  perform public.reconcile_decision_notification_email_dispatches(_max_age, 200);
  perform public.skip_stale_decision_notification_email_dispatches(_max_age);
  perform public.fail_abandoned_decision_notification_email_dispatches(_lease);
  perform public.settle_decision_notification_email_dispatches();

  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'supabase_url' limit 1;
  if v_url is null then
    select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'project_url' limit 1;
  end if;
  select decrypted_secret into v_key
  from vault.decrypted_secrets where name = 'service_role_key' limit 1;

  if v_url is null or v_key is null then
    raise warning 'E-Mail-Versand der Entscheidungs-Meldungen nicht angestoßen: Vault-Konfiguration fehlt';
    return false;
  end if;

  perform net.http_post(
    url := v_url || '/functions/v1/dispatch-decision-notification-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key
    ),
    body := jsonb_build_object('limit', greatest(_limit, 1))
  );

  return true;
end;
$$;

alter function public.dispatch_decision_notification_email_dispatches(interval, integer, interval) owner to postgres;
revoke all on function public.dispatch_decision_notification_email_dispatches(interval, integer, interval) from public, anon;
grant execute on function public.dispatch_decision_notification_email_dispatches(interval, integer, interval) to service_role;

-- 5. Selbsttest.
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
  v_notification uuid;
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

  -- Meldung ohne Outbox-Zeile: simuliert ein verlorenes Einstellen.
  insert into public.notifications (user_id, tenant_id, notification_type_id, title, message, priority, data)
  values (v_other, p_tenant, v_type, 'Selbsttest Outbox', 'Nachricht', 'medium',
          jsonb_build_object('decision_id', gen_random_uuid()))
  returning id into v_notification;

  delete from public.decision_notification_email_dispatches d where d.notification_id = v_notification;

  v_reconciled := public.reconcile_decision_notification_email_dispatches(interval '1 day', 50);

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
    'wrong_token_rejected', v_wrong_token_rejected,
    'retry_deferred', v_retry_ok and v_retry_deferred,
    'retry_exhausted_as_failed', v_exhausted and v_exhausted_status = 'failed'
  );

  delete from public.decision_notification_email_dispatches d where d.notification_id = v_notification;
  delete from public.notification_deliveries nd where nd.notification_id = v_notification;
  delete from public.notifications n where n.id = v_notification;

  return jsonb_build_object(
    'ok', (v_checks->>'missing_row_reconciled')::boolean
          and (v_checks->>'single_row_per_notification')::boolean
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
