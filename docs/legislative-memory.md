# Gesetzesgedächtnis – technische Spezifikation

Stand: 2. Dezember 2026

Analysierter Stand: `68a68f000` auf `main`

Status: **Analyse und Spezifikation. Katalog, Zuordnung, Frontend-Datenschicht, Gesetzesreiter, Gesetzesdetail mit Frage-/Zuordnungsaktionen, Gesetzesbezüge im Wissensdetail sowie das vollständige Selftest-Szenario sind umgesetzt; der Listenfilter ist offen.**

> **Umsetzungsstand 2. Dezember 2026:** Die Datenbankgrundlage des Katalogs ist als `public.laws` umgesetzt (Migration `20261202360000_laws_catalog.sql`). Die Zuordnung bestehender Wissenseinträge zu Gesetzen und Normen ist als `public.knowledge_law_links` umgesetzt (Migration `20261202370000_knowledge_law_links.sql`), einschließlich RLS, revisionsgesicherter RPCs, Verlauf und Server-Selbsttest. Die begrenzte Frontend-Datenschicht liegt unter `src/features/knowledge/laws/`; die Read-RPCs `laws_list` und `law_knowledge_list` (Migration `20261202380000_laws_read_api.sql`, erweitert um Detailfilter und Kennzahlen in `20261202390000_law_detail.sql`) liefern RLS-gefilterte Listen und Aggregatzahlen. Der Reiter „Gesetze“ im Wissensbereich (`src/features/knowledge/laws/components/LawCatalog.tsx`) bietet Suche, Archivfilter, sichtbare Wissens- und Offen-Zähler sowie Anlage, Bearbeitung, Archivierung und Wiederherstellung für `knowledge.manage`. Die Wissensdetailansicht zeigt Gesetzesbezüge mit Norm und Rechtsstand und erlaubt deren Anlage, Bearbeitung und Entfernung über revisionsgeprüfte RPCs. Jedes Gesetz hat eine eigene Detailroute `/wissen/gesetze/:lawId` mit Kopfdaten, amtlichem Link, Kennzahlen, Norm- und Statusfiltern sowie den sichtbaren zugeordneten Wissenseinträgen; der Gesetzesfilter der Wissensliste bleibt ein späterer Auftrag. Die Bezeichnungen `legislative_acts` und `knowledge_question_legislative_acts` in dieser Spezifikation sind die ursprünglichen Planungsbezeichnungen; die konkreten Tabellen heißen `laws` und `knowledge_law_links`.

Dieses Dokument ist vor der Umsetzung vollständig zu lesen. Es beschreibt, wie ein mandantenbezogener Gesetzeskatalog an das bestehende Wissensmodul angebunden wird, ohne eine zweite Wissensdatenbank aufzubauen.

## 1. Auftrag und Ergebnis

Ziel ist ein „Gesetzesgedächtnis“: ein Katalog von Gesetzen, Verordnungen und vergleichbaren Rechtsgrundlagen je Büro, dem bestehende Wissenseinträge dauerhaft zugeordnet werden können. Die Wissensantwort bleibt dabei ausschließlich in `knowledge_questions`. Der Katalog speichert nur Metadaten und Verweise; er speichert keine Fragen, Antworten, Kurzantworten, Prüfstände oder Suchtexte.

Die zentrale Entscheidung lautet daher:

- **Eine Wissensdatenbank:** `knowledge_questions` bleibt die einzige Quelle für Fragen und Antworten.
- **Ein neuer Katalog:** `legislative_acts` beschreibt Rechtsgrundlagen mandantenbezogen.
- **Eine neue Verknüpfung:** `knowledge_question_legislative_acts` verbindet bestehende Wissenseinträge mit Katalogeinträgen.
- **Keine Parallelkopie:** Titel, Antworttext, Quellen, Themen, Anhänge, Historie und Prüfstatus werden nicht in den Katalog dupliziert.

Der bestehende Wissensbereich unter `/wissen` wird erweitert. Ein neuer Hauptnavigationspunkt oder eine zweite Wissensoberfläche entsteht nicht.

## 2. Analyse des bestehenden Wissensmoduls

### 2.1 Aufbau von `src/features/knowledge/`

Der Wissensbereich ist als eigenständiges Feature mit klarer Trennung aufgebaut:

| Ebene | Dateien | Aufgabe |
| --- | --- | --- |
| Einstieg | `components/KnowledgeWorkspace.tsx`, `index.ts` | Liste, Suche, Ansichten, Filter, Detail-Sheet |
| Detail | `components/KnowledgeDetailPanel.tsx`, `KnowledgeQuestionCard.tsx` | Antwort, Prüfung, Themen, Quellen, Anhänge, Verlauf |
| Schreiben | `hooks/useKnowledgeQuestions.ts`, `hooks/useKnowledgeExtras.ts` | RPC-Aufrufe, Queries, Cache-Invalidierung |
| Reine Regeln | `logic.ts`, `person.ts`, `globalQuestion.ts` | URL-State, Validierung, Zitat, Personenanzeige, globaler Frageaufruf |
| Typen | `types.ts` | Ableitungen aus den generierten Supabase-Typen |
| Tests | `logic.test.ts`, `person.test.ts`, Hook-Tests | Reine Regeln und Datenzugriff |
| Selbsttest | `src/features/selftest/scenarios/knowledge-lifecycle.ts` | Frage-, Antwort-, Prüf- und Zugriffsablauf |

Die Oberfläche arbeitet mit TanStack Query. Cache-Schlüssel enthalten Benutzer- und Mandanten-ID (`knowledgeKey`). Bei Mandantenwechsel wird der Arbeitsbereich über `key={`${userId}-${tenantId}`}` neu aufgebaut. Schreibvorgänge laufen über Supabase-RPCs, nicht über direkte Tabellenupdates. Die Liste wird über `knowledge_qa_list` geladen, die Detailansicht über `knowledge_question_cards`.

### 2.2 Bestehende Tabellen und Beziehungen

`knowledge_questions` ist die zentrale Tabelle:

- Identität und Mandant: `id`, `tenant_id`
- Inhalt: `title`, `description`, `answer_content` (JSONB), `answer_text`, `answer_short`
- Beteiligte: `created_by`, `updated_by`, `answered_by`, `assigned_to`, `verified_by`
- Zeit und Revision: `created_at`, `updated_at`, `answered_at`, `answer_updated_at`, `revision`, `answer_revision`
- Prüfung: `review_status`, `verified_at`, `verified_answer_revision`, `review_due_at`
- Archiv und Zusammenführung: `archived_at`, `archived_by`, `archive_reason`, `merged_into`
- Suche: `search_vector`, `title_search_vector`, `tag_search_text`

Wichtige Constraints erzwingen bereits:

- Titel 1–300 Zeichen, Beschreibung höchstens 10.000 Zeichen.
- Antwort und `answered_at` gehören zusammen; Antworttext höchstens 50.000 Zeichen.
- Eine Kurzantwort ist bei vorhandener Antwort Pflicht und höchstens 500 Zeichen lang.
- „Geprüft“ verlangt Prüfer, Zeitpunkt und die exakt geprüfte Antwortrevision.
- Eine zusammengeführte Frage muss archiviert sein und darf nicht auf sich selbst zeigen.

`knowledge_question_sources` speichert Quellen mit `kind` (`link`, `document`, `law`, `person`, `case`, `other`), Titel, URL, Dokument-/Fallbezug, `as_of`, `created_by`, `created_at` und `client_revision`. Der Typ `law` ist heute eine **Quellenbeschreibung**, kein Katalog. Er enthält weder eine belastbare amtliche Fundstelle noch Status- oder Gültigkeitsdaten und ist nicht eindeutig je Büro normalisiert.

Weitere bestehende Tabellen:

- `knowledge_question_events`: unveränderlicher Verlauf mit `revision`, `event_type`, `actor_id`, `snapshot`.
- `knowledge_question_topics`: Verknüpfung zu `topics`.
- `knowledge_question_tags` / `knowledge_tags`: freie Tags.
- `knowledge_question_attachments`: private Anhänge.
- `knowledge_question_followers`, `knowledge_question_comments`, `knowledge_question_outdated_reports`.
- `knowledge_question_summaries` und `knowledge_question_cards`: lesende Views mit `security_invoker`.

### 2.3 Rollen, Berechtigungen und RLS

Lesen setzt eine aktive Mitgliedschaft im Mandanten voraus. Die zentrale Funktion ist:

```sql
knowledge_qa_can_access(p_tenant uuid, p_action text DEFAULT NULL)
```

Sie prüft `auth.uid()`, eine aktive Zeile in `user_tenant_memberships` und optional `is_tenant_action_allowed(auth.uid(), p_tenant, p_action)`. Verwendete Aktionen:

- `knowledge.write`: Fragen, Antworten, Quellen, Themen, Anhänge.
- `knowledge.verify`: Prüfansicht und Prüfentscheidungen.
- `knowledge.manage`: Bearbeiten, Archivieren, Zusammenführen, Tag-Verwaltung.

`knowledge.manage` wird beim Anlegen eines Büros durch `knowledge_qa_seed_manage_permission` für `abgeordneter` und `bueroleitung` vorbelegt. Weitere Aktionen folgen der bestehenden `action_permissions`-Matrix. Es gibt keine neue globale Rolle und keinen neuen Rollenpfad.

Die RLS-Policies sind bewusst eng:

- `knowledge_questions_read` und `knowledge_question_topics_read` verlangen `knowledge_qa_can_access(tenant_id)`.
- `knowledge_question_sources` hat eine SELECT-Policy über den Fragebezug und eine INSERT-Policy, die zusätzlich `knowledge.write` und eine aktive, beantwortete Frage verlangt.
- Die meisten Schreibpfade laufen über `SECURITY DEFINER`-RPCs; direkte Tabellenupdates sind keine verlässliche Schnittstelle.
- `knowledge_qa_keep_legacy_identity` verhindert Änderungen an `tenant_id` und `created_by`.
- `knowledge_qa_guard_archived` schützt archivierte Fragen vor nachträglichen Änderungen; nur die Restaurierung und die Tag-Synchronisierung sind eng begrenzte Ausnahmen.

Für das Gesetzesgedächtnis werden **keine neuen Rollen** eingeführt. Der Katalog ist eine Pflegefunktion des Wissensbereichs:

- Katalog lesen: aktive Büromitgliedschaft.
- Katalog anlegen/ändern/archivieren: `knowledge.manage`.
- Katalog einem Wissenseintrag zuordnen: `knowledge.write`.

Damit bleibt die bestehende Rechteverwaltung maßgeblich. Eine spätere Trennung in ein eigenes Recht ist möglich, aber nicht Teil dieses Auftrags.

### 2.4 Bestehende Themenverknüpfung

Themen sind bereits ein erprobtes Muster für eine mandantenbezogene Zuordnung:

- `topics` enthält `tenant_id`, `label`, `is_active`, `merged_into`.
- `knowledge_question_topics` verknüpft Frage und Thema.
- `knowledge_qa_set_topics` prüft aktive Mitgliedschaft, `knowledge.write`, erwartete Revision, aktive beantwortete Frage, Modulregeln, Höchstzahl und Duplikate.
- Das Modul `knowledge_questions` wird über `topic_module_settings` gesteuert (aktiv, Pflicht, Höchstzahl, Sichtbarkeit des Filters).
- `knowledgeUrlState` liest den Filter aus `?thema=<uuid>` und ignoriert ungültige IDs sowie das alte `tag`-Format.
- `knowledge_qa_list` filtert über `p_tag` (historischer Parametername, inhaltlich eine Topic-ID) und liefert `topics` je Eintrag zurück.

Das Gesetzesgedächtnis soll diesem Muster folgen, aber **nicht** `topics` zweckentfremden. Ein Gesetz ist keine freie Themenmarke: Es hat eine amtliche Fundstelle, einen Status, Gültigkeitsdaten und einen eigenen Pflegebedarf. Deshalb erhält es einen eigenen Katalog und eine eigene Verknüpfung. Die vorhandene Topic-Verknüpfung bleibt unverändert und kann parallel bestehen.

### 2.5 Wissenshistorie und Revisionslogik

Die Historie ist serverseitig und unveränderlich:

- Jede Änderung erhöht `knowledge_questions.revision`.
- `knowledge_qa_record_event` schreibt bei Insert und Update einen Datensatz in `knowledge_question_events`.
- Der Snapshot enthält den Stand der Frage sowie Tags und Anhänge.
- `metadata_revision` und `metadata_event` lösen Ereignisse für Themen, Tags, Quellen und Kommentare aus.
- `answer_revision` wird nur bei inhaltlichen Antwortänderungen erhöht.
- Prüfungen referenzieren `verified_answer_revision`; eine inhaltliche Änderung setzt den Prüfstatus zurück.
- `knowledge_qa_manage` prüft `knowledge.manage`, sperrt Frage und Zielzeile, prüft beide Revisionen und führt Archivierung bzw. Zusammenführung in einer Transaktion aus.
- Beim Zusammenführen werden Tags auf die Zielfrage übertragen; die Quellfrage bleibt mit `merged_into` als Verweis erhalten.

Für das Gesetzesgedächtnis gilt:

- Die Zuordnung eines Gesetzes ist eine **Metadatenänderung**, keine Antwortänderung. Sie erhöht `revision`, aber nicht `answer_revision`, und setzt den Prüfstatus nicht zurück.
- Jede Zuordnung und jede Aufhebung erzeugt ein Ereignis `legislation_changed` mit den beteiligten Gesetzes-IDs und einem Snapshot der damaligen Katalogbezeichnung.
- Eine Änderung am Katalog selbst (Titel, Fundstelle, Status) ist keine Änderung der Wissensantwort. Sie löst keine Prüffälligkeit aus.
- Beim Zusammenführen von Fragen werden Gesetzesverknüpfungen auf die Zielfrage umgehängt und Duplikate dedupliziert. Die Quellfrage behält ihren `merged_into`-Verweis; die Historie dokumentiert die Zusammenführung.
- Beim Archivieren einer Frage bleiben ihre Gesetzesverknüpfungen erhalten. Sie sind in der Detailansicht weiter sichtbar, zählen aber nicht als aktive Zuordnung im Katalog.

### 2.6 Navigation und URL-State

Der Wissensbereich ist unter `/wissen` eingebunden (`src/pages/Index.tsx`). `/knowledge` bleibt der Artikelbereich, `/dossiers` der bisherige Wissensbereich, `/wissen/fakten` die Faktenbibliothek. Die Navigation (`navigationConfig.ts`) führt mit „Wissen“ auf `/wissen`.

Der URL-State ist heute bewusst klein und teilbar:

- `?ansicht=answers|open|mine|assigned|review`
- `?status=open|unverified|verified|needs_review`
- `?zustaendig=<uuid>|unassigned`
- `?thema=<uuid>`
- `?schnell=open|assigned|review`
- `?sortierung=updated|oldest`
- `?frage=<uuid>` öffnet das Detail-Sheet.

Ungültige UUIDs, unbekannte Ansichten und alte `tag`-Links werden ignoriert, nicht als Fehler angezeigt. `knowledgeQuestionPath(id)` erzeugt `/wissen?frage=<id>`. Benachrichtigungen und Aufgaben verlinken bereits auf diesen Pfad.

Das Gesetzesgedächtnis erweitert diesen State; der ausgelieferte Stand nutzt für die Gesetzesakte zusätzlich die direkt teilbare Route `/wissen/gesetze/<id>`. Die ursprünglich geplanten Query-Parameter lauten:

- `?gesetz=<uuid>` filtert die Wissensliste auf Einträge mit dieser Rechtsgrundlage.
- `?katalog=gesetze` öffnet das Katalog-Sheet.
- `?eintrag=<uuid>` fokussiert optional einen Katalogeintrag im geöffneten Katalog.

`?frage=` bleibt die Detailansicht. Beim Öffnen einer Frage werden Katalog-Sheet und Katalogfokus geschlossen, damit der Zustand eindeutig bleibt. Filter- und Katalogzustand sind teilbar und werden beim Zurücknavigieren wiederhergestellt.

### 2.7 Selbsttest-Infrastruktur

Der Selbsttest ist zentral und szenariobasiert:

- `src/features/selftest/types.ts` definiert `TestScenario`, `TestStep` und `kind: "logic" | "db" | "workflow"`.
- `src/features/selftest/registry.ts` registriert alle Szenarien.
- `knowledge-lifecycle` prüft reine Regeln (URL, Zitat, Validierung, Prüfstatus) und echte Datenbankabläufe über `knowledge_qa_selftest`, `knowledge_qa_manage_selftest` und `knowledge_qa_notification_selftest`. Die Datenbankfunktionen führen ihre Arbeit in einer Untertransaktion aus und rollen sie zurück.
- `touches` benennt die tatsächlich geschriebenen Tabellen; `checks` und `limitations` trennen Prüfumfang von einem Testergebnis.
- `scripts/check-selftest-coverage.mjs` gleicht die Tabellen aus den generierten Supabase-Typen mit den Szenarien ab. Ausnahmen stehen nur in `COVERAGE_EXCEPTIONS` mit Begründung und Ablaufdatum.
- `docs/selftest-coverage.md` wird aus dieser Konfiguration erzeugt und ist keine Erfolgsmeldung.

Für das Gesetzesgedächtnis ist ein eigenes Szenario `legislative-memory` erforderlich. Es darf nicht in `knowledge-lifecycle` versteckt werden, weil Katalogpflege und Zuordnung eigene Geschäftsregeln und eigene Tabellen haben. Die neuen Tabellen dürfen nicht als „reine Verknüpfungstabelle“ ausgenommen werden, solange das Szenario sie tatsächlich schreibt.

**Umsetzungsstand 2. Dezember 2026:** Das Szenario `legislative-memory` ist in `src/features/selftest/scenarios/legislative-memory.ts` angelegt und in `src/features/selftest/registry.ts` registriert. Es verbindet einen Logic-Schritt für Deep Links und Eingaberegeln mit dem Server-Selbsttest `legislative_memory_selftest` (Migration `20261202410000_legislative_memory_selftest.sql`) und einem Schritt für Fremdmandanten sowie direkte Schreibpfade. Der Server-Selbsttest führt den vollständigen Ablauf in einer Untertransaktion aus und rollt ihn zurück; die Zwei-Konten-Fälle bleiben im PGlite-Test `scripts/test-knowledge-law-links.mjs`.

### 2.8 Vorgaben aus `AGENTS.md`

Die relevanten Regeln sind:

- Jede neue Geschäftsregel oder jeder neue Workflow braucht einen passenden Schritt im Selbsttest; reine Regeln laufen als `kind: "logic"`.
- Selbsttestläufe werden je Mandant in `selftest_runs` gespeichert.
- Ausnahmen leben ausschließlich in `COVERAGE_EXCEPTIONS` mit Begründung und Ablaufdatum.
- Der Funktionskatalog unter `src/features/feature-catalog/inventory/<bereich>.json` ist das führende Verzeichnis des implementierten Umfangs. Neue Funktionen brauchen eine stabile ID und technische Referenzen; fehlende Tests werden als `coverage: "keine"` und `testResult: "nicht-ausgefuehrt"` ausgewiesen.
- Tenant-spezifische Autorisierung läuft über `user_tenant_memberships` und `tenant_id` mit `is_active`, nicht über globale Rollen.
- Neue Hooks brauchen mindestens einen Positiv- und einen Negativtest; bei Datenzugriff wird Supabase gemockt.
- Keine ungefragten Refactorings oder Änderungen an nicht betroffenen Modulen.

## 3. Zielbild und Abgrenzung

Das Gesetzesgedächtnis ist ein **Katalog mit Verknüpfung**, keine Wissensdatenbank:

```text
legislative_acts (Katalogmetadaten)
        │
        │ 1:n
        ▼
knowledge_question_legislative_acts
        │
        │ n:1
        ▼
knowledge_questions (Frage, Antwort, Prüfung, Historie)
```

Nicht Bestandteil dieses Auftrags:

- keine Gesetzestexte, keine Volltextsammlung, keine Kommentare oder Materialien;
- keine zweite Antwort- oder Kurzantworttabelle;
- keine KI-Zuordnung, keine Embeddings, keine automatische Rechtsfolgenanalyse;
- keine automatische Übernahme aller `knowledge_question_sources` vom Typ `law`;
- keine öffentliche oder mandantenübergreifende Katalogansicht;
- keine neue Hauptnavigation und kein neuer Router-Pfad;
- keine Änderung an bestehenden Antworten, Quellen, Themen oder Prüfständen durch die Migration.

## 4. Datenmodell

### 4.1 `legislative_acts`

Mandantenbezogener Katalog einer Rechtsgrundlage.

| Spalte | Typ | Regeln |
| --- | --- | --- |
| `id` | `uuid` | Primärschlüssel, `gen_random_uuid()` |
| `tenant_id` | `uuid` | NOT NULL, FK auf `tenants(id)` ON DELETE CASCADE |
| `title` | `text` | NOT NULL, 1–300 Zeichen, getrimmt |
| `official_reference` | `text` | NOT NULL, 1–160 Zeichen, z. B. „§ 5 LWG Baden-Württemberg“ |
| `kind` | `text` | NOT NULL, CHECK: `gesetz`, `verordnung`, `satzung`, `richtlinie`, `sonstiges` |
| `jurisdiction` | `text` | NOT NULL, CHECK: `bund`, `land`, `kommune`, `eu`, `sonstige` |
| `status` | `text` | NOT NULL, DEFAULT `in_kraft`, CHECK: `entwurf`, `in_kraft`, `ausser_kraft`, `aufgehoben` |
| `valid_from` | `date` | optional |
| `valid_to` | `date` | optional; CHECK `valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from` |
| `source_url` | `text` | optional; max. 2.048 Zeichen, nur `http://` oder `https://`, keine Steuerzeichen |
| `summary` | `text` | optional; max. 2.000 Zeichen, nur Katalogbeschreibung, kein Antwortersatz |
| `search_vector` | `tsvector` | generiert aus Titel, Fundstelle und Summary, deutsche Konfiguration |
| `archived_at` | `timestamptz` | optional; archivierte Einträge bleiben lesbar, sind aber nicht neu zuordenbar |
| `archived_by` | `uuid` | optional, nur serverseitig |
| `revision` | `integer` | NOT NULL, DEFAULT 1; optimistischer Konfliktsschutz |
| `created_by` | `uuid` | NOT NULL, serverseitig `auth.uid()` |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `updated_by` | `uuid` | NOT NULL, serverseitig `auth.uid()` |
| `updated_at` | `timestamptz` | NOT NULL, DEFAULT `now()` |

Indizes und Constraints:

- `UNIQUE (tenant_id, id)` als Grundlage für zusammengesetzte Fremdschlüssel.
- Partieller Unique-Index auf `(tenant_id, lower(btrim(official_reference))) WHERE archived_at IS NULL`, damit eine amtliche Fundstelle je Büro nur einmal aktiv ist. Archivierte Einträge dürfen dieselbe Fundstelle erneut aufnehmen, damit eine falsche Archivierung korrigierbar bleibt.
- GIN-Index auf `search_vector`.
- Index auf `(tenant_id, status, lower(title))` und auf `(tenant_id, archived_at)`.
- `official_reference` und `title` werden in der RPC getrimmt; die CHECK-Regeln verhindern leere Werte.

Bewusst **nicht** im Modell:

- keine `question_id` in `legislative_acts`;
- kein `answer_text`, keine `answer_short`, kein `review_status`;
- keine Hierarchie „Gesetz → Paragraph → Absatz“. Ein flacher Katalog deckt den Auftrag ab. Eine spätere Normhierarchie wäre eine eigene Erweiterung und darf nicht als versteckte Baumstruktur in `summary` oder `official_reference` nachgebaut werden.

### 4.2 `knowledge_question_legislative_acts`

Verknüpfung bestehender Wissenseinträge mit Katalogeinträgen.

| Spalte | Typ | Regeln |
| --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL |
| `question_id` | `uuid` | NOT NULL |
| `act_id` | `uuid` | NOT NULL |
| `created_by` | `uuid` | NOT NULL, serverseitig `auth.uid()` |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` |

Constraints:

- Primärschlüssel `(question_id, act_id)`.
- Zusammengesetzter FK `(tenant_id, question_id)` auf `knowledge_questions(tenant_id, id)` ON DELETE CASCADE.
- Zusammengesetzter FK `(tenant_id, act_id)` auf `legislative_acts(tenant_id, id)` ON DELETE RESTRICT.
- Dadurch kann keine Zeile eine Frage und ein Gesetz aus verschiedenen Büros verbinden, auch nicht über direkte SQL-Schreibzugriffe.
- Index auf `(tenant_id, act_id)` für Katalogzählungen; der Primärschlüssel deckt `(question_id, act_id)` ab.
- Kein `ON CONFLICT`-Verhalten im Client; die RPC dedupliziert die übergebene Liste.

Die Verknüpfung ist dauerhaft im Sinne von „persistiert und historisiert“, nicht unveränderlich. Aufheben ist ein legitimer Vorgang und wird im Verlauf dokumentiert. Ein physisches Löschen von Katalogeinträgen ist nicht vorgesehen; Archivierung erhält die Verweise.

### 4.3 Lesende Übersicht `legislative_act_overviews`

Eine View mit `security_invoker = true` liefert die Katalogfelder plus:

- `active_question_count`: Anzahl nicht archivierter Fragen mit dieser Verknüpfung.
- `linked_question_count`: Anzahl aller Fragen inklusive archivierter.
- `last_linked_at`: jüngster Verknüpfungszeitpunkt.

Die View ersetzt keine Tabelle und enthält keine Antwortinhalte. Sie ist die Grundlage für Katalogliste, Suche und die Anzeige „verknüpfte Einträge“. Die RLS der Basistabellen gilt über den Invoker.

### 4.4 Invarianten

1. Jede Verknüpfung gehört zu genau einem Mandanten; Frage und Gesetz müssen denselben Mandanten haben.
2. Eine Wissensfrage kann höchstens zehn aktive Gesetzesverknüpfungen haben.
3. Nur aktive, beantwortete und nicht archivierte Fragen können neue Verknüpfungen erhalten.
4. Nur aktive, nicht archivierte Katalogeinträge können neu zugeordnet werden.
5. Eine archivierte Frage behält ihre Verknüpfungen; eine archivierte Rechtsgrundlage bleibt an bestehenden Fragen sichtbar.
6. Katalogänderungen verändern keine Antwortinhalte und keinen Prüfstatus.
7. Jede Änderung an Verknüpfungen erhöht die Frage-Revision und erzeugt ein Verlaufsereignis.
8. Beim Zusammenführen von Fragen bleiben die Verknüpfungen erhalten und zeigen auf die Zielfrage.
9. Kein Mandant kann einen Katalogeintrag oder eine Verknüpfung eines anderen Mandanten lesen oder erraten.

## 5. Sicherheitskonzept

### 5.1 RLS und Grants

Beide neuen Tabellen erhalten `ENABLE ROW LEVEL SECURITY`.

`legislative_acts`:

- SELECT für `authenticated`, wenn `knowledge_qa_can_access(tenant_id)` gilt.
- Keine INSERT-, UPDATE- oder DELETE-Policy für `authenticated`.
- `REVOKE INSERT, UPDATE, DELETE` von `anon` und `authenticated`; `GRANT SELECT` an `authenticated`.
- `service_role` behält die Wartungsrechte.

`knowledge_question_legislative_acts`:

- SELECT für `authenticated`, wenn `knowledge_qa_can_access(tenant_id)` gilt und die zugehörige Frage im selben Mandanten sichtbar ist.
- Keine direkten Schreib-Policies.
- `REVOKE INSERT, UPDATE, DELETE` von `anon` und `authenticated`; `GRANT SELECT` an `authenticated`.

Die View `legislative_act_overviews` erhält `GRANT SELECT` für `authenticated`. Sie läuft mit den Rechten des Aufrufers, nicht als `SECURITY DEFINER`.

Damit sind direkte PostgREST-Schreibzugriffe auf den Katalog und die Verknüpfung ausgeschlossen. Schreiben ist nur über die unten genannten RPCs möglich. Das ist strenger als bei `topics`, wo historisch direkte Pfade existieren; für die neue Tabelle wird dieses Muster nicht übernommen.

### 5.2 RPC-Verträge

Alle RPCs sind `SECURITY DEFINER`, setzen `search_path = public, pg_temp`, prüfen `auth.uid()` und den Mandanten explizit und liefern verständliche Fehlercodes.

#### `legislative_catalog_upsert`

```text
p_act uuid DEFAULT NULL
p_expected_revision integer DEFAULT NULL
p_title text
p_official_reference text
p_kind text
p_jurisdiction text
p_status text
p_valid_from date DEFAULT NULL
p_valid_to date DEFAULT NULL
p_source_url text DEFAULT NULL
p_summary text DEFAULT NULL
RETURNS legislative_acts
```

- Neuanlage: `p_act IS NULL`; `p_expected_revision` wird ignoriert.
- Änderung: `p_act` muss im aktiven Mandanten existieren; `p_expected_revision` muss der aktuellen Revision entsprechen, sonst `PT409`.
- Prüft `knowledge.manage` im Mandanten des Eintrags.
- Validiert alle Felder serverseitig, nicht nur im Formular.
- Setzt `created_by`/`updated_by` aus `auth.uid()`, `updated_at = now()`, `revision = revision + 1`.
- Erzwingt die eindeutige aktive Fundstelle; ein Konflikt wird als fachlicher Fehler (`22023` oder `23505`) mit verständlichem Text gemeldet.
- Ändert keine verknüpften Wissensfragen und keine Prüfstände.

#### `legislative_catalog_archive`

```text
p_act uuid
p_expected_revision integer
RETURNS legislative_acts
```

- Prüft `knowledge.manage`, Mandant und Revision.
- Setzt `archived_at = now()`, `archived_by = auth.uid()`, erhöht `revision`.
- Bestehende Verknüpfungen bleiben erhalten.
- Neue Zuordnungen auf diesen Eintrag lehnt `knowledge_qa_set_legislative_acts` ab.
- Kein physisches Löschen.

#### `legislative_catalog_restore`

```text
p_act uuid
p_expected_revision integer
RETURNS legislative_acts
```

- Prüft `knowledge.manage`, Mandant und Revision.
- Entfernt `archived_at`/`archived_by`; prüft vorher, ob die Fundstelle wieder eindeutig aktiv ist.
- Bei Kollision bleibt der Eintrag archiviert und der Fehler nennt die kollidierende Fundstelle.

#### `knowledge_qa_set_legislative_acts`

```text
p_question uuid
p_expected_revision integer
p_act_ids uuid[]
RETURNS void
```

- Sperrt die Frage `FOR UPDATE` und prüft `knowledge.write` im Frage-Mandanten.
- Prüft die erwartete Revision; bei Abweichung `PT409`.
- Nur aktive, beantwortete, nicht archivierte Fragen.
- `p_act_ids` darf `NULL` oder ein leeres Array sein (Aufhebung aller Zuordnungen).
- Höchstens zehn IDs; keine Duplikate; alle IDs müssen im selben Mandanten liegen und aktiv (nicht archiviert) sein.
- Dedupliziert nach ID, auch wenn die Eingabe doppelt kommt.
- Vergleicht alte und neue Menge; bei Gleichheit keine Änderung, keine Revisionserhöhung.
- Löscht und fügt die Verknüpfungen in einer Transaktion neu ein.
- Erhöht `knowledge_questions.revision` und `metadata_revision`, setzt `metadata_event = 'legislation_changed'`, `updated_at = now()`, `updated_by = auth.uid()`.
- Ändert **nicht** `answer_revision`, `review_status`, `verified_at`, `verified_by` oder `review_due_at`.
- Der Event-Trigger schreibt den Verlauf mit den neuen Gesetzes-IDs und einem Snapshot aus Titel und Fundstelle.

#### `knowledge_qa_list` – Erweiterung

Die bestehende Funktion erhält am Ende einen optionalen Parameter:

```text
p_legislation uuid DEFAULT NULL
```

- Validiert eine UUID und prüft, ob der Eintrag im Mandanten existiert; ungültige Werte werden wie ein leerer Filter behandelt oder mit `22023` abgewiesen. Für URL-State gilt: ungültige UUID wird ignoriert, nicht als Serverfehler.
- Filtert auf Fragen mit einer Verknüpfung zu diesem Eintrag.
- Liefert je Eintrag zusätzlich ein Array `legislation` mit `{id, title, official_reference, status}`.
- Die Freitextsuche soll zusätzlich Treffer liefern, wenn Titel oder Fundstelle eines verknüpften Gesetzes zum Suchbegriff passen. Dafür wird der Katalog-`search_vector` über einen `EXISTS`-Zweig geprüft; die Frage selbst bleibt die Ergebniszeile.
- Die Rückgabeform bleibt sonst unverändert (`items`, `total_count`, `next_cursor`, `counts`, `topics`), damit die vorhandene Liste und Pagination weiter funktionieren.

Die Signaturänderung ist der einzige Eingriff in eine bestehende RPC. Sie erfordert ein koordiniertes Deployment von Migration und Frontend (siehe Abschnitt 7).

### 5.3 Validierung und Audit

Serverseitig zu prüfen:

- `title`, `official_reference`: getrimmt, nicht leer, Längenlimits, keine Steuerzeichen.
- `kind`, `jurisdiction`, `status`: nur die erlaubten Werte.
- `valid_to >= valid_from`, sofern beide gesetzt.
- `source_url`: Länge, `http(s)`, gültiger Host, keine Leerzeichen/Steuerzeichen. Keine `javascript:`- oder `data:`-URLs.
- `summary`: Länge, keine HTML-Interpretation; die Anzeige behandelt sie als Text.
- Akteur und Mandant kommen ausschließlich aus der Sitzung, nie aus Clientparametern.
- Jede Änderung wird über `revision` und `updated_by` nachvollziehbar.
- Verknüpfungsänderungen werden über den bestehenden Event-Trigger historisiert; die Event-Tabelle bleibt für Clients append-only.

Fehlercodes im bestehenden Stil:

| Fall | Code |
| --- | --- |
| keine Anmeldung / keine Mitgliedschaft | `42501` |
| fehlende `knowledge.manage`-/`knowledge.write`-Berechtigung | `42501` |
| ungültige Eingabe, Limits, archivierter Eintrag | `22023` |
| veraltete Revision | `PT409` |
| doppelte aktive Fundstelle | `23505` bzw. fachlich übersetzt |

## 6. UI-Integration

### 6.1 Wissensliste und Filter

`KnowledgeWorkspace` bleibt der einzige Einstieg. Ergänzt werden:

- ein Button **„Gesetzesgedächtnis“** in der Kopfzeile, der `?katalog=gesetze` setzt und das Katalog-Sheet öffnet;
- bei aktivem Filter `?gesetz=<uuid>` ein sichtbarer Chip „Gesetz: …“ mit „Filter entfernen“;
- die Liste lädt über `useKnowledgeQuestions` mit dem neuen Filter;
- die Katalogauswahl ist eine `Select`-/Combobox-Suche, keine zweite Listenansicht.

Die bestehenden Ansichten („Antworten“, „Offene Fragen“, „Meine Beiträge“, „Mir zugewiesen“, „Prüfung fällig“) und Filter bleiben unverändert. Der Gesetzesfilter ist orthogonal und wird mit den übrigen Filtern kombiniert. Bei einem Wechsel der Ansicht bleibt der Gesetzesfilter erhalten, solange er gültig ist.

### 6.2 Detailansicht

`KnowledgeQuestionCard` erhält zwischen „Themen“ und „Quellen“ eine Sektion **„Gesetzesgedächtnis“**:

- zugeordnete Einträge als Chips mit Titel und Fundstelle, verlinkt auf den Katalog;
- bei aktiver, beantworteter Frage und `knowledge.write` ein „Gesetz zuordnen“-Picker;
- maximal zehn Einträge, Suche nach Titel/Fundstelle, keine Duplikate;
- „Zuordnung entfernen“ je Chip;
- bei archivierter Frage oder archiviertem Gesetz nur lesende Anzeige mit Hinweis;
- bei fehlender Zuordnung ein ruhiger Leerzustand („Noch keine Rechtsgrundlage zugeordnet“).

Die Sektion verwendet vorhandene `Button`, `Badge`, `Select`, `Input`, `Sheet`- und `Label`-Komponenten sowie die bestehenden CSS-Module. Sie erhält keine eigene visuelle Sprache.

**Umsetzungsstand:** Die Karte heißt „Gesetzesbezüge“ und steht in der Wissensdetailansicht unter „Quellen“. Sie zeigt Gesetzestitel, Abkürzung, optionale Normangabe, optionalen Rechtsstand und einen Link zur Gesetzesakte. Bei `knowledge.write` bietet sie eine durchsuchbare Gesetzesauswahl, ein Freitextfeld für die Norm und ein optionales Datumsfeld; der Rechtsstand wird nie automatisch auf den aktuellen Tag gesetzt. Bearbeiten und Entfernen laufen über die bestehenden RPCs mit der aktuellen Frage-Revision, sodass Konflikte als Revisionsfehler sichtbar bleiben. Die Karte ist auf 100 Bezüge je Wissenseintrag begrenzt.

### 6.2a Gesetzesdetail

Jedes Gesetz ist unter `/wissen/gesetze/<id>` direkt erreichbar und wird aus dem Gesetzeskatalog sowie aus den Gesetzesbezügen der Wissensdetailansicht verlinkt. Die Ansicht zeigt Titel, Abkürzung, Geltungsbereich, amtlichen Gesetzestext-Link und Beschreibung; bei `knowledge.manage` kann der aktive Katalogdatensatz über den bestehenden `LawEditDialog` bearbeitet werden.

Die Kennzahlen werden zusammen mit der Wissensliste serverseitig aus denselben RLS-sichtbaren Zeilen gebildet: sichtbare Wissenseinträge, offene Fragen, fachlich aktuell geprüfte Antworten und prüfungsbedürftige Antworten. `Aktuell geprüft` bezeichnet ausschließlich die fachliche Prüfung der Wissensantwort (`review_status`/`review_due_at`), nicht einen verifizierten aktuellen Rechtsstand. Der an jedem Gesetzesbezug angezeigte Rechtsstand ist ein hinterlegtes Datum; fehlt er, wird er ausdrücklich als „nicht hinterlegt“ angezeigt. Die Ansicht ist keine Bestätigung der aktuellen Gesetzeslage und keine Volltext- oder PARLIS-Integration.

Die Liste lässt sich serverseitig nach „Alle Normen“, „Allgemeiner Gesetzesbezug ohne Paragraph“, einer vorhandenen Paragraph-/Normangabe und nach Wissensstatus filtern. Pagination, Lade-, Fehler- und Leerzustände sind vorhanden; ein Klick auf einen Eintrag öffnet den ursprünglichen Wissenseintrag über `knowledgeQuestionPath`, keine Kopie. Die Ansicht verwendet die vorhandenen Wissenszeilen und CSS-Variablen, damit Dark Mode und mobile Darstellung mit dem Wissensbereich übereinstimmen.

Für aktive Gesetze und `knowledge.write` bietet die Detailansicht zwei Aktionen. „Wissensfrage stellen“ öffnet den bestehenden `AskQuestionDialog` mit dem geöffneten Gesetz als Kontext sowie optionaler Norm und optionalem Rechtsstand. Der neue RPC `knowledge_qa_create_question_with_law` legt Frage und Gesetzesbezug in einer Transaktion an, prüft `knowledge.write`, die Zuständigkeit im Büro und das aktive Gesetz; die Frage bleibt eine offene Frage, eine Antwort entsteht ausschließlich über die bestehende Wissenslogik. „Bestehendes Wissen zuordnen“ öffnet einen durchsuchbaren Auswahl-Dialog über die sichtbaren, beantworteten Wissenseinträge. Die Auswahl wird über `knowledge_law_link_assign_many` atomar zugeordnet; identische Norm-/Rechtsstand-Kombinationen, offene, archivierte oder nicht sichtbare Einträge werden übersprungen. Beide Aktionen sind auf aktive Gesetze begrenzt und geben den Fokus nach dem Schließen zurück.

### 6.3 Katalog-Sheet

Ein `Sheet` (rechts, wie das Detail-Sheet) mit:

- Titel „Gesetzesgedächtnis“;
- Suche nach Titel/Fundstelle;
- Filter „Alle / In Kraft / Entwurf / Außer Kraft / Aufgehoben / Archiviert“;
- Liste mit Titel, Fundstelle, Status, Gültigkeit und Anzahl verknüpfter Wissenseinträge;
- Aktion „Wissenseinträge anzeigen“ setzt `?gesetz=<id>` und schließt das Sheet;
- für `knowledge.manage`: „Eintrag anlegen“, „Bearbeiten“, „Archivieren“, „Wiederherstellen“;
- ein Dialog für Anlage/Bearbeitung mit den Feldern Titel, Fundstelle, Art, Zuständigkeit, Status, Gültigkeit, Quellen-URL und Kurzbeschreibung;
- Fokus-Rückgabe an den auslösenden Button, `aria-label`, `role="alert"` für Fehler, keine verschachtelten modalen Fallen.

Das Sheet ist kein neuer Navigationsbereich. Es überlagert die Wissensliste und bleibt über `?katalog=gesetze` teilbar. `?eintrag=<uuid>` hebt einen Eintrag hervor, ohne eine zweite Detailseite zu öffnen.

### 6.4 URL-State und reine Regeln

`knowledgeUrlState` wird um folgende Rückgabefelder erweitert:

```ts
legislation: string;        // "" oder gültige UUID aus ?gesetz=
catalogOpen: boolean;       // ?katalog=gesetze
catalogEntryId: string;     // "" oder gültige UUID aus ?eintrag=
```

Regeln:

- `?gesetz=` wird nur als UUID übernommen; sonst leer.
- `?katalog=gesetze` ist nur bei exakt diesem Wert wahr; andere Werte werden ignoriert.
- `?eintrag=` wird nur zusammen mit geöffnetem Katalog und als UUID übernommen.
- `?frage=` hat Vorrang: Wird eine Frage geöffnet, werden `katalog` und `eintrag` entfernt.
- `knowledgeQuestionPath` bleibt unverändert.
- Neue Hilfsfunktion `knowledgeLegislationPath(id)` erzeugt `/wissen?gesetz=<id>`.
- Filteränderungen erzeugen keinen Erfolgs-Toast; die aktualisierte Liste und der Chip sind die Rückmeldung.

Die reinen Regeln (UUID-Prüfung, Filterkombination, Maximalzahl, Duplikatbereinigung, Status-Labels) liegen in `src/features/knowledge/legislation.ts` und werden von UI und Selbsttest gemeinsam importiert. Damit bleibt die Logik testbar, ohne eine zweite Implementierung im Selbsttest.

**Umsetzungsstand:** Der ausgelieferte Reiter verwendet `?ansicht=gesetze`; der Bestandsfilter liegt in `?gesetzbestand=active|archived|all` und bleibt beim Zurücknavigieren erhalten. Für `knowledge.manage` bietet die Liste Anlage, Bearbeitung, Archivierung und Wiederherstellung über den gemeinsamen `LawEditDialog`; Archivieren erhält alle Wissensverknüpfungen und es gibt keinen Hard-Delete. Die oben beschriebenen Felder `?gesetz` und `?katalog` sind noch nicht umgesetzt.

### 6.5 Rückmeldung und Barrierefreiheit

- Katalog speichern: Bei Erfolg schließt der Dialog, die Liste ist aktualisiert; bei Fehler bleibt der Dialog mit Eingaben offen und nennt Ursache und nächsten Schritt.
- Zuordnung ändern: Der Chip aktualisiert sich; bei Fehler bleibt die alte Zuordnung sichtbar und eine Meldung mit `role="alert"` erscheint.
- Keine Erfolgs-Toasts für Filter-, Ansichts- oder Suchänderungen.
- Fehlgeschlagene Katalog-/Zuordnungsaktionen nutzen die bestehende `notify.actionError`-Fassade, wenn die Meldung nicht sinnvoll inline bleiben kann; keine rohen SQL- oder HTTP-Texte.
- Tastaturbedienung: Picker und Sheet sind vollständig per Tastatur bedienbar; Fokus wird nach Schließen zurückgegeben.
- Status wird nicht nur über Farbe, sondern über Text und Badge kommuniziert.
- Die Liste bleibt bei fehlgeschlagener Katalogsuche ein Fehlerzustand, kein leerer Trefferzustand.

## 7. Migrationsstrategie

### 7.1 Ausgangslage und Reihenfolge

Der ursprüngliche Analysestand hatte 23 Migrationen unter `supabase/migrations/`. Der tatsächliche Stand nach dem Zusammenführen mit `main` umfasst 69 Migrationen; die letzte ist:

```text
20261202410000_legislative_memory_selftest.sql
```

Die fünf Gesetzesmigrationen sind `20261202360000_laws_catalog.sql`, `20261202370000_knowledge_law_links.sql`, `20261202380000_laws_read_api.sql`, `20261202390000_law_detail.sql` und `20261202400000_law_detail_actions.sql`; der vollständige Integrationsselbsttest folgt in `20261202410000_legislative_memory_selftest.sql`.

`20261130110000_live_schema_baseline.sql` ist der Live-Schema-Snapshot und wird **nicht** verändert. Neue Migrationen werden ausschließlich angehängt. `node scripts/check-migration-history.mjs` prüft 14-stellige Versionspräfixe, Duplikate und identische SQL-Dateien.

Vorgeschlagene Reihenfolge:

1. `20261202100000_legislative_memory.sql`
   - Tabellen, Constraints, Indizes, View.
   - RPCs für Katalog und Zuordnung.
   - Erweiterung von `knowledge_qa_list`.
   - Anpassung von `knowledge_qa_record_event` und `knowledge_qa_manage` (Merge).
   - Grants, Revokes, RLS-Policies, Kommentare.
2. `20261202101000_legislative_memory_selftest.sql`
   - Datenbank-Selbsttestfunktion `legislative_memory_selftest(p_tenant)`.
   - Getrennt von der Schema-Migration, entsprechend dem bestehenden Muster `20261201000000_topic_catalog_conversion_selftest.sql`.

Beide Migrationen sind forward-only. Bereits angewendete Migrationen werden nicht bearbeitet. Die zweite Migration setzt die erste voraus und darf nicht allein ausgerollt werden.

### 7.2 Inhalt der Schema-Migration

Empfohlene Reihenfolge innerhalb der Transaktion:

1. `legislative_acts` anlegen, Constraints und Indizes.
2. `UNIQUE (tenant_id, id)` auf `legislative_acts` und auf `knowledge_questions` ergänzen (Grundlage der zusammengesetzten FKs).
3. `knowledge_question_legislative_acts` mit beiden zusammengesetzten FKs anlegen.
4. `legislative_act_overviews` als `security_invoker`-View anlegen.
5. `legislative_catalog_upsert`, `legislative_catalog_archive`, `legislative_catalog_restore` anlegen.
6. `knowledge_qa_set_legislative_acts` anlegen.
7. `knowledge_qa_record_event` um `legislation` im Snapshot und `legislation_changed` ergänzen.
8. `knowledge_qa_manage` im Merge-Zweig um das Umhängen der Verknüpfungen erweitern.
9. `knowledge_qa_list` mit `DROP FUNCTION` und neuer 11-Parameter-Signatur neu anlegen; Filter und `legislation`-Array ergänzen.
10. RLS aktivieren, Policies anlegen, Grants/Revokes setzen.
11. Kommentare für Tabelle, View und RPCs setzen.

Wichtig für Schritt 9: `CREATE OR REPLACE FUNCTION` kann die Signatur nicht erweitern. Die alte 10-Parameter-Funktion muss zuerst mit `DROP FUNCTION public.knowledge_qa_list(uuid, text, text, integer, jsonb, text, text, text, text, text);` entfernt werden. Das ist in einer Transaktion unkritisch, erfordert aber ein gemeinsames Deployment mit dem Frontend. Offene Browser-Sitzungen mit altem Bundle können bis zum Neuladen einen Fehler erhalten; die UI muss diesen Fall als ladbaren Fehlerzustand mit „Erneut versuchen“ behandeln.

### 7.3 Merge-Verhalten

Im `p_action = 'merge'`-Zweig von `knowledge_qa_manage`:

- Quell- und Zielfrage sind bereits gesperrt.
- Verknüpfungen der Quellfrage werden mit `INSERT ... SELECT ... ON CONFLICT DO NOTHING` auf die Zielfrage übertragen.
- Anschließend werden die Verknüpfungen der Quellfrage entfernt.
- Wurden tatsächlich neue Verknüpfungen übertragen, erhält die Zielfrage genau eine Revisionserhöhung und ein `legislation_changed`-Ereignis; ohne Übertragung bleibt die Zielrevision unverändert.
- Die Quellfrage wird wie bisher archiviert und erhält `merged_into`.
- Der Verlauf der Quellfrage dokumentiert die Zusammenführung; der Verlauf der Zielfrage dokumentiert die übernommenen Rechtsgrundlagen.

### 7.4 Typen, Datenübernahme und Rollback

Nach der Migration:

- `src/integrations/supabase/types.ts` über den Projektweg neu generieren (Tabellen, View, RPC-Argumente). Keine handgeschriebenen Typen als dauerhafte Quelle.
- `npm run check:supabase-rpc-types` und `npm run typecheck:knowledge` ausführen.
- `npm run check:feature-catalog` erst nach dem Katalogeintrag (Abschnitt 8) ausführen.

Datenübernahme:

- **Keine automatische Übernahme** aus `knowledge_question_sources.kind = 'law'`. Diese Einträge sind historisch gewachsen, enthalten keine amtliche Fundstelle und würden sonst Duplikate und falsche Statuswerte erzeugen.
- Bestehende Quellen bleiben unverändert und weiterhin sichtbar.
- Eine optionale, später separat freizugebende Importfunktion darf nur Vorschläge liefern, nach normalisierter Fundstelle deduplizieren und niemals automatisch verknüpfen.
- Die Migration legt keine Katalogeinträge und keine Verknüpfungen an. Bestehende Wissensdaten werden nicht umgeschrieben.

Rollback:

- Forward-only-Migrationen werden nicht editiert. Für einen Rückbau ist eine separate Rollback-Migration erforderlich, die die neuen RPCs und Tabellen entfernt und die vorherigen Definitionen von `knowledge_qa_list` und `knowledge_qa_manage` aus dem Baseline-Stand wiederherstellt.
- Vor einem Rollback müssen abhängige Frontend-Deployments zurückgenommen oder auf die alte Signatur umgestellt werden.
- Ein Rollback darf keine bestehenden Wissensantworten, Quellen, Themen oder Prüfstände verändern.

Deployment:

- Migration zuerst in einer isolierten Testinstanz mit echten PostgreSQL-Rollen prüfen.
- Danach Migration und Frontend gemeinsam ausrollen.
- Keine Produktionsdaten in dieser Analysephase verändern.
- Die neue Migration ist im vorliegenden Auftrag **nicht** auf eine gehostete Datenbank angewendet.

## 8. Selbsttest- und Funktionskatalog-Abdeckung

### 8.1 Neues Szenario `legislative-memory`

Registrierung in `src/features/selftest/registry.ts`. Vorgesehene Schritte:

| Schritt | Art | Prüft |
| --- | --- | --- |
| `url-filter` | logic | `?gesetz=` wird nur als UUID übernommen; ungültige Werte werden ignoriert; `?katalog=gesetze` und `?eintrag=` werden korrekt erkannt |
| `validation` | logic | Titel, Fundstelle, Status, Gültigkeitsdaten und URL-Grenzen |
| `selection-rules` | logic | Maximal zehn, Duplikate werden bereinigt, leere Auswahl hebt alle Zuordnungen auf |
| `catalog-crud` | workflow | Anlegen, Ändern mit Revision, Archivieren, Wiederherstellen; doppelte aktive Fundstelle wird abgewiesen |
| `link-lifecycle` | workflow | Aktive beantwortete Frage zuordnen, Ereignis `legislation_changed`, Revision erhöhen, Zuordnung aufheben |
| `stale-revision` | workflow | Veraltete Frage- oder Katalogrevision wird mit `PT409` abgewiesen |
| `tenant-boundary` | workflow | Fremder Mandant, fremde Frage, fremdes Gesetz und direkter Insert werden abgewiesen |
| `archive-behavior` | workflow | Archiviertes Gesetz ist nicht neu zuordenbar, bestehende Verknüpfung bleibt lesbar; archivierte Frage behält Verknüpfung |
| `merge-behavior` | workflow | Zusammenführen hängt Verknüpfungen auf die Zielfrage um und dedupliziert |
| `review-isolation` | workflow | Zuordnung ändert weder `answer_revision` noch `review_status`/`verified_*` |

`touches` enthält mindestens:

```text
legislative_acts
knowledge_question_legislative_acts
knowledge_questions
knowledge_question_events
```

`features`: `knowledge`, `legislation`, `permissions`.

`limitations` müssen ausdrücklich nennen, was nicht geprüft wird, z. B. echte Browserbedienung, Storage, produktive RLS und Mehrbenutzer-Gleichzeitigkeit.

### 8.2 Datenbank-Selbsttest

`legislative_memory_selftest(p_tenant)` folgt dem Muster von `knowledge_qa_selftest` und `topic_catalog_conversion_selftest`:

- prüft Anmeldung und aktive Büromitgliedschaft;
- überspringt schreibende Prüfungen ohne `knowledge.write`/`knowledge.manage` mit einem klaren `skipped`-Ergebnis, statt falsche Erfolge zu melden;
- arbeitet in einer Untertransaktion und rollt am Ende mit einem eigenen SQLSTATE zurück;
- prüft die echten RPCs, nicht nur direkte Tabelleninserts;
- liefert `ok`, `mode`, `checks` und `unverified` zurück.

Die Funktion wird in der zweiten Migration angelegt und erhält `REVOKE ALL ... FROM PUBLIC, anon` sowie `GRANT EXECUTE ... TO authenticated`.

**Tatsächliche Umsetzung:** `public.legislative_memory_selftest(uuid)` liegt in `supabase/migrations/20261202410000_legislative_memory_selftest.sql`. Sie prüft Anlage und Suche eines Gesetzes, die Zuordnung bestehenden Wissens mit Norm und Rechtsstand, die Anzeige in der Gesetzesakte, die atomare Frage aus der Akte, die Zuordnung zu einem zweiten Gesetz, die Antwortbearbeitung im Wissensmodul, die aktualisierte Anzeige, das Entfernen einer Zuordnung, den Verlauf sowie Archivierung und Wiederherstellung. Negativ geprüft werden doppelte Zuordnungen, offene Fragen, archivierte Gesetze, veraltete Revisionen, fremde Gesetze/Mandanten und direkte Schreibzugriffe. Der Aufruf liefert `ok`, `mode: "rollback"`, `checks` und `unverified`.

Der PGlite-Test wendet alle sechs Gesetzesmigrationen unverändert an und prüft zusätzlich die echten Zwei-Konten-Grenzen, die Sichtbarkeit einer geschützten Privatfrage in Aggregatzählern, direkte Fremdschlüssel und die RPC-Sperren. Ein Produktionslauf des Selbsttests und ein angemeldeter Browser-Klicktest sind in dieser Umgebung nicht möglich; beides bleibt ausdrücklich offen. Mobile Darstellung und Dark Mode wurden nur statisch an den CSS-Modulen geprüft, nicht visuell.

### 8.3 Unit-Tests

- `src/features/knowledge/legislation.ts` mit `legislation.test.ts`: URL-Erkennung, Filterkombination, Validierung, Deduplizierung, Maximalzahl, Status-Labels.
- `src/features/knowledge/hooks/useLegislativeCatalog` mit gemocktem Supabase-Client: Positivfall (Laden/Speichern) und Negativfall (Fehler, Mandantenwechsel, veraltete Revision).
- Bestehende `logic.test.ts` bleibt unverändert; neue Regeln werden nicht in `logic.ts` versteckt, sondern im neuen Modul gekapselt.

### 8.4 Funktionskatalog

Neuer Eintrag in `src/features/feature-catalog/inventory/wissen.json` mit stabiler ID:

```text
knowledge.legislative-memory
```

Mindestens zu hinterlegen:

- `name`: „Gesetzesgedächtnis und Rechtsgrundlagen“
- `description`: mandantenbezogener Katalog, dauerhafte Zuordnung bestehender Wissenseinträge, keine zweite Wissensdatenbank
- `category`: `fachlich`
- `implementationStatus`: erst nach Umsetzung `implementiert`
- `integrationStatus`: `ui`
- `coverage`: `selftest`
- `testResult`: `nicht-ausgefuehrt`, solange kein Lauf dokumentiert ist
- `evidence`: neue UI-, Hook-, Logik- und Migrationsdateien
- `components`, `hooks`, `services`, `rpcs`, `tables`, `roles`, `scenarios`, `docs`
- `dependsOn`: `knowledge.tags`, `knowledge.sources` oder `knowledge.answer` je nach endgültiger Einordnung

Die bestehenden Einträge `knowledge.tags` und `knowledge.sources` bleiben erhalten. Der Katalog ist keine Umdeutung der Quellen; `knowledge_question_sources.kind = 'law'` bleibt eine Quellenangabe.

Nach der Umsetzung sind `npm run check:feature-catalog`, `npm run audit:feature-catalog` und `npm run test:feature-catalog` auszuführen und `npm run update:feature-catalog` zu aktualisieren.

### 8.5 Coverage-Ausnahmen

- Die neuen Tabellen dürfen **nicht** in `COVERAGE_EXCEPTIONS` aufgenommen werden, solange das Szenario sie schreibt.
- Die bestehende Ausnahme für `knowledge_question_sources` bleibt unberührt, weil dieser Auftrag keine Quellen schreibt.
- `npm run check:selftest-coverage` muss nach der Implementierung grün sein. Eine Ausnahme ist kein Testergebnis.

### 8.6 Abschließende Prüfungen am 2. Dezember 2026

Ausgeführt und bestanden:

- `npm run test:laws:db` und `npm run test:knowledge:db`: bestehende Katalog- und Wissensabläufe weiterhin bestanden.
- `node scripts/test-knowledge-law-links.mjs`: sechs Gesetzesmigrationen in PGlite, darunter `legislative_memory_selftest`; vollständiger Ablauf, fehlende Schreibberechtigung, Zwei-Konten-Mandantengrenzen, geschützte Privatfrage in Aggregaten, direkte Fremdschlüssel, Duplikate und Rückrollung.
- `node scripts/check-migration-history.mjs`: 69 Migrationen, keine doppelten Versionen.
- `npx vitest run src/features/knowledge src/features/selftest/scenarios/legislative-memory.test.ts`: 74 Tests in 15 Dateien, einschließlich des neuen Szenarios.
- `npm run check:feature-catalog`, `npm run audit:feature-catalog` und `npm run test:feature-catalog`: Katalog konsistent, 111 Katalogtests bestanden.
- `npm run lint:knowledge` und gezieltes ESLint für Szenario und Registry.

Bekannte, nicht durch diesen Auftrag verursachte Fehlschläge:

- `npm run test:selftest`: 136 von 137 Tests bestanden; der bestehende `runner.test.ts`-Cleanup-Test erwartet keine `press_releases`/`leave_requests`-Einträge aus `decision-lifecycle`.
- `npm run typecheck:selftest` endet mit den bestehenden `Json`-Typfehlern in `history.ts`, `case-item-lifecycle.ts` und `day-slip-lifecycle.ts`; das neue Szenario und die Registry haben keine Typfehler.
- `npm run typecheck:knowledge` endet mit dem bestehenden Fehler in `src/components/knowledge/hooks/useKnowledgeData.ts`; in `src/features/knowledge` und den neuen Dateien gibt es keine Typfehler.
- `npm run check:supabase-rpc-types` meldet weiterhin die bestehenden fehlenden Typen `create_preparation_followup` und `get_latest_employee_meetings`; `legislative_memory_selftest` ist typisiert.
- `npm run check:selftest-coverage` meldet bestehende veraltete Schema-/Coverage-Dateien und unzugeordnete Tabellen außerhalb dieses Auftrags; die Gesetzestabellen sind durch `laws-catalog`, `laws-links` und `legislative-memory` abgedeckt.

Nicht ausgeführt: ein echter Lauf im angemeldeten Selbsttest-Center, ein Browser-Klicktest der Gesetzesakte, echte Mehrbenutzer-Gleichzeitigkeit sowie eine visuelle Prüfung von Mobile und Dark Mode. Die Vorschau antwortet ohne Anmeldung nur mit der Zugriffsschicht; ein belastbarer visueller Nachweis ist in dieser Umgebung nicht möglich.

Abweichungen vom ursprünglichen Zielbild: Die Tabellen heißen `laws` und `knowledge_law_links`; die Gesetzesakte ist die eigene Route `/wissen/gesetze/:lawId`, nicht `?gesetz=`. Die Sammelzuordnung bis 50 Einträge und die atomare Frage aus der Akte sind umgesetzt. Der Funktionskatalog führt diese Arbeit unter den bestehenden IDs `knowledge.laws-catalog` und `knowledge.law-links`, nicht unter einer neuen ID `knowledge.legislative-memory`.

## 9. Abnahmekriterien

| Nr. | Kriterium | Nachweis |
| --- | --- | --- |
| 1 | `knowledge_questions` bleibt die einzige Quelle für Fragen, Antworten, Kurzantworten und Prüfstatus | Schema-Review; keine Antwortspalten in `legislative_acts` |
| 2 | Katalogeinträge sind mandantenbezogen und können angelegt, geändert, archiviert und wiederhergestellt werden | RPC-Tests; `legislative_memory_selftest` |
| 3 | Eine amtliche Fundstelle ist je Büro nur einmal aktiv; archivierte Einträge kollidieren nicht | Unique-Index; Negativtest |
| 4 | Bestehende Wissenseinträge lassen sich zuordnen und wieder lösen, ohne die Antwort zu ändern | `knowledge_qa_set_legislative_acts`; `answer_revision` bleibt gleich |
| 5 | Höchstens zehn Zuordnungen, keine Duplikate, keine fremden oder archivierten Einträge | RPC-Validierung; Logic- und Workflow-Tests |
| 6 | Jede Zuordnungsänderung erzeugt ein `legislation_changed`-Ereignis mit Akteur und Snapshot | `knowledge_question_events`; Selbsttest |
| 7 | Veraltete Revisionen werden mit `PT409` abgewiesen, nicht überschrieben | Parallelitäts-/Stale-Test |
| 8 | Fremde Mandanten können weder lesen noch schreiben; direkte Inserts/Updates/Deletes sind gesperrt | RLS-Test mit zwei Büros; Grants-Review |
| 9 | Katalogänderungen invalidieren keine Antwortprüfung | `review-isolation`-Schritt |
| 10 | Archivierte Fragen behalten Zuordnungen; archivierte Gesetze bleiben lesbar, sind aber nicht neu zuordenbar | `archive-behavior` |
| 11 | Zusammenführen hängt Zuordnungen auf die Zielfrage um und dedupliziert | `merge-behavior`; `knowledge_qa_manage`-Test |
| 12 | `?gesetz=` filtert teilbar, ungültige UUIDs werden ignoriert; `?katalog=gesetze` öffnet das Sheet | Logic-Test; Browserprüfung |
| 13 | Suche und Katalogfilter funktionieren mit Pagination, Zählern und bestehenden Ansichten | `knowledge_qa_list`-Test; UI-Prüfung |
| 14 | Kein neuer Hauptnavigationspunkt und kein neuer Router-Pfad | Review `navigationConfig.ts`, `Index.tsx` |
| 15 | Fehler zeigen Ursache und nächsten Schritt; keine rohen SQL-/HTTP-Texte | UI-Review; `notify`-Konvention |
| 16 | Tastatur, Fokus-Rückgabe, `aria-label`, `role="alert"` und Leer-/Fehlerzustände sind umgesetzt | manuelle Barrierefreiheitsprüfung |
| 17 | Migrationen sind sortiert, die Baseline bleibt unverändert, Typen sind regeneriert | `check-migration-history`; `check:supabase-rpc-types` |
| 18 | Neue Geschäftsregeln haben Logic- und Workflow-Schritte; Coverage ist grün | `check:selftest-coverage`; `typecheck:selftest` |
| 19 | Funktionskatalog ist aktualisiert und konsistent | `check:feature-catalog`, `audit:feature-catalog`, `test:feature-catalog` |
| 20 | Keine bestehenden Wissensdaten, Quellen oder Themen werden durch die Migration verändert | Migrationsreview; Vorher-/Nachher-Zählung |

## 10. Prüfungen bei der Umsetzung

Die frühere Formulierung „reine Analysephase“ ist überholt. Die unten stehende Liste ist der reproduzierbare Prüfplan; die am 2. Dezember 2026 tatsächlich ausgeführten und bestandenen Prüfungen stehen in Abschnitt 8.6. Insbesondere liefen der vollständige PGlite-Ablauf, die beiden bestehenden Datenbanktests, das neue Szenario und die Katalogprüfungen. Ein Lauf im angemeldeten Selbsttest-Center, ein Browser-Klicktest und eine visuelle Mobile-/Dark-Mode-Prüfung bleiben offen.

```bash
node scripts/check-migration-history.mjs
npm run typecheck:knowledge
npm run typecheck:baseline-global
npx vitest run src/features/knowledge
npx vitest run src/features/selftest/scenarios/legislative-memory.test.ts
npm run typecheck:selftest
npm run check:selftest-coverage
npm run test:selftest
npm run check:feature-catalog
npm run audit:feature-catalog
npm run test:feature-catalog
npm run check:supabase-rpc-types
node scripts/test-knowledge-qa.mjs
```

Zusätzlich erforderlich, sofern die lokale Testumgebung dies hergibt:

- Migration in isoliertem PostgreSQL mit echten Rollen anwenden.
- Zwei Mandanten und getrennte Konten für RLS- und Fremdzugriffstests.
- Browserprüfung des Katalog-Sheets und der Zuordnung; ohne explizite Anforderung keine Screenshot- oder Klicktour durch alle Ansichten.
- Keine Behauptung eines bestandenen Tests ohne tatsächlichen Lauf.

## 11. Offene Punkte

1. **Normhierarchie:** Das Modell ist flach. Gesetz/Paragraph/Absatz-Hierarchie, Normversionen und Änderungshistorie des Gesetzestexts sind nicht enthalten.
2. **Übernahme bestehender Rechtsquellen:** `knowledge_question_sources.kind = 'law'` wird nicht automatisch importiert. Ein späterer, separat freizugebender Import muss normalisieren und deduplizieren.
3. **Katalogberechtigung:** Katalogpflege nutzt `knowledge.manage`. Eine eigene Aktion `knowledge.legislation.manage` ist erst sinnvoll, wenn die Rechtematrix dafür bewusst erweitert wird.
4. **Massenzuordnung:** Die Sammelzuordnung bestehender beantworteter Einträge ist bis 50 Einträge umgesetzt. Eine Zuordnung aus einer importierten Liste bleibt außerhalb des MVP.
5. **Externe Rechtsdaten:** Keine Anbindung an amtliche Gesetzesdatenbanken, keine automatische Statuspflege.
6. **Lösch- und Aufbewahrungsregeln:** Katalogeinträge werden archiviert, nicht gelöscht. Eine endgültige Löschung mit Verknüpfungsschutz ist nicht spezifiziert.
7. **Suchrelevanz:** Die Freitextsuche über verknüpfte Gesetze ist vorgesehen, aber die genaue Gewichtung (Frage vor Gesetz) muss bei der Umsetzung anhand der bestehenden `ts_rank_cd`-Logik festgelegt werden.
8. **Deployment:** Die Migration ist nicht auf eine gehostete Datenbank angewendet. Die Signaturänderung von `knowledge_qa_list` erfordert ein koordiniertes Frontend-Deployment.

## 12. Auswirkungen auf nachfolgende Aufträge

Die Umsetzung sollte in dieser Reihenfolge erfolgen:

1. **Schema und Sicherheit:** Migration `20261202100000_legislative_memory.sql`, Typen, RLS, RPCs.
2. **Reine Regeln:** `src/features/knowledge/legislation.ts` und Unit-Tests.
3. **Datenzugriff:** Hooks für Katalog, Zuordnung und Filter.
4. **Oberfläche:** Katalog-Sheet, Detailsektion, Filter und URL-State.
5. **Selbsttest:** Szenario `legislative-memory`, Datenbank-Selbsttest, Coverage.
6. **Funktionskatalog und Dokumentation:** `wissen.json`, `docs/legislative-memory.md` aktualisieren, Prüfläufe dokumentieren.

Spätere Aufträge dürfen nicht:

- eine zweite Wissensdatenbank oder eine parallele Antworttabelle anlegen;
- bestehende `knowledge_questions`-Antworten in den Katalog kopieren;
- die Gesetzeszuordnung als Ersatz für Quellen, Themen oder Prüfstatus verwenden;
- den Katalog ohne Mandantenprüfung lesbar oder schreibbar machen;
- die Migrationsreihenfolge durch Änderungen an bereits angewendeten Migrationen umgehen.

Der ursprüngliche Analyseauftrag endete ohne funktionale Änderungen. Die Umsetzungsaufträge vom 2. Dezember 2026 haben Datenbankgrundlage, Verknüpfung, Read-API, den Gesetzesreiter, die Verwaltungsoberfläche für Anlage, Bearbeitung, Archivierung und Wiederherstellung, die Gesetzesbezüge in der Wissensdetailansicht, die direkt verlinkbare Gesetzesdetailansicht sowie deren atomare Frage- und Sammelzuordnungsaktionen ergänzt. Das vollständige Selftest-Szenario `legislative-memory` und der zugehörige Server-Selbsttest sind implementiert und in der Registry erfasst; der Listenfilter bleibt ein späterer Auftrag.
