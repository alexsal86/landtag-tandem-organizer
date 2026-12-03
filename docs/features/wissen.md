# Wissensbereich

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/wissen.json`). Nicht von Hand bearbeiten._

**Zweck:** Fragen im Büro stellen und beantworten, Antworten prüfen, mit Quellen, Tags und Anhängen versehen und die Gültigkeit überwachen.

## Kennzahlen

- Funktionen: **25** in **9** Unterbereichen
- implementiert: **25**, teilweise: **0**, deaktiviert: **0**, potenziell verwaist: **0**
- ohne zugeordneten Test: **5**
- ohne Dokumentationsverweis: **10**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `knowledge.management` Wissensverwaltung | Administration | administrativ | implementiert | rollenabhängig | kein Test |
| `knowledge.answer` Frage beantworten | Antworten | fachlich | implementiert | UI | Selbsttest |
| `knowledge.short-answer` Kurzantwort neben der Langantwort | Antworten | fachlich | implementiert | UI | Selbsttest |
| `knowledge.global-question` Globale Wissensfrage aus jedem Bereich | Fragen | fachlich | implementiert | UI | teilweise |
| `knowledge.ask` Wissensfrage stellen | Fragen | fachlich | implementiert | UI | Selbsttest |
| `knowledge.law-chronicle` Chronik der Gesetzesakte | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.law-text-reader` Digitaler Gesetzestext und Gesetzesreader | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.laws-catalog` Gesetzeskatalog und Rechtsgrundlagen | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.legal-import` Quellunabhängiger Import strukturierter Gesetzesfassungen | Gesetzeskatalog | fachlich | implementiert | systemseitig | Selbsttest |
| `knowledge.law-legal-act-link` Verknüpfung interner Gesetzesakten mit öffentlichen Rechtsvorschriften | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.legal-admin` Verwaltung des zentralen Rechtsdatenbestands und Import von Gesetzesfassungen | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.legal-corpus` Zentraler Bestand öffentlicher Rechtsvorschriften | Gesetzeskatalog | fachlich | implementiert | systemseitig | Selbsttest |
| `knowledge.law-proceedings` Zuordnung parlamentarischer Vorgänge zu Gesetzen | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.law-links` Zuordnung von Wissenseinträgen zu Gesetzen und Normen | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.validity` Gültigkeit und Veraltung | Qualität | automatisiert | implementiert | systemseitig | Unit-Test |
| `knowledge.versions` Snapshots und Versionen | Qualität | fachlich | implementiert | UI | kein Test |
| `knowledge.review` Wissensantwort prüfen und freigeben | Qualität | fachlich | implementiert | rollenabhängig | Selbsttest |
| `knowledge.permissions` Zugriffsrechte auf Wissensdokumente | Sicherheit | sicherheit | implementiert | systemseitig | Selbsttest |
| `knowledge.attachments` Anhänge an Wissensfragen | Struktur | fachlich | implementiert | UI | kein Test |
| `knowledge.sources` Quellen und Belege | Struktur | fachlich | implementiert | UI | kein Test |
| `knowledge.tags` Themenzuordnung im Wissen | Struktur | fachlich | implementiert | UI | Unit-Test |
| `knowledge.persons` Wissenspersonen und Zuständigkeit | Struktur | fachlich | implementiert | UI | Unit-Test |
| `knowledge.search` Wissenssuche | Suchen | fachlich | implementiert | UI | Selbsttest |
| `knowledge.collaboration` Kollaborative Wissensbearbeitung | Zusammenarbeit | integration | implementiert | systemseitig | kein Test |
| `knowledge.comments-follow` Kommentare und Folgen | Zusammenarbeit | fachlich | implementiert | UI | teilweise |

## Unterbereiche

- Fragen
- Antworten
- Qualität
- Struktur
- Zusammenarbeit
- Suchen
- Sicherheit
- Administration
- Gesetzeskatalog

## Rollen

`abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`, `admin`, `system`, `superadmin`

## Datenbanktabellen

`knowledge_document_collaborators`, `knowledge_document_permissions`, `knowledge_document_snapshots`, `knowledge_document_topics`, `knowledge_document_versions`, `knowledge_documents`, `knowledge_law_links`, `knowledge_qa_notification_deliveries`, `knowledge_question_attachments`, `knowledge_question_comments`, `knowledge_question_events`, `knowledge_question_followers`, `knowledge_question_outdated_reports`, `knowledge_question_sources`, `knowledge_question_summaries`, `knowledge_question_tags`, `knowledge_question_topics`, `knowledge_questions`, `knowledge_tags`, `law_catalog_pins`, `law_legal_act_link_event_archive`, `law_legal_act_link_events`, `law_proceeding_events`, `law_proceedings`, `laws`, `legal_act_versions`, `legal_acts`, `legal_import_findings`, `legal_import_runs`, `legal_provision_versions`, `legal_provisions`, `legal_source_documents`, `legal_sources`, `notifications`, `parlis_proceedings`, `profiles`, `tasks`, `topic_module_settings`, `topics`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `access-boundaries` | Zugriffsschutz (Bürogrenzen und Entscheiderrolle) | 1 | 11 | — |
| `knowledge-lifecycle` | Wissen: Fragen, Antworten und manuelle Prüfung | 3 | 7 | — |
| `law-proceedings` | Vorgangszuordnungen zu Gesetzen | 7 | 22 | — |
| `law-text-reader` | Digitaler Gesetzestext | 4 | 25 | — |
| `laws-catalog` | Gesetzeskatalog | 4 | 16 | — |
| `laws-links` | Gesetzeszuordnungen | 6 | 23 | — |
| `legal-corpus` | Zentraler Rechtsbestand | 9 | 24 | — |
| `legislative-memory` | Gesetzesgedächtnis: vollständiger Lebenszyklus | 4 | 12 | — |

## Selbsttest-Schritte

Diese Schritte führen die Szenarien aus; „letzter Lauf“ stammt aus `src/features/selftest/last-runs.json`, nicht aus dieser Doku.

| Szenario | Schritt | Bezeichnung | Art | letzter Lauf |
|---|---|---|---|---|
| `access-boundaries` | `edge-tenant-role-boundary` | Erhöhte Rechte gelten nur im ausgewählten Büro | logic | — |
| `access-boundaries` | `active-tenant-query-guard` | Fachdatenabfragen bleiben im aktiven Büro | logic | — |
| `access-boundaries` | `own-matrix-token-only` | Matrix-Zugangstoken: nur eigene Zeile lesbar, keine Spalte in profiles | workflow | — |
| `access-boundaries` | `matrix-offboarding-revocation` | Ausscheiden sperrt Matrix-Zugänge am Homeserver | logic | — |
| `access-boundaries` | `legacy-matrix-token-revocation` | Altbestand der Matrix-Tokens: nicht verwenden, kontrolliert widerrufen | logic | — |
| `access-boundaries` | `legacy-matrix-revocation-flow` | Altbestand in der Verwaltung: erst Trockenlauf, dann bestätigter Widerruf mit Ergebnis | logic | — |
| `access-boundaries` | `global-signout-contract` | Von allen Geräten abmelden: JWT-Widerruf, Erfolg erst nach Bestätigung | logic | — |
| `access-boundaries` | `global-signout-local-completion` | Von allen abmelden: Widerruf zuerst, dann die eigene Sitzung beenden | logic | — |
| `access-boundaries` | `admin-sort-guard` | Konfigurationssortierung: Rollenprüfung und Tabellen-Whitelist | workflow | — |
| `access-boundaries` | `calendar-schedule` | Kalenderplan: Minuten, Sommerzeit und Wiederholungsstunde | workflow | — |
| `access-boundaries` | `office-default-template` | Meeting-Standardvorlage ist pro Büro eindeutig | workflow | — |
| `access-boundaries` | `admin-role-guard` | Globale Rollenänderung: Plattformrecht und gültige Rolle erforderlich | workflow | — |
| `access-boundaries` | `foreign-tenant` | Schreiben mit nicht zugehöriger Büro-ID wird verweigert | workflow | — |
| `access-boundaries` | `create-request` | Eigene Testanfrage für Rollenprüfung anlegen | db | — |
| `access-boundaries` | `role-decision` | Entscheidungsfunktion respektiert die aktuelle Rolle | workflow | — |
| `knowledge-lifecycle` | `person-presentation` | Stabile Avatarfarben, Initialen und fehlende Zuordnung | logic | — |
| `knowledge-lifecycle` | `notification-delivery` | Serverzustellung, Einstellungen und dauerhafte Duplikatsperre | workflow | — |
| `knowledge-lifecycle` | `manage-workflow` | Pflegeberechtigung, Bearbeiten, Archiv und Duplikat mit Revisionsschutz | workflow | — |
| `knowledge-lifecycle` | `notification-question-link` | Benachrichtigungen öffnen die konkrete Wissensfrage | logic | — |
| `knowledge-lifecycle` | `filter-state` | Ansichten, Filter und Gesetzesreiter aus URL wiederherstellen | logic | — |
| `knowledge-lifecycle` | `bounded-list` | Kompakte Seite mit explizitem Cursor und Gesamtzahl | workflow | — |
| `knowledge-lifecycle` | `real-workflow` | Echte Speicherung, Verlauf, Prüfbestätigung und Rücksetzung ohne bleibende Testdaten | workflow | — |
| `knowledge-lifecycle` | `question-input` | Frage ohne Kategorien oder Zuständigkeit zulässig | logic | — |
| `knowledge-lifecycle` | `answer-input` | Antworttext und Links sicher validieren | logic | — |
| `knowledge-lifecycle` | `short-answer-input` | Kurzantwort ist Pflicht und auf 500 Zeichen begrenzt | logic | — |
| `knowledge-lifecycle` | `citation-output` | Zitat enthält Kurzantwort, Stand und Prüfstatus | logic | — |
| `knowledge-lifecycle` | `review-status` | Ungeprüft, manuell bestätigt und fällige Überprüfung unterscheiden | logic | — |
| `knowledge-lifecycle` | `attachment-input` | Nur unterstützte Dateien innerhalb der Größenbegrenzung | logic | — |
| `knowledge-lifecycle` | `foreign-office-search` | Suche mit nicht zugehöriger Büro-ID liefert keine Daten | workflow | — |
| `law-proceedings` | `relation-rules` | Beziehungstypen, Eingabeprüfung und RPC-Nutzlast | logic | — |
| `law-proceedings` | `law-detail-tabs` | Reiter, URL-Filter und Zuordnungsrückmeldung | logic | — |
| `law-proceedings` | `parlis-law-assign` | Gebündelte Gesetzesbezüge und Zuordnung aus PARLIS | logic | — |
| `law-proceedings` | `chronology-rules` | Chronik: Gruppierung, Datumsarten und Filterregeln | logic | — |
| `law-proceedings` | `chronology-read` | Chronik lesen, filtern und Mandantengrenze prüfen | db | — |
| `law-proceedings` | `proceedings-lifecycle` | Zuordnen, ändern, entfernen, archivieren und Verlauf prüfen | db | — |
| `law-proceedings` | `tenant-read-scope` | Lesen bleibt auf das eigene Büro begrenzt; direkte Schreibpfade sind gesperrt | db | — |
| `law-proceedings` | `proceeding-targets` | Gebündelte Gesetzesbezüge für PARLIS-Vorgänge lesen | db | — |
| `law-proceedings` | `proceeding-read` | Filterbare Vorgangsliste über law_proceeding_list lesen | db | — |
| `law-text-reader` | `reader-rules` | Reader: URL, Hierarchie, Suche und Fassungsauswahl | logic | — |
| `law-text-reader` | `comparison-rules` | Stichtag, Zukunftsfassungen und Änderungsvergleich | logic | — |
| `law-text-reader` | `provision-knowledge-rules` | Strukturierte Normauswahl und Wissensgruppen | logic | — |
| `law-text-reader` | `published-version-read` | Read-RPC einer veröffentlichten Fassung | db | — |
| `laws-catalog` | `editor-rules` | Gesetzesdialog: Geltungsbereiche und Eingabeprüfung | logic | — |
| `laws-catalog` | `central-selection-rules` | Zentrale Auswahl und Dublettenschutz im Dialog | logic | — |
| `laws-catalog` | `central-search-read` | Öffentliche Auswahl ist über die RPC erreichbar | db | — |
| `laws-catalog` | `catalog-scope-rules` | Katalogbereiche und Anpinnen: reine Regeln | logic | — |
| `laws-catalog` | `central-catalog-selftest` | Zentrale Sichtbarkeit und Anpinnen prüfen | db | — |
| `laws-catalog` | `catalog-lifecycle` | Katalog anlegen, ändern, archivieren und wiederherstellen | db | — |
| `laws-catalog` | `tenant-read-scope` | Lesen bleibt auf das eigene Büro begrenzt | db | — |
| `laws-catalog` | `bounded-list-read` | Begrenzte Katalogliste und Suche prüfen | db | — |
| `laws-links` | `editor-rules` | Gesetzesbezug-Dialog: Gesetz, Norm und bewusster Rechtsstand | logic | — |
| `laws-links` | `law-detail-rules` | Gesetzesdetail: URL, Normfilter und Statusfilter | logic | — |
| `laws-links` | `law-detail-actions` | Gesetzesdetail: Frage atomar anlegen und bestehendes Wissen sammeln | logic | — |
| `laws-links` | `law-detail-action-lifecycle` | Atomare Frage mit Gesetz und Sammelzuordnung prüfen | db | — |
| `laws-links` | `law-filter` | Wissensliste nach Gesetz filtern, durchsuchen und zählen | db | — |
| `laws-links` | `link-lifecycle` | Zuordnungen anlegen, ändern, entfernen und Verlauf prüfen | db | — |
| `laws-links` | `link-merge-restore` | Offene Fragen, Zusammenführen, Wiederherstellen und Limit prüfen | db | — |
| `laws-links` | `law-knowledge-read` | Begrenzte Wissensliste und Aggregatzahlen je Gesetz prüfen | db | — |
| `laws-links` | `tenant-read-scope` | Lesen bleibt auf das eigene Büro begrenzt; direkte Schreibpfade sind gesperrt | db | — |
| `legal-corpus` | `server-selftest` | Identitäten, Intervalle, Hierarchie und Veröffentlichungsschutz | db | — |
| `legal-corpus` | `edit-selftest` | Stammdaten, Normtexte und Korrekturfassungen | db | — |
| `legal-corpus` | `archive-selftest` | Archivieren und Wiederherstellen von Rechtsvorschriften | db | — |
| `legal-corpus` | `purge-selftest` | Endgültiges Löschen nur für archivierte oder nie veröffentlichte Akten | db | — |
| `legal-corpus` | `import-after-purge-selftest` | Erneuter Import nach endgültigem Löschen | db | — |
| `legal-corpus` | `global-read` | Globaler Bestand ist für angemeldete Personen lesbar | db | — |
| `legal-corpus` | `universal-import` | Adapter, Quellensperren und Bestätigungspflicht ohne Netzzugriff | logic | — |
| `legal-corpus` | `admin-access` | Verwaltungszugriff, Dateiprüfung und Bestätigungspflicht | logic | — |
| `legal-corpus` | `read-contract` | Read-RPC liefert für unbekannte Fassungen kein erfundenes Ergebnis | db | — |
| `legislative-memory` | `navigation-and-deep-links` | Gesetzesakte und Wissensfrage bleiben direkt verlinkbar | logic | — |
| `legislative-memory` | `complete-lifecycle` | Gesetz, Wissen, Antwort, Zuordnung, Archiv und Verlauf durchlaufen | db | — |
| `legislative-memory` | `access-boundaries` | Fremde Gesetze und direkte Schreibpfade werden abgewiesen | db | — |

## Deklarierter Prüfumfang

### `access-boundaries`

1. Fachdatenabfragen werden zentral auf das aktive Büro begrenzt
2. Schreibversuch mit fremder Büro-ID scheitert am Client-Schutz oder an RLS
3. Unberechtigte Rolle darf nicht entscheiden
4. Berechtigte Rolle darf ablehnen
5. Matrix-Zugangstoken ist nur für die eigene user_id lesbar
6. Gelesene Matrix-Zugangsdaten liegen nur in Büros mit aktiver Mitgliedschaft
7. Ausscheiden meldet den Matrix-Zugang am Homeserver ab, entfernt erst danach die Zeile und wiederholt fehlgeschlagene Sperrungen
8. Von allen Geräten abmelden widerruft über das JWT und meldet Erfolg erst nach Bestätigung
9. Altbestand der Matrix-Tokens wird nicht mehr verwendet und kontrolliert widerrufen
10. Die Verwaltung zählt den Altbestand zuerst im Trockenlauf, widerruft erst nach Bestätigung und meldet widerrufene, fehlgeschlagene und verbliebene Zeilen
11. Von allen abmelden widerruft serverseitig und beendet danach sofort die lokale Sitzung

### `knowledge-lifecycle`

1. Frage als einziges Pflichtfeld
2. Kurzantwort als Pflichtangabe
3. Validierte Antwort und sichere Links
4. Drei Prüfzustände und Fälligkeit
5. Zitat mit Kurzantwort, Stand und Status
6. Anhanggrenzen
7. Lesen außerhalb des eigenen Büros

### `law-proceedings`

1. Die fachlichen Beziehungstypen Gesetzentwurf, Änderungsantrag, Parlamentarische Anfrage, Antrag, Stellungnahme, Umsetzung und Evaluation sowie Sonstiger Bezug sind vollständig und eindeutig
2. Unbekannte Beziehungstypen und ungetrimmte PARLIS-IDs werden abgewiesen; die Vorgangs-ID wird nie normalisiert
3. law_proceeding_link_create prüft knowledge.write, den Mandanten des Gesetzes und die Existenz des Vorgangs in der angegebenen Wahlperiode
4. Ein Vorgang wird je Gesetz und Beziehungstyp nur einmal zugeordnet; unterschiedliche Einordnungen bleiben möglich
5. Normbezug und Notiz werden getrimmt und serverseitig in der Länge begrenzt
6. law_proceeding_link_update und law_proceeding_link_remove prüfen die erwartete Revision und liefern bei Abweichung PT409
7. Anlegen, Ändern und Entfernen schreiben einen append-only-Verlauf mit Akteur, Revision und Snapshot
8. Zusammengesetzte Fremdschlüssel halten Mandant und Gesetz sowie Wahlperiode und Vorgang konsistent
9. Archivierte Gesetze behalten alle Vorgangszuordnungen; neue Zuordnungen sind gesperrt, bestehende bleiben bearbeitbar
10. PARLIS-Originaldaten werden weder kopiert noch verändert und bleiben für authenticated schreibgeschützt
11. Direkte INSERT-, UPDATE- und DELETE-Rechte auf law_proceedings und law_proceeding_events sind für authenticated entzogen
12. law_proceeding_list liefert nur Einträge des eigenen Büros, filtert nach Wahlperiode und Beziehungstyp und begrenzt die Seitengröße auf 1 bis 50
13. Die Liste liefert unveränderte PARLIS-Kopfdaten, nur Landtag-Dokument-URLs und die Gesamtzahlen für Pagination und Filter
14. Reiter und Filter der Gesetzesakte werden aus der URL gelesen; ungültige Werte werden verworfen und die Vorgänge erst beim Öffnen des Reiters geladen
15. Die Zuordnung erfolgt ausschließlich durch eine ausdrückliche Auswahl im Dialog; es gibt keine automatische Zuordnung oder Übernahme von Regierungsantworten
16. law_proceeding_targets liefert die Bezüge aller sichtbaren Vorgänge eines Blocks in einem Aufruf, nur für den eigenen Mandanten, mit höchstens 200 Zielen
17. Die PARLIS-Liste zeigt vorhandene Gesetzesbezüge kompakt und verlinkt in die gefilterte Gesetzesakte; die Aktion ordnet ein oder mehrere Gesetze mit gemeinsamer Einordnung zu
18. Der Reiter Chronik führt öffentliche PARLIS-Vorgänge, interne Wissenseinträge und ausgewählte Wissensereignisse aus den bestehenden Daten zusammen, ohne eine eigene Timeline-Tabelle anzulegen
19. Chronikeinträge werden absteigend nach Ereignis- bzw. Dokumentationsdatum sortiert und nach Jahren gruppiert; Wahlperioden erscheinen nur aus expliziten PARLIS-Angaben und werden für internes Wissen nicht erfunden
20. Ereignis-, Wissensstand-, Rechtsstand- und Erfassungsdatum bleiben getrennt; ein später erfasster historischer Sachverhalt wird nicht nach seinem Erfassungsdatum einsortiert
21. Die Chronik filtert serverseitig nach Informationsart, Zeitraum und Paragraphenbezug, begrenzt die Seitengröße auf 1 bis 50 und prüft die Leseberechtigung des Mandanten
22. Öffentliche Dokumente und internes Wissen sind in der Oberfläche über Badge, Farbe und Quellenlink eindeutig unterscheidbar; Originaldokumente und Wissenseinträge sind direkt verlinkt

### `law-text-reader`

1. Teilbare Reader-Links enthalten Reiter, Fassungs-ID und optional den kanonischen Normschlüssel
2. Ungültige Fassungs-IDs und Normschlüssel werden verworfen statt still auf eine falsche Stelle zu verweisen
3. Die flache Fassung wird zu einem sortierten hierarchischen Inhaltsverzeichnis; fehlende Eltern bleiben als Wurzel sichtbar
4. Der Reader startet mit der ersten Norm, die tatsächlich Wortlaut oder Absätze enthält
5. Die Suche findet Bezeichnung, Überschrift, Wortlaut und Absätze und liefert einen Kontextausschnitt
6. Die Standardfassung wird aus den veröffentlichten Fassungen anhand des Gültigkeitszeitraums gewählt
7. Historische, zukünftige und ungeprüfte Fassungen werden sprachlich unterschieden
8. Die Read-RPC liefert für eine veröffentlichte Fassung denselben Fassungs-, Norm- und Vollständigkeitsvertrag wie der Reader
9. Der Reader bietet für Akten ohne zentrale Fassung weiterhin den vorhandenen amtlichen Link
10. Der Reader kennzeichnet die digitale Lesefassung ausdrücklich als nicht rechtsverbindlich gegenüber der amtlichen Verkündung
11. Eine Textmarkierung wird mit Paragraph und Absatz verknüpft und als Ausschnitt mit begrenztem Kontext vorher und nachher übernommen
12. Die Aktionskarte erscheint nach der Markierung inline unter dem Normtext, nicht als schwebendes Popup, und öffnet den vorhandenen Fragedialog
13. Ein Stichtag wählt ausschließlich eine veröffentlichte Fassung, deren Gültigkeitsintervall den Tag enthält; sonst bleibt der Reader leer statt eine Ersatzfassung zu zeigen
14. Bereits verkündete zukünftige Fassungen werden mit Verkündungs- und Geltungsdatum ausgewiesen
15. Der Vergleich ordnet Normen ausschließlich über die bestätigte provision_id zu und behandelt gleichlautende Nummern ohne Identitätsnachweis als entfernt und neu
16. Inhaltliche Änderungen, Einfügungen, Aufhebungen, Umnummerierungen, reine Formatänderungen und unklare Datenlagen werden getrennt ausgewiesen
17. Textunterschiede werden wortgenau mit Unicode-, Absatznummern- und Sonderzeichenbehandlung hervorgehoben
18. Bei unvollständigen Fassungen wird das Fehlen einer Norm nicht als Einfügung oder Aufhebung dargestellt
19. Die Vergleichslogik verändert die übergebenen Originalfassungen nicht
20. Die Normauswahl verwendet den hierarchischen Normbaum und die dauerhafte provision_id, nie eine Nummer oder ein Label als Identität
21. Sichtbares Fachwissen wird nach ausgewählter Fassung, anderen Fassungen und ohne Fassungsbezug getrennt, ohne Gruppen zu erfinden
22. Ein Fassungsbezug wird nur aus einer ausdrücklich gewählten oder der ersten veröffentlichten Fassung angeboten
23. Wissensaktionen übernehmen Gesetz, dauerhafte Norm und konkrete Fassung in den vorhandenen Dialogen
24. Nur eine abgeschlossene historische Fassung füllt den Rechtsstand vor; laufende und zukünftige Fassungen bleiben offen
25. Wissenszähler werden je Norm als sichtbare Einträge und offene Fragen formatiert und gebündelt geladen

### `laws-catalog`

1. laws_create übernimmt Titel, Kurzbezeichnung, Zuständigkeit, URL und Beschreibung bereinigt und setzt created_by/updated_by aus der Sitzung
2. Eine aktive Kurzbezeichnung ist je Mandant eindeutig; Groß-/Kleinschreibung und Leerzeichen werden normalisiert (23505)
3. Unsichere oder zu lange URLs, leere Titel und ungültige Zuständigkeiten werden abgewiesen (22023)
4. laws_update, laws_archive und laws_restore prüfen die erwartete Revision und liefern bei Abweichung PT409
5. Archivierte Einträge sind nicht änderbar und geben ihre Kurzbezeichnung für neue aktive Einträge frei
6. Die Wiederherstellung wird bei belegter Kurzbezeichnung abgewiesen (23505); nach Freigabe gelingt sie
7. Direkte INSERT-, UPDATE- und DELETE-Rechte auf laws sind für authenticated entzogen
8. Die begrenzte Katalogliste liefert nur eigene Einträge, respektiert das Limit und weist fremde Mandanten ab
9. Veröffentlichte zentrale Vorschriften erscheinen im Bereich all, central und pinned automatisch, ohne eine laws-Kopie anzulegen; der Bereich tenant bleibt lokal
10. Anpinnen ist persönlich und mandantenbezogen; angepinnte Treffer stehen oben und das Lösen entfernt die Markierung
11. Ungültige Katalogbereiche werden serverseitig abgewiesen (22023)
12. Der Gesetzesdialog bietet Baden-Württemberg, Bund, Europäische Union und Sonstige und weist leere Pflichtfelder sowie unsichere URLs vor dem RPC ab
13. Die zentrale Auswahl durchsucht Titel, Kurzbezeichnung, amtliche Abkürzung und Rechtsgebiet; Treffer werden erst durch einen ausdrücklichen Klick übernommen
14. Eine bereits anderweitig im Büro verknüpfte öffentliche Vorschrift wird als solche angezeigt und kann nicht erneut ausgewählt werden
15. Die Zuordnung bleibt optional; Gesetze ohne veröffentlichte zentrale Fassung bleiben vollständig verwendbar
16. Änderungen an der Zuordnung werden append-only protokolliert; Wissens- und PARLIS-Bezüge bleiben unberührt

### `laws-links`

1. knowledge_law_link_create prüft knowledge.write, die erwartete Frage-Revision und die Mandantenzugehörigkeit von Frage und Gesetz
2. Die Normangabe wird getrimmt; identische Zuordnungen werden auch bei NULL-Werten abgewiesen (23505)
3. Dieselbe Frage kann mehreren Gesetzen und mehreren Normen eines Gesetzes zugeordnet werden
4. knowledge_law_link_update und knowledge_law_link_remove prüfen die erwartete Revision und liefern bei Abweichung PT409
5. Anlegen, Ändern und Entfernen erhöhen die Frage-Revision und erzeugen law_link_created, law_link_updated bzw. law_link_removed
6. Der Ereignis-Snapshot enthält die Gesetzeszuordnungen; die Antwortrevision und der Prüfstatus bleiben unverändert
7. Die Verknüpfung erzeugt keine zusätzlichen Leserechte auf fremde Wissenseinträge
8. Direkte INSERT-, UPDATE- und DELETE-Rechte auf knowledge_law_links sind für authenticated entzogen
9. law_knowledge_list liefert begrenzte Wissenseinträge mit Normverweisen sowie plausible Gesamt- und Offen-Zähler
10. Die Gesetzesdetailansicht filtert serverseitig nach Allgemeinem Bezug, einzelner Norm und Wissensstatus; die Kennzahlen unterscheiden fachlich geprüfte Antworten von einem hinterlegten Rechtsstand
11. Der Gesetzesbezug-Dialog verlangt ein Gesetz, prüft die Normangabe und übernimmt den Rechtsstand nur als bewusst eingegebenes Kalenderdatum
12. Die Gesetzesdetailansicht legt eine neue Wissensfrage und ihren Gesetzesbezug atomar an; Zuständigkeit und knowledge.write werden serverseitig geprüft
13. Ein Gesetzesfilter in der Wissensliste liefert jeden Eintrag nur einmal, auch bei mehreren Normen desselben Gesetzes, und hält Kennzahlen und Pagination konsistent
14. Bestehendes aktives Wissen – auch unbeantwortet – wird atomar zugeordnet; identische Norm-/Rechtsstand-Kombinationen und nicht sichtbare Einträge werden übersprungen
15. Unbeantwortete aktive Fragen erhalten, ändern und entfernen Gesetzesbezüge über dieselben revisionsgeprüften RPCs; answer_revision und Prüfstatus bleiben unverändert
16. Beim Zusammenführen werden fehlende Gesetzesbezüge auf die Zielfrage kopiert und identische Kombinationen dedupliziert; die Quellzeilen bleiben mit superseded_at und Zielverweis nachvollziehbar
17. Beim Wiederherstellen werden die Zuordnungen der Quelle reaktiviert; nur unveränderte, vom Zusammenführen erzeugte Kopien auf einer aktiven Zielfrage entfallen, bearbeitete Kopien bleiben erhalten
18. Archivierung erhält alle Zuordnungen und sperrt nur neue Änderungen; das Wiederherstellen bringt sie unverändert zurück
19. Mehr als 100 aktive Zuordnungen je Wissenseintrag werden in der Datenbank abgewiesen; ein Zusammenführen über dem Limit bricht vollständig ab
20. Die Wissensliste filtert nach einem Gesetz, kombiniert Themen, Status und Zuständigkeit, durchsucht Gesetzestitel, Abkürzungen und Paragraphen und gewichtet Treffer im Wissensinhalt höher als reine Gesetzestreffer
21. Ein direkter Bezug zu einem zentralen Rechtsakt setzt legal_act_id und lässt law_id leer; die Datenbank erzwingt genau einen Scope
22. Die zentralen Wissensaktionen erkennen den Rechtsakt ohne lokale Aktenkopie und prüfen Norm, Fassung und Veröffentlichung gegen denselben Rechtsakt
23. Zentrale Wissensliste, Normzähler und Chronik liefern dieselben Wissensbezüge wie bei einer lokalen Akte, ohne eine laws-Kopie anzulegen

### `legal-corpus`

1. Der Server-Selbsttest legt Rechtsakt, Fassungen, Normidentitäten und Normfassungen mit Sitzungsidentität an und rollt sie zurück
2. Verkündungsdatum, Inkrafttreten, Außerkrafttreten und Importdatum sind getrennte Felder; die Gültigkeit ist [valid_from, valid_to)
3. Historische, gegenwärtige und zukünftige Fassungen tragen getrennte Statuswerte; Entwürfe sind als draft gesperrt
4. Die hierarchische Zuordnung über parent_provision_id wird gespeichert und von der Read-RPC mitgeliefert
5. Unvollständige Fassungen werden mit is_complete=false und einem Hinweis ausgegeben
6. Umnummerierung behält dieselbe dauerhafte Normidentität und erzeugt eine neue historische Normfassung
7. Aufhebung verlangt Status repealed, change_type repealed und ein Außerkrafttretensdatum
8. Veröffentlichte Fassungen und ihre Normfassungen sind unveränderlich und nicht löschbar
9. Direkte INSERT-, UPDATE- und DELETE-Rechte auf allen vier Tabellen sind für authenticated entzogen
10. Reguläre Mandantennutzer werden am Schreiben über die RPC gehindert; Superadmins bestehen das Schreibgate
11. Die vier Tabellen sind für angemeldete Personen global lesbar und enthalten keine tenant_id
12. Der Importselbsttest prüft Dry Run ohne Schreibzugriff, transaktionale Übernahme und Idempotenz
13. Stammdaten, unveröffentlichte Fassungen und Normtexte lassen sich mit Revisionsschutz berichtigen; eine Änderung setzt die Prüfung zurück
14. Veröffentlichte Fassungen bleiben unveränderlich; eine Korrekturfassung wird als neuer, unveröffentlichter Entwurf kopiert und kann dort bearbeitet werden
15. Veröffentlichte Fassungen lassen sich depublizieren und anschließend wieder bearbeiten oder erneut veröffentlichen
16. Akten lassen sich auch mit veröffentlichten Fassungen archivieren und wiederherstellen; Fassungen, Normen, Fragen, Anmerkungen, Mandantenverknüpfungen und append-only-Verknüpfungsprotokolle bleiben dabei erhalten
17. Endgültiges Löschen ist ein separater Purge und nur für archivierte oder nie veröffentlichte Akten zulässig; die Archivierung löst ihn nicht aus
18. Ein identischer Quellstand lässt sich nach dem Purge erneut importieren; der frühere Importlauf bleibt als ersetzt erhalten und blockiert den neuen Import nicht
19. Der Adapter-Selbsttest prüft Textimport, Sperrung nicht freigegebener Quellen und die Bestätigungspflicht ohne Netzzugriff
20. Ein abweichender Text im selben Gültigkeitszeitraum wird als Konflikt abgewiesen und nicht überschrieben
21. Technische Korrekturen ändern nur unveröffentlichte Importfassungen; veröffentlichte Fassungen bleiben gesperrt
22. Importläufe und Findungen werden protokolliert; direkte Schreibzugriffe auf das Protokoll sind gesperrt
23. Die Verwaltungs-RPCs liefern Kennzahlen und Akten nur an Superadmins; reguläre Nutzer erhalten 42501
24. Der Import-Assistent akzeptiert nur JSON/XML bis zur Größengrenze, verlangt alle Bestätigungscodes und kennzeichnet synthetische Daten

### `legislative-memory`

1. Gesetz wird über laws_create angelegt, getrimmt und mit Sitzungsidentität gespeichert
2. laws_list findet das angelegte Gesetz über Kurzbezeichnung und Suche
3. Bestehendes Wissen – beantwortet oder offen – wird mit Paragraph und Rechtsstand atomar zugeordnet
4. Die Gesetzesakte zeigt den Wissenseintrag samt Normverweis und konsistenten Zählern
5. Eine Wissensfrage wird direkt aus der Gesetzesakte atomar und offen mit Gesetzesbezug angelegt
6. Dasselbe Wissen wird einem zweiten Gesetz zugeordnet und in beiden Akten angezeigt
7. Die Antwort wird im ursprünglichen Wissensmodul bearbeitet; Revision und Verlauf bleiben erhalten
8. Die Gesetzesakte liest die aktualisierte Kurzantwort und Frage-Revision
9. Eine Zuordnung wird entfernt; die andere bleibt erhalten und der frühere Stand bleibt im Verlauf
10. Doppelte Zuordnungen und archivierte Gesetze werden abgewiesen; offene Fragen erhalten Bezüge ohne Antwortrevision
11. Gesetz wird archiviert und mit erhaltener Zuordnung wiederhergestellt
12. Fremde Gesetze, fremde Mandanten und direkte Tabellenschreibzugriffe werden abgewiesen

## Funktionsdetails

### `knowledge.ask` — Wissensfrage stellen
Erstellt eine Frage mit Titel, Kontext, Frist, Zuständigkeit, Tags und optionalen Anhängen. In der Gesetzesdetailansicht wird die Frage zusammen mit Gesetz, optionaler Norm und Rechtsstand atomar angelegt.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/knowledge`, `/wissen`, `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/components/KnowledgeBaseView.tsx`, `src/features/knowledge/components/AskQuestionDialog.tsx`, `src/features/knowledge/components/KnowledgeQuestionCard.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/hooks/useKnowledgeQuestions.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_qa_create_question`, `knowledge_qa_create_question_with_law`, `knowledge_qa_list`
- **Tabellen:** `knowledge_questions`, `knowledge_question_tags`, `knowledge_question_attachments`, `knowledge_question_followers`
- **Abhängigkeiten:** —
- **Selbsttests:** `knowledge-lifecycle`, `laws-links`
- **Unit-Tests:** `src/features/knowledge/components/AskQuestionDialog.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/knowledge-global-question.md`

**Nachweise im Quellcode**

- src/features/knowledge/components/AskQuestionDialog.tsx
- src/features/knowledge/components/KnowledgeBaseView.tsx
- src/features/knowledge/components/AskQuestionDialog.test.tsx
- src/features/knowledge/laws/components/LawDetail.tsx
- supabase/migrations/20261202400000_law_detail_actions.sql
- src/features/selftest/scenarios/knowledge-lifecycle.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `knowledge.answer` — Frage beantworten
Verfasst und speichert Antworten mit Kurzantwort und Rich-Text, speichert Versionen und benachrichtigt Fragende und Folgende.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/components/KnowledgeAnswerEditor.tsx`, `src/features/knowledge/components/KnowledgeDetailPanel.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_qa_save_answer`, `knowledge_qa_notify`, `knowledge_qa_refresh_tags`, `knowledge_qa_guard_archived`, `knowledge_qa_keep_legacy_identity`, `knowledge_qa_node_text`, `knowledge_qa_normalize`, `knowledge_qa_record_event`
- **Tabellen:** `knowledge_questions`, `knowledge_document_versions`, `knowledge_document_snapshots`
- **Abhängigkeiten:** `knowledge.ask`
- **Selbsttests:** `knowledge-lifecycle`
- **Unit-Tests:** `src/features/knowledge/logic.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/knowledge/components/KnowledgeAnswerEditor.tsx
- src/features/knowledge/components/KnowledgeDetailPanel.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `knowledge.short-answer` — Kurzantwort neben der Langantwort
Verlangt beim Beantworten eine Kurzantwort mit 1–3 Sätzen, zeigt sie in Liste und Detail, gewichtet sie in der Suche und liefert sie mit Prüfstatus als Zitat.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/components/KnowledgeAnswerEditor.tsx`, `src/features/knowledge/components/KnowledgeQuestionCard.tsx`, `src/features/knowledge/components/KnowledgeQuestionRow.tsx`, `src/features/knowledge/components/KnowledgeDetailPanel.tsx`
- **Services:** `src/features/knowledge/logic.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_qa_save_answer`, `knowledge_qa_selftest`, `knowledge_qa_require_short_answer`
- **Tabellen:** `knowledge_questions`
- **Abhängigkeiten:** `knowledge.answer`
- **Selbsttests:** `knowledge-lifecycle`
- **Unit-Tests:** `src/features/knowledge/logic.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/knowledge/components/KnowledgeAnswerEditor.tsx
- src/features/knowledge/logic.ts
- supabase/legacy/migrations/20261125230000_knowledge_answer_short.sql

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `knowledge.review` — Wissensantwort prüfen und freigeben
Führt Antworten durch Review, setzt Prüffristen, versendet Review-Erinnerungen und dokumentiert Ablehnungen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `admin`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/components/ReviewPanel.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/hooks/useReviewDeadline.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_qa_review`, `knowledge_qa_sync_review_task`, `dispatch_due_knowledge_reviews`, `knowledge_qa_notify_event`, `knowledge_qa_review_task_trigger`, `knowledge_qa_seed_notifications`, `knowledge_qa_seed_tenant_notifications`, `knowledge_qa_notification_selftest`, `knowledge_qa_selftest`
- **Tabellen:** `knowledge_questions`, `knowledge_question_events`, `tasks`, `notifications`
- **Abhängigkeiten:** `knowledge.answer`, `tasks.create`
- **Selbsttests:** `knowledge-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/knowledge-validity.md`

**Nachweise im Quellcode**

- src/features/knowledge/components/ReviewPanel.tsx
- src/features/knowledge/hooks/useReviewDeadline.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `knowledge.validity` — Gültigkeit und Veraltung
Überwacht Gültigkeitsdaten, meldet veraltete Antworten und erzwingt Regeln beim Speichern.

- **Kategorie:** automatisiert
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/knowledge/logic.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_qa_enforce_validity`, `knowledge_qa_report_outdated`, `knowledge_qa_max_valid_until`
- **Tabellen:** `knowledge_questions`, `knowledge_question_outdated_reports`
- **Abhängigkeiten:** `knowledge.answer`
- **Selbsttests:** —
- **Unit-Tests:** `src/features/knowledge/logic.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/knowledge-validity.md`

**Nachweise im Quellcode**

- src/features/knowledge/hooks/useReviewDeadline.ts
- src/features/knowledge/logic.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `knowledge.tags` — Themenzuordnung im Wissen
Verknüpft Wissensfragen direkt mit zentralen Themen; Modulregeln begrenzen Anzahl, Pflicht und Sichtbarkeit des Themenfilters.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/components/KnowledgeTagsPanel.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/hooks/useKnowledgeExtras.ts`, `src/features/topics/useTopicModuleSettings.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_qa_set_topics`, `knowledge_qa_topic_counts`, `knowledge_qa_set_tags`, `knowledge_qa_tag_suggestions`, `knowledge_qa_tag_topics`, `knowledge_tag_sync_topic`, `knowledge_qa_manage_tag`
- **Tabellen:** `knowledge_question_topics`, `topics`, `topic_module_settings`, `knowledge_tags`, `knowledge_question_tags`, `knowledge_document_topics`
- **Abhängigkeiten:** `knowledge.answer`, `topics.manage`
- **Selbsttests:** —
- **Unit-Tests:** `src/features/knowledge/logic.test.ts`, `src/features/topics/moduleRules.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/knowledge/components/KnowledgeTagsPanel.tsx
- src/features/knowledge/hooks/useKnowledgeExtras.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `knowledge.sources` — Quellen und Belege
Hinterlegt Quellen, prüft sie und protokolliert Quellenänderungen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/components/KnowledgeSourcesPanel.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_qa_add_source`, `knowledge_qa_remove_source`, `knowledge_qa_source_guard`, `knowledge_qa_source_audit`
- **Tabellen:** `knowledge_question_sources`
- **Abhängigkeiten:** `knowledge.answer`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/knowledge/components/KnowledgeSourcesPanel.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `knowledge.attachments` — Anhänge an Wissensfragen
Reserviert Uploads, prüft Dateitypen und schließt Anhänge an Fragen ab.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/components/KnowledgeAttachments.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_qa_reserve_attachment`, `knowledge_qa_file_allowed`, `knowledge_qa_finish_attachment`
- **Tabellen:** `knowledge_question_attachments`
- **Abhängigkeiten:** `knowledge.ask`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/knowledge/components/KnowledgeAttachments.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `knowledge.comments-follow` — Kommentare und Folgen
Kommentiert Fragen und Antworten, folgt Fragen und steuert Benachrichtigungen für Mitlesende.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** teilweise
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/components/KnowledgeConversationPanel.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_qa_comment`, `knowledge_qa_follow`, `knowledge_qa_auto_follow`
- **Tabellen:** `knowledge_question_comments`, `knowledge_question_followers`, `knowledge_qa_notification_deliveries`
- **Abhängigkeiten:** `knowledge.ask`
- **Selbsttests:** `knowledge-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/knowledge/components/KnowledgeConversationPanel.tsx

**Bekannte Einschränkungen**

- Geprüft ist die Zustellung von Wissensbenachrichtigungen samt Duplikatsperre. Kommentare und Folgen (knowledge_question_comments, knowledge_question_followers) haben keinen Schritt.

**Offene Prüfpunkte**

- Keine.

### `knowledge.search` — Wissenssuche
Durchsucht Fragen, Kurzantworten und Langantworten mit gepflegtem Suchindex und liefert Trefferzahlen. Optional filtert die Liste über ein verknüpftes Gesetz; der Wert steht teilbar als ?gesetz= in der URL und bleibt mit Themen, Wissensstatus und Zuständigkeit kombinierbar. Die Suche berücksichtigt auch Gesetzestitel, Abkürzungen und Paragraphenreferenzen; Treffer im eigentlichen Wissensinhalt stehen vor reinen Gesetzestreffern. Jeder Eintrag erscheint auch bei mehreren Normen nur einmal.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_qa_update_search`, `search_knowledge_questions`, `knowledge_qa_counts`, `knowledge_qa_list`, `knowledge_qa_topic_counts`, `knowledge_qa_law_filter_selftest`
- **Tabellen:** `knowledge_questions`, `knowledge_question_summaries`, `laws`, `knowledge_law_links`, `topics`
- **Abhängigkeiten:** `knowledge.ask`
- **Selbsttests:** `knowledge-lifecycle`, `laws-links`
- **Unit-Tests:** `src/features/knowledge/logic.test.ts`, `src/features/knowledge/hooks/useKnowledgeQuestions.test.tsx`, `src/features/knowledge/components/KnowledgeLawFilter.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** `e2e/knowledge.spec.ts`, `e2e/knowledge-workspace.spec.ts`
- **Dokumentation:** `docs/legislative-memory.md`

**Nachweise im Quellcode**

- src/features/knowledge/components/KnowledgeQuestionRow.tsx
- src/features/knowledge/hooks/useKnowledgeQuestions.ts
- supabase/migrations/20261202450000_knowledge_qa_list_law_filter.sql
- src/features/knowledge/components/KnowledgeWorkspace.tsx
- src/features/knowledge/components/KnowledgeLawFilter.tsx
- src/features/knowledge/logic.ts
- src/features/knowledge/types.ts
- src/features/selftest/scenarios/laws-links.ts
- src/features/knowledge/laws/hooks.ts

**Bekannte Einschränkungen**

- Ein Gesetzesfilter zeigt nur Einträge, deren Gesetzesbezug für die Person sichtbar ist; private Fragen bleiben auch in den Kennzahlen verborgen.
- Der unscharfe Titelfallback wird im separaten PGlite-Datenbanktest geprüft; der Server-Selbsttest deckt die reguläre Suche ab.

**Offene Prüfpunkte**

- Keine.

### `knowledge.versions` — Snapshots und Versionen
Erzeugt Snapshots von Wissensdokumenten und zeigt frühere Fassungen im Verlauf. Beim Speichern entsteht die Version im selben Vorgang; schlägt sie fehl, meldet die eine Erfolgsmeldung ausdrücklich „ohne neue Version“, statt Inhalt und Version als getrennte Toasts zu behandeln.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/components/HistoryPanel.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `create_knowledge_document_snapshot`
- **Tabellen:** `knowledge_document_versions`, `knowledge_document_snapshots`
- **Abhängigkeiten:** `knowledge.answer`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/knowledge/components/HistoryPanel.tsx
- src/components/knowledge/hooks/useKnowledgeVersionHistory.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `knowledge.permissions` — Zugriffsrechte auf Wissensdokumente
Beschränkt Wissensdokumente auf berechtigte Personen und prüft Lesen und Bearbeiten getrennt.

- **Kategorie:** sicherheit
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/knowledge/logic.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `can_access_knowledge_document`, `can_edit_knowledge_document`, `knowledge_qa_can_access`, `knowledge_qa_manage`
- **Tabellen:** `knowledge_document_permissions`, `knowledge_documents`, `knowledge_document_collaborators`
- **Abhängigkeiten:** —
- **Selbsttests:** `access-boundaries`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/security-function-matrix.md`

**Nachweise im Quellcode**

- src/features/knowledge/logic.ts
- src/features/selftest/scenarios/access-boundaries.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `knowledge.collaboration` — Kollaborative Wissensbearbeitung
Synchronisiert Wissensdokumente in Echtzeit über einen eigenen Kollaborationskanal.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** `src/hooks/useYjsCollaboration.tsx`
- **Edge Functions:** `knowledge-collaboration`
- **Datenbankfunktionen:** —
- **Tabellen:** `knowledge_documents`, `knowledge_document_collaborators`
- **Abhängigkeiten:** `knowledge.answer`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/functions/knowledge-collaboration/index.ts
- src/hooks/useYjsCollaboration.tsx

**Bekannte Einschränkungen**

- Öffentlicher Kollaborationsendpunkt; ein zusätzlicher serverseitiger Guard ist laut Sicherheitsmatrix empfohlen.

**Offene Prüfpunkte**

- Sicherheitsklassifikation public-webhook; Schutzbedarf prüfen.

### `knowledge.global-question` — Globale Wissensfrage aus jedem Bereich
Öffnet den FrageDialog aus anderen Fachbereichen und übergibt den Kontext an den Wissensbereich.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** teilweise
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/components/GlobalKnowledgeQuestionHost.tsx`
- **Services:** `src/features/knowledge/globalQuestion.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `knowledge_questions`
- **Abhängigkeiten:** `knowledge.ask`
- **Selbsttests:** `knowledge-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/knowledge-global-question.md`

**Nachweise im Quellcode**

- src/features/knowledge/globalQuestion.ts
- src/features/knowledge/components/GlobalKnowledgeQuestionHost.tsx

**Bekannte Einschränkungen**

- Frageanlage und Validierung sind geprüft. Der Aufruf aus einem fremden Bereich heraus ist ein Oberflächenpfad und wird nicht automatisiert geprüft.

**Offene Prüfpunkte**

- Keine.

### `knowledge.persons` — Wissenspersonen und Zuständigkeit
Verknüpft Wissensfragen mit Personen und zeigt Ansprechpartner für Themen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/components/KnowledgePersonAvatar.tsx`
- **Services:** `src/features/knowledge/person.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_qa_set_assignee`
- **Tabellen:** `knowledge_questions`, `profiles`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** `src/features/knowledge/person.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/knowledge/person.ts
- src/features/knowledge/person.test.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `knowledge.management` — Wissensverwaltung
Verwaltet Tags, Berechtigungen, Review-Zuweisungen und administrative Wissenseinstellungen.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `bueroleitung`, `admin`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/components/ManagementPanel.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_qa_manage`, `knowledge_qa_manage_selftest`, `knowledge_qa_seed_manage_permission`
- **Tabellen:** `knowledge_documents`, `knowledge_document_permissions`, `knowledge_tags`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/knowledge/components/ManagementPanel.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `knowledge.legal-corpus` — Zentraler Bestand öffentlicher Rechtsvorschriften
Mandantenunabhängiger Bestand für öffentliche Rechtsvorschriften mit vier getrennten Ebenen: dauerhafte Identität des Rechtsakts, historische, gegenwärtige und zukünftige Fassungen, dauerhafte Normidentität sowie versionierter Normwortlaut mit Label, Status und hierarchischer Stellung. Gültigkeitsintervalle sind halboffen [valid_from, valid_to); Verkündungsdatum, Inkrafttreten, Außerkrafttreten und Importdatum bleiben getrennt. Amtliche Fundstellen, Quellen-URLs, Herkunft, Verifizierungsstatus und SHA-256-Inhaltsprüfsummen sind je Datenstand gespeichert. Unvollständige Fassungen tragen completeness partial/unknown und werden von der Read-RPC ausdrücklich nicht als vollständig ausgegeben. Veröffentlichte Fassungen und ihre Normfassungen sind unveränderlich. Schreiben ist ausschließlich über SECURITY-DEFINER-RPCs für Superadmins oder service_role möglich; reguläre Mandantennutzer haben nur globalen Lesezugriff. Im Gesetzesdialog und im digitalen Reader wird der Bestand ausschließlich lesend verwendet; es gibt bewusst keine tenant_id.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`, `superadmin`, `system`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `legal_act_create`, `legal_act_version_create`, `legal_provision_create`, `legal_provision_version_create`, `legal_act_version_publish`, `legal_act_version_read`, `legal_corpus_can_write`, `legal_corpus_selftest`, `legal_act_identity_guard`, `legal_act_version_guard`, `legal_act_version_archived_guard`, `legal_act_mark_ever_published`, `legal_provision_identity_guard`, `legal_provision_version_guard`
- **Tabellen:** `legal_acts`, `legal_act_versions`, `legal_provisions`, `legal_provision_versions`
- **Abhängigkeiten:** —
- **Selbsttests:** `legal-corpus`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/legislative-memory.md`, `docs/legal-data-sources.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202810000_legal_corpus.sql
- supabase/migrations/20261202820000_legal_corpus_selftest.sql
- scripts/test-legal-corpus.mjs
- src/features/selftest/scenarios/legal-corpus.ts
- src/integrations/supabase/types.ts

**Bekannte Einschränkungen**

- Es gibt keinen externen Datenabruf und keine Schreiboberfläche; der Bestand wird ausschließlich über die RPCs gepflegt. Der digitale Reader liest veröffentlichte Fassungen.
- Der Bestand ist global und enthält bewusst keine tenant_id; private Inhalte bleiben im bestehenden mandantenbezogenen Wissensmodell.
- Unvollständige Fassungen werden mit is_complete=false und einem Hinweis ausgeliefert; sie dürfen nicht als vollständige Gesetzesfassung dargestellt werden.
- Veröffentlichte Fassungen sind unveränderlich; Korrekturen erfordern eine neue Fassung. Veröffentlichte Fassungen können depubliziert und anschließend erneut bearbeitet oder veröffentlicht werden. Akten lassen sich auch mit veröffentlichten Fassungen archivieren und wiederherstellen; Verknüpfungen, Fragen, Anmerkungen, Fassungen und Protokolle bleiben dabei unverändert.
- PGlite prüft Datenbankregeln und den Importvertrag, aber keine echten parallelen Schreibvorgänge, keine Produktionsdaten und keinen realen Quellenabruf. Am 3. Dezember 2026 bestanden die PGlite-Prüfungen für Import, Re-Import, Intervalle, Zukunft, Staffelung, Aufhebung, Umnummerierung, unvollständige Fassungen und Schreibschutz.

**Offene Prüfpunkte**

- Keine.

### `knowledge.legal-import` — Quellunabhängiger Import strukturierter Gesetzesfassungen
Quellunabhängiger Import für Rechtsvorschriften: Das versionierte JSON-Format legal-act-import/v1 bleibt die einzige Zielschnittstelle. Vorgeschaltete Formatadapter lesen XML (Gesetze im Internet, Akoma Ntoso), HTML, PDF mit Spalten- und Kopfzeilenerkennung, TXT, Markdown, DOCX, ZIP-Archive und JSON (unverändert oder über eine ausdrückliche Transformationsregel); nicht unterstützte Formate werden verständlich abgewiesen. Ein Quellenregister führt Gesetze im Internet als aktiven Spezialadapter sowie Landesrecht BW (gesperrt), Gesetzblatt BW (manuell), recht.bund.de und EUR-Lex (vorbereitet), kommunale Quellen (manuell), allgemeine Webseiten (nur bestätigt) und manuelle Dateien. Ein serverseitiger Abruf prüft Berechtigung, SSRF, DNS, jede Weiterleitung, robots.txt, Zeit, Größe und Medientyp. Die gemeinsame Pipeline normalisiert Titel, Abkürzung, Rechtsordnung, Geltungsbereich, Gliederungen, Paragraphen, Artikel, Absätze, Anlagen und Fußnoten, trennt Wortlaut von Inhaltsverzeichnis, Begründung und Kommentar, prüft die Identität gegen den Bestand und erzeugt einen Entwurf mit SHA-256, Adapterversion, Extraktionsmethode und Seitenherkunft. Jeder Entwurf durchläuft den Zod-Validator und einen Dry Run; übernommen wird erst nach ausdrücklicher Bestätigung, Prüfsummenbindung und Bestätigung aller Hinweise. Die Übernahme bleibt unveröffentlicht, Änderungsgesetze sind nie vollständig, und es gibt keine automatischen Jobs oder Veröffentlichungen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `superadmin`, `system`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/knowledge/legal-import/contract.ts`, `src/features/knowledge/legal-import/pipeline.ts`, `src/features/knowledge/legal-import/adapters/flow.ts`, `src/features/knowledge/legal-import/adapters/sources/registry.ts`
- **Hooks:** —
- **Edge Functions:** `legal-source-fetch`
- **Datenbankfunktionen:** `legal_act_classify`, `legal_corpus_import`, `legal_corpus_import_read`, `legal_import_count_provisions`, `legal_import_date`, `legal_import_insert_provisions`, `legal_import_nodes`, `legal_import_nullable_text`, `legal_import_test_payload`, `legal_import_text`, `legal_import_timestamp`, `legal_import_validate_document`, `legal_import_validate_identifiers`, `legal_act_supersede_import_runs`, `legal_source_document_record`
- **Tabellen:** `legal_acts`, `legal_act_versions`, `legal_provisions`, `legal_provision_versions`, `legal_import_runs`, `legal_import_findings`, `legal_sources`, `legal_source_documents`
- **Abhängigkeiten:** `knowledge.legal-corpus`
- **Selbsttests:** `legal-corpus`
- **Unit-Tests:** `src/features/knowledge/legal-import/contract.test.ts`, `src/features/knowledge/legal-import/schgPilot.test.ts`, `src/features/knowledge/legal-import/adapters/__tests__/structure.test.ts`, `src/features/knowledge/legal-import/adapters/__tests__/formats.test.ts`, `src/features/knowledge/legal-import/adapters/__tests__/security.test.ts`, `src/features/knowledge/legal-import/adapters/__tests__/sources.test.ts`, `src/features/knowledge/legal-import/adapters/__tests__/flow.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/legal-act-import.md`, `docs/universal-legal-import.md`, `docs/schulgesetz-bw-pilot.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202830000_legal_import.sql
- src/features/knowledge/legal-import/legal-act-import.v1.schema.json
- src/features/knowledge/legal-import/contract.ts
- src/features/knowledge/legal-import/pipeline.ts
- src/features/knowledge/legal-import/fixtures.ts
- src/features/knowledge/legal-import/contract.test.ts
- src/features/knowledge/legal-import/schgPilot.test.ts
- src/features/knowledge/legal-import/adapters/flow.ts
- src/features/knowledge/legal-import/adapters/__tests__/flow.test.ts
- src/features/knowledge/legal-import/adapters/sources/registry.ts
- supabase/migrations/20261202870000_legal_universal_import.sql
- supabase/functions/legal-source-fetch/index.ts
- scripts/test-legal-universal-import.mjs
- scripts/test-legal-corpus.mjs
- scripts/test-knowledge-law-links.mjs
- scripts/generate-schg-pilot-fixtures.mjs
- src/features/selftest/scenarios/legal-corpus.ts
- docs/legal-act-import.md
- docs/universal-legal-import.md
- docs/schulgesetz-bw-pilot.md

**Bekannte Einschränkungen**

- Die Adapter und der serverseitige Abruf sind über die Verwaltungsoberfläche knowledge.legal-admin in den Import-Assistenten eingebunden.
- Die mitgelieferten Beispieldaten sind ausschließlich synthetisch. Reale Quellen dürfen erst verwendet werden, wenn ihre Nutzungsrechte geklärt sind.
- Die SHA-256-Prüfsumme des Dokuments wird vom Aufrufer berechnet; die Datenbank prüft Format und Eindeutigkeit, nicht die kryptografische Herkunft.
- Veröffentlichte Fassungen werden nie still überschrieben. Eine spätere Korrektur muss als neue Fassung erfasst werden; eine technische In-Place-Korrektur ist nur vor der Veröffentlichung möglich.
- Gleichzeitige Importläufe werden durch Transaktion und Eindeutigkeitsindizes geschützt; ein echter Mehrbenutzer-Lasttest ist nicht Teil dieses Schritts.
- Am 3. Dezember 2026 bestanden 46 Adaptertests, der PGlite-Test der universellen Migration, die Knowledge- und Selftest-Typechecks sowie die Selftest-Abdeckung. Ein realer Quellenimport (auch GII), ein PDF-/OCR-Lauf mit echtem Gesetzblatt, ein Produktionslauf und ein Browser-Klicktest wurden nicht ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `knowledge.legal-admin` — Verwaltung des zentralen Rechtsdatenbestands und Import von Gesetzesfassungen
Superadmin-Verwaltung „Rechtsdatenbestand“ mit fünf Reitern: Übersicht, Rechtsvorschriften, Import, Importhistorie und Datenquellen. Die Übersicht zeigt serverseitig aggregierte Kennzahlen zu Akten, veröffentlichten, unveröffentlichten, historischen, zukünftigen und unvollständigen Fassungen sowie fehlgeschlagenen Importen, dazu die letzten Importe und offenen Fassungen. Die Aktenliste ist durchsuchbar und serverseitig paginiert; die Detailansicht zeigt alle Fassungen mit Gültigkeitszeitraum, Fundstelle, Quelle, Prüf- und Veröffentlichungsstatus und öffnet eine administrative Vorschau auch unveröffentlichter Fassungen über die bestehende Reader-Struktur. Der Import-Assistent prüft Dateityp und -größe, nutzt den vorhandenen Validator und die Adapterpipeline, führt einen Dry Run aus, verlangt ausdrückliche Bestätigung aller Hinweise und übernimmt transaktional und idempotent über legal_corpus_import; die Fassung bleibt unveröffentlicht. Ein separater Schritt dokumentiert fachliche Prüfung (Prüfer, Zeitpunkt, Notiz) und Veröffentlichung (Veröffentlicher, Zeitpunkt); veröffentlichte Fassungen bleiben unveränderlich. Stammdaten einer Akte sowie unveröffentlichte Fassungen und ihre Normtexte lassen sich mit Revisionsschutz nachträglich berichtigen; eine Änderung setzt die fachliche Prüfung zurück. Für veröffentlichte Fassungen wird eine neue, unveröffentlichte Korrekturfassung mit Begründung geklont, die erneut geprüft und veröffentlicht werden muss. Veröffentlichte Fassungen lassen sich depublizieren und anschließend wieder bearbeiten. Rechtsvorschriften lassen sich in der Aktenansicht auch mit veröffentlichten Fassungen archivieren; dafür ist eine Begründung erforderlich. Die Akte wird aus Katalog und Auswahl für neue Verknüpfungen ausgeblendet, bleibt aber mit allen Fassungen, Normen, Fragen, Anmerkungen, Mandantenverknüpfungen und append-only-Protokollen vollständig bestehen und kann jederzeit wiederhergestellt werden. Neue oder geänderte Fassungen sind während der Archivierung gesperrt; der Vorgang schützt die Aktenrevision. Endgültiges Löschen ist davon getrennt und nur als ausdrücklich bestätigter Purge für archivierte oder nie veröffentlichte Akten möglich. Veröffentlichte, nicht archivierte Akten müssen zuerst archiviert werden; eine nur depublizierte Akte gilt weiterhin als veröffentlicht. Der Purge zählt bestehende Fragen, Anmerkungen und Verknüpfungen, verlangt bei Bedarf eine zusätzliche Bestätigung, archiviert die append-only-Verknüpfungsereignisse und löst strukturierte Normbezüge; lokale Akten, Fragen und Anmerkungen bleiben erhalten. Ein durch den Purge entwerteter Importlauf blockiert einen späteren identischen Import nicht: Er wird als ersetzt markiert, der neue Lauf legt die Akte erneut an. Die Importhistorie ist filterbar und unveränderlich, Datenquellen werden aus dem typisierten Register und legal_sources angezeigt. Synthetische Testdaten bleiben dauerhaft gekennzeichnet; eine Freigabe in der Oberfläche ersetzt keine Nutzungsrechte.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `superadmin`
- **Routen:** `/administration`
- **Frontend-Komponenten:** `src/features/knowledge/legal-admin/LegalCorpusAdmin.tsx`, `src/features/knowledge/legal-admin/components/OverviewTab.tsx`, `src/features/knowledge/legal-admin/components/ActsTab.tsx`, `src/features/knowledge/legal-admin/components/ActDetail.tsx`, `src/features/knowledge/legal-admin/components/ActEditDialog.tsx`, `src/features/knowledge/legal-admin/components/VersionPreview.tsx`, `src/features/knowledge/legal-admin/components/VersionEditDialog.tsx`, `src/features/knowledge/legal-admin/components/ImportWizard.tsx`, `src/features/knowledge/legal-admin/components/ImportHistoryTab.tsx`, `src/features/knowledge/legal-admin/components/SourcesTab.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/legal-admin/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `legal_corpus_admin_overview`, `legal_corpus_admin_acts`, `legal_corpus_admin_act`, `legal_corpus_admin_version`, `legal_corpus_admin_identity`, `legal_corpus_admin_imports`, `legal_corpus_admin_verify`, `legal_corpus_admin_act_update`, `legal_corpus_admin_act_archive`, `legal_corpus_admin_act_restore`, `legal_corpus_admin_act_purge`, `legal_corpus_admin_act_usage`, `legal_corpus_admin_version_unpublish`, `legal_corpus_admin_version_edit`, `legal_corpus_admin_correction_create`, `legal_corpus_edit_selftest`, `legal_corpus_archive_selftest`, `legal_corpus_purge_selftest`, `legal_corpus_import_after_purge_selftest`, `legal_admin_provision_hash`, `legal_act_version_publish`, `legal_corpus_import`, `legal_corpus_import_read`, `legal_act_classify`, `legal_corpus_admin_sources`
- **Tabellen:** `legal_acts`, `legal_act_versions`, `legal_provisions`, `legal_provision_versions`, `legal_import_runs`, `legal_import_findings`, `legal_sources`, `law_legal_act_link_event_archive`
- **Abhängigkeiten:** `knowledge.legal-corpus`, `knowledge.legal-import`, `knowledge.law-text-reader`
- **Selbsttests:** `legal-corpus`
- **Unit-Tests:** `src/features/knowledge/legal-admin/__tests__/logic.test.ts`, `src/features/knowledge/legal-admin/__tests__/LegalCorpusAdmin.test.tsx`, `src/features/knowledge/legal-admin/__tests__/api.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/legal-import-administration.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202880000_legal_admin.sql
- supabase/migrations/20261202910000_legal_editing.sql
- supabase/migrations/20261202940000_legal_act_delete.sql
- supabase/migrations/20261202950000_legal_act_unpublish.sql
- supabase/migrations/20261202960000_legal_act_archive.sql
- supabase/migrations/20261202970000_legal_act_purge.sql
- supabase/migrations/20261202980000_legal_import_after_purge.sql
- src/features/knowledge/legal-admin/LegalCorpusAdmin.tsx
- src/features/knowledge/legal-admin/api.ts
- src/features/knowledge/legal-admin/hooks.ts
- src/features/knowledge/legal-admin/logic.ts
- src/features/knowledge/legal-admin/components/OverviewTab.tsx
- src/features/knowledge/legal-admin/components/ActsTab.tsx
- src/features/knowledge/legal-admin/components/ActDetail.tsx
- src/features/knowledge/legal-admin/components/ActEditDialog.tsx
- src/features/knowledge/legal-admin/components/VersionPreview.tsx
- src/features/knowledge/legal-admin/components/VersionEditDialog.tsx
- src/features/knowledge/legal-admin/components/ImportWizard.tsx
- src/features/knowledge/legal-admin/components/ImportHistoryTab.tsx
- src/features/knowledge/legal-admin/components/SourcesTab.tsx
- src/features/knowledge/legal-admin/__tests__/logic.test.ts
- src/features/knowledge/legal-admin/__tests__/LegalCorpusAdmin.test.tsx
- scripts/test-legal-admin.mjs
- src/features/selftest/scenarios/legal-corpus.ts
- src/components/administration/AdminSidebar.tsx
- src/pages/Administration.tsx
- docs/legal-import-administration.md
- src/features/knowledge/legal-admin/__tests__/api.test.ts

**Bekannte Einschränkungen**

- Die Oberfläche ist ausschließlich für Plattform-Superadmins; die RPCs prüfen legal_corpus_can_write() zusätzlich serverseitig.
- Der Datei-Assistent akzeptiert JSON und XML bis 15 MB. Weitere Adapterformate bleiben über die bestehende API erreichbar, sind aber nicht Teil dieses Assistenten.
- Die Importvorschau kann neue, geänderte und unveränderte Normen nur dann einzeln ausweisen, wenn die Dry-Run-RPC diese Änderungen liefert; sonst werden nur Zählwerte und Konflikte angezeigt.
- Eine Freigabe in der Oberfläche ersetzt keine Rechteklärung; gesperrte Quellen werden nicht automatisch abgerufen.
- Es gibt keine automatische Quellenüberwachung, Veröffentlichung oder Neubewertung von Wissenseinträgen.
- Das Archivieren einer gesamten Akte ist auch mit veröffentlichten Fassungen möglich und verlangt eine Begründung. Veröffentlichte Fassungen bleiben bis zur Depublikation unveränderlich. Verknüpfungen, Fragen, Anmerkungen, Fassungen und Protokolle bleiben unverändert; während der Archivierung sind neue oder geänderte Fassungen gesperrt. Der separate Purge ist nur für archivierte oder nie veröffentlichte Akten zulässig; eine Depublikation allein macht eine früher veröffentlichte Akte nicht purgebar. Er verlangt bei bestehenden Fragen, Anmerkungen oder Verknüpfungen eine ausdrückliche Bestätigung und archiviert die Verknüpfungsereignisse vor dem Entfernen.
- Am 3. Dezember 2026 bestanden 10 Unit-/Komponententests und der PGlite-Datenbanktest. Ein echter Produktivimport, ein realer Quellenabruf und ein Browser-Klicktest wurden nicht ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-text-reader` — Digitaler Gesetzestext und Gesetzesreader
Reiter „Gesetzestext“ in der Gesetzesakte mit einem digitalen Reader für veröffentlichte Fassungen aus dem zentralen Rechtsbestand. Der Reader zeigt Gesetzestitel, Abkürzung, ausgewählte Fassung, Gültigkeitszeitraum, amtliche Fundstelle, Quellenlink, Verifizierungs- und Vollständigkeitsstatus. Ein hierarchisches Inhaltsverzeichnis mit Paragraphen und Artikeln steht links, der vollständige verfügbare Wortlaut der ausgewählten Norm im Hauptbereich; auf mobilen Breiten ist das Inhaltsverzeichnis einklappbar. Die Suche durchsucht Bezeichnung, Überschrift, Wortlaut und Absätze der geladenen Fassung. Links auf Gesetz, Fassung und Norm werden über URL-Parameter direkt teilbar. Die Ansicht trennt die digital gespeicherte Lesefassung ausdrücklich von der rechtsverbindlichen amtlichen Verkündung. Unter dem Normtext erscheint das für die Person sichtbare Fachwissen zur ausgewählten Norm, serverseitig gruppiert nach Beiträgen zur ausgewählten Fassung, zu anderen Fassungen derselben dauerhaften Norm und ohne eindeutigen Fassungsbezug; die Gruppen zeigen nur vorhandene Beiträge und verlinken in die bestehende Wissensansicht. Je Norm zeigen gebündelte Zähler die sichtbaren Wissenseinträge und offenen Fragen im Inhaltsverzeichnis, ohne eine Abfrage pro Eintrag. An der ausgewählten Norm stehen für knowledge.write „Wissensfrage stellen“ und „Bestehendes Wissen zuordnen“ bereit; beide Dialoge übernehmen Gesetzesakte, dauerhafte Normidentität und konkrete Fassung. Bei einer abgeschlossenen historischen Fassung wird zusätzlich deren Gültigkeitsbeginn als Rechtsstand vorausgefüllt, bei laufenden oder zukünftigen Fassungen bleibt das Feld offen. Die Frage wird zusammen mit ihrer Normverknüpfung atomar angelegt, sodass ein ungültiger Norm- oder Fassungsbezug auch die Frage zurückrollt. „Zugeordnetes Wissen öffnen“ springt zum vorhandenen Wissensbereich unter dem Normtext; eine zweite Notiz- oder Kommentardatenbank entsteht nicht. Fehlt eine veröffentlichte oder im Link referenzierte historische Fassung, wird dies mit einem eigenen Empty State und dem weiterhin vorhandenen amtlichen Link der Akte angezeigt; unvollständige Daten werden nicht als vollständig dargestellt. Über einen Stichtag lässt sich die an diesem Tag gültige veröffentlichte Fassung wählen; bereits verkündete zukünftige Fassungen werden mit Verkündungs- und Geltungsdatum angezeigt. Zwei explizit gewählte Fassungen lassen sich mit einer Übersicht aller geänderten Normen und einer spaltengenauen Gegenüberstellung vergleichen. Der Vergleich ordnet Normen ausschließlich über die bestätigte provision_id zu, weist inhaltliche Änderungen, Einfügungen, Aufhebungen, Umnummerierungen, reine Formatänderungen und unklare Datenlagen getrennt aus und hebt hinzugefügte, entfernte und geänderte Textstellen wortgenau hervor. Bei unvollständigen Fassungen wird das Fehlen einer Norm nicht als Einfügung oder Aufhebung ausgegeben; gespeicherte Originaltexte werden nie verändert. Bei zentralen veröffentlichten Rechtsakten stehen dieselben Wissensaktionen und dieselbe Inline-Markierungsaktion zur Verfügung. Nach einer Textmarkierung im Normtext erscheint unter dem Normtext eine kleine Inline-Karte mit „Wissensfrage stellen“, nicht ein schwebendes Popup. Die Aktion übernimmt den markierten Text, Paragraph und Absatz sowie begrenzten Kontext vor und nach der Markierung in den vorhandenen Fragedialog; der markierte Text wird auf 4000 Zeichen, der Kontext auf je 220 Zeichen begrenzt.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawTextReader.tsx`, `src/features/knowledge/laws/components/LawTextComparison.tsx`, `src/features/knowledge/laws/components/LawProvisionKnowledge.tsx`, `src/features/knowledge/laws/components/LawDetail.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `legal_act_version_read`, `law_provision_knowledge_list`, `law_provision_knowledge_counts`, `knowledge_qa_create_question_with_law`, `knowledge_law_link_assign_many`
- **Tabellen:** `legal_acts`, `legal_act_versions`, `legal_provisions`, `legal_provision_versions`, `knowledge_law_links`
- **Abhängigkeiten:** `knowledge.legal-corpus`, `knowledge.laws-catalog`
- **Selbsttests:** `law-text-reader`
- **Unit-Tests:** `src/features/knowledge/laws/reader.test.ts`, `src/features/knowledge/laws/compare.test.ts`, `src/features/knowledge/laws/provisionActions.test.ts`, `src/features/knowledge/laws/provisionPicker.test.ts`, `src/features/knowledge/laws/components/LawProvisionKnowledge.test.tsx`, `src/features/knowledge/laws/components/LawTextComparison.test.tsx`, `src/features/knowledge/laws/components/LawTextReader.test.tsx`, `src/features/knowledge/legal-import/schgPilot.test.ts`, `src/features/knowledge/laws/components/LawDetail.test.tsx`, `src/features/knowledge/laws/hooks.test.tsx`, `src/features/knowledge/laws/selection.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/law-text-reader.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202860000_law_reader_knowledge_actions.sql
- supabase/migrations/20261202850000_knowledge_law_link_provisions.sql
- supabase/migrations/20261202810000_legal_corpus.sql
- src/features/knowledge/laws/reader.ts
- src/features/knowledge/laws/compare.ts
- src/features/knowledge/laws/compare.test.ts
- src/features/knowledge/laws/components/LawTextReader.tsx
- src/features/knowledge/laws/components/LawTextReader.test.tsx
- src/features/knowledge/laws/components/LawProvisionKnowledge.tsx
- src/features/knowledge/laws/components/LawProvisionKnowledge.test.tsx
- src/features/knowledge/laws/provisionActions.ts
- src/features/knowledge/laws/provisionActions.test.ts
- src/features/knowledge/laws/provisionPicker.ts
- src/features/knowledge/laws/provisionPicker.test.ts
- src/features/knowledge/components/AskQuestionDialog.tsx
- src/features/knowledge/components/AskQuestionDialog.test.tsx
- src/features/knowledge/laws/components/LawKnowledgeAssignDialog.tsx
- src/features/knowledge/laws/components/LawKnowledgeAssignDialog.test.tsx
- src/features/knowledge/laws/components/LawTextComparison.tsx
- src/features/knowledge/laws/components/LawTextComparison.test.tsx
- src/features/knowledge/laws/reader.test.ts
- src/features/knowledge/legal-import/schgPilot.test.ts
- src/features/knowledge/laws/components/LawDetail.tsx
- src/features/knowledge/laws/components/LawDetail.module.css
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/hooks.test.tsx
- src/features/knowledge/laws/components/LawDetail.test.tsx
- src/features/selftest/scenarios/law-text-reader.ts
- src/integrations/supabase/types.ts
- docs/law-text-reader.md
- supabase/migrations/20261203910000_central_law_knowledge.sql
- src/features/knowledge/laws/selection.ts
- src/features/knowledge/laws/selection.test.ts

**Bekannte Einschränkungen**

- Der Reader zeigt ausschließlich veröffentlichte Fassungen. Unveröffentlichte Entwürfe und historische Stände ohne veröffentlichte Fassung werden nicht als geltender Text dargestellt.
- Die Suche läuft im Browser über die bereits geladene Fassung; sie ist keine Volltextsuche über alle Fassungen oder den gesamten Bestand.
- Die Darstellung ist eine digitale Lesefassung. Rechtsverbindlich bleibt ausschließlich die amtliche Verkündung; die Ansicht ersetzt keine Rechtsprüfung.
- Ein echter Browser-Klicktest und die Clipboard-API wurden nicht ausgeführt; URL-, Auswahl-, Vergleichs- und Darstellungsregeln sind über Komponenten- und Logiktests abgedeckt.
- Am 3. Dezember 2026 bestanden 18 Reader-, 9 Vergleichs- und 4 Vergleichskomponenten-Tests sowie der synthetische SchG-Pilot. Ein angemeldeter Browser- und ein Live-Selbsttest-Lauf wurden nicht ausgeführt.
- Der Vergleich ist ein Text- und Strukturvergleich der veröffentlichten Fassungen. Er ersetzt keine juristische Bewertung und leitet keine Normidentität aus gleichen Nummern oder Überschriften ab.
- Bei unvollständigen Fassungen bleiben fehlende Normen ausdrücklich unklar; der Vergleich konstruiert keine vollständige historische Fassung aus anderen Ständen.

**Offene Prüfpunkte**

- Keine.

### `knowledge.laws-catalog` — Gesetzeskatalog und Rechtsgrundlagen
Mandantenbezogener Katalog von Gesetzen und Rechtsgrundlagen mit serverseitig geprüfter Anlage, Änderung, Archivierung und Wiederherstellung. Im Wissensmodul als Reiter „Gesetze“ mit Suche, Archivfilter, sichtbaren Wissens- und Offen-Zählern sowie Pflegeaktionen sichtbar. Veröffentlichte zentrale Vorschriften des Super-Admins erscheinen automatisch und ohne lokale Kopie; eigene und zentrale Gesetze lassen sich trennen und persönlich anpinnen. Jedes lokale Gesetz hat eine direkt verlinkbare Detailansicht mit Kopfdaten, amtlichem Link, Kennzahlen, Norm- und Statusfiltern sowie den zugeordneten sichtbaren Wissenseinträgen; zentrale Vorschriften werden im selben Reader gelesen und bieten als Abgeordneter dieselben Wissensfunktionen wie eine lokale Akte: Wissensfrage stellen, bestehendes Wissen zuordnen, Fachwissen und Chronik öffnen. Die Detailansicht zentraler Akten führt die Reiter „Fachwissen“, „Gesetzestext“ und „Chronik“; der Reiter „Parlamentarische Vorgänge“ bleibt lokalen Akten vorbehalten. Fragen und Antworten bleiben ausschließlich in knowledge_questions.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen`, `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawCatalog.tsx`, `src/features/knowledge/laws/components/LawDetail.tsx`, `src/features/knowledge/laws/components/CentralLawDetail.tsx`, `src/features/knowledge/laws/components/LawEditDialog.tsx`, `src/features/knowledge/laws/components/LawKnowledgeAssignDialog.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `laws_list`, `laws_create`, `laws_update`, `laws_archive`, `laws_restore`, `laws_selftest`, `law_catalog_pin_set`, `law_catalog_central_selftest`, `law_knowledge_list`, `knowledge_qa_create_question_with_law`, `knowledge_law_link_assign_many`, `knowledge_law_detail_actions_selftest`, `legislative_memory_selftest`
- **Tabellen:** `laws`, `legal_acts`, `legal_act_versions`, `law_catalog_pins`, `knowledge_law_links`, `knowledge_questions`
- **Abhängigkeiten:** —
- **Selbsttests:** `laws-catalog`, `legislative-memory`
- **Unit-Tests:** `src/features/knowledge/laws/logic.test.ts`, `src/features/knowledge/laws/hooks.test.tsx`, `src/features/knowledge/laws/components/LawDetail.test.tsx`, `src/features/knowledge/laws/components/LawEditDialog.test.tsx`, `src/features/knowledge/laws/components/LawCatalog.test.tsx`, `src/features/knowledge/laws/components/LawKnowledgeAssignDialog.test.tsx`, `src/features/selftest/scenarios/legislative-memory.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/legislative-memory.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202360000_laws_catalog.sql
- supabase/migrations/20261202380000_laws_read_api.sql
- supabase/migrations/20261202390000_law_detail.sql
- supabase/migrations/20261202400000_law_detail_actions.sql
- supabase/migrations/20261202410000_legislative_memory_selftest.sql
- supabase/migrations/20261202440000_knowledge_law_link_lifecycle.sql
- supabase/migrations/20261202890000_law_catalog_central.sql
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/logic.ts
- src/features/knowledge/laws/types.ts
- src/features/knowledge/laws/components/LawCatalog.tsx
- src/features/knowledge/laws/components/LawDetail.tsx
- src/features/knowledge/laws/components/CentralLawDetail.tsx
- src/features/knowledge/laws/components/LawDetail.module.css
- src/features/knowledge/laws/components/LawEditDialog.tsx
- src/features/knowledge/laws/components/LegalActPicker.tsx
- src/features/knowledge/laws/components/LawCatalog.module.css
- src/features/knowledge/laws/components/LawDetail.test.tsx
- src/features/knowledge/laws/components/LawEditDialog.test.tsx
- src/features/knowledge/laws/components/LawCatalog.test.tsx
- src/features/knowledge/components/KnowledgeWorkspace.tsx
- src/router/routes.tsx
- src/features/selftest/scenarios/laws-catalog.ts
- src/features/selftest/scenarios/laws-links.ts
- src/features/selftest/scenarios/legislative-memory.ts
- src/features/selftest/scenarios/legislative-memory.test.ts
- scripts/test-knowledge-law-links.mjs
- src/integrations/supabase/types.ts
- supabase/migrations/20261203910000_central_law_knowledge.sql
- src/features/knowledge/laws/components/LawKnowledgeOverview.tsx

**Bekannte Einschränkungen**

- Die Oberfläche bietet keinen Hard-Delete; Archivieren blendet den Eintrag aus und erhält alle bestehenden Wissensverknüpfungen. Zuordnungen zu Wissenseinträgen sind im separaten Eintrag knowledge.law-links erfasst.
- Die Detailansicht erlaubt für aktive Gesetze das atomare Anlegen einer offenen Wissensfrage und die Sammelzuordnung bestehender aktiver Einträge – auch unbeantworteter; Antworten selbst werden nicht in der Gesetzesakte erstellt.
- Die Kennzahl „Aktuell geprüft“ bewertet die fachliche Prüfung der Wissensantwort. Ein hinterlegter Rechtsstand ist keine Bestätigung, dass der Gesetzestext aktuell oder verifiziert ist.
- Die Gesetzesakte selbst zeigt keinen vollständigen Gesetzestext; dafür dient der separate Reiter knowledge.law-text-reader. KI-Auswertungen sind nicht Teil der Ansicht, und der amtliche Link verlässt die Anwendung. PARLIS-Vorgangszuordnungen sind im Reiter „Parlamentarische Vorgänge“ sichtbar.
- Zentrale Vorschriften werden ohne lokale laws-Kopie schreibgeschützt gelesen. Eigene Wissensverknüpfungen, Vorgänge und Chronik benötigen weiterhin eine lokale Gesetzesakte; das Anpinnen verändert keine zentrale Rechtsquelle.
- Die Geltungsbereiche im Dialog sind Baden-Württemberg, Bund, Europäische Union und Sonstige; bestehende kommunale Einträge bleiben mit ihrer bisherigen Auswahl bearbeitbar.
- Direkte Tabellenschreibzugriffe sind gesperrt; Pflege ausschließlich über die RPCs.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-legal-act-link` — Verknüpfung interner Gesetzesakten mit öffentlichen Rechtsvorschriften
Optionale Zuordnung einer mandantenbezogenen Gesetzesakte zu einer öffentlichen Rechtsvorschrift aus legal_acts. Die Zuordnung ist eine reine Referenz: Titel, Fassungen und Normen des öffentlichen Bestands bleiben unabhängig, Wissensbezüge und PARLIS-Verknüpfungen werden weder verändert noch gelöscht. Der Gesetzesdialog bietet eine durchsuchbare Auswahl nach Titel, Kurzbezeichnung, amtlicher Abkürzung und Rechtsgebiet. Ähnliche Treffer erscheinen als unverbindliche Vorschläge und werden erst durch einen ausdrücklichen Klick übernommen. Eine bereits anderweitig im Büro verwendete Vorschrift wird markiert und gesperrt; zusätzlich verhindert ein partieller Unique-Index doppelte Zuordnungen innerhalb eines Mandanten. Anlage und Änderung mit Zuordnung laufen jeweils atomar über eigene RPCs; bestehende laws_create/laws_update-Aufrufe bleiben unverändert. Jede Änderung wird append-only in law_legal_act_link_events protokolliert. Die Detailansicht zeigt die verknüpfte öffentliche Vorschrift getrennt von den internen Katalogdaten.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen`, `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LegalActPicker.tsx`, `src/features/knowledge/laws/components/LawEditDialog.tsx`, `src/features/knowledge/laws/components/LawDetail.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `laws_legal_act_search`, `laws_create_linked`, `laws_update_linked`, `laws_legal_act_link_audit`
- **Tabellen:** `laws`, `legal_acts`, `law_legal_act_link_events`
- **Abhängigkeiten:** `knowledge.laws-catalog`, `knowledge.legal-corpus`
- **Selbsttests:** `laws-catalog`
- **Unit-Tests:** `src/features/knowledge/laws/logic.test.ts`, `src/features/knowledge/laws/hooks.test.tsx`, `src/features/knowledge/laws/components/LawEditDialog.test.tsx`, `src/features/knowledge/laws/components/LawDetail.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/law-legal-act-link.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202840000_laws_legal_act_link.sql
- src/features/knowledge/laws/components/LegalActPicker.tsx
- src/features/knowledge/laws/components/LawEditDialog.tsx
- src/features/knowledge/laws/components/LawDetail.tsx
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/logic.ts
- src/features/knowledge/laws/types.ts
- src/features/knowledge/laws/logic.test.ts
- src/features/knowledge/laws/hooks.test.tsx
- src/features/knowledge/laws/components/LawEditDialog.test.tsx
- src/features/knowledge/laws/components/LawDetail.test.tsx
- src/features/selftest/scenarios/laws-catalog.ts
- scripts/test-laws-catalog.mjs
- src/integrations/supabase/types.ts

**Bekannte Einschränkungen**

- Die Zuordnung ersetzt keine Rechtsprüfung und übernimmt keine Titel automatisch. Ähnliche Titel bleiben unverbindliche Vorschläge.
- Je Mandant ist dieselbe öffentliche Rechtsvorschrift nur einmal zugeordnet. Eine archivierte Akte behält ihre Zuordnung; zum Umschreiben muss sie zuerst wiederhergestellt und die bisherige Zuordnung entfernt werden.
- Der öffentliche Bestand wird durch die Zuordnung nicht verändert. Ein interner Katalog kann ohne zentrale Vorschrift oder ohne veröffentlichte Fassung weiterverwendet werden.
- Die konkrete Datenbankzuordnung, Dublettensperre und das Audit-Protokoll werden mit zwei Mandanten im PGlite-Test geprüft; ein angemeldeter Browser-Klicktest wurde nicht ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-links` — Zuordnung von Wissenseinträgen zu Gesetzen und Normen
Mandantenbezogene Junction zwischen bestehenden Wissensfragen und dem Gesetzeskatalog. Sie speichert Verweise, optionale Freitextangaben, den Rechtsstand sowie optional eine dauerhafte Normidentität und ausdrücklich eine konkrete historische Normfassung; Fragen und Antworten bleiben ausschließlich in knowledge_questions. Ein Bezug kann sich auf das Gesetz insgesamt, eine provision_id oder zusätzlich auf eine legal_provision_version_id beziehen; mehrere Gesetzes- und Normbezüge bleiben möglich. Bestehende provision_reference- und legal_as_of-Werte werden weder ersetzt noch gelöscht. Automatisch erkannte Übereinstimmungen werden nur als Bestätigungsvorschlag angeboten; Nummern oder Labels lösen nie automatisch eine Identität auf. Aktive Fragen tragen Bezüge auch ohne Antwort, über dieselben revisionsgeprüften RPCs. Der Server prüft bei jedem Schreibweg die Kette Mandant, Gesetz, Rechtsakt, Norm, veröffentlichte Normfassung und die Zusammengehörigkeit von Norm und Fassung; ein Wechsel des Rechtsakts an einem Gesetz mit strukturierten Bezügen wird abgewiesen. Die Zuordnungsdialoge bieten eine hierarchische Normauswahl aus dem vorhandenen Normbaum und eine optionale Fassungswahl. Die Gesetzesdetailansicht zeigt alle Bezüge und bietet für knowledge.write eine atomare neue Wissensfrage, eine durchsuchbare Sammelzuordnung bestehender aktiver Einträge sowie Bearbeitung und Entfernung. Im digitalen Reader stehen dieselben Schreibwege direkt an der ausgewählten Norm bereit; Norm, Fassung und ein eindeutiger historischer Rechtsstand werden vorausgefüllt, und gebündelte Zähler zeigen sichtbares Wissen und offene Fragen je Norm. Beim Zusammenführen werden fehlende Bezüge samt bestätigter IDs dedupliziert auf die Zielfrage kopiert und die Quellzeilen nachvollziehbar abgelöst; beim Wiederherstellen werden sie ohne Wissensverlust reaktiviert. Historische Fassungsbezüge werden dabei nicht auf neuere Fassungen umgeschrieben. Das Limit von 100 Bezügen je Eintrag wird in der Datenbank atomar durchgesetzt. Seit dem 3. Dezember 2026 können auch zentrale, veröffentlichte Rechtsakte ohne lokale Gesetzeskopie direkt Wissensbezüge tragen: Ein Bezug setzt entweder law_id oder legal_act_id, nie beide. Die vorhandenen RPCs erkennen den Scope serverseitig über dieselbe Berechtigungsprüfung; Gesetzesakte, Rechtsakt, Norm und Fassung werden gemeinsam validiert. Zentrale Wissenslisten, Normzähler, Zuordnung und Chronik nutzen damit dieselben Regeln wie lokale Akten.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/components/KnowledgeLawLinksPanel.tsx`, `src/features/knowledge/components/KnowledgeLawLinkDialog.tsx`, `src/features/knowledge/laws/components/LawDetail.tsx`, `src/features/knowledge/laws/components/LawKnowledgeAssignDialog.tsx`, `src/features/knowledge/laws/components/LegalProvisionPicker.tsx`, `src/features/knowledge/laws/components/LawProvisionKnowledge.tsx`, `src/features/knowledge/laws/components/LawKnowledgeOverview.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_law_link_create`, `knowledge_law_link_update`, `knowledge_law_link_remove`, `knowledge_law_link_assign_many`, `knowledge_qa_create_question_with_law`, `knowledge_law_links_selftest`, `knowledge_law_detail_actions_selftest`, `knowledge_law_links_lifecycle_selftest`, `knowledge_law_links_enforce_limit`, `knowledge_law_link_validate_provision`, `laws_legal_act_link_guard`, `legislative_memory_selftest`, `law_knowledge_list`, `law_provision_knowledge_list`, `law_provision_knowledge_counts`, `knowledge_law_scope`
- **Tabellen:** `knowledge_law_links`, `knowledge_questions`, `knowledge_question_events`, `laws`, `legal_acts`, `legal_act_versions`, `legal_provisions`, `legal_provision_versions`
- **Abhängigkeiten:** —
- **Selbsttests:** `laws-links`, `legislative-memory`
- **Unit-Tests:** `src/features/knowledge/laws/logic.test.ts`, `src/features/knowledge/laws/provisionActions.test.ts`, `src/features/knowledge/laws/provisionPicker.test.ts`, `src/features/knowledge/laws/components/LegalProvisionPicker.test.tsx`, `src/features/knowledge/laws/components/LawProvisionKnowledge.test.tsx`, `src/features/knowledge/laws/hooks.test.tsx`, `src/features/knowledge/components/KnowledgeLawLinksPanel.test.tsx`, `src/features/knowledge/laws/components/LawDetail.test.tsx`, `src/features/knowledge/laws/components/LawKnowledgeAssignDialog.test.tsx`, `src/features/knowledge/components/AskQuestionDialog.test.tsx`, `src/features/selftest/scenarios/legislative-memory.test.ts`, `src/features/knowledge/laws/selection.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/legislative-memory.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202860000_law_reader_knowledge_actions.sql
- supabase/migrations/20261202850000_knowledge_law_link_provisions.sql
- supabase/migrations/20261202370000_knowledge_law_links.sql
- supabase/migrations/20261202380000_laws_read_api.sql
- supabase/migrations/20261202390000_law_detail.sql
- supabase/migrations/20261202400000_law_detail_actions.sql
- supabase/migrations/20261202410000_legislative_memory_selftest.sql
- supabase/migrations/20261202440000_knowledge_law_link_lifecycle.sql
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/types.ts
- src/features/knowledge/laws/logic.ts
- src/features/knowledge/laws/provisionActions.ts
- src/features/knowledge/laws/provisionActions.test.ts
- src/features/knowledge/laws/provisionPicker.ts
- src/features/knowledge/laws/provisionPicker.test.ts
- src/features/knowledge/laws/components/LegalProvisionPicker.tsx
- src/features/knowledge/laws/components/LegalProvisionPicker.test.tsx
- src/features/knowledge/laws/components/LawProvisionKnowledge.tsx
- src/features/knowledge/laws/components/LawProvisionKnowledge.test.tsx
- src/features/knowledge/laws/components/LawCatalog.tsx
- src/features/knowledge/components/KnowledgeLawLinksPanel.tsx
- src/features/knowledge/components/KnowledgeLawLinkDialog.tsx
- src/features/knowledge/components/KnowledgeQuestionCard.tsx
- src/features/knowledge/components/presentation.ts
- src/features/knowledge/components/KnowledgeLawLinksPanel.test.tsx
- src/features/knowledge/laws/components/LawDetail.tsx
- src/features/knowledge/laws/components/LawDetail.test.tsx
- src/features/knowledge/laws/components/LawKnowledgeAssignDialog.tsx
- src/features/knowledge/laws/components/LawKnowledgeAssignDialog.test.tsx
- src/features/knowledge/components/AskQuestionDialog.test.tsx
- src/features/selftest/scenarios/laws-links.ts
- src/features/selftest/scenarios/legislative-memory.ts
- src/features/selftest/scenarios/legislative-memory.test.ts
- scripts/test-knowledge-law-links.mjs
- src/integrations/supabase/types.ts
- supabase/migrations/20261203910000_central_law_knowledge.sql
- src/features/knowledge/laws/selection.ts
- src/features/knowledge/laws/selection.test.ts
- src/features/knowledge/laws/components/LawKnowledgeOverview.tsx
- src/features/knowledge/laws/components/CentralLawDetail.tsx
- src/features/selftest/scenarios/law-text-reader.ts

**Bekannte Einschränkungen**

- Ein Wissenseintrag trägt höchstens 100 aktive Gesetzesbezüge; die Anlage darüber hinaus bricht den gesamten Schreibpfad ab.
- Strukturierte Normbezüge setzen voraus, dass das Gesetz mit einem Rechtsakt des zentralen Bestands verknüpft ist. Ohne diese Verknüpfung bleibt ausschließlich der bisherige Freitextweg verfügbar.
- Ein Fassungsbezug ist nur zu einer veröffentlichten Normfassung möglich und wird beim Wechsel des Rechtsakts nicht automatisch umgeschrieben.
- Die Sammelzuordnung verarbeitet höchstens 50 aktive Wissenseinträge pro Aufruf; archivierte, zusammengeführte und unsichtbare Einträge werden übersprungen.
- Die neue Wissensfrage wird als offene Frage mit Gesetzesbezug angelegt; eine Antwort entsteht weiterhin ausschließlich über die bestehende Wissenslogik.
- Beim Wiederherstellen einer zusammengeführten Frage bleiben bearbeitete Kopien und Kopien auf bereits archivierten Zwischenzielen erhalten; nur unveränderte, vom Zusammenführen erzeugte Kopien auf einer aktiven Zielfrage entfallen.
- Archivierte Gesetze bleiben an bestehenden Zuordnungen lesbar, können aber nicht neu zugeordnet werden.
- Das Zuordnungslimit wird im Server-Selbsttest nicht ausgeschöpft; der atomare Abbruch über 100 Bezüge ist im PGlite-Datenbanktest belegt.
- Am 2. Dezember 2026 wurden die PGlite- und Vitest-Prüfungen bestanden. Ein angemeldeter Browser-Klicktest und ein echter Lauf im Selbsttest-Center wurden mangels Testkonto nicht ausgeführt; die Bedienung der Zuordnungsdialoge gilt daher nicht als im Browser bestanden.
- Ein übersprungener Server-Selbsttest wird seit dem 2. Dezember 2026 als `skipped` geführt und blockiert den Gesamtlauf; er zählt nicht als bestandener Schritt.
- Am 3. Dezember 2026 bestanden die Zwei-Büro-, Fassungs- und Privatfrageprüfungen in PGlite; historische Fassungsbezüge und offene Fragen blieben erhalten. Ein angemeldeter Browser- und ein Live-Selbsttest-Lauf wurden nicht ausgeführt.
- Zentrale Rechtsakte haben keine lokalen PARLIS-Vorgangsverknüpfungen; der Reiter „Parlamentarische Vorgänge“ bleibt lokalen Gesetzesakten vorbehalten. Die Chronik zentraler Akten führt Wissen und Wissensereignisse, keine öffentlichen Vorgänge.
- Die zentrale Detailansicht und die Markierungsaktion wurden mit Komponenten- und Datenbanktests geprüft, aber nicht in einem angemeldeten Browser visuell begutachtet.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-proceedings` — Zuordnung parlamentarischer Vorgänge zu Gesetzen
Mandantenbezogene Junction zwischen dem Gesetzeskatalog und den importierten PARLIS-Vorgängen. Sie speichert nur Verweise und die fachliche Einordnung (Gesetzentwurf, Änderungsantrag, Parlamentarische Anfrage, Antrag, Stellungnahme, Umsetzung und Evaluation, Sonstiger Bezug) sowie optionalen Normbezug und Notiz. PARLIS-Titel, Drucksachen und Texte werden weder kopiert noch verändert. Zusammengesetzte Fremdschlüssel halten Mandant und Gesetz sowie Wahlperiode und Vorgang konsistent; ein Vorgang ist je Gesetz und Beziehungstyp nur einmal zugeordnet. Geschrieben wird ausschließlich über berechtigungsgeprüfte, revisionssichere RPCs; eine append-only-Historie dokumentiert Anlage, Änderung und Entfernung. Archivierte Gesetze behalten ihre Zuordnungen. In der Gesetzesakte zeigt der Reiter „Parlamentarische Vorgänge“ die Zuordnungen gefiltert nach Wahlperiode und Beziehungstyp, paginiert und mit PARLIS-Detailansicht und Originaldokument. Der Auswahldialog nutzt die vorhandene PARLIS-Suche oder eine manuell eingegebene Vorgangs-ID; in der PARLIS-Ansicht zeigt jede Vorgangskarte die internen Gesetzesbezüge kompakt, verlinkt in die gefilterte Gesetzesakte und bietet die Aktion „Gesetz zuordnen“ für ein oder mehrere Gesetze. Die Bezüge werden für sichtbare Vorgänge gebündelt geladen; es gibt keine automatische Zuordnung und keine automatische Übernahme von Regierungsantworten.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawDetail.tsx`, `src/features/knowledge/laws/components/LawProceedingsPanel.tsx`, `src/features/knowledge/laws/components/LawProceedingAssignDialog.tsx`, `src/features/parlis/DocumentCard.tsx`, `src/features/parlis/ProceedingDetails.tsx`, `src/features/knowledge/laws/components/LawProceedingLinks.tsx`, `src/features/knowledge/laws/components/LawProceedingLawAssignDialog.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/proceedingsHooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `law_proceeding_link_create`, `law_proceeding_link_update`, `law_proceeding_link_remove`, `law_proceeding_list`, `law_proceeding_targets`, `law_proceedings_selftest`, `law_proceedings_record_event`
- **Tabellen:** `law_proceedings`, `law_proceeding_events`, `laws`, `parlis_proceedings`
- **Abhängigkeiten:** —
- **Selbsttests:** `law-proceedings`
- **Unit-Tests:** `src/features/knowledge/laws/proceedings.test.ts`, `src/features/knowledge/laws/proceedingsHooks.test.tsx`, `src/features/knowledge/laws/components/LawDetail.test.tsx`, `src/features/knowledge/laws/components/LawProceedingsPanel.test.tsx`, `src/features/knowledge/laws/components/LawProceedingAssignDialog.test.tsx`, `src/features/knowledge/laws/components/LawProceedingLinks.test.tsx`, `src/features/knowledge/laws/components/LawProceedingLawAssignDialog.test.tsx`, `src/features/parlis/ParlisView.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/legislative-memory.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202460000_law_proceedings.sql
- supabase/migrations/20261202470000_law_proceeding_list.sql
- src/features/knowledge/laws/proceedings.ts
- src/features/knowledge/laws/proceedingsHooks.ts
- src/features/knowledge/laws/components/LawProceedingsPanel.tsx
- src/features/knowledge/laws/components/LawProceedingAssignDialog.tsx
- src/features/selftest/scenarios/law-proceedings.ts
- scripts/test-law-proceedings.mjs
- src/integrations/supabase/types.ts
- supabase/migrations/20261202480000_law_proceeding_targets.sql
- src/features/parlis/ParlisView.tsx
- src/features/parlis/ParlisView.test.tsx
- src/features/knowledge/laws/components/LawProceedingLinks.test.tsx
- src/features/knowledge/laws/components/LawProceedingLawAssignDialog.test.tsx

**Bekannte Einschränkungen**

- Der Reiter legt Zuordnungen an und zeigt sie an; Bearbeiten und Entfernen sind über die berechtigungsgeprüften RPCs und Hooks vorhanden, aber noch nicht bedienbar.
- Die PARLIS-Ansicht ordnet ebenfalls nur an; bestehende Bezüge lassen sich dort anzeigen und öffnen, aber nicht ändern oder entfernen.
- Der Beziehungstyp ist eine fachliche Einordnung und kein amtlicher Verfahrensstatus; PARLIS-Originaldaten bleiben unverändert und werden nicht dupliziert.
- Interne Anmerkungen und Bezüge liefert ausschließlich der mandantenbezogene RPC für aktive Mitgliedschaften; öffentliche PARLIS-Daten enthalten sie nicht.
- Mandantenübergreifende Schreibversuche, zusammengesetzte Fremdschlüssel und die PARLIS-Schreibsperre prüft der separate PGlite-Datenbanktest; ein Browserpfad wird nicht geprüft.
- Am 2. Dezember 2026 wurden die PGlite- und Vitest-Prüfungen bestanden. Die Zuordnung aus der Gesetzesakte und aus PARLIS wurde nicht angemeldet im Browser durchgeklickt; ein Selbsttest-Center-Lauf fand nicht statt.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-chronicle` — Chronik der Gesetzesakte
Dritter Reiter der Gesetzesakte, der die zugeordneten öffentlichen PARLIS-Vorgänge, die zugeordneten internen Wissenseinträge und ausgewählte fachlich relevante Wissensereignisse (Prüfung, Prüfanforderung, Gesetzesbezug) aus den bestehenden Tabellen und Historien zusammenführt. Es gibt keine redundante Timeline-Tabelle: Die begrenzte Read-RPC law_chronology vereinigt die Quellen serverseitig, prüft die aktive Büromitgliedschaft, filtert nach Informationsart, Zeitraum und Paragraphenbezug und liefert eine nach Ereignisdatum absteigend sortierte Seite. Die Oberfläche gruppiert nach Jahren, zeigt Wahlperioden nur aus expliziten PARLIS-Angaben, unterscheidet öffentliche Dokumente und internes Wissen über Badge, Farbe und Quellenlink und trennt Ereignis-, Wissensstand-, Rechtsstand- und technisches Erfassungsdatum. Interne Einträge erhalten nie allein aus ihrem Erfassungsdatum eine Wahlperiode. Für zentrale veröffentlichte Rechtsakte liefert dieselbe Chronik die Wissensbezüge und Wissensereignisse ohne lokale Aktenkopie; PARLIS-Vorgänge bleiben mangels lokaler Vorgangsverknüpfung außen vor.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawDetail.tsx`, `src/features/knowledge/laws/components/LawChronologyPanel.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/chronologyHooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `law_chronology`
- **Tabellen:** `law_proceedings`, `parlis_proceedings`, `knowledge_questions`, `knowledge_law_links`, `knowledge_question_events`, `laws`, `legal_acts`
- **Abhängigkeiten:** —
- **Selbsttests:** `law-proceedings`
- **Unit-Tests:** `src/features/knowledge/laws/chronology.test.ts`, `src/features/knowledge/laws/chronologyHooks.test.tsx`, `src/features/knowledge/laws/components/LawChronologyPanel.test.tsx`, `src/features/knowledge/laws/components/LawDetail.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/legislative-memory.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202490000_law_chronology.sql
- src/features/knowledge/laws/chronology.ts
- src/features/knowledge/laws/chronologyHooks.ts
- src/features/knowledge/laws/components/LawChronologyPanel.tsx
- src/features/knowledge/laws/components/LawChronologyPanel.module.css
- src/features/knowledge/laws/components/LawDetail.tsx
- src/features/selftest/scenarios/law-proceedings.ts
- scripts/test-law-proceedings.mjs
- src/integrations/supabase/types.ts
- supabase/migrations/20261203910000_central_law_knowledge.sql
- src/features/knowledge/laws/components/CentralLawDetail.tsx

**Bekannte Einschränkungen**

- Die Chronik ist eine Leseansicht; sie legt keine Ereignisse an und verändert keine Quellobjekte.
- Für internes Wissen existiert kein separates historisches Ereignisdatum. Die Chronik nutzt das Dokumentationsdatum der Antwort und weist Wissensstand, Rechtsstand und Erfassungsdatum getrennt aus; eine Wahlperiode wird daraus nicht abgeleitet.
- Wissensereignisse sind auf Prüfung, Prüfanforderung sowie Anlage und Änderung eines Gesetzesbezugs begrenzt; jede Metadatenänderung würde die Chronik überladen.
- Ein Browserpfad und die visuelle Darstellung werden nicht automatisiert geprüft; die Regeln, der Hook und die Komponente sind durch Vitest abgedeckt.
- Am 2. Dezember 2026 wurde die Chronik über zwei Wahlperioden (17 und 18) im PGlite-Test geprüft; die PGlite- und Vitest-Prüfungen bestanden. Ein angemeldeter Browserlauf und ein Lauf im Selbsttest-Center wurden nicht ausgeführt und gelten nicht als bestandener Geschäftsprozess.
- Bei zentralen Rechtsakten enthält die Chronik keine öffentlichen PARLIS-Vorgänge, weil diese nur an lokalen Gesetzesakten hängen.

**Offene Prüfpunkte**

- Keine.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
