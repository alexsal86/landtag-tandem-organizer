# Normnavigation im Gesetzesreader

Der Reader einer Gesetzesfassung bietet eine klebende Normnavigation, den
Wechsel zwischen benachbarten Normen, Tastaturkürzel und den Erhalt der
Normidentität beim Fassungswechsel. Alles ist reine Darstellung und arbeitet mit
dem bestehenden URL-Zustand (`reiter`, `fassung`, `norm`, `stichtag`); es gibt
keine neue Tabelle, keine zusätzlichen Schreibrechte und keine RLS-Regel.

## Klebende Navigation und Nachbarnormen

Über dem Normtext steht eine klebende Leiste mit „Vorherige Norm“ und „Nächste
Norm“, dem Normtitel und der Position innerhalb der sichtbaren Fassung. Die
Reihenfolge ist die serverseitig gelieferte Fassungsreihenfolge; Gliederungen
ohne Wortlaut sind keine Stationen. Am Anfang und Ende der Fassung sind die
entsprechenden Schaltflächen deaktiviert. Ein Wechsel bleibt immer in der
geöffneten Fassung und übernimmt den direkt teilbaren Normschlüssel in die URL.

Fehlt die gewählte Norm in der Fassung, gibt es keine Nachbarschaft: Es wird
keine scheinbar benachbarte Norm aus einer anderen Fassung eingesetzt.

## Tastaturkürzel

| Kürzel | Wirkung |
| --- | --- |
| `Alt` + `←` | vorherige Norm mit Wortlaut |
| `Alt` + `→` | nächste Norm mit Wortlaut |
| `Alt` + `L` | ablenkungsfreien Lesemodus starten oder beenden |

Die Kürzel greifen nicht in Eingabefeldern, Auswahlfeldern und editierbaren
Bereichen und überschreiben weder Browser- noch Betriebssystemkürzel. Die
Schaltflächen nennen ihr Kürzel über `aria-keyshortcuts` und im Titel.

## Normidentität beim Fassungswechsel

Fassungsauswahl, Stichtag und der Sprung in eine bereits verkündete zukünftige
Fassung behalten den Normschlüssel aus der URL bei, statt ihn zu verwerfen. Die
neue Fassung zeigt dieselbe Norm, sofern ihr kanonischer Schlüssel dort
vorhanden ist. Fehlt sie, erscheint der bestehende Hinweis auf die fehlende
Norm; es wird kein Text aus einer anderen Fassung als Ersatz ausgegeben. Der
Stichtag bleibt beim Fassungswechsel unverändert, solange er nicht ausdrücklich
geändert oder entfernt wird.

## Umsetzung und Abgrenzung

- `src/features/knowledge/laws/lawTextNavigation.ts` enthält die reinen Regeln
  für sichtbare Normen, Nachbarschaft, Position und Tastaturkürzel.
- `LawTextReader` rendert die klebende Leiste, die Kürzel und den
  Fassungswechsel in zukünftige Fassungen.
- `LawTextVersionControls` behält den Normschlüssel bei Fassungsauswahl,
  Stichtag und Rückkehr zur aktuellen Fassung.
- Geprüft werden die Regeln über Unit-Tests, Komponententests und den
  Selbsttest `law-text-reader`; ein echter Browser-Klicktest wird nicht
  ausgeführt.
