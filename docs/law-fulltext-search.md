# Volltextsuche im Gesetzeswortlaut

Die bestandsweite Suche durchsucht den Wortlaut aller veröffentlichten Normen,
die heute gelten. Sie ergänzt die Suche innerhalb einer bereits geöffneten
Fassung im Reader (`docs/law-text-reader.md`) und ist an zwei Stellen
erreichbar:

- im Gesetzeskatalog unter `/wissen/gesetze` als Bereich „Im Wortlaut suchen“,
- in der globalen Suche über `Strg/Cmd + K` als eigener Bereich
  „Gesetzeswortlaut“.

## Suchraum

Je Rechtsakt wird genau eine Fassung durchsucht:

1. die Fassung, deren Gültigkeitsintervall den heutigen Tag enthält,
2. ersatzweise die jüngste veröffentlichte Fassung.

Das entspricht der Standardauswahl des Readers (`defaultLawTextVersion`).
Historische Fassungen und unveröffentlichte Entwürfe sind nicht Teil des
Suchraums; jede Norm erscheint dadurch höchstens einmal. Archivierte
Rechtsakte werden ausgeblendet.

Unveröffentlichte Fassungen sind zusätzlich durch die Lesepolicies
ausgeschlossen (`20261204001600_legal_published_read.sql`): `authenticated`
sieht in `legal_act_versions` nur `is_published = true` und in
`legal_provision_versions` nur Normen einer veröffentlichten Fassung. Die
Read-RPC `legal_act_version_read` bleibt `SECURITY INVOKER` und liefert für
einen Entwurf deshalb `NULL`. Die administrative Vorschau
(`legal_corpus_admin_version`) läuft als `SECURITY DEFINER` und liest Entwürfe
weiterhin; sie ist der einzige vorgesehene Zugriff auf unveröffentlichte Texte.

## Suche und Ranking

`legal_fulltext_search(p_query, p_limit, p_offset)` prüft die Eingabe
(hochstens 200 Zeichen, keine Steuerzeichen) und bildet aus den Lexemen der
Anfrage eine Prefix-Abfrage. Dadurch trifft `Schul` auch `Schulgesetz`.
Bleiben nur Stoppwörter übrig, wird `websearch_to_tsquery` verwendet; ein
leeres Ergebnis ist dann korrekt.

Der Suchvektor ist eine generierte Spalte auf
`legal_provision_versions`:

| Feld | Gewicht |
| --- | --- |
| Bezeichnung (`label`) | A |
| Überschrift (`heading`) | B |
| Wortlaut (`text_content`, Auszeichnung entfernt) | C |
| strukturierte Absätze (`paragraphs`) | D |

Ein GIN-Index beschleunigt die Suche. Das Ranking verwendet `ts_rank_cd` mit
deterministischem Tiebreak (Gesetz, Position, Norm-ID), damit Pagination stabil
bleibt.

## Treffer und Direktsprung

Jeder Treffer enthält:

- `act_id`, `act_title`, `act_short_title`, `act_abbreviation`, `jurisdiction`,
- `version_id`, `version_label`, `valid_from`, `valid_to`,
- `provision_id`, `canonical_key`, `provision_type`, `label`, `heading`,
- `snippet` mit den Markern `[[[` und `]]]`.

Die Oberfläche teilt das Snippet an den Markern und rendert normales Markup;
`dangerouslySetInnerHTML` wird nicht verwendet. Der Link baut denselben Pfad wie
der Reader:

```text
/wissen/gesetze/<actId>?reiter=gesetzestext&fassung=<versionId>&norm=<canonicalKey>
```

Damit öffnet der Klick genau die durchsuchte Fassung und die gefundene Norm.

## Grenzen

- Keine Synonym-, Tippfehler- oder Rechtschreibkorrektur.
- Keine Suche über historische Fassungen.
- Höchstens 50 Treffer pro RPC-Aufruf; der Katalog zeigt die ersten 20.
- Snippets stammen aus dem bereinigten Fließtext; bei `html`/`xml` werden
  Auszeichnungen entfernt.
- Die Suche ersetzt keine juristische Prüfung; rechtsverbindlich bleibt die
  amtliche Verkündung.
