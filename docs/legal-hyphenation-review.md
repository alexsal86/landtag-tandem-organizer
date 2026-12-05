# Worttrennung im Rechtsbestand

Stand: 5. Dezember 2026

Dieses Dokument beschreibt die Worttrennung beim Import von Gesetzesfassungen,
die Kennzeichnung unklarer Fälle, die Erkennung bereits fehlerhaft importierter
Fassungen und die kontrollierte Korrektur ohne Verlust der Normbezüge.

## 1. Entscheidung an Grenzen

`src/features/knowledge/legal-import/adapters/structure/hyphenation.ts` ist die
eine Regel für PDF-Layout und Wortlaut. `joinContinuation` in
`structure/normalize.ts` und der PDF-Adapter nutzen sie gemeinsam, damit nicht
zwei Regeln den Wortlaut wieder kleben, den das Layout gerade bewahrt hat.

| Situation | Ergebnis | Kennzeichnung |
| --- | --- | --- |
| kein Zeilenend-Bindestrich | Leerzeichen, wenn der Satz klein weiterläuft | — |
| Bindestrich + kleines Wort („Verfassungsän-“ + „derung“) | ohne Leerzeichen zusammengeführt | — |
| Bindestrich vor großem Wort („Baden-“ + „Württemberg“) | Bindestrich bleibt, kein Leerzeichen | Prüfhinweis (Großschreibung könnte ein Fehler sein) |
| kurzes Präfix („E-“ + „Mail“, „U-“ + „Bahn“) | Bindestrich bleibt | Prüfhinweis (echter Bindestrich oder Trennung) |
| belegtes Präfix („Anti-“ + „diskriminierung“) | Bindestrich bleibt | Prüfhinweis |
| Bindestrich an Spalten-, Seiten- oder Absatzgrenze ohne Fortsetzung | bleibt stehen, keine Zusammenführung | Prüfhinweis |
| offener Bindestrich am Normende | bleibt stehen | Prüfhinweis |

Die Kennzeichnung läuft über die vorhandenen `ImportHint`s des Importers:
`hyphenation_ambiguous_join` (PDF-Fortsetzung), `hyphenation_boundary_hyphen`
(Grenze) und `hyphenation_review_required` (Wortlaut nach der Normalisierung).
Alle tragen `requiresConfirmation: true`, damit die Übernahme eine bewusste
fachliche Entscheidung verlangt. Spalten werden weiterhin nicht verbunden; die
Meldung `pdf_columns_detected` bleibt bestehen.

## 2. Bereits importierte Fassungen erkennen

`legal_corpus_hyphenation_scan(p_limit, p_include_unpublished, p_reason,
p_cursor)` durchsucht den gespeicherten Bestand und liefert ausschließlich eine
Prüfliste. Geblättert wird über den zurückgegebenen Cursor, nicht über einen
Offset; `limit_cap` nennt die harte Seitengrenze von 200. Erkannt werden vier
Fälle:

| Prüffall | Bedeutung | Beispiel |
| --- | --- | --- |
| `hyphenation_space` | Bindestrich durch ein Leerzeichen getrennt | „Baden- Württemberg“ |
| `hyphenation_missing` | echter Bindestrich fehlt zwischen klein und groß | „BadenWürttemberg“ |
| `hyphenation_split_word` | Wort vor einem typischen Wortende getrennt | „Verfassungsän derung“ |
| `hyphenation_dangling` | Normtext endet mit offenem Bindestrich | „… auf der nächs-“ |

Jeder Treffer nennt Akte, Fassung, Veröffentlichungsstatus, Normschlüssel,
Label, Prüffallart, Fundstelle und einen Textausschnitt. Eine Fassung mit mehreren
Artefakten erscheint je Prüffallart einmal. Der Scan ändert nichts.
Die Suche ist eine Heuristik ohne Wörterbuch und ohne amtliche Prüfung; ein
leeres Ergebnis ist kein Beweis für einen fehlerfreien Bestand.

## 3. Kontrollierte Korrektur

`legal_corpus_hyphenation_correct(p_provision_version, p_revision, p_text,
p_reason)` berichtigt den Wortlaut genau einer Normfassung:

- **Unveröffentlichte Fassung:** Der Wortlaut wird in place geändert; Label,
  Überschrift, `provision_id`, `canonical_key`, Fassungsbezug und alle
  Verknüpfungen bleiben unverändert. Die Prüfung wird zurückgesetzt
  (`verification_status = unverified`), die Revision steigt.
- **Veröffentlichte Fassung:** Der Wortlaut bleibt unverändert. Über
  `legal_corpus_admin_correction_create` entsteht eine neue, unveröffentlichte
  Korrekturfassung mit derselben Normidentität; dort wird der berichtigte
  Wortlaut eingetragen. Die Fassung muss erneut geprüft und veröffentlicht
  werden.
- **Wiederholung:** Ein identischer Wortlaut schreibt nichts
  (`applied: false, unchanged: true`).
- **Revisionsschutz:** Eine veraltete Revision wird mit `PT409` abgewiesen.
- **Sperrreihenfolge:** Fassung, dann Normfassung — wie in
  `legal_corpus_admin_version_edit`.

Jede Korrektur verlangt eine Begründung (3–1000 Zeichen) und schreibt eine
Zeile in das append-only-Protokoll `legal_hyphenation_reports` mit alten und
neuen Prüfsummen, Person und optionaler Korrekturfassung.
`legal_corpus_hyphenation_provision` liefert den vollständigen Wortlaut für die
Korrekturmaske; `legal_corpus_hyphenation_history(p_limit, p_cursor)` liest den
Verlauf über einen Keyset-Cursor (`created_at`, ID) und meldet ebenfalls
`limit_cap = 200`.

## 4. Oberfläche und Berechtigungen

Der Reiter **Worttrennung** in `LegalCorpusAdmin` (`HyphenationTab`) bietet
Prüffallart-Filter, Einbeziehung unveröffentlichter Fassungen, Suche,
Cursor-Navigation mit sichtbarer Seitengrenze, Korrektur-Dialog mit vollständigem
Wortlaut und Begründung sowie den Verlauf. Nach einer Korrektur veröffentlichter
Fassungen öffnet „Korrekturfassung öffnen“ die neue Fassung in der Aktenansicht.
Der Selbsttest prüft die `limit_cap`-Werte und die Ablehnung typfremder Cursor,
ohne Daten zu ändern.

Alle vier RPCs prüfen `legal_corpus_can_write()` serverseitig und antworten
regulären Nutzern mit `42501`; `PUBLIC` und `anon` haben kein `EXECUTE`. Das
Protokoll hat keine Tabellenrechte für Clients und keine RLS-Policy, ist also
nur über die RPCs lesbar.

## 5. Selbsttest und Tests

- `legal_corpus_hyphenation_selftest()` prüft die Cursor-Verträge von Suche
  und Verlauf: `limit_cap = 200`, Array-Rückgabe und die Ablehnung typfremder
  Cursor mit `22023`. Der Selbsttest ändert keine Daten. Fehlt der Superadmin,
  wird der Lauf als nicht ausgeführt (`skipped`) gemeldet, nie als bestanden.
- `scripts/test-legal-hyphenation.mjs` prüft zusätzlich Scan, Filter,
  Ausschluss unveröffentlichter Fassungen, Korrektur in place, Identitäts- und
  Fassungserhalt, idempotente Wiederholung, Korrekturfassung einer
  veröffentlichten Fassung und beide Protokollzeilen.
- Szenario `legal-corpus`, Schritt `hyphenation-selftest` (kind `db`, kritisch).
- `src/features/knowledge/legal-import/adapters/__tests__/hyphenation.test.ts`
  (Entscheidung, Prüfscan, Hinweise, PDF-Grenzen).

Ausgeführt am 5. Dezember 2026:

- `npx vitest run src/features/knowledge/legal-admin src/features/knowledge/legal-import` –
  13 Dateien bestanden (darunter `hyphenation.test.ts`),
- `npm run typecheck:knowledge`, `npm run lint:knowledge` – bestanden,
- `npx tsc -p tsconfig.app.json --noEmit` – bestanden,
- `npm run check:feature-catalog`, `npm run audit:feature-catalog`,
  `npm run test:feature-catalog` – bestanden,
- `npm run update:feature-catalog`, `npm run check:diagram-drift`,
  `npm run update:selftest-coverage`, `npm run check:selftest-coverage` – bestanden,
- `node scripts/check-migration-history.mjs` – 175 Migrationen geprüft, bestanden,
- `npm run test:legal-hyphenation:db` – PGlite gegen die neuen Migrationen:
  Scan aller vier Prüffälle samt Filter und Ausschluss unveröffentlichter
  Fassungen, Korrektur in place mit Normidentität, idempotente Wiederholung,
  Korrekturfassung einer veröffentlichten Fassung, beide Protokollzeilen,
  `42501` für reguläre Nutzer und der zurückgerollte Selbsttest – bestanden.
  Der gemeinsame PGlite-Harness führt dafür zusätzlich
  `20261202910000_legal_editing.sql` und die beiden neuen Migrationen aus.
- `npm run test:legal-corpus:db`, `test:legal-fulltext:db`, `test:legal-purge:db`,
  `test:legal-base:migration:db`, `test:legal-universal-import:db`,
  `test:legal-quality:db`, `test:legal-watchlist:db`,
  `test:legal-search-assist:db` – bestanden.

Nicht bestanden bzw. nicht ausgeführt:

- `npm run test:legal-security:db` scheitert bereits ohne diese Änderung am
  unveränderten Harness (Definer-Liste gibt eine Entwurfsbezeichnung preis);
  der Fehler ist auf main vorbestehend und hier nicht behoben.
- Der Selbsttest läuft in der CI-Datenbank; lokal prüft ihn das PGlite-Skript.
- ein PDF-Lauf mit einem echten amtlichen Gesetzblatt,
- ein Browser-Klicktest der Korrekturmaske,
- eine fachliche Bewertung, ob ein Prüffall tatsächlich ein Fehler ist.

## 6. Grenzen

- Die Erkennung ist eine Heuristik; Eigennamen, Marken und Abkürzungen können
  Treffer erzeugen. Treffer sind Prüffälle, keine Feststellungen.
- Ein kurzes oder belegtes Präfix wird bewusst nicht automatisch verklebt; das
  kann im Einzelfall eine echte Silbentrennung offen lassen.
- Der Import korrigiert nichts still; ohne Bestätigung der Hinweise bleibt die
  Übernahme gesperrt.
- Eine Korrektur verändert keinen Richtertext, keine Veröffentlichung und keine
  fachliche Prüfung; Prüfung und Veröffentlichung bleiben getrennte Schritte.
- Veröffentlichte Fassungen werden nie still überschrieben.

## 7. Relevante Dateien

- `src/features/knowledge/legal-import/adapters/structure/hyphenation.ts`
- `src/features/knowledge/legal-import/adapters/structure/normalize.ts`
- `src/features/knowledge/legal-import/adapters/formats/pdf.ts`
- `supabase/migrations/20261204009800_legal_hyphenation_review.sql`
- `supabase/migrations/20261204009900_legal_hyphenation_selftest.sql`
- `src/features/knowledge/legal-admin/components/HyphenationTab.tsx`
- `src/features/knowledge/legal-admin/{api,logic,types}.ts`
- `src/features/selftest/scenarios/legal-corpus.ts`
- `scripts/test-legal-hyphenation.mjs`, `scripts/legal-base-db-harness.mjs`
