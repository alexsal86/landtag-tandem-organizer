# Volltextsuche im Gesetzeswortlaut

Die bestandsweite Suche durchsucht den Wortlaut aller veröffentlichten Normen,
die heute gelten. Sie ergänzt die Suche innerhalb einer bereits geöffneten
Fassung im Reader (`docs/law-text-reader.md`) und ist an zwei Stellen
erreichbar:

- in der Wissensansicht unter `/wissen?ansicht=gesetze` als einzige Suchzeile
  über den Reitern; ein separates Titelsuchfeld entfällt, derselbe Begriff
  filtert aber die Katalogliste nach Titel, Kurzbezeichnung und Abkürzung,
- in der globalen Suche über `Strg/Cmd + K` als eigener Bereich
  „Gesetzeswortlaut“.

## Suchraum

Je Rechtsakt wird genau eine Fassung durchsucht:

1. die Fassung mit Status `in_force`, deren Gültigkeitsintervall den heutigen
   Tag enthält,
2. ersatzweise die jüngste veröffentlichte, bereits begonnene Fassung mit Status
   `in_force`, `repealed` oder `unknown`.

Entwürfe und zukünftige Fassungen sind nie durchsuchbar; das entspricht der
Standardauswahl des Readers (`defaultLawTextVersion`). Jeder Treffer trägt
`version_status`, `valid_from` und `valid_to`.
Historische Fassungen und unveröffentlichte Entwürfe sind nicht Teil des
Suchraums; jede Norm erscheint dadurch höchstens einmal. Archivierte
Rechtsakte werden ausgeblendet.

Unveröffentlichte Fassungen sind zusätzlich durch die Lesepolicies
ausgeschlossen (`20261204001600_legal_published_read.sql`): `authenticated`
sieht in `legal_act_versions` nur `is_published = true` und in
`legal_provision_versions` nur Normen einer veröffentlichten Fassung. Die
Read-RPC `legal_act_version_read` bleibt `SECURITY INVOKER` und prüft den
Publish-Status seit `20261204002100_legal_security_hardening.sql` zusätzlich
ausdrücklich (`is_published OR legal_corpus_can_write()`); sie liefert für
einen Entwurf deshalb auch dann `NULL`, wenn sie aus einer
`SECURITY DEFINER`-Funktion ohne Adminrechte aufgerufen wird. Die
administrative Vorschau (`legal_corpus_admin_version`) läuft als
`SECURITY DEFINER` und liest Entwürfe weiterhin; sie ist der einzige
vorgesehene Zugriff auf unveröffentlichte Texte.

## Suche und Ranking

`legal_fulltext_search(p_query, p_limit, p_cursor)` prüft die Eingabe
(hochstens 200 Zeichen, keine Steuerzeichen) und bildet aus den Lexemen der
Anfrage eine Prefix-Abfrage. Dadurch trifft `Schul` auch `Schulgesetz`.
Bleiben nur Stoppwörter übrig, wird `websearch_to_tsquery` verwendet; ein
leeres Ergebnis ist dann korrekt.

Die RPC liefert eine Zeile mit `items`, `total_count` und `next_cursor`.
`total_count` zählt alle Treffer der Suche, nicht nur die aktuelle Seite.
`next_cursor` ist `null` auf der letzten Seite; andernfalls wird er
unverändert an die nächste Anfrage übergeben.

Der Suchvektor ist eine generierte Spalte auf
`legal_provision_versions`:

| Feld | Gewicht |
| --- | --- |
| Bezeichnung (`label`) | A |
| Überschrift (`heading`) | B |
| Wortlaut (`text_content`, Auszeichnung entfernt) | C |
| strukturierte Absätze (`paragraphs`) | D |

Ein GIN-Index beschleunigt die Suche. Das Ranking verwendet `ts_rank_cd` mit
deterministischem Tiebreak: `rank DESC, act_id ASC, sort_order ASC,
provision_id ASC`. Rank allein ist nicht eindeutig; die drei Tie-Breaker machen
die Reihenfolge auch bei gleichem Rank stabil.

## Cursor statt Offset

Die Seite liest `p_limit + 1` Zeilen. Die zusätzliche Zeile wird nicht
ausgeliefert, sondern setzt nur `next_cursor`. Der Cursor wird aus der zuletzt
ausgelieferten Zeile gebildet, nicht aus der ersten, und enthält

- eine Cursor-Version,
- den an die RPC übergebenen, serverseitig nur getrimmten Suchbegriff,
- `rank`, `act_id`, `sort_order` und `provision_id` der letzten Zeile.

Die Folgeseite setzt mit den Werten dieser Zeile fort:
`rank < cursor.rank`, bei Gleichstand `act_id > cursor.act_id`, dann
`sort_order >`, dann `provision_id >`. Dadurch entstehen weder Duplikate noch
Lücken durch einen verschobenen Offset. Ein Cursor aus einer anderen Suche oder
ein beschädigter Cursor wird mit `22023` abgewiesen; ein Cursor mit anderer
Version ebenfalls.

`p_limit` ist serverseitig auf 1–50 begrenzt. Der Katalog verwendet 20 Treffer
pro Seite, die globale Suche 5; beide laden bei Bedarf über denselben Cursor
weiter. Eine neue Suche setzt die Seitenliste zurück, weil Suchbegriff und
Seitengröße Teil des Query-Keys sind.

## Treffer und Direktsprung

Jeder Treffer enthält:

- `act_id`, `act_title`, `act_short_title`, `act_abbreviation`, `jurisdiction`,
- `version_id`, `version_label`, `valid_from`, `valid_to`,
- `provision_id`, `canonical_key`, `provision_type`, `label`, `heading`,
- `snippet` mit den Markern `[[[` und `]]]`,
- `fuzzy`, das meldet, ob die Treffer aus dem fehlertoleranten Rückfall
  stammen.

Bleibt die exakte Suche ohne Treffer, prüft dieselbe RPC Suchwörter ab vier
Zeichen über `word_similarity` auf dem gefalteten Klartext und meldet
`fuzzy = true`. Synonyme und gebräuchliche Abkürzungen erweitern die Anfrage;
Details, Cursorverhalten und Grenzen stehen in
[`docs/law-search.md`](./law-search.md).

Die Oberfläche teilt das Snippet an den Markern und rendert normales Markup;
`dangerouslySetInnerHTML` wird nicht verwendet. Der Link baut denselben Pfad wie
der Reader:

```text
/wissen/gesetze/<actId>?reiter=gesetzestext&fassung=<versionId>&norm=<canonicalKey>
```

Damit öffnet der Klick genau die durchsuchte Fassung und die gefundene Norm.

## Oberfläche und Selbsttest

`useLawFullTextSearch` ist eine `useInfiniteQuery` mit dem Cursor als
`pageParam`. Die Wissensansicht zeigt die Suchzeile über den Reitern; dieselbe
Zeile filtert die Katalogliste nach Titel, Kurzbezeichnung und Abkürzung. Die
Normtreffer erscheinen getrennt davon im Reiter „Gesetze“. Der Katalog zeigt
die geladene Trefferzahl und einen Button „Weitere Treffer laden“; die globale Suche bietet
dieselbe Fortsetzung als Befehlseintrag im Bereich „Gesetzeswortlaut“. Beide
hängen neue Seiten an und behalten die bisherigen Treffer. Ein Suchwechsel
startet eine neue Abfrage ohne alten Cursor. Solange die entprellte Abfrage
noch den alten Begriff hält, werden keine alten Treffer unter dem neuen
Suchbegriff angezeigt.

Bei `knowledge.write` bietet die Trefferanzeige am Ende „‚Suchbegriff‘ als
Frage stellen“ an, auch wenn es keine Treffer gibt. Die Aktion öffnet den
vorhandenen Fragedialog mit dem Suchbegriff als vorausgefülltem Titel; die
Frage wird erst mit dessen Absenden angelegt. Der Kopfbereich der
Wissensansicht bietet dieselbe Aktion auch ohne Suchbegriff an. Ein
Gesetzesbezug wird dabei nicht automatisch gesetzt, weil die Suche
bestandsweit ist. Titeltreffer erscheinen in der Katalogliste, nicht als
Normtreffer im Wortlautbereich.

`npm run test:legal-fulltext:db` prüft in einer isolierten PGlite-Instanz
die erste und zweite Seite mit `p_limit = 1`, eine echte Drei-Seiten-Sequenz
(2/2/1 aus fünf Treffern), die stabile Wiederholung der ersten Seite, den
fehlenden Cursor auf der letzten Seite, ungültige, fremde und unplausible
Cursor (NaN, Infinity, negative oder über 1 liegende Ranks) sowie die
tatsächliche 50er-Obergrenze anhand von 56 Treffern. Der
Szenarioschritt `fulltext-search` im Selbsttest prüft
denselben Cursor-Vertrag gegen den sichtbaren Bestand: Liefert die erste Seite
bei `p_limit = 1` einen Cursor, muss die zweite Seite eine andere Norm
zurückgeben.

## Grenzen

- Tippfehler-Toleranz greift nur, wenn die exakte Suche keinen einzigen
  Treffer liefert; ein exakter Treffer irgendwo im Bestand schaltet den
  Rückfall aus. Synonyme sind eine kleine redaktionelle Liste
  (`docs/law-search.md`), keine juristische Vollständigkeit.
- Keine Suche über historische Fassungen.
- Höchstens 50 Treffer pro RPC-Seite; der Katalog lädt 20, die globale Suche 5
  pro Schritt. Weitere Seiten laufen ausschließlich über `next_cursor`.
- Snippets stammen aus dem bereinigten Fließtext; bei `html`/`xml` werden
  Auszeichnungen entfernt.
- Die Suche ersetzt keine juristische Prüfung; rechtsverbindlich bleibt die
  amtliche Verkündung.
