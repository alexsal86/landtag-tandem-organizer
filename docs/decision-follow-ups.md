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

## Fehlerverhalten und Wiederholung

Eine fehlgeschlagene Folgeaktion macht die gespeicherte Stimme nicht ungültig.
Der Antwort-Trigger legt stattdessen einen Auftrag in
`decision_follow_up_jobs` an (je Entscheidung und Art genau einer, `unique
(decision_id, kind)`). Der Auftrag enthält Antwort, handelnde Person,
Fehlertext, Versuchszahl und den nächsten Versuch. Auch fachliche Ablehnungen
(z. B. Brief nicht in `pending_approval`, fehlender Terminbeginn) werden so
festgehalten; reine Nicht-Anwendungsfälle (`no_letter`, `response_type`,
`not_appointment_request`) erzeugen keinen Auftrag.

### Verarbeitung

- `decision_follow_up_process_job(job)` verarbeitet genau einen Auftrag unter
  Zeilensperre. Die Sperrreihenfolge ist Entscheidung → Auftrag → Brief/Aufgabe;
  der Antwort-Trigger hält die Entscheidung und löst den Auftrag nach der
  Briefaktion auf, deshalb darf der Processor den Auftrag nicht zuerst sperren.
  Die eigentliche Folgeaktion läuft in einer Subtransaktion: schlägt sie fehl,
  bleibt keine Teilwirkung zurück.
- `process_decision_follow_up_jobs(limit, tenant)` ermittelt die Kandidaten
  ohne Sperre und sperrt dann alle betroffenen Entscheidungen und deren Briefe
  in ID-Reihenfolge, bevor es Aufträge verarbeitet. Die frühere Sammelsperre auf
  bis zu 100 Aufträgen (`FOR UPDATE SKIP LOCKED`) entfällt, weil sie Aufträge
  festhielt, während der Antwort-Trigger sie unter Entscheidungssperre auflösen
  wollte. Die globale ID-Reihenfolge verhindert außerdem, dass ein Batch Brief A
  hält und auf Entscheidung B wartet, während ein Trigger B hält und auf Brief A
  wartet (mehrere Entscheidungen dürfen denselben Brief nennen). Parallele Läufe
  bleiben durch die Entscheidungssperre und die erneute Statusprüfung ohne
  Doppelverarbeitung. pg_cron ruft ihn alle 5 Minuten auf (Job
  `process-decision-follow-up-jobs`), sofern die Erweiterung vorhanden ist.
- Wiederholungen laufen mit 2, 4, 8, 16 und höchstens 32 Minuten Abstand.
  Nach `max_attempts` (Standard 5) steht der Auftrag auf `failed`.
- Die Folgefunktionen bleiben idempotent (`decision_follow_up_effects`,
  eindeutige Versandaufgabe, `appointments.task_decision_id`). Ein erneuter
  Lauf nach der Behebung erzeugt deshalb keine zweite Aufgabe und keinen
  zweiten Termin.
- Ein später erfolgreicher Trigger-Lauf markiert einen bestehenden Auftrag als
  `succeeded` (`decision_follow_up_resolve`).

### Sichtbarer Fehlerstatus und manueller Neustart

- `get_decision_follow_up_jobs(decision_id)` liefert Status, Versuche,
  Fehlertext und nächsten Versuch – nur nach `can_access_decision`.
- `get_decision_follow_up_failures()` liefert je sichtbarer Entscheidung die
  Zahl fehlgeschlagener und wartender Aufträge für die Übersichtskarten.
- Die Detailansicht zeigt einen Hinweis mit Fehlertext und Versuchen;
  fehlgeschlagene Aufträge haben „Jetzt wiederholen“. Die Übersichtskarte
  markiert fehlgeschlagene bzw. laufende Wiederholungen.
  `retry_decision_follow_up(job_id)` setzt Versuche und Fälligkeit zurück und
  verarbeitet den Auftrag sofort. Erlaubt sind nur der Ersteller und die
  Büroleitung des Mandanten.
- Der manuelle RPC `record_letter_approval` meldet Fehler weiterhin direkt an
  die aufrufende Person; die persistente Wiederholung gilt für die
  kanalunabhängigen Trigger-Folgen aus Stimmen (Detailansicht,
  Schnellabstimmung, E-Mail, Matrix). Die Aufgabenfolge bleibt wie bisher Teil
  der Stimmentransaktion.

## Selbsttest

`decision_follow_ups_selftest` stimmt per Token zu (E-Mail-Kanal), wiederholt die
Stimme, wechselt die Antwort und prüft: genau ein Termin, Brief `approved`,
genau eine Versandaufgabe, Wiederholung ohne neue Aufgabe. Der Schritt
`follow-ups` im Szenario `decision-lifecycle` führt ihn aus.

`decision_follow_up_retry_selftest` erzwingt Fehler bei Brieffreigabe und
Terminanlage, behebt sie, wiederholt und prüft: sichtbarer Fehler bis zur
Behebung, genau eine Wirkung, kein Duplikat beim zweiten Lauf, Endstatus
`failed` nach `max_attempts` und erfolgreicher manueller Neustart. Der Schritt
`follow-up-retries` führt ihn aus.
