-- Selbsttest-Einstiege der Entscheidungs-E-Mails wieder ausführbar machen.
--
-- Befund aus dem Selbsttest (Szenario Benachrichtigungen, Schritt
-- "Entscheidungs-E-Mail: verspäteter Versand wird abgewiesen"):
--   Code 42501 · permission denied for function
--   decision_notification_email_claim_token_selftest
--
-- Ursache: Die Neuauslieferung 20261202640000 hat die Ausführungsrechte der
-- privaten Kennungs-Selbsttestfunktion erneut auch `authenticated` entzogen
-- (die Fassung davor hatte ihr das Recht ausdrücklich wieder gegeben). Der
-- E-Mail-Einstieg wird gleich mit abgesichert, damit derselbe Fehler dort nicht
-- erneut auftritt. Die öffentlichen Einstiege
-- `public.decision_notification_email_selftest` und
-- `public.decision_notification_email_claim_token_selftest` sind
-- SECURITY-INVOKER-Wrapper (LANGUAGE sql ohne `security definer`) und reichen
-- den Aufruf mit den Rechten der angemeldeten Person weiter. Ohne Grant
-- scheitert schon der Durchgriff, bevor die private Funktion ihre
-- Büromitgliedschaft prüfen kann.
--
-- Beide privaten Funktionen prüfen die Mitgliedschaft selbst und liefern
-- fremden Mandanten 42501. Diese Migration stellt den Durchgriff für genau
-- diese beiden Einstiege wieder her; die übrigen Selftest-Funktionen bleiben
-- unverändert.

revoke all on function private.decision_notification_email_selftest(uuid) from public, anon;
grant execute on function private.decision_notification_email_selftest(uuid)
  to authenticated, service_role;

grant execute on function public.decision_notification_email_selftest(uuid)
  to authenticated, service_role;

revoke all on function private.decision_notification_email_claim_token_selftest(uuid) from public, anon;
grant execute on function private.decision_notification_email_claim_token_selftest(uuid)
  to authenticated, service_role;

grant execute on function public.decision_notification_email_claim_token_selftest(uuid)
  to authenticated, service_role;

comment on function public.decision_notification_email_selftest(uuid) is
  'Selbsttest-Einstieg für Zustellmodi und eigene Outbox-Zeile der Entscheidungs-E-Mails; reicht als Invoker an die private Umsetzung durch, die die Büromitgliedschaft selbst prüft.';
