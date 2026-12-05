# Universeller Import für Rechtsvorschriften

Stand: 3. Dezember 2026  
Status: **Adapterarchitektur, serverseitiger Abruf und Datenmodell-Erweiterung implementiert. Keine realen Quellentexte übernommen, keine automatischen Jobs, keine automatische Veröffentlichung.**

Die verbindliche Zielschnittstelle bleibt `legal-act-import/v1` und die
transaktionale RPC `legal_corpus_import`. Die Adapter erzeugen ausschließlich
dieses Dokument; es gibt keinen zweiten Rechtsbestand und keine parallele
Schreiblogik. Das Format selbst ist in [`docs/legal-act-import.md`](./legal-act-import.md)
beschrieben, die Quellenlage in [`docs/legal-data-sources.md`](./legal-data-sources.md).

## 1. Zweck und Abgrenzung

Der universelle Import übernimmt Rechtsvorschriften unabhängig von Quelle,
Dateiformat und Geltungsbereich in den zentralen Rechtsdatenbestand. Er

- erkennt Quelle und Format und wählt einen passenden Adapter,
- prüft die Nutzungsgrundlage **vor** jedem Netzabruf,
- ruft zulässige Inhalte serverseitig ab oder nimmt Dateien und Text entgegen,
- extrahiert Wortlaut und Metadaten, rekonstruiert die Normhierarchie,
- erzeugt einen validierten Importentwurf mit Herkunftsnachweis,
- führt einen Dry Run aus und verlangt eine ausdrückliche Bestätigung,
- speichert die neue Fassung **unveröffentlicht** zur fachlichen Prüfung.

Nicht enthalten sind: automatische Importjobs, Polling, automatische
Veröffentlichung, KI-Funktionen, automatische Neubewertung von
Wissenseinträgen, eine zweite Import-Verwaltungsoberfläche und reale
Massenimporte. Die vorhandene Importverwaltung aus Auftrag 29 existiert im
Repository nicht; deshalb stellt der Auftrag typisierte Schnittstellen und
serverseitige APIs bereit, aber keine zweite Oberfläche.

## 2. Bausteine

| Baustein | Datei | Aufgabe |
| --- | --- | --- |
| Adaptertypen | `src/features/knowledge/legal-import/adapters/types.ts` | gemeinsame Schnittstellen, Entwurfs-, Herkunfts- und Hinweistypen |
| Ablauf | `.../adapters/flow.ts` | `prepareLegalImport`, `applyLegalImport`, `discoverLegalSource` |
| Dokumentbau | `.../adapters/document.ts` | `legal-act-import/v1`, Prüfsummen, Provenienz, Pflichtfelder |
| Struktur | `.../adapters/structure/normalize.ts`, `metadata.ts` | Hierarchie, Normschlüssel, Titel, Daten, Rechtsordnung |
| Formate | `.../adapters/formats/*.ts` | XML, HTML, PDF, Text/Markdown, JSON, DOCX, ZIP |
| Quellen | `.../adapters/sources/registry.ts` | Quellenregister, URL-Zuordnung, GII-Inhaltsverzeichnis |
| Identität | `.../adapters/identity.ts` | Abgleich mit dem vorhandenen Bestand |
| HTTP | `.../adapters/http.ts` | Edge-Function-Abruf, SHA-256, Prüfsummenvergleich |
| Sicherheitsregeln | `supabase/functions/_shared/legalSourcePolicy.ts` | URL-, IP-, robots- und Größenregeln (von der UI re-exportiert) |
| Serverabruf | `supabase/functions/legal-source-fetch/index.ts` | berechtigungsgeprüfter, SSRF-geschützter Abruf |
| Datenbank | `supabase/migrations/20261202870000_legal_universal_import.sql` | Quellenregister, Abrufzustand, Klassifikation, Validator |

## 3. Adapterarchitektur

Jeder Formatadapter implementiert `FormatAdapter`:

```ts
interface FormatAdapter {
  format: LegalImportFormat;
  label: string;
  detect(artifact: RawArtifact): FormatDetection | null;
  extract(artifact: RawArtifact, context: ExtractContext): Promise<ExtractedDocument>;
}
```

`ExtractedDocument` enthält Format, Extraktionsmethode, Metadaten, Blöcke,
Hinweise und `reviewRequired`. Blöcke sind entweder Struktur (`part`, `book`,
`chapter`, `section`, `subsection`, `article`, `paragraph`, `annex`,
`preamble`, `heading`) oder Text (`text`, `footnote`, `toc`,
`official_reasoning`, `commentary`, `editorial_note`, `source_metadata`).
Der gemeinsame Normalisierer erzeugt daraus die Hierarchie; kein Adapter
schreibt selbst in die Datenbank.

Jeder Quellenadapter implementiert `SourceAdapter`:

```ts
interface SourceAdapter {
  descriptor: SourceDescriptor;          // Quelle, Nutzungsbasis, Status, Formate
  matches(input: SourceInput): boolean;
  discover(input, context): Promise<DiscoveredDocument[]>;
  acquire(reference, context): Promise<RawArtifact>;
  assertUsable(mode: "remote" | "manual"): void;
}
```

`status` ist `active`, `manual_only`, `prepared` oder `blocked`.
`assertUsable("remote")` wirft für `blocked`, `manual_only` und `prepared`;
ein nur konfigurierter Adapter täuscht damit keine Unterstützung vor.
`prepared` bedeutet ausdrücklich: keine dokumentierte, freigegebene
Schnittstelle, nur manueller Dateiimport.

## 4. Unterstützte Formate

„Getestet“ bezieht sich auf die synthetischen Tests in
`adapters/__tests__/formats.test.ts`; ein Live-Abruf echter Quellen ist nicht
enthalten.

| Format | Erkennung | Unterstützte Strukturen | Grenzen | Getestet |
| --- | --- | --- | --- | --- |
| GII-XML | XML-Wurzel `dokumente`/`norm`, `<?xml` | Kopf-Norm, `jurabk`, `titel`, `enbez`, `standangabe`, `gliederungseinheit`, `Content`/`P` | nur GII-Struktur; Standangabe ist kein amtlicher Rechtsstand | ja |
| Akoma Ntoso | Wurzel `akomaNtoso` | `part`, `book`, `chapter`, `section`, `subsection`, `article`, `paragraph`, `heading`, `annex`, `attachments`, `FRBRalias`/ELI | nur dokumentierte AKN-Elemente; unbekannte Wurzeln werden abgewiesen | ja |
| HTML | Doctype/`<html`, Medientyp | Überschriften, Absätze, Listen, Tabellen, `main`/`article`, Inhaltsverzeichnis, Anlagen | Skripte, Navigation und Styles werden entfernt; kein JavaScript | ja |
| PDF (Text) | `%PDF-` | Textseiten, Spaltenerkennung, wiederkehrende Kopf-/Fußzeilen, Seitenherkunft | benötigt einen Text-Provider; OCR ist optional und wird gekennzeichnet | ja (synthetische Seiten) |
| PDF (OCR) | Text-Provider liefert keine Zeilen | OCR-Text mit Seitenzuordnung | OCR-Ergebnis ist `reviewRequired` und bestätigungspflichtig | ja (Provider-Stub) |
| TXT | Medientyp/Endung | Zeilen, Gliederungszeilen, Datumsangaben | keine Formatgarantie | ja |
| Markdown | Medientyp/Endung | `#`-Überschriften, Absätze, Hervorhebungen | Markdown wird als Text behandelt, nicht gerendert | ja |
| Manueller Text | `kind: "text"` | wie TXT | keine Quelle, nur manuelle Bereitstellung | ja |
| `legal-act-import/v1` | JSON-Objekt mit `format` und `schema_version` | alle Felder des Vertrags | wird unverändert übernommen und erneut validiert | ja |
| Fremdes JSON | JSON mit Transformationsregel | explizite Feldzuordnung für Titel, Datum, Normen, Kinder | ohne Regel abgewiesen | ja |
| DOCX | Endung/Medientyp, ZIP-Signatur | Überschriften, nummerierte Absätze, Listen, Tabellen | DOCM und VBA-Projekte werden abgewiesen | ja |
| ZIP | `PK\x03\x04` oder Endung | mehrere unterstützte Dokumente, je Eintrag separat validiert | Signatur statt Endung; höchstens 50 Dokumente, 50 MB je Archiv, eine Archivebene; verschachtelte oder umbenannte Archive und Pfadausbrüche werden abgewiesen | ja |
| Andere | – | – | verständliche Abweisung, keine Scheinunterstützung | ja |

XML wird ausschließlich über den Browser-`DOMParser` ohne externe Entitäten
gelesen. Dokumente mit `DOCTYPE`, `ENTITY`, `SYSTEM` oder `PUBLIC` werden vor
dem Parsen abgewiesen; unbekannte XML-Wurzeln erfordern einen eigenen Parser.
PDF- und DOCX-Inhalte werden nie ausgeführt; DOCX wird über seine
Überschriften- und Absatzstruktur in HTML-Blöcke überführt.

## 5. Quellenregister

Das Register liegt sowohl im Code (`sources/registry.ts`) als auch in der
Tabelle `legal_sources`. Die Tabelle dokumentiert Nutzungsgrundlage, Formate,
Historie, Identifier und Adapterversion; sie ist **keine Freigabe**.

| Quelle | Status | Nutzung | Formate | Historie | Verhalten |
| --- | --- | --- | --- | --- | --- |
| Gesetze im Internet (`gii`) | `active` | `allowed` | XML, HTML, PDF | aktuell | erster spezialisierter Adapter; nur Bundesrecht, nicht amtlich |
| Landesrecht BW (`bw-landesrecht`) | `blocked` | `permission_required` | HTML, PDF | ab 2010 | kein Abruf; robots und Nutzungsbedingungen verlangen Freigabe |
| Digitales Gesetzblatt BW (`bw-gesetzblatt`) | `manual_only` | `manual_only` | PDF, HTML | ab 2024 | nur einzelne manuell bereitgestellte amtliche PDFs |
| recht.bund.de (`recht-bund`) | `prepared` | `manual_only` | HTML, PDF | aktuell | keine dokumentierte, freigegebene Schnittstelle |
| EUR-Lex (`eur-lex`) | `prepared` | `manual_only` | HTML, XML, PDF | unbekannt | Cellar/SPARQL nicht geprüft; nur manueller Import |
| Kommunale Rechtsdatenbanken (`kommunal`) | `manual_only` | `manual_only` | HTML, PDF | unbekannt | technisch und rechtlich uneinheitlich |
| Allgemeine Webseite (`web/generic`) | `active` | `allowed` | HTML, XML, PDF, Text, JSON | unbekannt | nur mit ausdrücklicher Bestätigung; robots und Zugriffsschranken werden respektiert |
| Manuelle Datei/Text (`manual/upload`) | `active` | `allowed` | alle unterstützten | unbekannt | Standard für Uploads und eingefügten Text |

Die URL-Zuordnung erkennt GII-, Landesrecht-BW- und Gesetzblatt-Adressen;
alle anderen HTTP(S)-Adressen fallen auf `web/generic`. Für `web/generic`
verlangt `prepareLegalImport` die ausdrückliche Bestätigung
`allowGenericWeb`; ohne sie wird nichts abgerufen.

`discoverLegalSource` löst das GII-Inhaltsverzeichnis (`gii-toc.xml`) in
einzelne Dokumentverweise auf. Es werden dabei keine Dokumente übernommen.

## 6. Einheitlicher Importablauf

| Schritt | Umsetzung |
| --- | --- |
| 1. Quelle erkennen | `findSourceAdapter`, URL-Host oder `sourceKey` |
| 2. Nutzungsvoraussetzungen prüfen | `assertUsable`, `allowGenericWeb`, robots im Serverabruf |
| 3. Daten beschaffen | `createEdgeArtifactFetcher` oder Datei/Text/Archiv |
| 4. Format erkennen | `detectFormat` mit Signatur, Medientyp und Endung |
| 5. Text und Struktur extrahieren | `FormatAdapter.extract` |
| 6. Metadaten normalisieren | `detectMetadata`, Quellenmetadaten, Overrides |
| 7. Gesetzesidentität ermitteln | `matchExistingAct` gegen `ExistingActSnapshot[]` |
| 8. Normhierarchie erzeugen | `normalizeStructure` |
| 9. Importentwurf erstellen | `buildLegalActDocument` |
| 10. Validator ausführen | `validateLegalActImport` (Zod) und danach die DB-RPC |
| 11. Dry Run | `legal_corpus_import(..., p_dry_run = true)` |
| 12. Konflikte und Hinweise | `preparation.hints`, `preview.conflicts` |
| 13. Ausdrückliche Bestätigung | `confirm`, `preparedHash`, alle `confirmationCodes` |
| 14. Transaktionale RPC | `legal_corpus_import(..., p_dry_run = false)` |
| 15. Unveröffentlichte Fassung | `is_published = false`; keine Veröffentlichung im Import |
| 16. Fachliche Prüfung/Veröffentlichung | getrennte RPC `legal_act_version_publish` durch Superadmin |

`prepareLegalImport` führt immer zuerst den Dry Run aus und gibt nie eine
Freigabe. `applyLegalImport` prüft erneut `status === "ready"`, die Bindung an
`preparedHash` und alle Bestätigungscodes; ohne diese Angaben wird die RPC
nicht aufgerufen. Ein erneuter Aufruf mit demselben Inhalt ist idempotent.

## 7. Identitätsprüfung und historische Fassungen

`matchExistingAct` unterscheidet:

- `new` – kein belegter Treffer,
- `new_version` – gleicher kanonischer Schlüssel, anderer Gültigkeitsbeginn,
- `identical` – gleicher Inhalt (Prüfsumme) im selben Zeitfenster,
- `same_version_other_source` – gleicher Inhalt aus einer anderen Quelle,
- `potential_duplicate` – ähnlicher Titel/dieselbe Fundstelle, aber kein belegter Identifier,
- `amendment` – Änderungsgesetz,
- `uncertain` – widersprüchliche oder unklare Angaben.

Titel oder Paragraphennummern allein begründen keine Identität. Jede
Zuordnung mit `requiresConfirmation` blockiert die Übernahme, bis sie im
Bestätigungsschritt ausdrücklich anerkannt wurde.

Historische Fassungen werden nur mit belegten Daten geführt:
`valid_from`, `valid_to`, `promulgated_on`, `version_label` und
`version_kind`. Das Abrufdatum wird nie als Rechtsstand verwendet. Fehlt ein
belastbares Inkrafttreten, bleibt der Entwurf `needs_input`; es wird kein
Datum abgeleitet. `version_kind: "amendment"` ist nie `completeness: "complete"`;
die Konsolidierung bleibt ausstehend. Die Datenbank erzwingt dieselbe Regel
über `legal_act_versions_amendment_completeness_check` und der ersetzte
Validator `legal_import_validate_document`.

## 8. Herkunft und Abrufzustand

Jeder Entwurf dokumentiert:

- Quell-URL bzw. Dateiname, Herausgeber, Abruf- und Importdatum,
- Dateiformat, Medientyp und Größe,
- SHA-256 des Rohartefakts und Inhaltsprüfsumme der Fassung,
- Adapterkennung und Adapterversion (`legal-import:v1`, `1.0.0`),
- Nutzungsgrundlage und Quellenangabe,
- Extraktionsmethode (`xml`, `akoma-ntoso`, `html`, `pdf-text`, `pdf-ocr`, `docx`, `json`, `text`),
- Verifizierungs- und Vollständigkeitsstatus,
- Seitenherkunft je Norm, soweit die Quelle sie liefert,
- ETag und Last-Modified, soweit der Abruf sie liefert.

Die optionale Originaldatei wird nicht automatisch gespeichert. Für spätere
Prüfungen speichert `legal_source_document_record` je Quelldokument:
`source_key`, `source_document_id`, URLs, Medientyp, Adapterversion,
`content_hash`, `etag`, `last_modified`, `last_fetched_at`,
`last_changed_at`, `last_success_at`, `fetch_status` und den zugeordneten
`act_canonical_key`. Es gibt in diesem Auftrag **keine** automatischen Jobs,
die diese Daten regelmäßig aktualisieren.

## 9. Sicherheit

- **Berechtigung:** `legal-source-fetch` verlangt eine gültige Sitzung und
  `is_superadmin`; die Schreib-RPCs prüfen `legal_corpus_can_write()`.
  Im Frontend wird kein `service_role`-Schlüssel verwendet.
- **SSRF:** nur `http`/`https`, keine Zugangsdaten, keine Sonderports, keine
  lokalen/reservierten Hostnamen. Jede DNS-Auflösung wird gegen private,
  Loopback-, Link-Local-, CGNAT- und IPv6-Sonderbereiche geprüft.
- **Weiterleitungen:** maximal drei, manuell verfolgt, jedes Ziel erneut
  aufgelöst und geprüft; fremde Ziele müssen ihre eigene robots.txt
  einhalten.
- **robots.txt:** wird vor jedem Abruf ausgewertet; es gibt keinen
  Umgehungsschalter. Nicht erreichbare robots.txt führt zur Ablehnung.
- **Grenzen:** Timeout, maximale Antwortgröße, maximale Weiterleitungen,
  erlaubte Medientypen. ZIP: höchstens 50 Dokumente, 50 MB je Eintrag und
  Archiv, 50 MB je Import und nur eine Archivebene; Pfadausbrüche,
  verschachtelte oder umbenannte Archive werden anhand der Signatur abgewiesen.
- **XML:** keine DTDs, keine externen Entitäten, keine Schemaverweise;
  Größenlimit und Wohlgeformtheitsprüfung.
- **DOCX:** DOCM und VBA-Projekte werden abgewiesen; Makros werden nie
  ausgeführt.
- **Darstellung:** extrahierte Inhalte sind Text; HTML aus Quellen wird nicht
  ungeprüft gerendert.
- **Datenbank:** RLS bleibt aktiv; das Quellenregister ist für angemeldete
  Personen lesbar, der Abrufzustand nur für Schreibberechtigte. Der Import
  validiert erneut serverseitig, begrenzt Normanzahl (5000) und
  Hierarchietiefe (20) und schreibt nur transaktional.

## 10. Erweiterbarkeit und spätere Automatisierung

Die Architektur ist auf regelmäßige Änderungsprüfungen vorbereitet:
stabile Quellenidentifikatoren, letzter erfolgreicher Abruf, Inhaltsprüfsumme,
ETag, Last-Modified, Adapterversion und letzter bekannter Datenstand liegen
in `legal_source_documents`. Ein späterer Job darf diese Werte lesen und
`changed`/`unchanged` setzen; er darf in diesem Auftrag nicht existieren und
nichts veröffentlichen.

Ein neuer Formatadapter benötigt:

1. eine Datei in `adapters/formats/`, die `FormatAdapter` implementiert,
2. eine Erkennung anhand von Signatur, Medientyp oder Endung,
3. eine reine `extract`-Funktion ohne Netzwerk- und Schreibzugriff,
4. Registrierung in `adapters/formats/index.ts`,
5. synthetische Tests und einen Eintrag in der Formattabelle oben.

Ein neuer Quellenadapter benötigt:

1. einen `SourceDescriptor` mit `status`, `usageClass`, `usageBasis`,
   `attribution`, Formaten, Historie und Identifiern,
2. `matches`, optional `discover`, `acquire` und `assertUsable`,
3. eine Registrierung in `adapters/sources/registry.ts` und – falls die Quelle
   dauerhaft dokumentiert werden soll – einen Seed in einer neuen Migration
   für `legal_sources` (keine Änderung bestehender Seeds),
4. eine Nutzungsprüfung: `blocked`, `manual_only` oder `prepared` dürfen
   keinen Remote-Abruf vortäuschen,
5. Tests für Zuordnung, Sperre und – falls vorhanden – Discovery.

## 11. Tests und tatsächlich ausgeführte Prüfungen

Ausgeführt am 3. Dezember 2026:

| Prüfung | Ergebnis |
| --- | --- |
| `npx vitest run src/features/knowledge/legal-import/adapters` | 46 Tests in 5 Dateien bestanden |
| `node scripts/test-legal-universal-import.mjs` | bestanden (PGlite, Migration 810000/830000/870000) |
| `npx tsc -p tsconfig.knowledge-strict.json --noEmit` | bestanden |
| `npm run typecheck:selftest` | bestanden |
| `npm run check:selftest-coverage` | bestanden (nur bestehende Warnungen) |

Die Adaptertests decken ab: mehrstufige Hierarchien, Artikel- und
Paragraphengliederungen, Inhaltsverzeichnisse, Begründungen/Kommentare,
Fußnoten, doppelte Bezeichnungen, fehlende Normen, GII- und Akoma-XML,
DTD-/Entitäten-Abwehr, HTML-Bereinigung, TXT/Markdown, JSON-Passthrough und
-transformation, DOCX, DOCM-Abwehr, ZIP-Path-Traversal und Archivgrenzen,
PDF-Spalten und wiederkehrende Margins, OCR-Kennzeichnung, SSRF-Adressen,
URL-Regeln, robots-Auswertung, Quellenregister und -sperren, den vollständigen
Dry-Run-/Bestätigungs-/Idempotenzablauf, Archivrekursion, fehlende
Pflichtangaben, nicht unterstützte Formate sowie alle Identitätsarten.

Der Datenbanktest prüft die neuen Spalten und Constraints, die acht
Registereinträge, `international`, `amendment` ohne `complete`, den Dry Run,
die Übernahme, die Klassifikations-RPC, den Abrufzustand und die
Berechtigungsgrenzen.

## 12. Bekannte Einschränkungen

- Es wurden **keine realen Quellen importiert**. Der GII-Adapter ist
  implementiert, aber nicht gegen einen Live-Abruf getestet; die
  Edge Function ist ohne Deno-/Supabase-Laufzeit nicht end-to-end ausgeführt.
- PDF-Textextraktion und OCR benötigen injizierte Provider. Im Repository
  ist kein konkreter Browser-/Server-Renderer verdrahtet; die Logik ist mit
  synthetischen Seiten getestet, nicht mit einem echten Gesetzblatt-PDF.
- DOCX wird über `mammoth` gelesen; komplexe Layouts, Textboxen und
  Formatvorlagen werden nicht rekonstruiert.
- Die Erkennung von Überschriften, Inhaltsverzeichnissen und Anlagen ist
  heuristisch. Unklare Zuordnungen bleiben als Hinweise sichtbar; es wird
  nichts ergänzt.
- Es gibt keine Oberfläche (Auftrag 29 fehlt) und keinen Browser-Klicktest.
  Die Schnittstellen sind typisiert und getestet, aber nicht in eine
  Verwaltungsansicht eingebunden.
- Es gibt keine automatischen Jobs, kein Polling und keine automatische
  Veröffentlichung. `legal_source_documents` wird nur durch ausdrückliche
  Aufrufe beschrieben.
- Reale Nutzungsfreigaben für Landesrecht BW, Gesetzblatt BW, recht.bund.de,
  EUR-Lex und kommunale Quellen stehen aus; diese Quellen bleiben gesperrt,
  manuell oder vorbereitet.
- Ein Änderungsgesetz wird nie automatisch konsolidiert; die Konsolidierung
  bleibt ein fachlicher, bestätigungspflichtiger Vorgang.
