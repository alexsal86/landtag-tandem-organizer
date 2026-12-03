# „Meine Arbeit“ – Architektur und Debug-Landkarte

Stand: 2026-11-24

Diese Doku ersetzt die frühere Superadmin-Seite „Meine Arbeit Übersicht“ (`mywork-overview`). Der Menüpunkt und die statische Diagramm-Komponente wurden entfernt; die noch gültigen Inhalte stehen hier, korrigiert auf den aktuellen Code. Handler-Namen in dieser Datei werden mit `npm run check:diagram-drift` gegen den Produktivcode geprüft.

## 1. Einstieg und Route

- `/mywork` rendert `src/pages/Index.tsx` und dort `MyWorkView` aus `src/features/dashboard/components/MyWorkView.tsx` – eingefasst in einen Section-ErrorBoundary.
- `/` leitet auf `/mywork` um, `/dashboard/*` auf `/mywork?tab=dashboard`.
- `/redaktion` leitet auf `/mywork?tab=redaktion`, `/vorgaenge` auf `/mywork?tab=cases`.
- `MyWorkView` ist die Shell: Tab-Leiste, Neu-Menü, Count-Laden, Lazy-Rendering. Die Fachinhalte liegen in den Tab-Komponenten.

Der aktive Tab steht als `?tab=` in der URL. `shouldNormalizeMyWorkTab` schreibt den Parameter nur, solange `/mywork` die aktive Route ist, damit ein gerade noch gerenderter Tab nicht die URL eines anderen Bereichs überschreibt.

## 2. Tabs

Quelle: `src/components/my-work/myWorkTabs.ts` (`MY_WORK_TABS`).

| Tab-Wert | Label | Icon | Zähler | Sichtbarkeit |
|---|---|---|---|---|
| `dashboard` | – (Logo-Tab) | App-Logo | – | alle Rollen |
| `capture` | Quick Notes | PencilSparkles | – | alle Rollen |
| `cases` | Vorgänge | Briefcase | `cases` | alle Rollen |
| `tasks` | Aufgaben | CheckSquare | `tasks` | alle Rollen |
| `decisions` | Entscheidungen | Vote | `decisions` | alle Rollen |
| `jourFixe` | Jour fixe & Planungen | Calendar | `jourFixe` | alle Rollen |
| `redaktion` | Redaktion | Lightbulb | – | alle Rollen, nur bei aktivem Modul `module.editorial` |
| `time` | Meine Zeit | Clock | – | nur Mitarbeiter, Praktikant, Büroleitung |
| `team` | Team | Users | `team` | nur Abgeordneter und Büroleitung |

`feedbackfeed` („Rückmeldungen“) ist **kein Reiter** mehr. Der Wert steht nur noch in `MY_WORK_ALLOWED_TABS`; da die Tab-Auflösung den aktiven Tab gegen die sichtbaren `MY_WORK_TABS` prüft, landet ein Altlink auf dem ersten sichtbaren Tab.

### Legacy-Aliase

`LEGACY_TAB_MAP` überführt alte Links:

| Alt | Neu |
|---|---|
| `caseitems` | `cases` |
| `casefiles` | `cases` |
| `appointmentfeedback` | `feedbackfeed` (faktisch Fallback auf Übersicht) |
| `plannings` | `jourFixe` |

### Aktions-Parameter

`MY_WORK_ACTION_TAB_MAP` leitet `?action=` auf einen Tab um:

| Action | Tab |
|---|---|
| `create-task` | `tasks` |
| `create-decision` | `decisions` |
| `create-meeting` | `jourFixe` |
| `create-caseitem` | `cases` |
| `create-casefile` | `cases` |
| `create-eventplanning` | `jourFixe` |

Beim Tabwechsel erhalten `action`, `highlight`, `scope`, `period`, `withAttachments`, `withTasks`, `caseItemId`, `caseFileId` (und `task` bei `tasks`) ihre Werte.

## 3. Rollen und Sichtbarkeit

Die Rolle kommt aus der aktiven Mandanten-Mitgliedschaft (`user_tenant_memberships`, `is_active`), mit Fallback auf `user_roles`; aufgelöst in `src/hooks/useResolvedUserRole.ts` (10 Minuten staleTime). Die Tab-Regeln liegen in `src/components/my-work/tabVisibility.ts` (`canViewTab`).

| Regel | Rollen |
|---|---|
| `teamLeadsOnly` | `abgeordneter`, `bueroleitung` |
| `employeeOnly` | `mitarbeiter`, `praktikant`, `bueroleitung` |
| `feedbackFeedCoreRolesOnly` | `mitarbeiter`, `bueroleitung`, `abgeordneter` (nur noch für den nicht sichtbaren `feedbackfeed`-Zweig) |

Daraus ergibt sich:

| Rolle | Tabs |
|---|---|
| `abgeordneter` | dashboard, capture, cases, tasks, decisions, jourFixe, redaktion*, team |
| `bueroleitung` | dashboard, capture, cases, tasks, decisions, jourFixe, redaktion*, time, team |
| `mitarbeiter` | dashboard, capture, cases, tasks, decisions, jourFixe, redaktion*, time |
| `praktikant` | dashboard, capture, cases, tasks, decisions, jourFixe, redaktion*, time |

\* `redaktion` nur, wenn das Mandantenmodul `module.editorial` aktiv ist (`useTenantModuleGate`).

## 4. Zähler und Neu-Markierungen

Die Shell nutzt zwei getrennte Quellen:

| Zweck | Hook | RPC / Tabelle | Verhalten |
|---|---|---|---|
| Gesamtzahlen | `useMyWorkShellData` (`src/components/my-work/hooks/useMyWorkShellData.ts`) | `get_my_work_counts(p_user_id, p_include_team)` | Lädt beim Start; `p_include_team` nur für Abgeordneter/Büroleitung. `cases` ist die Summe aus `caseItems` + `caseFiles`. Fehler setzen `countLoadError` und `realtimeStatus = "degraded"`. |
| Neu-Punkte | `useMyWorkNewCounts` (`src/hooks/useMyWorkNewCounts.tsx`) | `get_my_work_new_counts(p_user_id, p_tenant_id, p_contexts)` | Abfrage und Cache gelten je Konto und aktivem Büro. Aktualisierungen werden auf 1200 ms gedrosselt. Fehlt die RPC, bleiben die Werte 0. |
| Besuche | derselbe Hook | `user_navigation_visits` (Upsert) | `markTabAsVisited` setzt den Zähler im Cache auf 0 und schreibt zusätzlich `navigation_visit_sync` in `localStorage`. |

Wichtig für die Anzeige: `totalCounts` wird zwar geladen, aber derzeit von keiner Komponente gerendert. Sichtbar sind nur der Neu-Punkt am Tab-Icon (`newCounts`) und der Freigaben-Zähler an „Redaktion“ (`useOpenApprovalCount`, nur bei aktivem Redaktionsmodul).

Es gibt in der Shell **keinen** Supabase-Realtime-Kanal für die Zähler. Die Gesamtzahlen lädt sie beim Start (und über „Erneut laden“), die Neu-Zähler beim Tabwechsel. `realtimeStatus` ist nur ein lokaler Statuswert (`connecting` / `connected` / `degraded`), der nach dem Count-Laden gesetzt wird. Tab-Komponenten betreiben eigene Kanäle, z. B.:

| Tab | Kanal / Tabellen |
|---|---|
| `time` | `time_entries` (`MyWorkTimeTrackingTab.tsx`) |
| `jourFixe` | `event_plannings`, `event_planning_checklist_items` (`MyWorkPlanningsTab.tsx`, `MyWorkPlanungsKartenSection.tsx`) |
| `team` | `time_entries`, `employee_meeting_requests`, `leave_requests`, `employee_settings` (`useMyWorkTeamData.ts`) |
| `cases` | `case_items`, `case_files`, `user_tenant_memberships`, `profiles` (`useCaseWorkspaceData.ts`) |

## 5. Ablauf beim Tabwechsel

```mermaid
sequenceDiagram
  actor U as Nutzer
  participant T as Tab-Leiste
  participant H as useMyWorkActiveTab
  participant V as MyWorkView
  participant N as useMyWorkNewCounts
  participant C as Tab-Komponente
  participant DB as Supabase

  U->>T: Klick auf Tab
  T->>H: setActiveTab(tab)
  H->>H: preserveKnownParams + setSearchParams
  H-->>V: activeTab / visibleTabs
  V->>V: trackPageVisit (außer dashboard)
  V->>N: markTabAsVisited(contexts)
  N->>DB: upsert user_navigation_visits
  V->>N: refreshCounts(contexts)
  N->>DB: rpc get_my_work_new_counts
  V->>C: lazy Import + Suspense
  C->>DB: eigene Queries / Realtime-Kanäle
```

`MY_WORK_TAB_VISIT_CONTEXTS` ordnet Tabs den Besuchs-Kontexten zu: `tasks`, `decisions`, `jourFixe`, `cases` (`mywork_caseitems` + `mywork_casefiles`), `team`, `feedbackfeed`; `dashboard`, `capture`, `redaktion` und `time` haben keinen Kontext.

## 6. Zustände, Laden, Fehler

```mermaid
stateDiagram-v2
  [*] --> Mount
  Mount --> RoleAndSettings: useMyWorkShellData
  RoleAndSettings --> CountsLoading: get_my_work_counts
  CountsLoading --> TabsReady: Counts geladen
  CountsLoading --> CountsError: RPC-Fehler
  CountsError --> CountsLoading: Erneut laden
  TabsReady --> TabSwitch: Klick / URL
  TabSwitch --> LazyImport: lazyWithRetry
  LazyImport --> Content: Suspense aufgelöst
  LazyImport --> TabError: Import- oder Renderfehler
  TabError --> TabSwitch: Seite neu laden
  Content --> TabSwitch
```

- Tab-Inhalte werden per `lazyWithRetry` nachgeladen; der Suspense-Fallback zeigt „Bereich wird geladen…“ bzw. „Lade Daten…“.
- Pro Tab fängt ein `ErrorBoundary` Fehler ab und zeigt `MyWorkTabErrorState` mit Neuladen-Aktion.
- Ein Count-Fehler erscheint als Alert über dem Inhalt mit „Erneut laden“; der Rest der Seite bleibt nutzbar.
- Ein unbekannter oder unsichtbarer `?tab=`-Wert fällt auf den ersten sichtbaren Tab zurück (in der Regel `dashboard`).

## 7. Quick Notes (Tab `capture`)

Aufbau:

- `MyWorkQuickCapture` – Eingabe, Pin, Farbe, Speichern, „als Aufgabe“.
- `MyWorkNotesList` – Liste, Archiv/Papierkorb, globale Freigabe.
- Gemeinsame Darstellung und Dialoge: `src/components/shared/QuickNotesList.tsx`, `NoteCard.tsx`, `NoteDialogs.tsx`.
- Daten und Aktionen: `src/features/quick-notes/` (`useQuickNotes`, `useQuickNoteLinks`, `useQuickNoteActions`, `useQuickNoteDialogs`, `useQuickNotesData`).
- Speicher-/Offline-/Mandantenregeln: `docs/quick-notes/offline-and-security.md`.

Verknüpfungen (Handler in `QuickNotesList.tsx`, Logik in `src/features/quick-notes/`):

| Handler | Auslöser | Wirkung |
|---|---|---|
| `createTaskFromNote` | CheckSquare ohne `task_id` | Synchronisiert zuerst; blockt bei offenen Schreibvorgängen; ruft `create_note_work(p_note_id, p_kind => "task")` auf und lädt die Notiz neu. |
| `setConfirmDeleteTaskNote` | CheckSquare mit `task_id` | Öffnet den Bestätigungsdialog zum Entfernen der Verknüpfung. |
| `removeTaskFromNote` | Bestätigung im Dialog | Setzt `quick_notes.task_id` auf `null`. Die Aufgabe selbst wird dabei **nicht** gelöscht. |
| `removeDecisionFromNote` | Vote mit `decision_id` | Setzt `quick_notes.decision_id` auf `null` (nach Bestätigung). |
| `setNoteForDatePicker` | Clock | Öffnet den Datumsdialog für die Notiz. |
| `handleSetFollowUp` | Datum gewählt/entfernt | Patched `follow_up_date` über den Repository-Layer und schließt den Dialog. |
| `loadNotes` | nach Dialog-/Metadatenänderungen | Invalidiert die Notiz-Query des Repositories. |

Zusätzlich: `createCaseItemFromNote` legt über `create_note_work(..., p_kind => "case")` einen Vorgang an; `useQuickNoteActions` archiviert (`is_archived`), verschiebt in den Papierkorb (`deleted_at`, `permanent_delete_at` = +30 Tage) und setzt Wiedervorlagen.

```mermaid
sequenceDiagram
  actor U as Nutzer
  participant L as MyWorkNotesList / QuickNotesList
  participant Q as useQuickNoteLinks / useQuickNoteActions
  participant DB as Supabase

  U->>L: CheckSquare (Aufgabe)
  L->>Q: createTaskFromNote(note)
  Q->>DB: rpc create_note_work(p_note_id, p_kind="task")
  Q->>DB: refreshNote(note.id)
  Note over L: Icon aktiv, Aufgabe verknüpft

  U->>L: CheckSquare erneut
  L->>Q: setConfirmDeleteTaskNote(note)
  U->>Q: bestätigt
  Q->>DB: quick_notes.task_id = null
  Note over Q: Aufgabe bleibt bestehen, nur die Verknüpfung entfällt

  U->>L: Vote
  L->>Q: NoteDecisionCreator / removeDecisionFromNote
  Q->>DB: decision_id setzen oder entfernen

  U->>L: Clock
  L->>Q: setNoteForDatePicker + handleSetFollowUp
  Q->>DB: quick_notes.follow_up_date
```

## 8. Code-Map

| Concern | Ort |
|---|---|
| Route und Shell | `src/pages/Index.tsx`, `src/features/dashboard/components/MyWorkView.tsx` |
| Tab-Konfiguration, Legacy-Aliase, Aktionen | `src/components/my-work/myWorkTabs.ts` |
| Tab-Auflösung und URL-Sync | `src/components/my-work/hooks/useMyWorkActiveTab.ts` |
| Rollenauflösung | `src/hooks/useResolvedUserRole.ts` |
| Sichtbarkeitsregeln | `src/components/my-work/tabVisibility.ts` |
| Counts / Rolle / Einstellungen | `src/components/my-work/hooks/useMyWorkShellData.ts` |
| Neu-Zähler und Besuche | `src/hooks/useMyWorkNewCounts.tsx` |
| Tab-Inhalte | `MyWorkDashboardTab`, `MyWorkQuickCapture` + `MyWorkNotesList`, `MyWorkTasksTab`, `MyWorkDecisionsTab`, `MyWorkTerminePlanungTab`, `MyWorkCasesWorkspace`, `MyWorkRedaktionTab`, `MyWorkTimeTrackingTab`, `MyWorkTeamTab` |
| Quick-Notes-Datenmodell | `src/features/quick-notes/` |
| Quick-Notes-UI | `src/components/shared/QuickNotesList.tsx`, `NoteDialogs.tsx` |

## 9. Prüfungen

- `npm run check:diagram-drift` prüft, dass die sieben oben genannten Quick-Notes-Handler in dieser Doku **und** im Produktivcode vorkommen. Der Check hing früher an der gelöschten Admin-Seite und den Diagramm-Konstanten.
- `npm run test:role-smoke` prüft eine lokale Kopie der Rollenflags, nicht die echte `canViewTab`-Implementierung. Maßgeblich bleibt `tabVisibility.ts`.
- Es gibt keinen automatischen Check für die Tab-Liste in dieser Doku. Änderungen an `MY_WORK_TABS` müssen hier mitgezogen werden.

## 10. Nicht mehr zutreffend

Frühere Aussagen der entfernten Admin-Seite, die bewusst nicht übernommen wurden:

- Quellpfade `src/components/MyWorkView.tsx`, `BASE_TABS`, `getDisplayCount` – diese existieren nicht mehr.
- Eigenständige Tabs `casefiles` und `plannings` – beide sind nur noch Aliase auf `cases` bzw. `jourFixe`.
- Ein `feedbackfeed`-Reiter – der Wert ist kein sichtbarer Tab mehr.
- Ein Realtime-Kanal der Shell, der Counts automatisch neu lädt – die Shell lädt beim Start und beim Tabwechsel; Realtime liegt in den Tab-Komponenten.
- „Gesamt“-Badges in der Tab-Leiste – angezeigt werden nur Neu-Punkte und der Freigaben-Zähler.
- Das Löschen der Aufgabe beim Entfernen der Notiz-Verknüpfung – es wird nur `quick_notes.task_id` geleert.

## Empfehlungen unter „Heute zuerst“

Die Mitarbeiteransicht leitet im Dashboard Empfehlungen aus den vorhandenen Fachobjekten ab. Der gemeinsame
Einstieg ist `buildTodayPriorities` in `src/components/my-work/todayPriorities.ts`.
Die Karte zeigt zunächst bis zu sieben Einträge. Was heute fällig ist, eine
nachweisbare Freigabe blockiert oder eine fällige Erinnerung auslöst, kommt
vor ergänzender Arbeit. Ohne Zeitdruck bleibt die relative Folge von Zusagen,
Rückläufern, Nachfragen und Fristenprüfung erhalten. Wichtige Aufgaben und
innerhalb der nächsten zwei Berliner Kalendertage fällige Aufgaben werden
vor regulären Rückläufern empfohlen.

Ausdrücklich als dringend gekennzeichnete Aufgaben und Vorgänge gehören unabhängig
von ihrer Frist zu „Heute relevant“ – ohne Frist, mit heutiger Frist und mit einer
erst späteren Frist. Die spätere Frist bleibt dabei als `due` sichtbar, und der Grund
nennt sie („Dringend · Endfrist 10.12.“, „Dringend · Schrittfrist 10.12.“).

Ohne Frist entscheidet die Substanz, nicht das leere Datumsfeld: Eine noch nicht
gesehene Anstupser-Nachricht und eine als dringend markierte Aufgabe stehen in
„Heute relevant“, ein persönlich übergebener Ball mit festgelegtem nächstem Schritt
rangiert vor der reinen Zuweisung, und eine als wichtig markierte Entscheidung steht
vor der einfachen Erinnerung. Dabei entstehen keine Ersatzfristen; `due` bleibt leer.

Selbst initiierte Entscheidungen, auf deren Antworten andere noch warten
(`decisionFollowUpWait`), erscheinen erst, wenn ein Nachfassen sinnvoll ist: mit erreichter
Antwortfrist in „Heute relevant“ (Rang 0, Frist als `due`), ohne Frist nach der üblichen
Antwortzeit von einer Woche ab Start der Entscheidung als wichtige Ergänzung ohne `due`
(„Wartet auf Antworten · seit 10 Tagen offen“). Liegt die Frist noch in der Zukunft oder
haben alle geantwortet, entsteht kein Eintrag.

Steht das Ergebnis einer eigenen Entscheidung fest (alle haben geantwortet, keine offene
Rückfrage) und gibt es einen Beschluss, erscheint die im Produkt vorgesehene Folgeaufgabe
(`needsDecisionResultFollowUp`): „Ergebnis liegt vor · Aufgabe aus der Entscheidung
erstellen“ als Rang 4 ohne `due`, solange weder eine Aufgabe mit der Entscheidung
verknüpft ist noch eine Folgeaufgabe (`tasks.source_type = 'decision'`) existiert. Reine
Kenntnisnahme, Freitext-Rückmeldungen und archivierte Entscheidungen bleiben draußen;
die Folgeaufgabe ersetzt den Eintrag.

Handlungsbedarf ohne geklärte Zuständigkeit – offene Aufgaben und Vorgänge, für die
niemand verantwortlich ist – erscheint als Klärungseintrag („Zuständigkeit fehlt ·
Aufgabe zuweisen“ bzw. „Vorgang zuweisen“, Rang 5). Sichtbar ist er ausschließlich
bei der Büroleitung: Sie darf Zuständigkeiten klären und Vorgänge übergeben
(`handover_case_items`) und sieht laut RLS alle Vorgänge des Mandanten;
Mitarbeitende und Praktikanten bekommen diese Punkte nicht, damit sie nicht
pauschal bei allen erscheinen. Je Sachverhalt bleibt es bei einem Eintrag – eine
vorhandene Frist oder Aufgabe desselben Vorgangs hat Vorrang –, und es werden weder
Person noch Frist erfunden. Die dafür nötige Abfrage läuft nur für die Büroleitung
(`useTodayPriorityClarifications`).

Eine persönliche Handlung, auf die andere Personen oder ein nachfolgender
Arbeitsschritt warten (`blocksOthers`), gehört mindestens zu den wichtigen
Ergänzungen (Rang 5), auch ohne Frist: eine ausstehende Stimme in einer
Entscheidung, eine Übergabe oder ein Anstupser, offene Freigaben und Rückgaben,
Dokumente im Freigabeworkflow, ein Vorgang am Zug, eine Zusage und ein
Checklistenpunkt, für den andere eine offene Unteraufgabe haben. Eine bereits
bessere Einordnung bleibt erhalten – in „Heute relevant“ rückt der Eintrag dadurch
nicht, und es entsteht keine Frist.

Offene Checklistenpunkte aus der Veranstaltungsplanung stehen zusätzlich in der
Liste, wenn die Person die Planung führt oder ihr eine offene Unteraufgabe genau
dieses Punktes zugewiesen ist (`isResponsiblePlanningItem`). Allgemeines
Bearbeitungsrecht an der Planung reicht nicht: Mitwirkende sehen die Planung
weiterhin, bekommen aber nicht sämtliche offenen Punkte empfohlen. Dieselbe Regel
gilt für die Veranstaltungsfristen aus dem Timeline-Termin (`personalAction`).
Maßgeblich ist die fachlich geplante Vorlaufzeit des Punktes: Plant die Checkliste
ihn relativ zum Termin (`relative_due_days`, z. B. 30 Tage davor), ist diese
geplante Vorbereitungsfrist der Bezug – an ihrem Tag gehört der Punkt zu „Heute
relevant“, bis zwei Tage davor zu den wichtigen Ergänzungen. Ein umfangreicher
Vorbereitungsschritt kann damit schon Wochen vor der Veranstaltung anstehen. Ohne
relativen Bezug gilt der Veranstaltungstag mit dem Zwei-Tage-Vorlauf. Haben andere
Personen offene Unteraufgaben genau dieses Punktes, wartet damit jemand auf seine
Erledigung; der Punkt steht dann mindestens bei Rang 5. Ein
vorhandener Timeline-Termin desselben Punktes bleibt die einzige Empfehlung;
erledigte Punkte, Abschnittsmarker und Punkte ohne eigene Verantwortung erscheinen
nicht.

Terminbriefings brauchen Vorlauf, statt erst 24 Stunden vor ihrer Frist zu erscheinen
(`needsBriefingPreparation`): Ein Dossier öffnet die Vorbereitung sieben, ein Kurzbriefing
drei Kalendertage vor dem Termin. Der Schritt steht als wichtige Ergänzung in der Liste,
sein `due` ist der Termin („Dossier vorbereiten · Termin 03.12., 10:00 Uhr“); die
gespeicherte Briefingfrist bleibt die einzige harte Frist und löst am Fristtag „Heute
relevant“ aus. Ein noch nicht entschiedenes Briefing (`undecided`) wird erst am Fristtag zur
Vorbereitung, weiter entfernte Termine erscheinen nicht.

Ein zur Freigabe vorgelegtes Briefing (`in_review`, `needsBriefingApproval`) gehört der
entscheidungsberechtigten Person – unabhängig davon, wer es zugearbeitet hat. Es folgt
allein dem bevorstehenden Termin: am Termintag steht es in „Heute relevant“ (Rang 0), sonst
als wichtige Ergänzung mit dem Termin als `due` („Briefing freigeben · Termin 03.12., 10:00
Uhr“). Die zuarbeitende Person sieht es nach der Vorlage nicht mehr; der Freigabeeintrag
ersetzt einen Vorbereitungseintrag zum selben Termin.

Terminänderungen werden zur konkreten Handlung, wenn daraus eine Anpassung der
zugearbeiteten Vorbereitung folgt: Eine Zeit- oder Ortsänderung
(`appointment_change_alerts`) an einem bevorstehenden Termin, für den die Person die
Zuarbeit/Briefing verantwortet (`briefing_assignee_id`), steht als „Terminänderung“
(Rang 4, am Termintag Rang 0) mit dem Termin als Bezug. Eine bereits empfohlene
Vorbereitung oder Freigabe bleibt der eine Eintrag und nennt die Änderung („Zeit
geändert · Dossier vorbereiten · Termin …“); freie Hinweise und Termine ohne eigene
Vorbereitung lösen keinen Schritt aus, und es werden weder Umbuchung noch Frist
erfunden. Die Regel liegt in `preparationChanges`
(`src/features/appointments/change-alerts/preparationChanges.ts`), die Abfrage in
`useTodayPriorityAppointmentChanges`.

Offene, persönlich verantwortete Vorbereitungen für den nächsten Jour fixe stehen als
„Jour fixe“ (Rang 4, am Sitzungstag Rang 0) mit dem Sitzungstag als Bezug: ein
Tagesordnungspunkt, dem die Person zugewiesen ist, noch nicht erledigt und kein
Systempunkt. Ist zum Punkt bereits eine **offene** Aufgabe entstanden (`task_id` oder eine offene
Aufgabe mit `jour_fixe_agenda`-Bezug), bleibt die Aufgabe der eine Eintrag – der Punkt
wird nicht doppelt empfohlen und es wird keine Frist erfunden. Eine erledigte Aufgabe
schließt den Tagesordnungspunkt nicht: Solange der Punkt offen ist, bleibt er als
Vorbereitung sichtbar. Die Regel liegt in
`pendingJourFixePreparations` (`src/features/meetings/todayPreparation.ts`), die Abfrage
in `useTodayPriorityJourFixePreparation`.

Aus der Personal- und Urlaubsverwaltung erscheinen ausstehende persönliche Handlungen
je Antrag einmal: offene Anträge als „Freigabe“ (Beginn des Antrags als Bezug),
Stornierungen als „Freigabe“, fehlende vorgeschriebene Vertretung als „Rückfrage“ und
fehlende Zeiten bei Arzttermin oder Überstundenabbau als „Fehlende Angaben“. Sichtbar
sind ausschließlich Anträge von Personen, für die die handelnde Person als `admin_id` in
`employee_settings` eingetragen ist – dieselbe Grenze wie die Datenbankpolitik
`is_admin_of`. Da `employee_settings` und `leave_requests` keine Tenant-ID tragen, werden
die verwalteten IDs zusätzlich auf aktive Mitgliedschaften im aktuellen Tenant
(`user_tenant_memberships.is_active`) begrenzt; eigene Anträge, fremde Vorgänge und
bereits entschiedene Anträge bleiben außen vor. Die Einträge erscheinen nur für die Rolle
Abgeordneter – nur sie sieht die Freigabe-Oberfläche der Mitarbeiterverwaltung – und
führen auf deren Übersicht mit den offenen Anträgen (`/employees?tab=overview`), nicht in
die Zeiterfassung. Es werden weder Fristen noch Vertretungen erfunden. Die Regel liegt in
`pendingLeaveActions` (`src/features/employees/todayLeaveActions.ts`), die Abfrage in
`useTodayPriorityLeaveActions`.

Eigene Arbeitszeiten erscheinen nur bei tatsächlichem Klärungsbedarf: ein Eintrag ohne
Ende, eine fehlende Ruhepause nach ArbZG oder eine unklare Zeit (null Minuten) je Tag
einmal – offenes Ende vor Pausenpflicht vor unklarer Zeit. Fehlende Arbeitstage werden
nicht täglich einzeln gemeldet, sondern ab drei Tagen als ein Sammelhinweis
(„Arbeitszeiten nachtragen“). Heute laufende Einträge, Wochenenden, Feiertage, genehmigte
Abwesenheiten und Tage vor dem Eintritt sind kein Klärungsfall; für vergangene Tage wird
keine Frist erfunden. Die Regel liegt in `timeTrackingIssues`
(`src/features/timetracking/todayTimeIssues.ts`), die Abfrage in
`useTodayPriorityTimeIssues`.

Persönlich adressierte Rückfragen erscheinen je Entscheidung einmal als „Rückfrage“
(Rang 4, andere warten auf die Antwort): eine unbeantwortete Antwort vom Typ „Rückfrage“
an mich als Ersteller und Erwähnungen in Diskussionskommentaren, die ausdrücklich eine
Frage stellen und von mir noch nicht beantwortet wurden. Gesucht wird in allen für mich
sichtbaren, nicht archivierten Entscheidungen – auch in bereits beantworteten, denn eine
neue Frage in der Diskussion bleibt eine offene Handlung. Reine Erwähnungen, Kommentare
ohne Frage, eigene Kommentare und ungelesene Meldungen werden bewusst nicht zur Aufgabe.
Existiert zur Entscheidung bereits ein Eintrag, bleibt er bestehen und nennt die
Rückfrage voran. Die Regeln liegen in `participantQuestions` und `mentionQuestions`
(`src/features/decisions/todayQuestions.ts`), die Kommentarabfrage in
`useTodayPriorityQuestionMentions`.

Die Karte aktualisiert beim Zurückkehren (Fensterfokus, wieder sichtbarer Tab) gedrosselt
sofort, zusätzlich zum 15-Sekunden-Takt. Nur wenn nach dieser Rückkehr-Aktualisierung
eine Empfehlung fehlerfrei verschwindet, bleibt sie kurz (zwei Minuten) durchgestrichen
unter „Nicht mehr offen“ stehen. Den Grund belegt die Karte anschließend bei der Quelle
selbst (`loadClosedReasons`, Regeln in `closedPriorities.ts`): **erledigt** bei
Abschlussstatus (Aufgabe erledigt/archiviert/abgesagt, Vorgang erledigt/archiviert, Notiz
archiviert), **übergeben**, wenn die Zuständigkeit inzwischen bei einer anderen Person
liegt, **zurückgestellt** bei Snooze, ruhendem Ball oder einer Wiedervorlage nach heute und
**nicht mehr relevant**, wenn die Sache offen bei mir bleibt, aber der Anlass der
Empfehlung entfallen ist (etwa eine entfernte Wiedervorlage). Der Beleg hat Vorrang in
dieser Reihenfolge; fehlt er – Zeile nicht mehr lesbar, Ladefehler oder eine Objektart ohne
belastbares Signal (Entscheidungen, Freigaben, Termine) –, bleibt der Eintrag ohne
Zuordnung statt mit einem geratenen Grund. Änderungen ohne Rückkehr (etwa eine Übergabe
per Realtime-Update) erzeugen keinen Nachweis; bei Ladefehlern wird nichts notiert, und
wieder auftauchende Empfehlungen verschwinden aus dem Nachweis (`nextCompletedEntries` in
`recentlyCompleted.ts`, Selbsttest `today-recently-completed` und `closed-reasons`). Ein Wechsel der Route lädt die Karte neu; der Nachweis wird
im Sitzungsspeicher gehalten und überlebt die Rückkehr.

Die Quellen stehen in einer Registry (`src/components/my-work/todayPrioritySources.ts`):
ID, Fehlerlabel, Scope (immer, Büro, Freigabe, Zuständigkeit, Redaktion), Dedupe-Schlüssel
(`task`, `decision`, `source`, `none`), Zielart und Ladepfad. Der Aggregator
`useTodayPrioritySources` lädt sie in dieser Reihenfolge und leitet die Fehlerhinweise
aus derselben Registry ab; eine Quelle außerhalb ihres Scopes erzeugt weder Daten noch
Fehlerlabel. Die fachlichen Rang- und Merge-Regeln bleiben unverändert in
`buildTodayPriorities`, dessen Quellenobjekt der Aggregator befüllt. Der Logik-Selbsttest
`today-source-registry` prüft eindeutige IDs/Labels, vollständige Metadaten und die
Scope-Grenzen (u. a. Urlaubs-Freigabe nur mit Freigabe-Rolle).

Jeder Ziel-Link muss mit der Rolle erreichbar sein, die den Eintrag erhält. Die zentrale
Registry in `src/features/my-work/targetReachability.ts` bildet Route und Tab auf die
tatsächlichen Ansichts-Grenzen ab (Navigation, `Index`-Sektionen, `EmployeesView`);
unbekannte Routen gelten bewusst als nicht erreichbar, damit eine neue Zielart im Test
auffällt statt erst beim Klick. Der Logik-Selbsttest `today-target-reachability` prüft
alle Zielarten und die Urlaubs-Freigabe (Übersicht der Mitarbeiterverwaltung, nur
Abgeordnete) bei jedem Lauf.

Bei fachlich gleichwertigen Empfehlungen – gleicher Rang, gleiche Frist, gleiche
Wichtigkeit – steht der länger bestehende Handlungsbedarf vor neueren Handlungspunkten.
`since` trägt dafür den Beginn des konkreten Handlungsbedarfs: bei Aufgaben den letzten
Ballwechsel (`ball_handed_at`, sonst die Anlage – ein Anstupser verschiebt ihn nicht),
beim Vorgang den Wechsel der Zuständigkeit, bei der Umsetzung einer abgestimmten
Entscheidung die letzte eingegangene Antwort, sonst Anlage von Aufgabe, Vorgang,
Entscheidung oder Terminanfrage, Eingang der Rückmeldung und Termin der offenen
Rückmeldung. Bloße Änderungen am Sachverhalt – Betreff, Zusammenfassung, Priorität oder
eine Notiz – setzen diesen Zeitpunkt nicht zurück, auch wenn sie `updated_at`
fortschreiben; aus `updated_at` wird nie ein Wartebeginn abgeleitet. Beim Vorgang
liefert `caseWaitingSince` dafür `ball_since` aus dem Datenbank-Trigger und sonst die
Anlage; fehlt ein belastbarer Zeitpunkt, sortiert der Eintrag hinter alle bekannten. Die alphabetische Reihenfolge entscheidet erst zuletzt.

Die sieben sichtbaren Plätze gehen zuerst an zeitkritische Verpflichtungen: Einträge,
die bis übermorgen fällig sind (auch überfällige), sofern sie keine organisatorische
Wiedervorlage sind. Erst danach füllen die übrigen Empfehlungen auf. Dadurch verdrängt
eine Reihe alter Notiz-Wiedervorlagen weder einen Termin von morgen noch eine fällige
Zusage aus der sichtbaren Liste; Rang und Gruppe der Einträge bleiben unverändert, und
der Hinweis auf weitere heute relevante Punkte zählt die verdrängten Wiedervorlagen.
Vergangene Veranstaltungen gelten nicht als zeitkritisch, weil ihr Termin vorbei ist.

Ein eigener Handlungsschritt, der seit mindestens drei Berliner Kalendertagen ohne
Fortschritt offen ist (`personalStep`, `STALLED_STEP_DAYS`), verliert seinen Platz nicht
dauerhaft an laufend neu hinzukommende Empfehlungen: Er belegt dann einen der sieben
Plätze und verdrängt den zuletzt sortierten Eintrag. Wächst der Stillstand deutlich – ein
weiterer Schritt liegt seit mindestens sieben Tagen (`STALLED_SECOND_SLOT_DAYS`) –, kann
ein zweiter Platz an den nächstältesten Schritt gehen; bei höchstens zwei Plätzen bleibt
es, die ältesten zuerst. Das ist keine pauschale Hochstufung alter Sachverhalte: Nur
konkrete eigene Handlungsschritte kommen in Frage, ihre Zahl ist gedeckelt, Rang, Gruppe
und Frist bleiben unverändert – sichtbar wird der Schritt, nicht künstlich dringend.
Frische Schritte und reine Zuweisungen ohne festgelegten nächsten Schritt reservieren
nichts, und der verdrängte Eintrag zählt weiter als verborgener heute relevanter Punkt.

Bewusst gesetzte Wiedervorlagen bleiben respektiert: Ein Schritt mit künftiger Frist, ein
Snooze und ein ruhender Ball erscheinen nicht als heutige Arbeit. Steht aber die
verbindliche Endfrist (`due_date` bei Aufgaben, `due_at` bei Vorgängen) heute, überfällig
oder bis übermorgen an oder ist die Schrittfrist (`next_action_due` bei Aufgaben,
`next_action_due_at` bei Vorgängen) heute fällig bzw. überschritten, wird der Widerspruch
als `Konflikt` sichtbar – im normalen Fristband, mit beiden Terminen im Grund
(„Wiedervorlage 02.12. · Endfrist heute“) und ohne neue Frist. Eine erst morgen oder
übermorgen fällige Schrittfrist ist der Grund der Wiedervorlage selbst und kein Konflikt.
Liegt zum Vorgang bereits ein Eintrag vor (Schrittfrist oder verknüpfte Aufgabe), bleibt er
der eine Eintrag und nimmt Konflikt und Frist auf; damit verdeckt keine Wiedervorlage eine
kritische Frist unbemerkt.

Jede Empfehlung trägt genau eine benannte fachliche Stufe: `heute-faellig`, `freigabe`,
`dringend`, `eigener-schritt`, `bald-faellig`, `wichtig`, `beobachten`, `ohne-frist` oder
`aufraeumen` (`src/features/priority/priorityLevels.ts`). Rang und Gruppe folgen allein aus
dieser Stufe; Aufwertungen wählen die dringlichere Stufe statt einer Zahl. Typ und
Begründung entstehen im selben Entscheidungszweig wie die Stufe – bei Aufgaben entscheidet
`decideTaskPriority` beides gemeinsam –, und kein Anzeigetext wird aus einer Rangzahl
abgeleitet.

Unabhängig von der Objektart gilt dasselbe Fristband: heute oder überfällig Rang 0, bis
übermorgen Rang 4, später Rang 7. Eine Entscheidung mit Antwortfrist morgen steht damit
gleich wie eine Aufgabe, ein Briefing oder eine Zusage mit derselben Frist. Zusätzliche
Signale wie ausdrückliche Dringlichkeit, eine offene Freigabe oder ein wartender
Arbeitsschritt dürfen den Eintrag vorziehen; allein die Objektart tut es nicht.

Bei gleichem Rang, gleicher Frist und gleicher Wichtigkeit entscheidet die tatsächliche
Wirkung einer unterlassenen Handlung (`impact`): blockierende Abläufe (Freigaben,
Entscheidungen, Übergaben, Vorgänge am Zug, Zuständigkeitslücken, Urlaubsentscheidungen)
vor persönlichen Verpflichtungen gegenüber Dritten (Zusagen, Terminanfragen, Nachfassen
nach außen, Konflikte mit einer Endfrist) vor organisatorischen Korrekturen (Zeiterfassung,
Aufräumen alter Wiedervorlagen, eigene Vorbereitung). Die Wirkung ändert den Rang nicht –
sie ordnet nur innerhalb desselben Fristbands und vor dem älteren Bedarf.

Schritt- und Endfrist werden getrennt gelesen. Der frühere Zeitpunkt zählt.
Datumsfelder ohne Uhrzeit werden bis zum Ende des Berliner Kalendertags behandelt.
Snoozes, Wiedervorlagen und Zugzuständigkeiten stammen aus dem Aufgabenbestand.
Für die Aufgabensicht stehen `taskRecommendation` und `compareTodayPriorities`
als gemeinsamer Einstieg zur Verfügung. Eine spätere Sortieroption „Empfehlung“
kann pro Aufgabe das Ergebnis berechnen und damit sortieren. Der
Aufgaben-Workspace behält seine heutigen Filter und Sortieroptionen.

Die Karte erkennt dieselbe Handlung anhand von Workflow-Referenzen, etwa das
Terminbriefing und seine erzeugte Aufgabe oder den Vorgangsschritt und seine
verknüpfte Aufgabe. Die Antwort auf eine Entscheidung ersetzt die verknüpfte
Aufgabe nur bei nachweisbarer Freigabeübergabe. Eine Frist des Vorgangs und sein
operativer Schritt können eigenständige Handlungen sein. Eine Nachbereitung
kann mehrere Folgeaufgaben haben. Eine gemeinsame Feedback-ID reicht daher
allein nicht aus, um eine Aufgabe mit einer konkreten Zusage zusammenzuführen.

Fehlende Terminrückmeldungen steigen mit der Wartezeit: ab drei Tagen Rang 5, ab
sieben Tagen Rang 4, ab zehn Tagen „Heute relevant“ (Rang 2) – der Grund nennt die
Wartezeit, eine neue Frist entsteht nicht. Bewusst als nicht erforderlich geschlossene
Termine (`skipped`) erzeugen keine Empfehlung und werden in der Nachbereitungsliste
getrennt als „bewusst nicht erforderlich“ geführt. Eine Rückmeldung ohne Text zählt
weiterhin als fehlend; nur Inhalt oder die bewusste Schließung beenden die Nachfrage.

Zusagen gegenüber Dritten erscheinen schon vor ihrer Frist, sobald die rechtzeitige
Bearbeitung oder Vorbereitung beginnen muss (`needsPromisePreparation`): ab drei
Kalendertagen vor der Zusagenfrist als wichtige Ergänzung („Zusage vorbereiten ·
Zusagenfrist übermorgen“) mit der Frist als `due`, am Fristtag wie bisher als heute
fällig. Ferner liegende Zusagen bleiben der normale Rückläufer-Eintrag, eine Zusage ohne
Frist bleibt Rang 3. Eine vorhandene Folgeaufgabe ersetzt den Eintrag.
Eilige offene Terminanfragen erscheinen für Entscheider, für die Person, die die Anfrage
erfasst hat, und für die Person, die die Empfehlung vorbereitet hat (und damit die
Entscheidung nachhält) – je Anfrage genau ein Eintrag. Die Eilbedürftigkeit kommt
unverändert aus `isUrgent` (vor dem nächsten Jour fixe, sonst sieben Tage).
Offene Vorgänge des eigenen Büros erscheinen ebenfalls ohne Frist, sobald die Person den
Vorgang bearbeitet oder den nächsten Schritt verantwortet (`isPersonalCaseAction`): mit
festgelegtem Schritt als „Am Zug“, ohne Schritt mit dem Hinweis auf den fehlenden nächsten
Schritt. Wartende Bälle, Wiedervorlagen und Vorgänge anderer Personen bleiben in der
Vorgangsliste; ein Frist- oder Aufgabeneintrag desselben Vorgangs bleibt die einzige
Empfehlung.

Wartet das Büro auf eine Antwort von Bürgern, Ministerien, Behörden, der Fraktion oder
anderen Stellen, empfiehlt die Karte ein Nachfassen erst, wenn der gespeicherte
Nachfass-Termin (`next_action_due_at`) erreicht ist – dieselbe Frist, die der Wechsel des
Balls vorschlägt (`DEFAULT_RESPONSE_DAYS`). Die Prüfung liegt in `isWaitingCaseFollowUp`:
nur offene Vorgänge mit persönlicher Zuständigkeit, ohne ruhenden Ball und ohne
Wiedervorlage; ein noch nicht fälliger Termin erzeugt keinen Handlungsbedarf, und es
entstehen keine Ersatzfristen. Fehlt der Nachfass-Termin ganz, wird das Nachfassen nach der
üblichen Antwortzeit der Gegenstelle empfohlen (`waitingForReplyDays`: Fraktion 7, Bürger 14,
Verwaltung und Ministerium 21 Tage seit Beginn der tatsächlichen Wartezeit) – Rang 4 ohne
Frist, Grund „Wartet auf Verwaltung · seit 25 Tagen ohne Rückmeldung“. Beginn ist der
letzte Wechsel der Zuständigkeit (`case_items.ball_since`, gepflegt vom Trigger
`set_case_item_ball_since`), sonst die Anlage des Vorgangs. Wer den Sachverhalt bearbeitet,
setzt die Wartezeit nicht zurück. Der Eintrag nennt, auf wen gewartet
wird, und bleibt wie jeder Vorgang auf einen Eintrag begrenzt.

Persönliche Handlungsschritte der Redaktion stehen zusätzlich in der Liste, solange das
Modul `module.editorial` aktiv ist: eine eigene Überarbeitung nach einem Änderungswunsch,
eine zu entscheidende Freigabe, ein ausstehender Veröffentlichungsschritt und die
Fertigstellung eines verbindlichen Entwurfs. Zuständig ist
die hinterlegte verantwortliche Person, ohne Zuordnung die anlegende Person
(`isEditorialOwner`) – dieselbe Auflösung wie beim Änderungswunsch. Offene Freigaben sieht
nur, wer sie entscheiden darf (`canDecideApproval` aus der Rollenauflösung). Der geplante
Veröffentlichungstermin (`scheduled_for`) ist die einzige Frist: Er rückt den Beitrag am Tag
selbst nach „Heute relevant“ und bis zwei Tage davor in die wichtigen Ergänzungen; ein
ferner Termin erzeugt noch keinen Handlungsbedarf.

Ein eigener Entwurf oder eine eigene Idee (Register-Schritt `finalize`, im Adapter
`editorialStepKind` → `work`) wird erst dann
Fertigstellungsschritt, wenn der Beitrag verbindlich ist: mit geplantem Termin bis zwei Tage
davor (heute oder überfällig Rang 0, sonst Rang 4 mit Termin) oder mit bereits erteilter
Freigabe – dann „Freigegeben · Einplanung und Fertigstellung ausstehend“ ohne Frist.
Unverbindliche Entwürfe und Themenideen ohne Termin und ohne Freigabe erscheinen nicht.

Je Beitrag bleibt es bei einem Eintrag; eine offene
Aufgabe zum Beitrag (Änderungswunsch, erneute Freigabe) ersetzt die Empfehlung.

Ein Änderungswunsch erbt den geplanten Veröffentlichungstermin: Steht die Veröffentlichung
heute oder überfällig an, rückt die Überarbeitung nach „Heute relevant“ – auch die
verknüpfte Aufgabe, deren eigene Frist später liegt; der Aufgabeneintrag bleibt dabei der
eine Eintrag zum Beitrag. Bis zwei Tage davor nennt der Grund den Termin („Veröffentlichung
morgen, 12:00 Uhr“), ohne den Rang zu überziehen; ein ferner Termin ändert nichts.

Für Briefe und Pressemitteilungen gelten dieselben Zuständigkeits- und Rangregeln wie für
Redaktionsbeiträge. Die Regeln liegen zentral in `approvalRecommendation`
(`src/features/approvals/register.ts`); die Adapter `editorialStepKind` und
`publicationStepKind` übersetzen nur noch die Dokumentart: Eine
Rückgabe (`revision_requested`) ist die Überarbeitung der anlegenden Person mit Rang 4 und
ohne Frist, eine offene Freigabe (`pending_approval`) gehört nur Entscheidungsberechtigten
und bleibt ohne geplanten Termin bei Rang 5. Eine freigegebene Pressemitteilung ohne Veröffentlichungszeitpunkt (`published_at` leer) steht als
Veröffentlichungsschritt bei der anlegenden Person: Rang 4, ohne Frist, Ziel die
Pressemitteilung. Erst mit gesetztem Veröffentlichungszeitpunkt verschwindet der Schritt.

Ein freigegebener Brief (`approved`) ohne dokumentierten Versand (`sent_at` leer) steht bei
der anlegenden Person als Versandschritt: Rang 4, ohne Frist, Ziel `/letters/<id>`. Der
Status belegt die Freigabe, der fehlende Versandzeitpunkt den offenen Versand; sobald ein
Versand dokumentiert ist, verschwindet der Schritt. Solange die beim Freigeben angelegte
Aufgabe „Brief versenden“ offen ist (`source_type = letter_send`, `source_id = Brief-ID`),
bleibt sie der eine Eintrag; der Versandschritt der Karte tritt zurück.

Ist die anlegende oder prüfende Person am Berliner Tag nachweislich abwesend, wechselt
genau dieser Schritt an die hinterlegte Vertretung oder – wenn keine taugliche Vertretung
eingetragen ist – an die aktive Büroleitung, die nicht selbst abwesend ist. Eine
genehmigte Abwesenheit ist der Nachweis; Grund, Art und Zeitraum werden nicht an
Kolleginnen und Kollegen ausgeliefert. Die Abfrage `letter_cover_assignments` gibt nur
zurück, wer den Schritt übernimmt, und prüft die Mandantzugehörigkeit der anfragenden
Person. Der Freigabeschritt bleibt auf Freigabeberechtigte begrenzt; eine Vertretung ohne
Freigaberecht löst deshalb die Büroleitung ab. Wird eine neue Brief-Freigabe-Entscheidung
angelegt, trägt sie die übernehmende Person als Teilnehmerin ein; so stimmt die Vertretung
im regulären Entscheidungsweg ab, statt am offenen Verfahren vorbei freizugeben. Die
beim Freigeben angelegte Versandaufgabe wird bei Abwesenheit der anlegenden Person
gleich der übernehmenden Person zugewiesen; so bleibt auch dieser eine Eintrag nicht
bei der abwesenden Person liegen. Die abwesende Person erhält den Karten-Schritt nicht
mehr, je Brief bleibt es bei einem Eintrag, der Grund ergänzt „Vertretung“, und es
entsteht keine neue Frist. Ist niemand hinterlegt und keine Büroleitung anwesend, bleibt
der Schritt leer, statt bei der abwesenden Person zu erscheinen.

Das gemeinsame Freigabe-Register (`src/features/approvals/register.ts`) ersetzt die drei
getrennten Regelpfade. Jede Dokumentart wird über einen Adapter zu einem
`ApprovalDocument`; `approvalRecommendation` entscheidet an einer Stelle, wer den nächsten
Schritt erhält und welchen Rang, Grund, welche Frist und welches Ziel er trägt. Die
Reihenfolge ist für alle gleich: Rückgabe → Freigabe → Versand/Veröffentlichung →
Fertigstellung. Ein Dokument liefert höchstens einen Schritt; Fristen entstehen nur aus
vorhandenen Terminen. Ein gemeinsamer Loader (`useTodayPriorityApprovals`) lädt Briefe,
Pressemitteilungen und Redaktionsbeiträge und übersetzt sie in dieselben Dokumente; die
Quellen-Registry führt beide Sichten weiterhin getrennt, damit Fehlerhinweise und
Ladezustand je Bereich sichtbar bleiben. Ein neues Dokument, etwa eine Stellungnahme,
braucht einen Adapter und einen Dokumenttyp-Eintrag im Register und erbt dann Reihenfolge,
Rang, Zuständigkeitsprüfung und Zielformat. Ein Logik-Selbsttest
im Brief-Szenario prüft Rückgabe, Freigabe, Versand und Veröffentlichung für alle drei
Dokumentarten zusammen.

Die Redaktionslogik ist als reine Planungsfunktion vom Aggregator getrennt:
`planEditorialPriority` (`src/features/redaktion/todayPriorityPlan.ts`) liefert genau einen
von drei Ausgängen – nichts anzeigen (`skip`), einen eigenen Eintrag aus dem
Freigabe-Register (`recommendation`) oder die tragende Aufgabe samt Einordnung
(`linkedTasks`) –, und `buildTodayPriorities` wendet das Ergebnis nur noch an. Die
Zusammenführung mit bestehenden Aufgaben liegt damit beim Redaktionsmodul. Eine Aufgabe
trägt einen Schritt nur, wenn ihr nächster Schritt oder Titel dieselbe Handlung nennt
(`editorialTaskAction`: Überarbeitung, Freigabe, Veröffentlichung, Fertigstellung); nur
Überarbeitung und Fertigstellung übernehmen dabei den Veröffentlichungstermin. Eine Aufgabe
mit anderer Handlung am selben Beitrag – etwa Recherche – bleibt ihr eigener Eintrag und
verdeckt den notwendigen Freigabe-, Überarbeitungs- oder Veröffentlichungsschritt nicht;
eine Aufgabe ohne erkennbare Handlung gilt ebenfalls nicht als dieselbe Arbeit. Andere Quellen bleiben zunächst im Aggregator und können
denselben Plan-Vertrag später modulweise übernehmen; der Logik-Selbsttest
`editorial-merge-plan` prüft den Redaktionsplan bei jedem Lauf.

Bei Briefen erscheint die Freigabe nur, wenn der Brief dieser Person direkt zugewiesen ist.
Läuft zu einem Brief eine Freigabe-Entscheidung, trägt deren Eintrag Brieftitel, Rang 5 und
den Grund „Offene Freigabe · ohne geplanten Termin“, führt aber weiterhin auf die
Entscheidung (`/decisions?highlight=<id>`), weil nur dort abgestimmt wird: Der Briefeditor
wechselt bloß den Status und ließe die Entscheidung offen. Der Brief bekommt keinen zweiten
Eintrag. Direkt zugewiesene Briefe führen auf `/letters/<id>`, Pressemitteilungen auf
`/documents?tab=press&press=<id>` statt in die Unterschriftenmappe.

Für die Nachbereitung gelten die bestehenden Büro-Rollenfreigaben. Die Entscheidungskarte prüft zusätzlich den aktiven Mandanten
und Archivstatus der persönlichen offenen Voten.

Verbindliche alte Fristen bleiben einzeln dringend. Der gebündelte Aufräumhinweis
in „Heute zuerst“ umfasst alte persönliche Notiz-Wiedervorlagen. Der
Fristenbereich bietet weiterhin seinen bestehenden umfassenderen Assistenten.
Bei einem Teilausfall bleiben verfügbare Empfehlungen sichtbar. Wenn persönliche
Snoozes fehlen, werden Aufgaben bis zur erfolgreichen Abfrage zurückgehalten.
