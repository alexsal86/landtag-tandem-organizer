# Roadmap Aufgaben

# Notiz-Zugriffsfehler (05.12.2026)
- [x] Fehlendes Ausführungsrecht für quick_note_owned live repariert; Eigentümerprüfung ohne erhöhte Rechte, Bürogrenzen und anonyme Sperre erhalten.
- [x] Notizliste, Archiv/Papierkorb und Freigabepfade im Code geprüft; 27 isolierte Datenbankprüfungen bestanden, bestehende Notizinhalte unverändert.
- [ ] Angemeldete Notizansicht live prüfen — externe Supabase-Testsitzung nicht verfügbar.

# Ausstehende Migrationen einspielen (28.11.2026)
- [x] 34 Dateien ab `20261128260000` gegen die Live-Objekte abgeglichen; Teilinstallation mit fehlender zentraler Zustelltabelle festgestellt.
- [x] Vollständige Kette in Dateireihenfolge eingespielt: Zustell-Outbox, Vorgangs-Zeitleiste, Quick Notes und Selbsttestfunktionen.
- [x] Live geprüft: zentrale Tabellen/Spalten, verbindliche Versuchskennungen, Sicherheits-Hüllen, Quick-Notes-Rechte und vier aktive Zeitjobs vorhanden; angemeldete Selbsttests nicht ausgeführt.

# Vorgang, Dark Theme und Preview (27.11.2026)
- [x] Vorhandene Sofortspeicherung und inbound-Selbsttest geprüft; Erfassen gegen Doppelklick gesichert und Bürofilter ergänzt.
- [x] Dark-Mode-Karten/Popovers angehoben und Sonnenblumen-Schalter ins Sidebar-Benutzermenü aufgenommen.
- [x] Gemeinsamen Preview-Schutz für App- und Push-Registrierung ergänzt; nur eigene Shell-Caches bereinigen.
- [x] Zwölf gezielte Tests bestanden; Browser: keine Preview-Worker, Dark-Card-Token 7 %, Vorschau-Build OK; Katalog aktualisiert, Check/Audit bestanden.
- [ ] Gesamter Katalog-Test und bestehende Provider-Tests — Altfehler: unzugeordneter storage_folder_uuid-Helfer bzw. unvollständiger useAuth-Testmock; außerhalb der drei gewünschten Änderungen.
- [ ] Angemeldeten Vorgangs- und Sidebar-Ablauf prüfen — verwaltete Testsitzung für externes Supabase nicht verfügbar.

# Aufgabenpakete im Automatisierungs-Hub (21.11.2026)
- [x] Neun bestehende Pakete einschließlich Fristen und Unteraufgaben als manuelle Regeln migriert; separate Pakettabelle und Spezialfunktionen entfernt.
- [x] Paketaktion im gemeinsamen Regel-Editor, Aufgaben-Vorlagendialog und Ausführer verbunden.
- [x] Alte Paket-Links auf die Regelübersicht normalisiert und getrennten Paket-Reiter entfernt.
- [x] Umwandlung, Validierung, Rechte und Navigation: 70 Frontend-/Selbsttests, 3 Edge-Rechte-Tests und Vorschau-Build bestanden.
- [ ] Angemeldeten Gesamtablauf prüfen — externe Supabase-Testsitzung nicht verfügbar.

# Super-Admin: Wahldaten- und Mandatswerkbank (16.11.2026)
- [ ] Periodenstammdaten als kompakte Tabelle mit Vollständigkeitszählern und Inline-Bearbeitung.
- [ ] Wahlkreise, Mandate und Kandidaturen der ausgewählten Legislaturperiode als tabellarische Pflegegrids mit Datenqualitätshinweisen.
- [ ] Geprüften CSV-/Excel-Einfügeimport für Kandidaturen mit ausdrücklicher Personenzuordnung und atomarem Datenbank-Import.
- [ ] Periodenübergreifendes Abgeordnetenregister mit bestehender GitHub-Porträtverwaltung und ausdrücklicher Mandatszusammenführung.
- [ ] Import- und Qualitätsregeln durch Vitest und einen Logik-Schritt im Selbsttest-Center absichern.
- [ ] Angemeldeten Super-Admin-Gesamtablauf mit echter Supabase-Sitzung prüfen — externe Supabase-Testsitzung nicht verfügbar.

# Log-Aufkommen reduzieren (22.11.2026)
- [x] Entscheidungsdaten über einen gemeinsamen TanStack-Query-Cache ohne doppelte Minuten-Timer laden.
- [x] Einen gemeinsamen Realtime-Kanal für Dashboard- und Entscheidungsänderungen mit gezielter Cache-Aktualisierung einrichten; zwölf Tabellen live in der Realtime-Publikation.
- [x] Übrige Dashboard- und Team-Ritual-Abfragen auf fünf Minuten drosseln, lokale Uhrzeit-Anzeigen unverändert minütlich aktualisieren.
- [x] UUID-Fehler beim Erzeugen und Schließen der Feedback-Erinnerungen live korrigiert.
- [ ] E-Mail-Hintergrundlauf auf alle zwei Stunden umstellen — blockiert durch `Job 6 does not exist or you don't own it`; sowohl eingeschränkter SQL- als auch Migrationszugang dürfen den fremden Job nicht ändern.
- [x] Vollständige Typprüfung, Vorschau-Build, Lint und 13 gezielte Tests bestanden.
- [ ] Angemeldeten Realtime-Klickablauf und tatsächliche Vorher/Nachher-Lograte prüfen — externe Supabase-Testsitzung nicht verfügbar.

# Log-Aufkommen reduzieren (15.11.2026)
- [x] Zentrale Statusverwaltung, gemeinsamer Profil-Cache und höchstens ein Aktivitäts-Write pro fünf Minuten; drei Regressionstests bestanden.
- [x] Fälligkeitsfunktion für geplante E-Mails migriert und im Leerlauf ohne Versand ausgeführt.
- [x] Sechs ursprünglich aktualisierte Funktionen sowie 15 Funktionen mit reduzierter Mandanten-/Matrix-Protokollierung deployt; unberechtigter Aufruf mit 403 geprüft.
- [x] Gesamtbuild OK, gezieltes Lint ohne Fehler, Anmeldeseite in Chromium sichtbar; angemeldeter Statusfluss mit externem Supabase nicht prüfbar.
- [ ] Cron-Bereinigung blockiert: `permission denied for table job` auch nach Grant; doppelte E-Mail- und Matrix-Jobs sowie zwei 15-Minuten-Prüfungen bleiben aktiv.
- [ ] Tatsächliche Vorher/Nachher-Lograte messen — Analytics-Zugang liefert aktuell keine Datensätze; bisher nur codebasiertes Einsparpotenzial.

# Aktueller Build-Fehler
- [x] Typfehler in bestätigten Wahlkreisgrenzen behoben; automatische Prüfung meldet Build OK, 26 gezielte Tests bestanden.
- [ ] Sichtbare Vorschau prüfen — lokaler Vorschauzugriff läuft auch nach Neustart in ein Zeitlimit.

# Tenant-Härtung: privilegierte Funktionen und Trigger
- [x] Gemeinsame Büroprüfung und 15 Funktionen gehärtet: eindeutige Auswahl, Rollen im Zielbüro, Kalender/Briefe/Kontakte/Workflows/Automation/Einladungen/Verwaltung; Matrix-Absenderfälschung blockiert.
- [x] Schutztrigger auf 176 Tabellen aktiv; Elternreferenzen und unveränderliche Büro-ID geprüft, Sicherheitsselbsttest ergänzt.
- [x] Geänderte Funktionen ausgerollt; 24 Logiktests, isolierte PostgreSQL-Negativtests und Live-401-Anfragen bestanden.
- [ ] Angemeldete Mehrbüroflüsse prüfen — externe Supabase-Testsitzung nicht verfügbar.
- [ ] Gesamtaudit übriger Push-, Benachrichtigungs-, News- und Schedulerpfade abschließen; vollständige Tenant-Sicherheit noch nicht bestätigt.

# Strikte Mandantenisolation
- [x] Aktiven Mandanten zentral für alle Tabellen/Ansichten mit `tenant_id` erzwingen; fremde Filter und Schreibzugriffe ablehnen.
- [x] Cache und verspätete Antworten beim Benutzer-/Mandantenwechsel trennen; Schema-Drift-Check und Selbsttest ergänzen.
- [ ] Mehrfach-Mitgliedschaft mit zwei realen Büros und echter Anmeldung durchklicken — externe Supabase-Testsitzung nicht verfügbar.
- [ ] Kindtabellen ohne eigene `tenant_id`-Spalte im zweiten Schritt statisch auf verbindliche Elternfilter prüfen; Datenbank-RLS bleibt dafür weiterhin maßgeblich.

# Kalender-Reparatur
- [x] Administrationsparameter auf die Administrationsseite begrenzen.
- [x] Kalender-Abwesenheiten ohne nicht vorhandenen Fremdschlüssel laden — 6 Kalender-Tests bestanden.
- [x] Kalender-Navigation unabhängig von Besuchsmarkierungen öffnen; Kalender-Gruppenklick öffnet Hauptkalender.
- [ ] Angemeldeten Kalender prüfen — externe Supabase-Testsitzung nicht verfügbar.

# Dependency security
- [x] Update affected direct dependencies and refresh transitive resolutions in both lockfiles.
- [x] Verify advisory version floors, run relevant tests, and check the preview build.
- [x] Report dependencies blocked by licensing or unavailable compatible patched releases.
- [ ] Resolve expo/expo-router security constraints — coordinated mobile SDK upgrade required.
- [ ] Resolve xlsx advisories — existing licensing restriction requires an approved replacement or licensing decision.
- [ ] Resolve additional low-severity deepmerge/elliptic advisories — incompatible upstream constraints or no patched release.

- [x] Anstupsen (Rules, RPCs, UI, Tests, Selftest)
- [x] Erinnerung mit freier Uhrzeit
- [x] Erinnerung ohne geöffnete App (stündliche Benachrichtigung)
- [x] Checkliste innerhalb einer Aufgabe
- [x] Mehrfachauswahl: gebündelt übergeben / Frist verschieben / anstupsen
- [x] Schnelles Abstimmen direkt in der Aufgabe
- Alte Aufgabenansicht bleibt erhalten (nicht löschen)

# Jour Fixe – Plattformintegration
- [x] Redaktion, Abwesenheiten, Veranstaltungen, Briefe und Fristenradar als Systempunkte
- [x] Terminanfragen und Briefings in Agenda und Fokusmodus
- [x] Entscheidungsrückschrieb über echte IDs und sichere Folgeaufgaben mit Stafette
- [x] Regeln, Archivierungstests und Selbsttest ergänzen
- [ ] Angemeldeten Gesamtablauf und Datenbank-Selbsttest prüfen — keine verwaltete Testsitzung für externes Supabase verfügbar
- Beide Jour-Fixe-Ansichten bleiben getrennt.

# Automatisierungs-Hub
- [x] Jahresroutinen tief in Regel-Assistent, Zeitsteuerung und Verlauf integriert; bestehende Abschlüsse erhalten, Funktionen ausgerollt.
- [x] Jahresübersicht, sichere Systemaktionen, 40 Regressionstests und zurückgerollter Datenbank-Gesamttest erfolgreich.
- [ ] Neue Jahresroutine angemeldet im Assistenten speichern und Aufgabe öffnen — externe Supabase-Testsitzung nicht verfügbar.
- [x] Phase 1: Jahresaufgaben atomar ins Stafetten-System übergeben und Abschluss synchronisieren
- [x] Phase 1: Regeln, Datenbank-Verknüpfung und Selbsttests absichern
- [x] Phase 2: Regeln/Workflows und RSS-Navigation zusammenführen
- [x] Phase 2: Alte Links und Selbsttest absichern — 22 gezielte Tests bestanden
- [ ] Phase 2: Gemeinsame Reiter angemeldet durchklicken — externe Supabase-Testsitzung nicht verfügbar
- [x] Phase 3: Jährliche, monatliche und quartalsweise Stichtage samt Monatsende im Regel-Builder ergänzen
- [x] Phase 3: Terminberechnung, doppelte Ausführung, Vorlagen und Selbsttest absichern — 10 gezielte Tests und 2 Edge-Tests bestanden
- [x] Phase 3: Sichere stündliche Zeitsteuerung ausrollen und prüfen — signiert 200, ohne Signatur 403
- [ ] Phase 3: Regel mit Anmeldung speichern und erzeugte Aufgabe in der App prüfen — externe Supabase-Testsitzung fehlt
- [ ] Älteren Dispatcher-Test prüfen — gültige Testvorlage wird durch vorhandene zyklische Aktionsreferenzen abgelehnt
- [ ] Angemeldeten Jahresaufgaben-Gesamtablauf prüfen — externe Supabase-Testsitzung fehlt

# Plattformweite Themen (Option B)
- [x] Themen beim Tippen anlegen, Zusammenführen für Büroleitung, alte Tags übernommen
- [x] Fallakten nur noch mit Themen-Box; Wissens-Tags spiegeln Themen
- [x] Kontakt-/Dokument-Tags laufen automatisch in Themen (DB-Abgleich)
- [x] Querschnittsansicht pro Thema (/themen)
- [ ] Angemeldet prüfen — externe Supabase-Testsitzung nicht verfügbar

# Büro-Team-Features — Phase 1: Zuständigkeiten & Matrix (13.11.2026)
- [x] Eigener Branch `feat/employee-responsibilities-phase-1`; PR-Text in `docs/prs/phase-1-employee-responsibilities.md` vorbereitet.
- [x] Wiederholbare Migration: Ausschüsse, Regionen mit optionalem Wahlkreisverweis und Zuständigkeiten; genau passende Referenzen, Tenant-FKs, Unique-Indizes, RLS-Lesen und rollengeprüfte Schreib-RPCs.
- [x] Zusammenführen von Ausschüssen/Regionen und Erweiterung des Themen-Merge; Primärzuständigkeit bei Doppelungen erhalten.
- [x] Reine Vorschlags-/Lückenlogik, 14 neue Vitest-Tests und registrierte Selbsttest-Schritte für Logik, Übergabe und Tenant-/Rollengrenzen.
- [x] Matrix und Zuständigkeitsprofile unter `/employee`; Themen-Box wiederverwendet, Bearbeitung auf Leitung/Abgeordnete begrenzt.
- [x] Bestätigte Vorschläge bei Fallakten/Vorgängen/Aufgaben und Kontakt-Aufgaben; Übergaben über RPCs mit unverändertem Ball-Typ. Region/Ausschuss sind bei Fallakten/Aufgaben Vorschlagseingaben, bei Vorgängen zusätzlich Intake-Daten.
- [x] Themen beim Tenant-Wechsel zurücksetzen und verspätete Antworten verwerfen; Kontakt-Themen erst nach Tenant-Prüfung laden. Abwesenheiten nur über aktive Tenant-User-IDs, ohne Gründe.
- [x] Isolierter PGlite-Test mit echter Migration zweimal, zwei bevölkerten Tenants, Rollen/anon, gesperrten Direktzugriffen, Referenzintegrität, Merge und wiederholter Übergabe erfolgreich.
- [x] Feature-Strict-Typecheck (inkl. neuem Selbsttest-Szenario), Mitarbeiter-/Knowledge-Typecheck und Build erfolgreich; neuer Code ohne Lint-Warnungen. Betroffene Altdateien haben weiterhin vorhandene Warnungen, aber keine Lint-Fehler.
- [x] Matrix mit Chromium und gemocktem Service geprüft (Lücken, Sekundärzuständigkeit speichern, reine Leseansicht); Route ohne Sitzung führt zur Anmeldung.
- [ ] Gesamtchecks grün: Gesamt-Vitest nach Einbeziehen von `main` (`5eaf988b9`): 656 bestandene und 33 fehlgeschlagene Tests in denselben 21 fehlerhaften Dateien; Ausgangscommit `8333462be` reproduziert dieselben 21 fehlerhaften Dateien (32 fehlgeschlagene Tests, Parser-Suite bereits beim Import defekt). Breite Selftest-/Komponenten-/Features-Typechecks sind schon im Ausgangsstand rot; keine zusätzlichen Fehler pro Datei/TS-Code.
- [ ] Echte Supabase-Session: Live-Migration, bestehende Produktions-Trigger/RLS im Zusammenspiel, Anmeldung und persistente Selbsttest-Läufe noch nicht geprüft. PGlite verwendet ein isoliertes Minimalschema mit den benötigten bestehenden Helfer-/Tabellenschnittstellen.
- [x] Draft-PR veröffentlicht: https://github.com/alexsal86/landtag-tandem-organizer/pull/1422 (über verbundenen GitHub-Dienst; CLI-API ist gesperrt).
- [ ] Phase 1 vollständig abnehmen (Bestandsfehler und echte Sitzung offen). Phase 2 entfällt laut aktualisiertem Auftrag; Phase 3 ist ausdrücklich zur Umsetzung freigegeben.

# Büro-Team-Features — Phase 3: HR-Onboarding & Offboarding
- [x] Eigener Branch `feat/employee-lifecycle-phase-3`; Phase 1 inzwischen zusammengeführt, separater PR gegen `main`; keine Phase 2.
- [x] Beschäftigungsdaten und Mentor:in; tenant- und rollenbeschränkte RPCs, RLS und aktualisierte Supabase-Typen.
- [x] Bestehende Routine-Pakete um personenbezogenen Start, Eintritt/Austritt, Phasen, Pflicht und Nachweis ergänzt; keine zweite Engine, vorhandener 15-Minuten-Dispatcher bleibt zuständig.
- [x] Drei editierbare Rollenvorlagen und allgemeines Offboarding im bestehenden Routinen-Editor unter Administration; laufende Pakete behalten ihre Snapshots.
- [x] HR-Tab unter `/employee`: Pflicht-/Optionalfortschritt, eigene Punkte, Nachweisbestätigung durch Leitung und Dokumentverweise. Kein Vermischen mit Produkt-Onboarding und keine Ausweis-/Schlüsselnummern.
- [x] Team-Erinnerungen für Pflichtpunkte und Austritte; manuelle sowie täglich deduplizierte Benachrichtigungen durch den vorhandenen Dispatcher.
- [x] DSGVO-Nachweise mit Datum und bestätigender Person; normale Aufgaben-Haken können die Nachweissperre nicht umgehen.
- [x] Minimale Offboarding-Abhängigkeit `handover_tasks_to_deputy`: Tenant/Rolle/Empfänger prüfen, Ball-Typ erhalten, HR-Aufgaben ausnehmen, wiederholbar ohne doppelte Übergaben.
- [x] Sieben gezielte Vitest-Tests, HR-/Mitarbeiter-Typecheck, Feature-Lint und fokussierter PGlite-Test; Migration wiederholt, Rollen/Tenants, echter Start und Wiederholung, Nachweis, Übergabe und tägliche Erinnerungen geprüft. Neue Selftest-Schritte registriert.
- [ ] Live-Migration, echte Supabase-Sitzung, HR-Selbsttest auf der externen Instanz und Zustellung durch den echten Cron-Job prüfen. PGlite nutzt isolierte Fixtures.
- [ ] Gesamtsuite/Browser-Testserie bewusst nicht erneut ausgeführt: aktueller Auftrag verlangt weniger Tests. Bekannte Bestandsfehler aus Phase 1 bleiben separat dokumentiert.

# Team-Rituale – Phase 1
- [x] Freiwilliges Widget `weekly_question`, standardmäßig nicht in bestehenden Layouts; Mandant standardmäßig ausgeschaltet.
- [x] Fragenbank mit 20 neutralen Fragen, Verwaltung für tenant-lokale Büroleitung/Abgeordnete, archivieren statt historische Fragen löschen.
- [x] Berliner Wochenfrage beim ersten Abruf ab Montag, Unique-Index und Tenant-Sperre für idempotente Vergabe; keine Wiederholung vor vollständigem Durchlauf.
- [x] Eigene Antworten bis 280 Zeichen nur per RPC; Abmelden löscht eigene Antworten.
- [x] Freiwillige Datumsfelder pro Person/Mandant in `team_ritual_profiles` mit separater Sichtbarkeitsfreigabe. Dashboard-Wochenvorschau und Konfetti auf Wunsch; 29.02. in Gemeinjahren am 28.02.
- [x] RLS und Tenant-/Rollenprüfungen; alle Schreibaktionen per RPC, keine direkten Client-Schreibrechte.
- [x] GDPR-Kontolöschung über bestehendes `manage-tenant-user/deleteUser` entfernt Profilfelder und Antworten per `auth.users`-FK-Cascade; Entfernen/Deaktivieren der Mitgliedschaft löscht tenant-lokale Rituale. Bestehende Kontakt-GDPR-Löschung bleibt getrennt, da diese Daten ausschließlich Benutzerkonten gehören.
- [x] Ein Unit-Test-File für reine Regeln und Logic-Selbsttest-Schritte; keine neuen Abhängigkeiten.
- [ ] Migration in Supabase anwenden und mit echter Anmeldung prüfen: Mandantenisolation, Büroleitungsrechte, Opt-in/Opt-out, eigene Antwort ändern/löschen, paralleles `ensure_weekly_question`, Widerruf und GDPR-Kontolöschung — keine angemeldete Supabase-Testsitzung verfügbar.
- Optionale Benachrichtigung „Neue Frage der Woche“ nicht aktiviert; keine automatische Nachricht ohne Einwilligung.
- Phasen 2–4 bleiben außerhalb dieses Commit-Satzes.
- [x] Gezielte lokale Checks: `npx vitest run src/features/team-rituals/logic.test.ts` (4 Tests bestanden); ESLint aller geänderten TS/TSX-Dateien (0 Fehler, 20 bestehende Warnungen); `npx tsc -p tsconfig.app.json --noEmit --types node,react,react-dom,vite/client` erfolgreich. Die explizite Typenliste umgeht den bestehenden defekten `@types/react-grid-layout@2.1.0`-Stub; der unveränderte Standardaufruf bleibt dadurch blockiert.
- Lokale Paketinstallation ohne Manifest-/Lockfile-Änderung: bestehende Peer-/Lockfile-Inkonsistenz verhindert `npm ci`; deshalb `npm install --legacy-peer-deps --ignore-scripts --no-package-lock --no-save`.
- [x] Integration auf aktuellem `main`: additive Konflikte in Roadmap, Selbsttest-Registry und RPC-Typen zusammengeführt; fehlende `regionIds`/`committeeIds` beim Aufgabenformular-Reset aus parallel integrierter Zuständigkeitsmatrix ergänzt.
- [x] Phase-3-PR veröffentlicht: https://github.com/alexsal86/landtag-tandem-organizer/pull/1423

# Team-Rituale – Ergänzungen zur Phase 1
- [x] Reiter „Team-Rituale“ unter `/employee?tab=rituals` für alle aktiven Mitglieder; Fragenbank und Mandantenfreigabe für Abgeordnete und Büroleitung. Dashboard verweist direkt darauf.
- [x] Eintrittsjubiläen automatisch aus `employee_settings.employment_start_date`, ohne persönliche Teilnahme-/Geburtstagsfreigabe. Schmale tenant-geprüfte Projektion statt Erweiterung der HR-Leserechte. Das doppelte Eintrittsdatum im Ritualprofil wird geleert und nicht mehr verwendet.
- [x] Geburtstage bleiben freiwillig; Kalenderwoche und Konfetti berücksichtigen automatisch ermittelte Jubiläen.
- [ ] Migration `20261113160500_team_ritual_employee_access.sql` anwenden und Rollen, zugeordnetes Eintrittsdatum und Mandantenwechsel mit echter Anmeldung prüfen — externe Supabase-Testsitzung fehlt.
- [x] Gesammelte gezielte Prüfungen nach Phasen 2–4: 8 reine Logiktests bestanden, ein Typecheck mit dokumentierter expliziter Typenliste erfolgreich, ESLint 0 Fehler/19 bestehende Warnungen. Keine Hook-/Komponenten-/Datenbanktests.

# Team-Rituale – Phase 2: Zwei Wahrheiten, eine Lüge
- [x] Drei private Aussagen mit separater Quizfreigabe unter Mitarbeiter → Team-Rituale; Monatswidget `two_truths` und freiwilliger Onboarding-Schritt „Lerne dein Team kennen“ nur bei aktiviertem Mandantenfeature.
- [x] Gemeinsames Monatsquiz mit Berliner Monatsschlüssel und eindeutiger Mandant/Monat-Vergabe; nur aktive, freiwillig teilnehmende Personen mit freigegebenen Aussagen werden gewählt.
- [x] Lösung ausschließlich nach eigener Antwort über `answer_two_truths_quiz`; Quiz-/Antwort-/Geheimnistabellen ohne Client-Leserechte, keine Punktetabelle. Der separate Profil-Editor darf ausschließlich die eigene Lügenmarkierung laden.
- [x] Entzug der Freigabe, Teilnahmeende, Kontolöschung und Mitgliedschaftsentzug entfernen Quizdaten über geprüfte RPCs, Trigger und Cascades. Ein neuer Logic-Selbsttest-Schritt, kein zusätzliches Unit-Test-File.
- [ ] Migration `20261113161000_team_two_truths.sql` anwenden; Payload vor/nach Antwort, wiederholte/parallele Antwort, Monatswechsel, Freigabeentzug und GDPR mit echter Anmeldung prüfen — externe Supabase-Testsitzung fehlt.

# Team-Rituale – Phase 3: Mandats-Bingo
- [x] Mobiles 3×3-Widget `mandate_bingo`, freiwilliger lokaler Start, zurücksetzen/beenden und vorhandenes Konfetti bei Bingo. Keine Punkte, Streaks oder Ranglisten.
- [x] Ausschließlich lokale Auswahl je Benutzer/Mandant; Wochen-/Konfigurationswechsel beginnt neue Runde. Nur neutrale Feldkonfiguration liegt tenant-geschützt in der Datenbank.
- [x] 12 neutrale Standardfelder und Pflege durch Abgeordnete/Büroleitung unter Mitarbeiter → Team-Rituale; Schreibaktionen nur per RPC mit Rollen-/Tenant-Prüfung.
- [x] Pure `checkBingo`, ein kleines zusätzliches Unit-Test-File und ein Logic-Selbsttest-Schritt.
- [ ] Migration `20261113162000_team_bingo.sql` anwenden; Konfiguration mit Leitungs-/Mitarbeiterkonto und Tenantwechsel angemeldet prüfen — externe Supabase-Testsitzung fehlt.

# Team-Rituale – Phase 4: Vorlagen statt Zusatz-Engine
- [x] Drei editierbare `officeRoutineTemplates`: „Walk & Talk mit Eis-Check“, „Heimat-Snack im Büro“ und „Mini-Ausflug im Wahlkreis“.
- [x] Automatisch im vorhandenen Automatisierungs-Hub und Regel-Assistenten verfügbar; Planungstermine, Arbeitsschritte und Zuständigkeiten bleiben editierbar. Vorlagen starten nichts von selbst; erst eine ausdrücklich gespeicherte/aktivierte Regel wird ausgeführt und kann im Hub wieder deaktiviert werden.
- [x] Vorhandener Jahresroutinen-Executor und vorhandene Aufgabenpakete, keine neue Engine, keine automatisch verpflichteten Teilnehmenden; ein Logic-Selbsttest-Schritt und kein zusätzliches Unit-Test-File.
- [ ] Vorlage mit echter Anmeldung übernehmen, speichern, deaktivieren und einmal regulär ausführen — externe Supabase-Testsitzung fehlt. Keine Edge-Function-Deployments oder Datenbank-Selbsttestläufe durchgeführt.

- UI-Wege, Datenannahmen, Dateiliste je Phase und Prüfgrenzen: `docs/team-rituals.md`.

# Zuständigkeiten — Mockup v2
- [x] Mockup als integrierte App-Oberfläche umgesetzt: „Nach Bereich“ / „Nach Person“, Suche, gruppierte Bereiche und direkte Zuweisung über die vorhandene RPC.
- [x] Mehrere Primärpersonen je Bereich ausdrücklich erlaubt. Änderungen betreffen ausschließlich die ausgewählte Person; keine automatische Herabstufung anderer Primärzuständiger.
- [x] Lückenfilter unterscheidet „keine Primärzuständigkeit“ von „niemand zuständig“. Bestehende allgemeine Lückenerkennung und Vorschlagslogik bleiben erhalten.
- [x] Personenkarten mit tatsächlichen Primär-/Sekundärzahlen und Rollenfokus, ohne behauptete Auslastung. Profilbearbeitung und bestehende Themen-Box erhalten; Katalogverwaltung in einem Dialog.
- [x] Bestehendes App-Theme, mobile Darstellung und Tastaturbedienung mit shadcn-Popovers; Mitglieder lesen, Leitung/Abgeordnete bearbeiten.
- [x] Vier gezielte Vitest-Tests inklusive Selbsttest-Logik, Feature-Typecheck und Lint. Chromium-Smoke mit gemocktem Service: weitere Primärperson ohne Änderung anderer Personen, Lückenfilter, Suche, Personenkarten/Profil, Mobilansicht und reine Leseansicht.
- [ ] Persistente Bedienung mit echter Supabase-Sitzung nicht geprüft. Keine neue Migration nötig; vorhandene Tenant-/Rollen-RPCs und das bestehende Datenmodell werden verwendet.

# Zuständigkeiten und Team-Rituale — Bedienungsnachbesserung
- [x] Mitarbeiterfarben und Profilbilder in Zuweisung, Matrix und Themenübersicht; sichtbarer Abstand zwischen Avatar und Name.
- [x] „Bereichstyp ändern“ direkt in „Themen verwalten“ und der Themenübersicht: Ausschuss, Stadtteil oder Gemeinde. Leitungsgeschützte, tenantgeprüfte RPC übernimmt Zuständigkeiten einschließlich mehrerer Primärpersonen und zeigt die Ziele im Mitarbeiterkatalog an. Historische Themenverknüpfungen bleiben erhalten; umgewandelte Themen werden inaktiv.
- [x] Konvertierungsverweise bleiben beim Zusammenführen von Ausschüssen/Regionen erhalten. Quellthemen können nicht versehentlich erneut zugewiesen oder über Themen-Merge entfernt werden.
- [x] App-Shell auf den Viewport begrenzt und überflüssige Mindesthöhe im Mitarbeiterbereich entfernt: Hauptinhalt bleibt scrollbar, zusätzliche Seiten-Scrollbar entfällt.
- [x] Fester Einstieg „Team-Rituale“ im Dashboard und in „Meine Arbeit“, einschließlich ausgeschaltetem Feature, fehlender Teilnahme oder Ladefehler. Freischaltung und persönliche Teilnahme bleiben ausdrücklich freiwillig.
- [x] Zehn gezielte Vitest-Tests, Logic-/RPC-Selbsttestschritte, lokale Datenbankprüfung mit wiederholter Migration, Rollen-/Tenant-Ablehnung und Konvertierung/Merge. Chromium-Smoke mit gemockten Daten für Avatarfarbe, Abstand, Scrollcontainer und Ritual-Einstieg.
- [ ] Migration `20261113180000_topic_catalog_conversion.sql` auf Supabase anwenden und mit echter Sitzung bedienen; keine externe Supabase-Testsitzung verfügbar. Vollständiger App-Typecheck trifft zusätzlich auf fehlende lokale Abhängigkeiten `pdf-lib`/`tesseract.js`; gezielte Feature-Typechecks separat geprüft.

# Funktionskatalog: rechte Spalte vollständig sichtbar (25.11.2026)
- [x] Künstliche Höhenbegrenzung der rechten Inhaltskarte entfernt; alle 16 Bereiche und Diagramme laufen jetzt über das normale Seitenscrollen.
- [x] Linke Katalogspalte beim Scrollen per sticky gehalten.
- [x] Vorher bestehende Build-Fehler behoben: TasksView-Typkonflikte (Status-Union ohne 'cancelled') und veraltete generierte Artefakte (Zustandsartefakt, Entitätskarte).
- [x] Typprüfung fehlerfrei; check:feature-catalog, audit:feature-catalog und test:feature-catalog fehlerfrei (100 Tests).
- [ ] Angemeldeten Katalogklick mit echtem Supabase-Zugang prüfen — externe Supabase-Testsitzung nicht verfügbar.
