# Kontrollierter Austausch zwischen Fraktion und Büros

Stand: 2026-12-04 · Migration `20261204003100_fraktion_exchange.sql`

Der Austauschdienst überträgt freigegebene, versionierte Pakete zwischen einer
Fraktion und einem Büro. Er ersetzt keine der vorhandenen Fraktion-Büro-Fachwege
und gewährt aus einer bloßen Mandantenbeziehung keine Fachrechte. Die einzige
Ausnahme bleibt der Fraktions-Fachvermerk; er ist nicht Teil dieses Paketmodells.

## A5 – Abnahmekriterium

| Anforderung | Umsetzung |
| --- | --- |
| Ausdrückliche Empfängerfreigabe | `publish_fraktion_exchange_package` verlangt eine aktive, beidseitig bestätigte `tenant_collaborations`-Zeile. Die organisatorische `fraktion_buero_links`-Verknüpfung allein genügt nicht. Die Empfängerfreigabe wird beim Veröffentlichen festgeschrieben. |
| Unveränderliche Veröffentlichungen | `fraktion_exchange_packages` ist nach dem Veröffentlichen nur noch widerrufbar. Änderungen an Titel, Text, Empfänger oder Quelle werden abgewiesen. Korrekturen sind neue Fassungen mit `supersedes_id`, `root_package_id` und fortgeschriebener `version`. |
| Widerruf | `revoke_fraktion_exchange_package` setzt den Status auf `revoked`, protokolliert den Grund und sperrt Lesen, Suche und Vorschau für den Empfänger. Ausstehende `notification_deliveries` werden auf `skipped` gesetzt; bereits wahrgenommene Inhalte werden nicht gelöscht. Die Quelle kann ihr widerrufenes Paket weiterhin lesen. |
| Audit | `fraktion_exchange_audit` speichert nur Akteur, Aktion, Mandanten, Ergebnis und Grund. Titel, Text, Anhänge und Kontaktdaten werden nicht dupliziert. Verweigerte Veröffentlichungen und Widerrufe werden ebenfalls protokolliert. |
| Idempotente Zustellung | Der Veröffentlichungsschlüssel ist je Quelle eindeutig. Ein wiederholter Aufruf mit demselben Inhalt liefert dasselbe Paket; ein abweichender Inhalt wird mit `40001` abgewiesen. Je Paket und Person existiert genau eine `fraktion_exchange_deliveries`-Zeile, und die vorhandene Outbox erzeugt höchstens eine In-App-Zustellung. |
| Keine automatischen Fachrechte | Jede Aktion wird in `action_permissions` ausdrücklich geprüft. Fehlende oder leere Regeln verweigern die Aktion. Die Beziehung allein schaltet nichts frei. Lesen und Schreiben verlangen zusätzlich einen passenden `x-tenant-id`-Request-Kontext. |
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
Mitgliedschaft, die aktive Mandantenbeziehung und die ausdrückliche Aktion.

## Audit und Aufbewahrung

Pakete und Fassungen werden nicht gelöscht. Ein Widerruf entfernt keine bereits
wahrgenommenen Inhalte. Das Audit bleibt auch nach einem Widerruf für die beiden
beteiligten Mandanten über die geprüfte RPC einsehbar, enthält aber keine
Paketinhalte. Direkte Lese- und Schreibzugriffe auf Paket-, Zustell- und
Audittabellen sind gesperrt.

## Prüfweg

```bash
node scripts/test-fraktion-exchange.mjs
```

Der Lauf baut in PGlite ein Minimalumfeld mit Büro A, Büro B, Fraktion F und
einer beidseitig bestätigten Beziehung. Er prüft unter anderem:

- fehlende Beziehung und Büro→Büro werden abgewiesen,
- Veröffentlichung, Wiederholung mit demselben Idempotenzschlüssel und Konflikt
  bei abweichendem Inhalt,
- unveränderliche Veröffentlichung und Korrekturfassung,
- Lesen und Suche für das berechtigte Büro, Abweisung für ein fremdes Büro,
- freiwillige Bürorückmeldung und Ablehnung verbotener Metadaten,
- Widerruf samt gesperrter Zustellung und gesperrtem Empfängerzugriff,
- Audit ohne Titel/Text und Löschschutz.

## Nicht abgedeckt

Der PGlite-Lauf prüft die echten Migrationen, aber kein echtes JWT, keine
RLS-Rollentrennung, keine Realtime-Verbindung und keine laufende Outbox. Die
Oberfläche wurde nicht mit zwei echten Mandanten durchgeklickt. Diese Punkte
bleiben vor einer produktiven Freischaltung offen. Die allgemeine
Fraktionsfreigabe bleibt geschlossen.
