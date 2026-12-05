# Kontrollierter Austausch zwischen Fraktion und Büros

Stand: 2026-12-04 · Migrationen `20261204003100_fraktion_exchange.sql` und
`20261204009300_fraktion_exchange_organization.sql`

Der Austauschdienst überträgt freigegebene, versionierte Pakete zwischen einer
Fraktion und einem Büro. Die einzige organisatorische Beziehungsquelle ist die
aktive Zuordnung in `fraktion_buero_links`. Eine zusätzliche, beidseitig
bestätigte `tenant_collaborations`-Zeile ist nicht erforderlich. Die Zuordnung
erzeugt für den Austausch keine Kollaborationsfreigabe und keinen Zugriff auf
interne Mandantendaten. Unabhängig davon leitet sie die Fraktionsmitgliedschaft
der Abgeordneten des Büros ab (Rolle `abgeordneter`, Lesen und persönliche
Stimme in Fraktionsverfahren, Migration `20261204010200`). Alle lokalen Rollen-,
Aktions- und Request-Kontextprüfungen bleiben unverändert. Bürorückmeldungen bleiben
freiwillig und ausdrücklich freizugeben.

## A5 – Abnahmekriterium

| Anforderung | Umsetzung |
| --- | --- |
| Ausdrückliche Empfängerfreigabe | `publish_fraktion_exchange_package` verlangt eine im aktuellen Zeitfenster wirksame organisatorische `fraktion_buero_links`-Zuordnung. Eine zusätzliche beidseitig bestätigte `tenant_collaborations`-Zeile ist nicht erforderlich. Empfänger, lokale Aktion und Request-Kontext werden beim Veröffentlichen weiterhin ausdrücklich geprüft. |
| Zuordnungszeitraum | Vor dem Zuordnungsbeginn und nach dem Zuordnungsende ist der Austausch gesperrt. Eine beendete Zuordnung wird nicht wieder geöffnet; eine erneute Zuordnung beginnt ein neues Zeitfenster. Eine deaktivierte Fraktion oder ein deaktiviertes Büro beendet den Austausch sofort. |
| Zuordnungsende | Mit dem Ende werden ausstehende `notification_deliveries` und `fraktion_exchange_deliveries` gesperrt, Lesen, Suche und Vorschau enden sofort. Bereits wahrgenommene Inhalte und die Zuordnungshistorie bleiben erhalten. |
| Unveränderliche Veröffentlichungen | `fraktion_exchange_packages` ist nach dem Veröffentlichen nur noch widerrufbar. Änderungen an Titel, Text, Empfänger oder Quelle werden abgewiesen. Korrekturen sind neue Fassungen mit `supersedes_id`, `root_package_id` und fortgeschriebener `version`. |
| Widerruf | `revoke_fraktion_exchange_package` setzt den Status auf `revoked`, protokolliert den Grund und sperrt Lesen, Suche und Vorschau für den Empfänger. Ausstehende `notification_deliveries` werden auf `skipped` gesetzt; bereits wahrgenommene Inhalte werden nicht gelöscht. Die Quelle kann ihr widerrufenes Paket weiterhin lesen. |
| Audit | `fraktion_exchange_audit` speichert nur Akteur, Aktion, Mandanten, Ergebnis und Grund. Titel, Text, Anhänge und Kontaktdaten werden nicht dupliziert. Verweigerte Veröffentlichungen und Widerrufe werden ebenfalls protokolliert. |
| Idempotente Zustellung | Der Veröffentlichungsschlüssel ist je Quelle eindeutig. Ein wiederholter Aufruf mit demselben Inhalt liefert dasselbe Paket; ein abweichender Inhalt wird mit `40001` abgewiesen. Je Paket und Person existiert genau eine `fraktion_exchange_deliveries`-Zeile, und die vorhandene Outbox erzeugt höchstens eine In-App-Zustellung. |
| Keine automatischen Fachrechte | Jede Aktion wird in `action_permissions` ausdrücklich geprüft. Fehlende oder leere Regeln verweigern die Aktion. Die organisatorische Zuordnung allein schaltet nichts frei und erzeugt weder Mitgliedschaft noch Stimmrecht. Lesen und Schreiben verlangen zusätzlich einen passenden `x-tenant-id`-Request-Kontext. |
| Keine internen Büroobjekte | Das Paket enthält nur Titel, freigegebenen Text, optionales Ergebnis/Datum/Frist und eine kurze Fachliste. Kontakte, Bürgeranliegen, HR-Daten, Einzelstimmen, Kommentare, Rohprotokolle, Anhänge, Secrets, Kalender-/Mail-Rohdaten und Büro→Büro-Fluss sind nicht Teil des Modells. |
| Realtime ohne Altinhalte | Neue Pakete erscheinen als Outbox-Benachrichtigung im Mandanten des Empfängers. Nach dem Widerruf werden keine neuen Benachrichtigungen erzeugt und ausstehende Zustellungen gesperrt; die Oberfläche lädt über die RPC erneut und erhält das Paket nicht mehr. |

## Richtung und Paketarten

- Fraktion → Büro: `mitteilung` und `beschlusszusammenfassung`.
- Büro → Fraktion: ausschließlich `rueckmeldung`, freiwillig als Antwort auf ein
  lesbares Fraktionspaket.
- Büro → Büro und Fraktion → Fraktion sind nicht vorgesehen.

## Berechtigungen

| Aktion | Fraktion | Büro |
| --- | --- | --- |
| Lesen | `fraktion.exchange.read` | `office.exchange.read` |
| Veröffentlichen | `fraktion.exchange.publish` | `office.exchange.respond` |
| Widerrufen | `fraktion.exchange.revoke` | `office.exchange.revoke` |

Die Matrix begrenzt die Fraktionsaktionen auf die vier Fraktionsrollen; die
Büroaktionen auf die vier Bürorollen. Die Datenbank prüft zusätzlich die lokale
Mitgliedschaft, die aktive organisatorische Zuordnung im Zeitfenster und die
ausdrückliche Aktion. Die Zuordnung ersetzt keine Berechtigung und keine
Mitgliedschaft; sie öffnet ausschließlich den kontrollierten Austausch
freigegebener Inhalte für die Dauer ihrer Wirksamkeit.

## Audit und Aufbewahrung

Pakete und Fassungen werden nicht gelöscht. Ein Widerruf entfernt keine bereits
wahrgenommenen Inhalte. Das Audit bleibt auch nach einem Widerruf für die beiden
beteiligten Mandanten über die geprüfte RPC einsehbar, enthält aber keine
Paketinhalte. Direkte Lese- und Schreibzugriffe auf Paket-, Zustell- und
Audittabellen sind gesperrt.

## Prüfweg

```bash
node scripts/test-fraktion-exchange.mjs
node scripts/test-fraktion-modules.mjs
```

Der Austauschlauf baut in PGlite ein Minimalumfeld mit Büro A, Büro B,
Fraktion F und einer organisatorischen Zuordnung. Er prüft unter anderem:

- fehlende Zuordnung, Zuordnungsbeginn in der Zukunft und Büro→Büro werden abgewiesen,
- Zuordnungsende, Deaktivierung eines Mandanten und erneute Zuordnung,
- gesperrte ausstehende Zustellungen nach dem Zuordnungsende,
- Aufgaben-, Dossier-, Gesetzgebungs- und Wissensmodule des Fraktionsmandanten
  inklusive ihrer lokalen Aktionen (eigener Lauf),
- fehlende Zuordnung und Büro→Büro werden abgewiesen,
- Veröffentlichung, Wiederholung mit demselben Idempotenzschlüssel und Konflikt
  bei abweichendem Inhalt,
- unveränderliche Veröffentlichung und Korrekturfassung,
- Lesen und Suche für das berechtigte Büro, Abweisung für ein fremdes Büro,
- freiwillige Bürorückmeldung und Ablehnung verbotener Metadaten,
- Widerruf samt gesperrter Zustellung und gesperrtem Empfängerzugriff,
- Audit ohne Titel/Text und Löschschutz.

## Module im Fraktionsmandanten

`scripts/test-fraktion-modules.mjs` prüft, dass die eingebetteten Module
tatsächlich nutzbar sind: die Modulaktionen `fraktion.tasks.read`,
`fraktion.law.read` und `fraktion.knowledge.read` sind für jede Fraktion
geseedet, die Rollenmatrix erlaubt sie allen vier Fraktionsrollen, ein Büro
erhält keine Fraktionsmodulaktionen, und der Fraktionsarbeitsplatz bindet
Wissen, Gesetzgebung, Aufgaben und Entscheidungen über diese Aktionen ein.

## Nicht abgedeckt

Der PGlite-Lauf prüft die echten Migrationen, aber kein echtes JWT, keine
RLS-Rollentrennung, keine Realtime-Verbindung und keine laufende Outbox. Die
Oberfläche wurde nicht mit zwei echten Mandanten durchgeklickt. Diese Punkte
bleiben vor einer produktiven Freischaltung offen. Die allgemeine
Fraktionsfreigabe bleibt geschlossen.
