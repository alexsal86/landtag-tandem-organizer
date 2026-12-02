# Typisierte Verknüpfungen bei Entscheidungen

Entscheidungen waren bisher über Textzeilen in `task_decisions.description` mit
Briefen und Terminen verbunden (`letter_approval_letter_id:<uuid>`,
`appointment_request_*:<wert>`). Diese Marker waren fehleranfällig: Sie konnten
in der Oberfläche landen, wurden nicht auf den Mandanten geprüft und ließen sich
nicht per Fremdschlüssel absichern.

## Datenmodell

| Spalte | Bedeutung |
| --- | --- |
| `task_decisions.letter_id` | Brief, dessen Freigabe die Entscheidung ist |
| `task_decisions.appointment_request_title` | gewünschter Termintitel |
| `task_decisions.appointment_request_start` | gewünschter Beginn |
| `task_decisions.appointment_request_location` | Ort |
| `task_decisions.appointment_request_requester` | anfragende Person |
| `task_decisions.appointment_request_target_user` | Zielperson der Anfrage |
| `task_decisions.appointment_id` | angelegter Termin nach Zustimmung |
| `appointments.task_decision_id` | Rückverweis des Termins auf die Entscheidung |

Fremdschlüssel verbinden Brief, Zielperson, Termin und Entscheidung. Ein
Unique-Index (`appointments_task_decision_unique`) stellt sicher, dass eine
Entscheidung höchstens einen Termin erzeugt.

## Mandantenprüfung

`guard_decision_tenant_references` prüft bei jedem Schreiben auf
`task_decisions`, dass Brief, Zielperson und Termin zum selben Mandanten wie die
Entscheidung gehören und die Zielperson Mitglied dieses Mandanten ist.
`guard_appointment_decision_reference` prüft dieselbe Bedingung in der
Gegenrichtung für `appointments.task_decision_id`. Beide Trigger werden erst
nach der Datenübernahme aktiviert, damit Altbestand mit abweichenden Verweisen
die Migration nicht blockiert.

## Migration des Altbestands

Die Migration liest die bisherigen Markerzeilen aus den Beschreibungen, trägt
die Werte in die typisierten Spalten ein, verknüpft vorhandene Termine über
`appointment_id`/`task_decision_id` und entfernt anschließend die Markerzeilen
aus den Beschreibungen. Ungültige UUIDs werden ignoriert (`decision_try_uuid`),
nicht auflösbare Verweise bleiben leer.

## Schreib- und Lesepfade

- Terminanfrage: `useAppointmentRequest` schreibt die typisierten Spalten.
- Brieffreigabe: `letterWorkflowActions` setzt `letter_id`; der Marker entfällt.
- Folgeaktionen (`decision_letter_follow_up`, `decision_appointment_follow_up`)
  lesen und schreiben nur noch die Spalten.
- `get_my_work_decisions` liefert die Verweise an die Oberfläche; die
  Entscheidungskarte nutzt sie zuerst und fällt nur für Altdaten auf Marker
  zurück.
- Unterschriftenmappe, Agenda und Tagesprioritäten lesen `letter_id` statt der
  Beschreibung.

## Selbsttest

`decision_typed_references_selftest(p_tenant)` legt eine Entscheidung mit
Brief- und Terminbezug an, prüft die Übernahme, die Mandantengrenzen (fremder
Mandant und Nicht-Mitglied werden abgewiesen), die Eine-Termin-Regel und den
Rückfall auf Altdaten. Alle Schreibzugriffe werden zurückgerollt.
