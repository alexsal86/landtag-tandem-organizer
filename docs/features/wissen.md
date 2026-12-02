# Wissensbereich

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/wissen.json`). Nicht von Hand bearbeiten._

**Zweck:** Fragen im Büro stellen und beantworten, Antworten prüfen, mit Quellen, Tags und Anhängen versehen und die Gültigkeit überwachen.

## Kennzahlen

- Funktionen: **18** in **9** Unterbereichen
- implementiert: **18**, teilweise: **0**, deaktiviert: **0**, potenziell verwaist: **0**
- ohne zugeordneten Test: **5**
- ohne Dokumentationsverweis: **11**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `knowledge.management` Wissensverwaltung | Administration | administrativ | implementiert | rollenabhängig | kein Test |
| `knowledge.answer` Frage beantworten | Antworten | fachlich | implementiert | UI | Selbsttest |
| `knowledge.short-answer` Kurzantwort neben der Langantwort | Antworten | fachlich | implementiert | UI | Selbsttest |
| `knowledge.global-question` Globale Wissensfrage aus jedem Bereich | Fragen | fachlich | implementiert | UI | teilweise |
| `knowledge.ask` Wissensfrage stellen | Fragen | fachlich | implementiert | UI | Selbsttest |
| `knowledge.laws-catalog` Gesetzeskatalog und Rechtsgrundlagen | Gesetzeskatalog | fachlich | implementiert | UI | Selbsttest |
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

`abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`, `admin`, `system`

## Datenbanktabellen

`knowledge_document_collaborators`, `knowledge_document_permissions`, `knowledge_document_snapshots`, `knowledge_document_topics`, `knowledge_document_versions`, `knowledge_documents`, `knowledge_law_links`, `knowledge_qa_notification_deliveries`, `knowledge_question_attachments`, `knowledge_question_comments`, `knowledge_question_events`, `knowledge_question_followers`, `knowledge_question_outdated_reports`, `knowledge_question_sources`, `knowledge_question_summaries`, `knowledge_question_tags`, `knowledge_question_topics`, `knowledge_questions`, `knowledge_tags`, `laws`, `notifications`, `profiles`, `tasks`, `topic_module_settings`, `topics`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `access-boundaries` | Zugriffsschutz (Bürogrenzen und Entscheiderrolle) | 1 | 11 | — |
| `knowledge-lifecycle` | Wissen: Fragen, Antworten und manuelle Prüfung | 3 | 7 | — |
| `laws-catalog` | Gesetzeskatalog | 1 | 9 | — |
| `laws-links` | Gesetzeszuordnungen | 4 | 13 | — |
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
| `laws-catalog` | `editor-rules` | Gesetzesdialog: Geltungsbereiche und Eingabeprüfung | logic | — |
| `laws-catalog` | `catalog-lifecycle` | Katalog anlegen, ändern, archivieren und wiederherstellen | db | — |
| `laws-catalog` | `tenant-read-scope` | Lesen bleibt auf das eigene Büro begrenzt | db | — |
| `laws-catalog` | `bounded-list-read` | Begrenzte Katalogliste und Suche prüfen | db | — |
| `laws-links` | `editor-rules` | Gesetzesbezug-Dialog: Gesetz, Norm und bewusster Rechtsstand | logic | — |
| `laws-links` | `law-detail-rules` | Gesetzesdetail: URL, Normfilter und Statusfilter | logic | — |
| `laws-links` | `law-detail-actions` | Gesetzesdetail: Frage atomar anlegen und bestehendes Wissen sammeln | logic | — |
| `laws-links` | `law-detail-action-lifecycle` | Atomare Frage mit Gesetz und Sammelzuordnung prüfen | db | — |
| `laws-links` | `link-lifecycle` | Zuordnungen anlegen, ändern, entfernen und Verlauf prüfen | db | — |
| `laws-links` | `law-knowledge-read` | Begrenzte Wissensliste und Aggregatzahlen je Gesetz prüfen | db | — |
| `laws-links` | `tenant-read-scope` | Lesen bleibt auf das eigene Büro begrenzt; direkte Schreibpfade sind gesperrt | db | — |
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

### `laws-catalog`

1. laws_create übernimmt Titel, Kurzbezeichnung, Zuständigkeit, URL und Beschreibung bereinigt und setzt created_by/updated_by aus der Sitzung
2. Eine aktive Kurzbezeichnung ist je Mandant eindeutig; Groß-/Kleinschreibung und Leerzeichen werden normalisiert (23505)
3. Unsichere oder zu lange URLs, leere Titel und ungültige Zuständigkeiten werden abgewiesen (22023)
4. laws_update, laws_archive und laws_restore prüfen die erwartete Revision und liefern bei Abweichung PT409
5. Archivierte Einträge sind nicht änderbar und geben ihre Kurzbezeichnung für neue aktive Einträge frei
6. Die Wiederherstellung wird bei belegter Kurzbezeichnung abgewiesen (23505); nach Freigabe gelingt sie
7. Direkte INSERT-, UPDATE- und DELETE-Rechte auf laws sind für authenticated entzogen
8. Die begrenzte Katalogliste liefert nur eigene Einträge, respektiert das Limit und weist fremde Mandanten ab
9. Der Gesetzesdialog bietet Baden-Württemberg, Bund, Europäische Union und Sonstige und weist leere Pflichtfelder sowie unsichere URLs vor dem RPC ab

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
13. Bestehendes beantwortetes Wissen wird atomar zugeordnet; identische Norm-/Rechtsstand-Kombinationen und nicht sichtbare Einträge werden übersprungen

### `legislative-memory`

1. Gesetz wird über laws_create angelegt, getrimmt und mit Sitzungsidentität gespeichert
2. laws_list findet das angelegte Gesetz über Kurzbezeichnung und Suche
3. Bestehendes beantwortetes Wissen wird mit Paragraph und Rechtsstand atomar zugeordnet
4. Die Gesetzesakte zeigt den Wissenseintrag samt Normverweis und konsistenten Zählern
5. Eine Wissensfrage wird direkt aus der Gesetzesakte atomar und offen mit Gesetzesbezug angelegt
6. Dasselbe Wissen wird einem zweiten Gesetz zugeordnet und in beiden Akten angezeigt
7. Die Antwort wird im ursprünglichen Wissensmodul bearbeitet; Revision und Verlauf bleiben erhalten
8. Die Gesetzesakte liest die aktualisierte Kurzantwort und Frage-Revision
9. Eine Zuordnung wird entfernt; die andere bleibt erhalten und der frühere Stand bleibt im Verlauf
10. Doppelte Zuordnungen, offene Fragen und archivierte Gesetze werden abgewiesen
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
Durchsucht Fragen, Kurzantworten und Langantworten mit gepflegtem Suchindex und liefert Trefferzahlen.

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
- **Datenbankfunktionen:** `knowledge_qa_update_search`, `search_knowledge_questions`, `knowledge_qa_counts`
- **Tabellen:** `knowledge_questions`, `knowledge_question_summaries`
- **Abhängigkeiten:** `knowledge.ask`
- **Selbsttests:** `knowledge-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** `e2e/knowledge.spec.ts`, `e2e/knowledge-workspace.spec.ts`
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/knowledge/components/KnowledgeQuestionRow.tsx
- src/features/knowledge/hooks/useKnowledgeQuestions.ts

**Bekannte Einschränkungen**

- Keine.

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

### `knowledge.laws-catalog` — Gesetzeskatalog und Rechtsgrundlagen
Mandantenbezogener Katalog von Gesetzen und Rechtsgrundlagen mit serverseitig geprüfter Anlage, Änderung, Archivierung und Wiederherstellung. Im Wissensmodul als Reiter „Gesetze“ mit Suche, Archivfilter, sichtbaren Wissens- und Offen-Zählern sowie Pflegeaktionen sichtbar. Jedes Gesetz hat eine direkt verlinkbare Detailansicht mit Kopfdaten, amtlichem Link, Kennzahlen, Norm- und Statusfiltern sowie den zugeordneten sichtbaren Wissenseinträgen; Fragen und Antworten bleiben ausschließlich in knowledge_questions.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/wissen`, `/wissen/gesetze/:lawId`
- **Frontend-Komponenten:** `src/features/knowledge/laws/components/LawCatalog.tsx`, `src/features/knowledge/laws/components/LawDetail.tsx`, `src/features/knowledge/laws/components/LawEditDialog.tsx`, `src/features/knowledge/laws/components/LawKnowledgeAssignDialog.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `laws_list`, `laws_create`, `laws_update`, `laws_archive`, `laws_restore`, `laws_selftest`, `law_knowledge_list`, `knowledge_qa_create_question_with_law`, `knowledge_law_link_assign_many`, `knowledge_law_detail_actions_selftest`, `legislative_memory_selftest`
- **Tabellen:** `laws`, `knowledge_law_links`, `knowledge_questions`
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
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/logic.ts
- src/features/knowledge/laws/types.ts
- src/features/knowledge/laws/components/LawCatalog.tsx
- src/features/knowledge/laws/components/LawDetail.tsx
- src/features/knowledge/laws/components/LawDetail.module.css
- src/features/knowledge/laws/components/LawEditDialog.tsx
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

**Bekannte Einschränkungen**

- Die Oberfläche bietet keinen Hard-Delete; Archivieren blendet den Eintrag aus und erhält alle bestehenden Wissensverknüpfungen. Zuordnungen zu Wissenseinträgen sind im separaten Eintrag knowledge.law-links erfasst.
- Die Detailansicht erlaubt für aktive Gesetze das atomare Anlegen einer offenen Wissensfrage und die Sammelzuordnung bestehender beantworteter Einträge; Antworten selbst werden nicht in der Gesetzesakte erstellt.
- Die Kennzahl „Aktuell geprüft“ bewertet die fachliche Prüfung der Wissensantwort. Ein hinterlegter Rechtsstand ist keine Bestätigung, dass der Gesetzestext aktuell oder verifiziert ist.
- Es werden keine vollständigen Gesetzestexte, PARLIS-Verknüpfungen oder KI-Auswertungen angezeigt; der amtliche Link verlässt die Anwendung.
- Die Geltungsbereiche im Dialog sind Baden-Württemberg, Bund, Europäische Union und Sonstige; bestehende kommunale Einträge bleiben mit ihrer bisherigen Auswahl bearbeitbar.
- Direkte Tabellenschreibzugriffe sind gesperrt; Pflege ausschließlich über die RPCs.

**Offene Prüfpunkte**

- Keine.

### `knowledge.law-links` — Zuordnung von Wissenseinträgen zu Gesetzen und Normen
Mandantenbezogene Junction zwischen bestehenden Wissensfragen und dem Gesetzeskatalog. Sie speichert nur Verweise, optionale Normangaben und den Rechtsstand; Fragen und Antworten bleiben ausschließlich in knowledge_questions. Die Gesetzesdetailansicht zeigt alle Bezüge und bietet für knowledge.write eine atomare neue Wissensfrage, eine durchsuchbare Sammelzuordnung bestehender beantworteter Einträge sowie Bearbeitung und Entfernung. Identische Norm-/Rechtsstand-Kombinationen werden serverseitig übersprungen; die Frontend-Datenschicht liest begrenzte, RLS-gefilterte Wissenslisten samt Normverweisen und distinct Zählern.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/knowledge/components/KnowledgeLawLinksPanel.tsx`, `src/features/knowledge/components/KnowledgeLawLinkDialog.tsx`, `src/features/knowledge/laws/components/LawDetail.tsx`, `src/features/knowledge/laws/components/LawKnowledgeAssignDialog.tsx`
- **Services:** —
- **Hooks:** `src/features/knowledge/laws/hooks.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `knowledge_law_link_create`, `knowledge_law_link_update`, `knowledge_law_link_remove`, `knowledge_law_link_assign_many`, `knowledge_qa_create_question_with_law`, `knowledge_law_links_selftest`, `knowledge_law_detail_actions_selftest`, `legislative_memory_selftest`, `law_knowledge_list`
- **Tabellen:** `knowledge_law_links`, `knowledge_questions`, `knowledge_question_events`, `laws`
- **Abhängigkeiten:** —
- **Selbsttests:** `laws-links`, `legislative-memory`
- **Unit-Tests:** `src/features/knowledge/laws/logic.test.ts`, `src/features/knowledge/laws/hooks.test.tsx`, `src/features/knowledge/components/KnowledgeLawLinksPanel.test.tsx`, `src/features/knowledge/laws/components/LawDetail.test.tsx`, `src/features/knowledge/laws/components/LawKnowledgeAssignDialog.test.tsx`, `src/features/knowledge/components/AskQuestionDialog.test.tsx`, `src/features/selftest/scenarios/legislative-memory.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/legislative-memory.md`

**Nachweise im Quellcode**

- supabase/migrations/20261202370000_knowledge_law_links.sql
- supabase/migrations/20261202380000_laws_read_api.sql
- supabase/migrations/20261202390000_law_detail.sql
- supabase/migrations/20261202400000_law_detail_actions.sql
- supabase/migrations/20261202410000_legislative_memory_selftest.sql
- src/features/knowledge/laws/hooks.ts
- src/features/knowledge/laws/types.ts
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

**Bekannte Einschränkungen**

- Ein Wissenseintrag kann bis zu 100 Gesetzesbezüge anzeigen; die Liste ist entsprechend begrenzt.
- Die Sammelzuordnung verarbeitet höchstens 50 bestehende, beantwortete Wissenseinträge pro Aufruf; offene Fragen werden dabei übersprungen.
- Die neue Wissensfrage wird als offene Frage mit Gesetzesbezug angelegt; eine Antwort entsteht weiterhin ausschließlich über die bestehende Wissenslogik.
- Das Zusammenführen von Fragen verschiebt bestehende Zuordnungen in diesem Auftrag nicht.
- Archivierte Gesetze bleiben an bestehenden Zuordnungen lesbar, können aber nicht neu zugeordnet werden.

**Offene Prüfpunkte**

- Keine.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
