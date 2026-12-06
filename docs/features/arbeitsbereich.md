# Meine Arbeit & Benachrichtigungen

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/arbeitsbereich.json`). Nicht von Hand bearbeiten._

**Zweck:** Tagesarbeitsfläche, Schnellzugriffe, Benachrichtigungen, globale Suche und Schnellnotizen als gemeinsamer Einstieg in alle Fachbereiche.

## Kennzahlen

- Funktionen: **23** in **9** Unterbereichen
- implementiert: **21**, teilweise: **1**, deaktiviert: **0**, potenziell verwaist: **0**
- ohne zugeordneten Test: **4**
- ohne Dokumentationsverweis: **11**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `notifications.inbox` Benachrichtigungen lesen und als gelesen markieren | Benachrichtigungen | fachlich | implementiert | UI | Selbsttest |
| `notifications.preferences` Benachrichtigungseinstellungen und Stummschaltung | Benachrichtigungen | fachlich | implementiert | UI | teilweise |
| `privacy.local-data` Lokale Daten bei Abmeldung bereinigen | Datenschutz lokal | sicherheit | implementiert | UI | Unit-Test |
| `mywork.dashboard.today-priorities` Heute zuerst | Meine Arbeit | fachlich | implementiert | rollenabhängig | Selbsttest |
| `mywork.tabs` Meine Arbeit – Bereichsnavigation und Einstellungen | Meine Arbeit | fachlich | implementiert | UI | kein Test |
| `mywork.dashboard` Meine Arbeit – Dashboard | Meine Arbeit | fachlich | implementiert | rollenabhängig | Selbsttest |
| `mywork.quick-access` Schnellzugriff und zuletzt besuchte Seiten | Meine Arbeit | fachlich | implementiert | UI | Integrationstest |
| `mywork.office-preparation-list` Vorbereitungsliste der nächsten sieben Tage | Meine Arbeit | fachlich | implementiert | UI | Selbsttest |
| `mobile.app` Mobile App (Expo) | Mobile | fachlich | teilweise | ohne Einbindung | kein Test |
| `mywork.personal-sidebar` Persönliche Sidebar und Focus Mode | Navigation | technisch | implementiert | UI | Integrationstest |
| `mywork.navigation-previews` Vorschauen für Kalender, Aufgaben, Akten, Chat und Kontakte | Navigation | fachlich | implementiert | UI | kein Test |
| `profile.edit` Eigenes Profil bearbeiten | Profil | fachlich | implementiert | UI | kein Test |
| `quicknotes.retention` Aufbewahrung und Grenzen für Notizen | Schnellnotizen | sicherheit | implementiert | systemseitig | Unit-Test |
| `quicknotes.checklists` Checklisten in Schnellnotizen | Schnellnotizen | fachlich | implementiert | UI | Unit-Test |
| `quicknotes.page` Eigene Notizseite mit Deep Links | Schnellnotizen | fachlich | implementiert | UI | Selbsttest |
| `quicknotes.drag-sort` Notizen per Drag-and-drop sortieren | Schnellnotizen | fachlich | implementiert | UI | Unit-Test |
| `quicknotes.offline` Offline-Synchronisation für Schnellnotizen | Schnellnotizen | fachlich | implementiert | UI | Unit-Test |
| `quicknotes.manage` Schnellnotizen anlegen, bearbeiten und verlinken | Schnellnotizen | fachlich | implementiert | UI | Selbsttest |
| `quicknotes.quotas` Serverseitige Quoten für Notizen | Schnellnotizen | sicherheit | implementiert | systemseitig | Unit-Test |
| `quicknotes.search` Volltextsuche über alle Notizen | Schnellnotizen | fachlich | implementiert | UI | Unit-Test |
| `search.global` Globale Suche und Befehlspalette | Suche | fachlich | implementiert | UI | Integrationstest |
| `platform.auth` Anmeldung und Sitzung | Zugang | sicherheit | implementiert | UI | Selbsttest |
| `platform.self-registration` Öffentliche Selbstregistrierung | Zugang | sicherheit | entfernt | nicht anwendbar | Unit-Test |

## Unterbereiche

- Meine Arbeit
- Navigation
- Benachrichtigungen
- Suche
- Schnellnotizen
- Datenschutz lokal
- Zugang
- Profil
- Mobile

## Rollen

`abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`, `oeffentlich`

## Datenbanktabellen

`appointment_contacts`, `appointment_preparations`, `appointments`, `case_file_contacts`, `case_files`, `case_items`, `contacts`, `dashboard_layouts`, `external_events`, `letters`, `message_confirmations`, `mobile_push_tokens`, `notification_navigation_mapping`, `notification_types`, `notifications`, `press_releases`, `profiles`, `push_subscriptions`, `quick_note_global_shares`, `quick_note_shares`, `quick_note_versions`, `quick_note_write_receipts`, `quick_notes`, `search_analytics`, `sender_information`, `social_content_items`, `task_assignees`, `task_snoozes`, `tasks`, `user_mywork_settings`, `user_navigation_visits`, `user_notification_privacy`, `user_notification_settings`, `user_planning_preferences`, `user_preferences`, `user_sessions`, `user_tenant_memberships`, `widget_configurations`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `access-boundaries` | Zugriffsschutz (Bürogrenzen und Entscheiderrolle) | 2 | 14 | — |
| `appointment-briefing-lifecycle` | Briefing-Lifecycle (vergeben → Aufgabe → vorlegen → freigeben) | 3 | 23 | — |
| `case-item-lifecycle` | Vorgangs-Lifecycle (Am Zug → Schritt → Wiedervorlage → Entscheidung → Tageszettel → Abschluss) | 10 | 9 | — |
| `daily-briefing-lifecycle` | Tages-Briefings (Vortag-Regel) | 1 | 0 | — |
| `day-slip-lifecycle` | Tageszettel-Lifecycle (Links → Neuladen → Übernahme auf Folgetag) | 3 | 27 | — |
| `decision-lifecycle` | Entscheidungs-Lifecycle (active → open → archived) | 17 | 23 | — |
| `event-planning-lifecycle` | Event-Planung (komplett: Termine, Speaker, Checkliste, Timeline) | 6 | 0 | — |
| `letter-lifecycle` | Brief-Lifecycle (Entwurf → Prüfung → Freigabe → Archiv und Folgeaufgabe) | 6 | 5 | — |
| `notification-inbox` | Benachrichtigungs-Inbox (Erzeugen, Gelesen-Markieren, Zurücksetzen und Zugriffsgrenze) | 6 | 26 | — |
| `quick-note-lifecycle` | Notizen-Lifecycle (Anlegen → Priorität → Anheften → Aufgabe → Archiv) | 4 | 0 | — |
| `social-content-lifecycle` | Social-Content-Lifecycle (Planung, Kanalvariante, Freigabe und Ereignisprotokoll) | 10 | 9 | — |
| `task-lifecycle` | Aufgaben-Lifecycle (Zuweisung → Frist → Entscheidung → Jour fixe → erledigt) | 6 | 8 | — |
| `task-stafette-lifecycle` | Aufgaben-Stafette (Am Zug, Wiedervorlage, Freigabe) | 5 | 9 | — |

## Selbsttest-Schritte

Diese Schritte führen die Szenarien aus; „letzter Lauf“ stammt aus `src/features/selftest/last-runs.json`, nicht aus dieser Doku.

| Szenario | Schritt | Bezeichnung | Art | letzter Lauf |
|---|---|---|---|---|
| `access-boundaries` | `tenant-user-role-type` | Benutzeranlage trennt Büro- und Fraktionsrollen | logic | — |
| `access-boundaries` | `fraktion-decisions-release` | Fraktionsverfahren bleiben bis zur gesonderten Abnahme gesperrt | workflow | — |
| `access-boundaries` | `fraktion-role-separation` | Fraktionsrollen geben keine Büroflags und keine Rechte in fremden Mandanten | workflow | — |
| `access-boundaries` | `mywork-new-counts-boundary` | Neu-Zähler bleiben beim eigenen Konto im gewählten Büro | workflow | — |
| `access-boundaries` | `office-profile-projection` | Die Büro-Personenliste liefert die freigegebenen Profilfelder | workflow | — |
| `access-boundaries` | `fraktion-tenant-topology` | Fraktionszuordnungen sind gültig und bleiben in der Plattformverwaltung | workflow | — |
| `access-boundaries` | `edge-tenant-role-boundary` | Erhöhte Rechte gelten nur im ausgewählten Büro | logic | — |
| `access-boundaries` | `active-tenant-query-guard` | Fachdatenabfragen bleiben im aktiven Büro | logic | — |
| `access-boundaries` | `own-matrix-token-only` | Matrix-Zugangstoken: nur eigene Zeile lesbar, keine Spalte in profiles | workflow | — |
| `access-boundaries` | `matrix-offboarding-revocation` | Ausscheiden sperrt Matrix-Zugänge am Homeserver | logic | — |
| `access-boundaries` | `legacy-matrix-token-revocation` | Altbestand der Matrix-Tokens: nicht verwenden, kontrolliert widerrufen | logic | — |
| `access-boundaries` | `legacy-matrix-revocation-flow` | Altbestand in der Verwaltung: erst Trockenlauf, dann bestätigter Widerruf mit Ergebnis | logic | — |
| `access-boundaries` | `global-signout-contract` | Von allen Geräten abmelden: JWT-Widerruf, Erfolg erst nach Bestätigung | logic | — |
| `access-boundaries` | `global-signout-local-completion` | Von allen abmelden: Widerruf zuerst, dann die eigene Sitzung beenden | logic | — |
| `access-boundaries` | `admin-sort-guard` | Konfigurationssortierung: Rollenprüfung und Tabellen-Whitelist | workflow | — |
| `access-boundaries` | `calendar-schedule` | Kalenderplan: Minuten, Sommerzeit und Wiederholungsstunde | workflow | — |
| `access-boundaries` | `office-default-template` | Meeting-Standardvorlage ist pro Büro eindeutig | workflow | — |
| `access-boundaries` | `admin-role-guard` | Globale Rollenänderung: Plattformrecht und gültige Rolle erforderlich | workflow | — |
| `access-boundaries` | `foreign-tenant` | Schreiben mit nicht zugehöriger Büro-ID wird verweigert | workflow | — |
| `access-boundaries` | `create-request` | Eigene Testanfrage für Rollenprüfung anlegen | db | — |
| `access-boundaries` | `role-decision` | Entscheidungsfunktion respektiert die aktuelle Rolle | workflow | — |
| `appointment-briefing-lifecycle` | `personal-sent-changes` | Gemeldete Änderungen nur heute und persönlich ausblendbar | logic | — |
| `appointment-briefing-lifecycle` | `day-appointment-progress` | Dein Tag: vergangen, laufend und als nächstes | logic | — |
| `appointment-briefing-lifecycle` | `transit-connection-fallback` | Bahnverbindung: beste Wahl und stiller Rückfall auf die Schätzung | logic | — |
| `appointment-briefing-lifecycle` | `travel-known-axes` | Bekannte Büro-Achsen: verifizierte Reisezeit ohne Geokodierung | logic | — |
| `appointment-briefing-lifecycle` | `appointment-change-rules` | Terminänderung: Schnellwahl, eigene Zeit, Ort und Hinweis-Chip | logic | — |
| `appointment-briefing-lifecycle` | `preparation-after-change` | Terminänderung: Zeit- und Ortsänderung macht die Vorbereitung zur persönlichen Handlung | logic | — |
| `appointment-briefing-lifecycle` | `dashboard-briefing-status` | Dashboard-Briefing: Auftrag, Entscheidung und Freigabe | logic | — |
| `appointment-briefing-lifecycle` | `appointment-dashboard-contact` | Termin-Fokus: Telefon hat Vorrang vor E-Mail | logic | — |
| `appointment-briefing-lifecycle` | `appointment-dashboard-key-points` | Termin-Fokus: markierte Stichpunkte und Dauer des Beitrags | logic | — |
| `appointment-briefing-lifecycle` | `appointment-dashboard-sources` | Termin-Fokus: Kalenderangabe vor Briefing, Ausblenden bleibt Ausblenden | logic | — |
| `appointment-briefing-lifecycle` | `appointment-deputy-focus-editor` | Editor „Für den Abgeordneten“: nur geänderte Terminfelder, kein zweiter Datensatz | logic | — |
| `appointment-briefing-lifecycle` | `appointment-dress-code-vocabulary` | Kleiderordnung: ein Wortschatz in Kalender, Briefing und Dashboard | logic | — |
| `appointment-briefing-lifecycle` | `appointment-briefing-key-points` | Das Wichtigste: Markierungen als Referenz, Freigabe entscheidet | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-preview` | Vorschau: dieselbe Karte und Ableitung wie „Als Nächstes“, ohne Speichern | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-timing` | Fokuszeit: Countdown, Puffer, überfällige Abfahrt und Anschlusskonflikte | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-window` | Große Terminkarte ab sechs Stunden und Anschlusstermin in Dein Tag | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-precedence-changes` | Datenvorrang, Terminänderung, Abfahrtskonflikt und Ladefehler | logic | — |
| `appointment-briefing-lifecycle` | `briefing-role-approval` | Rollenrechte und Freigaben: Zuarbeit reicht nicht zum Entscheiden | logic | — |
| `appointment-briefing-lifecycle` | `mobile-focus-layout` | Mobile Darstellung: kurze interne Termine als Hinweis, sonst kompakt | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-templates` | Terminvorlagen: mandantenbezogen, übernehmbar und vor dem Speichern änderbar | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-templates-edit` | Terminvorlagen bearbeiten und umbenennen: gleiche Prüfung wie beim Anlegen | logic | — |
| `appointment-briefing-lifecycle` | `appointment-feedback-drafts-memory` | Private Entwürfe, Zusage-Gedächtnis und eindeutige Personennamen | logic | — |
| `appointment-briefing-lifecycle` | `office-debrief-memory-handoff` | Nachbereitung und Abgeordneten-Dialog: Zusage und Erkenntnis ins Kontaktgedächtnis, ohne doppelte Aufgabe | logic | — |
| `appointment-briefing-lifecycle` | `appointment-travel-weather-forecast` | Fahrtzeit-Schätzung mit Ausgangsort und Wetterprognose zum Termin | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-suggestions` | Vorschläge: eindeutige Quellen, keine Überschreibung | logic | — |
| `appointment-briefing-lifecycle` | `appointment-dashboard-focus` | Termin-Fokus: Größe, Abfahrt und laufender Termin | logic | — |
| `appointment-briefing-lifecycle` | `office-debrief-inbox` | Nachbereitung: Zusagen priorisieren und Quelle anzeigen | logic | — |
| `appointment-briefing-lifecycle` | `today-priorities` | Heute zuerst: Rangfolge und Berliner Tagesgrenzen | logic | — |
| `appointment-briefing-lifecycle` | `visible-seven` | Heute zuerst: bevorstehender Termin bleibt unter den sieben sichtbaren Empfehlungen | logic | — |
| `appointment-briefing-lifecycle` | `comparable-deadlines` | Heute zuerst: gleiche Frist ergibt unabhängig von der Objektart dasselbe Fristband | logic | — |
| `appointment-briefing-lifecycle` | `debrief-waiting` | Terminrückmeldungen: Relevanz nach Wartezeit, bewusste Skips zählen nicht | logic | — |
| `appointment-briefing-lifecycle` | `promise-preparation` | Zusagen: Vorlauf vor der Frist, ferner nur Rückläufer | logic | — |
| `appointment-briefing-lifecycle` | `office-feedback` | Bürorückmeldung: Abschluss, Erinnerung und ältere Termine | logic | — |
| `appointment-briefing-lifecycle` | `office-feedback-promise-suggestions` | Bürorückmeldung: Vorschläge für Zusagen | logic | — |
| `appointment-briefing-lifecycle` | `office-debrief-edit-promise` | Nachbereitung: Zusage und Frist im Büro bearbeiten | logic | — |
| `appointment-briefing-lifecycle` | `day-summary` | Tagesüberblick: leere Tage, laufende Termine, Briefings und offene Rückmeldungen | logic | — |
| `appointment-briefing-lifecycle` | `preparation-lead` | Briefing-Vorlauf nach Aufwand statt 24 Stunden vor der Frist | logic | — |
| `appointment-briefing-lifecycle` | `approval-priority` | Briefing-Freigabe: vorgelegte Briefings bei Entscheidern nach dem Termin | logic | — |
| `appointment-briefing-lifecycle` | `reminder` | Briefing-Hinweis: Zuständigkeit, Vorlauf und Montag | logic | — |
| `appointment-briefing-lifecycle` | `rules` | Regeln: nur Entscheider geben frei; Frist am Vortag 12:00 | logic | — |
| `appointment-briefing-lifecycle` | `model` | Regeln: Kurz/Dossier-Umrechnung, Live nur am Termintag, Folgeaufgabe, Abschluss | logic | — |
| `appointment-briefing-lifecycle` | `create` | Termin anlegen (Briefing offen) | db | — |
| `appointment-briefing-lifecycle` | `appointment-tenant-boundary` | Termin bleibt im eigenen Büro | workflow | — |
| `appointment-briefing-lifecycle` | `change-alert` | Eil-Änderung mit neuer Zeit und Hinweis speichern | workflow | — |
| `appointment-briefing-lifecycle` | `assign` | Briefing vergeben → Aufgabe entsteht | workflow | — |
| `appointment-briefing-lifecycle` | `submit` | Vorlegen → Ball bei Abgeordnete/r | workflow | — |
| `appointment-briefing-lifecycle` | `approve` | Freigeben → Aufgabe erledigt | workflow | — |
| `appointment-briefing-lifecycle` | `none` | „Kein Briefing“ setzt Status und löst Aufgabe | workflow | — |
| `appointment-briefing-lifecycle` | `accept-with-briefing` | Zusage im Jour Fixe vergibt Briefing in einem Schritt | workflow | — |
| `case-item-lifecycle` | `rules` | Regeln prüfen: Schritt, Wiedervorlage, Fristen (ohne Datenbank) | logic | — |
| `case-item-lifecycle` | `today-priorities` | Heute zuerst: eigene Vorgänge am Zug, fälliges Nachfassen und Wartezeit erscheinen genau einmal | logic | — |
| `case-item-lifecycle` | `urgent-today` | Ausdrücklich dringende Aufgaben und Vorgänge bleiben unabhängig von der Frist „Heute relevant“ | logic | — |
| `case-item-lifecycle` | `older-action-first` | Gleichrangige Empfehlungen: länger bestehender Handlungsbedarf zuerst, Alphabet zuletzt | logic | — |
| `case-item-lifecycle` | `stalled-step-visible` | Heute zuerst: ein liegen gebliebener eigener Handlungsschritt behält einen sichtbaren Platz | logic | — |
| `case-item-lifecycle` | `waiting-start` | Wartezeit beginnt mit dem aktuellen Handlungsschritt bzw. der Zuständigkeit, nicht mit der Anlage oder einer Änderung | logic | — |
| `case-item-lifecycle` | `closed-reasons` | Verschwundene Empfehlungen: erledigt, übergeben, zurückgestellt, nicht mehr relevant – nur mit Beleg | logic | — |
| `case-item-lifecycle` | `impact-order` | Gleiche Frist: blockierende Abläufe vor Verpflichtungen gegenüber Dritten vor organisatorischen Korrekturen | logic | — |
| `case-item-lifecycle` | `hold-conflict` | Wiedervorlage bleibt respektiert, nahe Endfrist und heute fällige Schrittfrist werden als Konflikt sichtbar | logic | — |
| `case-item-lifecycle` | `priority-levels` | Prioritätsstufen sind benannt, eindeutig und tragen dieselbe Begründung wie ihre Einordnung | logic | — |
| `case-item-lifecycle` | `waiting-parties` | Andere Personen und Folgeschritte: wartende persönliche Handlungen stehen mindestens bei Rang 5 | logic | — |
| `case-item-lifecycle` | `clarification-visibility` | Zuständigkeitslücken: nur die Büroleitung sieht die Klärung, je Sachverhalt einmal | logic | — |
| `case-item-lifecycle` | `leave-actions` | Personal & Urlaub: Freigaben, Rückfragen und fehlende Angaben nur für administrierte Personen | logic | — |
| `case-item-lifecycle` | `vacation-day-counting` | Urlaubskonto, Statistik und Resturlaub nutzen dieselbe Tageszählung | logic | — |
| `case-item-lifecycle` | `leave-decisions` | Urlaubsentscheidung: zulässige Übergänge und feste Benachrichtigungsadressaten | logic | — |
| `case-item-lifecycle` | `leave-carry-over-expiry` | Resturlaub: am 31.03. noch gültig, ab 01.04. in Konto, Statistik und Übertrag 0 | logic | — |
| `case-item-lifecycle` | `leave-day-counting-parity` | Monats-Soll und Urlaubskonto zählen für Teilzeit dieselben Arbeitstage | logic | — |
| `case-item-lifecycle` | `leave-handover` | Urlaubsübergabe: Verantwortliche, Fristen und Rückkehr-Fristen sind eindeutig | logic | — |
| `case-item-lifecycle` | `time-issues` | Arbeitszeiten: nur tatsächliche Klärungsfälle, fehlende Tage gesammelt statt täglich | logic | — |
| `case-item-lifecycle` | `question-actions` | Rückfragen: nur unbeantwortete Fragen an mich, Erwähnungen ohne Frage zählen nicht | logic | — |
| `case-item-lifecycle` | `today-target-reachability` | Heute zuerst: jedes Ziel ist mit der empfangenden Rolle erreichbar | logic | — |
| `case-item-lifecycle` | `today-source-registry` | Heute zuerst: Quellen-Registry trägt Scope, Dedupe und Fehlerlabels | logic | — |
| `case-item-lifecycle` | `today-recently-completed` | Heute zuerst: verschwundene Empfehlungen nur nach Rückkehr neutral nachweisen | logic | — |
| `case-item-lifecycle` | `decision-follow-up` | Selbst initiierte Entscheidung: Nachfassen erst nach der üblichen Antwortzeit | logic | — |
| `case-item-lifecycle` | `completion-delete-rules` | Abschluss-, Lösch- und Anonymisierungsregeln (ohne Datenbank) | logic | — |
| `case-item-lifecycle` | `create` | Vorgang anlegen + Standardwerte (Büro am Zug, kein Schritt) | db | — |
| `case-item-lifecycle` | `interactions` | Interaktionen erfassen (Anruf, Mail, Treffen) | db | — |
| `case-item-lifecycle` | `gdpr-fields` | DSGVO-Feldliste zeigt auf vorhandene Spalten | db | — |
| `case-item-lifecycle` | `interaction-mention` | Erwähnung in Interaktion → Meldung im Mandanten des Vorgangs | db | — |
| `case-item-lifecycle` | `draft-no-resubmission` | Am Zug nur vorbereiten → keine Wiedervorlage | db | — |
| `case-item-lifecycle` | `set-step` | Schritt festlegen mit Frist → Wiedervorlage + Verlauf | db | — |
| `case-item-lifecycle` | `office-task` | Büroschritt erzeugt genau eine verknüpfte Aufgabe | workflow | — |
| `case-item-lifecycle` | `reverse-task` | Aufgabe erledigen schließt den zugehörigen Vorgangsschritt | workflow | — |
| `case-item-lifecycle` | `ministry` | Am Zug: Ministerium (21-Tage-Frist + Verlauf) | db | — |
| `case-item-lifecycle` | `handover` | Übergabe an zweite Person über Freigabe-Funktion | workflow | — |
| `case-item-lifecycle` | `decision` | Entscheidung anfordern + abstimmen | db | — |
| `case-item-lifecycle` | `dayslip` | Auf Tageszettel → Link übersteht erneutes Laden | db | — |
| `case-item-lifecycle` | `jour-fixe` | Auf Jour fixe setzen | db | — |
| `case-item-lifecycle` | `onsite` | Ortstermin anfragen (Eingang per: Vorgang) | db | — |
| `case-item-lifecycle` | `step-done` | Schritt erledigt → Schritt leer, „Schritt festlegen“ erscheint wieder | db | — |
| `case-item-lifecycle` | `timeline-append-only` | Verlauf ist append-only: Ändern und Löschen werden abgewiesen | workflow | — |
| `case-item-lifecycle` | `access-rules` | Vertraulichkeit: strenge Stufe bleibt außen vor, Teilnehmerrolle steuert Schreiben | workflow | — |
| `case-item-lifecycle` | `completion-constraint` | Abschluss ohne Abschlussnotiz wird abgewiesen, Fristenlisten-Patch schließt | db | — |
| `case-item-lifecycle` | `ball-since` | Wartezeit: Sachbearbeitung setzt sie nicht zurück, Zuständigkeitswechsel schon | db | — |
| `case-item-lifecycle` | `complete` | Vorgang abschließen | db | — |
| `case-item-lifecycle` | `tenant-boundary` | Vorgang lässt sich keinem fremden Büro zuordnen | workflow | — |
| `daily-briefing-lifecycle` | `relative-read-day` | Lesebestätigung unterscheidet heute und gestern in Berlin | logic | — |
| `daily-briefing-lifecycle` | `read-ahead` | Vorliegende Tagesbriefings vorab lesen | logic | — |
| `daily-briefing-lifecycle` | `collapse-read-briefing` | Nur gelesene Tagesbriefings einklappen | logic | — |
| `daily-briefing-lifecycle` | `read-receipt-time` | Lesezeitpunkt als Berliner Uhrzeit anzeigen | logic | — |
| `daily-briefing-lifecycle` | `date-chips` | Morgen und übermorgen sind Berliner Kalendertage | logic | — |
| `daily-briefing-lifecycle` | `appointment-readiness` | Tagesbriefing zeigt fehlende Terminangaben und Ausfüllstand | logic | — |
| `daily-briefing-lifecycle` | `office-preparation-window` | Büro-Vorbereitungsliste: sieben Tage, kein Briefing ohne Auftrag | logic | — |
| `daily-briefing-lifecycle` | `reject-today` | Vortag-Regel: Briefing für heute wird abgelehnt | db | — |
| `daily-briefing-lifecycle` | `create-yesterday` | Briefing für morgen anlegen | db | — |
| `daily-briefing-lifecycle` | `create-today` | Briefing für übermorgen anlegen | db | — |
| `daily-briefing-lifecycle` | `verify-list` | Beide Briefings für Tenant lesbar | db | — |
| `day-slip-lifecycle` | `list-filters` | Tageszettel nach Dringlichkeit, Verknüpfung und offenen Zeilen filtern | logic | — |
| `day-slip-lifecycle` | `write` | Tageszettel mit 4 verlinkten Zeilen speichern | db | — |
| `day-slip-lifecycle` | `reload` | Neuladen: alle Links + Sprungziele vorhanden | db | — |
| `day-slip-lifecycle` | `carry` | Offene Zeilen auf Folgetag übernehmen (Links bleiben) | db | — |
| `day-slip-lifecycle` | `no-duplicate-carry` | Erneute Übernahme erzeugt keine doppelten Zeilen | logic | — |
| `day-slip-lifecycle` | `foreign-tenant-blocked` | Schreiben in einen fremden Mandanten wird serverseitig verweigert | db | — |
| `day-slip-lifecycle` | `tenant-scoped-ids` | Export-Schlüssel und lokaler Cache sind am Mandanten getrennt | logic | — |
| `day-slip-lifecycle` | `merge-parallel-edits` | Parallele Änderungen werden über die Zeilen-IDs zusammengeführt | logic | — |
| `day-slip-lifecycle` | `merge-three-way` | Dreiseitige Zusammenführung: Löschung, Formatierung, Reihenfolge, Wiedereröffnung und Metadaten | logic | — |
| `day-slip-lifecycle` | `template-flag-persisted` | Vorlagenentscheidung bleibt nach Speichern und Neuladen erhalten | db | — |
| `day-slip-lifecycle` | `link-state-reconcile` | Verknüpfte Zeilen folgen Erledigung, Wiedereröffnung, Frist und Löschung | logic | — |
| `day-slip-lifecycle` | `local-undo` | Lokales Rückgängig: Übernahme, Vorlage und Verschiebung nur unverändert, bearbeitete Zeile bleibt | logic | — |
| `day-slip-lifecycle` | `template-from-appointment` | Ausschuss-Vorlage zählt nur die Terminkategorie, nie den Titel | logic | — |
| `day-slip-lifecycle` | `start-injection-once` | Vorlage, Wochenplan und Routinen entscheiden einmal pro Tag | logic | — |
| `day-slip-lifecycle` | `week-plan-manual-adoption` | Fehlende Wochenplan-Zeilen bleiben sichtbar und lassen sich nachtragen | logic | — |
| `day-slip-lifecycle` | `navigation-rules` | Frühere Tage lesbar, Zukunft gesperrt | logic | — |
| `day-slip-lifecycle` | `open-past-days` | Offene frühere Tage werden aufgelistet | logic | — |
| `day-slip-lifecycle` | `snooze-presets` | Snooze-Vorschläge ohne doppeltes Ziel | logic | — |
| `day-slip-lifecycle` | `template-decision` | Wochentag-Vorlage nur an unbegonnenen Zetteln, Entscheidung je Tag festgehalten | logic | — |
| `day-slip-lifecycle` | `complete-linked-task` | Abhaken erledigt die verknüpfte Originalaufgabe | db | — |
| `day-slip-lifecycle` | `export-idempotent` | Export trifft dasselbe Ziel ohne Dublette | db | — |
| `day-slip-lifecycle` | `foreign-slip-blocked` | Fremder Zettel bleibt schreib- und lesegeschützt | db | — |
| `day-slip-lifecycle` | `mood-persisted` | Stimmung bleibt nach Speichern und Neuladen erhalten | db | — |
| `day-slip-lifecycle` | `archive-after-reload` | Archiv trennt abgeschlossene und offene Tage nach dem Neuladen | db | — |
| `day-slip-lifecycle` | `delete-undo` | Löschen mit Rückgängig erhält Reihenfolge und Verknüpfung | logic | — |
| `day-slip-lifecycle` | `undo-after-actions` | Abhaken, Löschen und Abschließen lassen sich zurücknehmen | logic | — |
| `day-slip-lifecycle` | `sync-transparency` | Sync-Zustand, Wochenrückblick und Zeilenverlauf sagen die Wahrheit | logic | — |
| `day-slip-lifecycle` | `carry-age` | Dreimal mitgenommene Zeilen tragen ein Alterszeichen und fragen „Noch aktuell?“ | logic | — |
| `day-slip-lifecycle` | `line-shortcuts` | Getippte Kürzel werden erkannt und aufgelöst | logic | — |
| `day-slip-lifecycle` | `outline-rules` | Alt+↑/↓ verschiebt Zeilen, Tab rückt Unterpunkte ein | logic | — |
| `day-slip-lifecycle` | `archive-status` | Archiv trennt erledigt von zugewiesen und bleibt durchsuchbar | logic | — |
| `day-slip-lifecycle` | `cross-day-search` | Volltextsuche filtert Zeilen nach Text, Status, Entität und Zeitraum | logic | — |
| `day-slip-lifecycle` | `close-overview` | Tagesabschluss bündelt Fristen, Zusagen, Aufgaben, Unzugeordnetes und Wiedervorlagen | logic | — |
| `decision-lifecycle` | `dashboard-nudges` | Anstupsen: zehn Sekunden und 24-Stunden-Sperre | logic | — |
| `decision-lifecycle` | `dashboard-nudge-visibility` | Anstups-Hinweis mit relativen Tagen, Ausblenden und Ablauf | logic | — |
| `decision-lifecycle` | `dashboard-voting` | Dashboard: nur eigene ausstehende Abstimmungen, keine eigenen Anfragen | logic | — |
| `decision-lifecycle` | `create` | Entscheidung anlegen (active) | db | — |
| `decision-lifecycle` | `add-participant` | Teilnehmer (sich selbst) hinzufügen | db | — |
| `decision-lifecycle` | `withdraw-responses` | Ja, Nein und Rückfrage speichern und nachweisbar zurücknehmen | workflow | — |
| `decision-lifecycle` | `withdraw-task-vote` | Rücknahme eines Votums an einer verknüpften Aufgabe | workflow | — |
| `decision-lifecycle` | `check-options` | Default-Antwortoptionen prüfen | db | — |
| `decision-lifecycle` | `change-vote-history` | Antwort ändern und den bisherigen Stand im Verlauf behalten | workflow | — |
| `decision-lifecycle` | `decision-attachments` | Anhang-Metadaten an die Entscheidung hängen, lesen und entfernen | workflow | — |
| `decision-lifecycle` | `comments-and-reactions` | Kommentar, Antwort und Emoji-Reaktion speichern und entfernen | workflow | — |
| `decision-lifecycle` | `notifications` | Meldungen entstehen im Mandanten der Entscheidung | workflow | — |
| `decision-lifecycle` | `invitation-dispatch` | Einladungsversand wird serverseitig eingestellt und übernommen | workflow | — |
| `decision-lifecycle` | `lifecycle-notifications` | Frist, Rückzug, Ergebnis und direkte Antwort melden | workflow | — |
| `decision-lifecycle` | `delivery-preferences` | Persönliche Zustellfrequenz und Ruhezeiten respektieren | workflow | — |
| `decision-lifecycle` | `digest-items` | Digest zeigt Einzelmeldungen mit Person und Sprungziel | workflow | — |
| `decision-lifecycle` | `comment-mentions` | Direkte Erwähnungen sofort und außerhalb des Digests zustellen | workflow | — |
| `decision-lifecycle` | `deadline-reminders` | Frist-Erinnerungen 24 h/2 h einmalig und mit Ruhezeiten | workflow | — |
| `decision-lifecycle` | `deadline-rearm` | Verlängerte Frist erinnert Teilnehmende und Ersteller erneut | workflow | — |
| `decision-lifecycle` | `notification-effect-insights` | Wirkungsansicht priorisiert Abschaltungen, Push-Lücken und Trigger-Fehler | logic | — |
| `decision-lifecycle` | `notification-email` | Entscheidungs-Meldungen per E-Mail aus der Outbox | workflow | — |
| `decision-lifecycle` | `creator-deadline-warnings` | Ersteller-Warnung vor Ablauf, bei Überfälligkeit und zu offenen Rückfragen | workflow | — |
| `decision-lifecycle` | `inbox-hygiene` | Anfrage-Meldungen beim Öffnen lesen und beim Archivieren verfallen lassen | workflow | — |
| `decision-lifecycle` | `digest-result-person` | Digest-Ergebnis ohne Person, Kommentar und Reaktion mit Person | workflow | — |
| `decision-lifecycle` | `result-summary` | Ergebniszahlen in Meldung und Digest | workflow | — |
| `decision-lifecycle` | `quiet-push-catchup` | Ruhezeit-Pushes nach Ende der Ruhezeit einmalig nachholen | workflow | — |
| `decision-lifecycle` | `daily-digest` | Optionaler Tagesüberblick über mehrere Entscheidungen und eigene Rückfragen | workflow | — |
| `decision-lifecycle` | `notification-metrics` | Zustellungen, Abschaltquote, Antwortzeit, Anstupser und Trigger-Fehler messen | workflow | — |
| `decision-lifecycle` | `notification-actions` | Aus der Meldung abstimmen und Antwort aktualisieren | workflow | — |
| `decision-lifecycle` | `single-vote-path` | Detailansicht und Link/Matrix schreiben dieselbe Antwortzeile | workflow | — |
| `decision-lifecycle` | `discussion-write-path` | Ersteller-Antwort und Rückfragen laufen serverseitig | workflow | — |
| `decision-lifecycle` | `email-vote-confirmation` | E-Mail-Link stimmt nie ohne Bestätigung ab | logic | — |
| `decision-lifecycle` | `token-security` | Antwortlinks laufen ab, sind widerrufbar und prüfen die Büromitgliedschaft | workflow | — |
| `decision-lifecycle` | `read-access-guards` | Lesende Token- und Matrix-Pfade prüfen die zentrale Berechtigung | workflow | — |
| `decision-lifecycle` | `server-rules` | Frist, Statusübergänge und Antwortoptionen prüft die Datenbank | workflow | — |
| `decision-lifecycle` | `vote-idempotency` | Wiederholte Stimmen ändern nichts und erzeugen keine Duplikate | workflow | — |
| `decision-lifecycle` | `follow-ups` | Brief- und Terminfolgen wendet die Datenbank für jeden Kanal an | workflow | — |
| `decision-lifecycle` | `follow-up-retries` | Fehlgeschlagene Folgeaktionen werden persistent und idempotent wiederholt | workflow | — |
| `decision-lifecycle` | `outcome-rules` | Beschlussermittlung wertet alle Antwortoptionen und die Regel aus | workflow | — |
| `decision-lifecycle` | `digest` | Meldungen werden gebündelt und nur der Digest wird gepusht | workflow | — |
| `decision-lifecycle` | `set-open` | Status auf 'open' | db | — |
| `decision-lifecycle` | `archive` | Archivieren | db | — |
| `decision-lifecycle` | `verify` | Verifikation | db | — |
| `decision-lifecycle` | `search-cursor` | Volltextsuche und Cursor-Seiten für offen und archiviert | workflow | — |
| `decision-lifecycle` | `archive-retention-audit` | Löschsperren, Aufbewahrung und Audit für Entscheidungen | workflow | — |
| `decision-lifecycle` | `nudge-boundary` | Fremde oder unbekannte Entscheidung lässt sich nicht anstupsen | workflow | — |
| `decision-lifecycle` | `deputy-queue-tasks` | Beim Abgeordneten: offene Aufgaben mit Handlungsschritt, verknüpfte Entscheidung ohne Dopplung | workflow | — |
| `decision-lifecycle` | `deputy-queue-approvals` | Beim Abgeordneten: Briefe, Presse, Social und Protokolle aus der Unterschriftenmappe | workflow | — |
| `decision-lifecycle` | `deputy-queue-briefing` | Beim Abgeordneten: Terminbriefing zur Freigabe mit bevorstehendem Termin | workflow | — |
| `decision-lifecycle` | `deputy-queue-requests` | Beim Abgeordneten: entscheidungsreife Terminanfragen | workflow | — |
| `decision-lifecycle` | `deputy-queue-leave` | Beim Abgeordneten: eigene Urlaubs- und Stornierungsanträge | workflow | — |
| `decision-lifecycle` | `deputy-queue-nudges` | Beim Abgeordneten: Freigaben anstupsen, letzte Erinnerung und 24-Stunden-Sperre | workflow | — |
| `decision-lifecycle` | `deputy-queue-handovers` | Beim Abgeordneten: übergebene Vorgangsschritte und Gesprächsanfragen | workflow | — |
| `decision-lifecycle` | `outbox-hardening` | Outbox: Nachttrag, Doppelversand, Worker-Abbruch und Backoff | workflow | — |
| `decision-lifecycle` | `vote-revision` | Rücknahme und Änderung von Voten samt Folgeaktionen | workflow | — |
| `decision-lifecycle` | `phase-model` | Statusmodell: Abstimmung, Rückfragen, Beschluss, Umsetzung, Archiv | workflow | — |
| `decision-lifecycle` | `security-boundaries` | Sicherheit: Mandantengrenzen, RLS, RPC- und Storage-Rechte | workflow | — |
| `decision-lifecycle` | `notification-single-path` | Benachrichtigungen: ein E-Mail-Pfad je Ereignis | workflow | — |
| `decision-lifecycle` | `edit-transaction` | Bearbeiten als Transaktion: Teilnehmerwechsel und Votenschutz | workflow | — |
| `decision-lifecycle` | `typed-references` | Typisierte Verknüpfungen: Brief- und Terminbezug ohne Textmarker | workflow | — |
| `decision-lifecycle` | `nudge-open-decision` | Offene Entscheidung anmahnen: Eintrag, Meldung und 24-Stunden-Sperre | workflow | — |
| `event-planning-lifecycle` | `create-event-planning` | Event-Planung anlegen | db | — |
| `event-planning-lifecycle` | `create-dates` | Zwei Terminoptionen (eine bestätigt) | db | — |
| `event-planning-lifecycle` | `create-speakers` | Speaker (2) | db | — |
| `event-planning-lifecycle` | `create-contact` | Ansprechpartner anlegen | db | — |
| `event-planning-lifecycle` | `create-checklist` | Checkliste mit social_media + rsvp Items | db | — |
| `event-planning-lifecycle` | `create-timeline` | Timeline-Zuweisung für erstes Item | db | — |
| `event-planning-lifecycle` | `deadline-personal-action` | Checklistenpunkte zählen für Leitung und zugewiesene Personen, nicht für bloßes Bearbeitungsrecht | logic | — |
| `event-planning-lifecycle` | `today-planning-steps` | Offene Checklistenpunkte folgen dem Veranstaltungstermin, ohne doppelt zu erscheinen | logic | — |
| `event-planning-lifecycle` | `planning-preparation-lead` | Veranstaltungsvorbereitung: fachliche Vorlaufzeit macht umfangreiche Schritte früher relevant | logic | — |
| `event-planning-lifecycle` | `verify` | Vollständigkeit prüfen | db | — |
| `letter-lifecycle` | `create-letter` | Briefentwurf mit Empfänger anlegen | db | — |
| `letter-lifecycle` | `invalid-transition` | Direkter Sprung vom Entwurf zu versendet ist verboten | logic | — |
| `letter-lifecycle` | `db-invalid-transition` | Datenbank weist Entwurf → versendet ab | workflow | — |
| `letter-lifecycle` | `attachment` | Echte Anlage hochladen und Inhalt zurücklesen | workflow | — |
| `letter-lifecycle` | `return-targets` | Rückgabeziele folgen dem Freigabemodell | logic | — |
| `letter-lifecycle` | `today-priorities` | Heute zuerst: Freigabe, Versand und Überarbeitung von Briefen und Pressemitteilungen | logic | — |
| `letter-lifecycle` | `approval-register` | Gemeinsames Freigabe-Register: Brief, Pressemitteilung und Redaktionsbeitrag folgen denselben Schritten | logic | — |
| `letter-lifecycle` | `assign-reviewer` | Aktuelles Konto als Prüfer zuweisen | workflow | — |
| `letter-lifecycle` | `comment-on-passage` | Kommentar mit Textstelle anlegen und als erledigt markieren | workflow | — |
| `letter-lifecycle` | `return-with-reason` | Brief mit Begründung aus der Prüfung zurückgeben | workflow | — |
| `letter-lifecycle` | `resubmit-after-return` | Nach der Rückgabe erneut zur Prüfung einreichen | workflow | — |
| `letter-lifecycle` | `approve-by-rpc` | Zustimmung schaltet den Brief frei: eine Versandaufgabe, Freigabe-RPC bleibt idempotent | workflow | — |
| `letter-lifecycle` | `archive` | Versandstatus, Archiv-PDF und Folgeaufgabe über Anwendungsfunktion | workflow | — |
| `letter-lifecycle` | `verify-archive` | Archivdatei und Folgeaufgabe sind tatsächlich vorhanden | db | — |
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
| `quick-note-lifecycle` | `login-destination` | Anmeldung: interne Rücksprungziele prüfen | logic | — |
| `quick-note-lifecycle` | `dictation-commands` | Notizen: Diktatbefehle und Rechtszitate erkennen | logic | — |
| `quick-note-lifecycle` | `note-deep-links` | Notizen: Deep Links zeigen auf die eigene Notizseite | logic | — |
| `quick-note-lifecycle` | `offline-metadata` | Notizen: Metadaten offline vormerken, Status sauber trennen | logic | — |
| `quick-note-lifecycle` | `offline-conflict-repair` | Notizen: Metadatenkonflikte bleiben wiederholbar, verwaiste Nachfolger werden frei | logic | — |
| `quick-note-lifecycle` | `offline-outbox-diagnostics` | Notizen: Outbox nennt Art, Alter, Fehlerklasse und blockierte Kette | logic | — |
| `quick-note-lifecycle` | `offline-sync-telemetry` | Notizen: Sync-Telemetrie bleibt ohne Inhalte und IDs | logic | — |
| `quick-note-lifecycle` | `quick-note-retention` | Notizen: Aufbewahrung und Längen sind begrenzt | logic | — |
| `quick-note-lifecycle` | `quick-note-quotas` | Notizen: Quoten begrenzen Schreibvorgänge, Versionen und Quittungen | logic | — |
| `quick-note-lifecycle` | `quick-note-pagination` | Notizen: Seiten folgen dem Keyset-Cursor ohne Lücken | logic | — |
| `quick-note-lifecycle` | `quick-note-storage-pages` | Archiv/Papierkorb: Cursor bleibt an Sicht, Suche und Filter gebunden | logic | — |
| `quick-note-lifecycle` | `quick-note-search` | Notizen: Volltextsuche bleibt beim Cursor und beim Offline-Stand | logic | — |
| `quick-note-lifecycle` | `local-data-cleanup` | Lokale Daten: sensible Bestände verlassen das Gerät bei Abmeldung | logic | — |
| `quick-note-lifecycle` | `local-data-registry` | Lokale Daten: ein Register für alle Bestände, Wächter gegen Lücken | logic | — |
| `quick-note-lifecycle` | `local-retention` | Notizen: lokale Kopien und Entwürfe verfallen nach fester Frist | logic | — |
| `quick-note-lifecycle` | `orphan-draft-cleanup` | Notizen: verwaiste Entwürfe bleiben auf Notiz und Arbeitsbereich begrenzt | logic | — |
| `quick-note-lifecycle` | `signout-warning` | Abmelden: Warnung vor Matrix-Schlüssel, Notizen und Tageszetteln | logic | — |
| `quick-note-lifecycle` | `signout-recheck` | Abmelden: nach der Bestätigung erneut prüfen und erneut warnen | logic | — |
| `quick-note-lifecycle` | `multi-tab-signout` | Mehr-Tab-Abmeldung: Handshake, Sperrflag und Nachbereitung | logic | — |
| `quick-note-lifecycle` | `pending-cleanup` | Ausstehende Nachbereinigung: ohne Anmeldung beim Start abschließen | logic | — |
| `quick-note-lifecycle` | `session-end-cleanup` | Sitzungsende ohne Abmeldung: Ablauf und Widerruf räumen auf | logic | — |
| `quick-note-lifecycle` | `session-memory-reset` | Abmelden: Arbeitsspeicher ohne fremde Kontodaten | logic | — |
| `quick-note-lifecycle` | `session-identity` | Sitzungen je Supabase-Sitzung statt je User-Agent | logic | — |
| `quick-note-lifecycle` | `session-row-after-signout` | Sitzungszeile erst nach bestätigtem Sitzungsende löschen | logic | — |
| `quick-note-lifecycle` | `signout-sequence` | Abmelden: erst begrenzt synchronisieren, dann zählen, dann Matrix trennen und immer abmelden | logic | — |
| `quick-note-lifecycle` | `abortable-sync` | Abmelden: laufende Synchronisation wirklich abbrechen | logic | — |
| `quick-note-lifecycle` | `signout-cleanup-notice` | Abmelden: Reste ausdrücklich melden und erneut bereinigen | logic | — |
| `quick-note-lifecycle` | `cleanup-session-binding` | Schneller Kontowechsel: Bereinigung bleibt an die alte Sitzung gebunden | logic | — |
| `quick-note-lifecycle` | `matrix-server-revocation` | Abmelden entwertet den Matrix-Zugang am Homeserver | logic | — |
| `quick-note-lifecycle` | `recovery-key-backup` | Matrix-Schlüssel: einmal anzeigen, Kopie bestätigen, sonst warnen | logic | — |
| `quick-note-lifecycle` | `recovery-key-backup-verification` | Schlüsselsicherung: technisch geprüft statt bestätigt | logic | — |
| `quick-note-lifecycle` | `local-purge-scope` | Notizen: lokale Bereinigung trifft nur den abgemeldeten Benutzer | logic | — |
| `quick-note-lifecycle` | `notification-types` | Notiz-Meldungstypen sind für den Mandanten geseedet | db | — |
| `quick-note-lifecycle` | `share-notification-tenant` | Notiz-Freigabe meldet im Mandanten der Notiz | db | — |
| `quick-note-lifecycle` | `create` | Notiz mit Priorität, Farbe und Schlagworten anlegen | db | — |
| `quick-note-lifecycle` | `tenant-boundary` | Mandantengrenze und Schreibrechte: keine fremde Zeile, kein direktes INSERT | workflow | — |
| `quick-note-lifecycle` | `single-write-path` | Notizen: Inhalt nur über die Speicher-RPC, Historie und Quittungen gesperrt | workflow | — |
| `quick-note-lifecycle` | `pin` | Anheften + Priorität erhöhen | db | — |
| `quick-note-lifecycle` | `to-task` | Aus Notiz eine Aufgabe machen (verknüpft) | db | — |
| `quick-note-lifecycle` | `decision-links` | Entscheidung atomar verknüpfen und Folgeaufgabe mit Herkunft erzeugen | workflow | — |
| `quick-note-lifecycle` | `archive` | Archivieren | db | — |
| `social-content-lifecycle` | `draft-delete-permissions` | Entwürfe löschen nach Zuständigkeit und Status | logic | — |
| `social-content-lifecycle` | `today-priorities` | Heute zuerst: Überarbeitung, Freigabe, Veröffentlichung und Fertigstellung erscheinen genau einmal | logic | — |
| `social-content-lifecycle` | `editorial-merge-plan` | Redaktionslogik: eigener Eintrag oder tragende Aufgabe – als reine Planungsfunktion | logic | — |
| `social-content-lifecycle` | `plan-topic` | Thema im Themenspeicher anlegen | db | — |
| `social-content-lifecycle` | `plan-item` | Beitrag mit Briefing anlegen | db | — |
| `social-content-lifecycle` | `channel-variant` | Kanal zuordnen und Kanalvariante speichern | db | — |
| `social-content-lifecycle` | `submit` | Beitrag zur Freigabe einreichen | db | — |
| `social-content-lifecycle` | `approve` | Beitrag freigeben und Freigabe aus der Sitzung prüfen | db | — |
| `social-content-lifecycle` | `request-changes` | Änderungswunsch mit Folgeaufgabe, Meldung und Protokoll | db | — |
| `social-content-lifecycle` | `resubmit-approve` | Nach dem Änderungswunsch erneut einreichen und freigeben | db | — |
| `social-content-lifecycle` | `variant-reopens-approval` | Geänderter Kanaltext öffnet die Freigabe automatisch wieder | db | — |
| `task-lifecycle` | `status-registry` | Status-Registry führt die fünf Kernstatus | db | — |
| `task-lifecycle` | `create` | Aufgabe anlegen | db | — |
| `task-lifecycle` | `document-link` | Dokument an Aufgabe hängen und wieder lösen | db | — |
| `task-lifecycle` | `subtasks` | Unteraufgaben: Verknüpfung, Hauptliste und Fortschritt | workflow | — |
| `task-lifecycle` | `assign` | Aufgabe zuweisen + Frist setzen | db | — |
| `task-lifecycle` | `deadline-review` | Fristen: Berliner Gruppierung, Verwerfen und Rückgängig | workflow | — |
| `task-lifecycle` | `decision` | Entscheidung aus Aufgabe erstellen | db | — |
| `task-lifecycle` | `jour-fixe` | Für Jour fixe markieren | db | — |
| `task-lifecycle` | `complete` | Status → completed | db | — |
| `task-lifecycle` | `completion-stamp` | Abschluss stempelt completed_at, Wiederöffnen löscht den Stempel | db | — |
| `task-lifecycle` | `recurrence-spawn` | Wiederholung legt beim Abschluss genau eine Folgeaufgabe an | workflow | — |
| `task-lifecycle` | `decision-ball` | Votum holt den Ball zurück; Folgeaufgabe entsteht genau einmal | workflow | — |
| `task-lifecycle` | `decision-ball-withdrawal` | Rücknahme des Votums stellt Ball und Schritt wieder her | workflow | — |
| `task-lifecycle` | `tenant-boundary` | Aufgabe lässt sich keinem fremden Büro zuordnen | workflow | — |
| `task-stafette-lifecycle` | `nudge` | Anstupsen: Empfänger sieht Aufgabe oben, 24h-Limit | logic | — |
| `task-stafette-lifecycle` | `checklist-batch` | Checkpunkt im Verlauf, Frist +1 Woche | logic | — |
| `task-stafette-lifecycle` | `reminder` | Fällige Erinnerung holt wartende Aufgabe in Mein Zug | logic | — |
| `task-stafette-lifecycle` | `set-step` | Frist bleibt sichtbar; eine ausdrückliche Wiedervorlage verschiebt die Anzeige | logic | — |
| `task-stafette-lifecycle` | `handover` | Zur Freigabe vorlegen → Wartet auf andere + Verlauf | logic | — |
| `task-stafette-lifecycle` | `return` | Rückgabe ans Büro → wieder Mein Zug | logic | — |
| `task-stafette-lifecycle` | `complete` | Abschluss: verschwindet aus allen Zonen + Verlauf | logic | — |
| `task-stafette-lifecycle` | `recurrence` | Wiederholung: nächste Frist korrekt berechnet | logic | — |
| `task-stafette-lifecycle` | `template-validation` | Aufgabenpakete: Fristen und Unteraufgaben verbindlich | logic | — |
| `task-stafette-lifecycle` | `template-automation-rule` | Aufgabenpaket ist eine manuelle Automatisierungsregel | logic | — |
| `task-stafette-lifecycle` | `template-subtasks` | Vorlage legt Hauptaufgabe mit verknüpften Unteraufgaben an | logic | — |
| `task-stafette-lifecycle` | `week-review` | Wochenreview findet fehlende Schritte, namenlose Bälle, Stille und Duplikate | logic | — |
| `task-stafette-lifecycle` | `task-command` | Einzeiler-Befehle und SLA-Stufen | logic | — |
| `task-stafette-lifecycle` | `quick-capture` | Einzeiler-Erfassung: Chips für morgen, !hoch, @Name, #Kategorie (Mandant), 45min | logic | — |
| `task-stafette-lifecycle` | `batch-create` | Sammelaktion: Aufgabe ohne Frist wird übersprungen | db | — |
| `task-stafette-lifecycle` | `batch-keeps-step` | Sammelaktion: Freigabe behält den vorhandenen nächsten Schritt | db | — |
| `task-stafette-lifecycle` | `batch-undo` | Sammelaktion: Frist +1 Woche samt Rücknahme | db | — |
| `task-stafette-lifecycle` | `nudge-boundary` | Anstupsen erreicht keine Aufgabe außerhalb des eigenen Büros | workflow | — |
| `task-stafette-lifecycle` | `multi-assign` | Mehrfachzuweisung hält task_assignees und assigned_to synchron | db | — |
| `task-stafette-lifecycle` | `deputy-handover` | Vertretungsübergabe: nur Leitung, nie an sich selbst, verschiebt den Ball | workflow | — |
| `task-stafette-lifecycle` | `nudge-ack` | Anstupsen: 24-Stunden-Sperre der Datenbank und Quittung im Verlauf | workflow | — |
| `task-stafette-lifecycle` | `snooze-rows` | Wiedervorlage: task_snoozes je Person, genau ein Ziel | db | — |
| `task-stafette-lifecycle` | `archive-restore` | Archivieren entfernt Aufgabe und Wiedervorlage, Wiederherstellen holt sie zurück | workflow | — |

## Deklarierter Prüfumfang

### `access-boundaries`

1. Fraktionsaktionen sind im Büro und bei unbekannter Regel gesperrt
2. Fraktionsmandanten bleibt die Aufgabenfreigabe verwehrt; im Büro gilt die jeweilige Berechtigungsregel
3. Fraktionszuordnungen sind typgerecht, zeitlich eindeutig und der Plattformverwaltung vorbehalten
4. Fachdatenabfragen werden zentral auf das aktive Büro begrenzt
5. Schreibversuch mit fremder Büro-ID scheitert am Client-Schutz oder an RLS
6. Unberechtigte Rolle darf nicht entscheiden
7. Berechtigte Rolle darf ablehnen
8. Matrix-Zugangstoken ist nur für die eigene user_id lesbar
9. Gelesene Matrix-Zugangsdaten liegen nur in Büros mit aktiver Mitgliedschaft
10. Ausscheiden meldet den Matrix-Zugang am Homeserver ab, entfernt erst danach die Zeile und wiederholt fehlgeschlagene Sperrungen
11. Von allen Geräten abmelden widerruft über das JWT und meldet Erfolg erst nach Bestätigung
12. Altbestand der Matrix-Tokens wird nicht mehr verwendet und kontrolliert widerrufen
13. Die Verwaltung zählt den Altbestand zuerst im Trockenlauf, widerruft erst nach Bestätigung und meldet widerrufene, fehlgeschlagene und verbliebene Zeilen
14. Von allen abmelden widerruft serverseitig und beendet danach sofort die lokale Sitzung

### `appointment-briefing-lifecycle`

1. Regeln für Freigabe und Fristvorschlag
2. Aufgabe entsteht beim Vergeben
3. Ball wechselt bei Vorlage
4. Freigabe erledigt Aufgabe
5. Kein Briefing schließt Aufgabe
6. Bevorstehende Termine behalten einen der sieben sichtbaren Plätze vor älteren Wiedervorlagen
7. Entscheidung, Aufgabe, Vorbereitung und Zusage mit gleicher Frist werden gleich eingeordnet
8. Kalenderangabe vor Briefing; ausgeblendete Stichpunkte bleiben ausgeblendet
9. Der Editor „Für den Abgeordneten“ schreibt nur geänderte Terminfelder und behält beim Neuladen den Entwurf
10. Die Kleiderordnung heißt in Kalender, Briefing und Dashboard gleich; alte Kurzcodes bleiben sichtbar
11. Vorschläge nennen ihre Quelle und überschreiben keine manuellen Angaben; eingeklappt nennt der Kopf die Anzahl
12. Markierungen für „Das Wichtigste“ sind Referenzen, auf fünf begrenzt, erst mit der Freigabe sichtbar; verwaiste Markierungen werden gekennzeichnet und beim Speichern entfernt
13. Die Live-Vorschau nutzt dieselbe Karte und Ableitung wie „Als Nächstes“ und speichert nichts
14. Zusagen und Erkenntnisse aus dem Nachbereitungseingang werden als Aufgabe und Kontaktgedächtnis-Eintrag mit Terminbezug gespeichert, ohne bei einem Fehler eine zweite Aufgabe anzulegen
15. Countdown, Abfahrtspuffer, überfällige Abfahrt und Anschlusskonflikte folgen einer Regel; der persönliche Standard ist auch in der Kalenderbearbeitung wählbar
16. Terminvorlagen übernehmen nur gesetzte Werte und bleiben vor dem Speichern änderbar
17. Bestehende Terminvorlagen lassen sich mit denselben Regeln bearbeiten und umbenennen
18. Kalenderangabe vor Briefing, Terminänderung verschiebt Abfahrt und Anschlusskonflikt
19. Nur Entscheidungsberechtigte geben frei; Zuarbeit darf einreichen
20. Termine lassen sich keinem fremden Büro zuordnen
21. Externe Termine nehmen am selben Fokus teil
22. Ein Ladefehler blendet bekannte Termindaten nicht aus
23. Schmale Darstellung nutzt Hinweis- und Kompaktmodus ohne Detailblock

### `case-item-lifecycle`

1. Verlauf ist append-only und erscheint im Anzeige-Cache
2. Vertraulichkeitsstufen und Schreibrechte gelten für eine zweite Person
3. Geschäftsregeln für Wiedervorlage und Fristen
4. Abschlussregel (Notiz + Zeitpunkt) und Löschregel (nur Ersteller)
5. DSGVO-Feldliste deckt vorhandene Spalten
6. Übergabe über die Anwendungs-RPC
7. Entscheidung und Abstimmung
8. Tageszettel-Link nach erneutem Laden
9. Vorgang bleibt im eigenen Büro

### `daily-briefing-lifecycle`

Keine Prüfungen deklariert.

### `day-slip-lifecycle`

1. Speichern und erneutes Laden
2. Fremder Mandant wird beim Speichern abgewiesen
3. Export-Ziele und lokaler Cache sind je Mandant getrennt
4. Parallele Bearbeitung wird dreiseitig über stabile Zeilen-IDs zusammengeführt (Löschung, Formatierung, Reihenfolge, Wiedereröffnung, Metadaten)
5. Zustandsabgleich verknüpfter Zeilen (erledigt, wieder geöffnet, Frist, gelöscht)
6. Link-Erhalt bei Übernahme
7. Keine doppelte Übernahme
8. Abschluss der verknüpften Originalaufgabe
9. Wochentag-Vorlage, Wochenplan und Routinen entscheiden einmal pro Tag; nur leere Zettel erhalten Vorlage und Plan
10. Ausschuss-Vorlage aus den heutigen Terminarten (Kategorie, auch wiederkehrend)
11. Archivierte Vorlagenentscheidung übersteht Speichern und Neuladen
12. Export trifft dasselbe Ziel ohne Dublette (Aufgabe und Notiz)
13. Schreiben in einen fremden Zettel wird verweigert, fremde Zettel bleiben unlesbar
14. Stimmung übersteht Speichern und Neuladen
15. Archiv trennt abgeschlossene und offene Tage nach dem Neuladen
16. Frühere Tage ohne Abschluss bleiben lesbar
17. Snooze-Vorschläge ohne doppeltes Ziel
18. Löschen mit Rückgängig
19. Abhaken und Tagesabschluss lassen sich zurücknehmen
20. Lokales Rückgängig nimmt nur unveränderte Übernahme, Vorlage und Verschiebung zurück; bearbeitete Zeile bleibt
21. Offline: wartende Tage, Versuchsgrenze, Wochenrückblick, Zeilenverlauf und Wiedervorlage-Grund
22. Alte Punkte: Alter aus Vortagen abgeleitet, dritte Mitnahme, Alterszeichen, dauerhafte Antwort „Noch aktuell?“, Rückgängig und Zusammenführung
23. Getippte Kürzel ohne Automatik
24. Outliner: Alt+↑/↓ verschiebt Zeilen mit Unterpunkten, Tab rückt Unterpunkte ein, Shift+Tab aus
25. Archiv: erledigt/zugewiesen/offen, Suche, Datumsnachbarn
26. Volltextsuche über alle Tage mit Datums-, Status- und Entitätsfiltern und Zeilensprung
27. Tagesabschluss bündelt Fristen, Zusagen, Aufgaben, Unzugeordnetes, Wiedervorlagen und verlangt eine Bestätigung für offene Vortage

### `decision-lifecycle`

1. Ja, Nein und Rückfrage werden gespeichert und nachweisbar zurückgenommen
2. Die Rücknahme eines Votums an einer verknüpften Aufgabe gibt Ball und nächsten Schritt zurück und entfernt den Votum-Eintrag
3. Eine geänderte Antwort schreibt den bisherigen und den neuen Stand in task_decision_response_history
4. Anhang-Metadaten hängen an der Entscheidung, sind für Teilnehmende lesbar und wieder entfernbar (ohne Datei-Upload)
5. Kommentar und Antwort werden gespeichert; Emoji-Reaktionen folgen der Allowlist, sind je Person eindeutig und wieder entfernbar
6. Das Anmahnen speichert den Eintrag mit Absender und Notiz und weist die zweite Mahnung innerhalb von 24 Stunden ab
7. Anstupsen ist auf die eigene offene Entscheidung beschränkt; ohne wartenden Abgeordneten wird abgewiesen
8. Beim Abgeordneten erscheinen offene Aufgaben mit nächstem Schritt; eine verknüpfte Entscheidung ersetzt ihre Aufgabe statt sie zu doppeln
9. Beim Abgeordneten erscheinen Briefe, Pressemitteilungen, Social-Media-Beiträge und Sitzungsprotokolle, die in der Unterschriftenmappe beim Abgeordneten liegen; ein Brief mit Freigabe-Entscheidung erscheint nur einmal
10. Beim Abgeordneten erscheinen zur Freigabe vorgelegte Terminbriefings mit ihrem bevorstehenden Termin; vergangene Termine und die bloße Freigabe-Aufgabe erscheinen nicht zusätzlich
11. Beim Abgeordneten erscheinen entscheidungsreife Terminanfragen einmal mit der vorbereiteten Empfehlung und ihrem Termin; Anfragen ohne Empfehlung und solche mit „Rückfrage nötig“ erscheinen nicht
12. Beim Abgeordneten erscheinen eigene offene Urlaubs- und Abwesenheitsanträge sowie Stornierungswünsche mit ihrem Beginn; genehmigte Anträge und die Anträge anderer Personen erscheinen nicht
13. Freigaben, Briefings, Terminanfragen und Anträge in „Beim Abgeordneten“ lassen sich anstupsen; die Kachel zeigt die letzte Erinnerung mit Absender, und dieselbe Handlung ist für alle Mitarbeiter 24 Stunden gesperrt
14. Beim Abgeordneten erscheinen eigene Vorgänge mit einem an einen Abgeordneten übergebenen nächsten Schritt sowie die eigene offene Gesprächsanfrage; Wiedervorlagen und fremde vertrauliche Vorgänge erscheinen nicht
15. Die Entscheidungsübersicht sucht serverseitig in Titel und Beschreibung und liefert offene wie archivierte Treffer über getrennte, überschneidungsfreie Cursor-Seiten
16. Endgültig löschen ist nur für archivierte, nie verwendete Entscheidungen erlaubt; Voten, Beschlüsse, Folgeaktionen, Kommentare, Anhänge und Verknüpfungen bleiben geschützt, und Aufbewahrungslöschungen werden auditiert
17. Anfrage-, Kommentar-, Reaktions-, Ersteller-Antwort- und Abschlussmeldung entstehen im Mandanten der Entscheidung
18. Der Ersteller erhält vor Ablauf und einmalig bei Überfälligkeit eine Warnung mit der Zahl fehlender Antworten und offener Rückfragen samt Alter der ältesten
19. Eine verlängerte Frist setzt die gespeicherten Erinnerungsstufen zurück, sodass Teilnehmende und Ersteller erneut erinnert werden; beim Vorziehen entstehen keine Doppelungen
20. Der E-Mail-Schalter für Entscheidungs-Meldungen stellt eine Outbox-Zeile ein; Frequenz, Ruhezeiten und Verbuchung werden auf demselben Weg geprüft
21. Die Wirkungsansicht sortiert Abschaltungen nach Quote, erkennt Push-Lücken und stellt Trigger-Alarme nach oben
22. Der Tagesüberblick nennt offene Rückfragen einer eigenen Entscheidung samt Alter der ältesten
23. Teilnehmer-Insert stellt genau eine Einladungs-Versandzeile ein, die der Worker übernimmt und verbucht

### `event-planning-lifecycle`

Keine Prüfungen deklariert.

### `letter-lifecycle`

1. Datei hochladen und wieder herunterladen
2. Prüfung und Freigabe über Anwendungsfunktionen
3. Archivfunktion erzeugt PDF, Dokument und Folgeaufgabe
4. Prüferzuordnung und Kommentar mit Textstelle werden gespeichert, erledigt markiert und wieder entfernt
5. Brief, Pressemitteilung und Redaktionsbeitrag folgen im gemeinsamen Freigabe-Register denselben Schritten, Rängen und Zielen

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

### `quick-note-lifecycle`

Keine Prüfungen deklariert.

### `social-content-lifecycle`

1. Thema im Themenspeicher und Beitrag mit Briefing-Feldern werden angelegt und unverändert zurückgelesen
2. Kanalzuordnung und Kanalvariante werden gespeichert, ohne den Freigabestand zu verändern
3. Einreichen setzt den Beitrag auf Freigabe und protokolliert genau ein Ereignis submitted
4. Freigeben setzt Freigeber und Zeitpunkt aus der Sitzung, auch wenn der Client beide Felder leert
5. Das Protokoll enthält danach genau submitted und approved mit den passenden Zuständen und dem handelnden Profil
6. Ein Änderungswunsch setzt den Beitrag auf Entwurf/abgelehnt, speichert den Kommentar und protokolliert rejected aus approved
7. Der Änderungswunsch löst die hinterlegte Profil-ID zur Login-ID auf: Folgeaufgabe, task_assignees, Meldung und Rückgabe adressieren die verantwortliche Person als Konto, nicht ihre Profil-ID
8. Nach erneutem Einreichen und Freigeben öffnet eine geänderte Kanaltext-Zeile die Freigabe automatisch wieder, leert Freigeber und Zeitpunkt und protokolliert reopened
9. Das Wiederöffnen verwendet die offene Folgeaufgabe weiter (keine zweite Aufgabe) und stellt sie auf „Freigabe erneut einholen“ mit Frist in der Zukunft

### `task-lifecycle`

1. Status-Registry führt die fünf Kernstatus
2. Dokument hängt an der Aufgabe, bleibt auf eigene Aufgaben beschränkt und lässt sich wieder lösen
3. Unteraufgaben tragen parent_task_id, erscheinen nicht als eigene Hauptaufgabe und treiben den Fortschritt auf 50 bzw. 100 Prozent
4. Fristen werden nach Berliner Tagen gruppiert; Verwerfen löscht nur die Frist und Rückgängig stellt sie wieder her
5. Abschluss setzt completed_at, Wiederöffnen entfernt es
6. Wiederholungsregel legt beim Abschluss genau eine Folgeaufgabe an
7. Votum zu einer verknüpften Entscheidung holt den Ball zurück und erzeugt die Folgeaufgabe genau einmal
8. Rücknahme des Votums gibt Ball, nächsten Schritt und Frist zurück und entfernt den Votum-Eintrag; eine weitergelaufene Aufgabe bleibt stehen und wird nur vermerkt

### `task-stafette-lifecycle`

1. Zonen Mein Zug / Wartet / Wiedervorlage
2. Verlaufseinträge bei Übergaben und Erledigungen
3. Sammelaktionen: Vorschau ohne erfundene Frist, ohne überschriebene Schritte, mit Rücknahme
4. Wochenreview, Eskalationsgründe, Einzeiler-Befehle und SLA-Stufen als reine Regeln
5. Einzeiler-Erfassung: Kürzel werden zu Chips, Kategorien aus dem Mandanten, Aufgabenpakete per *Paket, Unbekanntes bleibt im Titel
6. Mehrfachzuweisung hält task_assignees und assigned_to synchron
7. Vertretungsübergabe verschiebt nur eigene Bälle und verweigert Selbstübergabe
8. Anstupsen: 24-Stunden-Sperre in der Datenbank und Quittung im Verlauf
9. Wiedervorlage kennt genau ein Ziel; Archivieren räumt sie mit ab, Wiederherstellen bringt die Aufgabe zurück

## Funktionsdetails

### `mywork.dashboard` — Meine Arbeit – Dashboard
Aggregiert Fristen, Termine, Aufgaben, Entscheidungen und Jour-fixe-Hinweise auf einer Arbeitsfläche; die Zeile unter der Begrüßung nennt höchstens eine auffällige Änderung, eine heute fällige Entscheidung oder eilige Entscheidung einschließlich Terminanfrage oder den Charakter des Tages und entfällt bei vorhandenem Tagesbriefing; Kennzahlen kommen aus get_dashboard_data und get_my_work_counts. Ein Klick auf eine Terminzeile öffnet die Termindetails direkt im Kalender. Die ausführliche Terminansicht für Abgeordnete zeigt Beitrag, Fahrtzeit mit Route und einer Wetterprognose für den Terminbeginn am auflösbaren Terminort sowie die Ansprechperson. Liegt der Termin in der Vergangenheit oder unmittelbar bevor, erscheint stattdessen die aktuelle Messung. Die Prognose erscheint nur innerhalb von sieben Tagen und höchstens 90 Minuten um den Terminbeginn; sonst bleibt das Wetter leer, statt die nächstgelegene Stunde eines anderen Tages zu zeigen. Ohne ausgewählten Kontakt verwendet sie die Absenderdaten des eigenen Büros. Die Telefonnummer hat Vorrang vor der E-Mail-Adresse. Die ausführliche Karte zeigt die Ansprechperson mit Position und Kontakt-Icon links, Beitrag und Dresscode mittig und Fahrt mit Wetter rechts. Der Beitrag mit Dauer erscheint auch hinter dem Ort. Markierte Stichpunkte stehen unter „Das Wichtigste“; bei älteren Terminen ohne eigene Liste können freigegebene Briefing-Stichpunkte erscheinen. Im Briefing markierte Aussagen werden als Referenz aufgelöst und erscheinen erst mit der Freigabe; der Text wird nicht in die Dashboard-Spalte kopiert. Fahrtzeit und Dresscode löst der Fokus an einer Stelle auf: Eine Angabe am Termin im Kalender hat Vorrang, ohne sie gilt der Wert aus dem freigegebenen Briefing; die Briefing-Auswahl wird dabei auf den Wortschatz des Kalenders abgebildet und gespeicherte Werte bleiben unverändert. Bewusst ausgeblendete Stichpunkte bleiben ausgeblendet und werden nie durch Briefing-Inhalte ersetzt, eine gesetzte leere Liste blendet die Ableitung ebenfalls aus. Die Karte „Als Nächstes“ wird aus einer gemeinsamen Komponente und Ableitung gerendert, die auch die Live-Vorschau im Editor „Für den Abgeordneten“ nutzt; die Vorschau zeigt die aktuellen Eingaben und speichert nichts. Die Karte zeigt zuerst Status, Beginn und Countdown, dann Termin und Abfahrt; genau eine Hauptaktion richtet sich nach der Zeit (Route beim Losfahren, sonst Briefing). Ein Ladefehler der Zusatzdaten (Einstellungen, Briefing, Kontakt) blendet den bekannten Termin nicht aus: Die Karte erscheint reduziert mit Titel, Zeit und Ort und weist den fehlenden Zusatzstand aus; bei einem fehlenden Termin oder Mandanten und während des Ladens bleibt sie ausgeblendet. Im Dashboard erscheint die große Karte frühestens sechs Stunden vor Terminbeginn. Fahrtzeit und Beitrag erscheinen je nach Ansicht nur einmal, fehlende Angaben erzeugen keine leeren Platzhalter. Erinnerungen zur Terminrückmeldung nennen die erwartete Person ausdrücklich („Rückmeldung von …“). Der Abfahrtspuffer ist eine persönliche Einstellung (Standard 5, 0–60 Min.), die außer in den Einstellungen auch direkt in der Kalenderbearbeitung gezeigt und geändert wird; die Angabe am Termin hat Vorrang, und ein dort gesetzter Wert bleibt in der Kalenderansicht sichtbar; eine überschrittene Abfahrt wird als überfällig ausgewiesen und Konflikte mit dem Anschlusstermin (Überschneidung oder zu späte Abfahrt) werden benannt. Fahrtzeitvorschläge für bekannte Orte schätzt der Editor aus Ausgangsort (Wahlkreis-, sonst Landtagsadresse des Büros) und Zieladresse nach Luftlinie, Straßenfaktor und Durchschnittsgeschwindigkeit; die Schätzung ist im Vorschlag gekennzeichnet und vor dem Speichern korrigierbar. „Dein Tag“ führt auch weiter entfernte nächste Termine und verlinkt bei Überschneidungen oder zu später Abfahrt den Anschlusstermin über den Chip „Konflikt“. Besondere Tage erscheinen als Hinweis unter der Begrüßung. Die Unterschriftenmappe zeigt nur belegte Filter und keine Gesamtzahl im Kartenkopf.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/mywork`, `/mywork?tab=dashboard`, `/dashboard/*`
- **Frontend-Komponenten:** `src/components/my-work/DashboardSpecialDayHint.tsx`, `src/components/my-work/SignatureFolder.tsx`, `src/components/my-work/MyWorkDashboardAppointments.tsx`, `src/features/calendar/components/CalendarView.tsx`, `src/components/my-work/DeputyAppointmentFocus.tsx`, `src/components/my-work/DeputyFocusCardView.tsx`, `src/components/my-work/DeputyAppointmentDetails.tsx`, `src/features/dashboard/components/MyWorkView.tsx`, `src/components/dashboard/DashboardTasksSection.tsx`, `src/components/dashboard/DashboardDecisionsWidget.tsx`, `src/components/dashboard/DashboardJourFixeWidget.tsx`
- **Services:** —
- **Hooks:** `src/hooks/useDashboardAppointmentsData.ts`, `src/hooks/useDashboardData.ts`, `src/hooks/useDashboardDeadlines.ts`, `src/hooks/useDashboardRealtime.ts`, `src/hooks/useCounts.tsx`
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_dashboard_data`, `get_my_work_counts`, `get_my_work_new_counts`
- **Tabellen:** `appointments`, `sender_information`, `dashboard_layouts`, `user_mywork_settings`, `widget_configurations`
- **Abhängigkeiten:** —
- **Selbsttests:** `access-boundaries`, `task-lifecycle`, `decision-lifecycle`, `appointment-briefing-lifecycle`
- **Unit-Tests:** `src/features/appointments/dashboardFocus.test.ts`, `src/components/my-work/DeputyFocusCardView.test.tsx`, `src/hooks/useMyWorkNewCounts.test.tsx`
- **Integrationstests:** `scripts/test-fraktion-roles.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/my-work-architecture.md`

**Nachweise im Quellcode**

- src/features/dashboard/components/MyWorkView.tsx
- src/components/my-work/MyWorkDashboardTab.tsx
- src/hooks/useDashboardData.ts
- src/hooks/useMyWorkNewCounts.tsx
- src/features/appointments/dashboardFocus.ts
- src/features/appointments/focusCardModel.ts
- src/features/appointments/departureBuffer.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Der Zugriffsschutz der Neu-Zähler prüft eigenes Konto und explizites Büro. Navigation und Neu-Zähler verwenden Besuchszeiten je Konto und Büro.

### `mywork.office-preparation-list` — Vorbereitungsliste der nächsten sieben Tage
Zeigt im Büro-Dashboard der Mitarbeiteransicht die Termine der nächsten sieben Tage mit Briefingbedarf als kompakte Vorbereitungsliste. Jede Zeile nennt Datum, Uhrzeit, Briefingstatus (Nicht beauftragt, In Zuarbeit, Zur Freigabe, Freigegeben, Abgeschlossen) und den Ausfüllstand aus der vorhandenen Terminvorbereitung. Fehlende relevante Angaben – Briefing-Auftrag, Zuordnung, Frist, Ort, Ansprechperson und ein noch nicht ausgefülltes Briefing – stehen direkt am Termin. Die Liste folgt dem Terminverlauf. Beendete Termine und Termine ohne Briefingbedarf bleiben außen vor. „Bearbeiten“ öffnet die bestehende Terminvorbereitung, „Termin“ den Kalendertermin; es entsteht keine parallele Aufgabenverwaltung.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `mitarbeiter`, `bueroleitung`, `praktikant`
- **Routen:** `/mywork`, `/mywork?tab=dashboard`
- **Frontend-Komponenten:** `src/features/briefings/components/OfficePreparationList.tsx`
- **Services:** —
- **Hooks:** `src/features/briefings/hooks/useOfficePreparationList.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `appointments`, `appointment_preparations`, `appointment_contacts`
- **Abhängigkeiten:** —
- **Selbsttests:** `daily-briefing-lifecycle`
- **Unit-Tests:** `src/features/briefings/officePreparation.test.ts`, `src/features/briefings/components/OfficePreparationList.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/my-work-architecture.md`

**Nachweise im Quellcode**

- src/features/briefings/officePreparation.ts
- src/features/briefings/hooks/useOfficePreparationList.ts
- src/components/my-work/MyWorkDashboardTab.tsx

**Bekannte Einschränkungen**

- Die Liste zeigt nur Termine mit Briefingbedarf; bewusst briefingfreie Termine erscheinen nicht.

**Offene Prüfpunkte**

- Keine.

### `mywork.dashboard.today-priorities` — Heute zuerst
Empfiehlt im Dashboard der Mitarbeiteransicht bis zu sieben persönlich zugängliche Aktionen aus Aufgaben und Stafette, Fristen, Briefings, Nachbereitungen und Entscheidungen. Terminbriefings erscheinen nicht erst 24 Stunden vor ihrer Frist: Ein Dossier öffnet den Vorbereitungsschritt sieben, ein Kurzbriefing drei Kalendertage vor dem Termin als wichtige Ergänzung, der Termin ist der Bezug und die gespeicherte Briefingfrist bleibt die einzige harte Frist; ein noch nicht entschiedenes Briefing wird erst am Fristtag zur Vorbereitung. Ein zur Freigabe vorgelegtes Briefing (`in_review`) erscheint bei entscheidungsberechtigten Personen (Büroleitung und Abgeordnete) unabhängig von der zuarbeitenden Person; sein Rang folgt allein dem bevorstehenden Termin – am Termintag „Heute relevant“, sonst als wichtige Ergänzung mit dem Termin als Bezug („Briefing freigeben · Termin …“) –, und die zuarbeitende Person sieht es nach der Vorlage nicht mehr. Fehlende Terminrückmeldungen steigen mit der Wartezeit (ab drei Tagen Rang 5, ab sieben Tagen Rang 4, ab zehn Tagen „Heute relevant“); eine neue Frist entsteht nicht, und bewusst als nicht erforderlich geschlossene Termine erscheinen nicht. Zusagen gegenüber Dritten erscheinen ab drei Kalendertagen vor ihrer Frist als wichtige Ergänzung mit der Frist als Bezug („Zusage vorbereiten · Zusagenfrist …“), solange die rechtzeitige Bearbeitung beginnen muss; fernere Zusagen bleiben der normale Rückläufer-Eintrag, am Fristtag gilt die Zusage wie bisher als heute fällig, und eine Zusage ohne Frist steht als eigener Handlungsschritt („Zusage ohne geklärte Frist“). Veranstaltungsfristen zählen dabei als persönliche Aktion, wenn die Person die Planung führt oder ihr eine offene Unteraufgabe genau dieses Checklistenpunkts zugewiesen ist (`isResponsiblePlanningItem`); allgemeines Bearbeitungsrecht an der Planung reicht dafür nicht, damit nicht alle Mitwirkenden sämtliche offenen Punkte empfohlen bekommen. Eilige Terminanfragen stehen mit den übrigen Handlungsschritten in derselben Liste, sofern die Person entscheiden darf, die Anfrage erfasst oder die Empfehlung vorbereitet hat; je Anfrage bleibt es bei einem Eintrag. Ausdrücklich als dringend gekennzeichnete Aufgaben und Vorgänge (Priorität „Dringend“) stehen unabhängig davon, ob sie keine, eine heutige oder eine spätere Frist tragen, in „Heute relevant“; die spätere Frist bleibt als Bezug sichtbar und wird im Grund genannt („Dringend · Endfrist …“, „Dringend · Schrittfrist …“). Arbeiten ohne Frist werden nach Substanz statt nach dem leeren Datumsfeld einsortiert: eine noch nicht gesehene Anstupser-Nachricht, Dringlichkeit und ein persönlich übergebener Ball mit festgelegtem nächstem Schritt zählen vor der reinen Zuweisung, und eine als wichtig markierte Entscheidung steht vor der einfachen Erinnerung; dabei werden keine Ersatzfristen erzeugt. Selbst initiierte Entscheidungen, auf deren Antworten andere noch warten, erscheinen erst, wenn ein Nachfassen sinnvoll ist: mit erreichter Antwortfrist in „Heute relevant“, ohne Frist nach einer Woche als wichtige Ergänzung mit Wartezeit im Grund – ohne neue Frist. Ist eine eigene Entscheidung abgestimmt und ihr Ergebnis liegt vor, erscheint die vorgesehene Folgeaufgabe als Schritt („Aufgabe aus der Entscheidung erstellen“, Rang 4, ohne Frist), bis eine Folgeaufgabe existiert; reine Kenntnisnahme, Freitext, offene Rückfragen und an eine Aufgabe gebundene Entscheidungen lösen keinen Schritt aus. Offene Checklistenpunkte erscheinen zusätzlich als persönliche Empfehlung, auch ohne eigene Frist, wenn die Person die Planung führt oder ihr eine offene Unteraufgabe genau dieses Punktes zugewiesen ist; allgemeines Bearbeitungsrecht allein genügt nicht. Sie richten sich an der fachlich geplanten Vorlaufzeit des Punktes aus (`relative_due_days`, z. B. 30 Tage vor dem Termin): Diese geplante Vorbereitungsfrist ist der Bezug, sodass ein umfangreicher Schritt schon Wochen vor der Veranstaltung „Heute relevant“ werden kann; ohne relativen Bezug gilt der Veranstaltungstag mit Zwei-Tage-Vorlauf. Ein vorhandener Timeline-Termin desselben Punktes bleibt die einzige Empfehlung. Offene Vorgänge des eigenen Büros erscheinen, wenn die Person den Vorgang bearbeitet oder den nächsten Schritt verantwortet – auch ohne Frist: Wer am Zug ist, sieht den Vorgang, und ein fehlender nächster Schritt wird als solcher benannt; Wiedervorlagen und Vorgänge anderer Personen bleiben draußen, und eine vorhandene Fristen- oder Aufgabenempfehlung desselben Vorgangs bleibt die einzige Empfehlung. Wartet das Büro auf eine Antwort von Bürgern, Ministerien, Behörden, der Fraktion oder anderen Stellen, wird daraus eine Nachfassempfehlung, sobald der gespeicherte Nachfass-Termin erreicht ist; ein noch nicht fälliger Termin erzeugt keinen Handlungsbedarf. Fehlt der Termin ganz, lohnt das Nachfassen erst nach der üblichen Antwortzeit der Gegenstelle (Fraktion 7, Bürger 14, Verwaltung und Ministerium 21 Tage seit dem Wechsel der Zuständigkeit) – dann als wichtige Ergänzung ohne Frist, mit Wartezeit im Grund; es werden keine Fristen erfunden. Persönliche Handlungsschritte der Redaktion stehen zusätzlich in derselben Liste, solange das Modul `module.editorial` aktiv ist: eine eigene Überarbeitung nach einem Änderungswunsch, eine zu entscheidende Freigabe, ein ausstehender Veröffentlichungsschritt und die Fertigstellung eines verbindlichen Entwurfs. Zuständig ist die hinterlegte verantwortliche Person, ohne Zuordnung die anlegende Person; offene Freigaben sieht nur, wer sie entscheiden darf (Büroleitung und Abgeordnete). Der geplante Veröffentlichungstermin ist die einzige Frist: Er rückt den Beitrag am Tag selbst nach „Heute relevant“ und bis zwei Tage davor in die wichtigen Ergänzungen; ein ferner Termin erzeugt noch keinen Handlungsbedarf. Ein eigener Entwurf oder eine eigene Idee wird erst dann Fertigstellungsschritt, wenn der Beitrag verbindlich ist: mit geplantem Termin bis zwei Tage davor (heute oder überfällig in „Heute relevant“, sonst Rang 4 mit Termin) oder mit bereits erteilter Freigabe – dann „Freigegeben · Einplanung und Fertigstellung ausstehend“ ohne Frist. Unverbindliche Entwürfe und Themenideen ohne Termin und ohne Freigabe erscheinen nicht. Ein Änderungswunsch erbt diesen Termin: Steht die Veröffentlichung heute oder überfällig an, rückt die Überarbeitung – samt einer verknüpften Aufgabe, deren eigene Frist später liegt – nach „Heute relevant“; bis zwei Tage davor nennt der Grund den Termin, ohne den Rang zu überziehen. Je Beitrag bleibt es bei einem Eintrag, und eine offene Aufgabe zum Beitrag ersetzt die Empfehlung nur, wenn ihr nächster Schritt oder Titel dieselbe Handlung nennt (Überarbeitung, Freigabe, Veröffentlichung, Fertigstellung); eine Aufgabe mit anderer Handlung am selben Beitrag – etwa Recherche – bleibt ihr eigener Eintrag und verdeckt keinen notwendigen Freigabe-, Überarbeitungs- oder Veröffentlichungsschritt. Für Briefe und Pressemitteilungen gelten dieselben Zuständigkeits- und Rangregeln: Eine Rückgabe (`revision_requested`) ist die Überarbeitung der anlegenden Person, eine freigegebene Pressemitteilung ohne Veröffentlichungszeitpunkt ist der Veröffentlichungsschritt derselben Person (Rang 4, ohne Frist, Ziel die Pressemitteilung), eine offene Freigabe (`pending_approval`) gehört nur Entscheidungsberechtigten – bei Briefen nur der direkt zugewiesenen Person. Läuft zu einem Brief eine Freigabe-Entscheidung, trägt deren Eintrag Brieftitel, Rang 5 und den Grund „Offene Freigabe · ohne geplanten Termin“, führt aber weiterhin auf die Entscheidung, weil nur dort abgestimmt wird; der Briefeditor wechselt bloß den Status, und der Brief bekommt keinen zweiten Eintrag. Ohne geplanten Termin bleibt es bei Rang 5 ohne Frist, und je Dokument bleibt es bei einem Eintrag. Ein freigegebener Brief ohne dokumentierten Versand (`approved`, `sent_at` leer) erscheint bei der anlegenden Person als Versandschritt (Rang 4, ohne Frist, Ziel der Brief); nach dokumentiertem Versand verschwindet er. Solange die beim Freigeben angelegte Aufgabe „Brief versenden“ offen ist, bleibt sie der eine Eintrag; die Aufgabe trägt `source_type = letter_send` und die Brief-ID als `source_id`, und der Karten-Eintrag tritt zurück. Ist die anlegende oder prüfende Person am Berliner Tag nachweislich abwesend (genehmigte Abwesenheit), übernimmt derselbe Schritt die hinterlegte Vertretung oder – ohne taugliche Vertretung – die aktive, nicht selbst abwesende Büroleitung. Die abwesende Person erhält den Schritt nicht; der Freigabeschritt bleibt auf Freigabeberechtigte begrenzt. Je Brief bleibt es bei genau einem Eintrag, der Grund nennt „Vertretung“, und es wird keine Frist erzeugt. Die Zuordnung liefert `letter_cover_assignments`, ohne Abwesenheitsgründe oder Zeiträume offenzulegen. Die beim Freigeben angelegte Versandaufgabe wird bei Abwesenheit der anlegenden Person an dieselbe übernehmende Person umgehängt, damit auch dieser eine Eintrag nicht liegen bleibt. Terminänderungen werden zur persönlichen Handlung, wenn daraus eine Anpassung der Vorbereitung folgt: Eine Zeit- oder Ortsänderung an einem bevorstehenden Termin, für den die Person die Zuarbeit/Briefing verantwortet, steht als „Terminänderung“ (Rang 4, am Termintag Rang 0, Termin als Bezug); eine bereits empfohlene Vorbereitung oder Freigabe bleibt der eine Eintrag und nennt die Änderung, freie Hinweise und Termine ohne eigene Vorbereitung erzeugen keinen Schritt. Offene, persönlich zugewiesene Punkte des nächsten Jour fixe stehen als Vorbereitung (Rang 4, am Sitzungstag Rang 0); ist dazu bereits eine offene Aufgabe entstanden, bleibt sie der eine Eintrag und der Punkt wird nicht doppelt empfohlen; eine erledigte Aufgabe lässt den offenen Punkt weiter als Vorbereitung erscheinen. Offene Urlaubs- und Abwesenheitsanträge administrierter Personen erscheinen je Antrag einmal als Freigabe, Stornierung, Rückfrage oder fehlende Angabe; eigene und fremde Anträge bleiben außen vor (Berechtigungsgrenze `is_admin_of`, zusätzlich begrenzt auf aktive Mitglieder des aktuellen Tenants). Die Einträge erscheinen nur für die Rolle Abgeordneter und führen auf die Übersicht der Mitarbeiterverwaltung, wo offene Anträge freigegeben werden. Eigene Arbeitszeiten erscheinen nur bei tatsächlichem Klärungsbedarf: offenes Ende, fehlende Ruhepause oder unklare Zeit je Tag einmal, fehlende Arbeitstage erst ab drei Tagen als ein Sammelhinweis; heute laufende Einträge lösen keine Erinnerung aus. Persönlich adressierte Rückfragen erscheinen je Entscheidung einmal: unbeantwortete Antworten vom Typ „Rückfrage“ an mich als Ersteller sowie Erwähnungen mit ausdrücklicher Frage, die ich noch nicht beantwortet habe; gesucht wird in allen für mich sichtbaren, nicht archivierten Entscheidungen, auch bereits beantworteten. Reine Erwähnungen und ungelesene Meldungen werden nicht zur Aufgabe. Handlungsbedarf ohne geklärte Zuständigkeit – offene Aufgaben und Vorgänge, für die niemand verantwortlich ist – erscheint als Klärungseintrag („Zuständigkeit fehlt · Aufgabe/Vorgang zuweisen“, Rang 5) ausschließlich bei der Büroleitung, die Zuständigkeiten klären und Vorgänge übergeben darf; Mitarbeitende und Praktikanten sehen diese Punkte nicht, und eine vorhandene Frist oder Aufgabe desselben Sachverhalts bleibt der eine Eintrag. Persönliche Handlungen, auf die andere Personen oder ein nachfolgender Arbeitsschritt warten (`blocksOthers`), stehen mindestens bei Rang 5: eine ausstehende Stimme in einer Entscheidung, eine Übergabe oder ein Anstupser, offene Freigaben und Rückgaben, Dokumente im Freigabeworkflow, Vorgänge am Zug, Zusagen und Checklistenpunkte, für die andere Personen offene Unteraufgaben haben. Eine bereits bessere Einordnung bleibt erhalten, in „Heute relevant“ rückt der Eintrag dadurch nicht, und es entsteht keine Frist. Bei fachlich gleichwertigen Empfehlungen (gleicher Rang, gleiche Frist, gleiche Wichtigkeit) steht der länger bestehende Handlungsbedarf vor neueren Handlungspunkten; `since` trägt dafür den Beginn des konkreten Handlungsbedarfs – bei Aufgaben den letzten Ballwechsel (`tasks.ball_handed_at`, sonst Anlage; ein Anstupser verschiebt ihn nicht), beim wartenden Vorgang und bei Zuständigkeitslücken den letzten Wechsel der Zuständigkeit (`case_items.ball_since`), bei der Umsetzung einer abgestimmten Entscheidung die letzte eingegangene Antwort, sonst die Anlage; eine spätere Sachbearbeitung setzt ihn nicht zurück, und `updated_at` dient nie als Wartebeginn –, und die alphabetische Reihenfolge entscheidet erst zuletzt. Trennt heute relevante und ergänzende Vorschläge und zeigt auf Wunsch die vollständige Liste. Die sieben sichtbaren Plätze gehen zuerst an zeitkritische Verpflichtungen – bis übermorgen fällig, auch überfällig, aber keine organisatorische Wiedervorlage; erst danach füllen die übrigen Empfehlungen auf. So verdrängen ältere Notiz-Wiedervorlagen weder einen bevorstehenden Termin noch eine fällige Zusage aus der sichtbaren Liste; Rang und Gruppe bleiben unverändert, und vergangene Veranstaltungen gelten nicht als zeitkritisch. Ein eigener Handlungsschritt (`personalStep`: Aufgabe mit festgelegtem nächstem Schritt oder eigener Vorgang am Zug), der seit mindestens drei Berliner Kalendertagen ohne Fortschritt offen ist, belegt ebenfalls einen der sieben Plätze auch dann, wenn laufend neue fällige Empfehlungen die Liste füllen; er verdrängt den zuletzt sortierten Eintrag, behält aber Rang, Gruppe und Frist und wird nicht künstlich dringend. Liegt ein weiterer Schritt seit mindestens sieben Tagen, rückt der nächstälteste auf einen zweiten Platz nach – höchstens zwei Plätze, älteste zuerst, damit nicht sämtliche alten Sachverhalte pauschal hochrutschen. Frische Schritte und reine Zuweisungen ohne nächsten Schritt reservieren keinen Platz, und der verdrängte Eintrag bleibt als verborgener heute relevanter Punkt gezählt. Bewusst gesetzte Wiedervorlagen (Schritt mit künftiger Frist, Snooze, ruhender Ball) bleiben respektiert und erscheinen nicht als heutige Arbeit; steht jedoch die verbindliche Endfrist (`due_date`/`due_at`) heute, überfällig oder bis übermorgen an oder ist die Schrittfrist (`next_action_due`/`next_action_due_at`) heute fällig bzw. überschritten, wird der Widerspruch als `Konflikt` im normalen Fristband sichtbar, mit beiden Terminen im Grund und ohne neue Frist. Eine erst morgen oder übermorgen fällige Schrittfrist ist der Grund der Wiedervorlage selbst und kein Konflikt. Ein vorhandener Eintrag des Vorgangs (Schrittfrist oder verknüpfte Aufgabe) bleibt der eine Eintrag und nimmt Konflikt und Frist auf, sodass keine Wiedervorlage eine kritische Frist unbemerkt verdeckt. Jede Empfehlung trägt genau eine benannte fachliche Stufe (`heute-faellig`, `freigabe`, `dringend`, `eigener-schritt`, `bald-faellig`, `wichtig`, `beobachten`, `ohne-frist`, `aufraeumen`); Rang und Gruppe folgen allein aus ihr, Aufwertungen wählen die dringlichere Stufe statt einer Zahl. Typ und Begründung entstehen im selben Entscheidungszweig wie die Stufe, kein Anzeigetext wird aus einer Rangzahl abgeleitet. Unabhängig von der Objektart gilt dasselbe Fristband: heute oder überfällig Rang 0, bis übermorgen Rang 4, später Rang 7. Bei gleichem Rang, gleicher Frist und gleicher Wichtigkeit entscheidet die tatsächliche Wirkung einer unterlassenen Handlung (`impact`): blockierende Abläufe (Freigaben, Entscheidungen, Übergaben, Vorgänge am Zug, Zuständigkeitslücken, Urlaubsentscheidungen) stehen vor persönlichen Verpflichtungen gegenüber Dritten (Zusagen, Terminanfragen, Nachfassen nach außen, Konflikte mit einer Endfrist) und diese vor organisatorischen Korrekturen (Zeiterfassung, Aufräumen alter Wiedervorlagen, eigene Vorbereitung); die Wirkung ändert den Rang nicht, sondern ordnet nur innerhalb desselben Fristbands. Eine Entscheidung mit Antwortfrist morgen steht damit gleich wie Aufgabe, Briefing oder Zusage mit derselben Frist; nur zusätzliche Signale wie Dringlichkeit, offene Freigabe oder ein wartender Arbeitsschritt dürfen vorziehen. Die Karte aktualisiert beim Zurückkehren (Fensterfokus oder wieder sichtbarer Tab) gedrosselt sofort, zusätzlich zum 15-Sekunden-Takt; nur nach dieser Rückkehr-Aktualisierung fehlerfrei verschwundene Empfehlungen bleiben zwei Minuten durchgestrichen unter „Nicht mehr offen“ sichtbar; den Grund belegt die Karte anschließend bei der Quelle selbst: erledigt (Abschlussstatus), übergeben (Zuständigkeit bei einer anderen Person), zurückgestellt (Snooze, ruhender Ball oder Wiedervorlage nach heute) oder nicht mehr relevant (offen bei mir, aber ohne Anlass der Empfehlung); fehlt ein belastbarer Beleg – etwa bei Entscheidungen, Freigaben und Terminen –, bleibt der Eintrag ohne Zuordnung statt mit einem geratenen Grund. Änderungen ohne Rückkehr und Ladefehler erzeugen keinen Nachweis. Die Quellen sind in einer Registry mit ID, Fehlerlabel, Scope, Dedupe-Schlüssel, Zielart und Ladepfad zentral erfasst; der Aggregator lädt sie in dieser Reihenfolge und leitet die Fehlerhinweise aus derselben Registry ab, während die Rang- und Merge-Regeln unverändert in `buildTodayPriorities` liegen. Jeder Ziel-Link ist an die Rolle gebunden, die den Eintrag erhält: Die zentrale Ziel-Registry `targetReachability` prüft Route und Tab gegen die tatsächlichen Ansichts-Grenzen, unbekannte Routen gelten bewusst als nicht erreichbar, und ein Logik-Selbsttest prüft alle Zielarten sowie die Urlaubs-Freigabe (nur Abgeordnete) bei jedem Lauf. Briefe, Pressemitteilungen und Redaktionsbeiträge laufen durch dasselbe Freigabe-Register (`src/features/approvals/register.ts`): Ein Adapter übersetzt jede Dokumentart, `approvalRecommendation` entscheidet an einer Stelle Zuständigkeit, Schritt, Rang, Grund, Frist und Ziel, und ein gemeinsamer Loader lädt alle drei Arten. Rückgabe, Freigabe, Versand/Veröffentlichung und Fertigstellung folgen damit denselben Regeln; neue Dokumentarten erben sie über einen eigenen Adapter und einen Dokumenttyp-Eintrag im Register. Ein Logik-Selbsttest prüft alle drei Dokumentarten zusammen. Persönlich zugewiesene Aufgaben lassen sich per Klick auf „Auf Tageszettel“ in den heutigen Zettel übernehmen. Die Zeile führt zur vorhandenen Aufgabe; beim Abhaken wird deren Status aktualisiert. Der Tageszettel gleicht seine verknüpften Zeilen mit Aufgaben, Notizen, Vorgängen und Entscheidungen ab – beim Laden, bei Rückkehr ins Fenster, nach jedem Live-Ereignis und nach erneutem Verbindungsaufbau, sodass verpasste Ereignisse nachgeholt werden: Erledigtes hakt die Zeile ab, eine Wiedereröffnung nimmt nur das automatisch gesetzte Häkchen zurück (ein von Hand gesetztes bleibt), eine Löschung löst die Verknüpfung und behält den Zeilentext, ein geänderter oder entfallener nächster Schritt löst die Zeile vom Schritt statt einen fremden zu erledigen, und eine maschinell erzeugte Fristerinnerung verschwindet von ihrem Tag, sobald die Frist auf einen anderen Tag wandert; auf einen Folgetag übernommene Zeilen bleiben unangetastet. Freigaben und Empfehlungen zum externen Nachfassen werden in ihrem jeweiligen Arbeitsablauf bearbeitet.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/my-work/MyWorkDashboardTab.tsx`, `src/components/my-work/TodayPrioritiesCard.tsx`, `src/components/dashboard/DeadlineReviewDialog.tsx`
- **Services:** —
- **Hooks:** `src/features/appointments/briefing/useOfficeDebriefInbox.ts`, `src/hooks/useDashboardDeadlines.ts`, `src/hooks/useMyWorkTasksData.ts`, `src/components/my-work/useTodayPriorityDecisions.ts`, `src/components/my-work/useTodayPriorityPlanningSteps.ts`, `src/components/my-work/useTodayPriorityCases.ts`, `src/components/my-work/useTodayPriorityApprovals.ts`, `src/components/my-work/useTodayPriorityClarifications.ts`, `src/components/my-work/useTodayPriorityAppointmentChanges.ts`, `src/components/my-work/useTodayPriorityJourFixePreparation.ts`, `src/components/my-work/useTodayPriorityLeaveActions.ts`, `src/components/my-work/useTodayPriorityTimeIssues.ts`, `src/components/my-work/useTodayPriorityQuestionMentions.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `list_office_debriefs`, `update_office_debrief`, `get_my_work_decisions`, `letter_cover_assignments`
- **Tabellen:** `social_content_items`, `letters`, `press_releases`
- **Abhängigkeiten:** `mywork.dashboard`, `appointments.briefing`, `appointments.debrief`
- **Selbsttests:** `appointment-briefing-lifecycle`, `event-planning-lifecycle`, `case-item-lifecycle`, `social-content-lifecycle`, `letter-lifecycle`, `day-slip-lifecycle`
- **Unit-Tests:** `src/components/my-work/todayPriorities.test.ts`, `src/components/my-work/todayPrioritiesCases.test.ts`, `src/components/my-work/todayPrioritiesEditorial.test.ts`, `src/components/my-work/todayPrioritiesPublications.test.ts`, `src/features/redaktion/todayPriorityPlan.test.ts`, `src/components/my-work/TodayPrioritiesCard.test.tsx`, `src/features/event-planning/todaySteps.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/my-work-architecture.md`

**Nachweise im Quellcode**

- src/components/my-work/TodayPrioritiesCard.tsx
- src/components/my-work/todayPriorities.ts
- src/components/dayslip/daySlipReconcile.ts
- src/components/dayslip/daySlipLinkStates.ts
- src/features/event-planning/todaySteps.ts
- src/features/redaktion/todaySteps.ts
- src/features/redaktion/todayPriorityPlan.ts
- src/features/publishing/todaySteps.ts
- src/features/approvals/register.ts
- supabase/migrations/20261130260000_case_item_ball_since.sql

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Selbsttest und Unit-Tests prüfen fachliche Reihenfolge, Berechtigungsfilter, Verknüpfungen, Auswahl und Berliner Tagesgrenzen. Der Kartentest prüft Teilausfälle und das Aufklappen.
- Die Nachbereitungsliste ist im Büro gemeinsam bearbeitbar. Wo eine eindeutige Zuordnung oder Workflow-Verknüpfung fehlt, bleiben getrennte Handlungen erhalten.

### `mywork.tabs` — Meine Arbeit – Bereichsnavigation und Einstellungen
Schaltet zwischen Dashboard, Aufgaben, Vorgängen, Entscheidungen, Jour fixe, Planungen, Redaktion und Feedback um und speichert die persönliche Bereichsauswahl. In der Abgeordnetenansicht blendet die schwebende Leiste Redaktion aus. Die Redaktionsroute bleibt erreichbar.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/mywork?tab=tasks`, `/mywork?tab=cases`, `/mywork?tab=decisions`, `/mywork?tab=jourfixe`, `/mywork?tab=plannings`, `/mywork?tab=redaktion`
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** `src/hooks/useMyWorkSettings.tsx`, `src/hooks/useViewPreference.tsx`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `user_mywork_settings`, `user_planning_preferences`
- **Abhängigkeiten:** `mywork.dashboard`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/my-work/MyWorkDashboardTab.tsx
- src/components/my-work/MyWorkDecisionsTab.tsx
- src/components/my-work/MyWorkJourFixeTab.tsx
- src/hooks/useMyWorkSettings.tsx

**Bekannte Einschränkungen**

- Die Tab-Auswahl ist eine reine UI-Präferenz und hat keine eigene Geschäftsregel.

**Offene Prüfpunkte**

- Keine.

### `mywork.quick-access` — Schnellzugriff und zuletzt besuchte Seiten
Zeigt persönliche Favoriten und optional zuletzt besuchte Ziele vor der Workspace-Navigation. Seiten und Fachobjekte lassen sich anheften und entfernen. Bestehende Favoriten behalten Reihenfolge und Ziel.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Integrationstest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/navigation/appNavigation/QuickAccessSection.tsx`, `src/components/shared/QuickAccessMenuItem.tsx`
- **Services:** —
- **Hooks:** `src/hooks/useQuickAccessPages.ts`, `src/hooks/useRecentlyVisited.ts`, `src/components/navigation/appNavigation/useSavedNavigation.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `user_navigation_visits`, `user_preferences`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** `src/components/navigation/AppNavigation.test.tsx`
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/hooks/useQuickAccessPages.ts
- src/hooks/useRecentlyVisited.ts
- src/components/shared/QuickAccessMenuItem.tsx
- src/components/navigation/appNavigation/useSavedNavigation.ts

**Bekannte Einschränkungen**

- Bestehende Browser-Favoriten haben teilweise keine Konto- oder Mandantenmetadaten. Gespeicherte Fachobjekte sind im aktuellen Mandanten nur sichtbar, wenn sie dort gelesen werden dürfen.

**Offene Prüfpunkte**

- Keine.

### `mywork.personal-sidebar` — Persönliche Sidebar und Focus Mode
Bündelt persönliche Aufgaben und fällige Vorgänge, die Unterschriftenmappe und den nächsten Termin unter Mein Tag. Die Freigabeanzeige öffnet einen Dialog, in dem offene Einträge der Unterschriftenmappe direkt angesehen und freigegeben werden können. Unterstützt die normale, kompakte und überlagernde Sidebar mit gespeicherter Breite und Moduswahl. Die Mappe blendet Filter ohne offene Vorgänge aus. Der Navigationseintrag „Zeiterfassung“ erscheint nur für Mitarbeiterrollen und bleibt in der Abgeordnetenansicht ausgeblendet.

- **Kategorie:** technisch
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Integrationstest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/my-work/SignatureFolder.tsx`, `src/components/navigation/appNavigation/FocusSummary.tsx`, `src/components/navigation/appNavigation/SidebarFooter.tsx`, `src/components/navigation/HelpDialog.tsx`, `src/components/settings/SidebarPreferencesCard.tsx`
- **Services:** —
- **Hooks:** `src/components/navigation/appNavigation/useFocusSummary.ts`, `src/hooks/useNavWidth.ts`, `src/hooks/useUserPreference.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `user_preferences`, `tasks`, `task_assignees`, `case_items`, `appointments`, `external_events`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/components/navigation/appNavigation/useFocusSummary.test.ts`
- **Integrationstests:** `src/components/navigation/AppNavigation.test.tsx`
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/navigation/AppNavigation.tsx
- src/components/navigation/navigationConfig.ts
- src/components/navigation/appNavigation/DesktopSidebar.tsx

**Bekannte Einschränkungen**

- Die Freigabeanzeige basiert auf der Unterschriftenmappe und ist in der Abgeordnetenansicht für tatsächlich Abgeordnete verfügbar. Matrix-Ungelesenstände zählen getrennt. Das Ansehen und Freigeben im Dialog ist durch den Sidebar-Integrationstest nicht abgedeckt.

**Offene Prüfpunkte**

- Keine.

### `mywork.navigation-previews` — Vorschauen für Kalender, Aufgaben, Akten, Chat und Kontakte
Öffnet kontextbezogene Vorschauen für Termine und Briefings, Aufgaben, Fallakten, Matrix-Chats und Kontakte. Die Einträge verlinken direkt auf die vorhandenen Fachziele.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** Keine besondere Rolle deklariert
- **Routen:** —
- **Frontend-Komponenten:** `src/components/navigation/AppNavigation.tsx`, `src/components/navigation/appNavigation/NavGroupPreview.tsx`
- **Services:** —
- **Hooks:** `src/components/navigation/appNavigation/useNavPanelData.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `appointments`, `external_events`, `appointment_preparations`, `tasks`, `case_files`, `appointment_contacts`, `case_file_contacts`, `contacts`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/navigation/AppNavigation.tsx
- src/components/navigation/appNavigation/NavGroupPreview.tsx
- src/components/navigation/appNavigation/useNavPanelData.ts
- src/contexts/MatrixUnreadContext.tsx
- src/components/chat/MatrixChatView.tsx

**Bekannte Einschränkungen**

- Die Vorschauen stehen über die Zeilenaktionen auf Desktop und Touch zur Verfügung. Die Liste im Kalender-Popover blickt fünf Tage voraus. Der nächste Termin in Mein Tag kann auch danach liegen.
- Matrix-Hervorhebungen priorisieren den Chat für die Vorschau. Ohne ungelesenen Raum wird der zuletzt geöffnete Chat der Sitzung angezeigt.
- Die Fallakten-Vorschau berücksichtigt eigene oder zugewiesene Akten. Ohne passenden Kontakt wird ein persönlicher Kontaktfavorit verwendet.

**Offene Prüfpunkte**

- Keine.

### `notifications.inbox` — Benachrichtigungen lesen und als gelesen markieren
Zeigt In-App-Benachrichtigungen, ungelesene Zähler und Deep-Links in den auslösenden Fachbereich; Lesen wird pro Nutzer persistiert. Liste, Ungelesen-Zähler, Realtime-Kanal sowie Gelesen-Markieren und Löschen sind auf den aktiven Mandanten begrenzt; beim Mandantenwechsel werden sie geleert und neu geladen. Meldungen aus dem Client laufen über create_tenant_notification und tragen den Mandanten des Fachobjekts; die Funktion weist Fremdmandanten mit 42501 ab. Jeder clientseitig erzeugte Meldungstyp ist im Büro geseedet und hat ein ausdrückliches Deep-Link-Ziel. `check:notification-types` verlangt dasselbe jetzt auch für serverseitig erzeugte Seed-Typen. Nur Typen ohne Zielobjekt stehen mit Begründung in `START_PAGE_EXCEPTIONS` (`system_update`, `budget_exceeded`) und dürfen bewusst auf die Startseite führen; jeder `return '/'` ohne Ausnahme und jede Ausnahme ohne Begründung oder ohne Startseiten-Zweig lassen die Prüfung fehlschlagen.. Die Kategorie-Schlüssel entsprechen den Anzeige-Gruppen der Einstellungsseite (calendar, cases, documents, editorial, team …). Der Ungelesen-Zähler kommt aus einer eigenen Zählabfrage (head + count) und hängt damit weder an der Seitengröße noch am Filter; die Historie lädt seitenweise (25 je Seite) und filtert nach Status und Suchbegriff in der Datenbank. Zustell-Toasts kennzeichnen jede eingehende Meldung mit Symbol und Kurzlabel ihres Fachbereichs; die Zuordnung stammt aus notification_types.category und fällt sonst auf den Typnamen zurück. Erfolg, Information, Warnung, Fehler und dringende Meldungen tragen je einen eigenen Akzent und ein eigenes Symbol; eingehende Glocken-Meldungen gelten als Information und werden nur bei Priorität „urgent“ dringend dargestellt. Eingehende Meldungen bieten im Toast eine kontextbezogene Handlung: „Abstimmen“ bei Entscheidungs- und Abstimmungsanfragen, „Antworten“ bei Nachrichten, Kommentaren und Wissensfragen, sonst „Öffnen“ des Vorgangs; ausgeführte Aktionen können über „Rückgängig“ zurückgenommen werden. Fehlgeschlagene Aktionen nennen Wirkung und nächsten Schritt; je nach Ursache bietet der Toast „Neu anmelden“, „Ansicht neu laden“ oder einen vom Aufrufer gelieferten „Konfliktvergleich“. Gleichartige Fehler innerhalb von acht Sekunden werden zu einer Meldung zusammengefasst, solange diese sichtbar ist; nach dem Schließen erscheint derselbe Fehler mit derselben stabilen ID erneut. Ein eigener `dedupeKey` trennt fachlich verschiedene Vorgänge. Die Anzeigedauer richtet sich nach Bedeutung und Textumfang (kurze Bestätigungen kurz, dringende und informationsreiche Meldungen länger), verlängert sich bei angebotener Handlung, folgt der persönlichen Einstellung innerhalb fester Grenzen und bleibt bei kritischen, fortbestehenden Problemen bis zum Schließen stehen. Zusammengehörige Meldungen zum selben Vorgang werden in einem Toast gebündelt (Anzahl und neueste Meldung), solange sie innerhalb von zwei Minuten eintreffen; danach beginnt eine neue Gruppe mit eigenem Zähler und eigener Dringlichkeit. Gelesene, abgeschlossene und verspätet zugestellte Meldungen fließen in keine Gruppe ein und zählen nicht mit; bereits gemeldete Meldungen erzeugen keinen zweiten Toast, und es sind höchstens drei Toasts gleichzeitig sichtbar. Bei einem Schub erscheinen die ersten Meldungen einzeln (auf dem Telefon nur eine, damit ein sichtbarer Platz für die Sammelmeldung bleibt); weitere Meldungen desselben Schubs (2,5 s) laufen in eine Sammelmeldung mit hochgezähltem Zähler, die in die Zentrale führt – dringende Meldungen bleiben immer einzeln, und kein wartender Hinweis verfällt ungesehen. Abmelden, Kontowechsel und Mandantenwechsel entfernen sichtbare und wartende Hinweise des bisherigen Kontexts sofort; Hinweise, die bereits zum neuen Konto oder Büro gehören (etwa eine Begrüßung oder ein erster Ladehinweis), bleiben dabei sichtbar, und neue Toasts erscheinen unmittelbar nach dem Wechsel. Laufende Fortschrittsmeldungen des alten Kontexts melden ihren Abschluss nicht mehr. Verspätet eintreffende Meldungen eines früheren Kontos oder Büros erscheinen nicht mehr und ändern auch die Liste nicht. Jeder Meldungs-Toast führt zusätzlich in die Benachrichtigungszentrale auf genau seinen Eintrag (bei Gruppen auf die neueste Meldung), der dort hervorgehoben wird, ohne als gelesen zu gelten; Schließen und automatisches Ausblenden ändern weder Lesestatus noch Erledigungsstand. Unterbrechungsarm: Normale Meldungen bleiben in Ruhezeiten, im Fokusmodus, bei unsichtbarem Fenster und bei bereits offener Zentrale still und erscheinen nur in der Zentrale; einstellbar sind Umfang (alle oder nur wichtige), Fokusmodus und Ruhezeiten, dringende Meldungen erscheinen immer und bleiben ungelesen erhalten. Differenziert nach Fachbereich und Priorität: Für jeden Fachbereich lässt sich der Toast abschalten (dann nur Zentrale) und ein eigener Ton wählen (sonst Standardton); Prioritäten niedrig, mittel und hoch lassen sich einzeln still schalten, dringend nie. Zusätzlich lässt sich die dauerhafte Anzeige an eine Prioritätsschwelle binden (ab hoch oder nur dringend). Position, Größe, Anzeigedauer, dauerhafte Anzeige und Töne bleiben als persönliche Einstellungen erhalten. Bildschirmgerecht: Auf dem Telefon erscheinen Toasts unten über die verfügbare Breite (höchstens 480 px, zwei gleichzeitig), auf dem Tablet bei 360/440 px und auf dem Desktop bei 380/520 px; Abstände, Typografie und Schaltflächen passen sich an. Sichere Randzone, eingeblendete Tastatur und ein fokussiertes Eingabefeld heben den Toast an, obere Positionen lassen die Kopfzeile frei, und Navigationsflächen werden nicht überdeckt. Barrierearm: Titel und Beschreibung nutzen kontraststarke Textfarben (hell 14,5:1 bzw. 4,7:1, dunkel 18,3:1 bzw. 8,8:1), die Kategoriezeile ist neutral gefärbt, die Schrift ist größer und luftiger. Toasts sind per Tastatur erreichbar, haben sichtbare Fokusringe und eine benannte Schließen-Schaltfläche; die Anzeigedauer pausiert bei Hover, Berührung und Tastaturfokus. Fehler und dringende Meldungen werden sofort, alles andere höflich angekündigt, Bedeutung und Fachbereich gehen als Vorlesetext mit. Reduzierte Animationen (prefers-reduced-motion) schalten Bewegung ab. Ein einziges Toast-System: alle Bestätigungen, Fehler, Warnungen und fachlichen Meldungen laufen über notify (Sonner); länger laufende Aktionen wie DOCX-Export, Sammel-E-Mail-Versand sowie Kontakt-, Geo- und Kandidaturimporte nutzen notify.progress mit benannten Zwischenschritten, aktuellem Statustext und optionalem Prozentwert und wandeln dieselbe Meldung am Ende in Erfolg oder Fehler um, ohne einen zweiten Toast zu erzeugen; zuverlässig umkehrbare Löschungen, Verschiebungen, Status- und Zuweisungsänderungen bieten über notify.undoable eine direkte Rückgängig-Handlung in derselben Meldung, die den Vorgang als Fortschritt ausführt und bei Fehlern einen erneuten Versuch anbietet; der frühere parallele Radix-Toaster ist entfernt, und useToast/toast leiten als schmale Schnittstelle auf dieselben Regeln für Gestaltung, Dauer, Kategorie, Priorität und Barrierefreiheit weiter. Tagezettel-Meldungen und die letzten window.alert-Hinweise nutzen ebenfalls notify. Kontextbezogen: Ist der Zielbereich der Meldung samt Objekt (Detailpfad oder Hervorhebung) bereits geöffnet, entfällt der zusätzliche Toast – der Eintrag bleibt in der Zentrale bzw. in der live aktualisierten Ansicht. Ein anderer Tab (etwa Briefe statt Presse), ein anderes Objekt oder eine andere Seite zeigt den Toast weiterhin; hohe und dringende Priorität erscheinen immer. Vertraulichkeit: Eingehende Meldungen sind als sensibel markiert; im geschützten Zustand (ohne Fensterfokus, im Vollbild, bei „Immer“ für vertrauliche Meldungen oder im Präsentationsmodus) zeigen alle Toasts ausschließlich „Vertrauliche Meldung“ und den Hinweis auf die Zentrale – ohne Titel, Auszug, Kategoriekennzeichnung, Fachaktion, Zweitaktion oder Sofort-Aktionen. Der Schutzmodus lässt sich auf „Immer“ oder „Aus“ stellen. Für Bildschirmfreigaben, die der Browser nicht erkennt, gibt es einen manuellen Präsentationsschutz: Schalter in den Einstellungen, Strg/Cmd+Alt+P auf jeder Seite und ein sichtbarer Hinweis unten links, der ihn mit einem Klick beendet; die Einstellung bleibt bis zum Ausschalten bestehen. Die Meldung bleibt ungelesen in der Zentrale, dringende Meldungen erscheinen weiterhin – dann ebenfalls ohne Inhalte. Bereits sichtbare vertrauliche Hinweise verschwinden beim Wechsel in eine Freigabe sofort, im Präsentationsmodus und im Vollbild alle Hinweise. Nachträgliche Aktualisierungen, Fortschrittsabschlüsse, Fehlermeldungen und Schnellaktionen derselben Kennung bleiben ebenfalls neutral, weil die Vertraulichkeitsmarkierung am Hinweis haftet. Bei aktivem Präsentationsschutz (manuell, Vollbild oder „Immer“) unterbleibt auch der Systemhinweis mit Inhalten, statt die Meldung außerhalb der App zu zeigen. Ohne geöffnete App filtert der Versand Titel und Text bereits vor dem Systemhinweis nach der gespeicherten Push-Vertraulichkeit (full, generic, hidden); fehlt die Angabe oder ist sie nicht lesbar, gilt der neutrale Standard. Der Direktversand aus dem Datenbank-Trigger nutzt dieselbe Filterung wie die Zustell-Outbox, sodass auch abgemeldete oder geschlossene Clients keine Fachinhalte zeigen. Bewegung: Toasts blenden in 180 ms über 6 px ein und in 130 ms über 4 px aus, ohne Zoom, Feder oder Sprung; beim Gruppieren wechseln Höhe und Stapel in 200 ms mit nur 2 % Verkleinerung je Karte. Die Werte liegen in `toastMotion.ts` und werden als CSS-Variablen gesetzt, damit Selbsttest und Darstellung dieselben Grenzen nutzen; bei reduzierten Animationen entfallen alle Übergänge. Einmalanzeige: Ein kurzer, geteilter Anspruch (localStorage, pro Nutzer und Büro, 20 s, per Web Locks serialisiert) lässt dieselbe Meldung nur in einem Tab als Toast erscheinen; weitere Tabs aktualisieren nur Zentrale und Glocken-Zähler. Gelesene sowie nach der Verbindungspause (5 min) verspätet zugestellte Meldungen erzeugen keinen Hinweis. Nach einem Verbindungsabbruch gleicht die App die Liste beim Wiederverbinden ab und meldet ungelesene, noch unbekannte Meldungen aus der Pause als eine Sammelmeldung mit Weg in die Zentrale, statt sie still zu übergehen. Eine geöffnete App allein unterdrückt keinen Systemhinweis: Der Service Worker fragt die offenen Fenster, ob die Meldung tatsächlich als Toast übernommen oder aufgrund persönlicher Einstellungen (Fachbereich, Priorität, Umfang, Fokusmodus, Ruhezeit) bewusst zurückgehalten wurde; nur dann bleibt der Push aus. Jede Push-Nutzlast trägt Meldungs-, Konto- und Mandanten-ID; ein Tab antwortet nur, wenn genau diese Meldung zu seinem aktuell angemeldeten Konto und Büro gehört. Andere Tabs, Konten oder Arbeitskontexte und Meldungen ohne Empfängerkennung beeinflussen die Zustellung nicht. Ohne Antwort zeigt er den Systemhinweis, und ein bereits gezeigter Systemhinweis spart den doppelten Toast; dringende Meldungen werden nie bewusst zurückgehalten. Im Hintergrund ersetzt eine Systembenachrichtigung je Vorgang frühere Zustellungen. Fehlerkommunikation: Fehlgeschlagene Benutzeraktionen melden über notify.actionError kurz, was nicht geklappt hat, welche Wirkung das für den aktuellen Stand hat und was als Nächstes hilft; wo sinnvoll, bietet dieselbe Meldung einen direkten erneuten Versuch. Technische Details (SQL-, HTTP- oder Laufzeitfehler) bleiben im Debug-Log. Ein zentraler Sanitizer bereinigt auch ältere notify.error-Aufrufe, sodass keine rohen error.message-Texte in der Oberfläche erscheinen; Erfolgsmeldungen folgen erst nach geprüfter Speicherung, Teilfehler werden als Warnung mit Handlungsempfehlung gemeldet. Ruhige Oberfläche: Reine Navigation, Filter- und Ansichtswechsel sowie automatische Speicher- und Hintergrundvorgänge erzeugen keinen Erfolgs-Toast; das Ergebnis zeigt die aktualisierte Ansicht, ein vorhandener Speicherstatus oder eine dezente Statusanzeige im Arbeitsbereich. Solange ein Editor oder Dialog ungespeicherte Änderungen hält, werden normale Erfolgs-Toasts zusätzlich zurückgehalten; Fehler, Konflikte, Warnungen und dringende Meldungen bleiben sichtbar. Automatische Anwesenheitswechsel und das Abmelden bleiben still, solange keine Handlung nötig ist. Mikroaktionen wie Kopieren, Anpinnen, Farbwahl und Downloadstart bestätigen direkt am Auslöser in einer höflichen Statuszeile mit aria-live, ohne einen globalen Erfolgs-Toast zu öffnen. Ein Prüfskript `npm run check:toast-feedback` kontrolliert alle Module: kein direkter sonner-Import außerhalb der zentralen Fassade, kein window.alert, genau ein Toaster und keine statischen „Bitte warten“-Toasts, die nicht über notify.progress zum Ergebnis werden. Unmittelbare Aktionen: Aufgaben-Erinnerungen bieten direkt im Toast „Erledigt“ (Aufgabe über denselben rollengeprüften Archivweg wie im Arbeitsbereich abschließen) und „Gesehen“ (nur die Erinnerung bestätigen, Aufgabe bleibt offen); Protokollanfragen bieten „Gelesen & einverstanden“ ausschließlich für die in der Meldung festgehaltene, freigegebene Protokollfassung, die der Freigabe-Trigger ausdrücklich als für den Empfänger einsehbar gekennzeichnet hat; fehlt diese Kennzeichnung oder die Prüfsumme, oder wurde das Protokoll zwischenzeitlich neu freigegeben (PT409), bleibt die Bestätigung im Gesprächsbereich. Es sind höchstens zwei kompakte Schaltflächen, sie sperren sich hart gegen Doppelklicks während der Ausführung und bestätigen oder melden den Fehler in derselben Karte; nach der Ausführung gilt die Meldung als gelesen. Vertrauliche Hinweise zeigen keine Schaltflächen, und Vorgänge ohne eindeutigen Ausgang (Entscheidungen, Kommentare) bleiben beim Öffnen des Arbeitsbereichs. Rückmeldepflichtige Fachaktionen sind an den Rändern des Systems angeschlossen: Themenzuordnungen an Kontakt, Termin und Wissensdokument melden einen Fehlschlag mit Wirkung und nächstem Schritt, der Onboarding-Fortschritt nimmt einen nicht gespeicherten Haken zurück und meldet ihn, und Bereichsumwandlung sowie Ministeriums-Verknüpfung bestätigen den geprüften Erfolg. Rein sichtbare Chip- und Filteränderungen bleiben ohne globalen Toast.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/notifications`
- **Frontend-Komponenten:** `src/pages/NotificationsPage.tsx`, `src/components/notifications/NotificationCenter.tsx`, `src/components/notifications/NotificationBell.tsx`
- **Services:** —
- **Hooks:** `src/hooks/useNotifications.tsx`, `src/hooks/useNavigationNotifications.tsx`, `src/hooks/useNewItemIndicators.tsx`, `src/hooks/useNotificationHighlight.tsx`
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_unread_notification_counts`, `get_authored_messages`, `create_tenant_notification`, `delete_selftest_notification`, `private.notification_delivery_claim_token_selftest`, `private.notification_delivery_receipt_token_selftest`
- **Tabellen:** `notifications`, `notification_types`, `notification_navigation_mapping`, `message_confirmations`
- **Abhängigkeiten:** —
- **Selbsttests:** `notification-inbox`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/ci-quality-gates.md`, `docs/tenant-notifications.md`, `docs/notification-history.md`

**Nachweise im Quellcode**

- src/pages/NotificationsPage.tsx
- src/components/notifications/NotificationCenter.tsx
- src/hooks/useNotifications.tsx
- scripts/check-notification-types.mjs
- src/features/selftest/notificationTypeExpectations.ts
- supabase/legacy/migrations/20261128214000_create_tenant_notification.sql
- src/features/notifications/historyQuery.ts
- src/features/notifications/notificationCategories.ts
- src/features/notifications/ToastCategoryHeading.tsx
- src/lib/notify.ts
- src/features/notifications/toastError.ts
- src/features/notifications/toastError.test.ts
- src/features/notifications/toastSeverity.ts
- src/features/notifications/toastActions.ts
- src/features/notifications/toastQuickActions.ts
- src/features/notifications/ToastQuickActions.tsx
- src/features/notifications/PresentationShield.tsx
- src/hooks/useDeadlineActions.ts
- src/features/notifications/toastDuration.ts
- src/features/notifications/toastGrouping.ts
- src/features/notifications/notificationBurst.ts
- src/features/notifications/missedNotifications.ts
- src/components/ui/sonner.tsx
- src/features/notifications/notificationToast.ts
- src/features/notifications/toastDelivery.ts
- src/hooks/useNotificationDisplayPreferences.ts
- src/features/notifications/toastPreferences.ts
- src/features/notifications/toastLayout.ts
- src/hooks/useToastLayout.ts
- src/features/notifications/toastA11y.ts
- src/hooks/useToastPauseOnFocus.ts
- src/hooks/use-toast.ts
- src/features/notifications/toastContext.ts
- src/features/notifications/toastPrivacy.ts
- src/features/notifications/toastMotion.ts
- src/features/notifications/toastDisplayClaim.ts
- public/sw.js
- src/features/notifications/toastSystem.test.tsx
- src/features/notifications/toastQuietContext.ts
- src/features/notifications/toastQuietContext.test.tsx
- src/features/notifications/useUnsavedChangesToastHold.ts
- src/components/ui/inline-action-feedback.tsx
- src/components/ui/inline-action-feedback.test.tsx
- src/features/notifications/toastDisplayClaim.test.ts
- src/features/notifications/toastInterplay.test.ts
- src/features/notifications/pushPrivacy.test.ts
- supabase/migrations/20261201150000_protocol_viewable_quick_action.sql
- supabase/functions/_shared/pushPrivacy.ts
- supabase/functions/send-push-notification/index.ts
- src/hooks/useAppointmentTopics.tsx
- src/hooks/useKnowledgeDocumentTopics.tsx
- src/hooks/useOnboardingChecklist.ts
- src/features/topics/TopicConversionButton.tsx
- src/features/ministries-history/HistoryLineDialog.tsx
- src/features/admin/ConfigDeleteDialog.tsx
- src/utils/notificationDeepLinks.ts

**Bekannte Einschränkungen**

- Erzeugen, Gelesen-Markieren und Zurücksetzen laufen über die Inbox-Tabelle; die Zustellung je Fach-Trigger (Aufgaben, Termine, Nachrichten, Freigaben) sowie Push und Oberfläche prüft das Szenario nicht. Die mandantenscharfe Begrenzung von Liste, Zähler und Realtime ist eine Client-Regel und wird dort nicht geprüft. Der Schritt notification-types prüft nur die Existenz der Typen im Büro, nicht ihre Auslösung; check:notification-types prüft Seed, Client-Aufrufe und Deep-Link-Ziele statisch. Blättern, Zähler und Suche prüft der Selbsttest nur als reine Rechnung (Seitenbereich, Seitenzahl, Suchausdruck); Abfrageergebnis, Zählwert und Oberfläche prüft er nicht. Kategorieregeln, Prioritätsregeln, Prioritätsschwelle für dauerhafte Anzeige und Kategorieton prüft der Selbsttest als reine Rechnung; hörbar sind die Töne dort nicht. Die bildschirmgerechten Maße (Breite, Abstand, Position, Tastatur- und Feldausweichen, Anzahl sichtbarer Toasts) prüft der Selbsttest als reine Rechnung; die tatsächliche Darstellung auf Telefon, Tablet und Desktop ist nicht visuell geprüft. Kontraste sind aus den Farbwerten berechnet, nicht mit einem Prüfwerkzeug gemessen; Screenreader-, Fokus- und Pausenverhalten ist nicht mit Hilfstechnik oder im Browser geprüft. Dringende Sonner-Hinweise laufen über die höfliche Live-Region; die Dringlichkeit steht im Vorlesetext. Der Altbestand toast({ title, description, variant }) wird als Information (destruktiv als Fehler) ohne eigene Aktion gerendert; echte Aktionsknöpfe bietet nur notify. Die früheren Radix-Renderer-Dateien sind entfernt. Die Kontexterkennung vergleicht nur die aktuelle Adresse (Pfad, Tab, Objektkennung) mit dem Deep-Link-Ziel; ob das Objekt im sichtbaren Ausschnitt oder hinter einem Filter liegt, prüft sie nicht. Der Schutz greift für Toasts; die Benachrichtigungszentrale und andere Ansichten zeigen weiterhin die vollen Inhalte. Bildschirmfreigaben ohne Vollbild und ohne fokussierten Tab erkennt nur der manuelle Präsentationsmodus, nicht automatisch. Die Bewegung ist nur rechnerisch geprüft (Selbsttest-Grenzen); ein visueller Abgleich im Browser fand nicht statt. Die Einmalanzeige stützt sich auf Sichtbarkeit und einen 20-Sekunden-Anspruch im Browser; ein echter Mehr-Tab-, Push- und Wiederverbindungstest im Browser fand nicht statt. Push-Nachrichten tragen keine Meldungs-ID, daher gruppiert der Systemhinweis über Vorgangs- oder Typkennung. Das Aufräumen des Selbsttests entfernt seine eigene, in `data.selftest` markierte Meldung über `delete_selftest_notification`; anderen Meldungen fehlt im Client weiterhin jedes Löschrecht. Ob die Funktion im Zielsystem eingespielt ist, zeigt erst ein Lauf gegen das Backend.

**Offene Prüfpunkte**

- Benachrichtigungen entstehen über viele Datenbank-Trigger; die Zuordnung ist bereichsübergreifend und nicht vollständig je Trigger geprüft.
- Seed-Typen ohne aktuellen Erzeuger (z. B. appointment_created, poll_invitation, letter_approved) haben Ziele, werden aber von keinem Trigger mehr erzeugt; bei Reaktivierung bleibt das Ziel zu prüfen.

### `notifications.preferences` — Benachrichtigungseinstellungen und Stummschaltung
Steuert Anzeige- und Versandpräferenzen je Benachrichtigungstyp, den Vertraulichkeitsmodus für den Sperrbildschirm und verwaltet zurückgestellte Fristen. Push-Meldungen zeigen ohne eigene Wahl nur einen neutralen Hinweis; voller Text, neutraler Hinweis oder gar kein Text sind je Person wählbar und werden beim Claim durchgesetzt. Ruhezeiten werden je Meldungstyp aus der eigenen Einstellung gelesen und vor jedem Versuch im Zustellpfad geprüft; abgeschaltetes Push blockiert die Zustellung. Der Selbsttest setzt ein Ruhefenster, erwartet die Erkennung durch `decision_quiet_hours_active` und ein Ende in der Zukunft und stellt die Einstellung danach zurück. Push-Abos und mobile Tokens hängen am Gerät: Jede Registrierung trägt die Gerätekennung (`device_id`, dieselbe wie in `user_sessions`), die Abmeldung deaktiviert über `deactivate_my_push_targets` nur die Ziele dieses Geräts und überspringt dessen offene Zustellungen, meldet das Browser-Abo ab und schließt bereits angezeigte Meldungen; ein Trigger auf `user_sessions` gibt die Zustellung auch dann frei, wenn der Client nicht mehr dazu kommt. Erneutes Anmelden aktiviert dieselbe Zeile wieder (`pushDeviceBinding`, `pushDeviceRelease`, Migration 20261129190000).

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** teilweise
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/notifications/NotificationSettings.tsx`
- **Services:** —
- **Hooks:** `src/hooks/useNotificationDisplayPreferences.ts`, `src/hooks/useNotificationPrivacyMode.ts`, `src/hooks/useSnoozeDeadline.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `set_notification_privacy_mode`, `notification_privacy_mode_selftest`, `deactivate_my_push_targets`, `deactivate_push_targets`, `release_push_targets_on_session_end`
- **Tabellen:** `user_notification_settings`, `user_notification_privacy`, `task_snoozes`, `push_subscriptions`, `mobile_push_tokens`, `user_sessions`
- **Abhängigkeiten:** —
- **Selbsttests:** `task-stafette-lifecycle`, `notification-inbox`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/notifications/NotificationSettings.tsx
- src/hooks/useNotificationDisplayPreferences.ts
- src/hooks/useNotificationPrivacyMode.ts
- supabase/legacy/migrations/20261128305100_notification_privacy_mode.sql
- supabase/legacy/migrations/20261128305200_notification_privacy_selftest.sql
- supabase/migrations/20261130110000_live_schema_baseline.sql
- src/features/selftest/scenarios/notification-inbox.ts
- supabase/legacy/migrations/20261129190000_push_targets_device_signout.sql
- src/features/notifications/pushDeviceBinding.ts
- src/features/notifications/pushDeviceRelease.ts
- src/features/notifications/pushDeviceBinding.test.ts

**Bekannte Einschränkungen**

- Geprüft ist die Wiedervorlage je Person in task_snoozes (genau ein Ziel, Aufräumen) sowie der Vertraulichkeitsmodus an der Übergabe an die Kanäle. user_notification_settings und die Stummschaltung je Benachrichtigungstyp werden nur über die Oberfläche gesetzt; die Wirkung von Ruhezeit und Push-Schalter prüft der Schritt delivery-policy in notification-inbox an der Datenbank. Die Gerätebindung der Push-Zustellung ist als Regel geprüft (pushDeviceBinding.test.ts, Schritt push-device-binding): Freigabe nur mit Konto und Gerätekennung, Zeile mit `device_id` und `is_active`, Reihenfolge Deaktivieren/Abmelden/Schließen, Weiterlaufen bei gescheiterter Datenbankfreigabe und folgenlose Wiederholung. Nicht geprüft: ein echter Push an ein echtes Gerät, das tatsächlicher Schließen angezeigter Meldungen im Browser, das Deaktivieren durch den Trigger in der Datenbank und das Abmelden eines FCM-/APNs-Tokens auf dem Mobilgerät. Wie der Sperrbildschirm die gekürzte Meldung tatsächlich darstellt, prüft kein Test.

**Offene Prüfpunkte**

- Keine.

### `search.global` — Globale Suche und Befehlspalette
Findet erlaubte Navigationsziele und vorhandene Erstellungsaktionen über deutsche Begriffe und Teilwörter. Die Inhaltssuche behält Filter, Ziel-Registry und Suchauswertung.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Integrationstest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/search/GlobalSearchCommand.tsx`, `src/components/search/GlobalQuickNoteDialog.tsx`
- **Services:** `src/components/search/postgrestSearch.ts`, `src/lib/appTargets.ts`, `src/components/navigation/navigationConfig.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `search_analytics`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** `src/components/search/GlobalSearchCommand.test.tsx`, `src/components/layout/GlobalCreateMenu.test.tsx`
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/search/GlobalSearchCommand.tsx
- src/components/search/postgrestSearch.ts
- src/lib/appTargets.ts
- src/components/layout/globalCreateActions.ts

**Bekannte Einschränkungen**

- Die Suche bleibt ein PostgREST-Fan-out je Entität: kein serverseitiges Ranking, keine Tippfehler-Toleranz und keine Volltextsuche über Dokument- oder Briefinhalte.
- Fehlgeschlagene Quellen werden sichtbar gemeldet und können erneut geladen werden; die übrigen Bereiche bleiben nutzbar.

**Offene Prüfpunkte**

- Die Suche nutzt PostgREST-Abfragen je Entität; eine vollständige Liste der durchsuchten Tabellen ist nicht zentral deklariert.
- Sprungziele sind zentral in appTargets.ts hinterlegt; neue Trefferarten und Quick-Access-Ziele müssen dort ergänzt werden.
- Kategorie- und Statusfilter gelten nur im gewählten Bereich, weil die Wertelisten je Bereich unterschiedlich sind.

### `quicknotes.manage` — Schnellnotizen anlegen, bearbeiten und verlinken
Erfasst Notizen mit Priorität, Anheften, Verknüpfungen zu Entscheidungen und Aufgaben sowie Teilen mit anderen Nutzern. Mikroaktionen wie Priorität, Farbe, Anheften, Kopieren und Verschieben in den Themenspeicher bestätigt die Oberfläche inline an der Notiz bzw. an der Notizliste statt mit einem globalen Erfolgs-Toast. Der Papierkorb ist ein Zustand aus deleted_at und permanent_delete_at, kein Löschen; endgültig entfernt nur purge_quick_note_with_links eine eigene Notiz aus dem Papierkorb. Archiv und Papierkorb laden je 50 Einträge über einen serverseitigen Keyset-Cursor, durchsuchen Titel und Inhalt in der Datenbank und filtern nach Angeheftet/Verknüpft bzw. bald ablaufender Löschfrist (QN-19). Meldet das Wiederherstellen oder Ändern der Löschfrist keine geänderte Zeile, prüft der Client gezielt den Papierkorb-Stand genau dieser Notiz – unabhängig von aktiver Suche und Filter – und meldet erst bei weiterhin vorhandener Notiz einen Berechtigungsfehler; ein Filter wie „Läuft bald ab“ darf die Meldung nicht unterdrücken. Das Aufteilen einer Notiz in Aufzählungspunkte legt jeden Punkt über den lokalen Ausgangskorb (save_quick_note) an, funktioniert damit auch ohne Verbindung, wiederholt keinen Punkt bei erneutem Senden und kürzt den abgeleiteten Titel Unicode-sicher (QN-07). Verknüpfungen zu Aufgabe, Beschluss, Vorgang und Sitzung sowie die Jour-fixe-Vormerkung pflegt derselbe lokale Schreibpfad; Erfolgsmeldungen erscheinen erst nach dem lokalen Commit (QN-08). Sämtliche Schreibvorgänge laufen durch ein zentrales Gateway, dessen Grenzen ein Architekturtest gegen direkte Tabellen-Schreibzugriffe absichert (QN-11). Die clientseitigen Caches sind begrenzt (200 zuletzt bekannte Notizen, 200 Revisionsketten mit je 20 Sprüngen), und die Repository-Registry gibt Instanzen bei Abmeldung und Mandantenwechsel frei, ohne ausstehende Offline-Vorgänge zu verlieren (QN-13/QN-27).

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/shared/QuickNotesList.tsx`, `src/components/shared/NoteCard.tsx`, `src/components/shared/NoteShareDialog.tsx`, `src/components/shared/NoteDecisionCreator.tsx`, `src/components/shared/NotesArchive.tsx`
- **Services:** —
- **Hooks:** `src/features/quick-notes/useQuickNoteActions.ts`, `src/features/quick-notes/useQuickNoteEditor.ts`, `src/features/quick-notes/useQuickNoteLinks.ts`, `src/features/quick-notes/gateway.ts`, `src/features/quick-notes/useQuickNoteFollowUps.ts`, `src/features/quick-notes/useQuickNotesData.ts`, `src/features/quick-notes/useNoteArchive.ts`, `supabase/legacy/migrations/20261125140000_topic_mention_selftest.sql`
- **Edge Functions:** —
- **Datenbankfunktionen:** `save_quick_note`, `update_quick_note`, `delete_quick_note_with_links`, `purge_quick_note_with_links`, `list_quick_notes`, `list_quick_notes_page`, `list_quick_notes_archive`, `list_quick_notes_trash`, `quick_note_storage_page`, `count_quick_notes`, `quick_note_list_row`, `quick_note_list_row_with_access`, `quick_note_access`, `create_note_work`, `quick_note_member`, `quick_note_owned`, `topic_mention_selftest`, `quick_note_share_notification_selftest`
- **Tabellen:** `quick_notes`, `quick_note_shares`, `quick_note_global_shares`, `quick_note_versions`, `quick_note_write_receipts`, `notification_types`
- **Abhängigkeiten:** —
- **Selbsttests:** `quick-note-lifecycle`
- **Unit-Tests:** `src/features/quick-notes/repository.test.ts`, `src/features/quick-notes/api.test.ts`, `src/features/quick-notes/splitBullets.test.ts`, `src/features/quick-notes/splitNoteIntoBullets.test.tsx`, `src/features/quick-notes/useQuickNoteLinks.test.tsx`, `src/features/quick-notes/gateway.test.ts`, `src/features/quick-notes/gateway.architecture.test.ts`, `src/features/quick-notes/useQuickNoteDeepLink.test.tsx`, `src/features/quick-notes/filterCounts.test.ts`, `src/features/quick-notes/boundedCache.test.ts`, `src/features/quick-notes/search.test.ts`, `src/features/quick-notes/archive.test.ts`, `src/components/shared/__tests__/NotesArchive.emptyAnswer.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/quick-notes`

**Nachweise im Quellcode**

- src/features/quick-notes/useQuickNoteActions.ts
- src/features/quick-notes/useQuickNoteEditor.ts
- src/features/quick-notes/api.ts
- src/components/shared/QuickNotesList.tsx
- supabase/functions/_shared/tenant-seed.ts
- supabase/legacy/migrations/20261128160000_quick_note_notification_types.sql
- src/utils/shareNotifications.ts
- supabase/legacy/migrations/20261128170000_quick_note_share_notification_tenant.sql
- supabase/legacy/migrations/20261128310000_quick_note_single_write_path.sql
- supabase/legacy/migrations/20261128330000_quick_note_trash_and_purge.sql
- supabase/legacy/migrations/20261129090000_quick_note_keyset_pagination.sql
- src/features/quick-notes/pagination.ts
- scripts/verify-quick-notes-db.mjs
- supabase/migrations/20261204009400_quick_note_tenant_boundary.sql
- supabase/migrations/20261205174219_cb7a9d2b-f1d2-463f-9789-54e782bfaf1a.sql
- supabase/migrations/20261205174240_1b0e900a-65fc-456d-959e-8879951fd333.sql
- supabase/migrations/20261205142000_quick_note_query_performance.sql
- supabase/migrations/20261205143000_quick_note_archive_pagination.sql
- src/components/shared/NotesArchive.tsx
- src/features/quick-notes/archive.ts
- src/features/quick-notes/useNoteArchive.ts
- scripts/test-quick-note-tenant-boundary.mjs
- scripts/benchmark-quick-notes-db.mjs

**Bekannte Einschränkungen**

- Die Eigentümerprüfung quick_note_owned ist für authenticated ausführbar und nutzt SECURITY INVOKER: Eigentümer und aktive Mitgliedschaft bleiben erforderlich, anon bleibt gesperrt. 27 isolierte Datenbankprüfungen einschließlich reproduziertem Rechtefehler bestanden am 05.12.2026; die angemeldete Live-Oberfläche wurde mangels Testsitzung nicht geprüft.
- Inhalt und Titel sind für Clients nur über save_quick_note schreibbar (Spaltenrechte); jede Inhaltsänderung erzeugt eine Versionszeile. Metadaten laufen über update_quick_note mit Revisionsvergleich.
- authenticated und anon haben kein direktes INSERT-Recht auf quick_notes; Neuanlagen laufen ausschließlich über save_quick_note (Mandant, Mitgliedschaft, Quittung). Ein direkter INSERT scheitert mit 42501 und wird im Selbsttest sowie in beiden Datenbank-Harnesses geprüft (QN-14).
- Verknüpfungen zu Aufgabe, Beschluss, Vorgang und Sitzung sowie die Jour-fixe-Vormerkung laufen als Metadaten über update_quick_note (Ausgangskorb, Revisionsvergleich, Quittung) und können Inhalt, Eigentümer, Mandant und Revision nicht ändern. Das Erzeugen von Aufgabe oder Vorgang bleibt der atomare RPC create_note_work, der Notizen mit ungesendeten Änderungen ablehnt (QN-08).
- Wiederherstellen aus dem Archiv läuft über den zentralen Schreibpfad (update_quick_note, Ausgangskorb). Wiederherstellen aus dem Papierkorb und das Ändern der Löschfrist bleiben schmale Spaltenupdates, weil update_quick_note nur Notizen außerhalb des Papierkorbs annimmt; beide filtern auf Eigentümer und Mandant und melden nur Erfolg, wenn eine Zeile geändert wurde. Endgültig löscht nur purge_quick_note_with_links (eigene Notiz im Papierkorb, Verknüpfungen bleiben).
- Versionshistorie und Schreibquittungen sind für Clients nur lesbar; schreiben darf sie ausschließlich die SECURITY-DEFINER-Funktion save_quick_note.
- Pagination ist Keyset, kein Offset: Anheften verschiebt Zeilen über Seitengrenzen, der Cursor bleibt stabil, und bis zum Neuladen kann eine Notiz auf zwei Seiten auftauchen. Filter der aktiven Liste gelten nur für die geladenen Seiten; die Volltextsuche läuft seit Auftrag 23 serverseitig über alle berechtigt sichtbaren Notizen (quicknotes.search), die Zähler aus count_quick_notes zählen alle aktiven Notizen. Archiv und Papierkorb durchsuchen und filtern serverseitig, zeigen aber nur eigene Notizen und keine Gesamtzahl; die Teilstringsuche nutzt keinen Trigramm-Index (QN-19).
- Das Szenario prüft den Lebenszyklus, nicht jede Teilen-Variante.
- Die Meldungstypen note_follow_up und quick_note_shared werden je Mandant per Migration nachgezogen und für neue Mandanten per Tenant-Trigger angelegt; der Selbsttest prüft nur den aktuellen Mandanten.
- Freigabe-Meldungen entstehen per Trigger auf quick_note_shares im Mandanten der Notiz. Erwähnungen in Vorgangs-Interaktionen meldet der Trigger auf case_item_interactions ebenfalls dort, wo der Vorgang liegt.
- Die restriktive Policy quick_notes_tenant_boundary (Migration 20261204009400) verlangt für jeden direkten Tabellenzugriff eine aktive Mitgliedschaft im Notiz-Mandanten; anon hat keine Tabellenrechte mehr. Seit Migration 20261205090000 haben authenticated und anon auch kein INSERT-Recht mehr auf quick_notes: Neuanlagen laufen ausschließlich über save_quick_note, ein direkter INSERT scheitert mit 42501 (Audit QN-14). Deep-Links „?highlight=<id>“ lösen die Zielnotiz über list_quick_notes(p_note_id) gezielt auf, auch wenn sie auf keiner geladenen Seite liegt; der Highlight-Timeout beginnt erst mit dem gerenderten Ziel, und ein fehlendes oder im Filter unsichtbares Ziel entfernt den Parameter sofort (Audit QN-10). Filterzähler aus count_quick_notes werden nach bestätigter Übertragung, Metadatenänderungen und Realtime-Ereignissen gezielt neu geholt; offline angelegte Notizen ergänzt der Client einmalig je Vorgangskette, Änderungen an bereits übertragenen Notizen wirken im Zähler erst nach dem nächsten Abgleich (Audit QN-18).
- Der lokale Ausgangskorb nimmt während der Abmelde-Sperre keine Einträge an: noteStorage.putWrite wirft LocalWritesLockedError, statt still zu verwerfen (Audit QN-24). Ein Speicherversuch in dieser Zeit erscheint deshalb als Fehler, und der Editor-Entwurf bleibt nur im offenen Dialog bzw. im localStorage-Entwurf erhalten, nicht im Ausgangskorb.
- Abmeldung und Mandantenwechsel geben die Repository-Instanzen frei: Kanal, Zeitgeber und die beiden begrenzten Caches enden, eine freigegebene Instanz liefert keinen Cache mehr und schreibt keine Offline-Kopie. Ausstehende Offline-Vorgänge bleiben im lokalen Ausgangskorb und werden von der nächsten Instanz überlagert, bis die Abmeldebereinigung sie entfernt. Grenzen: 200 bekannte Notizen, 200 Revisionsketten à 20 Sprünge, 8 Arbeitsbereiche je Query-Client; der Speicherverbrauch im Browser über lange Sitzungen ist nicht gemessen (QN-13/QN-27).

**Offene Prüfpunkte**

- Wachstum: Die aktive Liste lädt 50er-Seiten über list_quick_notes_page, Archiv und Papierkorb je 50er-Seiten über list_quick_notes_archive/list_quick_notes_trash; alle drei nutzen einen Keyset-Cursor. list_quick_notes bleibt ohne Limit für Einzelnotiz-Aufrufe. Filterzähler kommen aus count_quick_notes; die Filter der aktiven Liste wirken weiterhin nur auf die geladenen Seiten, Archiv- und Papierkorb-Suche/-Filter dagegen serverseitig. Die Volltextsuche (Stufe 3) ist umgesetzt, die leichte Liste sowie Stufen 0 und 1.5 stehen in docs/quick-notes/scaling.md noch aus.

### `quicknotes.search` — Volltextsuche über alle Notizen
Durchsucht alle aktiven, berechtigt sichtbaren Notizen eines Mandanten serverseitig über einen deutschen Suchvektor (Titel vor Inhalt) mit GIN-Index. Treffer kommen seitenweise über einen an den Suchbegriff gebundenen Keyset-Cursor und tragen einen markierten Ausschnitt, den die Notizkarte in den Treffern anzeigt (Serverausschnitt bevorzugt, lokal erzeugte oder wartende Treffer aus dem Notiztext). Wartende Offline-Änderungen legt der Client über die Treffer und ergänzt lokal angelegte Notizen auf der ersten Seite; ohne Verbindung durchsucht er den lokalen Bestand samt Ausgangskorb. Papierkorb, Archiv und fremde Mandanten sind ausgeschlossen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/shared/QuickNotesList.tsx`, `src/components/my-work/MyWorkNotesList.tsx`
- **Services:** `src/features/quick-notes/search.ts`, `src/features/quick-notes/api.ts`, `src/features/quick-notes/repository.ts`
- **Hooks:** `src/features/quick-notes/useQuickNoteSearch.ts`, `src/hooks/useQuickNotes.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `search_quick_notes`, `quick_note_plain_text`
- **Tabellen:** `quick_notes`
- **Abhängigkeiten:** `quicknotes.manage`, `quicknotes.offline`
- **Selbsttests:** `quick-note-lifecycle`
- **Unit-Tests:** `src/features/quick-notes/search.test.ts`, `src/features/quick-notes/repository.test.ts`, `src/components/shared/__tests__/NoteCard.searchSnippet.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/quick-notes/scaling.md`, `docs/quick-notes/offline-and-security.md`

**Nachweise im Quellcode**

- supabase/migrations/20261205141000_quick_note_fulltext_search.sql
- src/features/quick-notes/search.ts
- src/features/quick-notes/useQuickNoteSearch.ts
- src/features/quick-notes/api.ts
- src/features/quick-notes/repository.ts
- scripts/verify-quick-notes-db.mjs

**Bekannte Einschränkungen**

- Die Suche nutzt die deutsche Textsuche von PostgreSQL; Komposita und Tippfehler treffen nur über ihre Wortstämme. Eine Ähnlichkeitssuche über pg_trgm ist bewusst nicht eingebaut.
- Offline durchsucht der Client nur den lokal gespeicherten Bestand (geladene Seiten und Ausgangskorb), nicht alle Server-Notizen; die vollständige Suche braucht eine Verbindung.
- Die Trefferzahl der ersten Seite zählt lokale Ergänzungen mit; weitere Seiten liefern die reine Servertrefferzahl.
- Der Ausführungsplan des GIN-Index ist nicht auf Produktionsgröße gemessen; der Harness prüft Existenz und Korrektheit, nicht die Laufzeit.

**Offene Prüfpunkte**

- Keine.

### `quicknotes.retention` — Aufbewahrung und Grenzen für Notizen
Begrenzt den Serverbestand ohne sichtbare Verhaltensänderung: Schreibquittungen verschwinden nach 30 Tagen, fällige Papierkorb-Notizen werden endgültig gelöscht (Versionen und Quittungen per Cascade), Versionen bleiben auf die letzten 20 je Notiz und 90 Tage begrenzt (neueste immer), Titel und Inhalt haben feste Längengrenzen. Die Läufe sind auf 5.000 Zeilen begrenzt und laufen täglich über pg_cron; die Oberfläche prüft dieselben Längen vor dem lokalen Speichern.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/quick-notes/limits.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `cleanup_quick_note_receipts`, `purge_quick_note_trash`, `prune_quick_note_versions`, `run_quick_note_retention`
- **Tabellen:** `quick_notes`, `quick_note_versions`, `quick_note_write_receipts`
- **Abhängigkeiten:** —
- **Selbsttests:** `quick-note-lifecycle`
- **Unit-Tests:** `src/features/quick-notes/limits.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/quick-notes/scaling.md`, `docs/quick-notes/offline-and-security.md`

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128340000_quick_note_retention_and_limits.sql
- src/features/quick-notes/limits.ts
- scripts/verify-quick-notes-db.mjs

**Bekannte Einschränkungen**

- Die Längengrenzen liegen als CHECK mit NOT VALID an: neue und geänderte Zeilen werden geprüft, der Altbestand erst nach Sichtung der Stufe-0-Zahlen über VALIDATE CONSTRAINT. Es wird nichts still gekürzt.
- Der Papierkorb-Lauf löscht nur die Notiz samt Versionen und Quittungen. Verknüpfte Aufgaben und Entscheidungen bleiben bestehen; ihre source_id zeigt danach ins Leere und wird nicht automatisch bereinigt.
- Der pg_cron-Lauf wird nur angelegt, wenn die Erweiterung vorhanden ist. Ob er in der Produktion läuft, prüft kein automatisierter Test; der Harness ruft die Funktionen direkt auf.
- Die Längenprüfung in der Oberfläche und die CHECK-Constraints nennen dieselben Werte, sind aber nicht automatisch gegeneinander geprüft; der Harness prüft die Datenbankgrenzen, der Unit-Test die Clientwerte.
- Die Stapelgrenze von 5.000 Zeilen je Lauf ist nicht gemessen; bei sehr großem Rückstand braucht es mehrere Läufe.

**Offene Prüfpunkte**

- Stufe 1.5 (kleinere Quittungsnutzlast) ist bewusst offen und braucht zuerst eine Client-Änderung.

### `quicknotes.quotas` — Serverseitige Quoten für Notizen
Begrenzt Schreibvorgänge auf 1.800 je 10 Minuten und Konto/Arbeitsbereich, Versionen auf 300 und Schreibquittungen auf 1.000 je Notiz. Eine Wiederholung mit vorhandener Quittung verbraucht kein Kontingent; Konflikte werden vor der Quote geprüft. Eine erschöpfte Quote antwortet mit PT429 samt Wartezeit, der Client lässt den Vorgang wartend und überträgt ihn beim nächsten Abgleich erneut. Ältere Versionen und bestätigte Quittungen weichen innerhalb derselben Transaktion; die Aufbewahrung aus Stufe 1 bleibt unverändert.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/quick-notes/limits.ts`, `src/features/quick-notes/syncStatus.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `private.quick_note_consume_write_quota`, `private.quick_note_receipt_guard`, `private.quick_note_trim_receipts`, `private.quick_note_trim_versions`, `private.quick_note_version_trim`
- **Tabellen:** `quick_notes`, `quick_note_versions`, `quick_note_write_receipts`
- **Abhängigkeiten:** —
- **Selbsttests:** `quick-note-lifecycle`
- **Unit-Tests:** `src/features/quick-notes/limits.test.ts`, `src/features/quick-notes/syncStatus.test.ts`, `src/features/quick-notes/repository.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/quick-notes/scaling.md`, `docs/quick-notes/offline-and-security.md`

**Nachweise im Quellcode**

- supabase/migrations/20261205144000_quick_note_write_quotas.sql
- src/features/quick-notes/limits.ts
- src/features/quick-notes/syncStatus.ts
- scripts/verify-quick-notes-db.mjs

**Bekannte Einschränkungen**

- Eine verdrängte alte Quittung macht eine sehr späte Wiederholung nicht still doppelt: Ein Textvergleich scheitert am fortgeschrittenen Stand, ein Create am eindeutigen Schlüssel. Die Idempotenz gilt praktisch für die neuesten 1.000 Vorgänge je Notiz.
- Die Quoten sind feste Fenster, keine gleitenden Raten; an der Grenze zwischen zwei Fenstern sind kurzzeitig bis zu zwei volle Kontingente möglich.
- Die Laufzeit der Zähl- und Löschabfragen auf Produktionsgröße ist nicht gemessen; der PGlite-Harness prüft Verhalten und Grenzen, nicht die Laufzeit.
- Wartezeit und Wiederholung sind über Unit-Tests belegt, nicht in einem echten Browser mit erschöpfter Quote.

**Offene Prüfpunkte**

- Keine.

### `quicknotes.offline` — Offline-Synchronisation für Schnellnotizen
Hält Notizen lokal vor, synchronisiert Text- und Metadatenänderungen mit Belegquittungen und zeigt den Sync-Status getrennt nach wartend, fehlgeschlagen und Konflikt an. Jeder fehlgeschlagene Vorgang nennt Vorgangsart, Alter und Fehlerklasse; eine blockierte Kette erscheint als eine Karte an ihrer Wurzel mit Vorgänger und blockierten Nachfolgern. Reparaturen wirken nur auf den gewählten Vorgang bzw. seine Kette, nie als globaler Outbox-Reset. Die Sync-Telemetrie schreibt über den bestehenden Debug-Logging-Kanal nur Vorgangsart, Fehlerklasse, Altersstufe und Zähler für Fehler, Konflikte und seit 15 Minuten wartende Vorgänge; Inhalte, Titel, IDs, Mandanten, Konten, Zeitstempel und rohe Fehlermeldungen bleiben ausgeschlossen. Textkonflikte werden inline aufgelöst: Serverstand laden, lokale Fassung als neue Notiz kopieren und – bei bestehender Servernotiz – ein Textvergleich ohne automatische Übernahme. Ein bestätigter Papierkorb- oder endgültiger Löschvorgang sowie ein vom Server ausdrücklich gemeldeter Berechtigungsentzug (42501) der betroffenen Notiz entwerten deren Editor-Entwurf; fehlt eine Notiz nur auf der geladenen Seite oder ist das Gerät offline, bleibt der Entwurf unangetastet. Ein abgelaufenes JWT und die generische Mandanten-Ablehnung der Liste entwerten keinen Entwurf; alle Editor-Entwürfe eines Arbeitsbereichs fallen nur bei einer ausdrücklichen Ablehnung des ganzen Arbeitsbereichs weg.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/quick-notes/QuickNotesSyncStatus.tsx`
- **Services:** `src/features/quick-notes/storage.ts`, `src/features/quick-notes/repository.ts`, `src/features/quick-notes/api.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `quick_notes`, `quick_note_write_receipts`, `quick_note_versions`
- **Abhängigkeiten:** —
- **Selbsttests:** `quick-note-lifecycle`
- **Unit-Tests:** `src/features/quick-notes/repository.test.ts`, `src/features/quick-notes/localRetention.test.ts`, `src/features/quick-notes/syncStatus.test.ts`, `src/features/quick-notes/syncTelemetry.test.ts`, `src/features/quick-notes/QuickNotesSyncStatus.test.tsx`, `src/features/quick-notes/tenant-offline.test.tsx`, `src/components/ui/conflict-resolution-banner.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/quick-notes`

**Nachweise im Quellcode**

- src/features/quick-notes/storage.ts
- src/features/quick-notes/repository.ts
- src/features/quick-notes/overlay.ts
- src/features/quick-notes/syncStatus.ts
- src/features/quick-notes/syncTelemetry.ts
- src/features/quick-notes/QuickNotesSyncStatus.tsx
- src/components/ui/conflict-resolution-banner.tsx
- src/components/ui/conflict-resolution-banner.test.tsx
- scripts/viteQuickNotesOffline.ts
- src/features/quick-notes/localRetention.ts
- src/features/quick-notes/localCleanup.ts
- src/hooks/useAuth.tsx
- src/components/navigation/appNavigation/SidebarFooter.tsx
- src/pages/QuickNotes.tsx
- supabase/legacy/migrations/20261128320000_quick_note_metadata_offline.sql

**Bekannte Einschränkungen**

- Offline-Verhalten ist nur über Unit-Tests belegt; ein echter Browser-Offline-Test existiert nicht.
- Metadaten (Priorität, Farbe, Wiedervorlage, Anheften, Archiv, Papierkorb) werden lokal vorgemerkt und mit Vorgangskennung übertragen; Verknüpfungs-, Jour-fixe- und Besprechungspfade brauchen weiterhin eine Verbindung.
- Ein Metadatenkonflikt wird einmalig auf den neuen Revisionsstand gehoben; ein Textkonflikt bleibt eine Entscheidung des Nutzers. „Meine Fassung als Kopie sichern“ legt sie als neue Notiz an, „Serverstand laden“ verwirft die lokale Konfliktfassung erst nach ausdrücklicher Aktion. Der Vergleich zeigt nur die Texte und übernimmt nichts automatisch.
- Die lokale Kopie ist nicht verschlüsselt. Schutz entsteht aus Datensparsamkeit, Fristen (Snapshot 14 Tage, Entwurf 30 Tage) und Bereinigung bei Abmeldung bzw. über „Lokale Kopie löschen“ (siehe privacy.local-data); ein Schlüssel, der ohne Eingabe im Browserprofil liegt, wäre keine echte Vertraulichkeitsgrenze.
- Ein Berechtigungsentzug erreicht die Offline-Kopie eines bereits gespeicherten Geräts nicht; sie verschwindet dort erst durch Abmeldung, manuelle Löschung oder Fristablauf. Einen Editor-Entwurf entfernt nur eine bestätigte Löschung oder eine ausdrückliche Serverablehnung dieser Notiz (42501); ein abgelaufenes JWT, die generische Mandanten-Ablehnung, eine unvollständige Seite und ein Offline-Stand löschen keinen Entwurf.
- Ein Entzug, der nur über eine geänderte Freigabeliste eintrifft und keinen Schreib- oder Leseversuch auslöst, bleibt bis zur nächsten Serverablehnung oder zum 30-Tage-Ablauf unbemerkt.
- Wartende Schreibvorgänge laufen ohne automatische Frist ab, weil das Löschen ungesendeter Arbeit Datenverlust wäre; sie werden beim Abmelden bestätigt und verworfen.
- Die Fehlerklasse der Outbox-Diagnose ist eine heuristische Einordnung des gespeicherten Fehlertexts, keine erneute Serverdiagnose; ein unbekannter Fehler bleibt als „Unbekannt“ sichtbar.
- Die Sync-Telemetrie nutzt den lokalen, opt-in geschalteten Debug-Kanal und überträgt nichts an einen zentralen Dienst. Sie enthält keine Inhalte, Titel, IDs, Mandanten, Konten, Zeitstempel oder rohen Fehlertexte; Netzwerkfehler ohne gespeicherten Vorgang erzeugt erst der 15-Minuten-Stauhinweis.
- Eine erschöpfte Serverquote (PT429) wird nicht als Fehler gespeichert: Der Vorgang bleibt wartend und wird beim nächsten Abgleich erneut übertragen; die Wiederholung mit vorhandener Quittung verbraucht kein Kontingent.

**Offene Prüfpunkte**

- Offline-Verhalten ist nur über Unit-Tests belegt; ein echter Browser-Offline-Test existiert nicht.
- Die Aufbewahrungsregeln (14/30 Tage, Bereinigung nur für den abgemeldeten Benutzer) und die gezielte Entwurfsentwertung sind als Logikschritte im Szenario quick-note-lifecycle sowie in localRetention.test.ts und repository.test.ts geprüft; das vollständige Löschen in IndexedDB prüft kein automatisierter Test.

### `privacy.local-data` — Lokale Daten bei Abmeldung bereinigen
Entfernt beim Abmelden und über „Lokale Kopie löschen“ neben der Notiz-Kopie auch Matrix-Wiederherstellungsschlüssel und -Gerätekennung, Tageszettel-Kopien samt kontolosen Altbeständen, letzte Suchbegriffe, zuletzt besuchte Seiten, den eigenen Benachrichtigungston, Arbeitsbereichs-Zwischenspeicher und Selbsttest-Berichte. Die Zuordnung liegt in einer Regeldatei, die fremde Benutzer und reine Einstellungen unangetastet lässt. Die Matrix-Geheimnisse tragen die Matrix-ID; die beim Laden und Speichern der Zugangsdaten geschriebene Zuordnung `matrix_owner:<matrixId>:<userId>` bindet sie an das Supabase-Konto, sodass Warnung und Löschung den Schlüssel tatsächlich finden. Gelöscht wird der echte geräteweite Rust-Crypto-Speicher (`matrix-js-sdk::matrix-sdk-crypto` samt `-meta`), sofern das Konto Matrix nutzt. Die Abmeldung läuft über alle Tabs: Ein eigener BroadcastChannel meldet die Abmeldung; jeder andere Tab prüft zuerst die Kontozuordnung (`foreignSignOutDecision`) und lässt ein fremdes Konto oder einen Tab ohne Anmeldung unangetastet (`skipped`). Nur beim eigenen Konto sperrt er mit `prepareForeignSignOut` synchron seine Schreiber und bestätigt `locked`; Matrix trennen, Bestände räumen und die gemeinsame Sitzung beenden bleiben allein beim verantwortlichen Tab. Dieser sendet danach `signout-result` mit `ok` (Sitzung beendet) oder `failed`; `ok` beendet in den gesperrten Tabs nur die lokale Sitzung/den Arbeitsspeicher ohne zweiten Aufräumlauf (`adoptCoordinatedSignOut`), `failed` gibt ihre Sperre wieder frei. Der Leiter wartet höchstens 700 ms auf Sperrbestätigungen, die anderen höchstens 30 s auf das Ergebnis; stumme Tabs halten nicht auf, fehlgeschlagene werden getrennt gemeldet; ein Sperrflag in `sessionStorage` prüfen alle zentralen Schreibpfade, und ein bleibender Merker lässt Tabs, die das Ereignis verpasst haben, beim nächsten Sichtbarwerden nur sperren und das Ergebnis übernehmen; die Bereinigung bleibt beim verantwortlichen Tab. Scheitert die Abmeldung nach der Bestätigung, lebt die Sitzung weiter: Dann gibt der Tab Sperre und Merker wieder frei, damit Entwürfe und Tageszettel nicht still verloren gehen. Bleiben nach der Abmeldung lokale Bestände liegen oder scheitert ein Teilschritt, meldet die Oberfläche das dem Nutzer mit den betroffenen Schlüsseln und bietet „Erneut bereinigen“ an (`signOutCleanupReport`, `SignOutCleanupNotice`); der Bericht speichert Fehler getrennt je Schritt (lokale Daten, Matrix, Push-Zustellung, Arbeitsspeicher, Sitzungszeile), die Wiederholung führt genau die offenen Schritte erneut aus und ersetzt nur deren Ergebnis, und der Bericht gilt erst ohne Reste und ohne offene Schritte als erledigt. Endet die Sitzung ohne reguläre Abmeldung – abgelaufenes Token, widerrufene oder anderswo beendete Sitzung –, löst `planSessionEndCleanup` denselben Ablauf aus (`runSessionEndCleanup`): Merker und Schreibsperre vor jedem `await`, Matrix trennen, Bestände löschen, prüfen und Reste über dieselbe Meldung anzeigen; die reguläre Abmeldung und ein bereits aufgeräumtes Ende starten keinen zweiten Lauf. Ungesendete Änderungen behandelt ein erzwungenes Sitzungsende nach einer ausdrücklichen Richtlinie (`forcedSignOutPolicy`): kein Übertragungsversuch, weil die Sitzung, die ihn autorisieren würde, bereits beendet ist (`uploadAttempts: 0`); sofortiges Löschen statt Warten auf die Fristen (Offline-Kopie 14 Tage, Entwurf 30 Tage gelten nur für angemeldete Sitzungen); Zählung nach der Schreibsperre und vor dem Löschen (wartende Notiz-Schreibvorgänge, Tageszettel-Tage und -Einstellungen, Entwürfe, Matrix-Schlüssel ohne bestätigte Kopie); und eine Meldung, die Grund und Verlust benennt (`cleanupNoticeKind` `session-ended`, ohne Wiederholungsknopf). Der Lauf ist idempotent: Löschplan aus den vorhandenen Schlüsseln, jeder Schritt wiederholbar, ein zweiter Lauf findet nichts mehr und verwirft nichts erneut. Die Abmeldung folgt einer festen Reihenfolge: erst begrenzt synchronisieren (Notizen und Tageszettel, mit Zeitbudget; ein hängender Flush bricht nicht ab), dann den verbleibenden Verlust zählen und warnen, dann Matrix ausdrücklich und awaited trennen, löschen, das Ergebnis prüfen und die Sitzung in jedem Fall beenden. Ein Flush, der `false` zurückgibt – nicht bestätigt, gesperrt, abgebrochen oder falsches Konto bzw. falscher Mandant –, gilt als nicht übertragen: Er steht als Fehlschlag im Abmeldehinweis, sein Tag bleibt als offen im lokalen Cache und löst die Verlustwarnung aus; Erfolg meldet nur ein tatsächlich bestätigter Lauf, und ein unterbrochener Tageszettel-Lauf behält seine wartenden Tage, statt sie als gespeichert zu markieren. Ein unbestätigter Sync (`false`, Fehler, Zeitlimit oder Abbruch) ist selbst ein Warnfall: Auch wenn der lokale Zähler nichts Offenes mehr findet, nennt der Abmeldehinweis die betroffenen Bereiche, den drohenden Verlust und bleibt bei der erneuten Prüfung bestehen – eine Abmeldung ohne Meldung gibt es für einen unbestätigten Flush nicht. Gewarnt wird, solange der Matrix-Wiederherstellungsschlüssel auf dem Gerät liegt und keine zweite Kopie bestätigt ist: ohne zweite Kopie ist der Zugang zu verschlüsselten Nachrichten danach unwiederbringlich verloren. Der Schlüssel entsteht nicht mehr still: Der Dialog lässt ihn zufällig oder aus einer Passphrase erzeugen, zeigt ihn genau einmal mit Kopierfunktion und verlangt die Bestätigung „Ich habe eine Kopie“; erst diese Bestätigung beendet die Warnung, „Später“ lässt sie bestehen. In denselben Hinweis fließen ungesendete Notizänderungen und ungesendete Tageszettel (betroffene Tage und Einstellungen). Desktop- und Mobilnavigation teilen dieselbe Warnregel. Alle lokalen Bestände stehen in einem Register (`LOCAL_DATA_RULES`): jede Regel deklariert Schlüsselformen, Zuordnung und Behandlung (`purge`, `keep` für reine Einstellungen, `other-cleanup` für die Notiz-Kopie), dazu kommen die IndexedDB-Datenbanken (`LOCAL_DATA_STORES`) und die Stellen mit erst zur Laufzeit entstehenden Schlüsseln. Damit sind auch die vorher fehlenden Entwürfe `office-feedback-draft:` und `election-editor-drafts:` erfasst; sie verschwinden beim Abmelden mit. Ein Abdeckungswächter liest den Quelltext und schlägt fehl, sobald ein localStorage-Schlüssel oder eine IndexedDB-Datenbank benutzt wird, die im Register fehlt. Beim Abmelden wird außerdem der Arbeitsspeicher zurückgesetzt (`sessionMemoryReset`, `sessionMemory`): laufende Abfragen werden abgebrochen, alle Realtime-Kanäle beendet, der gesamte Query-Cache des globalen Clients geleert (nicht nur Schlüssel mit erkennbarer Konto- oder Mandantenkennung) und registrierte globale Zustände zurückgesetzt – die Meldungsliste des Benachrichtigungs-Providers samt Zählern, Seite und Filtern. Realtime endet vor dem Leeren, damit kein spätes Ereignis den Cache mit den noch gültigen Anmeldedaten neu füllt. Beide Abmeldewege (bestätigt und erzwungen) nutzen denselben Reset; Fehler werden gesammelt und im Abmeldebericht geführt. Das Synchronisationsbudget vor der Abmeldung beendet nicht nur das Warten: Jeder Flush erhält ein eigenes AbortSignal, das beim Budgetablauf und beim Sitzungsende ausgelöst und bis in die Supabase-Anfrage weitergereicht wird. Vor jedem weiteren Schreibvorgang prüft `syncWriteAllowed` Abbruch, Schreibsperre und die beobachtete Sitzung; ein abgebrochener Lauf leert keinen Ausgangskorb, aktualisiert keinen Cache und schreibt keine lokale Kopie mehr. Abbrüche werden als `timeout` und `aborted` getrennt gemeldet. Zwischen Warnung und Löschung wird nach der Bestätigung zuerst gesperrt und der Bestand erneut gezählt (`assessSignOutRisk`): Sind weitere Notizänderungen, Tageszettel, Einstellungen oder Entwürfe hinzugekommen oder ist der Matrix-Schlüssel neu unbestätigt, erscheint ein aktualisierter Hinweis (`signOutRiskIncreased`, `SIGN_OUT_RECHECK_NOTE`); Gleichstand oder Rückgang melden ohne zweite Rückfrage ab, und ein Abbruch der zweiten Warnung hebt die Sperre wieder auf.Wurde vorher keine Warnung gezeigt, erscheint sie jetzt, falls inzwischen ein Risiko entstanden ist. Scheitert die Zählung der ungesendeten Notizen, gilt der Stand ausdrücklich als unbekannt (`pendingWrites: null`, `pendingWritesUnknown`) und erzeugt einen eigenen Warnhinweis samt Folge für die lokale Notizkopie, statt „null offen“ vorzutäuschen; wird ein zuvor bekannter Stand später unbekannt, zählt das als Zunahme und warnt erneut. Dieser Warnfall ist im Logikschritt `signout-recheck` und in `signOutSequence.test.ts` geprüft. Jede Abmeldemeldung trägt Konto, Sitzungskennung und eine eindeutige Vorgangskennung; der empfangende Kanal prüft die Kontozugehörigkeit ausdrücklich vor jedem Ablauf, verwirft Meldungen ohne diese Bindung, zählt Bestätigungen nur für genau diesen Vorgang und führt jede Vorgangskennung höchstens einmal aus. Eine Abmeldung aus einer anderen bekannten Sitzung desselben Kontos wird nicht übernommen. Bleibt eine Bereinigung aus – etwa weil ein Tab tagelang schläft oder der Browser erst nach der Abmeldung wieder startet –, steht sie als auftragsbezogene Warteschlange (`local_data_cleanup_pending`) unabhängig von jeder Anmeldung im Browserprofil: Konto, Zeitpunkt, Grund, Versuche, keine Inhalte, höchstens zehn Einträge. Der Läufer (`PendingCleanupRunner`) arbeitet sie nach dem Start einmal ab, überspringt das gerade angemeldete Konto, löscht und prüft, entfernt einen Auftrag erst bei sauberem Ergebnis und hält Fehlversuche samt Problemen für den nächsten Start fest; der geräteweite Matrix-Schlüsselspeicher wird nur angetastet, wenn niemand angemeldet ist. Der Merker hat keine 24-Stunden-Grenze mehr; ein späterer Sitzungsstart macht ihn von selbst unwirksam. Jede asynchrone Bereinigung trägt zusätzlich eine Lease auf Konto und Sitzungskennung (`cleanupSessionBinding`): Nach dem Sitzungsende darf sie ohne Anmeldung weiterlaufen; sobald eine andere Sitzung – auch dieselbe Person in einer neuen Sitzung – aktiv wird, brechen lokale Löschung, Matrix-Speicher, Push-Freigabe, Arbeitsspeicher-Reset und Sitzungszeilen-Löschung vor dem nächsten Schritt ab. Die dauerhafte Tageszettel-Ablage (IndexedDB bzw. der Rückfallschlüssel `day-slip-offline-v1:…`) zählt als Tageszettel-Kopie: Sie wird dem Konto zugeordnet und in demselben Bereinigungslauf wie Notiz-Kopie und Matrix-Schlüssel entfernt – auch aus IndexedDB, nicht nur über die localStorage-Schlüssel; Abmeldung, Sitzungsende und „Lokale Kopie löschen“ nutzen ihn gemeinsam. Der alte Auftrag bleibt in der Warteschlange, und eine neue Sitzung wird weder abgemeldet noch ihres Caches beraubt.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/notes`
- **Frontend-Komponenten:** —
- **Services:** `src/features/privacy/localData.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** —
- **Abhängigkeiten:** —
- **Selbsttests:** `quick-note-lifecycle`
- **Unit-Tests:** `src/features/privacy/localData.test.ts`, `src/features/privacy/signOutSequence.test.ts`, `src/features/privacy/signOutCoordination.test.ts`, `src/features/privacy/pendingCleanup.test.ts`, `src/features/privacy/sessionEndCleanup.test.ts`, `src/features/privacy/sessionMemoryReset.test.ts`, `src/features/privacy/syncSessionState.test.ts`, `src/features/privacy/signOutRecheck.test.ts`, `src/features/privacy/forcedSignOutPolicy.test.ts`, `src/features/privacy/sign-out-cleanup-report.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/quick-notes/offline-and-security.md`

**Nachweise im Quellcode**

- src/features/privacy/localData.ts
- src/features/privacy/localCleanup.ts
- src/features/privacy/signOutSequence.ts
- src/features/privacy/signOutChannel.ts
- src/features/privacy/signOutCoordination.ts
- src/features/privacy/pendingCleanup.ts
- src/features/privacy/pendingCleanupRunner.ts
- src/features/privacy/PendingCleanupRunner.tsx
- src/features/privacy/sessionMemory.ts
- src/features/privacy/sessionMemoryReset.ts
- src/features/privacy/syncSessionState.ts
- src/features/privacy/signOutRecheck.ts
- src/features/privacy/useSignOutGuard.tsx
- src/features/quick-notes/repository.ts
- src/features/quick-notes/api.ts
- src/components/dayslip/hooks/useDaySlipPersistence.ts
- src/hooks/useNotifications.tsx
- src/features/privacy/sessionEndCleanup.ts
- src/features/privacy/forcedSignOutPolicy.ts
- src/features/privacy/forcedSignOutPolicy.test.ts
- src/features/privacy/SignOutCoordinator.tsx
- src/features/privacy/SignOutCleanupNotice.tsx
- src/features/privacy/signOutCleanupReport.ts
- src/features/privacy/sign-out-cleanup-report.test.ts
- src/features/privacy/localWriteLock.ts
- src/features/privacy/localSync.ts
- src/features/privacy/useSignOutGuard.tsx
- src/features/quick-notes/localCleanup.ts
- src/hooks/useAuth.tsx
- src/components/navigation/appNavigation/SidebarFooter.tsx
- src/components/navigation/MobileHeader.tsx
- src/components/chat/MatrixLoginForm.tsx
- src/components/chat/MatrixRecoveryKeyDialog.tsx
- src/contexts/matrix/MatrixClientProvider.tsx
- src/pages/QuickNotes.tsx
- scripts/check-local-data-registry.mjs

**Bekannte Einschränkungen**

- Das tatsächliche Löschen in localStorage und IndexedDB prüft kein automatisierter Test; geprüft sind Zuordnung, Auswahl, Fremdschutz, die Warnregel vor der Abmeldung und die Löschung der kleinen Schlüssel im Unit-Test.
- Ob der Warnhinweis in der Oberfläche erscheint, prüft kein automatisierter Test; geprüft ist die reine Regel planSignOutWarning (Logikschritt signout-warning) und die gemeinsame Nutzung in Desktop- und Mobilnavigation.
- Ob der Schlüssel-Dialog erscheint, das Kopieren gelingt und die Passphrase im echten Matrix-Client greift, prüft kein automatisierter Test; geprüft sind die Regeln (Logikschritt recovery-key-backup: Zustand none/unconfirmed/confirmed, Passphrase-Mindestlänge, Warnung nur ohne Bestätigung).
- Der Dialog erscheint nur, wenn der Secret Storage noch nicht eingerichtet ist. Ein bestehender Secret Storage ohne lokalen Schlüssel wird weiterhin über das Matrix-Formular eingetragen; das Speichern dort gilt als bestätigte Kopie.
- Die Bestätigung ist eine Angabe des Nutzers, keine Prüfung, ob die Kopie tatsächlich lesbar aufbewahrt wurde.
- Der Abdeckungswächter prüft den Quelltext unter src/ ohne Tests und löst Schlüssel über String-Konstanten und Template-Literale auf; Schlüssel, die eine Bibliothek selbst verwaltet (Theme, Supabase-Sitzung), sind deklariert, erscheinen aber nicht als Fundstelle. Ob ein Browser tatsächlich einen Schlüssel setzt, prüft er nicht.
- Für feste Schlüsselformen prüft der Selbsttest, dass die Form zur eigenen Regel gehört; bei Formen mit variablem Teil gilt die Zuordnung über `match` und die Fundstellen-Liste, nicht eine automatische Probe.
- Das awaited Trennen von Matrix stützt sich auf `crypto.stop()` und `stopClient()` der SDK, die synchron sind; gewartet wird auf das bestätigte Löschen des Schlüsselspeichers (`onsuccess`/`onblocked`, mit Zeitlimit). Blockiert eine offene Verbindung, meldet die Prüfung das als Problem.
- Ob der Ablauf in der Oberfläche sichtbar richtig läuft (Dialog nach dem Sync, Reihenfolge im Browser, Sitzungsende bei Fehlern), prüft kein automatisierter Test; geprüft sind Reihenfolge, Budget, Verifikation und „Sitzung endet immer“ mit injizierten Abhängigkeiten (Selbsttest-Schritt signout-sequence, Unit-Test signOutSequence.test.ts).
- Probleme beim Trennen, Löschen oder Prüfen landen im Debug-Log; die Oberfläche meldet weiterhin nur Erfolg oder Fehler der Abmeldung.
- Der echte Kanal-Handshake zwischen zwei Tabs ist nicht automatisiert geprüft; geprüft sind Meldungsformat, Peer-Alterung, Handshake, Zeitlimit, Nachholregel und Sperrflag. Ohne BroadcastChannel gibt es keine Bestätigungen, dann trägt allein der Merker die Nachbereinigung.
- Die Schreibsperre deckt die zentralen Pfade (Storage-Wrapper, Notiz-Offline-Kopie und Ausgangskorb, Tageszettel-Cache, Notiz-/Feedback-/Wahlkreis-Entwürfe, eigener Ton, Matrix-Zuordnung). Zähler-Marker für Benachrichtigungen und Navigation prüfen sie nicht; sie werden von der Nachbereinigung entfernt.
- Ein abgestürzter Tab kann nicht bestätigen; die Abmeldung wartet nur das Zeitlimit. Eine Sperre bleibt in einem nie wieder aktiven Tab bis zum Schließen bestehen.
- Der fremde Tab beendet die gemeinsame Sitzung nicht selbst und räumt nicht; er sperrt nur und übernimmt das Ergebnis des verantwortlichen Tabs. Der echte Kanal und das `storage`-Ereignis zwischen zwei Tabs sind nicht automatisiert geprüft; geprüft sind Meldungsformat, Sperrregel, Ergebnisübernahme als Regeln.
- Ohne BroadcastChannel gibt es keine Bestätigung und kein Warten: Merker und `storage`-Ereignis erreichen nur Tabs desselben Browserprofils, die nicht eingefroren sind; ein eingefrorener Tab holt die Abmeldung erst beim nächsten Sichtbarwerden nach.
- Das Aufräumen nach einem Sitzungsende hängt am `SIGNED_OUT`-Ereignis von Supabase; ein tatsächlich abgelaufenes Token oder eine serverseitig widerrufene Sitzung prüft kein automatisierter Test. Die Sitzung ist zu diesem Zeitpunkt schon weg, ein serverseitiger Sitzungsentzug lässt sich von hier aus nicht mehr auslösen.
- Die Richtlinie für ungesendete Änderungen ist als Regel geprüft (forcedSignOutPolicy.test.ts, Selbsttest-Schritt session-end-cleanup): kein Upload ohne Sitzung, Zählung vor dem Löschen, Grund und Verlust im Text, idempotente Wiederholung. Nicht geprüft ist, ob die Zählung im Browser beim echten Sitzungsende vollständig ist (etwa wenn IndexedDB beim Auslesen blockiert) – dann fehlt die Verlustmeldung, die Bereinigung läuft weiter.
- Die Meldung über zurückgebliebene Daten, verworfene ungesendete Änderungen und die Wiederholung sind als Regeln geprüft (cleanupNoticeKind, Selbsttest-Schritt signout-cleanup-notice, Unit-Tests); ob der Dialog im Browser nach der Abmeldung bzw. nach einem abgelaufenen Token erscheint und ein blockierter IndexedDB-Speicher beim zweiten Versuch frei wird, prüft kein automatisierter Test.
- Ein dauerhaft blockierter Speicher lässt sich von der App nicht lösen; die Meldung verweist dann auf das Löschen der Browserdaten für die Seite. Der Bericht lebt nur im Speicher und verschwindet beim Neuladen.
- Scheitert die Abmeldung nach der Bestätigung (etwa beim Beenden der Sitzung), gibt der abmeldende Tab Sperre und Merker wieder frei. Geprüft ist das als Regel (`shouldReleaseLocalWritesAfterSignOut`, Logikschritt multi-tab-signout) und am Sperrflag, nicht im Browser mit einem echten Fehler der Sitzung.
- Ein Abmelde-Ereignis wird nicht zurückgenommen: Haben andere Tabs bereits gesperrt, gibt ein `signout-result` mit `failed` ihre Sperre wieder frei; bleibt das Ergebnis aus, prüfen sie nach 30 s, ob die Sitzung noch lebt, und geben dann die Sperre frei.
- Die Zuordnung `matrix_owner:<matrixId>:<userId>` entsteht erst beim nächsten Laden oder Speichern der Matrix-Zugangsdaten. Matrix-Geheimnisse aus der Zeit davor bleiben liegen, bis diese Zuordnung existiert; sie werden bewusst nicht geraten, weil sie zu einer anderen Person im selben Browserprofil gehören könnten.
- Der geräteweite Rust-Crypto-Speicher wird nur gelöscht, wenn das Konto Matrix nutzt (Zuordnung vorhanden). Ein Speicher, der von einer offenen Verbindung blockiert wird, verschwindet erst, wenn der Browser die Verbindung schließt; die Bereinigung wartet nicht darauf und meldet dann eine geringere Anzahl.
- Nicht zuordenbare Altbestände (ältere Tageszettel) werden bei jeder Bereinigung mit entfernt; ein späterer Import ist nicht mehr möglich.
- Den Reset des Arbeitsspeichers prüft nur die reine Ablaufregel (sessionMemoryReset.test.ts, Selbsttest-Schritt session-memory-reset); ob nach einem echten Kontowechsel im Browser tatsächlich keine Daten des vorherigen Kontos mehr sichtbar sind, prüft kein automatisierter Test. Cache und Realtime-Kanäle werden über injizierte Schritte geprüft, nicht gegen einen laufenden Supabase-Client.
- Das Abbrechen der Synchronisation prüfen nur die Regeln (syncSessionState.test.ts, signOutSequence.test.ts, Selbsttest-Schritt abortable-sync): Signal erreicht den Flush, Gate blockiert nach Abbruch/Sperre/Kontowechsel, Status getrennt. Ob eine echte Supabase-Anfrage im Browser mit dem AbortSignal tatsächlich abgebrochen wird, prüft kein automatisierter Test.
- Die erneute Prüfung nach der Bestätigung ist als Regel geprüft (signOutRecheck.test.ts, assessSignOutRisk im Unit-Test, Selbsttest-Schritt signout-recheck); den Dialogablauf im Browser mit zwei echten Tabs prüft kein automatisierter Test. Die Lücke zwischen zweiter Prüfung und der Sperre anderer Tabs ist wenige Millisekunden groß, aber nicht null, weil der Kanal kein reines Sperr-Signal sendet.
- Die Kontoprüfung, die Sitzungs- und Vorgangsbindung sind als Regeln und am Kanal geprüft (signOutCoordination.test.ts, Selbsttest-Schritt multi-tab-signout); den echten Kanal zwischen zwei Tabs mit unterschiedlichen Konten prüft kein automatisierter Test. Der Kanal ist same-origin und signiert keine Meldungen; ein kompromittierter Tab desselben Browserprofils könnte sie fälschen.
- Das Abarbeiten der Warteschlange beim Start ist als Regel geprüft (pendingCleanup.test.ts, Selbsttest-Schritt pending-cleanup); ob der Läufer im echten Browser vor der Anmeldung läuft und ein blockierter IndexedDB-Speicher beim nächsten Start frei ist, prüft kein automatisierter Test. Ohne Sitzung lässt sich ein Push-Abo nicht mehr serverseitig freigeben; der Auftrag führt diesen Schritt nicht nach.
- Der Service-Worker-Cache (öffentliche Anwendungshülle), Sitzungscookies und der Browser-Verlauf außerhalb der App sind nicht Teil der Bereinigung.

**Offene Prüfpunkte**

- Der Browser-Cache der Anwendung bleibt bewusst erhalten; er enthält nur die öffentliche Hülle, keine Notizinhalte oder Matrix-Schlüssel.
- Die Abmeldung läuft nur ohne Rückfrage, wenn weder ein unbestätigter Matrix-Wiederherstellungsschlüssel noch wartende Notiz- oder Tageszetteländerungen auf dem Gerät liegen. Neue Abmeldewege müssen useSignOutGuard verwenden, sonst verschwindet der Schlüssel wieder stillschweigend.
- Ein neuer lokaler Bestand gehört zuerst ins Register: `npm run check:local-data-registry` muss grün sein, sonst scheitert die Prüfung an jedem nicht deklarierten localStorage-Schlüssel und an jeder nicht deklarierten IndexedDB-Datenbank.
- Abmeldewege dürfen die Reihenfolge nicht umgehen: erst begrenzt synchronisieren, dann zählen und warnen, dann `performSignOut` (Matrix trennen, löschen, prüfen, Sitzung immer beenden). Wer direkt `supabase.auth.signOut` aufruft, verliert lokale Bestände ohne Prüfung.
- Ein neuer lokaler Schreibpfad prüft `localWritesAllowed()` aus `localWriteLock`; sonst kann ein Tab nach der Bereinigung Daten wiederherstellen. Die Sperre wird bei einer echten neuen Anmeldung (SIGNED_IN) oder nach einer gescheiterten Abmeldung aufgehoben (`shouldReleaseLocalWritesAfterSignOut`), nicht durch Zeitablauf.
- Ein neuer Weg, der eine Sitzung beendet, gehört auf den zentralen Ablauf: bestätigte Abmeldung über `performSignOut`, jedes andere Ende über `runSessionEndCleanup` mit `reason` und `countPending`. Wer selbst nur `supabase.auth.signOut` aufruft, lässt lokale Bestände liegen und verliert ungesendete Änderungen, ohne sie zu benennen.
- Ein neuer globaler Zustand außerhalb des Query-Caches (Provider-State mit Kontobezug) muss sich mit `registerSessionStateReset` für die Abmeldung anmelden; sonst überlebt er den Kontowechsel im selben Tab.
- Ein neuer Flush meldet sich mit `registerLocalFlush` an und muss das übergebene AbortSignal beachten: vor jedem Schreibvorgang `syncWriteAllowedNow(konto, signal)` prüfen und das Signal an die Anfrage weitergeben; sonst arbeitet er nach dem Zeitlimit weiter.
- Eine neue Warnung vor der Löschung muss nach der Bestätigung sperren und den Bestand erneut zählen (`lockAndRecheck`), statt die angezeigten Zahlen zu übernehmen; neue Schreibpfade, die vor der Sperre nicht prüfen, machen die zweite Warnung wertlos.
- Neue Abmeldemeldungen tragen immer `userId`, `sessionId` und eine je Vorgang eindeutige `operationId` und prüfen am Empfangsrand `foreignSignOutDecision`, bevor irgendein Schritt läuft; `signOutMessage` darf keine Meldung ohne diese Felder annehmen, sonst ist die Kontobindung wieder optional.
- Eine Nachbereinigung darf nicht am Merker oder an einer aktiven Anmeldung hängen: Jeder Abmelde- und Sitzungsende-Weg trägt sein Konto in `local_data_cleanup_pending` ein und entfernt den Auftrag erst nach sauberer Prüfung; der Startläufer muss das aktive Konto überspringen und den Matrix-Speicher nur ohne Anmeldung löschen.

### `quicknotes.checklists` — Checklisten in Schnellnotizen
Wandelt Notizinhalte in Checklisten um und hält Erledigt-Zustände beim Speichern stabil.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/quick-notes/checklists.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `quick_notes`
- **Abhängigkeiten:** `quicknotes.manage`
- **Selbsttests:** —
- **Unit-Tests:** `src/features/quick-notes/checklists.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/quick-notes/checklists.ts
- src/features/quick-notes/checklists.test.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `quicknotes.drag-sort` — Notizen per Drag-and-drop sortieren
Ordnet angeheftete Notizen per Ziehen neu und persistiert die Reihenfolge.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/quick-notes/noteDrag.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `quick_notes`
- **Abhängigkeiten:** `quicknotes.manage`
- **Selbsttests:** —
- **Unit-Tests:** `src/features/quick-notes/noteDrag.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/quick-notes/noteDrag.ts
- src/features/quick-notes/noteDrag.test.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `quicknotes.page` — Eigene Notizseite mit Deep Links
Öffnet Schnellnotizen unter /notes mit Erfassung, Filtern, Archiv und Hervorhebung der verlinkten Notiz. Benachrichtigungen, Tageszettel und Suche verlinken dorthin; der Quick-Notes-Reiter in Meine Arbeit bleibt als eigener Einstieg mit unveränderter Oberfläche bestehen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/notes`
- **Frontend-Komponenten:** `src/pages/QuickNotes.tsx`, `src/features/quick-notes/components/QuickNotesWorkspace.tsx`
- **Services:** —
- **Hooks:** `src/utils/notificationDeepLinks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** —
- **Abhängigkeiten:** `quicknotes.manage`
- **Selbsttests:** `quick-note-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/pages/QuickNotes.tsx
- src/features/quick-notes/components/QuickNotesWorkspace.tsx
- src/utils/notificationDeepLinks.ts
- src/lib/appTargets.ts

**Bekannte Einschränkungen**

- Die Seite teilt Erfassung und Liste mit dem Reiter in Meine Arbeit; ein eigener Layout-Selbsttest existiert nicht.

**Offene Prüfpunkte**

- Keine.

### `platform.auth` — Anmeldung und Sitzung
Meldet Benutzer an, stellt die Sitzung wieder her und öffnet nach vollständiger Anmeldung einschließlich Zwei-Faktor-Abfrage die ursprünglich aufgerufene interne Seite mit Parametern und Sprungmarke. Ohne gültiges Rücksprungziel öffnet sich die Startseite. Jede Anmeldung ist eine eigene Zeile in `user_sessions`, geschlüsselt über die Supabase-Sitzungskennung `(user_id, session_id)` aus dem Zugriffstoken statt über den User-Agent; ein zusätzlicher Geräte-Identifier (`device_id`, zufällig je Browserprofil) dient nur der Wiedererkennung dieses Browsers. Zwei Rechner mit gleichem User-Agent bleiben damit getrennt, `is_current` gilt nur für die laufende Sitzung (eine neue Anmeldung setzt andere Geräte nicht zurück), und das Abmelden löscht genau die eigene Zeile – ersatzweise über `device_id`, nie über den User-Agent – aber erst nach bestätigtem lokalen Sitzungsende mit dem noch gültigen Access-Token (`removeSessionRowAfterSignOut`); scheitert die Abmeldung, bleibt die Zeile sichtbar. Altbestände ohne Sitzungskennung werden nicht umgedeutet, sondern als „Ältere Sitzung“ angezeigt und von der 30-Tage-Bereinigung entfernt.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `oeffentlich`, `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/auth`, `/reset-password`
- **Frontend-Komponenten:** `src/pages/Auth.tsx`, `src/pages/ResetPassword.tsx`, `src/components/layout`
- **Services:** —
- **Hooks:** `src/hooks/useAuth.tsx`, `src/hooks/useTenant.tsx`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `profiles`, `user_sessions`, `user_tenant_memberships`
- **Abhängigkeiten:** —
- **Selbsttests:** `quick-note-lifecycle`
- **Unit-Tests:** `src/router/__tests__/AuthRedirect.test.tsx`, `src/router/__tests__/ProtectedRoute.test.tsx`, `src/features/privacy/sessionIdentity.test.ts`, `src/features/privacy/sessionRowRemoval.test.ts`, `src/features/privacy/cleanupSessionBinding.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/ci-quality-gates.md`

**Nachweise im Quellcode**

- src/pages/Auth.tsx
- src/hooks/useAuth.tsx
- src/router/ProtectedRoute.tsx
- src/router/loginDestination.ts
- src/router/__tests__/AuthRedirect.test.tsx
- src/features/privacy/sessionIdentity.ts
- src/features/privacy/sessionIdentity.test.ts
- src/features/privacy/sessionRowRemoval.ts
- src/features/privacy/sessionRowRemoval.test.ts
- src/features/privacy/cleanupSessionBinding.ts
- src/features/privacy/cleanupSessionBinding.test.ts
- src/components/account/ActiveSessionsCard.tsx
- supabase/legacy/migrations/20261129160000_user_sessions_session_identity.sql

**Bekannte Einschränkungen**

- Der Unique-Index `(user_id, session_id)`, der Löschzeitpunkt und der DELETE mit dem alten Token sind als Regeln geprüft (sessionRowRemoval.test.ts, Logikschritt session-row-after-signout); die Datenbankmigration und ein echter Lauf mit zwei Geräten sind nicht automatisiert getestet. Scheitert der DELETE nach dem Sitzungsende, bleibt die Zeile bis zur 30-Tage-Bereinigung stehen.
- Altbestände ohne `session_id` lassen sich keiner laufenden Sitzung mehr zuordnen; sie verschwinden erst mit der 30-Tage-Bereinigung der Sitzungsliste, nicht beim Abmelden.
- Trägt ein Zugriffstoken keine Sitzungskennung (sehr altes Token), wird keine Zeile angelegt; die Sitzungsliste zeigt diese Anmeldung dann nicht.

**Offene Prüfpunkte**

- Der Login ist in den Browser-Smokes öffentlich geprüft, aber ohne echtes Testkonto nicht erfolgreich durchlaufen.

### `platform.self-registration` — Öffentliche Selbstregistrierung
Die öffentliche Kontoerstellung und ihr Administrationsschalter wurden entfernt. Supabase deaktiviert öffentliche Registrierungen, der mobile Magic Link meldet nur bestehende Benutzer an. Berechtigte Administratoren können weiterhin Konten anlegen.

- **Kategorie:** sicherheit
- **Implementierung:** entfernt
- **Einbindung:** nicht anwendbar
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** Keine besondere Rolle deklariert
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** —
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/router/__tests__/AuthRedirect.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/pages/Auth.tsx
- src/components/administration/LoginCustomization.tsx
- apps/mobile/app/login.tsx
- supabase/config.toml

**Bekannte Einschränkungen**

- Der automatisierte Test prüft den Web-Login. Die gehostete Supabase-Einstellung wird getrennt über /auth/v1/settings geprüft.

**Offene Prüfpunkte**

- Keine.

### `profile.edit` — Eigenes Profil bearbeiten
Ändert Profildaten, Benachrichtigungspräferenzen und persönliche Anzeigeeinstellungen, einschließlich des Abfahrtspuffers für den Termin-Fokus (0–60 Minuten, Standard 5).

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/profile/edit`, `/profile-edit`
- **Frontend-Komponenten:** `src/pages/EditProfile.tsx`, `src/components/settings/AppointmentFocusPreferencesCard.tsx`
- **Services:** —
- **Hooks:** `src/hooks/useUserPreference.ts`, `src/hooks/useCurrentProfileId.ts`, `src/features/appointments/departureBuffer.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `create_user_status`
- **Tabellen:** `profiles`, `user_preferences`, `user_notification_settings`
- **Abhängigkeiten:** `platform.auth`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/pages/EditProfile.tsx
- src/hooks/useUserPreference.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `mobile.app` — Mobile App (Expo)
Eigenständige Expo-App im Workspace mit eigener Navigation und Build-Profilen; nutzt dieselbe Supabase-Instanz.

- **Kategorie:** fachlich
- **Implementierung:** teilweise
- **Einbindung:** ohne Einbindung
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** —
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/mobile`

**Nachweise im Quellcode**

- apps/mobile/package.json
- apps/mobile/app
- apps/mobile/src

**Bekannte Einschränkungen**

- Der Funktionsumfang der Mobile-App wurde nicht zeilenweise inventarisiert; die Web-Plattform ist die Referenz.

**Offene Prüfpunkte**

- Mobile-Bildschirme und -Aktionen sind als eigener Bereich noch nicht im Detail katalogisiert.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
