# Schulgesetz Baden-Württemberg – vorbereiteter Pilotimport

**Stand:** 3. Dezember 2026  
**Status:** **Realer Volltextimport blockiert.** Vorbereitet ist ausschließlich ein synthetisches Pilotpaket für Technik und Reader. Es wurden keine amtlichen Volltexte abgerufen, gespeichert oder importiert.

## 1. Ergebnis

Für das Schulgesetz Baden-Württemberg liegt keine Quelle vor, deren Nutzung für den vorgesehenen Anwendungszweck geklärt ist. Deshalb gilt der Fallback aus der Aufgabenstellung:

- keine realen Gesetzestexte,
- keine erfundene historische SchG-Fassung,
- zwei ausdrücklich synthetische, vollständige Pilotfassungen,
- Dokumentation des Blockers und der späteren realen Importschritte.

Die technische Übernahme erfolgt über den vorhandenen, quellunabhängigen Pfad `legal_corpus_import` mit dem Format `legal-act-import/v1`. Es gibt keinen automatischen Quellenabruf und keine neue Datenbank.

## 2. Quellen- und Rechteprüfung

| Quelle | Was sie liefert | Nutzung für diesen Import | Entscheidung |
| --- | --- | --- | --- |
| [Landesrecht BW](https://www.landesrecht-bw.de/jportal/?quelle=jlink&query=SchulG+BW&psml=bsbawueprod.psml&max=true&aiz=true) | konsolidierte Fassungen, Historie ab 2010 | Portal-`robots.txt` erlaubt automatisierte Abrufe nur namentlich genannten Suchmaschinen. Die Nutzungsbedingungen lassen eine über den persönlichen Gebrauch hinausgehende Nutzung nur mit ausdrücklicher Genehmigung zu. | **nicht freigegeben** |
| [Digitales Gesetzblatt BW](https://www.baden-wuerttemberg.de/de/service/gesetze-und-verordnungen/gesetzblatt) | amtliche Verkündungen, seit 2024 elektronisch | Keine dokumentierte API; einzelne PDFs sind als amtlicher Beleg lesbar. Eine Weiterverbreitung oder systematische Übernahme ist nicht ausdrücklich freigegeben. | **nicht freigegeben** |
| [Gesetze im Internet](https://www.gesetze-im-internet.de/) | konsolidiertes Bundesrecht | Für Bundesrecht frei weiterverwendbar, aber das Schulgesetz BW ist Landesrecht und dort nicht enthalten. | **nicht einschlägig** |
| [PARLIS BW](https://parlis.landtag-bw.de/) | Entwürfe, Beschlüsse, Protokolle | Kein geltendes Recht und keine Volltextfreigabe für eine systematische Übernahme. Wird hier nicht verwendet. | **nicht verwendet** |
| Öffentlich auffindbare PDFs Dritter | gelegentlich Gesetzesabdrucke | Keine belastbare Lizenz- oder Rechteangabe; kein amtlicher Beleg. | **nicht verwendet** |

Die ausführliche Quellenanalyse mit Belegen steht in [`docs/legal-data-sources.md`](./legal-data-sources.md). Dort ist auch dokumentiert, dass die Portalhistorie erst ab 2010 beginnt und der Ursprung von 1983 sowie frühere Änderungen nicht als vollständige digitale Historie vorliegen.

Belege für die Nutzungsgrenzen (geprüft am 3. Dezember 2026):

- [Landesrecht BW – `robots.txt`](https://www.landesrecht-bw.de/robots.txt)
- [Landesrecht BW – Impressum](https://www.landesrecht-bw.de/jportal/portal/page/fshelp.psml?cmsuri=%2Ftechnik%2Fde%2Fimpressum%2Fbsbwimpressum.jsp)
- [Digitales Gesetzblatt – FAQ](https://www.baden-wuerttemberg.de/de/service/gesetze-und-verordnungen/gesetzblatt/faqs)

### 2.1 Bekannter Realstand – nur Recherche, nicht importiert

Die folgenden Metadaten sind aus der vorhandenen Quellenanalyse bekannt. Sie wurden **nicht** als realer Rechtsdatensatz importiert und begründen keinen Volltext:

| Feld | Bekannter Wert |
| --- | --- |
| Titel | Schulgesetz für Baden-Württemberg |
| Abkürzung | SchG |
| Fassung | in der Fassung vom 1. August 1983 |
| Ursprüngliche Fundstelle | GBl. 1983, 397; K.u.U. 1983, 584 |
| Gliederungsnummer | 2200 |
| Letzte berücksichtigte Änderung | Gesetz vom 16. Dezember 2025, GBl. 2025 Nr. 148 |
| Verkündung der letzten Änderung | 19. Dezember 2025 |

Diese Angaben dienen nur der Vorbereitung des späteren Imports. Der zugehörige Volltext und die konsolidierte Fassung sind wegen der fehlenden Nutzungsfreigabe nicht enthalten.

### 2.2 Warum keine ältere reale Fassung importiert wurde

Eine ältere Fassung wäre nur zulässig, wenn sie vollständig und aus einer für diesen Zweck freigegebenen Quelle verfügbar wäre. Beides ist nicht erfüllt:

- Die konsolidierte Historie auf Landesrecht BW ist nicht zur Übernahme freigegeben.
- Eine einzelne ältere Fassung wäre ohne belastbare Rechtegrundlage keine zulässige Grundlage.
- Aus verstreuten PDFs oder Zitaten wird keine Fassung rekonstruiert.

Deshalb ist die zweite Fassung im Paket **keine historische SchG-Fassung**, sondern eine synthetische Vorversion für den Fassungsvergleich.

## 3. Vorbereitetes synthetisches Paket

Ablage: [`data/legal-import/schg-bw/`](../data/legal-import/schg-bw/)

| Datei | Inhalt |
| --- | --- |
| `pilot-previous.json` | synthetische Fassung 2025/26, gültig 2025-08-01 bis 2026-08-01, 9 Normen, 5 Paragraphen |
| `pilot-current.json` | synthetische Fassung 2026/27, gültig ab 2026-08-01, 10 Normen, 6 Paragraphen |
| `manifest.json` | Prüfsummen, Umfang, Klassifikation und Importreihenfolge |
| `README.md` | Kurzhinweis und Dateiliste |

Beide Dokumente sind vollständig (`completeness: complete`) und enthalten:

- Gesetzesidentität und synthetische Metadaten,
- hierarchisches Inhaltsverzeichnis mit Teilen, Abschnitten und Paragraphen,
- Paragraphen mit Überschrift, Absätzen und Wortlaut,
- Gültigkeitsdaten,
- synthetische Fundstellen und Herkunftsnachweise.

Klar kennzeichnende Felder:

- `source.usage_basis`: `synthetic-test-data`
- `source.provenance.real_law`: `false`
- `version.provenance.historical_claim`: `false`
- Titel und Fundstelle enthalten „synthetisch“ bzw. „keine amtliche Fundstelle“.

Die beiden Fassungen teilen dieselbe Act-Identität `de-bw/pilot/synthetisches-schulgesetz/2026`. Die Vorversion endet exakt am Inkrafttretensdatum der aktuellen Fassung. Der Paragraph § 4 wurde im Text geändert, § 6 ist neu hinzugekommen. Damit lassen sich Fassungswahl und Änderungsvergleich prüfen, ohne reale Rechtsänderungen zu behaupten.

## 4. Import- und Prüfprotokoll

**Importdatum:** 3. Dezember 2026 (nur PGlite-Test; **kein Produktionsimport**).  
**Rechtsstand:** nicht anwendbar, da ausschließlich synthetische Daten.  
**Umfang:** 2 Fassungen, 19 Normfassungen insgesamt (9 + 10), davon 11 Paragraphen (5 + 6).  
**Vollständigkeit:** beide Fassungen vollständig im Sinne des Importvertrags.  
**Herkunft:** synthetische Pilotquelle, keine amtliche Quelle.

Der Test importiert beide Dokumente zunächst als Vorschau und danach mit ausdrücklicher Freigabe, veröffentlicht beide Fassungen, liest sie über `legal_act_version_read`, prüft die gemeinsame Normidentität und den geänderten Wortlaut, legt eine Pilot-Gesetzesakte an, verknüpft sie mit dem importierten Rechtsakt und verbindet Wissensfragen mit den strukturierten Normfassungen.

Ausführung:

```bash
node scripts/test-knowledge-law-links.mjs
npx vitest run src/features/knowledge/legal-import/schgPilot.test.ts \
  src/features/knowledge/laws/components/LawTextReader.test.tsx \
  src/features/knowledge/laws/compare.test.ts
```

Der SchG-Pilot ist Teil des PGlite-Tests. Ergänzend prüfen die Vitest-Tests den Importvertrag, den Reader-Baum, die Reader-Komponente und den Änderungsvergleich. Ein Browser-Klicktest gegen eine laufende Anwendung wurde nicht durchgeführt. Der Test ist bewusst nicht Teil eines Produktions- oder Massenimports.

## 5. Bekannte Lücken

- **Keine realen Volltexte:** Metadaten, Hierarchie, Wortlaut und Fundstellen des echten Schulgesetzes fehlen.
- **Keine amtliche Fundstelle:** Die synthetischen Fundstellen sind ausdrücklich als nicht amtlich markiert.
- **Keine belastbare ältere Fassung:** Die Vorversion ist synthetisch und darf nicht als historisches SchG zitiert werden.
- **Keine Prüfung gegen Originalquellen:** Es gibt keine Originalquelle, gegen die extrahierte Texte abgeglichen werden könnten.
- **Keine Rechtsprüfung:** Die synthetischen Normen wurden nicht juristisch bewertet.
- **Kein Produktionsimport:** Es wurden keine Supabase-Daten verändert. Die Verknüpfung wurde nur in der isolierten PGlite-Datenbank geprüft.
- **Keine Freigabe:** Vor einem realen Import ist eine schriftliche Nutzungsfreigabe für die konkreten Volltexte und den konkreten Verwendungszweck erforderlich.

## 6. Manuell überprüfte Normen

Es wurden **keine realen Normen manuell geprüft**, weil kein zulässig nutzbarer realer Volltext vorliegt.

Für die synthetischen Fassungen wurden ausschließlich technische Konsistenzprüfungen durchgeführt:

- § 1 und § 2: Hierarchie und Absätze,
- § 3: Gliederung,
- § 4: Textänderung zwischen den Fassungen,
- § 5: unveränderte Norm,
- § 6: Neueinfügung in der aktuellen Fassung.

Diese Prüfungen ersetzen keine juristische oder quellenbezogene Prüfung.

## 7. Ablauf für den realen Import nach Freigabe

1. **Freigabe schriftlich einholen** und Umfang, Speicherung, Anzeige, Historie und Takedown regeln. Die Freigabe muss den konkreten Anwendungszweck und die vorgesehene Wiedergabe abdecken.
2. **Nur benannte Dokumente beziehen.** Keine Crawler, keine Umgehung von `robots.txt`, keine internen AJAX-Endpunkte als API verwenden. Einzelne amtliche PDFs mit SHA-256, Fundstelle und Verkündungsdatum erfassen.
3. **Reale Metadaten und Fassung getrennt erfassen.** Amtliche Verkündung, konsolidierte Lesefassung und Änderungsgesetz bleiben unterscheidbar. Eine konsolidierte Fassung wird nie als amtlich ausgegeben.
4. **Vollständigkeit belegen.** Hierarchie, alle Normen, Absätze, Gültigkeitsdaten und Fundstellen prüfen. Eine unvollständige Fassung bleibt `partial` und wird nicht als vollständige Gesetzesfassung dargestellt.
5. **Extraktion gegen Original prüfen.** Mindestens die im Dokument genannten Normen manuell vergleichen, Abweichungen dokumentieren und die Prüfung mit Prüfer, Datum und Quelle festhalten.
6. **Import zunächst als Dry Run** mit `p_dry_run=true` ausführen. Erst nach Prüfung der Vorschau mit `p_dry_run=false` übernehmen und anschließend veröffentlichen.
7. **Zentralen Rechtsakt verwenden.** Der importierte Rechtsakt erscheint nach der Veröffentlichung automatisch im Gesetzeskatalog; eine eigene Pilotakte wird nicht mehr angelegt. Wissensfragen werden direkt am zentralen Rechtsakt verknüpft.
8. **Reader, Fassungswahl und Vergleich prüfen.** Beide veröffentlichten Fassungen öffnen, die Fassungswahl testen und die Änderungen zwischen den Fassungen nachvollziehen.
9. **Wissensverknüpfung prüfen.** Fragen mit der strukturierten Norm und Fassung verbinden; ausgewählte Fassung, andere Fassungen und Fragen ohne Fassungsbezug müssen getrennt erscheinen.
10. **Pilotgrenze beachten.** Kein flächendeckender Import des Landesrechts. Der Pilot bleibt auf das Schulgesetz und die freigegebenen Dokumente begrenzt.

## 8. Technische Leitplanken

- Der Import akzeptiert nur `legal-act-import/v1` und validiert Schema, Intervalle, Hierarchie und Vollständigkeit erneut in der Datenbank.
- Schreiben und Veröffentlichen sind auf Superadmin/Service-Role beschränkt.
- Ein Dry Run schreibt nichts. Ein wiederholter identischer Import ist idempotent.
- Veröffentlichte Fassungen sind unveränderlich. Inhaltliche Änderungen erzeugen eine neue Fassung; technische Korrekturen sind nur vor der Veröffentlichung zulässig.
- Der Reader liest ausschließlich veröffentlichte Fassungen.
- Wissensverknüpfungen bleiben mandantenbezogen; der Rechtsbestand ist global und enthält keine `tenant_id`.
- Reale Quellen dürfen erst nach dokumentierter Freigabe und mit `source.usage_basis` übernommen werden.

Dieses Dokument ist eine technische und organisatorische Vorbereitung, keine Rechtsberatung.
