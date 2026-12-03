# Security Function Matrix

Stand: 2026-11-29

Diese Matrix klassifiziert alle Supabase Edge Functions nach Sicherheitsmodell.

## Kategorien

- **authenticated**: `verify_jwt = true` (Standard für user-getriggerte Aufrufe).
- **internal-scheduled**: Aufruf ausschließlich durch Scheduler/Cron oder internen Worker mit Service-Role-Prüfung; `verify_jwt` kann zusätzlich aktiv sein.
- **public-webhook**: `verify_jwt = false`, aber zusätzlicher Secret-/Signatur-Check erforderlich.
- **public-readonly**: `verify_jwt = false`, bewusst öffentlich und ohne privilegierte Schreiboperationen.

## Matrix

| Function                          | verify_jwt | Kategorie          | Zusätzlicher Schutz / Hinweis                                                                                                                                                                             |
| --------------------------------- | ---------: | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| save-deputy-portrait | true | authenticated | requireAuth und Plattformprüfung is_superadmin; nur bestehende Mandatsverbindungen; serverseitiges GitHub-Secret, feste Repository-/Pfadgrenzen, begrenzte validierte WebP-Dateien, keine Bilddaten in Supabase Storage |
| generate-preparation-suggestions | true | authenticated | JWT und requireAuth; bestehende Funktion, weitergehende Härtung offen |
| run-workflow-cron | false | internal-scheduled | Service-Role-Prüfung vor Konfigurationszugriff; sicherer Handler und originabhängiges CORS |
| fetch-karlsruhe-districts         |      false | public-readonly    | Externe Datenabfrage, keine Benutzerkontext-Abhängigkeit                                                                                                                                                  |
| auto-archive-decisions            |      false | internal-scheduled | Nur als interner Job betreiben                                                                                                                                                                            |
| send-poll-invitation              |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| resend-poll-invitation            |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| send-poll-notifications           |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| send-poll-followups               |       true | internal-scheduled | Service-Role-Prüfung; nur Scheduler (pg_cron); versendet Erinnerungen an Teilnehmende ohne Antwort                                                                                                         |
| send-appointment-reminders |       true | internal-scheduled | Service-Role-Prüfung; nur Scheduler (pg_cron alle 5 Minuten); legt In-App-/Push-Erinnerungen aus reminder_minutes an und mailt nur bei APPOINTMENT_REMINDER_EMAIL=true |
| send-push-notification            |      false | internal-scheduled | Push-Worker/Service-Flow; Service-Role-Prüfung; verbucht den Zustellstatus in der Outbox; nicht direkt aus Browser exponieren                                                                                                                                             |
| dispatch-notification-deliveries   |      false | internal-scheduled | Service-Role-Prüfung; nur Cron (pg_cron jede Minute); beansprucht Outbox-Zeilen atomar und übergibt sie an den Kanal                                                                                                                                             |
| check-mobile-push-receipts         |      false | internal-scheduled | Service-Role-Prüfung; nur Cron (pg_cron alle 5 Minuten); ruft Expo-Receipts ab und deaktiviert abgemeldete Geräte                                                                                                                                             |
| dispatch-mobile-push               |       true | internal-scheduled | Service-Role-Prüfung im Handler (Bearer muss exakt SUPABASE_SERVICE_ROLE_KEY entsprechen); Aufruf nur aus dem Zustell-Worker (eine Zustellung = ein Gerät) und den Cron-Dispatchern, nie aus dem Browser; verbucht Ticket/Receipt in der Outbox und deaktiviert Geräte bei DeviceNotRegistered |
| check-egress-anomaly | true | internal-scheduled | Service-Role-Prüfung (requireServiceRole); liest Egress-Kennzahlen über die Management-API; nur Cron/Administration, nie aus dem Browser |
| collect-egress-metrics | true | internal-scheduled | Service-Role-Prüfung oder angemeldeter Nutzer mit requireAuth; sammelt Egress-Kennzahlen; kein Rollenwechsel, keine Nutzlast |
| dispatch-decision-invitations | true | internal-scheduled | Service-Role-Prüfung plus x-decision-dispatch-secret beim Weiterreichen; legt Einladungen und Erinnerungen aus der Datenbank an |
| extract-photo-data | true | authenticated | Authorization-Header und auth.getUser mit 401 vor jedem Zugriff; liest nur Daten des angemeldeten Nutzers |
| gdpr-process | true | authenticated | requireAuth vor jedem Schritt; schließt DSGVO-Export/Löschung nur für den Antragsteller bzw. geprüfte Administration ab |
| get-poll-by-token | true | authenticated | Öffentlich erreichbarer Teilnehmer-Endpunkt: die Plattform verlangt ein gültiges JWT (Anon-Key des Projekts), autorisiert wird über das Teilnehmer-Token in Query/Body; nur lesend |
| register-mobile-push-token | true | authenticated | Authorization-Header und auth.getUser mit 401; registriert oder entfernt Push-Token ausschließlich für das eigene Konto |
| selftest-backup-pointer | true | internal-scheduled | Service-Role-Prüfung (requireServiceRole); setzt ausschließlich den Backup-Zeiger über die Management-API |
| social-planner-reminders | true | internal-scheduled | Service-Role-Prüfung (requireServiceRole); erzeugt Erinnerungen im Social-Planer, nur Scheduler |
| revoke-matrix-access | false | internal-scheduled | Gemeinsames Secret (`MATRIX_REVOCATION_SECRET`, Header `x-revocation-secret`) oder Service-Role; arbeitet ausschließlich `matrix_revocation_outbox` ab, keine Client-Aufrufe |
| revoke-matrix-session | true | authenticated | `auth.getUser` mit 401; liest und löscht nur eigene `matrix_credentials`-Zeilen (RLS), entwertet den Token am Homeserver; best-effort mit Zeitlimit, Ergebnis im Abmeldebericht |
| submit-poll-response-by-token | true | authenticated | Öffentlich erreichbarer Teilnehmer-Endpunkt: Plattform-JWT (Anon-Key) plus Teilnehmer-Token im Body, das gegen poll_participants geprüft wird; schreibt nur eigene Antworten |
| sync-dossier-external-sources | true | internal-scheduled | Interne Aufrufe mit x-automation-secret, direkte Aufrufe nur mit requireAuth; aktualisiert Dossier-Quellen, keine freie Zielwahl |
| transcribe-voice-note | true | authenticated | Authorization-Header und auth.getUser mit 401; Transkription nur für angemeldete Nutzer |
| create-demo-users                 |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| create-admin-user                 |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| sync-external-calendar            |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| auto-sync-calendars               |       true | internal-scheduled      | Service-Role erforderlich; atomare Kalender-Claims verhindern doppelte Ausführungen.                                                                                                                                                                                          |
| send-decision-email               |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| dispatch-decision-notification-emails |   true | internal-scheduled | Service-Role-Prüfung; nur Scheduler (pg_cron alle 5 Minuten); versendet Entscheidungs-Meldungen aus der Outbox über Resend, prüft E-Mail-Schalter und Ruhezeiten erneut |
| process-decision-response         |      false | public-webhook     | Öffentliche Gastantworten                                                                                                                                                                                 |
| archive-letter                    |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| generate-calendar-invite          |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| send-appointment-invitation       |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| yjs-collaboration                 |      false | public-webhook     | Eigener Kollaborationskanal, zusätzlicher serverseitiger Guard empfohlen                                                                                                                                  |
| knowledge-collaboration           |      false | public-webhook     | Eigener Kollaborationskanal, zusätzlicher serverseitiger Guard empfohlen                                                                                                                                  |
| import-election-districts         |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| import-representatives            |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| fetch-rss-feeds                   |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| matrix-bot-handler                |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| matrix-decision-handler           |      false | public-webhook     | Matrix-Integration, Endpoint absichern über Signatur/Shared Secret                                                                                                                                        |
| check-meeting-reminders           |      false | internal-scheduled | Scheduler-Job                                                                                                                                                                                             |
| send-matrix-morning-greeting      |      false | internal-scheduled | Scheduler-Job                                                                                                                                                                                             |
| reset-user-mfa                    |       true | authenticated      | JWT + Rollenprüfung im Code                                                                                                                                                                               |
| send-document-email               |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| process-scheduled-emails          |      false | internal-scheduled | Scheduler-Job                                                                                                                                                                                             |
| geocode-contact-address           |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| batch-geocode-contacts            |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| create-daily-appointment-feedback |      false | internal-scheduled | Geplanter Cron-Job (`schedule`)                                                                                                                                                                           |
| log-audit-event                   |       true | authenticated      | Auth wird im Code erzwungen (`requireAuth`)                                                                                                                                                               |
| execute-annual-tasks              |      false | internal-scheduled | Geplanter Cron-Job (`schedule`)                                                                                                                                                                           |
| sync-holidays                     |      false | internal-scheduled | Hintergrund-/Sync-Job                                                                                                                                                                                     |
| manage-tenant-user                |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| publish-to-ghost                  |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| send-event-invitation             |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| get-public-event-invitation       |      false | public-readonly    | Lädt RSVP-Gastdaten ausschließlich per `public_code`, validiert Widerruf/Ablauf, liefert Ablauf-/Policy-Metadaten zurück und nutzt gestaffelte IP-Rate-Limits für normale sowie ungültige Lookup-Versuche |
| respond-public-event-invitation   |      false | public-webhook     | Schreibt RSVP-Antworten ausschließlich per starkem `public_code`, akzeptiert vorbereitete CAPTCHA-Felder, dokumentiert `latest_wins` als Antwortlogik und protokolliert Missbrauchsmetadaten strukturiert |
| force-resync-calendar             |       true | authenticated      | JWT + Rollen-/Tenant-Checks im Code                                                                                                                                                                       |
| global-logout | true | authenticated | JWT erforderlich; Widerruf über das JWT des Aufrufers (`admin.signOut(jwt, 'global')`), Fehler als 401/502 statt success, Leeren von `user_sessions` erst nach bestätigtem Widerruf |
| run-automation-rule               |       true | authenticated      | JWT erforderlich                                                                                                                                                                                          |
| run-scheduled-automation-rules    |      false | internal-scheduled | Geplanter Cron-Job (`schedule`)                                                                                                                                                                           |
| automation-webhook                |      false | public-webhook     | Secret-Check pro Regel (`x-webhook-secret`)                                                                                                                                                               |

## Policy (verbindlich)

1. **Default ist `verify_jwt = true`.**
2. Jede Ausnahme (`verify_jwt = false`) muss einer Kategorie zugeordnet und dokumentiert sein.
3. `public-webhook` Endpunkte benötigen verpflichtend einen weiteren Schutz (Secret/Signatur/Allowlist).
4. `internal-scheduled` Endpunkte dürfen nicht als allgemeine Browser-API genutzt werden.

| ics-validation | true | authenticated | Aktive Büro-Adminrolle oder Plattformadministration vor Feed- und Terminzugriff erforderlich. |

| test-rss-feed | true | authenticated | Aktive Büro-Adminrolle; explizite tenant-Prüfung, öffentliche DNS-Adressen, Weiterleitungs-, Zeit- und Größenlimits. |

| workflow-dispatcher | true | authenticated | Service-Role für Ausführung; angemeldete Büro-Admins mit Aktionsrecht dürfen explizite Dry-Runs ausführen. |
| propose-task-from-intake | true | authenticated | JWT und requireAuth; erzeugt nur einen Aufgaben-Vorschlag aus Text, kein Datenbankzugriff; Längenlimit und AI-Ratenbegrenzung über die zentrale Client-Konfiguration. |
| log-auth-failure | false | public-webhook | Kein Secret im Browser hinterlegbar; Schutz durch feste Aktionsliste (auth.login_failed/auth.mfa_failed), geprüfte E-Mail-Syntax, 80-Zeichen-Grund, IP- und E-Mail-Rate-Limit und ausschließlich append-only Audit-Schreiben ohne Lesezugriff. |
| legal-source-fetch | true | authenticated | JWT und requireAuth; ausschließlich Plattform-Superadmins; POST-only; SSRF-Schutz mit DNS-Prüfung, erneuter Prüfung jeder Weiterleitung und robots.txt ohne Umgehungsschalter; Zeit-, Größen-, Redirect- und Medientyplimits; keine Cookies, Zugangsdaten oder internen Schlüssel; liefert nur Inhalt, Metadaten und SHA-256 |
