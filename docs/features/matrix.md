# Funktions- und Testabdeckungsmatrix

_Auto-generiert mit `npm run update:feature-catalog`. Nicht von Hand bearbeiten._

Die Spalten zählen **zugeordnete** Prüfungen, nicht bestandene Läufe. „Ergebnis" stammt aus `src/features/selftest/last-runs.json" (importiert mit `npm run sync:selftest-results`); ohne Laufnachweis steht dort der deklarierte Katalogwert `nicht-ausgefuehrt` oder `unbekannt`.

| Funktion | Bereich | Kategorie | Implementierung | Einbindung | Abdeckung | Ergebnis | Selbsttests | Unit | Integration | Browser | Doku |
|---|---|---|---|---|---|---|---:|---:|---:|---:|---|
| `notifications.inbox` | arbeitsbereich | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `notifications.preferences` | arbeitsbereich | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | nein |
| `privacy.local-data` | arbeitsbereich | sicherheit | implementiert | UI | Unit-Test | bestanden | 1 | 10 | 0 | 0 | ja |
| `mywork.dashboard.today-priorities` | arbeitsbereich | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 6 | 7 | 0 | 0 | ja |
| `mywork.tabs` | arbeitsbereich | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `mywork.dashboard` | arbeitsbereich | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 4 | 3 | 1 | 0 | ja |
| `mywork.quick-access` | arbeitsbereich | fachlich | implementiert | UI | Integrationstest | bestanden | 0 | 0 | 1 | 0 | nein |
| `mywork.office-preparation-list` | arbeitsbereich | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 2 | 0 | 0 | ja |
| `mobile.app` | arbeitsbereich | fachlich | teilweise | ohne Einbindung | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `mywork.personal-sidebar` | arbeitsbereich | technisch | implementiert | UI | Integrationstest | nicht-ausgefuehrt | 0 | 1 | 1 | 0 | nein |
| `mywork.navigation-previews` | arbeitsbereich | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `profile.edit` | arbeitsbereich | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `quicknotes.retention` | arbeitsbereich | sicherheit | implementiert | systemseitig | Unit-Test | bestanden | 1 | 1 | 0 | 0 | ja |
| `quicknotes.checklists` | arbeitsbereich | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `quicknotes.page` | arbeitsbereich | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `quicknotes.drag-sort` | arbeitsbereich | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `quicknotes.offline` | arbeitsbereich | fachlich | implementiert | UI | Unit-Test | unbekannt | 1 | 7 | 0 | 0 | ja |
| `quicknotes.manage` | arbeitsbereich | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 13 | 0 | 0 | ja |
| `quicknotes.quotas` | arbeitsbereich | sicherheit | implementiert | systemseitig | Unit-Test | bestanden | 1 | 3 | 0 | 0 | ja |
| `quicknotes.search` | arbeitsbereich | fachlich | implementiert | UI | Unit-Test | bestanden | 1 | 3 | 0 | 0 | ja |
| `search.global` | arbeitsbereich | fachlich | implementiert | UI | Integrationstest | bestanden | 0 | 0 | 2 | 0 | nein |
| `platform.auth` | arbeitsbereich | sicherheit | implementiert | UI | Selbsttest | bestanden | 1 | 5 | 0 | 0 | ja |
| `platform.self-registration` | arbeitsbereich | sicherheit | entfernt | nicht anwendbar | Unit-Test | bestanden | 0 | 1 | 0 | 0 | nein |
| `tasks.classic-view` | aufgaben | fachlich | veraltet | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `tasks.batch-select` | aufgaben | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `tasks.archive` | aufgaben | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | ja |
| `tasks.complete` | aufgaben | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 2 | 1 | 0 | 0 | ja |
| `tasks.edit` | aufgaben | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `tasks.subtasks` | aufgaben | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `tasks.quick-capture` | aufgaben | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `tasks.create` | aufgaben | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `tasks.nudge` | aufgaben | automatisiert | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `tasks.snooze` | aufgaben | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | nein |
| `tasks.deadline` | aufgaben | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `tasks.annual` | aufgaben | automatisiert | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | ja |
| `tasks.handover-stafette` | aufgaben | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | ja |
| `tasks.ball-owner` | aufgaben | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | nein |
| `tasks.search-filter` | aufgaben | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `tasks.link-document` | aufgaben | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `tasks.link-decision` | aufgaben | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | ja |
| `tasks.link-case` | aufgaben | fachlich | implementiert | systemseitig | Unit-Test | unbekannt | 0 | 2 | 0 | 0 | nein |
| `tasks.templates` | aufgaben | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `tasks.recurring` | aufgaben | automatisiert | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | ja |
| `tasks.assign` | aufgaben | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | nein |
| `exchange.workspace` | austausch | fachlich | veraltet | rollenabhängig | Selbsttest | bestanden | 1 | 0 | 2 | 0 | ja |
| `automation.runs` | automation | automatisiert | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `automation.office-packages` | automation | automatisiert | implementiert | rollenabhängig | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `automation.annual-routines` | automation | administrativ | implementiert | rollenabhängig | Unit-Test | unbekannt | 1 | 2 | 0 | 0 | nein |
| `automation.rss` | automation | integration | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `automation.templates` | automation | administrativ | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `automation.rules` | automation | administrativ | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `automation.conditions` | automation | automatisiert | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `automation.rule-validation` | automation | administrativ | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `automation.rule-versions` | automation | administrativ | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `automation.task-packages` | automation | automatisiert | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `automation.routine-packages` | automation | automatisiert | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `automation.workflows` | automation | administrativ | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `automation.webhooks` | automation | integration | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `automation.calendar-schedule` | automation | technisch | implementiert | systemseitig | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `automation.scheduler` | automation | automatisiert | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `annotations.relocate` | dokumente | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `annotations.export` | dokumente | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `annotations.history` | dokumente | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `annotations.create` | dokumente | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | ja |
| `annotations.tasks` | dokumente | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `annotations.ocr` | dokumente | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `letters.export` | dokumente | fachlich | implementiert | UI | Unit-Test | nicht-ausgefuehrt | 0 | 3 | 0 | 0 | nein |
| `letters.archive` | dokumente | automatisiert | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `letters.create` | dokumente | fachlich | implementiert | rollenabhängig | Unit-Test | unbekannt | 0 | 6 | 0 | 0 | ja |
| `letters.workflow` | dokumente | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 1 | 0 | ja |
| `letters.collaboration` | dokumente | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `letters.attachments` | dokumente | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `letters.templates` | dokumente | administrativ | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `documents.upload-version` | dokumente | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `documents.details` | dokumente | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | nein |
| `documents.contacts` | dokumente | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `documents.email` | dokumente | integration | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `documents.list` | dokumente | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | ja |
| `decisions.vote` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 1 | 0 | ja |
| `decisions.change-vote` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 1 | 0 | nein |
| `decisions.outcome-rules` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.phase-model` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.comments` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | ja |
| `decisions.withdraw-vote` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 2 | 0 | 1 | 0 | nein |
| `decisions.attachments` | entscheidungen | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `decisions.create` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.archive` | entscheidungen | automatisiert | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.lifecycle-audit` | entscheidungen | automatisiert | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.edit-transaction` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.email` | entscheidungen | integration | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `decisions.register` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | ja |
| `decisions.token-security` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.remind` | entscheidungen | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `decisions.follow-ups` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 2 | 0 | 1 | 0 | ja |
| `decisions.fraktion-procedures` | entscheidungen | fachlich | deaktiviert | UI | Integrationstest | bestanden | 1 | 0 | 1 | 0 | ja |
| `decisions.matrix` | entscheidungen | integration | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.comment-mentions` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.result-summary` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.digest-items` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.notification-email` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | ja |
| `decisions.deadline-reminders` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.creator-deadline-warnings` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.notification-digest` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.inbox-hygiene` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.notification-actions` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.daily-digest` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.delivery-preferences` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.notification-metrics` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.security-boundaries` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.server-rules` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.tenant-scope` | entscheidungen | fachlich | implementiert | UI | Unit-Test | bestanden | 1 | 0 | 1 | 0 | ja |
| `decisions.participants` | entscheidungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | ja |
| `decisions.search-pagination` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.typed-references` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `decisions.outbox-hardening` | entscheidungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `fraktion.arbeitskreise` | fraktion | fachlich | veraltet | rollenabhängig | Selbsttest | bestanden | 1 | 0 | 1 | 0 | ja |
| `fraktion.berater-werkbank` | fraktion | fachlich | veraltet | rollenabhängig | Selbsttest | bestanden | 1 | 0 | 1 | 0 | ja |
| `fraktion.fachvermerke` | fraktion | fachlich | veraltet | rollenabhängig | Selbsttest | bestanden | 1 | 0 | 1 | 0 | ja |
| `fraktion.startseite` | fraktion | fachlich | implementiert | rollenabhängig | Selbsttest | bestanden | 1 | 0 | 0 | 0 | ja |
| `chat.messages` | kommunikation | fachlich | implementiert | UI | Selbsttest | bestanden | 1 | 0 | 0 | 0 | ja |
| `chat.matrix-bot` | kommunikation | integration | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `chat.team-announcements` | kommunikation | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `widget.matrix-website` | kommunikation | integration | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `news.email` | kommunikation | integration | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `news.matrix` | kommunikation | integration | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `news.articles` | kommunikation | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `press.ghost` | kommunikation | integration | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `press.releases` | kommunikation | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `redaktion.calendar-reminders` | kommunikation | automatisiert | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `redaktion.assets-campaigns` | kommunikation | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `redaktion.approval` | kommunikation | fachlich | implementiert | rollenabhängig | teilweise | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `redaktion.planner` | kommunikation | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `redaktion.themenspeicher` | kommunikation | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `contacts.bulk` | kontakte | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `contacts.briefing-memory` | kontakte | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `contacts.fundings` | kontakte | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `contacts.activities` | kontakte | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | nein |
| `contacts.privacy` | kontakte | sicherheit | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `contacts.import` | kontakte | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `contacts.stakeholders` | kontakte | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `contacts.duplicates` | kontakte | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `contacts.merge` | kontakte | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | ja |
| `contacts.list-search` | kontakte | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | nein |
| `contacts.create` | kontakte | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `contacts.edit` | kontakte | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `contacts.archive` | kontakte | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `contacts.detail` | kontakte | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `contacts.tags-topics` | kontakte | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `contacts.distribution-lists` | kontakte | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `employees.export-stats` | mitarbeit | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `employees.requests` | mitarbeit | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `employees.protocol` | mitarbeit | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 2 | 1 | 0 | 0 | ja |
| `employees.preparation` | mitarbeit | automatisiert | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `employees.action-tasks` | mitarbeit | fachlich | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | nein |
| `employees.meetings` | mitarbeit | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `employees.review` | mitarbeit | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `employees.wellbeing` | mitarbeit | sicherheit | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `hr.templates` | mitarbeit | administrativ | implementiert | rollenabhängig | Unit-Test | unbekannt | 0 | 2 | 0 | 0 | nein |
| `hr.offboarding` | mitarbeit | fachlich | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `hr.onboarding` | mitarbeit | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 2 | 0 | 0 | ja |
| `teamrituals.games` | mitarbeit | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | ja |
| `teamrituals.weekly` | mitarbeit | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 2 | 0 | 0 | ja |
| `timetracking.entries` | mitarbeit | fachlich | implementiert | rollenabhängig | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `timetracking.annual-tasks` | mitarbeit | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `timetracking.vacation` | mitarbeit | fachlich | implementiert | rollenabhängig | Unit-Test | bestanden | 0 | 4 | 0 | 0 | nein |
| `timetracking.admin` | mitarbeit | administrativ | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `responsibilities.coverage` | mitarbeit | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `responsibilities.matrix` | mitarbeit | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 2 | 0 | 0 | nein |
| `responsibilities.suggest` | mitarbeit | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 2 | 0 | 0 | nein |
| `dossiers.manage` | organisation | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `dossiers.entries` | organisation | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `dossiers.sources` | organisation | integration | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `dossiers.links-stakeholders` | organisation | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `dossiers.search` | organisation | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `dossiers.capture-radar` | organisation | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `dossiers.talking-points` | organisation | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `drucksachen.view` | organisation | fachlich | entfernt | ohne Einbindung | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `facts.manage` | organisation | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `meetings.agenda` | organisation | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `meetings.jour-fixe` | organisation | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `meetings.zombie-points` | organisation | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | nein |
| `meetings.archive` | organisation | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `meetings.decisions` | organisation | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `meetings.protocol` | organisation | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `meetings.templates` | organisation | administrativ | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `topics.ministry-cloud` | organisation | automatisiert | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `topics.convert-catalog` | organisation | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `topics.manage` | organisation | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | nein |
| `integration.push` | schnittstellen | integration | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `integration.edge-contract-tests` | schnittstellen | sicherheit | implementiert | nicht anwendbar | Security-Test | unbekannt | 0 | 1 | 0 | 0 | ja |
| `integration.egress-monitoring` | schnittstellen | sicherheit | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `integration.email` | schnittstellen | integration | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `integration.geocoding` | schnittstellen | integration | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `integration.calendar-sync` | schnittstellen | integration | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `integration.ics` | schnittstellen | integration | implementiert | rollenabhängig | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | ja |
| `integration.ai-suggestions` | schnittstellen | integration | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `integration.transcription` | schnittstellen | integration | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `integration.unsplash` | schnittstellen | integration | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `appointments.transit-connection` | termine | fachlich | implementiert | UI | Unit-Test | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | nein |
| `appointments.travel-weather-suggestions` | termine | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 3 | 0 | 0 | nein |
| `appointments.briefing-live` | termine | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `appointments.feedback-drafts` | termine | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 4 | 0 | 0 | nein |
| `appointments.briefing` | termine | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 2 | 3 | 0 | 0 | ja |
| `appointments.focus-templates` | termine | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 2 | 0 | 0 | nein |
| `appointments.jour-fixe` | termine | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `calendar.holidays` | termine | automatisiert | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `calendar.guests` | termine | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | nein |
| `calendar.private-appointments` | termine | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `calendar.create-appointment` | termine | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 2 | 0 | 0 | nein |
| `calendar.edit-move` | termine | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | nein |
| `calendar.invitations` | termine | integration | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `calendar.reminders` | termine | automatisiert | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `calendar.view` | termine | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `calendar.categories-locations` | termine | administrativ | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `appointments.debrief` | termine | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 2 | 4 | 0 | 0 | nein |
| `appointments.feedback` | termine | automatisiert | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `daily.briefing` | termine | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 2 | 29 | 0 | 0 | ja |
| `calendar.polls` | termine | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `appointments.requests` | termine | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 2 | 0 | 0 | 0 | ja |
| `appointments.preparation` | termine | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `events.legacy-rsvp` | veranstaltungen | fachlich | veraltet | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `events.rsvp-public` | veranstaltungen | integration | implementiert | UI | Integrationstest | unbekannt | 0 | 0 | 0 | 1 | ja |
| `events.invitations` | veranstaltungen | integration | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `events.speakers-documents` | veranstaltungen | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `events.plan` | veranstaltungen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `events.checklist` | veranstaltungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `polls.respond` | veranstaltungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `polls.manage` | veranstaltungen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | nein |
| `polls.availability` | veranstaltungen | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `admin.workspace` | verwaltung | administrativ | implementiert | rollenabhängig | Unit-Test | unbekannt | 0 | 2 | 0 | 0 | ja |
| `admin.audit-log` | verwaltung | sicherheit | implementiert | rollenabhängig | Unit-Test | nicht-ausgefuehrt | 0 | 1 | 1 | 0 | ja |
| `admin.bulk-audit` | verwaltung | sicherheit | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `admin.performance` | verwaltung | administrativ | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `admin.maintenance` | verwaltung | automatisiert | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `platform.theme-selection` | verwaltung | technisch | implementiert | UI | Unit-Test | bestanden | 0 | 1 | 0 | 0 | nein |
| `admin.data-lint` | verwaltung | administrativ | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `admin.gdpr` | verwaltung | sicherheit | implementiert | rollenabhängig | Integrationstest | bestanden | 1 | 1 | 1 | 0 | ja |
| `admin.templates-senders` | verwaltung | administrativ | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `admin.configuration` | verwaltung | administrativ | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `admin.onboarding-login` | verwaltung | administrativ | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `settings.personal-tabs` | verwaltung | fachlich | implementiert | UI | Unit-Test | nicht-ausgefuehrt | 0 | 1 | 0 | 0 | nein |
| `admin.users-sessions` | verwaltung | administrativ | implementiert | rollenabhängig | Unit-Test | unbekannt | 0 | 2 | 0 | 0 | ja |
| `admin.fraktion-roles` | verwaltung | administrativ | implementiert | rollenabhängig | Selbsttest | bestanden | 1 | 3 | 3 | 0 | ja |
| `admin.tenant-topology` | verwaltung | administrativ | implementiert | rollenabhängig | Selbsttest | unbekannt | 1 | 0 | 3 | 0 | ja |
| `admin.tenants` | verwaltung | administrativ | implementiert | rollenabhängig | Unit-Test | unbekannt | 0 | 2 | 1 | 0 | ja |
| `admin.feature-catalog` | verwaltung | administrativ | implementiert | rollenabhängig | Unit-Test | unbekannt | 0 | 7 | 0 | 0 | ja |
| `admin.selftest-center` | verwaltung | administrativ | implementiert | rollenabhängig | Unit-Test | nicht-ausgefuehrt | 0 | 4 | 0 | 1 | ja |
| `admin.system-pulse` | verwaltung | administrativ | implementiert | rollenabhängig | Unit-Test | bestanden | 0 | 4 | 0 | 0 | ja |
| `admin.test-data-collaboration` | verwaltung | administrativ | implementiert | rollenabhängig | Unit-Test | bestanden | 1 | 2 | 0 | 0 | ja |
| `admin.test-data` | verwaltung | administrativ | implementiert | rollenabhängig | Unit-Test | nicht-ausgefuehrt | 1 | 3 | 0 | 0 | ja |
| `admin.action-permissions` | verwaltung | sicherheit | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 1 | 0 | nein |
| `admin.roles` | verwaltung | administrativ | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `admin.feature-flags` | verwaltung | administrativ | implementiert | Feature Flag | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `admin.field-permissions` | verwaltung | sicherheit | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `admin.permissions-explorer` | verwaltung | administrativ | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | ja |
| `admin.edge-function-security` | verwaltung | sicherheit | implementiert | nicht anwendbar | kein Test | unbekannt | 0 | 0 | 0 | 0 | ja |
| `admin.security-cockpit` | verwaltung | sicherheit | implementiert | rollenabhängig | Unit-Test | bestanden | 0 | 3 | 0 | 0 | ja |
| `admin.access-boundaries` | verwaltung | sicherheit | implementiert | nicht anwendbar | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | ja |
| `platform.notification-dispatch` | verwaltung | technisch | implementiert | systemseitig | teilweise | nicht-ausgefuehrt | 2 | 1 | 0 | 0 | nein |
| `platform.notification-delivery-legacy-policy` | verwaltung | technisch | entfernt | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `cases.close-archive` | vorgaenge | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | ja |
| `cases.delete` | vorgaenge | fachlich | implementiert | rollenabhängig | Unit-Test | nicht-ausgefuehrt | 0 | 1 | 0 | 0 | ja |
| `cases.escalation` | vorgaenge | automatisiert | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `cases.interactions` | vorgaenge | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `cases.confidentiality` | vorgaenge | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | ja |
| `cases.timeline` | vorgaenge | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 2 | 0 | 0 | ja |
| `cases.steps` | vorgaenge | fachlich | implementiert | systemseitig | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `cases.legacy-routes` | vorgaenge | fachlich | veraltet | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `cases.create` | vorgaenge | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `casefiles.document-upload` | vorgaenge | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `casefiles.manage` | vorgaenge | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `casefiles.links` | vorgaenge | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `casefiles.notes` | vorgaenge | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `casefiles.status-workflow` | vorgaenge | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `parlis.initiative-rankings` | vorgaenge | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `parlis.ministry-topics` | vorgaenge | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `parlis.ministry-history` | vorgaenge | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | nein |
| `parlis.proceedings` | vorgaenge | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 2 | 5 | 0 | 0 | nein |
| `cases.triage` | vorgaenge | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | ja |
| `cases.handover` | vorgaenge | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 2 | 1 | 0 | 0 | ja |
| `cases.link-letter` | vorgaenge | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `cases.link-decision` | vorgaenge | fachlich | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `cases.link-appointment` | vorgaenge | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `election.deputy-results` | wahl | fachlich | implementiert | UI | Unit-Test | unbekannt | 1 | 0 | 0 | 0 | nein |
| `election.analysis-map` | wahl | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `election.analysis-navigation` | wahl | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `election.research-workbench` | wahl | fachlich | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `election.state-history` | wahl | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `election.parliament-protocols` | wahl | integration | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `election.seat-distribution` | wahl | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `election.analysis` | wahl | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 2 | 0 | 0 | ja |
| `election.turnout` | wahl | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `election.history.audit` | wahl | sicherheit | entfernt | ohne Einbindung | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `election.history.quality` | wahl | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `election.history.portraits` | wahl | integration | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `election.history.assembly` | wahl | automatisiert | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `election.history.factions` | wahl | fachlich | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `election.history.mandates` | wahl | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `election.history.districts-geometry` | wahl | fachlich | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | ja |
| `election.history.candidacies` | wahl | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `election.history.state-lists` | wahl | fachlich | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `election.history.people` | wahl | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
| `election.history.periods` | wahl | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | ja |
| `election.representatives` | wahl | integration | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `election.districts-import` | wahl | integration | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `election.map` | wahl | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 1 | ja |
| `knowledge.management` | wissen | administrativ | implementiert | rollenabhängig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `knowledge.answer` | wissen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | nein |
| `knowledge.short-answer` | wissen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 1 | 0 | 0 | nein |
| `knowledge.global-question` | wissen | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `knowledge.ask` | wissen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 2 | 1 | 0 | 0 | ja |
| `knowledge.legal-usage` | wissen | administrativ | implementiert | rollenabhängig | Selbsttest | bestanden | 2 | 0 | 0 | 0 | nein |
| `knowledge.law-change-impacts` | wissen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 3 | 0 | 0 | ja |
| `knowledge.legal-watchlist` | wissen | fachlich | implementiert | UI | Selbsttest | bestanden | 1 | 0 | 2 | 0 | ja |
| `knowledge.law-chronicle` | wissen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 4 | 0 | 0 | ja |
| `knowledge.law-text-reader` | wissen | fachlich | implementiert | UI | Selbsttest | bestanden | 1 | 17 | 0 | 0 | ja |
| `knowledge.law-faction-notes` | wissen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 2 | 1 | 0 | ja |
| `knowledge.law-topics` | wissen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 1 | 0 | nein |
| `knowledge.legal-quality` | wissen | administrativ | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 2 | 1 | 0 | ja |
| `knowledge.law-provision-notes` | wissen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `knowledge.law-search-assist` | wissen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 3 | 0 | 0 | ja |
| `knowledge.legal-import` | wissen | fachlich | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 7 | 0 | 0 | ja |
| `knowledge.law-fulltext-search` | wissen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 5 | 0 | 0 | ja |
| `knowledge.law-annotations` | wissen | fachlich | implementiert | UI | Selbsttest | bestanden | 1 | 9 | 0 | 0 | ja |
| `knowledge.legal-admin` | wissen | fachlich | implementiert | UI | Selbsttest | bestanden | 1 | 3 | 2 | 0 | ja |
| `knowledge.legal-corpus` | wissen | fachlich | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `knowledge.laws-catalog` | wissen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 2 | 10 | 0 | 0 | ja |
| `knowledge.law-proceedings` | wissen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 1 | 10 | 1 | 0 | ja |
| `knowledge.law-links` | wissen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 2 | 13 | 0 | 0 | ja |
| `knowledge.validity` | wissen | automatisiert | implementiert | systemseitig | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | ja |
| `knowledge.versions` | wissen | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `knowledge.review` | wissen | fachlich | implementiert | rollenabhängig | Selbsttest | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | ja |
| `knowledge.permissions` | wissen | sicherheit | implementiert | systemseitig | Selbsttest | nicht-ausgefuehrt | 2 | 3 | 0 | 0 | ja |
| `knowledge.attachments` | wissen | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `knowledge.sources` | wissen | fachlich | implementiert | UI | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `knowledge.tags` | wissen | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 2 | 0 | 0 | nein |
| `knowledge.persons` | wissen | fachlich | implementiert | UI | Unit-Test | unbekannt | 0 | 1 | 0 | 0 | nein |
| `knowledge.search` | wissen | fachlich | implementiert | UI | Selbsttest | nicht-ausgefuehrt | 2 | 6 | 0 | 2 | ja |
| `knowledge.collaboration` | wissen | integration | implementiert | systemseitig | kein Test | nicht-ausgefuehrt | 0 | 0 | 0 | 0 | nein |
| `knowledge.comments-follow` | wissen | fachlich | implementiert | UI | teilweise | nicht-ausgefuehrt | 1 | 0 | 0 | 0 | nein |
