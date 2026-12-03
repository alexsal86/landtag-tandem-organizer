# Entscheidung bearbeiten als Transaktion

Die Bearbeitung einer Entscheidung änderte bisher Titel, Beschreibung, Frist und
Sichtbarkeit in einem `UPDATE` und verwaltete Teilnehmende anschließend mit
separaten `DELETE`- und `INSERT`-Aufrufen im Browser. Brach ein Schritt ab, blieb
die Entscheidung halb geändert; parallele Bearbeitungen überschrieben sich, und
das Entfernen eines Teilnehmers löschte dessen bereits abgegebene Stimme
stillschweigend aus dem Ergebnis.

## Ein Aufruf, eine Transaktion

`edit_decision(_decision_id, _title, _description, _response_deadline,
_visible_to_all, _participant_ids)` erledigt alles serverseitig:

1. **Sperre und Recht** — `decision_editable_for_actor` lädt die Entscheidung mit
   `FOR UPDATE`, verlangt eine aktive Büromitgliedschaft und lässt nur den
   Ersteller oder die Büroleitung bearbeiten. Archivierte Entscheidungen sind
   gesperrt.
2. **Validierung** — Titel ist Pflicht (max. 200 Zeichen); eine neu gesetzte
   Frist muss in der Zukunft liegen (eine bestehende abgelaufene Frist darf
   unverändert bleiben); ohne Sichtbarkeit für alle braucht es mindestens eine
   teilnehmende Person. Alle Teilnehmenden müssen aktive Mitglieder des
   Mandanten sein, sonst bricht der Aufruf mit den betroffenen IDs ab.
3. **Teilnehmer-Diff** — bestehende Zeilen werden in stabiler Reihenfolge
   gesperrt, fehlende ergänzt, überzählige entfernt. Die Einladung neuer
   Teilnehmender übernimmt der bestehende Trigger.
4. **Votenschutz** — wer eine Wurzelantwort abgegeben hat, darf nicht entfernt
   werden. Die Transaktion nennt die betroffenen Namen und rollt zurück, statt
   Stimmen zu löschen. Dieselbe Regel sichert
   `guard_decision_participant_removal` gegen direkte `DELETE`s ab; beim Löschen
   der Entscheidung selbst greift sie nicht.
5. **Rückgabe** — `changed`, `participants_added`, `participants_removed`,
   `votes_preserved` und die gespeicherte Frist/Sichtbarkeit.

Jeder Fehler – ungültige Frist, fremder Teilnehmer, Wählerentfernung – macht
den gesamten Aufruf rückgängig; es gibt keinen halb gespeicherten Zustand.

## Weitere Teilnehmerpfade

`add_decision_participants` und `remove_decision_participant` sind die einzigen
weiteren Schreibpfade (Einzelaktionen in „Meine Arbeit“). Sie nutzen dieselbe
Rechteprüfung, dieselbe Bürozugehörigkeitsprüfung und dieselbe Votensperre.
`remove_decision_participant` verhindert außerdem, dass eine nicht öffentliche
Entscheidung ohne Teilnehmende zurückbleibt.

## Nebenläufigkeit

Stimmen sperren die Entscheidung `FOR UPDATE` und ihre Teilnehmerzeile
`FOR UPDATE`; die Bearbeitung sperrt die Entscheidung `FOR UPDATE` und danach
die Teilnehmerzeilen in Nutzerreihenfolge. Eine Bearbeitung und eine gleichzeitige
Stimme laufen damit nacheinander, und zwei Bearbeitungen können sich nicht
gegenseitig überschreiben. Die frühere `FOR SHARE`-Sperre der Stimme vermied das
nicht: Die Phase- und Ergebnis-Trigger aktualisieren die Entscheidung, sodass
zwei Stimmen von Share auf Update hochstiegen und deadlockten. Die einheitliche
Reihenfolge dokumentiert `docs/decision-lock-ordering.md`.

## Selbsttest

`edit_decision_selftest(p_tenant)` prüft:

- das Entfernen eines Wählers wird abgewiesen (Bearbeitung und Einzelpfad),
- ein fremder Teilnehmer lässt Titel und Teilnehmerliste unverändert,
- eine zulässige Bearbeitung ändert Titel, Frist und Sichtbarkeit und erhält die
  Stimme (`votes_preserved = 1`),
- ein Fehler nach dem `DELETE` (letzte Teilnehmerin) rollt die Zeile zurück.

Der Entfernversuch läuft auf einer öffentlichen Entscheidung: Bei
`visible_to_all = false` greift zuerst die Pflicht „mindestens eine Person oder
öffentlich“ (22023), und die Wählersperre käme nie zum Zug. Der Prüfpunkt
verlangt deshalb ausdrücklich SQLSTATE 23503 mit der Meldung zur Wählersperre.

Alle Testdaten werden anschließend gelöscht.
