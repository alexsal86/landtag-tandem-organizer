# Redaktion, News & Chat

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/kommunikation.json`). Nicht von Hand bearbeiten._

**Zweck:** Social-Media-Planung und Freigaben, Pressemitteilungen und Newsversand sowie die interne Matrix-Kommunikation.

## Kennzahlen

- Funktionen: **14** in **5** Unterbereichen
- implementiert: **14**, teilweise: **0**, deaktiviert: **0**, potenziell verwaist: **0**
- ohne zugeordneten Test: **10**
- ohne Dokumentationsverweis: **9**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `chat.messages` Interner Chat über Matrix | Chat | fachlich | implementiert | UI | Selbsttest |
| `chat.matrix-bot` Matrix-Bot und morgendliche Begrüßung | Chat | integration | implementiert | systemseitig | kein Test |
| `chat.team-announcements` Team-Ankündigungen | Chat | fachlich | implementiert | UI | kein Test |
| `widget.matrix-website` Matrix-Website-Widget | Matrix | integration | implementiert | UI | kein Test |
| `news.email` News per E-Mail versenden | News | integration | implementiert | rollenabhängig | kein Test |
| `news.matrix` News über Matrix verteilen | News | integration | implementiert | systemseitig | kein Test |
| `news.articles` News-Artikel und Lesestatus | News | fachlich | implementiert | UI | kein Test |
| `press.ghost` Pressemitteilung nach Ghost veröffentlichen | Presse | integration | implementiert | rollenabhängig | kein Test |
| `press.releases` Pressemitteilungen erstellen und freigeben | Presse | fachlich | implementiert | UI | kein Test |
| `redaktion.calendar-reminders` Redaktionskalender und Erinnerungen | Social Planner | automatisiert | implementiert | systemseitig | kein Test |
| `redaktion.assets-campaigns` Social-Assets und Kampagnen | Social Planner | fachlich | implementiert | UI | kein Test |
| `redaktion.approval` Social-Media-Freigabe | Social Planner | fachlich | implementiert | rollenabhängig | teilweise |
| `redaktion.planner` Social-Media-Planung | Social Planner | fachlich | implementiert | UI | Selbsttest |
| `redaktion.themenspeicher` Themenspeicher und Hashtags | Social Planner | fachlich | implementiert | UI | teilweise |

## Unterbereiche

- Social Planner
- Presse
- News
- Chat
- Matrix

## Rollen

`abgeordneter`, `bueroleitung`, `mitarbeiter`, `system`, `praktikant`, `oeffentlich`, `admin`

## Datenbanktabellen

`email_logs`, `matrix_bot_logs`, `matrix_credentials`, `matrix_morning_settings`, `matrix_revocation_outbox`, `matrix_subscriptions`, `matrix_widget_callback_requests`, `matrix_widget_improvement_triggers`, `matrix_widget_message_feedback`, `message_confirmations`, `message_recipients`, `messages`, `news_article_states`, `news_articles`, `news_email_templates`, `press_releases`, `social_approval_comments`, `social_assets`, `social_campaigns`, `social_content_approval_events`, `social_content_channels`, `social_content_item_channels`, `social_content_items`, `social_content_variants`, `social_hashtag_sets`, `social_planner_notes`, `team_announcement_dismissals`, `team_announcements`, `topic_backlog`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `access-boundaries` | Zugriffsschutz (Bürogrenzen und Entscheiderrolle) | 2 | 14 | — |
| `social-content-lifecycle` | Social-Content-Lifecycle (Planung, Kanalvariante, Freigabe und Ereignisprotokoll) | 10 | 9 | — |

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

## Funktionsdetails

### `redaktion.planner` — Social-Media-Planung
Plant Beiträge im Kalender, ordnet Kanäle und Varianten zu und führt den Redaktionsstatus. Board, Kalender, Karte und Editor lesen einen gemeinsamen Status; ein Ladefehler zeigt das Board mit Meldung und Wiederholen statt einer leeren Planung. Bearbeiten öffnet als eigenes Seitenpanel mit fest stehender Aktionsleiste statt als Block unter dem Kalender. Filter, Suche und Sortierung stehen in der URL und überleben Neuladen und geteilte Links. Der Kalender braucht keinen Hover: Anlegen und Notiz sind immer sichtbar, mindestens 44 px groß und mit Tastatur erreichbar; Beiträge und Notizen öffnen sich auch mit Enter oder Leertaste. Im Beitragseditor lassen sich unveröffentlichte Ideen und Entwürfe nach Bestätigung löschen. Mitarbeitende können eigene oder ihnen zugewiesene Entwürfe löschen, Büroleitung und Abgeordnete alle Entwürfe im eigenen Büro.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/mywork?tab=redaktion`, `/redaktion`
- **Frontend-Komponenten:** `src/features/redaktion/components/RedaktionFeature.tsx`, `src/features/redaktion/components/PlannerBoard/index.tsx`, `src/features/redaktion/components/PlannerBoard/editorTarget.ts`, `src/features/redaktion/components/PlannerBoard/plannerBoardState.ts`, `src/features/redaktion/components/PlannerBoard/plannerFilters.ts`, `src/features/redaktion/components/PlannerCalendarGrid.tsx`
- **Services:** `src/features/redaktion/status.ts`, `src/features/redaktion/utils/plannerA11y.ts`
- **Hooks:** `src/features/redaktion/hooks/useSocialPlannerItems.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `social_content_items`, `social_content_channels`, `social_content_item_channels`, `social_content_variants`
- **Abhängigkeiten:** `redaktion.themenspeicher`
- **Selbsttests:** `social-content-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/emoji-reactions-dod-v1.md`

**Nachweise im Quellcode**

- src/features/redaktion/components/RedaktionFeature.tsx
- src/features/redaktion/hooks/useSocialPlannerItems.ts
- src/features/redaktion/status.ts
- src/features/redaktion/components/PlannerBoard/plannerBoardState.ts
- src/features/redaktion/utils/plannerA11y.ts
- supabase/migrations/20261130170000_allow_social_draft_deletion.sql

**Bekannte Einschränkungen**

- Der Selbsttest prüft die Sichtbarkeit der Löschaktion als Regel. Bestätigungsdialog und Datenbank-Löschrichtlinie werden dabei nicht ausgeführt.
- Der Selbsttest prüft Anlegen von Thema und Beitrag, Kanalzuordnung und Kanalvariante über die echten Tabellen; Kalenderansicht, Board-Bedienung und Echtzeit-Aktualisierung werden nicht über die Oberfläche geprüft.
- Der Ladezustand mit Fehlermeldung und Wiederholen ist als reine Regel im Szenario Geschäftsregeln abgesichert; die Darstellung im Browser prüft kein Test.
- Statusbezeichnungen, Farben und das Datenbankpaar aus workflow_status und approval_state kommen aus src/features/redaktion/status.ts; ein Test der Darstellung im Browser fehlt.
- Dass Bearbeiten als Seitenpanel öffnet, ist als reine Regel (Öffnen nur für den gewählten, noch geladenen Beitrag) im Szenario Geschäftsregeln abgesichert; Fokusführung, Breite und Aktionsleiste im Browser prüft kein Test.
- Der URL-Zustand der Filter ist als reine Regel abgesichert (auch das Zurücksetzen und das Verwerfen ungültiger Werte); dass die Adresszeile beim Tippen im Browser mitläuft, prüft kein Test.
- Dass Anlegen und Notiz im Kalender nie hinter Hover liegen, mindestens 44 px hoch sind und Karten per Enter/Leertaste öffnen, ist als reine Regel (plannerA11y) im Szenario Geschäftsregeln abgesichert; die tatsächliche Darstellung, Fokusführung und Bedienung auf Touchgeräten prüft kein Browsertest.

**Offene Prüfpunkte**

- Keine.

### `redaktion.approval` — Social-Media-Freigabe
Führt Beiträge durch Freigabe, fordert Änderungen an, protokolliert Entscheidungen und benachrichtigt Beteiligte. Der Reiter Redaktion ist auch in der Abgeordnetenansicht erreichbar, damit Freigaben nicht am fehlenden Zugang scheitern. Freigabe und Rücknahme laufen über denselben Status wie die Planung; eine Ablehnung wird als Änderungswunsch mit Begründung und Frist festgehalten. Der Freigabe-Reiter zeigt das protokollierte Ereignis (wer, wann, Zustandswechsel) aus social_content_approval_events.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** teilweise
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/redaktion/approval.ts`, `src/features/redaktion/approvalEvents.ts`, `src/features/redaktion/status.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `request_social_post_changes`, `notify_social_post_approved`, `queue_social_content_reapproval`, `reopen_social_content_after_variant_change`, `enforce_social_content_approval_permissions`, `log_social_content_approval_event`, `delete_social_content_item_notifications`
- **Tabellen:** `social_content_items`, `social_content_approval_events`, `social_approval_comments`
- **Abhängigkeiten:** `redaktion.planner`
- **Selbsttests:** `social-content-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/redaktion/approval.ts
- src/features/redaktion/hooks/useApprovalComments.ts
- src/components/my-work/myWorkTabs.ts
- src/features/dashboard/components/MyWorkView.tsx
- src/features/redaktion/approvalEvents.ts
- src/features/redaktion/hooks/useApprovalEvents.ts

**Bekannte Einschränkungen**

- Einreichen, Freigeben, Änderungswunsch mit Folgeaufgabe und das automatische Wiederöffnen nach geänderter Kanaltext-Zeile laufen im Selbsttest über die echten Trigger und RPCs samt Protokoll. Freie Kommentare ohne Änderungswunsch, Emoji-Reaktionen, die Push-Zustellung der Meldungen sowie Matrix-Chat und externe Veröffentlichung prüft das Szenario nicht. Den Fallback ohne hinterlegte verantwortliche Person (Aufgabe an die anlegende Person) prüft das Szenario nicht; es setzt von Anfang an eine verantwortliche Person und belegt die Auflösung über profiles.id zur Login-ID.
- Dass Abgeordnete den Reiter Redaktion in ihrer Ansicht sehen, prüft das Szenario Geschäftsregeln als reine Navigationsregel; ein Browsertest der Abgeordnetenansicht fehlt.
- Der Editor schreibt Freigabe und Board-Status nur noch gemeinsam über den gewählten Status. Eine Ablehnung ohne Änderungswunsch ist nicht mehr direkt wählbar; das Szenario prüft weiterhin den Weg über request_social_post_changes.
- Der Freigabeverlauf ist nur lesbar und wird beim Öffnen des Reiters sowie nach Kommentar und Änderungswunsch neu geladen; eine Echtzeit-Aktualisierung des Protokolls ist nicht abonniert. Die Anzeige selbst prüft kein Browsertest.

**Offene Prüfpunkte**

- Keine.

### `redaktion.assets-campaigns` — Social-Assets und Kampagnen
Verwaltet Bild-/Video-Assets und fasst Beiträge zu Kampagnen zusammen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** `src/features/redaktion/hooks/useSocialAssets.ts`, `src/features/redaktion/hooks/useSocialCampaigns.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `social_assets`, `social_campaigns`
- **Abhängigkeiten:** `redaktion.planner`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/redaktion/hooks/useSocialAssets.ts
- src/features/redaktion/hooks/useSocialCampaigns.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `redaktion.themenspeicher` — Themenspeicher und Hashtags
Sammelt Themenvorrat, überführt Notizen in den Themenspeicher und verwaltet Hashtag-Sets. Fehler beim Speichern oder Löschen eines Sets melden sich als Toast; nach erfolgreichem Löschen genügt die aktualisierte Liste als Rückmeldung, ohne zusätzlichen Erfolgs-Toast.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** teilweise
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/redaktion/components/Themenspeicher.tsx`, `src/features/redaktion/components/TransferToThemenspeicherDialog.tsx`
- **Services:** —
- **Hooks:** `src/features/redaktion/hooks/useTopicBacklog.ts`, `src/features/redaktion/hooks/useHashtagSets.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `queue_social_content_reapproval`
- **Tabellen:** `topic_backlog`, `social_hashtag_sets`
- **Abhängigkeiten:** —
- **Selbsttests:** `social-content-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/redaktion/components/Themenspeicher.tsx
- src/features/redaktion/hooks/useTopicBacklog.ts

**Bekannte Einschränkungen**

- Das Szenario legt ein Thema im Themenspeicher an und verwendet es für den Beitrag. Hashtag-Sets und der Transfer-Dialog werden nicht geprüft.

**Offene Prüfpunkte**

- Keine.

### `redaktion.calendar-reminders` — Redaktionskalender und Erinnerungen
Zeigt Redaktionstermine und besondere Tage und versendet Erinnerungen für geplante Beiträge.

- **Kategorie:** automatisiert
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `system`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/redaktion/components/Kalenderansicht.tsx`, `src/features/redaktion/components/PlannerCalendarGrid.tsx`
- **Services:** `src/features/redaktion/utils/fetchSpecialDays.ts`, `src/features/redaktion/utils/plannerRules.ts`, `src/features/redaktion/utils/plannerA11y.ts`
- **Hooks:** —
- **Edge Functions:** `social-planner-reminders`
- **Datenbankfunktionen:** —
- **Tabellen:** `social_content_items`, `social_planner_notes`
- **Abhängigkeiten:** `redaktion.planner`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/redaktion/components/Kalenderansicht.tsx
- supabase/functions/social-planner-reminders/index.ts

**Bekannte Einschränkungen**

- Anlegen und Notiz stehen im Kalender immer sichtbar und mindestens 44 px groß; die Bedienung auf Touchgeräten, die Tastaturführung und der Versand der Erinnerungen werden nicht über die Oberfläche geprüft.

**Offene Prüfpunkte**

- Keine.

### `press.releases` — Pressemitteilungen erstellen und freigeben
Verfasst Pressemitteilungen im Wizard, pflegt Revisionen und Kommentare und verfolgt den Status.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/news`
- **Frontend-Komponenten:** `src/components/press/PressReleasesList.tsx`, `src/components/press/PressReleaseWizard.tsx`, `src/components/press/PressReleaseEditor.tsx`, `src/components/press/RevisionCommentDialog.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `press_releases`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/press/PressReleaseWizard.tsx
- src/components/press/PressReleasesList.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `press.ghost` — Pressemitteilung nach Ghost veröffentlichen
Veröffentlicht Pressemitteilungen über die Ghost-API und protokolliert den Versand.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/press/GhostPublishDialog.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `publish-to-ghost`
- **Datenbankfunktionen:** —
- **Tabellen:** `press_releases`
- **Abhängigkeiten:** `press.releases`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/ghost-rsvp-widget`

**Nachweise im Quellcode**

- supabase/functions/publish-to-ghost/index.ts
- src/components/press/GhostPublishDialog.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `news.articles` — News-Artikel und Lesestatus
Zeigt News-Artikel, speichert Lesestatus und bereinigt alte Artikel.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/news`
- **Frontend-Komponenten:** `src/pages/NewsPage.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `cleanup_stale_news_articles`
- **Tabellen:** `news_articles`, `news_article_states`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/pages/NewsPage.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `news.email` — News per E-Mail versenden
Versendet News-Artikel als E-Mail auf Basis von Vorlagen.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/administration/NewsEmailTemplateManager.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `send-news-email`
- **Datenbankfunktionen:** —
- **Tabellen:** `news_email_templates`, `email_logs`
- **Abhängigkeiten:** `news.articles`, `integration.email`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/functions/send-news-email/index.ts
- src/components/administration/NewsEmailTemplateManager.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `chat.messages` — Interner Chat über Matrix
Stellt Räume, Nachrichten, Reaktionen, Anhänge und Lesestatus über den Matrix-Client bereit. Der Matrix-Zugangstoken liegt in `matrix_credentials` und ist über RLS nur für die eigene user_id lesbar – und nur in einem Büro, in dem die Person aktive Mitglied ist; beim Ausscheiden meldet der Server den Zugang am Homeserver ab (`_shared/matrixRevocation.ts`), bevor die Zeile entfällt. Die Policy stützt die Leseberechtigung ausdrücklich auf `user_belongs_to_tenant` (aktive Mitgliedschaft); unabhängig vom Weg des Ausscheidens legt ein Trigger auf `user_tenant_memberships` eine Anforderung in `matrix_revocation_outbox` an, die `revoke-matrix-access` regelmäßig abarbeitet und erst schließt, wenn keine Zugangszeile mehr liegt – ein nicht erreichbarer Homeserver wird dadurch erneut versucht statt nur protokolliert. Die Sicherungsbestätigung des Wiederherstellungsschlüssels ist technisch belegt: Secret Storage bereit, Rücklesetest der gespeicherten Geheimnisse mit dem Schlüssel, aktive und vertrauenswürdige Schlüsselsicherung mit passendem Schlüssel (`matrixBackupVerification`); ohne diesen Nachweis lässt der Dialog nicht bestätigen. Tokens, die vor der Trennung von `profiles` gespeichert wurden, standen büroweit lesbar und tragen `legacy_exposed`: Die Oberfläche benutzt sie nicht mehr, verlangt eine neue Anmeldung und die Aktion `revokeLegacyMatrixCredentials` meldet sie kontrolliert am Homeserver ab. Matrix-ID und Homeserver bleiben am Profil, weil sie keine Geheimnisse sind. Die Spalte `profiles.matrix_access_token` entfällt. Beim Abmelden wird der eigene Zugang zusätzlich best-effort und awaited mit Zeitlimit über `revoke-matrix-session` am Homeserver entwertet (`logout/all`); erst nach Bestätigung oder `M_UNKNOWN_TOKEN` entfällt die Zugangszeile. Ein Fehlschlag oder Zeitlimit verhindert die lokale Abmeldung nicht, sondern erscheint als eigener Schritt „Matrix-Server-Zugang“ im Abmeldebericht.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/chat`
- **Frontend-Komponenten:** `src/components/chat/MatrixChatView.tsx`, `src/components/chat/ChatMessages.tsx`, `src/components/chat/RoomList.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `revoke-matrix-access`, `revoke-matrix-session`
- **Datenbankfunktionen:** `auto_archive_message`, `check_message_completion`, `enqueue_matrix_revocation_on_membership_end`, `resolve_matrix_revocation_outbox`, `reset_matrix_credential_legacy_exposure`, `mark_message_read`, `send_message`, `reset_matrix_credential_legacy_exposure`, `enqueue_matrix_revocation_on_membership_end`, `resolve_matrix_revocation_outbox`
- **Tabellen:** `messages`, `message_recipients`, `message_confirmations`, `matrix_credentials`, `matrix_revocation_outbox`
- **Abhängigkeiten:** —
- **Selbsttests:** `access-boundaries`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/matrix-credentials.md`

**Nachweise im Quellcode**

- src/components/chat/MatrixChatView.tsx
- src/contexts/matrix/MatrixClientProvider.tsx
- src/contexts/MatrixUnreadContext.tsx
- src/components/chat/MatrixLoginForm.tsx
- supabase/legacy/migrations/20261129130000_matrix_credentials_table.sql
- supabase/legacy/migrations/20261129140000_matrix_credentials_membership_read.sql
- supabase/functions/_shared/matrixRevocation.ts
- supabase/legacy/migrations/20261129150000_matrix_credentials_legacy_exposure.sql
- supabase/legacy/migrations/20261129170000_matrix_credentials_active_membership_policy.sql
- supabase/legacy/migrations/20261129171000_matrix_revocation_outbox.sql
- supabase/functions/revoke-matrix-access/index.ts
- supabase/functions/revoke-matrix-session/index.ts
- src/features/privacy/matrixRevocationQueue.test.ts
- src/features/privacy/matrixServerRevocation.ts
- src/features/privacy/matrixServerRevocation.test.ts
- src/features/privacy/matrixCredentialTrust.ts
- src/features/privacy/matrixBackupVerification.ts
- src/features/privacy/matrix-backup-verification.test.ts
- src/features/privacy/matrix-credential-trust.test.ts
- src/features/privacy/matrix-credentials-revocation.test.ts

**Bekannte Einschränkungen**

- Der Matrix-Zugangstoken liegt in `matrix_credentials`; ein schreibender Selbsttest würde echte Zugangsdaten überschreiben, deshalb prüft `own-matrix-token-only` nur die Lesetrennung, die Mitgliedschaft der gelesenen Büros und das Fehlen der alten Profilspalte.
- Ein büroweiter Lesezugriff auf fremde Zugangsdaten ist nicht per Testkonto geprüft, weil dafür zwei Konten im selben Büro nötig sind.
- Die Lesesperre für Ausgeschiedene (RLS mit `get_user_tenant_ids`) ist nicht mit einem echten ausgeschiedenen Konto geprüft; der Selbsttest prüft nur, dass jede gelesene Zeile in einem aktiven Büro liegt.
- Die Sperrung beim Ausscheiden ist als Regel geprüft (Selbsttest-Schritt matrix-offboarding-revocation, Unit-Test); ein echter Homeserver-Aufruf mit einem Access-Token läuft nicht automatisiert.
- Der Scheduler-Lauf für `matrix_revocation_outbox` startet nur, wenn `app.settings.supabase_url` und `app.settings.matrix_revocation_secret` gesetzt sind; ohne diese Einstellungen bleiben Anforderungen offen, bis der Lauf manuell mit Service-Role angestoßen wird. Ein Wiederholungslauf gegen einen echten, zeitweise nicht erreichbaren Homeserver ist nicht getestet.
- Der Altbestand (`legacy_exposed`) ist als Markierung und Regel geprüft (Logikschritt legacy-matrix-token-revocation); der Widerruf läuft nur auf Anforderung eines Plattform-Admins, nicht zeitgesteuert, und ein bereits kopierter Token bleibt bis zu dieser Abmeldung gültig.
- Ob ein belasteter Token tatsächlich abgerufen wurde, lässt sich nicht feststellen; die Markierung unterstellt die nicht ausschließbare Offenlegung für alle vor der Trennung gespeicherten Tokens.
- Die Sicherungsprüfung belegt den Serverzustand (Secret Storage, lesbare Geheimnisse, vertrauenswürdige Schlüsselsicherung), nicht den Aufbewahrungsort der Kopie: Ob der Nutzer den Schlüssel wirklich sicher abgelegt hat, bleibt seine Angabe.
- Ein echter Wiederherstellungstest auf einem zweiten Gerät läuft nicht automatisiert; geprüft sind die Regeln mit erfundenen CryptoApi-Antworten (Selbsttest-Schritt recovery-key-backup-verification, Unit-Test).
- Die serverseitige Entwertung beim Abmelden ist als Zeitlimit-, Erfolgs- und Fehlerregel geprüft (Selbsttest-Schritt matrix-server-revocation, matrixServerRevocation.test.ts); der echte Aufruf von revoke-matrix-session gegen einen Homeserver ist nicht automatisiert getestet. Ohne erreichbaren Homeserver bleibt die Zugangszeile liegen und der Schritt im Abmeldebericht offen.

**Offene Prüfpunkte**

- Keine.

### `news.matrix` — News über Matrix verteilen
Veröffentlicht News-Artikel in Matrix-Räumen und protokolliert die Zustellung. Die Matrix-Verbindung liegt unter Einstellungen → Kommunikation.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `mitarbeiter`, `system`
- **Routen:** `/settings?tab=kommunikation`
- **Frontend-Komponenten:** `src/components/admin/MatrixSettings.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `send-news-matrix`
- **Datenbankfunktionen:** —
- **Tabellen:** `news_articles`, `matrix_subscriptions`
- **Abhängigkeiten:** `news.articles`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/matrix-chatbot-integration.md`

**Nachweise im Quellcode**

- supabase/functions/send-news-matrix/index.ts
- src/components/admin/MatrixSettings.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `chat.matrix-bot` — Matrix-Bot und morgendliche Begrüßung
Verbindet das Büro mit einem Matrix-Bot und versendet morgendliche Zusammenfassungen.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`, `abgeordneter`, `bueroleitung`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `matrix-bot-handler`, `send-matrix-morning-greeting`
- **Datenbankfunktionen:** —
- **Tabellen:** `matrix_bot_logs`, `matrix_morning_settings`, `matrix_subscriptions`
- **Abhängigkeiten:** `chat.messages`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/functions/matrix-bot-handler/index.ts
- supabase/functions/send-matrix-morning-greeting/index.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Der Bot-Handler ist JWT-geschützt, aber der fachliche Befehlsraum ist nicht dokumentiert.

### `chat.team-announcements` — Team-Ankündigungen
Veröffentlicht Ankündigungen im Team und merkt sich Ausblendungen je Nutzer.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** `src/hooks/useTeamAnnouncements.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `team_announcements`, `team_announcement_dismissals`
- **Abhängigkeiten:** `chat.messages`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/hooks/useTeamAnnouncements.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `widget.matrix-website` — Matrix-Website-Widget
Bindet einen Website-Chat als Matrix-Widget ein und nimmt Rückmeldungen und Verbesserungsvorschläge entgegen.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `oeffentlich`, `admin`, `bueroleitung`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/matrix-widget/MatrixWebsiteWidget.tsx`, `src/components/administration/MatrixWidgetAdmin.tsx`
- **Services:** `src/features/matrix-widget/api.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `create_matrix_widget_improvement_trigger`
- **Tabellen:** `matrix_widget_callback_requests`, `matrix_widget_improvement_triggers`, `matrix_widget_message_feedback`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/matrix-chatbot-integration.md`

**Nachweise im Quellcode**

- src/features/matrix-widget/MatrixWebsiteWidget.tsx
- src/components/administration/MatrixWidgetAdmin.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
