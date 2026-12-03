# Amtliche Gesetzestexte und historische Fassungen

**Quellenanalyse und Importarchitektur für landtag-tandem-organizer**

Stand: 3. Dezember 2026  
Status: **Analyse und umgesetzte Adapterarchitektur. Keine Massendatenübernahme und keine realen Volltexte.** Der zentrale Rechtsbestand, der Importvertrag, die universellen Adapter und der synthetische SchG-Pilot sind implementiert; der reale Volltextimport bleibt bis zur Nutzungsfreigabe blockiert. Siehe [`docs/universal-legal-import.md`](./universal-legal-import.md) und [`docs/schulgesetz-bw-pilot.md`](./schulgesetz-bw-pilot.md).

## 1. Ergebnis in Kürze

Eine belastbare Integration muss drei Dinge strikt trennen:

1. **Amtliche Verkündung** – der im Verkündungsblatt veröffentlichte Wortlaut. Er ist die maßgebliche Rechtsquelle.
2. **Konsolidierte Fassung** – ein redaktionell zusammengeführter, lesbarer Gesetzestext. Er ist komfortabel, aber regelmäßig **nicht amtlich**.
3. **Parlamentarischer Entwurf** – ein Gesetzentwurf, eine Beschlussempfehlung oder ein Beschluss. Das ist Gesetzgebungsmaterial, kein geltendes Recht.

Für Baden-Württemberg ist die wichtigste Erkenntnis: **Landesrecht BW ist die beste Quelle für konsolidierte und historische Fassungen, aber der automatisierte Abruf ist dort nicht freigegeben.** Die Seite sperrt in ihrer `robots.txt` alle nicht ausdrücklich genannten Suchmaschinen. Das digitale Gesetzblatt ist die amtliche Verkündungsquelle, bietet aber nur PDF-Downloads und keine dokumentierte API. „Gesetze im Internet“ ist für Bundesrecht technisch gut automatisierbar, deckt das Schulgesetz Baden-Württemberg aber nicht ab.

**Empfehlung:** Mit einem **link- und metadatenbasierten Piloten** beginnen. Für Landesrecht BW und PARLIS zuerst eine schriftliche Nutzungsfreigabe einholen. Automatisierte Volltextübernahme zunächst nur für „Gesetze im Internet“ (Bundesrecht) bauen. Der Schulgesetz-Pilot wird manuell kuratiert und kennzeichnet durchgängig, ob es sich um amtliche Verkündung, konsolidierte Fassung oder Entwurf handelt.

## 2. Quellenprofile

### 2.1 Landesrecht BW

**Anbieter:** Land Baden-Württemberg, technisch betrieben durch die juris GmbH.  
**Inhalt:** konsolidierte Fassungen der geltenden Landesgesetze und Rechtsverordnungen, historische Fassungen ab 1. Januar 2010, bereits beschlossene zukünftige Vorschriften sowie Verkündungsblätter ab 2010.  
**Rechtscharakter:** Die konsolidierte Fassung wird von juris erstellt. Für Richtigkeit und Vollständigkeit wird keine Haftung übernommen; maßgeblich ist allein der Text im Verkündungsblatt.  
**Formate:** HTML-Dokumentansicht, PDF-Ausgabe, Permalinks. In den geprüften Hilfe- und Impressumsseiten ist keine XML-/JSON-Schnittstelle und kein Bulk-Download dokumentiert.  
**Historische Fassungen:** Ja, nach eigenen Angaben ab 1. Januar 2010; zusätzlich zukünftige Fassungen. Für das Schulgesetz bedeutet das: Der Ursprung von 1983 und Änderungen vor 2010 sind nicht vollständig als Portalhistorie verfügbar.
**Identifier:** Dokument-IDs im Muster `jlr-...`, `jportal/perma`-Permalinks, `quelle=jlink&query=SchulG+BW`, amtliche Abkürzung, Gliederungsnummer und Fundstelle. Diese IDs sind portal-/herstellerbezogen; sie sind keine bundesweit normierte ELI/URN.
**Automatisierung:** **Nicht freigegeben.** Die `robots.txt` erlaubt den Abruf nur namentlich genannten Suchmaschinen; für alle anderen gilt `Disallow: /`. Das ist unabhängig davon, dass die Normtexte nach § 5 Abs. 1 UrhG regelmäßig keinen urheberrechtlichen Schutz genießen. Die Portalnutzungsbedingungen untersagen über den persönlichen Gebrauch hinausgehende Nutzungen und verlangen dafür eine ausdrückliche Genehmigung.

**Folge für die Architektur:** Landesrecht BW wird im Pilot nur als **Linkziel und manuelle Metadatenquelle** genutzt. Ein automatisierter Adapter darf erst nach schriftlicher Freigabe und vertraglicher Regelung aktiviert werden. Ein User-Agent-Wechsel, Cookie-Tricks oder das Nachbauen interner AJAX-Aufrufe sind keine zulässige Lösung.

Belege:

- [Landesrecht BW – Rechts- und Verwaltungsvorschriften](https://www.landesrecht-bw.de/jportal/portal/page/fshelp.psml?cmsuri=%2Ftechnik%2Fde%2Fbsbw%2Frechts_und_verwaltungsvorschriften_bw.jsp)
- [Landesrecht BW – Hilfe zur Dokumentausgabe](https://www.landesrecht-bw.de/jportal/portal/page/fshelp.psml?cmsuri=%2Fhilfe%2Fde%2Fbs_bw_25%2Fdokumentausgabe_bsbw_1%2Fdokumentausgabe_bsbw.jsp)
- [Landesrecht BW – Impressum](https://www.landesrecht-bw.de/jportal/portal/page/fshelp.psml?cmsuri=%2Ftechnik%2Fde%2Fimpressum%2Fbsbwimpressum.jsp)
- [`robots.txt`](https://www.landesrecht-bw.de/robots.txt)

### 2.2 Digitales Gesetzblatt Baden-Württemberg

**Anbieter:** Staatsministerium Baden-Württemberg.  
**Inhalt:** amtliche Verkündungen des Gesetzblatts für Baden-Württemberg. Seit 1. Januar 2024 erscheint das Gesetzblatt ausschließlich elektronisch. Jede Ausgabe enthält nur eine Veröffentlichung; die Fundstelle besteht aus Jahr und Gesetzblatt-Nummer (z. B. `GBl. 2025 Nr. 148`).  
**Formate:** Detailseite als HTML mit Metadaten und PDF-Download. Die PDF-Ausgabe ist das eigentliche Verkündungsdokument. Ein qualifiziertes elektronisches Siegel sichert die Ausgabe; auf der Detailseite wird zusätzlich eine SHA-256-Prüfsumme angezeigt.  
**API/Download:** Keine dokumentierte API, kein XML/JSON-Volltext und kein Bulk-Endpunkt. Die interne Suche liefert mit `lawsheetData=1` HTML-Fragmente; das ist kein öffentlicher API-Vertrag und darf nicht als stabiler Importkanal behandelt werden.  
**Historie:** Nur die ab 2024 elektronisch verkündeten Ausgaben. Ältere Gesetzblätter (Papierform) sind auf dieser Plattform nicht verfügbar.
**Identifier:** Stabil ist die Detailroute aus Jahr und Nummer, z. B. `.../gesetzblatt/detail/2025-148`; die konkrete PDF-Download-URL enthält einen Token und ist nicht als dauerhafter Identifier geeignet. Die SHA-256-Prüfsumme identifiziert den Inhalt, nicht die Rechtsnorm.
**Nutzung:** Lesen, Speichern und Ausdrucken sind unentgeltlich freigegeben. Eine darüber hinausgehende Weiterverbreitung oder systematische Übernahme ist nicht ausdrücklich geregelt; deshalb gilt sie bis zur Klärung als **nicht freigegeben**. Die `robots.txt` der Domain sperrt die Gesetzblattpfade nicht, ist aber keine Rechteeinräumung.

**Folge für die Architektur:** Das Gesetzblatt wird als **amtlicher Beleg** gespeichert oder verlinkt, nicht als Quelle für automatisch zusammengebaute Volltexte. Der Pilot lädt einzelne, konkret benannte PDFs nur nach Freigabe oder durch manuellen Upload. Die SHA-256-Prüfsumme und das Verkündungsdatum werden mit dem Artefakt gespeichert.

Belege:

- [Gesetzblatt für Baden-Württemberg](https://www.baden-wuerttemberg.de/de/service/gesetze-und-verordnungen/gesetzblatt)
- [FAQ zum digitalen Gesetzblatt](https://www.baden-wuerttemberg.de/de/service/gesetze-und-verordnungen/gesetzblatt/faqs)
- [Beispiel: GBl. 2025 Nr. 148](https://www.baden-wuerttemberg.de/de/service/gesetze-und-verordnungen/gesetzblatt/detail/2025-148)
- [`robots.txt` der Landesdomain](https://www.baden-wuerttemberg.de/robots.txt)

### 2.3 Gesetze im Internet

**Anbieter:** Bundesministerium der Justiz und Bundesamt für Justiz, technisch durch juris.  
**Inhalt:** konsolidierte Fassungen des Bundesrechts. Die Seite stellt die jeweils aktuelle konsolidierte Fassung bereit.  
**Rechtscharakter:** **Nicht amtlich.** Die amtliche Fassung ist das Bundesgesetzblatt, seit 2023 elektronisch auf `recht.bund.de`.  
**Formate:** HTML, PDF, EPUB und XML. Zusätzlich gibt es ein tagesaktuelles Inhaltsverzeichnis `gii-toc.xml`. Die XML-Daten folgen der veröffentlichten DTD `gii-norm.dtd`; die Dokumentation nennt XML ausdrücklich für die automatisierte Weiterverarbeitung.  
**Struktur:** Das Inhaltsverzeichnis verweist je Gesetz auf ein `xml.zip`. Darin liegt ein XML-Dokument mit einem Kopf-`norm` und den einzelnen Normen. Typische Felder sind `jurabk` (Abkürzung), `enbez` (z. B. „§ 1“), `titel`, `standangabe` und das Attribut `doknr` je Norm. `doknr` ist dokumentbezogen und versionsnah; es ist kein work-level Identifier und darf nicht als unveränderliche Gesetzes-ID missverstanden werden.
**Historie:** Keine amtliche historische Fassungsdatenbank. Die Seite liefert den aktuellen konsolidierten Stand. Für historische Bundesstände existieren nur externe, nicht amtliche Archive (z. B. tägliche/wöchentliche XML-Snapshots auf GitHub); deren Abdeckung, Lizenz und Vollständigkeit sind separat zu prüfen.
**Nutzung:** Die Rechtsnormen stehen „in allen angebotenen Formaten zur freien Nutzung und Weiterverwendung“ zur Verfügung. Deep Links sind ausdrücklich erlaubt. Die Quellenangabe und der Hinweis auf den nicht amtlichen Charakter sollten beibehalten werden.

**Folge für die Architektur:** GII ist der einzige hier geprüfte Quellentyp, der für einen **automatisierten Import** ohne individuelle Sonderfreigabe geeignet ist – aber ausschließlich für Bundesrecht. Für das Schulgesetz BW ist GII nicht einschlägig. Ein GII-Adapter darf den XML-Bestand inkrementell und höflich abrufen; veröffentlichte Fassungen werden nicht überschrieben.

Belege:

- [Gesetze im Internet](https://www.gesetze-im-internet.de/)
- [Hinweise zu Formaten, XML und Weiterverwendung](https://www.gesetze-im-internet.de/hinweise.html)
- [GII-Inhaltsverzeichnis](https://www.gesetze-im-internet.de/gii-toc.xml)
- [GII-DTD](https://www.gesetze-im-internet.de/dtd/1.01/gii-norm.dtd)
- [Verkündungsplattform des Bundes](https://www.recht.bund.de/)

### 2.4 PARLIS Baden-Württemberg

**Anbieter:** Landtag von Baden-Württemberg.  
**Inhalt:** parlamentarische Vorgänge, Drucksachen und Plenarprotokolle ab der 9. Wahlperiode (1984). Dazu gehören Gesetzentwürfe, Beschlussempfehlungen, Änderungsanträge, Gesetzesbeschlüsse und Plenarprotokolle.  
**Formate:** HTML-Suche und PDF-Dokumente. Die Weboberfläche liefert intern JSON-/HTML-Fragmente; eine dokumentierte öffentliche API ist nicht bekannt. Das bestehende Importskript `scripts/fetch_parlis_vorgaenge.py` beschreibt genau diese undocumented UI-Aufrufe und lädt bewusst **keine PDFs**, weil die Dokumente hinter einer Enodia-Proof-of-Work-Prüfung liegen.
**Identifier:** `legislature`, `vorgangs_id` (z. B. `V-...`), `dokumentnummer_intern`, `drucksache` (z. B. `17/9653`), Dokumentart und PDF-/Dokument-URL. Das bestehende Datenmodell verwendet den zusammengesetzten Schlüssel `(legislature, vorgangs_id)`. Ein amtlicher, dauerhafter Norm- oder Dokumentidentifier ist daraus nicht ableitbar.
**Nutzung:** Die Website-Regelung im Impressum erlaubt Herunterladen und Ausdrucken ausschließlich für den persönlichen Gebrauch; darüber hinausgehende Nutzungen bedürfen der schriftlichen Genehmigung. Für Drucksachen und Plenarprotokolle gilt zusätzlich die Sonderregel für amtliche Werke: Sie sind nach § 5 Abs. 2 UrhG nicht urheberrechtlich geschützt, unterliegen aber dem Änderungsverbot und dem Gebot der Quellenangabe. Daraus folgt keine Freigabe für systematische oder automatisierte Übernahme; diese ist gesondert zu klären. Eine fehlende oder nicht einschlägige `robots.txt` ist keine Erlaubnis.
**Bestehende Projektlage:** `parlis_proceedings` enthält bereits Metadaten und Links, aber keinen Volltext. `law_proceedings` verknüpft Gesetze mit Vorgängen. Diese vorhandene, metadatenbasierte Nutzung ist von einer neuen Massenübernahme zu unterscheiden.

**Folge für die Architektur:** PARLIS bleibt im Pilot **link- und metadatenbasiert**. Der bestehende Import wird nicht erweitert, insbesondere nicht um PDF-Downloads, Proof-of-Work-Umgehung oder höhere Parallelität. Eine Ausweitung auf Volltexte oder systematische Metadatenübernahme benötigt eine schriftliche Freigabe des Landtags.

Belege:

- [PARLIS Baden-Württemberg](https://parlis.landtag-bw.de/)
- [Parlamentsdokumentation des Landtags](https://www.landtag-bw.de/de/dokumente/parlamentsdokumentation)
- [Impressum des Landtags](https://www.landtag-bw.de/de/besucher/impressum)
- [Beteiligungsportal: Schulgesetz, Beratung und Beschluss](https://beteiligungsportal.baden-wuerttemberg.de/de/mitmachen/lp-17/schulgesetz-1/beratung-und-beschluss)

### 2.5 Vergleichsmatrix

| Quelle | Rechtscharakter | Formate | Dokumentierte API | Historie | Automatisierung |
| --- | --- | --- | --- | --- | --- |
| Landesrecht BW | konsolidiert, nicht amtlich | HTML, PDF, Permalink | nein | ab 2010, plus Zukunftsfassungen | **nein** (robots/ Terms) |
| Digitales Gesetzblatt BW | amtliche Verkündung | HTML-Metadaten, PDF, SHA-256 | nein | nur ab 2024 | **nein** ohne Freigabe |
| Gesetze im Internet | konsolidiert, nicht amtlich | HTML, PDF, EPUB, XML, TOC | XML/TOC dokumentiert | nur aktuell | **ja**, Bundesrecht |
| PARLIS BW | Entwürfe/Materialien, kein geltendes Recht | HTML, PDF | nein (undocumented UI) | ab 1984 | **nein** ohne Freigabe |

## 3. Amtliche Verkündung, konsolidierter Text und Entwurf

Diese Unterscheidung muss im Datenmodell und in der Oberfläche sichtbar bleiben. Sie ist keine redaktionelle Feinheit, sondern entscheidet über die rechtliche Aussage.

| Art | Beispiel | Rechtswirkung | Zulässige Verwendung |
| --- | --- | --- | --- |
| Amtliche Verkündung | `GBl. 2025 Nr. 148` | maßgeblicher verkündeter Wortlaut | als Beleg speichern/verlinken; Zitat mit Fundstelle |
| Konsolidierte Fassung | Landesrecht BW, Gesamtausgabe SchG | Lesefassung, nicht amtlich | als Orientierung; immer als konsolidiert kennzeichnen |
| Änderungsgesetz | Art. 1 des Gesetzes vom 16.12.2025 | ändert einzelne Vorschriften | nicht als vollständigen Gesetzestext ausgeben |
| Zukunftsfassung | bereits beschlossen, noch nicht in Kraft | noch keine geltende Rechtslage | als `future` führen, nicht als `in_kraft` |
| Gesetzentwurf | Drucksache 17/9653 | kein Gesetz | als Entwurf und Beziehung `draft_for` führen |
| Beschlussempfehlung/Antrag | 17/9877, 17/10025 | Verfahrensmaterial | nur als Kontext, nie als Normtext |
| Plenarprotokoll | 17/135, 17/137 | Debatte/Beschlussnachweis | als Kontext und Verlauf |

**Konsequenz:** Ein konsolidierter Text darf nie automatisch den Status „amtlich“ erhalten. Ein Entwurf darf nie in `legal_versions` als geltende Fassung erscheinen. Ein Änderungsgesetz darf nicht ohne redaktionelle Konsolidierung als Volltext eines Stammgesetzes gespeichert werden.

## 4. Identifier und Versionen

### 4.1 Was stabil ist – und was nicht

- **Landesrecht BW:** Permalinks und Dokument-IDs sind für Verlinkung und Zitat brauchbar, aber portal-/juris-spezifisch. `jlr-...`-IDs und die `oi`-/Session-Parameter sind keine amtlichen Norm-IDs. Für die eigene Datenbank wird ein lokaler `canonical_key` benötigt; die Portal-ID bleibt als externe Referenz erhalten.
- **Digitales Gesetzblatt:** `detail/<jahr>-<nummer>` ist die beste stabile Adresse. PDF-Download-Tokens sind flüchtig. Die SHA-256-Prüfsumme identifiziert das Artefakt, nicht die Norm.
- **Gesetze im Internet:** `jurabk`, `enbez`, `doknr`, `standangabe` und `builddate` sind brauchbare Quellfelder. `doknr` ist norm-/dokumentbezogen und versionsnah, nicht der Identifier eines abstrakten Gesetzeswerks. `gii-toc.xml` ist ein Inhaltsverzeichnis, kein Versionierungsnachweis.
- **PARLIS:** `(legislature, vorgangs_id)` und `drucksache` sind die belastbaren Schlüssel. PDF-URLs sind Quellenadressen, keine Identifier. Ein `dokumentnummer_intern` ist hilfreich, aber nicht als amtliche Norm-ID zu behandeln.
- **ELI/URN:** Für die geprüften BW-Quellen wurde kein verlässlicher, amtlich dokumentierter ELI-/URN-Identifier gefunden. Er wird deshalb nicht erfunden. Das Modell lässt optionale `eli`-/`urn`-Felder zu, befüllt sie aber nur mit belegten Werten.

### 4.2 Gültigkeitsintervalle

Gesetze und einzelne Normen haben unterschiedliche Gültigkeitszeiträume. Das Schulgesetz zeigt das deutlich:

- Die Gesamtausgabe und einzelne Paragraphen sind getrennt datiert.
- § 41 SchG ist im Portalstand mit „gültig ab 04.02.2025, gültig bis 31.07.2028“ geführt.
- § 74 SchG ist ebenfalls mit einem eigenen Intervall geführt.
- § 2 SchG kann nach einer Änderung zu einem anderen Zeitpunkt in Kraft treten als § 4a oder § 5.
- Eine Änderung kann bereits beschlossen, aber erst später gültig sein.

Deshalb werden **zwei Ebenen** gespeichert:

1. `legal_versions.valid_from`/`valid_to` für die Fassung als Ganzes.
2. `legal_provisions.valid_from`/`valid_to` für die einzelne Norm, soweit die Quelle das ausweist.

Intervalle werden halboffen modelliert: `[valid_from, valid_to)`. `valid_to = NULL` bedeutet „offen“. Ein Datum ist nicht dasselbe wie ein Zeitstempel; für Rechtswirkung wird `Europe/Berlin` verwendet. Ausgabe-, Verkündungs-, Inkrafttretens- und Erfassungsdatum bleiben getrennte Felder.

### 4.3 Keine automatische Konsolidierung

Amtliche Änderungsgesetze enthalten häufig nur Änderungsbefehle. Aus ihnen lässt sich ohne redaktionelle Entscheidung kein vollständiger konsolidierter Text erzeugen. Die Pipeline darf daher:

- Änderungsbefehle als **amtliche Verkündung** speichern,
- den geänderten konsolidierten Text nur aus einer **konsolidierten Quelle** übernehmen,
- andernfalls den Zustand „Konsolidierung ausstehend“ ausweisen.

Eine automatische Textzusammenführung wäre eine fachliche Rechtsanwendung und ist nicht Teil dieser Architektur.

## 5. Quellunabhängige Importarchitektur

### 5.1 Grundsätze

1. **Adapter kapseln Quellen, nicht Fachlogik.** Der Kern kennt nur normalisierte Dokumente und Versionen.
2. **Raw first.** Jeder Abruf/Upload wird als unveränderliches Artefakt mit Hash, URL, Zeitpunkt, Medientyp und Nutzungsstand gespeichert.
3. **Fail closed.** Wenn Nutzungsfreigabe, robots-Prüfung oder Quelleigenschaft fehlen, wird nicht abgerufen.
4. **Keine stillen Überschreibungen.** Eine neue Fassung entsteht als neue Version; veröffentlichte Versionen bleiben unverändert.
5. **Menschliche Freigabe für Rechtswirkung.** Automatische Extraktion darf Vorschläge machen, aber nicht selbst über `in_kraft`, `valid_from` oder die Amtlichkeit entscheiden.
6. **Provenienz gewinnt.** Jede Aussage in der Oberfläche muss auf Quelle, Version und Dokumentart zurückführbar sein.
7. **Mandantentrennung.** Der öffentliche Rechtsbestand ist global; Zuordnungen, Notizen und Bewertungen bleiben mandantenbezogen.

### 5.2 Vorgeschlagenes Datenmodell

Das folgende Modell ist ein **Vorschlag für eine spätere Migration**, nicht umgesetzt. Es ergänzt den bestehenden mandantenbezogenen Katalog `laws`; es ersetzt ihn nicht.

#### `legal_sources`

Globale Quellenregistrierung.

| Feld | Zweck |
| --- | --- |
| `id`, `source_key` | z. B. `bw-landesrecht`, `bw-gesetzblatt`, `gii`, `parlis` |
| `provider`, `base_url`, `terms_url` | Anbieter und Nutzungsgrundlage |
| `automation_class` | `allowed`, `permission_required`, `manual_only` |
| `terms_reviewed_at`, `terms_review_note` | dokumentierte Freigabeprüfung |
| `robots_status`, `last_checked_at` | technischer Zugriffsstatus, keine Rechtsfreigabe |
| `formats`, `history_scope`, `identifier_schemes` | Fähigkeiten und Grenzen |
| `attribution_text` | Quellenangabe für die Oberfläche |

#### `legal_works`

Abstraktes Gesetzeswerk, global und mandantenunabhängig.

| Feld | Zweck |
| --- | --- |
| `id`, `canonical_key` | z. B. `de-bw/schg/1983-08-01` |
| `jurisdiction`, `title`, `short_title`, `official_abbreviation` | Grunddaten |
| `gliederungsnummer`, `eli`, `urn` | nur belegte Werte; keine erfundenen IDs |
| `base_official_reference` | z. B. `GBl. 1983, 397` |
| `created_at`, `updated_at` | technische Metadaten |

`legal_works` ist **nicht** tenant-spezifisch. Ein Büro kann dasselbe Werk nutzen, ohne dass Titel oder Normtext dupliziert werden.

#### `legal_versions`

Eine konkrete Fassung oder ein konkretes Dokument.

| Feld | Zweck |
| --- | --- |
| `id`, `work_id`, `source_id` | Zuordnung |
| `version_kind` | `official_promulgation`, `consolidated`, `parliamentary_draft`, `amendment` |
| `status` | `draft`, `future`, `in_force`, `repealed`, `unknown` |
| `valid_from`, `valid_to` | Gültigkeit der Fassung; `valid_to` exklusiv |
| `promulgated_on`, `published_on`, `retrieved_at` | getrennte Zeitachsen |
| `official_reference` | z. B. `GBl. 2025 Nr. 148` |
| `source_document_id`, `source_url` | externe Referenz, keine interne ID |
| `artifact_id` | Rohdokument/PDF/XML |
| `content_hash` | SHA-256 des normalisierten Inhalts |
| `review_status`, `reviewed_by`, `reviewed_at` | menschliche Freigabe |
| `notes` | offene Fragen, Konsolidierungsstatus |

#### `legal_provisions`

Einzelne Normen einer Fassung.

| Feld | Zweck |
| --- | --- |
| `id`, `version_id`, `parent_id` | Hierarchie |
| `path`, `enbez`, `heading`, `ordinal` | z. B. `§ 41`, `Art. 1`, `1. Teil` |
| `text`, `text_format` | normalisierter Text, nicht HTML aus Fremdquellen |
| `source_norm_id` | z. B. GII-`doknr`, falls vorhanden |
| `valid_from`, `valid_to` | normative Gültigkeit, soweit ausgewiesen |
| `content_hash` | Änderungsvergleich |

#### `legal_relations`

Beziehungen zwischen Fassungen und Dokumenten:

- `amends` – Änderungsgesetz ändert Werk/Fassung.
- `consolidates` – konsolidierte Fassung führt Änderungen zusammen.
- `supersedes` – neue Fassung löst alte ab.
- `draft_for` – Entwurf betrifft ein Werk.
- `promulgated_as` – Entwurf mündet in eine amtliche Verkündung.
- `parlis_context` – Drucksache/Protokoll als Verfahrenskontext.

#### `legal_artifacts`, `legal_import_runs`, `legal_import_findings`

- `legal_artifacts`: Rohbytes, Medientyp, SHA-256, Größe, Storage-Pfad, Quell-URL, Abrufzeit, Nutzungsstand.
- `legal_import_runs`: Quelle, Modus (`manual`, `scheduled`, `dry_run`), Beginn/Ende, Ergebnis, Anzahl Versionen, Fehler.
- `legal_import_findings`: Konflikte, fehlende Intervalle, Hash-Abweichungen, unklare Inkrafttretensdaten, fehlende Freigaben, Prüfaufgaben.

#### Anbindung an das bestehende Modell

- `laws` bleibt der **mandantenbezogene Katalog** für die Wissensverknüpfung.
- Später erhält `laws` optional `legal_work_id` als Verweis auf das globale Werk. Das ist eine additive Änderung, keine Duplizierung von Normtexten.
- `parlis_proceedings` bleibt die bestehende Metadatenquelle für parlamentarische Vorgänge.
- Eine neue Verknüpfung `legal_parlis_links` (oder eine Erweiterung der bestehenden Beziehungen) verbindet Vorgang und Werk/Fassung, ohne PARLIS-Daten zu kopieren.

### 5.3 Adaptervertrag

Der Kern darf keine Quellenkenntnis enthalten. Jeder Adapter implementiert denselben Vertrag; die Quellenbesonderheit bleibt im Adapter und in seiner Policy.

```ts
type AutomationClass = "allowed" | "permission_required" | "manual_only";
type VersionKind =
  | "official_promulgation"
  | "consolidated"
  | "parliamentary_draft"
  | "amendment";

interface LegalSourceCapabilities {
  automation: AutomationClass;
  formats: Array<"xml" | "html" | "pdf" | "json">;
  history: "none" | "current" | "since-2010" | "gazette-since-2024";
  supportsBulk: boolean;
  identifiers: string[];
}

interface LegalSourceAdapter {
  readonly sourceKey: string;
  readonly capabilities: LegalSourceCapabilities;

  /** Nur bei freigegebener Automatisierung; sonst wirft der Policy-Gate. */
  discover(input: DiscoveryInput): Promise<SourceReference[]>;

  /** Rohartefakt; keine fachliche Interpretation. */
  acquire(ref: SourceReference): Promise<RawArtifact>;

  /** Reine Parsing-Funktion ohne Netzwerkzugriff. */
  parse(artifact: RawArtifact): Promise<ParsedDocument>;

  /** Quellenunabhängige Normalisierung. */
  normalize(parsed: ParsedDocument): Promise<LegalVersionCandidate>;

  /** Struktur-, Datums- und Pflichtfeldprüfung; keine Rechtsentscheidung. */
  validate(candidate: LegalVersionCandidate): Promise<ValidationResult>;
}
```

**Policy-Gate vor jedem Netzwerkzugriff:**

```ts
interface SourcePolicy {
  sourceKey: string;
  automation: AutomationClass;
  termsReviewedAt: string | null;
  robotsAllows: boolean;
  allowedHosts: string[];
  rateLimit: { requestsPerMinute: number; concurrency: number };
  permissionReference?: string;
}
```

Der Orchestrator ruft `discover`/`acquire` nur auf, wenn `automation === "allowed"`, die Nutzungsprüfung dokumentiert ist und die Quelle nicht durch robots oder eine fehlende Freigabe gesperrt ist. Bei `permission_required` und `manual_only` werden ausschließlich manuell bereitgestellte Artefakte oder Links verarbeitet.

### 5.4 Pipeline

```text
Policy-Gate
  → Discover (nur freigegeben)
  → Acquire (Raw Artifact + Hash + HTTP-Metadaten)
  → Parse (quellenspezifisch, rein)
  → Normalize (Work, Version, Provisions, Relations)
  → Validate (Schema, Intervalle, Identifier, Pflichtfelder)
  → Diff (neue/geänderte/fehlende Versionen)
  → Human Review (Amtlichkeit, Inkrafttreten, Konsolidierung)
  → Publish (immutable Version)
  → Link (laws, PARLIS, Wissensbezüge)
  → Report (ImportRun + Findings)
```

Eigenschaften:

- **Idempotenz:** `source_key + source_document_id + content_hash` verhindert Doppelimporte.
- **Keine Mutation:** Ein veröffentlichter Normtext wird nicht überschrieben. Ändert sich der Hash, entsteht eine neue Version mit neuer `valid_from`.
- **Dry Run:** Jeder Lauf kann zunächst nur Findings und einen Diff erzeugen.
- **Teilfehler:** Ein fehlerhaftes Dokument bricht nicht den gesamten Lauf ab; der ImportRun sammelt Findings.
- **Keine automatische Verknüpfung:** Ein neues Gesetz wird nicht automatisch einem Wissenseintrag zugeordnet. Verknüpfungen bleiben ein menschlicher oder regelbasierter, prüfbarer Schritt.

### 5.5 Quellenspezifische Adapter

| Adapter | Automatisierung | Aufgabe | Grenze |
| --- | --- | --- | --- |
| `GiiXmlAdapter` | `allowed` | TOC laden, `xml.zip` je Werk abrufen, XML parsen, Normen und `doknr` normalisieren | nur Bundesrecht; keine Historie; nicht amtlich |
| `BwLandesrechtLinkAdapter` | `manual_only` | Permalink und Metadaten manuell erfassen; Link für die Akte bereitstellen | kein automatischer Abruf; keine Volltextkopie ohne Freigabe |
| `BwLandesrechtPermissionAdapter` | `permission_required` | nach schriftlicher Freigabe: konsolidierte Fassung und Historie abrufen | Freigabe, Rate-Limits und Lizenz müssen dokumentiert sein |
| `BwGesetzblattManualAdapter` | `manual_only` | einzelne amtliche PDFs mit SHA-256, Fundstelle und Verkündungsdatum erfassen | kein Crawl, keine Massen-PDFs |
| `ParlisLinkAdapter` | `manual_only` | vorhandene `parlis_proceedings`-Metadaten und Links nutzen | keine PDFs, kein Proof-of-Work-Bypass, keine Massenübernahme |
| `ParlisPermissionAdapter` | `permission_required` | nach Freigabe: zulässige Metadaten und Dokumente | nur im vereinbarten Umfang |

Der bestehende PARLIS-Import bleibt technisch bestehen, wird aber nicht als Vorbild für neue Quellen erweitert. Insbesondere der Browser-User-Agent und die undocumented UI-Aufrufe sind **keine** Nutzungsfreigabe.

### 5.6 Konflikt- und Versionsregeln

1. **Amtliche Verkündung vor konsolidierter Fassung**, wenn es um die Rechtswirkung geht.
2. **Konsolidierte Fassung vor Änderungsbefehl**, wenn ein lesbarer Volltext benötigt wird.
3. **Entwurf nie vor amtlicher Fassung**, wenn `status = in_force` gefragt ist.
4. Bei gleichem Werk und gleicher `valid_from`, aber unterschiedlichem Inhalt: **Finding** „Quellenkonflikt“, keine automatische Auswahl.
5. Bei fehlender `valid_to`: offenes Intervall, aber kein automatisches „ewig gültig“.
6. Bei Überlappung oder Lücke: Finding; die Veröffentlichung der neuen Version ist erst nach Prüfung zulässig.
7. Bei Hash-Abweichung derselben Quelle: neue Version, nicht stilles Update.
8. Bei fehlendem Inkrafttretensdatum: `status = unknown`; keine Ableitung aus dem Verkündungsdatum.

### 5.7 Mandantentrennung und Sicherheit

- `legal_*` ist ein **globaler, öffentlicher Referenzbestand**. Er enthält keine mandantenbezogenen Notizen oder Bewertungen.
- `laws`, `knowledge_law_links`, `law_proceedings` und künftige Verknüpfungen bleiben mandantenbezogen und RLS-geschützt.
- Import und Veröffentlichung sind administrative Vorgänge; normale Büromitglieder lesen nur.
- Rohartefakte liegen in einem privaten Bucket; der Zugriff ist auf den Importdienst beschränkt.
- Jede Veröffentlichung erzeugt eine unveränderliche Revision mit Akteur, Zeitpunkt und Quelle.
- Es werden keine personenbezogenen Daten aus Gesetzgebungsmaterial importiert; PARLIS-Metadaten bleiben auf das fachlich Erforderliche begrenzt.
- Ein Lösch-/Takedown-Pfad muss eine Quelle und alle abhängigen Veröffentlichungen sperren können, ohne mandantenbezogene Wissensdaten zu löschen.

## 6. Pilotgesetz: Schulgesetz Baden-Württemberg

### 6.1 Stammdaten

| Feld | Wert |
| --- | --- |
| Titel | Schulgesetz für Baden-Württemberg |
| Abkürzung | SchG |
| Fassung | in der Fassung vom 1. August 1983 |
| Ursprüngliche Fundstelle | GBl. 1983, 397; K.u.U. 1983, 584 |
| Gliederungsnummer | 2200 |
| Letzte berücksichtigte Änderung | Gesetz vom 16. Dezember 2025, GBl. 2025 Nr. 148 |
| Vorgeschlagener `canonical_key` | `de-bw/schg/1983-08-01` |

Die amtliche Abkürzung wird in verschiedenen Quellen als `SchG` oder `SchulG` geführt. Für den Katalog wird `SchG` als Primärwert verwendet; `SchulG` bleibt als alternativer Suchbegriff erhalten. Die Gliederungsnummer 2200 ist ein wichtiger fachlicher Identifier, aber kein Ersatz für die Fundstelle.

### 6.2 Belegte Dokumentkette

| Datum | Dokument | Bedeutung |
| --- | --- | --- |
| 01.08.1983 | Neufassung, GBl. 1983, 397 | Ausgangsfassung; auf dem digitalen Gesetzblatt nicht verfügbar |
| 29.01.2025 | Gesetz zur Änderung des Schulgesetzes, GBl. 2025 Nr. 6 | Änderung; u. a. Grundschule/Juniorklasse |
| 14.10.2025 | Drucksache 17/9653 | Gesetzentwurf der Landesregierung |
| 20.11.2025 | Drucksache 17/9877 | Beschlussempfehlung und Bericht |
| 09./10.12.2025 | Drucksache 17/10025 | Änderungs- und Entschließungsanträge |
| 10.12.2025 | Drucksache 17/10033 | Gesetzesbeschluss des Landtags |
| 13.11.2025 | Plenarprotokoll 17/135 | erste Beratung |
| 10.12.2025 | Plenarprotokoll 17/137 | zweite Beratung |
| 16.12.2025 | Gesetz zur Änderung schulgesetzlicher Regelungen | Ausfertigung |
| 19.12.2025 | GBl. 2025 Nr. 148 | amtliche Verkündung |
| 2026 | konsolidierte Gesamtausgabe | aktuelle Lesefassung; nicht amtlich |

Die SHA-256-Prüfsumme der amtlichen PDF-Ausgabe `GBl. 2025 Nr. 148` wird auf der Detailseite mit  
`593072bf3343f6c718d69f5dfd4ac08b8958d04dcb7b0c3facf16ac5bce6e4e5`  
angegeben. Sie ist ein Integritätsnachweis für dieses PDF, keine Norm-ID.

### 6.3 Versionen und Gültigkeit im Pilot

Der Pilot führt mindestens diese logischen Versionen:

1. **Ursprungsfassung 1983-08-01** – Metadaten und Fundstelle; kein digitales Volltextartefakt, solange kein amtliches Digitalisat vorliegt.
2. **Konsolidierte Fassung 2026** – Lesefassung aus Landesrecht BW ([aktuelle Gesamtausgabe](https://www.landesrecht-bw.de/jportal/?quelle=jlink&query=SchulG+BW&psml=bsbawueprod.psml&max=true&aiz=true)). Die auf dem Portal basierende Gesamtausgabe nennt im geprüften Stand den Gültigkeitszeitraum 01.08.2026–31.07.2027; einzelne Normen haben abweichende Intervalle. Die Fassung wird als `consolidated`, nicht als `official_promulgation` gespeichert.
3. **Amtliche Änderung 2025-12-19** – `GBl. 2025 Nr. 148`, Gesetz vom 16.12.2025, mit PDF und Prüfsumme. Sie wird als `official_promulgation`/`amendment` gespeichert.
4. **Entwurf 2025-10-14** – Drucksache 17/9653, verknüpft über `draft_for`. Kein `in_force`, keine Normwirkung.
5. **Verfahrenskontext** – 17/9877, 17/10025, 17/10033, 17/135, 17/137 als `parlis_context`.

Wichtig: Das Schulgesetz ist ein gutes Pilotbeispiel, weil es die drei Ebenen und die zeitliche Verschiebung zeigt. § 2 kann ab 20.12.2025 gelten, § 4a oder § 5 erst ab 01.08.2026; § 41 und § 74 haben eigene Intervalle bis 31.07.2028. Eine einzelne `valid_from` für „das Schulgesetz“ wäre falsch.

### 6.4 Pilotablauf ohne Massenübernahme

**Phase P0 – Nur Metadaten und Links**

- `legal_works`-Datensatz für SchG anlegen.
- Amtliche Fundstelle, Gliederungsnummer, Portal-Permalink und GBl.-Detailseite erfassen.
- `legal_versions` für Ursprung, konsolidierte Fassung, Änderung und Entwurf anlegen; keine Volltexte.
- Vorhandene `laws`-Einträge eines Büros optional über `legal_work_id` verknüpfen.
- PARLIS-Vorgänge über die bestehende `parlis_proceedings`-/`law_proceedings`-Struktur verlinken; keine PDFs herunterladen.

**Phase P1 – Manuell freigegebene Artefakte**

- Einzelne amtliche PDFs (z. B. GBl. 2025 Nr. 148) manuell importieren, SHA-256 prüfen, Fundstelle und Verkündungsdatum erfassen.
- Konsolidierte Fassung nur nach Freigabe durch Landesrecht BW/juris übernehmen.
- Jede Übernahme im `ImportRun` und in `legal_import_findings` dokumentieren.

**Phase P2 – Automatisierung nach Freigabe**

- `BwLandesrechtPermissionAdapter` mit vereinbarten Rate-Limits und Nutzungsbedingungen.
- `ParlisPermissionAdapter` nur für den schriftlich vereinbarten Umfang.
- `GiiXmlAdapter` unabhängig davon für Bundesrecht; nicht für SchG.

### 6.5 Abnahmekriterien für den Piloten

- [ ] Werk, Fassung und Entwurf sind eindeutig getrennt.
- [ ] Jede Version hat Quelle, Dokumentart, Fundstelle und Hash.
- [ ] `valid_from`/`valid_to` sind halboffen und überlappen nicht ungeprüft.
- [ ] Ein Entwurf kann niemals als `in_force` veröffentlicht werden.
- [ ] Eine amtliche Verkündung ist gegenüber der konsolidierten Fassung als maßgeblich markiert.
- [ ] Die Oberfläche kann „amtlich“, „konsolidiert“ und „Entwurf“ sichtbar unterscheiden.
- [ ] Ein Import ohne Nutzungsfreigabe wird vom Policy-Gate abgelehnt.
- [ ] Ein fehlendes oder abweichendes PDF-Hash erzeugt ein Finding, keine Veröffentlichung.
- [ ] PARLIS-Links öffnen das Original; es wird kein PDF-Inhalt in die Anwendung kopiert.
- [ ] Mandantenbezogene Verknüpfungen bleiben von globalen Rechtsdaten getrennt.

## 7. Rechtliche und operative Leitplanken

### 7.1 Zugriffsregeln

- **Landesrecht BW:** kein automatisierter Abruf ohne schriftliche Freigabe. Keine Umgehung der robots-Sperre, keine User-Agent-Tarnung, keine internen AJAX-Endpunkte als „API“ behandeln.
- **Digitales Gesetzblatt:** einzelne freigegebene PDFs manuell beziehen; kein Crawler, keine Massen-Spiegelung. Die SHA-256-Prüfsumme protokollieren.
- **Gesetze im Internet:** XML/TOC dürfen automatisiert genutzt werden; Rate-Limits, Conditional GET und Quellenangabe einhalten. Nur Bundesrecht.
- **PARLIS:** keine PDF-Downloads hinter der Enodia-Prüfung, keine Proof-of-Work-Umgehung, keine Erhöhung der Parallelität des bestehenden Skripts. Metadaten nur im freigegebenen Umfang.
- **Dritte Archive** (z. B. GitHub-Snapshots von GII): nur nach Prüfung von Lizenz, Abdeckung und Wartung; sie sind keine amtlichen Quellen.

### 7.2 Rechtsprüfung vor Produktivbetrieb

Vor einer Veröffentlichung sind mindestens zu klären:

- Umfang der Erlaubnis für konsolidierte Texte und historische Fassungen von Landesrecht BW/juris.
- Zulässigkeit der Speicherung und Anzeige von PDFs aus dem Gesetzblatt.
- Zulässigkeit der PARLIS-Metadaten- und Linknutzung; ob die Sonderregel für amtliche Werke (§ 5 Abs. 2 UrhG) die beabsichtigte Nutzung trägt; Umgang mit dem bestehenden Importskript.
- Ob und in welchem Umfang Normtexte nach § 5 UrhG frei weiterverwendet werden dürfen, und welche Rechte an redaktionellen Zusätzen, Tabellen und Grafiken bestehen.
- Aufbewahrung, Löschung und Takedown-Verfahren für Rohartefakte.

Dieses Dokument ist eine technische und organisatorische Analyse, keine Rechtsberatung.

### 7.3 Betrieb

- Getrennte Cron-Läufe je Quelle; keine gemeinsame „Massenimport“-Pipeline ohne Policy-Gate.
- Default: `dry_run = true` für neue Quellen.
- Monitoring für HTTP-Status, Hash-Abweichungen, neue Versionen, fehlende Intervalle und Freigabeablauf.
- Jede Quelle hat einen Verantwortlichen und ein Prüfdatum für die Nutzungsbedingungen.
- Quellenausfall führt zu „veraltet“, nicht zu „gelöscht“ oder „automatisch aktuell“.

## 8. Empfohlene Umsetzungsreihenfolge

1. **Diese Analyse und Freigaben:** Quellen- und Rechtsprüfung abschließen; keine Produktivübernahme.
2. **Globales Rechtsmodell:** `legal_works`, `legal_versions`, `legal_provisions`, `legal_artifacts` und Relations additiv entwerfen; noch keine Migration.
3. **Manueller Schulgesetz-Pilot:** Metadaten, Links, amtliches PDF, Draft-Verknüpfung; UI-Kennzeichnung und Dry-Run.
4. **GII-Adapter für Bundesrecht:** XML/TOC, inkrementell, mit Hash und Quellenangabe. Nicht für Landesrecht.
5. **BW-Freigabe:** nach schriftlicher Erlaubnis Adapter für konsolidierte/historische Fassungen; danach kontrollierter Import.
6. **PARLIS-Freigabe:** vorhandene Metadatennutzung legal bestätigen; keine PDF-Massenübernahme.
7. **Produktivbetrieb:** erst nach bestandener Rechts-, Sicherheits- und Datenqualitätsprüfung.

## 9. Offene Entscheidungen

1. Wird der Schulgesetz-Pilot zunächst ausschließlich link-/metadatenbasiert umgesetzt, oder wird eine Freigabe für Volltexte abgewartet?
2. Sollen konsolidierte Fassungen überhaupt gespeichert oder nur verlinkt werden?
3. Wie wird der Ursprung 1983 ohne digitales amtliches Dokument nachgewiesen: Papierarchiv, Bibliothek oder amtliche Digitalisierung?
4. Welche Quelle ist für die konsolidierte Historie maßgeblich, wenn Portalstand und amtliche Änderung zeitlich auseinanderfallen?
5. Wie werden Änderungsbefehle ohne Volltextkonsolidierung in der Oberfläche kenntlich gemacht?
6. Wird `laws.legal_work_id` additiv eingeführt, und wie werden bestehende Katalogduplikate zugeordnet?
7. Welche Aufbewahrungsfrist gilt für Roh-PDFs und XML-Artefakte?
8. Wie wird ein Quellen-Widerruf technisch und vertraglich umgesetzt?

## 10. Quellen und Abrufstand

Alle Quellen wurden am **2. Dezember 2026** geprüft. Die folgenden Angaben sind keine Rechtsberatung; Nutzungsbedingungen können sich ändern.

- Landesrecht BW, Rechts- und Verwaltungsvorschriften: <https://www.landesrecht-bw.de/jportal/portal/page/fshelp.psml?cmsuri=%2Ftechnik%2Fde%2Fbsbw%2Frechts_und_verwaltungsvorschriften_bw.jsp>
- Landesrecht BW, Hilfe Dokumentausgabe/Permalinks: <https://www.landesrecht-bw.de/jportal/portal/page/fshelp.psml?cmsuri=%2Fhilfe%2Fde%2Fbs_bw_25%2Fdokumentausgabe_bsbw_1%2Fdokumentausgabe_bsbw.jsp>
- Landesrecht BW, Impressum: <https://www.landesrecht-bw.de/jportal/portal/page/fshelp.psml?cmsuri=%2Ftechnik%2Fde%2Fimpressum%2Fbsbwimpressum.jsp>
- Landesrecht BW, `robots.txt`: <https://www.landesrecht-bw.de/robots.txt>
- Schulgesetz BW, § 41 (Dokumentkopf/Gültigkeit): <https://www.landesrecht-bw.de/bsbw/document/jlr-SchulGBW1983V60P41>
- Schulgesetz BW, § 74 (Dokumentkopf/Gültigkeit): <https://www.landesrecht-bw.de/bsbw/document/jlr-SchulGBW1983V60P74>
- Kultusministerium BW, aktuelle Gesamtausgabe SchG: <https://km.baden-wuerttemberg.de/de/service/gesetze-und-verordnungen>
- Schulgesetz BW, aktuelle Gesamtausgabe (Portal): <https://www.landesrecht-bw.de/jportal/?quelle=jlink&query=SchulG+BW&psml=bsbawueprod.psml&max=true&aiz=true>
- Digitales Gesetzblatt BW: <https://www.baden-wuerttemberg.de/de/service/gesetze-und-verordnungen/gesetzblatt>
- Digitales Gesetzblatt BW, FAQ: <https://www.baden-wuerttemberg.de/de/service/gesetze-und-verordnungen/gesetzblatt/faqs>
- GBl. 2025 Nr. 148 (Schulgesetz-Änderung): <https://www.baden-wuerttemberg.de/de/service/gesetze-und-verordnungen/gesetzblatt/detail/2025-148>
- Gesetze im Internet: <https://www.gesetze-im-internet.de/>
- Gesetze im Internet, Hinweise/Formate/XML: <https://www.gesetze-im-internet.de/hinweise.html>
- Gesetze im Internet, TOC: <https://www.gesetze-im-internet.de/gii-toc.xml>
- Gesetze im Internet, DTD: <https://www.gesetze-im-internet.de/dtd/1.01/gii-norm.dtd>
- Gesetze im Internet, Impressum: <https://www.gesetze-im-internet.de/impressum.html>
- PARLIS BW: <https://parlis.landtag-bw.de/>
- Landtag BW, Parlamentsdokumentation: <https://www.landtag-bw.de/de/dokumente/parlamentsdokumentation>
- Landtag BW, Impressum: <https://www.landtag-bw.de/de/besucher/impressum>
- Beteiligungsportal, Schulgesetz 17. WP: <https://beteiligungsportal.baden-wuerttemberg.de/de/mitmachen/lp-17/schulgesetz-1/beratung-und-beschluss>
- KMK, Übersicht Schulgesetze: <https://www.kmk.org/dokumentation-statistik/rechtsvorschriften-lehrplaene/uebersicht-schulgesetze.html>
- Bestehende Projektgrundlage: `supabase/migrations/20261202460000_law_proceedings.sql`, `scripts/fetch_parlis_vorgaenge.py`, `src/features/parlis/`, `docs/legislative-memory.md`

## 11. Abgrenzung

Der ursprüngliche Analyseauftrag hat **keine** neue Tabelle, keinen Importadapter, keinen Netzwerkabruf und keine Massendatenübernahme umgesetzt. Die späteren Implementierungsaufträge haben den zentralen Rechtsbestand, den Importvertrag und den synthetischen SchG-Pilot ergänzt; sie haben **keine realen Volltexte** übernommen und keine Zugriffsbeschränkung umgangen. Es gilt weiterhin: keine Umgehung von Anmelde-, Proof-of-Work-, robots- oder sonstigen Zugriffsbeschränkungen.

Der nächste fachliche Schritt bleibt die Freigabeklärung für konkrete Volltexte. Der technische Stand ist unten dokumentiert.

## 12. Abschließende technische Integrationsprüfung (3. Dezember 2026)

Die Rechteprüfung ist unverändert: **Der reale Volltextimport bleibt blockiert.** Es wurden keine amtlichen Texte abgerufen, gespeichert oder gegen Originale abgeglichen. Der synthetische SchG-Pilot verwendet ausschließlich `usage_basis: synthetic-test-data`; er ist kein Nachweis für eine zulässige reale Quelle.

| Prüfpunkt | Nachweis | Ergebnis |
| --- | --- | --- |
| Import und Re-Import | `test:legal-corpus:db` und `test:law-links:db` (synthetische Fassungen) | bestanden |
| Historische Fassungen und Intervalle | `test:legal-corpus:db`, `reader.test.ts`, `LawTextReader.test.tsx` | bestanden (Datenbank/Logik) |
| Zukunft, Staffelung, Aufhebung, Umnummerierung | `test-legal-corpus.mjs`, `compare.test.ts` | bestanden (Datenbank/Logik) |
| Unvollständige Daten | `test-legal-corpus.mjs`, `compare.test.ts`, Reader-Tests | bestanden (Datenbank/Logik) |
| Reader, Inhaltsverzeichnis, Fassungsvergleich | 18 Reader-Tests, 9 Vergleichstests, 4 Vergleichskomponenten-Tests, `schgPilot.test.ts` | bestanden (Komponenten-/Datenebene) |
| Wissensbezüge und neue Fragen | `test:law-links:db`, `legislative_memory_selftest`, Komponenten-Tests | bestanden |
| Mandantentrennung und Schreibschutz | `test:laws:db`, `test:law-links:db`, `test:law-proceedings:db`, `test:knowledge:db`, `check:tenant-scope` | bestanden |

Tatsächlich ausgeführt und bestanden:

- `test:legal-corpus:db`, `test:law-links:db`, `test:laws:db`, `test:law-proceedings:db`, `test:knowledge:db`.
- `npx vitest run src/features/knowledge src/features/selftest`: 339 Tests in 60 Dateien.
- `npm run test:selftest`: 142 Tests in 29 Dateien.
- `npm run test:feature-catalog`: 111 Tests; `check:feature-catalog`, `audit:feature-catalog` und `check:selftest-coverage` bestanden.
- `npm run typecheck:selftest`, `npm run typecheck:app-selftest`, `npx tsc -p tsconfig.app.json --noEmit` und `npm run lint:knowledge` bestanden.
- `check:tenant-scope`, `check:supabase-rpc-types` und `check-migration-history` bestanden.
- `npm run typecheck:knowledge` scheitert weiterhin nur an den drei bekannten `tenant_id`-Fehlern in `useKnowledgeData.ts`, `useKnowledgeDocumentTopics.tsx` und `useTopics.tsx`; die Gesetzesbuch-Dateien sind typfehlerfrei.

Nicht ausgeführt:

- Kein Produktionsimport und kein Abgleich mit amtlichen Originalen; keine Nutzungsfreigabe, keine realen Volltexte.
- Kein angemeldeter Browser-Klicktest und kein Live-Lauf im Selbsttest-Center; die UI- und URL-Regeln sind nur über Komponenten-/Logiktests belegt.
- Keine echten parallelen Schreibvorgänge, keine visuelle Mobile-/Dark-Mode-Prüfung.
- Keine automatische Neubewertung von Wissen bei Rechtsänderungen und keine KI-Funktion; beides ist ausdrücklich nicht implementiert.

Die bestandenen Prüfungen belegen den technischen Datenpfad mit synthetischen Daten, nicht die rechtliche Richtigkeit oder Vollständigkeit einer realen SchG-Fassung.


## 13. Umsetzungsstand der universellen Importarchitektur (3. Dezember 2026)

Die in Abschnitt 5 beschriebene Architektur ist für den technischen Datenpfad
umgesetzt. Sie ersetzt die dortigen Vorschlagsnamen durch das bestehende
Datenmodell (`legal_acts`, `legal_act_versions`, `legal_provisions`,
`legal_provision_versions`) und ergänzt es rückwärtskompatibel.

| Baustein | Stand |
| --- | --- |
| Formatadapter | XML (GII, Akoma Ntoso), HTML, PDF, TXT/Markdown, JSON, DOCX, ZIP |
| Quellenregister | acht Quellen in Code und Tabelle `legal_sources` |
| GII | erster aktiver Spezialadapter (XML, HTML, PDF); nur Bundesrecht, nicht amtlich |
| Landesrecht BW | `blocked`; kein Abruf ohne schriftliche Freigabe |
| Gesetzblatt BW | `manual_only`; einzelne amtliche PDFs |
| recht.bund.de, EUR-Lex | `prepared`; nur manueller Import |
| Kommunale Quellen | `manual_only`; kein pauschaler Adapter |
| Allgemeine Webseite | nur mit ausdrücklicher Bestätigung und robots-Prüfung |
| Manuelle Datei/Text | Upload und eingefügter Text, inklusive Archive |
| Serverabruf | Edge Function `legal-source-fetch` mit SSRF-, DNS-, Redirect- und robots-Schutz |
| Datenmodell | `international`, `amendment`, `act_type`, `language`, `legal_source_documents` |
| Automatisierung | keine Jobs, kein Polling, keine automatische Veröffentlichung |

Die Nutzungsbewertung aus Abschnitt 2 bleibt maßgeblich: Ein aktiver Adapter
ist keine rechtliche Freigabe. Für Landesrecht BW und PARLIS wurde nichts
abgerufen. Der GII-Adapter ist implementiert, aber nicht gegen einen echten
Live-Abruf getestet.

Ausführliche Dokumentation: [`docs/universal-legal-import.md`](./universal-legal-import.md).
