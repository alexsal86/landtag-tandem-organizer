# Externe Schnittstellen

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/schnittstellen.json`). Nicht von Hand bearbeiten._

**Zweck:** Anbindung an Kalenderanbieter, E-Mail, Push, ICS, Geocoding, KI-Dienste und Betriebsüberwachung.

## Kennzahlen

- Funktionen: **10** in **7** Unterbereichen
- implementiert: **10**, teilweise: **0**, deaktiviert: **0**, potenziell verwaist: **0**
- ohne zugeordneten Test: **6**
- ohne Dokumentationsverweis: **5**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `integration.push` Push-Benachrichtigungen | Benachrichtigungen | integration | implementiert | systemseitig | Selbsttest |
| `integration.edge-contract-tests` Edge-Function-Vertragstests | Betrieb | sicherheit | implementiert | nicht anwendbar | Security-Test |
| `integration.egress-monitoring` Egress-Überwachung | Betrieb | sicherheit | implementiert | systemseitig | kein Test |
| `integration.email` Transaktions-E-Mail-Versand | E-Mail | integration | implementiert | systemseitig | Selbsttest |
| `integration.geocoding` Adress-Geocoding | Geodaten | integration | implementiert | systemseitig | kein Test |
| `integration.calendar-sync` Externe Kalender synchronisieren | Kalender | integration | implementiert | rollenabhängig | kein Test |
| `integration.ics` ICS-Feeds und Einladungsdateien | Kalender | integration | implementiert | rollenabhängig | Unit-Test |
| `integration.ai-suggestions` KI-Vorschläge für Vorbereitung und Eingang | KI | integration | implementiert | rollenabhängig | kein Test |
| `integration.transcription` Sprachaufnahme transkribieren | KI | integration | implementiert | rollenabhängig | kein Test |
| `integration.unsplash` Bildsuche für Beiträge | Medien | integration | implementiert | UI | kein Test |

## Unterbereiche

- Kalender
- E-Mail
- Benachrichtigungen
- Geodaten
- KI
- Medien
- Betrieb

## Rollen

`abgeordneter`, `bueroleitung`, `mitarbeiter`, `system`, `admin`

## Datenbanktabellen

`appointment_preparations`, `appointments`, `calendar_sync_settings`, `contacts`, `egress_anomalies`, `egress_metrics`, `election_districts`, `email_logs`, `email_templates`, `external_calendars`, `external_events`, `letters`, `mobile_push_tokens`, `notification_deliveries`, `notifications`, `press_releases`, `push_subscriptions`, `quick_notes`, `scheduled_emails`, `social_assets`, `system_health`, `tasks`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `notification-inbox` | Benachrichtigungs-Inbox (Erzeugen, Gelesen-Markieren, Zurücksetzen und Zugriffsgrenze) | 6 | 26 | — |
| `security-hardening` | Sicherheitsregeln: Porträtdateien und E-Mail-Inhalte | 0 | 4 | — |

## Selbsttest-Schritte

Diese Schritte führen die Szenarien aus; „letzter Lauf“ stammt aus `src/features/selftest/last-runs.json`, nicht aus dieser Doku.

| Szenario | Schritt | Bezeichnung | Art | letzter Lauf |
|---|---|---|---|---|
| `notification-inbox` | `create-notification` | Benachrichtigung erzeugen | db | — |
| `notification-inbox` | `notification-types` | Alle vom Client erzeugten Meldungstypen existieren im Büro | db | — |
| `notification-inbox` | `mark-read` | Benachrichtigung als gelesen markieren | db | — |
| `notification-inbox` | `reset-unread` | Benachrichtigung wieder auf ungelesen zurücksetzen | db | — |
| `notification-inbox` | `access-boundary` | Fremde Benachrichtigungen bleiben unlesbar und unverändert | db | — |
| `notification-inbox` | `tenant-rpc` | Mandantengebundene Meldung nur im eigenen Büro | db | — |
| `notification-inbox` | `delivery-outbox` | Zustell-Outbox: Enqueue, Bestätigung, Backoff und Receipt | workflow | — |
| `notification-inbox` | `toast-delivery-rules` | Unterbrechungsarm: Ruhezeiten, Fokus, Abwesenheit, offene Zentrale | logic | — |
| `notification-inbox` | `toast-category-priority-rules` | Einstellungen je Kategorie und Priorität: Ton, Stille und dauerhafte Anzeige | logic | — |
| `notification-inbox` | `toast-layout-rules` | Bildschirmgerechte Toasts: Telefon, Tablet, Desktop | logic | — |
| `notification-inbox` | `toast-display-claim` | Einmalige Anzeige über Tabs, Push und Wiederverbindung | logic | — |
| `notification-inbox` | `toast-motion-rules` | Bewegung: kurz, dezent und ohne Sprung | logic | — |
| `notification-inbox` | `toast-privacy-rules` | Vertraulichkeit: Inhalte im exponierten Kontext ersetzen | logic | — |
| `notification-inbox` | `toast-burst-rules` | Meldungsschub: drei einzeln, Rest sammeln, Dringendes einzeln | logic | — |
| `notification-inbox` | `toast-catch-up-rules` | Verbindungspause: verpasste Meldungen nachladen und sammeln | logic | — |
| `notification-inbox` | `toast-context-rules` | Kontext: offener Arbeitsbereich statt Doppel-Toast | logic | — |
| `notification-inbox` | `toast-push-handover-rules` | Push und Toast: Übernahme statt offener App | logic | — |
| `notification-inbox` | `toast-quick-action-rules` | Sofort-Aktionen: höchstens zwei, nur mit eindeutigem Ausgang | logic | — |
| `notification-inbox` | `toast-action-outcome-rules` | Eine Aktion, eine Meldung: Erfolg oder benannte Lücken | logic | — |
| `notification-inbox` | `toast-accessibility-rules` | Barrierearm: Vorlesehilfe, Bedeutung und Dringlichkeit | logic | — |
| `notification-inbox` | `toast-inbox-link-rules` | Toast und Zentrale: auffindbar bleiben, Schließen ohne Lese-Wirkung | logic | — |
| `notification-inbox` | `toast-grouping-rules` | Toast-Gruppierung: Vorgang, Zeitfenster, Duplikat und Sichtbarkeitsgrenze | logic | — |
| `notification-inbox` | `toast-duration-rules` | Anzeigedauer: Bedeutung, Textmenge, Handlung und Einstellung | logic | — |
| `notification-inbox` | `toast-action-rules` | Toast-Handlung: öffnen, antworten und abstimmen nach Meldungstyp | logic | — |
| `notification-inbox` | `toast-severity-rules` | Toast-Bedeutung: Erfolg, Information, Warnung, Fehler und dringend | logic | — |
| `notification-inbox` | `toast-category-rules` | Toast-Fachbereich: gespeicherte Kategorie, Typname und neutraler Auffangbereich | logic | — |
| `notification-inbox` | `history-paging` | Verlauf: Ungelesen-Zähler, Seitenbereich und Suche | logic | — |
| `notification-inbox` | `delivery-health-rules` | Zustelllage: Schwellen und Warnung | logic | — |
| `notification-inbox` | `delivery-health` | Zustelllage: Kennzahlen-Sicht je Mandant | workflow | — |
| `notification-inbox` | `delivery-cleanup` | Zustell-Outbox: abgebrochener letzter Versuch wird beendet | workflow | — |
| `notification-inbox` | `delivery-permission` | Zustell-Outbox: Berechtigung vor jedem Versuch prüfen | workflow | — |
| `notification-inbox` | `delivery-health-email` | Zustelllage: E-Mail-Zeilen sind sichtbar | workflow | — |
| `notification-inbox` | `delivery-claim-token` | Zustell-Outbox: verspätete Rückmeldung wird abgewiesen | workflow | — |
| `notification-inbox` | `delivery-receipts` | Zustell-Outbox: fehlendes Receipt wird nach Frist abgeschlossen | workflow | — |
| `notification-inbox` | `delivery-receipt-token` | Zustell-Outbox: verspätetes Receipt-Ergebnis wird abgewiesen | workflow | — |
| `notification-inbox` | `email-expiry` | Entscheidungs-E-Mail: zu alte Zeilen werden abgeschlossen | workflow | — |
| `notification-inbox` | `email-claim-token` | Entscheidungs-E-Mail: verspäteter Versand wird abgewiesen | workflow | — |
| `notification-inbox` | `email-membership` | Entscheidungs-E-Mail: Austritt aus dem Büro stoppt den Versand | workflow | — |
| `notification-inbox` | `finish-token-required` | Zustell-Outbox: Verbuchen ohne Versuchskennung wird abgewiesen | workflow | — |
| `notification-inbox` | `delivery-policy` | Ruhezeiten: gespeicherte Fenster werden je Meldungstyp erkannt | workflow | — |
| `notification-inbox` | `notification-privacy` | Vertraulichkeit: Sperrbildschirm zeigt standardmäßig keinen Inhalt | workflow | — |
| `notification-inbox` | `push-device-binding` | Push-Zustellung endet mit Gerät und Sitzung, Anmeldung aktiviert sie wieder | logic | — |
| `security-hardening` | `preview-worker-safety` | Vorschau ohne App-Shell-Cache; produktiver Push bleibt verfügbar | logic | — |
| `security-hardening` | `portrait-files` | Porträtdateien: WebP-Signatur, RIFF-Länge und Pflichtmaße | logic | — |
| `security-hardening` | `portrait-source` | Porträtquelle: nur http(s) ohne Zugangsdaten und mit Feldgrenzen | logic | — |
| `security-hardening` | `portrait-record` | Porträt-Metadaten: Verbindung, Versions-ID und feste Dateinamen | logic | — |
| `security-hardening` | `portrait-crop` | Bildzuschnitt: 3:4-Rahmen, begrenzter Zoom und geklemmter Versatz | logic | — |
| `security-hardening` | `email-html` | E-Mail-HTML: maskieren, sichere Links und entfernte aktive Inhalte | logic | — |

## Deklarierter Prüfumfang

### `notification-inbox`

1. Eine Benachrichtigung wird mit Mandant, Typ und Deep-Link-Daten angelegt und ist ungelesen
2. Als-gelesen-Markieren setzt is_read und read_at und ist erneut lesbar
3. Zurücksetzen setzt die Benachrichtigung wieder auf ungelesen und leert read_at
4. Alle clientseitig erzeugten Meldungstypen sind im Büro aktiv vorhanden
5. Fremde Benachrichtigungen liefern keine Zeilen, und ein Update mit fremdem Nutzerbezug ändert die eigene Zeile nicht
6. Die mandantengebundene Meldung entsteht im eigenen Mandanten und wird für einen fremden Mandanten mit 42501 abgewiesen
7. Die Zustell-Outbox legt je Kanal und Zielgerät eine Zeile an, setzt den Status erst nach bestätigtem Versand und wiederholt Fehler mit Backoff
8. Ein Mobile-Ticket bleibt bis zum Receipt offen; ein Receipt-Fehler beendet die Zustellung und deaktiviert das Gerät
9. Kritische Meldungen (Frist, Friständerung, Rückzug, Alarm) stoßen die Outbox sofort an, andere warten auf den Cron, und ein zweiter Anstoß sendet dieselbe Zustellung nicht erneut
10. Die Kennzahlen-Sicht fasst je Mandant offene, in Zustellung befindliche und endgültig fehlgeschlagene Zustellungen zusammen und nennt das Alter der ältesten offenen Zustellung
11. Eine unbestätigte kritische Meldung wird nach der Kulanzzeit zur roten Warnung; vorher bleibt sie ein Prüfhinweis, und die Schwellen prüft ein reiner Logikschritt
12. Ein im fünften Versuch abgebrochener Zustellversuch bleibt nicht in Zustellung hängen: Nach Ablauf der Lease wird er endgültig fehlgeschlagen, während ein laufender Versuch und eine Zeile mit Restbudget unangetastet bleiben
13. Vor jedem Versuch wird die Zustellberechtigung neu geprüft: Nach einem Büroaustritt, abgeschaltetem Push, abgemeldetem Gerät, Gelesen-Status oder einer zurückgezogenen Entscheidung wird nicht gesendet, in Ruhezeiten wird bis zu deren Ende gewartet
14. Jeder Zustellversuch hat eine eigene Kennung: Eine verspätete Rückmeldung eines älteren Workers wird abgewiesen, nur der laufende Versuch verbucht, und jede Beendigung verbraucht die Kennung
15. Ein dauerhaft nicht abrufbares Receipt wird nach sechs Stunden als ungeklärt (unknown) abgeschlossen und nicht weiter abgefragt; frische und bestätigte Receipts bleiben unberührt
16. Auch der Receipt-Abruf hat eine eigene Kennung: Ein verspätetes Receipt-Ergebnis wird abgewiesen, abgeschlossene Receipts bleiben unverändert und ein abgelöster Abruf deaktiviert kein Gerät
17. Push-Meldungen zeigen ohne eigene Wahl nur einen neutralen Hinweis; voller Text, neutraler Hinweis und textloser Hinweis sind je Person wählbar, und die Meldung in der App bleibt vollständig
18. Ruhezeiten und die persönliche Push-Einstellung gelten in allen Fachbereichen gleich; nur die begründeten kritischen Meldungen (Frist, Friständerung, Rückzug, Alarm) werden nie zurückgestellt
19. Der Ungelesen-Zähler stammt aus einer eigenen Zählabfrage und nicht aus der geladenen Seite; Blättern und Filtern der Historie übernimmt die Datenbank
20. Jede Meldung erhält im Toast ihren Fachbereich (Symbol und Kurzlabel): Die gespeicherte Kategorie hat Vorrang, sonst entscheidet der Typname, zuletzt bleibt System
21. Erfolg, Information, Warnung, Fehler und dringend sind an Akzentkante, Symbol und Farbton unterscheidbar; eine eingehende Glocken-Meldung ist Information, nur Priorität „urgent“ wird dringend
22. Jede eingehende Meldung bietet im Toast die passende Handlung: abstimmen bei Entscheidungs- und Abstimmungsanfragen, antworten bei Nachrichten und Kommentaren, sonst den Vorgang öffnen
23. Die Anzeigedauer folgt Bedeutung und Textmenge, wächst mit einer Handlung und der persönlichen Einstellung, bleibt aber begrenzt; kritische, fortbestehende Probleme stehen bis zum Schließen
24. Meldungen zum selben Vorgang erscheinen als ein gemeinsamer Toast mit Anzahl und neuester Meldung, eine bereits gemeldete Meldung löst keinen zweiten Toast aus, und höchstens drei Toasts sind gleichzeitig sichtbar
25. Jeder Meldungs-Toast führt zweitens in die Benachrichtigungszentrale auf genau seinen Eintrag, der dort hervorgehoben wird; weder Schließen noch automatisches Ausblenden setzen einen Lesestatus
26. Unterbrechungsarm: Normale Meldungen bleiben in Ruhezeiten, im Fokusmodus, bei unsichtbarem Fenster und bei offener Zentrale still und erscheinen nur in der Zentrale; dringende Meldungen erscheinen immer

### `security-hardening`

1. Porträt-WebP: Signatur, RIFF-Länge und Pflichtmaße je Variante
2. Porträt-Metadaten: Quelle, Verbindung und Dateinamen
3. Bildzuschnitt deckt das 3:4-Format und begrenzt Zoom sowie Versatz
4. E-Mail-HTML entfernt Skripte, Ereignis-Handler und aktive URLs

## Funktionsdetails

### `integration.calendar-sync` — Externe Kalender synchronisieren
Synchronisiert verbundene externe Kalender bidirektional, claimt Zeitfenster atomar und protokolliert den Sync.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `system`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/calendar/components/ExternalCalendarSettings.tsx`, `src/components/administration/CalendarSyncSettings.tsx`, `src/features/calendar/components/CalendarSyncDebug.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `sync-external-calendar`, `auto-sync-calendars`, `force-resync-calendar`
- **Datenbankfunktionen:** `claim_calendar_sync`, `finish_calendar_sync`, `calendar_sync_slot`
- **Tabellen:** `external_calendars`, `external_events`, `calendar_sync_settings`
- **Abhängigkeiten:** `calendar.create-appointment`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/ci-quality-gates.md`, `docs/operations`

**Nachweise im Quellcode**

- src/features/calendar/components/ExternalCalendarSettings.tsx
- supabase/functions/sync-external-calendar/index.ts
- supabase/functions/auto-sync-calendars/index.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Ein echter Sync gegen einen externen Anbieter ist nicht ausgeführt worden; nur Code und Contract-Tests liegen vor.

### `integration.ics` — ICS-Feeds und Einladungsdateien
Erzeugt ICS-Dateien, prüft ICS-Zugriffe und stellt Feed-Endpunkte für Abonnements bereit.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`, `abgeordneter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `supabase/functions/_shared/icsTime.ts`
- **Hooks:** —
- **Edge Functions:** `ics-validation`, `generate-calendar-invite`
- **Datenbankfunktionen:** `validate_contract_file`
- **Tabellen:** `appointments`, `external_calendars`
- **Abhängigkeiten:** `calendar.create-appointment`
- **Selbsttests:** —
- **Unit-Tests:** `supabase/functions/_shared/icsTime.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/security-function-matrix.md`

**Nachweise im Quellcode**

- supabase/functions/ics-validation/index.ts
- supabase/functions/_shared/icsTime.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `integration.email` — Transaktions-E-Mail-Versand
Versendet E-Mails über zentrale Vorlagen, protokolliert Zustellungen und verarbeitet geplante E-Mails.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`, `admin`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `process-scheduled-emails`, `send-checklist-email`
- **Datenbankfunktionen:** —
- **Tabellen:** `email_logs`, `email_templates`, `scheduled_emails`
- **Abhängigkeiten:** `admin.templates-senders`
- **Selbsttests:** `security-hardening`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/functions/process-scheduled-emails/index.ts
- src/components/emails

**Bekannte Einschränkungen**

- Ein echter Mailversand ist in dieser Umgebung nicht geprüft; Zustellbarkeit und Bounce-Verhalten sind offen.

**Offene Prüfpunkte**

- Zentrale Vorlagenpflege und Versand sind über mehrere Funktionen verteilt; eine vollständige Liste der Absender liegt nicht zentral vor.

### `integration.push` — Push-Benachrichtigungen
Stellt Push-Zustellungen über eine persistente Outbox je Meldung, Kanal und Zielgerät ein, verbucht den Status erst nach bestätigtem Versand, wiederholt Fehler mit exponentiellem Backoff, holt für Mobile die Expo-Receipts ab und übersetzt die interne Meldungspriorität in gültige Kanalwerte (Expo default/high, Web-Push-Urgency low/normal/high) schließt Zustellungen ab, deren letzter Versuch abgebrochen ist, prüft vor jedem Versuch erneut, ob die Zustellung noch berechtigt ist (Mitgliedschaft, Gerät, Einstellungen, Ruhezeiten, Entscheidungszustand), und verbucht Rückmeldungen nur für den laufenden Versuch (Versuchskennung statt garantierter Einmalzustellung); ein Receipt belegt die Übergabe an APNs/FCM und wird nach Frist als ungeklärt abgeschlossen; auch der Receipt-Abruf verbucht nur mit seiner eigenen Versuchskennung; seine Antwort zählt ok/failed/pending erst nach bestätigter Verbuchung und führt abgewiesene Rückmeldungen getrennt als rejected.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`, `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `dispatch-notification-deliveries`, `check-mobile-push-receipts`, `dispatch-mobile-push`, `send-push-notification`, `push-notification-worker`, `register-mobile-push-token`
- **Datenbankfunktionen:** `deactivate_push_targets`, `release_push_targets_on_session_end`, `enqueue_notification_deliveries`, `claim_notification_deliveries`, `finish_notification_delivery`, `skip_stale_notification_deliveries`, `dispatch_notification_deliveries`, `claim_notification_delivery_receipts`, `finish_notification_delivery_receipt`, `dispatch_notification_receipts`, `notification_delivery_outbox_selftest`, `notification_delivery_is_urgent`, `notification_dispatch_payload`, `request_notification_delivery_dispatch`, `fail_abandoned_notification_deliveries`, `notification_delivery_cleanup_selftest`, `notification_delivery_verdict`, `settle_notification_deliveries`, `notification_delivery_permission_selftest`, `notification_delivery_claim_token_selftest`, `resolve_stale_notification_delivery_receipts`, `notification_delivery_receipt_resolution_selftest`, `notification_delivery_receipt_token_selftest`, `dispatch_deferred_decision_pushes`, `track_employee_settings_changes`, `touch_mobile_push_tokens`
- **Tabellen:** `push_subscriptions`, `mobile_push_tokens`, `notifications`, `notification_deliveries`
- **Abhängigkeiten:** `platform.notification-dispatch`
- **Selbsttests:** `notification-inbox`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/notification-delivery-outbox.md`, `docs/security-function-matrix.md`

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128260000_notification_delivery_outbox.sql
- supabase/functions/dispatch-notification-deliveries/index.ts
- supabase/functions/check-mobile-push-receipts/index.ts
- supabase/functions/dispatch-mobile-push/index.ts
- supabase/config.toml
- supabase/functions/_shared/pushPriority.ts
- supabase/legacy/migrations/20261128292000_notification_delivery_abandoned_cleanup.sql
- supabase/legacy/migrations/20261128300000_notification_delivery_permission_recheck.sql
- supabase/legacy/migrations/20261128301000_notification_delivery_claim_token.sql
- supabase/legacy/migrations/20261128302000_notification_delivery_receipt_resolution.sql
- supabase/legacy/migrations/20261128303000_notification_delivery_receipt_token.sql
- supabase/functions/_shared/pushPriority.test.ts

**Bekannte Einschränkungen**

- Ein echter Web-Push, Expo-Versand und Receipt-Abruf ist in dieser Umgebung nicht ausgeführt; der Selbsttest prüft Enqueue, Status, Backoff und Receipt-Verbuchung in der Datenbank.
- Der Altpfad ohne delivery_id bleibt für direkte Aufrufe bestehen; der reguläre Weg ist die Outbox.

**Offene Prüfpunkte**

- Keine.

### `integration.geocoding` — Adress-Geocoding
Geokodiert Kontaktadressen einzeln und im Batch und triggert Geocoding bei Adressänderungen.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`, `mitarbeiter`, `bueroleitung`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `geocode-contact-address`, `batch-geocode-contacts`
- **Datenbankfunktionen:** `trigger_geocoding_on_address_change`
- **Tabellen:** `contacts`, `election_districts`
- **Abhängigkeiten:** `contacts.create`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/functions/geocode-contact-address/index.ts
- supabase/functions/batch-geocode-contacts/index.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `integration.ai-suggestions` — KI-Vorschläge für Vorbereitung und Eingang
Erzeugt Vorbereitungsvorschläge und Aufgaben-Vorschläge aus freiem Text über einen zentralen KI-Client mit Ratenbegrenzung.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `supabase/functions/_shared/aiClient.ts`
- **Hooks:** —
- **Edge Functions:** `generate-preparation-suggestions`, `propose-task-from-intake`
- **Datenbankfunktionen:** —
- **Tabellen:** `appointment_preparations`, `tasks`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/functions/generate-preparation-suggestions/index.ts
- supabase/functions/propose-task-from-intake/index.ts
- supabase/functions/_shared/aiClient.ts

**Bekannte Einschränkungen**

- Der Vorschlag erzeugt keine Datenbankeinträge; die Übernahme bleibt eine bewusste Benutzeraktion.

**Offene Prüfpunkte**

- Kein Test für Prompt-Grenzen oder Ratenbegrenzung vorhanden.

### `integration.transcription` — Sprachaufnahme transkribieren
Transkribiert Sprachaufnahmen serverseitig für Notizen und Brieftexte.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/lib/speechToTextAdapter.ts`
- **Hooks:** `src/hooks/useSpeechDictation.ts`
- **Edge Functions:** `transcribe-voice-note`
- **Datenbankfunktionen:** —
- **Tabellen:** `quick_notes`, `letters`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/functions/transcribe-voice-note/index.ts
- src/hooks/useSpeechDictation.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `integration.unsplash` — Bildsuche für Beiträge
Sucht passende Bilder über Unsplash und übernimmt sie in Pressemitteilungen und Social-Beiträge.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/dashboard/UnsplashImagePicker.tsx`, `src/components/press/FeatureImagePicker.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `search-unsplash`
- **Datenbankfunktionen:** —
- **Tabellen:** `press_releases`, `social_assets`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/functions/search-unsplash/index.ts
- src/components/dashboard/UnsplashImagePicker.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `integration.egress-monitoring` — Egress-Überwachung
Sammelt Egress-Metriken, erkennt Anomalien und stellt sie im Betriebs-Dashboard bereit.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`, `admin`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `collect-egress-metrics`, `check-egress-anomaly`
- **Datenbankfunktionen:** —
- **Tabellen:** `egress_metrics`, `egress_anomalies`, `system_health`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/performance-audit-2026-05.md`

**Nachweise im Quellcode**

- supabase/functions/collect-egress-metrics/index.ts
- supabase/functions/check-egress-anomaly/index.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `integration.edge-contract-tests` — Edge-Function-Vertragstests
Prüft Auth-, Rollen- und Mandantengrenzen der Edge Functions über Contract-Tests.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** nicht anwendbar
- **Testabdeckung:** Security-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `scripts/check-edge-function-security.mjs`, `scripts/security-function-whitelist.json`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** —
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `supabase/functions/contract-tests.edge-functions.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/security-function-matrix.md`, `docs/ci-quality-gates.md`

**Nachweise im Quellcode**

- supabase/functions/contract-tests.edge-functions.test.ts
- scripts/check-edge-function-security.mjs

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Die Contract-Tests wurden hier nicht ausgeführt; der Nachweis ist die Datei.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
