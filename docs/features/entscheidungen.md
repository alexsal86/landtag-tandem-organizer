# Entscheidungen

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/entscheidungen.json`). Nicht von Hand bearbeiten._

**Zweck:** Entscheidungen vorbereiten, Teilnehmende abstimmen lassen, Antworten und Kommentare führen, erinnern und archivieren.

## Kennzahlen

- Funktionen: **37** in **19** Unterbereichen
- implementiert: **36**, teilweise: **0**, deaktiviert: **1**, potenziell verwaist: **0**
- ohne zugeordneten Test: **1**
- ohne Dokumentationsverweis: **5**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `decisions.vote` Abstimmen | Abstimmung | fachlich | implementiert | UI | Selbsttest |
| `decisions.change-vote` Antwort ändern und Verlauf einsehen | Abstimmung | fachlich | implementiert | UI | Selbsttest |
| `decisions.outcome-rules` Beschlussermittlung für alle Antwortoptionen und Regeln | Abstimmung | fachlich | implementiert | UI | Selbsttest |
| `decisions.phase-model` Einheitliches Statusmodell mit Beschluss und Umsetzung | Abstimmung | fachlich | implementiert | UI | Selbsttest |
| `decisions.comments` Kommentare und Reaktionen | Abstimmung | fachlich | implementiert | UI | Selbsttest |
| `decisions.withdraw-vote` Votum zurücknehmen | Abstimmung | fachlich | implementiert | UI | Selbsttest |
| `decisions.attachments` Anhänge an Entscheidungen | Anlegen | fachlich | implementiert | UI | teilweise |
| `decisions.create` Entscheidung anlegen | Anlegen | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.archive` Entscheidungen archivieren, löschen und aufbewahren | Archiv | automatisiert | implementiert | systemseitig | Selbsttest |
| `decisions.lifecycle-audit` Lebenszyklus-Audit für Entscheidungen | Archiv | automatisiert | implementiert | systemseitig | Selbsttest |
| `decisions.edit-transaction` Entscheidung bearbeiten mit Teilnehmerverwaltung als Transaktion | Bearbeiten | fachlich | implementiert | UI | Selbsttest |
| `decisions.email` Entscheidungs-E-Mails | Benachrichtigung | integration | implementiert | rollenabhängig | kein Test |
| `decisions.register` Parlamentarisches Beschlussregister | Beschlussregister | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.token-security` Antwortlinks absichern | Einladungen | fachlich | implementiert | UI | Selbsttest |
| `decisions.remind` Offene Entscheidungen anmahnen | Erinnerungen | fachlich | implementiert | UI | teilweise |
| `decisions.follow-ups` Folgeaktionen für Aufgaben, Briefe und Termine | Folgeaktionen | fachlich | implementiert | UI | Selbsttest |
| `decisions.fraktion-procedures` Fraktionsbeschluss, Mitzeichnung und fachliche Freigabe | Fraktionsverfahren | fachlich | deaktiviert | UI | Integrationstest |
| `decisions.matrix` Entscheidungen über Matrix beantworten | Integration | integration | implementiert | systemseitig | Selbsttest |
| `decisions.comment-mentions` Direkte Erwähnungen | Kommentare | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.result-summary` Aggregierte Antwortzahlen im Ergebnis | Meldungen | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.digest-items` Aufklappbarer Digest mit Einzelmeldungen | Meldungen | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.notification-email` Entscheidungs-Meldungen per E-Mail | Meldungen | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.deadline-reminders` Frist-Erinnerungen vor Ablauf | Meldungen | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.creator-deadline-warnings` Fristwarnungen für den Ersteller | Meldungen | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.notification-digest` Gebündelte Entscheidungs-Meldungen | Meldungen | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.inbox-hygiene` Inbox-Hygiene für Entscheidungs-Meldungen | Meldungen | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.notification-actions` Meldungen bedienbar machen | Meldungen | fachlich | implementiert | UI | Selbsttest |
| `decisions.daily-digest` Optionaler Tagesüberblick | Meldungen | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.delivery-preferences` Persönliche Zustellfrequenz und Ruhezeiten | Meldungen | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.notification-metrics` Wirkung der Entscheidungs-Meldungen messen | Meldungen | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.security-boundaries` Mandantengrenzen, RLS, RPC- und Storage-Rechte prüfen | Regeln | fachlich | implementiert | UI | Selbsttest |
| `decisions.server-rules` Serverseitige Entscheidungsregeln | Regeln | fachlich | implementiert | UI | Selbsttest |
| `decisions.tenant-scope` Explizite Mandantenauswahl für Entscheidungen | Sicherheit | fachlich | implementiert | UI | Unit-Test |
| `decisions.participants` Teilnehmende und Antwort-Token verwalten | Teilnehmende | fachlich | implementiert | rollenabhängig | Selbsttest |
| `decisions.search-pagination` Serverseitige Suche und Cursor-Pagination | Übersicht | fachlich | implementiert | UI | Selbsttest |
| `decisions.typed-references` Typisierte Verknüpfungen zu Briefen und Terminen | Verknüpfungen | fachlich | implementiert | UI | Selbsttest |
| `decisions.outbox-hardening` Outbox gegen Ereignisverlust und Doppelversand härten | Zustellung | fachlich | implementiert | UI | Selbsttest |

## Unterbereiche

- Anlegen
- Teilnehmende
- Abstimmung
- Folgeaktionen
- Verknüpfungen
- Bearbeiten
- Regeln
- Meldungen
- Zustellung
- Kommentare
- Erinnerungen
- Archiv
- Benachrichtigung
- Einladungen
- Integration
- Sicherheit
- Übersicht
- Fraktionsverfahren
- Beschlussregister

## Rollen

`abgeordneter`, `bueroleitung`, `mitarbeiter`, `oeffentlich`, `superadmin`, `admin`, `system`, `fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`

## Datenbanktabellen

`appointment_requests`, `appointments`, `audit_log_entries`, `case_items`, `dashboard_decision_nudges`, `decision_archive_settings`, `decision_daily_digest_deliveries`, `decision_deadline_reminders`, `decision_email_templates`, `decision_follow_up_effects`, `decision_follow_up_jobs`, `decision_invitation_dispatches`, `decision_matrix_messages`, `decision_notification_email_dispatches`, `decision_notification_preferences`, `decision_notification_trigger_errors`, `deputy_dashboard_item_nudges`, `email_logs`, `employee_meeting_requests`, `fraktion_arbeitskreis_verknuepfungen`, `fraktion_arbeitskreis_zustaendigkeiten`, `fraktion_berater_runden`, `fraktion_berater_vorgaenge`, `fraktion_decision_task_adoptions`, `fraktion_decision_umsetzung`, `fraktion_exchange_packages`, `leave_requests`, `letters`, `meeting_protocol_details`, `meetings`, `notification_deliveries`, `notification_delivery_health`, `notification_types`, `notifications`, `press_releases`, `profiles`, `social_content_items`, `task_decision_attachments`, `task_decision_comment_reactions`, `task_decision_comments`, `task_decision_participants`, `task_decision_response_history`, `task_decision_responses`, `task_decision_topics`, `task_decision_vote_effects`, `task_decisions`, `tasks`, `tenant_notification_settings`, `user_notification_settings`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `access-boundaries` | Zugriffsschutz (Bürogrenzen und Entscheiderrolle) | 2 | 14 | — |
| `decision-lifecycle` | Entscheidungs-Lifecycle (active → open → archived) | 17 | 23 | — |
| `fraktion-startseite` | Rollenabhängige operative Fraktionsstartseite | 5 | 5 | — |
| `letter-lifecycle` | Brief-Lifecycle (Entwurf → Prüfung → Freigabe → Archiv und Folgeaufgabe) | 6 | 5 | — |
| `notification-inbox` | Benachrichtigungs-Inbox (Erzeugen, Gelesen-Markieren, Zurücksetzen und Zugriffsgrenze) | 6 | 26 | — |
| `task-lifecycle` | Aufgaben-Lifecycle (Zuweisung → Frist → Entscheidung → Jour fixe → erledigt) | 6 | 8 | — |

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
| `fraktion-startseite` | `rollenlayout` | Rollenlayouts | logic | — |
| `fraktion-startseite` | `registerauswahl` | Mitzeichnungen, Beschlüsse und Folgeaufgaben | logic | — |
| `fraktion-startseite` | `arbeitskreise-und-wiedervorlagen` | Fristen, Zuständigkeiten und Wiedervorlagen | logic | — |
| `fraktion-startseite` | `kennzahlen` | Kennzahlen ohne zweite Engine | logic | — |
| `fraktion-startseite` | `beschlussregister` | Vollständige Registerprojektion und Umsetzung | logic | — |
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

### `fraktion-startseite`

1. Geschäftsführung, Beratung, Verwaltung und Mitglied erhalten unterschiedliche, stabile Reihenfolgen.
2. Offene Mitzeichnungen sind eigene, unbeantwortete, laufende Verfahren mit nicht abgelaufener Frist.
3. Fristen, Zuständigkeiten und Wiedervorlagen respektieren den Rollen- und Personenbezug; Erledigtes entfällt.
4. Folgeaufgaben stammen aus entschiedenen Beschlüssen des Registers, nicht aus einer zweiten Liste.
5. Die Startseite kennt keinen Bereich für interne Büroaktivitäten.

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

### `task-lifecycle`

1. Status-Registry führt die fünf Kernstatus
2. Dokument hängt an der Aufgabe, bleibt auf eigene Aufgaben beschränkt und lässt sich wieder lösen
3. Unteraufgaben tragen parent_task_id, erscheinen nicht als eigene Hauptaufgabe und treiben den Fortschritt auf 50 bzw. 100 Prozent
4. Fristen werden nach Berliner Tagen gruppiert; Verwerfen löscht nur die Frist und Rückgängig stellt sie wieder her
5. Abschluss setzt completed_at, Wiederöffnen entfernt es
6. Wiederholungsregel legt beim Abschluss genau eine Folgeaufgabe an
7. Votum zu einer verknüpften Entscheidung holt den Ball zurück und erzeugt die Folgeaufgabe genau einmal
8. Rücknahme des Votums gibt Ball, nächsten Schritt und Frist zurück und entfernt den Votum-Eintrag; eine weitergelaufene Aufgabe bleibt stehen und wird nur vermerkt

## Funktionsdetails

### `decisions.create` — Entscheidung anlegen
Erstellt eine Entscheidung mit Optionen, Frist, Teilnehmenden, Anhängen und Bezug zu Aufgabe, Vorgang oder Meeting. Die Anfrage an Teilnehmende entsteht per Trigger im Mandanten der Entscheidung. E-Mail-Einladungen laufen über eine serverseitige Outbox, die auch später hinzugefügte Teilnehmende erfasst.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/decisions`
- **Frontend-Komponenten:** `src/components/task-decisions`
- **Services:** —
- **Hooks:** `src/hooks/useMyWorkDecisionsData.ts`, `src/hooks/useDefaultDecisionSettings.ts`
- **Edge Functions:** `send-decision-email`, `dispatch-decision-invitations`
- **Datenbankfunktionen:** `create_work_decision`, `decision_notification_selftest`, `decision_invitation_dispatch_selftest`, `decision_lifecycle_notification_selftest`, `decision_notification_actions_selftest`, `respond_to_decision`, `request_decision_email_invites`, `enqueue_decision_invitation_dispatch`, `claim_decision_invitation_dispatches`, `finish_decision_invitation_dispatch`
- **Tabellen:** `task_decisions`, `task_decision_participants`, `task_decision_topics`, `task_decision_attachments`, `decision_invitation_dispatches`
- **Abhängigkeiten:** —
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/my-work-decisions-button-flowchart.md`, `docs/decision-notifications.md`, `docs/decision-invitation-dispatch.md`, `docs/decision-lifecycle-notifications.md`, `docs/decision-notification-actions.md`

**Nachweise im Quellcode**

- src/features/selftest/scenarios/decision-lifecycle.ts
- supabase/legacy/migrations/20261128210000_decision_notification_tenant.sql
- supabase/legacy/migrations/20261128213000_decision_notification_trigger_safety.sql
- supabase/legacy/migrations/20261128215000_decision_invitation_dispatch.sql
- supabase/legacy/migrations/20261128217000_decision_lifecycle_notifications.sql
- supabase/legacy/migrations/20261128218000_decision_lifecycle_notification_selftest.sql

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `decisions.participants` — Teilnehmende und Antwort-Token verwalten
Bestimmt den Teilnehmerkreis, erzeugt eindeutige Antwort-Token und schützt den Zugriff auf die Antwortseite. Der Antwortlink wählt eine Option nur vor; gespeichert wird sie erst nach bewusster Bestätigung der Person, damit Link-Scanner kein Votum auslösen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `oeffentlich`, `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/decision-response/:participantId`
- **Frontend-Komponenten:** `src/pages/DecisionResponse.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `process-decision-response`
- **Datenbankfunktionen:** `generate_decision_participant_token`, `set_decision_participant_token`, `can_access_decision`, `user_can_access_task_decision`
- **Tabellen:** `task_decision_participants`, `task_decisions`
- **Abhängigkeiten:** `decisions.create`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** `src/features/decisions/emailVoteIntent.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-vote-write-path.md`

**Nachweise im Quellcode**

- src/pages/DecisionResponse.tsx
- supabase/functions/process-decision-response/index.ts
- src/features/decisions/emailVoteIntent.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `decisions.vote` — Abstimmen
Nimmt die konfigurierte Antwortoption an, protokolliert sie und stößt Aufgabenfolgen an. Detailansicht, Schnellabstimmung, E-Mail-Link und Matrix nutzen denselben serverseitigen Weg (decision_response_record); Status, Antwortfrist, Option, Kommentarpflicht, Teilnahme und Mitgliedschaft prüft die Datenbank. Der Schreibvorgang sperrt Entscheidung und Teilnehmerzeile exklusiv (FOR UPDATE; die Phase- und Ergebnis-Trigger aktualisieren die Entscheidung in derselben Transaktion), ein partieller Unique-Index erlaubt genau eine Wurzelantwort je Person, und eine identische Wiederholung schreibt nichts (idempotent). Zustimmende Antwortoptionen (Beschlusswert accept) heben in Dashboard, Entscheidungsseite und Details Schrift und Border in der grünen Zusage-Farbe hervor; der Hintergrund füllt sich erst beim Hover, und den Ring erhält ausschließlich die ausdrücklich empfohlene Antwort, während empfohlene Ablehnungen und Rückfragen ihre eigene Antwortfarbe behalten.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/task-decisions/TaskDecisionResponse.tsx`, `src/components/my-work/tasks/workspace/TaskStafetteWorkspace.tsx`, `src/components/my-work/decisions/MyWorkDecisionCard.tsx`
- **Services:** —
- **Hooks:** `src/components/task-decisions/hooks/useDecisionActions.ts`, `src/components/my-work/decisions/hooks/useDecisionActions.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `decision_response_record`, `respond_to_decision`, `respond_to_decision_with_token`, `decision_response_write_path_selftest`, `log_decision_response_change`, `return_task_ball_after_vote`, `decision_vote_idempotency_selftest`, `guard_decision_response_identity`
- **Tabellen:** `task_decision_responses`, `task_decision_participants`, `tasks`
- **Abhängigkeiten:** `decisions.participants`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-decision-concurrency.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-vote-write-path.md`, `docs/decision-lock-ordering.md`

**Nachweise im Quellcode**

- src/pages/DecisionResponse.tsx
- src/hooks/useDecisionRefreshScheduler.ts
- src/components/task-decisions/TaskDecisionResponse.tsx
- src/components/my-work/tasks/workspace/TaskStafetteWorkspace.tsx
- src/components/my-work/decisions/MyWorkDecisionCard.tsx
- src/components/task-decisions/hooks/useDecisionActions.ts
- src/components/my-work/decisions/hooks/useDecisionActions.ts
- supabase/functions/process-decision-response/index.ts
- supabase/functions/matrix-decision-handler/index.ts
- supabase/migrations/20261202010000_decision_single_vote_write_path.sql
- supabase/migrations/20261202050000_decision_vote_idempotency.sql
- supabase/migrations/20261202310000_decision_lock_ordering.sql
- src/components/task-decisions/recommendationStyle.ts

**Bekannte Einschränkungen**

- Geprüft ist der gemeinsame Schreibweg über den Selbsttest (beide Eintrittspunkte, Options- und Kommentarpflicht, Ersteller-Sperre, geschlossene Entscheidung). Echte E-Mail- und Matrix-Zustellung sowie Klicks in der Oberfläche sind nicht ausgeführt.
- Der parallele Test scripts/test-decision-concurrency.mjs braucht eine echte PostgreSQL-Datenbank mit allen Migrationen; in dieser Umgebung ist keine Datenbank verfügbar, daher nicht ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `decisions.follow-ups` — Folgeaktionen für Aufgaben, Briefe und Termine
Wendet die fachlichen Folgen einer Stimme serverseitig und kanalunabhängig an: Aufgabenfolge per bestehendem Trigger, Brieffreigabe (approved, genau eine Versandaufgabe, Benachrichtigung) und Briefrückgabe (revision_requested, genau eine Überarbeitungsaufgabe) sowie die einmalige Terminanlage bei einer Terminanfrage. decision_follow_up_effects macht die Folgen idempotent, sodass Wiederholungen und Antwortwechsel keine doppelten Aufgaben oder Termine erzeugen; die Oberfläche stößt keine Folgen mehr selbst an. Fehlgeschlagene Folgen werden je Entscheidung und Art in decision_follow_up_jobs festgehalten, mit der Sperrreihenfolge Entscheidung-vor-Auftrag und Backoff wiederholt, nach max_attempts als fehlgeschlagen sichtbar und können vom Ersteller oder der Büroleitung manuell neu gestartet werden. Der Processor sperrt nie einen Auftrag vor seiner Entscheidung, weil der Antwort-Trigger die Entscheidung hält und den Auftrag nach der Briefaktion auflöst.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `decision_apply_follow_ups`, `decision_letter_follow_up`, `decision_appointment_follow_up`, `decision_follow_up_apply_once`, `decision_follow_up_enqueue_failure`, `decision_follow_up_resolve`, `decision_follow_up_process_job`, `process_decision_follow_up_jobs`, `retry_decision_follow_up`, `get_decision_follow_up_jobs`, `get_decision_follow_up_failures`, `record_letter_approval`, `decision_follow_ups_selftest`, `decision_follow_up_retry_selftest`
- **Tabellen:** `task_decisions`, `task_decision_responses`, `decision_follow_up_effects`, `decision_follow_up_jobs`, `letters`, `tasks`, `appointments`
- **Abhängigkeiten:** `decisions.vote`, `decisions.email`
- **Selbsttests:** `decision-lifecycle`, `letter-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-decision-concurrency.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-follow-ups.md`, `docs/decision-lock-ordering.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202060000_decision_follow_ups.sql
- supabase/migrations/20261202290000_decision_follow_up_retries.sql
- supabase/migrations/20261202310000_decision_lock_ordering.sql
- src/components/task-decisions/TaskDecisionResponse.tsx
- src/components/task-decisions/DecisionFollowUpStatus.tsx
- src/features/decisions/api.ts
- docs/decision-follow-ups.md

**Bekannte Einschränkungen**

- Geprüft ist die Folge-Logik über die Selbsttests (Terminanlage, Brieffreigabe, Wiederholung, Antwortwechsel sowie Fehlerfesthaltung, Backoff, Endstatus und manueller Neustart). Die Migrationen liefen gegen keine Datenbank; der pg_cron-Lauf, echter Mail-/Matrix-Versand und Klicks in der Oberfläche sind nicht ausgeführt.
- Der parallele Test scripts/test-decision-concurrency.mjs prüft Antwort-Trigger und Processor mit echten Verbindungen, benötigt aber eine PostgreSQL-Datenbank mit allen Migrationen; in dieser Umgebung nicht ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `decisions.typed-references` — Typisierte Verknüpfungen zu Briefen und Terminen
Ersetzt die Textmarker in Entscheidungsbeschreibungen durch typisierte Spalten: task_decisions.letter_id verweist auf den freizugebenden Brief, appointment_request_title/start/location/requester/target_user und appointment_id beschreiben die Terminanfrage, appointments.task_decision_id verweist zurück. Fremdschlüssel, Unique-Index und Trigger-Guards prüfen den Mandanten bei jedem Schreibzugriff; die Folgeaktionslogik und die Meine-Arbeit-Sicht lesen nur noch diese Spalten. Der Altbestand wird aus den bisherigen Markern übernommen und die Markerzeilen werden entfernt.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `decision_typed_references_selftest`, `get_my_work_decisions`, `decision_letter_follow_up`, `decision_appointment_follow_up`, `decision_try_uuid`, `decision_try_timestamptz`
- **Tabellen:** `task_decisions`, `appointments`, `letters`
- **Abhängigkeiten:** —
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-typed-references.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202070000_decision_typed_references.sql
- src/utils/letterWorkflowActions.ts
- docs/decision-typed-references.md

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `decisions.edit-transaction` — Entscheidung bearbeiten mit Teilnehmerverwaltung als Transaktion
Bearbeitet Kopfdaten (Titel, Beschreibung, Antwortfrist, Sichtbarkeit) und die Teilnehmerliste in einem Datenbankaufruf. edit_decision sperrt die Entscheidung, prüft Mandant und Bearbeitungsrecht (Ersteller oder Büroleitung), validiert Titel, Frist und Sichtbarkeit und wendet den Teilnehmer-Diff an; jeder Fehler rollt alle Änderungen zurück. Neue Teilnehmende müssen aktive Mitglieder des Büros sein. Bereits abgegebene Stimmen sind bindend: Wer abgestimmt hat, kann weder über die Bearbeitung noch einzeln entfernt werden, und ein Trigger guard_decision_participant_removal sichert die Regel gegen direkte DELETEs ab. add_decision_participants und remove_decision_participant sind die einzigen weiteren Teilnehmerpfade.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `edit_decision`, `edit_decision_selftest`, `add_decision_participants`, `remove_decision_participant`, `decision_editable_for_actor`
- **Tabellen:** `task_decisions`, `task_decision_participants`, `task_decision_responses`
- **Abhängigkeiten:** `decisions.server-rules`, `decisions.vote`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-edit-transaction.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202090000_decision_edit_transaction.sql
- supabase/migrations/20261202930000_decision_edit_selftest_voter_removal.sql
- src/components/task-decisions/DecisionEditDialog.tsx
- src/components/my-work/decisions/hooks/useDecisionActions.ts
- docs/decision-edit-transaction.md

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `decisions.server-rules` — Serverseitige Entscheidungsregeln
Prüft Fristen, zulässige Statusübergänge und die Stabilität der Antwortoptionen in der Datenbank. Stimmen nach Ablauf von response_deadline lehnt decision_response_record für alle Kanäle ab; Statuswechsel laufen ausschließlich über set_decision_status (Ersteller oder Büroleitung, feste Übergangstabelle, Archivierungsfelder), die derselbe Trigger auch bei direkten UPDATEs durchsetzt; response_options sind gesperrt, sobald jemand geantwortet hat.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `set_decision_status`, `decision_status_transition_allowed`, `decision_response_record`, `guard_decision_status_transition`, `guard_decision_response_options`, `decision_server_rules_selftest`
- **Tabellen:** `task_decisions`, `task_decision_responses`, `task_decision_participants`
- **Abhängigkeiten:** `decisions.vote`, `decisions.archive`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-server-rules.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202040000_decision_server_side_rules.sql
- src/components/task-decisions/TaskDecisionDetails.tsx
- src/components/task-decisions/hooks/useDecisionActions.ts
- src/components/my-work/decisions/hooks/useDecisionActions.ts
- src/hooks/useDeadlineActions.ts
- src/pages/DecisionResponse.tsx

**Bekannte Einschränkungen**

- Geprüft ist die Regel-Logik über den Selbsttest (Frist über beide Eintrittspunkte, Fristverlängerung, Optionensperre, Statusübergänge, Berechtigung). Die Migration lief gegen keine Datenbank, und Klicks in der Oberfläche sind nicht ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `decisions.withdraw-vote` — Votum zurücknehmen
Nimmt die eigene Antwort samt ihrer Aufgabenwirkung zurück: Ball, nächster Schritt und Frist kehren auf den Stand vor dem Votum zurück, solange die Aufgabe unverändert ist; eine weitergelaufene Aufgabe erhält nur einen Rücknahme-Vermerk. Nach dem verbindlichen Beschluss (decided_at) und nach Ablauf der Antwortfrist ist die Rücknahme gesperrt. Hat das eigene Votum bereits eine fachliche Folgeaktion ausgelöst (Brieffreigabe, Briefrückgabe oder Terminanlage in decision_follow_up_effects), wird sie abgewiesen und auf den Brief- bzw. Terminbereich verwiesen, damit Freigabe, Versand-/Überarbeitungsaufgabe oder Termin nicht stillschweigend verschwinden. Die Rücknahme läuft ausschließlich über den RPC; die bisherige Implementierung ist als withdraw_decision_response_internal nur für die Service-Rolle erreichbar.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/dashboard/DashboardDecisionsWidget.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `withdraw_decision_response`, `withdraw_decision_response_internal`, `decision_vote_revision_selftest`
- **Tabellen:** `task_decision_responses`, `task_decision_vote_effects`, `task_decision_participants`, `decision_follow_up_effects`, `tasks`
- **Abhängigkeiten:** `decisions.vote`
- **Selbsttests:** `decision-lifecycle`, `task-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-decision-concurrency.mjs`
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/dashboard/DashboardDecisionsWidget.tsx
- supabase/legacy/migrations/20261128090001_decision_vote_withdrawal_snapshot.sql
- supabase/migrations/20261202200000_decision_vote_revision_guards.sql
- supabase/migrations/20261202310000_decision_lock_ordering.sql
- docs/decision-vote-revision.md
- docs/decision-lock-ordering.md

**Bekannte Einschränkungen**

- Die Zustellung der Votum-Benachrichtigung lässt sich nicht zurückholen; die Rücknahme berührt sie nicht, weil sie zum Votum gehört hat.
- Die Rücknahme sperrt seit 20261202290000 Entscheidung, Teilnahme und Aufgabe vor dem internen Effektpfad. Der parallele Test gegen eine echte PostgreSQL-Datenbank ist in dieser Umgebung nicht ausgeführt.
- Ein Votum aus der Zeit vor dem Snapshot (Migration 20261128090000) hat keinen gespeicherten Vorher-Zustand; seine Rücknahme vermerkt das im Verlauf und lässt den Ball beim Büro.
- Bereits ausgelöste Brief- oder Terminfolgen werden nicht automatisch zurückgenommen; die Rücknahme wird dann abgewiesen. Der Selbsttest prüft das mit einem Effekt-Eintrag, nicht mit echten Briefen oder Terminen.

**Offene Prüfpunkte**

- Keine.

### `decisions.change-vote` — Antwort ändern und Verlauf einsehen
Erlaubt die Änderung einer abgegebenen Antwort und hält die Antwort-Historie revisionsfähig fest. Die Änderung ist gesperrt, sobald der verbindliche Beschluss gefasst ist (decided_at), die Antwortfrist abgelaufen ist oder das eigene Votum bereits eine Folgeaktion ausgelöst hat (Brieffreigabe, Briefrückgabe, Terminanlage). Der Guard greift unabhängig vom Aufrufer; die Meldung verweist auf den Brief- bzw. Terminbereich, statt Folgen stillschweigend zu ändern.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `check_archive_after_creator_response`
- **Tabellen:** `task_decision_responses`, `task_decision_response_history`
- **Abhängigkeiten:** `decisions.vote`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-decision-concurrency.mjs`
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/pages/DecisionResponse.tsx
- supabase/migrations/20261202200000_decision_vote_revision_guards.sql
- supabase/migrations/20261202310000_decision_lock_ordering.sql
- docs/decision-vote-revision.md
- docs/decision-lock-ordering.md

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Die Änderung ist im Szenario über den Schritt vote-revision als eigener Prüfschritt abgedeckt (Sperre nach Folgeaktion und nach Beschluss).

### `decisions.comments` — Kommentare und Reaktionen
Ermöglicht Kommentare zu Entscheidungen, Antworten auf Kommentare und Emoji-Reaktionen. Ersteller-Antworten auf Antworten und Rückfragen im Antwort-Thread laufen ausschließlich über set_decision_creator_response (nur der Ersteller) und reply_to_decision_response (Teilnehmende, eigene Rückfrage); die Oberflächen schreiben die Antworttabelle nicht mehr direkt. Kommentar- und Reaktionsmeldungen entstehen per Trigger im Mandanten der Entscheidung; eine direkte Antwort meldet sich gezielt beim Elternautor statt als allgemeine Kommentarmeldung. Je Empfänger, Kommentar und Emoji höchstens eine Reaktionsmeldung in fünf Minuten, und Meldungsfehler rollen den Kommentar nicht zurück. Offene Rückfragen (Antworttyp „Rückfrage“ ohne Erstellerantwort) und Erwähnungen in Kommentaren, die ausdrücklich eine Frage stellen und noch unbeantwortet sind, erscheinen je Entscheidung einmal in „Heute zuerst“ – gesucht in allen für mich sichtbaren, nicht archivierten Entscheidungen, auch bereits beantworteten; reine Erwähnungen und ungelesene Meldungen werden nicht zur Aufgabe.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/task-decisions/TaskDecisionDetails.tsx`, `src/components/task-decisions/DecisionSidebar.tsx`, `src/components/my-work/decisions/MyWorkDecisionSidebar.tsx`
- **Services:** —
- **Hooks:** `src/hooks/useDecisionComments.ts`, `src/components/my-work/useTodayPriorityQuestionMentions.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `set_decision_creator_response`, `reply_to_decision_response`, `decision_discussion_write_path_selftest`
- **Tabellen:** `task_decision_comments`, `task_decision_comment_reactions`, `task_decision_responses`
- **Abhängigkeiten:** `decisions.create`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** `src/features/decisions/todayQuestions.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/task-decision-reactions-rollout.md`, `docs/emoji-reactions-dod-v1.md`, `docs/decision-notifications.md`

**Nachweise im Quellcode**

- src/hooks/useDecisionComments.ts
- src/features/decisions/todayQuestions.ts
- src/features/decisions/todayQuestions.test.ts
- src/components/task-decisions/TaskDecisionDetails.tsx
- src/components/task-decisions/DecisionSidebar.tsx
- src/components/my-work/decisions/MyWorkDecisionSidebar.tsx
- supabase/legacy/migrations/20261128210000_decision_notification_tenant.sql
- supabase/legacy/migrations/20261128213000_decision_notification_trigger_safety.sql
- supabase/legacy/migrations/20261128217000_decision_lifecycle_notifications.sql
- supabase/migrations/20261202020000_decision_response_discussion_write_path.sql

**Bekannte Einschränkungen**

- Geprüft sind Anlegen, Antwort, Reaktion samt Emoji-Allowlist, Entfernen, die Fünf-Minuten-Sperre samt Ablauf, der Ausschluss von Nicht-Mitgliedern sowie Ersteller-Antwort und Rückfragen über den serverseitigen Antwortweg. Das Bearbeiten eigener Kommentare und die Sichtbarkeitsgrenze für Nicht-Beteiligte haben keinen Schritt; die Oberflächenklicks selbst sind nicht ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `decisions.notification-digest` — Gebündelte Entscheidungs-Meldungen
Fasst offene Kommentar-, Antwort- und Reaktionsmeldungen sowie Ergebnismeldungen für Teilnehmende je Empfänger und Entscheidung nach einem mandantenweit konfigurierbaren Intervall zu einer Digest-Meldung zusammen. Der Ersteller erhält sein Ergebnis sofort; Frist- und Rückzugsmeldungen bleiben sofort. Ersetzte Einzelmeldungen werden als gelesen und ersetzt markiert; Push geht nur für den Digest raus. Das Reaktionsfenster ist ebenfalls je Mandant einstellbar.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `flush_decision_notification_digests`, `set_decision_notification_timing`, `decision_digest_selftest`
- **Tabellen:** `notifications`, `notification_types`, `tenant_notification_settings`
- **Abhängigkeiten:** `decisions.comments`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-notification-digest.md`

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128219000_decision_notification_digest.sql
- supabase/legacy/migrations/20261128220000_decision_notification_digest_selftest.sql
- src/features/selftest/scenarios/decision-lifecycle.ts

**Bekannte Einschränkungen**

- Nicht geprüft: echter Cron-Lauf, tatsächlicher Push-Versand, parallele Flush-Läufe und eine Oberfläche für die Mandanteneinstellung. Die Einstellung ist derzeit nur über set_decision_notification_timing erreichbar. Der Ersteller erhält kein Ergebnis-Digest; Frist und Rückzug werden bewusst nicht gebündelt.

**Offene Prüfpunkte**

- Keine.

### `decisions.daily-digest` — Optionaler Tagesüberblick
Freiwilliger morgendlicher Überblick über alle offenen Entscheidungen einer Person. Einmal je Berliner Kalendertag, unabhängig vom lokalen 15-Minuten-Digest, mit Ruhezeiten und Abschalter. Zusätzlich nimmt er selbst erstellte Entscheidungen mit unbeantworteten Rückfragen auf und nennt deren Anzahl samt Alter der ältesten Rückfrage mit der Bitte um Antwort.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `dispatch_decision_daily_digests`, `set_decision_daily_digest`, `decision_daily_digest_selftest`, `decision_open_question_stats`, `decision_question_age_label`
- **Tabellen:** `decision_notification_preferences`, `decision_daily_digest_deliveries`, `task_decisions`, `task_decision_participants`, `task_decision_responses`
- **Abhängigkeiten:** `decisions.notification-digest`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-daily-digest.md`

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128240000_decision_daily_digest.sql
- supabase/legacy/migrations/20261128241000_decision_daily_digest_selftest.sql
- supabase/legacy/migrations/20261128250000_decision_open_question_reminders.sql
- supabase/legacy/migrations/20261128251000_decision_open_question_reminders_selftest.sql
- src/components/notifications/NotificationSettings.tsx
- src/features/selftest/scenarios/decision-lifecycle.ts

**Bekannte Einschränkungen**

- Nicht geprüft: echter Cron-Lauf, Push-Versand, Browserdarstellung und Ruhezeiten über das gesamte Morgenfenster.

**Offene Prüfpunkte**

- Keine.

### `decisions.inbox-hygiene` — Inbox-Hygiene für Entscheidungs-Meldungen
Öffnen oder Beantworten markiert die Anfrage-Meldungen genau dieser Entscheidung als gelesen. Beim Archivieren verfallen offene Anfrage-, Erinnerungs-, Digest-, Kommentar-, Antwort-, Reaktions- und Erwähnungsmeldungen; Ergebnis und Rückzug bleiben erhalten.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `mark_decision_request_notifications_read`, `expire_decision_notifications`, `decision_inbox_hygiene_selftest`
- **Tabellen:** `notifications`, `notification_types`, `task_decisions`
- **Abhängigkeiten:** `decisions.notification-digest`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-inbox-hygiene.md`

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128237000_decision_inbox_hygiene.sql
- supabase/legacy/migrations/20261128238000_decision_inbox_hygiene_selftest.sql
- src/components/task-decisions/TaskDecisionDetails.tsx
- src/components/task-decisions/TaskDecisionResponse.tsx

**Bekannte Einschränkungen**

- Nicht geprüft: Browserdarstellung, Push-Versand und das Öffnen über andere Wege als die Detailansicht.

**Offene Prüfpunkte**

- Keine.

### `decisions.notification-email` — Entscheidungs-Meldungen per E-Mail
Stellt Entscheidungs-Meldungen für Personen mit aktiviertem E-Mail-Schalter in eine Outbox und versendet sie über Resend. Der Versand folgt der Zustellfrequenz (gebündelt heißt Digest-Mail, aus heißt keine Einzelmail). Einladungen (task_decision_request) werden nicht zusätzlich über diese Outbox verschickt: dafür ist die tokenbasierte Einladungs-Outbox die einzige E-Mail-Quelle, sodass je Ereignis genau eine E-Mail entsteht. Der Renderer send-decision-email ist nur noch für den internen Einladungs-Worker aufrufbar; die Oberfläche stößt keine Entscheidungs-E-Mails mehr selbst an, und der Client kennt nur noch die tatsächlich erzeugten task_decision_*-Typen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/notifications/NotificationSettings.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `dispatch-decision-notification-emails`
- **Datenbankfunktionen:** `enqueue_decision_notification_email`, `claim_decision_notification_email_dispatches`, `claim_decision_notification_email_dispatch_for`, `finish_decision_notification_email_dispatch`, `decision_quiet_hours_end_at`, `decision_notification_email_selftest`, `private.decision_notification_email_selftest`, `fail_abandoned_decision_notification_email_dispatches`, `dispatch_decision_notification_email_dispatches`, `skip_stale_decision_notification_email_dispatches`, `decision_notification_email_expiry_selftest`, `decision_notification_email_claim_token_selftest`, `private.decision_notification_email_claim_token_selftest`, `settle_decision_notification_email_dispatches`, `decision_notification_email_membership_selftest`, `decision_notification_single_path_selftest`
- **Tabellen:** `decision_notification_email_dispatches`, `notification_delivery_health`, `notifications`, `notification_types`, `user_notification_settings`, `decision_notification_preferences`
- **Abhängigkeiten:** `decisions.notification-digest`
- **Selbsttests:** `decision-lifecycle`, `notification-inbox`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-notification-email.md`, `docs/decision-notification-single-path.md`

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128254000_decision_notification_email.sql
- supabase/legacy/migrations/20261128255000_decision_notification_email_selftest.sql
- supabase/legacy/migrations/20261128304000_decision_notification_email_claim_token.sql
- supabase/migrations/20261202590000_decision_email_selftest_targeted_claim.sql
- supabase/migrations/20261202620000_decision_email_dispatch_targeted_claim.sql
- supabase/migrations/20261202630000_decision_email_selftest_enqueued_types.sql
- supabase/migrations/20261202640000_decision_email_claim_token_selftest_targeted_claim.sql
- supabase/migrations/20261202920000_decision_lifecycle_notification_types_repair.sql
- supabase/legacy/migrations/20261128304100_decision_notification_email_claim_token_selftest.sql
- supabase/legacy/migrations/20261128304400_decision_notification_email_expiry.sql
- supabase/legacy/migrations/20261128304500_decision_notification_email_expiry_selftest.sql
- supabase/legacy/migrations/20261128304600_decision_notification_email_membership.sql
- supabase/legacy/migrations/20261128304700_decision_notification_email_membership_selftest.sql
- supabase/legacy/migrations/20261128304800_notification_finish_token_required.sql
- supabase/functions/dispatch-decision-notification-emails/index.ts
- src/components/notifications/NotificationSettings.tsx
- src/features/selftest/scenarios/decision-lifecycle.ts
- src/features/selftest/scenarios/notification-inbox.ts

**Bekannte Einschränkungen**

- Offene und fehlgeschlagene Zeilen erscheinen in der Kennzahlen-Sicht notification_delivery_health und damit in der Zustellkachel des System-Puls. Nicht geprüft: echter Resend-Versand, echter Cron-Lauf und die Browserdarstellung; die Zählung im Worker (abgelehnte Rückmeldungen) hat keinen eigenen Test und setzt auf der geprüften boolean-Rückgabe der Verbuchung auf. Andere Bereiche als Entscheidungen versenden weiterhin keine E-Mail; dort zeigt die Oberfläche bewusst keinen Schalter.

**Offene Prüfpunkte**

- Keine.

### `decisions.outbox-hardening` — Outbox gegen Ereignisverlust und Doppelversand härten
Sichert die E-Mail-Outbox der Entscheidungs-Meldungen ab: reconcile_decision_notification_email_dispatches gleicht Meldungen und Outbox-Zeilen ab, trägt verlorene Zeilen nach, überspringt Meldungen einer endgültig gelöschten Entscheidung (kein Fremdschlüsselabbruch) und schließt Zeilen ohne Meldung; der Claim beansprucht nur existierende Meldungen mit SKIP LOCKED und Versuchskennung; eine Unique-Regel verhindert mehr als eine Zeile je Meldung; finish_... verbucht nur die laufende Kennung, wartet bei Fehlversuchen 1 und 4 Minuten und schließt den dritten Versuch endgültig als failed. Der Worker sendet je Zeile einen Idempotenzschlüssel an Resend, sodass ein abgestürzter Lauf nach der Lease-Übernahme keine zweite Mail erzeugt, und behandelt dauerhafte 4xx-Fehler (außer 429) als Überspringen statt als Retry.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `mitarbeiter`, `abgeordneter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `reconcile_decision_notification_email_dispatches`, `claim_decision_notification_email_dispatches`, `finish_decision_notification_email_dispatch`, `dispatch_decision_notification_email_dispatches`, `skip_stale_decision_notification_email_dispatches`, `fail_abandoned_decision_notification_email_dispatches`, `settle_decision_notification_email_dispatches`, `decision_outbox_hardening_selftest`
- **Tabellen:** `decision_notification_email_dispatches`, `notifications`, `notification_deliveries`
- **Abhängigkeiten:** `decisions.notification-email`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-outbox-hardening.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202140000_decision_outbox_hardening.sql
- supabase/migrations/20261202900000_decision_outbox_deleted_decision_guard.sql
- supabase/functions/dispatch-decision-notification-emails/index.ts
- docs/decision-outbox-hardening.md

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `decisions.phase-model` — Einheitliches Statusmodell mit Beschluss und Umsetzung
Führt eine serverseitig gepflegte Phase für Entscheidungen: voting (Abstimmung läuft), questions (mindestens eine unbeantwortete Rückfrage), decided (verbindlicher Beschluss), implementation (Umsetzung begonnen) und archived. Die Phase wird aus Status, decided_at, implementation_started_at und offenen Rückfragen abgeleitet und von Triggern auf Entscheidung und Antworten aktuell gehalten; sie ist nicht frei setzbar. decide_decision (Ersteller oder Büroleitung) verlangt, dass alle Teilnehmenden geantwortet haben (oder das konfigurierte Quorum erreicht ist) und keine Rückfrage offen ist, friert Voten und Inhalte ein und speichert das Ergebnis über decision_outcome_for (outcome, winner, Optionszahlen, Regel; yes/no/question bleiben kompatibel). start_decision_implementation beginnt die Umsetzung, set_decision_status archiviert. Die Oberfläche zeigt die Phase als Badge und bietet Beschluss und Umsetzung im Ersteller-Menü an.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `mitarbeiter`, `abgeordneter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `decide_decision`, `start_decision_implementation`, `decision_phase_for`, `refresh_decision_phase`, `decision_phase_model_selftest`
- **Tabellen:** `task_decisions`, `task_decision_responses`, `task_decision_participants`
- **Abhängigkeiten:** `decisions.edit-transaction`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-phase-model.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202180000_decision_phase_model.sql
- supabase/migrations/20261202300000_decision_outcome_rules.sql
- src/features/decisions/phase.ts
- src/components/task-decisions/DecisionCompactCard.tsx
- docs/decision-phase-model.md

**Bekannte Einschränkungen**

- Der Selbsttest läuft nur gegen die Datenbank und ist in dieser Umgebung ohne Supabase-Instanz nicht ausgeführt. Die Phasen-Badges und das Ersteller-Menü sind nicht im Browser geprüft.

**Offene Prüfpunkte**

- Keine.

### `decisions.outcome-rules` — Beschlussermittlung für alle Antwortoptionen und Regeln
Wertet Beschlüsse über alle konfigurierten Antwortoptionen aus, nicht nur über yes/no. Jede Option trägt einen Beschlusswert (accept, reject, neutral; fehlt er, wird er aus dem Schlüssel abgeleitet), und task_decisions.decision_rule legt Mehrheit, qualifizierte Schwelle, Einstimmigkeit oder die häufigste Option samt Quorum und Tie-Behandlung fest. decision_outcome_for ist die einzige Auswertung; decide_decision speichert outcome, Gewinner, Optionszahlen und Regel in decision_result, während decision_result_counts und decision_result_summary die letzte Hauptantwort je Teilnehmer zählen. Die Oberfläche konfiguriert die Regel bei der Anfrage, setzt den Beschlusswert je Option und zeigt das gespeicherte Ergebnis; Stimmengleichheit gilt als offen, nicht als Ablehnung.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `mitarbeiter`, `abgeordneter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `decide_decision`, `decision_outcome_for`, `decision_rule_normalized`, `decision_option_outcome`, `decision_outcome_selftest`
- **Tabellen:** `task_decisions`, `task_decision_responses`, `task_decision_participants`
- **Abhängigkeiten:** `decisions.phase-model`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-outcome-rules.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202300000_decision_outcome_rules.sql
- src/features/decisions/model.ts
- src/features/decisions/outcome.test.ts
- src/components/task-decisions/ResponseOptionsEditor.tsx
- src/components/task-decisions/TaskDecisionCreator.tsx
- src/components/task-decisions/TaskDecisionDetails.tsx
- docs/decision-outcome-rules.md

**Bekannte Einschränkungen**

- Migration und Datenbank-Selbsttest sind ohne Supabase-Instanz nicht ausgeführt; die Regel- und Optionsauswahl ist nicht im Browser geprüft.

**Offene Prüfpunkte**

- Keine.

### `decisions.security-boundaries` — Mandantengrenzen, RLS, RPC- und Storage-Rechte prüfen
Zieht die Sicherheitsgrenzen der Entscheidungen nach: can_access_decision und user_can_access_task_decision verlangen eine aktive Mitgliedschaft im Mandanten der Entscheidung, bevor Ersteller, Teilnahme, Aufgabeninhaber oder visible_to_all zählen. Damit enden Kommentar-, Themen-, Reaktions-, Verlaufs-, Nudge- und Anhangs-Policies an der Mandantengrenze, und ehemalige Mitglieder verlieren den Zugriff. task_decisions-INSERT verlangt created_by = auth.uid(), Teilnehmer-Policies verlangen die Zugehörigkeit der eingetragenen Person zum Büro. Nach dem Verknüpfen eines Storage-Anhangs gelten auch für die hochladende Person die aktuellen Entscheidungsrechte. get_my_work_decisions prüft p_user_id gegen auth.uid() (Service-Role ausgenommen), ist für anon gesperrt, und die Entscheidungstabellen sowie der Token-Trigger verlieren ihre anon-Rechte. Öffentlich bleibt nur der tokenbasierte Einladungslink; respond_to_decision_with_token ist service-role-only. Auch die lesenden Token- und Matrix-Pfade (Antwortseite, Matrix-Status, Matrix-Versand) verlangen can_access_decision, bevor Entscheidungsdaten herausgehen; der Matrix-Status liefert nur Summen und ist service-role-only.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `mitarbeiter`, `abgeordneter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `can_access_decision`, `private.decision_storage_allowed`, `user_can_access_task_decision`, `get_my_work_decisions`, `get_decision_token_status`, `decision_security_boundaries_selftest`, `decision_read_access_selftest`
- **Tabellen:** `task_decisions`, `task_decision_participants`, `task_decision_attachments`, `task_decision_comments`, `task_decision_topics`
- **Abhängigkeiten:** `decisions.typed-references`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-security-boundaries.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202160000_decision_security_boundaries.sql
- supabase/migrations/20261202280000_decision_read_access_guards.sql
- supabase/migrations/20261204001100_office_request_context.sql
- docs/decision-security-boundaries.md
- docs/decision-token-security.md

**Bekannte Einschränkungen**

- Der Selbsttest läuft nur gegen die Datenbank; in dieser Umgebung ohne Supabase-Instanz ist er nicht ausgeführt. Die Storage-Policy wird über ihren Katalogeintrag geprüft, nicht mit echten Uploads; der anon-Zugriff auf den Einladungslink wird über die Ausführungsrechte, nicht über einen echten Browseraufruf geprüft. Die lesenden Matrix-Pfade sind über den Status-RPC und den Versand-Guard abgedeckt, aber nicht gegen einen echten Matrix-Server ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `decisions.deadline-reminders` — Frist-Erinnerungen vor Ablauf
Erinnert offene Teilnehmende ohne Antwort 24 Stunden und 2 Stunden vor der Frist, höchstens einmal je Stufe. Wird die Frist einer offenen Entscheidung verlängert oder erstmals gesetzt, setzt ein Trigger die gespeicherten Stufen zurück; der nächste Lauf erinnert dann erneut nach der neuen Frist. Beim Vorziehen bleiben versendete Stufen stehen, damit nichts doppelt kommt. Ruhezeiten verschieben den Versand; die Erinnerung wird nicht gebündelt und bietet Schnellantworten.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `dispatch_decision_deadline_reminders`, `rearm_decision_deadline_reminders`, `decision_quiet_hours_active`, `decision_deadline_reminder_selftest`, `decision_deadline_rearm_selftest`
- **Tabellen:** `decision_deadline_reminders`, `task_decisions`, `task_decision_participants`, `notifications`
- **Abhängigkeiten:** `decisions.notification-digest`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-deadline-reminders.md`

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128235000_decision_deadline_reminders.sql
- supabase/legacy/migrations/20261128236000_decision_deadline_reminders_selftest.sql
- supabase/legacy/migrations/20261128252000_decision_deadline_rearm.sql
- supabase/legacy/migrations/20261128253000_decision_deadline_rearm_selftest.sql
- src/features/selftest/scenarios/decision-lifecycle.ts

**Bekannte Einschränkungen**

- Nicht geprüft: echter Cron-Lauf, Push-Versand, Browserdarstellung und die Wirkung auf die Antwortquote. Eine während der Ruhezeit bereits abgelaufene Stufe wird nicht nachgeholt.

**Offene Prüfpunkte**

- Keine.

### `decisions.creator-deadline-warnings` — Fristwarnungen für den Ersteller
Warnt den Ersteller, wenn die Antwortfrist innerhalb von 24 Stunden endet, und genau einmal, wenn sie überschritten ist. Beide Warnungen nennen die aktuelle Zahl der Teilnehmenden ohne Hauptantwort sowie die offenen Rückfragen mit dem Alter der ältesten und der Bitte um Antwort. Dadurch bleibt die Warnung auch bestehen, wenn alle geantwortet haben, aber eine Rückfrage unbeantwortet ist; ohne fehlende Antworten und ohne offene Rückfrage entfällt sie. Die Warnung nutzt den Frist-Erinnerungstyp ohne Schnellantworten und respektiert Ruhezeiten.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/notifications/DecisionQuickResponse.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `dispatch_decision_deadline_reminders`, `decision_open_question_stats`, `decision_question_age_label`, `decision_creator_deadline_warning_selftest`
- **Tabellen:** `decision_deadline_reminders`, `task_decisions`, `task_decision_participants`, `task_decision_responses`, `notifications`
- **Abhängigkeiten:** `decisions.deadline-reminders`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-deadline-reminders.md`

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128248000_decision_creator_deadline_warnings.sql
- supabase/legacy/migrations/20261128249000_decision_creator_deadline_warnings_selftest.sql
- supabase/legacy/migrations/20261128250000_decision_open_question_reminders.sql
- supabase/legacy/migrations/20261128251000_decision_open_question_reminders_selftest.sql
- src/components/notifications/DecisionQuickResponse.tsx
- src/features/selftest/scenarios/decision-lifecycle.ts

**Bekannte Einschränkungen**

- Nicht geprüft: echter Cron-Lauf, Push-Versand, Browserdarstellung und die Wirkung auf die Antwortquote. Die erneute Warnung nach einer Fristverlängerung hängt am gemeinsamen Reset aller Friststufen in decisions.deadline-reminders. Offene Rückfragen erscheinen nur in Entscheidungen mit gesetzter Antwortfrist.

**Offene Prüfpunkte**

- Keine.

### `decisions.digest-items` — Aufklappbarer Digest mit Einzelmeldungen
Der Digest speichert seine gebündelten Kommentare, Antworten, Reaktionen und Ergebnisse als Liste mit Person, Kommentar-ID, Emoji und Auszug. Ergebnisse erscheinen ohne Person, Kommentare und Reaktionen behalten sie. Im Benachrichtigungscenter lässt er sich aufklappen und springt je Eintrag zur Entscheidung.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `flush_decision_notification_digests`, `decision_result_counts`, `decision_result_summary`, `decision_digest_items_selftest`, `decision_digest_result_actor_selftest`, `decision_result_summary_selftest`
- **Tabellen:** `notifications`, `task_decision_comments`, `task_decision_comment_reactions`
- **Abhängigkeiten:** `decisions.notification-digest`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-digest-items.md`

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128233000_decision_digest_items.sql
- supabase/legacy/migrations/20261128234000_decision_digest_items_selftest.sql
- supabase/legacy/migrations/20261128242000_decision_digest_result_actor_fix.sql
- supabase/legacy/migrations/20261128243000_decision_digest_result_actor_selftest.sql
- supabase/legacy/migrations/20261128246000_decision_result_summary.sql
- supabase/legacy/migrations/20261128247000_decision_result_summary_selftest.sql
- src/components/notifications/NotificationCenter.tsx
- src/features/selftest/scenarios/decision-lifecycle.ts

**Bekannte Einschränkungen**

- Nicht geprüft: Browserdarstellung, echter Push-Versand und ein Cron-Lauf. Ergebnisse haben keine Person und führen nur zur Entscheidung.

**Offene Prüfpunkte**

- Keine.

### `decisions.result-summary` — Aggregierte Antwortzahlen im Ergebnis
Ergebnis-Meldungen und Ergebnis-Einträge im Digest zeigen die Verteilung der letzten Hauptantworten je Teilnehmer, z. B. „1 Dafür · 2 Dagegen · 1 Rückfrage“. Beschriftungen kommen aus den konfigurierten Antwortoptionen; ältere Entscheidungen nutzen Ja/Nein/Rückfrage als Fallback.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `decision_result_counts`, `decision_result_summary`, `decision_response_label`, `enrich_decision_result_notification`, `decision_result_summary_selftest`
- **Tabellen:** `task_decisions`, `task_decision_responses`, `notifications`, `notification_types`
- **Abhängigkeiten:** `decisions.notification-digest`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-result-summary.md`

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128246000_decision_result_summary.sql
- supabase/legacy/migrations/20261128247000_decision_result_summary_selftest.sql
- src/components/notifications/NotificationCenter.tsx
- src/features/selftest/scenarios/decision-lifecycle.ts

**Bekannte Einschränkungen**

- Browserdarstellung, echter Push-Versand und Cron-Lauf sind nicht geprüft.

**Offene Prüfpunkte**

- Keine.

### `decisions.comment-mentions` — Direkte Erwähnungen
@Anzeigename in Entscheidungskommentaren erzeugt eine eigene, sofortige Meldung. Sie wird nicht gebündelt, erreicht die Person auch bei aus oder gebündelt und ersetzt die allgemeine Kommentarmeldung.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `decision_comment_mentions`, `decision_mention_notification_selftest`
- **Tabellen:** `task_decision_comments`, `notifications`, `notification_types`, `profiles`
- **Abhängigkeiten:** —
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-comment-mentions.md`

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128231000_decision_comment_mentions.sql
- supabase/legacy/migrations/20261128232000_decision_comment_mentions_selftest.sql
- src/features/selftest/scenarios/decision-lifecycle.ts

**Bekannte Einschränkungen**

- Kein Mention-Autovervollständigen im Kommentarfeld; die Erwähnung wird als Text erkannt. Echter Push-Versand ist nicht geprüft.

**Offene Prüfpunkte**

- Keine.

### `decisions.delivery-preferences` — Persönliche Zustellfrequenz und Ruhezeiten
Erlaubt je Person und Mandant sofort, gebündelt oder aus, wählbar in den Benachrichtigungseinstellungen; Ruhezeiten blockieren Pushes, kritische Frist- und Rückzugsmeldungen gehen weiterhin sofort durch. Während der Ruhezeit blockierte Sofortmeldungen und Digests werden nach deren Ende genau einmal nachgeholt; Einzelmeldungen im Digest-Modus nicht. Bestehende Mitgliedschaften wurden auf gebündelt gesetzt, neue starten mit sofort.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `set_decision_notification_preference`, `decision_push_allowed`, `decision_quiet_hours_end_at`, `dispatch_deferred_decision_pushes`, `decision_delivery_preference_selftest`, `decision_quiet_push_catchup_selftest`
- **Tabellen:** `decision_notification_preferences`, `user_notification_settings`, `notifications`
- **Abhängigkeiten:** —
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-delivery-preferences.md`, `docs/decision-quiet-push-catchup.md`

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128229000_decision_delivery_preferences.sql
- supabase/legacy/migrations/20261128230000_decision_delivery_preferences_selftest.sql
- supabase/legacy/migrations/20261128239000_backfill_decision_delivery_mode.sql
- supabase/legacy/migrations/20261128244000_decision_quiet_push_catchup.sql
- supabase/legacy/migrations/20261128245000_decision_quiet_push_catchup_selftest.sql
- src/components/notifications/NotificationSettings.tsx
- src/features/selftest/scenarios/decision-lifecycle.ts

**Bekannte Einschränkungen**

- Echter Push-Versand, Cron-Lauf, Mobile-Zustellung und die Darstellung der Karte im Browser sind nicht geprüft.

**Offene Prüfpunkte**

- Keine.

### `decisions.notification-metrics` — Wirkung der Entscheidungs-Meldungen messen
Liefert je Mandant Kanalzustellungen (In-App, Push, E-Mail), Abschaltquoten je Entscheidungstyp, Zeit bis zur ersten Antwort, Anstupser-Wirkung innerhalb von 24 Stunden sowie Trigger-Fehlerquote und Alarm bei Ausnahmen der letzten 24 Stunden. Die Super-Admin-Ansicht "Wirkung der Meldungen" zeigt die Zahlen, sortiert Abschaltungen nach Quote und leitet aus Push-Lücken, Antwortzeit, Anstupsern und Trigger-Alarmen Handlungsbedarf ab.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/notification-metrics/DecisionNotificationMetricsPanel.tsx`, `src/features/notification-metrics/decisionNotificationEffect.ts`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `notification_metrics`, `decision_notification_metrics_selftest`
- **Tabellen:** `notifications`, `notification_types`, `user_notification_settings`, `task_decisions`, `task_decision_participants`, `task_decision_responses`, `dashboard_decision_nudges`, `decision_invitation_dispatches`, `decision_notification_email_dispatches`, `decision_notification_trigger_errors`
- **Abhängigkeiten:** `decisions.notification-digest`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-notification-metrics.md`

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128223000_decision_notification_metrics.sql
- supabase/legacy/migrations/20261128224000_decision_notification_metrics_selftest.sql
- supabase/legacy/migrations/20261128256000_decision_notification_metrics_email.sql
- src/features/notification-metrics/DecisionNotificationMetricsPanel.tsx
- src/features/notification-metrics/decisionNotificationEffect.ts
- src/pages/Administration.tsx
- src/components/administration/AdminSidebar.tsx
- src/features/selftest/scenarios/decision-lifecycle.ts

**Bekannte Einschränkungen**

- Die Abschaltquote zeigt den aktuellen Stand der Einstellungen, nicht nur Abschaltungen im Zeitraum. Die RPC verlangt eine Mitgliedschaft im gewählten Arbeitsbereich; ist sie nicht vorhanden, zeigt das Panel einen Hinweis statt Zahlen. Echte Push-/E-Mail-Zustellung, Cron-Läufe und die Browserdarstellung sind nicht ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `decisions.notification-actions` — Meldungen bedienbar machen
Erlaubt die Abstimmung direkt aus einer Anfrage- oder Digest-Meldung über respond_to_decision mit den konfigurierten Antwortoptionen; der Ersteller ist serverseitig ausgeschlossen. Kommentar- und Antwortmeldungen öffnen die konkrete Stelle, Anstupser zeigen Person und Anzahl. Anstups-Hinweise im Abgeordneten-Dashboard verwenden relative Berliner Kalendertage und zeigen die Sendeuhrzeit im Tooltip. Das X blendet die konkrete Erinnerung aus. Nach sieben Tagen läuft die Anzeige automatisch ab.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/decisions`, `/notifications`
- **Frontend-Komponenten:** `src/components/notifications/DecisionQuickResponse.tsx`, `src/components/notifications/NotificationCenter.tsx`, `src/components/dashboard/DashboardDecisionsWidget.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `respond_to_decision`, `decision_notification_actions_selftest`
- **Tabellen:** `task_decision_responses`, `dashboard_decision_nudges`
- **Abhängigkeiten:** `decisions.vote`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-notification-actions.md`

**Nachweise im Quellcode**

- src/components/notifications/DecisionQuickResponse.tsx
- src/components/task-decisions/DecisionOverview.tsx
- src/utils/notificationDeepLinks.ts
- src/features/decisions/dashboardNudges.ts
- supabase/legacy/migrations/20261128221000_decision_notification_actions.sql

**Bekannte Einschränkungen**

- Das Ausblenden der Erinnerung ist pro Konto und Büro im jeweiligen Browser gespeichert; ein neuer Anstupser kann wieder erscheinen.
- Geprüft sind RPC-Verhalten mit eigenen Optionen, Kommentarpflicht und Ersteller-Sperre sowie die Formatierung; echte Klicks, Scrollen und Hervorhebung im Browser sowie Push sind nicht ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `decisions.attachments` — Anhänge an Entscheidungen
Lädt Anhänge zu Entscheidungen hoch, verknüpft sie und stellt sie Teilnehmenden bereit.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** teilweise
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** `src/hooks/useDecisionAttachmentUpload.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `task_decision_attachments`, `task_decisions`
- **Abhängigkeiten:** `decisions.create`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/hooks/useDecisionAttachmentUpload.ts

**Bekannte Einschränkungen**

- Der Schritt prüft die Metadatenzeile, ihre Zuordnung und das Entfernen, aber keinen echten Datei-Upload oder -Download. Bucket-Policies, Vorschau und Zugriff auf die gespeicherte Datei bleiben offen.

**Offene Prüfpunkte**

- Keine.

### `decisions.remind` — Offene Entscheidungen anmahnen
Zeigt offene Entscheidungen, Aufgaben der Stafette, die beim Abgeordneten liegenden Freigaben aus der Unterschriftenmappe (Briefe, Pressemitteilungen, Social-Media-Beiträge, Sitzungsprotokolle), zur Freigabe vorgelegte Terminbriefings mit bevorstehendem Termin, entscheidungsreife Terminanfragen mit vorbereiteter Empfehlung, eigene Urlaubs-, Abwesenheits- und Stornierungsanträge, die beim Abgeordneten zur Entscheidung liegen, eigene Vorgänge mit einem an einen Abgeordneten übergebenen nächsten Schritt sowie eigene offene Gesprächsanfragen; alle Einträge lassen sich anstupsen, die Kachel zeigt die letzte Erinnerung mit Absender, dieselbe Handlung ist für alle Mitarbeiter 24 Stunden gesperrt, und die Benachrichtigung des Abgeordneten führt direkt zur Handlung (Unterschriftenmappe mit hervorgehobenem Vorgang, Brief, Briefing, Terminanfrage, Mitarbeiterverwaltung). Eine verknüpfte Entscheidung ersetzt ihre Aufgabe bzw. ihren Brief, damit kein Vorgang doppelt erscheint. Die Kachel liest eine eigene Queue-Funktion (`get_deputy_dashboard_queue`); der bestehende Abgeordneten-Pfad `get_deputy_dashboard_decisions` mit `_decision_ids` bleibt unverändert und liefert weiterhin nur Entscheidungen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** teilweise
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/decisions/DeputyWaitingCard.tsx`, `src/components/dashboard/DashboardDecisionsWidget.tsx`
- **Services:** `src/features/decisions/dashboardNudges.ts`
- **Hooks:** `src/features/decisions/useDeputyDashboardDecisions.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `nudge_dashboard_decision`, `nudge_deputy_dashboard_item`, `nudge_task`, `get_deputy_dashboard_decisions`, `get_deputy_dashboard_queue`, `get_my_work_decisions`, `decision_nudge_selftest`
- **Tabellen:** `appointment_requests`, `appointments`, `case_items`, `deputy_dashboard_item_nudges`, `employee_meeting_requests`, `leave_requests`, `dashboard_decision_nudges`, `letters`, `meeting_protocol_details`, `meetings`, `press_releases`, `social_content_items`, `task_decisions`, `tasks`
- **Abhängigkeiten:** `decisions.create`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/decisions/DeputyWaitingCard.tsx
- src/features/decisions/dashboardNudges.ts
- src/features/decisions/useDeputyDashboardDecisions.ts
- supabase/migrations/20261130160000_deputy_dashboard_task_queue.sql

**Bekannte Einschränkungen**

- Der echte Anstups-RPC läuft über decision_nudge_selftest und wird vollständig zurückgerollt: Eintrag mit Absender und Notiz sowie die 24-Stunden-Sperre sind belegt. Ohne zweites aktives Abgeordnetenkonto oder mit einer nicht anmahnenden Rolle prüft der Aufruf nur die Abweisung.
- Die Zustellung der Anstups-Benachrichtigung an den Abgeordneten wird nicht geprüft; sie entsteht im zurückgerollten Prüfpfad.
- Offene Aufgaben und Freigaben in der Wartekachel brauchen ein zweites aktives Abgeordnetenkonto, das nicht Ersteller ist; ohne dieses Konto weist der Selbsttest nur die eingeschränkte Prüfbarkeit aus. Die Kachel selbst wurde nicht gegen ein laufendes Backend oder im Browser geprüft.
- Freigaben, Briefings, Terminanfragen, Anträge, übergebene Vorgänge und Gesprächsanfragen werden über `nudge_deputy_dashboard_item` angestupst; die Sperre von 24 Stunden gilt je Vorgang und damit für alle Mitarbeiter, nicht je Absender. Die Benachrichtigung wird an alle aktiven Abgeordneten des Büros zugestellt; eine gelesene oder beantwortete Handlung sperrt die Erinnerung nicht vorab, maßgeblich ist der Vorgangszustand in der Kachel. Briefe erscheinen nur, wenn sie einem anderen aktiven Abgeordneten zugewiesen sind; Presse, Social und Protokolle gelten als beim Abgeordneten liegend, sobald das Büro ein anderes aktives Abgeordnetenkonto hat. Briefings erscheinen nur mit bevorstehendem Termin; vergangene Termine verlangen keine Freigabe mehr, und die zugehörige Aufgabe „Briefing freigeben“ wird dann nicht zusätzlich gelistet. Terminanfragen erscheinen erst, wenn das Büro eine Empfehlung (Zusage, Absage, Vertretung) vorbereitet hat; ohne Empfehlung oder mit „Rückfrage nötig“ sind sie noch nicht entscheidungsreif und bleiben in der Kachel außen vor. Anträge zeigt die Kachel nur als eigene offene Anträge der anfragenden Person; Anträge anderer Mitarbeiter sind vertraulich und erscheinen dort nicht, auch nicht für deren Personalverantwortliche – diese bleiben in der Mitarbeiterverwaltung und in „Heute zuerst“. Vorgänge erscheinen nur, soweit die Datenbankpolitik (`user_can_access_case_item`) sie der anfragenden Person zeigt; Wiedervorlagen mit Frist nach heute warten noch, und eine offene Aufgabe desselben Vorgangs mit Ball beim Abgeordneten übernimmt den Eintrag. Gesprächsanfragen erscheinen nur als eigene offene Anfrage ohne geplanten Termin.

**Offene Prüfpunkte**

- Keine.

### `decisions.archive` — Entscheidungen archivieren, löschen und aufbewahren
Archiviert abgeschlossene Entscheidungen automatisch oder manuell, respektiert dabei auto_archive_on_completion, löscht endgültig nur archivierte und nie verwendete Entscheidungen und führt die persönliche Aufbewahrungsfrist je Büro unter Einstellungen → Sicherheit aus. Voten, Beschlüsse, Folgeaktionen, Kommentare, Anhänge sowie Brief-, Termin- und Meetingverknüpfungen schützen vor dem Löschen.

- **Kategorie:** automatisiert
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `admin`, `bueroleitung`, `mitarbeiter`, `system`
- **Routen:** `/settings?tab=sicherheit`
- **Frontend-Komponenten:** `src/components/administration/DecisionArchiveSettings.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `auto-archive-decisions`
- **Datenbankfunktionen:** `auto_archive_completed_decisions`, `check_and_archive_decision`, `archive_decision_system`, `delete_decision`, `discard_decision_draft`, `delete_decision_selftest_record`, `purge_expired_decision_archive`, `purge_expired_decision_archive_internal`, `decision_delete_block_reason`, `decision_archive_retention_selftest`
- **Tabellen:** `task_decisions`, `decision_archive_settings`, `decision_follow_up_effects`, `decision_follow_up_jobs`, `audit_log_entries`
- **Abhängigkeiten:** `decisions.vote`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-archive-retention-audit.md`

**Nachweise im Quellcode**

- supabase/functions/auto-archive-decisions/index.ts
- src/components/administration/DecisionArchiveSettings.tsx
- supabase/migrations/20261202340000_decision_archive_retention_audit.sql

**Bekannte Einschränkungen**

- Die Migration ist syntaktisch mit PGlite geprüft, aber nicht gegen eine echte Supabase-/PostgreSQL-Instanz angewendet. Der Szenarioschritt archive-retention-audit wurde in dieser Umgebung nicht ausgeführt.
- Die Aufbewahrung löscht bewusst keine Entscheidungen mit Voten, Beschluss, Folgeaktionen, Kommentaren, Anhängen oder Brief-, Termin- und Meetingverknüpfungen; diese bleiben unabhängig von auto_delete_after_days im Archiv.
- Der Edge-Job wird durch den externen Scheduler ausgelöst; Laufzeit, Cron-Zeitplan und Zustellung der Löschmeldung wurden hier nicht geprüft.

**Offene Prüfpunkte**

- Der Cron-Lauf wurde hier nicht ausgeführt; der Nachweis ist die Funktion plus Einstellungsdialog.

### `decisions.lifecycle-audit` — Lebenszyklus-Audit für Entscheidungen
Protokolliert Anlegen, Archivieren, Wiederherstellen, Beschluss, Umsetzung, endgültiges Löschen und Aufbewahrungslöschung in audit_log_entries. Die Einträge enthalten IDs, Status und Zeitstempel, aber keine Titel oder Beschreibungstexte, und bleiben bei Kaskadenlöschungen erhalten.

- **Kategorie:** automatisiert
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`, `system`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `audit_decision_lifecycle`, `delete_decision`, `purge_expired_decision_archive`, `decision_archive_retention_selftest`
- **Tabellen:** `task_decisions`, `audit_log_entries`
- **Abhängigkeiten:** `decisions.archive`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-archive-retention-audit.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202340000_decision_archive_retention_audit.sql

**Bekannte Einschränkungen**

- Der Audit-Trigger ist mit PGlite geprüft, aber nicht gegen eine echte Supabase-Instanz ausgeführt. Die Anzeige im Security-Cockpit wurde nicht im Browser geprüft.
- Audit-Einträge sind bewusst nicht Teil der Löschkaskade; eine allgemeine Aufbewahrungs- oder Anonymisierungsroutine für audit_log_entries besteht weiterhin nicht.

**Offene Prüfpunkte**

- Keine.

### `decisions.email` — Entscheidungs-E-Mails
Versendet Einladungs- und Erinnerungs-E-Mails zu Entscheidungen auf Basis konfigurierbarer Vorlagen. Antwortlinks wählen eine Option nur vor; sie stimmen beim Öffnen nicht ab, sondern führen zur Antwortseite mit Bestätigung.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `send-decision-email`
- **Datenbankfunktionen:** —
- **Tabellen:** `decision_email_templates`, `email_logs`
- **Abhängigkeiten:** `decisions.create`, `integration.email`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/functions/send-decision-email/index.ts
- src/components/administration

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `decisions.token-security` — Antwortlinks absichern
Prüft den Teilnehmer-Token der E-Mail- und Matrix-Antwort serverseitig: begrenzte Laufzeit (Standard 30 Tage), Widerruf und Neuaustellung durch Ersteller oder Büroleitung, Sperre nach zehn Fehlversuchen und Prüfung der aktuellen Büromitgliedschaft bei jedem Zugriff. Alle Fehlerfälle melden denselben Text; die Antwortseite liest Entscheidung und Optionen nur noch über die token-geprüfte Funktion. Der lesende Matrix-Status nutzt denselben Token- und Zugriffspfad und liefert nur Summen; beide Lesepfade verlangen can_access_decision.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_decision_response_invitation`, `get_decision_token_status`, `decision_read_access_selftest`, `revoke_decision_participant_token`, `issue_decision_participant_token`, `ensure_decision_participant_token`, `decision_participant_token_state`, `decision_token_security_selftest`, `decision_participant_id_for_token`, `decision_participant_token_lifetime`, `decision_token_invalid_payload`, `decision_token_register_failure`, `decision_token_register_success`
- **Tabellen:** `task_decision_participants`, `task_decisions`
- **Abhängigkeiten:** `decisions.email`, `decisions.participants`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-token-security.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202030000_decision_participant_token_security.sql
- supabase/migrations/20261202280000_decision_read_access_guards.sql
- src/pages/DecisionResponse.tsx
- supabase/functions/send-decision-email/index.ts
- supabase/functions/process-decision-response/index.ts
- supabase/functions/matrix-decision-handler/index.ts

**Bekannte Einschränkungen**

- Geprüft ist die Token-Logik über den Selbsttest (Ablauf, Widerruf, Neuaustellung, Sperre, Mitgliedschaft, gleicher Fehlertext) sowie der lesende Status-RPC (zentrale Zugriffsprüfung, nur Summen, service-role-only). Ein echter Mailversand, ein Matrix-Server und Klicks in der Oberfläche sind nicht ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `decisions.matrix` — Entscheidungen über Matrix beantworten
Nimmt Antworten über einen Matrix-Handler entgegen, schreibt sie über denselben serverseitigen Abstimmungsweg wie Detailansicht und E-Mail-Link und protokolliert die Zustellung im Matrix-Verlauf. Antworten und Status lesen über die token-geprüfte zentrale Berechtigungsprüfung; der Statusbefehl liefert nur Summen.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`, `abgeordneter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `matrix-decision-handler`, `matrix-bot-handler`
- **Datenbankfunktionen:** `respond_to_decision_with_token`, `get_decision_response_invitation`, `get_decision_token_status`, `can_access_decision`, `decision_read_access_selftest`
- **Tabellen:** `decision_matrix_messages`, `task_decision_responses`
- **Abhängigkeiten:** `decisions.vote`, `decisions.token-security`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-vote-write-path.md`

**Nachweise im Quellcode**

- supabase/functions/matrix-decision-handler/index.ts
- supabase/functions/matrix-bot-handler/index.ts
- supabase/migrations/20261202010000_decision_single_vote_write_path.sql
- supabase/migrations/20261202280000_decision_read_access_guards.sql

**Bekannte Einschränkungen**

- Der Handler verlangt ein angemeldetes Konto oder das Matrix-Webhook-Secret und liest Entscheidungen nur über die token-geprüften RPCs. Gegen einen echten Matrix-Server ist der Ablauf nicht ausgeführt; der Selbsttest deckt Status-Lesepfad und zentrale Zugriffsprüfung ab, nicht den Matrix-Transport.

**Offene Prüfpunkte**

- Keine.

### `decisions.tenant-scope` — Explizite Mandantenauswahl für Entscheidungen
Jede Entscheidungs-RPC, jede Abfrage, jeder Cache-Key und jeder Realtime-Kanal ist an einen ausdrücklich aufgelösten Zielmandanten gebunden. Die zentrale API nimmt einen optionalen DecisionRequestContext entgegen, schreibt denselben Mandanten in RPC-Parameter und x-tenant-id und verwendet ihn nach asynchronen Schritten weiter; create_fraktion_decision, get_fraktion_decision_version und die persönlichen Abstimmungsfunktionen sind damit nicht mehr auf den global aktiven Mandanten beschränkt. Ohne Kontext bleibt der validierte aktive Scope als rückwärtskompatibler Rückfall. Parallele Büro- und Fraktionskontexte wechseln den globalen Mandanten nicht; ein globaler Wechsel beendet eine ausdrückliche Anfrage nicht. Widersprüchliche Parameter und Header sowie fremde Mandanten weist der Client-Guard ab, die Server-Guards und RLS bleiben maßgeblich. Persönliche Fraktionsentscheidungen werden über aktive Mitgliedschaften und fraktion_decision_capabilities ermittelt, nur bei read=true und nur online geladen und mit Büroentscheidungen zusammengeführt. list_decision_profiles und get_fraktion_decision_versions liefern mandantenspezifische Profil- und Fassungsprojektionen; Herkunft, Verfahrensart, Fassung und persönliche Stimmberechtigung erscheinen in den bestehenden Karten. Die persönliche Stimme nutzt denselben respond_to_decision-Pfad. Kindtabellen ohne eigene tenant_id werden über die zugehörige Entscheidung bzw. deren IDs gefiltert, nie ungefiltert abonniert. Cache-Invalidierungen treffen Query-Keys mit dem jeweiligen Zielmandanten; Mitgliedschaftsentzug invalidiert die persönlichen Kontexte.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_my_work_decisions`, `get_decision_follow_up_jobs`, `get_decision_follow_up_failures`, `retry_decision_follow_up`, `respond_to_decision`, `withdraw_decision_response`, `set_decision_status`, `decide_decision`, `start_decision_implementation`, `set_decision_creator_response`, `reply_to_decision_response`, `edit_decision`, `add_decision_participants`, `remove_decision_participant`, `create_decision_task`, `mark_decision_request_notifications_read`, `request_decision_email_invites`, `create_work_decision`, `decision_tenant_guard`, `decision_response_tenant_guard`, `decision_follow_up_job_tenant_guard`, `decision_tenant_scope_selftest`, `list_decision_profiles`, `get_fraktion_decision_versions`, `fraktion_decision_capabilities`, `create_fraktion_decision`, `get_fraktion_decision_version`
- **Tabellen:** `task_decisions`, `task_decision_participants`, `task_decision_responses`, `task_decision_attachments`, `task_decision_comments`, `task_decision_comment_reactions`, `decision_follow_up_jobs`
- **Abhängigkeiten:** `decisions.create`, `decisions.vote`, `decisions.follow-ups`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-fraktion-decisions.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-tenant-scope.md`, `docs/fraktion-decisions.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202320000_decision_explicit_tenant_scope.sql
- src/features/decisions/api.ts
- src/integrations/supabase/tenantScopeFetch.ts
- src/integrations/supabase/tenantScopeFetch.test.ts
- src/hooks/useMyWorkDecisionsData.ts
- src/hooks/useDashboardRealtime.ts
- src/features/decisions/useDeputyDashboardDecisions.ts
- src/features/decisions/usePersonalDecisionContexts.ts
- src/features/decisions/usePersonalDecisionContexts.test.tsx
- src/features/decisions/DecisionContextBadges.tsx
- src/components/my-work/useTodayPriorityDecisions.ts
- src/components/task-decisions/hooks/useDecisionOverviewData.ts
- src/components/task-decisions/StandaloneDecisionCreator.tsx
- src/components/task-decisions/TaskDecisionResponse.tsx
- supabase/migrations/20261204002900_fraktion_decision_personal_projection.sql
- scripts/test-fraktion-decisions.mjs
- docs/decision-tenant-scope.md

**Bekannte Einschränkungen**

- Die Migrationen sind in PGlite geprüft, aber nicht gegen eine echte Supabase-/PostgreSQL-Instanz angewendet. Der Selbsttest decision_tenant_scope_selftest sowie die bestehenden Entscheidungs-Selbsttests wurden in dieser Umgebung nicht ausgeführt. Der Transport-Test prüft explizite und rückwärtskompatible Client-Kontexte, aber keine echte JWT-, RLS- oder Server-Sitzung.
- Die Oberflächenintegration ist typgeprüft; ein echter Browserlauf mit zwei Fraktionsmitgliedschaften, Mitgliedschaftsentzug, Realtime und Deep Links wurde nicht ausgeführt. Fraktionsdaten werden bewusst nicht offline gespeichert.
- Kindtabellen ohne tenant_id (Antworten, Teilnehmende, Anhänge, Kommentare, Reaktionen) können nicht direkt per tenant_id gefiltert werden. Sie werden ausschließlich über die zugehörige, tenant-geprüfte Entscheidung oder deren IDs gelesen und abonniert; für breite Dashboards wird auf den Trigger aktualisierte task_decisions-Zeile zurückgegriffen.

**Offene Prüfpunkte**

- Keine.

### `decisions.search-pagination` — Serverseitige Suche und Cursor-Pagination
Die Entscheidungsübersicht sucht Titel und Beschreibung serverseitig über einen deutschen tsvector-Index und lädt offene sowie archivierte Entscheidungen getrennt über echte Keyset-Cursor. get_decision_page prüft Mandant und Sichtbarkeit, liefert pro Seite einen opaken Cursor und weist fremde Mandanten, unbekannte Buckets sowie Cursor aus einer anderen Abfrage ab. Die Oberfläche hält je Bucket nur den nächsten Cursor und hängt weitere Seiten ohne Doppelungen an.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/decisions`
- **Frontend-Komponenten:** `src/components/task-decisions/DecisionOverview.tsx`, `src/components/task-decisions/DecisionCardList.tsx`
- **Services:** —
- **Hooks:** `src/components/task-decisions/hooks/useDecisionOverviewData.ts`, `src/components/task-decisions/hooks/useDecisionFiltering.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_decision_page`, `decision_search_cursor_selftest`
- **Tabellen:** `task_decisions`, `task_decision_participants`, `task_decision_responses`, `task_decision_attachments`, `tasks`
- **Abhängigkeiten:** `decisions.tenant-scope`, `decisions.archive`
- **Selbsttests:** `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/decision-search-pagination.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202330000_decision_search_cursor.sql
- src/features/decisions/api.ts
- src/components/task-decisions/hooks/useDecisionOverviewData.ts
- src/components/task-decisions/hooks/useDecisionFiltering.ts
- src/components/task-decisions/DecisionOverview.tsx
- src/features/selftest/scenarios/decision-lifecycle.ts
- docs/decision-search-pagination.md

**Bekannte Einschränkungen**

- Die Migration ist syntaktisch mit PGlite geprüft, aber nicht gegen eine echte Supabase-/PostgreSQL-Instanz angewendet. Der Szenarioschritt search-cursor wurde in dieser Umgebung nicht ausgeführt.
- Die Tab-Zähler zeigen weiterhin die geladenen Seiten; für Kategorien außerhalb der ersten offenen Seite kann ein Zähler daher vor dem Nachladen unvollständig sein.

**Offene Prüfpunkte**

- Keine.

### `decisions.fraktion-procedures` — Fraktionsbeschluss, Mitzeichnung und fachliche Freigabe
Bereitet gesperrte Fraktionsverfahren in der vorhandenen Engine mit unveränderlicher Fassung, persönlicher Teilnahme und expliziten Aktionen vor. Politische Fraktionsbeschlüsse werden nur von Abgeordneten mit persönlichem Stimmrecht getragen: der Rolle fraktionsmitglied und der aus der Büro-Zuordnung abgeleiteten Rolle abgeordneter. Geschäftsführung, Beratung und Verwaltung können vorbereiten und begleiten, aber nicht abstimmen oder als Stimmberechtigte aufgenommen werden. Mitzeichnung und fachliche Freigabe bleiben getrennte administrative Aktionspfade, Büroentscheidungen bleiben unverändert. Der zentrale Lesepfad folgt erst nach der Freischaltung der Fraktionsmitgliedschaft; eine aufbewahrte Fassung sperrt das endgültige Löschen ihrer Entscheidung. Die bestehende Oberfläche lädt persönliche Fraktionsentscheidungen parallel zum Büro, kennzeichnet Herkunft, Verfahrensart und Fassung und antwortet über denselben respond_to_decision-Pfad; parlamentarische Beratung kann Mitzeichnungen über den vorhandenen Erstellerdialog anlegen. Die produktive Freischaltung bleibt gesperrt.

- **Kategorie:** fachlich
- **Implementierung:** deaktiviert
- **Einbindung:** UI
- **Testabdeckung:** Integrationstest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`, `abgeordneter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `can_access_decision`, `user_can_access_task_decision`, `create_fraktion_decision`, `get_fraktion_decision_version`, `get_fraktion_decision_versions`, `fraktion_decision_capabilities`, `list_decision_profiles`, `private.decision_manager`, `private.decision_member`, `private.fraktion_decision_allowed`, `private.keep_fraktion_version`, `private.guard_fraktion_decision_delete`, `respond_to_decision`
- **Tabellen:** `task_decisions`, `task_decision_participants`, `task_decision_responses`
- **Abhängigkeiten:** —
- **Selbsttests:** `access-boundaries`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-fraktion-decisions.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/fraktion-decisions.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204001900_fraktion_decision_procedures.sql
- supabase/migrations/20261204002301_fraktion_decision_completion.sql
- supabase/migrations/20261204002302_fraktion_decision_vote_rights.sql
- supabase/migrations/20261204002900_fraktion_decision_personal_projection.sql
- supabase/migrations/20261204010200_fraktion_abgeordnete_teilnahme.sql
- supabase/migrations/20261205130000_fraktion_abgeordnete_stimmrecht.sql
- supabase/migrations/20261202010000_decision_single_vote_write_path.sql
- supabase/migrations/20261202040000_decision_server_side_rules.sql
- src/features/decisions/api.ts
- src/features/decisions/usePersonalDecisionContexts.ts
- src/features/decisions/DecisionContextBadges.tsx
- src/components/task-decisions/StandaloneDecisionCreator.tsx
- src/features/selftest/scenarios/access-boundaries.ts
- scripts/test-fraktion-decisions.mjs

**Bekannte Einschränkungen**

- scripts/test-fraktion-decisions.mjs lief in PGlite, lädt zusätzlich die vorhandenen Schreibpfade 20261202010000 und 20261202040000 und antwortet über respond_to_decision. Er deckt Rollenrechte, Fassungsschutz, Teilnehmende, politische und administrative Antworten, die Profil-/Fassungsprojektion, alternative Schreibpfade und zwei getrennte Konten ab: parlamentarische Beratung erstellt, der aus der Büro-Zuordnung abgeleitete Abgeordnete liest und antwortet mit Ja, Nein und Enthaltung. Der Lauf ersetzt aber keine echte Supabase-/PostgreSQL-Instanz, keine realen JWT-Sitzungen, keinen Browserlauf und keine Sicherheitsabnahme.
- Politische Beschlüsse verlangen zusätzlich zur Aktion fraktion.decisions.vote die Rolle fraktionsmitglied oder die abgeleitete Rolle abgeordneter; Mitzeichnung nutzt cosign, fachliche Freigabe nutzt approve. Bestehende Mandanten erhalten die Rolle abgeordneter in den Entscheidungsaktionen erst durch 20261205130000; Echte Matrix-/E-Mail-Zustellung und ein vollständiger Browserlauf mit mehreren Fraktionskontexten sind nicht abgenommen.
- Freischaltsperre und Default Deny sind aktiv. Die Oberfläche lädt Fraktionsdaten nur online und nur bei read=true; Sicherheitsabnahme und Fraktions-Folgeaktionen stehen aus.

**Offene Prüfpunkte**

- Vor Freischaltung die Sicherheitsabnahme in docs/fraktion-decisions.md vollständig nachweisen.
- JWT-Isolation, Fassungsschutz, Stimmen und Folgeaktionen in einer echten isolierten Datenbank mit den späteren Migrationen ausführen.
- Produktive Fraktionsoberfläche und mandantenbezogene Identitätsprojektionen abnehmen.

### `decisions.register` — Parlamentarisches Beschlussregister
Zeigt laufende und abgeschlossene Beschlüsse mit Ergebnis, verbindlicher Fassung, Rundenhistorie, Zuständigkeiten, Veröffentlichungen und Folgeaufgaben. Suche, Filter und Keyset-Pagination liegen serverseitig; die Fraktionsstartseite nutzt eine vollständige Projektion statt einer 50-Zeilen-Grenze. Eine veröffentlichte Beschlusszusammenfassung kann ausdrücklich und idempotent als lokale Büroaufgabe übernommen werden; der Bearbeitungsstand wird nicht automatisch an die Fraktion zurückgemeldet.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/fraktion/Beschlussregister.tsx`, `src/features/exchange/ExchangeWorkspace.tsx`
- **Services:** —
- **Hooks:** `src/features/fraktion/startseite/useFraktionStartseite.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_fraktion_decision_register`, `get_fraktion_decision_start_overview`, `fraktion_decision_umsetzung_save`, `adopt_fraktion_decision_task`, `list_fraktion_decision_adoptions`
- **Tabellen:** `task_decisions`, `fraktion_berater_vorgaenge`, `fraktion_berater_runden`, `fraktion_arbeitskreis_verknuepfungen`, `fraktion_arbeitskreis_zustaendigkeiten`, `fraktion_exchange_packages`, `decision_follow_up_jobs`, `decision_follow_up_effects`, `fraktion_decision_umsetzung`, `fraktion_decision_task_adoptions`, `tasks`
- **Abhängigkeiten:** —
- **Selbsttests:** `fraktion-startseite`, `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/fraktion-beschlussregister.md`, `docs/fraktion-decisions.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204009800_fraktion_beschlussregister.sql
- scripts/test-fraktion-register.mjs
- src/features/selftest/scenarios/fraktion-startseite.ts
- src/features/fraktion/registerModel.ts
- src/features/fraktion/Beschlussregister.tsx
- docs/fraktion-beschlussregister.md

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
