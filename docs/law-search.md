# Normensuche, Vorschläge, Synonyme und Suchhistorie

Die Suchzeile im Reiter „Gesetze“ (`/wissen?ansicht=gesetze`) ist mehr als
eine Wortlautsuche. Sie erkennt ausdrückliche Normangaben, schlägt Gesetze,
Normen und juristische Begriffe vor und merkt sich die persönlichen Anfragen.
Die bestandsweite Wortlautsuche selbst bleibt in
[`docs/law-fulltext-search.md`](./law-fulltext-search.md) beschrieben.

## Normensuche

Die Eingabe wird zuerst lokal zerlegt (`src/features/knowledge/laws/search.ts`,
`parseLegalNormQuery`) – mit denselben Mustern wie
`public.legal_search_parse_norm`:

| Eingabe | Art | Nummer | Absatz | Gesetz |
| --- | --- | --- | --- | --- |
| `§ 90 SchG` | Paragraph | 90 | – | SchG |
| `Art. 12 GG` | Artikel | 12 | – | GG |
| `§ 7 Abs. 2` | Paragraph | 7 | 2 | – |
| `Artikel 12a Absatz 3 GG` | Artikel | 12a | 3 | GG |

`legal_norm_lookup(p_query, p_limit)` löst die Angabe gegen genau die Fassung
auf, die auch der Reader als Standard wählt: die heute geltende, sonst die
jüngste verfügbare Fassung je Rechtsakt (Status `in_force`, `repealed` oder
`unknown`, bereits begonnen, nicht Entwurf oder zukünftige Fassung). Geltend ist
nur `in_force` mit heutigem Gültigkeitsintervall; Status und Intervall stehen
in jedem Treffer. Die Gesetzesangabe wird über
amtliche Abkürzung, Kurzbezeichnung und Titel erkannt – exakt vor Präfix vor
Tippfehler-Ähnlichkeit (`similarity`, Schwelle 0,45). Ohne Gesetzesangabe
liefert die RPC Normen aller Rechtsakte, sortiert nach Übereinstimmung.

Jeder Treffer enthält Gesetz, Fassung, `provision_id`, `canonical_key`,
Bezeichnung, Überschrift, `absatz`, `absatz_available`, `version_status`,
`valid_from` und `valid_to`. Der Absatz wird nur
als vorhanden gemeldet, wenn er in den strukturierten Absätzen der Norm
vorkommt; der Sprung geht immer auf die Norm, nicht auf eine Absatzzeile.

Ist die Angabe eindeutig, öffnet die Eingabetaste direkt den Reader
(`/wissen/gesetze/<actId>?reiter=gesetzestext&fassung=…&norm=…`). Bei mehreren
Treffern bleibt die Liste sichtbar und die Auswahl erfolgt per Klick oder
Pfeiltasten.

## Tippfehler und Rechtschreibvarianten

`public.legal_search_fold` vereinheitlicht Groß-/Kleinschreibung, Umlaute
(ä → ae, ö → oe, ü → ue), ß → ss und Satzzeichen. Dieselbe Faltung nutzen

- die Katalogsuche (`law_catalog_list`) für Titel, Kurzbezeichnung und
  Abkürzung, ergänzt um `similarity`-Schwellen,
- die fehlertolerante Wortsuche über die generierte Spalte
  `legal_provision_versions.search_text` mit GIN-Trigramm-Index.

`legal_fulltext_search` sucht zuerst exakt (tsvector, Prefix, Cursor wie
bisher). Liefert die exakte Suche **keinen** Treffer, prüft derselbe Aufruf
Suchwörter ab vier Zeichen über `word_similarity` (`<%`) auf dem gefalteten
Klartext; ein kurzer Tsvector-Präfix (drei Zeichen) nutzt dabei den
GIN-Suchvektor als Vorauswahl. Der Rückfall meldet sich im Feld `fuzzy`, und
die Oberfläche zeigt „Keine exakten Treffer. Es werden ähnliche Schreibweisen
angezeigt.“ Der Cursor merkt sich den Modus; eine Folgeseite aus dem anderen
Modus wird mit `22023` abgewiesen, statt Ranks zu vermischen.

## Synonyme und Abkürzungen

`public.legal_search_synonyms` ist eine kleine, redaktionell gepflegte Liste
(`term`, `canonical`, `kind`, `note`). Sie enthält juristische Synonyme
(„Kita“ → „Kindertageseinrichtung“, „Schulbesuchspflicht“ → „Schulpflicht“)
und gebräuchliche alternative Abkürzungen („BauO“/„LBO“ →
„Landesbauordnung“). Die Tabelle ist für Clients nur lesbar; gepflegt wird sie
per Migration. Die Einträge

- erweitern die Wortlautsuche um den kanonischen Begriff,
- erscheinen als Begriffs-Vorschläge in der Autovervollständigung.

## Suchvorschläge

`legal_search_suggest(p_query, p_limit)` liefert eine nach Übereinstimmung
sortierte Liste aus

- `norm` – aufgelöste Normangaben inklusive Direktsprungdaten,
- `act` – Gesetze mit Titel, Kurzbezeichnung und Abkürzung,
- `term` – redaktionelle Begriffe.

Die Oberfläche (`LawSearchBar`) entprellt die Eingabe um 200 ms, zeigt die
Liste als `listbox` mit `option`-Einträgen und bedient sie mit ↑/↓ (Umlauf),
Enter und Escape. Unvollständige Einträge werden beim Lesen verworfen, statt
als scheinbare Treffer zu erscheinen.

## Persönliche Suchhistorie

`public.legal_search_history` speichert je Konto und Büro die zuletzt
ausgeführten Anfragen. Eindeutig ist `(tenant_id, user_id, query_key)`, wobei
`query_key` die gefaltete Anfrage ist – „Schüler“ und „Schueler“ ergeben damit
einen Eintrag. Die Historie ist auf 20 Anfragen begrenzt.

| RPC | Zweck |
| --- | --- |
| `legal_search_history_record(p_tenant, p_query, p_kind, p_result_count)` | merkt die Anfrage, erhöht `use_count`, begrenzt auf 20 |
| `legal_search_history_list(p_tenant, p_limit)` | liefert die eigenen Einträge, neueste zuerst |
| `legal_search_history_delete(p_tenant, p_history)` | entfernt genau einen eigenen Eintrag |
| `legal_search_history_clear(p_tenant)` | leert den eigenen Verlauf |

Alle vier prüfen `knowledge_qa_can_access(p_tenant)`; Schreibzugriffe laufen
ausschließlich über die RPCs, direkte Inserts sind gesperrt. RLS beschränkt
Lesen und Löschen zusätzlich auf `user_id = auth.uid()` und eine aktive
Mitgliedschaft im Büro.

Die Suchzeile zeigt den Verlauf bei leerer Eingabe („Zuletzt gesucht“), führt
einen Eintrag per Klick erneut aus, entfernt einzelne Einträge über das X und
bietet „Verlauf löschen“ für den gesamten eigenen Verlauf. Jede ausdrücklich
abgeschickte Anfrage – Enter, Vorschlag oder Verlaufseintrag – wird
gespeichert; reines Tippen erzeugt keine Einträge.

## Prüfungen

- `src/features/knowledge/laws/search.test.ts` prüft Zerlegung, Anzeige,
  Vorschlags- und Verlaufsvertrag, Sprungpfade und Tastaturnavigation.
- `src/features/knowledge/laws/components/LawSearchBar.test.tsx` prüft
  Direktsprung, Verlauf und Gesetzesvorschlag als Komponentenverhalten.
- Der Selbsttest `law-text-reader` enthält die Schritte
  `search-assist-rules` (reine Regeln) und `search-assist-db` (Vorschläge,
  Normtreffer und eine eigene Verlaufszeile, die wieder entfernt wird).
- `npm run test:legal-search-assist:db` spielt beide Migrationen in PGlite ein
  und prüft Faltung, Normsuche, Vorschläge, Synonyme, den Fuzzy-Rückfall, die
  typotolerante Katalogsuche sowie die Verlaufs-RPCs samt Bürotrennung.

## Grenzen

- Nur die heute geltende, sonst die jüngste veröffentlichte Fassung ist Teil
  der Normtreffer und der Wortsuche.
- Der Absatz wird ausgewiesen, aber nicht als eigene Reader-Position
  angesprungen.
- Synonyme sind eine redaktionelle Auswahl, keine juristische Vollständigkeit.
- Tippfehler-Toleranz greift nur bei null exakten Treffern.
- Die Historie ist persönlich, bürogebunden und auf 20 Anfragen begrenzt.
