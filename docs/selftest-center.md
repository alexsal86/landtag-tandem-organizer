# Selbsttest-Center

Das bestehende Center unter `/selftest` bleibt der Einstieg für interaktive Prüfungen. Es unterscheidet Geschäftsregeln, Datenbankprüfungen und Fachabläufe über Anwendungsfunktionen. Ein grüner Lauf bestätigt nur seinen angezeigten Prüfumfang.

## Bedienung

- Einzelne Szenarien oder eine Suite starten: alle Szenarien, reine Geschäftsregeln, Datenbank/Fachabläufe oder Zugriffsschutz.
- Szenarien laufen nacheinander. Ein fehlgeschlagenes Szenario verhindert die übrigen nicht. Abhängige Schritte innerhalb eines Szenarios werden übersprungen.
- „Nach diesem Schritt stoppen“ wartet die laufende Operation ab und räumt anschließend auf. Es gibt keinen scheinbaren Timeout, nach dem noch unkontrolliert Schreiboperationen weiterlaufen.
- Fehlende Anmeldung, Mitgliedschaft oder notwendige Rolle ergibt „Voraussetzung fehlt“, niemals „Bestanden“.
- Meldet ein Server-Selbsttest eine fehlende Voraussetzung als `skipped`, wird der Schritt als übersprungen geführt und der gesamte Lauf als `blocked` („Voraussetzung fehlt“) gewertet. Ein solcher Lauf gilt nicht als vollständig bestanden, auch wenn andere Schritte erfolgreich waren; grün ist nur ein Lauf, in dem alle Schritte `ok` sind und das Aufräumen gelingt.
- Demo-Daten werden nur bei vollständig erfolgreichem Lauf behalten. Fehlerhafte oder abgebrochene Demos werden aufgeräumt.
- Ein früherer grüner Lauf gilt nur für den damaligen Testumfang. Das Center vergleicht die gespeicherten Bestandteile (Schritte, ausgewiesene Prüftexte und je Schritt deklarierte Server-Prüfpunkte) mit der aktuellen Szenariodefinition. Kommen Bestandteile hinzu oder entfallen sie, zeigt die Karte grau „Neu zu testen“ mit dem letzten Ergebnis und der Begründung (`neu: … · entfallen: …`); erst ein neuer Lauf macht sie wieder grün.
- Der Testumfang reist mit dem Lauf: `selftest_runs` speichert je Lauf `definition_fingerprint` und `definition_components`, und `get_latest_selftest_runs`/`get_selftest_run_history` geben beides zurück. Dadurch hängt der Grau-Status nicht am lokalen Browser-Bericht: Ein grüner Lauf eines Kollegen oder von einem anderen Rechner gilt im gemeinsamen Verlauf und im System-Puls nur für den Umfang, den er tatsächlich geprüft hat. Ältere Läufe ohne gespeicherten Umfang bleiben unmarkiert, bis sie einmal neu gelaufen sind.
- Server-Prüfpunkte deklariert jeder Schritt in `expects` (die Schlüssel aus dem `checks`-Objekt des Server-Selbsttests, z. B. `deadline_updated`). Sie werden einzeln verglichen: Ergänzt ein bestehender Schritt einen Prüfpunkt, wird der letzte grüne Lauf grau, auch wenn Schritte und Prüftexte unverändert bleiben; der Hinweis nennt Schritt und neuen Prüfpunkt.
- Ältere Berichte ohne gespeicherten Umfang werden nur über ihre Schritte verglichen, und Berichte aus der Zeit vor den Schritt-Prüfpunkten vergleichen nur Schritte und Prüftexte. Ein nachträglich ergänzter Prüfpunkt oder Server-Prüfpunkt markiert sie daher nicht rückwirkend; ab dem ersten Lauf mit diesen Angaben zählt der volle Umfang.
- Berichte enthalten Lauf-ID, Benutzer/Büro, Ursprung, optional `VITE_COMMIT_SHA`, Einzelprüfungen, Soll/Ist-Details und Aufräumergebnis. Sie sind pro Benutzer und Büro im Browser gespeichert und als JSON exportierbar. Zusätzlich bleibt der gemeinsame serverseitige Verlauf im Büro mit Vergleich zum vorherigen Lauf erhalten. Die lokale Historie hält die IDs für Wiederherstellung und Cleanup bereit.

## Fehlerzuordnung

Jeder fehlgeschlagene Prüfpunkt nennt sich selbst: Die Meldung stammt aus der tatsächlichen Operation, und `src/features/selftest/verify.ts` behält PostgREST-/PostgreSQL-Code, `details` und `hint` (`errorFacts`, `describeError`, `stepFailure`). Geworfene Fehler erhält der Runner als `details: { step: { id, label }, error: { code, details, hint, message } }`, damit Bericht, lokale Historie und `selftest_runs.steps` den Punkt ohne Nachfragen zuordnen. Aufräumfehler nennen zusätzlich Tabelle/Datensatz-ID bzw. Bucket/Pfad. Im Center sind die Prüfdetails eines fehlgeschlagenen Punkts aufgeklappt, und die Suite-Zusammenfassung nennt die betroffenen Szenarien. `src/features/selftest/stepDiagnostics.ts` verdichtet ein gespeichertes Schrittergebnis auf Prüfpunkt, Fehlercode und Kurzdetails; Center, gemeinsamer Verlauf und System-Puls nutzen dieselbe Verdichtung, sodass ein fehlgeschlagener Schritt dort nicht nur als Status erscheint. Ältere Läufe, deren Meldung den Code nur als Text enthält, werden dabei ebenfalls zerlegt. Im System-Puls stehen alle fehlgeschlagenen Tests zusätzlich als kompakte Tabelle über den Bereichskacheln; je Zeile nennen Bereich, geprüfter Schritt und gespeicherter Fehler, was schiefging, und die Ampelfarben sind darunter erklärt. Je Szenario steht ein Button am Zeilenende, auch wenn mehrere seiner Schritte fehlgeschlagen sind: Die Zeilen teilen sich die Zelle, und der Button startet nur das zugehörige Szenario, ohne dass der Bereich erst geöffnet und der Workflow gesucht werden muss. Ein fehlgeschlagenes Aufräumen steht dort als eigene Zeile „Aufräumen der Testdaten“ mit der gespeicherten Aufräummeldung, und der Bereichsgrund nennt in diesem Fall das Aufräumen statt pauschal „Test fehlgeschlagen“ – so bleibt ein Lauf, der alle Prüfschritte bestanden hat und nur an der Reinigung scheitert, nicht ohne Text. Im Security-Cockpit startet ein Button an jedem auffälligen RLS-Befund die Selbsttests, die die betroffene Tabelle laut `src/features/selftest/coverage-summary.json` abdecken; er löst damit echte Testläufe aus, statt nur die Lückenabfrage neu zu laden. Tabellen ohne abdeckendes Szenario bieten keinen Button, weil es dort fachlich nichts nachzutesten gibt.

Fehlt eine solche Zuordnung, ist der Befund offen und nicht als bestanden zu werten.

## Testdaten und Wiederherstellung

Alle Szenarien registrieren erzeugte IDs sofort beim Runner; Dateien werden vor dem Upload registriert. Die Historie behält unaufgeräumte Läufe auch über die Begrenzung auf 20 abgeschlossene Läufe hinaus. Fehlgeschlagene lokale Speicherung wird sichtbar gemeldet.

Cleanup arbeitet anhand dieser IDs und Dateipfade. Antworten werden vor Teilnehmern, Kinder vor Eltern entfernt. Bei einem wirkungslosen DELETE wird per erneutem Lesen geprüft, ob ein Datensatz übrig ist. Ein Cleanup-Fehler lässt den Lauf fehlschlagen.

„Ältere eigene Testdaten suchen“ findet vor dem Umbau oder in einem anderen Browser erzeugte Demo-Daten anhand von Marker, Büro und Ersteller. Die Suche löscht nichts; gefundene IDs werden als aufräumbarer Lauf aufgezeichnet. Unmarkierte alte Tageszettel werden dabei nicht pauschal gelöscht.

Für Briefe werden zugehörige Archivdokumente, Anlagen, Archivdateien und Folgeaufgaben zusätzlich über den aufgezeichneten Brief ermittelt. Für Vorgänge werden erzeugte Büro-Aufgaben, für Terminanfragen erzeugte Termine nachgeladen. So können auch unterbrochene RPC-/Archivschritte aufgeräumt werden. Scheitert die Ermittlung, bleibt der Elternsatz für einen weiteren Versuch erhalten. Schreibgeschützte Übergabeprotokolle werden über den Testvorgang per CASCADE entfernt.

Tageszettel verwenden gültige, aus der Lauf-ID abgeleitete Tage zwischen den Jahren 3000 und 9000. Bei einer Kollision scheitert der INSERT; bestehende Tageszettel werden nicht vorab gelöscht oder überschrieben.

Für vollständige Läufe ein separates Testbüro verwenden. Ein Verbindungsabbruch vor Empfang und Registrierung einer serverseitig vergebenen INSERT-ID bleibt eine Grenze der browserseitigen Wiederherstellung; dauerhafte Testumgebungen sollten zusätzlich serverseitige Testlauf-Zuordnung und Bereinigung vorsehen.

## Tatsächliche Anwendungspfade

- Brief: Editor und Center teilen `src/services/letterWorkflow.ts`. Geprüft werden echter Datei-Upload/Download, `draft → review → pending_approval → approved`, die vorhandene Archivfunktion, PDF-Signatur, Archivverknüpfung und Folgeaufgabe. Ein fehlgeschlagenes Speichern wird im Editor nicht mehr als erfolgreicher Statuswechsel angezeigt.
- Vorgang: Übergabe erfolgt über `handover_case_items` an eine zweite aktive Person. Der Test prüft die vom Trigger erzeugte Protokollzeile. Büro-Aufgaben aus Vorgangsschritten werden ebenfalls aufgeräumt.
- Fallakte: Das Szenario `case-file-lifecycle` legt eine Akte mit Typ, Größe und Standard-Sichtbarkeit `private` an, prüft den Wechsel des Bearbeitungsstatus samt Statusverlauf, Beteiligte, Notiz und Verlauf sowie die Verknüpfung von Kontakt, Aufgabe (über `create_case_file_task`), Termin und Brief und liest die Zählwerte über `get_case_files_with_counts`. Der Unterschied zum Vorgang ist Teil des Szenarios: Die Akte ist ein Container ohne Ball und nächsten Schritt, der Vorgang an ihr führt Ball und Schritt, erbt seine Sichtbarkeit von der Akte (`user_can_access_case_item`) und bleibt nach dem Löschen der Akte mit `case_file_id = null` bestehen. Nicht geprüft bleibt die Dokumentverknüpfung (echte Datei); die Themenverknüpfung prüft `topic-linking`.
- Themen: Das Szenario `topic-linking` legt Themen über `ensure_topic` an (Bereinigung, Groß-/Kleinschreibung, 2–40 Zeichen), prüft die Anlageregel je Modul aus `topic_module_settings`, verknüpft einen Vorgang über `intake_payload` (Trigger `sync_case_item_topics`) und direkt (Trigger `set_topic_link_tenant`), sperrt Duplikate und belegt mit `merge_topics` die Weiterleitung samt mitgezogenen Verknüpfungen und die Zählwerte aus `topic_usage`. Die Modul-Steuerung wird auf der vorhandenen Standardzeile geändert und sofort wiederhergestellt. `knowledge_question_topics` hat nur eine Lesepolicy; geprüft werden Lesbarkeit und die Abweisung eines direkten Client-Inserts, nicht eine UI-Verknüpfung.
- Terminanfrage: Anfangsstatus `open`, Sperre direkter Statusänderungen, Zusage über `decide_appointment_request`, Terminverknüpfung und abgewiesene Wiederholung ohne zweiten Termin.
- Zugriffsschutz: RLS-Schreibsperre bei nicht zugehöriger Büro-ID und tatsächliche Entscheiderrolle des angemeldeten Kontos. Für beide Seiten der Rollenmatrix mit Büroleitung/Abgeordneten und Mitarbeiterkonto ausführen.
- Mitarbeitergespräche: Das Szenario `employee-meetings` legt Anfrage und zwei echte Termine an, prüft das Sieben-Tage-Fenster der Vorbereitung (55000 außerhalb), die nutzereigenen privaten Notizen, eine Maßnahme über die RPC sowie die Freigabesperren (direkte Statusänderung 42501, vorzeitige Freigabe/Bestätigung/Wiedereröffnung 22023, veralteter Autosave PT409 mit HTTP 409, abweichender Freigabe-Hash bei der Bestätigung ebenfalls PT409). Den positiven Pfad (Abschluss → Freigabe → Bestätigung → Wiedereröffnung → Einspruch) führt `selftest_employee_protocol` mit den echten RPCs aus und rollt alle Schreibzugriffe in einer Untertransaktion zurück; der Schritt prüft anschließend, dass Status, Freigabe-Hash, Auditzeilen, Maßnahmen-Aufgabe und letzter Gesprächstermin unverändert sind.

  Bewusste Grenze, nicht nur ein Vorbehalt: Ein dauerhaft freigegebenes Gespräch entsteht im Selbsttest nicht. `guard_employee_protocol` macht jedes Gespräch mit Auditzeile unlöschbar, und `employee_meeting_audit` ist für Clients nur lesbar; es gibt deshalb keinen Aufräumpfad für den positiven Freigabelauf. Nicht geprüft sind damit die Zustellung der Freigabe-Benachrichtigung und alle Wirkungen, die erst nach einem persistierten Freigabelauf sichtbar werden. Wer diese Lücke schließen will, braucht einen privilegierten, auf Selbsttest-Datensätze begrenzten Aufräumweg oder eine serverseitige Testdaten-Zuordnung — beides gibt es derzeit nicht, und der Freigabe-Schutz darf dafür nicht aufgeweicht werden.

Reine Geschäftsregeln brauchen keine Anmeldung und keinen Datenbankzugriff. Die reguläre Route `/selftest` bleibt durch die Anmeldung geschützt.

## Abdeckung

`npm run update:selftest-coverage` liest Tabellen aus den generierten Supabase-Typen und Szenarien über den TypeScript-Parser. Es aktualisiert Schema-Snapshot, UI-Daten und `docs/selftest-coverage.md`. Nur in der Registry enthaltene Szenarien zählen.

„Szenario vorhanden“, „Ausbau offen“ und „ausgenommen, nicht geprüft“ sind getrennt. Deklarierte Tabellen/Schreibfelder sind keine gemessene Code-Coverage und kein Nachweis eines bestandenen Laufs. Neue nicht eingeordnete Tabellen, unbekannte Szenario-Tabellen und veraltete Berichte lassen `npm run check:selftest-coverage` fehlschlagen. Bestehende offene Fachbereiche bleiben sichtbar, ohne ein vollständiges Testversprechen abzugeben.

## Lokale Prüfungen und CI

```sh
# Der vorhandene ESLint-Peer-Versionskonflikt erfordert aktuell dieses Installationsflag.
npm ci --legacy-peer-deps
npm run check:selftest-coverage
npm run test:selftest:coverage-check
npm run typecheck:app-selftest   # tsconfig.app.json und tsconfig.selftest.json (vor dem Push)
npm run test:selftest
npm run build
```

`npm run typecheck:app-selftest` ist das gemeinsame Typ-Gate: Es prüft die App-Konfiguration und die Selbsttest-Konfiguration nacheinander. Ein reines `npx tsc --noEmit` genügt dafür nicht, weil die Wurzel-`tsconfig.json` nur Referenzen ohne Dateien enthält und damit nichts prüft. Die Projekt-CI führt dasselbe Gate als eigenen Schritt aus; die eigenständige CI in `.github/workflows/selftests.yml` führt diese Center-Prüfungen und den öffentlichen Browsertest verbindlich aus. Fehlgeschlagene Prüfungen werden nicht automatisch heruntergestuft. Die übrige Projekt-CI und ihre breitere Testsuite bestehen daneben weiter.

Die bisherigen Speichersimulationen heißen ausdrücklich Modell-Smokes (`npm run test:model-smoke`). Bestehende `test:e2e:smoke-*`-Aufrufe bleiben als Kompatibilitätsaufrufe erhalten und weisen in ihrer Ausgabe auf den simulierten Umfang hin. Echte Browsertests laufen mit `npm run test:e2e`.

## Browsertests

```sh
npm ci --prefix e2e
npx --prefix e2e playwright install chromium
npm run test:e2e -- --project=public
```

Ohne `E2E_BASE_URL` startet Playwright den lokalen Vite-Server. Der öffentliche Test kontrolliert die Anmeldungssperre. Bei bereits installiertem Chromium lässt sich dessen Pfad mit `PLAYWRIGHT_CHROMIUM_EXECUTABLE` setzen.

Die Live-Suite meldet sich über die echte Anmeldeseite an, wählt das konfigurierte Büro, startet die drei Fachabläufe im Center und prüft Ergebnis, Cleanup, Berichtsexport und Wiederherstellung nach Neuladen. Zugriffsschutz läuft mit beiden Rollen. Es werden keine Backend-Antworten gemockt. Damit wird die Bedienung des Centers mit tatsächlichem Backend geprüft; Klickpfade durch sämtliche Fachoberflächen, ein realer E-Mail-Versand und externe Kalenderanbieter sind weiterhin eigene Ausbaustufen.

Erforderliche Umgebungsvariablen bzw. GitHub-Secrets:

| Name | Inhalt |
|---|---|
| `E2E_BASE_URL` | URL der Anwendung mit Testbüro |
| `E2E_TENANT_ID` | ID des ausschließlich für die Tests vorgesehenen Büros |
| `E2E_LEAD_EMAIL`, `E2E_LEAD_PASSWORD` | Testkonto mit Rolle `bueroleitung` oder `abgeordneter` |
| `E2E_STAFF_EMAIL`, `E2E_STAFF_PASSWORD` | Zweites Testkonto mit Rolle `mitarbeiter`, im selben Testbüro |

Beide Konten müssen aktive Mitglieder des Testbüros sein. Die Live-Suite läuft explizit mit `E2E_LIVE=1 npm run test:e2e -- --project=live` oder über den manuellen Workflow mit `run_live=true`. Fehlt dann die Konfiguration, schlägt der Aufruf fehl. Ohne Aktivierung sind Live-Tests als übersprungen ausgewiesen. Passwörter gehören nicht in eingecheckte Dateien. Live-Tests speichern keine Browsertraces, Videos oder Session-Dateien mit Zugangsdaten.

## CI-Reparatur und isolierte Rollenprüfung

Die Parser-CI nutzt `.github/workflows/requirements.txt` und prüft den tatsächlichen CLI-Einstieg (`--help`) sowie die Parser-Unit-Tests. Veraltete Download-/Schema-CLI-Parameter werden dort nicht mehr verwendet. Parser, Sicherheitsprüfungen, Node-Qualitätsprüfungen und Unit-Tests laufen unabhängig, damit ein früher Fehler andere Ergebnisse nicht verdeckt. Fehlgeschlagene erforderliche Modelltests werden nicht automatisch heruntergestuft.

Auch bei einem veralteten Abdeckungsbericht führt die Center-CI die weiteren unabhängigen Prüfungen aus; der Berichtfehler lässt den Job weiterhin fehlschlagen. Vor Änderungen an Szenarien: `npm run update:selftest-coverage` ausführen und die generierten Berichte mit übernehmen.

Zusätzlich läuft eine isolierte PostgreSQL-Prüfung ohne Netzwerkverbindung zur Anwendungsdatenbank:

```sh
npm ci --prefix tests/database
npm --prefix tests/database test
```

Sie führt die vorhandenen Migrationsfunktionen für Notiz/Aufgabe/Entscheidung mit Rollback und Idempotenz aus. Ein zweiter Ablauf verwendet die tatsächliche Terminanfragen-Migration einschließlich RLS und Freigabe-RPC unter `SET ROLE authenticated`: Mitarbeiter darf anlegen, darf nicht entscheiden; Büroleitung sagt zu; eine echte zweite Büro-ID bleibt getrennt; Wiederholung erzeugt keinen zweiten Termin; Testdaten werden gelöscht. Die dazu nötigen Benutzer-/Mitgliedschafts- und Termin-Tabellen sind isolierte Fixtures. Das bestätigt diese SQL-Regeln, ersetzt aber keinen angemeldeten Browserdurchlauf gegen die bereitgestellte Anwendung.

Der Live-Browseraufruf wurde lokal versucht und scheitert ohne die sechs `E2E_*`-Einstellungen ausdrücklich an der Konfigurationsprüfung. Dafür sind Testbüro und beide Testkonten in den geschützten Umgebungseinstellungen oder GitHub-Secrets zu hinterlegen; keine Passwörter im Chat oder Repository ablegen.

### Verifizierter Reparaturstand

- Gezielte Center-Suite: 60 Tests bestanden; Center-Typprüfung und Abdeckungsprüfung bestanden.
- Parser: CLI-Einstieg sowie drei Unit-Tests mit der vorhandenen Requirements-Datei bestanden.
- Isolierte Datenbank: beide SQL-Workflow-Suiten einschließlich Mitarbeiter-/Büroleitungsprüfung bestanden.
- Öffentlicher Browser-Test und Produktionsbuild bestanden.
- Die breite Vitest-Suite bleibt separat rot: 30 Tests fehlgeschlagen, 438 bestanden, zusätzlich sieben nicht geladene Testsuiten (19 fehlgeschlagene Dateien insgesamt). Betroffen sind unter anderem veraltete/hochgezogene Mocks, Mandanten-Hooks, Editor-Tests und Sanitizer-/Automationsprüfungen. Diese Ergebnisse werden nicht durch Skip-/Pass-Flags ausgeblendet.
- Der bestehende Security-Dokumentationscheck scheitert außerdem beim Einlesen der Markdown-Trennzeile der Funktionsmatrix. Auch dieser unabhängige Befund bleibt sichtbar und ist nicht Gegenstand der Center-Typkorrektur.
