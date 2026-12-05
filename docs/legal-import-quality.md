# Importprüfung, Konflikte und Datenqualität

Der Rechtsdatenbestand trennt drei Dinge, die leicht verwechselt werden:

1. **Import** – eine Datei wird geprüft, als Entwurf vorbereitet und ausdrücklich
   übernommen. Ein Import veröffentlicht nichts.
2. **Fachliche Prüfung** – Herkunft, Fassungsdaten und Vollständigkeit werden
   geprüft; erst danach wird eine Fassung veröffentlicht und verifiziert.
3. **Qualität** – der Bestand wird laufend auf fehlende Quellen, unvollständige
   Fassungen, ungeprüfte Importe, Aktualisierungsbedarf und Konflikte
   durchgesehen.

## Importvorschau

`src/features/knowledge/legal-import/preview.ts` wertet den vorbereiteten
Entwurf aus, ohne etwas zu verändern:

- **Normstruktur**: Zahl der Normen, Paragraphen, Artikel und Gliederungsebenen,
  ausgeschlossene Begleittexte (Inhaltsverzeichnis, Begründung, Kommentar,
  Redaktion), doppelte Bezeichnungen, Lücken in der Paragraphenfolge und sehr
  tiefe Gliederungen.
- **Fassungsdaten**: Rechtsstand (künftig, geltend, historisch, unbekannt),
  Gültigkeitszeitraum, Verkündungsdatum, Fassungsbezeichnung, Vollständigkeit und
  fehlende amtliche Fundstelle bei Verkündungen.
- **Abweichungen**: ungeprüfte Identität, mögliche Dublette, gleiche Fassung aus
  anderer Quelle, unklare Zuordnung, Änderungsgesetz ohne Stammgesetz, fehlende
  Quell-URL oder Fassungsbezeichnung.

Fehler (keine Normen, ungültiges Intervall, fehlendes Inkrafttreten) blockieren
die Übernahme im Assistenten. Hinweise und Infos verlangen eine bewusste
fachliche Entscheidung, keine automatische Korrektur. Der Assistent ergänzt die
Erkennung außerdem um Fassungsbezeichnungen („Fassung vom …“), „In Kraft seit“
und „Außer Kraft seit“.

## Konflikte

`legal_import_conflicts_scan()` leitet aus dem gespeicherten Bestand drei Arten
ab:

| Art | Erkennung | Bedeutung |
| --- | --- | --- |
| `duplicate` | gleiche Fassungsart und gleicher Gültigkeitsbeginn, abweichender Inhalt | zwei Quellen belegen denselben Zeitraum unterschiedlich |
| `contradiction` | zwei veröffentlichte Fassungen mit überlappender Gültigkeit und abweichendem Inhalt | der geltende Wortlaut wäre nicht eindeutig |
| `incomplete` | Vollständigkeit ≠ `complete` oder keine übernommene Norm | die Fassung ist fachlich nicht belastbar |

Jeder Fall hat einen eindeutigen `dedupe_key`. Ein erneuter Scan legt keine
Dublette an und öffnet einen geklärten oder verworfenen Fall **nicht** wieder.
Neue Erkenntnisse erzeugen einen neuen Fall.

Statuswechsel laufen ausschließlich über `legal_import_conflict_update`:

```
open → in_review → resolved | dismissed
open → resolved | dismissed
resolved | dismissed → open
```

- Klärung und Verwerfung verlangen eine Begründung.
- Übernehmen setzt die bearbeitende Person als zuständig; eine fremde
  Zuständigkeit kann nicht gesetzt werden.
- Jede Änderung erhöht die Revision; ein veralteter Stand wird mit `40001`
  abgewiesen.
- `legal_import_conflict_events` hält Eröffnung, Statuswechsel, Übernahme und
  Begründung append-only fest.
- Ein Verlauf bleibt auch nach dem Schließen lesbar.

## Qualitätsdashboard

`legal_corpus_quality_dashboard(p_days)` liefert Kennzahlen und die jeweils
neuesten 25 Arbeitslisten:

- **Fehlende Quellen**: Fassungen ohne Quell-URL.
- **Unvollständige Fassungen**: als unvollständig gekennzeichnet oder ohne Norm.
- **Ungeprüfte Importe**: `verification_status = 'unverified'`.
- **Aktualisierungsbedarf**: keine geltende veröffentlichte Fassung, eine neuere
  unveröffentlichte Fassung oder die letzte veröffentlichte Fassung ist älter als
  zwölf Monate.
- **Offene Prüffälle** und **fehlgeschlagene Importe** im Zeitraum.

Alle RPCs prüfen `legal_corpus_can_write()`; reguläre Nutzer erhalten `42501`.
Die Oberfläche zählt nichts nach, sondern zeigt ausschließlich die
Serverauswertung.

## Datenschutzkonforme Nutzungsstatistik

`legal_corpus_admin_usage(p_days)` bleibt eine reine Aggregation und liefert
keine Konten, Büros, Fragetexte oder Notizinhalte. Ergänzt wurden:

- **Suchanfragen** und **erfolglose Suchen** aus `legal_search_daily_stats`:
  anonyme Tageszähler je Begriff und Trefferlage, die jeden Aufruf am Tag seines
  Auftretens zählen. Damit beziehen sich Gesamt- und Begriffszahlen exakt auf den
  gewählten Zeitraum; der Lebenszeit-Zähler der persönlichen Historie wird nicht
  mehr verwendet. Begriffe erscheinen weiterhin nur, wenn sie in **mindestens
  zwei Büros** vorkamen. Beim Ausrollen wird der Altbestand einmalig mit seinem
  letzten Nutzungstag übernommen (Näherung); neue Aufrufe sind tagesgenau.
- **Häufig gelesene Normen** aus `legal_norm_daily_views`: ein anonymes Paar aus
  Norm und Tag, ohne Person, Büro, Sitzung oder IP; ausgewiesen erst ab **drei
  Aufrufen** im Zeitraum.

`legal_norm_view_record(p_provision)` zählt nur Normen, die zu einer
veröffentlichten Fassung gehören. Der Reader ruft die RPC beim gezielten Öffnen
einer Norm auf (Deep-Link, Suche, Inhaltsverzeichnis), nicht bei jedem
Scroll-Schritt. Fehler der Zählung beeinträchtigen das Lesen nicht. Gegen
künstliche Aufblähung gelten ein **30-Sekunden-Fenster** und eine
**Tagesobergrenze von 500 Aufrufen** je Norm. Eine abgelehnte Zählung ist kein
Lesefehler: Die RPC antwortet mit `recorded: false`, `reason:
rate_limited` oder `daily_limit` und lässt den vorhandenen Zähler unverändert.
Die Grenze ist normbezogen und nicht personenbezogen; dadurch zählt sie bei
vielen gleichzeitigen Lesern höchstens einmal und bleibt eine
Aktivitätsuntergrenze.

## Prüfungen

- `npx vitest run src/features/knowledge/legal-import src/features/knowledge/legal-admin`
- `node scripts/test-legal-quality.mjs` (PGlite: Scan, Statuswechsel,
  Revisionsschutz, Verlauf, Qualitätsdashboard, anonyme Normaufrufe mit
  Deduplizierung und Tagesgrenze, Mindestgruppengrößen und zeitraumgenaue
  Suchzahlen inklusive Altbestand außerhalb des Fensters)
- `npm run typecheck:selftest`, `npm run check:feature-catalog`,
  `npm run check:selftest-coverage`, `npm run check:supabase-rpc-types`

## Grenzen

- Der Scan bewertet nur den gespeicherten Bestand; er ersetzt keine fachliche
  Aussage über die Richtigkeit einer Fassung.
- Inhaltliche Abweichungen ohne gemeinsamen Datumsbezug werden nicht automatisch
  als Konflikt erkannt.
- Normaufrufe werden beim gezielten Öffnen gezählt, nicht beim Scrollen; die
  Statistik ist daher eine Untergrenze der Lesevorgänge. Durch das 30-Sekunden-
  Fenster fallen auch aufeinanderfolgende Öffnungen mehrerer Personen in dieselbe
  Zählung; das ist kein personenbezogenes Reichweitenmaß.
- Die Migrationen `20261204002700_legal_quality_workflow.sql`,
  `20261204002800_legal_search_window_stats.sql` und
  `20261204010400_law_norm_view_rate_limit.sql` wurden im PGlite-Harness
  ausgeführt; der Ausrollstatus steht im Abschlussbericht.
- Historische Tageszähler oberhalb von 500 wurden durch die Migration einmalig
  auf 500 begrenzt; eine exakte Rekonstruktion der alten Aufrufe ist nicht
  möglich, weil bewusst keine Einzelereignisse gespeichert wurden.
- Suchzahlen vor dem Ausrollen stammen aus der einmaligen Altbestandsübernahme
  und sind nur auf den letzten Nutzungstag datiert, nicht auf jeden Aufruf.
