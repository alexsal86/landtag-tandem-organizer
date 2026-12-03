# SchG BW – synthetisches Pilotpaket

**Kein amtlicher Gesetzestext und keine historische SchG-Fassung.** Die Dateien enthalten ausschließlich erfundene Testdaten für den Gesetzesreader.

Der reale Import ist blockiert, weil für die Volltexte des Schulgesetzes Baden-Württemberg keine Nutzungsfreigabe für den vorgesehenen Zweck vorliegt. Einzelheiten, Quellenbelege und der spätere Importablauf stehen in [`docs/schulgesetz-bw-pilot.md`](../../../docs/schulgesetz-bw-pilot.md).

## Dateien

- `pilot-previous.json` – synthetische Fassung 2025/26, 9 Normen, 5 Paragraphen
- `pilot-current.json` – synthetische Fassung 2026/27, 10 Normen, 6 Paragraphen
- `manifest.json` – Prüfsummen, Umfang und Klassifikation

Die Dateien werden mit `node scripts/generate-schg-pilot-fixtures.mjs` reproduzierbar erzeugt. Der Import- und Verknüpfungstest läuft mit `node scripts/test-knowledge-law-links.mjs`.
