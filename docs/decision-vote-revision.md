# Rücknahme und Änderung von Voten

Geprüft wurden beide Wege – `withdraw_decision_response` (Rücknahme) und die
Stimmänderung über `decision_response_record`/direkte Aktualisierung – samt
allem, was ein Votum auslöst: Aufgaben-Stafette, Brief-Folgen, Terminanlage,
Benachrichtigungen, Verlauf, Phase und Beschluss.

## Befunde vor der Migration

1. **Rücknahme nach dem Beschluss möglich.** `decide_decision` setzt nur
   `decided_at`; `status` bleibt `active`. `withdraw_decision_response` prüfte
   nur den Status und nahm die Stimme auch aus einer verbindlich beschlossenen
   Entscheidung zurück.
2. **Rücknahme nach Fristablauf möglich.** Der Schreibpfad verweigert Voten
   nach `response_deadline`; die Rücknahme kannte die Frist nicht.
3. **Folgeaktionen blieben bestehen, ihr Nachweis verschwand.** Ein Ja kann
   sofort einen Brief freigeben (plus Versandaufgabe) oder eine Terminanfrage in
   einen Termin umwandeln. Die Rücknahme löschte die Antwort; die Zeile in
   `decision_follow_up_effects` hängt per `ON DELETE CASCADE` an der Antwort und
   verschwand mit. Brieffreigabe, Versand-/Überarbeitungsaufgabe und Termin
   blieben stehen – ohne Nachweis, dass sie aus diesem Votum stammen.
4. **Stimmänderung drehte Folgen nicht zurück.** Ja → Nein verbuchte nur einen
   neuen Effekt und einen neuen Verlaufseintrag; eine bereits erfolgte
   Brieffreigabe oder ein angelegter Termin blieb unverändert.
5. **Aufgaben-Stafette** wurde bei der Rücknahme bereits sauber behandelt:
   Steht die Aufgabe noch genau auf dem Votum-Ergebnis, werden Ball,
   Zuständigkeit, nächster Schritt und Frist zurückgesetzt und die
   Votum-Verlaufseinträge entfernt; ist das Büro weitergelaufen, bleibt die
   Aufgabe stehen und erhält einen Vermerk. Ohne Snapshot (Altbestand) wird nur
   vermerkt.

## Grenzen seit `20261202200000_decision_vote_revision_guards.sql`

- **Beschluss**: `decided_at` gesetzt → Rücknahme und Änderung abgewiesen.
- **Frist**: `response_deadline` überschritten → Rücknahme und Änderung
  abgewiesen (dieselbe Grenze wie beim Abstimmen).
- **Folgeaktion**: existiert zu einer eigenen Wurzelantwort ein Eintrag in
  `decision_follow_up_effects`, werden Rücknahme und Änderung abgewiesen. Die
  Meldung verweist auf den Brief- bzw. Terminbereich. Damit kann eine
  Freigabe oder ein Termin nicht durch eine Stimmkorrektur verschwinden.
- **Ohne Folgeaktion** bleibt die Rücknahme möglich; die bestehende
  Stafetten-Logik greift unverändert. Die Phase fällt über den
  Antwort-Trigger auf `voting`/`questions` zurück.

Die Rücknahme läuft weiterhin ausschließlich über den RPC; `DELETE` auf
`task_decision_responses` ist für `authenticated` entzogen. Die bisherige
Implementierung heißt jetzt `withdraw_decision_response_internal` und ist nur
für die Service-Rolle ausführbar.

## Aufgaben-Stafette bei Änderung

Eine Stimmänderung (z. B. Nein → Ja) läuft weiter über den Votum-Trigger: Er
verbucht den neuen Effekt, hängt einen weiteren Timeline-Eintrag an und setzt
Ball und nächsten Schritt erneut auf das Büro. Der ursprüngliche Vorher-Zustand
bleibt im Snapshot erhalten, sodass eine spätere Rücknahme weiterhin auf den
Stand vor dem ersten Votum zurückgeht. Eine bereits ausgelöste Brief- oder
Terminfolge verhindert die Änderung dagegen (siehe oben).

## Was bewusst nicht passiert

- **Keine automatische Rückabwicklung** von Brieffreigabe, Versand-/
  Überarbeitungsaufgabe oder Termin. Diese Objekte können bereits weiterbearbeitet
  worden sein; ein stilles Löschen oder Zurücksetzen wäre riskanter als die
  klare Meldung. Die Korrektur erfolgt im Brief- bzw. Terminbereich.
- **Benachrichtigungen und Verlauf** bleiben als Beleg erhalten. Die Rücknahme
  entfernt die Votum-Einträge aus der Aufgaben-Timeline (wenn zurückgesetzt
  wird), aber keine bereits zugestellten Meldungen.
- **Beschlussergebnis** (`decision_result`) bleibt unverändert; Rücknahme und
  Änderung sind nach dem Beschluss ohnehin gesperrt.

## Selbsttest

`decision_vote_revision_selftest(p_tenant)` prüft:

- Änderung und Rücknahme werden abgewiesen, sobald eine Folgeaktion vermerkt
  ist,
- nach dem Beschluss wird die Rücknahme abgewiesen,
- ohne Folgeaktion und ohne Beschluss gelingt die Rücknahme, die Antwort
  verschwindet und die Phase steht wieder auf `voting`.

Der Test verwendet einen Effekt-Eintrag statt echter Brief-/Terminfolgen und
räumt alles wieder ab.

## Grenzen der Prüfung

- Nicht gegen eine Datenbank ausgeführt (keine Supabase-Instanz); die Migration
  ist statisch geprüft.
- Die Fehlermeldung ist nicht im Browser geprüft; die vorhandene
  Rücknahme-Oberfläche zeigt RPC-Fehler bereits über `notify.actionError`.
- Equal-Outcome-Fälle (z. B. Mehrheitswechsel durch eine andere Stimme) lösen
  keine automatische Neubewertung aus; der Beschluss wird bewusst erst mit
  `decide_decision` gefasst.
