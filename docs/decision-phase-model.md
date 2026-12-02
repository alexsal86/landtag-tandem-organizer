# Entscheidungen: ein Statusmodell

Entscheidungen hatten bisher nur `open`, `active` und `archived`. Ob noch
abgestimmt wird, eine Rückfrage offen ist, ein verbindlicher Beschluss vorliegt
oder die Umsetzung läuft, ergab sich nur aus Antwortzahlen in der Oberfläche.

Seit `20261202180000_decision_phase_model.sql` gibt es eine einzige,
serverseitig gepflegte Phase:

| Phase | Bedeutung |
| --- | --- |
| `voting` | Abstimmung läuft |
| `questions` | mindestens eine Rückfrage ist unbeantwortet |
| `decided` | verbindlicher Beschluss gefasst |
| `implementation` | Umsetzung begonnen |
| `archived` | archiviert |

## Ableitung statt Handarbeit

`task_decisions.phase` wird nie von Hand gesetzt. `decision_phase_for` leitet
sie aus dem tatsächlichen Zustand ab:

1. `archived`, wenn `status = 'archived'` oder `archived_at` gesetzt ist,
2. `implementation`, wenn `implementation_started_at` gesetzt ist,
3. `decided`, wenn `decided_at` gesetzt ist,
4. `questions`, wenn eine Wurzelantwort vom Typ `question` ohne
   `creator_response` existiert,
5. sonst `voting`.

Trigger auf `task_decisions` (Status, `decided_at`, `implementation_started_at`,
`archived_at`) und auf `task_decision_responses` (INSERT/UPDATE/DELETE) rufen
`refresh_decision_phase` auf. Die Phase kann deshalb nicht von der Wirklichkeit
abweichen; `phase_changed_at` hält den Wechsel fest.

Die alten Spalten `status` und `archived_at` bleiben für Filter und
Berechtigungen erhalten; die Phase ersetzt sie in der Anzeige, nicht in der
Zugriffslogik.

## Verbindlicher Beschluss

`decide_decision(_decision_id)` (Ersteller oder Büroleitung) prüft:

- Entscheidung existiert und ist nicht archiviert,
- keine offene Rückfrage (`question` ohne Ersteller-Antwort),
- alle Teilnehmenden haben eine Wurzelantwort abgegeben (oder das bei der
  Entscheidung konfigurierte Quorum ist erreicht).

Dann setzt die Funktion `decided_at`, löscht ein früheres
`implementation_started_at` und speichert `decision_result` als Momentaufnahme.
Die Auswertung kommt aus `decision_outcome_for` und berücksichtigt alle
Antwortoptionen über ihren Beschlusswert (`accept`/`reject`/`neutral`) sowie die
konfigurierte `decision_rule` (`majority`, `threshold`, `unanimous`,
`most_votes` mit Quorum und Tie-Behandlung). Das Ergebnis enthält `outcome`
(`accepted`/`rejected`/`tie`/`selected`/`no_votes`/`no_quorum`), `winner`,
`yes`, `no`, `question`, `answered`, `participants`, `accept`, `reject`,
`neutral`, die Optionszahlen und die angewandte Regel. Wiederholte Aufrufe sind
idempotent. Details: [Beschlussermittlung und Beschlussregeln](decision-outcome-rules.md).

Mit dem Beschluss ist die Abstimmung beendet:

- neue Voten und Änderungen der Antwortart werden abgewiesen
  (`guard_decision_voting_open`),
- Titel, Beschreibung, Antwortoptionen, Frist, Sichtbarkeit, Mandant, Ersteller
  und Verknüpfungen sind eingefroren (`guard_decision_content_after_decision`),
- Archivieren bleibt über `set_decision_status` möglich.

## Umsetzung und Archiv

`start_decision_implementation(_decision_id)` setzt `implementation_started_at`
nur nach einem Beschluss und nicht im Archiv; idempotent. Die Archivierung
bleibt bei `set_decision_status` (`archived`), das weiterhin
`archived_at`/`archived_by` pflegt. Wird eine Entscheidung aus dem Archiv
zurückgeholt, ergibt sich die Phase wieder aus Beschluss und Umsetzung.

## Oberfläche

`src/features/decisions/phase.ts` ist die reine Anzeige- und Fallback-Schicht
(Labels, Beschreibungen, Badge-Farben, Altbestand `open`/`active` → `voting`).
Die Übersichtskarten und die Aufgaben-Entscheidungsliste zeigen die Phase als
Badge; im Ersteller-Menü stehen „Beschluss fassen" (bei `voting`/`questions`)
und „Umsetzung starten" (bei `decided`) neben „Archivieren".

## Selbsttest

`decision_phase_model_selftest(p_tenant)` legt eine Entscheidung mit einer
zweiten Person an und prüft:

- Startphase `voting`,
- Rückfrage → `questions`,
- Beschlussversuch mit offener Rückfrage schlägt fehl,
- nach der Ersteller-Antwort → Beschluss mit Ergebnis (`tie` bei nur einer
  Rückfrage), Phase `decided`,
- Voten- und Inhaltsänderung nach dem Beschluss schlagen fehl,
- `start_decision_implementation` → `implementation`,
- `set_decision_status('archived')` → `archived`.

Der Test räumt Antworten, Teilnehmende und Entscheidung wieder ab.

## Grenzen

- Nicht gegen eine Datenbank ausgeführt (keine Supabase-Instanz in dieser
  Umgebung); die Migration ist nur statisch geprüft.
- Die Badges und das Ersteller-Menü sind nicht im Browser geprüft.
- Rücknahme und Änderung von Voten sind nach dem Beschluss und nach der Frist
  gesperrt und werden bei bereits ausgelösten Folgeaktionen abgewiesen
  (`docs/decision-vote-revision.md`).
