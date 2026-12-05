# Persönliche Markierungen im Normtext

Gespeicherte persönliche Textmarker erscheinen direkt farbig im Normtext des
Gesetzesreaders. Die Markierung bleibt an die Fassung gebunden, in der sie
entstanden ist; Markierungen anderer Fassungen werden weder eingefärbt noch in
die Anzeige der geöffneten Norm gemischt.

## Eindeutige wiederholte Textstellen

Jede Markierung speichert neben Wortlaut und Kontext auch `quote_start` und
`quote_end` als Zeichenoffsets im gerenderten Abschnitt der Fassung. Damit trifft
auch derselbe Wortlaut an mehreren Stellen im selben Absatz genau die
gespeicherte Stelle. Der Unique-Index enthält diese Offsets, sodass zwei
Markierungen desselben Wortlauts in demselben Absatz getrennte Zeilen bleiben.

Ältere Markierungen ohne Offsets werden nur dann farbig eingeordnet, wenn der
gespeicherte Kontext genau eine Fundstelle eindeutig macht. Bei mehreren
gleichwertigen Fundstellen wird nichts eingefärbt; die Stelle wird nicht geraten
und keine andere Textstelle ersatzweise markiert. Die Markierung bleibt in der
persönlichen Liste sichtbar und löschbar.

## Fassungen und Absätze

Der Reader fragt Markierungen mit der exakten Fassungs-ID ab und der Resolver
verwirft zusätzlich jede Markierung mit einer anderen Fassungs-ID. Absatzlabels
werden für den Vergleich normalisiert (`(1)` und `Abs. 1` bezeichnen denselben
Absatz; ohne Absatzlabel gilt der Normtext). Eine Markierung aus einer anderen
Fassung oder einem anderen Absatz wird nie in den geöffneten Text gemischt.

Jede neue Markierung und jede private Notiz speichert zusätzlich den exakten
Absatz-Anker der Auswahl (`law-abs-2`, bei wiederholtem Label `law-abs-2~2`).
Der Link aus der persönlichen Liste verwendet diesen gespeicherten Anker und
öffnet damit auch bei wiederholten Labels genau den markierten Absatz. Ältere
Zeilen ohne Anker fallen auf den bisherigen labelbasierten Anker zurück; das
ist nur eine Näherung an den ersten Absatz. Der Anker wird nicht aus einer
Textposition geraten und ersetzt weder Label noch Fassungsbindung.

Beim ausdrücklichen Übernehmen in eine andere Fassung prüft der Server weiterhin,
ob der Wortlaut dort noch steht. Die Zeichenoffsets der Quellfassung werden
nicht übernommen, weil sie in der Zielfassung eine andere Stelle bezeichnen
könnten; die neue Markierung wird nur bei eindeutigem Kontext farbig.

## Darstellung und Berechtigungen

Überlappende Markierungen werden zu einem farbigen Bereich zusammengefasst; die
Farbvariante wird stabil aus der Markierungs-ID abgeleitet. Markierungen tragen
`data-highlight-id` und bleiben damit für Tests und assistive Technik
unterscheidbar.

Die bestehenden RLS-Regeln bleiben unverändert: Nur die verfassende Person sieht
und löscht ihre Markierungen im aktiven Büro; geschrieben wird ausschließlich
über die SECURITY-DEFINER-RPCs. Es gibt keine neue Tabelle und keine neuen
Schreibrechte für Clients. Die Migration ergänzt nur Spalten, Constraints, den
eindeutigen Index und die RPC-Signaturen.

## Prüfung und Grenzen

- `src/features/knowledge/laws/lawTextHighlights.ts` enthält die reinen Regeln
  für Offsets, Kontext, Absätze, Fassungen und Überlappungen.
- `src/features/knowledge/laws/components/LawTextHighlightMarks.tsx` rendert die
  farbigen Bereiche im Normtext; der Reader reicht die Markierungen der aktiven
  Fassung hinein.
- Unit-, Komponenten- und Reader-Tests decken wiederholte Stellen, mehrdeutige
  Altmarkierungen, Fassungs- und Absatzgrenzen ab; der Komponententest
  `LawPersonalAnnotations.test.tsx` prüft die Anker-Links aus der persönlichen
  Liste. Der Selbsttest `law-text-reader` prüft dieselben Regeln als
  Logic-Schritt und speichert den Anker im Datenbankschritt.
- Ein echter Browser-Klicktest wurde nicht ausgeführt. Alte Markierungen ohne
  Offsets und ohne eindeutigen Kontext bleiben bewusst ungefärbt, statt eine
  falsche Stelle zu markieren.
