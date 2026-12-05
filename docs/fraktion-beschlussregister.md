# Beschlussregister der Fraktion

Die Migration `20261204009400` baut das Register vollständig auf vorhandenen Entscheidungsdaten auf. Sie legt keine zweite Entscheidungsengine an und schreibt Beschlüsse nur über die bestehenden Pfade fort. Neu sind ausschließlich die Umsetzungsliste `fraktion_decision_umsetzung` und die Büroübernahme `fraktion_decision_task_adoptions`.

## Vollständige Projektion

`get_fraktion_decision_register` liefert alle zugänglichen Beschlüsse der aktiven Fraktion mit Suche, Filtern, serverseitiger Keyset-Pagination und vollständigen Zählungen:

- **Bereiche:** `alle`, `laufend` und `abgeschlossen`. Die Zählungen `gesamt`, `laufend` und `abgeschlossen` gelten unter Suche und Filtern, unabhängig vom gewählten Bereich.
- **Suche:** `websearch_to_tsquery('german', …)` über den vorhandenen Suchvektor sowie Titel, Beschreibung und verknüpfte Aufgabe.
- **Filter:** `phase`, `verfahrensart`, `ergebnis`, `umsetzung`, `folgeaufgabe`, `veroeffentlicht` und `zeitraum`. Unbekannte Schlüssel oder falsche Typen werden mit `22023` abgewiesen.
- **Cursor:** Base64-kodiertes JSON mit Mandant, Bereich, Suche, Filterhash und der letzten Zeile `(archived, at, id)`. Der Cursor ist an die Abfrage gebunden; ein Cursor aus einem anderen Bereich, einer anderen Suche oder einem anderen Filter wird mit `22023` abgewiesen.
- **Reihenfolge:** laufende Beschlüsse vor abgeschlossenen, innerhalb des Bereichs nach Entscheidungs- bzw. Umsetzungszeitpunkt absteigend und zuletzt nach ID.

Jeder Eintrag enthält Ergebnis, verbindliche Fassung aus der vorhandenen Fassungsprojektion, Zuständigkeiten aus den Arbeitskreisverknüpfungen, Veröffentlichungen aus dem Austauschdienst, Folgeaufgaben und die Umsetzungsschritte. `is_participant` und `has_responded` stammen aus den vorhandenen Teilnehmer- und Antworttabellen.

Veröffentlichungen werden ausschließlich über `fraktion_berater_vorgaenge.package_id` und `fraktion_exchange_packages` gelesen. Das Paket besitzt keine `decision_id`; der Metadaten-Check verbietet sie ausdrücklich. `veroeffentlicht` ist wahr, sobald ein verknüpftes Paket den Status `published` hat.

## Startseite

Die Fraktionsstartseite lädt über `get_fraktion_decision_start_overview` die vollständige Liste der laufenden Beschlüsse und die serverseitigen Kennzahlen. Die frühere, auf 50 offene Entscheidungen begrenzte Registerabfrage entfällt; die Startseite liest keine zweite Entscheidungsquelle.

## Umsetzungsverfolgung

`fraktion_decision_umsetzung_save` legt Schritte zur Umsetzung an oder erledigt sie. Schreibberechtigt sind die vorhandenen Fraktionsrollen mit Zugriff auf den Beschluss; die Freischaltung und der Mandantenkontext werden wie bei den übrigen Entscheidungsfunktionen geprüft. Ein Schritt gehört zu genau einem Beschluss und bleibt auf dessen Mandanten beschränkt.

## Büroübernahme

`adopt_fraktion_decision_task` übernimmt eine veröffentlichte Beschlusszusammenfassung ausdrücklich und idempotent als lokale Büroaufgabe:

- Voraussetzung ist ein veröffentlichtes Paket vom Typ `beschlusszusammenfassung` an das aktive Büro, ein verknüpfter festgestellter Beschluss und eine Rolle `bueroleitung` oder `mitarbeiter`.
- Die Übernahme erzeugt eine Aufgabe im Büro (`todo`, `medium`, `personal`). Der Fraktionsbeschluss und sein Bearbeitungsstand bleiben unverändert; es gibt keine automatische Rückübermittlung.
- `(tenant_id, decision_id)` ist eindeutig. Eine Wiederholung liefert dieselbe Aufgabe mit `created = false`; ein fremder Idempotenzschlüssel wird mit `40001` abgewiesen.
- `list_fraktion_decision_adoptions` zeigt die bisherigen Übernahmen des Büros.

## Freigabe und Grenzen

Wie die übrigen Fraktionsentscheidungen bleibt das Register hinter der Freischaltung `private.fraktion_decision_release` und den konfigurierten Aktionen. Die Migration trägt keine Standardfreigabe ein.

Der PGlite-Test `scripts/test-fraktion-register.mjs` prüft Projektion, Suche, Filter, Pagination, Umsetzung, Veröffentlichungen und Büroübernahme mit Stellvertretertabellen. Er ersetzt keine reale Supabase-Instanz, keine echten JWT-/RLS-Sitzungen, keinen Browserlauf und keine Realtime-Zustellung.
