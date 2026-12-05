# Administration, Sicherheit & Qualität

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/verwaltung.json`). Nicht von Hand bearbeiten._

**Zweck:** Rollen, Rechte, Feature Flags, Audit, DSGVO, Sicherheits-Cockpit, Selbsttests und Funktionskatalog als administrative und qualitätssichernde Querschnittsfunktionen.

## Kennzahlen

- Funktionen: **31** in **12** Unterbereichen
- implementiert: **30**, teilweise: **0**, deaktiviert: **0**, potenziell verwaist: **0**
- ohne zugeordneten Test: **10**
- ohne Dokumentationsverweis: **12**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `admin.workspace` Administrationsbereich und Zugriff | Administration | administrativ | implementiert | rollenabhängig | Unit-Test |
| `admin.audit-log` Audit-Trail einsehen und exportieren | Audit | sicherheit | implementiert | rollenabhängig | Unit-Test |
| `admin.bulk-audit` Massenaktions-Audit | Audit | sicherheit | implementiert | rollenabhängig | kein Test |
| `admin.performance` Performance- und Größen-Dashboard | Betrieb | administrativ | implementiert | rollenabhängig | kein Test |
| `admin.maintenance` Wartungs- und Aufräumläufe | Betrieb | automatisiert | implementiert | systemseitig | kein Test |
| `platform.theme-selection` Hell-/Dunkelmodus auswählen | Darstellung | technisch | implementiert | UI | Unit-Test |
| `admin.data-lint` Datenqualitätsprüfung | Datenqualität | administrativ | implementiert | rollenabhängig | kein Test |
| `admin.gdpr` DSGVO-Löschanträge | Datenschutz | sicherheit | implementiert | rollenabhängig | Integrationstest |
| `admin.templates-senders` Administrative Vorlagen und Absenderdaten | Konfiguration | administrativ | implementiert | rollenabhängig | kein Test |
| `admin.configuration` Konfigurierbare Stammdaten pflegen | Konfiguration | administrativ | implementiert | rollenabhängig | kein Test |
| `admin.onboarding-login` Onboarding-Folien und Login-Anpassung | Konfiguration | administrativ | implementiert | rollenabhängig | kein Test |
| `settings.personal-tabs` Persönliche Einstellungen | Konfiguration | fachlich | implementiert | UI | Unit-Test |
| `admin.users-sessions` Benutzer, MFA und Sitzungen | Mandanten | administrativ | implementiert | rollenabhängig | Unit-Test |
| `admin.fraktion-roles` Mandantengebundene Fraktionsrollen | Mandanten | administrativ | implementiert | rollenabhängig | Selbsttest |
| `admin.tenant-topology` Mandantentypen und Fraktionszuordnungen | Mandanten | administrativ | implementiert | rollenabhängig | Selbsttest |
| `admin.tenants` Mandantenverwaltung | Mandanten | administrativ | implementiert | rollenabhängig | Unit-Test |
| `admin.feature-catalog` Funktionskatalog und Inventarisierung | Qualität | administrativ | implementiert | rollenabhängig | Unit-Test |
| `admin.selftest-center` Selbsttest-Center | Qualität | administrativ | implementiert | rollenabhängig | Unit-Test |
| `admin.system-pulse` System-Puls | Qualität | administrativ | implementiert | rollenabhängig | Unit-Test |
| `admin.test-data-collaboration` Testdaten für das Zusammenspiel Abgeordneter und Mitarbeiter | Qualität | administrativ | implementiert | rollenabhängig | Unit-Test |
| `admin.test-data` Testdaten-Verwaltung | Qualität | administrativ | implementiert | rollenabhängig | Unit-Test |
| `admin.action-permissions` Aktionsberechtigungen | Rollen & Rechte | sicherheit | implementiert | rollenabhängig | Selbsttest |
| `admin.roles` Benutzerrollen verwalten | Rollen & Rechte | administrativ | implementiert | rollenabhängig | Selbsttest |
| `admin.feature-flags` Feature Flags | Rollen & Rechte | administrativ | implementiert | Feature Flag | kein Test |
| `admin.field-permissions` Feldschutz | Rollen & Rechte | sicherheit | implementiert | rollenabhängig | Selbsttest |
| `admin.permissions-explorer` Rechte-Explorer und Rechteerklärung | Rollen & Rechte | administrativ | implementiert | UI | Unit-Test |
| `admin.edge-function-security` Edge-Function-Sicherheitsklassifikation | Sicherheit | sicherheit | implementiert | nicht anwendbar | kein Test |
| `admin.security-cockpit` Security-Cockpit | Sicherheit | sicherheit | implementiert | rollenabhängig | Unit-Test |
| `admin.access-boundaries` Zugriffsschutzprüfung | Sicherheit | sicherheit | implementiert | nicht anwendbar | Selbsttest |
| `platform.notification-dispatch` Benachrichtigungs- und Audit-Trigger | Technische Basisfunktionen | technisch | implementiert | systemseitig | teilweise |
| `platform.notification-delivery-legacy-policy` Frühere fachübergreifende Zustellrichtlinie (ersetzt) | Technische Basisfunktionen | technisch | entfernt | systemseitig | kein Test |

## Unterbereiche

- Darstellung
- Administration
- Rollen & Rechte
- Audit
- Datenschutz
- Sicherheit
- Qualität
- Datenqualität
- Betrieb
- Mandanten
- Konfiguration
- Technische Basisfunktionen

## Rollen

`admin`, `bueroleitung`, `superadmin`, `abgeordneter`, `mitarbeiter`, `system`, `fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`, `praktikant`

## Datenbanktabellen

`action_permissions`, `appointment_categories`, `appointment_preparations`, `appointment_requests`, `appointments`, `audit_log_entries`, `bulk_action_audit`, `case_files`, `case_item_timeline`, `case_items`, `celebration_settings`, `contact_activities`, `contacts`, `data_lint_findings`, `document_categories`, `documents`, `edge_function_cache`, `email_templates`, `event_planning_checklist_items`, `event_planning_contacts`, `event_planning_dates`, `event_planning_speakers`, `event_plannings`, `expense_categories`, `expenses`, `field_permissions`, `fraktion_buero_links`, `gdpr_requests`, `information_blocks`, `letter_collaborators`, `letters`, `login_customization`, `meeting_agenda_items`, `meeting_participants`, `meetings`, `news_articles`, `notification_deliveries`, `notification_delivery_health`, `notifications`, `planning_templates`, `press_releases`, `profiles`, `push_subscriptions`, `quick_notes`, `security_audit_snapshots`, `selftest_runs`, `sender_information`, `social_content_channels`, `social_content_item_channels`, `social_content_items`, `social_content_variants`, `superadmin_users`, `system_health`, `task_categories`, `task_decision_participants`, `task_decision_responses`, `task_decisions`, `task_statuses`, `tasks`, `team_announcements`, `tenant_collaborations`, `tenant_feature_flags`, `tenant_onboarding_checklist_items`, `tenant_onboarding_slides`, `tenants`, `time_entries`, `todo_categories`, `topic_backlog`, `user_notification_privacy`, `user_onboarding_state`, `user_preferences`, `user_roles`, `user_sessions`, `user_status`, `user_tenant_memberships`, `v_rls_coverage`, `workflow_runs`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `access-boundaries` | Zugriffsschutz (Bürogrenzen und Entscheiderrolle) | 2 | 14 | — |
| `admin-controls` | Adminregeln: Feldschutz, Aktionen, Export, Rücknahme und Feeds | 0 | 4 | — |
| `case-item-lifecycle` | Vorgangs-Lifecycle (Am Zug → Schritt → Wiedervorlage → Entscheidung → Tageszettel → Abschluss) | 10 | 9 | — |
| `notification-inbox` | Benachrichtigungs-Inbox (Erzeugen, Gelesen-Markieren, Zurücksetzen und Zugriffsgrenze) | 6 | 26 | — |
| `security-hardening` | Sicherheitsregeln: Porträtdateien und E-Mail-Inhalte | 0 | 4 | — |
| `test-data-lifecycle` | Testdaten: bereichsweise anlegen und vollständig löschen | 0 | 13 | — |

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
| `admin-controls` | `feed-rules` | Feedtest sperrt lokale Ziele, Zugangsdaten und Sonderports | logic | — |
| `admin-controls` | `full-export` | Gesamtexport paginiert und schützt vor Formelauswertung | logic | — |
| `admin-controls` | `module-routes` | Direktlinks der Module sind dem jeweiligen Schalter zugeordnet | logic | — |
| `admin-controls` | `module-tabs` | Redaktions-Reiter hängt am Modulschalter | logic | — |
| `admin-controls` | `redaktion-meldungen` | Redaktionsmeldungen sind je Mandant angelegt | workflow | — |
| `admin-controls` | `field-modes` | Leseregeln liefern erlauben, Feld ausblenden oder Datensatz sperren | workflow | — |
| `admin-controls` | `foreign-action` | Aktionsprüfung kann nicht für eine fremde Identität aufgerufen werden | workflow | — |
| `admin-controls` | `invalid-bulk` | Leere Sammelaktion und unbekannte Rücknahme verändern keine Kontakte | workflow | — |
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
| `test-data-lifecycle` | `catalog-shape` | Bereiche, Routen und Tabellen sind vollständig und eindeutig | logic | — |
| `test-data-lifecycle` | `cleanup-order` | Kinder werden vor ihren Eltern entfernt | logic | — |
| `test-data-lifecycle` | `storage-scope` | Storage-Pfad beginnt mit der Benutzer-ID | logic | — |
| `test-data-lifecycle` | `notification-scope` | Benachrichtigungen werden nur über gültige IDs des eigenen Laufs aufgeräumt | logic | — |
| `test-data-lifecycle` | `delivery-suppression` | Demo-IDs liegen im reservierten Bereich und lassen echte Meldungen unberührt | logic | — |
| `test-data-lifecycle` | `server-discovery` | Demo-Zeilen werden in der Datenbank über ihren reservierten ID-Bereich erkannt | logic | — |
| `test-data-lifecycle` | `notification-purge-batches` | Trockenlauf, Löschen und Nachkontrolle laufen in begrenzten Stapeln | logic | — |
| `test-data-lifecycle` | `collaboration-prerequisites` | Zusammenspiel kennt Normalfall und gekennzeichneten Solomodus | logic | — |
| `test-data-lifecycle` | `collaboration-briefing-review` | Briefing zur Freigabe enthält prüfbaren Inhalt | logic | — |
| `test-data-lifecycle` | `area-tagged-demo-ids` | Demo-IDs bleiben beim richtigen Bereich | logic | — |
| `test-data-lifecycle` | `scoped-summary` | Zusammenfassung trennt Bereiche und zählt nur eigene Datensätze | logic | — |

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

### `admin-controls`

1. Export über 1000 Einträge ohne CSV-Formeln
2. Private Feedziele abgewiesen
3. Beide Feldlesemodi im aktuellen Büro
4. Fremde Aktion und ungültige Rücknahme abgewiesen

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

### `test-data-lifecycle`

1. Jeder Fachbereich hat eine eindeutige ID, Route und mindestens eine Tabelle
2. Elternzeilen werden vor Kindern angelegt und beim Löschen in umgekehrter Reihenfolge entfernt
3. Aufgezeichnete Datensätze und Dateien werden nur ihrem eigenen Bereich zugeordnet
4. Dokumentdateien liegen im Storage unter der eigenen Benutzer-ID und der Lauf-ID
5. Benachrichtigungs-IDs werden je Lauf dedupliziert und beschädigte IDs nicht an die Server-RPC gegeben
6. Demo-Zeilen tragen IDs aus dem reservierten Demo-Bereich; nur daran unterdrücken die Zustell-Trigger echte Push- und E-Mail-Zustellungen
7. Die Seite erkennt vorhandene Demo-Zeilen über den reservierten UUID-Bereich in der Datenbank, unabhängig von der lokalen Laufakte
8. Benachrichtigungen werden je Stapel von höchstens 500 IDs erst gezählt (Trockenlauf), dann büroweit gelöscht und anschließend nachgezählt
9. Nicht befüllte Bereiche werden für die Sammelaktion korrekt erkannt
10. Unbekannte Bereichs-IDs werden abgewiesen
11. Das Zusammenspiel-Szenario legt im Normalfall mit zwei Rollenträgern und als einziger Abgeordneter im gekennzeichneten Solomodus an; verweigert wird nur ohne eine der Rollen
12. Das Zusammenspiel enthält ein inhaltlich gefülltes Briefing zur Freigabe, das nur Entscheidungsberechtigte freigeben oder zurückgeben können
13. Demo-IDs tragen eine Bereichskennung, damit Zeilen gemeinsamer Tabellen auch ohne lokale Laufakte beim richtigen Bereich bleiben

## Funktionsdetails

### `platform.theme-selection` — Hell-/Dunkelmodus auswählen
Wechselt das gesamte App-Design über die Sonnenblume in Einstellungen oder im Sidebar-Benutzermenü; die Auswahl bleibt gespeichert. Dunkle Karten und Popovers haben eine eigene erhöhte Tiefenstaffelung.

- **Kategorie:** technisch
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** Keine besondere Rolle deklariert
- **Routen:** —
- **Frontend-Komponenten:** `src/components/ui/sunflower-theme-toggle.tsx`, `src/components/navigation/AppNavigation.tsx`, `src/components/admin/SettingsView.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** —
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/components/ui/sunflower-theme-toggle.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/ui/sunflower-theme-toggle.tsx
- src/index.css

**Bekannte Einschränkungen**

- Der angemeldete Sidebar-Menüpfad wurde nicht mit einer echten Supabase-Sitzung geprüft.

**Offene Prüfpunkte**

- Keine.

### `admin.workspace` — Administrationsbereich und Zugriff
Bündelt administrative Themen in einer eigenen Oberfläche, prüft den Zugriff und führt die administrative Navigation.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`, `superadmin`
- **Routen:** `/administration`
- **Frontend-Komponenten:** `src/pages/Administration.tsx`, `src/components/administration/AdminSidebar.tsx`
- **Services:** `src/components/administration/adminNavigation.ts`
- **Hooks:** `src/components/administration/useAdministrationAccess.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `user_roles`, `user_tenant_memberships`
- **Abhängigkeiten:** `admin.roles`
- **Selbsttests:** —
- **Unit-Tests:** `src/components/administration/useAdministrationAccess.test.tsx`, `src/components/administration/access.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/rollenrechte-matrix.md`

**Nachweise im Quellcode**

- src/pages/Administration.tsx
- src/components/administration/AdminSidebar.tsx
- src/components/administration/adminNavigation.ts
- src/components/administration/useAdministrationAccess.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Der Zugriff ist über Hook-Tests abgedeckt, aber nicht in einem Selbsttest-Szenario.

### `admin.roles` — Benutzerrollen verwalten
Vergibt und entzieht Rollen je Büro, verhindert inkonsistente Doppelrollen und erklärt die resultierenden Rechte.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`, `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/administration/UserRolesManager.tsx`, `src/components/admin/UserAssignmentDialog.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `replace_user_role`, `enforce_role_consistency_between_global_and_tenant`, `get_user_role_level`, `is_admin`, `is_tenant_admin`, `reorder_admin_items`, `set_admin_user_colors`
- **Tabellen:** `user_roles`, `user_tenant_memberships`, `profiles`, `tenants`
- **Abhängigkeiten:** —
- **Selbsttests:** `admin-controls`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/rollenrechte-matrix.md`, `docs/role-check-migration.md`

**Nachweise im Quellcode**

- src/components/administration/UserRolesManager.tsx
- src/features/selftest/scenarios/admin-controls.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `admin.permissions-explorer` — Rechte-Explorer und Rechteerklärung
Erklärt, warum eine Rolle eine Aktion, ein Feld oder ein Feature darf, und macht die Entscheidung nachvollziehbar.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`, `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/permissions/PermissionExplorer.tsx`
- **Services:** `src/features/permissions/explain.ts`, `src/features/permissions/catalog.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `explain_permissions`, `explain_action_permission`, `explain_field_permission`, `explain_feature_flag`, `permission_action_decision`, `permission_field_decision`, `permission_feature_decision`, `permission_role_label`
- **Tabellen:** `action_permissions`, `field_permissions`, `tenant_feature_flags`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/features/permissions/explain.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/rollenrechte-matrix.md`

**Nachweise im Quellcode**

- src/features/permissions/PermissionExplorer.tsx
- src/features/permissions/explain.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `admin.field-permissions` — Feldschutz
Beschränkt Lese- und Schreibrechte auf einzelne Felder und erzwingt sie zusätzlich in der Datenbank.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/administration/PermissionsManager.tsx`
- **Services:** —
- **Hooks:** `src/hooks/useActionPermission.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `enforce_configured_field_writes`, `can_read_field`, `can_write_field`, `field_read_rule`, `field_row_visible`
- **Tabellen:** `field_permissions`, `action_permissions`
- **Abhängigkeiten:** —
- **Selbsttests:** `admin-controls`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/security-function-matrix.md`, `docs/rollenrechte-matrix.md`

**Nachweise im Quellcode**

- src/components/administration/PermissionsManager.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `admin.feature-flags` — Feature Flags
Schaltet Funktionen je Mandant oder global über Flags und macht die Entscheidung erklärbar.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** Feature Flag
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** `src/hooks/useTenantFeatureFlag.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `is_feature_enabled`, `explain_feature_flag`
- **Tabellen:** `tenant_feature_flags`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/hooks/useTenantFeatureFlag.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Die Menge der tatsächlich ausgewerteten Flags ist nicht zentral deklariert; UI-Flächen wurden nicht einzeln geprüft.

### `admin.action-permissions` — Aktionsberechtigungen
Legt je Aktion fest, welche Rollen sie ausführen dürfen, und prüft sie in UI und Datenbank. Die Büromitgliedschaft und ihre Regel gelten auch für Plattformadministratoren. Unbekannte Aktionsschlüssel und fehlende Regeln werden abgelehnt. Die bisherigen Standards sind als explizite Regeln gespeichert.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`, `abgeordneter`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** `src/hooks/useActionPermission.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `is_action_allowed`, `is_tenant_action_allowed`, `enforce_configured_action`, `private.office_actions`, `private.seed_office_actions`
- **Tabellen:** `action_permissions`
- **Abhängigkeiten:** —
- **Selbsttests:** `access-boundaries`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-fraktion-roles.mjs`
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/hooks/useActionPermission.ts
- supabase/migrations/20261204000500_office_access_audit.sql
- supabase/migrations/20261204001100_office_request_context.sql
- src/features/selftest/scenarios/access-boundaries.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `admin.audit-log` — Audit-Trail einsehen und exportieren
Protokolliert sicherheits- und fachrelevante Änderungen und erlaubt Suche und Export. Jeder Eintrag trägt eine eigene action-Spalte und eine tenant_id; Rollenänderungen werden je Büro der betroffenen Person geschrieben, DSGVO-Freigaben und -Ausführungen sowie beobachtete Berechtigungsfehler (42501) erscheinen als eigene Ereignisse. Fehlgeschlagene Anmeldungen laufen über den begrenzten Endpunkt log-auth-failure, weil vor der Anmeldung keine Sitzung für log-audit-event besteht; DSGVO-Anträge werden beim Anlegen und Zurückziehen protokolliert.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`, `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/administration/AuditLogViewer.tsx`
- **Services:** —
- **Hooks:** `src/hooks/useAuditLog.ts`
- **Edge Functions:** `log-audit-event`, `log-auth-failure`
- **Datenbankfunktionen:** `log_audit_event`, `record_audit_entry`, `audit_request_ip`, `search_admin_audit_logs`, `export_admin_audit_logs`, `is_admin_for_audit_logs`
- **Tabellen:** `audit_log_entries`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/integrations/supabase/securityEventFetch.test.ts`
- **Integrationstests:** `scripts/test-audit-writepath.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/security-function-matrix.md`, `docs/audit-writepath.md`

**Nachweise im Quellcode**

- src/components/administration/AuditLogViewer.tsx
- src/hooks/useAuditLog.ts
- src/integrations/supabase/securityEventFetch.ts

**Bekannte Einschränkungen**

- Der PGlite-Harness scripts/test-audit-writepath.mjs prüft nur die Schreiblogik; Vier-Augen-Trigger, RLS und die Wirkung der Grants sind dort nicht abgedeckt (siehe docs/audit-writepath.md).
- Eine im selben Statement verworfene Anfrage (42501) kann keinen eigenen Eintrag behalten; protokolliert wird die vom Client beobachtete Ablehnung über record_audit_entry.
- Fehlgeschlagene Anmeldungen haben keine tenant_id, weil ohne Sitzung keine verlässliche Bürozuordnung möglich ist; sichtbar sind sie für die Plattformadministration.
- Für audit_log_entries gibt es weiterhin keine Aufbewahrungs- oder Anonymisierungsroutine.

**Offene Prüfpunkte**

- Keine.

### `admin.bulk-audit` — Massenaktions-Audit
Protokolliert Massenänderungen, erlaubt Rücknahme und räumt alte Audit-Einträge auf.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/administration/BulkActionAuditViewer.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `cleanup_bulk_action_audit`
- **Tabellen:** `bulk_action_audit`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/administration/BulkActionAuditViewer.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `admin.gdpr` — DSGVO-Löschanträge
Verwaltet Löschanträge mit Vier-Augen-Freigabe durch die Datenbank und atomarem Claim vor destruktiver Ausführung. Anlegen und Zurückziehen eines Antrags, die Freigabe und die Ausführung von Löschung oder Export werden als eigene Audit-Ereignisse mit Büro und Urheber protokolliert. Die Ausführung anonymisiert Kontaktstammdaten sowie die Freitexte der zugehörigen Vorgänge (Betreff, Zusammenfassung, Abschlussnotiz, Meldeangaben, Intake-Personenbezug) und Interaktionen; die Feldlisten liegen in einer gemeinsamen Regeldatei und werden gegen das echte Schema geprüft. Den append-only Vorgangsverlauf entfernt sie über die kontrollierte Funktion purge_case_item_timeline, die Tabelle und Anzeige-Cache gemeinsam bereinigt.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Integrationstest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/administration/GdprRequestsManager.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `gdpr-process`
- **Datenbankfunktionen:** `approve_gdpr_delete`, `record_audit_entry`, `audit_gdpr_request_changes`, `gdpr_check_four_eyes`, `gdpr_set_updated_at`, `purge_case_item_timeline`
- **Tabellen:** `gdpr_requests`, `contacts`, `audit_log_entries`, `case_item_timeline`
- **Abhängigkeiten:** —
- **Selbsttests:** `case-item-lifecycle`
- **Unit-Tests:** `src/features/contacts/privacy/anonymization.test.ts`
- **Integrationstests:** `scripts/test-audit-writepath.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/disaster-recovery.md`, `docs/audit-writepath.md`

**Nachweise im Quellcode**

- src/components/administration/GdprRequestsManager.tsx
- supabase/functions/gdpr-process/index.ts
- supabase/legacy/migrations/20261128290000_case_timeline_append_only_and_confidentiality.sql
- supabase/functions/_shared/gdprAnonymize.ts
- src/features/contacts/privacy/anonymization.ts
- supabase/legacy/migrations/20261128120000_audit_gdpr_request_events.sql

**Bekannte Einschränkungen**

- Der Löschlauf selbst ist nicht Teil des Selbsttests: die Edge Function läuft mit Service-Role. Geprüft werden die Feldlisten gegen das echte Schema und das Entfernen des Personenbezugs im Intake-Payload.
- Vorgänge ohne contact_id (reine Meldeangaben) werden über reporter_name/reporter_contact anonymisiert, aber nicht über den Kontaktbezug gefunden.
- Der Vier-Augen-Trigger selbst wird nicht in PGlite geprüft: scripts/test-audit-writepath.mjs deckt Statuswechsel, Freigabe-Ereignis und das Anlegen/Zurückziehen von Anträgen ab; die Regel prüfen scripts/test-gdpr-personal-approval.sql und scripts/test-gdpr-subject-rule.mjs.
- Das Audit-Ereignis eines Antrags enthält bewusst keine Personendaten (keine E-Mail, kein Name, kein Kontaktbezug).

**Offene Prüfpunkte**

- Keine.

### `admin.security-cockpit` — Security-Cockpit
Zeigt RLS-Lücken, Policies, Snapshots und Audit-Trail als eigenständige Sicherheitssicht; Befunde verweisen auf die betroffenen Funktionen und sind von fachlichen Testergebnissen getrennt. Tabellen ohne Client-Grant (anon/authenticated) gelten trotz fehlender Policy als beabsichtigtes Deny-all und werden nicht als kritisch gemeldet; erreichbare Tabellen ohne Policy bleiben kritisch. Auffällige Befunde lassen sich je Zeile nachtesten: Es laufen die Selbsttests, die die betroffene Tabelle laut Coverage-Übersicht abdecken; Tabellen ohne abdeckendes Szenario bieten keinen Button. Der Audit-Trail zeigt die Ereignisart als eigene Spalte und filtert sicherheitskritische Ereignisse (DSGVO, Rollen/Rechte, fehlgeschlagene Anmeldungen, verweigerte Zugriffe) in der Datenbank vor dem Limit, sodass auch ältere Ereignisse gefunden werden.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/administration/SecurityCockpit.tsx`, `src/components/administration/auditSecurityFilter.ts`, `src/features/feature-catalog/useTableSecurity.ts`, `src/features/feature-catalog/securityLinks.ts`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `audit_rls_gaps`, `audit_rls_policies`, `snapshot_rls_coverage`, `snapshot_rls_coverage_internal`
- **Tabellen:** `security_audit_snapshots`, `audit_log_entries`, `v_rls_coverage`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/components/administration/SecurityCockpit.test.tsx`, `src/components/administration/auditSecurityFilter.test.ts`, `src/features/selftest/tableRetests.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/security-function-matrix.md`, `docs/role-check-migration.md`

**Nachweise im Quellcode**

- src/components/administration/SecurityCockpit.tsx
- src/components/administration/auditSecurityFilter.ts
- src/features/feature-catalog/useTableSecurity.ts
- src/features/feature-catalog/securityLinks.ts
- supabase/legacy/migrations/20261125160000_feature_security_policy_links.sql

**Bekannte Einschränkungen**

- Eine vorhandene RLS-Policy ist kein Nachweis für korrekte Mandantentrennung; das Cockpit liefert nur Befunde.
- Policy-Details stammen live aus pg_policies und bewerten weder die Funktion noch ihre Tests.
- Der Nachtest führt die Selbsttests aus, die die Tabelle laut Coverage-Übersicht abdecken; er beweist nicht, dass genau die beanstandete Policy korrekt ist.
- Für Tabellen ohne abdeckendes Selbsttest-Szenario bleibt die Nachtest-Zelle leer; diese Lücke schließt nur ein neues Szenario in src/features/selftest/scenarios.
- Der Audit-Filter ordnet Ereignisarten über eine feste Liste in src/components/administration/auditSecurityFilter.ts zu; eine neue Aktion erscheint erst nach Ergänzung dort unter Sicherheit.

**Offene Prüfpunkte**

- Funktionen ohne Tabellenbezug erhalten keinen RLS-Bezug; ob das fachlich korrekt ist, bleibt je Funktion zu prüfen.

### `admin.system-pulse` — System-Puls
Bildet alle registrierten Selbsttest-Szenarien in fachlichen Bereichen ab und zeigt je Funktionsbereich die letzten funktionalen Selbsttest-Ergebnisse als Ampel, startet die zugeordneten Szenarien aus der Detailkarte im Hintergrund, stellt die deklarierten Szenario-Schritte als Prozesskette mit gespeicherten Schritt-Ergebnissen dar und nennt bei fehlgeschlagenen Schritten Prüfpunkt, Fehlercode und Kurzdetails, führt ein fehlgeschlagenes Aufräumen als eigene Zeile mit der gespeicherten Aufräummeldung auf, statt es hinter einem pauschalen „Test fehlgeschlagen“ zu verbergen, listet alle fehlgeschlagenen Tests als kompakte Tabelle oberhalb der Bereichskacheln mit Bereich, geprüftem Schritt und Fehler auf und testet sie über einen je Szenario gebündelten Button direkt an der Zeile nach, ohne den Bereich erst zu öffnen, nennt darunter in einer einklappbaren Übersicht für jeden durchführbaren Test die zwei langsamsten Teilabschnitte mit Dauer und sortiert den langsamsten Abschnitt nach oben, erklärt die Bedeutung der Ampelfarben, zeigt je Workflow Testname, Zeitpunkt, Dauer, Beschreibung und Prüfumfang, bewertet Frische, App-Version, Demo- und Aufräumstatus, nennt Abdeckung und Verlauf, erlaubt gezielte Nachläufe und verknüpft betroffene Katalogfunktionen sowie RLS-Befunde, während RLS-Lücken als eigene Kennzahl getrennt von den Testergebnissen aus; darunter fasst eine eigene Kachel die Zustelllage von Push-Outbox und Entscheidungs-E-Mails zusammen: offene, in Zustellung befindliche und endgültig fehlgeschlagene Zustellungen, offene und fehlgeschlagene E-Mail-Zeilen, das Alter der ältesten offenen Zustellung je Kanal und eine Warnung, sobald eine kritische Meldung ohne Bestätigung bleibt oder eine E-Mail endgültig scheitert.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/system-pulse/SystemPulse.tsx`, `src/features/system-pulse/pulse.ts`, `src/features/system-pulse/pulse-areas.config.json`, `src/features/system-pulse/generated/pulse-areas.json`, `src/features/notifications/deliveryHealth.ts`
- **Services:** `scripts/build-pulse-areas.mjs`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_latest_selftest_runs`, `get_selftest_run_history`, `private.notification_delivery_health_rows`, `notification_delivery_health_selftest`, `notification_delivery_health_email_selftest`
- **Tabellen:** `selftest_runs`, `notification_delivery_health`
- **Abhängigkeiten:** `admin.security-cockpit`, `admin.selftest-center`
- **Selbsttests:** —
- **Unit-Tests:** `src/features/system-pulse/pulse.test.ts`, `src/features/system-pulse/SystemPulse.test.tsx`, `src/features/notifications/deliveryHealth.test.ts`, `scripts/__tests__/pulse-areas.test.mjs`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/selftest-center.md`, `docs/notification-delivery-outbox.md`

**Nachweise im Quellcode**

- src/features/system-pulse/SystemPulse.tsx
- src/features/system-pulse/pulse.ts
- src/features/system-pulse/pulse-areas.config.json
- src/features/system-pulse/generated/pulse-areas.json
- scripts/build-pulse-areas.mjs
- src/features/notifications/deliveryHealth.ts
- supabase/legacy/migrations/20261128280000_notification_delivery_health.sql
- supabase/legacy/migrations/20261128281000_notification_delivery_health_selftest.sql
- supabase/legacy/migrations/20261128304200_notification_delivery_health_email.sql
- supabase/legacy/migrations/20261128304300_notification_delivery_health_email_selftest.sql
- supabase/legacy/migrations/20261125170000_get_latest_selftest_runs.sql
- supabase/legacy/migrations/20261125180000_latest_selftest_runs_steps.sql
- supabase/legacy/migrations/20261125190000_latest_selftest_runs_run_meta.sql
- supabase/legacy/migrations/20261125200000_selftest_pulse_quality_and_history.sql

**Bekannte Einschränkungen**

- Die Testhistorie lädt über get_latest_selftest_runs und get_selftest_run_history; beide RPCs sowie die Qualitätsfelder app_version, keep_data und cleanup sind im Backend vorhanden (per PostgREST geprüft). Fehlen sie in einer Umgebung, zeigt die Karte „Testlage unbekannt“ statt serverseitiger Ergebnisse.
- Dynamisch erzeugte Schritte (z. B. die Plattformquellen im Jour fixe) stehen erst nach einem Lauf in der Kette; sie werden dann aus den gespeicherten Schritten ergänzt und als nicht deklariert gekennzeichnet.
- Verlauf und Dauertrend benötigen die separate RPC get_selftest_run_history; ohne sie bleibt die Ampel nutzbar, aber ohne Trend und Wiederholungszähler.
- Der Live-Teststart schreibt echte Testdaten und Dateien, ist bestätigungspflichtig und räumt anschließend auf; fehlende Rollen führen zu „Voraussetzung fehlt“.
- Die Bereichsampel bewertet ausschließlich funktionale Selbsttests; RLS-Lücken bleiben eine getrennte Kennzahl und ergeben keine Gesamtbewertung.
- Die Fehlertabelle über den Bereichskacheln zeigt nur den neuesten gespeicherten Lauf je Szenario; ältere Läufe ohne Schrittliste erscheinen dort als eine Zeile „gesamter Testlauf“.
- Die Übersicht der längsten Testabschnitte misst die gespeicherten Schritt-Dauern des neuesten Laufs je Szenario; Tests ohne Dauer bleiben ohne Abschnitte gelistet, und die Laufzeit der Schritte außerhalb des Tests (Aufräumen) zählt nicht dazu.
- Ausgeführt wurden Unit-, Generator- und Komponententests mit gemocktem RPC; RPC-Antwort, angewendete Migration und Darstellung im Browser wurden nicht gegen ein laufendes Backend geprüft.
- Die Ampel zeigt den neuesten Lauf je Szenario über alle Mitglieder des Mandanten, nicht nur den letzten Lauf des angemeldeten Nutzers.
- Die Zustellkachel liest die Kennzahlen-Sicht notification_delivery_health und zeigt nur Zahlen und eine Anzeige-Warnung; sie versendet selbst keine Meldung an einen Administrator. E-Mail-Zeilen erscheinen ohne eigene Resend-Rückmeldung: „fehlgeschlagen“ heißt, dass der Versand dreimal scheiterte, nicht dass der Empfänger die Mail nicht bekommen hat.
- Die Kachel bewertet Schwellen (15 Minuten offen, 5 Minuten Kulanz für kritische Meldungen) nach der Uhr des Browsers; eine verstellte Client-Uhr verschiebt das angezeigte Alter. Dieselben 15 Minuten gelten für offene E-Mail-Zeilen.

**Offene Prüfpunkte**

- Migration vor Inbetriebnahme anwenden; ohne sie bleibt die Testlage unbekannt.
- SVG-Flusspfeile und Live-Aktualisierung sind nicht im Browser geprüft.

### `admin.edge-function-security` — Edge-Function-Sicherheitsklassifikation
Klassifiziert jede Edge Function nach verify_jwt und Zusatzschutz und prüft die Matrix gegen den Code.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** nicht anwendbar
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`, `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `scripts/check-edge-function-security.mjs`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** —
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/security-function-matrix.md`, `docs/ci-quality-gates.md`

**Nachweise im Quellcode**

- scripts/check-edge-function-security.mjs
- docs/security-function-matrix.md
- scripts/security-function-whitelist.json

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Die Sicherheitsmatrix ist teilweise unvollständig formatiert; der Drift-Check ist als Prüfung vorhanden, wurde hier aber nicht ausgeführt.

### `admin.access-boundaries` — Zugriffsschutzprüfung
Prüft Bürogrenzen und Entscheiderrollen über ein eigenes Selbsttest-Szenario.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** nicht anwendbar
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`, `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `private.case_item_access_selftest`
- **Tabellen:** `appointment_requests`, `case_items`
- **Abhängigkeiten:** —
- **Selbsttests:** `access-boundaries`
- **Unit-Tests:** `src/features/selftest/scenarios/access-boundaries.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/selftest-center.md`

**Nachweise im Quellcode**

- src/features/selftest/scenarios/access-boundaries.ts
- src/features/selftest/scenarios/access-boundaries.test.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `admin.data-lint` — Datenqualitätsprüfung
Führt Datenlint-Regeln aus, zeigt Befunde und unterstützt die Bereinigung.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/administration/DataLintDashboard.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `run_data_lint`
- **Tabellen:** `data_lint_findings`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/administration/DataLintDashboard.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `admin.performance` — Performance- und Größen-Dashboard
Zeigt Tabellen- und Datenbankgrößen sowie Betriebskennzahlen.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/administration/PerformanceDashboard.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_table_size_metrics`, `get_database_size`
- **Tabellen:** `system_health`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/performance-audit-2026-05.md`

**Nachweise im Quellcode**

- src/components/administration/PerformanceDashboard.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `admin.tenants` — Mandantenverwaltung
Verwaltet Abgeordnetenbüros, die optionale Fraktion, direkte Mitgliedschaften und Gesundheitskennzahlen. Der Provisioning-Wizard legt Büros mit Standardwerten, aus Vorlage oder leer an. Die Fraktion erhält Grundeinstellungen und kein automatisch angelegtes Bürokonto. Beim Entfernen aus einem Büro und beim Löschen eines Benutzers werden gespeicherte Matrix-Zugänge am Homeserver abgemeldet und erst danach entfernt. Die Aktion `revokeLegacyMatrixCredentials` widerruft zusätzlich den vor der Trennung von `profiles` gespeicherten Matrix-Altbestand (Standard ist ein Trockenlauf). Im Superadmin-Bereich steht dafür der Tab „Matrix-Altbestand“ (`LegacyMatrixRevocationCard`) bereit: Der Trockenlauf zeigt nur die Anzahl der belasteten Tokens, der echte Widerruf erscheint erst nach dieser Vorschau mit mindestens einem Kandidaten und einer ausdrücklichen Bestätigung und meldet danach widerrufene, fehlgeschlagene und verbliebene Zeilen samt fehlgeschlagenen Arbeitsbereichen.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `superadmin`, `admin`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/administration/SuperadminTenantManagement.tsx`, `src/components/administration/LegacyMatrixRevocationCard.tsx`, `src/components/administration/tenant-wizard`, `src/components/administration/tenant-wizard/TenantHandoverChecklist.tsx`
- **Services:** `src/components/administration/tenant-wizard/steps.ts`
- **Hooks:** —
- **Edge Functions:** `manage-tenant-user`, `create-admin-user`, `create-demo-users`
- **Datenbankfunktionen:** `get_admin_tenant_health`, `get_user_tenant_ids`, `get_user_primary_tenant_id`, `user_belongs_to_tenant`, `user_has_tenant_access`
- **Tabellen:** `tenants`, `user_tenant_memberships`, `tenant_collaborations`, `superadmin_users`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/components/administration/tenant-wizard/steps.test.ts`, `src/features/privacy/legacyMatrixRevocation.test.ts`
- **Integrationstests:** `scripts/test-tenant-provisioning.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/rollenrechte-matrix.md`

**Nachweise im Quellcode**

- src/components/administration/SuperadminTenantManagement.tsx
- src/components/administration/LegacyMatrixRevocationCard.tsx
- src/features/privacy/legacyMatrixRevocation.ts
- src/components/administration/tenant-wizard
- src/components/administration/tenant-wizard/TenantHandoverChecklist.tsx
- src/components/administration/tenant-wizard/steps.test.ts
- supabase/functions/manage-tenant-user/index.ts
- supabase/functions/_shared/matrixRevocation.ts

**Bekannte Einschränkungen**

- Neue Büros entstehen nur über provisionTenant im Wizard. Der frühere direkte Anlegezweig im Bearbeiten-Dialog samt initializeTenant-Action wurde entfernt, weil er Seeding und Admin-Benutzer umging.
- Das Anlegen ist nicht transaktional: schlägt das Seeding teilweise fehl, bleibt das Büro bestehen und die Lücken sind nur über Kennzahlen und Hinweise sichtbar.
- Ein fehlgeschlagener Admin-Benutzer erscheint als Hinweis; das Büro gilt dann nicht als startklar und es gibt kein Passwort.
- Standard-Setup legt einen neutralen Absender aus den Stammdaten an; Klonen kopiert bewusst keinen Absender und behält App-Name/Untertitel aus Schritt 1.
- Standard-Seed und Klon werden in scripts/test-tenant-provisioning.mjs gegen die generierten Typen geprüft (erfundene und fehlende Pflichtspalten). Briefanlässe entsprechen der App-Liste aus LetterOccasionManager.
- Logo und Kalender stehen in der Mandantenzeile nicht als Kennzahl bereit und werden dort nicht bewertet.
- Die Matrix-Sperrung beim Ausscheiden (manage-tenant-user → `_shared/matrixRevocation.ts`) ist als Regel im Selbsttest und Unit-Test geprüft, nicht gegen einen echten Homeserver. Schlägt die Abmeldung fehl, bleibt die Zugangszeile liegen und nur Audit-Protokoll und Antwort zeigen es; wiederholt wird sie erst beim nächsten Entfernen.
- Der Widerruf des Matrix-Altbestands läuft nur auf ausdrückliche Admin-Anforderung (Standard: Trockenlauf) und ist weder zeitgesteuert noch wiederholend; ein bereits kopierter Token bleibt bis zur Abmeldung am Homeserver gültig. Der Oberflächenablauf ist als Regel geprüft (legacyMatrixRevocation.test.ts, Selbsttest-Schritt legacy-matrix-revocation-flow), nicht im Browser gegen einen echten Homeserver; Fehlschläge bleiben für einen erneuten Lauf liegen, ein automatischer Wiederholungsversuch fehlt.

**Offene Prüfpunkte**

- Keine.

### `admin.tenant-topology` — Mandantentypen und Fraktionszuordnungen
Erzwingt eine optionale Fraktion je Installation und verwaltet zeitlich eindeutige Organisationszuordnungen zwischen Fraktion und aktiven Büros. Die Zuordnung ist ausschließlich für die Plattformverwaltung sichtbar und begründet keine fachlichen Rechte.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `is_superadmin`, `provision_fraktion_tenant`, `provision_tenant_request`, `private.active_link_between`, `private.linked_partner_member`
- **Tabellen:** `tenants`, `fraktion_buero_links`
- **Abhängigkeiten:** —
- **Selbsttests:** `access-boundaries`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-tenant-foundation.mjs`, `scripts/test-tenant-provisioning.mjs`, `scripts/test-fraktion-roles.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/fraktion-architecture.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204000000_fraktion_tenant_foundation.sql
- supabase/migrations/20261204001200_retryable_tenant_provisioning.sql
- supabase/migrations/20261205090000_fraktion_shared_workflows.sql
- src/components/administration/tenant-wizard/TenantProvisioningWizard.tsx
- supabase/functions/manage-tenant-user/index.ts
- src/features/selftest/scenarios/access-boundaries.ts

**Bekannte Einschränkungen**

- Zuordnungen werden über die Datenbankschnittstelle verwaltet. Deaktivierung suspendiert die Wirksamkeit, begonnene Perioden bleiben historisch erhalten.
- Im Wizard entstehen der Mandant und die Datenbank-Grundeinstellungen in einer Transaktion mit Auftrags-ID. Nach einem unterbrochenen Auth-Schritt wird das Konto über die Benutzerverwaltung geprüft.
- Die Legacy-Kollaboration ist auf unterschiedliche aktive Büros begrenzt und trägt keine Fraktionsfreigaben.

**Offene Prüfpunkte**

- Keine.

### `admin.fraktion-roles` — Mandantengebundene Fraktionsrollen
Verwendet vier lokale Fraktionsrollen mit aktionsbezogener Positivliste. Die Plattform vergibt initiale Mitgliedschaften. Fraktionsgeschäftsführer können bestehende, untergeordnete Mitgliedschaften bearbeiten. Die Plattform kann neue Konten direkt in einer aktiven Fraktion mit vier lokalen Rollen anlegen. Profil, Status, Mitgliedschaft und Audit entstehen atomar; globale Bürorollen bleiben ausgeschlossen.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `superadmin`, `fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/fraktion/FraktionWorkspace.tsx`, `src/components/administration/SuperadminTenantManagement.tsx`, `src/components/administration/superadminTenant/SuperadminFraktionManagement.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_current_tenant_role`, `set_fraktion_membership`, `is_tenant_action_allowed`, `tenant_role_matches_type`, `active_tenant_role_internal`, `fraktion_action_roles`, `private.legacy_office_tenant`, `private.assert_office_routine_admin`, `private.unambiguous_office`, `private.prevent_profile_tenant_change`, `private.matches_office_request`, `private.decision_child_office_matches`, `list_office_profiles`, `provision_fraktion_user`
- **Tabellen:** `user_tenant_memberships`, `profiles`, `action_permissions`, `user_status`
- **Abhängigkeiten:** —
- **Selbsttests:** `access-boundaries`
- **Unit-Tests:** `src/hooks/useResolvedUserRole.test.tsx`, `src/components/administration/SuperadminTenantManagement.test.tsx`, `src/features/selftest/scenarios/access-boundaries.test.ts`
- **Integrationstests:** `scripts/test-fraktion-roles.mjs`, `scripts/test-tenant-provisioning.mjs`, `scripts/test-fraktion-user-provisioning.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/fraktion-permissions.md`

**Nachweise im Quellcode**

- src/features/fraktion/FraktionWorkspace.tsx
- src/hooks/useResolvedUserRole.ts
- supabase/migrations/20261204000200_scoped_tenant_roles.sql
- supabase/migrations/20261204000500_office_access_audit.sql
- supabase/migrations/20261204001100_office_request_context.sql
- supabase/migrations/20261204006100_fraktion_user_provisioning.sql
- supabase/functions/manage-tenant-user/index.ts
- supabase/functions/_shared/tenant-roles.ts
- src/components/administration/SuperadminTenantManagement.tsx
- src/components/administration/superadminTenant/SuperadminFraktionManagement.tsx

**Bekannte Einschränkungen**

- Auth-Kontoanlage und Datenbanktransaktion sind getrennt. Bei Datenbankfehler wird das neue Auth-Konto entfernt; scheitert auch die Auth-Bereinigung, muss die Plattform das protokollierte Restkonto prüfen.
- Die reine Kontozuordnung gewährt keine automatischen action_permissions und schaltet Fraktionsverfahren nicht frei.

**Offene Prüfpunkte**

- Keine.

### `admin.users-sessions` — Benutzer, MFA und Sitzungen
Legt Benutzer an, setzt MFA zurück und meldet Sitzungen global ab. Der globale Widerruf nutzt das JWT des Aufrufers statt der Benutzer-ID, wertet die Antwort des Auth-Servers aus und meldet Erfolg erst nach bestätigtem Widerruf; die Sitzungstabelle wird erst danach geleert. Nach bestätigtem Widerruf führt die Oberfläche sofort die eigene Abmeldung aus (`runGlobalSignOut` → `useSignOutGuard` → `signOut`), statt nur die Liste neu zu laden; scheitert der Widerruf, bleibt die lokale Sitzung bestehen und die vorbereitete Schreibsperre wird freigegeben.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `superadmin`, `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/admin/NewUserForm.tsx`, `src/components/admin/TwoFactorSettings.tsx`, `src/components/account/ActiveSessionsCard.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `reset-user-mfa`, `global-logout`, `create-admin-user`
- **Datenbankfunktionen:** —
- **Tabellen:** `profiles`, `user_sessions`, `user_status`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/features/privacy/session-revocation.test.ts`, `src/features/privacy/globalSignOut.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/security-function-matrix.md`

**Nachweise im Quellcode**

- src/components/admin/NewUserForm.tsx
- src/components/admin/TwoFactorSettings.tsx
- src/components/account/ActiveSessionsCard.tsx
- src/features/privacy/globalSignOut.ts
- src/features/privacy/useSignOutGuard.tsx
- supabase/functions/global-logout/index.ts
- supabase/functions/_shared/sessionRevocation.ts

**Bekannte Einschränkungen**

- Der Widerruf ist als Vertrag geprüft (Selbsttest-Schritt global-signout-contract, Unit-Test): Bearer-JWT statt Benutzer-ID, Fehler als 502, Sitzungstabelle erst nach Bestätigung. Ein echter Aufruf gegen GoTrue mit zwei Geräten läuft nicht automatisiert.
- Scheitert nur das Leeren von user_sessions, bleibt der Widerruf gültig; die Antwort meldet dann success mit sessionTableCleared: false statt eines Fehlers. Ein bereits ausgestelltes Access-Token eines anderen Geräts kann GoTrue nicht zurückrufen; es bleibt bis zu seinem Ablauf gültig, nur die Erneuerung ist gesperrt. Der lokale Abschluss nach dem Widerruf ist als Regel geprüft (globalSignOut.test.ts, Selbsttest-Schritt global-signout-local-completion), nicht im Browser mit zwei Geräten.

**Offene Prüfpunkte**

- Keine.

### `admin.configuration` — Konfigurierbare Stammdaten pflegen
Verwaltet Kategorien, Status und Typen zentral, prüft Abhängigkeiten vor dem Löschen und benennt Referenzen um.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/administration/ConfigurableTypeSettings.tsx`, `src/features/admin/ConfigDeleteDialog.tsx`
- **Services:** `src/features/admin/configImpact.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `config_delete_impact`, `config_delete_guard`, `config_item_references`, `delete_config_item`, `rename_config_item`, `rename_config_item_unprotected`, `config_rename_action_field`, `config_rename_conditions`, `config_rename_keys`, `config_item_name`, `core_task_status_keys`
- **Tabellen:** `task_categories`, `task_statuses`, `document_categories`, `appointment_categories`, `todo_categories`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/administration/ConfigurableTypeSettings.tsx
- src/features/admin/configImpact.ts
- src/features/admin/ConfigDeleteDialog.tsx

**Bekannte Einschränkungen**

- Bei den Kernstatus der Aufgaben (todo, in_progress, completed, cancelled, review) ändert Umbenennen nur den Anzeigenamen; der technische Name bleibt stabil, weil Spalten-Default, Client und Datenbankfunktionen ihn schreiben. Löschen und direktes Umbenennen weist die Datenbank ab (22023). Der Aufgaben-Selbsttest prüft vor dem Anlegen einer Aufgabe, ob die fünf Kernstatus registriert sind, und meldet fehlende Einträge als eigenen Schritt.

**Offene Prüfpunkte**

- Keine.

### `admin.onboarding-login` — Onboarding-Folien und Login-Anpassung
Verwaltet Onboarding-Folien und passt die Anmeldeseite je Mandant an.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`, `abgeordneter`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/administration/OnboardingSlidesManager.tsx`, `src/components/administration/LoginCustomization.tsx`
- **Services:** —
- **Hooks:** `src/hooks/useLoginCustomization.tsx`, `src/hooks/useOnboardingGate.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `tenant_onboarding_slides`, `tenant_onboarding_checklist_items`, `login_customization`, `user_onboarding_state`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/administration/OnboardingSlidesManager.tsx
- src/components/administration/LoginCustomization.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `settings.personal-tabs` — Persönliche Einstellungen
Ordnet persönliche Einstellungen in fünf direkt verlinkbare Tabs. Erfolgsanimationen liegen unter Erscheinungsbild. Termine enthält den persönlichen Abfahrtspuffer für den Termin-Fokus.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/settings`, `/settings?tab=erscheinungsbild`, `/settings?tab=allgemein`, `/settings?tab=kommunikation`, `/settings?tab=termine`, `/settings?tab=sicherheit`
- **Frontend-Komponenten:** `src/components/admin/SettingsView.tsx`, `src/components/administration/CelebrationSettingsCard.tsx`, `src/components/settings/AppointmentFocusPreferencesCard.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `celebration_settings`, `user_preferences`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/components/administration/access.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/admin/SettingsView.tsx
- src/pages/Administration.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `admin.templates-senders` — Administrative Vorlagen und Absenderdaten
Pflegt E-Mail-Vorlagen, Planungsvorlagen, Anlässe, Absenderinformationen und Informationselemente. Absenderinformationen sind unter Administration → Vorlagen erreichbar.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`
- **Routen:** `/administration?adminSection=templates&adminSubSection=sender-information`
- **Frontend-Komponenten:** `src/components/administration/PlanningTemplateManager.tsx`, `src/components/administration/PressTemplateManager.tsx`, `src/components/administration/PressOccasionManager.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `planning_templates`, `email_templates`, `press_releases`, `information_blocks`, `sender_information`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/administration/PlanningTemplateManager.tsx
- src/components/administration/PressTemplateManager.tsx
- src/components/administration/SenderInformationManager.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `admin.maintenance` — Wartungs- und Aufräumläufe
Bereinigt Caches, veraltete Nachrichten, Workflow-Läufe und Testdaten über automatisierte Funktionen.

- **Kategorie:** automatisiert
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `cleanup_edge_function_cache`, `cleanup_stale_news_articles`, `cleanup_workflow_runs`, `cleanup_bulk_action_audit`, `cleanup_team_ritual_membership`
- **Tabellen:** `edge_function_cache`, `news_articles`, `workflow_runs`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/legacy/migrations

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Die Läufe sind nicht ausgeführt worden; Löschumfang und Aufbewahrungsfristen sind nicht geprüft.

### `admin.selftest-center` — Selbsttest-Center
Führt registrierte Prüfszenarien gegen die Anwendung aus, protokolliert Läufe je Mandant, ordnet Fehler dem betroffenen Prüfpunkt mit Fehlercode, Details und Cleanup-Datensatz zu und räumt Testdaten auf. Jeder Lauf hält seinen Testumfang (Schritte, Prüftexte und je Schritt deklarierte Server-Prüfpunkte wie `deadline_updated`) mit Fingerabdruck in `selftest_runs` fest. Kommen Bestandteile hinzu oder entfallen sie, zeigt das Center den früheren Lauf grau als „Neu zu testen“ mit Begründung und letztem Ergebnis; gemeinsamer Verlauf und System-Puls werten denselben gespeicherten Umfang aus, sodass ein grüner Lauf eines Kollegen oder von einem anderen Rechner nur für den damals geprüften Umfang gilt.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`, `abgeordneter`, `mitarbeiter`
- **Routen:** `/selftest`
- **Frontend-Komponenten:** `src/features/selftest/components`
- **Services:** `src/features/selftest/runner.ts`, `src/features/selftest/registry.ts`, `src/features/selftest/reports.ts`, `src/features/selftest/artifacts.ts`
- **Hooks:** —
- **Edge Functions:** `selftest-backup-pointer`
- **Datenbankfunktionen:** —
- **Tabellen:** `selftest_runs`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/features/selftest/runner.test.ts`, `src/features/selftest/reports.test.ts`, `src/features/selftest/definition.test.ts`, `src/features/selftest/verify.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** `e2e/selftest-live.spec.ts`
- **Dokumentation:** `docs/selftest-center.md`, `docs/selftest-coverage.md`

**Nachweise im Quellcode**

- src/features/selftest/runner.ts
- src/features/selftest/registry.ts
- src/features/selftest/definition.ts
- src/features/selftest/components
- src/features/selftest/history.ts
- src/features/selftest/components/SharedRunHistory.tsx
- src/features/system-pulse/pulse.ts
- src/features/system-pulse/SystemPulse.tsx
- supabase/migrations/20261203900000_selftest_runs_definition_scope.sql

**Bekannte Einschränkungen**

- Ein grüner Lauf bestätigt nur den angezeigten Prüfumfang; die Läufe wurden hier nicht gegen ein Backend ausgeführt.
- Fehlercode, Details und Hinweis stammen aus der tatsächlich fehlgeschlagenen Operation; ein Befund ohne diese Zuordnung bleibt offen.

**Offene Prüfpunkte**

- Keine.

### `admin.test-data` — Testdaten-Verwaltung
Befüllt fünfzehn lokale Fachbereiche mit klar markierten Demo-Datensätzen und entfernt sie wieder: je Bereich einzeln oder für das gesamte Büro. Die Seite zeigt, welche Bereiche befüllt sind, wie viele Datensätze und Dateien aufgezeichnet wurden, verlinkt in den jeweiligen Fachbereich und führt Sammelaktionen für alle fehlenden Bereiche bzw. alle Testdaten aus. Angezeigt und gelöscht werden die über ihre reservierte Demo-ID in der Datenbank erkannten Zeilen des Büros (ergänzt um eine optionale lokale Laufakte), in umgekehrter Anlage-Reihenfolge und mit Nachkontrolle. Trigger-erzeugte In-App-Benachrichtigungen werden vor den Fachzeilen über den serverseitigen, büro- und rollenbegrenzten Aufräumweg entfernt – büroweit auch in den Postfächern von Kolleginnen und Kollegen, mit Trockenlauf und Nachkontrolle; scheitert er, bleibt der Lauf unangetastet. Demo-Zeilen tragen Primärschlüssel aus dem reservierten Bereich `de000000-…`; die Zustell-Trigger erkennen daran Demo-Daten und reihen weder Push noch E-Mail ein, während die In-App-Meldung erhalten bleibt. Audit-Einträge bleiben erhalten.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `superadmin`
- **Routen:** `/administration?adminSection=security&adminSubSection=testdata`
- **Frontend-Komponenten:** `src/features/test-data/TestDataView.tsx`
- **Services:** `src/features/test-data/seed.ts`, `src/features/test-data/runStore.ts`, `src/features/test-data/catalog.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `purge_demo_notifications`, `purge_demo_notifications_office`, `count_demo_notifications`, `assert_demo_notification_admin`, `demo_notification_ids`, `is_demo_entity_id`, `notification_references_demo_data`
- **Tabellen:** `contacts`, `contact_activities`, `tasks`, `appointments`, `task_decisions`, `task_decision_participants`, `task_decision_responses`, `meetings`, `meeting_participants`, `meeting_agenda_items`, `case_files`, `case_items`, `letters`, `documents`, `quick_notes`, `event_plannings`, `event_planning_dates`, `event_planning_speakers`, `event_planning_contacts`, `event_planning_checklist_items`, `team_announcements`, `expense_categories`, `expenses`, `time_entries`, `topic_backlog`, `social_content_channels`, `social_content_items`, `social_content_item_channels`, `social_content_variants`, `notifications`, `letter_collaborators`, `appointment_requests`
- **Abhängigkeiten:** —
- **Selbsttests:** `test-data-lifecycle`
- **Unit-Tests:** `src/features/test-data/catalog.test.ts`, `src/features/test-data/runStore.test.ts`, `src/features/test-data/seed.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/testdaten.md`

**Nachweise im Quellcode**

- src/features/test-data/TestDataView.tsx
- src/features/test-data/catalog.ts
- src/features/test-data/seed.ts
- src/features/test-data/runStore.ts
- src/features/selftest/scenarios/test-data-lifecycle.ts
- supabase/migrations/20261130130000_demo_notification_cleanup.sql
- supabase/migrations/20261130140000_demo_notification_delivery_suppression.sql
- supabase/migrations/20261130150000_demo_notification_office_purge.sql
- supabase/tests/demo_notification_cleanup.sql

**Bekannte Einschränkungen**

- Die Erkennung liest die Demo-Zeilen über den reservierten UUID-Bereich in jeder Bereichstabelle und ist damit unabhängig vom Browser-Speicher. Tabellen, die die Rolle nicht lesen darf, werden übersprungen; die Seite weist darauf hin und lässt bekannte Zeilen unangetastet.
- Chat/Matrix, Wissen, externe News, Karten, Wahldaten, Personal und Verwaltungsstammdaten werden bewusst nicht befüllt; diese Daten sind extern, auditgeschützt oder keine frei löschbaren Demo-Daten.
- Das Anlegen und Löschen wurde mit Unit-Tests und Typprüfung, nicht gegen ein laufendes Backend geprüft. RLS-Rechte und Trigger können einzelne Bereiche in einer Umgebung abweisen; die Seite zeigt den Fehler und behält bereits angelegte Zeilen zum Aufräumen.
- Die Sammelaktion legt nur fehlende Bereiche an. Ein bereits befüllter Bereich wird nicht dupliziert, sondern muss zuerst einzeln gelöscht werden.
- Datenbank-Trigger erzeugen beim Anlegen In-App-Benachrichtigungen und beim Löschen Audit-Einträge. Benachrichtigungen haben im Client kein DELETE-Recht; die Seite entfernt sie über `purge_demo_notifications_office` (alle Konten des angegebenen Büros, ausschließlich IDs des Laufs) mit Trockenlauf und Nachkontrolle. Audit-Einträge bleiben erhalten. Die Rollen-, Büro- und Kontogrenze ist im SQL-Test `supabase/tests/demo_notification_cleanup.sql` beschrieben, in dieser Sitzung aber nicht gegen ein laufendes Backend ausgeführt; die Unit-Tests prüfen Client-Aufruf, Stapelung und Abbruch bei zurückbleibenden Meldungen mit einer Attrappe. Die Zustellunterdrückung hängt an der reservierten Demo-ID-Domain; sie ist mit Unit-Tests und Typprüfung, nicht gegen ein laufendes Backend geprüft.

**Offene Prüfpunkte**

- Vor dem Einsatz in einem produktiven Büro die Testdaten in einem separaten Testbüro anlegen und die bereichsweisen Löschläufe prüfen.
- Die Erkennung ist keine serverseitige Laufakte: Sie zeigt alle Demo-Zeilen des Büros – auch die von Kolleginnen und Kollegen – und verlässt sich auf die reservierte ID-Domain; von Hand angelegte Demo-Zeilen mit normalen IDs werden nicht erkannt. Die Benachrichtigungs-RPC begrenzt den Aufräumweg auf das angemeldete Konto und das angegebene Büro, ersetzt aber keine serverseitige Laufakte. Die Zustellunterdrückung greift nur für Zeilen aus der Testdaten-Seite; von Hand angelegte Demo-Zeilen mit normalen IDs lösen weiterhin echte Zustellungen aus. Der büroweite Weg löscht Meldungen anderer Konten und sollte in einem Testbüro mit mindestens zwei Konten geprüft werden.

### `admin.test-data-collaboration` — Testdaten für das Zusammenspiel Abgeordneter und Mitarbeiter
Legt im Testdaten-Bereich „Zusammenarbeit Büro“ ein durchgehendes Szenario zwischen Abgeordnetem und Büro an: Freigabebrief mit verknüpfter Freigabe-Entscheidung (Freigeben oder Zurückgeben direkt aus der Unterschriftenmappe), Briefing-Zuarbeit, ein inhaltlich gefülltes Briefing zur Freigabe (Anlass, Gesprächspartner, Kernaussagen, erwartete Fragen, Fakten und Unterlagen) für die Prüfung durch den Abgeordneten, eilige Terminanfrage, Jour fixe mit gemischten Rückmeldungen und eine Vorgangs-Übergabe an den Mitarbeiter. Normalfall sind zwei getrennte Rollenträger; ein anderes Abgeordneten-Konto hat Vortritt vor dem anlegenden Konto. Ist das anlegende Konto der einzige Abgeordnete, legt der Bereich im gekennzeichneten Solomodus an: Die Entscheidung wartet auf die Rückmeldung des Mitarbeiters, der Brief erscheint als Selbstfreigabe in der eigenen Unterschriftenmappe, und der Lauf nennt die Kachel, die leer bleibt („Beim Abgeordneten“). Verweigert wird nur, wenn eine der beiden Rollen ganz fehlt; dann entsteht weder Lauf noch Zeile. Angelegt wird immer vom angemeldeten Konto, die Gegenrolle kommt über Teilnahme, Prüferzuweisung, submitted_to_user, Briefing-Zuweisung und next_action_assignee_id hinein. Der Aufräumweg entfernt die Zeilen in umgekehrter Reihenfolge samt Prüferzuweisung, Terminanfrage und trigger-erzeugten In-App-Benachrichtigungen.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `superadmin`
- **Routen:** `/administration?adminSection=security&adminSubSection=testdata`
- **Frontend-Komponenten:** `src/features/test-data/TestDataView.tsx`
- **Services:** `src/features/test-data/catalog.ts`, `src/features/test-data/seed.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `user_tenant_memberships`, `task_decisions`, `task_decision_participants`, `letters`, `letter_collaborators`, `appointments`, `appointment_preparations`, `appointment_requests`, `meetings`, `meeting_participants`, `meeting_agenda_items`, `case_items`
- **Abhängigkeiten:** `admin.test-data`
- **Selbsttests:** `test-data-lifecycle`
- **Unit-Tests:** `src/features/test-data/catalog.test.ts`, `src/features/test-data/seed.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/testdaten.md`

**Nachweise im Quellcode**

- src/features/test-data/catalog.ts
- src/features/test-data/seed.ts
- src/features/test-data/TestDataView.tsx
- src/features/selftest/scenarios/test-data-lifecycle.ts

**Bekannte Einschränkungen**

- Braucht ein aktives Büromitglied mit Rolle „Mitarbeiter“ und einen Abgeordneten. Ist das anlegende Konto der einzige Abgeordnete, bleibt „Beim Abgeordneten“ leer und die Unterschriftenmappe zeigt eine Selbstfreigabe ohne Mappen-Aktionen; fehlt eine der beiden Rollen ganz, werden keine Daten angelegt.
- Das Briefing zur Freigabe wird als Zustand in_review samt Preparation-Inhalt angelegt; die Freigabe oder Rückgabe selbst führt das Szenario nicht aus.
- Das Szenario ist auf zwei Konten ausgelegt: anlegen als Abgeordneter oder Büroleitung, prüfen in der Mitarbeiter- und der Abgeordneten-Sicht; im Solomodus entfällt nur die Warte-Kachel.
- Nicht gegen ein laufendes Backend geprüft; RLS-Rechte, Trigger und die tatsächliche Benachrichtigungsunterdrückung sind nur über Unit-Tests und Typprüfung belegt.

**Offene Prüfpunkte**

- In einem Testbüro mit zwei Konten anlegen, die Kacheln beider Rollen prüfen und den Löschlauf inklusive Briefprüfer und Terminanfrage nachvollziehen. Dabei das Briefing zur Freigabe öffnen, den Inhalt gegenlesen und freigeben oder zurückgeben. Zusätzlich als einziger Abgeordneter anlegen und prüfen, dass Kachel und Erfolgsmeldung die Einschränkung nennen und alle übrigen Kacheln gefüllt sind.

### `admin.feature-catalog` — Funktionskatalog und Inventarisierung
Führt den vollständigen, versionierten Funktionskatalog, gleicht ihn mit Routen, Edge Functions, RPCs und Szenarien ab, erzeugt die Dokumentation und leitet daraus eine Funktionslandkarte mit Bereichen, Bereichskopplungen und Wirkungsketten ab. Zusätzlich entsteht ein Zustandsartefakt aus Statusspalten, CHECK-Constraints, Defaults, INSERT-/UPDATE-Schreibvorgängen, Funktionsparametern und Guard-Triggern der Migrationen. Es wird gegen den Quellcode auf Drift geprüft, mit registrierten TS-Regelmodulen und Client-Schreibvorgängen abgeglichen, um berechnete Befunde (unerreichbar, Sackgasse, nur im Guard, unbelegter Client-Wert) ergänzt und als Katalogansicht mit Zustandsgraph, Guards und Abweichungen angezeigt.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `superadmin`
- **Routen:** `/administration?adminSection=superadmin&adminSubSection=feature-catalog`, `/funktionskatalog`
- **Frontend-Komponenten:** `src/features/feature-catalog/FeatureCatalogView.tsx`, `src/features/feature-catalog/FeatureMap.tsx`, `src/features/feature-catalog/StateMachineView.tsx`, `src/features/feature-catalog/StateMachineGraph.tsx`
- **Services:** `scripts/build-feature-catalog.mjs`, `scripts/build-state-artifact.mjs`, `src/features/feature-catalog/metrics.ts`, `src/features/feature-catalog/map.ts`, `src/features/feature-catalog/stateMachines.ts`, `src/features/feature-catalog/graphLayout.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** —
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/features/feature-catalog/metrics.test.ts`, `src/features/feature-catalog/map.test.ts`, `src/features/feature-catalog/stateMachines.test.ts`, `src/features/feature-catalog/graphLayout.test.ts`, `src/features/feature-catalog/FeatureCatalogView.test.tsx`, `scripts/__tests__/feature-catalog.test.mjs`, `scripts/__tests__/state-artifact.test.mjs`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/features/README.md`, `docs/features/review.md`, `docs/entity-map.md`

**Nachweise im Quellcode**

- src/features/feature-catalog/FeatureCatalogView.tsx
- scripts/build-feature-catalog.mjs
- scripts/build-state-artifact.mjs
- src/features/feature-catalog/inventory
- src/features/feature-catalog/generated/state-machines.json

**Bekannte Einschränkungen**

- Die Landkarte leitet Kanten ausschließlich aus deklarierten `dependsOn`-Bezügen ab und behauptet keine Laufzeitaufrufe.
- Das Zustandsartefakt leitet Übergänge nur aus belegten Schreibvorgängen, Defaults, INSERTs und validierten Funktionsparametern ab; ein vollständiger Automat wird nicht behauptet. Guards liefern geprüfte Werte und blockierte Zustände, aber keine Kontrollfluss-Auswertung.
- Der Abgleich mit TS-Regelmodulen und Client-Schreibvorgängen ist ein Prüfauftrag: Er vergleicht registrierte Quellen und Literale, keine Laufzeitaufrufe und keine dynamischen Statuswerte.

**Offene Prüfpunkte**

- Der Katalog ist so vollständig wie die manuelle Inventarisierung; heuristische Lücken werden im Review-Bericht ausgewiesen.

### `platform.notification-dispatch` — Benachrichtigungs- und Audit-Trigger
Erzeugt Benachrichtigungen, Push-Aufträge und Audit-Einträge aus Datenbankänderungen über zentrale Trigger-Funktionen. Der kombinierte App-/Push-Worker nutzt eine gemeinsame Registrierung, die Entwicklung und Vorschau ausschließt und nur eigene Shell-Caches bereinigt; separate Messaging-Worker bleiben unangetastet. Die Zustelllage je Mandant fasst die Kennzahlen-Sicht notification_delivery_health zusammen (offen, in Zustellung, fehlgeschlagen, Alter der ältesten offenen Zustellung, unbestätigte kritische Meldungen sowie offene und fehlgeschlagene Entscheidungs-E-Mails mit dem Alter der ältesten offenen E-Mail). Beim Verbuchen eines Ergebnisses ist die Versuchskennung in allen drei Wegen Pflicht (zweiter Parameter, kein Vorgabewert); eine leere Kennung wird mit 22023 abgewiesen, sodass ein veralteter oder unvollständiger Aufruf keinen Zustand überschreibt. Push-Titel und -Text gehen bereits gekürzt an die Kanäle: Ohne eigene Wahl zeigt der Sperrbildschirm nur einen neutralen Hinweis (notification_push_text). Die Maskierung von Titel und Text ersetzt ausschließlich diese beiden Spalten der Claim-Rückgabe; Auswahl, Lease, Versuchszähler, Berechtigungsprüfung und die je Versuch gewürfelte Claim-Kennung bleiben unverändert, damit die Worker ihr Ergebnis weiterhin verbuchen können. Ruhezeiten prüft der Zustellpfad vor jedem Versuch über `notification_delivery_verdict` sowie `decision_quiet_hours_active` und `decision_quiet_hours_end_at`; die frühere fachübergreifende Policy samt eigener Hilfsfunktionen ist nicht mehr Teil des Live-Schemas. Der Selbsttest setzt ein Ruhefenster auf der eigenen Einstellung, erwartet Erkennung und ein Ende in der Zukunft und stellt die Einstellung zurück.

- **Kategorie:** technisch
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** teilweise
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/lib/appServiceWorker.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `create_notification`, `handle_task_notifications`, `handle_document_notifications`, `handle_meeting_notifications`, `handle_message_notifications`, `handle_appointment_notifications`, `enqueue_notification_deliveries`, `notification_delivery_is_urgent`, `notification_dispatch_payload`, `request_notification_delivery_dispatch`, `dispatch_notification_deliveries`, `notification_delivery_health_selftest`, `notification_delivery_verdict`, `decision_quiet_hours_active`, `decision_quiet_hours_end_at`, `dispatch_deferred_decision_pushes`, `fail_abandoned_notification_deliveries`, `notification_delivery_cleanup_selftest`, `settle_notification_deliveries`, `notification_delivery_permission_selftest`, `notification_delivery_claim_token_selftest`, `finish_notification_delivery`, `finish_notification_delivery_receipt`, `notification_delivery_token_required_selftest`, `notification_push_text`, `set_notification_privacy_mode`, `notification_privacy_mode_selftest`, `resolve_stale_notification_delivery_receipts`, `notification_delivery_receipt_resolution_selftest`, `notification_delivery_receipt_token_selftest`, `notify_push_on_insert`, `audit_contact_field_updates`, `audit_letter_changes`, `audit_user_role_changes`, `audit_document_deletion`, `audit_gdpr_request_changes`, `notify_leave_request_changes`, `leave_request_decider_allowed`
- **Tabellen:** `notifications`, `notification_deliveries`, `notification_delivery_health`, `user_notification_privacy`, `audit_log_entries`, `push_subscriptions`
- **Abhängigkeiten:** —
- **Selbsttests:** `security-hardening`, `notification-inbox`
- **Unit-Tests:** `src/lib/appServiceWorker.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/legacy/migrations
- supabase/legacy/migrations/20261128304800_notification_finish_token_required.sql
- supabase/legacy/migrations/20261128304900_notification_finish_token_selftests.sql
- supabase/legacy/migrations/20261128305000_notification_finish_token_selftest.sql
- supabase/migrations/20261130110000_live_schema_baseline.sql
- src/features/selftest/scenarios/notification-inbox.ts
- supabase/functions/_shared/security.ts

**Bekannte Einschränkungen**

- Reine Querschnittsfunktion; den zugehörigen Fachfunktionen untergeordnet, kein eigenständiger Fachumfang.

**Offene Prüfpunkte**

- Die Liste der Trigger ist exemplarisch und nicht vollständig aus allen 881 Migrationen rekonstruiert.

### `platform.notification-delivery-legacy-policy` — Frühere fachübergreifende Zustellrichtlinie (ersetzt)
Die frühere Policy mit personenweiter Ruhezeitauflösung, eigener Kritisch-Liste und eigenem Nachhol-Lauf ist nicht mehr Teil des Live-Schemas. Ruhezeiten prüft heute `notification_delivery_verdict` über `decision_quiet_hours_active` und `decision_quiet_hours_end_at`; die alten Funktionen stehen nur noch in supabase/legacy/migrations und werden nicht mehr aufgerufen.

- **Kategorie:** technisch
- **Implementierung:** entfernt
- **Einbindung:** systemseitig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `notification_delivery_mode`, `notification_delivery_policy_selftest`, `notification_delivery_type_is_critical`, `notification_push_allowed`, `notification_quiet_hours_active`, `notification_quiet_hours_end_at`, `notification_quiet_hours_window`
- **Tabellen:** —
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128305300_notification_delivery_policy.sql
- supabase/legacy/migrations/20261128305400_notification_delivery_policy_selftest.sql

**Bekannte Einschränkungen**

- Nur historischer Nachweis: Die Funktionen sind im Live-Schema nicht vorhanden und dürfen nicht als verfügbar gelten.

**Offene Prüfpunkte**

- Eine Reaktivierung müsste bewusst per Migration erfolgen und gegen den aktuellen Zustellpfad abgeglichen werden; der Selbsttest delivery-policy prüft bereits den heutigen Pfad.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
