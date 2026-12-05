# Wissensbereich

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/wissen.json`). Nicht von Hand bearbeiten._

**Zweck:** Fragen im Büro stellen und beantworten, Antworten prüfen, mit Quellen, Tags und Anhängen versehen und die Gültigkeit überwachen.

## Kennzahlen

- Funktionen: **34** in **9** Unterbereichen
- implementiert: **34**, teilweise: **0**, deaktiviert: **0**, potenziell verwaist: **0**
- ohne zugeordneten Test: **5**
- ohne Dokumentationsverweis: **12**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `knowledge.management` Wissensverwaltung | Administration | administrativ | implementiert | rollenabhängig | kein Test |
| `knowledge.answer` Frage beantworten | Antworten | fachlich | implementiert | UI | Selbsttest |
| `knowledge.short-answer` Kurzantwort neben der Langantwort | Antworten | fachlich | implementiert | UI | Selbsttest |
| `knowledge.global-question` Globale Wissensfrage aus jedem Bereich | Fragen | fachlich | implementiert | UI | teilweise |
| `knowledge.ask` Wissensfrage stellen | Fragen | fachlich | implementiert | UI | Selbsttest |
| `knowledge.legal-usage` Aggregierte Nutzung des Rechtsbestands inklusive Suche und Normaufrufen | Gesetzeskatalog | administrativ | implementiert | rollenabhängig | Selbsttest |
| `knowledge.law-change-impacts` Auswirkungen von Normänderungen auf Wissen und Fraktionsvermerke | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.legal-watchlist` Beobachtungsliste für Gesetzesakten und kuratierte Themen | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.law-chronicle` Chronik der Gesetzesakte | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.law-text-reader` Digitaler Gesetzestext und Gesetzesreader | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.law-faction-notes` Fraktionsweiter Fachvermerk an Normen | Gesetzeskatalog | fachlich | implementiert | rollenabhängig | Selbsttest |
| `knowledge.law-topics` Gesetzesthemen und Ministeriumsvorschläge | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.legal-quality` Importprüfung, Konfliktworkflow und Qualitätsdashboard | Gesetzeskatalog | administrativ | implementiert | rollenabhängig | Selbsttest |
| `knowledge.law-provision-notes` Mandantenprivate Norm-Notizen | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.law-search-assist` Normensuche, Suchvorschläge, Synonyme und Suchhistorie | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.legal-import` Quellunabhängiger Import strukturierter Gesetzesfassungen | Gesetzeskatalog | fachlich | implementiert | systemseitig | Selbsttest |
| `knowledge.law-fulltext-search` Serverseitige Volltextsuche im Gesetzeswortlaut | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.law-annotations` Textmarker, private Notizen, Erwähnungen und Aufgabenbezüge am Gesetzestext | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.legal-admin` Verwaltung des zentralen Rechtsdatenbestands und Import von Gesetzesfassungen | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.legal-corpus` Zentraler Bestand öffentlicher Rechtsvorschriften | Gesetzeskatalog | fachlich | implementiert | systemseitig | Selbsttest |
| `knowledge.laws-catalog` Zentraler Gesetzeskatalog und Rechtsgrundlagen | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
| `knowledge.law-proceedings` Zuordnung parlamentarischer Vorgänge zu zentralen Rechtsakten | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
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

`abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`, `admin`, `system`, `superadmin`, `parlamentarischer_berater`

## Datenbanktabellen

`knowledge_document_collaborators`, `knowledge_document_permissions`, `knowledge_document_snapshots`, `knowledge_document_topics`, `knowledge_document_versions`, `knowledge_documents`, `knowledge_law_links`, `knowledge_qa_notification_deliveries`, `knowledge_question_attachments`, `knowledge_question_comments`, `knowledge_question_events`, `knowledge_question_followers`, `knowledge_question_outdated_reports`, `knowledge_question_sources`, `knowledge_question_summaries`, `knowledge_question_tags`, `knowledge_question_topics`, `knowledge_questions`, `knowledge_tags`, `law_catalog_pins`, `law_fraktion_notes`, `law_private_notes`, `law_proceeding_events`, `law_proceedings`, `law_provision_note_events`, `law_provision_note_mentions`, `law_provision_notes`, `law_task_links`, `law_text_highlights`, `legal_act_topics`, `legal_act_versions`, `legal_acts`, `legal_hyphenation_reports`, `legal_import_conflict_events`, `legal_import_conflicts`, `legal_import_findings`, `legal_import_runs`, `legal_norm_daily_views`, `legal_provision_versions`, `legal_provisions`, `legal_search_daily_stats`, `legal_search_history`, `legal_search_synonyms`, `legal_source_documents`, `legal_sources`, `legal_watchlist`, `notification_types`, `notifications`, `parlis_ministry_assignments`, `parlis_ministry_topics`, `parlis_proceedings`, `profiles`, `tasks`, `tenants`, `topic_module_settings`, `topics`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `access-boundaries` | Zugriffsschutz (Bürogrenzen und Entscheiderrolle) | 2 | 14 | — |
| `knowledge-lifecycle` | Wissen: Fragen, Antworten und manuelle Prüfung | 3 | 7 | — |
| `law-proceedings` | Vorgangszuordnungen zu Gesetzen | 7 | 24 | — |
| `law-text-reader` | Digitaler Gesetzestext | 12 | 47 | — |
| `laws-catalog` | Gesetzeskatalog: zentraler Rechtsbestand | 11 | 16 | — |
| `laws-links` | Gesetzeszuordnungen | 9 | 25 | — |
| `legal-corpus` | Zentraler Rechtsbestand | 12 | 33 | — |
| `legislative-memory` | Gesetzesgedächtnis: vollständiger Lebenszyklus | 7 | 10 | — |

## Selbsttest-Schritte

Diese Schritte führen die Szenarien aus; „letzter Lauf“ stammt aus `src/features/selftest/last-runs.json`, nicht aus dieser Doku.

| Szenario | Schritt | Bezeichnung | Art | letzter Lauf |
|---|---|---|---|---|
| `access-boundaries` | `tenant-user-role-type` | Benutzeranlage trennt Büro- und Fraktionsrollen | logic | — |
| `access-boundaries` | `fraktion-decisions-release` | Fraktionsverfahren bleiben bis zur gesonderten Abnahme gesperrt | workflow | — |
| `access-boundaries` | `fraktion-role-separation` | Fraktionsrollen geben keine Büroflags und keine Rechte in fremden Mandanten | workflow | — |
| `access-boundaries` | `mywork-new-counts-boundary` | Neu-Zähler bleiben beim eigenen Konto im gewählten Büro | workflow | — |
| `access-boundaries` | `office-profile-projection` | Die Büro-Personenliste liefert die freigegebenen Profilfelder | workflow | — |
| `access-boundaries` | `fraktion-tenant-topology` | Fraktionszuordnungen sind gültig und bleiben in der Plattformverwaltung | workflow | — |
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
| `knowledge-lifecycle` | `query-scope-guard` | Abfragen ohne gültige ID oder aktiven Mandanten verhindern | logic | — |
| `knowledge-lifecycle` | `query-roots` | Wissens- und Gesetzeswurzel invalidieren gemeinsam | logic | — |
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
| `law-proceedings` | `parlis-law-assign` | Gebündelte Gesetzesbezüge, Pflege und Zuordnung aus PARLIS | logic | — |
| `law-proceedings` | `chronology-rules` | Chronik: Gruppierung, Datumsarten und Filterregeln | logic | — |
| `law-proceedings` | `chronology-read` | Chronik lesen, filtern und Mandantengrenze prüfen | db | — |
| `law-proceedings` | `proceedings-lifecycle` | Zuordnen, ändern, entfernen, archivieren und Verlauf prüfen | db | — |
| `law-proceedings` | `tenant-read-scope` | Lesen bleibt auf das eigene Büro begrenzt; direkte Schreibpfade sind gesperrt | db | — |
| `law-proceedings` | `proceeding-targets` | Gebündelte Gesetzesbezüge für PARLIS-Vorgänge lesen | db | — |
| `law-proceedings` | `proceeding-read` | Filterbare Vorgangsliste über law_proceeding_list lesen | db | — |
| `law-text-reader` | `reader-rules` | Reader: URL, Hierarchie, Suche und Fassungsauswahl | logic | — |
| `law-text-reader` | `law-watch-notification-rules` | Beobachtungsmeldungen: betroffene Normen und Direktvergleich | logic | — |
| `law-text-reader` | `paragraph-anchor-rules` | Kollisionsfreie Absatz-Anker und Deep-Link-Kompatibilität | logic | — |
| `law-text-reader` | `fulltext-rules` | Bestandsweite Volltextsuche: Snippet, Pfad und Grenzen | logic | — |
| `law-text-reader` | `shared-law-label-rules` | Gemeinsame Fassungs-, Status-, Vollständigkeits- und Verifizierungslabels | logic | — |
| `law-text-reader` | `reading-mode-rules` | Ablenkungsfreier Lesemodus: Grenzen, Textbreite und Normalisierung | logic | — |
| `law-text-reader` | `reading-navigation-rules` | Normnavigation, Tastaturkürzel und Erhalt der Normidentität | logic | — |
| `law-text-reader` | `inline-highlight-rules` | Persönliche Markierungen im Normtext eindeutig anzeigen | logic | — |
| `law-text-reader` | `comparison-rules` | Stichtag, Zukunftsfassungen und Änderungsvergleich | logic | — |
| `law-text-reader` | `provision-knowledge-rules` | Strukturierte Normauswahl und Wissensgruppen | logic | — |
| `law-text-reader` | `published-version-read` | Read-RPC einer veröffentlichten Fassung | db | — |
| `law-text-reader` | `fulltext-search` | Volltextsuche gegen den veröffentlichten Bestand | db | — |
| `law-text-reader` | `search-assist-rules` | Normensuche, Vorschläge und Suchhistorie: Regeln | logic | — |
| `law-text-reader` | `search-assist-db` | Suchvorschläge und persönliche Historie gegen den Bestand | db | — |
| `law-text-reader` | `annotation-rules` | Markierungen, Notizen, Erwähnungen und Aufgabenbezüge | logic | — |
| `law-text-reader` | `task-outcome-rules` | Getrennte Erfolgspfade für Aufgabe, Normbezug und Benachrichtigung | logic | — |
| `law-text-reader` | `annotations-db` | Gesetzesnotizen: Markierung und private Notiz an einer veröffentlichten Fassung | db | — |
| `laws-catalog` | `law-topic-ministry` | Zuständigkeit aus Gesetzesthemen der laufenden Wahlperiode vorschlagen | logic | — |
| `laws-catalog` | `detail-rules` | Detailroute und Geltungsbereich | logic | — |
| `laws-catalog` | `central-catalog-read` | Zentrale Katalogliste, optionale Titelsuche und Mandantengrenze lesen | db | — |
| `laws-catalog` | `central-catalog-cursor` | Katalogseiten über Cursor blättern und Seitengrenze offenlegen | db | — |
| `laws-catalog` | `central-catalog-selftest` | Zentrale Sichtbarkeit und Anpinnen prüfen | db | — |
| `laws-catalog` | `legal-base-selftest` | Einheitliche Gesetzesbasis prüfen | db | — |
| `laws-catalog` | `knowledge-ordering-selftest` | Reihenfolge der Wissensliste prüfen | db | — |
| `laws-catalog` | `faction-note-contract` | Fraktions-Fachvermerk: Normbindung und Schreibschutz | db | — |
| `laws-catalog` | `provision-notes-contract` | Private Norm-Notizen und aggregierte Nutzung | db | — |
| `laws-catalog` | `no-local-law-api` | Lokale Gesetzestabelle und Anlage-RPCs sind entfernt | db | — |
| `laws-catalog` | `legal-watchlist-targets` | Beobachtungsliste bleibt auf Akten und Themen beschränkt | logic | — |
| `laws-links` | `editor-rules` | Gesetzesbezug-Dialog: Gesetz, Norm und bewusster Rechtsstand | logic | — |
| `laws-links` | `law-link-action-rules` | Gesetzesbezug-Aktionen: Entfernen über die stabile Link-ID ohne eingebetteten Rechtsakt, eindeutiger Aria-Name | logic | — |
| `laws-links` | `law-detail-rules` | Gesetzesdetail: URL, Normfilter und Statusfilter | logic | — |
| `laws-links` | `law-detail-actions` | Gesetzesdetail: Frage atomar anlegen und bestehendes Wissen sammeln | logic | — |
| `laws-links` | `law-detail-action-lifecycle` | Atomare Frage mit Gesetz und Sammelzuordnung prüfen | db | — |
| `laws-links` | `law-filter` | Wissensliste nach Gesetz filtern, durchsuchen und zählen | db | — |
| `laws-links` | `link-lifecycle` | Zuordnungen anlegen, ändern, entfernen und Verlauf prüfen | db | — |
| `laws-links` | `link-merge-restore` | Offene Fragen, Zusammenführen, Wiederherstellen und Limit prüfen | db | — |
| `laws-links` | `law-knowledge-read` | Begrenzte Wissensliste und Aggregatzahlen je zentralem Rechtsakt prüfen | db | — |
| `laws-links` | `tenant-read-scope` | Lesen bleibt auf das eigene Büro begrenzt; direkte Schreibpfade sind gesperrt | db | — |
| `laws-links` | `change-impact-rules` | Normänderung: Prüfhinweise nur aus bestätigten Norm- und Fassungs-IDs | logic | — |
| `legal-corpus` | `server-selftest` | Identitäten, Intervalle, Hierarchie und Veröffentlichungsschutz | db | — |
| `legal-corpus` | `norm-view-rate-limit` | Deduplizierung und Tagesobergrenze der Normaufrufe | db | — |
| `legal-corpus` | `edit-selftest` | Stammdaten, Normtexte und Korrekturfassungen | db | — |
| `legal-corpus` | `archive-selftest` | Archivieren und Wiederherstellen von Rechtsvorschriften | db | — |
| `legal-corpus` | `purge-selftest` | Endgültiges Löschen nur für archivierte oder nie veröffentlichte Akten | db | — |
| `legal-corpus` | `soft-delete-selftest` | Soft Delete blendet aus und behält Büro-Daten | db | — |
| `legal-corpus` | `import-after-purge-selftest` | Erneuter Import nach endgültigem Löschen | db | — |
| `legal-corpus` | `hyphenation-selftest` | Worttrennung: Scan, Korrektur ohne Identitätsverlust und Korrekturfassung | db | — |
| `legal-corpus` | `global-read` | Globaler Bestand ist für angemeldete Personen lesbar | db | — |
| `legal-corpus` | `universal-import` | Adapter, Quellensperren und Bestätigungspflicht ohne Netzzugriff | logic | — |
| `legal-corpus` | `archive-limits` | Archive: Signatur statt Endung, eine Ebene, Dokument- und Größenlimit | logic | — |
| `legal-corpus` | `admin-access` | Verwaltungszugriff: Dateiprüfung und Bestätigungspflicht | logic | — |
| `legal-corpus` | `admin-access-rpc` | Verwaltungs-RPC liefert Kennzahlen nur an Superadmins | db | — |
| `legal-corpus` | `admin-cursor-lists` | Verwaltungslisten blättern per Cursor und nennen ihre Seitengrenze | db | — |
| `legal-corpus` | `import-preview-analysis` | Importvorschau weist Struktur, Fassungsdaten und Abweichungen aus | logic | — |
| `legal-corpus` | `quality-workflow` | Qualitätsdashboard, Konfliktworkflow und anonyme Nutzungszähler | db | — |
| `legal-corpus` | `read-contract` | Read-RPC liefert für unbekannte Fassungen kein erfundenes Ergebnis | db | — |
| `legislative-memory` | `navigation-and-deep-links` | Gesetzesakte und Wissensfrage bleiben direkt verlinkbar | logic | — |
| `legislative-memory` | `complete-lifecycle` | Zentraler Rechtsakt, Wissen, Antwort, Zuordnung und Verlauf durchlaufen | db | — |
| `legislative-memory` | `access-boundaries` | Fremde Mandanten und direkte Schreibpfade werden abgewiesen | db | — |

## Deklarierter Prüfumfang

### `access-boundaries`

1. Fraktionsaktionen sind im Büro und bei unbekannter Regel gesperrt
2. Fraktionsmandanten bleibt die Aufgabenfreigabe verwehrt; im Büro gilt die jeweilige Berechtigungsregel
3. Fraktionszuordnungen sind typgerecht, zeitlich eindeutig und der Plattformverwaltung vorbehalten
4. Fachdatenabfragen werden zentral auf das aktive Büro begrenzt
5. Schreibversuch mit fremder Büro-ID scheitert am Client-Schutz oder an RLS
6. Unberechtigte Rolle darf nicht entscheiden
7. Berechtigte Rolle darf ablehnen
8. Matrix-Zugangstoken ist nur für die eigene user_id lesbar
9. Gelesene Matrix-Zugangsdaten liegen nur in Büros mit aktiver Mitgliedschaft
10. Ausscheiden meldet den Matrix-Zugang am Homeserver ab, entfernt erst danach die Zeile und wiederholt fehlgeschlagene Sperrungen
11. Von allen Geräten abmelden widerruft über das JWT und meldet Erfolg erst nach Bestätigung
12. Altbestand der Matrix-Tokens wird nicht mehr verwendet und kontrolliert widerrufen
13. Die Verwaltung zählt den Altbestand zuerst im Trockenlauf, widerruft erst nach Bestätigung und meldet widerrufene, fehlgeschlagene und verbliebene Zeilen
14. Von allen abmelden widerruft serverseitig und beendet danach sofort die lokale Sitzung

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
3. law_proceeding_link_create prüft knowledge.write, die Existenz des zentralen Rechtsakts und die Existenz des Vorgangs in der angegebenen Wahlperiode
4. Ein Vorgang wird je Rechtsakt und Beziehungstyp nur einmal zugeordnet; unterschiedliche Einordnungen bleiben möglich
5. Normbezug und Notiz werden getrimmt und serverseitig in der Länge begrenzt
6. law_proceeding_link_update und law_proceeding_link_remove prüfen die erwartete Revision und liefern bei Abweichung PT409
7. Anlegen, Ändern und Entfernen schreiben einen append-only-Verlauf mit Akteur, Revision und Snapshot
8. Zusammengesetzte Fremdschlüssel halten Mandant und Rechtsakt sowie Wahlperiode und Vorgang konsistent
9. Ein archivierter zentraler Rechtsakt behält alle Vorgangszuordnungen; neue Zuordnungen sind gesperrt
10. PARLIS-Originaldaten werden weder kopiert noch verändert und bleiben für authenticated schreibgeschützt
11. Direkte INSERT-, UPDATE- und DELETE-Rechte auf law_proceedings und law_proceeding_events sind für authenticated entzogen
12. law_proceeding_list liefert nur Einträge des eigenen Büros, filtert nach Wahlperiode und Beziehungstyp und begrenzt die Seitengröße auf 1 bis 50
13. Die Liste liefert unveränderte PARLIS-Kopfdaten, nur Landtag-Dokument-URLs und die Gesamtzahlen für Pagination und Filter
14. Reiter und Filter der Gesetzesakte werden aus der URL gelesen; ungültige Werte werden verworfen und die Vorgänge erst beim Öffnen des Reiters geladen
15. Die Zuordnung erfolgt ausschließlich durch eine ausdrückliche Auswahl im Dialog; es gibt keine automatische Zuordnung oder Übernahme von Regierungsantworten
16. law_proceeding_targets liefert die Bezüge aller sichtbaren Vorgänge eines Blocks in einem Aufruf, nur für den eigenen Mandanten, mit höchstens 200 Zielen
17. Die PARLIS-Liste zeigt vorhandene Rechtsaktbezüge kompakt, verlinkt in die gefilterte Akte und bietet Bearbeiten und Entfernen direkt am Bezug an; die Zuordnungsaktion ordnet einen oder mehrere zentrale Rechtsakte mit gemeinsamer Einordnung zu
18. Der Reiter Chronik führt öffentliche PARLIS-Vorgänge, interne Wissenseinträge und ausgewählte Wissensereignisse aus den bestehenden Daten zusammen, ohne eine eigene Timeline-Tabelle anzulegen
19. Chronikeinträge werden absteigend nach Ereignis- bzw. Dokumentationsdatum sortiert und nach Jahren gruppiert; Wahlperioden erscheinen nur aus expliziten PARLIS-Angaben und werden für internes Wissen nicht erfunden
20. Unbeantwortete Wissensfragen zählen in der Chronik mit dem Tag ihrer Frage, erscheinen damit in Zeitraumfiltern und werden in den Kennzahlen als offen geführt; ein Wissensstand wird ohne Antwort nicht erfunden
21. Archivierte Fragen erscheinen wie in Listen und Kennzahlen nicht als offenes Wissen in der Chronik
22. Ereignis-, Wissensstand-, Rechtsstand- und Erfassungsdatum bleiben getrennt; ein später erfasster historischer Sachverhalt wird nicht nach seinem Erfassungsdatum einsortiert
23. Die Chronik filtert serverseitig nach Informationsart, Zeitraum und Paragraphenbezug, begrenzt die Seitengröße auf 1 bis 50 und prüft die Leseberechtigung des Mandanten
24. Öffentliche Dokumente und internes Wissen sind in der Oberfläche über Badge, Farbe und Quellenlink eindeutig unterscheidbar; Originaldokumente und Wissenseinträge sind direkt verlinkt

### `law-text-reader`

1. Teilbare Reader-Links enthalten Reiter, Fassungs-ID und optional den kanonischen Normschlüssel
2. Ungültige Fassungs-IDs und Normschlüssel werden verworfen statt still auf eine falsche Stelle zu verweisen
3. Absatz-Anker bleiben je geöffneter Norm eindeutig: gleiche Labels werden mit ~2, ~3 fortgeschrieben, unsichere Zeichen verlustfrei kodiert und alte Anker als Kompatibilitätsziel angeboten
4. Die flache Fassung wird zu einem sortierten hierarchischen Inhaltsverzeichnis; fehlende Eltern bleiben als Wurzel sichtbar
5. Der Reader startet mit der ersten Norm, die tatsächlich Wortlaut oder Absätze enthält
6. Die Suche findet Bezeichnung, Überschrift, Wortlaut und Absätze und liefert einen Kontextausschnitt
7. Die Standardfassung wird aus den veröffentlichten Fassungen anhand des Gültigkeitszeitraums gewählt
8. Historische, zukünftige und ungeprüfte Fassungen werden sprachlich unterschieden
9. Der ablenkungsfreie Lesemodus blendet die Seitenspalte aus und begrenzt Schriftgröße, Zeilenabstand und Textbreite auf lesbare Werte
10. Die klebende Normnavigation wechselt nur zwischen Normen mit Wortlaut derselben Fassung und Fassungswechsel behalten den Normschlüssel in der URL
11. Gespeicherte persönliche Markierungen erscheinen nur in ihrer Fassung und an der exakten Zeichenposition; mehrdeutige Altmarkierungen werden nicht geraten
12. Fassungsart, Status, Vollständigkeit und Verifizierung nennen Reader, Verwaltung und Auswahllisten gleich; unbekannte Schlüssel bleiben ausdrücklich unbekannt
13. Die Read-RPC liefert für eine veröffentlichte Fassung denselben Fassungs-, Norm- und Vollständigkeitsvertrag wie der Reader
14. Der Reader bietet für Akten ohne zentrale Fassung weiterhin den vorhandenen amtlichen Link
15. Der Reader kennzeichnet die digitale Lesefassung ausdrücklich als nicht rechtsverbindlich gegenüber der amtlichen Verkündung
16. Eine Textmarkierung wird mit Paragraph und Absatz verknüpft und als Ausschnitt mit begrenztem Kontext vorher und nachher übernommen
17. Die Aktionskarte erscheint nach der Markierung direkt neben der Auswahl und bietet Frage und Aufgabe getrennt nach ihren Berechtigungen an
18. Die Aufgabenaktion hängt nur an tasks.create und bleibt damit unabhängig von knowledge.write verfügbar
19. Ein Stichtag wählt ausschließlich eine veröffentlichte Fassung, deren Gültigkeitsintervall den Tag enthält; sonst bleibt der Reader leer statt eine Ersatzfassung zu zeigen
20. Bereits verkündete zukünftige Fassungen werden mit Verkündungs- und Geltungsdatum ausgewiesen
21. Der Vergleich ordnet Normen ausschließlich über die bestätigte provision_id zu und behandelt gleichlautende Nummern ohne Identitätsnachweis als entfernt und neu
22. Inhaltliche Änderungen, Einfügungen, Aufhebungen, Umnummerierungen, reine Formatänderungen und unklare Datenlagen werden getrennt ausgewiesen
23. Textunterschiede werden wortgenau mit Unicode-, Absatznummern- und Sonderzeichenbehandlung hervorgehoben
24. Bei unvollständigen Fassungen wird das Fehlen einer Norm nicht als Einfügung oder Aufhebung dargestellt
25. Die Vergleichslogik verändert die übergebenen Originalfassungen nicht
26. Die Normauswahl verwendet den hierarchischen Normbaum und die dauerhafte provision_id, nie eine Nummer oder ein Label als Identität
27. Sichtbares Fachwissen wird nach ausgewählter Fassung, anderen Fassungen und ohne Fassungsbezug getrennt, ohne Gruppen zu erfinden
28. Ein Fassungsbezug wird nur aus einer ausdrücklich gewählten oder der ersten veröffentlichten Fassung angeboten
29. Wissensaktionen übernehmen Gesetz, dauerhafte Norm und konkrete Fassung in den vorhandenen Dialogen
30. Nur eine abgeschlossene historische Fassung füllt den Rechtsstand vor; laufende und zukünftige Fassungen bleiben offen
31. Wissenszähler werden je Norm als sichtbare Einträge und offene Fragen formatiert und gebündelt geladen
32. Die bestandsweite Volltextsuche liefert Treffer mit Gesetz, Fassung und Normschlüssel für den Direktsprung
33. Server-Snippets werden an den Markern in normale und hervorgehobene Abschnitte geteilt; unpaarige Marker erscheinen nicht als Rohmarkup
34. Eine ausdrückliche Normangabe wird lokal in Art, Nummer, Absatz und Gesetz zerlegt und als solche angezeigt
35. Suchvorschläge und Normtreffer werden nur mit vollständigen Sprungdaten gelesen; unvollständige Einträge entfallen
36. Ein eindeutiger Normtreffer springt mit der Eingabetaste direkt in die geltende Fassung
37. Der persönliche Suchverlauf speichert, listet und entfernt eigene Anfragen und führt Schreibvarianten zusammen
38. Die Tastaturnavigation bleibt im Bereich der vorhandenen Vorschläge und läuft am Rand um
39. Das Auswahlmenü bietet Zitat kopieren, Markierung speichern, Notiz erstellen und Fundstelle teilen
40. Markierungen und fassungsgebundene Notizen tragen ihre Fassung; frühere Fassungen werden ausdrücklich gekennzeichnet
41. Eine Übernahme auf eine andere Fassung geschieht nur auf ausdrücklichen Klick und nur bei weiterhin vorhandenem Wortlaut
42. Private Notizen sind vom Bürobestand getrennt und nur für die eigene Person abrufbar
43. Erwähnungen in gemeinsamen Notizen werden als Token gespeichert, auf Namen reduziert angezeigt und nur an aktive Büromitglieder benachrichtigt
44. Gemeinsame Notizen führen eine append-only Änderungshistorie mit Wortlaut, Person und Zeitpunkt
45. Normbezogene Aufgaben werden am Gesetzestext nach den normalen Aufgabenrichtlinien gelistet
46. Persönliche Markierungen sind je Büro, Person, Fassung, Norm, Wortlaut und Absatz eindeutig; derselbe Wortlaut in einem anderen Büro bleibt eine eigene Markierung, und Speichern sowie Übernehmen bleiben im angegebenen Büro
47. Ein Teilfehler bei der Normverknüpfung oder Benachrichtigung wird als eigener Pfad gemeldet; erneutes Verknüpfen legt keine zweite Aufgabe an

### `laws-catalog`

1. Ministeriumsvorschläge berücksichtigen nur die laufende Wahlperiode, gespeicherte Ressortzuordnungen und passende Gesetzesthemen
2. Die Katalogliste liefert ausschließlich veröffentlichte zentrale Rechtsakte mit catalog_kind central und dem aktiven Büro als tenant_id
3. Die Katalog-RPC begrenzt eine optionale Titelsuche und liefert bei einem synthetischen Begriff keine Treffer; die Oberfläche führt Titel und Wortlaut nicht mehr als getrennte Suchfelder
4. Wissens- und Offen-Zähler zählen nur aktive Wissensbezüge des eigenen Büros
5. Anpinnen ist eine persönliche, mandantenbezogene Markierung; angepinnte Akten stehen oben und das Lösen entfernt die Markierung
6. Beobachtete Akten tragen im Katalog eine persönliche Markierung und lassen sich über den Beobachtet-Filter auf die eigenen Beobachtungen einschränken
7. Ein fremder Mandant wird von der Katalog-RPC mit 42501 abgewiesen
8. Die frühere lokale Gesetzestabelle laws und die Anlage-/Änderungs-RPCs laws_create, laws_update, laws_archive und laws_restore existieren nicht mehr
9. Die Detailroute bleibt direkt verlinkbar; der Geltungsbereich wird einheitlich beschriftet
10. Der zentrale Katalog-Selbsttest und der Selbsttest der einheitlichen Gesetzesbasis laufen in einer Untertransaktion und rollen alle Prüfdaten zurück
11. Die Wissensliste zum Gesetz sortiert nach der neuesten Frage bzw. Antwort; ein späteres updated_at verschiebt keinen Eintrag
12. Norm-Notizen validieren Norm und Fassung serverseitig, sind nicht direkt beschreibbar und bleiben auf das eigene Büro beschränkt
13. Der Fraktions-Fachvermerk validiert die dauerhafte Norm, ist nicht direkt beschreibbar und wird nur über die Fraktionsaktion für parlamentarische Berater gepflegt
14. Die aggregierte Corpus-Nutzung liefert nur Zählwerte und Akten, keine Fragetexte, Notizinhalte oder Bürozuordnungen; Suchzahlen beziehen sich auf den angefragten Zeitraum
15. Der Fraktions-Fachvermerk ist an die dauerhafte Norm gebunden, für verknüpfte Büros lesbar und nur für parlamentarische Berater über eine explizite Fraktionsaktion schreibbar
16. Die Beobachtungsliste nimmt ausschließlich Akten und Themen an; eine Antwort mit Personen- oder Suchfeldern wird auf die freigegebenen Felder reduziert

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
16. Ein Gesetzesbezug bleibt auch ohne eingebetteten Rechtsakt über seine stabile Link-ID entfernbar; Bearbeiten braucht weiterhin den Rechtsakt
17. Beim Zusammenführen werden fehlende Gesetzesbezüge auf die Zielfrage kopiert und identische Kombinationen dedupliziert; die Quellzeilen bleiben mit superseded_at und Zielverweis nachvollziehbar
18. Beim Wiederherstellen werden die Zuordnungen der Quelle reaktiviert; nur unveränderte, vom Zusammenführen erzeugte Kopien auf einer aktiven Zielfrage entfallen, bearbeitete Kopien bleiben erhalten
19. Archivierung erhält alle Zuordnungen und sperrt nur neue Änderungen; das Wiederherstellen bringt sie unverändert zurück
20. Mehr als 100 aktive Zuordnungen je Wissenseintrag werden in der Datenbank abgewiesen; ein Zusammenführen über dem Limit bricht vollständig ab
21. Die Wissensliste filtert nach einem Gesetz, kombiniert Themen, Status und Zuständigkeit, durchsucht Gesetzestitel, Abkürzungen und Paragraphen und gewichtet Treffer im Wissensinhalt höher als reine Gesetzestreffer
22. Ein Wissensbezug zeigt ausschließlich auf legal_act_id des zentralen Rechtsakts; ein lokaler Gesetzes-Scope existiert nicht mehr
23. Die zentralen Wissensaktionen prüfen Norm, Fassung und Veröffentlichung gegen denselben zentralen Rechtsakt
24. Zentrale Wissensliste, Normzähler und Chronik liefern die Wissensbezüge direkt am Rechtsakt, ohne lokale Aktenkopie
25. Es gibt keinen lokalen Gesetzes-Schreibpfad mehr; Büros legen nur noch Wissensbezüge an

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
25. Die Importvorschau weist Normstruktur, Fassungsdaten und Abweichungen getrennt aus; fehlende Normen oder Intervalle blockieren die Übernahme
26. Importkonflikte werden aus dem Bestand abgeleitet, bleiben nach einer Entscheidung geschlossen und sind nur über den begründeten Prüfworkflow änderbar
27. Das Qualitätsdashboard und die Konflikte-RPCs liefern nur Superadmins Daten; reguläre Nutzer erhalten 42501
28. Die Nutzungsstatistik ergänzt Suchanfragen, erfolglose Suchen und anonyme Normaufrufe, ohne Konten, Büros oder einzelne Suchverläufe auszugeben
29. Normaufrufe werden je 30-Sekunden-Fenster dedupliziert und bei 500 Aufrufen pro Tag begrenzt; eine abgelehnte Zählung lässt das Lesen unverändert
30. Der Bestandsscan findet Bindestrich mit Leerzeichen, fehlenden Bindestrich, getrenntes Wortende und offenen Bindestrich als Prüfliste, ohne zu korrigieren
31. Eine Trennfehler-Korrektur ändert nur den Wortlaut einer Normfassung, behält Normidentität und Fassungsbezug und setzt die Prüfung zurück
32. Veröffentlichte Fassungen bleiben beim Trennfehler-Scan unverändert; die Korrektur entsteht als neue, unveröffentlichte Korrekturfassung
33. Der Korrekturverlauf ist append-only und nur über die Superadmin-RPC lesbar; reguläre Nutzer erhalten 42501

### `legislative-memory`

1. Ein veröffentlichter zentraler Rechtsakt wird über law_catalog_list gefunden; ein lokales Gesetz wird nicht angelegt
2. Bestehendes Wissen – beantwortet oder offen – wird mit Paragraph und Rechtsstand atomar am zentralen Rechtsakt zugeordnet
3. Die Akte und die Chronik zeigen den Wissenseintrag samt Normverweis und konsistenten Zählern
4. Eine Wissensfrage wird direkt aus der Akte atomar und offen mit Bezug auf den zentralen Rechtsakt angelegt
5. Dasselbe Wissen wird einem zweiten zentralen Rechtsakt zugeordnet und in beiden Akten angezeigt
6. Die Antwort wird im ursprünglichen Wissensmodul bearbeitet; Revision und Verlauf bleiben erhalten
7. Die Akte liest die aktualisierte Kurzantwort und Frage-Revision
8. Eine Zuordnung wird entfernt; die andere bleibt erhalten und der frühere Stand bleibt im Verlauf
9. Doppelte Zuordnungen und unbekannte Rechtsakte werden abgewiesen; offene Fragen erhalten Bezüge ohne Antwortrevision
10. Fremde Mandanten und direkte Tabellenschreibzugriffe werden abgewiesen; der lokale Gesetzes-Schreibpfad fehlt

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
Durchsucht Fragen, Kurzantworten und Langantworten mit gepflegtem Suchindex und liefert Trefferzahlen. Optional filtert die Liste über ein verknüpftes Gesetz; der Wert steht teilbar als ?gesetz= in der URL und bleibt mit Themen, Wissensstatus und Zuständigkeit kombinierbar. Die Suche berücksichtigt auch Gesetzestitel, Abkürzungen und Paragraphenreferenzen; Treffer im eigentlichen Wissensinhalt stehen vor reinen Gesetzestreffern. Jeder Eintrag erscheint auch bei mehreren Normen nur einmal. Nach Schreibaktionen werden die Wissenswurzel und der Gesetzeszweig gemeinsam invalidiert; Listen und globale Tab-Zähler aktualisieren sich zusammen mit Normwissen und Wissenszählern.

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
- **Tabellen:** `knowledge_questions`, `knowledge_question_summaries`, `legal_acts`, `knowledge_law_links`, `topics`
- **Abhängigkeiten:** `knowledge.ask`
- **Selbsttests:** `knowledge-lifecycle`, `laws-links`
- **Unit-Tests:** `src/features/knowledge/logic.test.ts`, `src/features/knowledge/hooks/useKnowledgeQuestions.test.tsx`, `src/features/knowledge/hooks/useKnowledgeExtras.ts`, `src/features/knowledge/queryRoots.test.ts`, `src/features/knowledge/components/KnowledgeLawFilter.test.tsx`, `src/features/knowledge/components/KnowledgeWorkspace.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** `e2e/knowledge.spec.ts`, `e2e/knowledge-workspace.spec.ts`
- **Dokumentation:** `docs/legislative-memory.md`

**Nachweise im Quellcode**

- src/features/knowledge/components/KnowledgeQuestionRow.tsx
- src/features/knowledge/hooks/useKnowledgeQuestions.ts
- src/features/knowledge/hooks/useKnowledgeExtras.ts
- src/features/knowledge/queryRoots.ts
- src/features/knowledge/queryRoots.test.ts
- supabase/migrations/20261202450000_knowledge_qa_list_law_filter.sql
- supabase/migrations/20261204001300_stabilize_knowledge_law_filter_selftest.sql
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
Beschränkt Wissensdokumente auf berechtigte Personen und prüft Lesen und Bearbeiten getrennt. Wissens- und Gesetzes-Hooks starten nur mit gesetztem Benutzer, aktivem Mandanten und einer nicht-leeren Ressourcen-ID; fehlende, leere oder reine Leerzeichen-IDs lösen keine Abfrage aus.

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
- **Selbsttests:** `access-boundaries`, `knowledge-lifecycle`
- **Unit-Tests:** `src/features/knowledge/queryRoots.test.ts`, `src/features/knowledge/hooks/useKnowledgeQuestions.test.tsx`, `src/features/knowledge/laws/hooks.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/security-function-matrix.md`, `docs/knowledge-query-guards.md`

**Nachweise im Quellcode**

- src/features/knowledge/logic.ts
- src/features/knowledge/queryRoots.ts
- src/features/knowledge/hooks/useKnowledgeQuestions.ts
- src/features/knowledge/laws/hooks.ts
- src/features/selftest/scenarios/access-boundaries.ts
- docs/knowledge-query-guards.md

**Bekannte Einschränkungen**

- Der Client-Guard ersetzt keine RLS- oder RPC-Berechtigungsprüfung; der Server prüft Mandant, Rolle und Ziel weiterhin selbst.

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
- **Hooks:** —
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
Quellunabhängiger Import für Rechtsvorschriften: Das versionierte JSON-Format legal-act-import/v1 bleibt die einzige Zielschnittstelle. Vorgeschaltete Formatadapter lesen XML (Gesetze im Internet, Akoma Ntoso), HTML, PDF mit Spalten- und Kopfzeilenerkennung, TXT, Markdown, DOCX, ZIP-Archive und JSON (unverändert oder über eine ausdrückliche Transformationsregel); nicht unterstützte Formate werden verständlich abgewiesen. Archive werden an ihrer tatsächlichen Signatur erkannt: verschachtelte oder umbenannte Archive, mehr als 50 Dokumente, mehr als 50 MB je Archiv oder eine tiefere Archivebene werden vor der Aufnahme abgewiesen. Ein Quellenregister führt Gesetze im Internet als aktiven Spezialadapter sowie Landesrecht BW (gesperrt), Gesetzblatt BW (manuell), recht.bund.de und EUR-Lex (vorbereitet), kommunale Quellen (manuell), allgemeine Webseiten (nur bestätigt) und manuelle Dateien. Ein serverseitiger Abruf prüft Berechtigung, SSRF, DNS, jede Weiterleitung, robots.txt, Zeit, Größe und Medientyp. Die gemeinsame Pipeline normalisiert Titel, Abkürzung, Rechtsordnung, Geltungsbereich, Gliederungen, Paragraphen, Artikel, Absätze, Anlagen und Fußnoten, trennt Wortlaut von Inhaltsverzeichnis, Begründung und Kommentar, prüft die Identität gegen den Bestand und erzeugt einen Entwurf mit SHA-256, Adapterversion, Extraktionsmethode und Seitenherkunft. Jeder Entwurf durchläuft den Zod-Validator und einen Dry Run; übernommen wird erst nach ausdrücklicher Bestätigung, Prüfsummenbindung und Bestätigung aller Hinweise. Die Übernahme bleibt unveröffentlicht, Änderungsgesetze sind nie vollständig, und es gibt keine automatischen Jobs oder Veröffentlichungen.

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
- src/features/knowledge/legal-import/adapters/formats/zip.ts
- src/features/knowledge/legal-import/adapters/__tests__/formats.test.ts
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
Superadmin-Verwaltung „Rechtsdatenbestand“ mit sieben Reitern: Übersicht, Rechtsvorschriften, Import, Qualität, Konflikte, Worttrennung, Importhistorie, Nutzung und Datenquellen. Der Reiter „Nutzung“ zeigt ausschließlich aggregierte Kennzahlen zur Verwendung des Bestands, ohne Fragetexte, Notizinhalte oder Zuordnung zu einzelnen Büros; nach Akte und offenen Fragen lässt sich die Pflege priorisieren. Die Übersicht zeigt serverseitig aggregierte Kennzahlen zu Akten, veröffentlichten, unveröffentlichten, historischen, zukünftigen und unvollständigen Fassungen sowie fehlgeschlagenen Importen, dazu die letzten Importe und offenen Fassungen. Die Aktenliste ist durchsuchbar und blättert über einen Keyset-Cursor; die harte Seitengrenze wird als `limit_cap` angezeigt. Auch Importe, Konflikte, Trennfehlersuche und Korrekturverlauf blättern ausschließlich über Cursor. Die Detailansicht zeigt alle Fassungen mit Gültigkeitszeitraum, Fundstelle, Quelle, Prüf- und Veröffentlichungsstatus und öffnet eine administrative Vorschau auch unveröffentlichter Fassungen über die bestehende Reader-Struktur. Der Import-Assistent prüft Dateityp und -größe, nutzt den vorhandenen Validator und die Adapterpipeline, führt einen Dry Run aus, verlangt ausdrückliche Bestätigung aller Hinweise und übernimmt transaktional und idempotent über legal_corpus_import; die Fassung bleibt unveröffentlicht. Ein separater Schritt dokumentiert fachliche Prüfung (Prüfer, Zeitpunkt, Notiz) und Veröffentlichung (Veröffentlicher, Zeitpunkt); veröffentlichte Fassungen bleiben unveränderlich. Stammdaten einer Akte sowie unveröffentlichte Fassungen und ihre Normtexte lassen sich mit Revisionsschutz nachträglich berichtigen; eine Änderung setzt die fachliche Prüfung zurück. Für veröffentlichte Fassungen wird eine neue, unveröffentlichte Korrekturfassung mit Begründung geklont, die erneut geprüft und veröffentlicht werden muss. Veröffentlichte Fassungen lassen sich depublizieren und anschließend wieder bearbeiten. Rechtsvorschriften lassen sich in der Aktenansicht auch mit veröffentlichten Fassungen archivieren; dafür ist eine Begründung erforderlich. Die Akte wird aus Katalog und Auswahl für neue Verknüpfungen ausgeblendet, bleibt aber mit allen Fassungen, Normen, Fragen, Anmerkungen, Mandantenverknüpfungen und append-only-Protokollen vollständig bestehen und kann jederzeit wiederhergestellt werden. Neue oder geänderte Fassungen sind während der Archivierung gesperrt; der Vorgang schützt die Aktenrevision. Endgültiges Löschen ist davon getrennt und nur als ausdrücklich bestätigter Purge für archivierte oder nie veröffentlichte Akten möglich. Veröffentlichte, nicht archivierte Akten müssen zuerst archiviert werden; eine nur depublizierte Akte gilt weiterhin als veröffentlicht. Der Purge zählt bestehende Fragen, Anmerkungen, Wissensbezüge, Vorgänge, private Norm-Notizen und Fraktionsvermerke, verlangt bei Bedarf eine zusätzliche Bestätigung und entfernt Wissensbezüge sowie Vorgangszuordnungen; Notizen und Fraktionsvermerke werden mit der Akte endgültig gelöscht, Fragen und Anmerkungen der Büros bleiben erhalten. Seit F-03 zählt er zusätzlich Textmarkierungen, private Notizen, Aufgabenbezüge und Beobachtungen der Büros und verlangt deren ausdrückliche Bestätigung, bevor er sie mit der Akte löscht. Alternativ blendet ein Soft Delete die Akte nur aus und lässt alle Büro-Daten bei den Büros; die Archiv-Wiederherstellung ist dann gesperrt und der Soft Delete lässt sich aufheben, während der Purge der endgültige Schritt bleibt. Bereits archivierte Akten sind vom Soft Delete ausgenommen, damit ihr Archivgrund nicht überschrieben wird; dort bleibt der Purge der endgültige Weg. Ein durch den Purge entwerteter Importlauf blockiert einen späteren identischen Import nicht: Er wird als ersetzt markiert, der neue Lauf legt die Akte erneut an. Die Importhistorie ist filterbar und unveränderlich, Datenquellen werden aus dem typisierten Register und legal_sources angezeigt. Synthetische Testdaten bleiben dauerhaft gekennzeichnet; eine Freigabe in der Oberfläche ersetzt keine Nutzungsrechte. Fassungsart, Status, Vollständigkeit und Verifizierung stammen aus dem gemeinsamen Fachmodul lawLabels und werden in Verwaltung, Reader und Auswahllisten gleich benannt.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `superadmin`
- **Routen:** `/administration`
- **Frontend-Komponenten:** `src/features/knowledge/legal-admin/LegalCorpusAdmin.tsx`, `src/features/knowledge/legal-admin/components/OverviewTab.tsx`, `src/features/knowledge/legal-admin/components/ActsTab.tsx`, `src/features/knowledge/legal-admin/components/ActDetail.tsx`, `src/features/knowledge/legal-admin/components/ActEditDialog.tsx`, `src/features/knowledge/legal-admin/components/VersionPreview.tsx`, `src/features/knowledge/legal-admin/components/VersionEditDialog.tsx`, `src/features/knowledge/legal-admin/components/ImportWizard.tsx`, `src/features/knowledge/legal-admin/components/ImportHistoryTab.tsx`, `src/features/knowledge/legal-admin/components/SourcesTab.tsx`, `src/features/knowledge/legal-admin/components/UsageTab.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/legal-admin/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `legal_corpus_admin_overview`, `legal_corpus_admin_acts`, `legal_corpus_admin_act`, `legal_corpus_admin_version`, `legal_corpus_admin_identity`, `legal_corpus_admin_imports`, `legal_corpus_admin_verify`, `legal_corpus_admin_act_update`, `legal_corpus_admin_act_archive`, `legal_corpus_admin_act_restore`, `legal_corpus_admin_act_purge`, `legal_corpus_admin_act_soft_delete`, `legal_corpus_admin_act_soft_delete_restore`, `legal_corpus_admin_act_usage`, `legal_corpus_admin_version_unpublish`, `legal_corpus_admin_version_edit`, `legal_corpus_admin_correction_create`, `legal_corpus_edit_selftest`, `legal_corpus_archive_selftest`, `legal_corpus_purge_selftest`, `legal_corpus_soft_delete_selftest`, `legal_corpus_import_after_purge_selftest`, `legal_admin_provision_hash`, `legal_act_version_publish`, `legal_corpus_import`, `legal_corpus_import_read`, `legal_act_classify`, `legal_corpus_admin_sources`, `legal_corpus_admin_usage`, `legal_corpus_hyphenation_scan`, `legal_corpus_hyphenation_provision`, `legal_corpus_hyphenation_correct`, `legal_corpus_hyphenation_history`, `legal_corpus_hyphenation_selftest`
- **Tabellen:** `legal_acts`, `legal_act_versions`, `legal_provisions`, `legal_provision_versions`, `legal_import_runs`, `legal_import_findings`, `legal_hyphenation_reports`, `legal_sources`, `law_provision_notes`, `law_fraktion_notes`, `law_text_highlights`, `law_private_notes`, `law_task_links`, `legal_watchlist`
- **Abhängigkeiten:** `knowledge.legal-corpus`, `knowledge.legal-import`, `knowledge.law-text-reader`
- **Selbsttests:** `legal-corpus`
- **Unit-Tests:** `src/features/knowledge/legal-admin/__tests__/logic.test.ts`, `src/features/knowledge/legal-admin/__tests__/LegalCorpusAdmin.test.tsx`, `src/features/knowledge/legal-admin/__tests__/api.test.ts`
- **Integrationstests:** `scripts/test-legal-security-hardening.mjs`, `scripts/test-legal-purge-soft-delete.mjs`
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
- supabase/migrations/20261204002100_legal_security_hardening.sql
- scripts/test-legal-security-hardening.mjs
- docs/legal-security-hardening.md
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
- scripts/test-legal-base-migration.mjs
- scripts/test-legal-security-hardening.mjs
- supabase/migrations/20261203920000_unified_legal_base.sql
- supabase/migrations/20261204009500_legal_act_purge_usage_soft_delete.sql
- supabase/migrations/20261204009700_legal_soft_delete_selftest.sql
- src/features/selftest/scenarios/legal-corpus.ts
- src/components/administration/AdminSidebar.tsx
- src/pages/Administration.tsx
- docs/legal-import-administration.md
- src/features/knowledge/legal-admin/__tests__/api.test.ts
- src/features/knowledge/legal-admin/components/UsageTab.tsx
- supabase/migrations/20261205200000_legal_admin_cursor_lists.sql
- supabase/migrations/20261204009800_legal_hyphenation_review.sql
- supabase/migrations/20261204009900_legal_hyphenation_selftest.sql
- src/features/knowledge/legal-import/adapters/structure/hyphenation.ts
- src/features/knowledge/legal-import/adapters/__tests__/hyphenation.test.ts
- src/features/knowledge/legal-admin/components/HyphenationTab.tsx
- docs/legal-hyphenation-review.md
- src/features/knowledge/lawLabels.ts
- src/features/knowledge/lawLabels.test.ts
- docs/law-label-consolidation.md

**Bekannte Einschränkungen**

- Die Oberfläche ist ausschließlich für Plattform-Superadmins; die RPCs prüfen legal_corpus_can_write() zusätzlich serverseitig.
- Der Datei-Assistent akzeptiert JSON und XML bis 15 MB. Weitere Adapterformate bleiben über die bestehende API erreichbar, sind aber nicht Teil dieses Assistenten.
- Die Importvorschau kann neue, geänderte und unveränderte Normen nur dann einzeln ausweisen, wenn die Dry-Run-RPC diese Änderungen liefert; sonst werden nur Zählwerte und Konflikte angezeigt.
- Eine Freigabe in der Oberfläche ersetzt keine Rechteklärung; gesperrte Quellen werden nicht automatisch abgerufen.
- Es gibt keine automatische Quellenüberwachung, Veröffentlichung oder Neubewertung von Wissenseinträgen.
- Das Archivieren einer gesamten Akte ist auch mit veröffentlichten Fassungen möglich und verlangt eine Begründung. Veröffentlichte Fassungen bleiben bis zur Depublikation unveränderlich. Verknüpfungen, Fragen, Anmerkungen, Fassungen und Protokolle bleiben unverändert; während der Archivierung sind neue oder geänderte Fassungen gesperrt. Der separate Purge ist nur für archivierte oder nie veröffentlichte Akten zulässig; eine Depublikation allein macht eine früher veröffentlichte Akte nicht purgebar. Er verlangt bei bestehenden Fragen, Anmerkungen, Notizen, Fraktionsvermerken oder Verknüpfungen eine ausdrückliche Bestätigung, archiviert die Verknüpfungsereignisse vor dem Entfernen und löscht private Norm-Notizen sowie Fraktionsvermerke mit der Akte.
- Am 5. Dezember 2026 bestanden 10 Unit-/Komponententests und der PGlite-Datenbanktest. Der Purge-/Soft-Delete-Datenbanktest prüft alle elf Nutzungszähler über den Nutzungs-RPC, die Bestätigungspflicht je einzelnem Bezug, die Purge-Meldung ohne den internen Mandantenzähler und das Entfernen aller Bezüge sowie Soft Delete, Aufhebung, Archivierung und Wiederherstellung mit Erhalt der Bezüge und 42501 für reguläre Nutzer. Ein echter Produktivimport, ein realer Quellenabruf und ein Browser-Klicktest wurden nicht ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-text-reader` — Digitaler Gesetzestext und Gesetzesreader
Reiter „Gesetzestext“ in der Gesetzesakte mit einem digitalen Reader für veröffentlichte Fassungen aus dem zentralen Rechtsbestand. Der Reader zeigt Gesetzestitel, Abkürzung, ausgewählte Fassung, Gültigkeitszeitraum, amtliche Fundstelle, Quellenlink, Verifizierungs- und Vollständigkeitsstatus. Ein hierarchisches Inhaltsverzeichnis mit Paragraphen und Artikeln steht links, der vollständige verfügbare Wortlaut der ausgewählten Norm im Hauptbereich; auf mobilen Breiten ist das Inhaltsverzeichnis einklappbar. Die Suche durchsucht Bezeichnung, Überschrift, Wortlaut und Absätze der geladenen Fassung. Links auf Gesetz, Fassung und Norm werden über URL-Parameter direkt teilbar. Die Ansicht trennt die digital gespeicherte Lesefassung ausdrücklich von der rechtsverbindlichen amtlichen Verkündung. Unter dem Normtext erscheint das für die Person sichtbare Fachwissen zur ausgewählten Norm, serverseitig gruppiert nach Beiträgen zur ausgewählten Fassung, zu anderen Fassungen derselben dauerhaften Norm und ohne eindeutigen Fassungsbezug; die Gruppen zeigen nur vorhandene Beiträge und verlinken in die bestehende Wissensansicht. Je Norm zeigen gebündelte Zähler die sichtbaren Wissenseinträge und offenen Fragen im Inhaltsverzeichnis, ohne eine Abfrage pro Eintrag. An der ausgewählten Norm stehen für knowledge.write „Wissensfrage stellen“ und „Bestehendes Wissen zuordnen“ bereit; beide Dialoge übernehmen Gesetzesakte, dauerhafte Normidentität und konkrete Fassung. Bei einer abgeschlossenen historischen Fassung wird zusätzlich deren Gültigkeitsbeginn als Rechtsstand vorausgefüllt, bei laufenden oder zukünftigen Fassungen bleibt das Feld offen. Die Frage wird zusammen mit ihrer Normverknüpfung atomar angelegt, sodass ein ungültiger Norm- oder Fassungsbezug auch die Frage zurückrollt. „Zugeordnetes Wissen öffnen“ springt zum vorhandenen Wissensbereich unter dem Normtext; eine zweite Notiz- oder Kommentardatenbank entsteht nicht. Fehlt eine veröffentlichte oder im Link referenzierte historische Fassung, wird dies mit einem eigenen Empty State und dem weiterhin vorhandenen amtlichen Link der Akte angezeigt; unvollständige Daten werden nicht als vollständig dargestellt. Über einen Stichtag lässt sich die an diesem Tag gültige veröffentlichte Fassung wählen; bereits verkündete zukünftige Fassungen werden mit Verkündungs- und Geltungsdatum angezeigt. Zwei explizit gewählte Fassungen lassen sich mit einer Übersicht aller geänderten Normen und einer spaltengenauen Gegenüberstellung vergleichen. Der Vergleich ordnet Normen ausschließlich über die bestätigte provision_id zu, weist inhaltliche Änderungen, Einfügungen, Aufhebungen, Umnummerierungen, reine Formatänderungen und unklare Datenlagen getrennt aus und hebt hinzugefügte, entfernte und geänderte Textstellen wortgenau hervor. Bei unvollständigen Fassungen wird das Fehlen einer Norm nicht als Einfügung oder Aufhebung ausgegeben; gespeicherte Originaltexte werden nie verändert. Bei zentralen veröffentlichten Rechtsakten stehen dieselben Wissensaktionen und dieselbe Markierungsaktion zur Verfügung. Nach einer Textmarkierung im Normtext erscheint direkt neben der Maus ein schwebendes Aktionsmenü mit „Frage stellen“ (knowledge.write) und, bei tasks.create, „Aufgabe erstellen“; Escape, ein Klick außerhalb oder Scrollen blendet es aus. „Frage stellen“ übernimmt markierten Text, Paragraph und Absatz sowie begrenzten Kontext vor und nach der Markierung in den vorhandenen Fragedialog; der markierte Text wird auf 4000 Zeichen, der Kontext auf je 220 Zeichen begrenzt. „Aufgabe erstellen“ öffnet einen vorbereiteten Aufgabendialog mit Titel, Zitat, Quelle aus Gesetz und Norm, direktem Link, optionaler Zuständigkeit und Frist und legt die Aufgabe im aktiven Mandanten an. Eine zugewiesene Person erhält dieselbe task_shared-Benachrichtigung wie bei einer über /create-task angelegten Aufgabe. Absatz-Anker sind innerhalb der geöffneten Norm kollisionsfrei: einfache Labels behalten den bisherigen Anker (#law-abs-2), wiederholte Labels erhalten ~2, ~3, unsichere Zeichen werden verlustfrei als sechsstellige Unicode-Sequenz kodiert, und alte Anker bleiben als Kompatibilitätsziel erhalten. Persönliche Markierungen, private Notizen und gemeinsame Büronotizen speichern den exakten Absatz-Anker mit, sodass ihre Links aus der Liste auch bei wiederholten Labels den richtigen Absatz öffnen; ältere Zeilen ohne Anker fallen auf den bisherigen labelbasierten Anker zurück. Die Normart wird in der Oberfläche deutsch angezeigt (Teil, Kapitel, Abschnitt, Unterabschnitt, Titel, Artikel, Paragraph, Satz, Überschrift, Anlage, Präambel, Sonstige Norm); die englischen Importschlüssel erscheinen nicht im Reader. Nach jeder Schreibaktion an Gesetzesbezügen, Markierungen oder Notizen invalidieren Wissens- und Gesetzeswurzel gemeinsam das Normwissen und die Wissenszähler; kein Pfad aktualisiert nur einen der beiden Schlüssel. Geltend ist nur eine Fassung mit Status `in_force`, deren Gültigkeitsintervall den heutigen Tag enthält; ersatzweise zählt die jüngste veröffentlichte, bereits begonnene Fassung mit Status `in_force`, `repealed` oder `unknown`. Entwürfe und zukünftige Fassungen sind nie Standard; Status und Gültigkeitsintervall werden angezeigt. Ein ablenkungsfreier Lesemodus blendet das Inhaltsverzeichnis als Seitenspalte und das Seiten-Chrome der Akte aus und macht Schriftgröße (14–24 px), Zeilenabstand (1,4–2,2) und Textbreite (Schmal/Normal/Breit) im Normtext einstellbar; die Regeln begrenzen jeden Wert und fallen bei unbekannten Angaben auf die Voreinstellung zurück. Die Einstellungen gelten nur für die laufende Ansicht, werden nicht gespeichert und ändern keinen Inhalt oder keine Berechtigung. Eine klebende Normnavigation wechselt zwischen vorheriger und nächster Norm mit Wortlaut derselben Fassung, zeigt Normtitel und Position und deaktiviert die Ränder. J/K wechselt die Norm, Alt+L startet oder beendet den Lesemodus; Eingabefelder und fremde Modifikatoren bleiben unangetastet, und bei offenem Dialog oder Fassungsvergleich sind alle Reader-Kürzel inaktiv. Fassungsauswahl, Stichtag und der Sprung in eine zukünftige Fassung behalten den Normschlüssel in der URL; fehlt die Norm in der neuen Fassung, erscheint der bestehende Hinweis statt eines Ersatztextes. Der Parameter `vergleich` öffnet einen Fassungsvergleich direkt aus einer Beobachtungsmeldung, hebt die erste betroffene Norm hervor und wird beim Fassungs- oder Stichtagswechsel entfernt.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawTextReader.tsx`, `src/features/knowledge/laws/components/LawTextComparison.tsx`, `src/features/knowledge/laws/components/LawProvisionKnowledge.tsx`, `src/features/knowledge/laws/components/LawDetail.tsx`, `src/features/knowledge/laws/components/LawSelectionTaskDialog.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `legal_act_version_read`, `law_provision_knowledge_list`, `law_provision_knowledge_counts`, `knowledge_qa_create_question_with_law`, `knowledge_law_link_assign_many`, `legal_version_is_current`, `legal_version_is_selectable`
- **Tabellen:** `legal_acts`, `legal_act_versions`, `legal_provisions`, `legal_provision_versions`, `knowledge_law_links`, `tasks`
- **Abhängigkeiten:** `knowledge.legal-corpus`, `knowledge.laws-catalog`, `tasks.create`
- **Selbsttests:** `law-text-reader`
- **Unit-Tests:** `src/features/knowledge/laws/reader.test.ts`, `src/features/knowledge/laws/readingMode.test.ts`, `src/features/knowledge/laws/lawTextNavigation.test.ts`, `src/features/knowledge/laws/compare.test.ts`, `src/features/knowledge/laws/provisionActions.test.ts`, `src/features/knowledge/laws/provisionPicker.test.ts`, `src/features/knowledge/laws/components/LawProvisionKnowledge.test.tsx`, `src/features/knowledge/laws/components/LawTextComparison.test.tsx`, `src/features/knowledge/laws/components/LawTextReader.test.tsx`, `src/features/knowledge/laws/annotations.test.ts`, `src/features/knowledge/laws/components/LawPersonalAnnotations.test.tsx`, `src/features/knowledge/legal-import/schgPilot.test.ts`, `src/features/knowledge/laws/components/LawDetail.test.tsx`, `src/features/knowledge/laws/hooks.test.tsx`, `src/features/knowledge/laws/selection.test.ts`, `src/features/knowledge/laws/components/LawSelectionTaskDialog.test.tsx`, `src/utils/shareNotifications.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/law-text-reader.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202860000_law_reader_knowledge_actions.sql
- supabase/migrations/20261204010100_legal_applicable_version.sql
- supabase/migrations/20261202850000_knowledge_law_link_provisions.sql
- supabase/migrations/20261202810000_legal_corpus.sql
- src/features/knowledge/laws/reader.ts
- src/features/knowledge/laws/compare.ts
- src/features/knowledge/laws/compare.test.ts
- src/features/knowledge/laws/annotations.ts
- src/features/knowledge/laws/annotations.test.ts
- src/features/knowledge/laws/components/LawTextReader.tsx
- src/features/knowledge/laws/components/LawTextReader.test.tsx
- src/features/knowledge/laws/components/CentralLawDetail.tsx
- src/features/knowledge/laws/readingMode.ts
- src/features/knowledge/laws/readingMode.test.ts
- src/features/knowledge/laws/lawTextNavigation.ts
- src/features/knowledge/laws/lawTextNavigation.test.ts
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
- src/features/knowledge/queryRoots.ts
- src/features/knowledge/queryRoots.test.ts
- src/features/knowledge/laws/hooks.test.tsx
- src/features/knowledge/laws/components/LawDetail.test.tsx
- src/features/selftest/scenarios/law-text-reader.ts
- src/integrations/supabase/types.ts
- docs/law-text-reader.md
- docs/law-reading-mode.md
- docs/law-reading-navigation.md
- supabase/migrations/20261203910000_central_law_knowledge.sql
- supabase/migrations/20261204002100_legal_security_hardening.sql
- supabase/migrations/20261204002300_law_selection_task_permission.sql
- scripts/test-fraktion-roles.mjs
- scripts/test-legal-security-hardening.mjs
- docs/legal-security-hardening.md
- src/features/knowledge/laws/selection.ts
- src/features/knowledge/laws/selection.test.ts
- src/features/knowledge/laws/components/LawSelectionTaskDialog.tsx
- src/features/knowledge/laws/components/LawSelectionTaskDialog.test.tsx
- src/utils/shareNotifications.ts

**Bekannte Einschränkungen**

- Markierungen, private Notizen und gemeinsame Büronotizen speichern ihren exakten Absatz-Anker; ältere Zeilen ohne Anker werden weiterhin aus dem Label abgeleitet. Bei nachträglich geänderten Labels kann ein alter Anker ins Leere zeigen; vorhandene alte Anker bleiben, soweit sie eindeutig sind, als Kompatibilitätsziel erhalten.
- Der Reader zeigt ausschließlich veröffentlichte Fassungen. Unveröffentlichte Entwürfe und historische Stände ohne veröffentlichte Fassung werden nicht als geltender Text dargestellt. Zusätzlich zur RLS prüft legal_act_version_read den Publish-Status selbst; damit bleibt ein Entwurf auch aus einem Definer-Kontext ohne Adminrechte NULL.
- Ein Wissensbezug mit Rechtsstand wird nur angenommen, wenn der Tag im halboffenen Gültigkeitsintervall der gewählten Normfassung liegt. Der Austrittstag selbst ist ausgeschlossen; reine Freitextbezüge ohne Fassung bleiben ohne Intervallprüfung.
- Die Suche im Reader läuft im Browser über die bereits geladene Fassung. Die bestandsweite Volltextsuche über die heute geltende Fassung je Gesetz ist als eigene Funktion knowledge.law-fulltext-search umgesetzt.
- Die Darstellung ist eine digitale Lesefassung. Rechtsverbindlich bleibt ausschließlich die amtliche Verkündung; die Ansicht ersetzt keine Rechtsprüfung.
- Ein echter Browser-Klicktest und die Clipboard-API wurden nicht ausgeführt; URL-, Auswahl-, Vergleichs- und Darstellungsregeln sind über Komponenten- und Logiktests abgedeckt.
- Der Lesemodus speichert seine Einstellungen nicht und synchronisiert sie nicht zwischen Sitzungen; nach einem Neuladen gelten die Voreinstellungen. Die Textbreite begrenzt nur den Normtext, nicht Kopf, Hinweise oder Dialoge.
- Die Tastaturkürzel wurden nicht in einem echten Browser mit Betriebssystem- und Screenreader-Kontext geprüft; die Zuordnung ist über Unit- und Komponententests abgedeckt, und die klebende Leiste wurde nicht visuell auf Überlagerung mit dem globalen Kopf geprüft.
- Am 5. Dezember 2026 bestanden 26 Reader-, 6 Markierungs-, 10 Reader-Regel-, 4 Auswahl-, 4 Aufgabendialog-, 9 Vergleichs- und 4 Vergleichskomponenten-Tests sowie der synthetische SchG-Pilot. Die Absatz-Anker, ihre Kollisionsfreiheit, der alte Kompatibilitätsanker und die exakte Auswahlmarkierung sind im Komponenten- und Logiktest abgedeckt. Die Standardfreigabe von tasks.create für Büro-Mandanten, der Erhalt ausdrücklicher Einschränkungen und die Verweigerung für Fraktionsmandanten sind im PGlite-Test der Rollen- und Request-Grenzen abgedeckt. Ein angemeldeter Browser- und ein Live-Selbsttest-Lauf wurden nicht ausgeführt.
- Der Vergleich ist ein Text- und Strukturvergleich der veröffentlichten Fassungen. Er ersetzt keine juristische Bewertung und leitet keine Normidentität aus gleichen Nummern oder Überschriften ab.
- Bei unvollständigen Fassungen bleiben fehlende Normen ausdrücklich unklar; der Vergleich konstruiert keine vollständige historische Fassung aus anderen Ständen.
- Der Standardweg zum Anlegen ist die Seite /create-task mit Rich-Text, Mehrfachzuweisung, Themen und Verantwortungsmatrix; einen generischen Aufgabendialog gibt es nicht. Auch der Quick-Notes-Dialog für markierten Text ist eine eigene, kontextspezifische Variante. Der Markierungsdialog bleibt deshalb eine eigene Komponente und teilt sich mit dem Standardweg nur die Benachrichtigungsfunktion und die Aufgaben-RLS.
- Während eines offenen Fassungsvergleichs bleiben die Fassungsdetails geöffnet; der Umschalter ist dann deaktiviert und als "für den Vergleich geöffnet" beschriftet, weil der Vergleich seine Fassungswahl in diesem Bereich braucht.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-fulltext-search` — Serverseitige Volltextsuche im Gesetzeswortlaut
Bestandsweite Suche im Wortlaut der heute geltenden veröffentlichten Fassung je Rechtsakt. Die RPC legal_fulltext_search wählt je Gesetz genau eine Fassung – die heute geltende, sonst die jüngste veröffentlichte – und durchsucht Bezeichnung, Überschrift, Wortlaut und strukturierte Absätze über einen deutschen tsvector mit GIN-Index. Wortanfänge treffen Komposita (Schul -> Schulgesetz). Jeder Treffer liefert Gesetz, Fassung, Normschlüssel, Bezeichnung, Überschrift und einen serverseitig erzeugten Kontextausschnitt; die Oberfläche hebt die Suchbegriffe über Marker hervor und verlinkt über fassung und norm direkt in den Reader. Die RPC paginiert über einen opaken Cursor aus Rank und stabilen Tie-Breakern; Katalog und globale Suche laden Folgeseiten über „Weitere Treffer laden“ nach. Unveröffentlichte Fassungen und Normtexte sind durch die Lesepolicies und zusätzlich in der RPC ausgeschlossen. Die Suchzeile liegt als einzige Suche über den Reitern der Wissensansicht; ein separates Titelsuchfeld gibt es nicht mehr. Derselbe Begriff filtert die Katalogliste nach Titel, Kurzbezeichnung und amtlicher Abkürzung und liefert im Trefferbereich die Normtreffer. Titelsuche und Wortlautsuche erkennen Rechtschreibvarianten (ä/ae, ß/ss) und Tippfehler; bleibt die exakte Wortsuche ohne Treffer, sucht dieselbe RPC fehlertolerant über Wortähnlichkeit und meldet das im Feld fuzzy. Redaktionelle Synonyme und gebräuchliche Abkürzungen erweitern die Anfrage. Die Suchzeile bietet zusätzlich Normtreffer, Autovervollständigung und die persönliche Suchhistorie (knowledge.law-search-assist). Bei knowledge.write bietet die Trefferanzeige am Ende „‚Suchbegriff‘ als Frage stellen“ an und öffnet den vorhandenen Fragedialog mit vorausgefülltem Titel; erst dessen Absenden legt die Frage an. Ein Gesetzesbezug wird nicht automatisch gesetzt, weil die Suche bestandsweit ist.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawFullTextSearch.tsx`, `src/features/knowledge/laws/components/LawCatalog.tsx`, `src/features/knowledge/laws/components/LawSearchBar.tsx`, `src/features/knowledge/components/KnowledgeWorkspace.tsx`, `src/components/search/GlobalSearchCommand.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `legal_fulltext_search`, `legal_search_plain_text`, `legal_search_paragraph_text`, `legal_search_vector`, `legal_search_fold`, `legal_act_version_read`
- **Tabellen:** `legal_acts`, `legal_act_versions`, `legal_provisions`, `legal_provision_versions`, `legal_search_synonyms`
- **Abhängigkeiten:** `knowledge.law-text-reader`, `knowledge.laws-catalog`
- **Selbsttests:** `law-text-reader`
- **Unit-Tests:** `src/features/knowledge/laws/fullTextSearch.test.ts`, `src/features/knowledge/laws/components/LawFullTextSearch.test.tsx`, `src/features/knowledge/laws/search.test.ts`, `src/features/knowledge/laws/components/LawSearchBar.test.tsx`, `src/features/knowledge/components/KnowledgeWorkspace.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/law-fulltext-search.md`, `docs/law-text-reader.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204001600_legal_published_read.sql
- supabase/migrations/20261204001700_legal_fulltext_search.sql
- supabase/migrations/20261204010100_legal_applicable_version.sql
- supabase/migrations/20261204002100_legal_security_hardening.sql
- supabase/migrations/20261204002200_legal_fulltext_search_cursor.sql
- supabase/migrations/20261204002500_legal_search_fuzzy.sql
- scripts/test-legal-fulltext-search.mjs
- scripts/test-legal-security-hardening.mjs
- src/features/knowledge/laws/fullTextSearch.ts
- src/features/knowledge/laws/fullTextSearch.test.ts
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/components/LawFullTextSearch.tsx
- src/features/knowledge/laws/components/LawCatalog.tsx
- src/features/knowledge/components/KnowledgeWorkspace.tsx
- src/components/search/GlobalSearchCommand.tsx
- src/features/selftest/scenarios/law-text-reader.ts
- src/integrations/supabase/types.ts

**Bekannte Einschränkungen**

- Durchsucht ausschließlich die heute geltende, sonst die jüngste verfügbare Fassung (in_force, repealed oder unknown; bereits begonnen) je Gesetz. Historische Fassungen und unveröffentlichte Entwürfe sind nicht Teil des Suchraums.
- Tippfehler-Toleranz greift nur, wenn die exakte Suche keinen einzigen Treffer liefert. Sie prüft Wörter ab vier Zeichen über Wortähnlichkeit; ein exakter Treffer irgendwo im Bestand schaltet den Rückfall aus. Wortanfänge treffen Komposita, aber keine beliebigen Teilstücke mitten im Wort.
- Synonyme sind eine kleine redaktionelle Liste und keine juristische Vollständigkeit; ergänzt werden häufige Begriffe und alternative Abkürzungen, nicht jeder Fachbegriff.
- Die Suche liefert höchstens 50 Treffer pro RPC-Seite; der Katalog lädt 20, die globale Suche 5 pro Schritt. Folgeseiten laufen über einen opaken Cursor, nicht über einen Offset. Eine unbegrenzte Trefferliste wird bewusst nicht auf einmal geladen.
- Snippets stammen aus dem bereinigten Fließtext. Bei HTML-/XML-Normen werden Auszeichnungen entfernt, sodass die Hervorhebung keine Tags enthält.
- Eine aus der Suche initiierte Frage ist eine allgemeine Wissensfrage ohne automatischen Gesetzes- oder Normbezug, weil die Wortlautsuche bestandsweit ist. Ein Gesetzesbezug kann anschließend über die vorhandenen Zuordnungswege gesetzt werden. Titeltreffer erscheinen in der Katalogliste, nicht als Normtreffer im Wortlautbereich.
- Die Cursor-, RPC- und Komponententests wurden am 4. Dezember 2026 in dieser Umgebung ausgeführt und waren grün; ein importierter Laufnachweis, ein Browser-Klicktest und ein Lauf gegen Produktionsdaten fehlen.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-search-assist` — Normensuche, Suchvorschläge, Synonyme und Suchhistorie
Die Suchzeile im Reiter „Gesetze“ unterstützt ausdrückliche Normangaben wie „§ 90 SchG“, „Art. 12 GG“ und „§ 7 Abs. 2“. Die Eingabe wird lokal in Art, Nummer, Absatz und Gesetz zerlegt; die RPC legal_norm_lookup löst sie gegen die heute geltende, sonst die jüngste verfügbare Fassung (in_force, repealed oder unknown; bereits begonnen) je Rechtsakt auf und liefert Gesetz, Fassung, Normschlüssel und Absatz-Verfügbarkeit für den Direktsprung. Eine eindeutige Normangabe öffnet mit der Eingabetaste sofort den Reader; mehrdeutige Angaben erscheinen als Trefferliste. Autovervollständigung über legal_search_suggest schlägt Gesetze (Titel, Kurzbezeichnung, amtliche Abkürzung), aufgelöste Normen und juristische Begriffe vor; die Liste ist per Pfeiltasten, Home/End über den Umlauf, Eingabetaste und Escape bedienbar. Redaktionelle juristische Synonyme, alternative Gesetzesbezeichnungen und gebräuchliche Abkürzungen werden in legal_search_synonyms gepflegt, erweitern die Wortlautsuche und erscheinen als Begriffs-Vorschläge. Eine persönliche Suchhistorie je Konto und Büro speichert ausgeführte Anfragen mit Verwendungshäufigkeit, listet sie erneut ausführbar, entfernt einzelne Einträge und lässt sich vollständig leeren; Schreibzugriffe laufen ausschließlich über tenant-geprüfte RPCs, die Historie ist auf 20 Anfragen begrenzt. Tippfehler und Rechtschreibvarianten erkennt zusätzlich die Katalogsuche; die bestandsweite Wortlautsuche fällt bei null exakten Treffern auf fehlertolerante Wortähnlichkeit zurück.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawSearchBar.tsx`, `src/features/knowledge/components/KnowledgeWorkspace.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `legal_norm_lookup`, `legal_search_suggest`, `legal_search_parse_norm`, `legal_search_norm_number`, `legal_search_fold`, `legal_search_history_record`, `legal_search_history_list`, `legal_search_history_delete`, `legal_search_history_clear`
- **Tabellen:** `legal_acts`, `legal_act_versions`, `legal_provisions`, `legal_provision_versions`, `legal_search_history`, `legal_search_synonyms`
- **Abhängigkeiten:** `knowledge.law-fulltext-search`, `knowledge.laws-catalog`
- **Selbsttests:** `law-text-reader`
- **Unit-Tests:** `src/features/knowledge/laws/search.test.ts`, `src/features/knowledge/laws/components/LawSearchBar.test.tsx`, `src/features/knowledge/components/KnowledgeWorkspace.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/law-search.md`, `docs/law-fulltext-search.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204002400_legal_search_assistance.sql
- supabase/migrations/20261204010100_legal_applicable_version.sql
- supabase/migrations/20261204002500_legal_search_fuzzy.sql
- src/features/knowledge/laws/search.ts
- src/features/knowledge/laws/search.test.ts
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/components/LawSearchBar.tsx
- src/features/knowledge/laws/components/LawSearchBar.module.css
- src/features/knowledge/laws/components/LawSearchBar.test.tsx
- src/features/knowledge/components/KnowledgeWorkspace.tsx
- src/features/selftest/scenarios/law-text-reader.ts
- src/integrations/supabase/types.ts
- docs/law-search.md

**Bekannte Einschränkungen**

- Die Normensuche löst nur die heute geltende, sonst die jüngste verfügbare Fassung (in_force, repealed oder unknown; bereits begonnen) auf; historische Fassungen und Entwürfe sind nicht Teil der direkten Normtreffer.
- Der Absatz wird nur ausgewiesen, wenn er in den strukturierten Absätzen der Norm vorkommt; der Reader springt auf die Norm, nicht auf eine einzelne Absatzzeile.
- Synonyme sind eine kleine redaktionelle Liste. Sie erweitern die Suche, ersetzen aber keine juristische Prüfung und keine amtliche Bezeichnung.
- Die Suchhistorie ist persönlich und bürogebunden; sie wird nicht zwischen Personen geteilt und ist auf 20 Anfragen begrenzt.
- Ein Browser-Klicktest der Vorschlagsliste und ein Lasttest gegen einen großen Bestand wurden nicht ausgeführt; geprüft sind reine Regeln, Komponenten- und Datenbanktests.

**Offene Prüfpunkte**

- Keine.

### `knowledge.laws-catalog` — Zentraler Gesetzeskatalog und Rechtsgrundlagen
Einheitlicher, ausschließlich vom Super-Admin bereitgestellter Rechtsbestand. Die veränderlichen Listen (Katalog, Wissen zum Gesetz, Chronik, Vorgänge) blättern über einen undurchsichtigen Keyset-Cursor statt über einen Offset; neue oder verschobene Einträge erzeugen dadurch weder Doppelungen noch Lücken. Jede Liste meldet ihre harte Seitengrenze als limit_cap, und die Oberfläche zeigt die wirksamen Obergrenzen an, statt still abzuschneiden. Es gibt keine mandantenbezogenen Gesetzesakten mehr: Ein Büro kann keinen eigenen Gesetzestext anlegen oder ändern und muss deshalb auch nichts kopieren, sondern greift auf die veröffentlichten zentralen Rechtsakte zu. Der Reiter „Gesetze“ zeigt den zentralen Katalog ohne eigenes Suchfeld mit mandantenbezogenen Wissens- und Offen-Zählern sowie einer persönlichen Anpinn-Markierung; die gemeinsame Suchzeile über den Reitern filtert die Katalogliste nach Titel, Kurzbezeichnung und amtlicher Abkürzung und zeigt zugleich die bestandsweiten Wortlauttreffer. Ein Pfeil klappt je Gesetz die zugeordneten Fragen und Antworten auf; sortiert wird nach der neuesten Frage bzw. der neuesten Antwort, nicht nach reinen Metadatenänderungen. Jeder Treffer öffnet eine direkt verlinkbare Detailansicht mit Kopfdaten, amtlichem Link, Fachwissen, Gesetzestext und Chronik; Abgeordnete können dort Wissensfragen stellen und bestehendes Wissen zuordnen. Fragen und Antworten bleiben ausschließlich im Büro in knowledge_questions und werden nicht mit anderen Mandanten geteilt. Fassungsart, Status, Vollständigkeit und Verifizierung erscheinen in Reader, Verwaltung, Vergleich und Import-Assistent über ein gemeinsames Fachmodul einheitlich; die Anzeige leitet keinen fachlichen Zustand ab, und unbekannte Schlüssel werden ausdrücklich als unbekannt benannt. Die Bereitstellung erfolgt weiterhin über den Super-Admin im Rechtsdatenbestand. Unbeantwortete Wissensfragen werden in Chronik, Zeitraumfiltern und Kennzahlen gleich behandelt: Sie zählen mit dem Tag ihrer Frage in Europe/Berlin, tragen in der Chronik das Feld open, erscheinen im Zeitraumfilter und werden von den Kennzahlen als offen geführt; ein Wissensstand wird ohne Antwort nicht erfunden, und archivierte Fragen erscheinen nicht als offenes Wissen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen`, `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawCatalog.tsx`, `src/features/knowledge/laws/components/LawCatalogKnowledge.tsx`, `src/features/knowledge/laws/components/LawDetail.tsx`, `src/features/knowledge/laws/components/CentralLawDetail.tsx`, `src/features/knowledge/laws/components/LawKnowledgeAssignDialog.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `law_catalog_list`, `law_catalog_pin_set`, `law_catalog_central_selftest`, `legal_base_selftest`, `law_knowledge_list`, `knowledge_qa_create_question_with_law`, `knowledge_law_link_assign_many`, `knowledge_law_detail_actions_selftest`, `legislative_memory_selftest`, `private.legal_selftest_create_act`, `law_knowledge_ordering_selftest`
- **Tabellen:** `legal_acts`, `legal_act_versions`, `law_catalog_pins`, `knowledge_law_links`, `knowledge_questions`
- **Abhängigkeiten:** `knowledge.legal-corpus`
- **Selbsttests:** `laws-catalog`, `legislative-memory`
- **Unit-Tests:** `src/features/knowledge/laws/logic.test.ts`, `src/features/knowledge/laws/limits.test.ts`, `src/features/knowledge/lawLabels.test.ts`, `src/features/knowledge/laws/hooks.test.tsx`, `src/features/knowledge/laws/components/LawDetail.test.tsx`, `src/features/knowledge/laws/components/LawCatalog.test.tsx`, `src/features/knowledge/components/KnowledgeWorkspace.test.tsx`, `src/features/knowledge/laws/components/LawKnowledgeAssignDialog.test.tsx`, `src/features/selftest/scenarios/legislative-memory.test.ts`, `src/features/knowledge/laws/components/LawCatalogKnowledge.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/legislative-memory.md`, `docs/law-list-pagination.md`, `docs/law-knowledge-open-state.md`, `docs/law-label-consolidation.md`

**Nachweise im Quellcode**

- supabase/migrations/20261203920000_unified_legal_base.sql
- supabase/migrations/20261202810000_legal_corpus.sql
- supabase/migrations/20261202890000_law_catalog_central.sql
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/logic.ts
- src/features/knowledge/laws/types.ts
- src/features/knowledge/laws/components/LawCatalog.tsx
- src/features/knowledge/laws/components/LawDetail.tsx
- src/features/knowledge/laws/components/CentralLawDetail.tsx
- src/features/knowledge/laws/components/LawDetail.module.css
- src/features/knowledge/laws/components/LawCatalog.module.css
- src/features/knowledge/laws/components/LawDetail.test.tsx
- src/features/knowledge/laws/components/LawCatalog.test.tsx
- src/features/knowledge/components/KnowledgeWorkspace.tsx
- src/router/routes.tsx
- src/features/selftest/scenarios/laws-catalog.ts
- src/features/selftest/scenarios/legislative-memory.ts
- src/features/selftest/scenarios/legislative-memory.test.ts
- scripts/test-laws-catalog.mjs
- src/integrations/supabase/types.ts
- src/features/knowledge/laws/components/LawKnowledgeOverview.tsx
- supabase/migrations/20261204000800_law_knowledge_newest_question_answer.sql
- supabase/migrations/20261204000900_law_knowledge_ordering_selftest.sql
- supabase/migrations/20261205000100_law_lists_cursor_pagination.sql
- src/features/knowledge/laws/limits.ts
- src/features/knowledge/laws/components/LawListLimitHint.tsx
- supabase/migrations/20261205000300_law_open_knowledge_consistency.sql
- src/features/knowledge/laws/chronology.ts
- src/features/knowledge/laws/chronology.test.ts
- src/features/knowledge/laws/components/LawChronologyPanel.tsx
- scripts/test-law-proceedings.mjs
- docs/law-knowledge-open-state.md
- src/features/knowledge/lawLabels.ts
- src/features/knowledge/lawLabels.test.ts
- src/features/knowledge/legal-admin/logic.ts
- src/features/knowledge/legal-admin/components/VersionEditDialog.tsx
- src/features/knowledge/legal-admin/components/VersionPreview.tsx
- src/features/knowledge/laws/annotations.ts
- docs/law-label-consolidation.md

**Bekannte Einschränkungen**

- Die Oberfläche bietet weder Anlage noch Bearbeitung oder Archivierung von Gesetzen; der Bestand wird ausschließlich vom Super-Admin bereitgestellt. Büros können nur lesen, anpinnen und Wissen zuordnen.
- Titeltreffer der gemeinsamen Suchzeile erscheinen in der Katalogliste, nicht als Normtreffer im Wortlautbereich; beide Ergebnisse werden getrennt dargestellt.
- Die Detailansicht erlaubt für veröffentlichte Rechtsakte das atomare Anlegen einer offenen Wissensfrage und die Sammelzuordnung bestehender aktiver Einträge. Antworten selbst werden nicht in der Akte erstellt.
- Die Kennzahl „Aktuell geprüft“ bewertet die fachliche Prüfung der Wissensantwort. Ein hinterlegter Rechtsstand ist keine Bestätigung, dass der Gesetzestext aktuell oder verifiziert ist.
- Die Akte zeigt den Gesetzestext im separaten Reiter; KI-Auswertungen sind nicht Teil der Ansicht, und der amtliche Link verlässt die Anwendung.
- Fragen, Antworten und Zuordnungen bleiben mandantenbezogen; der zentrale Rechtsakt selbst ist für alle Büros gleich und schreibgeschützt.
- Direkte Tabellenschreibzugriffe sind gesperrt; Wissensbezüge laufen ausschließlich über die RPCs.
- Die vier veränderlichen Listen blättern über Keyset-Cursor; ein Eintrag, der während der Blätterung hinter die gelieferte Position sortiert wird, erscheint erst nach einem neuen Ladevorgang wieder.
- Die alten Offset-Signaturen der vier Listen bleiben nur als Kompatibilitätsshims für historische Selbsttestfunktionen: Sie liefern die erste Seite und lehnen einen Offset ungleich 0 mit SQLSTATE 22023 ab.
- Ein angemeldeter Browser-Klicktest wurde für diese Umstellung nicht ausgeführt; die Datenbank- und Komponentenprüfungen ersetzen ihn nicht.
- Offene Wissensfragen werden in der Chronik bewusst auf den Tag der Frage datiert; eine später nachgetragene Antwort verschiebt den Eintrag auf den Antworttag, und das ursprüngliche Fragedatum bleibt nur in der Wissensliste sichtbar.
- Fassungsart, Status, Vollständigkeit und Verifizierung sind reine Anzeige-Labels aus src/features/knowledge/lawLabels.ts. „Fachlich verifiziert“ behauptet keine amtliche Gewährleistung; der Prüfstatus von Wissensfragen und die Änderungsarten des Textvergleichs bleiben getrennte Fachlichkeiten.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-topics` — Gesetzesthemen und Ministeriumsvorschläge
Im eigenen Arbeitsbereich können Personen mit Wissens-Schreibrecht veröffentlichte Gesetze mit Portalthemen verknüpfen. Die Themenübersicht verlinkt auf die zugeordneten Gesetze. Die Gesetzesakte zeigt Vorschläge aus den Ressortlinien der laufenden Wahlperiode und nennt die jeweils passenden Themen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawTopicsPanel.tsx`, `src/features/topics/TopicOverview.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `move_legal_act_topics_after_merge`
- **Tabellen:** `legal_act_topics`, `legal_acts`, `topics`, `parlis_ministry_topics`, `parlis_ministry_assignments`
- **Abhängigkeiten:** `knowledge.laws-catalog`, `parlis.ministry-topics`
- **Selbsttests:** `laws-catalog`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-law-topics.mjs`
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/migrations/20261204001800_legal_act_topics.sql
- src/features/knowledge/laws/components/LawTopicsPanel.tsx
- src/features/topics/TopicOverview.tsx
- src/features/parlis/ministryMappings.ts
- src/features/parlis/ministryAdminModel.ts
- src/features/selftest/scenarios/laws-catalog.ts

**Bekannte Einschränkungen**

- Die Vorschläge basieren auf der Themenüberschneidung und sind keine amtliche Zuständigkeitsauskunft.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-links` — Zuordnung von Wissenseinträgen zu Gesetzen und Normen
Mandantenbezogene Junction zwischen bestehenden Wissensfragen und dem zentralen Rechtsbestand. Sie speichert Verweise auf legal_act_id, optionale Freitextangaben, den Rechtsstand sowie optional eine dauerhafte Normidentität und ausdrücklich eine konkrete historische Normfassung; Fragen und Antworten bleiben ausschließlich in knowledge_questions. Ein Bezug kann sich auf den Rechtsakt insgesamt, eine provision_id oder zusätzlich auf eine legal_provision_version_id beziehen; mehrere Normbezüge bleiben möglich. Bestehende provision_reference- und legal_as_of-Werte werden weder ersetzt noch gelöscht. Automatisch erkannte Übereinstimmungen werden nur als Bestätigungsvorschlag angeboten; Nummern oder Labels lösen nie automatisch eine Identität auf. Aktive Fragen tragen Bezüge auch ohne Antwort, über dieselben revisionsgeprüften RPCs. Der Server prüft bei jedem Schreibweg die Kette Mandant, zentraler Rechtsakt, Norm, veröffentlichte Normfassung und die Zusammengehörigkeit von Norm und Fassung. Die Zuordnungsdialoge bieten eine hierarchische Normauswahl aus dem vorhandenen Normbaum und eine optionale Fassungswahl. Die Akte zeigt alle Bezüge und bietet für knowledge.write eine atomare neue Wissensfrage, eine durchsuchbare Sammelzuordnung bestehender aktiver Einträge sowie Bearbeitung und Entfernung. Das Entfernen arbeitet ausschließlich über die stabile Link-ID und bleibt deshalb auch möglich, wenn der eingebettete Rechtsakt in der Datenantwort fehlt; sein Aria-Name nennt dann Normangabe und Link-ID, damit mehrere solcher Bezüge nicht identisch heißen. Bearbeiten und Anlegen bleiben an den verfügbaren Rechtsakt bzw. eine aktive Frage gebunden. Im digitalen Reader stehen dieselben Schreibwege direkt an der ausgewählten Norm bereit; Norm, Fassung und ein eindeutiger historischer Rechtsstand werden vorausgefüllt, und gebündelte Zähler zeigen sichtbares Wissen und offene Fragen je Norm. Beim Zusammenführen werden fehlende Bezüge samt bestätigter IDs dedupliziert auf die Zielfrage kopiert und die Quellzeilen nachvollziehbar abgelöst; beim Wiederherstellen werden sie ohne Wissensverlust reaktiviert. Historische Fassungsbezüge werden dabei nicht auf neuere Fassungen umgeschrieben. Das Limit von 100 Bezügen je Eintrag wird in der Datenbank atomar durchgesetzt. Seit der Vereinheitlichung der Gesetzesbasis gibt es nur noch diesen einen Scope: Alle Bezüge zeigen auf legal_act_id eines veröffentlichten zentralen Rechtsakts; ein lokaler Gesetzes-Scope existiert nicht mehr.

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
- **Datenbankfunktionen:** `knowledge_law_link_create`, `knowledge_law_link_update`, `knowledge_law_link_remove`, `knowledge_law_link_assign_many`, `knowledge_qa_create_question_with_law`, `knowledge_law_links_selftest`, `knowledge_law_detail_actions_selftest`, `knowledge_law_links_lifecycle_selftest`, `knowledge_law_links_enforce_limit`, `knowledge_law_link_validate_provision`, `legislative_memory_selftest`, `law_knowledge_list`, `law_provision_knowledge_list`, `law_provision_knowledge_counts`, `knowledge_law_link_target`
- **Tabellen:** `knowledge_law_links`, `knowledge_questions`, `knowledge_question_events`, `legal_acts`, `legal_act_versions`, `legal_provisions`, `legal_provision_versions`
- **Abhängigkeiten:** —
- **Selbsttests:** `laws-links`, `legislative-memory`
- **Unit-Tests:** `src/features/knowledge/laws/logic.test.ts`, `src/features/knowledge/laws/provisionActions.test.ts`, `src/features/knowledge/laws/provisionPicker.test.ts`, `src/features/knowledge/laws/components/LegalProvisionPicker.test.tsx`, `src/features/knowledge/laws/components/LawProvisionKnowledge.test.tsx`, `src/features/knowledge/laws/hooks.test.tsx`, `src/features/knowledge/components/KnowledgeLawLinksPanel.test.tsx`, `src/features/knowledge/laws/components/LawDetail.test.tsx`, `src/features/knowledge/laws/components/LawKnowledgeAssignDialog.test.tsx`, `src/features/knowledge/components/AskQuestionDialog.test.tsx`, `src/features/selftest/scenarios/legislative-memory.test.ts`, `src/features/knowledge/laws/selection.test.ts`, `src/features/knowledge/components/KnowledgeLawLinkDialog.test.tsx`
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
- supabase/migrations/20261204009600_knowledge_law_link_remove_archived.sql

**Bekannte Einschränkungen**

- Ein Wissenseintrag trägt höchstens 100 aktive Gesetzesbezüge; die Anlage darüber hinaus bricht den gesamten Schreibpfad ab.
- Ein Fassungsbezug ist nur zu einer veröffentlichten Normfassung möglich und wird beim Wechsel des Rechtsakts nicht automatisch umgeschrieben.
- Die Sammelzuordnung verarbeitet höchstens 50 aktive Wissenseinträge pro Aufruf; archivierte, zusammengeführte und unsichtbare Einträge werden übersprungen.
- Die neue Wissensfrage wird als offene Frage mit Gesetzesbezug angelegt; eine Antwort entsteht weiterhin ausschließlich über die bestehende Wissenslogik.
- Beim Wiederherstellen einer zusammengeführten Frage bleiben bearbeitete Kopien und Kopien auf bereits archivierten Zwischenzielen erhalten; nur unveränderte, vom Zusammenführen erzeugte Kopien auf einer aktiven Zielfrage entfallen.
- Das Zuordnungslimit wird im Server-Selbsttest nicht ausgeschöpft; der atomare Abbruch über 100 Bezüge ist im PGlite-Datenbanktest belegt.
- Am 2. Dezember 2026 wurden die PGlite- und Vitest-Prüfungen bestanden. Ein angemeldeter Browser-Klicktest und ein echter Lauf im Selbsttest-Center wurden mangels Testkonto nicht ausgeführt; die Bedienung der Zuordnungsdialoge gilt daher nicht als im Browser bestanden.
- Ein übersprungener Server-Selbsttest wird seit dem 2. Dezember 2026 als `skipped` geführt und blockiert den Gesamtlauf; er zählt nicht als bestandener Schritt.
- Am 3. Dezember 2026 bestanden die Zwei-Büro-, Fassungs- und Privatfrageprüfungen in PGlite; historische Fassungsbezüge und offene Fragen blieben erhalten. Ein angemeldeter Browser- und ein Live-Selbsttest-Lauf wurden nicht ausgeführt.
- Die zentrale Detailansicht und die Markierungsaktion wurden mit Komponenten- und Datenbanktests geprüft, aber nicht in einem angemeldeten Browser visuell begutachtet.
- Es gibt keine lokalen Gesetzesakten mehr; strukturierte Normbezüge setzen einen veröffentlichten zentralen Rechtsakt voraus. Ohne veröffentlichte Fassung bleibt nur der Freitextweg.
- Ein archivierter zentraler Rechtsakt bleibt an bestehenden Zuordnungen lesbar, kann aber nicht neu zugeordnet werden.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-proceedings` — Zuordnung parlamentarischer Vorgänge zu zentralen Rechtsakten
Mandantenbezogene Junction zwischen dem zentralen Rechtsbestand und den importierten PARLIS-Vorgängen. Sie speichert nur Verweise und die fachliche Einordnung (Gesetzentwurf, Änderungsantrag, Parlamentarische Anfrage, Antrag, Stellungnahme, Umsetzung und Evaluation, Sonstiger Bezug) sowie optionalen Normbezug und Notiz. PARLIS-Titel, Drucksachen und Texte werden weder kopiert noch verändert. Zusammengesetzte Fremdschlüssel halten Mandant und Rechtsakt sowie Wahlperiode und Vorgang konsistent; ein Vorgang ist je Rechtsakt und Beziehungstyp nur einmal zugeordnet. Geschrieben wird ausschließlich über berechtigungsgeprüfte, revisionssichere RPCs; eine append-only-Historie dokumentiert Anlage, Änderung und Entfernung. Ein archivierter zentraler Rechtsakt behält seine Zuordnungen; neue Zuordnungen sind gesperrt. In der Gesetzesakte zeigt der Reiter „Parlamentarische Vorgänge“ die Zuordnungen gefiltert nach Wahlperiode und Beziehungstyp, paginiert und mit PARLIS-Detailansicht und Originaldokument. Der Auswahldialog nutzt die vorhandene PARLIS-Suche oder eine manuell eingegebene Vorgangs-ID; bestehende Zuordnungen lassen sich im Reiter über „Bearbeiten“ und „Entfernen“ pflegen. Der Bearbeiten-Dialog ändert ausschließlich Beziehungstyp, Normbezug und interne Anmerkung und sendet die erwartete Revision; der Entfernen-Dialog bestätigt Vorgang, Drucksache, Wahlperiode und Einordnung, bevor er die Zuordnung mit Revisionsprüfung entfernt. In der PARLIS-Ansicht zeigt jede Vorgangskarte die internen Rechtsaktbezüge kompakt, verlinkt in die gefilterte Akte und bietet die Aktion „Gesetz zuordnen“ für einen oder mehrere zentrale Rechtsakte. Jeder bestehende Bezug lässt sich dort außerdem direkt über „Bearbeiten“ und „Entfernen“ pflegen; die Dialoge nutzen dieselben revisionssicheren RPCs wie die Gesetzesakte und übernehmen Vorgangstitel und Drucksache aus der PARLIS-Karte nur für die Anzeige. Die Bezüge werden für sichtbare Vorgänge gebündelt geladen; es gibt keine automatische Zuordnung und keine automatische Übernahme von Regierungsantworten.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawDetail.tsx`, `src/features/knowledge/laws/components/LawProceedingsPanel.tsx`, `src/features/knowledge/laws/components/LawProceedingAssignDialog.tsx`, `src/features/knowledge/laws/components/LawProceedingEditDialog.tsx`, `src/features/knowledge/laws/components/LawProceedingRemoveDialog.tsx`, `src/features/parlis/DocumentCard.tsx`, `src/features/parlis/ProceedingDetails.tsx`, `src/features/knowledge/laws/components/LawProceedingLinks.tsx`, `src/features/knowledge/laws/components/LawProceedingLawAssignDialog.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/proceedingsHooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `law_proceeding_link_create`, `law_proceeding_link_update`, `law_proceeding_link_remove`, `law_proceeding_list`, `law_proceeding_targets`, `law_proceedings_selftest`, `law_proceedings_record_event`
- **Tabellen:** `law_proceedings`, `law_proceeding_events`, `legal_acts`, `parlis_proceedings`
- **Abhängigkeiten:** —
- **Selbsttests:** `law-proceedings`
- **Unit-Tests:** `src/features/knowledge/laws/proceedings.test.ts`, `src/features/knowledge/laws/proceedingsHooks.test.tsx`, `src/features/knowledge/laws/components/LawDetail.test.tsx`, `src/features/knowledge/laws/components/LawProceedingsPanel.test.tsx`, `src/features/knowledge/laws/components/LawProceedingAssignDialog.test.tsx`, `src/features/knowledge/laws/components/LawProceedingEditDialog.test.tsx`, `src/features/knowledge/laws/components/LawProceedingRemoveDialog.test.tsx`, `src/features/knowledge/laws/components/LawProceedingLinks.test.tsx`, `src/features/knowledge/laws/components/LawProceedingLawAssignDialog.test.tsx`, `src/features/parlis/ParlisView.test.tsx`
- **Integrationstests:** `src/features/knowledge/laws/components/LawProceedingsPanel.integration.test.tsx`
- **Browser-Tests:** —
- **Dokumentation:** `docs/legislative-memory.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202460000_law_proceedings.sql
- supabase/migrations/20261202470000_law_proceeding_list.sql
- src/features/knowledge/laws/proceedings.ts
- src/features/knowledge/laws/proceedingsHooks.ts
- src/features/knowledge/laws/components/LawProceedingsPanel.tsx
- src/features/knowledge/laws/components/LawProceedingAssignDialog.tsx
- src/features/knowledge/laws/components/LawProceedingEditDialog.tsx
- src/features/knowledge/laws/components/LawProceedingRemoveDialog.tsx
- src/features/selftest/scenarios/law-proceedings.ts
- scripts/test-law-proceedings.mjs
- src/integrations/supabase/types.ts
- supabase/migrations/20261202480000_law_proceeding_targets.sql
- src/features/parlis/ParlisView.tsx
- src/features/parlis/ParlisView.test.tsx
- src/features/knowledge/laws/components/LawProceedingLinks.test.tsx
- src/features/knowledge/laws/components/LawProceedingLawAssignDialog.test.tsx

**Bekannte Einschränkungen**

- Bearbeiten und Entfernen sind sowohl im Reiter „Parlamentarische Vorgänge“ der Gesetzesakte als auch direkt an jedem Gesetzesbezug der PARLIS-Ansicht verfügbar; beide Wege nutzen dieselben revisionssicheren RPCs.
- Das Bearbeiten ändert ausschließlich Beziehungstyp, Normbezug und interne Anmerkung; Gesetz, Vorgang und Wahlperiode bleiben als Identität unverändert.
- Das Entfernen löscht die Zuordnung, nicht die PARLIS-Originaldaten; der append-only-Verlauf bleibt erhalten.
- Der Beziehungstyp ist eine fachliche Einordnung und kein amtlicher Verfahrensstatus; PARLIS-Originaldaten bleiben unverändert und werden nicht dupliziert.
- Interne Anmerkungen und Bezüge liefert ausschließlich der mandantenbezogene RPC für aktive Mitgliedschaften; öffentliche PARLIS-Daten enthalten sie nicht.
- Mandantenübergreifende Schreibversuche, zusammengesetzte Fremdschlüssel und die PARLIS-Schreibsperre prüft der separate PGlite-Datenbanktest; ein Browserpfad wird nicht geprüft.
- Am 2. Dezember 2026 wurden die PGlite- und Vitest-Prüfungen bestanden. Die Zuordnung aus der Akte und aus PARLIS wurde nicht angemeldet im Browser durchgeklickt; ein Selbsttest-Center-Lauf fand nicht statt.
- Am 4. Dezember 2026 wurden Bearbeiten und Entfernen mit Komponententests abgesichert; ein angemeldeter Browser-Klicktest wurde nicht ausgeführt.
- Gesetzestexte und Rechtsakte werden ausschließlich zentral vom Super-Admin bereitgestellt; Büros ordnen nur PARLIS-Vorgänge zu.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-chronicle` — Chronik der Gesetzesakte
Dritter Reiter der Gesetzesakte, der die zugeordneten öffentlichen PARLIS-Vorgänge, die zugeordneten internen Wissenseinträge und ausgewählte fachlich relevante Wissensereignisse (Prüfung, Prüfanforderung, Änderung eines Gesetzesbezugs). Das Anlegen eines Gesetzesbezugs erscheint nicht; es belegt keine Rechtsentwicklung und erzeugte je verknüpfter Frage einen zusätzlichen Eintrag mit bloßem Erfassungsdatum. aus den bestehenden Tabellen und Historien zusammenführt. Es gibt keine redundante Timeline-Tabelle: Die begrenzte Read-RPC law_chronology vereinigt die Quellen serverseitig, prüft die aktive Büromitgliedschaft, filtert nach Informationsart, Zeitraum und Paragraphenbezug und liefert eine nach Ereignisdatum absteigend sortierte Seite. Die Oberfläche gruppiert nach Jahren, zeigt Wahlperioden nur aus expliziten PARLIS-Angaben, unterscheidet öffentliche Dokumente und internes Wissen über Badge, Farbe und Quellenlink und trennt Ereignis-, Wissensstand-, Rechtsstand- und technisches Erfassungsdatum. Interne Einträge erhalten nie allein aus ihrem Erfassungsdatum eine Wahlperiode. Seit der Vereinheitlichung hängen Wissensbezüge und PARLIS-Vorgänge direkt am zentralen Rechtsakt; die Chronik führt beide Quellen ohne lokale Aktenkopie zusammen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/CentralLawDetail.tsx`, `src/features/knowledge/laws/components/LawChronologyPanel.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/chronologyHooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `law_chronology`
- **Tabellen:** `knowledge_law_links`, `knowledge_question_events`, `knowledge_questions`, `law_proceedings`, `legal_act_versions`, `legal_acts`, `legal_provisions`, `parlis_proceedings`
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
- supabase/migrations/20261204000700_law_chronology_without_link_created_events.sql
- supabase/migrations/20261204001000_law_chronology_ambiguous_provision.sql

**Bekannte Einschränkungen**

- Die Chronik ist eine Leseansicht; sie legt keine Ereignisse an und verändert keine Quellobjekte.
- Für internes Wissen existiert kein separates historisches Ereignisdatum. Die Chronik nutzt das Dokumentationsdatum der Antwort und weist Wissensstand, Rechtsstand und Erfassungsdatum getrennt aus; eine Wahlperiode wird daraus nicht abgeleitet.
- Wissensereignisse sind auf Prüfung, Prüfanforderung und die Änderung eines Gesetzesbezugs begrenzt; das Anlegen eines Gesetzesbezugs erscheint nicht in der Chronik. Jede weitere Metadatenänderung würde die Chronik überladen.
- Ein Browserpfad und die visuelle Darstellung werden nicht automatisiert geprüft; die Regeln, der Hook und die Komponente sind durch Vitest abgedeckt.
- Am 2. Dezember 2026 wurde die Chronik über zwei Wahlperioden (17 und 18) im PGlite-Test geprüft; die PGlite- und Vitest-Prüfungen bestanden. Ein angemeldeter Browserlauf und ein Lauf im Selbsttest-Center wurden nicht ausgeführt und gelten nicht als bestandener Geschäftsprozess.
- Die Chronik ist an den zentralen Rechtsakt gebunden; lokale Gesetzesakten mit eigenen PARLIS-Verknüpfungen gibt es nicht mehr.
- Bei mehreren Gesetzesbezügen derselben Frage zur selben Akte nennt ein law_link_updated-Ereignis bewusst keine Norm und keinen Rechtsstand. Das Ereignis ist auf die Frage bezogen und identifiziert keinen einzelnen Link, daher wäre jede Normangabe womöglich falsch. Eine eindeutige Zuordnung bräuchte einen Linkbezug im Ereignis.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-faction-notes` — Fraktionsweiter Fachvermerk an Normen
Offizieller Fraktions-Fachvermerk direkt unter dem Normtext, getrennt von den mandantenprivaten Büro-Notizen. Der Vermerk hängt an der dauerhaften Norm und bleibt beim Fassungswechsel sichtbar. Lesen dürfen aktive Mitglieder der Fraktion und alle aktiven Mitglieder der aktuell verknüpften Büros; die Fraktion wird serverseitig aus dem aktuellen Mandanten und der Büro-Verknüpfung aufgelöst. Schreiben, Ändern und Entfernen darf ausschließlich die Fraktionsrolle parlamentarischer_berater über die explizite Aktion fraktion.law-note.write. Es gibt genau einen offiziellen Vermerk je Fraktion und Norm; direkte Tabellenzugriffe sind gesperrt. Der Vermerk ist kein Wissensbestand und erscheint nicht in der Wissenssuche. Der Reader löst die Sichtbarkeit einmal je Mandant über einen leichten Kontext auf und lädt die Note nur bei sichtbarer Fraktion; im Fraktionsmandanten entfällt der Kontextaufruf. Ohne sichtbare Fraktion entsteht kein Note-Aufruf. Statt eines 15-Sekunden-Pollings wird nur ein veralteter Stand beim Tab-Wechsel neu geprüft; eigene Änderungen invalidieren gezielt genau diesen Vermerk.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`, `parlamentarischer_berater`
- **Routen:** `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawFactionNote.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `law_fraktion_note_context`, `law_fraktion_note_get`, `law_fraktion_note_save`, `law_fraktion_note_delete`
- **Tabellen:** `law_fraktion_notes`, `legal_acts`, `legal_provisions`, `tenants`
- **Abhängigkeiten:** —
- **Selbsttests:** `laws-catalog`
- **Unit-Tests:** `src/features/knowledge/laws/components/LawFactionNote.test.tsx`, `src/features/knowledge/laws/hooks.test.tsx`
- **Integrationstests:** `scripts/test-fraktion-roles.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/fraktion-permissions.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204000600_law_fraktion_notes.sql
- supabase/migrations/20261204001400_scope_law_fraktion_notes.sql
- supabase/migrations/20261204010200_law_fraktion_note_polling.sql
- src/features/knowledge/laws/components/LawFactionNote.tsx
- src/features/knowledge/laws/components/LawTextReader.tsx
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/types.ts
- scripts/test-fraktion-roles.mjs
- src/features/selftest/scenarios/laws-catalog.ts

**Bekannte Einschränkungen**

- Der PGlite-Test prüft Rollen, Büro-Verknüpfung, Revisionsschutz, den leichten Sichtbarkeitskontext und direkte Tabellensperren; der Vitest-Lauf prüft, dass ohne Fraktion keine Note geladen und im Fraktionsmandanten kein zusätzlicher Kontext-RPC ausgelöst wird. Ein angemeldeter Browser-Klicktest der Reader-Karte und ein echter Zwei-Tab-Aktualisierungstest wurden nicht ausgeführt.
- Der Vermerk wird bewusst nicht in die Wissenssuche aufgenommen und nicht als Wissensbeitrag gezählt.
- Es gibt genau einen offiziellen Vermerk je Fraktion und dauerhafter Norm; mehrere parallele Fraktionsvermerke sind nicht vorgesehen.
- Beim endgültigen Purge einer Akte werden die Fraktionsvermerke über den Fremdschlüssel kaskadierend gelöscht; der Purge-Hinweis zählt sie und verlangt eine ausdrückliche Bestätigung. Geprüft in scripts/test-legal-security-hardening.mjs (Tabelle im Harness simuliert, echte RPCs in scripts/test-fraktion-roles.mjs).

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-provision-notes` — Mandantenprivate Norm-Notizen
Interne Notizen zu einer Norm und optional zu einer konkreten Normfassung, getrennt vom Wissensbestand. Jede Notiz trägt Autor, Zeitpunkt und Revision; ein Fragenbezug ist optional und muss zum selben Büro gehören. Sichtbar sind die Notizen für aktive Mitglieder des eigenen Büros, änderbar und löschbar nur für die verfassende Person. Direkte Tabellenschreibzugriffe sind gesperrt; Anlegen, Ändern und Löschen laufen ausschließlich über SECURITY-DEFINER-RPCs mit Norm-, Fassungs- und Fragenprüfung. Notizen erscheinen nicht in der Wissenssuche und werden nicht als Frage oder Antwort gezählt.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawProvisionKnowledge.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `law_provision_notes_list`, `law_provision_note_save`, `law_provision_note_delete`
- **Tabellen:** `law_provision_notes`, `legal_acts`, `legal_provisions`, `legal_act_versions`, `knowledge_questions`
- **Abhängigkeiten:** —
- **Selbsttests:** `laws-catalog`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/legislative-memory.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204000400_law_provision_notes.sql
- src/features/knowledge/laws/components/LawProvisionKnowledge.tsx
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/types.ts
- scripts/test-law-provision-notes.mjs
- src/features/selftest/scenarios/laws-catalog.ts

**Bekannte Einschränkungen**

- RLS und RPCs werden im PGlite-Datenbanktest mit zwei Büros geprüft; ein Browser-Klicktest der Notizoberfläche wurde nicht ausgeführt.
- Notizen werden bewusst nicht in die Wissenssuche aufgenommen und nicht als Wissensbeitrag gezählt.
- Beim endgültigen Purge einer Akte werden die Notizen über den Fremdschlüssel kaskadierend gelöscht; der Purge-Hinweis zählt sie und verlangt eine ausdrückliche Bestätigung. Geprüft in scripts/test-legal-security-hardening.mjs.

**Offene Prüfpunkte**

- Keine.

### `knowledge.legal-usage` — Aggregierte Nutzung des Rechtsbestands inklusive Suche und Normaufrufen
Superadmin-Auswertung der tatsächlichen Verwendung des zentralen Rechtsbestands über einen wählbaren Zeitraum. Ausgegeben werden nur Gesamtzahlen und je Akte die Zahl der Fragen, offenen und beantworteten Fragen, beteiligten Büros und der letzten Nutzung; ergänzend zählt die Auswertung Suchanfragen und erfolglose Suchen tagesgenau im gewählten Zeitraum sowie anonyme Normaufrufe. Häufige Suchbegriffe und erfolglose Suchen erscheinen nur, wenn sie in mindestens zwei Büros vorkamen; Normaufrufe erst ab drei Aufrufen im Zeitraum. Ein einzelner Normaufruf zählt höchstens einmal je 30-Sekunden-Fenster und höchstens 500-mal pro Norm und Tag; eine abgelehnte Zählung lässt das Lesen unverändert. Fragetexte, Notizinhalte, Konten, Autoren und einzelne Bürozuordnungen werden nicht ausgeliefert.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/legal-admin/components/UsageTab.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/legal-admin/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `legal_corpus_admin_usage`, `legal_corpus_norm_view_selftest`, `legal_norm_view_record`
- **Tabellen:** `knowledge_law_links`, `knowledge_questions`, `law_provision_notes`, `legal_acts`, `legal_norm_daily_views`, `legal_search_daily_stats`, `legal_search_history`
- **Abhängigkeiten:** `knowledge.legal-admin`
- **Selbsttests:** `laws-catalog`, `legal-corpus`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- scripts/test-law-provision-notes.mjs
- scripts/test-legal-quality.mjs
- src/features/selftest/scenarios/legal-corpus.ts
- src/features/knowledge/laws/components/LawTextReader.tsx
- src/features/knowledge/legal-admin/api.ts
- src/features/knowledge/legal-admin/components/UsageTab.tsx
- src/features/knowledge/legal-admin/hooks.ts
- src/features/knowledge/legal-admin/types.ts
- src/features/selftest/scenarios/laws-catalog.ts
- supabase/migrations/20261204000400_law_provision_notes.sql
- supabase/migrations/20261204002700_legal_quality_workflow.sql
- supabase/migrations/20261204002800_legal_search_window_stats.sql
- supabase/migrations/20261204010400_law_norm_view_rate_limit.sql

**Bekannte Einschränkungen**

- Die Auswertung zählt Wissensverknüpfungen, Notizen, Suchanfragen und gezielt geöffnete Normen; Scroll-Lesen ohne Normbezug und Verweildauer werden nicht gemessen.
- Suchbegriffe und erfolglose Suchen erscheinen erst ab zwei beteiligten Büros, Normaufrufe ab drei Aufrufen; kleinere Gruppen bleiben bewusst unsichtbar.
- Normaufrufe werden je 30-Sekunden-Fenster dedupliziert und bei 500 Aufrufen pro Norm und Tag begrenzt; es werden keine Konten-, Büro-, Sitzungs- oder IP-Kennungen für die Deduplizierung gespeichert.
- Suchzahlen vor dem Ausrollen stammen aus der einmaligen Altbestandsübernahme und sind auf den letzten Nutzungstag datiert; neue Aufrufe zählen tagesgenau.
- Ein Browser-Klicktest der Registerkarte wurde nicht ausgeführt; RPC-Vertrag, Aggregation und Mindestgruppengrößen sind im PGlite-Test geprüft.

**Offene Prüfpunkte**

- Keine.

### `knowledge.legal-quality` — Importprüfung, Konfliktworkflow und Qualitätsdashboard
Vor der Übernahme zeigt der Import-Assistent einen Prüfbericht aus dem Entwurf: erkannte Normen, Paragraphen, Artikel und Gliederungsebenen, ausgeschlossene Begleittexte, Fassungsdaten (Rechtsstand, Gültigkeitszeitraum, Verkündung, Vollständigkeit) sowie Abweichungen zum vorhandenen Bestand. Fehlende Normen oder ungültige Intervalle blockieren die Übernahme; Nummernlücken, doppelte Bezeichnungen, fehlende Quellen und Dubletten werden ausgewiesen. Ein serverseitiger Prüflauf leitet doppelte, widersprüchliche und unvollständige Fassungen aus dem Bestand ab. Jeder Prüffall hat einen Status (offen, in Prüfung, geklärt, verworfen), eine zuständige Person, eine verpflichtende Begründung bei Klärung oder Verwerfung, Revisionsschutz und einen append-only Verlauf; ein erneuter Scan öffnet bereits entschiedene Fälle nicht wieder. Das Qualitätsdashboard bündelt fehlende Quellen, unvollständige Fassungen, ungeprüfte Importe, Aktualisierungsbedarf, offene Prüffälle und fehlgeschlagene Importe serverseitig. Alle Kennzahlen und Prüffälle sind nur für Plattform-Superadmins lesbar.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/legal-admin/components/QualityTab.tsx`, `src/features/knowledge/legal-admin/components/ConflictsTab.tsx`, `src/features/knowledge/legal-admin/components/ImportWizard.tsx`
- **Services:** `src/features/knowledge/legal-import/preview.ts`
- **Hooks:** `src/features/knowledge/legal-admin/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `legal_corpus_quality_dashboard`, `legal_import_conflicts_scan`, `legal_import_conflicts_list`, `legal_import_conflict_update`, `private.legal_import_conflict_track`
- **Tabellen:** `legal_import_conflicts`, `legal_import_conflict_events`, `legal_import_runs`, `legal_act_versions`, `legal_provisions`, `legal_provision_versions`
- **Abhängigkeiten:** `knowledge.legal-import`, `knowledge.legal-admin`
- **Selbsttests:** `legal-corpus`
- **Unit-Tests:** `src/features/knowledge/legal-import/preview.test.ts`, `src/features/knowledge/legal-import/adapters/__tests__/structure.test.ts`
- **Integrationstests:** `scripts/test-legal-quality.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/legal-import-quality.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204002700_legal_quality_workflow.sql
- src/features/knowledge/legal-import/preview.ts
- src/features/knowledge/legal-import/preview.test.ts
- src/features/knowledge/legal-admin/components/QualityTab.tsx
- src/features/knowledge/legal-admin/components/ConflictsTab.tsx
- src/features/knowledge/legal-admin/components/ImportWizard.tsx
- scripts/test-legal-quality.mjs
- src/features/selftest/scenarios/legal-corpus.ts
- docs/legal-import-quality.md

**Bekannte Einschränkungen**

- Der Prüflauf leitet Fälle nur aus dem gespeicherten Bestand ab; ein fachliches Urteil über die Richtigkeit einer Fassung ersetzt er nicht.
- Doppelte Fassungen werden über Fassungsart und Gültigkeitsbeginn erkannt, Widersprüche über überlappende veröffentlichte Gültigkeit; rein inhaltliche Abweichungen ohne Datumsbezug bleiben der fachlichen Prüfung vorbehalten.
- Der Browser-Klicktest von Qualitäts- und Konflikteseite wurde nicht ausgeführt; RPC-Vertrag, Statuswechsel, Revisionsschutz und Verlauf sind im PGlite-Test geprüft.
- Die farbige Darstellung wurde nicht in einem echten Browser visuell geprüft; Offsets, Kontext, Fassungs- und Absatzgrenzen sind über Unit-, Komponenten- und Reader-Tests abgedeckt.
- Alte Markierungen ohne Offsets und ohne eindeutigen Kontext bleiben ungefärbt, statt eine falsche Textstelle zu markieren; sie bleiben in der persönlichen Liste sichtbar und löschbar.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-annotations` — Textmarker, private Notizen, Erwähnungen und Aufgabenbezüge am Gesetzestext
Das Auswahlmenü im Gesetzesreader bietet neben Frage und Aufgabe jetzt Zitat kopieren (mit Gesetz, Norm, Fassung und Link), Markierung speichern, Notiz erstellen und Fundstelle teilen (mit Absatz-Anker). Persönliche Textmarker und private Norm-Notizen werden je Konto und Büro gespeichert und sind ausschließlich für die verfassende Person sichtbar; beide tragen die Fassung, in der sie entstanden sind, und optional einen Absatzbezug aus den strukturierten Absätzen. Persönliche Markierungen sind je Büro, Person, Fassung, Norm, Wortlaut und Absatz eindeutig: Dieselbe Person darf identische Markierungen in mehreren Büros halten; Speichern und Übernehmen bleiben im angegebenen Büro, und Löschen im einen Büro lässt das andere unberührt. Zitat, Kontext und Absatzlabel prüfen Client und Datenbank mit denselben Grenzen: 1 bis 1000 Zeichen im Zitat, je höchstens 400 Zeichen Kontext vor und nach der Markierung und höchstens 40 Zeichen im Absatzlabel; Tab, Zeilenumbruch und Wagenrücklauf sind erlaubt, alle übrigen C0-, DEL- und C1-Kontrollzeichen werden abgelehnt, und Überlängen werden nie still gekürzt. Anmerkungen aus früheren Fassungen werden ausdrücklich gekennzeichnet; eine Übernahme auf die geöffnete Fassung geschieht nur auf ausdrücklichen Klick und nur, wenn der markierte Wortlaut dort noch vorkommt (gefilterte Wortlautprüfung). Die gemeinsamen Büronotizen erhalten einen exakten Absatz-Anker, damit ihre Links bei wiederholten Labels denselben Absatz öffnen; @Erwähnungen im Format @[Name](Konto-ID) und eine append-only Änderungshistorie mit Wortlaut, Person und Zeitpunkt. Erwähnungen werden serverseitig aus dem Notiztext abgeleitet, auf aktive Büromitglieder beschränkt und lösen über create_notification eine Benachrichtigung aus, die den Gesetzestext in der betroffenen Fassung öffnet. Aufgaben aus einer Textmarkierung werden mit Gesetz, Norm, Fassung und Absatz strukturiert verknüpft; bestehende normbezogene Aufgaben erscheinen direkt unter dem Normtext und bleiben allein im Aufgabenbereich pflegbar. Aufgabenerstellung, Normverknüpfung und Benachrichtigung gelten dabei als getrennte Erfolgspfade: Nur ein gescheiterter Insert ist ein Fehler der Aufgabenerstellung, ein fehlender Normbezug wird ausdrücklich benannt und der Dialog bleibt offen, sodass ein erneuter Versuch ausschließlich die vorhandene Aufgabe verknüpft und keine zweite anlegt; eine fehlgeschlagene Benachrichtigung wird nach gespeicherter Aufgabe und gespeichertem Bezug als eigener Hinweis gemeldet. Gespeicherte persönliche Markierungen erscheinen direkt farbig im Normtext der geöffneten Fassung. Jede Markierung trägt Zeichenoffsets im gerenderten Abschnitt, sodass wiederholte identische Textstellen im selben Absatz genau getroffen werden; der Unique-Index unterscheidet sie, und überlappende Markierungen werden zu einem farbigen Bereich zusammengefasst. Markierungen anderer Fassungen oder Absätze werden weder eingefärbt noch eingemischt. Ältere Markierungen ohne Offsets werden nur bei eindeutigem Kontext farbig eingeordnet; bei mehreren gleichwertigen Fundstellen wird nichts geraten und die Markierung bleibt in der persönlichen Liste sichtbar.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawTextReader.tsx`, `src/features/knowledge/laws/components/LawPersonalAnnotations.tsx`, `src/features/knowledge/laws/components/LawSelectionNoteDialog.tsx`, `src/features/knowledge/laws/components/LawSelectionTaskDialog.tsx`, `src/features/knowledge/laws/components/LawProvisionKnowledge.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `law_text_highlight_save`, `law_text_highlights_list`, `law_text_highlight_delete`, `law_text_highlight_carry`, `law_private_note_save`, `law_private_notes_list`, `law_private_note_delete`, `law_private_note_carry`, `law_provision_note_save`, `law_provision_notes_list`, `law_provision_note_history_list`, `law_task_link_create`, `law_provision_tasks_list`, `law_provision_text_present`, `private.law_provision_note_track`, `private.law_annotation_has_forbidden_control`, `private.law_annotation_validate_text`, `private.law_annotation_guard`, `private.law_provision_note_save_internal`
- **Tabellen:** `law_text_highlights`, `law_private_notes`, `law_provision_notes`, `law_provision_note_events`, `law_provision_note_mentions`, `law_task_links`, `legal_provisions`, `legal_provision_versions`, `tasks`, `notifications`
- **Abhängigkeiten:** `knowledge.law-text-reader`, `knowledge.law-provision-notes`, `tasks.create`
- **Selbsttests:** `law-text-reader`
- **Unit-Tests:** `src/features/knowledge/laws/annotations.test.ts`, `src/features/knowledge/laws/components/LawPersonalAnnotations.test.tsx`, `src/features/knowledge/laws/lawTextHighlights.test.ts`, `src/features/knowledge/laws/components/LawTextHighlightMarks.test.tsx`, `src/features/knowledge/laws/taskOutcome.test.ts`, `src/features/knowledge/laws/components/LawTextReader.test.tsx`, `src/features/knowledge/laws/components/LawProvisionKnowledge.test.tsx`, `src/features/knowledge/laws/components/LawSelectionTaskDialog.test.tsx`, `src/utils/shareNotifications.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/law-notes.md`, `docs/law-search.md`, `docs/law-inline-highlights.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204002600_law_notes_highlights.sql
- supabase/migrations/20261204010001_law_text_highlights_tenant_unique.sql
- supabase/migrations/20261204010300_law_annotation_text_contract.sql
- supabase/migrations/20261205000400_law_text_highlight_inline_offsets.sql
- supabase/migrations/20261205190000_law_annotation_paragraph_anchor.sql
- supabase/migrations/20261205210000_law_provision_note_paragraph_anchor.sql
- scripts/test-law-annotations.mjs
- scripts/test-law-provision-notes.mjs
- scripts/legal-base-db-harness.mjs
- src/features/knowledge/laws/annotations.ts
- src/features/knowledge/laws/annotations.test.ts
- src/features/knowledge/laws/components/LawPersonalAnnotations.test.tsx
- src/features/knowledge/laws/components/LawSelectionNoteDialog.test.tsx
- src/features/knowledge/laws/components/LawProvisionKnowledge.test.tsx
- src/features/knowledge/laws/lawTextHighlights.ts
- src/features/knowledge/laws/lawTextHighlights.test.ts
- src/features/knowledge/laws/components/LawTextHighlightMarks.tsx
- src/features/knowledge/laws/components/LawTextHighlightMarks.test.tsx
- src/features/knowledge/laws/selection.ts
- src/features/knowledge/laws/taskOutcome.ts
- src/features/knowledge/laws/taskOutcome.test.ts
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/components/LawTextReader.tsx
- src/features/knowledge/laws/components/LawPersonalAnnotations.tsx
- src/features/knowledge/laws/components/LawPersonalAnnotations.module.css
- src/features/knowledge/laws/components/LawTextHighlightMarks.tsx
- src/features/knowledge/laws/components/LawSelectionNoteDialog.tsx
- src/features/knowledge/laws/components/LawSelectionTaskDialog.tsx
- src/features/knowledge/laws/components/LawProvisionKnowledge.tsx
- src/utils/notificationDeepLinks.ts
- src/features/selftest/scenarios/law-text-reader.ts
- src/integrations/supabase/types.ts
- docs/law-notes.md
- docs/law-inline-highlights.md
- src/utils/shareNotifications.ts

**Bekannte Einschränkungen**

- Zitat-, Kontext- und Absatzgrenzen werden auch bei direkt aufgerufenen RPCs geprüft; ein bestehender Grenzverstoß lässt die Constraint-Validierung sichtbar fehlschlagen, statt Daten zu bereinigen.
- Markierungen werden als eigenständige Liste unter dem Normtext geführt und nicht als farbige Inline-Hervorhebung in den Fließtext gerendert.
- Die Übernahme auf eine andere Fassung prüft nur, ob der markierte Wortlaut dort noch vorkommt; eine inhaltliche Bewertung der Änderung findet nicht statt.
- Erwähnungen werden als @[Name](Konto-ID) eingefügt und serverseitig ausgewertet; eine Vorschlagsliste beim Tippen von @ gibt es nicht.
- Die Benachrichtigung wird nur an aktive Büromitglieder zugestellt; Push- und E-Mail-Zustellung folgen den bestehenden Benachrichtigungseinstellungen.
- Aufgabenbezüge listen nur Aufgaben, die die normalen Aufgabenrichtlinien sichtbar machen; der Reader ist keine zweite Aufgabenpflege.
- Ein Browser-Klicktest von Clipboard, Auswahlmenü und Verlaufsdarstellung wurde nicht ausgeführt; geprüft sind Regeln, Komponenten- und Datenbankpfade.
- Identische Markierungen derselben Person in zwei Büros werden im PGlite-Test geprüft; der Selbsttest legt nur das aktive Büro an, und ein Browserpfad für den Bürowechsel wird nicht ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `knowledge.legal-watchlist` — Beobachtungsliste für Gesetzesakten und kuratierte Themen
Persönliche Beobachtungsliste für den zentralen Rechtsbestand. Beobachtet werden ausschließlich einzelne veröffentlichte, nicht archivierte Akten und aktive Themen des eigenen Büros – keine Suchbegriffe, keine Schlagwortabos und keine Normen als eigenes Ziel. Bei Veröffentlichung einer neuen Fassung meldet der Datenbank-Trigger alle beobachtenden Personen der Akte und der Themen, denen die Akte bereits zugeordnet ist; wer Akte und Thema gleichzeitig beobachtet, erhält genau eine Meldung. Die Meldung nennt die betroffenen Normen (neu, entfernt, Status oder inhaltlich geändert) und führt bei einer Veröffentlichung auf den direkten Fassungsvergleich mit der vorherigen Fassung und optional auf die erste betroffene Norm, bei einem Rückzug auf die Akte. Eine eindeutige Zustellmarke je Empfänger, Fassung und Ereignis verhindert doppelte Benachrichtigungen auch bei wiederholten Trigger-Aufrufen. Die Meldung nutzt den bestehenden Typen-, Einstellungs- und Deep-Link-Mechanismus (Typ legal_watch_update). Lesen darf jede Person nur ihre eigenen Zeilen; es gibt keine Follower-Zahlen, Empfängerlisten oder Verwaltungsauswertung, und die Oberfläche verwirft Personen-, Such- und Follower-Felder. Beim Zusammenführen von Themen werden Beobachtungen auf das Zielthema umgehängt. Beobachtete Akten sind zusätzlich im Gesetzeskatalog markiert und dort über den Filter „Beobachtet“ neben „Angepinnt“ erreichbar; die Markierung ist ebenfalls persönlich und mandantenbezogen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen/beobachtungen`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LegalWatchButton.tsx`, `src/features/knowledge/laws/components/LegalWatchlistPage.tsx`, `src/features/knowledge/laws/components/LawCatalog.tsx`, `src/features/knowledge/laws/components/CentralLawDetail.tsx`
- **Services:** `src/features/knowledge/laws/watch.ts`
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `legal_watch_set`, `legal_watchlist_list`, `law_catalog_list`, `legal_watch_notify_version`, `private.law_watch_affected_provisions`, `move_legal_watchlist_after_topic_merge`
- **Tabellen:** `legal_watchlist`, `legal_act_topics`, `legal_act_versions`, `legal_acts`, `topics`, `notifications`, `notification_types`
- **Abhängigkeiten:** `knowledge.law-text-reader`
- **Selbsttests:** `laws-catalog`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-legal-watchlist.mjs`, `scripts/test-laws-catalog.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/legal-watchlist.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204003000_legal_watchlist.sql
- supabase/migrations/20261205001000_law_watch_notification_comparison.sql
- scripts/test-legal-watchlist.mjs
- src/utils/notificationDeepLinks.ts
- src/utils/__tests__/notificationDeepLinks.test.ts
- docs/legal-watchlist.md
- supabase/migrations/20261204006000_law_catalog_watched.sql
- supabase/functions/_shared/tenant-seed.ts
- src/features/knowledge/laws/watch.ts
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/components/LegalWatchButton.tsx
- src/features/knowledge/laws/components/LegalWatchlistPage.tsx
- src/features/knowledge/laws/components/LawCatalog.tsx
- src/features/knowledge/laws/components/CentralLawDetail.tsx
- src/utils/notificationDeepLinks.ts
- src/features/selftest/scenarios/laws-catalog.ts
- src/integrations/supabase/tenantScopedTables.ts
- src/integrations/supabase/types.ts
- docs/legal-watchlist.md

**Bekannte Einschränkungen**

- Beobachtet werden nur Akten und Themen; Suchbegriffe, Normen und einzelne Fassungen sind bewusst kein Ziel, um keine Personendaten oder Interessenprofile abzuleiten.
- Themen melden nur neue Fassungen bereits zugeordneter Akten; eine spätere Themenzuordnung löst keine Meldung aus.
- Ein Rückzug nennt keinen Fassungslink, weil die zurückgezogene Fassung nicht mehr öffentlich lesbar ist.
- Die Meldungen verwenden die bestehenden Benachrichtigungseinstellungen; ein eigener Zustellweg oder Push-Kanal wurde nicht ergänzt.
- Ein Browser-Klicktest von Schalter und Beobachtungsseite wurde nicht ausgeführt; RPC-Vertrag, RLS, Meldungsinhalte, Deduplizierung und Themen-Merge sind im PGlite-Test geprüft.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-change-impacts` — Auswirkungen von Normänderungen auf Wissen und Fraktionsvermerke
Prüfhinweis im Reiter „Fachwissen“ einer zentralen Akte: Die RPC law_change_impact_list vergleicht die ausgewählte – sonst die jüngste veröffentlichte – Fassung mit der vorherigen veröffentlichten Fassung und liefert die betroffenen Normen sowie die daran hängenden sichtbaren Wissenseinträge und Fraktions-Fachvermerke. Die Zuordnung erfolgt ausschließlich über bestätigte Norm- und Fassungs-IDs (knowledge_law_links.legal_provision_id, knowledge_law_links.legal_provision_version_id, law_fraktion_notes.provision_id). Der Textvergleich nutzt dieselbe Normalisierung wie compare.ts (Unicode-NFC, Zeilenenden, unsichtbare Zeichen und Leerraum), sodass reine Formatänderungen nicht als betroffene Norm gelten. Ein Bezug auf die ausgewählte Fassung gilt als bereits aktuell und wird nicht als offener Prüfhinweis ausgegeben; ein Bezug ohne Fassung oder auf eine frühere Fassung derselben Norm bleibt sichtbar und wird gekennzeichnet. Bezüge auf unveränderte Normen derselben Akte, unveröffentlichte Entwürfe, archivierte oder zusammengeführte Fragen, fremde Mandanten und nicht sichtbare Fraktionen werden serverseitig ausgeschlossen. Der Hinweis ändert weder Wissenseinträge noch Fachvermerke automatisch und trifft keine juristische Bewertung. Die Oberfläche zeigt betroffene Normen mit Link in den Reader, Wissenseinträge mit Link zur Frage und Fraktions-Fachvermerke mit Wortlautauszug; ohne vorherige Fassung erscheint der ausdrückliche Hinweis, dass kein Fassungsvergleich möglich ist. Nach jeder Schreibaktion an Gesetzesbezügen, Markierungen oder Notizen invalidieren Wissens- und Gesetzeswurzel gemeinsam das Normwissen und die Wissenszähler; die Auswertung selbst ist rein lesend und schreibt keine Zeilen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawChangeImpacts.tsx`, `src/features/knowledge/laws/components/LawKnowledgeOverview.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `law_change_impact_list`
- **Tabellen:** `knowledge_law_links`, `law_fraktion_notes`, `legal_acts`, `legal_act_versions`, `legal_provisions`, `legal_provision_versions`, `knowledge_questions`
- **Abhängigkeiten:** `knowledge.law-text-reader`, `knowledge.laws-catalog`
- **Selbsttests:** `laws-links`
- **Unit-Tests:** `src/features/knowledge/laws/changeImpacts.test.ts`, `src/features/knowledge/laws/hooks.test.tsx`, `src/features/knowledge/laws/components/LawChangeImpacts.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/law-change-impacts.md`

**Nachweise im Quellcode**

- supabase/migrations/20261205002000_law_change_impacts.sql
- supabase/migrations/20261205001000_law_watch_notification_comparison.sql
- supabase/migrations/20261205220000_law_watch_format_only.sql
- scripts/test-law-change-impacts.mjs
- src/features/knowledge/laws/changeImpacts.ts
- src/features/knowledge/laws/changeImpacts.test.ts
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/hooks.test.tsx
- src/features/knowledge/laws/components/LawChangeImpacts.tsx
- src/features/knowledge/laws/components/LawKnowledgeOverview.tsx
- src/features/knowledge/laws/types.ts
- docs/law-change-impacts.md

**Bekannte Einschränkungen**

- Die Auswertung ist rein lesend: Sie verändert weder Wissenseinträge noch Fraktions-Fachvermerke und legt keine Zeilen an. Wiederholte Aufrufe liefern dasselbe Ergebnis; der PGlite-Test prüft das.
- Ohne ausdrückliche Fassung wird die jüngste veröffentlichte Fassung verglichen. Ein historischer Stand wird nur ausgewertet, wenn er veröffentlicht ist; der Vergleich bleibt auf Fassungen beschränkt, die nicht jünger als die gewählte Fassung sind.
- Ohne vorherige veröffentlichte Fassung gibt es keinen Vergleich; die erste Veröffentlichung ist keine Normänderung und liefert keine betroffenen Einträge.
- Fraktions-Fachvermerke haben keinen eigenen Fassungsbezug und hängen an der dauerhaften Norm; sie erscheinen auch dann als Prüfhinweis, wenn nur der Wortlaut einer Fassung geändert wurde.
- Der Hinweis ersetzt keine juristische Prüfung und bestätigt nicht, dass der Gesetzestext heute unverändert gilt.
- Ein echter Browser-Klicktest der Oberfläche und ein Lasttest gegen einen großen Bestand wurden nicht ausgeführt; abgedeckt sind PGlite-, Regel-, Hook- und Selbsttest-Schritt-Prüfungen.

**Offene Prüfpunkte**

- Keine.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
