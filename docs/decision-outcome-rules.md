# Beschlussermittlung und Beschlussregeln

## Ausgangslage

`decide_decision` zählte bisher nur die festen Schlüssel `yes`, `no` und `question`.
Konfigurierte Optionen wie `approve`/`reject`, A/B/C oder Bewertungsskalen fielen
dadurch aus der Zustimmung und der Ablehnung; das gespeicherte Ergebnis war fast
immer `tie` oder `rejected`. Die Oberfläche rechnete zusätzlich selbst mit
`yes`/`no` und zeigte bei Stimmengleichheit „Abgelehnt“.

## Beschlusswert je Antwortoption

Jede Option in `task_decisions.response_options` kann einen Beschlusswert tragen:

```json
{ "key": "approve", "label": "Zustimmen", "color": "green", "outcome": "accept" }
```

- `accept` zählt als Zustimmung,
- `reject` zählt als Ablehnung,
- `neutral` zählt als Antwort, aber nicht als Zustimmung oder Ablehnung.

Fehlt `outcome`, leitet die Datenbank ihn aus dem Schlüssel ab:
`yes`, `approve`, `approved`, `accept`, `accepted`, `ja`, `zustimmung`,
`acknowledged` → `accept`; `no`, `reject`, `rejected`, `decline`, `declined`,
`nein`, `ablehnung` → `reject`; alles andere → `neutral`.

Der Optioneneditor der Entscheidungsanfrage setzt den Wert je Option. Die
Standardvorlagen liefern ihn bereits mit.

## Konfigurierbare Regel

`task_decisions.decision_rule` speichert die Regel je Entscheidung:

```json
{
  "type": "majority",
  "threshold": null,
  "quorum": null,
  "tie": "tie"
}
```

| `type` | Bedeutung |
| --- | --- |
| `majority` | Zustimmung gegen Ablehnung; bei Gleichstand entscheidet `tie`. |
| `threshold` | Zustimmung muss mindestens `threshold` (0–1) der bewerteten Stimmen erreichen. |
| `unanimous` | Angenommen nur ohne Ablehnung und mit mindestens einer Zustimmung. |
| `most_votes` | Die häufigste Option gewinnt; bei gleicher Höchstzahl gilt Gleichstand. |

- `quorum` (0–1, optional) verlangt, dass mindestens dieser Anteil der
  Teilnehmenden geantwortet hat. Sonst lautet das Ergebnis `no_quorum`, und
  `decide_decision` verweigert den verbindlichen Beschluss, bis das Quorum
  erreicht ist.
- `tie` (`tie`, `accepted`, `rejected`) legt fest, wie Gleichstand bei
  `majority` behandelt wird; Standard ist „offen“.
- Die Regel ist wie die Antwortoptionen eingefroren, sobald jemand geantwortet
  hat oder ein Beschluss vorliegt (`guard_decision_rule_stability`).
- Haben alle Optionen den Beschlusswert `neutral` (etwa A/B/C ohne explizite
  Zuordnung), wertet die Datenbank automatisch wie `most_votes` aus. So bleibt
  eine individuelle Auswahl entscheidbar, ohne Zustimmung zu erfinden.

## Auswertung

`decision_outcome_for(rule, options, counts, participants)` ist die einzige
Auswertung. Sie zählt je Teilnehmer die letzte Hauptantwort
(`parent_response_id IS NULL`), gruppiert nach Optionsschlüssel und liefert:

```json
{
  "outcome": "accepted",
  "winner": null,
  "accept": 2,
  "reject": 1,
  "neutral": 0,
  "answered": 3,
  "participants": 3,
  "yes": 0,
  "no": 0,
  "question": 0,
  "rule": { "type": "majority", "threshold": null, "quorum": null, "tie": "tie" },
  "options": [
    { "key": "approve", "label": "Zustimmen", "outcome": "accept", "count": 2 },
    { "key": "reject", "label": "Ablehnen", "outcome": "reject", "count": 1 }
  ]
}
```

`decide_decision` prüft weiterhin Teilnahme, offene Rückfragen, Berechtigung und
Archivierung, ruft dann `decision_outcome_for` auf und speichert das Ergebnis in
`task_decisions.decision_result`. `yes`, `no` und `question` bleiben als
Kompatibilitätsfelder erhalten; verbindlich sind `outcome`, `options` und
`rule`.

`decision_result_counts` und `decision_result_summary` lesen ebenfalls die
letzte Hauptantwort je Teilnehmer und zeigen alle konfigurierten Optionen,
unabhängig von ihrer Semantik.

## Oberfläche

- Die Entscheidungsanfrage bietet Regel, Schwelle, Quorum und die Behandlung
  bei Stimmengleichheit an; der Optioneneditor setzt den Beschlusswert.
- `src/features/decisions/model.ts` spiegelt die Auswertung für die Vorschau
  (`computeDecisionOutcome`, `resolveDecisionOutcome`). Ist bereits ein
  verbindliches `decision_result` gespeichert, zeigt die Oberfläche dieses und
  rechnet nicht erneut.
- Karten und Detailansicht zeigen „Angenommen“, „Abgelehnt“,
  „Stimmengleichheit“, „Kein Quorum“ oder „Gewählt: …“. Stimmengleichheit wird
  nicht mehr als Ablehnung dargestellt.

## Selbsttest

`decision_outcome_selftest(p_tenant)` prüft ohne zusätzliche Teilnehmende:

- `approve`/`reject` mit Mehrheit und Gegenmehrheit,
- Gleichstand mit den drei Tie-Regeln,
- Schwelle 0,66,
- Quorum 0,75 bei zu wenigen Antworten,
- Einstimmigkeit,
- Auswahl der häufigsten individuellen Option,
- den echten Pfad über `decision_response_record` und `decide_decision`,
  sofern ein zweites aktives Büromitglied existiert.

Das Szenario `decision-lifecycle` führt den Selbsttest als Schritt
`outcome-rules` aus.

## Grenzen

Die Migration und die Datenbank-Selbsttests sind ohne Supabase-Instanz nicht
ausgeführt. Die Oberfläche ist nicht im Browser geprüft; die Typprüfung und die
Vitest-Tests der Auswertung laufen ohne Datenbank.
