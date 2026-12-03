-- Outbox-Selbsttest hängt den Nachtrag an eine echte Entscheidung.
--
-- Befund aus dem Selbsttest (Szenario Entscheidungen, Schritt "Outbox: Nachttrag,
-- Doppelversand, Worker-Abbruch und Backoff"):
--   23503 · decision_notification_email_dispatches_decision_id_fkey ·
--   Key (decision_id)=(…) is not present in table "task_decisions".
--
-- Ursache: Der Selbsttest legte seine Meldung mit
-- `data.decision_id = gen_random_uuid()` an. Der Nachtrag übernimmt diese ID in
-- `decision_notification_email_dispatches.decision_id`, das per Fremdschlüssel
-- auf `task_decisions` zeigt — eine erfundene ID kann dort nie existieren.
--
-- Diese Migration liefert den Selbsttest erneut aus: Er wählt eine echte, für
-- den Ausführenden zugängliche Entscheidung des Büros (sonst `skipped`) und
-- prüft Nachtrag, Ein-Zeilen-Garantie, falsche Versuchskennung, Backoff und
-- Endstatus unverändert.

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
