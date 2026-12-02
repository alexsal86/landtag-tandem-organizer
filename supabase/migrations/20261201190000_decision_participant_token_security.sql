-- Teilnehmer-Token der Entscheidungen absichern.
--
-- Befund vor dieser Migration:
--  * Der Token in task_decision_participants war unbegrenzt gültig. Ein einmal
--    verschickter E-Mail-Link funktionierte dauerhaft, auch nach einem
--    Bürowechsel der Person oder nach dem Abschluss der Entscheidung.
--  * Es gab keinen Weg, einen Token zu widerrufen; nur das Löschen der
--    Teilnehmerzeile beendete den Zugriff.
--  * Fehlversuche wurden nicht gezählt. Ein veralteter oder geratener Link
--    konnte beliebig oft probiert werden.
--  * Die Antwortseite las Teilnehmerzeile und Antwortoptionen direkt über die
--    Tabellen (anon), statt den Token serverseitig prüfen zu lassen.
--
-- Diese Migration ergänzt:
--  1. Begrenzte Gültigkeit: token_expires_at (Standard 30 Tage, beim Ausstellen
--     gesetzt), token_last_used_at für den letzten erfolgreichen Schreibvorgang.
--  2. Widerruf und Neuaustellung: revoke_decision_participant_token und
--     issue_decision_participant_token (Ersteller oder Büroleitung).
--  3. Missbrauchsschutz: token_failed_attempts und token_locked_until; nach 10
--     ungültigen Versuchen ist der Token 15 Minuten gesperrt. Alle Fehlerfälle
--     melden denselben Text, damit sich Tokens nicht unterscheiden lassen.
--  4. Prüfung der aktuellen Büromitgliedschaft bei jedem Zugriff – auch beim
--     reinen Öffnen der Antwortseite über get_decision_response_invitation.
--  5. Kein anon-Zugriff mehr auf die Entscheidungstabellen; die Antwortseite
--     liest ausschließlich über die token-geprüfte Funktion.

alter table public.task_decision_participants
  add column if not exists token_expires_at timestamptz,
  add column if not exists token_revoked_at timestamptz,
  add column if not exists token_last_used_at timestamptz,
  add column if not exists token_failed_attempts integer not null default 0,
  add column if not exists token_locked_until timestamptz;

comment on column public.task_decision_participants.token_expires_at
  is 'Ablauf des Antwortlinks; wird beim Ausstellen und bei jeder Neuaustellung gesetzt.';
comment on column public.task_decision_participants.token_revoked_at
  is 'Gesetzt, wenn der Antwortlink widerrufen wurde; ein widerrufener Token wird nie automatisch wieder gültig.';
comment on column public.task_decision_participants.token_failed_attempts
  is 'Ungültige Zugriffe auf den Antwortlink seit der letzten erfolgreichen Antwort oder Neuaustellung.';
comment on column public.task_decision_participants.token_locked_until
  is 'Sperre nach zu vielen ungültigen Zugriffen; unabhängig von der restlichen Laufzeit.';

-- Bestehende Links bekommen ein frisches, begrenztes Fenster statt dauerhafter
-- Gültigkeit.
update public.task_decision_participants
set token_expires_at = now() + interval '30 days'
where token is not null
  and token_expires_at is null;

create or replace function public.decision_participant_token_lifetime()
returns interval
language sql
immutable
as $$ select interval '30 days'::interval $$;

alter function public.decision_participant_token_lifetime() owner to postgres;
revoke all on function public.decision_participant_token_lifetime() from public, anon, authenticated;

-- Beim Ausstellen eines Tokens werden Laufzeit, Widerruf und Zähler gesetzt.
create or replace function public.set_decision_participant_token()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.token is null then
    new.token := public.generate_decision_participant_token();
    new.token_expires_at := now() + public.decision_participant_token_lifetime();
    new.token_revoked_at := null;
    new.token_failed_attempts := 0;
    new.token_locked_until := null;
  elsif new.token_expires_at is null then
    new.token_expires_at := now() + public.decision_participant_token_lifetime();
  end if;
  return new;
end;
$$;

create or replace function public.decision_participant_id_for_token(_token text)
returns uuid
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select p.id
  from public.task_decision_participants p
  where p.token = _token
  limit 1;
$$;

-- Zustand eines Tokens: valid, unknown, revoked, locked, expired, closed oder
-- membership (Person gehört nicht mehr zum Büro der Entscheidung).
create or replace function public.decision_participant_token_state(
  _participant_id uuid,
  _token text
)
returns text
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_participant public.task_decision_participants;
  v_decision public.task_decisions;
begin
  if _participant_id is null or _token is null or btrim(_token) = '' then
    return 'unknown';
  end if;

  select p.* into v_participant
  from public.task_decision_participants p
  where p.id = _participant_id;

  if v_participant.id is null
     or v_participant.token is null
     or v_participant.token <> _token then
    return 'unknown';
  end if;

  if v_participant.token_revoked_at is not null then
    return 'revoked';
  end if;

  if v_participant.token_locked_until is not null
     and v_participant.token_locked_until > now() then
    return 'locked';
  end if;

  if v_participant.token_expires_at is null
     or v_participant.token_expires_at <= now() then
    return 'expired';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = v_participant.decision_id;

  if v_decision.id is null then
    return 'unknown';
  end if;

  if v_decision.status not in ('active', 'open')
     or v_decision.archived_at is not null then
    return 'closed';
  end if;

  if v_decision.tenant_id is not null
     and not public.is_tenant_member(v_decision.tenant_id, v_participant.user_id) then
    return 'membership';
  end if;

  return 'valid';
end;
$$;

create or replace function public.decision_token_register_failure(_participant_id uuid)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_attempts integer;
begin
  update public.task_decision_participants p
  set token_failed_attempts = p.token_failed_attempts + 1,
      token_locked_until = case
        when p.token_failed_attempts + 1 >= 10 then now() + interval '15 minutes'
        else p.token_locked_until
      end
  where p.id = _participant_id
  returning p.token_failed_attempts into v_attempts;

  return coalesce(v_attempts, 0);
end;
$$;

create or replace function public.decision_token_register_success(_participant_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  update public.task_decision_participants p
  set token_failed_attempts = 0,
      token_locked_until = null,
      token_last_used_at = now()
  where p.id = _participant_id;
end;
$$;

-- Einheitlicher Fehlertext: verrät nicht, ob ein Token unbekannt, abgelaufen,
-- widerrufen, gesperrt oder wegen fehlender Mitgliedschaft ungültig ist.
create or replace function public.decision_token_invalid_payload()
returns jsonb
language sql
immutable
as $$ select jsonb_build_object('ok', false, 'reason', 'invalid', 'message', 'Dieser Link ist ungültig oder abgelaufen.') $$;

-- Lesepfad der Antwortseite: prüft Token, Laufzeit, Widerruf, Sperre, Status
-- und die aktuelle Büromitgliedschaft, bevor Titel und Optionen herausgehen.
create or replace function public.get_decision_response_invitation(_token text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_participant_id uuid;
  v_state text;
  v_payload jsonb;
begin
  v_participant_id := public.decision_participant_id_for_token(_token);

  if v_participant_id is null then
    return public.decision_token_invalid_payload();
  end if;

  v_state := public.decision_participant_token_state(v_participant_id, _token);

  if v_state <> 'valid' then
    perform public.decision_token_register_failure(v_participant_id);
    return public.decision_token_invalid_payload();
  end if;

  select jsonb_build_object(
    'ok', true,
    'participant_id', p.id,
    'decision_id', d.id,
    'decision_title', d.title,
    'decision_description', d.description,
    'response_options', d.response_options,
    'response_deadline', d.response_deadline,
    'decision_status', d.status,
    'token_expires_at', p.token_expires_at,
    'participant_name', pr.display_name,
    'answered', r.id is not null,
    'response_type', r.response_type,
    'comment', r.comment
  )
  into v_payload
  from public.task_decision_participants p
  join public.task_decisions d on d.id = p.decision_id
  left join lateral (
    select resp.id, resp.response_type, resp.comment
    from public.task_decision_responses resp
    where resp.participant_id = p.id
      and resp.parent_response_id is null
    order by resp.created_at desc, resp.id desc
    limit 1
  ) r on true
  left join lateral (
    select prof.display_name
    from public.profiles prof
    where prof.user_id = p.user_id
    order by (prof.tenant_id = d.tenant_id) desc nulls last, prof.user_id
    limit 1
  ) pr on true
  where p.id = v_participant_id;

  return coalesce(v_payload, public.decision_token_invalid_payload());
end;
$$;

alter function public.get_decision_response_invitation(text) owner to postgres;
revoke all on function public.get_decision_response_invitation(text) from public;
grant execute on function public.get_decision_response_invitation(text) to anon, authenticated, service_role;

-- Schreibpfad über den Token: gleiche Prüfung vor dem zentralen Schreibvorgang.
-- Token-Fehler werden als Ergebnis gemeldet (nicht als Ausnahme), damit der
-- Fehlversuchszähler nicht mit der Transaktion zurückgerollt wird.
create or replace function public.respond_to_decision_with_token(
  _token text,
  _response_type text,
  _comment text default null,
  _source text default 'email'
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_participant public.task_decision_participants;
  v_state text;
  v_result jsonb;
  v_decision_title text;
  v_decision_tenant uuid;
  v_participant_name text;
begin
  if _token is null or btrim(_token) = '' then
    return public.decision_token_invalid_payload();
  end if;

  select p.* into v_participant
  from public.task_decision_participants p
  where p.token = _token;

  if v_participant.id is null then
    return public.decision_token_invalid_payload();
  end if;

  v_state := public.decision_participant_token_state(v_participant.id, _token);

  if v_state <> 'valid' then
    perform public.decision_token_register_failure(v_participant.id);
    return public.decision_token_invalid_payload();
  end if;

  v_result := public.decision_response_record(
    v_participant.decision_id,
    v_participant.id,
    _response_type,
    _comment,
    coalesce(nullif(btrim(coalesce(_source, '')), ''), 'email')
  );

  perform public.decision_token_register_success(v_participant.id);

  select d.title, d.tenant_id into v_decision_title, v_decision_tenant
  from public.task_decisions d
  where d.id = v_participant.decision_id;

  select pr.display_name into v_participant_name
  from public.profiles pr
  where pr.user_id = v_participant.user_id
  order by (pr.tenant_id = v_decision_tenant) desc nulls last, pr.user_id
  limit 1;

  return v_result || jsonb_build_object(
    'ok', true,
    'token_expires_at', v_participant.token_expires_at,
    'decision_title', v_decision_title,
    'participant_name', coalesce(v_participant_name, 'Ein Teammitglied')
  );
end;
$$;

alter function public.respond_to_decision_with_token(text, text, text, text) owner to postgres;
revoke all on function public.respond_to_decision_with_token(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.respond_to_decision_with_token(text, text, text, text) to service_role;

comment on function public.respond_to_decision_with_token(text, text, text, text)
  is 'Abstimmung über den Teilnehmer-Token; prüft Laufzeit, Widerruf, Sperre und aktuelle Büromitgliedschaft. Nur für service_role.';

-- Widerruf: danach ist der Link sofort ungültig, auch wenn er noch nicht
-- abgelaufen ist. Nur der Ersteller der Entscheidung oder die Büroleitung.
create or replace function public.revoke_decision_participant_token(_participant_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_participant public.task_decision_participants;
  v_decision public.task_decisions;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  select p.* into v_participant
  from public.task_decision_participants p
  where p.id = _participant_id;

  if v_participant.id is null then
    raise exception 'Diese Teilnehmerzeile existiert nicht.' using errcode = '22023';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = v_participant.decision_id;

  if v_decision.id is null then
    raise exception 'Diese Entscheidung existiert nicht.' using errcode = '22023';
  end if;

  if not (v_decision.created_by = auth.uid()
          or public.is_tenant_config_admin(v_decision.tenant_id)) then
    raise exception 'Nur der Ersteller oder die Büroleitung darf Antwortlinks widerrufen.' using errcode = '42501';
  end if;

  update public.task_decision_participants p
  set token_revoked_at = now(),
      token_locked_until = null,
      token_failed_attempts = 0
  where p.id = _participant_id;

  return now();
end;
$$;

alter function public.revoke_decision_participant_token(uuid) owner to postgres;
revoke all on function public.revoke_decision_participant_token(uuid) from public, anon;
grant execute on function public.revoke_decision_participant_token(uuid) to authenticated, service_role;

-- Neuaustellung: neuer Token mit frischer Laufzeit, hebt Widerruf und Sperre auf.
-- Eine Obergrenze verhindert dauerhaft gültige Links.
create or replace function public.issue_decision_participant_token(
  _participant_id uuid,
  _valid_for interval default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_participant public.task_decision_participants;
  v_decision public.task_decisions;
  v_lifetime interval := coalesce(_valid_for, public.decision_participant_token_lifetime());
  v_token text;
  v_expires_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  if v_lifetime <= interval '0' or v_lifetime > interval '90 days' then
    raise exception 'Die Gültigkeitsdauer muss zwischen einer Sekunde und 90 Tagen liegen.' using errcode = '22023';
  end if;

  select p.* into v_participant
  from public.task_decision_participants p
  where p.id = _participant_id;

  if v_participant.id is null then
    raise exception 'Diese Teilnehmerzeile existiert nicht.' using errcode = '22023';
  end if;

  select d.* into v_decision
  from public.task_decisions d
  where d.id = v_participant.decision_id;

  if v_decision.id is null then
    raise exception 'Diese Entscheidung existiert nicht.' using errcode = '22023';
  end if;

  if not (v_decision.created_by = auth.uid()
          or public.is_tenant_config_admin(v_decision.tenant_id)) then
    raise exception 'Nur der Ersteller oder die Büroleitung darf Antwortlinks ausstellen.' using errcode = '42501';
  end if;

  if v_decision.status not in ('active', 'open') or v_decision.archived_at is not null then
    raise exception 'Für eine abgeschlossene Entscheidung werden keine Antwortlinks ausgestellt.' using errcode = '22023';
  end if;

  update public.task_decision_participants p
  set token = public.generate_decision_participant_token(),
      token_expires_at = now() + v_lifetime,
      token_revoked_at = null,
      token_failed_attempts = 0,
      token_locked_until = null
  where p.id = _participant_id
  returning p.token, p.token_expires_at into v_token, v_expires_at;

  return jsonb_build_object(
    'participant_id', _participant_id,
    'token', v_token,
    'expires_at', v_expires_at
  );
end;
$$;

alter function public.issue_decision_participant_token(uuid, interval) owner to postgres;
revoke all on function public.issue_decision_participant_token(uuid, interval) from public, anon;
grant execute on function public.issue_decision_participant_token(uuid, interval) to authenticated, service_role;

-- Beim (erneuten) Versand: abgelaufene oder bald ablaufende Links bekommen eine
-- frische Laufzeit; ein widerrufener Link bleibt widerrufen und wird nicht
-- versendet.
create or replace function public.ensure_decision_participant_token(_participant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_participant public.task_decision_participants;
begin
  select p.* into v_participant
  from public.task_decision_participants p
  where p.id = _participant_id;

  if v_participant.id is null then
    raise exception 'Diese Teilnehmerzeile existiert nicht.' using errcode = '22023';
  end if;

  if v_participant.token_revoked_at is not null then
    return jsonb_build_object('revoked', true, 'token', null, 'expires_at', null);
  end if;

  if v_participant.token is null then
    update public.task_decision_participants p
    set token = public.generate_decision_participant_token(),
        token_expires_at = now() + public.decision_participant_token_lifetime(),
        token_failed_attempts = 0,
        token_locked_until = null
    where p.id = _participant_id
    returning p.token, p.token_expires_at into v_participant.token, v_participant.token_expires_at;
  elsif v_participant.token_expires_at is null
        or v_participant.token_expires_at < now() + interval '1 day' then
    update public.task_decision_participants p
    set token_expires_at = now() + public.decision_participant_token_lifetime(),
        token_failed_attempts = 0,
        token_locked_until = null
    where p.id = _participant_id
    returning p.token_expires_at into v_participant.token_expires_at;
  end if;

  return jsonb_build_object(
    'revoked', false,
    'token', v_participant.token,
    'expires_at', v_participant.token_expires_at
  );
end;
$$;

alter function public.ensure_decision_participant_token(uuid) owner to postgres;
revoke all on function public.ensure_decision_participant_token(uuid)
  from public, anon, authenticated;
grant execute on function public.ensure_decision_participant_token(uuid) to service_role;

-- Kein anon-Zugriff mehr auf Teilnehmer und Entscheidungen: die Antwortseite
-- liest ausschließlich über get_decision_response_invitation.
revoke all on table public.task_decision_participants from anon;
revoke all on table public.task_decisions from anon;

-- Selbsttest: Laufzeit, Widerruf, Neuaustellung, Sperre, Mitgliedschaft und der
-- gemeinsame Fehlertext.
create or replace function public.decision_token_security_selftest(p_tenant uuid)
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
  v_token text;
  v_invite jsonb;
  v_vote jsonb;
  v_issued jsonb;
  v_expired_rejected boolean := false;
  v_revoked_rejected boolean := false;
  v_locked_rejected boolean := false;
  v_membership_rejected boolean := false;
  v_unknown_rejected boolean := false;
  v_messages_equal boolean := false;
  v_expired_message text;
  v_revoked_message text;
  v_rotated_valid boolean := false;
  v_last_used_set boolean := false;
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
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Token-Sicherheit nicht prüfbar.');
  end if;

  begin
    insert into public.task_decisions (title, description, status, created_by, tenant_id, response_options)
    values ('[SELFTEST] Token-Sicherheit', '[SELFTEST]', 'open', v_actor, p_tenant,
            '[{"key":"yes","label":"Ja"},{"key":"no","label":"Nein"}]'::jsonb)
    returning id into v_decision;

    insert into public.task_decision_participants (decision_id, user_id)
    values (v_decision, v_other)
    returning id, token into v_participant, v_token;

    -- Gültiger Link liefert Titel und Optionen.
    v_invite := public.get_decision_response_invitation(v_token);
    if coalesce((v_invite->>'ok')::boolean, false) is not true
       or v_invite->>'decision_title' <> '[SELFTEST] Token-Sicherheit'
       or jsonb_array_length(coalesce(v_invite->'response_options', '[]'::jsonb)) <> 2 then
      raise exception 'Gültiger Antwortlink wurde nicht geliefert: %', v_invite;
    end if;

    if v_invite->>'token_expires_at' is null then
      raise exception 'Antwortlink hat keine Laufzeit.';
    end if;

    -- Abgelaufen: Zugriff wird abgelehnt und gezählt.
    update public.task_decision_participants
    set token_expires_at = now() - interval '1 minute'
    where id = v_participant;
    v_invite := public.get_decision_response_invitation(v_token);
    v_expired_rejected := coalesce((v_invite->>'ok')::boolean, true) is false;
    v_expired_message := v_invite->>'message';

    -- Widerruf: sofort ungültig, gleicher Fehlertext, Zähler läuft weiter.
    update public.task_decision_participants
    set token_expires_at = now() + interval '1 day'
    where id = v_participant;
    perform public.revoke_decision_participant_token(v_participant);
    v_invite := public.get_decision_response_invitation(v_token);
    v_revoked_rejected := coalesce((v_invite->>'ok')::boolean, true) is false;
    v_revoked_message := v_invite->>'message';

    -- Unbekannter Token: kein Hinweis auf Existenz.
    v_invite := public.get_decision_response_invitation(repeat('f', 64));
    v_unknown_rejected := coalesce((v_invite->>'ok')::boolean, true) is false;

    v_messages_equal := v_expired_message is not null
      and v_expired_message = v_revoked_message
      and v_revoked_message = (v_invite->>'message');

    -- Neuaustellung hebt den Widerruf auf.
    v_issued := public.issue_decision_participant_token(v_participant, interval '2 days');
    v_token := v_issued->>'token';
    v_invite := public.get_decision_response_invitation(v_token);
    v_rotated_valid := coalesce((v_invite->>'ok')::boolean, false);

    -- Sperre nach zehn Fehlversuchen, auch bei sonst gültigem Link.
    update public.task_decision_participants
    set token_failed_attempts = 9,
        token_locked_until = null,
        token_expires_at = now() - interval '1 minute'
    where id = v_participant;
    v_invite := public.get_decision_response_invitation(v_token);
    update public.task_decision_participants
    set token_expires_at = now() + interval '1 day'
    where id = v_participant;
    v_invite := public.get_decision_response_invitation(v_token);
    v_locked_rejected := coalesce((v_invite->>'ok')::boolean, true) is false;

    -- Mitgliedschaft: Person gehört nicht mehr zum Büro der Entscheidung.
    perform public.issue_decision_participant_token(v_participant, interval '1 day');
    update public.task_decision_participants
    set user_id = gen_random_uuid(),
        token_locked_until = null,
        token_failed_attempts = 0
    where id = v_participant;
    v_invite := public.get_decision_response_invitation(
      (select p.token from public.task_decision_participants p where p.id = v_participant)
    );
    v_membership_rejected := coalesce((v_invite->>'ok')::boolean, true) is false;

    -- Wieder gültig: Abstimmung über den Token setzt den Nutzungszeitpunkt.
    update public.task_decision_participants
    set user_id = v_other,
        token_locked_until = null,
        token_failed_attempts = 0
    where id = v_participant;
    v_token := (select p.token from public.task_decision_participants p where p.id = v_participant);
    v_vote := public.respond_to_decision_with_token(v_token, 'yes', null, 'email');
    if coalesce((v_vote->>'ok')::boolean, false) is not true then
      raise exception 'Abstimmung mit gültigem Token abgelehnt: %', v_vote;
    end if;

    select p.token_last_used_at is not null into v_last_used_set
    from public.task_decision_participants p where p.id = v_participant;

    delete from public.task_decision_responses where decision_id = v_decision;
    delete from public.task_decision_participants where decision_id = v_decision;
    delete from public.task_decisions where id = v_decision;
  exception when others then
    return jsonb_build_object('ok', false, 'message', SQLERRM);
  end;

  return jsonb_build_object(
    'ok', v_expired_rejected and v_revoked_rejected and v_locked_rejected
      and v_membership_rejected and v_unknown_rejected and v_messages_equal
      and v_rotated_valid and v_last_used_set,
    'checks', jsonb_build_object(
      'expired_rejected', v_expired_rejected,
      'revoked_rejected', v_revoked_rejected,
      'locked_rejected', v_locked_rejected,
      'membership_rejected', v_membership_rejected,
      'unknown_rejected', v_unknown_rejected,
      'messages_equal', v_messages_equal,
      'rotated_token_valid', v_rotated_valid,
      'last_used_set', v_last_used_set
    )
  );
end;
$$;

alter function public.decision_token_security_selftest(uuid) owner to postgres;
revoke all on function public.decision_token_security_selftest(uuid) from public, anon;
grant execute on function public.decision_token_security_selftest(uuid) to authenticated;
