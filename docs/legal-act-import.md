# Importformat für strukturierte Gesetzesfassungen

Stand: 2. Dezember 2026 · Format `legal-act-import/v1` · Schema-Version `1.0.0`

Der Import ist quellunabhängig. Er ruft keine amtliche Quelle ab, betreibt keine
OCR und startet keine automatische Übernahme. Ein Aufrufer übergibt ein
vollständig geprüftes JSON-Dokument an die transaktionale RPC
`legal_corpus_import`; die RPC validiert erneut, vergleicht mit dem Bestand und
schreibt erst nach einer Vorschau. Bis zur ausdrücklichen Freigabe bleibt der
Lauf ein Dry Run.

Dieses Dokument beschreibt die Zielschnittstelle. Vorgeschaltete
Format- und Quellenadapter, die ein solches Dokument erzeugen, sind in
[`docs/universal-legal-import.md`](./universal-legal-import.md) dokumentiert.
Sie schreiben nie direkt in die Datenbank, sondern übergeben den validierten
Entwurf an dieselbe RPC.

Die verbindlichen Dateien sind:

- `src/features/knowledge/legal-import/legal-act-import.v1.schema.json` – JSON Schema 2020-12
- `src/features/knowledge/legal-import/contract.ts` – typisierter Zod-Validator und Querschnittsregeln
- `src/features/knowledge/legal-import/pipeline.ts` – Dry-Run-first-Aufruf und kanonische SHA-256-Prüfsumme
- `supabase/migrations/20261202830000_legal_import.sql` – Importprotokoll und RPC

## Dokumentaufbau

```json
{
  "format": "legal-act-import",
  "schema_version": "1.0.0",
  "source": {
    "source_key": "synthetic/legal-corpus/v1",
    "publisher": "Synthetische Testquelle",
    "source_url": "https://example.test/synthetic/legal-corpus",
    "retrieved_at": "2026-11-30T10:00:00Z",
    "usage_basis": "synthetic-test-data",
    "provenance": {}
  },
  "act": {
    "canonical_key": "de-bw/synthetic-schulgesetz/2026",
    "jurisdiction": "land",
    "title": "Synthetisches Schulgesetz",
    "short_title": "SynthSchG",
    "external_identifiers": [
      { "scheme": "eli", "value": "/eli/land/synthschg/2026", "url": "https://example.test/eli/land/synthschg/2026" }
    ]
  },
  "version": {
    "version_kind": "consolidated",
    "version_label": "Synthetische Gesamtausgabe 2026",
    "status": "in_force",
    "completeness": "complete",
    "valid_from": "2026-01-01",
    "valid_to": null,
    "promulgated_on": "2025-12-15",
    "source_key": "synthetic/legal-corpus/v1",
    "verification_status": "verified",
    "content_hash": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "provenance": {}
  },
  "provisions": [
    {
      "canonical_key": "de-bw/synthetic-schulgesetz/2026/paragraph-1",
      "provision_type": "paragraph",
      "label": "§ 1",
      "heading": "Anwendungsbereich",
      "text": "Synthetischer Gesetzeswortlaut.",
      "paragraphs": [
        { "label": "(1)", "text": "Synthetischer Absatz." }
      ],
      "content_hash": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
      "children": []
    }
  ]
}
```

### Identität und Metadaten

- `act.canonical_key` ist die dauerhafte, klein geschriebene Identität des
  Rechtsakts. Sie wird beim Import nicht umgehängt.
- `act.external_identifiers` ist eine Liste aus `scheme`, `value` und optional
  `url`. Externe Kennungen sind Herkunftshinweise, keine amtliche Identität und
  kein Ersatz für den kanonischen Schlüssel.
- `act.jurisdiction` ist eine von `bund`, `land`, `kommune`, `eu`, `sonstige`.
- Titel, Kurzbezeichnung, Abkürzung, Gliederungsnummer, amtliche Fundstelle,
  Quellen-URL und Beschreibung sind beschreibende Metadaten.
- `version` trägt Fassungsart, Bezeichnung, Status, Vollständigkeitsstatus,
  Inkrafttreten, Außerkrafttreten, Verkündungsdatum, amtliche Fundstelle,
  Quellen-URL, Quelldokument, Abrufzeitpunkt, Verifizierungsstatus, SHA-256 und
  Herkunft.
- Gültigkeitsintervalle sind halboffen `[valid_from, valid_to)`. `valid_to:
  null` bedeutet offen nach oben.
- `provisions` ist ein rekursiver Baum. Jede Norm hat einen kanonischen
  Schlüssel, Typ, Label, optionale Überschrift, Text, Textformat, Status,
  Änderungsart, Vollständigkeitsstatus, Gültigkeitsdaten, Herkunft und
  Prüfsumme. Der kanonische Schlüssel bleibt über Fassungen hinweg stabil;
  eine Umnummerierung ändert nur das Label, nicht die historische
  Normidentität.
- `paragraphs` speichert Absätze strukturiert mit Label und Text. Der
  Gesetzeswortlaut steht zusätzlich in `text`; Absätze ersetzen ihn nicht.
- `children` bildet die hierarchische Gliederung ab. Die Reihenfolge der Liste
  ist die Sortierreihenfolge.
- `source` und die optionalen `provenance`-Objekte dokumentieren Herkunft,
  Nutzungsgrundlage und Abruf. Reale Quellen dürfen erst verwendet werden,
  wenn ihre Nutzungsrechte geklärt sind. Die mitgelieferten Beispiele sind
  synthetisch.

## Prüfung und Vorschau

`validateLegalActImport(payload)` liefert alle Fehler mit stabilem Pfad zurück,
ohne zu werfen. Geprüft werden unter anderem:

- Pflichtfelder, Typen, Längen, URLs, Datums- und SHA-256-Formate
- unbekannte Felder (strikt abgewiesen)
- eindeutige kanonische Normschlüssel und maximal 5.000 Normen bei höchstens
  20 Ebenen
- halboffene Intervalle, Aufhebung mit Außerkrafttretensdatum
- `parliamentary_draft` nur mit Status `draft`
- amtliche Verkündung nur mit Fundstelle und Verkündungsdatum
- `completeness: complete` nur mit mindestens einer Norm

Die Pipeline berechnet die SHA-256-Prüfsumme über die kanonische
JSON-Darstellung (rekursiv sortierte Objektschlüssel, unveränderte
Array-Reihenfolge). Diese Prüfsumme ist der Idempotenzschlüssel, sofern kein
eigener Schlüssel übergeben wird.

`runLegalActImport(payload, { rpc })` ruft standardmäßig nur die Vorschau auf.
Erst `dryRun: false` führt die Übernahme aus. Die Vorschau nennt die erkannten
Aktionen für Rechtsakt und Fassung, die Anzahl der Normen sowie Konflikte mit
Code, Pfad und Meldung.

## Übernahme, Idempotenz und Konflikte

Die RPC arbeitet in einer Transaktion. Ein Fehler rollt alle fachlichen
Schreibvorgänge zurück; das Protokoll erhält einen Fehlereintrag.

| Situation | Ergebnis |
| --- | --- |
| Gleicher Inhalt, gleicher oder anderer Idempotenzschlüssel | `unchanged`, `idempotent: true`, keine neuen Zeilen |
| Gleicher Idempotenzschlüssel, anderer Inhalt | Konflikt `idempotency_key_reused` |
| Neuer Rechtsakt/Fassung | `create`, Fassung bleibt unveröffentlicht |
| Bestehende Fassung, gleiche Prüfsumme und gleiche Normanzahl | `unchanged`, kein Schreibvorgang |
| Bestehende Fassung, abweichender Text, `legal_change` | Konflikt `version_content_conflict`; nichts wird überschrieben |
| Bestehende **unveröffentlichte** Fassung, `technical_correction` | `correct`; Normen werden ersetzt und die Fassung als technische Korrektur markiert |
| Bestehende **veröffentlichte** Fassung, abweichender Text | Konflikt `published_version_conflict`; Veröffentlichung bleibt unveränderlich |
| Gleiche Prüfsumme, aber abweichende Normanzahl | Konflikt `provision_set_mismatch` oder technische Korrektur einer unveröffentlichten Fassung |

Inhaltliche Rechtsänderungen erzeugen daher eine neue Fassung. Technische
Korrekturen sind nur für unveröffentlichte Importfassungen zulässig und werden
mit Begründung, `change_kind = technical_correction` und Importlauf-ID
gespeichert. Eine veröffentlichte Fassung wird nie still überschrieben; für
eine spätere Korrektur ist eine neue Fassung erforderlich.

## Protokoll

`legal_import_runs` speichert je Übernahme Schema-Version, Quelle,
Dokumentprüfsumme, Idempotenzschlüssel, Importart, Status, Rechtsakt, Fassung,
Zusammenfassung, Vorschau, Fehler und Zeitpunkte. `legal_import_findings`
enthält die einzelnen Änderungs-, Warn- und Konflikthinweise. Beide Tabellen
sind append-only; direkte Schreibzugriffe für `authenticated` sind gesperrt.
`legal_corpus_import_read(p_run)` liefert einen Lauf samt Findungen nur für
Superadmins oder `service_role`.

## Grenzen

- Der Import selbst hat keine Oberfläche und keinen Datei-Upload und keinen automatischen Abruf. Veröffentlichte Fassungen werden über den separaten digitalen Reader in der Gesetzesakte angezeigt.
- Es werden nur synthetische Beispieldaten mitgeliefert; reale Quellen sind
  wegen ungeklärter Nutzungsrechte nicht enthalten.
- Der Import ersetzt keine rechtliche Prüfung und keine amtliche Verifikation.
- Veröffentlichte Fassungen sind unveränderlich. Eine Korrektur nach der
  Veröffentlichung ist als neue Fassung zu erfassen, nicht als In-Place-Update.
- Die Dokumentprüfsumme wird vom Aufrufer berechnet. Die Datenbank prüft ihr
  Format und ihre Eindeutigkeit, nicht die kryptografische Herkunft.
- Gleichzeitige Importläufe werden durch die Transaktion und die
  Eindeutigkeitsindizes geschützt; ein echter Mehrbenutzer-Lasttest ist nicht
  Teil dieses Schritts.
