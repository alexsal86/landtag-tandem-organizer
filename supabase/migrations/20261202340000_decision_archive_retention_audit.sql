-- Entscheidungen: Archivierung, Löschung, Aufbewahrung und Audit vervollständigen.
--
-- Befund vor dieser Migration:
--  * Die Oberfläche löschte Entscheidungen direkt per DELETE. RLS erlaubte das
--    dem Ersteller, ohne Status-, Voten-, Beschluss- oder Folgeaktionsprüfung.
--    Ein beschlossener Vorgang konnte damit samt Voten und Verknüpfungen
--    verschwinden; ein Audit-Eintrag entstand nicht.
--  * Die automatische Archivierung in check_and_archive_decision ignorierte die
--    persönliche Einstellung auto_archive_on_completion. Wer sie abschaltete,
--    bekam trotzdem automatisch archivierte Entscheidungen.
--  * auto_delete_after_days wurde vom Edge-Job per direktem DELETE umgesetzt.
--    Auch dabei gab es keine Mindestprüfung, keinen Schutz aufbewahrungswürdiger
--    Entscheidungen und kein Audit.
--  * task_decisions hatte keinen Lebenszyklus-Audit. Anlegen, Archivieren,
--    Wiederherstellen, Beschluss und Umsetzung hinterließen keine Spur.
--
-- Diese Migration ergänzt:
--  1. decision_delete_block_reason als eine zentrale Löschregel. Hart gelöscht
--     werden nur archivierte, nie verwendete Entscheidungen ohne Voten,
--     Beschluss, Folgeaktion, Kommentar, Anhang oder Verknüpfung zu Brief,
--     Termin oder Meeting. Eine bloße Aufgaben- oder Vorgangszuordnung bleibt
--     löschbar, weil sie den verknüpften Datensatz nicht mitlöscht.
--  2. delete_decision als einzigen Löschpfad für angemeldete Nutzer. Er prüft
--     Mandant, Ersteller/Büroleitung und die zentrale Löschregel, schreibt
--     decision.deleted mit IDs und Zeitstempeln (ohne Titel/Beschreibung) und
--     löscht erst danach. Direkte DELETEs auf task_decisions werden entzogen.
--  3. purge_expired_decision_archive für den Service-Role-Job: Es liest die
--     persönliche Aufbewahrungsfrist, löscht nur freigegebene Kandidaten und
--     protokolliert jede Aufbewahrungslöschung als decision.retention_purged.
--  4. archive_decision_system für die verzögerte Archivierung des Edge-Jobs,
--     damit auch dieser Pfad die Statusregeln und den Audit-Trigger nutzt.
--  5. audit_decision_lifecycle für Anlegen, Archivieren, Wiederherstellen,
--     Beschluss und Umsetzung. Das Audit enthält nur IDs, Status und
--     Zeitstempel, keine Titel oder Beschreibungstexte, und bleibt bei
--     Kaskadenlöschungen erhalten, weil audit_log_entries keinen Fremdschlüssel
--     auf task_decisions hat.
--  6. check_and_archive_decision respektiert auto_archive_on_completion.
--
-- Die Aufbewahrung löscht bewusst keine Entscheidungen mit Voten, Beschluss,
-- Folgeaktionen oder fachlichen Verknüpfungen. Diese bleiben als Nachweis im
-- Archiv; die Einstellung wirkt nur auf nie verwendete archivierte Vorgänge.

-- 1. Eine zentrale Löschregel.

create or replace function public.decision_delete_block_reason(_decision_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
begin
  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id;

  if v_decision.id is null then
    return 'not_found';
  end if;

  if v_decision.status <> 'archived' then
    return 'archive_required';
  end if;

  if exists (
    select 1 from public.task_decision_responses r
    where r.decision_id = _decision_id
  ) then
    return 'votes';
  end if;

  if v_decision.decided_at is not null
     or v_decision.decision_result is not null
     or v_decision.implementation_started_at is not null then
    return 'decided';
  end if;

  if exists (
    select 1 from public.decision_follow_up_effects e
    where e.decision_id = _decision_id
  ) or exists (
    select 1 from public.decision_follow_up_jobs j
    where j.decision_id = _decision_id
  ) then
    return 'follow_up';
  end if;

  if v_decision.letter_id is not null
     or v_decision.appointment_id is not null
     or exists (
       select 1 from public.appointments a
       where a.task_decision_id = _decision_id
     ) then
    return 'linked_letter_or_appointment';
  end if;

  if v_decision.meeting_id is not null
     or v_decision.meeting_result is not null
     or v_decision.jour_fixe_reserved_meeting_id is not null then
    return 'linked_meeting';
  end if;

  if exists (
    select 1 from public.task_decision_comments c
    where c.decision_id = _decision_id
  ) then
    return 'comments';
  end if;

  if exists (
    select 1 from public.task_decision_attachments a
    where a.decision_id = _decision_id
  ) then
    return 'attachments';
  end if;

  return null;
end;
$$;

alter function public.decision_delete_block_reason(uuid) owner to postgres;
revoke all on function public.decision_delete_block_reason(uuid) from public, anon, authenticated;

comment on function public.decision_delete_block_reason(uuid)
  is 'Zentrale Löschregel: nur archivierte, nie verwendete Entscheidungen ohne Voten, Beschluss, Folgeaktion, Kommentar, Anhang oder fachliche Verknüpfung sind hart löschbar.';

-- 2. Einziger Löschpfad für angemeldete Nutzer.

create or replace function public.delete_decision(_decision_id uuid, _tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
  v_reason text;
  v_message text;
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);

  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id
  for update;

  if not (v_decision.created_by = auth.uid()
          or public.is_tenant_config_admin(v_decision.tenant_id)) then
    raise exception 'Nur der Ersteller oder die Büroleitung darf diese Entscheidung löschen.'
      using errcode = '42501';
  end if;

  v_reason := public.decision_delete_block_reason(_decision_id);

  if v_reason is not null then
    v_message := case v_reason
      when 'archive_required' then
        'Entscheidungen können erst nach dem Archivieren endgültig gelöscht werden.'
      when 'votes' then
        'Diese Entscheidung enthält Voten und bleibt als Beschlussgrundlage im Archiv.'
      when 'decided' then
        'Für diese Entscheidung wurde ein Beschluss gefasst; sie bleibt im Archiv.'
      when 'follow_up' then
        'Für diese Entscheidung wurden Folgeaktionen ausgelöst; sie bleibt im Archiv.'
      when 'linked_letter_or_appointment' then
        'Diese Entscheidung ist mit einem Brief oder Termin verknüpft; sie bleibt im Archiv.'
      when 'linked_meeting' then
        'Diese Entscheidung ist einem Meeting oder Jour fixe zugeordnet; sie bleibt im Archiv.'
      when 'comments' then
        'Diese Entscheidung enthält Kommentare; sie bleibt im Archiv.'
      when 'attachments' then
        'Diese Entscheidung enthält Anhänge; sie bleibt im Archiv.'
      else
        'Diese Entscheidung kann nicht endgültig gelöscht werden; sie bleibt im Archiv.'
    end;

    raise exception '%', v_message using errcode = '22023';
  end if;

  insert into public.audit_log_entries (tenant_id, user_id, action, payload)
  values (
    _tenant_id,
    auth.uid(),
    'decision.deleted',
    jsonb_build_object(
      'action', 'decision.deleted',
      'decision_id', v_decision.id,
      'created_by', v_decision.created_by,
      'status', v_decision.status,
      'archived_at', v_decision.archived_at,
      'timestamp', now()
    )
  );

  delete from public.task_decisions d
  where d.id = _decision_id
    and d.tenant_id = _tenant_id;

  return jsonb_build_object(
    'decision_id', _decision_id,
    'deleted', true,
    'status', v_decision.status
  );
end;
$$;

alter function public.delete_decision(uuid, uuid) owner to postgres;
revoke all on function public.delete_decision(uuid, uuid) from public, anon;
grant execute on function public.delete_decision(uuid, uuid) to authenticated;

comment on function public.delete_decision(uuid, uuid)
  is 'Einziger Löschpfad für angemeldete Nutzer: Mandant, Ersteller/Büroleitung und die zentrale Löschregel; schreibt vor dem Löschen decision.deleted.';

-- Ein fehlgeschlagener Anlegevorgang darf seine eben erzeugte Entscheidung
-- zurücknehmen, ohne dass dafür zuerst ein Archivierungsschritt nötig ist.
-- Der Pfad ist auf neue, unbeantwortete Entscheidungen begrenzt und schreibt
-- ebenfalls ein Audit-Ereignis.
create or replace function public.discard_decision_draft(_decision_id uuid, _tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
begin
  perform public.decision_tenant_guard(_decision_id, _tenant_id);

  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id
  for update;

  if not (v_decision.created_by = auth.uid()
          or public.is_tenant_config_admin(v_decision.tenant_id)) then
    raise exception 'Nur der Ersteller oder die Büroleitung darf diese Entscheidung verwerfen.'
      using errcode = '42501';
  end if;

  if v_decision.status not in ('open', 'active')
     or v_decision.archived_at is not null
     or v_decision.decided_at is not null
     or v_decision.implementation_started_at is not null
     or v_decision.decision_result is not null
     or v_decision.created_at < now() - interval '15 minutes' then
    raise exception 'Nur eine gerade neu angelegte, unbeantwortete Entscheidung kann verworfen werden.'
      using errcode = '22023';
  end if;

  if exists (select 1 from public.task_decision_responses r where r.decision_id = _decision_id)
     or exists (select 1 from public.task_decision_comments c where c.decision_id = _decision_id)
     or exists (select 1 from public.task_decision_attachments a where a.decision_id = _decision_id)
     or exists (select 1 from public.decision_follow_up_effects e where e.decision_id = _decision_id)
     or exists (select 1 from public.decision_follow_up_jobs j where j.decision_id = _decision_id) then
    raise exception 'Diese Entscheidung wurde bereits verwendet und kann nur noch archiviert werden.'
      using errcode = '22023';
  end if;

  insert into public.audit_log_entries (tenant_id, user_id, action, payload)
  values (
    _tenant_id,
    auth.uid(),
    'decision.deleted',
    jsonb_build_object(
      'action', 'decision.deleted',
      'reason', 'draft_rollback',
      'decision_id', v_decision.id,
      'created_by', v_decision.created_by,
      'status', v_decision.status,
      'timestamp', now()
    )
  );

  delete from public.task_decisions d
  where d.id = _decision_id
    and d.tenant_id = _tenant_id;

  return jsonb_build_object('decision_id', _decision_id, 'deleted', true);
end;
$$;

alter function public.discard_decision_draft(uuid, uuid) owner to postgres;
revoke all on function public.discard_decision_draft(uuid, uuid) from public, anon;
grant execute on function public.discard_decision_draft(uuid, uuid) to authenticated;

comment on function public.discard_decision_draft(uuid, uuid)
  is 'Nimmt eine soeben angelegte, unbeantwortete Entscheidung nach einem fehlgeschlagenen Anlegevorgang zurück; begrenzt auf 15 Minuten und auditiert.';

-- Direkte DELETEs aus dem Browser umgehen die Regeln und den Audit-Eintrag.
-- Service-Role und Datenbankbesitzer behalten das Recht für Wartung und die
-- ausdrücklich markierte Selbsttest-Bereinigung.
revoke delete on table public.task_decisions from public, anon, authenticated;
drop policy if exists "Users can delete their decisions" on public.task_decisions;

-- Die vorhandenen Selbsttest-Szenarien legen Entscheidungen mit Antworten,
-- Kommentaren und Verknüpfungen an, die der generische Cleanup in fachlich
-- falscher Reihenfolge löscht. Dieser eng begrenzte Pfad erlaubt nur
-- Entscheidungen mit Selbsttest-Kennzeichnung und nur dem Ersteller bzw. der
-- Büroleitung. Er ist kein allgemeiner Löschweg.
create or replace function public.delete_decision_selftest_record(_decision_id uuid)
returns jsonb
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

  delete from public.task_decisions d where d.id = _decision_id;

  return jsonb_build_object('decision_id', _decision_id, 'deleted', true);
end;
$$;

alter function public.delete_decision_selftest_record(uuid) owner to postgres;
revoke all on function public.delete_decision_selftest_record(uuid) from public, anon;
grant execute on function public.delete_decision_selftest_record(uuid) to authenticated;

comment on function public.delete_decision_selftest_record(uuid)
  is 'Bereinigt ausschließlich als [SELFTEST] gekennzeichnete Entscheidungen für den generischen Selbsttest-Cleanup; kein allgemeiner Löschweg.';

-- 3. Verzögerte Archivierung bleibt serverseitig und auditierbar.

create or replace function public.archive_decision_system(_decision_id uuid, _tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_decision public.task_decisions;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Diese Funktion ist nur für den internen Archiv-Job bestimmt.'
      using errcode = '42501';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = _decision_id
    and d.tenant_id = _tenant_id
  for update;

  if v_decision.id is null then
    raise exception 'Die Entscheidung gehört nicht zum gewählten Mandanten.' using errcode = '42501';
  end if;

  if v_decision.status not in ('open', 'active') then
    return jsonb_build_object(
      'decision_id', v_decision.id,
      'status', v_decision.status,
      'changed', false
    );
  end if;

  update public.task_decisions d
  set status = 'archived',
      archived_at = now(),
      archived_by = coalesce(auth.uid(), v_decision.created_by),
      updated_at = now()
  where d.id = _decision_id;

  return jsonb_build_object(
    'decision_id', _decision_id,
    'status', 'archived',
    'changed', true
  );
end;
$$;

alter function public.archive_decision_system(uuid, uuid) owner to postgres;
revoke all on function public.archive_decision_system(uuid, uuid) from public, anon, authenticated;
grant execute on function public.archive_decision_system(uuid, uuid) to service_role;

comment on function public.archive_decision_system(uuid, uuid)
  is 'Interne verzögerte Archivierung für den Service-Role-Job; nutzt die Statusregeln und den Lebenszyklus-Audit.';

-- 4. Aufbewahrung: nur freigegebene, nie verwendete archivierte Entscheidungen.

create or replace function public.purge_expired_decision_archive_internal(
  _tenant_id uuid,
  _user_id uuid,
  _limit integer default 100,
  _only_decision_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_days integer;
  v_cutoff timestamptz;
  v_limit integer := least(greatest(coalesce(_limit, 100), 1), 500);
  v_row record;
  v_deleted integer := 0;
  v_skipped integer := 0;
begin
  select s.auto_delete_after_days into v_days
  from public.decision_archive_settings s
  where s.tenant_id = _tenant_id
    and s.user_id = _user_id;

  if v_days is null then
    return jsonb_build_object(
      'deleted', 0,
      'skipped_protected', 0,
      'retention_days', null,
      'reason', 'no_retention_setting'
    );
  end if;

  v_days := least(greatest(v_days, 1), 3650);
  v_cutoff := now() - make_interval(days => v_days);

  select count(*)::integer into v_skipped
  from public.task_decisions d
  where d.tenant_id = _tenant_id
    and d.created_by = _user_id
    and d.status = 'archived'
    and d.archived_at is not null
    and d.archived_at <= v_cutoff
    and (_only_decision_id is null or d.id = _only_decision_id)
    and public.decision_delete_block_reason(d.id) is not null;

  for v_row in
    select d.id, d.archived_at, d.created_by
    from public.task_decisions d
    where d.tenant_id = _tenant_id
      and d.created_by = _user_id
      and d.status = 'archived'
      and d.archived_at is not null
      and d.archived_at <= v_cutoff
      and (_only_decision_id is null or d.id = _only_decision_id)
      and public.decision_delete_block_reason(d.id) is null
    order by d.archived_at asc, d.id asc
    limit v_limit
    for update
  loop
    insert into public.audit_log_entries (tenant_id, user_id, action, payload)
    values (
      _tenant_id,
      null,
      'decision.retention_purged',
      jsonb_build_object(
        'action', 'decision.retention_purged',
        'decision_id', v_row.id,
        'created_by', v_row.created_by,
        'archived_at', v_row.archived_at,
        'retention_days', v_days,
        'timestamp', now()
      )
    );

    delete from public.task_decisions d
    where d.id = v_row.id
      and d.tenant_id = _tenant_id
      and d.status = 'archived';

    v_deleted := v_deleted + 1;
  end loop;

  return jsonb_build_object(
    'deleted', v_deleted,
    'skipped_protected', v_skipped,
    'retention_days', v_days,
    'cutoff', v_cutoff
  );
end;
$$;

alter function public.purge_expired_decision_archive_internal(uuid, uuid, integer, uuid) owner to postgres;
revoke all on function public.purge_expired_decision_archive_internal(uuid, uuid, integer, uuid)
  from public, anon, authenticated;

create or replace function public.purge_expired_decision_archive(
  _tenant_id uuid,
  _user_id uuid,
  _limit integer default 100
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Diese Funktion ist nur für den internen Aufbewahrungs-Job bestimmt.'
      using errcode = '42501';
  end if;

  if _tenant_id is null or _user_id is null then
    raise exception 'Büro und Ersteller sind für die Aufbewahrung erforderlich.'
      using errcode = '22023';
  end if;

  return public.purge_expired_decision_archive_internal(_tenant_id, _user_id, _limit, null);
end;
$$;

alter function public.purge_expired_decision_archive(uuid, uuid, integer) owner to postgres;
revoke all on function public.purge_expired_decision_archive(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.purge_expired_decision_archive(uuid, uuid, integer) to service_role;

comment on function public.purge_expired_decision_archive(uuid, uuid, integer)
  is 'Service-Role-Aufbewahrung: löscht nur freigegebene, nie verwendete archivierte Entscheidungen nach auto_delete_after_days und auditiert jede Löschung.';

-- 5. Lebenszyklus-Audit.

create or replace function public.audit_decision_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_action text;
  v_row public.task_decisions;
begin
  if tg_op = 'INSERT' then
    v_action := 'decision.created';
    v_row := new;
  elsif tg_op = 'UPDATE' then
    if new.status = 'archived' and old.status is distinct from 'archived' then
      v_action := 'decision.archived';
    elsif old.status = 'archived' and new.status is distinct from 'archived' then
      v_action := 'decision.restored';
    elsif old.decided_at is null and new.decided_at is not null then
      v_action := 'decision.decided';
    elsif old.implementation_started_at is null and new.implementation_started_at is not null then
      v_action := 'decision.implemented';
    else
      return new;
    end if;
    v_row := new;
  else
    return coalesce(new, old);
  end if;

  begin
    insert into public.audit_log_entries (tenant_id, user_id, action, payload)
    values (
      v_row.tenant_id,
      auth.uid(),
      v_action,
      jsonb_build_object(
        'action', v_action,
        'decision_id', v_row.id,
        'created_by', v_row.created_by,
        'status', v_row.status,
        'archived_at', v_row.archived_at,
        'decided_at', v_row.decided_at,
        'implementation_started_at', v_row.implementation_started_at,
        'timestamp', now()
      )
    );
  exception when others then
    -- Ein Audit-Fehler darf den fachlichen Vorgang nicht verhindern; der
    -- Löschpfad schreibt sein Ereignis dagegen bewusst vor dem DELETE.
    raise warning 'Entscheidungs-Audit fehlgeschlagen: %', sqlerrm;
  end;

  return new;
end;
$$;

alter function public.audit_decision_lifecycle() owner to postgres;
revoke all on function public.audit_decision_lifecycle() from public, anon, authenticated;

drop trigger if exists trg_audit_decision_lifecycle on public.task_decisions;
create trigger trg_audit_decision_lifecycle
  after insert or update of status, decided_at, implementation_started_at
  on public.task_decisions
  for each row execute function public.audit_decision_lifecycle();

-- 6. Die automatische Archivierung beachtet die persönliche Einstellung.

create or replace function public.check_and_archive_decision(p_decision_id uuid)
returns void
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
declare
  total_participants integer;
  total_responses integer;
  open_questions integer;
  decision_status text;
  decision_title text;
  decision_creator uuid;
  decision_tenant uuid;
begin
  select status, title, created_by, tenant_id
    into decision_status, decision_title, decision_creator, decision_tenant
  from public.task_decisions
  where id = p_decision_id;

  if decision_status is null or decision_status not in ('active', 'open') then
    return;
  end if;

  -- Ohne eigene Einstellung gilt die bisherige Voreinstellung „automatisch“.
  if not coalesce((
    select s.auto_archive_on_completion
    from public.decision_archive_settings s
    where s.user_id = decision_creator
      and s.tenant_id = decision_tenant
  ), true) then
    return;
  end if;

  select count(*) into total_participants
  from public.task_decision_participants
  where decision_id = p_decision_id;

  select count(distinct participant_id) into total_responses
  from public.task_decision_responses
  where decision_id = p_decision_id;

  select count(*) into open_questions
  from (
    select distinct on (participant_id) participant_id, response_type, creator_response
    from public.task_decision_responses
    where decision_id = p_decision_id
    order by participant_id, created_at desc
  ) latest_responses
  where response_type = 'question' and creator_response is null;

  if total_participants > 0
     and total_participants = total_responses
     and open_questions = 0 then
    update public.task_decisions
    set status = 'archived', archived_at = now(), archived_by = decision_creator
    where id = p_decision_id and status in ('active', 'open');

    if decision_tenant is not null then
      perform public.create_notification(
        decision_creator,
        'task_decision_completed',
        'Entscheidung automatisch archiviert',
        left(
          'Die Entscheidung "' || coalesce(decision_title, '')
            || '" wurde automatisch archiviert.',
          240
        ),
        jsonb_build_object('decision_id', p_decision_id, 'tenant_id', decision_tenant),
        'low',
        decision_tenant
      );
    end if;
  end if;
end;
$$;

alter function public.check_and_archive_decision(uuid) owner to postgres;
revoke all on function public.check_and_archive_decision(uuid) from public, anon;
grant execute on function public.check_and_archive_decision(uuid) to authenticated, service_role;

-- 7. Selbsttest für Löschregel, Aufbewahrung und Audit.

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
