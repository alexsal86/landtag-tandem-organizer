-- Selbsttest „Entscheidungs-E-Mail: verspäteter Versand wird abgewiesen“
-- (Szenario notification-inbox) meldet
--   Code 42501 · permission denied for function
--   decision_notification_email_claim_token_selftest
--
-- Ursache: 20261202520000 hat die Ausführungsrechte der privaten Funktion
-- `private.decision_notification_email_claim_token_selftest` auch `authenticated`
-- entzogen. Der öffentliche Einstieg
-- `public.decision_notification_email_claim_token_selftest` ist ein
-- SECURITY-INVOKER-Wrapper (LANGUAGE sql ohne `security definer`) und reicht den
-- Aufruf deshalb mit den Rechten der angemeldeten Person weiter — ohne Grant
-- scheitert schon der Durchgriff, bevor die Funktion ihre Büromitgliedschaft
-- prüfen kann.
--
-- Alle übrigen Selbsttest-Einstiege erlauben genau diesen Durchgriff; die
-- private Funktion prüft die Mitgliedschaft selbst und liefert fremden
-- Mandanten 42501. Diese Migration stellt das Recht wieder her.

revoke all on function private.decision_notification_email_claim_token_selftest(uuid) from public, anon;
grant execute on function private.decision_notification_email_claim_token_selftest(uuid)
  to authenticated, service_role;

grant execute on function public.decision_notification_email_claim_token_selftest(uuid)
  to authenticated, service_role;

comment on function public.decision_notification_email_claim_token_selftest(uuid) is
  'Selbsttest-Einstieg für die Versuchskennung der Entscheidungs-E-Mails; reicht als Invoker an die private Umsetzung durch, die die Büromitgliedschaft selbst prüft.';
