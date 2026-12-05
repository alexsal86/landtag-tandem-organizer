# Ablenkungsfreier Lesemodus im Gesetzesreader

## Ziel

Der Reiter „Gesetzestext“ bietet einen Lesemodus, der die Seitenspalten und das
Seiten-Chrome ausblendet und die Typografie des Normtexts einstellbar macht.
Der Modus ändert keinen Inhalt, keine Fassung, keine Auswahl und keine
Berechtigung.

## Verhalten

- **Starten und beenden:** Die Schaltfläche „Ablenkungsfreier Lesemodus“ im
  Reader schaltet den Modus ein; „Lesemodus beenden“ schaltet ihn wieder aus.
  Der Zustand gilt nur für die laufende Ansicht und wird nicht gespeichert.
- **Ausgeblendete Seitenspalten:** Im Lesemodus verschwinden das
  Inhaltsverzeichnis samt Suche (`law-text-toc`), der mobile
  Inhaltsverzeichnis-Schalter und das Seiten-Chrome der Akte: Zurück-Link,
  Kopf mit Fassungssteuerung, Themen, Wissensaktionen und Reiter. Die
  Wissens- und Anmerkungsbereiche unter dem Text werden ebenfalls ausgeblendet,
  damit nur Normkopf und Wortlaut bleiben. Rechtliche Warnhinweise zu
  historischen, zukünftigen oder unvollständigen Fassungen bleiben sichtbar.
- **Schriftgröße:** 14 bis 24 px in 1-px-Schritten, Voreinstellung 17 px.
- **Zeilenabstand:** 1,4 bis 2,2 in 0,05-Schritten, Voreinstellung 1,75.
- **Textbreite:** Schmal (62 Zeichen), Normal (74 Zeichen), Breit (88 Zeichen)
  als maximale Breite des Textblocks; `ch` skaliert mit der Schriftgröße.
  Die Breite gilt nur für den Normtext, nicht für Kopf, Hinweise oder Dialoge.
- **Gültige Werte:** Fehlende, unbrauchbare oder unbekannte Werte fallen auf
  die Voreinstellung zurück; die reinen Regeln begrenzen jeden Wert, statt
  eine unlesbare Größe zu übernehmen.

## Umsetzung

- `src/features/knowledge/laws/readingMode.ts` enthält Typen, Grenzen,
  Normalisierung und deutsche Bezeichnungen als reine Funktionen.
- `LawTextReader` hält die Einstellungen im Zustand, zeigt die Regler nur im
  Lesemodus und setzt die CSS-Variablen `--law-reading-font-size`,
  `--law-reading-line-height` und `--law-reading-width` am Textbereich.
- `CentralLawDetail` blendet im Lesemodus Kopf, Reiter und Aktionen aus und
  reicht den Modus an den Reader weiter.
- `docs` und Funktionskatalog verweisen auf dieses Dokument.

## Abgrenzung

- Es gibt keine Migration, keine RLS-Änderung und keinen neuen
  Berechtigungspfad: Der Lesemodus ist reine Darstellung im Browser.
- Die Einstellungen werden nicht gespeichert oder zwischen Sitzungen
  synchronisiert; nach einem Neuladen gelten die Voreinstellungen.
- Der Lesemodus ersetzt weder die amtliche Verkündung noch den amtlichen
  Link; diese bleiben außerhalb des Modus erreichbar.

## Prüfung

Unit-Tests `readingMode.test.ts` decken Grenzen, Rundung, Normalisierung,
Textbreiten und Optionen ab. Komponententests prüfen das Ausblenden der
Seitenspalte, die Regler und die angewendeten CSS-Variablen. Der Selbsttest
`law-text-reader` prüft dieselben Regeln als Logic-Schritt. Ein echter
Browser-Klicktest wurde nicht ausgeführt; abgesichert sind Unit-, Komponenten-
und Selbsttests.
