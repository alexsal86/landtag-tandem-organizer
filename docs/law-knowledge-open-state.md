# Unbeantwortete Wissensfragen: eine Regel für Chronik, Filter und Kennzahlen

## Ausgangslage

Interne Wissenseinträge entstehen über `knowledge_law_links` aus Fragen in
`knowledge_questions`. Eine Frage kann beantwortet sein (`answered_at` gesetzt)
oder noch offen (`answered_at IS NULL`).

Vor dieser Regel behandelten die drei Sichten dieselbe offene Frage
unterschiedlich:

- **Kennzahlen** (`law_catalog_list`, `law_knowledge_list`,
  `law_provision_knowledge_counts`) zählten sie als `open_count` bzw. Status
  `open`, weil dort `answered_at IS NULL` geprüft wird.
- **Wissensliste zum Gesetz** zeigte die offene Frage und sortierte sie nach
  ihrer Erstellung bzw. Aktualisierung.
- **Chronik** (`law_chronology`) datierte interne Wissenseinträge
  ausschließlich auf `answered_at`. Eine offene Frage hatte damit kein
  Ereignisdatum: Sie erschien in der Liste „Ohne Datum“ am Ende und fiel aus
  jedem Zeitraumfilter heraus, obwohl ihre Frage innerhalb des Zeitraums lag.
  Zusätzlich zeigte die Chronik archivierte Fragen, die Kennzahlen und Listen
  ausblenden.

## Regel

1. **Offen heißt: keine Antwort.** `open` ist genau dann wahr, wenn
   `knowledge_questions.answered_at IS NULL`. Dieses Feld liefert die Chronik je
   Eintrag; Kennzahlen und Listen verwenden dieselbe Bedingung.
2. **Das Chronikdatum einer offenen Frage ist der Tag der Frage**, berechnet aus
   `knowledge_questions.created_at` in `Europe/Berlin` — kein Metadaten- oder
   Erfassungsdatum. Erst mit einer Antwort zählt der Antworttag
   (`answered_at`).
3. **Zeitraumfilter gelten für dieses Datum.** Eine offene Frage im gewählten
   Zeitraum erscheint, statt stillschweigend zu fehlen; `total_count` bleibt
   damit unabhängig davon, ob ein Zeitraum gesetzt ist.
4. **Der Wissensstand wird nicht erfunden.** `knowledge_as_of` bleibt leer,
   solange keine Antwort existiert. Die Oberfläche kennzeichnet die Zeile als
   „Offene Wissensfrage – noch keine Antwort“ und beschriftet das Datum als
   „Frage gestellt am“.
5. **Archivierte Fragen sind kein offenes Wissen.** Die Chronik filtert
   `q.archived_at IS NULL` wie Listen und Kennzahlen; eine archivierte Frage
   verschwindet damit aus der Chronik, statt als offener Eintrag zu bleiben.
6. **Unverändert bleiben** Signatur, Sortierung und Keyset-Cursor der Chronik
   sowie die Kennzahlen-Semantik von „offen“ in Katalog, Wissen zum Gesetz und
   Normzählern. Die Offset-Kompatibilitätsshims der Listen sind davon nicht
   betroffen.

## Umsetzung

- Migration `supabase/migrations/20261205000300_law_open_knowledge_consistency.sql`
  ersetzt `law_chronology`: `event_at`/`event_date` nutzen
  `coalesce(answered_at, created_at)`, `open` wird je Eintrag geliefert,
  archivierte Fragen werden ausgefiltert.
- `src/features/knowledge/laws/chronology.ts` typisiert `open` und liefert
  `lawChronologyKnowledgeStateLabel` für die Anzeige.
- `LawChronologyPanel` zeigt den Offen-Hinweis und beschriftet das Datum offener
  Fragen als „Frage gestellt am“.
- Selbsttest `law-proceedings` und der PGlite-Datenbanktest
  `test:law-proceedings:db` prüfen Datum, Zeitraumfilter, Kennzahlen und das
  Ausblenden archivierter Fragen.

## Grenzen

- Eine Antwort, die erst später nachgetragen wird, verschiebt den
  Chronikeintrag bewusst auf den Antworttag; das Fragedatum bleibt nur in der
  Wissensliste sichtbar.
- Die Regel betrifft nur die Chronik; die Sortierung der Wissensliste und die
  Zähler der Normansicht bleiben unverändert.
- Ein Browser-Klicktest wurde nicht ausgeführt; abgesichert sind Migration,
  PGlite-Datenbanktest, Vitest-Regeln und der Server-Selbsttest.
