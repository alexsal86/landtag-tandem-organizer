-- Änderungswunsch: Meldungstyp im Büro sicherstellen, bevor die Meldung entsteht.
--
-- Befund aus dem Selbsttest (Szenario social-content-lifecycle, Schritt
-- "Änderungswunsch mit Folgeaufgabe, Meldung und Protokoll"): Aufgabe,
-- Kommentar und Protokolleintrag entstehen, die Meldung fehlt
-- (notificationQueued).
--
-- Ursache: request_social_post_changes ruft create_notification mit dem Typ
-- 'social_post_change_requested' auf. create_notification liefert NULL, wenn
-- die Zeile in notification_types für den Mandanten fehlt oder inaktiv ist –
-- ohne Fehler, die Meldung entsteht dann einfach nicht. Die Seed-Migration
-- 20261128060001_legacy hat den Typ nur für damals vorhandene Büros angelegt
-- und neue Büros über einen Trigger versorgt; im Live-Schema-Baseline
-- (20261130110000) sind weder diese Datenzeilen noch der Trigger enthalten,
-- sodass ein aus dem Baseline aufgebautes Büro den Typ nicht hat.
--
-- Diese Migration
--   1. legt den Typ für jedes vorhandene Büro an (idempotent),
--   2. stellt den Tenant-Trigger für neue Büros wieder her und
--   3. sichert den Typ in request_social_post_changes selbst ab, damit der
--      Änderungswunsch unabhängig vom Anlageweg des Büros eine Meldung erzeugt
--      – dasselbe Muster wie in leave_request_decision_workflow.
--
-- Ein bewusst deaktivierter Typ bleibt deaktiviert: ON CONFLICT DO NOTHING
-- überschreibt weder Label noch Aktivierungsstatus einer vorhandenen Zeile.

-- 1. Bestehende Büros.
insert into public.notification_types (tenant_id, name, label, description, category, is_active)
select t.id,
       'social_post_change_requested',
       'Social Post – Änderung gewünscht',
       'Ein Redaktionsbeitrag wurde zur Überarbeitung zurückgegeben; die Änderung ist umzusetzen.',
       'editorial',
       true
from public.tenants t
on conflict (tenant_id, name) do nothing;

-- 2. Neue Büros erhalten den Typ sofort.
create or replace function public.seed_social_change_request_notification_type()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.notification_types (tenant_id, name, label, description, category, is_active)
  values (new.id,
          'social_post_change_requested',
          'Social Post – Änderung gewünscht',
          'Ein Redaktionsbeitrag wurde zur Überarbeitung zurückgegeben; die Änderung ist umzusetzen.',
          'editorial',
          true)
  on conflict (tenant_id, name) do nothing;
  return new;
end;
$$;

alter function public.seed_social_change_request_notification_type() owner to postgres;
revoke all on function public.seed_social_change_request_notification_type() from public, anon, authenticated;

drop trigger if exists seed_social_change_request_notification_type on public.tenants;
create trigger seed_social_change_request_notification_type
  after insert on public.tenants
  for each row execute function public.seed_social_change_request_notification_type();

-- 3. Der Änderungswunsch stellt den Typ vor der Meldung selbst sicher.
create or replace function public.request_social_post_changes(
  _item uuid,
  _comment text,
  _due_days integer default 3
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_item public.social_content_items;
  v_actor uuid;
  v_actor_name text;
  v_topic text;
  v_assignee uuid;
  v_due date;
  v_days integer;
  v_task uuid;
  v_comment_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Anmeldung fehlt' using errcode = '42501';
  end if;

  select * into v_item from public.social_content_items where id = _item for update;
  if not found then
    raise exception 'Beitrag nicht gefunden' using errcode = '22023';
  end if;

  if not public.user_has_tenant_access(auth.uid(), v_item.tenant_id)
     or not public.has_active_tenant_role(
       auth.uid(), v_item.tenant_id, array['mitarbeiter', 'praktikant', 'bueroleitung', 'abgeordneter']
     ) then
    raise exception 'Keine Berechtigung für diesen Beitrag' using errcode = '42501';
  end if;

  if btrim(coalesce(_comment, '')) = '' then
    raise exception 'Bitte den Änderungswunsch begründen' using errcode = '22023';
  end if;

  v_days := greatest(coalesce(_due_days, 3), 1);
  v_due := (now() at time zone 'Europe/Berlin')::date + v_days;
  v_actor := (select p.id from public.profiles p where p.user_id = auth.uid() limit 1);
  v_actor_name := coalesce((select p.display_name from public.profiles p where p.id = v_actor), 'Unbekannt');
  select tr.topic into v_topic from public.topic_backlog tr where tr.id = v_item.topic_backlog_id;

  -- Der Freigabe-Trigger lässt genau diesen Rücksprung über die Funktion zu.
  perform set_config('app.social_approval_workflow', 'on', true);

  update public.social_content_items
     set workflow_status = 'draft',
         approval_state = 'rejected',
         approved_at = null,
         approved_by = null,
         reminder_sent_at = null
   where id = v_item.id;

  insert into public.social_approval_comments(tenant_id, content_item_id, author_id, comment, is_change_request)
  values (v_item.tenant_id, v_item.id, v_actor, btrim(_comment), true)
  returning id into v_comment_id;

  -- Verantwortliche Person: Spalte trägt je nach Datenstand Profil- oder Login-ID.
  -- Beide Auslegungen werden auf die Login-ID aufgelöst; ohne (aktive) Zuordnung
  -- gilt die Person, die den Beitrag angelegt hat.
  v_assignee := coalesce(
    (select p.user_id from public.profiles p where p.id = v_item.responsible_user_id),
    (select p.user_id from public.profiles p where p.user_id = v_item.responsible_user_id)
  );

  if v_assignee is null
     or not public.is_tenant_member(v_item.tenant_id, v_assignee) then
    select p.user_id into v_assignee from public.profiles p where p.id = v_item.created_by;
  end if;

  if v_assignee is not null then
    -- Offene Aufgabe zum Beitrag weiterverwenden, statt bei jedem Wunsch eine neue anzulegen.
    select t.id into v_task
      from public.tasks t
     where t.tenant_id = v_item.tenant_id
       and t.source_type = 'social_content_item'
       and t.source_id = v_item.id
       and t.status <> 'completed'
     order by t.created_at desc
     limit 1
     for update;

    if v_task is not null then
      update public.tasks
         set assigned_to = v_assignee::text,
             ball_owner = 'office',
             ball_assignee_id = v_assignee,
             status = 'todo',
             priority = 'high',
             next_action = 'Änderungswunsch umsetzen',
             next_action_due = v_due,
             due_date = (v_due + time '09:00') at time zone 'Europe/Berlin',
             description = left(btrim(_comment), 2000)
               || E'\n\nBeitrag: /redaktion?highlight=' || v_item.id::text
               || E'\nFrist: ' || to_char(v_due, 'DD.MM.YYYY'),
             timeline = coalesce(timeline, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
               'id', gen_random_uuid()::text,
               'type', 'system',
               'at', now(),
               'actorName', v_actor_name,
               'text', 'Erneuter Änderungswunsch – Ball beim Team, Frist ' || to_char(v_due, 'DD.MM.YYYY')
             )),
             updated_at = now()
       where id = v_task;
    else
      v_task := gen_random_uuid();

      insert into public.tasks(
        id, user_id, tenant_id, title, description, assigned_to, status, priority, category,
        due_date, ball_owner, ball_assignee_id, next_action, next_action_due, source_type, source_id, timeline
      ) values (
        v_task,
        auth.uid(),
        v_item.tenant_id,
        left('Änderung gewünscht: ' || coalesce(v_topic, 'Social Post'), 240),
        left(btrim(_comment), 2000)
          || E'\n\nBeitrag: /redaktion?highlight=' || v_item.id::text
          || E'\nFrist: ' || to_char(v_due, 'DD.MM.YYYY'),
        v_assignee::text,
        'todo',
        'high',
        'personal',
        (v_due + time '09:00') at time zone 'Europe/Berlin',
        'office',
        v_assignee,
        'Änderungswunsch umsetzen',
        v_due,
        'social_content_item',
        v_item.id,
        jsonb_build_array(jsonb_build_object(
          'id', gen_random_uuid()::text,
          'type', 'system',
          'at', now(),
          'actorName', v_actor_name,
          'text', 'Änderung gewünscht – Ball beim Team, Frist ' || to_char(v_due, 'DD.MM.YYYY')
        ))
      );
    end if;

    insert into public.task_assignees(task_id, user_id, assigned_by)
    values (v_task, v_assignee, auth.uid())
    on conflict do nothing;

    -- Meldungstyp je Mandant sicherstellen: create_notification liefert bei
    -- unbekanntem Typ NULL, und der Änderungswunsch bliebe ohne Meldung.
    insert into public.notification_types (tenant_id, name, label, description, category, is_active)
    values (
      v_item.tenant_id,
      'social_post_change_requested',
      'Social Post – Änderung gewünscht',
      'Ein Redaktionsbeitrag wurde zur Überarbeitung zurückgegeben; die Änderung ist umzusetzen.',
      'editorial',
      true
    )
    on conflict (tenant_id, name) do nothing;

    perform public.create_notification(
      v_assignee,
      'social_post_change_requested',
      left('Änderung gewünscht: ' || coalesce(v_topic, 'Social Post'), 120),
      left(btrim(_comment), 240),
      jsonb_build_object(
        'content_item_id', v_item.id,
        'task_id', v_task,
        'due_date', v_due,
        'route', '/redaktion?highlight=' || v_item.id::text
      ),
      'high',
      v_item.tenant_id
    );
  end if;

  return jsonb_build_object(
    'content_item_id', v_item.id,
    'comment_id', v_comment_id,
    'task_id', v_task,
    'due_date', v_due,
    'assignee', v_assignee
  );
end;
$$;

alter function public.request_social_post_changes(uuid, text, integer) owner to postgres;
revoke all on function public.request_social_post_changes(uuid, text, integer) from public, anon;
grant execute on function public.request_social_post_changes(uuid, text, integer) to authenticated, service_role;

comment on function public.request_social_post_changes(uuid, text, integer)
  is 'Gibt einen Redaktionsbeitrag zur Überarbeitung zurück: Kommentar, Protokolleintrag, Folgeaufgabe und Meldung; stellt den Meldungstyp im Mandanten vorher sicher.';
