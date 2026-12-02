# Zentrale fachliche Datenquelle der Entscheidungen

Die Entscheidungen haben seit dieser Konsolidierung eine Client-Domänenschicht. Sie bündelt Typen, abgeleitete Regeln und alle Schreibwege; Oberfläche und Hooks bleiben unverändert in ihrer API, enthalten aber keine eigenen Abfragen oder RPC-Aufrufe mehr.

## Aufbau

| Datei | Verantwortung |
| --- | --- |
| `src/features/decisions/model.ts` | `DecisionRequest`, `ResponseOption`, Teilnehmer-/Antworttypen, Phasenmodell und -metadaten, `getResponseSummary`, `getCustomResponseCounts`, Rahmenfarben, Teilnehmer für Avatare |
| `src/features/decisions/api.ts` | `loadDecisionOverview` (eine Abfrage inkl. Profile, Teilnehmer, Antworten, Themen, Anhängen, Aufgaben) und alle Schreibfunktionen |
| `src/features/decisions/phase.ts` | Re-Export der Phasentypen und -metadaten aus `model.ts` |
| `src/components/task-decisions/utils/decisionOverview.ts` | Re-Export der Typen und Regeln für bestehende Importe |
| `src/components/my-work/decisions/types.ts` | `MyWorkDecision` und My-Work-Hilfsregeln; Antwortzählung und Rahmenfarben kommen aus `model.ts` |

## Schreibwege

Alle Schreibwege laufen über `api.ts`:

- `respondToDecision`, `withdrawDecisionVote`
- `setDecisionStatus`, `archiveDecision`, `restoreDecision`
- `decideDecision`, `startDecisionImplementation`
- `setDecisionCreatorResponse`, `replyToDecisionResponse`
- `editDecision`, `addDecisionParticipants`, `removeDecisionParticipant`
- `createDecisionTask`, `deleteDecision`, `updateDecisionFields`
- `markDecisionNotificationsRead`

Die Funktionen reichen nur die bestehenden Supabase-RPCs und -Updates weiter. Die fachlichen Prüfungen (Rollen, Fristen, Phasen, Teilnehmerdiff, Rücknahme-/Änderungsgrenzen) bleiben unverändert in der Datenbank.

## Regeln

- Neue Entscheidungsregeln gehören nach `model.ts`, neue Lade- oder Schreibwege nach `api.ts`.
- Komponenten und Hooks rufen `api.ts` auf, statt `supabase.rpc(...)` oder `from("task_decisions")` selbst zu verwenden.
- Phasen werden nie im Client gesetzt oder neu berechnet; `model.ts` liest sie nur.
- Importe aus den alten Pfaden bleiben gültig, weil sie re-exportieren.

## Abgrenzung

Die Konsolidierung ändert keinen fachlichen Funktionsumfang. Die Migrationen und Datenbank-Selbsttests bleiben maßgeblich; ohne Supabase-Instanz sind sie hier nicht ausgeführt. Die Oberfläche wurde nicht im Browser geprüft.
