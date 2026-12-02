-- Selbsttest-Einstieg der Versuchskennung wieder ausführbar machen.
--
-- Befund aus dem Selbsttest (Szenario Benachrichtigungen, Schritt
-- "Entscheidungs-E-Mail: verspäteter Versand wird abgewiesen"):
--   Code 42501 · permission denied for function
--   decision_notification_email_claim_token_selftest
--
-- Ursache: Die Neuauslieferungen 20261202640000 und 20261202670000 haben den
-- Rechte-Block der Vorgängerversion mitkopiert und damit `authenticated` das
-- Ausführungsrecht an der privaten Selbsttestfunktion erneut entzogen — auch
-- die Wiederherstellung aus 20261202660000. Der öffentliche Einstieg
-- `public.decision_notification_email_claim_token_selftest` ist ein
-- SECURITY-INVOKER-Wrapper und reicht den Aufruf mit den Rechten der
-- angemeldeten Person weiter; ohne Grant scheitert schon der Durchgriff, bevor
-- die private Funktion ihre Büromitgliedschaft prüfen kann.
--
-- Diese Migration stellt den Durchgriff erneut her. Die private Funktion prüft
-- die Mitgliedschaft selbst und liefert fremden Mandanten 42501; `public` und
-- `anon` bleiben ausgeschlossen.

revoke all on function private.decision_notification_email_claim_token_selftest(uuid) from public, anon;
grant execute on function private.decision_notification_email_claim_token_selftest(uuid)
  to authenticated, service_role;

grant execute on function public.decision_notification_email_claim_token_selftest(uuid)
  to authenticated, service_role;
