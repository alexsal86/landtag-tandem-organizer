-- Frist- und Lebenszyklus-Meldungen: Typen je Büro sicherstellen und den
-- Selbsttest mandantengebunden prüfen.
--
-- Befund aus dem Selbsttest (Szenario "Entscheidungs-Lifecycle (active → open →
-- archived)", Schritt "Benachrichtigungen: ein E-Mail-Pfad je Ereignis"):
--   Nicht erfüllt: deadline_email_created, deadline_notification_created
--
-- Ursache: `decision_notification_single_path_selftest` suchte seine beiden
-- Meldungstypen ohne Mandanten- und Aktivfilter
-- (`where name = … limit 1`). Fehlte der Typ `task_decision_deadline_changed`
-- im Büro oder war er inaktiv, lieferte die Suche entweder eine Zeile eines
-- anderen Büros oder eine inaktive Zeile. `create_notification` legt dann
-- bewusst keine Meldung an (`is_active`/Mandant), sodass weder Meldung noch
-- Outbox-Zeile entstehen — die Prüfung meldete beide Punkte als nicht erfüllt.
--
-- Diese Migration:
--  1. stellt die vier Lebenszyklus-Typen für alle Büros wieder her und
--     aktiviert sie (idempotent, ein neuer Büro-Datensatz bleibt unberührt),
--  2. liefert den Selbsttest erneut aus: Typensuche nur im eigenen, aktiven
--     Bestand, fehlende Typen ergeben ausdrücklich `skipped`, und der
--     Fristwechsel selbst wird als eigener Prüfpunkt geführt.

-- 1. Typen für alle Büros sicherstellen.
insert into public.notification_types (tenant_id, name, label, description, category, is_active)
select t.id, v.name, v.label, v.description, 'decisions', true
from public.tenants t
cross join (values
  ('task_decision_request', 'Entscheidungsanfrage erhalten', 'Eine neue Entscheidungsanfrage wurde gestellt.'),
  ('task_decision_deadline_changed', 'Frist geändert', 'Die Antwortfrist einer Entscheidung wurde geändert.'),
  ('task_decision_withdrawn', 'Entscheidung zurückgezogen', 'Eine Entscheidung wurde vor der ersten Antwort zurückgezogen.'),
  ('task_decision_comment_reply', 'Antwort auf deinen Kommentar', 'Jemand hat direkt auf deinen Kommentar geantwortet.')
) as v(name, label, description)
on conflict (tenant_id, name) do update
  set is_active = true,
      label = excluded.label,
      description = excluded.description,
      category = 'decisions';

-- 2. Selbsttest mit mandantengebundener Typensuche.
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
  v_edit jsonb;
  v_deadline_updated boolean := false;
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

  -- Nur der eigene, aktive Typenbestand zählt: ein Typ eines anderen Büros
  -- oder ein inaktiver Typ kann keine Meldung im eigenen Büro erzeugen.
  select id into v_type_request
  from public.notification_types
  where tenant_id = p_tenant and name = 'task_decision_request' and is_active;

  select id into v_type_deadline
  from public.notification_types
  where tenant_id = p_tenant and name = 'task_decision_deadline_changed' and is_active;

  if v_type_request is null or v_type_deadline is null then
    return jsonb_build_object(
      'ok', true,
      'skipped',
      'Die Meldungstypen der Entscheidungen fehlen in diesem Büro oder sind inaktiv – Meldungspfade nicht prüfbar.'
    );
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
  v_edit := public.edit_decision(
    v_decision,
    'Selbsttest Meldungspfad',
    'Ausgangslage',
    now() + interval '3 days',
    false,
    array[v_other]
  );
  v_deadline_updated := coalesce((v_edit->>'changed')::boolean, false);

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
    'deadline_updated', v_deadline_updated,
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
          and (v_checks->>'deadline_updated')::boolean
          and (v_checks->>'deadline_notification_created')::boolean
          and (v_checks->>'deadline_email_created')::boolean,
    'checks', v_checks
  );
end;
$$;

alter function public.decision_notification_single_path_selftest(uuid) owner to postgres;
revoke all on function public.decision_notification_single_path_selftest(uuid) from public, anon;
grant execute on function public.decision_notification_single_path_selftest(uuid) to authenticated;

comment on function public.decision_notification_single_path_selftest(uuid)
  is 'Prüft mandantengebunden, dass eine Einladung nur die Einladungs-E-Mail erzeugt und Friständerungen weiterhin als Meldung samt Outbox-Zeile zugestellt werden.';
