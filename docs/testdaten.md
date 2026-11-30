# Testdaten-Verwaltung

Die Testdaten-Verwaltung liegt unter **Administration → System & Sicherheit → Testdaten**. Sie ist für Büro-Administratoren gedacht, die die Anwendung mit realistisch wirkenden Beispieldaten ansehen wollen, ohne die Daten anschließend manuell zusammensuchen zu müssen.

## Bedienung

- Jeder Fachbereich hat eine eigene Kachel mit **Testdaten anlegen** bzw. **Testdaten löschen** und einem Link in die zugehörige Oberfläche.
- **Alle Bereiche befüllen** legt nur die Bereiche an, die noch keine aufgezeichneten Testdaten haben. Bereits befüllte Bereiche werden nicht dupliziert.
- **Alle Testdaten löschen** entfernt die aufgezeichneten Zeilen, Dateien und trigger-erzeugten In-App-Benachrichtigungen aller Bereiche im aktuellen Büro.
- Vor jeder Aktion wird das betroffene Büro und die Anzahl der Datensätze genannt.
- Nach einem Fehler bleiben bereits angelegte Zeilen aufgezeichnet und können über **Testdaten löschen** entfernt werden. Die Seite zeigt den konkreten Tabellen- oder Dateifehler.

## Bereiche

| Bereich | Inhalte |
|---|---|
| Kontakte & Netzwerk | 6 Kontakte, 4 Aktivitäten |
| Aufgaben & Fristen | 9 Aufgaben, davon eine mit 2 Unteraufgaben |
| Kalender & Termine | 6 Termine, inklusive ganztägiger Veranstaltung |
| Entscheidungen | 4 Entscheidungen, Beteiligungen und eine Stimme |
| Jour fixe & Sitzungen | 2 Sitzungen, 8 Agenda-Punkte, verknüpfter Termin |
| Fallakten & Vorgänge | 2 Fallakten, 5 Vorgänge |
| Briefe | 3 Briefe in Entwurf, Prüfung und Freigabe |
| Dokumente | 3 Metadatensätze mit 3 echten Textdateien |
| Notizen | 6 Notizen mit Farben, Anheftung und Fristen |
| Planungen & Veranstaltungen | 2 Planungen, 3 Termine, 3 Speaker, Checklisten |
| Team-Mitteilungen | 2 aktive Büro-Mitteilungen |
| Kosten & Budget | 1 Demo-Kategorie, 4 Ausgaben |
| Zeiterfassung | 5 Arbeitstage |
| Redaktion & Social Media | 1 Thema, 1 Kanal, 2 Beiträge, 1 Kanalvariante |

## Kennzeichnung und Aufräumen

Alle sichtbaren Titel beginnen mit `Demo · `. Zusätzlich tragen Notizen, Beschreibungen und Tags die Kennung `__OFFICE_DEMO__`. Damit sind die Datensätze auch in der Oberfläche als Demo-Daten erkennbar.

Maßgeblich ist die Datenbank: Jede Demo-Zeile trägt einen Primärschlüssel aus dem reservierten Bereich `de000000-0000-4000-8000-…`. Die Seite liest die Zeilen je Bereichstabelle über diesen UUID-Bereich und die Büro-Grenze der Zeile bzw. ihres Elternsatzes. Angezeigt und gelöscht werden genau diese Zeilen; eine zusätzliche lokale Laufakte im Browser beschleunigt nur die Zuordnung und ist keine Voraussetzung. Dadurch bleiben Demo-Daten auch nach einem Browserwechsel, geleertem Speicher oder in einer eingebetteten Vorschau ohne schreibbaren Browser-Speicher sichtbar und löschbar.

Beim Löschen arbeitet die Seite rückwärts: Kinder vor Eltern, Dateien vor Metadaten. Nach jedem Löschschritt wird geprüft, ob die Zeile tatsächlich verschwunden ist. Nicht entfernte Zeilen erscheinen bei der nächsten Erkennung erneut.

Zwei Bereiche haben kein direktes DELETE-Recht und nutzen deshalb ihren vorgeschriebenen Serverweg: Notizen wandern zuerst in den Papierkorb und werden über `purge_quick_note_with_links` entfernt; Entscheidungsstimmen werden über `withdraw_decision_response` samt Aufgabenwirkung zurückgenommen. Dokumentdateien liegen unter `<Benutzer-ID>/demo-data/<Lauf-ID>/`, damit die Storage-Policy Upload und Löschen erlaubt.

Die optionale Laufakte liegt im Browser-Speicher und ist nach Büro und Benutzer getrennt; beim Abmelden wird sie mit den übrigen lokalen Beständen entfernt. Sie ist kein serverseitiger Audit-Trail. Die Erkennung über die Demo-IDs hängt nicht von ihr ab: Auch Demo-Zeilen aus einer früheren Sitzung oder von einem anderen Gerät erscheinen auf der Seite und lassen sich entfernen. Die Seite zeigt dabei alle Demo-Zeilen des aktuellen Büros, nicht nur die des angemeldeten Kontos.

### Trigger-erzeugte Benachrichtigungen

Aufgaben- und Termin-Trigger legen beim Anlegen In-App-Benachrichtigungen an. Sie tragen die auslösende ID in `data` (etwa `task_id` oder `appointment_id`) und gehören nicht zur lokalen Laufakte. Vor dem Löschen der Fachzeilen ruft die Seite deshalb den serverseitigen Aufräumweg auf. Die `SECURITY DEFINER`-Funktionen prüfen Anmeldung und Admin-Rolle im angegebenen Büro und löschen ausschließlich Meldungen, deren `data` auf eine ID des Laufs verweist. Zustellungen und E-Mail-Aufträge verschwinden per `ON DELETE CASCADE` mit der Meldung.

- `purge_demo_notifications_office` löscht diese Meldungen **aller Konten im angegebenen Büro**. Das ist nötig, weil Demo-Entscheidungen mit `visible_to_all` für jede Kollegin und jeden Kollegen eine Meldung anlegen; ohne diesen Weg blieben sie als Verweis auf gelöschte Entscheidungen zurück.
- `purge_demo_notifications` bleibt als kontobegrenzter Weg erhalten (nur eigenes Postfach).
- **Trockenlauf:** Vor jedem Stapel zählt `count_demo_notifications(..., p_office_wide => true)` die betroffenen Meldungen im Büro.
- **Nachkontrolle:** Nach dem Löschen zählt dieselbe Prüfung erneut. Bleibt etwas zurück, bricht der Lauf ab, ohne Dateien oder Fachzeilen zu löschen – dadurch entstehen keine Verweise auf gelöschte Zeilen, und ein neuer Versuch ist möglich.

Die IDs werden in Stapeln von höchstens 500 Stück übergeben, damit auch sehr große Läufe unter der serverseitigen Obergrenze von 2.000 IDs je Aufruf bleiben. Audit-Einträge bleiben erhalten.

### Keine echten Push- oder E-Mail-Zustellungen

Eine verschickte Nachricht lässt sich nicht zurückholen; Aufräumen kommt dafür immer zu spät. Demo-Zeilen werden deshalb mit Primärschlüsseln aus dem reservierten Bereich `de000000-0000-4000-8000-…` angelegt. Die Zustell-Trigger prüfen beim Einstellen einer Meldung, ob deren `data` auf eine solche ID verweist, und überspringen dann sowohl die Push-Outbox (`notification_deliveries`) als auch den E-Mail-Auftrag (`decision_notification_email_dispatches`).

- Die **In-App-Meldung bleibt** bestehen und wird über den Aufräumweg entfernt – Demo-Daten verhalten sich in der Oberfläche unverändert.
- **Echte Meldungen sind nicht betroffen:** Ihre IDs liegen außerhalb des reservierten Bereichs; die Prüfung liest nur und ändert keine Zeile.
- Die Erkennung ist rein serverseitig und tabellenunabhängig, weil sie an der Zeilen-ID hängt und nicht an einem Client-Flag oder einer Sitzung.

Schlägt diese RPC fehl, bleibt der gesamte Lauf unangetastet: Es werden weder Dateien noch Fachzeilen gelöscht, damit die Meldungen nicht ihren Bezug verlieren. Der nächste Löschversuch kann den Aufräumweg erneut ausführen. Audit-Einträge bleiben bewusst erhalten.

## Bewusst ausgenommen

- **Chat/Matrix:** Nachrichten liegen außerhalb der Büro-Datenbank.
- **Wissen:** Antworten und Prüfverlauf sind auditgeschützt und nicht frei löschbar.
- **News, Karten, Wahldaten:** Inhalte stammen aus externen Quellen bzw. festen Datenbeständen.
- **Personal und Verwaltungsstammdaten:** bewusst geschützte Personaldaten und Konfiguration.
- **Audit-Protokoll:** Einträge bleiben aus Nachvollziehbarkeit erhalten. In-App-Benachrichtigungen werden dagegen über den serverseitigen Aufräumweg mit entfernt.

## Prüfung

- Unit-Tests: `src/features/test-data/catalog.test.ts`, `src/features/test-data/runStore.test.ts`, `src/features/test-data/seed.test.ts`
- Die Seed-Tests laufen gegen eine gemockte Supabase-Umgebung: alle 14 Bereiche, Aufzeichnung, umgekehrte Löschreihenfolge, Storage-Pfad, RPC-Sonderwege, Benachrichtigungs-Aufräumen und Teilfehler.
- Die Datenbankfunktion `purge_demo_notifications` liegt in `supabase/migrations/20261130130000_demo_notification_cleanup.sql`; ihre Rollen-, Büro- und Kontogrenze ist dort dokumentiert.
- Die Zustellunterdrückung (`is_demo_entity_id`, `notification_references_demo_data`, beide Enqueue-Trigger) liegt in `supabase/migrations/20261130140000_demo_notification_delivery_suppression.sql`.
- Der büroweite Aufräumweg mit Trockenlauf und Nachkontrolle (`purge_demo_notifications_office`, `count_demo_notifications`, gemeinsame Prüfung) liegt in `supabase/migrations/20261130150000_demo_notification_office_purge.sql`.
- `supabase/tests/demo_notification_cleanup.sql` prüft Rolle, Büro und Konto sowie Trockenlauf und Nachkontrolle gegen eine Wegwerf-Datenbank nach den Migrationen (nicht Teil der Unit-Tests).
- Die Server-Erkennung (`discoverDemoRuns`) liest je Tabelle den reservierten UUID-Bereich, respektiert Tabellen ohne eigene `tenant_id` (Kinder über die Elternzeile) und ergänzt die optionale lokale Laufakte; Unit-Tests decken Erkennung, Löschen ohne Laufakte und ein Anlegen ohne schreibbaren Browser-Speicher ab.
- Selbsttest `test-data-lifecycle` prüft zusätzlich, dass Demo-IDs nur im reservierten Bereich entstehen und reale IDs unberührt bleiben.
- Selbsttest: `test-data-lifecycle` prüft Katalogform, Aufräum-Reihenfolge, Benachrichtigungs-IDs und Bereichszuordnung ohne Datenbankzugriff.
- Funktionskatalog: `admin.test-data` in `src/features/feature-catalog/inventory/verwaltung.json`.

Die tatsächlichen INSERT-/DELETE-Rechte, Trigger, die RLS-Grenzen von `purge_demo_notifications` und die Storage-Zugriffe sind mit diesen Prüfungen nicht gegen ein laufendes Backend getestet. Vor dem Einsatz in einem produktiven Büro die Aktionen in einem separaten Testbüro ausführen.
