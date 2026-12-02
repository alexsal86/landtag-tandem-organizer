-- Trigger der Entscheidungen brauchen die Rechte ihres Owners.
--
-- Befund aus dem Selbsttest (Szenario decision-lifecycle, Schritte
-- "Teilnehmer (sich selbst) hinzufügen", "Status auf 'open'" und
-- "Archivieren"):
--   * set_decision_participant_token() setzt beim Ausstellen die Laufzeit über
--     decision_participant_token_lifetime(). Diese Hilfsfunktion ist bewusst
--     für public, anon und authenticated gesperrt.
--   * guard_decision_status_transition() prüft den Übergang über
--     decision_status_transition_allowed(). Auch diese Hilfsfunktion ist für
--     Clients gesperrt.
--   * Beide Triggerfunktionen liefen mit den Rechten der aufrufenden Person.
--     Ein direkter Insert in task_decision_participants oder ein direktes
--     Status-Update aus dem Client scheiterte deshalb mit
--     "42501 permission denied for function ...".
--
-- Die Trigger bleiben Datenbanklogik: Sie laufen jetzt als security definer
-- (Owner postgres, fest verdrahteter search_path), die geprüften
-- Hilfsfunktionen bleiben für Clients gesperrt. Die Triggerfunktionen selbst
-- bleiben für authenticated und service_role ausführbar, weil sie von deren
-- Anweisungen ausgelöst werden.

create or replace function public.set_decision_participant_token()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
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

alter function public.set_decision_participant_token() owner to postgres;
revoke all on function public.set_decision_participant_token() from public, anon;
grant execute on function public.set_decision_participant_token() to authenticated, service_role;

comment on function public.set_decision_participant_token()
  is 'Stellt Token und Laufzeit beim Anlegen einer Teilnehmerzeile; läuft als security definer, damit die Laufzeitprüfung nicht an Client-Rechten scheitert.';

create or replace function public.guard_decision_status_transition()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status not in ('open', 'active', 'archived') then
    raise exception 'Unbekannter Status für Entscheidungen: %', new.status using errcode = '22023';
  end if;

  if not public.decision_status_transition_allowed(old.status, new.status) then
    raise exception 'Dieser Statuswechsel ist für Entscheidungen nicht zulässig (% → %).',
      old.status, new.status using errcode = '22023';
  end if;

  return new;
end;
$$;

alter function public.guard_decision_status_transition() owner to postgres;
revoke all on function public.guard_decision_status_transition() from public, anon;
grant execute on function public.guard_decision_status_transition() to authenticated, service_role;

comment on function public.guard_decision_status_transition()
  is 'Prüft Statuswechsel über decision_status_transition_allowed; läuft als security definer, damit die Regel nicht an Client-Rechten scheitert.';
