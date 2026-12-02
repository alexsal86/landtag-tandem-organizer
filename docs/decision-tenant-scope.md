# Entscheidungen: explizite Mandantenauswahl

## Ziel

Eine Entscheidungs-ID allein reicht nicht aus, um einen Mandanten auszuwählen.
Jeder Entscheidungsaufruf trägt deshalb den aktiven Mandanten ausdrücklich mit:

- die Oberfläche liest ihn aus `useTenant().currentTenant`,
- die zentrale API `src/features/decisions/api.ts` verwendet den validierten
  aktiven Scope (`setActiveTenantScope`) nur als Rückfall,
- jede RPC prüft die Mitgliedschaft im gewählten Mandanten und danach
  `task_decisions.tenant_id`,
- jede direkte Abfrage filtert `task_decisions` zusätzlich nach `tenant_id`.

Der Mandantenwechsel leert den QueryClient und setzt den aktiven Scope neu.
Dadurch können keine Antworten aus dem vorherigen Mandanten in einem neuen
Kontext weiterverwendet werden.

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

Die Prüfungen liegen in `decision_tenant_guard`,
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
  `["my-work-decisions", tenantId, userId]`,
  `["today-priority-decisions", tenantId, userId, ids]` und
  `["dashboard-deadlines", userId, tenantId]`.
- `useDashboardRealtime` invalidiert nur Query-Keys, die den aktiven Mandanten
  enthalten (`queryKey.includes(tenantId)`), und setzt auf jeder Subscription
  `filter: tenant_id=eq.<tenant>`.
- `useDecisionOverviewData` und `useDeputyDashboardDecisions` tragen den
  Mandanten im Kanalnamen und im Filter.
- `useDecisionOverviewData`, `useMyWorkDecisionsData` und
  `useDeputyDashboardDecisions` invalidieren ihre Entscheidungs-Caches
  gedebounced, wenn sich eine der geladenen Kindzeilen ändert.
- Der Tageszettel abonniert `task_decisions`-DELETEs nur noch mit
  `tenant_id=eq.<tenant>`.
- Kommentar-Reaktionen verwenden einen Kanal pro Mandant und Entscheidung und
  filtern auf die sichtbaren Kommentar-IDs.

## Selbsttest

`decision_tenant_scope_selftest(p_tenant)` prüft:

1. die alten Signaturen für `authenticated` gesperrt sind,
2. die neuen Signaturen ausführbar sind,
3. ein fremder Mandant bei `get_my_work_decisions` und
   `get_decision_follow_up_failures` mit `42501` abgewiesen wird.

## Grenzen

Die Migration wurde in dieser Umgebung nur syntaktisch mit PGlite geprüft,
nicht gegen eine echte Supabase-/PostgreSQL-Instanz angewendet. Die
Selbsttests und der echte Mehrverbindungstest benötigen eine Datenbank mit
allen Migrationen (`DECISION_TEST_DATABASE_URL`).
