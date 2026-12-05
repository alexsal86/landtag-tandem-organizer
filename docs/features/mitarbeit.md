# Mitarbeit, Personal & Zeit

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/mitarbeit.json`). Nicht von Hand bearbeiten._

**Zweck:** Mitarbeitergespräche und Protokolle führen, Onboarding/Offboarding, Zuständigkeiten, Teamrituale sowie Zeit- und Urlaubskonten verwalten.

## Kennzahlen

- Funktionen: **20** in **5** Unterbereichen
- implementiert: **20**, teilweise: **0**, deaktiviert: **0**, potenziell verwaist: **0**
- ohne zugeordneten Test: **2**
- ohne Dokumentationsverweis: **14**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `employees.export-stats` Gesprächs-PDF und Jahresstatistik | Mitarbeitergespräche | fachlich | implementiert | UI | kein Test |
| `employees.requests` Gesprächsanfragen der Mitarbeitenden | Mitarbeitergespräche | fachlich | implementiert | rollenabhängig | Selbsttest |
| `employees.protocol` Gesprächsprotokoll freigeben und sperren | Mitarbeitergespräche | fachlich | implementiert | rollenabhängig | Selbsttest |
| `employees.preparation` Gesprächsvorbereitung und Erinnerungen | Mitarbeitergespräche | automatisiert | implementiert | systemseitig | Selbsttest |
| `employees.action-tasks` Maßnahmen als Aufgaben | Mitarbeitergespräche | fachlich | implementiert | systemseitig | Selbsttest |
| `employees.meetings` Mitarbeitergespräch planen und führen | Mitarbeitergespräche | fachlich | implementiert | rollenabhängig | Selbsttest |
| `employees.review` Vorgesprächs-Review | Mitarbeitergespräche | fachlich | implementiert | UI | Selbsttest |
| `employees.wellbeing` Wohlbefinden und Trends | Mitarbeitergespräche | sicherheit | implementiert | rollenabhängig | Selbsttest |
| `hr.templates` HR-Vorlagen und DSGVO-Erklärung | Onboarding & Offboarding | administrativ | implementiert | rollenabhängig | Unit-Test |
| `hr.offboarding` Offboarding mit Übergaben | Onboarding & Offboarding | fachlich | implementiert | systemseitig | Selbsttest |
| `hr.onboarding` Onboarding-Ablauf | Onboarding & Offboarding | fachlich | implementiert | rollenabhängig | Selbsttest |
| `teamrituals.games` Teamspiele (Bingo, Zwei Wahrheiten, Fun Facts) | Teamrituale | fachlich | implementiert | UI | Unit-Test |
| `teamrituals.weekly` Wöchentliche Teamfrage | Teamrituale | fachlich | implementiert | rollenabhängig | Selbsttest |
| `timetracking.entries` Arbeitszeit erfassen | Zeiterfassung | fachlich | implementiert | rollenabhängig | Unit-Test |
| `timetracking.annual-tasks` Jahresaufgaben im Zeitbereich | Zeiterfassung | fachlich | implementiert | UI | Unit-Test |
| `timetracking.vacation` Urlaub und Resturlaub | Zeiterfassung | fachlich | implementiert | rollenabhängig | Unit-Test |
| `timetracking.admin` Zeiterfassung administrieren | Zeiterfassung | administrativ | implementiert | rollenabhängig | kein Test |
| `responsibilities.coverage` Abdeckungsprüfung | Zuständigkeiten | fachlich | implementiert | UI | Unit-Test |
| `responsibilities.matrix` Zuständigkeitsmatrix | Zuständigkeiten | fachlich | implementiert | UI | Selbsttest |
| `responsibilities.suggest` Zuständigkeitsvorschläge | Zuständigkeiten | fachlich | implementiert | UI | Unit-Test |

## Unterbereiche

- Mitarbeitergespräche
- Onboarding & Offboarding
- Zuständigkeiten
- Teamrituale
- Zeiterfassung

## Rollen

`abgeordneter`, `bueroleitung`, `mitarbeiter`, `system`, `admin`, `praktikant`

## Datenbanktabellen

`annual_task_completions`, `annual_tasks`, `carryover_items`, `case_items`, `committees`, `employee_hr_evidence`, `employee_hr_gdpr_declarations`, `employee_hr_reminder_log`, `employee_hr_templates`, `employee_lifecycle`, `employee_meeting_action_items`, `employee_meeting_audit`, `employee_meeting_private_notes`, `employee_meeting_requests`, `employee_meetings`, `employee_responsibilities`, `employee_settings`, `employee_settings_history`, `employee_yearly_stats`, `leave_requests`, `regions`, `routine_package_runs`, `routine_package_steps`, `sick_days`, `tasks`, `team_bingo_settings`, `team_fun_facts`, `team_question_answers`, `team_question_weeks`, `team_questions`, `team_ritual_settings`, `team_two_truths_answers`, `team_two_truths_months`, `time_entries`, `time_entry_corrections`, `time_entry_history`, `topics`, `vacation_checklist_templates`, `vacation_history`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `employee-meetings` | Mitarbeitergespräche (Anfrage → Termin → Vorbereitung → Freigabe/Sperre) | 5 | 7 | — |
| `employee-protection` | Mitarbeiterschutz: Protokollsperre, Belastungsgrenzen und Vorbereitung | 0 | 6 | — |
| `onboarding-hr` | HR-Onboarding und Offboarding | 11 | 0 | — |
| `responsibilities` | Zuständigkeiten & Matrix | 1 | 0 | — |
| `team-rituals` | Freiwillige Team-Rituale | 0 | 0 | — |

## Selbsttest-Schritte

Diese Schritte führen die Szenarien aus; „letzter Lauf“ stammt aus `src/features/selftest/last-runs.json`, nicht aus dieser Doku.

| Szenario | Schritt | Bezeichnung | Art | letzter Lauf |
|---|---|---|---|---|
| `employee-meetings` | `preparation-and-lock-rule` | Reine Regel: Sieben-Tage-Fenster und Protokollsperre | logic | — |
| `employee-meetings` | `create-request` | Gesprächsanfrage anlegen und zurücklesen | db | — |
| `employee-meetings` | `create-meetings` | Zwei Termine anlegen (außerhalb und innerhalb des Vorbereitungsfensters) | db | — |
| `employee-meetings` | `preparation-window` | Vorbereitung: außerhalb gesperrt, innerhalb speicherbar | db | — |
| `employee-meetings` | `private-notes` | Private Notizen getrennt von den geteilten Vorbereitungsfeldern speichern | db | — |
| `employee-meetings` | `action-item` | Maßnahme über die RPC anlegen und zurücklesen | db | — |
| `employee-meetings` | `release-guard` | Freigabe nur über den Workflow: direkte und vorzeitige Wechsel sind gesperrt | db | — |
| `employee-meetings` | `release-workflow` | Positiver Pfad: Abschluss, Freigabe, Bestätigung, Wiedereröffnung und Einspruch | db | — |
| `employee-protection` | `protocol-lock` | Protokoll: bearbeitbar nur im Gespräch, gesperrt nach Freigabe | logic | — |
| `employee-protection` | `wellbeing-thresholds` | Wohlbefinden: nur abgeschlossene Gespräche, gehaltene Belastung und fallende Werte | logic | — |
| `employee-protection` | `preparation-window` | Vorbereitung: sieben Berliner Kalendertage vor dem Gespräch | logic | — |
| `employee-protection` | `preparation-suggestions` | Vorbereitung: Vorschläge füllen nur leere Protokollfelder | logic | — |
| `employee-protection` | `previous-meeting` | Vorbefund: nur ein früheres, abgeschlossenes Gespräch derselben Person | logic | — |
| `employee-protection` | `action-task` | Maßnahme: eine Aufgabe, Ball bei der Person, Begleitung durch die Führungskraft | logic | — |
| `onboarding-hr` | `gdpr-edit-validation` | Datenschutztext: vollständige Vorlage und Eingabegrenzen prüfen | logic | — |
| `onboarding-hr` | `gdpr-personal-confirmation` | DSGVO: nur persönlich und erst nach dem Textende bestätigen | logic | — |
| `onboarding-hr` | `deadlines` | Eintrittsfristen, Überfälligkeit und anstehende Austritte | logic | — |
| `onboarding-hr` | `progress` | Pflicht und optionale Punkte getrennt zählen | logic | — |
| `onboarding-hr` | `roles` | Betroffene sehen nur eigene HR-Punkte; Leitung sieht das Team | logic | — |
| `onboarding-hr` | `templates` | Drei Rollenvorlagen und Offboarding behalten Phasen und Nachweise | logic | — |
| `onboarding-hr` | `start-once` | Vorlage starten, wiederholen und Nachweissperre prüfen (vollständig zurückgerollt) | workflow | — |
| `onboarding-hr` | `foreign-tenant` | Fremdtenant darf weder Beschäftigung noch Erinnerung schreiben | workflow | — |
| `responsibilities` | `topic-conversion-boundary` | Themenumwandlung verlangt Tenant und Leitungsrolle | workflow | — |
| `responsibilities` | `matrix-multiple-primary` | Mehrere Primärpersonen und unterschiedliche Abdeckungslücken | logic | — |
| `responsibilities` | `priority` | Thema und Region, Primärstufe und deterministische Gleichstände | logic | — |
| `responsibilities` | `confirmed-handover` | Bestätigte Übergabe erhält Ball-Kategorie und ist wiederholbar | workflow | — |
| `responsibilities` | `catalog-write-boundary` | Katalogänderungen und Zusammenführen erzwingen Tenant und Rolle | workflow | — |
| `responsibilities` | `topic-mention-token` | Themen-Token hält die ID stabil und wird aus HTML wie Text gelesen | logic | — |
| `responsibilities` | `topic-mention-server-only` | Themen-Meldungen löst nur der serverseitige Ruhephase-Anlauf aus | db | — |
| `responsibilities` | `topic-mention-delivery` | Themen-Meldung kommt genau einmal an, ohne Primärzuständigkeit gar nicht | workflow | — |
| `responsibilities` | `suggest` | Sekundärzuständigkeit bei Abwesenheit vorschlagen | logic | — |
| `responsibilities` | `gaps` | Lücken erkennen | logic | — |
| `responsibilities` | `berlin-day` | Abwesenheit nach Berliner Kalendertag abfragen | logic | — |
| `responsibilities` | `foreign-tenant` | Fremdtenant darf keine Matrixdaten liefern | db | — |
| `team-rituals` | `dashboard-urgency` | Wochenfrage: Restzeit und Eil-Änderungen | logic | — |
| `team-rituals` | `ritual-history` | Wiederverwendbare Wochenfragen und getrenntes Archiv | logic | — |
| `team-rituals` | `weekly-answer-reveal` | Teamantworten erst nach eigenem Beitrag anzeigen | logic | — |
| `team-rituals` | `dashboard-discovery` | Team-Rituale bleiben im Dashboard auffindbar, ohne automatische Teilnahme | logic | — |
| `team-rituals` | `ritual-deeplink` | Dashboard-Einstieg öffnet direkt den Team-Rituale-Tab | logic | — |
| `team-rituals` | `team-routine-templates` | Editierbare freiwillige Team-Vorlagen | logic | — |
| `team-rituals` | `bingo-rules` | Bingo-Reihen und lokaler Wochenzustand | logic | — |
| `team-rituals` | `two-truths-profile` | Drei verschiedene Aussagen und genau eine Lüge | logic | — |
| `team-rituals` | `employee-access-anniversary` | Leitungsrollen und automatische Eintrittsjubiläen | logic | — |
| `team-rituals` | `answer-length` | Freiwillige Antworten mit höchstens 280 Zeichen | logic | — |
| `team-rituals` | `rotation` | Fragen erst nach vollständigem Durchlauf wiederholen | logic | — |
| `team-rituals` | `berlin-week` | Wochenwechsel am Berliner Montag | logic | — |
| `team-rituals` | `team-events` | Datumsfreigabe, Schaltjahr und Jahreswechsel | logic | — |

## Deklarierter Prüfumfang

### `employee-meetings`

1. Anfrage und Termin werden als echte Datensätze angelegt und zurückgelesen
2. Vorbereitung wird vor dem Sieben-Tage-Fenster mit 55000 abgewiesen und innerhalb des Fensters gespeichert
3. Private Notizen liegen in employee_meeting_private_notes und nicht in den geteilten Vorbereitungsfeldern
4. Maßnahme wird über mutate_employee_meeting_action angelegt und zurückgelesen
5. Direkte Statusänderung ist gesperrt; Freigabe, Bestätigung und Wiedereröffnung werden vor Abschluss mit 22023 abgewiesen
6. Ein veralteter Autosave-Stand wird mit PT409 abgewiesen
7. Abschluss, Freigabe, Bestätigung, Wiedereröffnung und Einspruch laufen im positiven Pfad über die echten RPCs und werden vollständig zurückgerollt: Status, Auditzeilen, Maßnahmen-Aufgabe, Benachrichtigungen und der letzte Gesprächstermin bleiben unverändert

### `employee-protection`

1. Protokoll ist nur während des Gesprächs bearbeitbar und nach Freigabe gesperrt
2. Wohlbefindens-Trend zählt nur abgeschlossene Gespräche und respektiert Schwellen
3. Vorbereitung öffnet sieben Berliner Kalendertage vor dem Gespräch
4. Vorschläge füllen nur leere Protokollfelder und verändern die Vorlage nicht
5. Vorbefund stammt nur aus einem früheren, abgeschlossenen Gespräch derselben Person
6. Bei gemeinsamer Maßnahme hält die Führungskraft die Aufgabe, die Person den Ball

### `onboarding-hr`

Keine Prüfungen deklariert.

### `responsibilities`

Keine Prüfungen deklariert.

### `team-rituals`

Keine Prüfungen deklariert.

## Funktionsdetails

### `employees.meetings` — Mitarbeitergespräch planen und führen
Plant Gespräche, verwaltet Anfragen und führt das Gespräch mit Protokoll, Maßnahmen und Vertraulichkeitsstufen; der Selbsttest prüft Anfrage, Termin, Vorbereitungsfenster, private Notizen, die Freigabesperre und den positiven Freigabepfad (vollständig zurückgerollt) mit echten Datensätzen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/employee`, `/employee-meeting/:id`
- **Frontend-Komponenten:** `src/features/employees/components/EmployeesView.tsx`, `src/features/employees/components/EmployeeMeetingScheduler.tsx`, `src/pages/EmployeeMeetingDetail.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `save_employee_meeting`, `mutate_employee_meeting_action`, `require_employee_meeting_access`, `guard_employee_protocol`, `delete_employee_meeting`
- **Tabellen:** `employee_meetings`, `employee_meeting_requests`, `employee_meeting_private_notes`, `employee_meeting_action_items`, `employee_meeting_audit`, `employee_settings`
- **Abhängigkeiten:** —
- **Selbsttests:** `employee-meetings`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/employee-meeting-leadership.md`

**Nachweise im Quellcode**

- src/features/employees/components/EmployeesView.tsx
- src/features/employees/components/EmployeeMeetingScheduler.tsx
- src/features/selftest/scenarios/employee-meetings.ts

**Bekannte Einschränkungen**

- Freigabe, Bestätigung, Wiedereröffnung und Einspruch prüft nur `selftest_employee_protocol`: Der Aufruf führt die echten RPCs aus und rollt alle Schreibzugriffe zurück, weil `guard_employee_protocol` ein Gespräch mit Auditzeilen absichtlich unlöschbar macht. Ein dauerhaft freigegebenes Gespräch hinterlässt der Selbsttest deshalb nicht.

**Offene Prüfpunkte**

- Das Szenario führt Mitarbeitende Person und Gesprächsleitung im selben Konto; die Rollentrennung deckt access-boundaries ab.

### `employees.protocol` — Gesprächsprotokoll freigeben und sperren
Führt Protokolle durch Freigabe, Widerspruch und Wiedereröffnung, schützt eingefrorene Inhalte und speichert private Notizen je Nutzer; der Selbsttest führt den positiven Pfad über die echten RPCs in einer zurückgerollten Untertransaktion aus. Bei paralleler Änderung hält der Autosave an; ein Inline-Banner bietet Serverstand laden, die lokale Fassung als JSON-Kopie sichern und einen Vergleich von Protokoll, Vorbereitung und privaten Notizen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/employees/components/EmployeeMeetingProtocol.tsx`
- **Services:** `src/features/employees/protocolWorkflow.ts`, `src/features/employees/protocolText.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `mutate_employee_meeting_action`, `request_protocol_acknowledgement`, `acknowledge_meeting_protocol`, `reopen_meeting_protocol`, `employee_protocol_hash`, `selftest_employee_protocol`
- **Tabellen:** `employee_meetings`, `employee_meeting_audit`, `employee_meeting_private_notes`
- **Abhängigkeiten:** `employees.meetings`
- **Selbsttests:** `employee-protection`, `employee-meetings`
- **Unit-Tests:** `src/components/ui/conflict-resolution-banner.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/employee-meeting-leadership.md`

**Nachweise im Quellcode**

- src/features/employees/protocolWorkflow.ts
- src/features/employees/components/EmployeeMeetingProtocol.tsx
- src/components/ui/conflict-resolution-banner.tsx
- src/components/ui/conflict-resolution-banner.test.tsx
- src/features/selftest/scenarios/employee-meetings.ts

**Bekannte Einschränkungen**

- Ein dauerhaft freigegebenes Gespräch bleibt absichtlich unlöschbar; `selftest_employee_protocol` prüft den positiven Pfad deshalb nur mit vollständigem Rollback. Nicht geprüft: die Zustellung der Freigabe-Benachrichtigung und Wirkungen nach dem Aufräumen.
- Der Konfliktvergleich zeigt Protokoll, Vorbereitung und private Notizen als JSON; er ist kein feldweises Diff. Die lokale Kopie wird als JSON-Datei gespeichert, nicht als neues Gesprächsprotokoll.

**Offene Prüfpunkte**

- Freigabe und Bestätigung sind nur im zurückgerollten Prüfpfad ausgeführt; einen persistenten Freigabelauf gibt es im Selbsttest bewusst nicht.

### `employees.action-tasks` — Maßnahmen als Aufgaben
Erzeugt nach unbestrittener Protokollabnahme genau eine Aufgabe mit Ball bei der Mitarbeiterschaft und synchronisiert den Abschluss in beide Richtungen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `system`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/employees/actionTasks.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `create_meeting_action_task`, `sync_employee_action_task_status`, `guard_employee_action_content`
- **Tabellen:** `employee_meeting_action_items`, `tasks`
- **Abhängigkeiten:** `tasks.create`, `employees.protocol`, `employees.meetings`
- **Selbsttests:** `employee-protection`, `employee-meetings`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/employees/actionTasks.ts

**Bekannte Einschränkungen**

- Die Aufgabe entsteht im Selbsttest nur innerhalb des zurückgerollten Freigabepfads; ein persistierter Aufgabenlauf wird nicht erzeugt.

**Offene Prüfpunkte**

- Keine.

### `employees.preparation` — Gesprächsvorbereitung und Erinnerungen
Öffnet die Vorbereitung sieben Kalendertage vor dem Gespräch, erinnert per Cron und füllt leere Felder mit Vorschlägen.

- **Kategorie:** automatisiert
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `mitarbeiter`, `bueroleitung`, `system`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/employees/preparation.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `dispatch_employee_preparation_reminders`, `guard_employee_preparation_window`, `remind_employee_hr`, `automation_private.remind_employee_hr`
- **Tabellen:** `employee_hr_reminder_log`, `employee_meetings`
- **Abhängigkeiten:** `employees.meetings`
- **Selbsttests:** `employee-protection`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/employee-meeting-leadership.md`

**Nachweise im Quellcode**

- src/features/employees/preparation.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Cron-Versand wurde nicht ausgeführt.

### `employees.review` — Vorgesprächs-Review
Vergleicht mit dem letzten abgeschlossenen Gespräch, übernimmt offene Maßnahmen und dokumentiert Review-Gründe am aktuellen Protokoll.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/employees/components/PreviousMeetingReview.tsx`
- **Services:** `src/features/employees/previousMeeting.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_latest_employee_meetings`
- **Tabellen:** `employee_meetings`, `employee_meeting_action_items`, `tasks`
- **Abhängigkeiten:** `employees.meetings`
- **Selbsttests:** `employee-protection`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/employees/previousMeeting.ts
- src/features/employees/components/PreviousMeetingReview.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `employees.wellbeing` — Wohlbefinden und Trends
Erfasst Wohlbefinden als geschützte JSON-Daten und zeigt Trends ausschließlich der Person und der direkten Führungskraft.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `mitarbeiter`, `bueroleitung`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/employees/components/WellbeingTrend.tsx`
- **Services:** `src/features/employees/wellbeing.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `guard_employee_settings_entitlements`, `get_employee_meeting_trend`
- **Tabellen:** `employee_settings`, `employee_settings_history`
- **Abhängigkeiten:** `employees.meetings`
- **Selbsttests:** `employee-protection`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/employees/wellbeing.ts
- src/features/employees/components/WellbeingTrend.tsx

**Bekannte Einschränkungen**

- Schwellenwerte liegen im reinen Modul; teamweite Auswertungen sind ausdrücklich ausgeschlossen.

**Offene Prüfpunkte**

- Kein Test für die Datenbankpolitik der Wohlbefindensdaten vorhanden.

### `employees.requests` — Gesprächsanfragen der Mitarbeitenden
Erlaubt Mitarbeitenden, Gespräche anzufragen, und gleicht Anfragen mit geplanten Gesprächen ab. Die eigene offene Anfrage ohne geplanten Termin erscheint zusätzlich in „Beim Abgeordneten“, solange ein anderes aktives Abgeordnetenkonto sie beantworten kann.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `mitarbeiter`, `bueroleitung`, `abgeordneter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/employees/components/EmployeeMeetingRequestManager.tsx`, `src/features/employees/components/EmployeeMeetingRequestDialog.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `reconcile_employee_meeting_requests`
- **Tabellen:** `employee_meeting_requests`, `employee_meetings`
- **Abhängigkeiten:** `employees.meetings`
- **Selbsttests:** `employee-meetings`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/employees/components/EmployeeMeetingRequestManager.tsx
- src/features/employees/components/EmployeeMeetingRequestDialog.tsx

**Bekannte Einschränkungen**

- Anfrage und offener Status sind geprüft; das Annehmen oder Ablehnen einer Anfrage durch die Gesprächsleitung hat keinen eigenen Schritt.

**Offene Prüfpunkte**

- Keine.

### `employees.export-stats` — Gesprächs-PDF und Jahresstatistik
Exportiert Protokolle als PDF und erzeugt Jahresstatistiken je Mitarbeiter.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/employees/components/EmployeeMeetingPDFExport.tsx`, `src/features/employees/components/EmployeeYearlyStatsView.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `generate_current_year_stats`, `generate_yearly_stats_for_year`, `archive_employee_year_stats`
- **Tabellen:** `employee_yearly_stats`, `employee_meetings`
- **Abhängigkeiten:** `employees.protocol`, `employees.meetings`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/employees/components/EmployeeMeetingPDFExport.tsx
- src/features/employees/components/EmployeeYearlyStatsView.tsx

**Bekannte Einschränkungen**

- Kein Selbsttest: die PDF-Erzeugung des Gesprächs und die Jahresstatistik haben keinen Schritt; geprüft wird nur das Gespräch selbst.

**Offene Prüfpunkte**

- Keine.

### `hr.onboarding` — Onboarding-Ablauf
Führt neue Mitarbeitende durch einen Routineablauf mit Schritten, Nachweisen, Fristen und DSGVO-Erklärung.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `admin`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/onboarding-hr/HrWorkspace.tsx`, `src/features/onboarding-hr/EmploymentFields.tsx`, `src/features/onboarding-hr/EmployeeEmploymentEditor.tsx`
- **Services:** —
- **Hooks:** `src/features/onboarding-hr/useHrData.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `start_employee_hr`, `complete_employee_hr_step`, `save_employee_lifecycle`, `confirm_employee_hr_gdpr`, `hr_task_visible`, `selftest_employee_hr`
- **Tabellen:** `routine_package_runs`, `routine_package_steps`, `employee_lifecycle`, `employee_hr_evidence`, `employee_hr_gdpr_declarations`
- **Abhängigkeiten:** `hr.templates`, `tasks.create`, `automation.routine-packages`
- **Selbsttests:** `onboarding-hr`
- **Unit-Tests:** `src/features/onboarding-hr/progress.test.ts`, `src/features/onboarding-hr/useHrData.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/rollenrechte-matrix.md`

**Nachweise im Quellcode**

- src/features/onboarding-hr/HrWorkspace.tsx
- src/features/onboarding-hr/useHrData.ts
- src/features/selftest/scenarios/onboarding-hr.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `hr.templates` — HR-Vorlagen und DSGVO-Erklärung
Verwaltet Onboarding-/Offboarding-Vorlagen, Standardfelder und die datenschutzrechtliche Erklärung.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/onboarding-hr/HrTemplateEditor.tsx`, `src/features/onboarding-hr/GdprDeclarationDialog.tsx`
- **Services:** `src/features/onboarding-hr/templates.ts`, `src/features/onboarding-hr/progress.ts`, `src/features/onboarding-hr/gdpr.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `save_employee_hr_template`, `seed_employee_hr_templates`, `save_employee_hr_gdpr_declaration`
- **Tabellen:** `employee_hr_templates`, `employee_hr_gdpr_declarations`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/features/onboarding-hr/GdprDeclarationEditor.test.tsx`, `src/features/onboarding-hr/GdprDeclarationDialog.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/onboarding-hr/HrTemplateEditor.tsx
- src/features/onboarding-hr/gdpr.ts
- src/features/onboarding-hr/GdprDeclarationEditor.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `hr.offboarding` — Offboarding mit Übergaben
Führt Offboarding-Schritte aus, bewahrt Ball-Owner bei Übergaben und schließt persönliche HR-Ziele aus.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `admin`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/onboarding-hr/progress.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `save_employee_lifecycle`, `guard_employee_hr_target`, `delete_employee_lifecycle`, `delete_employee_hr`
- **Tabellen:** `employee_lifecycle`, `routine_package_runs`, `tasks`
- **Abhängigkeiten:** `tasks.create`, `automation.routine-packages`
- **Selbsttests:** `onboarding-hr`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/onboarding-hr/useHrData.ts
- src/features/selftest/scenarios/onboarding-hr.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `responsibilities.matrix` — Zuständigkeitsmatrix
Ordnet Themen und Bereiche mehreren Hauptzuständigkeiten zu und schreibt die Matrix über geprüfte RPCs.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `admin`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/responsibilities/ResponsibilityMatrix.tsx`
- **Services:** —
- **Hooks:** `src/features/responsibilities/useResponsibilities.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `save_responsibility_catalog`, `merge_responsibility_catalog`, `set_employee_responsibility`
- **Tabellen:** `employee_responsibilities`, `topics`, `committees`, `regions`
- **Abhängigkeiten:** —
- **Selbsttests:** `responsibilities`
- **Unit-Tests:** `src/features/responsibilities/suggest.test.ts`, `src/features/responsibilities/matrixCoverage.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/responsibilities/ResponsibilityMatrix.tsx
- src/features/selftest/scenarios/responsibilities.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `responsibilities.suggest` — Zuständigkeitsvorschläge
Schlägt anhand von Thema, Region und Kontakt die zuständige Person vor und kennzeichnet Abdeckungslücken.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/responsibilities/ResponsibleSuggestion.tsx`, `src/features/responsibilities/AssignmentPicker.tsx`
- **Services:** `src/features/responsibilities/suggest.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `assign_from_responsibility_matrix`
- **Tabellen:** `employee_responsibilities`, `topics`, `case_items`
- **Abhängigkeiten:** `responsibilities.matrix`
- **Selbsttests:** —
- **Unit-Tests:** `src/features/responsibilities/suggest.test.ts`, `src/features/responsibilities/ResponsibleSuggestion.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/responsibilities/suggest.ts
- src/features/responsibilities/ResponsibleSuggestion.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `responsibilities.coverage` — Abdeckungsprüfung
Unterscheidet fehlenden Hauptansprechpartner von gänzlich unbesetzten Bereichen und zeigt Lücken.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `admin`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** `src/features/responsibilities/useResponsibilities.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `employee_responsibilities`
- **Abhängigkeiten:** `responsibilities.matrix`
- **Selbsttests:** —
- **Unit-Tests:** `src/features/responsibilities/matrixCoverage.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/responsibilities/matrixCoverage.test.ts
- src/features/responsibilities/useResponsibilities.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `teamrituals.weekly` — Wöchentliche Teamfrage
Stellt wöchentliche Fragen und sammelt Antworten. Im Dashboard bleibt vor der eigenen Antwort nur das Antwortfeld sichtbar; danach erscheinen Teilnahmestand und Antworten. Die Historie bleibt verfügbar.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/team-rituals/TeamRitualWorkspace.tsx`, `src/features/team-rituals/WeeklyQuestionWidget.tsx`, `src/features/team-rituals/WeeklyAnswers.tsx`
- **Services:** `src/features/team-rituals/logic.ts`, `src/features/team-rituals/history.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `save_team_question`, `upsert_weekly_answer`, `delete_weekly_answer`, `team_weekly_question_participation`, `configure_team_rituals`, `save_team_ritual_profile`, `team_ritual_employment`, `team_ritual_enabled`, `team_ritual_member`, `team_ritual_visible`
- **Tabellen:** `team_questions`, `team_question_weeks`, `team_question_answers`, `team_ritual_settings`
- **Abhängigkeiten:** —
- **Selbsttests:** `team-rituals`
- **Unit-Tests:** `src/features/team-rituals/logic.test.ts`, `src/features/team-rituals/history.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/team-rituals.md`

**Nachweise im Quellcode**

- src/features/team-rituals/TeamRitualWorkspace.tsx
- src/features/selftest/scenarios/team-rituals.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `teamrituals.games` — Teamspiele (Bingo, Zwei Wahrheiten, Fun Facts)
Betreibt Bingo, Zwei-Wahrheiten-Runden und Fun-Facts mit Monatsarchiv und Teilnehmerverwaltung.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/team-rituals/BingoWidget.tsx`, `src/features/team-rituals/TwoTruthsWidget.tsx`, `src/features/team-rituals/FunFactsEditor.tsx`
- **Services:** `src/features/team-rituals/bingo.ts`, `src/features/team-rituals/twoTruths.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `save_team_bingo_config`, `answer_two_truths_quiz`, `save_team_fun_facts`, `own_team_fun_facts`, `delete_team_fun_facts`, `clear_team_quiz_consent`, `team_bingo_config`, `team_two_truths_archive`, `team_two_truths_snapshot`, `team_ritual_participant`, `team_ritual_snapshot`
- **Tabellen:** `team_bingo_settings`, `team_two_truths_answers`, `team_two_truths_months`, `team_fun_facts`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/features/team-rituals/bingo.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/team-rituals.md`

**Nachweise im Quellcode**

- src/features/team-rituals/BingoWidget.tsx
- src/features/team-rituals/bingo.ts
- src/features/team-rituals/twoTruths.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `timetracking.entries` — Arbeitszeit erfassen
Erfasst Arbeitszeiten, Pausen und Korrekturen mit Verlauf und Prüfung der Arbeitszeitregeln. Eigene, tatsächlich klärungsbedürftige Zeiten (offenes Ende, fehlende Ruhepause, unklare Zeit) erscheinen in „Heute zuerst“ je Tag einmal; fehlende Arbeitstage erst ab drei Tagen als ein Sammelhinweis – heute laufende Einträge, Wochenenden, Feiertage und genehmigte Abwesenheiten lösen keine Erinnerung aus. Der Eintrag „Zeiterfassung“ im Seitenmenü erscheint nur für Büroleitung, Mitarbeiter und Praktikanten; die Abgeordnetenansicht blendet ihn aus.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/timetracking/components/TimeTrackingView.tsx`
- **Services:** `src/features/timetracking/arbzg.ts`, `src/features/timetracking/weeklyTarget.ts`, `src/features/timetracking/todayTimeIssues.ts`
- **Hooks:** `src/components/my-work/hooks/useMyWorkTeamData.ts`, `src/components/my-work/useTodayPriorityTimeIssues.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `ensure_net_minutes`, `get_daily_hours`, `auto_calculate_hours_per_month`
- **Tabellen:** `time_entries`, `time_entry_corrections`, `time_entry_history`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/features/timetracking/todayTimeIssues.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/timetracking/components/TimeTrackingView.tsx
- src/features/timetracking/arbzg.ts
- src/features/timetracking/todayTimeIssues.ts
- src/features/timetracking/todayTimeIssues.test.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Arbeitszeitregeln sind als reine Funktionen vorhanden, aber ohne dedizierten Test für arbzg.ts.

### `timetracking.vacation` — Urlaub und Resturlaub
Beantragt Urlaub, berechnet Anspruch und Resttage, überträgt Resturlaub und archiviert Krankheitstage. Offene Anträge administrierter Personen erscheinen in „Heute zuerst“ je Antrag einmal als Freigabe (auch Stornierung), Rückfrage bei fehlender Vertretung oder fehlende Angaben (Zeiten); die Auswahl folgt der Berechtigungsgrenze `is_admin_of`, wird zusätzlich auf aktive Mitglieder des aktuellen Tenants begrenzt (beide Tabellen tragen keine Tenant-ID) und erscheint nur für die Rolle Abgeordneter, die die Freigabe-Oberfläche der Mitarbeiterverwaltung sieht; der Ziel-Link führt auf deren Übersicht mit den offenen Anträgen, eigene und fremde Anträge bleiben außen vor. In „Beim Abgeordneten“ sieht die anfragende Person zusätzlich ihre eigenen offenen Urlaubs-, Abwesenheits- und Stornierungsanträge mit Antragsbeginn, solange ein anderes aktives Abgeordnetenkonto entscheiden kann; genehmigte, abgelehnte und stornierte Anträge sowie Anträge anderer Mitarbeiter erscheinen dort nicht. Urlaubstage zählen nach dem individuellen Arbeitsplan (`employee_settings.workdays`) und den Feiertagen des Mandanten; Zeiträume werden auf das jeweilige Jahr beschnitten, überlappende Anträge zählen einen Tag nur einmal, und stornobehaftete Tage (`cancel_requested`) bleiben bis zur Entscheidung verbraucht. Dieselbe Zählung (`leave_counted_days_in_year`) nutzen die Jahresstatistik und der übertragene Resturlaub im Jahresabschluss, sodass Konto, Statistik und Übertrag dieselbe Zahl zeigen; App-seitig spiegelt `src/features/timetracking/leaveDays.ts` die Regel und wird gegen dasselbe Fixture geprüft. Entscheidungen laufen serverseitig über `decide_leave_request` (setzt `decided_by`/`decided_at` und `decision_note`, erlaubt nur pending→approved/rejected und cancel_requested→cancelled/approved) und eigene Stornierungen über `request_leave_cancellation`; der direkte Status-Schreibzugriff ist entzogen. Ein einziger Trigger (`notify_leave_request_changes`) benachrichtigt je Mandant: neue Anträge und Stornierungsanfragen an die Führungskraft bzw. ohne `admin_id` an Abgeordnete und Büroleitung, Entscheidungen an Mitarbeiter und Vertretung. Mit der Freigabe entstehen Übergabe-Punkte aus den aktiven Vorlagen (`leave_handover_items`), jeweils mit Verantwortlicher (standardmäßig die Vertretung) und Frist (Tag vor Urlaubsbeginn); die Vertretung sieht sie über `leave_covered_absences` und hakt sie über `complete_leave_handover_item` ab, Antragsteller und Führungskraft planen Verantwortliche und Frist über `schedule_leave_handover_item`. Am ersten Arbeitstag nach dem Urlaub legt `open_leave_return` einmalig die Aufgabe „Rückkehr aus Urlaub prüfen“ an, die offene Übergaben und während der Abwesenheit fällig gewordene, noch offene Aufgaben auflistet. Übertragener Resturlaub gilt bis einschließlich 31.03. (oder bis `employee_settings.carry_over_expires_at`) und ist ab dem 01.04. verfallen: `leave_carry_over_expiry`/`leave_carry_over_valid_days`/`leave_carry_over_expired_days` liefern den Stichtag, den gültigen und den verfallenen Anteil; Jahresstatistik (`carry_over_days`, `carry_over_expired_days`) und der Verfallslauf `expire_carry_over_vacation` schreiben dieselbe gültige Zahl, sodass Konto, Statistik und Übertrag auch nach dem Stichtag übereinstimmen. Die Meldungen zu Storno (`leave_request_cancelled`) und Stornierungsanfrage (`leave_request_cancellation_requested`) sowie Genehmigung/Ablehnung öffnen über `notificationDeepLinks` direkt `/time?tab=leave-requests&highlight=<Antrags-ID>`; der Urlaubs-Tab wertet `tab` aus und markiert die betroffene Zeile samt Scrollen, sodass ein Klick nicht ins Leere führt. Der Kalendereintrag zur Abwesenheit entsteht in `sync_leave_appointment` aus `decide_leave_request`/`request_leave_cancellation` (eine Transaktion, ein Eintrag je Antrag über `appointments.leave_request_id`); er hängt an der abwesenden Person und ihrem Mandanten, nicht an der genehmigenden Person, und verschwindet mit der Stornierung. Monats-Soll, Monatsgutschrift, Überstundenabbau, Jahressaldo und Admin-Soll zählen mit derselben Regel wie das Konto (`isLeaveWorkday`: individueller Arbeitsplan plus Feiertage) über `workingDaysInRange`/`absenceDateSet`/`countLeaveDays`; Wochenende allein ist keine Zählgrenze mehr. `is_leave_workday`, `leave_workdays` und `leave_counted_days_in_year` verlangen den Mandanten als Parameter (kein Raten über die erste aktive Mitgliedschaft); Statistik-, Abschluss- und Verfallsläufe geben ihren `p_tenant_id` weiter, `sync_leave_appointment` den Mandanten des Kalendereintrags. Fehlt der Mandant, bricht der Aufruf mit `Mandant fehlt` ab, statt still einen anderen Feiertagskalender zu verwenden. Der Kalendereintrag beschreibt den Antragstyp (Urlaubsantrag, Krankmeldung, Arzttermin, Überstundenabbau, Abwesenheit) und nutzt bei genau einem Arbeitstag die Einzahl („1 Arbeitstag“); `scripts/test-leave-decision.mjs` prüft Text und Einzahl/Mehrzahl je Typ.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/timetracking/components/VacationHistoryDialog.tsx`, `src/components/administration/VacationChecklistAdmin.tsx`
- **Services:** —
- **Hooks:** `src/hooks/useYearlyBalance.ts`, `src/hooks/useVacationReminders.ts`, `src/components/my-work/useTodayPriorityLeaveActions.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `execute_reset_vacation_days`, `execute_expire_carry_over`, `execute_archive_sick_days`, `expire_carry_over_vacation`, `is_leave_workday`, `leave_workdays`, `leave_counted_days_in_year`, `decide_leave_request`, `request_leave_cancellation`, `notify_leave_request_changes`, `leave_request_decider_allowed`, `leave_handover_items`, `complete_leave_handover_item`, `schedule_leave_handover_item`, `leave_covered_absences`, `open_leave_return`, `leave_carry_over_expiry`, `leave_carry_over_valid_days`, `leave_carry_over_expired_days`, `create_leave_handover_items`, `leave_appointment_category`, `sync_leave_appointment`
- **Tabellen:** `leave_requests`, `vacation_history`, `carryover_items`, `sick_days`, `vacation_checklist_templates`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/features/timetracking/annualTaskRules.test.ts`, `src/features/employees/todayLeaveActions.test.ts`, `src/features/timetracking/vacationBalance.test.ts`, `src/utils/__tests__/vacationCalculations.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/timetracking/components/VacationHistoryDialog.tsx
- src/features/employees/todayLeaveActions.ts
- src/features/employees/todayLeaveActions.test.ts
- src/hooks/useYearlyBalance.ts
- src/hooks/useVacationReminders.ts
- src/features/timetracking/leaveDays.ts
- src/utils/vacationCalculations.ts
- src/features/employees/leaveDecision.ts
- src/features/timetracking/leaveHandover.ts
- src/components/timetracking/LeaveHandoverDialog.tsx
- src/features/timetracking/__fixtures__/vacationScenario.json
- scripts/test-vacation-balance.mjs
- src/utils/notificationDeepLinks.ts
- src/hooks/useNotificationHighlight.tsx
- supabase/migrations/20261201200000_leave_calendar_entry.sql
- scripts/test-leave-decision.mjs
- src/hooks/useCombinedTimeEntries.ts
- supabase/migrations/20261201210000_leave_workday_tenant.sql
- supabase/migrations/20261201220000_leave_appointment_description.sql

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Tageszählung App/SQL über das gemeinsame Fixture abgesichert (`npm run test:vacation-balance:db`); der DB-Test prüft zusätzlich zwei Mandanten mit unterschiedlichen Feiertagen.
- `leave_requests` trägt keine `tenant_id`: Die Zählung wählt zwar die Feiertage des übergebenen Mandanten, zählt aber weiterhin alle Urlaubsanträge der Person.

### `timetracking.admin` — Zeiterfassung administrieren
Korrigiert Zeiten, zeigt Teamauswertungen und schützt sensible Datensätze durch Maskierung.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `admin`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/timetracking/components/AdminTimeEntryEditor.tsx`, `src/components/admin/AdminTimeTrackingView.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `mask_secured_record`, `read_secured_letters`, `get_employee_admin_overview`
- **Tabellen:** `time_entries`, `employee_settings`
- **Abhängigkeiten:** `timetracking.entries`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/timetracking/components/AdminTimeEntryEditor.tsx
- src/components/admin/AdminTimeTrackingView.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `timetracking.annual-tasks` — Jahresaufgaben im Zeitbereich
Zeigt und erledigt jährliche Pflichtaufgaben mit Fristen und Abschlusshistorie.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/timetracking/components/AnnualTasksView.tsx`
- **Services:** `src/features/timetracking/annualTaskRules.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `execute_annual_automation_routine`, `spawn_annual_task_to_stafette`
- **Tabellen:** `annual_tasks`, `annual_task_completions`
- **Abhängigkeiten:** `tasks.annual`, `automation.annual-routines`
- **Selbsttests:** —
- **Unit-Tests:** `src/features/timetracking/annualTaskRules.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/timetracking/components/AnnualTasksView.tsx
- src/features/timetracking/annualTaskRules.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
