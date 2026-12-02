# Entscheidungen: serverseitige Suche und Cursor-Pagination

Die Übersicht `/decisions` lädt offene und archivierte Entscheidungen getrennt über
`public.get_decision_page`. Suche, Sichtbarkeit, Mandantenprüfung und Seitengrenzen
liegen vollständig in der Datenbank; der Browser hält nur den nächsten Cursor.

## Volltextsuche

`task_decisions.search_vector` ist eine generierte `tsvector`-Spalte:

- Titel mit Gewicht `A`
- Beschreibung mit Gewicht `B`
- deutsche Konfiguration `german`
- GIN-Index `idx_task_decisions_search_vector`

Die RPC kombiniert `websearch_to_tsquery('german', …)` mit einem sicheren
Teilstring-Fallback auf Titel, Beschreibung und den Titel einer verknüpften
Aufgabe. Dadurch finden sowohl vollständige Wörter als auch Wortteile ihre
Entscheidung. Ein leerer Suchbegriff hebt den Filter auf.

## Cursor statt LIMIT

`get_decision_page(p_tenant_id, p_bucket, p_search, p_cursor, p_limit)` liefert:

```json
{
  "items": [],
  "has_more": false,
  "next_cursor": null
}
```

- `p_bucket` ist `open` (Status `open`/`active`, nicht archiviert) oder
  `archived`.
- Offene Seiten sortieren stabil nach `coalesce(priority, 0) DESC`, dann
  ausstehende eigene Antwort, dann offene Rückfragen (Wurzelantwort vom Typ
  `question`), dann `created_at DESC`, `id DESC`.
- Archivseiten sortieren nach `created_at DESC`, `id DESC`.
- Es werden `p_limit + 1` Zeilen gelesen; die zusätzliche Zeile setzt nur
  `has_more` und wird nicht ausgeliefert.
- `next_cursor` wird aus der letzten ausgelieferten Zeile gebildet (nicht aus
  der ersten), damit eine Folgeseite bei Seitengrößen über 1 ohne
  Überschneidung weiterläuft. Er ist ein opaker Base64-Cursor mit Mandant,
  Bucket, Suchbegriff und den letzten Sortierwerten einschließlich der beiden
  nutzerbezogenen Flags. Ein
  Cursor aus einer anderen Suche, einem anderen Bucket oder einem anderen
  Mandanten wird mit `22023` abgewiesen. Cursor ohne die Flags (aus der Zeit vor
  ihrer Einführung) gelten als 0, damit ein offener Tab nach dem Deploy ohne
  Fehler weiterlädt.
- `p_limit` ist auf 1–100 begrenzt.

Die Indizes `idx_task_decisions_open_cursor` und
`idx_task_decisions_archived_cursor` decken die jeweilige Keyset-Reihenfolge ab.

## Sichtbarkeit

Eine Zeile erscheint nur, wenn

- der aktive Mandant dem übergebenen Mandanten entspricht und das Konto dort
  Mitglied ist, und
- `can_access_decision` die Entscheidung für das Konto freigibt (Ersteller,
  Teilnahme oder `visible_to_all`).

Damit nutzt die Liste denselben zentralen Zugriffshelfer wie Antworten,
Kommentare und Anhänge, ohne dass der Browser eine ungefilterte
Entscheidungsliste laden muss.

## Sortierung offener Entscheidungen

Die Übersicht sortierte früher im Browser (`sortDecisions`): Priorität, dann
eigene noch unbeantwortete Teilnahmen, dann Entscheidungen mit offenen
Rückfragen, dann Erstellungsdatum. Diese Reihenfolge gilt wieder, jetzt im
Server-RPC und damit cursorfähig: Beide Flags (`sort_unanswered`,
`sort_questions`) stehen im Cursor, sodass eine Folgeseite weder Zeilen
überspringt noch doppelt liefert, wenn die Sortierung mehrere gleiche
Prioritäten und Zeitstempel enthält.

Die beiden Flags hängen von der anmeldenden Person ab und sind deshalb nicht
Teil von `idx_task_decisions_open_cursor`. Der Index deckt weiterhin Mandant und
Priorität ab; sortiert wird auf der bereits nach Mandant, Zugriff und
Suchbegriff eingegrenzten Ergebnismenge.

## Oberfläche

`useDecisionOverviewData` hält getrennte Zustände für:

- offene Entscheidungen und deren Cursor,
- archivierte Entscheidungen und deren Cursor,
- den eingegebenen und den nach 300 ms verwendeten Suchbegriff.

„Weitere offene Entscheidungen laden“ und „Weitere archivierte Entscheidungen
laden“ senden ausschließlich den jeweiligen Cursor und hängen die neue Seite an.
Doppelte IDs werden abgefangen. Eine neue Suche setzt beide Cursor zurück.
Ein laufendes Nachladen wird in beiden Buckets in jedem Fall wieder freigegeben:
Startet währenddessen ein Realtime-Refresh oder eine neue Suche, wird die
veraltete Seite verworfen, der Ladezustand aber zurückgesetzt.

## Selbsttest

`npm run test:decision-page-order` prüft die Reihenfolge und das Keyset-Verhalten
in einer isolierten PGlite-Instanz mit minimalem Schema: Priorität, ausstehende
eigene Antwort, Rückfrage, Datum, dazu Seiten ohne Lücken und Wiederholungen
sowie das unveränderte, datumsbasierte Archiv. Der Test ersetzt keinen Lauf
gegen die echte Datenbank.

Der Szenarioschritt `search-cursor` in `decision-lifecycle` legt zwei passende
Entscheidungen an und prüft:

1. Die Volltextsuche findet beide.
2. Zwei Seiten mit `p_limit = 1` enthalten zusammen beide IDs ohne Überschneidung.
3. Die zweite Seite meldet keinen weiteren Cursor.
4. Nach dem Archivieren erscheint die Entscheidung nur im Archiv-Bucket.
5. `decision_search_cursor_selftest` weist unbekannte Buckets, ungültige Cursor
   und fremde Mandanten ab.

## Grenzen

- Migration und RPC wurden in dieser Umgebung nicht gegen eine echte
  Supabase-/PostgreSQL-Instanz angewendet.
- Die Tab-Zähler zeigen die geladenen Seiten. Für Kategorien jenseits der ersten
  offenen Seite können sie vor dem Nachladen unvollständig sein.
