# Folgeaktionen von Entscheidungen (Aufgaben, Briefe, Termine)

Alle fachlichen Folgen einer Stimme entstehen in der Datenbank. Die Oberfläche
speichert nur die Antwort und zeigt danach das Ergebnis an.

## Auslöser

`decision_apply_follow_ups` läuft als Trigger `trg_decision_apply_follow_ups`
nach jedem INSERT oder Wechsel von `response_type` auf einer Wurzelantwort. Damit
wirken Detailansicht, Schnellabstimmung, E-Mail-Link und Matrix identisch.
Rückfragen (`parent_response_id` gesetzt), identische Wiederholungen (siehe
`decision_response_record`) und Antworten auf geschlossene Entscheidungen lösen
keine Folge aus.

## Idempotenz

`decision_follow_up_effects` hält je Entscheidung und Folgeart fest, was bereits
angewendet wurde: `letter_approval`, `letter_revision`,
`appointment_request`. Ein zweiter Aufruf, ein Antwortwechsel oder eine
Wiederholung per E-Mail erzeugt deshalb keine zweite Aufgabe und keinen zweiten
Termin. Zusätzlich sichern der Teilindex `tasks_letter_send_unique` und der
Marker `appointment_request_appointment_id:` an der Entscheidung gegen
Doppelanlagen.

## Aufgaben

Die Aufgabenfolge bleibt im bestehenden Trigger `return_task_ball_after_vote`:
Ball zum Ersteller, nächster Schritt, Timeline-Eintrag und Benachrichtigung pro
Stimme – für alle Kanäle gleich.

## Briefe

- **Zustimmung** (`approve`, ersatzweise `yes`): Der verknüpfte Brief
  (`task_decisions.letter_id`, Rückfall: Marker
  `letter_approval_letter_id:`) wechselt von `pending_approval` auf `approved`,
  `approved_by` ist die antwortende Person. Es entsteht genau eine Versandaufgabe
  (`source_type='letter_send'`), der Ersteller wird einmalig benachrichtigt.
- **Ablehnung** (`reject`, `no`): Der Brief geht mit der Begründung aus dem
  Antwortkommentar zurück (`revision_requested` bzw. `draft` aus `review`) und es
  entsteht genau eine Überarbeitungsaufgabe für Ersteller und Prüfer.
- `record_letter_approval` bleibt für manuelle Aufrufe und nutzt dieselbe
  interne Logik mit denselben idempotenten Wirkungen.

## Termine

Ist die Entscheidung eine Terminanfrage (`Terminanfrage: …` oder Marker
`appointment_request_start:`), legt eine Zusage (`yes`) einmalig einen Termin an:
Titel, Start und Ort aus den Markern, 90 Minuten Dauer, `user_id` ist die
zustimmende Person, `tenant_id` die des Entscheids. Die Entscheidung erhält den
Marker `appointment_request_appointment_id:<id>`. Absage und Rückfrage legen
keinen Termin an.

## Fehlerverhalten

Eine fehlgeschlagene Folgeaktion macht die gespeicherte Stimme nicht ungültig:
sie wird als Warnung protokolliert (`decision letter follow-up failed`,
`decision appointment follow-up failed`), und die Antwort bleibt bestehen.

## Selbsttest

`decision_follow_ups_selftest` stimmt per Token zu (E-Mail-Kanal), wiederholt die
Stimme, wechselt die Antwort und prüft: genau ein Termin, Brief `approved`,
genau eine Versandaufgabe, Wiederholung ohne neue Aufgabe. Der Schritt
`follow-ups` im Szenario `decision-lifecycle` führt ihn aus.
