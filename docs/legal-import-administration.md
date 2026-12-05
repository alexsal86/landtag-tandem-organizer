# Verwaltung des Rechtsdatenbestands und Import von Gesetzesfassungen

Diese Dokumentation beschreibt die Superadmin-Verwaltung „Rechtsdatenbestand“
und den Weg einer Gesetzesfassung von der Datei bis zur Veröffentlichung.
Sie baut ausschließlich auf dem zentralen Rechtsbestand und der bestehenden
Importpipeline auf; es gibt keine parallele Import- oder Veröffentlichungslogik.

## 1. Zweck und Abgrenzung

Die Oberfläche macht den zentralen, mandantenunabhängigen Rechtsbestand
administrierbar:

- Kennzahlen und offene Fassungen,
- Suche und Detailansicht aller Rechtsvorschriften,
- Import vorbereiteter Dateien mit Dry Run und ausdrücklicher Bestätigung,
- unveränderliche Importhistorie,
- Übersicht der Rechtsdatenquellen und ihrer Nutzungsgrundlagen.

Nicht enthalten sind:

- reale Produktivimporte (Auftrag 30),
- automatische Quellenüberwachung oder automatische Abrufe,
- automatische Veröffentlichung,
- automatische Neubewertung von Wissenseinträgen,
- eine zweite Wissens- oder Rechtsdatenbank.

Der Bereich ist keine allgemeine Mandantenverwaltung. Mandantenbezogene
Wissensinhalte werden nicht in den zentralen Rechtsbestand übernommen.

## 2. Zugriff und Rollen

Der Menüpunkt **Super-Admin → Rechtsdatenbestand** wird nur für
Plattform-Superadmins gerendert. Zusätzlich prüft jede neue RPC serverseitig
`legal_corpus_can_write()` und antwortet regulären Nutzern mit `42501`.
Die Frontend-Prüfung ist damit nur eine Bedienhilfe, keine Sicherheitsgrenze.

| RPC | Zweck | Berechtigung |
| --- | --- | --- |
| `legal_corpus_admin_overview()` | Kennzahlen, letzte Importe, offene Fassungen | Superadmin |
| `legal_corpus_admin_acts(p_query,p_limit,p_cursor)` | durchsuchbare Aktenliste über Keyset-Cursor; `limit_cap` = 50 | Superadmin |
| `legal_corpus_admin_act(p_act)` | Akte mit allen Fassungen | Superadmin |
| `legal_corpus_admin_version(p_version)` | vollständige Fassungsvorschau, auch unveröffentlicht | Superadmin |
| `legal_corpus_admin_identity(p_canonical_key)` | Identitätsabgleich für den Import | Superadmin |
| `legal_corpus_admin_imports(..., p_limit, p_cursor)` | filterbare Importhistorie über Keyset-Cursor; `limit_cap` = 50 | Superadmin |
| `legal_corpus_admin_sources()` | Datenquellenübersicht aus `legal_sources` | Superadmin |
| `legal_corpus_admin_verify(p_version,p_status,p_note)` | fachliche Prüfung einer unveröffentlichten Fassung | Superadmin |
| `legal_corpus_admin_act_archive(p_act,p_revision,p_reason)` | Archiviert eine Akte mit Begründung; blendet sie aus Katalog und Verknüpfungssuche aus, ohne Inhalte zu entfernen | Superadmin |
| `legal_corpus_admin_act_restore(p_act,p_revision)` | Stellt eine archivierte Akte wieder her | Superadmin |
| `legal_corpus_admin_act_purge(p_act,p_revision,p_acknowledge_usage)` | endgültiges Löschen ausschließlich für archivierte oder nie veröffentlichte Akten; bestehende Fragen, Anmerkungen, Notizen, Fraktionsvermerke und Verknüpfungen müssen bestätigt werden | Superadmin |
| `legal_corpus_admin_act_usage(p_act)` | Zähler für verknüpfte Akten, Fragen, Anmerkungen, private Norm-Notizen und Fraktionsvermerke einer Rechtsvorschrift | Superadmin |
| `legal_corpus_admin_version_unpublish(p_version,p_revision)` | Depublizieren einer veröffentlichten Fassung ohne Inhaltsänderung | Superadmin |
| `legal_corpus_import(...)` | vorhandene transaktionale Import-RPC | Superadmin |
| `legal_act_version_publish(p_version)` | vorhandene Veröffentlichungs-RPC | Superadmin |

Alle Funktionen sind `SECURITY DEFINER` mit festem `search_path`. `PUBLIC` und
`anon` haben kein `EXECUTE`; `authenticated` und `service_role` erhalten es,
die inhaltliche Prüfung erfolgt in der Funktion. Akten und Importe melden
`limit_cap = 50`, Konflikte `limit_cap = 100`; `p_limit` wird serverseitig
entsprechend geklemmt. Geblättert wird ausschließlich über `p_cursor`; ein
ungültiger Cursor wird mit `22023` abgelehnt. Die Suche behandelt `%` und `_`
als Literale.

## 3. Aufbau der Oberfläche

Der Bereich liegt unter `src/features/knowledge/legal-admin/` und wird in der
Administration lazy geladen. Die fünf Reiter sind über URL-Parameter teilbar:

- `legalTab=overview|acts|import|history|sources`
- `legalAct=<uuid>` öffnet eine Akte
- `legalVersion=<uuid>` öffnet die administrative Fassungsvorschau

Die Parameter sind relative Links innerhalb der Verwaltung; es entsteht keine
öffentliche Route. Ein ungültiger Parameter wird ignoriert.

### Übersicht

Die Kennzahlen werden vollständig serverseitig aggregiert: Akten,
veröffentlichte, unveröffentlichte, historische, zukünftige und unvollständige
Fassungen sowie fehlgeschlagene Importe. Dazu kommen die letzten acht Importe
und die letzten acht unveröffentlichten Fassungen. Es werden keine
unbeschränkten Tabellenabfragen an den Browser geliefert.

„Historisch“ bedeutet `valid_to <= current_date`; „zukünftig“ bedeutet
`status = 'future'` oder `valid_from > current_date`; „unvollständig“ bedeutet
`completeness <> 'complete'`.

### Rechtsvorschriften

Die Liste zeigt Titel, Abkürzung, Geltungsbereich, Fassungszahl, letzten
Rechtsstand, Quellenherkunft, Verifizierungs- und Vollständigkeitsstatus sowie
den Hinweis auf unveröffentlichte Fassungen. Die Detailansicht zeigt alle
Fassungen mit:

- Fassungsart und Bezeichnung,
- Gültigkeitszeitraum und Status,
- amtlicher Fundstelle,
- Quelle, Importzeit und importierender Person,
- Prüf- und Veröffentlichungsstatus samt Person und Zeitpunkt,
- Normenzahl und technischer Korrektur, falls vorhanden.

Die administrative Vorschau nutzt `legal_act_version_read` und ergänzt nur
Prüf-/Veröffentlichungsdaten. Sie zeigt den vollständigen Gesetzeswortlaut als
Text, niemals als unbereinigtes HTML. Stammdaten der Akte lassen sich über
`legal_corpus_admin_act_update` berichtigen; kanonischer Schlüssel und
Zuständigkeit bleiben unveränderlich. Unveröffentlichte Fassungen und ihre
Normtexte sind über `legal_corpus_admin_version_edit` bearbeitbar. Jede
Änderung setzt die fachliche Prüfung zurück. Veröffentlichte Fassungen sind
durch Trigger unveränderlich; für sie legt `legal_corpus_admin_correction_create`
eine neue, unveröffentlichte Korrekturfassung mit Begründung an. Die Ausgangsfassung bleibt dabei unverändert und die Korrektur muss erneut geprüft
und veröffentlicht werden. Veröffentlichte Fassungen können über
`legal_corpus_admin_version_unpublish` wieder depubliziert werden; der Wortlaut
bleibt unverändert, die Fassung wird erneut bearbeitbar und verschwindet aus dem
öffentlichen Katalog. Eine Akte lässt sich in der Detailansicht auch dann
archivieren, wenn Fassungen veröffentlicht sind. Dafür ist eine Begründung mit
3–500 Zeichen erforderlich. `legal_corpus_admin_act_archive` setzt
`archived_at`, `archived_by` und `archive_reason`; Katalog und Verknüpfungssuche
blenden die Akte aus, bestehende Wissensbezüge und Vorgangszuordnungen bleiben jedoch lesbar.
Fassungen, Normidentitäten, Normfassungen, Fragen, Anmerkungen sowie
Wissensbezüge und Vorgangszuordnungen werden nicht verändert. Während der
Archivierung sind neue oder geänderte Fassungen gesperrt;
`legal_corpus_admin_act_restore` hebt die Sperre und die Ausblendung wieder auf.
Beide Vorgänge sind an die Aktenrevision gebunden. Endgültiges Löschen ist ein
davon getrennter Purge: `legal_corpus_admin_act_purge` ist nur für archivierte
oder nie veröffentlichte Akten zulässig. Eine veröffentlichte, nicht archivierte
Akte muss zuerst archiviert werden. Ein dauerhafter `ever_published`-Marker
verhindert, dass eine nur depublizierte Akte als "nie veröffentlicht" gilt. Bestehen verknüpfte Mandantenakten, Fragen,
Anmerkungen, private Norm-Notizen oder Fraktionsvermerke, liefert
`legal_corpus_admin_act_usage` die Zähler und die Oberfläche verlangt eine
zusätzliche Bestätigung. Der Purge entfernt Wissensbezüge und
Vorgangszuordnungen, die auf die Akte zeigen, und löscht danach Akte, Fassungen
und Normen. Private Norm-Notizen und Fraktionsvermerke werden über ihre
Fremdschlüssel kaskadierend mitgelöscht; Fragen und Anmerkungen der Büros
bleiben erhalten. Eigene Gesetzesakten gibt es nicht mehr. Einen separaten
Löschpfad neben dem Purge gibt es nicht.

### Import-Assistent

**Schritt 1 – Daten bereitstellen.** Der Assistent akzeptiert JSON im Format
`legal-act-import/v1` und XML bis 15 MB. Dateiendung und Größe werden vor dem
Einlesen geprüft. Es werden keine URLs abgerufen. Die Datei wird lokal gelesen
und an `prepareLegalImport` übergeben. Der XML-Adapter verarbeitet kein DTD und
keine externen Entitäten.

**Schritt 2 – Validierung.** Angezeigt werden Status (`ready`, `needs_input`,
`blocked`), fehlende Pflichtfelder, Hinweise mit Code, Schweregrad und
Feldpfad sowie die erkannte Quelle und Nutzungsgrundlage. Fehler blockieren
den Weiterweg; ein ungültiges Dokument kann nicht übernommen werden.

**Schritt 3 – Importvorschau.** Der vorhandene Dry Run der Import-RPC liefert
Akten- und Fassungsbezug, Zählwerte, Änderungen, Konflikte und die Gliederung.
Die Oberfläche kennzeichnet neue, geänderte und unveränderte Normen nur dann
einzeln, wenn die RPC diese Änderungen tatsächlich liefert; andernfalls werden
nur die belegbaren Zählwerte und Konflikte gezeigt. Während der Vorschau werden
keine Rechtsdaten verändert. Ist eine vorhandene Akte erkennbar, wird ein
zweiter Dry Run mit dem Identitäts-Snapshot ausgeführt; auch dieser schreibt
nichts. Die doppelte Vorbereitung ist bewusst, damit der Identitätsabgleich
nicht auf einem geratenen Titel beruht.

**Schritt 4 – Übernahme.** Vor der Übernahme müssen alle
`confirmationCodes` ausdrücklich bestätigt werden. Die Aktion ist zusätzlich
über einen Dialog abgesichert. `applyLegalImport` prüft Prüfsumme und
Bestätigungen und ruft `legal_corpus_import` mit `dry_run=false` auf. Als
Idempotenzschlüssel dient die Dokumentprüfsumme: Eine identische Wiederholung
wird erkannt und legt keine Duplikate an. Wurde die zugehörige Akte dagegen
endgültig gelöscht, wird der frühere Importlauf als `superseded` markiert; der
identische Quellstand kann anschließend erneut importiert werden, ohne dass der
alte Lauf den neuen Import blockiert. Die Fassung bleibt unveröffentlicht.
Für eine technische Korrektur einer noch unveröffentlichten Importfassung sind
Art und Begründung anzugeben; veröffentlichte Fassungen lehnt die Datenbank ab.
Nachträgliche Wortlautkorrekturen an einer veröffentlichten Fassung laufen über
eine Korrekturfassung in der Akten- bzw. Fassungsansicht, nicht über einen
erneuten Import derselben Fassung.

**Schritt 5 – Fachliche Prüfung und Veröffentlichung.** Die importierte Fassung
wird vollständig mit Herkunft, Fundstelle, Gültigkeitszeitraum,
Vollständigkeit und Prüfstatus angezeigt. Die Prüfung wird separat bestätigt;
`legal_corpus_admin_verify` speichert Status, Prüfer, Zeitpunkt und optional
eine Notiz. Die Veröffentlichung ist ein weiterer, eigener Dialog und ruft
`legal_act_version_publish` auf. Veröffentlicher und Zeitpunkt werden an der
Fassung dokumentiert. Ein erfolgreicher Import ist ausdrücklich keine
fachliche Verifizierung.

### Importhistorie

Die Historie liest `legal_import_runs` und `legal_import_findings` über die
bestehenden RPCs. Filter: Zeitraum, Quelle, Rechtsvorschrift (kanonischer
Schlüssel) und Status. Jeder Lauf zeigt Datum, verantwortliche Person (sofern
ein Profil vorhanden ist), Quelle, Akte, Fassung, Status, Zählwerte, Warnungen,
Konflikte, Fehler und die Prüfsumme. Ein durch einen Purge ersetzter Lauf
erscheint als `superseded` und bleibt als Historie erhalten. Die Detailansicht
listet alle Findungen.
Die Tabellen sind append-only; die Oberfläche bietet keine Änderung oder
Löschung an.

### Datenquellen

Die Oberfläche führt den persistenten Stand aus `legal_sources` mit dem
typisierten Quellenregister zusammen. Angezeigt werden Bezeichnung,
Herausgeber, Quellen-URL, Formate, Nutzungsgrundlage, Nutzungsklasse,
Automatisierungsstatus, Historienumfang, Adapter, Einschränkungen und Datum der
letzten Quellenprüfung. Fehlt ein Datenbankeintrag, wird die Quelle aus dem
Register ergänzt. Synthetische Testdaten werden zusätzlich als lokaler Eintrag
geführt und dauerhaft rot gekennzeichnet.

Die Oberfläche enthält bewusst keine „Freigeben“-Aktion. Eine Freigabe in einer
Verwaltungsoberfläche würde keine tatsächlich geklärten Nutzungsrechte
ersetzen. Gesperrte oder ungeklärte Quellen werden nicht automatisch abgerufen.

## 4. Sicherheit

- Keine `service_role` im Frontend; alle Schreibpfade laufen über RPCs mit
  Sitzungsidentität.
- Bestehende RLS-Regeln und Tabellenrechte bleiben unverändert. Die neuen
  Funktionen sind lesend bzw. eng begrenzt schreibend und prüfen die Rolle.
- Hochgeladene Inhalte gelten als nicht vertrauenswürdig. Der Validator und die
  Adapter prüfen Struktur, Größe und Format; XML ohne DTD/externe Entitäten.
- Kein `dangerouslySetInnerHTML`; Gesetzeswortlaut wird als Text gerendert.
- Veröffentlichte Fassungen und ihre Normfassungen sind durch Trigger gegen
  Änderung und Löschung geschützt. Auch die Prüf- und Fassungs-RPC lehnen sie ab.
- Das Archivieren einer Akte ist auch mit veröffentlichten Fassungen möglich,
  verlangt eine Begründung und lässt alle Fassungen, Normen, Verknüpfungen,
  Fragen, Anmerkungen und Protokolle unverändert. Während der Archivierung
  blockiert ein Trigger neue oder geänderte Fassungen; die Akte selbst bleibt
  lesbar und kann wiederhergestellt werden.
- Endgültiges Löschen ist ein separater Purge und nur für archivierte oder nie
  veröffentlichte Akten zulässig; die Archivierung löst ihn nicht aus. Er ist
  revisionsgebunden, verlangt bei bestehenden Fragen, Anmerkungen, Notizen,
  Fraktionsvermerken oder Verknüpfungen eine zusätzliche Bestätigung und
  archiviert die Verknüpfungsereignisse vor dem Entfernen. Private Norm-Notizen
  und Fraktionsvermerke werden mit der Akte endgültig gelöscht.
- Die administrative Fassungsvorschau ist nur über die Superadmin-RPC
  erreichbar; der öffentliche Reader zeigt weiterhin nur veröffentlichte
  Fassungen.
- Keine mandantenbezogenen Inhalte im zentralen Bestand; die Import-RPC bleibt
  die einzige Übernahmeschnittstelle.
- Keine automatischen Abrufe, Jobs, Veröffentlichungen oder Neubewertungen.

## 5. Tests und Prüfungen

Automatisiert geprüft:

- `src/features/knowledge/legal-admin/__tests__/logic.test.ts`
  (Dateitypen/Größe, synthetische Kennzeichnung, Bestätigungscodes,
  Normhierarchie, Identitäts-Snapshot, Quellenzusammenführung, URL-/UUID-Prüfung),
- `src/features/knowledge/legal-admin/__tests__/LegalCorpusAdmin.test.tsx`
  (Frontend-Zugriffsschutz, Kennzeichnung synthetischer Quellen),
- `scripts/test-legal-base-migration.mjs` in PGlite: Datenumzug von lokalen
  Gesetzesakten auf den zentralen Rechtsakt, Umhängen und Deduplizieren von
  Wissensbezügen und Pins, Erhalt von Fragen und Anmerkungen, Entfernen von
  `laws` samt RPCs, Purge einer nie veröffentlichten und einer zuvor
  veröffentlichten Akte (Archivieren, Depublizieren, Löschen), getrennte
  Zähler für Büros und Fragen, Metadatenspur der betroffenen Fragen sowie
  Service-Role-Aufruf ohne `auth.uid()`,
- `scripts/test-legal-security-hardening.mjs` in PGlite: Entwurfsschutz in RLS
  und Read-RPC, Rechtsstand im halboffenen Gültigkeitsintervall sowie
  Purge-Zähler und Kaskadenlöschung für private Norm-Notizen und
  Fraktionsvermerke,
- Selftest-Schritt `admin-access` im Szenario `legal-corpus` (Rolle,
  Dateiprüfung, synthetische Kennzeichnung, Bestätigungspflicht).

Ausgeführte Prüfungen am 4. Dezember 2026:

- `node scripts/test-legal-security-hardening.mjs` – bestanden,
- `node scripts/test-legal-base-migration.mjs` – bestanden,
- `node scripts/test-legal-fulltext-search.mjs` – bestanden,
- `npx vitest run src/features/knowledge/legal-admin` – 10 Tests bestanden, darunter ein Regressionstest für den gebundenen `supabase.rpc`-Aufruf,
- `npx tsc -p tsconfig.knowledge-strict.json --noEmit` – bestanden,
- `npx tsc --noEmit` – bestanden,
- Feature-Catalog-Prüfung und weitere Repository-Checks siehe Abschlussbericht.

Nicht ausgeführt:

- ein echter Produktivimport oder ein realer Quellenabruf,
- ein Browser-Klicktest der Verwaltung,
- ein Mehrbenutzer-Lasttest gleichzeitiger Importe.

## 6. Betrieb und Grenzen

- Der Assistent ist auf JSON/XML beschränkt. Weitere Adapterformate (HTML, PDF,
  DOCX, ZIP, Text) bleiben über die bestehende Pipeline nutzbar, sind aber
  nicht Teil dieses Datei-Assistenten.
- Die Importvorschau kann nur die Änderungen ausweisen, die der Dry Run
  zurückgibt. Eine fehlende Einzelaufstellung wird nicht erfunden.
- Die administrative Vorschau ist eine digitale Lesefassung, keine
  rechtsverbindliche Verkündung.
- Ein Import veröffentlicht nichts und verifiziert nichts. Beide Schritte
  bleiben separat und werden mit Person und Zeitpunkt dokumentiert.
- Synthetische Testdaten bleiben an Quelle und Nutzungsgrundlage erkennbar.
- Reale Quellen dürfen erst nach geklärter Nutzungsgrundlage verwendet werden;
  das ist nicht Teil dieses Auftrags.

## 7. Relevante Dateien

- `supabase/migrations/20261202880000_legal_admin.sql`
- `src/features/knowledge/legal-admin/LegalCorpusAdmin.tsx`
- `src/features/knowledge/legal-admin/api.ts`, `hooks.ts`, `logic.ts`, `types.ts`
- `src/features/knowledge/legal-admin/components/`
- `src/features/knowledge/legal-admin/__tests__/`
- `supabase/migrations/20261204002100_legal_security_hardening.sql`
- `scripts/test-legal-base-migration.mjs`
- `scripts/test-legal-security-hardening.mjs`
- `docs/legal-security-hardening.md`
- `src/features/selftest/scenarios/legal-corpus.ts`
- `src/components/administration/AdminSidebar.tsx`
- `src/pages/Administration.tsx`
