# Entscheidungen: explizite Mandantenauswahl

## Ziel

Eine Entscheidungs-ID allein reicht nicht aus, um einen Mandanten auszuwählen.
Jeder Entscheidungsaufruf trägt seinen Zielmandanten ausdrücklich mit:

- die Oberfläche liest ihn aus `useTenant().currentTenant`,
- die zentrale API `src/features/decisions/api.ts` nimmt einen optionalen
  `DecisionRequestContext` entgegen und löst ihn **einmal am Aufrufbeginn** auf,
- `loadDecisionPage` bevorzugt den Request-Kontext, akzeptiert den bisherigen
  direkten `tenantId` weiter und fällt nur ohne beides auf den validierten
  aktiven Scope (`setActiveTenantScope`) zurück,
- jede RPC schreibt denselben Mandanten in ihre Parameter (`_tenant_id` bzw.
  `p_tenant_id`) **und** in `x-tenant-id`,
- jede direkte Abfrage filtert `task_decisions` nach `tenant_id` und setzt
  denselben Header; Kindabfragen ohne eigene `tenant_id` erhalten ihn ebenfalls,
- asynchrone Folgeschritte verwenden den vor dem ersten `await` aufgelösten
  Mandanten weiter und lesen nicht erneut den globalen Scope.

Der Mandantenwechsel leert den QueryClient und setzt den aktiven Scope neu.
Dadurch können keine Antworten aus dem vorherigen Mandanten in einem neuen
Kontext weiterverwendet werden.

## Parallele Request-Kontexte

Ein ausdrücklicher `DecisionRequestContext` erlaubt mehrere Büro- und
Fraktionskontexte parallel, ohne den global aktiven Mandanten zu wechseln:

- Die API setzt RPC-Parameter und `x-tenant-id` gemeinsam aus demselben Ziel.
- Der Fetch-Guard verwendet bei vorhandenem `x-tenant-id` genau diesen
  Zielmandanten für URL-Filter, Schreibdaten und Kindtabellen.
- Ein globaler Mandantenwechsel beendet eine ausdrückliche Anfrage nicht mit
  `TENANT_SCOPE_CHANGED`; ihre Antwort bleibt an den Zielmandanten gebunden.
- Ohne ausdrücklichen Header bleibt das bisherige Verhalten mit aktivem Scope
  und Wechselprüfung unverändert.
- Widersprechen sich Header und RPC-Parameter, antwortet der Guard mit
  `TENANT_SCOPE_CONFLICT`; die Server-Guards und RLS bleiben maßgeblich.
- `decisionQueryKey` hängt denselben Zielmandanten an einen Query-Key an.

## Persönliche Fraktionskontexte

`src/features/decisions/usePersonalDecisionContexts.ts` leitet die persönlichen
Kontexte aus den aktiven `user_tenant_memberships` ab:

- Das aktive Büro bleibt der globale `currentTenant`. Seine organisatorische
  Zuordnung wird nicht verändert.
- Jede aktive Fraktionsmitgliedschaft wird mit
  `fraktion_decision_capabilities` geprüft. Nur `read=true` erzeugt einen
  Kontext; die Freischaltsperre bleibt damit unverändert wirksam.
- Fraktionskontexte werden nur online geladen. Es gibt keine
  Offline-Speicherung und keinen localStorage-Cache für Fraktionsdaten.
- Ein Realtime-Kanal auf der eigenen Mitgliedschaftszeile invalidiert die
  Kontexte und die Entscheidungs-Caches bei Mitgliedschaftsentzug oder
  Rollenwechsel.
- Ein Offline-Wechsel entfernt Fraktionskontexte sofort aus den geladenen
  Kontexten, auch wenn ihr letzter Serverzustand noch im Cache liegt. Der
  Mitgliedschaftskanal wird offline nicht neu abonniert.
- Aktionsrechte werden online spätestens nach 30 Sekunden und bei Fensterfokus
  neu geprüft. Offline liefert `useActionPermission` niemals `allowed=true`
  aus einem früheren Cache; der zugehörige Query ist offline deaktiviert.

`useMyWorkDecisionsData`, `useTodayPriorityDecisions` und
`useDecisionOverviewData` laden Büro und Fraktionen parallel und führen die
Ergebnisse über die jeweilige Entscheidungs-ID zusammen. Jede Entscheidung
trägt ihren Zielmandanten, den Herkunftsnamen, die Verfahrensart, die
verbindliche Fassung und die persönliche Stimmberechtigung. Die bestehenden
Karten und Priorisierungsregeln bleiben zuständig; es gibt keine zweite
Entscheidungsengine.

## RPC-Verträge

Die Migration `20261202320000_decision_explicit_tenant_scope.sql` ergänzt
tenant-pflichtige Überladungen:

| RPC | zusätzlicher Parameter |
| --- | --- |
| `get_my_work_decisions` | `p_tenant_id` |
| `get_decision_follow_up_failures` | `_tenant_id` |
| `get_decision_follow_up_jobs` | `_tenant_id` |
| `retry_decision_follow_up` | `_tenant_id` |
| `respond_to_decision` | `_tenant_id` |
| `withdraw_decision_response` | `_tenant_id` |
| `set_decision_status` | `_tenant_id` |
| `decide_decision` | `_tenant_id` |
| `start_decision_implementation` | `_tenant_id` |
| `set_decision_creator_response` | `_tenant_id` |
| `reply_to_decision_response` | `_tenant_id` |
| `edit_decision` | `_tenant_id` |
| `add_decision_participants` | `_tenant_id` |
| `remove_decision_participant` | `_tenant_id` |
| `create_decision_task` | `_tenant_id` |
| `mark_decision_request_notifications_read` | `_tenant_id` |
| `request_decision_email_invites` | `_tenant_id` |
| `create_work_decision` | `p_tenant_id` |
| `create_fraktion_decision` | `p_tenant_id` |
| `get_fraktion_decision_version` | `p_tenant_id` |
| `get_fraktion_decision_versions` | `p_tenant_id`, `p_decision_ids` |
| `list_decision_profiles` | `p_tenant_id`, `p_user_ids` |
| `list_office_profiles` | `p_tenant_id` |

Die API bindet diese Parameter mit `x-tenant-id` an denselben aufgelösten
Zielmandanten. Die Prüfungen liegen in `decision_tenant_guard`,
`decision_response_tenant_guard` und
`decision_follow_up_job_tenant_guard`. Die bisherigen mandantenlosen
Überladungen bleiben als interne Implementierung erhalten, sind aber für
`authenticated` gesperrt. Ein direkter Aufruf ohne Mandant ist damit nicht mehr
möglich; service-role-Pfade bleiben bewusst ausgenommen.

`get_my_work_decisions(uuid, uuid)` ruft die bestehende Sicht nur intern auf und
entfernt anschließend alle Entscheidungen, deren `tenant_id` nicht dem
gewählten Mandanten entspricht.

## Kindtabellen ohne tenant_id

`task_decision_participants`, `task_decision_responses`,
`task_decision_attachments`, `task_decision_comments` und
`task_decision_comment_reactions` besitzen keine eigene `tenant_id`.

- Gelesen werden sie nur über eine zuvor tenant-geprüfte Entscheidung oder eine
  Liste von Entscheidungs-IDs aus einer tenant-gefilterten Abfrage.
- Realtime abonniert sie nur mit `decision_id=in.(...)` bzw.
  `comment_id=in.(...)` aus einer solchen Liste. Ohne bekannte IDs wird die
  Tabelle nicht abonniert.
- Breite Dashboards hören auf `task_decisions` mit
  `filter: tenant_id=eq.<tenant>`. Das allein genügt für die Kindtabellen nicht:
  Die Trigger auf Antworten aktualisieren die Entscheidungszeile nicht in jedem
  Fall, Teilnehmende und Anhänge gar nicht. Deshalb abonnieren
  `useDecisionOverviewData`, `useMyWorkDecisionsData` und
  `useDeputyDashboardDecisions` ihre geladenen Entscheidungs-IDs zusätzlich
  gezielt über `useDecisionChildRealtime`
  (`task_decision_responses`, `task_decision_participants`,
  `task_decision_attachments`, jeweils `decision_id=in.(...)`).
- `useDecisionChildRealtime` abonniert ohne bekannte IDs oder oberhalb von 100
  IDs bewusst gar nicht; dann bleiben der Kanal auf `task_decisions` und der
  reguläre Reload. `external_events` hat ebenfalls keine eigene `tenant_id` und
  wird deshalb nicht ungefiltert abonniert.
- Der Hook teilt seine Kanäle wie `useDashboardRealtime`: ein Kanal pro Mandant
  und Filter (also pro ID-Liste) mit Referenzzählung. Ansichten mit denselben
  geladenen IDs hören auf denselben Kanal; erst der letzte Abnehmer entfernt
  ihn. Jede Ansicht entprellt ihre eigene Aktualisierung weiterhin separat, das
  Verhalten pro Ansicht bleibt unverändert.

## Cache und Realtime

- Query-Keys enthalten den Mandanten, zum Beispiel
  `["my-work-decisions", tenantId, userId, ...zielMandanten]`,
  `["today-priority-decisions", ...zielMandanten, userId, ids]` und
  `["dashboard-deadlines", userId, tenantId]`.
- `useDashboardRealtime` akzeptiert eine Liste von Zielmandanten, invalidiert
  nur Query-Keys, die den jeweiligen Mandanten enthalten
  (`queryKey.includes(tenantId)`), und setzt auf jeder Subscription
  `filter: tenant_id=eq.<tenant>`.
- `useDecisionOverviewData` und `useDeputyDashboardDecisions` tragen den
  Mandanten im Kanalnamen und im Filter; die Übersicht hält je persönlichem
  Kontext einen eigenen Cursor.
- `useDecisionOverviewData`, `useMyWorkDecisionsData` und
  `useDeputyDashboardDecisions` invalidieren ihre Entscheidungs-Caches
  gedebounced, wenn sich eine der geladenen Kindzeilen ändert.
- Der Tageszettel abonniert `task_decisions`-DELETEs nur noch mit
  `tenant_id=eq.<tenant>`.
- Kommentar-Reaktionen verwenden einen Kanal pro Mandant und Entscheidung und
  filtern auf die sichtbaren Kommentar-IDs.
- `usePersonalDecisionContexts` prüft die Fraktionsfähigkeiten zusätzlich alle
  30 Sekunden, damit ein entzogener Aktionspfad oder eine entzogene Freigabe
  ohne Mitgliedschaftsänderung nicht dauerhaft sichtbar bleibt.
- `useActionPermission` ist offline gesperrt und prüft online im selben
  30-Sekunden-Takt.

## Selbsttest

`decision_tenant_scope_selftest(p_tenant)` prüft:

1. die alten Signaturen für `authenticated` gesperrt sind,
2. die neuen Signaturen ausführbar sind,
3. ein fremder Mandant bei `get_my_work_decisions` und
   `get_decision_follow_up_failures` mit `42501` abgewiesen wird.

## Abnahme vom 4. Dezember 2026

Geprüfter Stand: `4b8705976` plus die Abnahmekorrekturen im Arbeitsbaum.

- **Offline-Wechsel:** `usePersonalDecisionContexts` blendet Fraktionskontexte
  aus, sobald `offline` eintritt; ein zwischengespeicherter Fraktionskontext
  bleibt nicht sichtbar. Test: `src/features/decisions/usePersonalDecisionContexts.test.tsx`.
- **Offline-Aktionsrecht:** `useActionPermission` liefert offline `allowed=false`,
  auch wenn der Query-Cache zuvor `true` gespeichert hatte. Test:
  `src/hooks/useActionPermission.test.tsx`.
- **Direkter Fraktionseinstieg:** ohne Büromitgliedschaft und ohne
  Büro-`currentTenant` wird der Fraktionskontext allein aus der aktiven
  Fraktionsmitgliedschaft geladen. Test im selben Hook-Test.
- **Mitgliedschaftsentzug:** der erweiterte PGlite-Test deaktiviert die
  Mitgliedschaft und prüft, dass Fähigkeiten, Lesen, Fassung und persönliche
  Stimme gesperrt sind.
- **Mitzeichnung bis Feststellung:** der PGlite-Test führt Anlage, zwei
  persönliche Stimmen, verweigerte Feststellung durch die Beratung und
  Feststellung durch die Geschäftsführung über `decide_decision` aus.
- **Fokussierte Läufe:** 79 Vitest-Tests für Entscheidungen, Realtime,
  Deep Links und Benachrichtigungen bestanden; `api`, `deputyActionTargets`,
  `useDecisionChildRealtime` und die Toast-/Benachrichtigungstests sind grün.
- **Nicht ausgeführt:** echte Supabase-/JWT-/RLS-/Realtime-/Storage-Abnahme,
  Browserlauf, Matrix-/E-Mail-Zustellung und der echte Mehrverbindungstest
  (`test-decision-concurrency.mjs` benötigt `DECISION_TEST_DATABASE_URL`).

## Grenzen

Die Migrationen wurden in PGlite geprüft,
nicht gegen eine echte Supabase-/PostgreSQL-Instanz angewendet. Die
Selbsttests und der echte Mehrverbindungstest benötigen eine Datenbank mit
allen Migrationen (`DECISION_TEST_DATABASE_URL`). Ein Browserlauf mit zwei Fraktionsmitgliedschaften,
Realtime und Deep Links wurde nicht ausgeführt; die Fraktionsdaten sind
bewusst online-only.
