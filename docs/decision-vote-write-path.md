# Ein Abstimmungsweg für alle Kanäle

Abstimmungen zu Entscheidungen laufen ausschließlich über die serverseitige
Fachlogik in `supabase/migrations/20261202010000_decision_single_vote_write_path.sql`.
Die Kanäle unterscheiden sich nur in der Auflösung der Teilnehmerzeile, nicht in
den Regeln und nicht im Schreibvorgang.

## Aufbau

| Baustein | Aufgabe |
| --- | --- |
| `decision_response_record(decision, participant, response_type, comment, source)` | Einziger Schreibvorgang für Wurzelantworten. Nicht für Clients ausführbar. |
| `respond_to_decision(decision, response_type, comment)` | Weg für angemeldete Personen (Detailansicht, Schnellabstimmung). Löst die Teilnehmerzeile über `auth.uid()` auf. |
| `respond_to_decision_with_token(token, response_type, comment, source)` | Weg für E-Mail-Link und Matrix. Der Token der Teilnehmerzeile ist die Berechtigung; nur `service_role` darf die Funktion aufrufen. |

`decision_response_record` prüft:

- die Entscheidung existiert und hat den Status `active` oder `open`,
- die Teilnehmerzeile gehört zu dieser Entscheidung,
- die handelnde Person ist nicht der Ersteller,
- die Person ist (bei gesetztem Mandanten) noch aktives Büromitglied,
- der Antwortschlüssel ist in `response_options` konfiguriert (bei leerer
  Konfiguration gelten `yes`, `no`, `question`),
- ein Kommentar ist vorhanden, wenn die Option `requires_comment` setzt,
- es gibt genau eine Wurzelantwort je Teilnehmer: eine bestehende Antwort wird
  aktualisiert, nicht dupliziert.

Rückgabe (alle Eintrittspunkte gleich): `ok`, `decision_id`, `participant_id`,
`response_id`, `response_type`, `comment`, `created`, `previous_response_type`,
`source`. Der Token-Weg ergänzt `decision_title` und `participant_name` für die
E-Mail-Seite.

## Kanäle

- **Detailansicht** (`TaskDecisionResponse`), **Schnellabstimmung**
  (`DecisionQuickResponse`), der Abstimmungsdialog der Aufgaben-Stafette
  (`TaskStafetteWorkspace`) und die nachträgliche Begründung in „Meine Arbeit“
  (`MyWorkDecisionCard`) rufen `respond_to_decision` auf; die Oberflächen zeigen
  die Fehlermeldung der Datenbank, statt eigene Prüfungen zu wiederholen.
- **E-Mail-Link**: `process-decision-response` reicht Token, Antworttyp und
  Kommentar an `respond_to_decision_with_token` weiter und gibt
  `{ success: false, error }` zurück, wenn die Datenbank die Antwort ablehnt.
- **Matrix**: `matrix-decision-handler` übersetzt `/decision-yes|no|question` in
  denselben Aufruf. Eine bestehende Antwort wird – wie in der Detailansicht –
  ersetzt; die Bestätigung nennt die vorherige Antwort.

Abschluss-, Kommentar- und Antwortmeldungen entstehen weiterhin ausschließlich
im Trigger `notify_decision_response_events`; die Edge Functions schreiben keine
eigenen Meldungen mehr.

## Antworten und Rückfragen

Auch die Antworten auf Antworten laufen serverseitig; die Oberflächen schreiben
`creator_response` und Thread-Rückfragen nicht mehr direkt:

- `set_decision_creator_response(response, text)` darf nur der Ersteller der
  Entscheidung nutzen. Mandant, Zugriff und nicht-leerer Text werden geprüft.
- `reply_to_decision_response(response, comment)` hängt als Teilnehmerin oder
  Teilnehmer eine Rückfrage an eine Ausgangsantwort. Zeigt die ID auf eine
  eigene Rückfrage, wird deren Kommentar geändert; fremde Rückfragen werden
  abgewiesen.

Beide Auslöser (Verlauf und Meldungen) bleiben unverändert, weil weiterhin in
`task_decision_responses` geschrieben wird. `decision_discussion_write_path_selftest`
prüft im Szenario `decision-lifecycle` (Schritt `discussion-write-path`) die
Ersteller-Antwort, die Fremd-Ablehnung, das Anhängen und Ändern einer Rückfrage
sowie die Ablehnung leerer Antworten.

## Transaktional und idempotent

`decision_response_record` sperrt die Entscheidung (`for update`) und die
Teilnehmerzeile (`for update`). Status und Frist sind damit für die Dauer des
Schreibvorgangs stabil, und Stimmen derselben Person laufen nacheinander. Die
exklusive Sperre ist nötig, weil die Phase- und Ergebnis-Trigger die Entscheidung
in derselben Transaktion aktualisieren; ein Upgrade von `for share` auf
`for update` könnte gegen Bearbeitung, Rücknahme oder Statuswechsel deadlocken
(siehe `docs/decision-lock-ordering.md`). Ein
partieller Unique-Index (`task_decision_responses_one_root_per_participant`)
erlaubt genau eine Wurzelantwort je Entscheidung und Teilnehmerzeile;
Rückfragen bleiben mehrfach möglich. Eine identische Wiederholung (gleicher Typ,
gleicher Kommentar) liefert `changed=false, idempotent=true` zurück, ohne
`updated_at` zu ändern – Trigger für Benachrichtigung, Ergebnis-Meldung,
Aufgaben-Rückgabe und Verlauf bleiben dadurch unberührt. Der Selbsttest
`decision_vote_idempotency_selftest` prüft Wiederholung, Typwechsel,
Kommentaränderung und die Duplikatsperre.

## Laufzeit und Widerruf des Links

Laufzeit, Widerruf, Fehlversuchssperre und die Prüfung der aktuellen
Büromitgliedschaft stehen in [decision-token-security.md](decision-token-security.md).

## E-Mail-Link: nur Vorauswahl

Der Link aus der Einladung enthält weiterhin `?response=yes|no|question`, wählt
auf der Antwortseite aber nur die Option vor (`resolveEmailVoteIntent` in
`src/features/decisions/emailVoteIntent.ts`). Beim Öffnen wird nie abgestimmt:
Gespeichert wird erst über den Knopf "Antwort verbindlich senden".

Gegen automatisierte Link-Scanner greift zusätzlich die Edge Function:
`process-decision-response` beantwortet alles außer `POST` mit `405` und lehnt
Anfragen ohne den Header `x-decision-vote-confirmed: true` mit `400` ab. Den
Header sendet ausschließlich die Bestätigung in der Antwortansicht; ein
vorgeladener Link oder eine Vorschau kann ihn nicht auslösen. Die E-Mail selbst
formuliert die Schaltflächen entsprechend ("Ja auswählen").

## Prüfung

`decision_response_write_path_selftest(p_tenant)` prüft im Selbsttest-Szenario
`decision-lifecycle` (Schritt `single-vote-path`), dass

- der angemeldete Weg und der Token-Weg dieselbe Antwortzeile aktualisieren,
- keine zweite Wurzelantwort entsteht,
- die Quelle (`app`/`email`/`matrix`) zurückgemeldet wird,
- unkonfigurierte Optionen, fehlender Kommentar, der Ersteller und geschlossene
  Entscheidungen abgewiesen werden.

Der Schritt `email-vote-confirmation` prüft als reine Logik, dass der Link nur
vorwählt, nie automatisch absendet und unbekannte Schlüssel ignoriert.
`emailVoteIntent.test.ts` deckt dieselbe Regel als Unit-Test ab.

Nicht ausgeführt: echte Matrix-Zustellung, E-Mail-Versand und Klicks in der
Oberfläche.
