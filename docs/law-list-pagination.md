# Cursor-Pagination und offene Listengrenzen der Gesetzeslisten

Stand: Dezember 2026. Gilt für die veränderlichen Gesetzeslisten im Bereich
„Wissen“. Maßgeblich sind Migration
`supabase/migrations/20261205000100_law_lists_cursor_pagination.sql`,
`src/features/knowledge/laws/limits.ts` und die RPC-Aufrufe in
`src/features/knowledge/laws/`.

## Warum kein Offset mehr

Ein Offset zählt Zeilen ab dem Listenanfang. Ändert sich zwischen zwei Seiten
eine frühere Zeile — ein Gesetz wird angepinnt, ein Wissenseintrag beantwortet,
ein PARLIS-Vorgang importiert, ein Ereignis geschrieben —, verschiebt sich die
nächste Seite um genau diese Änderung. Die Folge sind doppelte oder
übersprungene Einträge. Das ist in veränderlichen Gesetzeslisten der Normalfall,
nicht die Ausnahme.

Die vier Listen blättern deshalb über einen **Keyset-Cursor** auf der
tatsächlichen Sortierung:

| Liste | RPC | Sortierung (Cursor) |
| --- | --- | --- |
| Gesetzeskatalog | `law_catalog_list` | `pinned DESC`, `lower(title)`, `id` |
| Wissen zum Gesetz | `law_knowledge_list` | neuester Frage-/Antwortstand `DESC`, `id` |
| Gesetzeschronik | `law_chronology` | `event_at DESC NULLS LAST`, `kind`, `id` |
| Vorgänge zum Gesetz | `law_proceeding_list` | `datum DESC NULLS LAST`, `legislature DESC`, `vorgangs_id`, `id` |

Der Cursor ist ein undurchsichtiges JSONB-Objekt des Servers. Der Client gibt
ausschließlich den zuletzt erhaltenen `next_cursor` zurück; er baut ihn nie
selbst. Die erste Seite läuft ohne Cursor (`p_cursor` fehlt bzw. ist `NULL`).
`next_cursor` ist genau dann gesetzt, wenn weitere Zeilen folgen.

Eigenschaften:

- **Keine Überschneidung:** Seite 2 über den Cursor enthält keinen Eintrag der
  Seite 1 erneut.
- **Keine Lücke:** Ein Eintrag, der zwischen den Abrufen vor die gelieferte
  Position sortiert wird, erscheint nicht doppelt; ein bereits gelieferter
  Eintrag bleibt geliefert. Ein nach oben sortierter Eintrag erscheint in der
  laufenden Blätterung nicht mehr — er wäre sonst doppelt. Ein neuer Ladevorgang
  beginnt wieder bei der ersten Seite und zeigt ihn.
- **Kein stiller Neustart:** Ein ungültiger, unvollständiger oder
  fremdartiger Cursor wird mit SQLSTATE `22023` abgelehnt, statt still Seite 1
  zu liefern.
- **Stabile Grenze:** `p_limit` wird serverseitig auf 1–50 begrenzt; `p_offset`
  existiert in den fünf Admin-Listen nicht mehr, ihre alten Signaturen wurden
  entfernt. Ausgelieferte Fassungen ohne Cursor erhalten die erste Seite.
  Ein Offset ungleich 0 ist nicht mehr aufrufbar; die Oberfläche hält für
  „Zurück“ die bereits gelieferten Cursor fest.

## Offengelegte Listengrenzen

Jede Liste nennt ihre harte Grenze, statt still abzuschneiden. Die
Seiten-RPCs melden sie als `limit_cap` (50); die Oberfläche zeigt sie über
`LawListLimitHint` an. Alle Grenzen stehen zusätzlich zentral in
`src/features/knowledge/laws/limits.ts` und werden von dort in
`logic.ts`, `proceedings.ts` und `hooks.ts` verwendet.

| Grenze | Wert | Wirkung |
| --- | --- | --- |
| Seitengröße der vier Listen | 50 | `p_limit` der RPCs, gemeldet als `limit_cap` |
| Fassungen je Gesetz im Textleser | 100 | Anzeige „Angezeigte Fassungen je Gesetz: höchstens 100.“ |
| Gesetzesbezüge je Wissenseintrag | 100 | Anzeige im Wissensbezug-Panel |
| Wissenseinträge je Sammelzuordnung | 50 | Dialogmeldung beim Überschreiten |
| Änderungen der Vorgangshistorie | 100 | eine Seite der Historie |
| Vorgänge je Gesetzesbezug-Abfrage | 200 | Blockgrenze der RPC `law_proceeding_targets` |
| Blockgröße der Vorgangsziele | 100 | Aufrufe je Block in `useLawProceedingTargets` |

Die Hinweise sind kein Ersatz für die Serverprüfung: Die RPCs setzen ihre
Grenzen weiterhin selbst durch. Weicht der Server von der dokumentierten Grenze
ab, ersetzt sein `limit_cap` den lokalen Wert in der Anzeige.

## Verhalten der Oberfläche

- „Mehr laden“ lädt ausschließlich die Folgeseite über `next_cursor`; ein
  „Zurück“ gibt es nicht, weil eine bereits gelieferte Seite unverändert bleibt.
- Nach einer Änderung (Anpinnen, Beobachten, Zuordnen, Antwort) invalidieren die
  Schreibpfade die gemeinsame Wurzel über `invalidateKnowledgeRoots`. Die Liste
  beginnt dann bei der ersten Seite; sie blättert nie auf einer veralteten
  Position weiter.
- Die Hinweise stehen in Katalog, aufgeklapptem Gesetzeswissen, Chronik,
  Vorgangsliste und im Textleser bei den Fassungen.

## Prüfungen

- `src/features/knowledge/laws/limits.test.ts`: Grenzen, Hinweise und
  Ersatz durch `limit_cap`.
- `hooks.test.tsx`, `chronologyHooks.test.tsx`, `proceedingsHooks.test.tsx`:
  erster Abruf ohne Cursor, Folgeseite mit dem gelieferten Cursor,
  `pageSizeMax`.
- `src/features/selftest/scenarios/laws-catalog.ts` (Schritt
  `central-catalog-cursor`): Überschneidungsfreiheit, `limit_cap` und
  Ablehnung eines ungültigen Cursors gegen die echte Datenbank.
- `scripts/test-laws-catalog.mjs`, `test-legal-search-assist.mjs`,
  `test-knowledge-law-links.mjs`, `test-law-proceedings.mjs`: Keyset-Stabilität
  in PGlite (neue Zeile vor der gelieferten Position, keine Doppelung oder
  Lücke) sowie `limit_cap` und ungültige Cursor.

## Verbleibende Grenzen

- Die Stabilität gilt für Änderungen, die **vor** die gelieferte Position
  sortieren. Wird eine bereits gelieferte Zeile so geändert, dass sie hinter die
  gelieferte Position sortiert, erscheint sie in der laufenden Blätterung nicht
  erneut; erst ein neuer Ladevorgang zeigt sie an der neuen Position.
- Ein Cursor ist an Sortierung und Filter gebunden. Wird ein Filter geändert,
  beginnt die Abfrage wieder bei der ersten Seite; ein alter Cursor wird nicht
  weiterverwendet.
- Die Grenzen der übrigen, nicht veränderlichen Nachschlagelisten
  (Volltextsuche, Suchvorschläge, Suchhistorie) sind unverändert und nicht
  Gegenstand dieser Umstellung.
- Auch die fünf veränderlichen Verwaltungslisten des Super-Admins
  (`legal-admin`: Rechtsakte, Importe, Konflikte, Silbentrennungssuche und
  -historie) blättern ausschließlich über einen Keyset-Cursor. Rechtsakte
  sortieren nach Titel und ID, Importe nach `created_at` und ID, Konflikte nach
  Status-Rang, `updated_at` und ID, die Trennfehlersuche nach Akte, Fassung,
  Norm, Normfassung und Prüffall, der Korrekturverlauf nach `created_at` und
  ID. Nicht-null-Offsets werden mit `22023` abgelehnt; ein alter Cursor wird
  nicht weiterverwendet. Jede Liste meldet `limit_cap` (50, 50, 100, 200, 200)
  und zeigt diese harte Seitengrenze in der Oberfläche an.
- Die Oberfläche hält die bereits gelieferten Cursor für „Zurück“ fest. Ein
  Cursor ist an Sortierung und Filter gebunden; nach einer Filteränderung
  beginnt die Liste wieder ohne Cursor.
