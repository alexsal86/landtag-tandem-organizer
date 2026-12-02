-- Sicherheitsprüfung der Entscheidungen: Mandantengrenzen, RLS, RPC-Rechte,
-- Storage und öffentliche Endpunkte.
--
-- Befund vor dieser Migration:
--  * can_access_decision prüfte nur Ersteller, Teilnahme oder visible_to_all,
--    aber nie die Mandantenmitgliedschaft. Kommentare, Themen, Reaktions- und
--    Verlaufs-Policies hängen allein daran: Ein Mitglied eines anderen Mandanten
--    konnte Kommentare einer visible_to_all-Entscheidung lesen, und ehemalige
--    Mitglieder behielten Zugriff.
--  * user_can_access_task_decision prüfte die Mitgliedschaft nur im
--    visible_to_all-Zweig. Eine Teilnehmerzeile (auch aus einem anderen Mandanten)
--    genügte für Anhänge, Teilnehmerliste und Antworten.
--  * Die INSERT-Policy auf task_decisions verlangte nur einen Mandanten, nicht
--    created_by = auth.uid(); der Ersteller ließ sich fälschen.
--  * Die INSERT-Policy auf task_decision_participants nahm jede beliebige
--    user_id an, ohne Zugehörigkeit zum Mandanten der Entscheidung.
--  * Die Storage-Policy für decision-attachments gab jedem aktiven
--    Büromitglied jedes Anhangsdokument – unabhängig von Teilnahme oder
--    Sichtbarkeit.
--  * get_my_work_decisions war für anon freigegeben und nahm eine beliebige
--    p_user_id an; die Entscheidungstabellen hatten anon-Tabellenrechte.
--
-- Diese Migration zieht die Grenzen nach:
--  1. can_access_decision und user_can_access_task_decision verlangen eine
--     aktive Mitgliedschaft im Mandanten der Entscheidung.
--  2. task_decisions-INSERT verlangt created_by = auth.uid(); die Teilnehmer-
--     und Antwort-Policies verlangen aktive Mitgliedschaft der eingetragenen
--     Person bzw. des zugreifenden Kontos.
--  3. Die Storage-Lesepolicy folgt der Entscheidungs-Sichtbarkeit
--     (Ersteller, Teilnahme oder visible_to_all) statt „alle im Büro".
--  4. get_my_work_decisions prüft p_user_id gegen auth.uid() (Service-Role
--     ausgenommen) und ist für anon gesperrt; die Entscheidungstabellen und der
--     Token-Trigger verlieren ihre anon-Rechte.
--  5. decision_security_boundaries_selftest prüft die Grenzen und die Rechte.


-- 1. Zugriffshelfer: aktive Mitgliedschaft im Mandanten der Entscheidung ist Pflicht.
create or replace function public.can_access_decision(p_decision_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.task_decisions td
    where td.id = p_decision_id
      and p_user_id is not null
      and public.is_tenant_member(td.tenant_id, p_user_id)
      and (
        td.created_by = p_user_id
        or td.visible_to_all = true
        or exists (
          select 1 from public.task_decision_participants tdp
          where tdp.decision_id = td.id and tdp.user_id = p_user_id
        )
      )
  );
$$;

revoke all on function public.can_access_decision(uuid, uuid) from public;
grant execute on function public.can_access_decision(uuid, uuid) to authenticated, service_role;

create or replace function public.user_can_access_task_decision(_decision_id uuid, _user_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if _user_id is null then
    return false;
  end if;

  -- Mandantengrenze: ohne aktive Mitgliedschaft im Mandanten der Entscheidung
  -- gibt es keinen Zugriff, auch nicht als Ersteller, Teilnehmer oder Aufgabeninhaber.
  if not exists (
    select 1 from public.task_decisions td
    where td.id = _decision_id
      and public.is_tenant_member(td.tenant_id, _user_id)
  ) then
    return false;
  end if;

  if exists (
    select 1 from public.task_decisions
    where id = _decision_id and created_by = _user_id
  ) then
    return true;
  end if;

  if exists (
    select 1 from public.task_decision_participants
    where decision_id = _decision_id and user_id = _user_id
  ) then
    return true;
  end if;

  if exists (
    select 1 from public.task_decisions td
    join public.tasks t on t.id = td.task_id
    where td.id = _decision_id and t.user_id = _user_id
  ) then
    return true;
  end if;

  if exists (
    select 1 from public.task_decisions td
    where td.id = _decision_id and td.visible_to_all = true
  ) then
    return true;
  end if;

  return false;
end;
$$;

revoke all on function public.user_can_access_task_decision(uuid, uuid) from public;
grant execute on function public.user_can_access_task_decision(uuid, uuid) to authenticated, service_role;

-- 2. Schreibgrenzen: Ersteller nicht fälschbar, Teilnehmer nur aus dem Büro.
drop policy if exists "Users can create decisions in their tenant" on public.task_decisions;
create policy "Users can create decisions in their tenant"
on public.task_decisions
for insert
to authenticated
with check (
  tenant_id = any (public.get_user_tenant_ids(auth.uid()))
  and created_by = auth.uid()
);

drop policy if exists "Users can create participants for their decisions" on public.task_decision_participants;
create policy "Users can create participants for their decisions"
on public.task_decision_participants
for insert
to authenticated
with check (
  exists (
    select 1 from public.task_decisions td
    where td.id = task_decision_participants.decision_id
      and td.created_by = auth.uid()
      and public.is_tenant_member(td.tenant_id, task_decision_participants.user_id)
  )
);

drop policy if exists "Users can update participants for their decisions" on public.task_decision_participants;
create policy "Users can update participants for their decisions"
on public.task_decision_participants
for update
to authenticated
using (
  exists (
    select 1 from public.task_decisions td
    where td.id = task_decision_participants.decision_id
      and td.created_by = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.task_decisions td
    where td.id = task_decision_participants.decision_id
      and td.created_by = auth.uid()
      and public.is_tenant_member(td.tenant_id, task_decision_participants.user_id)
  )
);

-- Antworten: Lesen, Anlegen und Ändern nur für Mitglieder des Mandanten.
drop policy if exists "Users can view responses for accessible decisions" on public.task_decision_responses;
create policy "Users can view responses for accessible decisions"
on public.task_decision_responses
for select
to authenticated
using (
  exists (
    select 1 from public.task_decisions td
    where td.id = task_decision_responses.decision_id
      and public.is_tenant_member(td.tenant_id, auth.uid())
      and (
        td.created_by = auth.uid()
        or td.visible_to_all = true
        or exists (
          select 1 from public.task_decision_participants tdp
          where tdp.decision_id = td.id and tdp.user_id = auth.uid()
        )
      )
  )
);

drop policy if exists "Participants can create their responses" on public.task_decision_responses;
create policy "Participants can create their responses"
on public.task_decision_responses
for insert
to authenticated
with check (
  exists (
    select 1
    from public.task_decision_participants tdp
    join public.task_decisions td on td.id = tdp.decision_id
    where tdp.id = task_decision_responses.participant_id
      and tdp.user_id = auth.uid()
      and public.is_tenant_member(td.tenant_id, auth.uid())
  )
);

drop policy if exists "Participants and creators can update responses" on public.task_decision_responses;
create policy "Participants and creators can update responses"
on public.task_decision_responses
for update
to authenticated
using (
  exists (
    select 1
    from public.task_decision_participants tdp
    join public.task_decisions td on td.id = tdp.decision_id
    where tdp.id = task_decision_responses.participant_id
      and public.is_tenant_member(td.tenant_id, auth.uid())
      and (tdp.user_id = auth.uid() or td.created_by = auth.uid())
  )
)
with check (
  exists (
    select 1
    from public.task_decision_participants tdp
    join public.task_decisions td on td.id = tdp.decision_id
    where tdp.id = task_decision_responses.participant_id
      and public.is_tenant_member(td.tenant_id, auth.uid())
      and (tdp.user_id = auth.uid() or td.created_by = auth.uid())
  )
);

-- Verlauf: Lesen nur im Mandanten, Schreiben ausschließlich über den Trigger.
drop policy if exists "Users can view history of their decisions" on public.task_decision_response_history;
create policy "Users can view history of their decisions"
on public.task_decision_response_history
for select
to authenticated
using (
  exists (
    select 1
    from public.task_decision_participants tdp
    join public.task_decisions td on td.id = tdp.decision_id
    where tdp.id = task_decision_response_history.participant_id
      and tdp.user_id = auth.uid()
      and public.is_tenant_member(td.tenant_id, auth.uid())
  )
  or exists (
    select 1 from public.task_decisions td
    where td.id = task_decision_response_history.decision_id
      and td.created_by = auth.uid()
      and public.is_tenant_member(td.tenant_id, auth.uid())
  )
);

-- Der Verlauf wird vom Antwort-Trigger (Security Definer) geschrieben; direkte
-- Einfügungen könnten den Audit-Verlauf fälschen.
revoke insert, update, delete on table public.task_decision_response_history from authenticated;

-- 3. Storage: Anhänge folgen der Entscheidungs-Sichtbarkeit, nicht „alle im Büro".
drop policy if exists "Users can view decision attachments they have access to" on storage.objects;
create policy "Decision members read attachments of accessible decisions"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'decision-attachments'
  and auth.uid() is not null
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (
      select 1
      from public.task_decision_attachments tda
      join public.task_decisions td on td.id = tda.decision_id
      where tda.file_path = objects.name
        and public.is_tenant_member(td.tenant_id, auth.uid())
        and (
          td.created_by = auth.uid()
          or td.visible_to_all = true
          or exists (
            select 1 from public.task_decision_participants tdp
            where tdp.decision_id = td.id and tdp.user_id = auth.uid()
          )
        )
    )
  )
);

-- 4. Lesefunktion nur für die eigene Sicht (Service-Role bleibt ausgenommen).
CREATE OR REPLACE FUNCTION "public"."get_my_work_decisions"("p_user_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_result JSONB;
BEGIN
  -- Nur die eigene Sicht; der Service-Role-Worker darf gezielt für andere lesen.
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;
  if p_user_id is distinct from auth.uid()
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Nur die eigenen Entscheidungen dürfen gelesen werden.' using errcode = '42501';
  end if;

  WITH relevant_decisions AS (
    -- Als Teilnehmer
    SELECT
      d.id,
      d.title,
      d.description,
      d.response_deadline,
      d.status,
      d.created_at,
      d.created_by,
      d.visible_to_all,
      d.response_options,
      d.priority,
      d.letter_id,
      d.appointment_request_title,
      d.appointment_request_start,
      d.appointment_request_location,
      d.appointment_request_requester,
      d.appointment_request_target_user,
      d.appointment_id,
      tdp.id    AS participant_id,
      TRUE      AS is_participant,
      (d.created_by = p_user_id) AS is_creator,
      FALSE     AS is_public
    FROM task_decision_participants tdp
    JOIN task_decisions d ON d.id = tdp.decision_id
    WHERE tdp.user_id = p_user_id
      AND d.status IN ('active', 'open')
      AND (d.tenant_id IS NULL OR public.is_tenant_member(d.tenant_id, p_user_id))

    UNION

    -- Als Ersteller
    SELECT
      d.id, d.title, d.description, d.response_deadline, d.status,
      d.created_at, d.created_by, d.visible_to_all, d.response_options, d.priority,
      d.letter_id, d.appointment_request_title, d.appointment_request_start,
      d.appointment_request_location, d.appointment_request_requester,
      d.appointment_request_target_user, d.appointment_id,
      NULL::UUID AS participant_id,
      FALSE      AS is_participant,
      TRUE       AS is_creator,
      FALSE      AS is_public
    FROM task_decisions d
    WHERE d.created_by = p_user_id
      AND d.status IN ('active', 'open')
      AND (d.tenant_id IS NULL OR public.is_tenant_member(d.tenant_id, p_user_id))

    UNION

    -- Öffentlich sichtbare (visible_to_all)
    SELECT
      d.id, d.title, d.description, d.response_deadline, d.status,
      d.created_at, d.created_by, d.visible_to_all, d.response_options, d.priority,
      d.letter_id, d.appointment_request_title, d.appointment_request_start,
      d.appointment_request_location, d.appointment_request_requester,
      d.appointment_request_target_user, d.appointment_id,
      NULL::UUID AS participant_id,
      FALSE      AS is_participant,
      FALSE      AS is_creator,
      TRUE       AS is_public
    FROM task_decisions d
    WHERE d.visible_to_all = TRUE
      AND d.status IN ('active', 'open')
      AND d.tenant_id IS NOT NULL
      AND public.is_tenant_member(d.tenant_id, p_user_id)
      AND d.created_by != p_user_id
  ),

  decision_ids AS (
    SELECT DISTINCT id FROM relevant_decisions
  ),

  attachments_agg AS (
    SELECT
      tda.decision_id,
      jsonb_agg(jsonb_build_object(
        'id', tda.id,
        'file_name', tda.file_name,
        'file_path', tda.file_path
      )) AS attachments
    FROM task_decision_attachments tda
    WHERE tda.decision_id IN (SELECT id FROM decision_ids)
    GROUP BY tda.decision_id
  ),

  responses_agg AS (
    SELECT
      tdr.participant_id,
      jsonb_agg(jsonb_build_object(
        'id', tdr.id,
        'response_type', tdr.response_type,
        'comment', tdr.comment,
        'creator_response', tdr.creator_response,
        'parent_response_id', tdr.parent_response_id,
        'created_at', tdr.created_at,
        'updated_at', tdr.updated_at
      ) ORDER BY tdr.created_at) AS responses
    FROM task_decision_responses tdr
    WHERE tdr.participant_id IN (
      SELECT id FROM task_decision_participants WHERE decision_id IN (SELECT id FROM decision_ids)
    )
    GROUP BY tdr.participant_id
  ),

  participants_agg AS (
    SELECT
      tdp.decision_id,
      jsonb_agg(jsonb_build_object(
        'id', tdp.id,
        'user_id', tdp.user_id,
        'task_decision_responses', COALESCE(ra.responses, '[]'::jsonb)
      )) AS participants
    FROM task_decision_participants tdp
    LEFT JOIN responses_agg ra ON ra.participant_id = tdp.id
    WHERE tdp.decision_id IN (SELECT id FROM decision_ids)
    GROUP BY tdp.decision_id
  ),

  topics_agg AS (
    SELECT decision_id, jsonb_agg(topic_id) AS topics
    FROM task_decision_topics
    WHERE decision_id IN (SELECT id FROM decision_ids)
    GROUP BY decision_id
  ),

  relevant_user_ids AS (
    SELECT DISTINCT tdp.user_id
    FROM task_decision_participants tdp
    WHERE tdp.decision_id IN (SELECT id FROM decision_ids)
    UNION
    SELECT DISTINCT created_by FROM relevant_decisions
  ),

  profiles_agg AS (
    SELECT p.user_id, p.display_name, p.badge_color, p.avatar_url
    FROM profiles p
    WHERE p.user_id IN (SELECT user_id FROM relevant_user_ids)
  )

  SELECT jsonb_build_object(
    'decisions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id',                rd.id,
        'title',             rd.title,
        'description',       rd.description,
        'response_deadline', rd.response_deadline,
        'status',            rd.status,
        'created_at',        rd.created_at,
        'created_by',        rd.created_by,
        'visible_to_all',    rd.visible_to_all,
        'response_options',  rd.response_options,
        'priority',          rd.priority,
        'letter_id',         rd.letter_id,
        'appointment_request_title',    rd.appointment_request_title,
        'appointment_request_start',    rd.appointment_request_start,
        'appointment_request_location', rd.appointment_request_location,
        'appointment_request_requester', rd.appointment_request_requester,
        'appointment_request_target_user', rd.appointment_request_target_user,
        'appointment_id',               rd.appointment_id,
        'participant_id',    rd.participant_id,
        'is_participant',    rd.is_participant,
        'is_creator',        rd.is_creator,
        'is_public',         rd.is_public,
        'task_decision_attachments',  COALESCE(aa.attachments, '[]'::jsonb),
        'task_decision_participants', COALESCE(pa.participants, '[]'::jsonb),
        'topic_ids',                  COALESCE(ta.topics, '[]'::jsonb)
      ))
      FROM relevant_decisions rd
      LEFT JOIN attachments_agg  aa ON aa.decision_id = rd.id
      LEFT JOIN participants_agg pa ON pa.decision_id = rd.id
      LEFT JOIN topics_agg       ta ON ta.decision_id = rd.id
    ), '[]'::jsonb),
    'profiles', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id',      pa.user_id,
        'display_name', pa.display_name,
        'badge_color',  pa.badge_color,
        'avatar_url',   pa.avatar_url
      ))
      FROM profiles_agg pa
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN COALESCE(v_result, '{"decisions": [], "profiles": []}'::jsonb);
END;
$$;

revoke all on function public.get_my_work_decisions(uuid) from public, anon;
grant execute on function public.get_my_work_decisions(uuid) to authenticated, service_role;

-- 5. anon verliert Tabellen- und Triggerrechte im Entscheidungsbereich.
revoke all on table public.task_decisions from anon;
revoke all on table public.task_decision_participants from anon;
revoke all on table public.task_decision_responses from anon;
revoke all on table public.task_decision_comments from anon;
revoke all on table public.task_decision_comment_reactions from anon;
revoke all on table public.task_decision_attachments from anon;
revoke all on table public.task_decision_topics from anon;
revoke all on table public.task_decision_response_history from anon;
revoke all on table public.task_decision_vote_effects from anon;
revoke all on function public.set_decision_participant_token() from anon;

-- 6. Selbsttest der Grenzen und Rechte.
create or replace function public.decision_security_boundaries_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_other uuid;
  v_outsider uuid := gen_random_uuid();
  v_decision uuid;
  v_public_decision uuid;
  v_participant uuid;
  v_self_guard_rejected boolean := false;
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
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Mandantengrenzen nicht prüfbar.');
  end if;

  insert into public.task_decisions (tenant_id, created_by, title, description, visible_to_all)
  values (p_tenant, v_actor, 'Selbsttest Mandantengrenze', 'Prüft Teilnahme und Sichtbarkeit.', false)
  returning id into v_decision;

  insert into public.task_decision_participants (decision_id, user_id)
  values (v_decision, v_other)
  returning id into v_participant;

  insert into public.task_decisions (tenant_id, created_by, title, description, visible_to_all)
  values (p_tenant, v_actor, 'Selbsttest Sichtbarkeit', 'Prüft visible_to_all über Mandanten.', true)
  returning id into v_public_decision;

  begin
    perform public.get_my_work_decisions(v_other);
  exception when insufficient_privilege then
    v_self_guard_rejected := true;
  end;

  v_checks := jsonb_build_object(
    'participant_in_tenant', public.can_access_decision(v_decision, v_other),
    'outsider_denied_participant_decision', not public.can_access_decision(v_decision, v_outsider),
    'outsider_denied_visible_decision', not public.can_access_decision(v_public_decision, v_outsider),
    'outsider_denied_helper', not public.user_can_access_task_decision(v_decision, v_outsider),
    'own_view_guard', v_self_guard_rejected,
    'anon_rpc_revoked', not has_function_privilege('anon', 'public.get_my_work_decisions(uuid)', 'EXECUTE'),
    'anon_decisions_revoked', not has_table_privilege('anon', 'public.task_decisions', 'SELECT'),
    'anon_participants_revoked', not has_table_privilege('anon', 'public.task_decision_participants', 'SELECT'),
    'anon_responses_revoked', not has_table_privilege('anon', 'public.task_decision_responses', 'SELECT'),
    'anon_token_rpc_revoked', not has_function_privilege('anon', 'public.respond_to_decision_with_token(text,text,text,text)', 'EXECUTE'),
    'history_write_revoked', not (has_table_privilege('authenticated', 'public.task_decision_response_history', 'INSERT')
      or has_table_privilege('authenticated', 'public.task_decision_response_history', 'UPDATE')
      or has_table_privilege('authenticated', 'public.task_decision_response_history', 'DELETE')),
    'invitation_rpc_public', has_function_privilege('anon', 'public.get_decision_response_invitation(text)', 'EXECUTE'),
    'storage_policy_scoped', exists (
      select 1 from pg_policies
      where schemaname = 'storage' and tablename = 'objects'
        and policyname = 'Decision members read attachments of accessible decisions'
    ),
    'storage_legacy_policy_removed', not exists (
      select 1 from pg_policies
      where schemaname = 'storage' and tablename = 'objects'
        and policyname = 'Users can view decision attachments they have access to'
    )
  );

  delete from public.task_decision_participants where decision_id in (v_decision, v_public_decision);
  delete from public.task_decisions where id in (v_decision, v_public_decision);

  return jsonb_build_object(
    'ok', not exists (
      select 1 from jsonb_each_text(v_checks) c where c.value <> 'true'
    ),
    'checks', v_checks
  );
end;
$$;

revoke all on function public.decision_security_boundaries_selftest(uuid) from public;
grant execute on function public.decision_security_boundaries_selftest(uuid) to authenticated, service_role;
