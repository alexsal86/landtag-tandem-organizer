> **Umsetzungsstand 3. Dezember 2026:** Die mandantenbezogenen Gesetzesakten
> (`public.laws`) sind entfallen. Es gibt nur noch den zentralen Rechtsbestand
> (`legal_acts`); Büros stellen Wissensfragen direkt dazu, die im Büro bleiben.
> Die Migration `20261203920000_unified_legal_base.sql` hängt bestehende Bezüge,
> Vorgänge und Pins um. Die folgenden Abschnitte dokumentieren die Entstehung
> und den früheren Stand.

# Gesetzesgedächtnis – technische Spezifikation

Stand: 2. Dezember 2026

Analysierter Stand: `68a68f000` auf `main`

Status: **Analyse und Spezifikation. Katalog, Zuordnung, Frontend-Datenschicht, Gesetzesreiter, Gesetzesdetail mit Frage-/Zuordnungsaktionen, Gesetzesbezüge im Wissensdetail, Gesetzesfilter der Wissensliste, die Datenbankgrundlage für PARLIS-Vorgangszuordnungen sowie die Selftest-Szenarien sind umgesetzt; die Vorgangszuordnungen sind im Reiter „Parlamentarische Vorgänge“ der Gesetzesakte bedienbar, die Chronik als dritter Reiter führt öffentliche Vorgänge und internes Wissen zusammen.**

> **Umsetzungsstand 3. Dezember 2026:** Die Datenbankgrundlage des Katalogs ist als `public.laws` umgesetzt (Migration `20261202360000_laws_catalog.sql`). Die Zuordnung bestehender Wissenseinträge zu Gesetzen und Normen ist als `public.knowledge_law_links` umgesetzt (Migration `20261202370000_knowledge_law_links.sql`), einschließlich RLS, revisionsgesicherter RPCs, Verlauf und Server-Selbsttest. Die begrenzte Frontend-Datenschicht liegt unter `src/features/knowledge/laws/`; die Read-RPCs `laws_list` und `law_knowledge_list` (Migration `20261202380000_laws_read_api.sql`, erweitert um Detailfilter und Kennzahlen in `20261202390000_law_detail.sql`) liefern RLS-gefilterte Listen und Aggregatzahlen. Der Reiter „Gesetze“ im Wissensbereich (`src/features/knowledge/laws/components/LawCatalog.tsx`) bietet Suche, Archivfilter, sichtbare Wissens- und Offen-Zähler sowie Anlage, Bearbeitung, Archivierung und Wiederherstellung für `knowledge.manage`. Die Wissensdetailansicht zeigt Gesetzesbezüge mit Norm und Rechtsstand und erlaubt deren Anlage, Bearbeitung und Entfernung über revisionsgeprüfte RPCs – auch an unbeantworteten aktiven Fragen. Beim Zusammenführen von Wissenseinträgen werden Bezüge dedupliziert auf den Zieleintrag übernommen und die Quellzeilen nachvollziehbar abgelöst; das Wiederherstellen reaktiviert sie ohne Wissensverlust, und das Limit von 100 Bezügen je Eintrag wird in der Datenbank atomar durchgesetzt (Migration `20261202440000_knowledge_law_link_lifecycle.sql`). Jedes Gesetz hat eine eigene Detailroute `/wissen/gesetze/:lawId` mit Kopfdaten, amtlichem Link, Kennzahlen, Norm- und Statusfiltern sowie den sichtbaren zugeordneten Wissenseinträgen. Der Gesetzesfilter der Wissensliste ist mit `20261202450000_knowledge_qa_list_law_filter.sql` umgesetzt: durchsuchbare Auswahl, teilbarer `?gesetz=`-Parameter, Kombination mit Themen, Status und Zuständigkeit, gefilterte Kennzahlen sowie eine Suche, die auch verknüpfte Gesetzestitel, Abkürzungen und Paragraphenreferenzen berücksichtigt. Die Bezeichnungen `legislative_acts` und `knowledge_question_legislative_acts` in dieser Spezifikation sind die ursprünglichen Planungsbezeichnungen; die konkreten Tabellen heißen `laws` und `knowledge_law_links`. Die Zuordnung parlamentarischer PARLIS-Vorgänge zu Gesetzen ist mit `20261202460000_law_proceedings.sql` (`law_proceedings`, `law_proceeding_events`, RPCs und Server-Selbsttest) und der filterbaren Listen-RPC `law_proceeding_list` aus `20261202470000_law_proceeding_list.sql` umgesetzt. Die Gesetzesakte `/wissen/gesetze/:lawId` hat dafür die Reiter „Fachwissen“ und „Parlamentarische Vorgänge“ (`?reiter=vorgaenge`, `?wahlperiode=`, `?beziehung=`): Der zweite Reiter zeigt die Zuordnungen mit Drucksache, Titel, Datum, Vorgangstyp, Wahlperiode, fachlicher Beziehung, optionalem Normbezug und interner Anmerkung, nutzt `DocumentCard` und `ProceedingDetails` aus PARLIS, lädt seitenweise nach und ordnet über einen Dialog zu, der die vorhandene PARLIS-Suche oder eine manuelle Vorgangs-ID verwendet. Es gibt keine automatische Zuordnung und keine automatische Übernahme von Regierungsantworten als geprüftes Fraktionswissen.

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
- Jede Zuordnung, Änderung und Aufhebung erzeugt ein Ereignis `law_link_created`, `law_link_updated` bzw. `law_link_removed` mit einem Snapshot der damaligen Gesetzes- und Normangaben. Übernommene Quellzeilen tragen im Snapshot zusätzlich `superseded_at`, `superseded_by_link_id` und `transferred_from_link_id`.
- Eine Änderung am Katalog selbst (Titel, Fundstelle, Status) ist keine Änderung der Wissensantwort. Sie löst keine Prüffälligkeit aus.
- Zuordnungen gehören zu jeder **aktiven** Frage, auch wenn sie noch unbeantwortet ist. `knowledge_law_link_create`, `_update` und `_remove` verlangen daher nur eine aktive Frage, `knowledge.write`, die erwartete Revision und ein aktives Gesetz.
- Beim Zusammenführen von Fragen werden fehlende Gesetzesverknüpfungen als Kopie auf die Zielfrage übernommen; identische Kombinationen aus Gesetz, Norm und Rechtsstand werden dedupliziert. Die Quellzeilen bleiben erhalten und werden mit `superseded_at` und `superseded_by_link_id` auf die übernehmende Zielzeile markiert. Die Quellfrage behält ihren `merged_into`-Verweis; die Historie beider Fragen dokumentiert die Zusammenführung (`question_merged` bzw. `law_links_transferred`).
- Beim Wiederherstellen einer zusammengeführten Frage werden ihre Zuordnungen wieder aktiv. Entfernt werden nur die vom Zusammenführen selbst erzeugten, unveränderten Kopien auf einer weiterhin aktiven Zielfrage; bearbeitete Kopien und Kopien auf bereits wieder archivierten Zwischenzielen bleiben erhalten, damit kein Wissen verloren geht.
- Beim Archivieren einer Frage bleiben ihre Gesetzesverknüpfungen erhalten. Sie sind in der Detailansicht weiter sichtbar, neue Änderungen sind aber gesperrt; die Wiederherstellung bringt sie unverändert zurück.
- Ein Wissenseintrag trägt höchstens 100 aktive Gesetzesbezüge. Ein Trigger serialisiert parallele Anlagen je Frage und bricht den auslösenden Schreibpfad – auch ein Zusammenführen über dem Limit – atomar ab, bevor ein Teilzustand entsteht.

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

Das Gesetzesgedächtnis erweitert diesen State; der ausgelieferte Stand nutzt für die Gesetzesakte zusätzlich die direkt teilbare Route `/wissen/gesetze/<id>`. Die Query-Parameter lauten:

- `?gesetz=<uuid>` filtert die Wissensliste auf Einträge mit dieser Rechtsgrundlage; der Wert wird als UUID validiert, ungültige Werte werden ignoriert.
- `?ansicht=gesetze` öffnet den Gesetzeskatalog.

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
- Der mandantenbezogene Katalog `laws` bleibt flach und speichert nur Metadaten und Verweise; die Normhierarchie liegt ausschließlich im zentralen Rechtsbestand (Rechtsakt → Fassung → Norm → Absatz). Sie darf nicht als versteckte Baumstruktur in `summary` oder `official_reference` nachgebaut werden.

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
3. Jede aktive, nicht archivierte und nicht zusammengeführte Frage kann neue Verknüpfungen erhalten – auch unbeantwortet.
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
- Nur aktive, nicht archivierte und nicht zusammengeführte Fragen; eine Antwort ist nicht erforderlich.
- `p_act_ids` darf `NULL` oder ein leeres Array sein (Aufhebung aller Zuordnungen).
- Höchstens zehn IDs; keine Duplikate; alle IDs müssen im selben Mandanten liegen und aktiv (nicht archiviert) sein.
- Dedupliziert nach ID, auch wenn die Eingabe doppelt kommt.
- Vergleicht alte und neue Menge; bei Gleichheit keine Änderung, keine Revisionserhöhung.
- Löscht und fügt die Verknüpfungen in einer Transaktion neu ein.
- Erhöht `knowledge_questions.revision` und `metadata_revision`, setzt `metadata_event = 'legislation_changed'`, `updated_at = now()`, `updated_by = auth.uid()`.
- Ändert **nicht** `answer_revision`, `review_status`, `verified_at`, `verified_by` oder `review_due_at`.
- Der Event-Trigger schreibt den Verlauf mit den neuen Gesetzes-IDs und einem Snapshot aus Titel und Fundstelle.

#### `knowledge_qa_list` – Gesetzesfilter

Die Migration `20261202450000_knowledge_qa_list_law_filter.sql` entfernt die bisherige zehnparametrige Signatur und legt genau eine elfparametrige Variante mit optionalem Parameter am Ende an:

```text
p_law uuid DEFAULT NULL
```

Dadurch existiert je Funktionsname nur eine auflösbare RPC; PostgreSQL und PostgREST können keine mehrdeutige Überladung wählen. `knowledge_qa_counts` und `knowledge_qa_topic_counts` erhalten denselben optionalen Parameter.

- Ein fremdes oder unbekanntes Gesetz wird mit `42501` abgewiesen; die Antwort unterscheidet nicht, ob die ID existiert.
- Der Filter nutzt `EXISTS` auf `knowledge_law_links` mit `superseded_at IS NULL`; mehrere Normen desselben Gesetzes erzeugen keinen doppelten Eintrag.
- Kennzahlen und häufige Themen werden mit demselben Filter berechnet wie die Liste, sodass Tabs, Themenchips und Pagination zusammenpassen.
- Die Suche prüft zusätzlich `laws.title`, `laws.short_title` und `knowledge_law_links.provision_reference` über `to_tsvector('german', …)` und den normalisierten Text. Reine Gesetzestreffer erhalten einen kleinen Zuschlag, Treffer im Wissensinhalt einen deutlich höheren Rang; der unscharfe Titelfallback berücksichtigt Gesetzestitel, Abkürzung und Paragraph.
- Die Rückgabeform bleibt unverändert (`items`, `total_count`, `next_cursor`, `counts`, `topics`). Cursor, Grenzen und Fehlercodes der bisherigen Liste gelten weiter.
- Ungültige `?gesetz=`-Werte werden im URL-State verworfen; ein gültiges, aber fremdes Gesetz führt zu einem Ladefehler statt zu einem Datenleck.

Die Signaturänderung erfordert ein koordiniertes Deployment von Migration und Frontend (siehe Abschnitt 7).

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

`KnowledgeWorkspace` bleibt der einzige Einstieg. Umgesetzt sind:

- ein durchsuchbares Gesetzesfeld (`KnowledgeLawFilter`) neben Status, Zuständigkeit und Sortierung; die Auswahl nutzt `useLaws` und zeigt Titel und Abkürzung;
- bei aktivem Filter `?gesetz=<uuid>` ein sichtbarer Chip „Titel (Abkürzung)“ mit „Gesetzesfilter entfernen“;
- die Liste lädt über `useKnowledgeQuestions` mit `p_law`;
- Themenchips, Tab-Kennzahlen und Pagination verwenden dieselben serverseitigen Filter.

Die bestehenden Ansichten („Antworten“, „Offene Fragen“, „Meine Beiträge“, „Mir zugewiesen“, „Prüfung fällig“) und Filter bleiben unverändert. Der Gesetzesfilter ist orthogonal und wird mit den übrigen Filtern kombiniert. Bei einem Wechsel der Ansicht bleibt der Gesetzesfilter erhalten, solange er gültig ist.

### 6.2 Detailansicht

`KnowledgeQuestionCard` erhält zwischen „Themen“ und „Quellen“ eine Sektion **„Gesetzesgedächtnis“**:

- zugeordnete Einträge als Chips mit Titel und Fundstelle, verlinkt auf den Katalog;
- bei aktiver, nicht archivierter und nicht zusammengeführter Frage sowie `knowledge.write` ein „Gesetz zuordnen“-Picker;
- maximal zehn Einträge, Suche nach Titel/Fundstelle, keine Duplikate;
- „Zuordnung entfernen“ je Chip;
- bei archivierter Frage oder archiviertem Gesetz nur lesende Anzeige mit Hinweis;
- bei fehlender Zuordnung ein ruhiger Leerzustand („Noch keine Rechtsgrundlage zugeordnet“).

Die Sektion verwendet vorhandene `Button`, `Badge`, `Select`, `Input`, `Sheet`- und `Label`-Komponenten sowie die bestehenden CSS-Module. Sie erhält keine eigene visuelle Sprache.

**Umsetzungsstand:** Die Karte heißt „Gesetzesbezüge“ und steht in der Wissensdetailansicht unter „Quellen“. Sie zeigt Gesetzestitel, Abkürzung, optionale Normangabe, optionalen Rechtsstand und einen Link zur Gesetzesakte. Bei `knowledge.write` bietet sie eine durchsuchbare Gesetzesauswahl, ein Freitextfeld für die Norm und ein optionales Datumsfeld; der Rechtsstand wird nie automatisch auf den aktuellen Tag gesetzt. Bearbeiten und Entfernen laufen über die bestehenden RPCs mit der aktuellen Frage-Revision, sodass Konflikte als Revisionsfehler sichtbar bleiben. Die Karte ist auf 100 Bezüge je Wissenseintrag begrenzt.

Das Entfernen arbeitet ausschließlich über die stabile Link-ID (`p_link`) und bleibt deshalb auch dann möglich, wenn der eingebettete Rechtsakt in der Datenantwort fehlt („Gesetz nicht verfügbar“). Anlegen und Bearbeiten bleiben an den verfügbaren Rechtsakt gebunden; übernommene Bezüge (`superseded_at`) bleiben nur im Verlauf lesbar und sind nicht entfernbar. Eine fehlende Norm oder ein fehlender Rechtsakt darf den berechtigten Löschweg also nicht sperren, und der Löschweg verändert ausschließlich die adressierte Zuordnung.

Mit `20261202850000_knowledge_law_link_provisions.sql` ergänzen optionale Spalten `legal_provision_id` und `legal_provision_version_id` die Junction. Die bisherigen Felder `provision_reference` und `legal_as_of` bleiben unverändert und werden weder gelöscht noch aus strukturierten IDs abgeleitet. Ein Bezug kann das Gesetz insgesamt, eine dauerhafte Norm oder ausdrücklich eine konkrete historische Normfassung meinen. Der Dialog `LegalProvisionPicker` nutzt den Normbaum der gewählten Fassung und schreibt ausschließlich `provision_id` als Identität; Labels und Nummern sind nur Anzeige. Eine Fassung wird nur nach ausdrücklicher Auswahl oder als erste veröffentlichte Fassung angeboten. Ein eindeutiger Treffer aus dem bisherigen Freitext wird lediglich als Vorschlag mit der Schaltfläche „Norm bestätigen“ angezeigt; mehrdeutige Treffer werden nicht aufgelöst. Der Server prüft bei jedem Schreibweg Mandant, Gesetz, `legal_act_id`, Norm, veröffentlichte Normfassung und die Zusammengehörigkeit von Norm und Fassung. Ein Wechsel von `laws.legal_act_id` ist gesperrt, solange strukturierte Bezüge bestehen. Merge und Restore kopieren die bestätigten IDs unverändert; historische Fassungen werden nicht automatisch auf neuere umgeschrieben. Automatisch erkannte Textübereinstimmungen bleiben reine Bestätigungsvorschläge.

### 6.2a Gesetzesdetail

Jedes Gesetz ist unter `/wissen/gesetze/<id>` direkt erreichbar und wird aus dem Gesetzeskatalog sowie aus den Gesetzesbezügen der Wissensdetailansicht verlinkt. Die Ansicht zeigt Titel, Abkürzung, Geltungsbereich, amtlichen Gesetzestext-Link und Beschreibung; bei `knowledge.manage` kann der aktive Katalogdatensatz über den bestehenden `LawEditDialog` bearbeitet werden.

Der Dialog kann die Akte optional mit einer öffentlichen Rechtsvorschrift aus `legal_acts` verbinden. Die Auswahl durchsucht Titel, Kurzbezeichnung, amtliche Abkürzung und Rechtsgebiet. Ähnliche Treffer sind unverbindliche Vorschläge und werden erst durch einen Klick übernommen; eine bereits im Büro verwendete Vorschrift ist gesperrt. Ein partieller Unique-Index verhindert doppelte Zuordnungen, und `law_legal_act_link_events` protokolliert Anlage, Wechsel und Entfernen append-only. Die öffentliche Vorschrift bleibt unabhängig; Wissensbezüge und PARLIS-Verknüpfungen bleiben unverändert. Details: [law-legal-act-link.md](law-legal-act-link.md).

Der Reiter „Gesetzestext“ öffnet den digitalen Reader für veröffentlichte Fassungen. Er zeigt Fassungsart, Gültigkeitszeitraum, amtliche Fundstelle, Quellenlink, Verifizierung und Vollständigkeit, ein hierarchisches Inhaltsverzeichnis und den verfügbaren Wortlaut der ausgewählten Norm. Unter dem Normtext zeigt `LawProvisionKnowledge` das sichtbare Fachwissen zur Norm, getrennt nach ausgewählter Fassung, anderen Fassungen und ohne eindeutigen Fassungsbezug. Gebündelte Zähler je Norm weisen sichtbare Wissenseinträge und offene Fragen aus, ohne eine Abfrage pro Inhaltsverzeichniseintrag. An der ausgewählten Norm stehen für `knowledge.write` „Wissensfrage stellen“ und „Bestehendes Wissen zuordnen“ bereit; beide übernehmen Gesetzesakte, dauerhafte Norm und konkrete Fassung, bei einer abgeschlossenen historischen Fassung zusätzlich deren Gültigkeitsbeginn als Rechtsstand. „Zugeordnetes Wissen öffnen“ springt zum vorhandenen Wissensbereich. Die Suche arbeitet auf der geladenen Fassung. Gesetz, Fassung und Norm sind über `reiter=gesetzestext`, `fassung` und `norm` direkt teilbar. Fehlende oder unveröffentlichte Fassungen werden nicht durch eine andere Fassung ersetzt, ohne dass der Unterschied sichtbar wird. Die Anzeige ist ausdrücklich eine digitale Lesefassung und keine rechtsverbindliche Verkündung. Ein Stichtag wählt ausschließlich die an diesem Tag gültige veröffentlichte Fassung; fehlt sie, wird keine Ersatzfassung konstruiert. Bereits verkündete zukünftige Fassungen sind sichtbar. Zwei Fassungen können über eine bestätigte Normidentität (`provision_id`) verglichen werden; der Vergleich unterscheidet inhaltliche Änderungen, Einfügungen, Aufhebungen, Umnummerierungen, reine Formatänderungen und unklare Datenlagen und hebt Textstellen wortgenau hervor. Details: [law-text-reader.md](law-text-reader.md).

Die Kennzahlen werden zusammen mit der Wissensliste serverseitig aus denselben RLS-sichtbaren Zeilen gebildet: sichtbare Wissenseinträge, offene Fragen, fachlich aktuell geprüfte Antworten und prüfungsbedürftige Antworten. `Aktuell geprüft` bezeichnet ausschließlich die fachliche Prüfung der Wissensantwort (`review_status`/`review_due_at`), nicht einen verifizierten aktuellen Rechtsstand. Der an jedem Gesetzesbezug angezeigte Rechtsstand ist ein hinterlegtes Datum; fehlt er, wird er ausdrücklich als „nicht hinterlegt“ angezeigt. Die Ansicht ist keine Bestätigung der aktuellen Gesetzeslage und keine Volltext- oder PARLIS-Integration.

Die Liste lässt sich serverseitig nach „Alle Normen“, „Allgemeiner Gesetzesbezug ohne Paragraph“, einer vorhandenen Paragraph-/Normangabe und nach Wissensstatus filtern. Pagination, Lade-, Fehler- und Leerzustände sind vorhanden; ein Klick auf einen Eintrag öffnet den ursprünglichen Wissenseintrag über `knowledgeQuestionPath`, keine Kopie. Die Ansicht verwendet die vorhandenen Wissenszeilen und CSS-Variablen, damit Dark Mode und mobile Darstellung mit dem Wissensbereich übereinstimmen.

Für aktive Gesetze und `knowledge.write` bieten Detailansicht und digitaler Reader dieselben zwei Schreibaktionen. Im Reader werden Gesetzesakte, dauerhafte Norm und konkrete Fassung vorausgewählt; ein Wechsel der gelesenen Fassung verändert keine bestehenden Wissensbezüge. „Wissensfrage stellen“ öffnet den bestehenden `AskQuestionDialog`. Der RPC `knowledge_qa_create_question_with_law` legt Frage und Normverknüpfung in einer Transaktion an, prüft `knowledge.write`, die Zuständigkeit im Büro, das aktive Gesetz und die strukturierte Normkette; ein ungültiger Norm- oder Fassungsbezug rollt auch die Frage zurück. Die Frage bleibt eine offene Frage, eine Antwort entsteht ausschließlich über die bestehende Wissenslogik. „Bestehendes Wissen zuordnen“ öffnet einen durchsuchbaren Auswahl-Dialog über die sichtbaren, aktiven Wissenseinträge – beantwortet oder offen. Die Auswahl wird über `knowledge_law_link_assign_many` atomar zugeordnet; identische Norm-/Rechtsstand-Kombinationen sowie archivierte, zusammengeführte oder nicht sichtbare Einträge werden übersprungen. Beide Aktionen sind auf aktive Gesetze begrenzt und geben den Fokus nach dem Schließen zurück.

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

Der ursprüngliche Analysestand hatte 23 Migrationen unter `supabase/migrations/`. Der tatsächliche Stand umfasst 73 Migrationen; die letzte Gesetzesmigration ist:

```text
20261202460000_law_proceedings.sql
```

Die fünf ursprünglichen Gesetzesmigrationen sind `20261202360000_laws_catalog.sql`, `20261202370000_knowledge_law_links.sql`, `20261202380000_laws_read_api.sql`, `20261202390000_law_detail.sql` und `20261202400000_law_detail_actions.sql`; der vollständige Integrationsselbsttest folgt in `20261202410000_legislative_memory_selftest.sql`. `20261202440000_knowledge_law_link_lifecycle.sql` ergänzt den Lebenszyklus: offene Fragen, Übernahme und Ablösung beim Zusammenführen, Wiederherstellung ohne Wissensverlust und das atomare Zuordnungslimit.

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

Im `p_action = 'merge'`-Zweig von `knowledge_qa_manage` (umgesetzt in `20261202440000_knowledge_law_link_lifecycle.sql`):

- Quell- und Zielfrage sind bereits gesperrt; Themen- und Zuordnungsregeln laufen in derselben Transaktion.
- Vor jeder Änderung wird geprüft, ob die Zielfrage nach der Deduplizierung höchstens 100 aktive Zuordnungen hätte. Andernfalls bricht der Aufruf mit `22023` ab; Quellfrage, Zielzuordnungen und Themen bleiben unverändert.
- Fehlende Verknüpfungen der Quellfrage werden als Kopie mit `transferred_from_link_id` auf die Zielfrage eingefügt. Besteht dort bereits dieselbe Kombination aus Gesetz, Norm und Rechtsstand, wird sie nicht dupliziert; die Quellzeile verweist auf die bestehende Zielzeile.
- Die Quellzeilen werden **nicht gelöscht**, sondern mit `superseded_at` und `superseded_by_link_id` abgelöst. Damit bleiben die historischen Zuordnungen des Quelleintrags samt Zielbezug nachvollziehbar; die Gesetzesakte filtert archivierte Fragen weiterhin aus, sodass keine Doppelzählung entsteht.
- Wurden Zuordnungen übertragen, erhält die Zielfrage genau eine Revisionserhöhung und ein `law_links_transferred`-Ereignis. `answer_revision`, Prüfstatus und Prüffristen bleiben unverändert.
- Die Quellfrage wird wie bisher archiviert, erhält `merged_into` und ein `question_merged`-Ereignis, dessen Snapshot die abgelösten Zuordnungen enthält.

Beim `p_action = 'restore'` einer zusammengeführten Frage:

- Die Quellzeilen verlieren `superseded_at`/`superseded_by_link_id` und sind wieder aktive Zuordnungen der Quellfrage.
- Eine vom Zusammenführen erzeugte Kopie (`transferred_from_link_id` zeigt auf die Quellzeile) wird nur entfernt, wenn sie noch auf der direkten Zielfrage liegt, dieselben Werte trägt und die Zielfrage nicht archiviert ist. Die Zielfrage erhält dafür eine Revision und ein `law_links_restored`-Ereignis.
- Bearbeitete Kopien bleiben auf der Zielfrage; die Quellzuordnung wird zusätzlich wieder aktiv. Kopien auf archivierten Zwischenzielen bleiben unangetastet. In beiden Fällen geht keine Zuordnung verloren.
- Archivierung ohne Zusammenführung ändert keine Zuordnung; die Wiederherstellung lässt sie unverändert.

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
| `link-lifecycle` | workflow | Aktive Frage – auch unbeantwortet – zuordnen, Ereignis `law_link_created`/`_updated`/`_removed`, Revision erhöhen und Zuordnung aufheben |
| `link-merge-restore` | workflow | Zusammenführen, Wiederherstellen und das 100er-Limit prüfen |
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
- `npm run check:supabase-rpc-types` ist grün: `create_preparation_followup` und `get_latest_employee_meetings` sind mit `20261203140000_restore_preparation_and_employee_meeting_rpcs.sql` wieder in der aktiven Migration und in `types.ts` abgebildet; `legislative_memory_selftest` ist typisiert.
- `npm run check:selftest-coverage` meldet bestehende veraltete Schema-/Coverage-Dateien und unzugeordnete Tabellen außerhalb dieses Auftrags; die Gesetzestabellen sind durch `laws-catalog`, `laws-links` und `legislative-memory` abgedeckt.

Nicht ausgeführt: ein echter Lauf im angemeldeten Selbsttest-Center, ein Browser-Klicktest der Gesetzesakte, echte Mehrbenutzer-Gleichzeitigkeit sowie eine visuelle Prüfung von Mobile und Dark Mode. Die Vorschau antwortet ohne Anmeldung nur mit der Zugriffsschicht; ein belastbarer visueller Nachweis ist in dieser Umgebung nicht möglich.

Abweichungen vom ursprünglichen Zielbild: Die Tabellen heißen `laws` und `knowledge_law_links`; die Gesetzesakte ist die eigene Route `/wissen/gesetze/:lawId`, nicht `?gesetz=`. Die Sammelzuordnung bis 50 Einträge und die atomare Frage aus der Akte sind umgesetzt. Der Funktionskatalog führt diese Arbeit unter den bestehenden IDs `knowledge.laws-catalog` und `knowledge.law-links`, nicht unter einer neuen ID `knowledge.legislative-memory`.

### 8.7 Nachtrag: Zuordnungslebenszyklus am 2. Dezember 2026

Umgesetzt in `20261202440000_knowledge_law_link_lifecycle.sql`. Ausgeführt und bestanden:

- `node scripts/test-knowledge-law-links.mjs`: Migrationen 36–41 und die neue Lebenszyklus-Migration in PGlite. Geprüft sind Zuordnungen an unbeantworteten aktiven Fragen, gesperrte Änderungen an archivierten Fragen, Archivierung/Wiederherstellung ohne Verlust, Zusammenführen mit Deduplizierung und erhaltenen Quellzeilen (`superseded_at`, `superseded_by_link_id`, `transferred_from_link_id`), Wiederherstellen (unveränderte Kopie entfernt, bearbeitete Kopie bleibt, bestehende Zielzuordnung bleibt) und der atomare Abbruch über 100 Bezüge ohne Teilzustand.
- `npm run test:laws:db` und `npm run test:knowledge:db`: bestehende Katalog-, Wissens- und Merge-Abläufe weiterhin bestanden.
- `node scripts/check-migration-history.mjs`: 71 Migrationen, keine Duplikate.
- `npm run test:selftest`: 141 von 141 Tests bestanden, einschließlich der Schritte `link-lifecycle` und `link-merge-restore` im Szenario `laws-links`.
- `npx vitest run src/features/knowledge`: 76 Tests in 14 Dateien bestanden, darunter die neuen Panel-Tests für offene Fragen und übernommene Bezüge.
- `npm run typecheck:selftest`: bestanden. `npm run typecheck:knowledge` endet weiterhin mit den vorbestehenden Typfehlern in `useKnowledgeDocumentTopics.tsx` und `useTopics.tsx`; in den geänderten Knowledge-Dateien gibt es keine Fehler.
- `npm run check:selftest-coverage`, `npm run check:feature-catalog`, `npm run audit:feature-catalog` und `npm run test:feature-catalog` (111 Tests): bestanden; die generierten Coverage-, Katalog- und Puls-Dateien wurden aktualisiert.
- Gezieltes ESLint für die geänderten Knowledge- und Szenario-Dateien: bestanden.

Nicht ausgeführt: ein echter Browser-Klicktest der Wissensdetailansicht, ein Lauf im angemeldeten Selbsttest-Center, echte parallele Schreibvorgänge und eine visuelle Prüfung von Mobile und Dark Mode.

### 8.8 Nachtrag: PARLIS-Vorgangszuordnungen am 2. Dezember 2026

Umgesetzt in `20261202460000_law_proceedings.sql` und als Reiter der Gesetzesakte mit `20261202470000_law_proceeding_list.sql`. Die Junction-Tabelle `law_proceedings` verbindet ein Gesetz des Mandanten mit einem importierten PARLIS-Vorgang und speichert ausschließlich Verweise und fachliche Angaben:

- `id`, `tenant_id`, `law_id`, `legislature`, `vorgangs_id`, `relation_type`, optionaler `provision_reference` und `note`, `created_by`/`updated_by`, `created_at`/`updated_at` sowie `revision`.
- Zusammengesetzter Fremdschlüssel `(tenant_id, law_id)` auf `laws(tenant_id, id)` und `(legislature, vorgangs_id)` auf den Primärschlüssel von `parlis_proceedings`. PARLIS-Titel, Drucksachen und Texte werden weder kopiert noch verändert; die Zuordnung liest sie ausschließlich.
- Beziehungstypen: `gesetzentwurf`, `aenderungsantrag`, `parlamentarische_anfrage`, `antrag`, `stellungnahme`, `umsetzung_evaluation`, `sonstiger_bezug`. Die Einordnung ist fachlich und behauptet keinen amtlichen Verfahrensstatus.
- Eindeutigkeit je `(tenant_id, law_id, legislature, vorgangs_id, relation_type)`; `provision_reference` und `note` sind beschreibende Angaben dieser Zuordnung. Gesetz und Vorgang sind die Identität; eine andere Zuordnung wird entfernt und neu angelegt.
- RLS: Lesen nur mit aktiver Büromitgliedschaft (`knowledge_qa_can_access`). Schreiben ausschließlich über `law_proceeding_link_create` (prüft `knowledge.write`, Mandant, Gesetz, Wahlperiode und Vorgang), `law_proceeding_link_update` und `law_proceeding_link_remove` (beide mit `PT409` bei veralteter Revision). Direkte INSERT/UPDATE/DELETE-Rechte für `authenticated` sind entzogen.
- Archivierte Gesetze behalten alle Zuordnungen; neue Zuordnungen werden mit `22023` abgewiesen, bestehende bleiben bearbeitbar und entfernbar. Ein unbekannter Vorgang oder eine falsche Wahlperiode liefert `23503`, ein Duplikat `23505`.
- `law_proceeding_events` ist eine append-only-Historie, die ein Trigger bei Anlage, Änderung und Entfernung mit Akteur, Revision und vollständigem Snapshot schreibt. Clients lesen sie nur; sie bleibt nach dem Entfernen einer Zuordnung erhalten. Die PARLIS-Fremdschlüssel wirken mit `ON DELETE CASCADE`, damit ein neu importierter Vorgangsbestand keine verwaisten Zuordnungen hinterlässt; die Historie dokumentiert die Entfernung.
- Typisierte Datenzugriffe liegen in `src/features/knowledge/laws/proceedings.ts` (Modell, sieben Einordnungen, Validierung, RPC-Nutzlasten sowie Reiter-, Filter- und URL-Helfer) und `proceedingsHooks.ts` (`useLawProceedingPage` über `law_proceeding_list` mit Infinite Query, begrenzter Verlauf, Schreib-Mutationen).

Die Vorgangsliste der Gesetzesakte nutzt die Listen-RPC `law_proceeding_list(p_tenant, p_law, p_legislature, p_relation_type, p_limit, p_offset)`. Sie prüft die Leseberechtigung, weist fremde und unbekannte Gesetze mit `42501` sowie ungültige Filter mit `22023` ab, begrenzt `p_limit` auf 1–50 und liefert je Seite `items`, `total_count` (gefiltert), `visible_count` (alle sichtbaren Zuordnungen) sowie `legislature_counts` und `relation_counts` aus den sichtbaren Zeilen. Jedes Item enthält die Zuordnung und die unveränderten PARLIS-Kopfdaten (Titel, Drucksache, Vorgangstyp, Datum, Urheber, Ressort, Deskriptoren, sichere Landtag-Dokument-URL, Unterzeichner).

Von der PARLIS-Seite aus zeigt `src/features/knowledge/laws/components/LawProceedingLinks.tsx` unter jeder Dokumentkarte die internen Gesetzesbezüge des eigenen Büros kompakt (Gesetz, Einordnung, Norm, Anmerkung, Archivhinweis) und verlinkt sie in die gefilterte Gesetzesakte (`?reiter=vorgaenge&wahlperiode=…&beziehung=…#vorgang-<link-id>`). Jeder bestehende Bezug bietet zusätzlich „Bearbeiten“ und „Entfernen“; beide Aktionen sind nur mit `knowledge.write` sichtbar und öffnen dieselben revisionssicheren Dialoge wie die Gesetzesakte. Die Aktion „Gesetz zuordnen“ öffnet `LawProceedingLawAssignDialog.tsx`: Sie durchsucht den eigenen Gesetzeskatalog, erlaubt die Auswahl mehrerer Gesetze mit einer gemeinsamen fachlichen Einordnung, optionaler Paragraphenreferenz und interner Anmerkung, sperrt bereits vorhandene identische Einordnungen je Gesetz und legt die Bezüge ausschließlich nach ausdrücklichem Klick über `law_proceeding_link_create` an. Teilfehler werden je Gesetz gemeldet; es gibt keine automatische Zuordnung. Die Bezüge lädt `law_proceeding_targets` aus `20261202480000_law_proceeding_targets.sql` für Blöcke von bis zu 100 sichtbaren Vorgängen in einem Aufruf (Serverlimit 200, Index `law_proceedings_target_lookup_idx`), sodass lange PARLIS-Listen keine Abfrage je Karte erzeugen. Der RPC prüft die aktive Mitgliedschaft im Mandanten, liefert nur Gesetzeskopfdaten und Zuordnungen des eigenen Büros und validiert Ziele mit `22023`; öffentliche PARLIS-Daten werden nicht verändert.

Die Oberfläche `src/features/knowledge/laws/components/LawProceedingsPanel.tsx` zeigt die Liste mit `DocumentCard` (Detailansicht und Originaldokument über die bestehende PARLIS-Komponente `ProceedingDetails`), Beziehungs- und Wahlperioden-Badges, Normbezug und interner Anmerkung. Filter für Wahlperiode und Beziehungstyp stehen in der URL (`?wahlperiode=`, `?beziehung=`), werden beim Laden validiert und mit `total_count`/`visible_count` angezeigt; „Mehr laden“ nutzt `hasNextPage`. Der Reiter „Fachwissen“ enthält unverändert Kennzahlen, Norm-/Statusfilter, die Wissensliste und die bisherigen Aktionen; `?reiter=vorgaenge` öffnet den zweiten Reiter direkt, der erst dann die Liste lädt. Die Aktion „Parlamentarischen Vorgang zuordnen“ ist nur mit `knowledge.write` und bei nicht archiviertem Gesetz sichtbar; der Dialog `LawProceedingAssignDialog.tsx` sucht über die vorhandene PARLIS-Seite (`loadPage`/`parlis_page`), erlaubt die manuelle Eingabe einer Vorgangs-ID, verlangt eine fachliche Beziehung und ordnet ausschließlich nach ausdrücklichem Klick zu. Eine automatische Zuordnung oder die Übernahme einer Regierungsantwort als geprüftes Fraktionswissen findet nicht statt.

Bestehende Zuordnungen lassen sich sowohl im Reiter als auch direkt an den Bezügen der PARLIS-Ansicht über „Bearbeiten“ und „Entfernen“ pflegen; beide Aktionen sind nur mit `knowledge.write` sichtbar und bleiben auch bei einem archivierten Gesetz verfügbar, weil die RPCs dort bestehende Zuordnungen weiterhin ändern und entfernen dürfen. Der Dialog `LawProceedingEditDialog.tsx` übernimmt Beziehungstyp, Normbezug und interne Anmerkung in ein vorausgefülltes Formular. Gesetz, Vorgang und Wahlperiode werden nur angezeigt und bleiben die unveränderliche Identität; gespeichert wird ausschließlich über `law_proceeding_link_update` mit der erwarteten Revision. Der Dialog `LawProceedingRemoveDialog.tsx` nennt Vorgangstitel, Drucksache, Wahlperiode und fachliche Einordnung und entfernt die Zuordnung erst nach ausdrücklicher Bestätigung über `law_proceeding_link_remove`, ebenfalls mit erwarteter Revision. Bei einer veralteten Revision (`PT409`) schließt sich der jeweilige Dialog, die Liste wird neu geladen und eine Meldung bittet darum, die Aktion mit dem aktualisierten Stand erneut zu öffnen; ein Wiederholen mit der alten Revision wird so vermieden. PARLIS-Originaldaten werden nicht verändert, und der append-only-Verlauf bleibt nach dem Entfernen erhalten.

Ausgeführt und bestanden:

- `npm run test:law-proceedings:db`: PGlite mit den Migrationen `20261202360000_laws_catalog.sql`, `20261202460000_law_proceedings.sql`, `20261202470000_law_proceeding_list.sql` und `20261202480000_law_proceeding_targets.sql`; geprüft sind Mandanten-RLS (auch inaktive Mitgliedschaft und anon), verbotene Direktschreibpfade, zusammengesetzte Fremdschlüssel, Duplikate, ungültige Einordnungen, unbekannte Vorgänge, Revisionen, Verlauf, Archivierung, unveränderte PARLIS-Daten, eindeutige RPC-Signaturen und der zurückgerollte Server-Selbsttest. Für `law_proceeding_list` kommen Filter nach Wahlperiode und Beziehungstyp, Kennzahlen, Limitbegrenzung 1–50, Pagination, leere Folgeseiten, sichere Dokument-URLs, deduplizierte Unterzeichner sowie `42501` für fremde/unbekannte Gesetze und inaktive Mitgliedschaften hinzu. Für `law_proceeding_targets` sind gebündelte Bezüge mehrerer Vorgänge, Duplikatfreiheit, Gesetzeskopfdaten, archivierte Gesetze, leere Treffer, `22023` für ungültige Ziele/mehr als 200 Ziele, der Lookup-Index sowie die Mandantentrennung geprüft.
- `npx vitest run src/features/knowledge src/features/selftest src/features/parlis`: 434 Tests in 79 Dateien, darunter die Law-Tests (Reiter-/URL-Regeln, Listen- und Ziel-RPC, Chronik, Panels, Gesetzesbezug-Block, Zuordnungs-, Bearbeiten- und Entfernen-Dialoge) sowie der PARLIS-Integrationstest für gebündelte Bezüge und die Aktion. Die neuen Dialogtests prüfen vorausgefüllte Werte, Revisionsübergabe, das Leeren optionaler Angaben, Erfolgsrückmeldung und die verständliche Behandlung von `PT409`; der Panel-Test prüft Sichtbarkeit nach Schreibrecht, Öffnen beider Dialoge und die Erfolgsmeldungen. Der zusätzliche Integrationstest führt den echten Panel-zu-Dialog-Pfad für eine archivierte Zuordnung aus und prüft Bearbeiten, Entfernen sowie das Neuladen nach einem Revisionskonflikt. Der Panel-Test deckt außerdem das Entfernen eines Bezugs ohne eingebetteten Rechtsakt über die stabile Link-ID ab und stellt sicher, dass genau diese Zuordnung und keine zweite adressiert wird.
- `node scripts/check-migration-history.mjs`: 77 Migrationen, keine Duplikate (nach dem Zusammenführen mit `20261202430000_private_calendar_appointments.sql`).
- `npm run check:selftest-coverage`, `npm run check:feature-catalog`, `npm run audit:feature-catalog` und `npm run test:feature-catalog`: bestanden; die generierten Dateien wurden mit `npm run update:selftest-coverage` und `npm run update:feature-catalog` aktualisiert.
- `npm run typecheck:selftest`, `npm run lint:knowledge`, gezieltes ESLint für die PARLIS-Dateien, `npm run check:tenant-scope`, `npm run check:supabase-rpc-types` und `npm run check:selftest-coverage`: bestanden. Der volle App-Typecheck (`tsconfig.app.json`) ist ohne Fehler.
- `npm run typecheck:knowledge`: 6 vorbestehende Fehler in `useKnowledgeData.ts`, `useKnowledgeDocumentTopics.tsx` und `useTopics.tsx` (fehlendes `tenant_id`); keine Fehler in den geänderten Law-Dateien.

Nicht ausgeführt: ein Browserpfad, ein Lauf im angemeldeten Selbsttest-Center, echte parallele Schreibvorgänge sowie ein Import- oder Re-Import-Lauf der PARLIS-Daten. Die mobile und visuelle Darstellung der Reiter, der kompakten Bezüge und beider Dialoge wurde nicht im Browser geprüft; Zuordnung, Bearbeiten und Entfernen aus PARLIS wurden über Komponenten- und Integrationstests abgesichert, aber nicht durch einen Klick im laufenden Browser verifiziert.

### 8.9 Nachtrag: Chronik der Gesetzesakte am 2. Dezember 2026

Die Chronik ist der dritte Reiter der Gesetzesakte (`?reiter=chronik`) und führt zwei Informationsarten aus den bestehenden Daten zusammen, ohne eine eigene Timeline-Tabelle anzulegen:

- **Öffentlich:** die dem Gesetz zugeordneten PARLIS-Vorgänge aus `law_proceedings` mit den unveränderten Kopfdaten aus `parlis_proceedings`.
- **Intern:** die zugeordneten Wissenseinträge aus `knowledge_law_links`/`knowledge_questions` sowie ausgewählte fachlich relevante Ereignisse aus `knowledge_question_events` (`verified`, `review_requested`, `law_link_updated`). Das bloße Anlegen eines Gesetzesbezugs erscheint nicht: Es belegt keine Rechtsentwicklung und erzeugte je verknüpfter Frage einen zusätzlichen Eintrag mit bloßem Erfassungsdatum; eine spätere Änderung des Bezugs (Norm, Rechtsstand) bleibt als Rechtsentwicklung sichtbar (Migration `20261204000700_law_chronology_without_link_created_events.sql`). Bei mehreren Bezügen derselben Frage zur selben Akte nennt ein `law_link_updated`-Ereignis bewusst keine Norm und keinen Rechtsstand, weil das Ereignis auf die Frage bezogen ist und keinen einzelnen Link identifiziert; eine womöglich falsche Norm wäre schlechter als keine (Migration `20261204001000_law_chronology_ambiguous_provision.sql`). Antwortänderungen sind bereits durch den Wissenseintrag selbst vertreten.

Die Read-RPC `law_chronology(p_tenant, p_law, p_kind, p_from, p_to, p_provision, p_limit, p_offset)` aus `20261202490000_law_chronology.sql` vereinigt die Quellen per `UNION ALL`, prüft die aktive Büromitgliedschaft und das Gesetz des Mandanten (`42501`), validiert Art, Zeitraum und Paragraphenbezug (`22023`) und begrenzt `p_limit` auf 1–50. Sie liefert `items` und `total_count`; sortiert wird serverseitig absteigend nach Ereignisdatum (undeterminierte Einträge ans Ende), nicht nach dem Erfassungsdatum. Filter und Pagination laufen vollständig in der Datenbank.

Datumsmodell je Eintrag:

| Feld | Bedeutung |
| --- | --- |
| `event_at`/`event_date` | tatsächliches Ereignis- bzw. Dokumentationsdatum; bei PARLIS das Vorgangsdatum, bei Wissen der Antwortzeitpunkt, bei Ereignissen der Zeitpunkt des Ereignisses |
| `knowledge_as_of` | dokumentierter Wissensstand (`answer_updated_at`, sonst `answered_at`) |
| `legal_as_of` | Rechtsstand der Gesetzeszuordnung aus `knowledge_law_links.legal_as_of`, bei Ereignissen aus dem Snapshot |
| `recorded_at` | technisches Erfassungsdatum des Quellobjekts |

Wahlperioden werden ausschließlich aus dem expliziten `law_proceedings.legislature` übernommen. Interne Einträge tragen keine Wahlperiode; sie werden nie aus ihrem Erfassungs- oder Antwortdatum einer Wahlperiode zugeordnet. Das ist auch der Grund, warum ein später erfasster historischer Sachverhalt im Ereignisjahr bleibt und nicht im Erfassungsjahr erscheint. Noch unbeantwortete Wissensfragen haben kein Dokumentationsdatum; sie erscheinen ohne Ereignisdatum am Ende der Chronik, ihr technisches Erfassungsdatum bleibt separat sichtbar.

Die Oberfläche `LawChronologyPanel.tsx` gruppiert nach Jahren, zeigt vorhandene Wahlperioden in der Jahresüberschrift und unterscheidet öffentliche Vorgänge (Landmarken-Badge, Primärfarbe, Originaldokument-Link), internes Wissen (Notiz-Badge, Warmfarbe, Link `/wissen?frage=…`) und Wissensereignisse (grauer Akzent). Filter für Informationsart, Zeitraum und Paragraphenbezug stehen in der URL (`?chronik_art=`, `?chronik_von=`, `?chronik_bis=`, `?chronik_norm=`); ungültige Werte und umgekehrte Zeiträume werden verworfen. Die Liste lädt mit „Mehr laden“ weitere Seiten nach. Die reinen Helfer liegen in `chronology.ts`, die Abfrage in `chronologyHooks.ts`.

Ausgeführt und bestanden:

- `node scripts/test-law-proceedings.mjs`: Die PGlite-Prüfung lädt zusätzlich `20261202490000_law_chronology.sql` und minimale Wissensquellen. Geprüft sind die Zusammenführung beider Informationsarten, die Trennung von Ereignis-, Wissensstand-, Rechtsstand- und Erfassungsdatum, die Sortierung, die Jahreszuordnung eines spät erfassten historischen Sachverhalts, Filter nach Art/Zeitraum/Norm, Pagination und Limitbegrenzung, fehlende Wahlperioden bei internem Wissen, `22023` für ungültige Filter, `42501` für fremde Gesetze und Mandanten, die anon-Sperre sowie die eindeutige RPC-Signatur.
- `npx vitest run src/features/knowledge src/features/selftest src/features/parlis`: 249 Tests in 51 Dateien. Die Chronik-Tests unter `src/features/knowledge/laws` decken Filter-/Datumsregeln, Gruppierung, den Infinite-Query-Hook, die Komponente und den dritten Reiter samt URL-State ab; die Runner- und Historien-Tests prüfen die Skip-Semantik und dass ein blockierter Lauf mit übersprungenem Schritt nicht als bestanden gespeichert wird.
- `npm run typecheck:selftest`, der App-Typecheck (`tsconfig.app.json`), `npm run lint:knowledge`, `npm run check:tenant-scope`, `npm run check:supabase-rpc-types`, `npm run check:selftest-coverage`, `npm run check:feature-catalog`, `npm run audit:feature-catalog` und `npm run test:feature-catalog`: bestanden; die generierten Dateien wurden mit `npm run update:selftest-coverage` und `npm run update:feature-catalog` aktualisiert.

Nicht ausgeführt: ein Browser-Klicktest der Chronik, eine visuelle Prüfung von Mobile/Dark Mode und ein Lauf im angemeldeten Selbsttest-Center. Die Darstellung wurde nur über Komponententests, nicht im gerenderten Browser geprüft.

### 8.10 Integrations- und Sicherheitsprüfung der erweiterten Gesetzesakte am 2. Dezember 2026

Geprüft wurde der vorhandene Stand aus Gesetzeskatalog, Wissensbezügen, PARLIS-Zuordnungen und Chronik. Es wurden keine neuen Funktionen ergänzt. Die Prüfung kombiniert PGlite-Datenbanktests, Vitest-Komponenten-/Regeltests, statische Zugriffsprüfungen und einen Browseraufruf ohne Anmeldung. Ein angemeldeter Browserlauf und ein echter Lauf des Selbsttest-Centers waren ohne Testkonto nicht möglich; sie werden unten ausdrücklich als nicht ausgeführt geführt und nicht als bestandene Geschäftsprozesse gewertet.

#### Prüfmatrix

| Prüfpunkt | Ausgeführte Prüfung | Ergebnis |
| --- | --- | --- |
| Gesetzesbezüge offener Wissensfragen | `test:law-links:db`: Zuordnen an unbeantworteten aktiven Fragen, Ereignisse, Revision, Aufheben; `laws-links`/`link-lifecycle`; Vitest für den Gesetzesbezug-Block | bestanden (Datenbank/Logik) |
| Zusammenführen und Wiederherstellen | `test:law-links:db`: Deduplizierung, erhaltene Quellzeilen (`superseded_at`, `superseded_by_link_id`, `transferred_from_link_id`), Wiederherstellen ohne Wissensverlust; Schritt `link-merge-restore` | bestanden (Datenbank/Logik) |
| Gesetzesfilter und Suchrelevanz | `test:law-links:db`: gesetzesgefilterte Wissensliste ohne Duplikate, Lecks oder Pagination-Verschiebung; Vitest für URL-/Filterregeln; `test:knowledge:db`: deutsche FTS-/Rankingregeln | bestanden (Datenbank/Logik) |
| PARLIS-Zuordnung aus der Gesetzesakte | `test:law-proceedings:db`: `law_proceeding_link_create` mit Mandant, Gesetz, Wahlperiode und Vorgang, Duplikatschutz, Revision; Vitest für den Zuordnungsdialog | bestanden (Datenbank/Logik) |
| Gesetzeszuordnung aus PARLIS | `test:law-proceedings:db`: gebündelte `law_proceeding_targets`-Abfrage, Zielvalidierung, nur eigene Gesetze; Vitest für die Aktion und Anzeige | bestanden (Datenbank/Logik) |
| Mehrfachzuordnungen | PGlite: mehrere Gesetze je Vorgang, mehrere Vorgänge je Gesetz, eindeutige Kombination, Sammelgrenzen 50/100, atomarer Abbruch | bestanden (Datenbank/Logik) |
| Historische Chronik über mehrere Wahlperioden | PGlite: neuer Fall `chronology(officeA, lawA2)` mit zwei Vorgängen, Wahlperioden 17 und 18, absteigende Ereignisreihenfolge; Vitest für Gruppierung und URL-State | bestanden (Datenbank/Logik) |
| Öffentlich/intern | PGlite: PARLIS-Vorgänge öffentlich, interne Wissenseinträge ohne abgeleitete Wahlperiode, getrennte Datumsfelder; Vitest für Badge/Quellenlink | bestanden (Datenbank/Logik) |
| Mandantentrennung | Zwei-Büro-RLS in `test:laws:db`, `test:law-links:db`, `test:law-proceedings:db` und `test:knowledge:db`; fremde Gesetze/Vorgänge/Fragen, inaktive Mitgliedschaft und anon abgewiesen; direkte Schreibpfade gesperrt | bestanden (Datenbank/Logik) |
| Archivierungsverhalten | PGlite: archiviertes Gesetz bleibt an bestehenden Zuordnungen lesbar, ist aber nicht neu zuordenbar; archivierte Frage ist schreibgesperrt; Wiederherstellung erhält Zuordnungen | bestanden (Datenbank/Logik) |
| Revisionskonflikte und konkurrierende Änderungen | PGlite: veraltete Revisionen werden sequenziell mit `PT409` abgewiesen; Historie bleibt append-only | bestanden (sequenziell); echte parallele Schreibvorgänge nicht ausgeführt |
| Deep Links und Browser-Navigation | Vitest: Reiter-/Filter-/Chronik-URL-State und Detailnavigation; Browser: Deep Link `/wissen/gesetze/<id>?reiter=chronik&chronik_art=knowledge` leitet ohne Sitzung nach `/auth` und bewahrt Pfad und Query in `redirect` | bestanden (Regeln und Auth-Sperre); angemeldete Navigation nicht ausgeführt |

#### Skip-Semantik: übersprungene Tests gelten nicht als bestanden

Die Prüfung hat eine zentrale Schwäche im Selbsttest-Center bestätigt: Server-Selbsttests meldeten fehlende Voraussetzungen teilweise als `{ ok: true, skipped: "…" }`, und der Runner wertete allein `ok` als grünen Schritt. Damit konnte ein Lauf mit übersprungenen Prüfungen als bestanden erscheinen. Behoben wurde dies zentral, nicht nur für die Law-Szenarien:

- `StepResult` in `src/features/selftest/types.ts` hat das optionale Feld `skipped`.
- `src/features/selftest/runner.ts` setzt einen solchen Schritt auf `skipped`. Ein übersprungener Schritt zählt nicht als `ok`; ein kritischer Skip blockiert die Folgeschritte. Der Gesamtlauf erhält `blocked` mit der Meldung, dass die Prüfung nicht als vollständig bestanden gilt.
- Alle betroffenen Szenarien übernehmen `result.skipped` in `StepResult.skipped` (`laws-links`, `laws-catalog`, `law-proceedings`, `legislative-memory`, `notification-inbox`, `quick-note-lifecycle`, `responsibilities`, `case-item-lifecycle`, `decision-lifecycle`).
- Der System-Puls wertet `blocked` gelb als „Voraussetzung fehlt“ und nicht grün. Die gespeicherte Laufhistorie behält den Status `blocked` und die einzelnen Schritte als `skipped`; der Zähler `failed_steps` zählt weiterhin nur echte Fehler, nicht übersprungene Schritte.
- `src/features/selftest/runner.test.ts` prüft einen kritischen und einen nichtkritischen Skip; `src/features/selftest/history.test.ts` prüft, dass ein blockierter Lauf mit übersprungenem Schritt als `blocked` und `skipped` gespeichert wird und nicht als bestanden erscheint. Die Law-Szenarien haben mit `link-merge-restore` außerdem eine eindeutige zweite Schritt-ID; die frühere doppelte ID `link-lifecycle` ist beseitigt.

Damit ist die Regel dokumentiert und getestet: Grün ist ein Lauf nur, wenn alle Schritte `ok` sind und das Aufräumen erfolgreich war. Ein `blocked`-Lauf ist kein bestandener Geschäftsprozess, auch wenn einzelne Serveroperationen `ok: true` zurückgaben.

#### Ausgeführte Prüfungen (2. Dezember 2026)

- `npm run test:laws:db`: bestanden (Zwei-Mandanten-RLS, Grants, RPC-Identität, Validierung, Duplikatschutz, Revisionen, Archiv/Wiederherstellung, Rollback-Selbsttest).
- `npm run test:law-links:db`: bestanden (mandantensichere FKs, offene Fragen, atomare Anlage, Duplikatschutz, Zusammenführen mit Dedupe und erhaltener Quellhistorie, Wiederherstellen ohne Wissensverlust, 100er-Limit, RLS-Lesen, Revisionen, Audit-Snapshots, gesetzesgefilterte Liste ohne Duplikate/Lecks/Pagination-Verschiebung).
- `npm run test:law-proceedings:db`: bestanden (Mandanten-RLS, zusammengesetzte FKs, berechtigungsgeprüfte Schreib-RPCs, Duplikatschutz, Revisionsprüfungen, append-only Historie, archivierte Gesetze, unveränderte PARLIS-Originale, eindeutige Signaturen, Rollback-Selbsttest; neu: Chronik über zwei Wahlperioden).
- `npm run test:knowledge:db`: bestanden (Zwei-Mandanten-RLS, Rollen, validierte Inhalte, deutsche FTS/Ranking, Revisionen, Prüfungen, unveränderliches Audit, private Storage-Policies, Altdaten).
- `npx vitest run src/features/knowledge src/features/selftest src/features/parlis`: 249 Tests in 51 Dateien bestanden.
- `npm run test:selftest`: 141 Tests in 29 Dateien bestanden.
- `npm run typecheck:selftest` und `npm run typecheck:app-selftest`: bestanden.
- `npx tsc -p tsconfig.app.json --noEmit`: bestanden.
- `npm run lint:knowledge`: bestanden.
- `npm run check:tenant-scope`, `npm run check:supabase-rpc-types`, `npm run check:selftest-coverage`, `npm run check:feature-catalog`, `npm run audit:feature-catalog` und `npm run test:feature-catalog` (111 Tests): bestanden; die generierten Dateien wurden mit `npm run update:selftest-coverage` und `npm run update:feature-catalog` aktualisiert.
- `node scripts/check-migration-history.mjs`: 77 Migrationen, keine Duplikate (nach dem Zusammenführen mit `20261202430000_private_calendar_appointments.sql`).
- Browseraufruf der laufenden Vorschau: Anmeldeseite rendert; der Deep Link auf die Chronik einer Gesetzesakte wird ohne Sitzung nach `/auth?redirect=…` umgeleitet und bewahrt den vollständigen Pfad samt `reiter`/`chronik_art`. Dabei wurden nur die öffentliche Zugriffsschicht und die Weiterleitung geprüft, keine angemeldete Gesetzesakte.

#### Nicht ausgeführte Prüfungen

- **Angemeldeter Browser-Test:** nicht ausgeführt. Es gibt in dieser Umgebung keine Sitzung und keine Zugangsdaten; `E2E_BASE_URL`, `E2E_TENANT_ID`, `E2E_LEAD_EMAIL`, `E2E_LEAD_PASSWORD`, `E2E_STAFF_EMAIL` und `E2E_STAFF_PASSWORD` sind nicht gesetzt, die E2E-Abhängigkeiten sind nicht installiert. Die Anmeldeseite und die Auth-Weiterleitung wurden gesehen, kein Klickpfad durch Gesetzesakte, Zuordnungsdialoge oder Chronik.
- **Echter Lauf des Selbsttest-Centers:** nicht ausgeführt, weil dafür eine angemeldete Sitzung mit Testbüro und Rollen nötig ist. Die Skip-Korrektur ist durch die Runner-Tests und die Szenario-Typprüfung belegt, nicht durch einen Live-Lauf. Die Live-Suite ist ohne `E2E_LIVE=1` und ohne die genannten sechs Variablen als übersprungen ausgewiesen; ein erzwungener Live-Lauf wurde wegen der fehlenden Abhängigkeiten und Zugangsdaten nicht gestartet.
- **Echte parallele Schreibvorgänge:** nicht ausgeführt. Revisionskonflikte wurden sequenziell mit veralteten Revisionen geprüft; zwei gleichzeitig committende Sitzungen wurden nicht simuliert.
- **Visuelle Prüfung:** Mobile, Dark Mode, Fokusführung und die tatsächliche Darstellung der Chronik wurden nicht im Browser geprüft. Die Komponenten- und URL-Tests ersetzen keinen visuellen Nachweis.
- **PARLIS-Import/Re-Import:** nicht ausgeführt; die Zuordnungen wurden gegen vorhandene beziehungsweise im PGlite-Test angelegte Vorgänge geprüft.

#### Grenzen der Aussage

Die bestandenen Datenbank- und Vitest-Prüfungen belegen die Regeln, RLS-Grenzen, RPC-Verträge und die zentrale Skip-Auswertung. Sie belegen keinen vollständigen Geschäftsprozess im angemeldeten Browser. Insbesondere bleiben die Bedienung der Gesetzesakte, die PARLIS-Aktion, das Selbsttest-Center und die visuelle Darstellung offen. Diese Grenzen sind keine bestandenen Prüfungen und werden auch im Funktionskatalog als Einschränkung geführt.

### 8.11 Abschließende Integrationsprüfung des digitalen Gesetzbuchs (3. Dezember 2026)

Geprüft wurde der bestehende Stand aus zentralem Rechtsbestand, Import, Gesetzesreader, Fassungsvergleich und Wissensverknüpfung. Es wurden **keine neue Fachfunktion, keine automatische Neubewertung von Wissen bei Rechtsänderungen und keine KI-Funktion** ergänzt.

#### Prüfmatrix

| Prüfpunkt | Ausgeführte Prüfung | Ergebnis |
| --- | --- | --- |
| Import und erneuter Import | `test:legal-corpus:db`: Dry Run, Übernahme, identischer Lauf mit anderem Idempotenzschlüssel, Konflikt- und Korrekturpfad; `test:law-links:db`: zwei synthetische SchG-Fassungen | bestanden |
| Erhalt historischer Fassungen | `test:legal-corpus:db`: mehrere Fassungen und unveränderliche veröffentlichte Normfassungen; `test:law-links:db`: ältere und aktuelle SchG-Fassung parallel veröffentlicht und gelesen | bestanden |
| Gültigkeitszeiträume und Stichtag | `test:legal-corpus:db`: halboffene Intervalle, `valid_from`/`valid_to`; `reader.test.ts` und `LawTextReader.test.tsx`: Stichtag wählt nur die an diesem Tag gültige veröffentlichte Fassung, ohne Ersatzrekonstruktion | bestanden |
| Zukünftiges Inkrafttreten | `test:legal-corpus:db`: Status `future`, Verkündung vor Inkrafttreten; Reader zeigt bereits verkündete Zukunftsfassungen nur nach ausdrücklicher Auswahl | bestanden |
| Gestaffelte Rechtsänderungen | `test-legal-corpus.mjs`: eine einzelne Norm tritt später in Kraft als ihre Fassung; Fassungs- und Normintervalle bleiben getrennt | bestanden |
| Aufgehobene und umnummerierte Normen | `test-legal-corpus.mjs`: Aufhebung mit Enddatum und Status, Umnummerierung mit erhaltener Normidentität; `compare.test.ts`: getrennte Signale für Aufhebung, Umnummerierung und Textänderung | bestanden |
| Unvollständige historische Daten | `test-legal-corpus.mjs`: `completeness: complete` allein macht keine vollständige Fassung, Read-RPC liefert `is_complete=false` und Hinweis; `compare.test.ts` konstruiert daraus keine Einfügung oder Entfernung; Reader kennzeichnet unvollständige Daten | bestanden |
| Gesetzesreader und Inhaltsverzeichnis | `LawTextReader.test.tsx`: 18 Tests, darunter Hierarchie, Suche, mobile Inhaltsverzeichnis-Umschaltung, fehlende Fassung und Leerzustände; `schgPilot.test.ts`: hierarchischer Baum aus den Pilotfassungen | bestanden (Komponenten-/Datenebene) |
| Fassungsvergleich | `compare.test.ts`: 9 Tests für Identität, Textänderung, Einfügung, Aufhebung, Umnummerierung, Formatierung und unvollständige Seiten; `LawTextComparison.test.tsx`: 4 Tests für Übersicht und spaltengenaue Darstellung | bestanden |
| Deep Links auf Normfassungen | `reader.test.ts` und `LawTextReader.test.tsx`: URL-Zustand für `reiter=gesetzestext`, `fassung` und `norm`, inklusive fehlender Norm in der gewählten Fassung | bestanden (Regeln/UI-Test); kein Browser-Klicktest |
| Zuordnung bestehenden Wissens | `test:law-links:db`: Zuordnen beantworteter und offener Fragen, Revisionsschutz, Sammelzuordnung, Aufheben; `legislative_memory_selftest` und `laws-links`-Szenario | bestanden |
| Erstellung neuer Wissensfragen | `test:law-links:db`: atomare Frage plus Norm-/Fassungsbezug, Rollback bei ungültiger Kette; `AskQuestionDialog`-, `LawTextReader`- und `LawDetail`-Tests | bestanden |
| Erhalt historischer Wissensbezüge | `test:law-links:db`: ausgewählte Fassung, andere Fassung und Bezug ohne Fassung bleiben getrennt; Zusammenführen/Wiederherstellen schreibt historische IDs nicht auf neuere Fassungen um | bestanden |
| Mandantentrennung | `test:laws:db`, `test:law-links:db`, `test:law-proceedings:db` und `test:knowledge:db`: Zwei-Büro-RLS, inaktive Mitgliedschaft, anon und fremde Gesetze/Fragen/Vorgänge; `check:tenant-scope`: 225 Mandantenrelationen, 224 zentral geschützt, eine begründete Ausnahme | bestanden |
| Schutz zentraler Rechtsdaten vor Schreibzugriffen | `test:legal-corpus:db`: globale Tabellen ohne `tenant_id`, Schreiben/Veröffentlichen nur Superadmin oder `service_role`, direkte Inserts und RPC-Schreibzugriffe für normale Nutzer abgewiesen; `test:laws:db` und `test:law-links:db` prüfen die mandantenbezogenen Schreibwege | bestanden |
| Interne Zähler, Notizen und Verknüpfungen | `test:law-links:db`: sichtbare Wissenszähler, offene Fragen und private Filterfragen bleiben mandantenbezogen; `test:law-proceedings:db`: interne Anmerkungen und Zuordnungen sind nur im eigenen Büro lesbar; der globale Rechtsbestand enthält keine Wissens- oder Notizdaten | bestanden |

#### Tatsächlich ausgeführte Prüfungen

- `npm run test:legal-corpus:db`, `npm run test:law-links:db`, `npm run test:laws:db`, `npm run test:law-proceedings:db` und `npm run test:knowledge:db`: **alle bestanden**.
- `npx vitest run src/features/knowledge src/features/selftest`: **339 Tests in 60 Dateien bestanden**.
- `npm run test:selftest`: **142 Tests in 29 Dateien bestanden**.
- `npm run test:feature-catalog`: **111 Tests in 10 Dateien bestanden**, zusätzlich 52 bestandene Node-Tests des Katalogs.
- `npm run typecheck:selftest`, `npm run typecheck:app-selftest` und `npx tsc -p tsconfig.app.json --noEmit`: **bestanden**.
- `npm run lint:knowledge`: **bestanden**.
- `npm run check:tenant-scope`, `npm run check:supabase-rpc-types` und `node scripts/check-migration-history.mjs`: **bestanden**; 325 RPC-Namen aus 542 Aufrufen abgebildet, 5 dynamische Aufrufe bleiben ungeprüft, 112 Migrationen ohne Duplikate.
- `npm run check:feature-catalog`, `npm run audit:feature-catalog` und `npm run check:selftest-coverage`: **bestanden**; 318 Funktionen, 0 Katalogfehler, `missing: 0` in der Coverage.
- `npm run typecheck:knowledge`: **nicht bestanden**, ausschließlich die drei bereits bekannten `tenant_id`-Fehler in `src/components/knowledge/hooks/useKnowledgeData.ts`, `src/hooks/useKnowledgeDocumentTopics.tsx` und `src/hooks/useTopics.tsx`; die neuen Gesetzesbuch-Dateien haben keine Typfehler.

#### Nicht ausgeführte Prüfungen

- **Angemeldeter Browser-Klicktest:** nicht ausgeführt. Es steht keine Sitzung mit Testbüro zur Verfügung; Deep Links, Reader, Dialoge und Fassungswechsel wurden über URL-/Komponententests, nicht durch einen echten Browserlauf geprüft.
- **Echter Lauf im Selbsttest-Center:** nicht ausgeführt. Die Szenario-, Runner- und Historienlogik ist durch `test:selftest` und die Typprüfung belegt; ein Live-Lauf mit Anmeldung und Testmandant fehlt.
- **Produktionsdatenbank und echter Import:** nicht ausgeführt. Alle Datenbankprüfungen laufen in isoliertem PGlite; es wurden keine Produktionsdaten verändert und keine realen Gesetzestexte importiert.
- **Echte parallele Schreibvorgänge:** nicht ausgeführt. Revisionskonflikte wurden sequenziell geprüft; gleichzeitig committende Sitzungen wurden nicht simuliert.
- **Manueller Abgleich extrahierter Texte mit amtlichen Originalen:** nicht ausgeführt. Die SchG-Pilotdaten sind synthetisch; der reale Import bleibt wegen fehlender Nutzungsfreigabe blockiert.
- **Visuelle Prüfung:** Mobile, Dark Mode, Fokusführung und tatsächliche Browserdarstellung wurden nicht visuell geprüft.
- **Automatische Wissensneubewertung und KI:** nicht implementiert und nicht geprüft, weil ausdrücklich nicht Teil des Auftrags.

Die bestandenen Tests belegen Regeln, RLS-Grenzen, RPC-Verträge und die getestete Darstellungslogik. Sie belegen keinen vollständigen angemeldeten Geschäftsprozess, keine reale Rechtsquelle und keine juristische Richtigkeit der synthetischen Texte.

### 8.12 Nachtrag: Aufklappbare Fragen im Gesetzeskatalog (3. Dezember 2026)

- Jeder Treffer im Reiter „Gesetze“ hat rechts neben dem Anpinn-Symbol einen Pfeil. Er klappt die zugeordneten Fragen und Antworten des Gesetzes auf und wieder ein; `aria-expanded` und `aria-controls` beschreiben den Zustand, der Pfeil dreht sich, und die Abfrage startet erst beim Aufklappen.
- Der Bereich nutzt dieselbe Read-RPC `law_knowledge_list` wie die Gesetzesakte. Sie sortiert nach der neuesten Frage bzw. der neuesten Antwort absteigend (späterer Zeitpunkt aus Anlage und Antwortstand, Migration `20261204000800_law_knowledge_newest_question_answer.sql`); reine Metadatenänderungen wie eine Zuweisung verschieben keinen Eintrag. „Mehr laden“ führt weitere Seiten in dieser Reihenfolge nach. Angezeigt werden nur die für das aktive Büro sichtbaren Einträge, ein Klick öffnet die Wissensfrage.
- Geprüft am 4. Dezember 2026: `LawCatalog.test.tsx` (6 Tests, darunter Auf- und Einklappen mit Reihenfolge), `LawCatalogKnowledge.test.tsx` (4 Tests für Laden, Fehler, Leerzustand und Mehr-laden), `typecheck:knowledge`, `lint:knowledge`, `check:feature-catalog` und `npm run build`: **bestanden**. Ein angemeldeter Browser-Klicktest wurde nicht ausgeführt.

## 9. Abnahmekriterien

| Nr. | Kriterium | Nachweis |
| --- | --- | --- |
| 1 | `knowledge_questions` bleibt die einzige Quelle für Fragen, Antworten, Kurzantworten und Prüfstatus | Schema-Review; keine Antwortspalten in `legislative_acts` |
| 2 | Katalogeinträge sind mandantenbezogen und können angelegt, geändert, archiviert und wiederhergestellt werden | RPC-Tests; `legislative_memory_selftest` |
| 3 | Eine amtliche Fundstelle ist je Büro nur einmal aktiv; archivierte Einträge kollidieren nicht | Unique-Index; Negativtest |
| 4 | Bestehende aktive Wissenseinträge – auch unbeantwortete – lassen sich zuordnen und wieder lösen, ohne die Antwort zu ändern | `knowledge_qa_set_legislative_acts`; `answer_revision` bleibt gleich |
| 5 | Höchstens zehn Zuordnungen, keine Duplikate, keine fremden oder archivierten Einträge | RPC-Validierung; Logic- und Workflow-Tests |
| 6 | Jede Zuordnungsänderung erzeugt ein `legislation_changed`-Ereignis mit Akteur und Snapshot | `knowledge_question_events`; Selbsttest |
| 7 | Veraltete Revisionen werden mit `PT409` abgewiesen, nicht überschrieben | Parallelitäts-/Stale-Test |
| 8 | Fremde Mandanten können weder lesen noch schreiben; direkte Inserts/Updates/Deletes sind gesperrt | RLS-Test mit zwei Büros; Grants-Review |
| 9 | Katalogänderungen invalidieren keine Antwortprüfung | `review-isolation`-Schritt |
| 10 | Archivierte Fragen behalten Zuordnungen; archivierte Gesetze bleiben lesbar, sind aber nicht neu zuordenbar | `archive-behavior` |
| 11 | Zusammenführen übernimmt fehlende Zuordnungen auf die Zielfrage, dedupliziert und löst die Quellzeilen nachvollziehbar ab | `link-merge-restore`; `knowledge_qa_manage`-Test; `knowledge_law_links_lifecycle_selftest` |
| 12 | `?gesetz=` filtert teilbar, ungültige UUIDs werden ignoriert; `?katalog=gesetze` öffnet das Sheet | Logic-Test; Browserprüfung |
| 13 | Suche und Katalogfilter funktionieren mit Pagination, Zählern und bestehenden Ansichten | `knowledge_qa_list`-Test; UI-Prüfung |
| 14 | Kein neuer Hauptnavigationspunkt und kein neuer Router-Pfad | Review `navigationConfig.ts`, `Index.tsx` |
| 15 | Fehler zeigen Ursache und nächsten Schritt; keine rohen SQL-/HTTP-Texte | UI-Review; `notify`-Konvention |
| 16 | Tastatur, Fokus-Rückgabe, `aria-label`, `role="alert"` und Leer-/Fehlerzustände sind umgesetzt | manuelle Barrierefreiheitsprüfung |
| 17 | Migrationen sind sortiert, die Baseline bleibt unverändert, Typen sind regeneriert | `check-migration-history`; `check:supabase-rpc-types` |
| 18 | Neue Geschäftsregeln haben Logic- und Workflow-Schritte; Coverage ist grün | `check:selftest-coverage`; `typecheck:selftest` |
| 19 | Funktionskatalog ist aktualisiert und konsistent | `check:feature-catalog`, `audit:feature-catalog`, `test:feature-catalog` |
| 20 | Keine bestehenden Wissensdaten, Quellen oder Themen werden durch die Migration verändert | Migrationsreview; Vorher-/Nachher-Zählung |
| 21 | Unbeantwortete aktive Fragen erhalten, ändern und entfernen Gesetzesbezüge; `answer_revision` und Prüfstatus bleiben unverändert | `link-lifecycle`; PGlite-Test |
| 22 | Wiederherstellen einer zusammengeführten Frage reaktiviert ihre Zuordnungen und entfernt nur unveränderte, selbst erzeugte Kopien | `knowledge_law_links_lifecycle_selftest`; PGlite-Test |
| 23 | Mehr als 100 aktive Zuordnungen werden atomar abgewiesen, auch beim Zusammenführen | Trigger `knowledge_law_links_limit`; PGlite-Test |
| 24 | Archivierung und Wiederherstellung einer Frage erhalten alle Zuordnungen | `link-merge-restore`; PGlite-Test |

## 10. Prüfungen bei der Umsetzung

Die frühere Formulierung „reine Analysephase“ ist überholt. Die unten stehende Liste ist der reproduzierbare Prüfplan; die am 2. Dezember 2026 tatsächlich ausgeführten Prüfungen stehen in Abschnitt 8.6, der aktuelle Abschlusslauf vom 3. Dezember 2026 in Abschnitt 8.11. Insbesondere liefen der vollständige PGlite-Ablauf, die beiden bestehenden Datenbanktests, das neue Szenario und die Katalogprüfungen. Ein Lauf im angemeldeten Selbsttest-Center, ein Browser-Klicktest und eine visuelle Mobile-/Dark-Mode-Prüfung bleiben offen.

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

1. **Normhierarchie:** Der zentrale Rechtsbestand enthält Rechtsakt, Fassung, dauerhafte Normidentität und versionierten Normwortlaut samt Hierarchie. Der mandantenbezogene Katalog `laws` bleibt eine Metadaten- und Verknüpfungsebene und dupliziert keine Normtexte.
2. **Übernahme bestehender Rechtsquellen:** `knowledge_question_sources.kind = 'law'` wird nicht automatisch importiert. Ein späterer, separat freizugebender Import muss normalisieren und deduplizieren.
3. **Katalogberechtigung:** Katalogpflege nutzt `knowledge.manage`. Eine eigene Aktion `knowledge.legislation.manage` ist erst sinnvoll, wenn die Rechtematrix dafür bewusst erweitert wird.
4. **Massenzuordnung:** Die Sammelzuordnung bestehender aktiver Einträge – beantwortet oder offen – ist bis 50 Einträge umgesetzt. Eine Zuordnung aus einer importierten Liste bleibt außerhalb des MVP.
5. **Externe Rechtsdaten:** Keine Anbindung an amtliche Gesetzesdatenbanken und keine automatische Statuspflege. Der synthetische SchG-Pilot ist vorbereitet; der reale Import bleibt bis zur Nutzungsfreigabe blockiert.
6. **Lösch- und Aufbewahrungsregeln:** Katalogeinträge werden archiviert, nicht gelöscht. Eine endgültige Löschung mit Verknüpfungsschutz ist nicht spezifiziert.
7. **Suchrelevanz:** Die Freitextsuche über verknüpfte Gesetze ist umgesetzt; die Gewichtung (Inhalt vor Titel vor reinem Gesetzestreffer) ist bewusst grob und kann später anhand realer Suchprotokolle kalibriert werden.
8. **Deployment:** Die Migrationen sind nicht auf eine gehostete Datenbank angewendet. Die Signaturänderung von `knowledge_qa_list`, `knowledge_qa_counts` und `knowledge_qa_topic_counts` entfernt die alten Varianten und erfordert ein koordiniertes Frontend-Deployment.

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

Der ursprüngliche Analyseauftrag endete ohne funktionale Änderungen. Die Umsetzungsaufträge vom 2. Dezember 2026 haben Datenbankgrundlage, Verknüpfung, Read-API, den Gesetzesreiter, die Verwaltungsoberfläche für Anlage, Bearbeitung, Archivierung und Wiederherstellung, die Gesetzesbezüge in der Wissensdetailansicht, die direkt verlinkbare Gesetzesdetailansicht sowie deren atomare Frage- und Sammelzuordnungsaktionen ergänzt. Das vollständige Selftest-Szenario `legislative-memory` und der zugehörige Server-Selbsttest sind implementiert und in der Registry erfasst. Der Gesetzesfilter der Wissensliste ist ebenfalls umgesetzt und wird über `knowledge_qa_law_filter_selftest` sowie den PGlite-Datenbanktest geprüft.

## 13. Nachtrag vom 3. Dezember 2026: private Norm-Notizen und aggregierte Nutzung

Die Migration `20261204000400_law_provision_notes.sql` ergänzt zwei getrennte Bausteine, ohne die vereinheitlichte Gesetzesbasis oder bestehende Migrationen zu verändern:

- **Mandantenprivate Norm-Notizen:** `law_provision_notes` hängt an Büro, Rechtsakt, dauerhafter Norm und optional an einer Fassung sowie einer Wissensfrage. Die Tabelle ist für aktive Büromitglieder lesbar; direkte Schreibrechte gibt es nicht. Anlegen, Ändern und Löschen laufen über `law_provision_note_save` und `law_provision_note_delete`, Listen über `law_provision_notes_list`. Nur die verfassende Person darf ihre Notiz ändern oder löschen; eine veraltete Revision wird mit `40001` abgewiesen. Notizen erscheinen nicht in der Wissenssuche und werden nicht als Wissensbeitrag gezählt.
- **Aggregierte Corpus-Nutzung:** `legal_corpus_admin_usage(p_days)` liefert ausschließlich Gesamtzahlen und Zählwerte je Akte: Fragen, offene und beantwortete Fragen, beteiligte Büros, letzte Nutzung sowie die Zahl der Norm-Notizen. Fragetexte, Notizinhalte, Autoren und einzelne Büro-IDs werden nicht ausgeliefert. Der Zugriff ist an `legal_corpus_can_write()` gebunden.

Die Oberfläche zeigt die Notizen im digitalen Reader unter der ausgewählten Norm und die Nutzung als eigenen Reiter „Nutzung“ in der Superadmin-Verwaltung. Der Typen-Drift-Check `npm run check:supabase-type-drift` erzeugt die erwarteten Tabellen, Spalten und Funktionsargumente des Rechtsdatenbestands aus dem lokalen PGlite-Schema und vergleicht sie mit `src/integrations/supabase/types.ts`; Abweichungen brechen den Lauf ab.

Grenzen: Der Drift-Check deckt bewusst den Rechtsdatenausschnitt ab, nicht das vollständige Schema aller Module; dafür wäre eine laufende Supabase-Instanz nötig. Die Notizoberfläche und der neue Verwaltungsreiter wurden nicht in einem angemeldeten Browser durchgeklickt. Die Datenbankregeln, die Mandantentrennung, der Revisionsschutz und die Aggregation sind im PGlite-Test `scripts/test-law-provision-notes.mjs` geprüft.
