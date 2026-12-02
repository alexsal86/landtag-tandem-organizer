# Case Items – Intake-Validierungsregeln

Diese Regeln beschreiben die erwartete Validierung für die neuen strukturierten Intake-Felder in `case_items`.

## Feldbedeutung

- `subject`: kurzer Betreff für Listen/Übersichten.
- `summary`: kurze inhaltliche Zusammenfassung des Anliegens.
- `source_received_at`: Zeitpunkt, zu dem das Anliegen eingegangen ist.
- `source_reference`: externe Referenz (z. B. Ticket-ID, Mail-ID).
- `reporter_name`: Name der meldenden Person/Quelle.
- `reporter_contact`: Kontaktweg (Mail, Telefon, Profil-Link etc.).
- `intake_payload`: kanal-spezifische Rohdaten (JSONB).
  - Optional unterstützt: `contact_name` (Kontaktname) und `contact_detail` (E-Mail/Telefon/Handle).
- `confidentiality_level`: Einstufung `public|internal|restricted|strictly_confidential`.
- `contains_personal_data`: Kennzeichen für personenbezogene Daten.

## Mindestregeln (kanalübergreifend)

- Empfohlen: `subject` und `summary` befüllen.
- `source_received_at` sollte gesetzt werden, wenn der Eingang nicht „jetzt“ ist.
- `confidentiality_level` darf nur die erlaubten Werte enthalten.
- Falls `contains_personal_data = true`, sollte mindestens `confidentiality_level = 'restricted'` gesetzt werden.

## Pflichtfelder je Kanal (Anwendungsvalidierung)

> Diese Regeln sollen primär in UI/Service-Ebene validiert werden, damit bestehende Datensätze kompatibel bleiben.

### `email`

- Pflicht: `subject`
- Pflicht: `source_received_at`
- Pflicht: mindestens einer aus `source_reference` (Message-ID) oder `intake_payload.message_id`

### `phone`

- Pflicht: `subject`
- Pflicht: `source_received_at`
- Pflicht: mindestens einer aus `reporter_name` oder `reporter_contact`

### `social`

- Pflicht: `subject`
- Pflicht: `source_received_at`
- Pflicht: mindestens einer aus `source_reference` (Post/Thread-ID) oder `intake_payload.post_id`

### `in_person`

- Pflicht: `subject`
- Pflicht: `source_received_at`
- Empfohlen: `reporter_name`

### `other`

- Pflicht: `subject`
- Pflicht: `summary`
- Empfohlen: `source_reference` oder strukturierte Angaben im `intake_payload`

## Abschluss

Ein Vorgang gilt nur dann als `erledigt`, wenn **Abschlussnotiz und Abgeschlossen-am**
gesetzt sind. Die Regel steht doppelt: als CHECK-Constraint
`case_items_completion_required_when_done` in der Datenbank und als reine Funktion
`caseCompletionPatch` in `src/features/cases/items/completion.ts`.

- Der Vorgangs-Workspace fordert beides im Formular an und bricht den Speichervorgang
  mit derselben Meldung ab.
- Die Fristenliste im Dashboard schließt über `caseDeadlineCompletionPatch()` und
  schreibt dabei eine dokumentierte Herkunft („Frist aus der Fristenliste am
  TT.MM.JJJJ erledigt.“). Ohne diesen Patch lief die Aktion in die Constraint und
  meldete einen Fehler, statt den Vorgang zu schließen.
- Der Selbsttest prüft beide Wege: `completion-constraint` weist den Abschluss ohne
  Notiz ab (Fehlercode `23514`) und schließt danach mit dem Fristenlisten-Patch.

## Löschen

Löschen ist Hartlöschung und nur der Person erlaubt, die den Vorgang angelegt hat
(RLS-Policy `Users can delete own case items`). Die Oberfläche prüft dieselbe Regel
vorher über `canDeleteCaseItem` in `src/features/cases/items/deletion.ts` und verweist
auf „Archivieren“. Schlägt das Löschen trotzdem fehl (RLS, Netzwerk), setzt der
Workspace die Liste auf den vorherigen Stand zurück und meldet keinen Erfolg.

Für abgeschlossene Fälle ist **Archivieren** der vorgesehene Weg: Es bleiben Verlauf,
Interaktionen und Beteiligte erhalten, während die Hartlöschung sie per
`ON DELETE CASCADE` mitnimmt.

## Benachrichtigungen bei Erwähnungen in Interaktionen

Erwähnte Personen (`data-lexical-mention-user-id` im HTML von `details`) werden vom
Trigger `trg_case_interaction_mention_notification` auf `case_item_interactions`
benachrichtigt. Der Client verschickt dafür keine eigene Meldung mehr: die
6-Argument-Fassung von `create_notification` löst den Mandanten über den
Hauptmandanten der Person auf und trifft bei mehreren Mitgliedschaften den falschen
Arbeitsbereich.

- Der Mandant kommt aus der Interaktion bzw. – falls leer – aus Vorgang oder
  Fallakte; Empfänger müssen aktive Mitglieder dieses Büros sein.
- Die erzeugende Person erhält keine Meldung über die eigene Erwähnung. Beim
  Bearbeiten von `details` werden nur neu hinzugekommene Erwähnungen gemeldet.
- Typ `case_interaction_mention` („In Vorgang erwähnt“) wird in bestehenden Büros
  nachgezogen und für neue Büros am Tenant-Trigger angelegt.
- Der Deep Link öffnet den Vorgang (`/mywork?tab=cases&caseItemId=…`), ohne Vorgang
  die Fallakte (`/casefiles?caseFileId=…`).
- `case_interaction_mention_selftest(p_tenant)` prüft die Zustellung mit einer echten
  Interaktion und rollt sie anschließend zurück.

## Verlauf: eine Quelle, append-only

Der Verlauf eines Vorgangs lebt in `case_item_timeline`. Jede Zeile trägt
`case_item_id`, `tenant_id`, `event_type`, `title`, `description`, `metadata` und
`created_by`; `metadata` hält Zeitpunkt, Statuswert, Interaktionstyp, zuständige
Person und Dokumente des Ereignisses.

- Clients schreiben nur noch `INSERT` (RLS: Zugriff auf den Vorgang und
  `created_by = auth.uid()`). `UPDATE` und `DELETE` sind für `authenticated`
  entzogen; zusätzlich weist der Trigger `case_item_timeline_append_only`
  Änderungen ab. Korrekturen erscheinen als neuer Eintrag.
- Der JSON-Verlauf in `case_items.intake_payload.timeline_events` ist ein
  **Anzeige-Cache**. Der Trigger `mirror_case_item_timeline_event` spiegelt jede
  neue Zeile dorthin, damit die bestehende Anzeige unverändert bleibt; auch
  Eskalationsereignisse des Hintergrundjobs werden so sichtbar (als `system`).
- Der Trigger `guard_case_item_timeline_cache` schützt den Cache: Fehlt der
  Schlüssel in einem Update, wird der alte Stand übernommen; ein abweichender
  Stand wird abgewiesen. Ältere Clients, die den unveränderten Array
  mitsenden, funktionieren weiter, können Geschichte aber nicht mehr überschreiben.
- „Schritt erledigt“, „Wer ist am Zug?“-Wechsel, Interaktionen und
  Entscheidungsereignisse schreiben eine Zeile und aktualisieren den lokalen
  Zustand aus der zurückgegebenen Zeile.
- Löschen ist allein dem DSGVO-Pfad vorbehalten:
  `purge_case_item_timeline(uuid[])` (nur `service_role`, gesetzt über
  `app.case_timeline_purge`) leert Tabelle und Cache gemeinsam. Die Hartlöschung
  eines Vorgangs räumt den Verlauf über `ON DELETE CASCADE` mit ab.
- Der Selbsttest `timeline-append-only` prüft, dass Ändern und Löschen mit
  `42501` scheitern und der neue Eintrag im Anzeige-Cache erscheint.

## Vertraulichkeit und Schreibrechte

`case_items.confidentiality_level` steuert jetzt den Zugriff, nicht nur die
Anzeige. Die Regeln liegen in SQL-Helfern und werden von der Oberfläche gespiegelt:

| Stufe | Lesen | Schreiben |
| --- | --- | --- |
| `public`, `internal`, leer | wie bisher: Ersteller, zuständige Person, Büroleitung, Teilnehmende, Fallaktenzugriff, `visible_to_all` | Ersteller, zuständige Person, Büroleitung, Teilnehmende mit `owner`/`editor` |
| `restricted` | zusätzlich nur Teilnehmende mit `owner`/`editor` (unabhängig von `visible_to_all`) | wie oben |
| `strictly_confidential` | nur Ersteller, zuständige Person, Büroleitung | wie oben |

- `user_can_access_case_item` setzt diese Stufen durch; `user_can_edit_case_item`
  entscheidet über `UPDATE` auf `case_items` (Policy „Users can update case items
  they may edit“).
- `can_manage_case_item_visibility` und der Trigger `guard_case_item_visibility`
  erlauben das Ändern von `visible_to_all` und `confidentiality_level` nur
  Ersteller, zuständiger Person und Büroleitung. Die Oberfläche prüft dieselbe
  Regel über `canManageCaseItemVisibility` und blendet den Kontextmenü-Eintrag
  „Öffentlich machen“ für fremde Vorgänge aus.
- `case_item_access_selftest(p_tenant)` prüft die Regeln mit einer echten zweiten
  Person im Büro und rollt die Testdaten zurück. Bevorzugt wird eine Person ohne
  Büroleitung; ist die zweite Person Abgeordneter oder Büroleitung, erwartet der
  Test die Rechte dieser Rolle (strenge Stufe sichtbar, Sichtbarkeit änderbar).
  Für die strenge Stufe gilt: ohne Bürorolle unsichtbar. `restricted` ist für
  Teilnehmende mit `viewer` unsichtbar und nicht schreibbar, mit `editor`
  sichtbar und schreibbar. Gibt es keine zweite aktive Person, meldet der Schritt
  „skipped“ statt eines falschen Erfolgs.
